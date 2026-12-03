// The link between the OBE module and the NBA Tracker. Pure: no database.
//  1. Course-file steps become NBA tasks (due dates from the semester calendar, reminders as for every task),
//     and each task's status follows its step: submitted → submitted, approved → verified, returned → rejected.
//  2. The course-level tables of the QAR / SAR (1.3.2, 1.4.1, 1.4.2, 3.7.1, 3.7.2, 3.8, 8.1.1, 8.1.2),
//     built from the course files and their final attainment runs.
import { addDays, isoDay } from '../../utils/dates.js';
import { anchorDate } from '../taskEngine.js';
import { DIVISION_KEYS } from './attainmentRun.js';
import { PAGE_OF } from './checklist.js';
import { templateLeaves } from './toolTree.js';
import { numberFormat, num } from './php.js';
import { letterSort } from './offerings.js';

/**
 * When each course-file step is due, which SAR criteria and evidence files it feeds (from the master sheet:
 * CO–PO mapping 1.3.2 / 1.4.2 → P.5; course plan → P.14; assessment 3.1 → P.13; CO attainment 3.7.x → P.15;
 * PO/PSO attainment 3.8.1 → P.12; actions 8.1.1 → P.15, 8.1.2 → P.12).
 */
export const STEP_TASKS = {
  course_info: { trigger: 'SEM_START', offset: 7, criteria: ['1.4.1'], files: ['P.5'] },
  cos: { trigger: 'SEM_START', offset: 7, criteria: ['1.4.1'], files: ['P.5'] },
  co_wk: { trigger: 'SEM_START', offset: 14, criteria: ['1.3.2', '1.4.2'], files: ['P.5'] },
  co_pi_po: { trigger: 'SEM_START', offset: 14, criteria: ['1.3.2', '1.4.2'], files: ['P.5'] },
  co_pi_pso: { trigger: 'SEM_START', offset: 14, criteria: ['1.3.2', '1.4.2'], files: ['P.5'] },
  justification: { trigger: 'SEM_START', offset: 21, criteria: ['1.4.2'], files: ['P.5'] },
  syllabus: { trigger: 'SEM_START', offset: 7, criteria: ['3.7.2'], files: ['P.14'] },
  proposed_plan: { trigger: 'SEM_START', offset: 7, criteria: ['3.7.2'], files: ['P.14'] },
  assessments: { trigger: 'MID_TERM', offset: 7, criteria: ['3.1', '3.7.1'], files: ['P.13', 'P.15'] },
  actual_plan: { trigger: 'LAST_WORKING_DAY', offset: 0, criteria: ['3.7.2'], files: ['P.14'] },
  exit_survey: { trigger: 'LAST_WORKING_DAY', offset: 0, criteria: ['3.8.1'], files: ['P.12'] },
  marks: { trigger: 'LAST_WORKING_DAY', offset: 7, criteria: ['3.1', '3.7.2'], files: ['P.13', 'P.15'] },
  university: { trigger: 'RESULT_DATE', offset: 7, criteria: ['3.2', '3.7.2'], files: ['P.15'] },
  division_attainment: { trigger: 'RESULT_DATE', offset: 14, criteria: ['3.7.2'], files: ['P.15'] },
  attainment: { trigger: 'RESULT_DATE', offset: 21, criteria: ['3.7.2', '3.8.1'], files: ['P.15', 'P.12'] },
  improvement: { trigger: 'RESULT_DATE', offset: 28, criteria: ['8.1.1', '8.1.2'], files: ['P.15', 'P.12'] }
};

/** General task templates that the course-file tasks replace when a semester has course files. */
export const OBE_COVERED_TEMPLATES = ['T03', 'T04', 'T18', 'T19', 'T20'];

/** The NBA task status that follows a course-file step's status. */
export const TASK_STATUS_OF = { not_started: 'not_started', in_progress: 'in_progress', submitted: 'submitted', approved: 'verified', returned: 'rejected' };

/** Task key of a course-file step (unique, so generating again never makes duplicates). */
export const obeTaskKey = (offeringId, akey, div) => `obe:${offeringId}:${akey}:${div ?? 'all'}`;

/**
 * Tasks for the course files of one semester.
 * offerings: [{ _id, code, name, coordinator (id | null), divisions: [{ letter, faculty (id | null) }], applicable: [akey], labels: { akey: label } }]
 * Returns { plans, skipped } in the shape of planSemesterTasks().
 */
