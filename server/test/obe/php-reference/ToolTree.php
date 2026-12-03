<?php
/**
 * Editing a tools-and-weights tree: the admin's category templates and the coordinator's course copy.
 * Shape: root -> [Direct group (role direct), Indirect group (role indirect)] -> groups and tools.
 * A tool (leaf) has key, label, weight, input, optional multiple/split, and min (how many are required).
 */
declare(strict_types=1);

const INPUT_TYPES = [
    'items'            => 'Question / rubric marks',
    'university_grade' => 'University grade (theory)',
    'university_mark'  => 'End-semester mark (lab)',
    'survey'           => 'Rating survey (1–5 per CO)',
];
/** Tool types allowed under each group. */
const ROLE_INPUTS = ['direct' => ['items', 'university_grade', 'university_mark'], 'indirect' => ['survey']];

/** Walk the tree; $fn(&$node, $path, $role) is called for every node. */
function tree_walk(array &$node, callable $fn, string $path = 'r', ?string $role = null): void
{
    $role = $node['role'] ?? $role;
    $fn($node, $path, $role);
    if (!empty($node['children'])) foreach ($node['children'] as $i => &$ch) tree_walk($ch, $fn, "$path.$i", $role);
}
function tree_keys(array $node): array
{
    $k = isset($node['key']) ? [$node['key']] : [];
    foreach ($node['children'] ?? [] as $ch) $k = array_merge($k, tree_keys($ch));
    return $k;
}
/** [key => leaf] of a tree. */
function tree_leaves_by_key(array $node): array
{
    $out = [];
    tree_walk($node, function ($n) use (&$out) { if (empty($n['children']) && isset($n['key'])) $out[$n['key']] = $n; });
    return $out;
}
function slug(string $s): string { return trim(preg_replace('/[^a-z0-9]+/', '_', strtolower($s)), '_') ?: 'tool'; }

/**
 * Apply an edit form to a tree.
 * $opts: 'base' => category template whose tools may not be removed and whose minimums are the floor (course mode),
 *        'used' => keys of tools that already have assessments or data (cannot be removed).
 * Returns [tree, errors].
 */
function tool_tree_apply(array $tree, array $post, array $opts = []): array
{
    $base = isset($opts['base']) ? tree_leaves_by_key($opts['base']) : [];
    $used = $opts['used'] ?? [];
    $W = (array)($post['w'] ?? []); $L = (array)($post['l'] ?? []); $M = (array)($post['min'] ?? []);
    $D = (array)($post['del'] ?? []); $N = (array)($post['new'] ?? []);
    $errors = [];
    tree_walk($tree, function (&$n, $p) use ($W, $L, $M, $base, &$errors) {
        if (isset($W[$p]) && $p !== 'r') $n['weight'] = round(max(0, (float)$W[$p]), 4);
        if (isset($L[$p]) && trim((string)$L[$p]) !== '') $n['label'] = mb_substr(trim((string)$L[$p]), 0, 80);
        if (isset($M[$p]) && empty($n['children']) && ($n['input'] ?? 'items') === 'items') {
            $min = max(0, min(10, (int)$M[$p]));
            $floor = (int)($base[$n['key'] ?? '']['min'] ?? 0);
            if ($min < $floor) { $errors[] = "{$n['label']}: the category requires at least $floor; this cannot be lowered for one course."; $min = $floor; }
            if ($min > 1 && empty($n['multiple'])) $min = 1;
            $n['min'] = $min;
        }
    });
    $keys = tree_keys($tree);
    $rebuild = function (array $n, string $p, ?string $role) use (&$rebuild, $D, $N, $base, $used, &$keys, &$errors): array {
        $role = $n['role'] ?? $role;
        if (empty($n['children'])) return $n;
        $kept = [];
        foreach ($n['children'] as $i => $ch) {
            if (!empty($D["$p.$i"]) && empty($ch['children'])) {               // only tools (leaves) can be removed
                $k = $ch['key'] ?? '';
                if (isset($base[$k])) { $errors[] = "{$ch['label']} comes from the course category and cannot be removed. Set its weight instead."; }
                elseif (in_array($k, $used, true)) { $errors[] = "{$ch['label']} already has assessments or data. Delete those first."; }
                else continue;
            }
            $kept[] = $rebuild($ch, "$p.$i", $role);
        }
        $new = $N[$p] ?? null;
        if ($new && trim((string)($new['label'] ?? '')) !== '' && $p !== 'r') {
            $allowed = ROLE_INPUTS[$role] ?? array_keys(INPUT_TYPES);
            $type = in_array($new['input'] ?? '', $allowed, true) ? $new['input'] : $allowed[0];
            $key = slug((string)$new['label']); $b = $key; $k = 2;
            while (in_array($key, $keys, true)) $key = $b . '_' . $k++;
            $keys[] = $key;
            $leaf = ['key' => $key, 'label' => mb_substr(trim((string)$new['label']), 0, 80), 'weight' => round(max(0, (float)($new['weight'] ?? 0)), 4), 'input' => $type];
            if (!empty($new['multiple']) && $type === 'items') $leaf['multiple'] = true;
            if ($type === 'items') $leaf['min'] = max(0, min(!empty($leaf['multiple']) ? 10 : 1, (int)($new['min'] ?? 1)));
            $kept[] = $leaf;
        }
        $n['children'] = $kept;
        return $n;
    };
    $tree = $rebuild($tree, 'r', null);
    tree_walk($tree, function ($n) use (&$errors) {
        if (!isset($n['children'])) return;
        if (!$n['children']) { $errors[] = "The group \"{$n['label']}\" has no tools left."; return; }
        $sum = array_sum(array_map(fn($c) => (float)($c['weight'] ?? 0), $n['children']));
        if (abs($sum - 1) > 0.0001) $errors[] = "Weights under \"{$n['label']}\" add up to " . round($sum, 4) . ', not 1.';
    });
    return [$tree, array_values(array_unique($errors))];
}

