import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueDatesFor, resolveAssignees, planSemesterTasks } from '../src/services/taskEngine.js';
import { isoDay } from '../src/utils/dates.js';

const semester = {
  _id: 'sem1',
  startDate: '2026-07-15',
  midTermDate: '2026-09-15',
  lastWorkingDay: '2026-11-20',
  resultDate: null,
  isFirstOfYear: true
};
const year = { startDate: '2026-07-01', endDate: '2027-06-30' };

const users = [
  { _id: 'u1', roles: ['faculty'], duties: [] },
  { _id: 'u2', roles: ['faculty', 'coordinator'], duties: ['Programme coordinator'] },
  { _id: 'u3', roles: ['hod', 'faculty'], duties: [] },
  { _id: 'u4', roles: ['faculty'], duties: ['Project coordinator'] },
  { _id: 'u5', roles: ['faculty'], duties: [], isActive: false }
];

test('one-time task: due = semester start + offset', () => {
  const { dates } = dueDatesFor({ trigger: 'SEM_START', offsetDays: 35, repeat: 'SEMESTER' }, semester, year);
  assert.deepEqual(dates.map(isoDay), ['2026-08-19']);
});

test('negative offset gives a date before the trigger', () => {
  const { dates } = dueDatesFor({ trigger: 'SEM_START', offsetDays: -14, repeat: 'SEMESTER' }, semester, year);
  assert.deepEqual(dates.map(isoDay), ['2026-07-01']);
});

test('weekly task repeats until the last working day', () => {
  const { dates } = dueDatesFor({ trigger: 'SEM_START', offsetDays: 7, repeat: 'WEEKLY' }, semester, year);
  assert.equal(isoDay(dates[0]), '2026-07-22');
  assert.equal(isoDay(dates.at(-1)), '2026-11-18');
  assert.equal(dates.length, 18);
});

test('monthly task repeats by calendar month', () => {
  const { dates } = dueDatesFor({ trigger: 'SEM_START', offsetDays: 30, repeat: 'MONTHLY' }, semester, year);
  assert.deepEqual(dates.map(isoDay), ['2026-08-14', '2026-09-14', '2026-10-14', '2026-11-14']);
});

test('missing anchor date is skipped with a reason', () => {
  const r = dueDatesFor({ trigger: 'RESULT_DATE', offsetDays: 14, repeat: 'SEMESTER' }, semester, year);
  assert.equal(r.dates.length, 0);
  assert.match(r.reason, /RESULT_DATE/);
});

test('yearly task only in the first semester of the year', () => {
  const t = { trigger: 'YEAR_END', offsetDays: 0, repeat: 'YEARLY' };
  assert.equal(dueDatesFor(t, semester, year).dates.length, 1);
  assert.equal(dueDatesFor(t, { ...semester, isFirstOfYear: false }, year).dates.length, 0);
});

test('event tasks are never scheduled by date', () => {
  assert.equal(dueDatesFor({ trigger: 'EVENT', offsetDays: 7, repeat: 'ON_EVENT' }, semester, year).dates.length, 0);
});

test('assignees: all faculty, duty, role, fallback', () => {
  assert.deepEqual(resolveAssignees('Course faculty', users).assignees.map((u) => u._id), ['u1', 'u2', 'u3', 'u4']);
  assert.deepEqual(resolveAssignees('Project coordinator', users).assignees.map((u) => u._id), ['u4']);
  assert.deepEqual(resolveAssignees('HoD', users).assignees.map((u) => u._id), ['u3']);
  const fb = resolveAssignees('Placement coordinator', users);
  assert.equal(fb.fallback, true);
  assert.deepEqual(fb.assignees.map((u) => u._id), ['u2']);
});

test('planSemesterTasks makes unique keys and reports skipped templates', () => {
  const templates = [
    { _id: 't1', code: 'T01', title: 'Academic calendar', trigger: 'SEM_START', offsetDays: -14, repeat: 'SEMESTER', ownerRole: 'HoD' },
    { _id: 't2', code: 'T02', title: 'Project log', trigger: 'SEM_START', offsetDays: 7, repeat: 'WEEKLY', ownerRole: 'Project coordinator' },
    { _id: 't3', code: 'T03', title: 'SEE marks', trigger: 'RESULT_DATE', offsetDays: 14, repeat: 'SEMESTER', ownerRole: 'Course faculty' },
    { _id: 't4', code: 'T04', title: 'Old task', trigger: 'SEM_START', offsetDays: 0, repeat: 'SEMESTER', ownerRole: 'HoD', isActive: false }
  ];
  const { plans, skipped } = planSemesterTasks({ semester, academicYear: year, templates, users });
  assert.equal(plans.filter((p) => p.template === 't1').length, 1);
  assert.equal(plans.filter((p) => p.template === 't2').length, 18);
  assert.equal(new Set(plans.map((p) => p.key)).size, plans.length);
  assert.deepEqual(skipped.map((s) => s.template), ['T03']);
  assert.deepEqual(plans[0].reminderDays, [7, 2, 0]);
});
