<?php
/**
 * One course file per course and year, taught in divisions (A, B, C ...).
 *  - The coordinator owns the shared parts: details, COs, mapping, justification, syllabus,
 *    tools and weights, assessment set-up, gap analysis and the combined attainment.
 *  - Each division's faculty member owns that division's parts: course plans, marks,
 *    university result, exit survey and the division's attainment.
 * The admin can do everything; the coordinator can also act for any division.
 */
declare(strict_types=1);

/** Checklist items done separately by every division. */
const DIVISION_KEYS = ['proposed_plan', 'actual_plan', 'marks', 'university', 'exit_survey', 'division_attainment'];

/** Divisions of an offering: [letter => ['division', 'faculty_id', 'full_name']] */
function divisions_of(int $offeringId): array
{
    $cache = &$GLOBALS['__divisions'];
    if (!isset($cache[$offeringId])) {
        $rows = q('SELECT d.division, d.faculty_id, u.full_name FROM offering_divisions d LEFT JOIN users u ON u.id = d.faculty_id WHERE d.offering_id = ? ORDER BY d.division', [$offeringId])->fetchAll();
        $out = [];
        foreach ($rows as $r) $out[(string)$r['division']] = $r;
        $cache[$offeringId] = $out;
    }
    return $cache[$offeringId];
}

/** 'admin', 'coordinator', 'member' or '' for the current user in this offering. */
function role_in(array $off): string
{
    $u = current_user();
    if (!$u) return '';
    if ($u['role'] === 'admin') return 'admin';
    return (string)q('SELECT role FROM offering_faculty WHERE offering_id = ? AND user_id = ?', [$off['id'], $u['id']])->fetchColumn();
}
function is_coordinator(array $off): bool { return in_array(role_in($off), ['admin', 'coordinator'], true); }

/** Divisions the current user works on (coordinator and admin: all). */
function my_divisions(array $off): array
{
    $all = array_keys(divisions_of((int)$off['id']));
    if (is_coordinator($off)) return array_map('strval', $all);
    $u = current_user();
    return array_values(array_map('strval', array_keys(array_filter(divisions_of((int)$off['id']), fn($d) => (int)$d['faculty_id'] === (int)($u['id'] ?? 0)))));
}

/** May the current user change the shared parts of the course file? */
function can_edit_course(array $off): bool { return !$off['is_locked'] && is_coordinator($off); }

/** May the current user change this division's parts? */
function can_edit_division(array $off, ?string $div): bool
{
    return !$off['is_locked'] && $div !== null && in_array($div, my_divisions($off), true);
}

/**
 * The division the page is working on: ?div=B (or a posted div) if the user may see it,
 * else the one used last for this course, else the user's first division.
 */
function current_division(array $off): ?string
{
    $mine = my_divisions($off);
    $all = array_map('strval', array_keys(divisions_of((int)$off['id'])));
    $want = strtoupper(trim((string)($_POST['div'] ?? $_GET['div'] ?? '')));
    $key = 'div_' . (int)$off['id'];
    if ($want !== '' && in_array($want, $all, true)) { $_SESSION[$key] = $want; return $want; }
    $last = $_SESSION[$key] ?? null;
    if ($last !== null && in_array($last, $all, true)) return $last;
    return $mine[0] ?? ($all[0] ?? null);
}

/** Status of one division's checklist item. */
function div_status(int $offeringId, string $div, string $akey): string
{
    return (string)(q('SELECT status FROM division_activity WHERE offering_id = ? AND division = ? AND akey = ?', [$offeringId, $div, $akey])->fetchColumn() ?: 'not_started');
}

/** [akey => [division => row]] for every division item of the offering. */
function division_checklist(int $offeringId): array
{
    $out = [];
    foreach (q('SELECT d.*, u.full_name AS updated_by_name FROM division_activity d LEFT JOIN users u ON u.id = d.updated_by WHERE d.offering_id = ? ORDER BY d.division', [$offeringId])->fetchAll() as $r) $out[$r['akey']][$r['division']] = $r;
    return $out;
}

