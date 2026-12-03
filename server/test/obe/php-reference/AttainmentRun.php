<?php
/**
 * Attainment of one course offering: gathers every input, applies the category template
 * (weights), and works out CO, CO-PO and CO-PSO attainment.  Mirrors the "CO-Attainment" sheets.
 */
declare(strict_types=1);

/**
 * Replace each template tool by the real assessments of this offering.
 * A tool that can repeat (assignments) becomes one row per assessment, sharing the tool's weight
 * (split as in the workbook: 2 -> 0.5/0.5, 3 -> 0.4/0.4/0.2 ...), flat beside its siblings as in Excel.
 */
function expand_template(array $node, array $byKey, array &$notes): array
{
    if (empty($node['children'])) return [$node];
    $kids = [];
    foreach ($node['children'] as $ch) {
        if (!empty($ch['children'])) { $kids = array_merge($kids, [expand_template($ch, $byKey, $notes)[0]]); continue; }
        $in = $ch['input'] ?? 'items';
        if ($in === 'survey') { $kids[] = $ch + ['source' => 'survey:' . ($ch['key'] ?? 'survey')]; continue; }
        if ($in !== 'items') { $kids[] = $ch + ['source' => $in]; continue; }
        $list = $byKey[$ch['key']] ?? [];
        if (!$list) { $kids[] = $ch + ['source' => 'none:' . $ch['key'], 'missing' => true]; continue; }
        if (empty($ch['multiple'])) { $a = $list[0]; $kids[] = ['label' => $a['name'], 'weight' => $ch['weight'], 'source' => 'a' . $a['id'], 'tool' => $ch['label']]; continue; }
        $k = count($list);
        $share = $ch['split'][(string)$k] ?? array_fill(0, $k, 1 / $k);
        foreach ($list as $i => $a) {
            $w = $a['weight'] !== null ? (float)$a['weight'] : round((float)$ch['weight'] * (float)$share[$i], 4);
            $kids[] = ['label' => $a['name'], 'weight' => $w, 'source' => 'a' . $a['id'], 'tool' => $ch['label']];
        }
        $notes[] = "{$ch['label']}: {$k} assessment(s) share weight {$ch['weight']} → " . implode(' + ', array_map(fn($x) => num($x['weight']), array_slice($kids, -$k))) . '.';
    }
    $node['children'] = $kids;
    return [$node];
}

/**
 * Everything needed for the attainment report. Nothing is saved here.
 * $div: one division's students only; null: all students of all divisions together.
 */
