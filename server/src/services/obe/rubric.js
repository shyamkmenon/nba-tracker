// Rubric-based assessments (lab experiments, lab internal tests, any task marked on criteria). Pure: no database.
//
// An assessment of kind 'rubric' has
//   rubric: { taskWord: 'Experiment', sets: [{ key: 'R1', name, criteria: [{ key: 'c1', label, max }] }],
//             method: 'average' | 'best' | 'total', bestN, outOf, blankAsZero }
//   items:  one per task (experiment / test): { _id, qno: 'E1', title, cos: [coNo], coWeights: { coNo: % } | null,
//           rubricSet: 'R1', maxMarks: total of the set }   (coWeights: a task on several COs, the share of each)
// A student's marks: rubric = { itemId: { criterionKey: mark } } and marks = { itemId: total }, so the attainment engine
// sees each experiment as one "question" whose CO(s) are the experiment's CO(s): attainment per experiment and per CO
// comes from the same rules as a question paper.
import { xround, toFloat } from './php.js';

export const METHODS = {
  average: 'Average of all',
  best: 'Average of the best N',
  total: 'Total of all, scaled'
};
export const TASK_WORDS = ['Experiment', 'Test', 'Exercise', 'Task', 'Review'];
const blank = (v) => v === null || v === undefined || v === '';
const clean = (s, n = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const prefix = (word) => (word === 'Test' ? 'T' : word === 'Review' ? 'R' : word === 'Task' ? 'K' : word === 'Exercise' ? 'X' : 'E');

/** A ready-made start: the usual lab rubric, or the lab internal test's. */
export function defaultRubric(test = false) {
  return test
    ? { taskWord: 'Test', method: 'average', bestN: 1, outOf: 25, blankAsZero: true, sets: [{ key: 'R1', name: 'Lab test rubric', criteria: [{ key: 'c1', label: 'Algorithm', max: 10 }, { key: 'c2', label: 'Implementation', max: 15 }, { key: 'c3', label: 'Inference / result', max: 15 }, { key: 'c4', label: 'Viva', max: 10 }] }] }
    : { taskWord: 'Experiment', method: 'average', bestN: 1, outOf: 20, blankAsZero: true, sets: [{ key: 'R1', name: 'Common rubric', criteria: [{ key: 'c1', label: 'Program implementation', max: 4 }, { key: 'c2', label: 'Execution and testing', max: 3 }, { key: 'c3', label: 'Record', max: 1 }, { key: 'c4', label: 'Viva voce', max: 2 }] }] };
}

/** Does a tool of the template look like it is marked on rubrics? (lab experiments, lab exam …) */
export const looksRubric = (leaf) => /exper|lab|practical|rubric|review|seminar|project/i.test(`${leaf.key} ${leaf.label}`);
export const looksTest = (leaf) => /test|exam/i.test(`${leaf.key} ${leaf.label}`);

/**
 * Check and tidy the set-up sent by the form.
 * input: { taskWord, method, bestN, outOf, blankAsZero, sets: [{ key, name, criteria: [{ key, label, max }] }],
 *          tasks: [{ id, title, cos: [..], coWeights: { co: % }, set }] }
 * Returns { rubric, tasks: [{ id, qno, title, cos, coWeights, rubricSet, maxMarks }], errors }.
 */
export function readRubricForm(input, coCount) {
  const errors = [];
  const taskWord = TASK_WORDS.includes(input.taskWord) ? input.taskWord : 'Experiment';
  const method = METHODS[input.method] ? input.method : 'average';
  const sets = []; const setKeys = new Set();
  (input.sets || []).forEach((s, i) => {
    const key = clean(s.key, 12) || `R${i + 1}`;
    if (setKeys.has(key)) { errors.push(`Two rubrics have the key ${key}.`); return; }
    setKeys.add(key);
    const name = clean(s.name) || `Rubric ${i + 1}`;
    const criteria = []; const ck = new Set();
    (s.criteria || []).forEach((c, j) => {
      const label = clean(c.label);
      const max = toFloat(c.max);
      if (!label && !max) return;                                    // an empty row of the form
      let k = clean(c.key, 12) || `c${j + 1}`;
      while (ck.has(k)) k = `${k}x`;
      ck.add(k);
      if (!label) errors.push(`${name}: a criterion has no name.`);
      if (!(max > 0)) errors.push(`${name}: enter the maximum mark of "${label || 'a criterion'}".`);
      criteria.push({ key: k, label, max: max > 0 ? max : 0 });
    });
    if (!criteria.length) errors.push(`${name}: add at least one criterion.`);
    sets.push({ key, name, criteria });
  });
  if (!sets.length) errors.push('Add at least one rubric.');
  const totalOf = Object.fromEntries(sets.map((s) => [s.key, s.criteria.reduce((a, c) => a + c.max, 0)]));
  const tasks = [];
  (input.tasks || []).forEach((t, i) => {
    const no = i + 1;
    const title = clean(t.title, 200);
    const cos = [...new Set((t.cos || []).map((c) => Math.trunc(Number(c))).filter((c) => c >= 1 && c <= coCount))].sort((a, b) => a - b);
    const set = setKeys.has(t.set) ? t.set : sets[0]?.key;
    const name = `${taskWord} ${no}${title ? ` (${title})` : ''}`;
    if (!cos.length) errors.push(`${name}: choose its CO.`);
    let coWeights = null;
    if (cos.length > 1) {
      const given = t.coWeights || {};
      const vals = cos.map((c) => (blank(given[c]) || String(given[c]).trim() === '' ? null : Number(given[c])));
      if (vals.every((v) => v === null)) coWeights = Object.fromEntries(cos.map((c, k) => [c, xround(k === cos.length - 1 ? 100 - xround(100 / cos.length, 2) * (cos.length - 1) : 100 / cos.length, 2)]));
      else if (vals.some((v) => v === null || !Number.isFinite(v) || v <= 0)) errors.push(`${name}: give every CO a weight above 0 (in %).`);
      else if (Math.abs(vals.reduce((a, b) => a + b, 0) - 100) > 0.01) errors.push(`${name}: the CO weights add up to ${xround(vals.reduce((a, b) => a + b, 0), 2)}%, not 100%.`);
      else coWeights = Object.fromEntries(cos.map((c, k) => [c, vals[k]]));
    }
    tasks.push({ id: t.id ? String(t.id) : '', qno: `${prefix(taskWord)}${no}`, title, cos, coWeights, rubricSet: set, maxMarks: totalOf[set] ?? 0 });
  });
  if (!tasks.length) errors.push(`Add at least one ${taskWord.toLowerCase()}.`);
  let bestN = Math.trunc(Number(input.bestN)) || 1;
  if (method === 'best' && (bestN < 1 || bestN > tasks.length)) errors.push(`"Best N": N must be between 1 and ${tasks.length || 1}.`);
  bestN = Math.max(1, Math.min(bestN, Math.max(1, tasks.length)));
  const outOf = toFloat(input.outOf);
  if (!(outOf > 0)) errors.push('Enter the mark this assessment is converted to (e.g. 20 for experiments, 25 for the lab test).');
  return { rubric: { taskWord, method, bestN, outOf: outOf > 0 ? outOf : 0, blankAsZero: input.blankAsZero !== false, sets }, tasks, errors: [...new Set(errors)] };
}

/** Items for the assessment: a task keeps its id (and so its marks); new ones get newId(). */
export function rubricItems(tasks, newId) {
  return tasks.map((t) => ({ _id: t.id || newId(), qno: t.qno, optionNo: t.qno, title: t.title, csvHeader: null, maxMarks: t.maxMarks, group: null, cos: t.cos, coWeights: t.coWeights || null, division: null, rubricSet: t.rubricSet }));
}

export const setOf = (rubric, item) => (rubric?.sets || []).find((s) => s.key === item.rubricSet) || rubric?.sets?.[0] || { criteria: [] };

/**
 * One student's marks on one task: keep known criteria, cap at their maximum. Returns { scores, total, errors }.
 * total = sum of the criteria given; null when nothing was given (not done / absent).
 */
export function scoreTask(set, given) {
  const scores = {}; const errors = []; let total = 0; let any = false;
  for (const c of set.criteria) {
    const v = given?.[c.key];
    if (blank(v)) { scores[c.key] = null; continue; }
    const m = Number(String(v).trim());
    if (!Number.isFinite(m) || m < 0) { errors.push(`"${v}" is not a mark (${c.label}).`); scores[c.key] = null; continue; }
    if (m > c.max + 1e-9) errors.push(`${m} is more than the maximum ${c.max} for ${c.label}.`);
    scores[c.key] = Math.min(m, c.max); total += Math.min(m, c.max); any = true;
  }
  return { scores, total: any ? xround(total, 2) : null, errors };
}

/**
 * The converted mark of one student: tasks [{ mark | null, max }] → mark out of rubric.outOf.
 *  average: mean of the task percentages; best: mean of the best N percentages; total: sum of marks / sum of maxima.
 *  A task with no mark counts as 0 when blankAsZero, else it is left out.
 */
export function finalMark(rubric, tasks) {
  const list = tasks.filter((t) => t.max > 0).map((t) => ({ mark: blank(t.mark) ? (rubric.blankAsZero ? 0 : null) : toFloat(t.mark), max: t.max })).filter((t) => t.mark !== null);
  if (!list.length || tasks.every((t) => blank(t.mark))) return null;
  const out = toFloat(rubric.outOf);
  if (rubric.method === 'total') return xround((list.reduce((a, t) => a + t.mark, 0) / list.reduce((a, t) => a + t.max, 0)) * out, 2);
  let pcts = list.map((t) => t.mark / t.max);
  if (rubric.method === 'best') pcts = pcts.sort((a, b) => b - a).slice(0, Math.max(1, Math.trunc(rubric.bestN) || 1));
  return xround((pcts.reduce((a, b) => a + b, 0) / pcts.length) * out, 2);
}

/** Column heading of one criterion in the marks CSV: "E1 Program implementation [4]". */
export const csvHeading = (item, c) => `${item.qno} ${c.label} [${c.max}]`;
const norm = (s) => String(s ?? '').replace(/\[[^\]]*\]/g, '').replace(/[^a-z0-9]+/gi, '').toLowerCase();

