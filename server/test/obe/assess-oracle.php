<?php
// PHP side of scripts/obe-assess-check.mjs: runs the PHP module's form and CSV functions on JSON cases.
require __DIR__ . '/php-reference/LmsCsv.php';
require __DIR__ . '/php-reference/assessment-forms.php';
function num($v): string { if ($v === null || $v === '') return ''; return rtrim(rtrim(number_format((float)$v, 2, '.', ''), '0'), '.'); }
$cases = json_decode(stream_get_contents(STDIN), true);
$out = [];
foreach ($cases as $c) {
    $rows = form_rows(['q' => $c['q']]);
    $ans = form_answers(['g' => $c['g']]);
    $fh = fopen('php://memory', 'w+');
    fputcsv($fh, $c['csv'], ',', '"', '\\');
    rewind($fh); $line = stream_get_contents($fh);
    $hdr = array_map(fn($i) => (ctype_digit($i['qno'][0] ?? '') ? 'Q' : '') . strtoupper($i['qno']) . ' (' . implode(',', array_map(fn($x) => "CO$x", $i['cos'])) . ') [' . num($i['max_marks']) . ']', $c['items']);
    $out[] = ['rows' => array_values($rows), 'answers' => $ans, 'errors' => validate_rows($rows, $c['coCount'], $ans), 'csv' => $line, 'hdr' => $hdr];
}
echo json_encode($out);