export function planObeTasks({ semester, academicYear, offerings }) {
  const plans = []; const skipped = [];
  for (const o of offerings) {
    const letters = o.divisions.map((d) => d.letter).sort(letterSort);
    const multi = letters.length > 1;
    for (const akey of o.applicable) {
      const rule = STEP_TASKS[akey];
      if (!rule) continue;
      const anchor = anchorDate(rule.trigger, semester, academicYear);
      if (!anchor) { skipped.push({ template: `${o.code} ${akey}`, reason: `date for ${rule.trigger} is not set` }); continue; }
      const dueDate = addDays(anchor, rule.offset);
      const page = PAGE_OF[akey] || '';
      const base = { dueDate, criterionCodes: rule.criteria, evidenceFiles: rule.files, reminderDays: [7, 2, 0], escalateAfterDays: 3 };
      if (DIVISION_KEYS.includes(akey)) {
        for (const l of letters) {
          const who = o.divisions.find((d) => d.letter === l)?.faculty || o.coordinator;
          if (!who) { skipped.push({ template: `${o.code} ${akey} (${l})`, reason: 'no faculty member for this division' }); continue; }
          plans.push({
            ...base, key: obeTaskKey(o._id, akey, l), assignee: String(who),
            title: `${o.code}: ${o.labels[akey]}${multi ? ` (division ${l})` : ''}`,
            link: `/course/${o._id}/${page}${multi ? `?div=${encodeURIComponent(l)}${akey === 'division_attainment' ? `&scope=${encodeURIComponent(l)}` : ''}` : ''}`,
            source: { kind: 'obe', offering: String(o._id), akey, division: l }
          });
        }
      } else {
        if (!o.coordinator) { skipped.push({ template: `${o.code} ${akey}`, reason: 'no course coordinator' }); continue; }
        plans.push({
          ...base, key: obeTaskKey(o._id, akey, null), assignee: String(o.coordinator),
          title: `${o.code}: ${o.labels[akey]}`, link: `/course/${o._id}/${page}`,
          source: { kind: 'obe', offering: String(o._id), akey, division: null }
        });
      }
    }
  }
  return { plans, skipped };
}

/** The status a course-file task should have now; null = leave it (archived tasks are not touched). */
export function syncedStatus(task, off) {
  if (task.status === 'archived') return null;
  const { akey, division } = task.source || {};
  const row = division ? (off.divisionChecklist || []).find((r) => r.akey === akey && r.division === division) : (off.checklist || []).find((r) => r.akey === akey);
  const want = TASK_STATUS_OF[row?.status || 'not_started'];
  return want === task.status ? null : want;
}

// ------------------------------------------------------------------ QAR / SAR tables

const cell = (t, c = '') => ({ t: String(t), c });
const f2 = (x) => (x === null || x === undefined ? '-' : numberFormat(Number(x), 2));
const INPUT_TEXT = { items: 'Question / rubric marks', university_grade: 'University grade', university_mark: 'End-semester mark', survey: 'Rating survey (1–5 per CO)' };

/**
 * All course-level QAR / SAR tables for a set of course files.
 * courses: [{ code, name, semesterNo, category, template, cos: [{ co_no, statement }],
 *             mapAvg: { code: average mapping value | null },          // course articulation (1.4.2)
 *             run: null | { co: { coNo: final }, po: { code: { target, attained } } },
 *             actions: [{ code | null, observation, actionPlan }] }]
 * codes: PO and PSO codes in order; coTarget: the set attainment level for every CO.
 */
