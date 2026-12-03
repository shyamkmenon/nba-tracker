<?php
/**
 * Runs the ORIGINAL PHP OBE functions on test cases and prints the results as JSON.
 * Used by differential.mjs to check that the JavaScript engine gives identical results.
 *   php oracle.php < cases.json > php_results.json
 * cases.json: [{ "fn": "...", "args": [...] }, ...]
 * The PHP files in php-reference/ are copies of the department's PHP OBE module (app/lib).
 */
declare(strict_types=1);
error_reporting(E_ALL & ~E_DEPRECATED & ~E_WARNING);

$RULES = null;
function q() { throw new RuntimeException('no database in this check'); }
function is_mysql() { return false; }
function calc_rules(): array { global $RULES; return $RULES ?? Attainment::DEFAULT_RULES; }
function num($v): string { if ($v === null || $v === '') return ''; return rtrim(rtrim(number_format((float)$v, 2, '.', ''), '0'), '.'); }
function e(?string $s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

$ref = __DIR__ . '/php-reference/';
require $ref . 'Attainment.php';
require $ref . 'ToolTree.php';
require $ref . 'LmsCsv.php';
require $ref . 'Migrate.php';
require $ref . 'Divisions.php';
require $ref . 'CourseData.php';
require $ref . 'Results.php';
require $ref . 'Assessments.php';
require $ref . 'AttainmentRun.php';

/** [[ri, cells], ...] (JavaScript shape) -> [ri => cells] (PHP shape) */
function rows_in(array $entries): array { $o = []; foreach ($entries as [$ri, $cells]) $o[(int)$ri] = $cells; return $o; }
/** PHP shape -> JavaScript shape */
function rows_out(array $rows): array { $o = []; foreach ($rows as $ri => $cells) $o[] = [$ri, array_values($cells)]; return $o; }

function run_case(array $c)
{
    global $RULES;
    $a = $c['args'];
    $rules = function ($r) { return $r === null ? Attainment::DEFAULT_RULES : array_replace(Attainment::DEFAULT_RULES, $r); };
    switch ($c['fn']) {
        case 'xround': return Attainment::xround((float)$a[0], (int)$a[1]);
        case 'num': return num($a[0]);
        case 'item': return Attainment::item($a[0], (float)$a[1], $rules($a[2]), $a[3]);
        case 'assessmentCO': return Attainment::assessmentCO($a[0], (int)$a[1]);
        case 'weighted': return Attainment::weighted($a[0], (int)$a[1], (int)$a[2]);
        case 'applyChoice':
            $qs = []; foreach ($a[1] as [$qid, $q]) $qs[$qid] = $q;     // keep the question order
            return Attainment::applyChoice($a[0], $qs, $a[2]);
        case 'gradeMark': return Attainment::gradeMark((string)$a[0], $rules($a[1]));
        case 'survey': return Attainment::survey($a[0], $rules($a[1]));
        case 'evaluate': return Attainment::evaluate($a[0], $a[1], (int)$a[2]);
        case 'outcomeAttainment': return Attainment::outcomeAttainment($a[0], $a[1], $a[2]);
        case 'assignmentWeights': return Attainment::assignmentWeights((int)$a[0], (float)$a[1]);
        case 'normalizeTemplate': return normalize_template($a[0], (string)$a[1]);
        case 'applyToolEdits':
            [$tree, $errors] = tool_tree_apply($a[0], $a[1], $a[2]);
            return ['tree' => $tree, 'errors' => $errors];
        case 'parseHeader': return LmsCsv::parseHeader((string)$a[0]);
        case 'readLmsFile': return LmsCsv::read($a[0], $a[1]);
        case 'readSheetRows': return rows_out(LmsCsv::rows($a[0], $a[1]));
        case 'mapValue': $RULES = $rules($a[1]); return map_value((float)$a[0]);
        case 'computeMapping':
            // the calculation lines of recompute_mapping(), without the database
            [$cos, $tree, $ticks, $r] = $a; $RULES = $rules($r); $out = [];
            foreach ($cos as $co) foreach ($tree as $o) {
                $n = pi_count($o); $hit = 0;
                foreach ($o['competencies'] as $cc) foreach ($cc['pis'] as $p) if (in_array((int)$co['id'], $ticks[(int)$p['id']] ?? [], true)) $hit++;
                $raw = $n ? $hit * 100 / $n : 0.0;
                $out[(int)$co['id']][(int)$o['id']] = ['strength' => round($raw, 2), 'value' => map_value($raw)];
            }
            return $out;
        case 'wordCount': return word_count($a[0]);
        case 'wkShort': return wk_short((string)$a[0]);
        case 'draftJustification': return draft_justification($a[0], $a[1], $a[2], (int)$a[3], (int)$a[4], $a[5]);
        case 'wkAllowedPair':
            // wk_allowed() + pair_allowed() without the database
            [$cos, $coWk, $poWk, $coId, $outId] = $a; $ok = [];
            foreach ($cos as $cc) foreach ($poWk as $po => $wks) if (array_intersect($coWk[(int)$cc['id']] ?? [], $wks)) $ok[(int)$cc['id']][] = (int)$po;
            return ['allowed' => $ok, 'pair' => pair_allowed($ok, $poWk, (int)$coId, (int)$outId), 'suggests' => wk_suggests($coWk, $poWk, (int)$coId, (int)$outId)];
        case 'normGrade': return norm_grade((string)$a[0]);
        case 'parseRating': return parse_rating((string)$a[0]);
        case 'inspectResultSheet': return inspect_result_sheet(rows_in($a[0]), $a[1], $a[2]);
        case 'resultRows': return result_rows(rows_in($a[0]), (int)$a[1], (int)$a[2], (int)$a[3], $a[4]);
        case 'inspectSurveySheet': return inspect_survey_sheet(rows_in($a[0]), (int)$a[1]);
        case 'universitySummary':
            // the calculation lines of university_summary(), without the database
            [$rows, $kind, $r] = $a; $rr = $rules($r); $vals = [];
            foreach ($rows as $x) {
                if ($kind === 'grade') { if ($x['grade'] !== null && $x['grade'] !== '') $vals[] = Attainment::gradeMark((string)$x['grade'], $rr); }
                elseif ($x['mark'] !== null && (float)$x['max_mark'] > 0) $vals[] = (float)$x['mark'] * 100 / (float)$x['max_mark'];
                elseif ($x['grade'] === 'AB') $vals[] = 0.0;
            }
            $res = Attainment::item($vals, 100, $rr, count($vals));
            $dist = [];
            if ($kind === 'grade') foreach ($rows as $x) $dist[$x['grade'] ?: '—'] = ($dist[$x['grade'] ?: '—'] ?? 0) + 1;
            return $res + ['students' => count($vals), 'distribution' => $dist];
        case 'expandTemplate': $notes = []; $t = expand_template($a[0], $a[1], $notes)[0]; return ['tree' => $t, 'notes' => $notes];
        case 'evaluateByCo': return evaluate_by_co($a[0], $a[1], $a[2]);
        case 'combineStatus': return combine_status($a[0]);
        case 'assessmentMaxTotal': return assessment_max_total($a[0], $a[1]);
        case 'assessmentSummary':
            // the calculation lines of assessment_summary(), with items and marks given directly
            [$itemsList, $marks, $coCount, $r] = $a; $RULES = $rules($r); $rulesNow = calc_rules();
            $items = []; foreach ($itemsList as $it) $items[(int)$it['id']] = $it;
            $qmeta = []; $groups = [];
            foreach ($items as $id => $it) {
                $qmeta[$id] = ['option' => $it['option_no'], 'group' => $it['choice_group_id'] ? 'G' . $it['choice_group_id'] : null];
                if ($it['choice_group_id']) $groups['G' . $it['choice_group_id']] = ['answer' => (int)$it['answer_count']];
            }
            $cols = array_fill_keys(array_keys($items), []);
            foreach ($marks as $row) {
                $full = []; foreach ($items as $id => $_) $full[$id] = $row[$id] ?? null;
                $clean = $groups ? Attainment::applyChoice($full, $qmeta, $groups) : $full;
                foreach ($clean as $id => $m) $cols[$id][] = $m;
            }
            $res = []; $forCo = [];
            foreach ($items as $id => $it) { $x = Attainment::item($cols[$id], (float)$it['max_marks'], $rulesNow); $res[$id] = $x + ['item' => $it]; $forCo[] = ['cos' => $it['cos'], 'level' => $x['level']]; }
            return ['items' => $res, 'co' => Attainment::assessmentCO($forCo, $coCount), 'students' => count($marks)];
    }
    throw new RuntimeException('unknown fn ' . $c['fn']);
}

$cases = json_decode(stream_get_contents(STDIN), true);
$out = [];
foreach ($cases as $c) {
    try { $out[] = ['ok' => run_case($c)]; }
    catch (Throwable $e) { $out[] = ['error' => get_class($e) . ': ' . $e->getMessage()]; }
}
echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR);