/** The editable tree. $opts: 'base', 'used' as above, 'ro' => read-only. */
function render_tool_tree(array $tree, array $opts = []): void
{
    $base = isset($opts['base']) ? tree_leaves_by_key($opts['base']) : [];
    $used = $opts['used'] ?? [];
    $ro = !empty($opts['ro']);
    $dis = $ro ? ' disabled' : '';
    $node = function (array $n, string $p, string $parent, ?string $role) use (&$node, $base, $used, $ro, $dis) {
        $role = $n['role'] ?? $role;
        $isTool = empty($n['children']);
        echo '<li><div class="toolrow">';
        echo '<input class="w" type="number" step="0.01" min="0" max="1" name="w[' . e($p) . ']" value="' . e(num($n['weight'] ?? 1)) . '" data-parent="' . e($parent) . '" aria-label="Weight of ' . e($n['label']) . '"' . $dis . '>';
        echo '<input class="nm' . ($isTool ? '' : ' grpname') . '" name="l[' . e($p) . ']" value="' . e($n['label']) . '" aria-label="Name"' . $dis . '>';
        if ($isTool) {
            $in = $n['input'] ?? 'items';
            echo '<span class="kind">' . e(INPUT_TYPES[$in] ?? $in) . (!empty($n['multiple']) ? ', can repeat' : '') . '</span>';
            if ($in === 'items') {
                $floor = (int)($base[$n['key'] ?? '']['min'] ?? 0);
                echo '<label class="kind">required <input class="mn" type="number" min="' . $floor . '" max="' . (!empty($n['multiple']) ? 10 : 1) . '" name="min[' . e($p) . ']" value="' . (int)($n['min'] ?? 0) . '"' . $dis . '></label>';
            }
            if (!empty($n['split'])) echo '<span class="kind" title="How the weight is shared when there are 2, 3 or 4 of them">split ' . e(implode('; ', array_map(fn($k, $v) => "$k: " . implode('/', array_map('num', $v)), array_keys($n['split']), $n['split']))) . '</span>';
            $k = $n['key'] ?? '';
            if (!$ro && !isset($base[$k]) && !in_array($k, $used, true)) echo '<label class="kind"><input type="checkbox" name="del[' . e($p) . ']" value="1"> remove</label>';
            elseif (isset($base[$k]) && $base) echo '<span class="kind">from the category</span>';
        } else {
            echo '<span class="kind">group</span>';
        }
        echo '</div>';
        if (!$isTool) {
            echo '<ul>';
            foreach ($n['children'] as $i => $ch) $node($ch, "$p.$i", $p, $role);
            if (!$ro) {
                $allowed = ROLE_INPUTS[$role] ?? array_keys(INPUT_TYPES);
                echo '<li class="toolrow add"><span class="kind">Add a tool here:</span><input class="w" name="new[' . e($p) . '][weight]" type="number" step="0.01" min="0" max="1" placeholder="weight" aria-label="Weight of the new tool">'
                   . '<input class="nm" name="new[' . e($p) . '][label]" placeholder="' . ($role === 'indirect' ? 'e.g. Alumni survey' : 'e.g. Quiz, Case study') . '" aria-label="Name of the new tool">';
                if (count($allowed) > 1) { echo '<select name="new[' . e($p) . '][input]" aria-label="Type">'; foreach ($allowed as $k) echo '<option value="' . $k . '">' . e(INPUT_TYPES[$k]) . '</option>'; echo '</select>'; }
                else echo '<input type="hidden" name="new[' . e($p) . '][input]" value="' . $allowed[0] . '">';
                if (in_array('items', $allowed, true)) echo '<label class="kind"><input type="checkbox" name="new[' . e($p) . '][multiple]" value="1"> can repeat</label><label class="kind">required <input class="mn" type="number" min="0" max="10" name="new[' . e($p) . '][min]" value="1"></label>';
                echo '</li>';
            }
            echo '<li class="kind" data-sum="' . e($p) . '"></li></ul>';
        }
        echo '</li>';
    };
    $groups = $tree['children'] ?? [];
    echo '<p class="toolrow">';
    foreach ($groups as $i => $g) echo '<span>' . e($g['label']) . ' <b data-w="r.' . $i . '">' . e(num($g['weight'] ?? 0)) . '</b></span>' . ($i < count($groups) - 1 ? '<span class="muted">+</span>' : '');
    echo '<span class="muted">=</span> <span class="sum" data-sum="r"></span></p>';
    foreach ($groups as $i => $g) {
        $role = $g['role'] ?? null;
        echo '<section class="toolgroup"><header><h2>' . e($g['label']) . '</h2><span class="kind">' . ($role === 'indirect' ? 'surveys and other ratings' : ($role === 'direct' ? 'marks, exams and results' : '')) . '</span>';
        echo '<label class="small">weight <input class="w" type="number" step="0.01" min="0" max="1" name="w[r.' . $i . ']" value="' . e(num($g['weight'] ?? 0)) . '" data-parent="r" data-wsrc="r.' . $i . '" aria-label="Weight of ' . e($g['label']) . '"' . $dis . '></label>';
        echo '<input type="hidden" name="l[r.' . $i . ']" value="' . e($g['label']) . '"><span class="sum" data-sum="r.' . $i . '"></span></header>';
        echo '<ul class="tooltree">';
        foreach ($g['children'] ?? [] as $j => $ch) $node($ch, "r.$i.$j", "r.$i", $role);
        if (!$ro) {
            $allowed = ROLE_INPUTS[$role] ?? array_keys(INPUT_TYPES);
            $p = "r.$i";
            echo '<li class="toolrow add"><span class="kind">Add a tool:</span><input class="w" name="new[' . e($p) . '][weight]" type="number" step="0.01" min="0" max="1" placeholder="weight" aria-label="Weight of the new tool">'
               . '<input class="nm" name="new[' . e($p) . '][label]" placeholder="' . ($role === 'indirect' ? 'e.g. Alumni survey' : 'e.g. Quiz, Case study') . '" aria-label="Name of the new tool">';
            if (count($allowed) > 1) { echo '<select name="new[' . e($p) . '][input]" aria-label="Type">'; foreach ($allowed as $k) echo '<option value="' . $k . '">' . e(INPUT_TYPES[$k]) . '</option>'; echo '</select>'; }
            else echo '<input type="hidden" name="new[' . e($p) . '][input]" value="' . $allowed[0] . '">';
            if (in_array('items', $allowed, true)) echo '<label class="kind"><input type="checkbox" name="new[' . e($p) . '][multiple]" value="1"> can repeat</label><label class="kind">required <input class="mn" type="number" min="0" max="10" name="new[' . e($p) . '][min]" value="1"></label>';
            echo '</li>';
        }
        echo '</ul></section>';
    }
    ?>
<script>
(function(){
  const sums=()=>{document.querySelectorAll('[data-sum]').forEach(el=>{
    const p=el.dataset.sum; let s=0, n=0;
    document.querySelectorAll('input.w[data-parent="'+p+'"]').forEach(i=>{s+=parseFloat(i.value||0);n++;});
    if(!n){el.textContent='';return;}
    s=Math.round(s*10000)/10000; const good=Math.abs(s-1)<0.0001;
    el.textContent=(p==='r'?'':'weights here add up to ')+s+(good?' ✓':' (must be 1)');
    el.className=(el.tagName==='LI'?'kind ':'')+'sum '+(good?'good':'bad');
  });
  document.querySelectorAll('[data-wsrc]').forEach(i=>{const b=document.querySelector('[data-w="'+i.dataset.wsrc+'"]'); if(b) b.textContent=i.value||0;});};
  document.addEventListener('input',e=>{if(e.target.matches('input.w'))sums();});
  sums();
})();
</script>
<?php
}