export function nbaTables(courses, codes, coTarget) {
  const sorted = [...courses].sort((a, b) => a.semesterNo - b.semesterNo || String(a.code).localeCompare(String(b.code)));
  const withRun = sorted.filter((c) => c.run);

  // 1.3.2 POs/PSOs and the courses mapped to them
  const t132 = { head: ['PO / PSO', 'List of courses'], rows: codes.map((code) => [cell(code, 'co'), cell(sorted.filter((c) => c.mapAvg[code] !== null && c.mapAvg[code] !== undefined).map((c) => c.code).join(', ') || '—', 'txt')]) };

  // 1.4.1 course outcomes, semester-wise
  const t141 = { head: ['Sem', 'Course', 'CO', 'Course outcome'], rows: [] };
  for (const c of sorted) for (const co of c.cos) t141.rows.push([cell(c.semesterNo, 'c'), cell(c.code, 'c'), cell(`CO${co.co_no}`, 'co'), cell(co.statement, 'txt')]);

  // 1.4.2 course articulation matrix (average of the CO mapping values)
  const t142 = { head: ['Course code', 'Course name', ...codes], rows: sorted.map((c) => [cell(c.code, 'co'), cell(c.name, 'txt'), ...codes.map((code) => cell(f2(c.mapAvg[code] ?? null), 'c'))]) };

  // 3.7.1 assessment tools and processes, by course category
  const t371 = { head: ['Course category', 'Group', 'Assessment tool', 'Weight', 'Data used'], rows: [] };
  const seen = new Set();
  for (const c of sorted) {
    if (seen.has(c.category)) continue;
    seen.add(c.category);
    for (const l of templateLeaves(c.template)) {
      const group = (l.path || [])[1] || '';
      t371.rows.push([cell(c.category, 'txt'), cell(group, 'txt'), cell(`${l.label}${l.multiple ? ' (one or more)' : ''}`, 'txt'), cell(num(l.weight), 'c'), cell(INPUT_TEXT[l.input ?? 'items'] || '', 'txt')]);
    }
  }

  // 3.7.2 CO attainment of all courses with respect to the set level
  const maxCo = Math.max(1, ...withRun.flatMap((c) => Object.keys(c.run.co).map(Number)));
  const coNos = Array.from({ length: maxCo }, (_, i) => i + 1);
  const t372 = { head: ['Course', ...coNos.map((k) => `CO${k}`), 'COs at or above the set level'], rows: [] };
  const below = [];
  for (const c of withRun) {
    const vals = coNos.map((k) => c.run.co[k] ?? null);
    const have = vals.filter((v) => v !== null);
    const met = have.filter((v) => v >= coTarget).length;
    t372.rows.push([cell(c.code, 'co'), ...vals.map((v) => cell(f2(v), v !== null && v < coTarget ? 'c bad' : 'c')), cell(`${met} of ${have.length}`, 'c')]);
    coNos.forEach((k) => { const v = c.run.co[k]; if (v !== null && v !== undefined && v < coTarget) below.push({ c, k, v }); });
  }

  // 3.8 PO / PSO attainment: course × outcome, direct attainment = average over the courses addressing it
  const t38 = { head: ['Course', ...codes], rows: withRun.map((c) => [cell(c.code, 'co'), ...codes.map((code) => cell(f2(c.run.po[code]?.attained ?? null), 'c'))]) };
  const avg = (code, k) => { const v = withRun.map((c) => c.run.po[code]?.[k]).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const direct = Object.fromEntries(codes.map((code) => [code, avg(code, 'attained')]));
  const target = Object.fromEntries(codes.map((code) => [code, avg(code, 'target')]));
  const t38sum = { head: ['Assessment', ...codes], rows: [
    [cell('Direct attainment', 'co'), ...codes.map((code) => cell(f2(direct[code]), 'val'))],
    [cell('Indirect attainment', 'co'), ...codes.map(() => cell('', 'c'))],
    [cell('Target (average mapping)', 'co'), ...codes.map((code) => cell(f2(target[code]), 'c'))]
  ] };

  // 8.1.1 actions on CO attainment (COs below the set level), 8.1.2 actions on PO / PSO attainment
  const general = (c) => c.actions.find((a) => !a.code) || null;
  const t811 = { head: ['Course', 'CO', 'Attainment', 'Set level', 'Observation', 'Action'], rows: below.map(({ c, k, v }) => {
    const g = general(c);
    return [cell(c.code, 'co'), cell(`CO${k}`, 'c'), cell(f2(v), 'c'), cell(f2(coTarget), 'c'), cell(g && g.observation !== '-' ? g.observation : '—', 'txt'), cell(g?.actionPlan || '—', 'txt')];
  }) };
  const t812 = { head: ['Course', 'PO / PSO', 'Target', 'Attained', 'Observation', 'Action'], rows: [] };
  for (const c of withRun) for (const code of codes) {
    const r = c.run.po[code];
    if (!r || r.attained === null || r.attained === undefined || r.attained >= r.target) continue;
    const a = c.actions.find((x) => x.code === code);
    t812.rows.push([cell(c.code, 'co'), cell(code, 'c'), cell(f2(r.target), 'c'), cell(f2(r.attained), 'c'), cell(a?.observation || '(not written yet)', 'txt'), cell(a?.actionPlan || '', 'txt')]);
  }

  return {
    t132, t141, t142, t371, t372, t38, t38sum, t811, t812,
    summary: { courses: sorted.length, withRun: withRun.length, without: sorted.filter((c) => !c.run).map((c) => c.code), cosBelow: below.length, posBelow: t812.rows.length, direct, target }
  };
}

/** Which tables go into which evidence file of the vault. */
export const EVIDENCE_PACKS = {
  mapping: { fileNo: 'P.5', criteria: ['1.3.2', '1.4.1', '1.4.2'], title: 'Course outcomes and CO–PO/PSO articulation', tables: ['t132', 't141', 't142'] },
  co: { fileNo: 'P.15', criteria: ['3.7.1', '3.7.2', '8.1.1'], title: 'CO attainment of all courses and actions', tables: ['t371', 't372', 't811'] },
  po: { fileNo: 'P.12', criteria: ['3.8.1', '8.1.2'], title: 'PO / PSO attainment and actions', tables: ['t38', 't38sum', 't812'] }
};

export const TABLE_TITLES = {
  t132: '1.3.2 Mapping between the courses and POs / PSOs', t141: '1.4.1 Course outcomes (semester-wise)', t142: '1.4.2 Course articulation matrix (average CO–PO/PSO mapping)',
  t371: '3.7.1 Assessment tools and processes used for CO evaluation', t372: '3.7.2 CO attainment of all courses with respect to the set level',
  t38: '3.8.1 PO / PSO attainment by course (final runs)', t38sum: '3.8.1 Direct and indirect PO / PSO attainment',
  t811: '8.1.1 Actions on CO attainment (COs below the set level)', t812: '8.1.2 Actions on PO / PSO attainment (below target)'
};

export const today = () => isoDay(new Date());
