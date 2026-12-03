<?php
/**
 * Reads the question-wise mark CSV exported from the LMS.
 *
 * Each question column header is expected to carry: question number, CO and maximum mark.
 * Examples it understands:  "Q1 (CO1) [5]",  "Q6a-CO3-5",  "1a_CO2_5M",  "Q 7b CO1,CO2 (6 marks)",  "Q3 / CO4 / 10"
 * Identity columns (reg no / name / email / total) are detected by their header words.
 * The faculty member always sees the parsed result and can correct it before saving.
 */
declare(strict_types=1);

final class LmsCsv
{
    private const NAME_WORDS = ['name', 'student'];
    private const SKIP_WORDS = ['total', 'email', 'e-mail', 'grade', 'percentage', 'status', 'started', 'completed', 'time taken', 'department', 'institution'];

    /** Parse one header. Returns null if it is not a question column. */
    public static function parseHeader(string $h): ?array
    {
        $raw = trim(preg_replace('/^\xEF\xBB\xBF/', '', $h));
        $s = ' ' . $raw . ' ';
        // CO numbers (one or more): CO1, CO-2, co 3, "CO1,CO2", "CO1&2"
        preg_match_all('/(?<![A-Za-z])C\s*O\s*[-_ ]?\s*(\d)((?:\s*[,&]\s*(?:C\s*O\s*[-_ ]?)?\d)*)/i', $s, $m, PREG_SET_ORDER);
        $cos = [];
        foreach ($m as $set) {
            $cos[] = (int)$set[1];
            if (!empty($set[2]) && preg_match_all('/\d/', $set[2], $more)) foreach ($more[0] as $d) $cos[] = (int)$d;
        }
        $cos = array_values(array_unique($cos));
        $noCo = preg_replace('/(?<![A-Za-z])C\s*O\s*[-_ ]?\s*\d(?:\s*[,&]\s*(?:C\s*O\s*[-_ ]?)?\d)*/i', ' ', $s);

        // maximum mark: "[5]", "(5)", "(5 marks)", "5M", "/5", "Max 5", "- 5" at the end
        $max = null;
        $markPatterns = [
            '/\[\s*(\d+(?:\.\d+)?)\s*(?:m|marks?)?\s*\]/i',
            '/\(\s*(\d+(?:\.\d+)?)\s*(?:m|marks?)?\s*\)/i',
            '/max(?:imum)?\s*(?:mark)?s?\s*[:=]?\s*(\d+(?:\.\d+)?)/i',
            '/(\d+(?:\.\d+)?)\s*(?:m|marks?)\b/i',
            '/\/\s*(\d+(?:\.\d+)?)\s*$/',
            '/[-_\/|]\s*(\d+(?:\.\d+)?)\s*$/',
        ];
        $rest = $noCo;
        foreach ($markPatterns as $p) {
            if (preg_match($p, trim($rest), $mm)) { $max = (float)$mm[1]; $rest = preg_replace($p, ' ', trim($rest), 1); break; }
        }
        // question number: Q1, Q.6a, Question 7b, 1a, 6(b), 2.1
        $q = null;
        if (preg_match('/\b(?:q(?:uestion)?|qn)\s*[.\-_ ]?\s*(\d+)\s*[(\[]?\s*([a-z]|i{1,3}|iv|v)?\s*[)\]]?/i', $rest, $qm)
            || preg_match('/(?:^|\s)(\d+)\s*[.(]?\s*([a-z])?\s*\)?(?=[\s\-_\/|]|$)/i', trim($rest), $qm)) {
            $q = $qm[1] . strtolower($qm[2] ?? '');
        }
        // other labels such as "R1", "Exp 3", "Rubric2": whatever is left once CO and marks are removed
        if ($q === null) {
            $lab = trim(preg_replace('/[\s\-_\/|():\[\]]+/', ' ', $rest));
            if ($lab !== '' && strlen($lab) <= 15 && preg_match('/\d/', $lab)) $q = strtolower(str_replace(' ', '', $lab));
        }
        if ($q === null || (!$cos && $max === null)) return null;
        return ['label' => $raw, 'qno' => $q, 'option' => self::option($q), 'cos' => $cos, 'max' => $max];
    }

