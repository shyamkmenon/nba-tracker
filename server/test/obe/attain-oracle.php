<?php
// PHP side of scripts/obe-attain-check.mjs: runs the PHP module's build_attainment() and attainment_tables()
// on JSON cases, with every database function replaced by the case's data.
require __DIR__ . '/php-reference/Attainment.php';
require __DIR__ . '/php-reference/AttainmentRun.php';
$F = null;
function num($v): string { if ($v === null || $v === '') return ''; return rtrim(rtrim(number_format((float)$v, 2, '.', ''), '0'), '.'); }
function cos_of($id) { global $F; return $F['cos']; }
function divisions_of($id) { global $F; return array_fill_keys($F['divisions'], ['full_name' => '']); }
function assessment_uploads($id) { global $F; $o = []; foreach ($F['assessments'] as $a) foreach ($a['uploads'] as $d) $o[$a['id']][$d] = true; return $o; }
function q($sql, $p = []) { global $F; return new class($F['assessments']) { function __construct(public $r) {} function fetchAll() { return $this->r; } }; }
function offering_template($off) { global $F; return $F['template']; }
function assessment_summary($aid, $n, $div) { global $F; return ['co' => $F['assessmentCo'][$aid] ?? []]; }
function result_inputs($off) { global $F; return $F['inputs']; }
function university_summary($oid, $kind, $div) { global $F; return $F['uni'][$kind]; }
function survey_tools($off) { global $F; return $F['surveyTools']; }
function survey_summary($oid, $cos, $tk, $div) { global $F; return $F['surveys'][$tk] ?? []; }
function tool_shortfalls($off, $div) { global $F; return $F['shortfalls']; }
function outcome_tree($set) { global $F; return $F['tree']; }
function mapping_matrix($oid) { global $F; return $F['matrix']; }
function calc_rules() { global $F; return $F['rules']; }
$cases = json_decode(stream_get_contents(STDIN), true);
$out = [];
foreach ($cases as $c) {
    $F = $c;
    $R = build_attainment(['id' => 1, 'outcome_set_id' => 1], $c['div']);
    unset($R['at'], $R['rules'], $R['divisions']);
    $out[] = ['R' => $R, 'T' => attainment_tables($R)];
}
echo json_encode($out);