function build_attainment(array $off, ?string $div = null): array
{
    $oid = (int)$off['id'];
    $cos = cos_of($oid); $n = count($cos);
    $coNo = array_map(fn($c) => (int)$c['co_no'], $cos);
    $warnings = []; $notes = [];
    $multi = count(divisions_of($oid)) > 1;
    $sDiv = $multi ? $div : null;          // with one division, its students are all the students

    // assessments with marks (of this division), grouped by template tool
    $byKey = [];
    $ups = assessment_uploads($oid);
    foreach (q("SELECT * FROM assessments WHERE offering_id = ? AND status IN ('marks_loaded','verified') ORDER BY seq_no, id", [$oid])->fetchAll() as $a) {
        if ($sDiv !== null && !isset($ups[(int)$a['id']][$sDiv])) continue;
        $byKey[$a['component_key']][] = $a;
    }
    $tpl = offering_template($off);
    $tree = expand_template($tpl, $byKey, $notes)[0];

    // values of every source, per CO number
    $sources = []; $empty = array_fill_keys($coNo, null);
    foreach ($byKey as $list) foreach ($list as $a) {
        $sum = assessment_summary((int)$a['id'], $n ? max($coNo) : 0, $sDiv);
        $sources['a' . $a['id']] = array_intersect_key($sum['co'], $empty) + $empty;
    }
    $inputs = result_inputs($off);
    foreach (['university_grade' => 'grade', 'university_mark' => 'mark'] as $in => $kind) {
        if (!isset($inputs[$in])) continue;
        $u = university_summary($oid, $kind, $sDiv);
        $sources[$in] = $u['students'] ? array_fill_keys($coNo, (float)$u['level']) : $empty;
        if (!$u['students']) $warnings[] = 'No university result yet: ' . $inputs[$in]['label'] . ' is left out.';
        $notes[] = $u['students'] ? "University: {$u['achieved']} of {$u['students']} students at or above the target → {$u['pct']}% → level {$u['level']} for every CO." : '';
    }
    foreach (survey_tools($off) as $tk => $tl) {
        $s = $cos ? survey_summary($oid, $cos, $tk, $sDiv) : [];
        $sources["survey:$tk"] = $empty;
        foreach ($s as $co => $r) $sources["survey:$tk"][$co] = $r['level'] === null ? null : (float)$r['level'];
        if (!array_filter($s, fn($r) => $r['responses'])) $warnings[] = ($tk === 'survey' ? 'No exit survey yet' : "No {$tl['label']} yet") . (count(survey_tools($off)) > 1 ? ': it is left out and the other indirect tools are scaled up.' : ': the indirect part is left out.');
    }
    foreach (tool_shortfalls($off, $sDiv) as $s) $warnings[] = 'Required tool missing. ' . $s;
    $walkMissing = function ($node) use (&$walkMissing, &$warnings) {
        if (!empty($node['missing'])) $warnings[] = "No marks yet for \"{$node['label']}\": it is left out and the other tools' weights are scaled up.";
        foreach ($node['children'] ?? [] as $c) $walkMissing($c);
    };
    $walkMissing($tree);

    // evaluate with CO numbers as keys
    $ev = $n ? evaluate_by_co($tree, $sources, $coNo) : ['label' => $tree['label'], 'weight' => 1, 'values' => [], 'children' => []];

    // direct / indirect / final per CO: from the Direct and Indirect groups
    $roles = array_column($ev['children'], null, 'role');
    if (isset($roles['direct']) || isset($roles['indirect'])) {
        $direct = $roles['direct']['values'] ?? [];
        $survey = $roles['indirect']['values'] ?? null;
    } else {                                   // older templates: survey leaf directly under the root
        $survey = null;
        foreach ($ev['children'] as $c) if (str_starts_with((string)($c['source'] ?? ''), 'survey')) $survey = $c['values'];
        $directKids = array_values(array_filter($ev['children'], fn($c) => !str_starts_with((string)($c['source'] ?? ''), 'survey')));
        $direct = count($directKids) === 1 ? $directKids[0]['values'] : weighted_by_co($directKids, $coNo);
    }
    $coRes = [];
    foreach ($cos as $c) {
        $k = (int)$c['co_no'];
        $coRes[$k] = ['co_id' => (int)$c['id'], 'direct' => $direct[$k] ?? null, 'indirect' => $survey[$k] ?? null, 'final' => $ev['values'][$k] ?? null];
        if ($coRes[$k]['final'] === null) $warnings[] = "CO$k has no attainment: it is not tested in any assessment with marks.";
    }
    // CO tested only indirectly?
    foreach ($coRes as $k => $r) if ($r['final'] !== null && $r['direct'] === null) $warnings[] = "CO$k is not tested in any direct assessment; its attainment comes from the survey only.";

    // CO-PO / CO-PSO
    $tree2 = outcome_tree((int)$off['outcome_set_id']);
    $matrix = mapping_matrix($oid);
    $codes = array_map(fn($o) => $o['code'], $tree2);
    $outId = array_column($tree2, 'id', 'code');
    $map = []; $att = [];
    foreach ($cos as $c) {
        $k = (int)$c['co_no'];
        if ($coRes[$k]['final'] === null) continue;
        $att[$k] = $coRes[$k]['final'];
        foreach ($tree2 as $o) $map[$k][$o['code']] = $matrix[(int)$c['id']][(int)$o['id']]['map_value'] ?? null;
    }
    $po = Attainment::outcomeAttainment($att, $map, $codes);
    $gaps = [];
    foreach ($codes as $code) {
        $t = $po['target'][$code]; $a = $po['attainment'][$code];
        if ($t !== null && $a !== null && $a < $t) $gaps[] = $code;
    }
    if (!array_filter($matrix)) $warnings[] = 'The CO–PO/PSO mapping is empty, so there is no PO/PSO attainment. Complete the mapping steps first.';

    return ['cos' => $cos, 'tree' => $ev, 'co' => $coRes, 'po' => $po, 'codes' => $codes, 'outcome_ids' => $outId, 'map' => $map,
            'gaps' => $gaps, 'warnings' => array_values(array_unique(array_filter($warnings))), 'notes' => array_values(array_filter($notes)),
            'template' => $tree, 'rules' => calc_rules(), 'at' => date('Y-m-d H:i:s'), 'division' => $div, 'divisions' => array_map('strval', array_keys(divisions_of($oid)))];
}