/** Record a division's status, then update the course-level status from all divisions. */
function set_division_activity(int $offeringId, string $div, string $akey, string $status, ?string $remarks = null): void
{
    $u = current_user();
    upsert('division_activity', ['offering_id' => $offeringId, 'division' => $div, 'akey' => $akey, 'status' => $status, 'remarks' => $remarks,
                                 'updated_by' => $u['id'] ?? null, 'updated_at' => date('Y-m-d H:i:s')], ['offering_id', 'division', 'akey']);
    log_action($offeringId, "status:$akey:$div", $status);
    sync_division_status($offeringId, $akey);
}
function touch_division_step(int $offeringId, string $div, string $akey): void
{
    $cur = q('SELECT status, remarks FROM division_activity WHERE offering_id = ? AND division = ? AND akey = ?', [$offeringId, $div, $akey])->fetch();
    if (($cur['status'] ?? '') !== 'in_progress') set_division_activity($offeringId, $div, $akey, 'in_progress', $cur['remarks'] ?? null);
}

/** Course-level status of a division item = the combined state of all divisions. */
function combine_status(array $ss): string
{
    if (!$ss) return 'not_started';
    if (in_array('returned', $ss, true)) return 'returned';
    if (!array_diff($ss, ['approved'])) return 'approved';
    if (!array_diff($ss, ['approved', 'submitted'])) return 'submitted';
    if (array_diff($ss, ['not_started'])) return 'in_progress';
    return 'not_started';
}
function sync_division_status(int $offeringId, string $akey): void
{
    $ss = [];
    foreach (array_keys(divisions_of($offeringId)) as $d) $ss[] = div_status($offeringId, (string)$d, $akey);
    $u = current_user();
    upsert('offering_activity', ['offering_id' => $offeringId, 'akey' => $akey, 'status' => combine_status($ss), 'remarks' => null,
                                 'updated_by' => $u['id'] ?? null, 'updated_at' => date('Y-m-d H:i:s')], ['offering_id', 'akey']);
}

/** Make the division checklist rows (after divisions are added). */
function create_division_checklist(int $offeringId): void
{
    foreach (array_keys(divisions_of($offeringId)) as $d) foreach (DIVISION_KEYS as $k) {
        insert_ignore('division_activity', ['offering_id' => $offeringId, 'division' => (string)$d, 'akey' => $k, 'status' => 'not_started', 'updated_at' => date('Y-m-d H:i:s')]);
    }
    foreach (DIVISION_KEYS as $k) sync_division_status($offeringId, $k);
}

/**
 * Save the divisions and coordinator of an offering and rebuild offering_faculty from them.
 * $divs: [letter => faculty_id|null].  Faculty of removed divisions lose access unless still assigned.
 */
function save_divisions(int $offeringId, array $divs, int $coordinator): void
{
    $keep = array_keys($divs);
    foreach (array_keys(divisions_of($offeringId)) as $d) {
        if (!in_array((string)$d, array_map('strval', $keep), true)) {
            q('DELETE FROM offering_divisions WHERE offering_id = ? AND division = ?', [$offeringId, $d]);
            q('DELETE FROM division_activity WHERE offering_id = ? AND division = ?', [$offeringId, $d]);
        }
    }
    foreach ($divs as $d => $fid) upsert('offering_divisions', ['offering_id' => $offeringId, 'division' => (string)$d, 'faculty_id' => $fid ?: null], ['offering_id', 'division']);
    q('DELETE FROM offering_faculty WHERE offering_id = ?', [$offeringId]);
    $ids = array_unique(array_filter(array_map('intval', array_values($divs))));
    if ($coordinator && !in_array($coordinator, $ids, true)) $ids[] = $coordinator;
    foreach ($ids as $uid) q('INSERT INTO offering_faculty (offering_id, user_id, role) VALUES (?,?,?)', [$offeringId, $uid, $uid === $coordinator ? 'coordinator' : 'member']);
    divisions_reset_cache();
    create_division_checklist($offeringId);
}
function divisions_reset_cache(): void { $GLOBALS['__divisions'] = []; }

/** SQL condition (and value) restricting offering_students to one division, for "s.id IN (...)" filters. */
function division_student_ids(int $offeringId, string $div): array
{
    return array_map('intval', q('SELECT student_id FROM offering_students WHERE offering_id = ? AND division = ?', [$offeringId, $div])->fetchAll(PDO::FETCH_COLUMN));
}

/** Name of the faculty member of a division, for headings. */
function division_label(array $off, ?string $div): string
{
    if ($div === null) return 'all divisions';
    $f = divisions_of((int)$off['id'])[$div]['full_name'] ?? null;
    return "division $div" . ($f ? " ($f)" : '');
}
