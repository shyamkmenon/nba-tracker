<?php
/**
 * OBE attainment engine.
 *
 * Pure calculation code: no database, no HTML. Every course category uses the
 * same functions; only the "template" (which tools, which weights) changes.
 * The logic follows the department Rubric_Calculation-*.xlsx workbooks.
 */
declare(strict_types=1);

final class Attainment
{
    /** Default rules (admin can change them in Settings). */
    public const DEFAULT_RULES = [
        'target_pct'   => 65,            // a student "achieves" a question with >= 65% of its marks
        'levels'       => [70, 60, 50],  // % of students for level 3, 2, 1 (below the last -> 0)
        'survey_min'   => 3,             // exit survey: rating >= 3 counts as "achieved"
        'map_levels'   => [10, 33, 67],
        'ignore_low_mapping' => true,    // value 1 (low) is treated as no mapping: only 2 and 3 are kept  // CO-PO mapping: % of PIs -> blank below 10, 1 up to 33, 2 up to 67, else 3
        'grade_marks'  => [              // university grade -> equivalent % mark (Univ Analysis sheet)
            'O' => 96.25, 'A+' => 86.25, 'A' => 81.25, 'B+' => 76.25,
            'B' => 66.25, 'C' => 56.25, 'P' => 46.25,
        ],
        'grade_other'  => 40,            // F, FE, Ab, anything else
    ];

    /** % of students -> attainment level 3/2/1/0. */
    public static function level(float $pct, array $levels = [70, 60, 50]): int
    {
        if ($pct >= $levels[0]) return 3;
        if ($pct >= $levels[1]) return 2;
        if ($pct >= $levels[2]) return 1;
        return 0;
    }

    /** Excel ROUND() (half away from zero), not PHP banker-style surprises. */
    public static function xround(float $v, int $d = 0): float
    {
        return round($v, $d, PHP_ROUND_HALF_UP);
    }

    /**
     * One question / experiment / rubric item.
     * $marks: one value per student; null = not attempted (excluded, like Excel COUNT()).
     * $denominator: null = students who attempted; an int = a fixed count (University sheet uses all students).
     */
    public static function item(array $marks, float $max, array $rules = self::DEFAULT_RULES, ?int $denominator = null): array
    {
        $attempted = 0; $achieved = 0;
        $cut = $max * $rules['target_pct'] / 100;
        foreach ($marks as $m) {
            if ($m === null || $m === '') continue;
            $attempted++;
            if ((float)$m >= $cut - 1e-9) $achieved++;
        }
        $base = $denominator ?? $attempted;
        $pct  = $base > 0 ? self::xround($achieved / $base * 100) : 0.0;
        return ['attempted' => $attempted, 'achieved' => $achieved, 'pct' => $pct,
                'level' => $base > 0 ? self::level($pct, $rules['levels']) : null];
    }

    /**
     * CO attainment of one assessment = average of the levels of the items that support each CO.
     * $items: [['cos' => [1,3], 'level' => 2], ...]   (CO numbers as integers)
     * Returns [co => value|null] for COs 1..$coCount (null = this assessment does not test that CO).
     */
    public static function assessmentCO(array $items, int $coCount): array
    {
        $out = [];
        for ($c = 1; $c <= $coCount; $c++) {
            $sum = 0; $n = 0;
            foreach ($items as $it) {
                if ($it['level'] === null) continue;
                if (in_array($c, $it['cos'], true)) { $sum += $it['level']; $n++; }
            }
            $out[$c] = $n ? $sum / $n : null;
        }
        return $out;
    }

    /**
     * Weighted combination, as in the "CO-Attainment" sheets:
     *   value(CO) = sum(weight x value) / sum(weights of the tools that have a value for this CO)
     * $rows: [['weight' => 0.4, 'values' => [co => value|null]], ...]
     */
    public static function weighted(array $rows, int $coCount, int $decimals = 2): array
    {
        $out = [];
        for ($c = 1; $c <= $coCount; $c++) {
            $num = 0.0; $den = 0.0;
            foreach ($rows as $r) {
                $v = $r['values'][$c] ?? null;
                if ($v === null) continue;
                $num += $v * $r['weight']; $den += $r['weight'];
            }
            $out[$c] = $den > 0 ? self::xround($num / $den, $decimals) : null;
        }
        return $out;
    }

