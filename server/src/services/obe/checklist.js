// The course-file checklist and progress (ported from app/lib/CourseData.php, bootstrap.php set_activity
// and lib/Divisions.php). Works on an offering's `checklist` and `divisionChecklist` arrays; no database.
import { combineStatus, DIVISION_KEYS } from './attainmentRun.js';
import { templateLeaves } from './toolTree.js';
import { xround } from './php.js';

export const STATUS_LABELS = { not_started: 'Not started', in_progress: 'In progress', submitted: 'Submitted', approved: 'Approved', returned: 'Returned' };

/** The faculty steps of a course, in order: page => [label, group, checklist keys]. */
export const COURSE_STEPS = [
  ['details', 'Course details and COs', 'Outcomes and mapping', ['course_info', 'cos']],
  ['wk', 'CO–WK mapping', 'Outcomes and mapping', ['co_wk']],
  ['po', 'CO–PO mapping', 'Outcomes and mapping', ['co_pi_po']],
  ['pso', 'CO–PSO mapping', 'Outcomes and mapping', ['co_pi_pso']],
  ['justify', 'Justification', 'Outcomes and mapping', ['justification']],
  ['final', 'Final mapping table', 'Outcomes and mapping', []],
  ['docs', 'Syllabus and course plans', 'Course documents', ['syllabus', 'proposed_plan', 'actual_plan']],
  ['tools', 'Tools and weights', 'Assessment', []],
  ['assess', 'Assessments and marks', 'Assessment', ['assessments', 'marks']],
  ['results', 'University result and survey', 'Assessment', ['university', 'exit_survey']],
  ['attainment', 'Attainment', 'Attainment', ['division_attainment', 'attainment']],
  ['gaps', 'Gap analysis', 'Attainment', ['improvement']]
];

/** Who does each page: the coordinator ('course'), each division ('division'), or both ('mixed'). */
export const PAGE_OWNER = { details: 'course', wk: 'course', po: 'course', pso: 'course', justify: 'course', final: 'course', docs: 'mixed', tools: 'course', assess: 'mixed', results: 'division', attainment: 'mixed', gaps: 'course' };

/** Page of each checklist key (for links from the checklist). */
export const PAGE_OF = Object.fromEntries(COURSE_STEPS.flatMap(([page, , , keys]) => keys.map((k) => [k, page])));

/** The offering's template: the frozen copy, else the category's. */
export const offeringTemplate = (templateSnapshot, categoryTemplate) => templateSnapshot || categoryTemplate || { label: 'CO attainment', children: [] };

/** Result inputs of a template: { university_grade?, university_mark?, survey? } -> first leaf of each (Results.php result_inputs). */
export function resultInputs(template) {
  const out = {};
  for (const l of templateLeaves(template)) {
    const inp = l.input ?? 'items';
    if (['university_grade', 'university_mark', 'survey', 'attendance'].includes(inp) && !(inp in out)) out[inp] = l;
  }
  return out;
}

/** Tools marked from question papers (Assessments.php item_leaves). */
export const itemLeaves = (template) => templateLeaves(template).filter((l) => (l.input ?? 'items') === 'items');

/** Checklist keys that apply to this offering (a seminar has no university result, etc.). */
export function applicableAkeys(activityKeys, template, divisionCount, opts = {}) {
  const inp = resultInputs(template);
  const items = itemLeaves(template).length > 0;
  return activityKeys.filter((k) => {
    if (k === 'co_pi_pso') return !opts.noPso;                       // a department without PSOs (first year)
    if (k === 'university') return 'university_grade' in inp || 'university_mark' in inp;
    if (k === 'exit_survey') return 'survey' in inp;
    if (k === 'assessments' || k === 'marks') return items;
    if (k === 'division_attainment') return divisionCount > 1;
    return true;
  });
}

const statusMap = (checklist) => Object.fromEntries((checklist || []).map((r) => [r.akey, r.status]));

/** Steps of the offering with an overall status each, plus the progress %. */
export function courseProgress(checklist, applicable, templateSnapshot) {
  const st = statusMap(checklist);
  const steps = [];
  for (const [page, label0, group, keys0] of COURSE_STEPS) {
    const keys = keys0.filter((k) => applicable.includes(k));
    let label = label0;
    if (page === 'results') {
      if (!keys.length) continue;
      label = keys.length === 2 ? 'University result and survey' : (keys.includes('exit_survey') ? 'Course exit survey' : 'University result');
    }
    if (page === 'assess' && !keys.length) continue;
    if (page === 'pso' && !keys.length) continue;                    // a department without PSOs
    let ss = keys.map((k) => st[k] || 'not_started');
    if (page === 'tools') ss = [templateSnapshot ? 'submitted' : 'not_started'];
    if (page === 'final') ss = [['submitted', 'approved'].includes(st.justification || '') ? 'submitted' : ((st.co_pi_po || 'not_started') === 'not_started' ? 'not_started' : 'in_progress')];
    let s;
    if (ss.includes('returned')) s = 'returned';
    else if (ss.length && ss.every((x) => x === 'approved')) s = 'approved';
    else if (ss.length && ss.every((x) => x === 'approved' || x === 'submitted')) s = 'submitted';
    else if (ss.some((x) => x !== 'not_started')) s = 'in_progress';
    else s = 'not_started';
    steps.push({ page, label, group, keys, status: s });
  }
  const done = applicable.filter((k) => ['submitted', 'approved'].includes(st[k] || '')).length;
  return { steps, done, total: applicable.length, pct: applicable.length ? xround((done * 100) / applicable.length) : 0 };
}

/** The page after $page in this offering's steps (null at the end). */
export function nextStep(progress, page) {
  const pages = progress.steps.map((s) => s.page);
  const i = pages.indexOf(page);
  return i === -1 ? null : (pages[i + 1] ?? null);
}

/** Set one checklist item (a division item with `div` goes to that division, then the course row is updated). */
export function setActivity(off, akey, status, remarks = null, userId = null, div = null, now = new Date()) {
  if (div !== null && DIVISION_KEYS.includes(akey)) {
    const dl = off.divisionChecklist;
    const row = dl.find((r) => r.division === div && r.akey === akey);
    const v = { division: div, akey, status, remarks, updatedBy: userId, updatedAt: now };
    if (row) Object.assign(row, v); else dl.push(v);
    const ss = off.divisions.map((d) => dl.find((r) => r.division === d.letter && r.akey === akey)?.status || 'not_started');
    return setActivity(off, akey, combineStatus(ss), null, userId, null, now);
  }
  const row = off.checklist.find((r) => r.akey === akey);
  const v = { akey, status, remarks, updatedBy: userId, updatedAt: now };
  if (row) Object.assign(row, v); else off.checklist.push(v);
  return off;
}

export function statusOf(off, akey, div = null) {
  if (div !== null && DIVISION_KEYS.includes(akey)) return off.divisionChecklist.find((r) => r.division === div && r.akey === akey)?.status || 'not_started';
  return off.checklist.find((r) => r.akey === akey)?.status || 'not_started';
}

/** After a change: move a submitted / approved / returned step back to "in progress" (keeps the remarks). */
export function touchStep(off, akey, userId = null, div = null) {
  const list = div !== null && DIVISION_KEYS.includes(akey) ? off.divisionChecklist.filter((r) => r.division === div) : off.checklist;
  const cur = list.find((r) => r.akey === akey);
  if ((cur?.status || '') !== 'in_progress') setActivity(off, akey, 'in_progress', cur?.remarks ?? null, userId, div);
  return off;
}
