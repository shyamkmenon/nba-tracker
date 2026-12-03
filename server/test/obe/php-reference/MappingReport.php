<?php
/**
 * Builds the mapping tables of one offering (as plain data), and renders them
 * either for the web page (CSS classes) or for Word (inline styles).
 * A table = ['head' => [text, ...], 'rows' => [[cell, ...], ...]];  cell = ['t' => text, 'c' => class]
 */
declare(strict_types=1);

function mapping_report(array $off): array
{
    $oid = (int)$off['id']; $set = (int)$off['outcome_set_id'];
    $cos = cos_of($oid); $tree = outcome_tree($set); $matrix = mapping_matrix($oid);
    $wks = wk_list($set); $poWk = po_wk($set); $coWk = co_wk_map($oid);
    $pos = array_values(array_filter($tree, fn($o) => $o['type'] === 'PO'));
    $cell = fn($t, $c = '') => ['t' => (string)$t, 'c' => $c];

    // final CO-PO-PSO
    $final = ['head' => array_merge(['CO'], array_map(fn($o) => $o['code'], $tree)), 'rows' => [], 'avg' => []];
    $cols = [];
    foreach ($cos as $c) {
        $r = [$cell('CO' . $c['co_no'], 'co')];
        foreach ($tree as $i => $o) {
            $v = $matrix[(int)$c['id']][(int)$o['id']]['map_value'] ?? null;
            $r[] = $cell($v === null ? '-' : $v, $v ? "val v$v" : 'val');
            if ($v !== null) $cols[$i][] = (int)$v;
        }
        $final['rows'][] = $r;
    }
    $avg = [$cell('Average', 'co')];
    foreach ($tree as $i => $o) $avg[] = $cell(isset($cols[$i]) ? number_format(array_sum($cols[$i]) / count($cols[$i]), 2) : '-', 'val');
    $final['avg'] = $avg;

    // CO-WK
    $wkT = ['head' => array_merge(['CO', 'Course Outcome'], array_map(fn($w) => $w['code'], $wks)), 'rows' => []];
    foreach ($cos as $c) {
        $r = [$cell('CO' . $c['co_no'], 'co'), $cell($c['statement'], 'txt')];
        foreach ($wks as $w) $r[] = $cell(in_array((int)$w['id'], $coWk[(int)$c['id']] ?? [], true) ? 'y' : '', 'c yes');
        $wkT['rows'][] = $r;
    }
    // CO-PO with respect to WK
    $wkPo = ['head' => array_merge(['CO'], array_map(fn($o) => $o['code'], $pos)), 'rows' => []];
    foreach ($cos as $c) {
        $r = [$cell('CO' . $c['co_no'], 'co')];
        foreach ($pos as $o) $r[] = $cell(wk_suggests($coWk, $poWk, (int)$c['id'], (int)$o['id']) ? 'Y' : '', 'c yes');
        $wkPo['rows'][] = $r;
    }
    // strength %
    $str = ['head' => array_merge(['CO'], array_map(fn($o) => $o['code'] . ' (' . pi_count($o) . ' PIs)', $tree)), 'rows' => []];
    foreach ($cos as $c) {
        $r = [$cell('CO' . $c['co_no'], 'co')];
        foreach ($tree as $o) $r[] = $cell(rtrim(rtrim(number_format((float)($matrix[(int)$c['id']][(int)$o['id']]['strength_pct'] ?? 0), 1), '0'), '.'), 'c');
        $str['rows'][] = $r;
    }
    // justifications
    $just = ['head' => ['CO', 'PO / PSO', 'Value', 'Justification'], 'rows' => []];
    foreach ($cos as $c) foreach ($tree as $o) {
        $m = $matrix[(int)$c['id']][(int)$o['id']] ?? null;
        if (!$m || $m['map_value'] === null) continue;
        $just['rows'][] = [$cell('CO' . $c['co_no'], 'co'), $cell($o['code'], 'c'), $cell($m['map_value'], 'val v' . $m['map_value']), $cell($m['justification'] ?: '(not written yet)', 'txt')];
    }
    // WK consistency remarks (POs with WK links only)
    $flags = [];
    $wkCode = array_column($wks, 'code', 'id');
    foreach ($cos as $c) foreach ($pos as $o) {
        $links = $poWk[(int)$o['id']] ?? [];
        if (!$links) continue;
        $v = $matrix[(int)$c['id']][(int)$o['id']]['map_value'] ?? null;
        $w = wk_suggests($coWk, $poWk, (int)$c['id'], (int)$o['id']);
        $names = implode(', ', array_map(fn($x) => $wkCode[$x] ?? '', $links));
        if ($v !== null && !$w) $flags[] = ['warn', "CO{$c['co_no']} to {$o['code']} has value $v from the PIs, but none of $names is ticked for CO{$c['co_no']}. Check the CO–WK step or the PI ticks."];
        elseif ($v === null && $w) $flags[] = ['info', "CO{$c['co_no']} to {$o['code']}: the WK mapping suggests a link, but too few PIs are ticked for a value of 2 or 3."];
    }
    return compact('cos', 'tree', 'final', 'wkT', 'wkPo', 'str', 'just', 'flags', 'wks', 'pos', 'poWk');
}