/** Match the headings of a marks file to { col: { itemId, key } }. Missing columns are simply not changed. */
export function matchColumns(header, items, rubric) {
  const want = new Map();
  for (const it of items) for (const c of setOf(rubric, it).criteria) want.set(norm(`${it.qno} ${c.label}`), { itemId: String(it._id), key: c.key });
  const out = {};
  header.forEach((h, i) => { const hit = want.get(norm(h)); if (hit) out[i] = hit; });
  return out;
}

/** Find the register-number and name columns of a marks file. */
export function idColumns(header) {
  const low = header.map((h) => String(h ?? '').toLowerCase());
  const reg = low.findIndex((h) => /reg|admission|roll|university no|student id/.test(h));
  const name = low.findIndex((h) => h.includes('name'));
  return { reg, name };
}

/** Class summary of one criterion: average mark and % of students who reached the target. */
export function criterionStats(rows, set, itemId, targetPct) {
  return set.criteria.map((c) => {
    const vals = rows.map((r) => r?.[itemId]?.[c.key]).filter((v) => !blank(v)).map(Number);
    const ok = vals.filter((v) => v >= (c.max * targetPct) / 100 - 1e-9).length;
    return { key: c.key, label: c.label, max: c.max, n: vals.length, avg: vals.length ? xround(vals.reduce((a, b) => a + b, 0) / vals.length, 2) : null, pct: vals.length ? xround((ok / vals.length) * 100) : null };
  });
}