    /** Main question number used for choices: "7b" -> "7"; other labels ("r1") are their own option. */
    public static function option(string $qno): string
    {
        return preg_match('/^\d+/', $qno, $m) ? $m[0] : $qno;
    }

    /** Words that mark the student's ID column, best first (Admission No beats a running Roll No). */
    private const ID_RANK = ['register', 'reg no', 'reg. no', 'regno', 'admission', 'university no', 'student id', 'id number', 'enrol', 'username', 'user name', 'roll'];

    /**
     * Read a marks file exported from the LMS: .csv or .xlsx.
     * Title rows above the headings (college name, report date ...) are skipped automatically.
     * Returns columns, questions, student rows (marks as float|null), warnings and suggested choice groups.
     */
    public static function read(string $path, string $originalName = ''): array
    {
        $rows = self::rows($path, $originalName);

        // the heading row = the first of the top 20 rows that has question columns
        $hi = null;
        foreach (array_slice($rows, 0, 20, true) as $i => $r) {
            $n = 0;
            foreach ($r as $h) if (self::parseHeader((string)$h)) $n++;
            if ($n > 0) { $hi = $i; break; }
        }
        $header = $rows[$hi ?? array_key_first($rows)];
        $questions = []; $ignored = []; $other = [];
        foreach ($header as $i => $h) {
            $q = self::parseHeader((string)$h);
            if ($q) $questions[$i] = $q; else $other[$i] = strtolower(trim((string)$h));
        }
        $idCol = null;
        foreach (self::ID_RANK as $w) { foreach ($other as $i => $low) if (str_contains($low, $w)) { $idCol = $i; break 2; } }
        $nameCol = null;
        foreach ($other as $i => $low) if ($i !== $idCol && self::has($low, self::NAME_WORDS) && !self::has($low, self::SKIP_WORDS)) { $nameCol = $i; break; }
        foreach ($other as $i => $low) if ($i !== $idCol && $i !== $nameCol && trim((string)$header[$i]) !== '') $ignored[] = trim((string)$header[$i]);

        $students = []; $warnings = [];
        foreach ($rows as $ri => $r) {
            if ($hi === null || $ri <= $hi) continue;
            $line = $ri + 1;
            if (count(array_filter($r, fn($x) => trim((string)$x) !== '')) === 0) continue;
            $reg = $idCol !== null ? trim((string)($r[$idCol] ?? '')) : '';
            $name = $nameCol !== null ? trim(preg_replace('/\s+/', ' ', (string)($r[$nameCol] ?? ''))) : '';
            if ($reg === '' && $name === '') continue;                     // footer lines
            $marks = [];
            foreach ($questions as $i => $q) {
                $v = trim((string)($r[$i] ?? ''));
                if ($v === '' || $v === '-' || strcasecmp($v, 'NA') === 0 || strcasecmp($v, 'AB') === 0) { $marks[$i] = null; continue; }
                if (!is_numeric($v)) { $warnings[] = "Row $line, {$q['label']}: \"$v\" is not a number, treated as blank."; $marks[$i] = null; continue; }
                $f = (float)$v;
                if ($q['max'] !== null && $f > $q['max'] + 1e-9) $warnings[] = "Row $line, {$q['label']}: $f is more than the maximum {$q['max']}.";
                $marks[$i] = $f;
            }
            $students[] = ['reg_no' => $reg, 'name' => $name, 'marks' => $marks];
        }
        foreach ($questions as $q) {
            if (!$q['cos']) $warnings[] = "Column \"{$q['label']}\": no CO found, please choose the CO.";
            if ($q['max'] === null) $warnings[] = "Column \"{$q['label']}\": no maximum mark found, please enter it.";
        }
        if ($idCol === null) $warnings[] = 'No register / admission number column found; students will be matched by name.';
        [$suggest, $notes] = self::suggestChoices($questions, $students);
        return ['questions' => $questions, 'students' => $students, 'ignored' => $ignored, 'warnings' => $warnings,
                'id_column' => $idCol !== null ? trim((string)$header[$idCol]) : null, 'header_row' => ($hi ?? 0) + 1,
                'suggest' => $suggest, 'suggest_notes' => $notes];
    }

