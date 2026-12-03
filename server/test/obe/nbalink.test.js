// O9: OBE → NBA — course-file tasks, status that follows the checklist, and the QAR / SAR tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planObeTasks, syncedStatus, nbaTables, obeTaskKey, STEP_TASKS } from '../../src/services/obe/nbaLink.js';
import { ACTIVITY_KEYS, ACTIVITY_LABEL } from '../../src/services/obe/activities.js';
import { isoDay } from '../../src/utils/dates.js';

const semester = { startDate: new Date('2026-07-01'), midTermDate: new Date('2026-09-01'), lastWorkingDay: new Date('2026-11-14'), resultDate: null };

test('every checklist step has a task rule', () => {
  assert.deepEqual(ACTIVITY_KEYS.filter((k) => !STEP_TASKS[k]), []);
});

test('course-file tasks: coordinator for course steps, each division its own; missing dates are reported', () => {
  const off = { _id: 'o1', code: '24CSR504', coordinator: 'u1', divisions: [{ letter: 'B', faculty: 'u3' }, { letter: 'A', faculty: 'u2' }], applicable: ACTIVITY_KEYS, labels: ACTIVITY_LABEL };
  const { plans, skipped } = planObeTasks({ semester, academicYear: null, offerings: [off] });
  const cos = plans.find((p) => p.key === obeTaskKey('o1', 'cos', null));
  assert.equal(cos.assignee, 'u1'); assert.equal(isoDay(cos.dueDate), '2026-07-08'); assert.equal(cos.link, '/course/o1/details');
  assert.deepEqual(cos.criterionCodes, ['1.4.1']);
  const marksA = plans.find((p) => p.key === 'obe:o1:marks:A');
  assert.equal(marksA.assignee, 'u2'); assert.equal(marksA.title, '24CSR504: Marks uploaded (division A)'.replace('Marks uploaded', ACTIVITY_LABEL.marks));
  assert.equal(marksA.link, '/course/o1/assess?div=A'); assert.equal(isoDay(marksA.dueDate), '2026-11-21');
  assert.equal(plans.find((p) => p.key === 'obe:o1:division_attainment:B'), undefined, 'result date not set');
  assert.ok(skipped.some((s) => s.reason === 'date for RESULT_DATE is not set'));
  // a division with nobody goes to the coordinator; no coordinator → course steps skipped
  const p2 = planObeTasks({ semester, academicYear: null, offerings: [{ ...off, coordinator: null, divisions: [{ letter: 'A', faculty: null }] }] });
  assert.equal(p2.plans.filter((p) => p.source.division).length, 0);
  assert.ok(p2.skipped.some((s) => s.reason === 'no course coordinator'));
  assert.ok(p2.plans.every((p) => p.link.indexOf('?div=') === -1), 'one division: no division in the link');
});

test('task status follows the course-file step', () => {
  const off = { checklist: [{ akey: 'cos', status: 'approved' }, { akey: 'co_wk', status: 'returned' }], divisionChecklist: [{ akey: 'marks', division: 'A', status: 'submitted' }] };
  assert.equal(syncedStatus({ status: 'submitted', source: { akey: 'cos' } }, off), 'verified');
  assert.equal(syncedStatus({ status: 'not_started', source: { akey: 'co_wk' } }, off), 'rejected');
  assert.equal(syncedStatus({ status: 'in_progress', source: { akey: 'marks', division: 'A' } }, off), 'submitted');
  assert.equal(syncedStatus({ status: 'not_started', source: { akey: 'syllabus' } }, off), null);
  assert.equal(syncedStatus({ status: 'archived', source: { akey: 'cos' } }, off), null);
});

test('QAR / SAR tables', () => {
  const template = { label: 'r', children: [{ label: 'Direct', role: 'direct', children: [{ key: 'ie1', label: 'Internal exam 1', weight: 0.5, input: 'items' }, { key: 'u', label: 'University', weight: 0.5, input: 'university_grade' }] }, { label: 'Indirect', role: 'indirect', children: [{ key: 'survey', label: 'Course exit survey', weight: 1, input: 'survey' }] }] };
  const courses = [
    { code: 'B2', name: 'Two', semesterNo: 5, category: 'Theory', template, cos: [{ co_no: 1, statement: 'Apply x' }], mapAvg: { PO1: 2.5, PO2: null, PSO1: 3 },
      run: { co: { 1: 1.8, 2: 2.4 }, po: { PO1: { target: 2.5, attained: 1.5 }, PSO1: { target: 3, attained: 3 } } }, actions: [{ code: 'PO1', observation: 'Weak in derivations', actionPlan: 'Extra tutorials' }, { code: null, observation: 'General', actionPlan: 'More quizzes' }] },
    { code: 'A1', name: 'One', semesterNo: 3, category: 'Theory', template, cos: [], mapAvg: { PO1: 2, PO2: 1, PSO1: null }, run: null, actions: [] }
  ];
  const T = nbaTables(courses, ['PO1', 'PO2', 'PSO1'], 2);
  assert.deepEqual(T.t132.rows.map((r) => r.map((c) => c.t)), [['PO1', 'A1, B2'], ['PO2', 'A1'], ['PSO1', 'B2']]);
  assert.deepEqual(T.t142.rows[0].map((c) => c.t), ['A1', 'One', '2.00', '1.00', '-']);
  assert.equal(T.t371.rows.length, 3);
  assert.deepEqual(T.t371.rows[0].map((c) => c.t), ['Theory', 'Direct', 'Internal exam 1', '0.5', 'Question / rubric marks']);
  assert.deepEqual(T.t372.rows[0].map((c) => c.t), ['B2', '1.80', '2.40', '1 of 2']);
  assert.equal(T.t372.rows[0][1].c, 'c bad');
  assert.deepEqual(T.t38sum.rows[0].map((c) => c.t), ['Direct attainment', '1.50', '-', '3.00']);
  assert.deepEqual(T.t811.rows[0].map((c) => c.t), ['B2', 'CO1', '1.80', '2.00', 'General', 'More quizzes']);
  assert.deepEqual(T.t812.rows.map((r) => r.map((c) => c.t)), [['B2', 'PO1', '2.50', '1.50', 'Weak in derivations', 'Extra tutorials']]);
  assert.deepEqual(T.summary.without, ['A1']);
});
