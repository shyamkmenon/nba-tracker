// OBE attainment engine (JavaScript copy of app/lib/Attainment.php).
// Pure calculation code: no database. Every course category uses the same functions;
// only the "template" (which tools, which weights) changes.
//
// CO values are plain objects keyed by CO number: { 1: 1.5, 2: 0.6, 3: null }.

import { xround, toFloat } from './php.js';

export const DEFAULT_RULES = Object.freeze({
  target_pct: 65,            // a student "achieves" a question with >= 65% of its marks
  levels: [70, 60, 50],      // % of students for level 3, 2, 1 (below the last -> 0)
  survey_min: 3,             // exit survey: rating >= 3 counts as "achieved"
  map_levels: [10, 33, 67],  // CO-PO mapping: % of PIs -> blank below 10, 1 up to 33, 2 up to 67, else 3
  ignore_low_mapping: true,  // value 1 (low) is treated as no mapping
  grade_marks: { O: 96.25, 'A+': 86.25, A: 81.25, 'B+': 76.25, B: 66.25, C: 56.25, P: 46.25 },
  grade_other: 40            // F, FE, Ab, anything else
});

/** Settings saved by the admin on top of the defaults (PHP array_replace: top-level keys only). */
export function rulesWith(saved = {}) {
  return { ...DEFAULT_RULES, ...(saved || {}) };
}

const blank = (m) => m === null || m === undefined || m === '';

/** % of students -> attainment level 3/2/1/0. */
export function level(pct, levels = [70, 60, 50]) {
  if (pct >= levels[0]) return 3;
  if (pct >= levels[1]) return 2;
  if (pct >= levels[2]) return 1;
  return 0;
}

/**
 * Step 1: one question / experiment / rubric item.
 * marks: one value per student; null or '' = not attempted (left out, like Excel COUNT()).
 * denominator: null = students who attempted; a number = a fixed count (university uses all students).
 */
export function item(marks, max, rules = DEFAULT_RULES, denominator = null) {
  let attempted = 0; let achieved = 0;
  const cut = (max * rules.target_pct) / 100;
  for (const m of marks) {
    if (blank(m)) continue;
    attempted += 1;
    if (toFloat(m) >= cut - 1e-9) achieved += 1;
  }
  const base = denominator ?? attempted;
  const pct = base > 0 ? xround((achieved / base) * 100) : 0;
  return { attempted, achieved, pct, level: base > 0 ? level(pct, rules.levels) : null };
}

/**
 * Step 2: CO value of one assessment = average of the levels of the items that support each CO, each item counted by
 * its weight for that CO (1 unless a task on several COs gives each CO a share).
 * items: [{ cos: [1, 3], level: 2, weight? }, ...]. Returns { 1..coCount: value | null }.
 */
export function assessmentCO(items, coCount) {
  const out = {};
  for (let c = 1; c <= coCount; c += 1) {
    let sum = 0; let n = 0;
    for (const it of items) {
      if (it.level === null || it.level === undefined) continue;
      const w = it.weight ?? 1;
      if (it.cos.includes(c) && w > 0) { sum += it.level * w; n += w; }
    }
    out[c] = n ? sum / n : null;
  }
  return out;
}

/**
 * Step 3: weighted combination, as in the "CO-Attainment" sheets:
 *   value(CO) = sum(weight x value) / sum(weights of the tools that have a value for this CO)
 * rows: [{ weight: 0.4, values: { co: value | null } }, ...]
 */
export function weighted(rows, coCount, decimals = 2) {
  const out = {};
  for (let c = 1; c <= coCount; c += 1) {
    let num = 0; let den = 0;
    for (const r of rows) {
      const v = r.values?.[c] ?? null;
      if (v === null) continue;
      num += v * r.weight; den += r.weight;
    }
    out[c] = den > 0 ? xround(num / den, decimals) : null;
  }
  return out;
}

/**
 * Choice questions. For each student and each choice group, keep the option(s) the student
 * actually answered (up to "answer N") and blank the rest, so an LMS "0" in an unanswered
 * option is not counted as a failed attempt.
 * questions: { qid: { option: '7', group: 'G1' | null } } or a Map (keeps question order)   option = main question number
 * groups:    { G1: { answer: 1 } }
 * row:       { qid: mark | null } for one student. Returns the cleaned row (a new object).
 */
