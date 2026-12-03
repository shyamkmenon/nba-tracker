<?php
// Copied from public/course/assessment.php (form_rows, form_answers, validate_rows).
const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'];
/** Read the question rows of a form: [key => [qno, option, cos[], max, group, include, id]] */
function form_rows(array $post): array
{
    $rows = [];
    foreach ((array)($post['q'] ?? []) as $k => $r) {
        $qno = strtolower(preg_replace('/\s+/', '', (string)($r['qno'] ?? '')));
        $rows[$k] = [
            'id'      => (int)($r['id'] ?? 0),
            'header'  => (string)($r['header'] ?? ''),
            'qno'     => $qno,
            'option'  => trim((string)($r['option'] ?? '')) !== '' ? trim((string)$r['option']) : LmsCsv::option($qno),
            'cos'     => array_values(array_unique(array_map('intval', (array)($r['cos'] ?? [])))),
            'max'     => (float)($r['max'] ?? 0),
            'group'   => in_array($r['group'] ?? '', GROUPS, true) ? $r['group'] : '',
            'include' => !empty($r['include']),
            'remove'  => !empty($r['remove']),
        ];
    }
    return $rows;
}
function form_answers(array $post): array
{
    $ans = [];
    foreach (GROUPS as $g) $ans[$g] = max(1, (int)($post['g'][$g] ?? 1));
    return $ans;
}
/** Problems that must be fixed before saving. */
function validate_rows(array $rows, int $coCount, array $answers): array
{
    $err = []; $seen = []; $opts = [];
    foreach ($rows as $r) {
        if (!$r['include'] || $r['remove']) continue;
        $name = $r['qno'] !== '' ? 'Q' . $r['qno'] : ($r['header'] ?: 'a question');
        if ($r['qno'] === '') $err[] = "A question number is missing ($name).";
        elseif (isset($seen[$r['qno']])) $err[] = "Question {$r['qno']} appears twice.";
        $seen[$r['qno']] = true;
        if (!$r['cos']) $err[] = "$name: choose at least one CO.";
        foreach ($r['cos'] as $c) if ($c < 1 || $c > $coCount) $err[] = "$name: CO$c does not exist in this course (it has $coCount COs).";
        if ($r['max'] <= 0) $err[] = "$name: enter the maximum mark.";
        if ($r['group'] !== '') $opts[$r['group']][$r['option']] = true;
    }
    foreach ($opts as $g => $o) {
        if (count($o) < 2) $err[] = "Choice group $g has only one question option (" . implode(', ', array_keys($o)) . '). A choice group needs at least two, e.g. Q7 and Q8.';
        elseif ($answers[$g] >= count($o)) $err[] = "Choice group $g: students answer {$answers[$g]} of " . count($o) . ' options, so it is not a choice. Lower the "answer" number.';
    }
    return array_values(array_unique($err));
}
