import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideReminders, isDigestDay } from '../src/services/reminderRules.js';
import { toDateOnly } from '../src/utils/dates.js';

const due = '2026-11-20';
const day = (s) => toDateOnly(s);
const base = { dueDate: due, status: 'not_started', reminderDays: [7, 2, 0], escalateAfterDays: 3, sentKeys: [] };

test('no reminder 10 days before', () => {
  assert.equal(decideReminders(base, day('2026-11-10')).actions.length, 0);
});

test('7-day reminder', () => {
  const r = decideReminders(base, day('2026-11-13'));
  assert.equal(r.actions.length, 1);
  assert.equal(r.actions[0].kind, 'before_due');
  assert.deepEqual(r.markKeys, ['remind-7']);
});

test('not sent twice', () => {
  const r = decideReminders({ ...base, sentKeys: ['remind-7'] }, day('2026-11-14'));
  assert.equal(r.actions.length, 0);
});

test('due today goes to owner and coordinator', () => {
  const r = decideReminders({ ...base, sentKeys: ['remind-7', 'remind-2'] }, day(due));
  assert.deepEqual(r.actions.map((a) => `${a.to}:${a.kind}`), ['owner:due_today', 'coordinator:due_today']);
});

test('missed days: only the latest reminder is sent', () => {
  const r = decideReminders(base, day('2026-11-19'));
  assert.equal(r.actions.length, 1);
  assert.deepEqual(r.markKeys.sort(), ['remind-2', 'remind-7']);
});

test('overdue, then escalation on day 3, red flag on day 7', () => {
  const r1 = decideReminders({ ...base, sentKeys: ['remind-7', 'remind-2', 'remind-0'] }, day('2026-11-21'));
  assert.deepEqual(r1.actions.map((a) => a.type), ['remind']);
  const r3 = decideReminders({ ...base, sentKeys: ['remind-7', 'remind-2', 'remind-0', 'overdue'] }, day('2026-11-23'));
  assert.deepEqual(r3.actions.map((a) => `${a.type}:${a.to ?? ''}`), ['escalate:hod']);
  const r7 = decideReminders({ ...base, sentKeys: ['remind-7', 'remind-2', 'remind-0', 'overdue', 'escalate'] }, day('2026-11-27'));
  assert.deepEqual(r7.actions.map((a) => a.type), ['redflag']);
});

test('finished tasks get nothing', () => {
  for (const status of ['submitted', 'verified', 'archived']) {
    assert.equal(decideReminders({ ...base, status }, day('2026-11-30')).actions.length, 0);
  }
});

test('digest on Mondays only', () => {
  assert.equal(isDigestDay(day('2026-11-16')), true);  // Monday
  assert.equal(isDigestDay(day('2026-11-18')), false); // Wednesday
});
