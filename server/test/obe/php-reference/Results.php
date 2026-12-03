<?php
/**
 * University results (grade or end-semester mark) and the course exit survey.
 */
declare(strict_types=1);

const RESULT_ID_WORDS = ['register', 'reg no', 'reg. no', 'regno', 'admission', 'university no', 'student id', 'roll', 'id'];
const VALID_GRADES = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F', 'FE', 'AB', 'I', 'W'];

/** Which result/survey inputs this offering's template needs: ['university_grade' => leaf, ...] */
function result_inputs(array $off): array
{
    $out = [];
    foreach (template_leaves(offering_template($off)) as $l) {
        $in = $l['input'] ?? 'items';
        if (in_array($in, ['university_grade', 'university_mark', 'survey'], true) && !isset($out[$in])) $out[$in] = $l;
    }
    return $out;
}

/** Every indirect (rating survey) tool of the offering: [tool key => leaf]. The course exit survey has key "survey". */
function survey_tools(array $off): array
{
    $out = [];
    foreach (template_leaves(offering_template($off)) as $l) if (($l['input'] ?? '') === 'survey') $out[$l['key']] = $l;
    return $out;
}

/** Normalise a grade as written in result sheets ("A +", "a+", "Absent" ...). */
function norm_grade(string $g): string
{
    $g = strtoupper(preg_replace('/\s+/', '', $g));
    if (in_array($g, ['ABSENT', 'ABS', 'AB'], true)) return 'AB';
    return $g;
}

/**
 * Look at a results sheet: find the heading row, the student-ID column and the best value column.
 * $kind: 'grade' or 'mark'.  $courseCode: picks the column of this course in a wide sheet (one column per course).
 */
function inspect_result_sheet(array $rows, string $kind, string $courseCode): array
{
    $codeKey = strtoupper(preg_replace('/\s+/', '', $courseCode));
    $best = null;
    foreach (array_slice($rows, 0, 25, true) as $ri => $r) {
        $low = array_map(fn($h) => strtolower(trim((string)$h)), $r);
        $id = null;
        foreach (RESULT_ID_WORDS as $w) { foreach ($low as $i => $h) if ($h !== '' && ($h === $w || str_contains($h, $w))) { $id = $i; break 2; } }
        if ($id === null) continue;
        $val = null; $why = '';
        foreach ($r as $i => $h) if ($i !== $id && $codeKey !== '' && str_contains(strtoupper(preg_replace('/\s+/', '', (string)$h)), $codeKey)) { $val = $i; $why = 'course code'; break; }
        if ($val === null) {
            $words = $kind === 'grade' ? ['grade', 'result'] : ['mark', 'total', 'score', 'ese', 'external'];
            foreach ($low as $i => $h) if ($i !== $id) foreach ($words as $w) if (str_contains($h, $w)) { $val = $i; $why = "heading \"$w\""; break 2; }
        }
        $best = ['header_row' => $ri, 'id_col' => $id, 'val_col' => $val, 'why' => $why, 'headers' => $r];
        break;
    }
    if (!$best) $best = ['header_row' => array_key_first($rows), 'id_col' => 0, 'val_col' => 1, 'why' => '', 'headers' => $rows[array_key_first($rows)]];
    if ($best['val_col'] === null) {           // pick the column whose values look most like grades / marks
        $score = [];
        foreach ($best['headers'] as $i => $_) {
            if ($i === $best['id_col']) continue;
            $n = 0;
            foreach (array_slice($rows, 0, 80, true) as $ri => $r) {
                if ($ri <= $best['header_row']) continue;
                $v = trim((string)($r[$i] ?? ''));
                if ($kind === 'grade' ? in_array(norm_grade($v), VALID_GRADES, true) : is_numeric($v)) $n++;
            }
            $score[$i] = $n;
        }
        arsort($score);
        $best['val_col'] = (int)array_key_first($score); $best['why'] = 'values look like ' . ($kind === 'grade' ? 'grades' : 'marks');
    }
    // maximum mark from the heading, e.g. "ESE (50)" or "Total/100"
    $best['max'] = null;
    if ($kind === 'mark' && preg_match('/[(\[\/]\s*(\d+(?:\.\d+)?)\s*[)\]]?/', (string)($best['headers'][$best['val_col']] ?? ''), $m)) $best['max'] = (float)$m[1];
    return $best;
}

/** Student rows of a results sheet with the chosen columns: [[id, name, value], ...] */
function result_rows(array $rows, int $headerRow, int $idCol, int $valCol, ?int $nameCol): array
{
    $out = [];
    foreach ($rows as $ri => $r) {
        if ($ri <= $headerRow) continue;
        $id = strtoupper(trim((string)($r[$idCol] ?? '')));
        if ($id === '') continue;
        $out[] = ['id' => $id, 'name' => $nameCol !== null ? trim(preg_replace('/\s+/', ' ', (string)($r[$nameCol] ?? ''))) : '', 'value' => trim((string)($r[$valCol] ?? ''))];
    }
    return $out;
}