/** Attainment::evaluate, but with CO numbers (which may not start at 1) as keys. */
function evaluate_by_co(array $node, array $sources, array $coNo): array
{
    if (empty($node['children'])) {
        $key = $node['source'] ?? $node['key'];
        $vals = [];
        foreach ($coNo as $k) $vals[$k] = $sources[$key][$k] ?? null;
        return $node + ['values' => $vals, 'children' => []];
    }
    $kids = array_map(fn($c) => evaluate_by_co($c, $sources, $coNo), $node['children']);
    return array_merge($node, ['children' => $kids, 'values' => weighted_by_co($kids, $coNo)]);
}
function weighted_by_co(array $kids, array $coNo): array
{
    $out = [];
    foreach ($coNo as $k) {
        $num = 0.0; $den = 0.0;
        foreach ($kids as $c) { $v = $c['values'][$k] ?? null; if ($v === null) continue; $num += $v * (float)$c['weight']; $den += (float)$c['weight']; }
        $out[$k] = $den > 0 ? Attainment::xround($num / $den, 2) : null;
    }
    return $out;
}

/** Flatten the evaluated tree into table rows: [depth, label, weight, values, isGroup]. */
function attainment_rows(array $node, int $depth = 0): array
{
    $rows = [[$depth, $node['label'], $depth ? (float)$node['weight'] : null, $node['values'], !empty($node['children']), $node['tool'] ?? null, !empty($node['missing'])]];
    foreach ($node['children'] ?? [] as $c) $rows = array_merge($rows, attainment_rows($c, $depth + 1));
    return $rows;
}

/** Save a calculation as a new run (and freeze the template for this offering). Returns run id. */
function save_attainment_run(array $off, array $R, int $userId): int
{
    return transaction(function () use ($off, $R, $userId) {
        $oid = (int)$off['id'];
        if (!$off['template_snapshot']) q('UPDATE course_offerings SET template_snapshot = ? WHERE id = ?', [json_encode(offering_template($off)), $oid]);
        q('INSERT INTO attainment_runs (offering_id, division, run_by, run_at, rules, template, detail, is_final) VALUES (?,?,?,?,?,?,?,0)',
          [$oid, $R['division'] ?? null, $userId, $R['at'], json_encode($R['rules']), json_encode($R['template']), json_encode($R)]);
        $rid = (int)db()->lastInsertId();
        foreach ($R['co'] as $k => $c) q('INSERT INTO attainment_co (run_id, co_id, direct, indirect, final) VALUES (?,?,?,?,?)', [$rid, $c['co_id'], $c['direct'], $c['indirect'], $c['final']]);
        foreach ($R['codes'] as $code) {
            if ($R['po']['target'][$code] === null && $R['po']['attainment'][$code] === null) continue;
            q('INSERT INTO attainment_outcome (run_id, outcome_id, target, attained) VALUES (?,?,?,?)', [$rid, $R['outcome_ids'][$code], $R['po']['target'][$code], $R['po']['attainment'][$code]]);
        }
        return $rid;
    });
}

/** A saved run's detail (as built by build_attainment). */
function load_run(int $offeringId, int $runId): ?array
{
    $r = q('SELECT r.*, u.full_name FROM attainment_runs r JOIN users u ON u.id = r.run_by WHERE r.id = ? AND r.offering_id = ?', [$runId, $offeringId])->fetch();
    if (!$r) return null;
    $d = json_decode($r['detail'], true);
    // JSON turns integer keys into strings; restore them
    $fix = function ($a) use (&$fix) { if (!is_array($a)) return $a; $o = []; foreach ($a as $k => $v) $o[is_numeric($k) ? (int)$k : $k] = $fix($v); return $o; };
    return $fix($d) + ['run' => $r];
}

