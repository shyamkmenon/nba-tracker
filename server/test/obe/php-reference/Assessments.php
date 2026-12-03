<?php
/**
 * Assessments of an offering: internal exams, assignments, experiments, reviews ...
 * Which assessments a course has comes from its category template (leaves with input "items").
 */
declare(strict_types=1);

/** The template used by an offering (frozen copy once attainment has run, else the category's). */
function offering_template(array $off): array
{
    $json = $off['template_snapshot'] ?: q('SELECT template FROM course_categories WHERE id = ?', [$off['category_id']])->fetchColumn();
    return json_decode((string)$json, true) ?: ['label' => 'CO attainment', 'children' => []];
}

/** All leaves (tools) of a template, with the path of group labels above them. */
function template_leaves(array $node, array $path = []): array
{
    if (empty($node['children'])) return [$node + ['path' => $path]];
    $out = [];
    foreach ($node['children'] as $ch) $out = array_merge($out, template_leaves($ch, array_merge($path, [$node['label']])));
    return $out;
}

/** Only the tools that take question/rubric marks (internal exams, assignments, reviews ...). */
function item_leaves(array $off): array
{
    return array_values(array_filter(template_leaves(offering_template($off)), fn($l) => ($l['input'] ?? 'items') === 'items'));
}

function assessment_load(int $offeringId, int $aid): ?array
{
    $a = q('SELECT * FROM assessments WHERE id = ? AND offering_id = ?', [$aid, $offeringId])->fetch();
    return $a ?: null;
}