export function applyChoice(row, questions, groups) {
  const out = { ...row };
  for (const [g, cfg] of Object.entries(groups)) {
    const opts = new Map(); // option -> { filled, score, qids }, in question order
    for (const [qid, q] of (questions instanceof Map ? questions.entries() : Object.entries(questions))) {
      if ((q.group ?? null) !== g) continue;
      const o = String(q.option);
      if (!opts.has(o)) opts.set(o, { filled: 0, score: 0, qids: [] });
      const info = opts.get(o);
      info.qids.push(qid);
      const m = out[qid] ?? null;
      if (!blank(m)) {
        if (toFloat(m) > 0) info.filled += 1;
        info.score += toFloat(m);
      }
    }
    // rank options: more non-zero parts first, then higher score (stable, like PHP 8 uasort)
    const ranked = [...opts.entries()].sort(([, a], [, b]) => (b.filled - a.filled) || (b.score - a.score));
    const keep = ranked.slice(0, Math.max(1, Math.trunc(Number(cfg.answer)) || 0)).map(([o]) => o);
    for (const [o, info] of ranked) {
      const answeredSomething = info.qids.some((qid) => !blank(out[qid] ?? null));
      if (!keep.includes(o) || !answeredSomething) info.qids.forEach((qid) => { out[qid] = null; });
    }
  }
  return out;
}

/** University grade -> mark, as in the "Univ Analysis" sheet. */
export function gradeMark(grade, rules = DEFAULT_RULES) {
  const g = String(grade).trim().toUpperCase();
  return toFloat(rules.grade_marks[g] ?? rules.grade_other);
}

/** Exit survey: ratings (1-5) for one CO -> level. */
export function survey(ratings, rules = DEFAULT_RULES) {
  const r = ratings.filter((x) => !blank(x));
  const ok = r.filter((x) => toFloat(x) >= rules.survey_min).length;
  const pct = r.length ? xround((ok / r.length) * 100) : 0;
  return { responses: r.length, achieved: ok, pct, level: r.length ? level(pct, rules.levels) : null };
}

const fillCos = (coCount) => Object.fromEntries(Array.from({ length: coCount }, (_, i) => [i + 1, null]));

/**
 * Evaluate a category template tree (Attainment::evaluate).
 * Node: { label, weight, children: [...] } or a leaf { label, weight, source | key }
 * sources: { key: { co: value | null } }
 */
export function evaluate(node, sources, coCount) {
  if (!node.children || node.children.length === 0) {
    const key = node.source ?? node.key;
    const vals = sources[key] ?? fillCos(coCount);
    return { label: node.label, weight: node.weight ?? 1, values: vals, children: [] };
  }
  const kids = node.children.map((ch) => evaluate(ch, sources, coCount));
  const vals = weighted(kids.map((k) => ({ weight: k.weight, values: k.values })), coCount);
  return { label: node.label, weight: node.weight ?? 1, values: vals, children: kids };
}

/**
 * Step 5: CO-PO (or CO-PSO) attainment = CO attainment x (mapping value / 3), and column averages.
 * coAtt: { co: value }; map: { co: { code: 1|2|3|null } }; codes: ['PO1', ...]
 */
export function outcomeAttainment(coAtt, map, codes) {
  const cells = {}; const target = {}; const attainment = {};
  for (const code of codes) {
    const ms = []; const as = [];
    for (const [co, a] of Object.entries(coAtt)) {
      cells[co] = cells[co] || {};
      const m = map[co]?.[code] ?? null;
      if (!m) { cells[co][code] = null; continue; }
      const v = xround(((a ?? 0) * m) / 3, 2);
      cells[co][code] = v;
      ms.push(m); as.push(v);
    }
    target[code] = ms.length ? xround(ms.reduce((x, y) => x + y, 0) / ms.length, 2) : null;
    attainment[code] = as.length ? xround(as.reduce((x, y) => x + y, 0) / as.length, 2) : null;
  }
  return { cells, target, attainment };
}

/** Default assignment weights when the internal pool is split among N assignments (Theory sheet). */
export function assignmentWeights(n, pool = 0.2) {
  const table = { 1: [1.0], 2: [0.5, 0.5], 3: [0.4, 0.4, 0.2], 4: [0.3, 0.3, 0.2, 0.2] };
  const share = table[n] ?? Array(n).fill(1 / Math.max(1, n));
  return share.map((s) => xround(s * pool, 4));
}
