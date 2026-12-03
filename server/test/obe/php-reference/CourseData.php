<?php
/**
 * Data helpers for one course offering: COs, outcomes, PIs, WKs and the CO-PO/PSO mapping.
 * Used by the faculty pages in public/course/.
 */
declare(strict_types=1);

/** The offering with its course, category and year; null if not found. */
function offering_load(int $id): ?array
{
    $o = q('SELECT o.*, c.code, c.name, c.ltpc, c.semester_no AS course_sem, cc.name AS category, cc.code AS category_code,
                   y.label AS year_label, s.name AS scheme
            FROM course_offerings o
            JOIN courses c ON c.id = o.course_id
            JOIN course_categories cc ON cc.id = o.category_id
            JOIN academic_years y ON y.id = o.academic_year_id
            LEFT JOIN schemes s ON s.id = c.scheme_id
            WHERE o.id = ?', [$id])->fetch();
    if (!$o) return null;
    $o['faculty'] = q('SELECT u.id, u.full_name, u.designation, f.role FROM offering_faculty f JOIN users u ON u.id = f.user_id WHERE f.offering_id = ? ORDER BY f.role, u.full_name', [$id])->fetchAll();
    return $o;
}

/** Open a course page: checks login, access, and returns the offering (stops with 403/404 otherwise). */
function course_page(): array
{
    $user = require_login();
    $id = (int)($_GET['id'] ?? $_POST['id'] ?? 0);
    $off = offering_load($id);
    if (!$off) { http_response_code(404); exit('Course offering not found.'); }
    if (!can_access_offering($id)) { http_response_code(403); exit('You are not assigned to this course.'); }
    return [$user, $off];
}

/** Can the current user change this offering? (No after the admin locks it.) */
function can_edit(array $off): bool { return !$off['is_locked']; }

function cos_of(int $offeringId): array
{
    return q('SELECT * FROM course_outcomes WHERE offering_id = ? ORDER BY co_no', [$offeringId])->fetchAll();
}

/** Outcomes of a set, each with competencies and PIs.  $type: 'PO', 'PSO' or null for both. */
function outcome_tree(int $setId, ?string $type = null): array
{
    $sql = 'SELECT * FROM outcomes WHERE set_id = ?' . ($type ? ' AND type = ?' : " AND type IN ('PO','PSO')") . ' ORDER BY type, sort_order, id';
    $outs = q($sql, $type ? [$setId, $type] : [$setId])->fetchAll();
    // PO before PSO
    usort($outs, fn($a, $b) => [$a['type'] === 'PSO', (int)$a['sort_order'], (int)$a['id']] <=> [$b['type'] === 'PSO', (int)$b['sort_order'], (int)$b['id']]);
    $byId = [];
    foreach ($outs as $o) { $o['competencies'] = []; $byId[$o['id']] = $o; }
    if (!$byId) return [];
    $in = implode(',', array_map('intval', array_keys($byId)));
    $comps = [];
    foreach (q("SELECT * FROM competencies WHERE outcome_id IN ($in) ORDER BY sort_order, id")->fetchAll() as $c) { $c['pis'] = []; $comps[$c['id']] = $c; }
    if ($comps) {
        $cin = implode(',', array_map('intval', array_keys($comps)));
        foreach (q("SELECT * FROM performance_indicators WHERE competency_id IN ($cin) ORDER BY sort_order, id")->fetchAll() as $p) $comps[$p['competency_id']]['pis'][] = $p;
    }
    foreach ($comps as $c) $byId[$c['outcome_id']]['competencies'][] = $c;
    return array_values($byId);
}
function pi_count(array $outcome): int { return array_sum(array_map(fn($c) => count($c['pis']), $outcome['competencies'])); }

function wk_list(int $setId): array { return q('SELECT * FROM wk_profiles WHERE set_id = ? ORDER BY sort_order', [$setId])->fetchAll(); }

/** [outcome_id => [wk_id, ...]] */
function po_wk(int $setId): array
{
    $m = [];
    foreach (q('SELECT ow.outcome_id, ow.wk_id FROM outcome_wk ow JOIN outcomes o ON o.id = ow.outcome_id WHERE o.set_id = ?', [$setId])->fetchAll() as $r) $m[(int)$r['outcome_id']][] = (int)$r['wk_id'];
    return $m;
}

/** [co_id => [wk_id, ...]] */
function co_wk_map(int $offeringId): array
{
    $m = [];
    foreach (q('SELECT cw.co_id, cw.wk_id FROM co_wk cw JOIN course_outcomes c ON c.id = cw.co_id WHERE c.offering_id = ?', [$offeringId])->fetchAll() as $r) $m[(int)$r['co_id']][] = (int)$r['wk_id'];
    return $m;
}

/** [pi_id => [co_id, ...]] */
function co_pi_map(int $offeringId): array
{
    $m = [];
    foreach (q('SELECT cp.co_id, cp.pi_id FROM co_pi cp JOIN course_outcomes c ON c.id = cp.co_id WHERE c.offering_id = ?', [$offeringId])->fetchAll() as $r) $m[(int)$r['pi_id']][] = (int)$r['co_id'];
    return $m;
}

/** Strength % -> mapping value 1/2/3, or null below the first limit. Limits from Calculation rules. */
function map_value(float $strength): ?int
{
    $lv = calc_rules()['map_levels'] ?? [10, 33, 67];
    if ($strength < $lv[0]) return null;
    if ($strength <= $lv[1]) return !empty(calc_rules()['ignore_low_mapping']) ? null : 1;
    if ($strength <= $lv[2]) return 2;
    return 3;
}

/**
 * Recalculate co_outcome_map from the PI ticks (keeps existing justifications).
 * Returns [co_id][outcome_id] => ['strength' => %, 'value' => 1|2|3|null].
 */
function recompute_mapping(array $off): array
{
    $tree = outcome_tree((int)$off['outcome_set_id']);
    $cos = cos_of((int)$off['id']);
    $ticks = co_pi_map((int)$off['id']);
    $out = [];
    foreach ($cos as $co) {
        foreach ($tree as $o) {
            $n = pi_count($o); $hit = 0;
            foreach ($o['competencies'] as $c) foreach ($c['pis'] as $p) if (in_array((int)$co['id'], $ticks[(int)$p['id']] ?? [], true)) $hit++;
            $raw = $n ? $hit * 100 / $n : 0.0;
            $s = round($raw, 2);
            $v = map_value($raw);          // decide on the exact %, as Excel does
            upsert('co_outcome_map', ['co_id' => $co['id'], 'outcome_id' => $o['id'], 'strength_pct' => $s, 'map_value' => $v, 'updated_at' => date('Y-m-d H:i:s')], ['co_id', 'outcome_id']);
            $out[(int)$co['id']][(int)$o['id']] = ['strength' => $s, 'value' => $v];
        }
    }
    return $out;
}

/** Refresh stored values (after a rule change), unless the admin has locked the course. */
function refresh_mapping(array $off): void
{
    if (!$off['is_locked'] && cos_of((int)$off['id'])) recompute_mapping($off);
}

/** Stored mapping: [co_id][outcome_id] => row (strength_pct, map_value, justification). */
function mapping_matrix(int $offeringId): array
{
    $m = [];
    foreach (q('SELECT m.* FROM co_outcome_map m JOIN course_outcomes c ON c.id = m.co_id WHERE c.offering_id = ?', [$offeringId])->fetchAll() as $r) $m[(int)$r['co_id']][(int)$r['outcome_id']] = $r;
    return $m;
}

/** Does the WK mapping suggest a link between this CO and this PO? */
function wk_suggests(array $coWk, array $poWk, int $coId, int $outcomeId): bool
{
    return (bool)array_intersect($coWk[$coId] ?? [], $poWk[$outcomeId] ?? []);
}

/** Words in a justification (used for the 25-word minimum). */
function word_count(?string $s): int { return count(preg_split('/\s+/u', trim((string)$s), -1, PREG_SPLIT_NO_EMPTY)); }
const MIN_JUSTIFICATION_WORDS = 25;

/** Non-blank mapping cells that still need a justification. */
function missing_justifications(int $offeringId): int
{
    $n = 0;
    foreach (q('SELECT m.justification FROM co_outcome_map m JOIN course_outcomes c ON c.id = m.co_id WHERE c.offering_id = ? AND m.map_value IS NOT NULL', [$offeringId])->fetchAll() as $r) {
        if (word_count($r['justification']) < MIN_JUSTIFICATION_WORDS) $n++;
    }
    return $n;
}

/** Status of each checklist step: [akey => row]. */
function checklist(int $offeringId): array
{
    $rows = q('SELECT a.akey, a.label, a.sort_order, COALESCE(s.status, \'not_started\') AS status, s.remarks, s.updated_at, u.full_name AS updated_by_name
               FROM activities a LEFT JOIN offering_activity s ON s.akey = a.akey AND s.offering_id = ?
               LEFT JOIN users u ON u.id = s.updated_by ORDER BY a.sort_order', [$offeringId])->fetchAll();
    return array_column($rows, null, 'akey');
}
function status_of(int $offeringId, string $akey, ?string $div = null): string
{
    if ($div !== null && in_array($akey, DIVISION_KEYS, true)) return div_status($offeringId, $div, $akey);
    return (string)(q('SELECT status FROM offering_activity WHERE offering_id = ? AND akey = ?', [$offeringId, $akey])->fetchColumn() ?: 'not_started');
}
const STATUS_LABELS = ['not_started' => 'Not started', 'in_progress' => 'In progress', 'submitted' => 'Submitted', 'approved' => 'Approved', 'returned' => 'Returned'];

/** After a change: move a submitted/approved/returned step back to "in progress". */
function touch_step(int $offeringId, string $akey, ?string $div = null): void
{
    if ($div !== null && in_array($akey, DIVISION_KEYS, true)) { touch_division_step($offeringId, $div, $akey); return; }
    $cur = q('SELECT status, remarks FROM offering_activity WHERE offering_id = ? AND akey = ?', [$offeringId, $akey])->fetch();
    if (($cur['status'] ?? '') !== 'in_progress') set_activity($offeringId, $akey, 'in_progress', $cur['remarks'] ?? null);
}

/* ---------------------------------------------------------------------------
 * The faculty steps of a course, in order, grouped as in the course file.
 * page => [label, group, checklist keys]
 * ------------------------------------------------------------------------ */
const COURSE_STEPS = [
    'details'    => ['Course details and COs', 'Outcomes and mapping', ['course_info', 'cos']],
    'wk'         => ['CO–WK mapping', 'Outcomes and mapping', ['co_wk']],
    'po'         => ['CO–PO mapping', 'Outcomes and mapping', ['co_pi_po']],
    'pso'        => ['CO–PSO mapping', 'Outcomes and mapping', ['co_pi_pso']],
    'justify'    => ['Justification', 'Outcomes and mapping', ['justification']],
    'final'      => ['Final mapping table', 'Outcomes and mapping', []],
    'docs'       => ['Syllabus and course plans', 'Course documents', ['syllabus', 'proposed_plan', 'actual_plan']],
    'tools'      => ['Tools and weights', 'Assessment', []],
    'assess'     => ['Assessments and marks', 'Assessment', ['assessments', 'marks']],
    'results'    => ['University result and survey', 'Assessment', ['university', 'exit_survey']],
    'attainment' => ['Attainment', 'Attainment', ['division_attainment', 'attainment']],
    'gaps'       => ['Gap analysis', 'Attainment', ['improvement']],
];

/** Who does each page: the coordinator ('course'), each division ('division'), or both ('mixed'). */
const PAGE_OWNER = ['details' => 'course', 'wk' => 'course', 'po' => 'course', 'pso' => 'course', 'justify' => 'course', 'final' => 'course',
    'docs' => 'mixed', 'tools' => 'course', 'assess' => 'mixed', 'results' => 'division', 'attainment' => 'mixed', 'gaps' => 'course'];

/** Checklist keys that apply to this offering (e.g. a seminar has no university result). */
function applicable_akeys(array $off): array
{
    $in = result_inputs($off);
    $all = q('SELECT akey FROM activities ORDER BY sort_order')->fetchAll(PDO::FETCH_COLUMN);
    return array_values(array_filter($all, function ($k) use ($in, $off) {
        if ($k === 'university') return isset($in['university_grade']) || isset($in['university_mark']);
        if ($k === 'exit_survey') return isset($in['survey']);
        if (in_array($k, ['assessments', 'marks'], true)) return (bool)item_leaves($off);
        if ($k === 'division_attainment') return count(divisions_of((int)$off['id'])) > 1;   // one division: the course attainment is the division's
        return true;
    }));
}

/** Steps of this offering with an overall status each, plus the progress %. */
function course_progress(array $off): array
{
    $st = array_column(checklist((int)$off['id']), 'status', 'akey');
    $app = applicable_akeys($off);
    $steps = [];
    foreach (COURSE_STEPS as $page => [$label, $group, $keys]) {
        $keys = array_values(array_intersect($keys, $app));
        if ($page === 'results') {
            if (!$keys) continue;
            $label = count($keys) === 2 ? 'University result and survey' : (in_array('exit_survey', $keys, true) ? 'Course exit survey' : 'University result');
        }
        if ($page === 'assess' && !$keys) continue;
        $ss = array_map(fn($k) => $st[$k] ?? 'not_started', $keys);
        if ($page === 'tools') $ss = [$off['template_snapshot'] ? 'submitted' : 'not_started'];
        if ($page === 'final') $ss = [in_array($st['justification'] ?? '', ['submitted', 'approved'], true) ? 'submitted' : (($st['co_pi_po'] ?? 'not_started') === 'not_started' ? 'not_started' : 'in_progress')];
        if (in_array('returned', $ss, true)) $s = 'returned';
        elseif ($ss && !array_diff($ss, ['approved'])) $s = 'approved';
        elseif ($ss && !array_diff($ss, ['approved', 'submitted'])) $s = 'submitted';
        elseif (array_diff($ss, ['not_started'])) $s = 'in_progress';
        else $s = 'not_started';
        $steps[$page] = ['label' => $label, 'group' => $group, 'keys' => $keys, 'status' => $s];
    }
    $done = count(array_filter($app, fn($k) => in_array($st[$k] ?? '', ['submitted', 'approved'], true)));
    return ['steps' => $steps, 'done' => $done, 'total' => count($app), 'pct' => count($app) ? (int)round($done * 100 / count($app)) : 0];
}

/** The page that follows $page in this offering's sequence (null at the end). */
function next_step(array $off, string $page): ?string
{
    $pages = array_keys(course_progress($off)['steps']);
    $i = array_search($page, $pages, true);
    return $i === false ? null : ($pages[$i + 1] ?? null);
}

/** After a completed save: go to the next step (or stay, if there is none). */
function continue_to(array $off, string $page): void
{
    $next = next_step($off, $page);
    redirect('course/' . ($next ?? 'index') . '.php?id=' . (int)$off['id']);
}

/**
 * CO-PO pairs the CO-WK step allows: [co_id => [outcome_id, ...]] for POs that have WK links.
 * POs without any WK link in the NBA rules (e.g. PO8-PO10) are not limited and are not listed.
 */
function wk_allowed(int $offeringId, int $setId): array
{
    $coWk = co_wk_map($offeringId); $poWk = po_wk($setId); $ok = [];
    foreach (cos_of($offeringId) as $c) foreach ($poWk as $po => $wks) if (array_intersect($coWk[(int)$c['id']] ?? [], $wks)) $ok[(int)$c['id']][] = (int)$po;
    return $ok;
}
/** Is ticking this CO for this outcome allowed? (PSOs and POs without WK links: always.) */
function pair_allowed(array $allowed, array $poWk, int $coId, int $outcomeId): bool
{
    return empty($poWk[$outcomeId]) || in_array($outcomeId, $allowed[$coId] ?? [], true);
}
/** Remove PI ticks the CO-WK step no longer supports. Returns how many were removed. */
function prune_unsupported_ticks(array $off): int
{
    $oid = (int)$off['id']; $set = (int)$off['outcome_set_id'];
    $poWk = po_wk($set); $allowed = wk_allowed($oid, $set); $n = 0;
    foreach (q('SELECT cp.co_id, cp.pi_id, c.outcome_id FROM co_pi cp JOIN course_outcomes co ON co.id = cp.co_id
                JOIN performance_indicators p ON p.id = cp.pi_id JOIN competencies c ON c.id = p.competency_id WHERE co.offering_id = ?', [$oid])->fetchAll() as $r) {
        if (!pair_allowed($allowed, $poWk, (int)$r['co_id'], (int)$r['outcome_id'])) { q('DELETE FROM co_pi WHERE co_id = ? AND pi_id = ?', [$r['co_id'], $r['pi_id']]); $n++; }
    }
    if ($n) recompute_mapping($off);
    return $n;
}

/** Short name of a WK for sentences: its first phrase, lower-cased. */
function wk_short(string $statement): string
{
    $s = trim(preg_split('/[(:;]|, (that|which|including)\b/', $statement)[0]);
    $w = preg_split('/\s+/', $s);
    if (count($w) > 7) $s = implode(' ', array_slice($w, 0, 7)) . ' …';
    return lcfirst(rtrim($s, '. ,'));
}

/**
 * A first draft of the justification for one CO-PO/PSO cell, for the faculty member to edit.
 * Built from the CO, the outcome, the ticked PIs, the mapping strength and the supporting WKs.
 */
function draft_justification(array $co, array $o, array $pis, int $value, int $totalPis, array $wkTexts): string
{
    $lc = fn(string $s) => lcfirst(rtrim(trim(preg_replace('/\s+/', ' ', $s)), '.'));
    $level = $value === 3 ? 'high' : ($value === 2 ? 'medium' : 'low');
    $name = $o['code'] . ($o['title'] ? ' (' . $o['title'] . ')' : '');
    $t = 'CO' . $co['co_no'] . ' – ' . $lc($co['statement']) . ' – is mapped to ' . $name . " with a $level correlation (value $value), "
       . 'as it addresses ' . count($pis) . ' of the ' . $totalPis . ' performance indicators of this outcome. ';
    $acts = array_map(fn($p) => $lc($p['statement']), array_slice($pis, 0, 3));
    if ($acts) {
        $last = array_pop($acts);
        $t .= 'While achieving this CO, students ' . ($acts ? implode('; ', $acts) . '; and ' : '') . $last
            . ' (PI ' . implode(', ', array_map(fn($p) => $p['code'], array_slice($pis, 0, 3))) . ')' . (count($pis) > 3 ? ', among others' : '') . '. ';
    }
    if ($wkTexts) {
        $parts = array_map(fn($k, $v) => "$k ($v)", array_keys($wkTexts), $wkTexts);
        $last = array_pop($parts);
        $t .= 'The CO draws on ' . ($parts ? implode(', ', $parts) . ' and ' : '') . $last . ', which the NBA links to ' . $o['code'] . '.';
    } elseif ($o['type'] === 'PSO') {
        $t .= 'This supports the programme-specific outcome through the course content and its assessments.';
    }
    return trim($t);
}
