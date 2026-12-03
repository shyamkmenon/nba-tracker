<?php
// Runs the PHP module's MappingReport.php on a fixture (JSON on stdin) with the database functions replaced.
$F = json_decode(stream_get_contents(STDIN), true);
function e($s) { return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function cos_of($id) { global $F; return $F['cos']; }
function outcome_tree($set) { global $F; return $F['tree']; }
function mapping_matrix($id) { global $F; $m = []; foreach ($F['cells'] as $c) $m[$c['co_id']][$c['outcome_id']] = $c; return $m; }
function wk_list($set) { global $F; return $F['wks']; }
function po_wk($set) { global $F; $m = []; foreach ($F['tree'] as $o) if ($o['type'] === 'PO' && $o['wks']) $m[(int)$o['id']] = $o['wks']; return $m; }
function co_wk_map($id) { global $F; $m = []; foreach ($F['cos'] as $c) if ($c['wks']) $m[(int)$c['id']] = $c['wks']; return $m; }
function wk_suggests(array $coWk, array $poWk, int $coId, int $outcomeId): bool { return (bool)array_intersect($coWk[$coId] ?? [], $poWk[$outcomeId] ?? []); }
function pi_count(array $outcome): int { return array_sum(array_map(fn($c) => count($c['pis']), $outcome['competencies'])); }
require __DIR__ . '/php-reference/MappingReport.php';
$R = mapping_report(['id' => 1, 'outcome_set_id' => 1]);
echo json_encode(['final' => $R['final'], 'wkT' => $R['wkT'], 'wkPo' => $R['wkPo'], 'str' => $R['str'], 'just' => $R['just'], 'flags' => $R['flags'],
  'word' => [table_word($R['final'], true), table_word($R['wkT']), table_word($R['str']), table_word($R['just'])]]);