    /**
     * Choice questions. For each student and each choice group, keep the options the
     * student actually answered (up to "answer N") and blank out the rest, so an LMS "0"
     * in an unanswered option is not counted as a failed attempt.
     * $questions: [qid => ['option' => '7', 'group' => 'G1' | null], ...]   option = main question no.
     * $groups:    ['G1' => ['answer' => 1], ...]
     * $row:       [qid => mark|null] for one student.  Returns the cleaned row.
     */
    public static function applyChoice(array $row, array $questions, array $groups): array
    {
        foreach ($groups as $g => $cfg) {
            $opts = [];
            foreach ($questions as $qid => $q) {
                if (($q['group'] ?? null) !== $g) continue;
                $o = (string)$q['option'];
                $opts[$o] ??= ['filled' => 0, 'score' => 0.0, 'qids' => []];
                $opts[$o]['qids'][] = $qid;
                $m = $row[$qid] ?? null;
                if ($m !== null && $m !== '') {
                    if ((float)$m > 0) $opts[$o]['filled']++;
                    $opts[$o]['score'] += (float)$m;
                }
            }
            // rank options: more non-zero parts first, then higher score
            uasort($opts, fn($a, $b) => [$b['filled'], $b['score']] <=> [$a['filled'], $a['score']]);
            $keep = array_slice(array_keys($opts), 0, max(1, (int)$cfg['answer']));
            foreach ($opts as $o => $info) {
                $answeredSomething = false;
                foreach ($info['qids'] as $qid) {
                    if (($row[$qid] ?? null) !== null && $row[$qid] !== '') $answeredSomething = true;
                }
                if (!in_array((string)$o, array_map('strval', $keep), true) || !$answeredSomething) {
                    foreach ($info['qids'] as $qid) $row[$qid] = null;
                }
            }
        }
        return $row;
    }

    /** University grade -> mark, as in the "Univ Analysis" sheet. */
    public static function gradeMark(string $grade, array $rules = self::DEFAULT_RULES): float
    {
        $g = strtoupper(trim($grade));
        return (float)($rules['grade_marks'][$g] ?? $rules['grade_other']);
    }

    /** Exit survey: ratings (1-5) for one CO -> level. */
    public static function survey(array $ratings, array $rules = self::DEFAULT_RULES): array
    {
        $r = array_values(array_filter($ratings, fn($x) => $x !== null && $x !== ''));
        $ok = count(array_filter($r, fn($x) => (float)$x >= $rules['survey_min']));
        $pct = count($r) ? self::xround($ok / count($r) * 100) : 0.0;
        return ['responses' => count($r), 'achieved' => $ok, 'pct' => $pct,
                'level' => count($r) ? self::level($pct, $rules['levels']) : null];
    }

    /**
     * Evaluate a category template tree.
     * Node: ['label'=>..., 'weight'=>w, 'children'=>[...]]  or a leaf ['label'=>..., 'weight'=>w, 'source'=>key]
     * $sources: [key => [co => value|null]]  (CO values already computed for each leaf)
     * Returns ['values' => [co=>v], 'children' => [...]] with every level's values, for the report.
     */
    public static function evaluate(array $node, array $sources, int $coCount): array
    {
        if (empty($node['children'])) {                       // a leaf: one assessment tool
            $key  = $node['source'] ?? $node['key'];
            $vals = $sources[$key] ?? array_fill(1, $coCount, null);
            return ['label' => $node['label'], 'weight' => $node['weight'] ?? 1, 'values' => $vals, 'children' => []];
        }
        $kids = [];
        foreach ($node['children'] as $ch) {
            $kids[] = self::evaluate($ch, $sources, $coCount);
        }
        $vals = self::weighted(array_map(fn($k) => ['weight' => $k['weight'], 'values' => $k['values']], $kids), $coCount);
        return ['label' => $node['label'], 'weight' => $node['weight'] ?? 1, 'values' => $vals, 'children' => $kids];
    }

    /**
     * CO-PO (or CO-PSO) attainment:  CO attainment x (mapping value / 3), and column averages.
     * $coAtt: [co => value];  $map: [co => [outcomeCode => 1|2|3|null]]
     */
    public static function outcomeAttainment(array $coAtt, array $map, array $codes): array
    {
        $cell = []; $target = []; $att = [];
        foreach ($codes as $code) {
            $ms = []; $as = [];
            foreach ($coAtt as $co => $a) {
                $m = $map[$co][$code] ?? null;
                if (!$m) { $cell[$co][$code] = null; continue; }
                $v = self::xround(($a ?? 0) * $m / 3, 2);
                $cell[$co][$code] = $v;
                $ms[] = $m; $as[] = $v;
            }
            $target[$code] = $ms ? self::xround(array_sum($ms) / count($ms), 2) : null;
            $att[$code]    = $as ? self::xround(array_sum($as) / count($as), 2) : null;
        }
        return ['cells' => $cell, 'target' => $target, 'attainment' => $att];
    }

    /** Default assignment weights when the internal pool is split among N assignments (Theory sheet). */
    public static function assignmentWeights(int $n, float $pool = 0.2): array
    {
        $table = [1 => [1.0], 2 => [0.5, 0.5], 3 => [0.4, 0.4, 0.2], 4 => [0.3, 0.3, 0.2, 0.2]];
        $share = $table[$n] ?? array_fill(0, $n, 1 / max(1, $n));
        return array_map(fn($s) => self::xround($s * $pool, 4), $share);
    }
}