/** Class list of an offering (or of one division): [REG_NO => student row with its division] */
function class_list(int $offeringId, ?string $div = null): array
{
    $l = [];
    $sql = 'SELECT s.id, s.reg_no, s.name, os.division FROM offering_students os JOIN students s ON s.id = os.student_id WHERE os.offering_id = ?';
    $p = [$offeringId];
    if ($div !== null) { $sql .= ' AND os.division = ?'; $p[] = $div; }
    foreach (q($sql . ' ORDER BY s.reg_no', $p)->fetchAll() as $s) $l[strtoupper($s['reg_no'])] = $s;
    return $l;
}

/** University result summary: one level for the whole course (applies to every CO). */
function university_summary(int $offeringId, string $kind, ?string $div = null): array
{
    $rules = calc_rules();
    $rows = $div === null
        ? q('SELECT grade, mark, max_mark FROM university_results WHERE offering_id = ?', [$offeringId])->fetchAll()
        : q('SELECT r.grade, r.mark, r.max_mark FROM university_results r JOIN offering_students os ON os.offering_id = r.offering_id AND os.student_id = r.student_id WHERE r.offering_id = ? AND os.division = ?', [$offeringId, $div])->fetchAll();
    $vals = [];
    foreach ($rows as $r) {
        if ($kind === 'grade') { if ($r['grade'] !== null && $r['grade'] !== '') $vals[] = Attainment::gradeMark((string)$r['grade'], $rules); }
        elseif ($r['mark'] !== null && (float)$r['max_mark'] > 0) $vals[] = (float)$r['mark'] * 100 / (float)$r['max_mark'];
        elseif ($r['grade'] === 'AB') $vals[] = 0.0;                       // absent for the lab exam
    }
    // same as the Univ Analysis sheet: students with >= target % out of ALL students with a result
    $res = Attainment::item($vals, 100, $rules, count($vals));
    $dist = [];
    if ($kind === 'grade') foreach ($rows as $r) $dist[$r['grade'] ?: '—'] = ($dist[$r['grade'] ?: '—'] ?? 0) + 1;
    return $res + ['students' => count($vals), 'distribution' => $dist];
}

/** Exit survey summary per CO: responses, ratings >= cut-off, %, level. */
function survey_summary(int $offeringId, array $cos, string $tool = 'survey', ?string $div = null): array
{
    $rules = calc_rules(); $out = [];
    foreach ($cos as $c) {
        $sql = 'SELECT rating FROM survey_responses WHERE offering_id = ? AND co_id = ? AND tool_key = ?';
        $p = [$offeringId, $c['id'], $tool];
        if ($div !== null) { $sql .= ' AND division = ?'; $p[] = $div; }
        $ratings = q($sql, $p)->fetchAll(PDO::FETCH_COLUMN);
        $hist = array_fill(1, 5, 0);
        foreach ($ratings as $r) $hist[(int)$r]++;
        $out[(int)$c['co_no']] = Attainment::survey($ratings, $rules) + ['hist' => $hist];
    }
    return $out;
}

/** A rating from a survey cell: "4", "4 - Agree", "Strongly agree (5)" -> 1..5, or null. */
function parse_rating(string $v): ?int
{
    $v = trim($v);
    if ($v === '') return null;
    if (preg_match('/\b([1-5])\b/', $v, $m)) return (int)$m[1];
    $words = ['strongly disagree' => 1, 'disagree' => 2, 'neutral' => 3, 'strongly agree' => 5, 'agree' => 4,
              'very poor' => 1, 'poor' => 2, 'average' => 3, 'excellent' => 5, 'very good' => 4, 'good' => 4];
    $l = strtolower($v);
    foreach ($words as $w => $n) if (str_contains($l, $w)) return $n;
    return null;
}

/** Find the heading row of a survey sheet and which column is which CO. Returns [headerRow, [col => co_no]]. */
function inspect_survey_sheet(array $rows, int $coCount): array
{
    foreach (array_slice($rows, 0, 20, true) as $ri => $r) {
        $map = [];
        foreach ($r as $i => $h) if (preg_match('/(?<![A-Za-z])C\s*O\s*[-_ ]?\s*([1-6])(?!\d)/i', (string)$h, $m) && (int)$m[1] <= $coCount && !in_array((int)$m[1], $map, true)) $map[$i] = (int)$m[1];
        if ($map) return [$ri, $map];
    }
    return [array_key_first($rows), []];
}