/** Items with their CO numbers and choice group: [item_id => row + cos[] + group_label + answer_count]. */
function assessment_items(int $aid): array
{
    $items = [];
    foreach (q('SELECT i.*, g.label AS group_label, g.answer_count FROM assessment_items i LEFT JOIN choice_groups g ON g.id = i.choice_group_id
                WHERE i.assessment_id = ? ORDER BY i.sort_order, i.id', [$aid])->fetchAll() as $r) { $r['cos'] = []; $items[(int)$r['id']] = $r; }
    if ($items) {
        foreach (q('SELECT ic.item_id, c.co_no FROM item_cos ic JOIN course_outcomes c ON c.id = ic.co_id WHERE ic.item_id IN (' . implode(',', array_keys($items)) . ') ORDER BY c.co_no')->fetchAll() as $r) {
            $items[(int)$r['item_id']]['cos'][] = (int)$r['co_no'];
        }
    }
    return $items;
}

/** Marks as [student_id => [item_id => mark|null]], plus the student list. $div: only that division's students. */
function assessment_marks(int $aid, ?string $div = null): array
{
    $marks = []; $students = [];
    $sql = 'SELECT m.student_id, m.item_id, m.mark, s.reg_no, s.name FROM marks m JOIN assessment_items i ON i.id = m.item_id JOIN students s ON s.id = m.student_id';
    $p = [$aid];
    if ($div !== null) { $sql .= ' JOIN assessments a ON a.id = i.assessment_id JOIN offering_students os ON os.offering_id = a.offering_id AND os.student_id = m.student_id AND os.division = ?'; array_unshift($p, $div); }
    foreach (q($sql . ' WHERE i.assessment_id = ? ORDER BY s.reg_no', $p)->fetchAll() as $r) {
        $marks[(int)$r['student_id']][(int)$r['item_id']] = $r['mark'] === null ? null : (float)$r['mark'];
        $students[(int)$r['student_id']] = ['reg_no' => $r['reg_no'], 'name' => $r['name']];
    }
    return [$marks, $students];
}

/**
 * Per-question result and per-CO value of one assessment (Steps 1 and 2 of the guide).
 * Choice questions: for each student only the option(s) actually answered are counted.
 */
function assessment_summary(int $aid, int $coCount, ?string $div = null): array
{
    $items = assessment_items($aid);
    [$marks] = assessment_marks($aid, $div);
    $rules = calc_rules();
    $qmeta = []; $groups = [];
    foreach ($items as $id => $it) {
        $qmeta[$id] = ['option' => $it['option_no'], 'group' => $it['choice_group_id'] ? 'G' . $it['choice_group_id'] : null];
        if ($it['choice_group_id']) $groups['G' . $it['choice_group_id']] = ['answer' => (int)$it['answer_count']];
    }
    $cols = array_fill_keys(array_keys($items), []);
    foreach ($marks as $row) {
        $full = [];
        foreach ($items as $id => $_) $full[$id] = $row[$id] ?? null;
        $clean = $groups ? Attainment::applyChoice($full, $qmeta, $groups) : $full;
        foreach ($clean as $id => $m) $cols[$id][] = $m;
    }
    $res = []; $forCo = [];
    foreach ($items as $id => $it) {
        $r = Attainment::item($cols[$id], (float)$it['max_marks'], $rules);
        $res[$id] = $r + ['item' => $it];
        $forCo[] = ['cos' => $it['cos'], 'level' => $r['level']];
    }
    return ['items' => $res, 'co' => Attainment::assessmentCO($forCo, $coCount), 'students' => count($marks)];
}

/**
 * Maximum total of an assessment: compulsory questions + the best options of each choice group.
 * $items: [['max' => 5, 'group' => 'B' | null, 'option' => '7'], ...];  $answers: ['B' => 1, ...]
 */
function assessment_max_total(array $items, array $answers): float
{
    $total = 0.0; $opts = [];
    foreach ($items as $it) {
        if (empty($it['group'])) { $total += (float)$it['max']; continue; }
        $opts[$it['group']][$it['option']] = ($opts[$it['group']][$it['option']] ?? 0) + (float)$it['max'];
    }
    foreach ($opts as $g => $o) { rsort($o); $total += array_sum(array_slice($o, 0, max(1, (int)($answers[$g] ?? 1)))); }
    return $total;
}

/** Find or create a student by register number, and enrol them in the offering (in division $div). Returns student id. */
function student_id(int $offeringId, string $regNo, string $name, ?string $div = null): int
{
    $regNo = strtoupper(trim($regNo));
    $id = q('SELECT id FROM students WHERE reg_no = ?', [$regNo])->fetchColumn();
    if ($id) {
        if ($name !== '') q('UPDATE students SET name = ? WHERE id = ? AND name <> ?', [$name, $id, $name]);
    } else {
        q('INSERT INTO students (reg_no, name) VALUES (?,?)', [$regNo, $name !== '' ? $name : $regNo]);
        $id = db()->lastInsertId();
    }
    insert_ignore('offering_students', ['offering_id' => $offeringId, 'student_id' => (int)$id, 'division' => $div ?? (string)(array_key_first(divisions_of($offeringId)) ?? 'A')]);
    if ($div !== null) q('UPDATE offering_students SET division = ? WHERE offering_id = ? AND student_id = ?', [$div, $offeringId, $id]);
    return (int)$id;
}

/** Store a CSV file as evidence (doc_type lms_csv). */
function store_csv_copy(int $offeringId, int $aid, string $tmpPath, string $originalName, int $userId): void
{
    $dir = upload_root() . DIRECTORY_SEPARATOR . $offeringId;
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    $ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) === 'xlsx' ? 'xlsx' : 'csv';
    $stored = bin2hex(random_bytes(16)) . '.' . $ext;
    if (!@copy($tmpPath, $dir . DIRECTORY_SEPARATOR . $stored)) return;   // evidence copy is best-effort
    q('UPDATE course_documents SET is_current = 0 WHERE assessment_id = ? AND doc_type = \'lms_csv\'', [$aid]);
    $ver = (int)q('SELECT COALESCE(MAX(version_no), 0) + 1 FROM course_documents WHERE assessment_id = ? AND doc_type = \'lms_csv\'', [$aid])->fetchColumn();
    q('INSERT INTO course_documents (offering_id, doc_type, assessment_id, original_name, stored_name, mime_type, size_bytes, version_no, is_current, uploaded_by, uploaded_at)
       VALUES (?,\'lms_csv\',?,?,?,?,?,?,1,?,?)',
      [$offeringId, $aid, mb_substr(basename($originalName), 0, 180), $stored, $ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv', (int)filesize($tmpPath), $ver, $userId, date('Y-m-d H:i:s')]);
}

/** Update the checklist steps after a change: set-up (course) and marks (the division, if given). */
function refresh_assessment_steps(int $offeringId, ?string $div = null): void
{
    $n = (int)q('SELECT COUNT(*) FROM assessments WHERE offering_id = ?', [$offeringId])->fetchColumn();
    if ($n) touch_step($offeringId, 'assessments');
    if ($div !== null && q('SELECT 1 FROM assessment_uploads u JOIN assessments a ON a.id = u.assessment_id WHERE a.offering_id = ? AND u.division = ?', [$offeringId, $div])->fetchColumn()) touch_step($offeringId, 'marks', $div);
}

/**
 * Load one division's marks for an assessment: the division's old marks for this assessment are replaced,
 * other divisions are not touched.  $students: rows from LmsCsv::read; $colToItem: [file column => item_id].
 * Returns [students loaded, students moved here from another division].
 */
function load_division_marks(int $offeringId, int $aid, string $div, array $students, array $colToItem, int $userId): array
{
    $items = array_keys(assessment_items($aid));
    $old = division_student_ids($offeringId, $div);
    if ($items && $old) q('DELETE FROM marks WHERE item_id IN (' . implode(',', $items) . ') AND student_id IN (' . implode(',', $old) . ')');
    $n = 0; $moved = 0;
    foreach ($students as $s) {
        if ($s['reg_no'] === '' && $s['name'] === '') continue;
        $reg = $s['reg_no'] !== '' ? $s['reg_no'] : 'NAME-' . strtoupper($s['name']);
        $was = q('SELECT os.division FROM offering_students os JOIN students st ON st.id = os.student_id WHERE os.offering_id = ? AND st.reg_no = ?', [$offeringId, strtoupper(trim($reg))])->fetchColumn();
        if ($was !== false && (string)$was !== $div && count(divisions_of($offeringId)) > 1) $moved++;
        $sid = student_id($offeringId, $reg, $s['name'], $div);
        foreach ($colToItem as $col => $itemId) upsert('marks', ['item_id' => $itemId, 'student_id' => $sid, 'mark' => $s['marks'][$col] ?? null], ['item_id', 'student_id']);
        $n++;
    }
    upsert('assessment_uploads', ['assessment_id' => $aid, 'division' => $div, 'uploaded_by' => $userId, 'uploaded_at' => date('Y-m-d H:i:s'), 'students' => $n], ['assessment_id', 'division']);
    q("UPDATE assessments SET status = 'marks_loaded' WHERE id = ? AND status IN ('draft','configured')", [$aid]);
    return [$n, $moved];
}

/** [assessment_id => [division => upload row]] for an offering. */
function assessment_uploads(int $offeringId): array
{
    $out = [];
    foreach (q('SELECT u.*, us.full_name FROM assessment_uploads u JOIN assessments a ON a.id = u.assessment_id LEFT JOIN users us ON us.id = u.uploaded_by WHERE a.offering_id = ?', [$offeringId])->fetchAll() as $r) $out[(int)$r['assessment_id']][(string)$r['division']] = $r;
    return $out;
}

/**
 * Tools that do not yet reach their minimum number (e.g. Theory: 2 internal exams and at least 2 assignments).
 * $div given: counts assessments with marks of that division; null: assessments with marks of every division;
 * $setupOnly: counts assessments whose questions are set up.  Returns a list of messages.
 */
function tool_shortfalls(array $off, ?string $div = null, bool $setupOnly = false): array
{
    $oid = (int)$off['id']; $out = [];
    $divs = array_map('strval', array_keys(divisions_of($oid)));
    $up = assessment_uploads($oid);
    foreach (item_leaves($off) as $l) {
        $min = (int)($l['min'] ?? 1);
        if ($min <= 0) continue;
        $have = 0;
        foreach (q('SELECT a.id, (SELECT COUNT(*) FROM assessment_items i WHERE i.assessment_id = a.id) AS items FROM assessments a WHERE a.offering_id = ? AND a.component_key = ?', [$oid, $l['key']])->fetchAll() as $a) {
            if ($setupOnly) { if ($a['items']) $have++; continue; }
            $done = array_keys($up[(int)$a['id']] ?? []);
            $done = array_map('strval', $done);
            if ($div !== null ? in_array($div, $done, true) : !array_diff($divs, $done)) $have++;
        }
        if ($have < $min) {
            $what = $setupOnly ? 'with questions set up' : ($div !== null ? "with marks of division $div" : 'with marks of every division');
            $out[] = $l['label'] . ': ' . ($min > 1 ? "at least $min needed" : 'needed') . " $what, found $have.";
        }
    }
    return $out;
}