    /**
     * Suggest choice pairs: two neighbouring questions (options) with the same maximum mark,
     * where nobody answered both and most students answered one of them (e.g. "answer Q5 or Q6").
     * Returns [[col => group letter], [note, ...]].
     */
    public static function suggestChoices(array $questions, array $students): array
    {
        $opt = [];                                    // option => [cols], in file order
        foreach ($questions as $col => $q) $opt[$q['option']][] = $col;
        $keys = array_keys($opt); $present = 0;
        foreach ($students as $s) if (array_filter($s['marks'], fn($m) => $m !== null)) $present++;
        $answered = function ($cols, $s) { foreach ($cols as $c) if (($s['marks'][$c] ?? null) !== null) return true; return false; };
        $maxOf = fn($cols) => array_sum(array_map(fn($c) => (float)$questions[$c]['max'], $cols));
        $suggest = []; $notes = []; $letters = range('A', 'F'); $g = 0;
        for ($i = 0; $i + 1 < count($keys) && $g < count($letters); $i++) {
            [$a, $b] = [$opt[$keys[$i]], $opt[$keys[$i + 1]]];
            if (!$present || abs($maxOf($a) - $maxOf($b)) > 1e-9 || !$maxOf($a)) continue;
            $both = 0; $either = 0;
            foreach ($students as $s) { $x = $answered($a, $s); $y = $answered($b, $s); if ($x && $y) $both++; if ($x || $y) $either++; }
            $nA = count(array_filter($students, fn($s) => $answered($a, $s))); $nB = count(array_filter($students, fn($s) => $answered($b, $s)));
            if ($both === 0 && $nA > 0 && $nB > 0 && $either >= 0.5 * $present) {
                foreach (array_merge($a, $b) as $c) $suggest[$c] = $letters[$g];
                $notes[] = "Group {$letters[$g]}: Q{$keys[$i]} or Q{$keys[$i + 1]} — no student answered both ($nA answered Q{$keys[$i]}, $nB answered Q{$keys[$i + 1]}).";
                $g++; $i++;                            // do not reuse the second question in another pair
            }
        }
        return [$suggest, $notes];
    }

    /** All rows of a .csv or .xlsx file as arrays of strings (used by other uploads too). */
    public static function rows(string $path, string $originalName = ''): array
    {
        $ext = strtolower(pathinfo($originalName ?: $path, PATHINFO_EXTENSION));
        $rows = $ext === 'xlsx' ? self::xlsxRows($path) : self::csvRows($path);
        if (!$rows) throw new RuntimeException('The file is empty.');
        return $rows;
    }

    /** Rows of a CSV file (comma or semicolon). */
    private static function csvRows(string $path): array
    {
        $fh = fopen($path, 'r');
        if (!$fh) throw new RuntimeException('Cannot open the uploaded file.');
        $first = (string)fgets($fh); rewind($fh);
        $delim = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
        $rows = [];
        while (($r = fgetcsv($fh, 0, $delim, '"', '\\')) !== false) $rows[] = $r;
        fclose($fh);
        if ($rows) $rows[0][0] = preg_replace('/^\xEF\xBB\xBF/', '', (string)$rows[0][0]);
        return $rows;
    }

    /**
     * Read files out of a zip archive (an .xlsx is a zip).
     * Uses PHP's ZipArchive when present; otherwise reads the zip itself with zlib, which every PHP build has,
     * so the "zip" extension does not need to be enabled.
     * $names: exact file names wanted; $pattern: regex for more names. Returns [name => contents].
     */
    /** Tests set this to true to check the built-in reader. */
    public static bool $builtinZipOnly = false;

