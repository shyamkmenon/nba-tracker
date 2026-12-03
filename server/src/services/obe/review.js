// The admin's side of course files (ported from public/admin/progress.php, review.php and reports.php):
// approve / return steps, the progress board cells and the department report. Pure: no database.
import { DIVISION_KEYS } from './attainmentRun.js';
import { setActivity, statusOf, STATUS_LABELS } from './checklist.js';
import { wordCount } from './mapping.js';
import { numberFormat } from './php.js';

/** Short column headings of the progress board. */
export const SHORT = {
  course_info: 'Info', cos: 'COs', co_wk: 'WK', co_pi_po: 'PO', co_pi_pso: 'PSO', justification: 'Just.', syllabus: 'Syll.',
  proposed_plan: 'Plan', actual_plan: 'Actual', assessments: 'Assess.', marks: 'Marks', university: 'Univ', exit_survey: 'Survey',
  division_attainment: 'Div. att.', attainment: 'Attain.', improvement: 'Gaps'
};
export const SYM = { not_started: '', in_progress: '…', submitted: '●', approved: '✓', returned: '↩' };

/** Which rows a review action touches: a division item → one division (div given) or every division; else the course row. */
export function reviewTargets(akey, div, letters) {
  if (!DIVISION_KEYS.includes(akey)) return [null];
  return div && letters.includes(div) ? [div] : [...letters];
}

/**
 * Approve or return one step (review.php). off = { checklist, divisionChecklist, divisions }.
 * Returns { ok, message } — the PHP flash text.
 */
export function reviewStep(off, action, akey, div, remarks, letters, validKeys, userId = null) {
  if (!validKeys.includes(akey)) return { ok: false, message: 'Unknown step.' };
  const targets = reviewTargets(akey, div, letters);
  let n = 0;
  if (action === 'approve') {
    for (const d of targets) if (statusOf(off, akey, d) === 'submitted') { setActivity(off, akey, 'approved', null, userId, d); n++; }
    return n ? { ok: true, message: 'Approved.' } : { ok: false, message: 'Only a submitted step can be approved.' };
  }
  if (action === 'return') {
    const why = String(remarks ?? '').trim();
    if (wordCount(why) < 3) return { ok: false, message: 'Write a short remark so the faculty knows what to change.' };
    for (const d of targets) if (['submitted', 'approved', 'in_progress'].includes(statusOf(off, akey, d))) { setActivity(off, akey, 'returned', why, userId, d); n++; }
    return n ? { ok: true, message: 'Returned to the faculty with your remark.' } : { ok: false, message: 'This step has not been started.' };
  }
  return { ok: false, message: 'Unknown action.' };
}

/** Approve every submitted item: division items per division, then the other course items (approve_all). */
export function approveAll(off, userId = null) {
  let n = 0;
  for (const r of off.divisionChecklist.filter((x) => x.status === 'submitted').map((x) => ({ ...x }))) { setActivity(off, r.akey, 'approved', null, userId, r.division); n++; }
  for (const k of off.checklist.filter((x) => x.status === 'submitted').map((x) => x.akey)) {
    if (DIVISION_KEYS.includes(k)) continue;
    setActivity(off, k, 'approved', null, userId); n++;
  }
  return { ok: true, message: `${n} item(s) approved.` };
}

/** Cells of one course on the progress board: { akey: { status, sym, title, applicable } } and the done count. */
export function boardCells(off, acts, applicable) {
  const cells = {}; let done = 0;
  for (const a of acts) {
    if (!applicable.includes(a.key)) { cells[a.key] = { applicable: false, status: null, sym: '–', title: 'Not needed for this course' }; continue; }
    const row = off.checklist.find((r) => r.akey === a.key) || {};
    const s = row.status || 'not_started';
    if (s === 'submitted' || s === 'approved') done++;
    const divs = off.divisionChecklist.filter((r) => r.akey === a.key).sort((x, y) => (x.division < y.division ? -1 : 1)).map((r) => `${r.division}: ${STATUS_LABELS[r.status]}`);
    const title = `${a.label}: ${STATUS_LABELS[s]}${row.remarks ? ` — ${row.remarks}` : ''}${divs.length > 1 ? ` (${divs.join('; ')})` : ''}`;
    cells[a.key] = { applicable: true, status: s, sym: SYM[s], title };
  }
  return { cells, done, total: applicable.length };
}

/** Counts of course-level rows by status (the board's legend totals). */
export function boardTotals(offs) {
  const t = { submitted: 0, approved: 0, returned: 0 };
  for (const o of offs) for (const r of o.checklist || []) if (r.status in t) t[r.status]++;
  return t;
}

/**
 * Department averages over the courses' final runs (reports.php). courses: [{ po: { code: { target, attained } } }].
 * Returns { code: { att, tgt, n } } — plain averages over the courses mapped to that outcome.
 */
export function departmentAverages(courses, codes) {
  const avg = {};
  for (const code of codes) {
    const v = courses.map((o) => o.po[code]?.attained ?? null).filter((x) => x !== null);
    const t = courses.map((o) => o.po[code]?.target ?? null).filter((x) => x !== null);
    avg[code] = { att: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, tgt: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null, n: v.length };
  }
  return avg;
}

export const f2 = (x) => (x === null || x === undefined ? '' : numberFormat(Number(x), 2));

/** Below-target outcomes of one course. */
export const gapCount = (po) => Object.values(po).filter((r) => r.attained !== null && r.attained !== undefined && Number(r.attained) < Number(r.target)).length;