/** The report tables of a run, in the format used by table_html() / table_word(). */
function attainment_tables(array $R): array
{
    $cos = array_map(fn($c) => (int)$c['co_no'], $R['cos']);
    $cell = fn($t, $c = '') => ['t' => (string)$t, 'c' => $c];
    $v = fn($x) => $x === null ? '–' : number_format((float)$x, 2);

    $byTool = ['head' => array_merge(['Assessment tool', 'Weight'], array_map(fn($k) => "CO$k", $cos)), 'rows' => []];
    foreach (attainment_rows($R['tree']) as [$depth, $label, $weight, $vals, $group, $tool, $missing]) {
        $name = str_repeat("\u{00A0}\u{00A0}\u{00A0}\u{00A0}", max(0, $depth - 1)) . ($depth === 0 ? 'Final CO attainment' : $label) . ($tool && $tool !== $label ? " ($tool)" : '') . ($missing ? ' — no marks yet' : '');
        $row = [$cell($name, 'txt' . ($group ? ' grp' : '')), $cell($weight === null ? '' : num($weight), 'c')];
        foreach ($cos as $k) $row[] = $cell($v($vals[$k] ?? null), $group ? 'val' : 'c');
        $byTool['rows'][] = $row;
    }

    $coT = ['head' => ['CO', 'Direct', 'Indirect', 'Final attainment'], 'rows' => []];
    foreach ($R['co'] as $k => $c) $coT['rows'][] = [$cell("CO$k", 'co'), $cell($v($c['direct']), 'c'), $cell($v($c['indirect']), 'c'), $cell($v($c['final']), 'val')];

    $used = array_values(array_filter($R['codes'], fn($code) => $R['po']['target'][$code] !== null));
    $poT = ['head' => array_merge(['CO'], $used), 'rows' => []];
    foreach ($R['co'] as $k => $c) {
        if ($c['final'] === null) continue;
        $row = [$cell("CO$k", 'co')];
        foreach ($used as $code) { $x = $R['po']['cells'][$k][$code] ?? null; $row[] = $cell($x === null ? '-' : number_format((float)$x, 2), 'c'); }
        $poT['rows'][] = $row;
    }
    $tRow = [$cell('Target', 'co')]; $aRow = [$cell('Attained', 'co')]; $sRow = [$cell('Status', 'co')];
    foreach ($used as $code) {
        $t = $R['po']['target'][$code]; $a = $R['po']['attainment'][$code];
        $tRow[] = $cell(number_format((float)$t, 2), 'c');
        $aRow[] = $cell($a === null ? '-' : number_format((float)$a, 2), 'val');
        $sRow[] = $cell($a !== null && $a >= $t ? 'Met' : 'Not met', $a !== null && $a >= $t ? 'c ok' : 'c bad');
    }
    $poT['rows'][] = $tRow; $poT['rows'][] = $aRow; $poT['rows'][] = $sRow;
    return ['byTool' => $byTool, 'co' => $coT, 'po' => $poT, 'used' => $used];
}

/**
 * Each division's final attainment beside a combined run: ['co' => table, 'po' => table] (table_html format),
 * or null when no division has a final run yet.
 */
function division_comparison(int $offeringId, array $R): ?array
{
    $runs = [];
    foreach (array_keys(divisions_of($offeringId)) as $d) {
        $id = (int)q('SELECT id FROM attainment_runs WHERE offering_id = ? AND division = ? AND is_final = 1', [$offeringId, (string)$d])->fetchColumn();
        $runs[(string)$d] = $id ? load_run($offeringId, $id) : null;
    }
    if (!array_filter($runs)) return null;
    $cell = fn($t, $c = 'c') => ['t' => (string)$t, 'c' => $c];
    $v = fn($x) => $x === null ? '–' : number_format((float)$x, 2);
    $co = ['head' => array_merge(['CO'], array_map(fn($d) => "Division $d", array_keys($runs)), ['Combined']), 'rows' => []];
    foreach ($R['co'] as $k => $c) {
        $row = [$cell("CO$k", 'co')];
        foreach ($runs as $r) $row[] = $cell($r ? $v($r['co'][$k]['final'] ?? null) : 'not final');
        $row[] = $cell($v($c['final']), 'val');
        $co['rows'][] = $row;
    }
    $used = array_values(array_filter($R['codes'], fn($code) => $R['po']['target'][$code] !== null));
    $po = null;
    if ($used) {
        $po = ['head' => array_merge(['PO / PSO attained'], $used), 'rows' => []];
        foreach ($runs as $d => $r) {
            $row = [$cell("Division $d", 'co')];
            foreach ($used as $code) $row[] = $cell($r ? $v($r['po']['attainment'][$code] ?? null) : '–');
            $po['rows'][] = $row;
        }
        $row = [$cell('Combined', 'co')]; foreach ($used as $code) $row[] = $cell($v($R['po']['attainment'][$code]), 'val'); $po['rows'][] = $row;
        $row = [$cell('Target', 'co')]; foreach ($used as $code) $row[] = $cell($v($R['po']['target'][$code])); $po['rows'][] = $row;
    }
    return ['co' => $co, 'po' => $po];
}