/** Web version (CSS classes). */
function table_html(array $t, string $id = '', bool $withAvg = false): string
{
    $h = '<table class="t grid-tbl"' . ($id ? ' id="' . e($id) . '"' : '') . '><tr>';
    foreach ($t['head'] as $x) $h .= '<th class="c">' . e($x) . '</th>';
    $h .= '</tr>';
    $rows = $t['rows'];
    if ($withAvg && !empty($t['avg'])) $rows[] = $t['avg'];
    foreach ($rows as $r) {
        $h .= '<tr>';
        foreach ($r as $c) $h .= '<td class="' . e($c['c'] === 'co' ? 'co' : $c['c']) . '">' . e($c['t']) . '</td>';
        $h .= '</tr>';
    }
    return $h . '</table>';
}

/** Word version (inline styles that Word understands). */
function table_word(array $t, bool $withAvg = false): string
{
    $cell = 'border:solid windowtext 1.0pt;padding:3pt 5pt;font-family:Calibri,Arial,sans-serif;font-size:10pt;vertical-align:middle;';
    $fill = ['v1' => '#EEF4F0', 'v2' => '#CFE3D9', 'v3' => '#8FC1A9'];
    $h = '<table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:none;width:100%"><tr>';
    // short columns get a fixed width so Word / LibreOffice do not squeeze them letter by letter
    $txtCol = [];
    foreach ($t['rows'][0] ?? [] as $i => $c) $txtCol[$i] = str_contains($c['c'], 'txt');
    foreach ($t['head'] as $i => $x) {
        $w = !empty($txtCol[$i]) ? '' : ' width="' . (mb_strlen((string)$x) > 5 ? 64 : 46) . '"';
        $h .= '<th' . $w . ' style="' . $cell . 'background:#D9E2F3;font-weight:bold;text-align:center;' . (!empty($txtCol[$i]) ? '' : 'white-space:nowrap;') . '">' . e($x) . '</th>';
    }
    $h .= '</tr>';
    $rows = $t['rows'];
    if ($withAvg && !empty($t['avg'])) $rows[] = $t['avg'];
    foreach ($rows as $r) {
        $h .= '<tr>';
        foreach ($r as $i => $c) {
            $isTxt = str_contains($c['c'], 'txt');
            $st = $cell . ($isTxt ? 'text-align:left;' : 'text-align:center;white-space:nowrap;');
            if ($c['c'] === 'co' || str_contains($c['c'], 'val')) $st .= 'font-weight:bold;';
            if (preg_match('/v([123])/', $c['c'], $m)) $st .= 'background:' . $fill['v' . $m[1]] . ';';
            $w = $isTxt ? '' : ' width="' . (mb_strlen($c['t']) > 5 ? 64 : 46) . '"';
            $h .= '<td' . $w . ' style="' . $st . '">' . nl2br(e($c['t'])) . '</td>';
        }
        $h .= '</tr>';
    }
    return $h . '</table>';
}

/**
 * Send a report as a Word file ($kind 'word') or as a print-ready page that opens the
 * browser's print dialog, where "Save as PDF" makes the PDF ($kind 'pdf').
 */
function send_report(string $body, string $title, string $filename, string $kind): void
{
    if ($kind === 'pdf') {
        header('Content-Type: text/html; charset=utf-8');
        echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' . e($filename) . '</title><style>'
           . '@page{size:A4 landscape;margin:12mm}body{margin:0;background:#e9ece8;font-family:Calibri,Carlito,Arial,sans-serif;color:#000}'
           . '.sheet{background:#fff;max-width:277mm;margin:16px auto;padding:12mm;box-sizing:border-box}'
           . '.bar{position:sticky;top:0;background:#1c2b3f;color:#fff;padding:10px 18px;display:flex;gap:14px;align-items:center;font:14px "Segoe UI",system-ui,sans-serif}'
           . '.bar button{background:#1e6b57;color:#fff;border:0;border-radius:4px;padding:7px 16px;font:inherit;cursor:pointer}'
           . 'table{page-break-inside:auto}tr{page-break-inside:avoid}h2{page-break-after:avoid}'
           . '@media print{body{background:#fff}.bar{display:none}.sheet{margin:0;padding:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}'
           . '</style></head><body><div class="bar"><span>To save as PDF, choose “Save as PDF” as the printer. Paper: A4, landscape.</span><button onclick="print()">Print or save as PDF</button></div>'
           . '<div class="sheet">' . $body . '</div><script>addEventListener("load",()=>setTimeout(()=>print(),400));</script></body></html>';
        exit;
    }
    $doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' . e($title) . '</title>'
         . '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->'
         . '<style>@page Section1{size:841.9pt 595.3pt;mso-page-orientation:landscape;margin:42pt}div.Section1{page:Section1}</style></head><body><div class="Section1">' . $body . '</div></body></html>';
    header('Content-Type: application/msword; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '.doc"');
    echo "\xEF\xBB\xBF" . $doc;
    exit;
}
