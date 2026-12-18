// Attainment of one course offering: the pure parts of app/lib/AttainmentRun.php, Assessments.php and Divisions.php.
// The database parts (loading marks, saving runs) live in the routes and use these functions.

import { xround, toFloat, num } from './php.js';
import { item, assessmentCO, applyChoice } from './attainment.js';

const isLeaf = (n) => !n.children || n.children.length === 0;

/**
 * Replace each template tool by the real assessments of the offering (expand_template).
 * A tool that can repeat (assignments) becomes one row per assessment, sharing the tool's weight
 * (split as in the workbook: 2 -> 0.5/0.5, 3 -> 0.4/0.4/0.2 ...), flat beside its siblings as in Excel.
 * byKey: { toolKey: [{ id, name, weight | null }, ...] }. Notes are pushed into `notes`.
 */
export function expandTemplate(node, byKey, notes) {
  if (isLeaf(node)) return [node];
  const kids = [];
  for (const ch of node.children) {
    if (!isLeaf(ch)) { kids.push(expandTemplate(ch, byKey, notes)[0]); continue; }
    const input = ch.input ?? 'items';
    if (input === 'survey') { kids.push({ source: `survey:${ch.key ?? 'survey'}`, ...ch }); continue; }
    if (input !== 'items') { kids.push({ source: input, ...ch }); continue; }
    const list = byKey[ch.key] ?? [];
    if (!list.length) { kids.push({ source: `none:${ch.key}`, missing: true, ...ch }); continue; }
    if (!ch.multiple) {
      const a = list[0];
      kids.push({ label: a.name, weight: ch.weight, source: `a${a.id}`, tool: ch.label });
      continue;
    }
    const k = list.length;
    const share = ch.split?.[String(k)] ?? Array(k).fill(1 / k);
    const added = list.map((a, i) => {
      const w = a.weight !== null && a.weight !== undefined ? toFloat(a.weight) : xround(toFloat(ch.weight) * toFloat(share[i]), 4);
      return { label: a.name, weight: w, source: `a${a.id}`, tool: ch.label };
    });
    kids.push(...added);
    notes.push(`${ch.label}: ${k} assessment(s) share weight ${ch.weight} → ${added.map((x) => num(x.weight)).join(' + ')}.`);
  }
  return [{ ...node, children: kids }];
}

/** Weighted values with CO numbers (which may not start at 1) as keys (weighted_by_co). */
export function weightedByCo(kids, coNo) {
  const out = {};
  for (const k of coNo) {
    let n = 0; let d = 0;
    for (const c of kids) {
      const v = c.values?.[k] ?? null;
      if (v === null) continue;
      n += v * toFloat(c.weight); d += toFloat(c.weight);
    }
    out[k] = d > 0 ? xround(n / d, 2) : null;
  }
  return out;
}

/** Attainment.evaluate, with CO numbers as keys; keeps every field of the node (evaluate_by_co). */
export function evaluateByCo(node, sources, coNo) {
  if (isLeaf(node)) {
    const key = node.source ?? node.key;
    const values = {};
    for (const k of coNo) values[k] = sources[key]?.[k] ?? null;
    // PHP `$node + [...]`: the node's own fields win, values and children are only added
    return { values, children: [], ...node };
  }
  const kids = node.children.map((c) => evaluateByCo(c, sources, coNo));
  return { ...node, children: kids, values: weightedByCo(kids, coNo) };
}

/** Flatten the evaluated tree into table rows: [depth, label, weight, values, isGroup, tool, missing]. */
export function attainmentRows(node, depth = 0) {
  let rows = [[depth, node.label, depth ? toFloat(node.weight) : null, node.values, !isLeaf(node), node.tool ?? null, Boolean(node.missing)]];
  for (const c of node.children || []) rows = rows.concat(attainmentRows(c, depth + 1));
  return rows;
}

/**
 * Per-question result and per-CO value of one assessment (Steps 1 and 2), as assessment_summary().
 * items: [{ id, option_no, choice_group_id, answer_count, max_marks, cos: [coNo] }]  in question order
 * marks: [{ itemId: mark | null }]  one object per student
 */
export function assessmentSummary(items, marks, coCount, rules) {
  const qmeta = new Map(); const groups = {};
  for (const it of items) {
    qmeta.set(String(it.id), { option: it.option_no, group: it.choice_group_id ? `G${it.choice_group_id}` : null });
    if (it.choice_group_id) groups[`G${it.choice_group_id}`] = { answer: Math.trunc(toFloat(it.answer_count)) };
  }
  const cols = Object.fromEntries(items.map((it) => [String(it.id), []]));
  for (const row of marks) {
    const full = {};
    for (const it of items) full[String(it.id)] = row[it.id] ?? null;
    const clean = Object.keys(groups).length ? applyChoice(full, qmeta, groups) : full;
    for (const it of items) cols[String(it.id)].push(clean[String(it.id)]);
  }
  // each CO has its cut-off (rules.co_target, else rules.target_pct): a question on two COs is judged for each
  const cutOf = (co) => rules.co_target?.[co] ?? rules.target_pct;
  const res = {}; const forCo = [];
  for (const it of items) {
    const col = cols[String(it.id)]; const max = toFloat(it.max_marks);
    const first = it.cos?.[0];
    const r = item(col, max, { ...rules, target_pct: cutOf(first) });
    res[it.id] = { ...r, item: it, cutoff: cutOf(first) };
    for (const co of it.cos || []) {
      const rc = cutOf(co) === cutOf(first) ? r : item(col, max, { ...rules, target_pct: cutOf(co) });
      // a task on several COs with a weight for each (lab experiments): it counts for each CO by that share
      const w = it.co_weights && (it.cos || []).length > 1 ? toFloat(it.co_weights[co] ?? 0) / 100 : 1;
      forCo.push({ cos: [co], level: rc.level, weight: w });
    }
  }
  return { items: res, co: assessmentCO(forCo, coCount), students: marks.length };
}

/**
 * Maximum total of an assessment: compulsory questions + the best options of each choice group.
 * items: [{ max, group | null, option }]; answers: { group: n }
 */
export function assessmentMaxTotal(items, answers) {
  let total = 0; const opts = {};
  for (const it of items) {
    if (!it.group) { total += toFloat(it.max); continue; }
    opts[it.group] = opts[it.group] || {};
    opts[it.group][it.option] = (opts[it.group][it.option] ?? 0) + toFloat(it.max);
  }
  for (const [g, o] of Object.entries(opts)) {
    const vals = Object.values(o).sort((a, b) => b - a);
    total += vals.slice(0, Math.max(1, Math.trunc(toFloat(answers[g] ?? 1)))).reduce((a, b) => a + b, 0);
  }
  return total;
}

/** Course-level status of a division item = the combined state of all divisions. */
export function combineStatus(ss) {
  if (!ss.length) return 'not_started';
  if (ss.includes('returned')) return 'returned';
  if (ss.every((s) => s === 'approved')) return 'approved';
  if (ss.every((s) => s === 'approved' || s === 'submitted')) return 'submitted';
  if (ss.some((s) => s !== 'not_started')) return 'in_progress';
  return 'not_started';
}

/** Checklist items done separately by every division. */
export const DIVISION_KEYS = ['proposed_plan', 'actual_plan', 'marks', 'university', 'exit_survey', 'division_attainment'];