    public static function unzip(string $path, array $names, string $pattern = '#^$#'): array
    {
        $want = fn(string $n) => in_array($n, $names, true) || preg_match($pattern, $n);
        $out = [];
        if (!self::$builtinZipOnly && class_exists('ZipArchive')) {
            try {
                $zip = new ZipArchive();
                if ($zip->open($path) === true) {
                    for ($i = 0; $i < $zip->numFiles; $i++) {
                        $n = $zip->getNameIndex($i);
                        if ($want($n)) $out[$n] = $zip->getFromIndex($i);
                    }
                    $zip->close();
                    return $out;
                }
            } catch (Throwable $e) { $out = []; }   // fall back to the built-in reader below
        }
        $data = file_get_contents($path);
        if ($data === false || strlen($data) < 22) throw new RuntimeException('This is not a valid .xlsx file.');
        $eocd = strrpos($data, "PK\x05\x06");                          // end of central directory
        if ($eocd === false) throw new RuntimeException('This is not a valid .xlsx file.');
        $e = unpack('vdisk/vcdisk/ventries/vtotal/Vsize/Voffset', substr($data, $eocd + 4, 16));
        $p = $e['offset'];
        for ($i = 0; $i < $e['total']; $i++) {
            if (substr($data, $p, 4) !== "PK\x01\x02") throw new RuntimeException('The .xlsx file is damaged.');
            $h = unpack('vmethod/Vtime/Vcrc/Vcsize/Vusize/vnlen/velen/vclen/vdisk/viattr/Veattr/Vlocal', substr($data, $p + 10, 36));
            $name = substr($data, $p + 46, $h['nlen']);
            $p += 46 + $h['nlen'] + $h['elen'] + $h['clen'];
            if (!$want($name)) continue;
            $l = unpack('vnlen/velen', substr($data, $h['local'] + 26, 4));
            $raw = substr($data, $h['local'] + 30 + $l['nlen'] + $l['elen'], $h['csize']);
            if ($h['method'] === 0) $out[$name] = $raw;
            elseif ($h['method'] === 8) {
                $x = @gzinflate($raw);
                if ($x === false) throw new RuntimeException('The .xlsx file could not be unpacked.');
                $out[$name] = $x;
            } else throw new RuntimeException('This .xlsx file uses an unsupported compression. Save it again in Excel, or save as CSV.');
        }
        return $out;
    }

    /** Rows of the first sheet of an .xlsx file (values only; formatting is ignored). */
    private static function xlsxRows(string $path): array
    {
        $files = self::unzip($path, ['xl/sharedStrings.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'], '#^xl/worksheets/sheet\d+\.xml$#');
        $shared = [];
        if (($x = $files['xl/sharedStrings.xml'] ?? false) !== false) {
            $sx = simplexml_load_string($x, 'SimpleXMLElement', LIBXML_NONET);
            foreach ($sx->si as $si) {
                $txt = '';
                if (isset($si->t)) $txt = (string)$si->t;
                foreach ($si->r as $run) $txt .= (string)$run->t;
                $shared[] = $txt;
            }
        }
        $sheet = 'xl/worksheets/sheet1.xml';
        $wb = $files['xl/workbook.xml'] ?? ''; $rels = $files['xl/_rels/workbook.xml.rels'] ?? '';
        if ($wb && $rels && preg_match('/<sheet\b[^>]*r:id="([^"]+)"/', $wb, $m) && preg_match('/<Relationship\b[^>]*Id="' . preg_quote($m[1], '/') . '"[^>]*Target="([^"]+)"/', $rels, $t)) {
            $sheet = 'xl/' . ltrim(preg_replace('#^/?xl/#', '', $t[1]), '/');
        }
        $xml = $files[$sheet] ?? false;
        if ($xml === false) throw new RuntimeException('The first sheet of the .xlsx file could not be read.');
        $sx = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET | LIBXML_COMPACT);
        $rows = [];
        foreach ($sx->sheetData->row as $row) {
            $ri = isset($row['r']) ? (int)$row['r'] - 1 : ($rows ? max(array_keys($rows)) + 1 : 0); $cells = []; $next = 1;
            foreach ($row->c as $c) {
                $col = $next;
                if (preg_match('/^([A-Z]+)/', (string)$c['r'], $mm)) { $col = 0; foreach (str_split($mm[1]) as $ch) $col = $col * 26 + (ord($ch) - 64); }
                $next = $col + 1;
                $type = (string)$c['t'];
                if ($type === 's') $v = $shared[(int)$c->v] ?? '';
                elseif ($type === 'inlineStr') $v = (string)($c->is->t ?? '');
                else $v = (string)$c->v;
                $cells[$col - 1] = $v;
            }
            if ($cells) { $max = max(array_keys($cells)); $r = array_fill(0, $max + 1, ''); foreach ($cells as $k => $v) $r[$k] = $v; $rows[$ri] = $r; }
        }
        ksort($rows);
        return $rows;
    }

    private static function has(string $s, array $words): bool
    {
        foreach ($words as $w) if (str_contains($s, $w)) return true;
        return false;
    }
}
