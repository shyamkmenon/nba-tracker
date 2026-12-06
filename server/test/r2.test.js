// R2: QAR roles and deadlines (pure rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSetTeams, canSetCriterionDeadlines, teamRole, canOpenWorkspace, effectiveDeadline, subDeadlineProblem, deadlineReminder, cleanTeam, criterionOf } from '../src/services/nba/teams.js';
import { isEditor, canEdit } from '../src/services/nba/workspace.js';
import { toDateOnly, isoDay } from '../src/utils/dates.js';

const D = (s) => toDateOnly(`${s}T00:00:00Z`);
const u = (roles, dept = 'd1') => ({ roles, departmentRef: dept });

test('who sets teams and criterion deadlines', () => {
  assert.equal(canSetTeams(u(['coordinator']), 'd1'), true);          // PC of the department
  assert.equal(canSetTeams(u(['coordinator']), 'd2'), false);         // not another department
  assert.equal(canSetTeams(u(['iqac'], null), 'd2'), true);
  assert.equal(canSetTeams(u(['obe_coordinator']), 'd1'), false);     // OBE coordinator sets deadlines, not teams
  assert.equal(canSetCriterionDeadlines(u(['obe_coordinator']), 'd1'), true);
  assert.equal(canSetCriterionDeadlines(u(['faculty']), 'd1'), false);
});

test('team roles and who may open a workspace', () => {
  const team = { coordinator: 'c', members: ['m1', 'm2'] };
  assert.equal(teamRole(team, 'c'), 'coordinator');
  assert.equal(teamRole(team, 'm2'), 'member');
  assert.equal(teamRole(team, 'x'), null);
  assert.equal(teamRole(null, 'c'), null);
  assert.equal(criterionOf('4.1.2'), 'C4');
  assert.equal(canOpenWorkspace({ userId: 'm1', ownerId: 'm1' }), true);           // the owner
  assert.equal(canOpenWorkspace({ userId: 'm2', ownerId: 'm1' }), false);          // another member
  assert.equal(canOpenWorkspace({ userId: 'c', ownerId: 'm1', isCoordinator: true }), true);
  assert.equal(canOpenWorkspace({ userId: 'p', ownerId: null, viewAll: true }), true);
  assert.equal(canOpenWorkspace({ userId: 'f', ownerId: null }), false);
});

test('the criterion coordinator fills any sub-criterion of the criterion', () => {
  const ws = { owner: 'm1', status: 'draft' };
  assert.equal(isEditor(ws, 'c', false, true), true);
  assert.equal(isEditor(ws, 'm2', false, false), false);
  assert.equal(canEdit({ owner: 'm1', status: 'submitted' }, 'c', false, true), false);   // still locked when submitted
});

test('deadlines: the earlier one counts; a sub-criterion deadline cannot be after the criterion deadline', () => {
  assert.equal(isoDay(effectiveDeadline(D('2027-01-20'), D('2027-01-31'))), '2027-01-20');
  assert.equal(isoDay(effectiveDeadline(null, D('2027-01-31'))), '2027-01-31');
  assert.equal(effectiveDeadline(null, null), null);
  assert.equal(subDeadlineProblem(D('2027-01-20'), D('2027-01-31')), '');
  assert.match(subDeadlineProblem(D('2027-02-05'), D('2027-01-31'), '4.1'), /4\.1: the deadline 2027-02-05 is after .* 2027-01-31/);
  assert.equal(subDeadlineProblem(D('2027-02-05'), null), '');
});

test('deadline reminders: 7 and 2 days before, on the day, then weekly when late; once each', () => {
  const dl = D('2027-01-20');
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-10')), null);                    // 10 days left
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-13')).kind, 'd7');
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-15'), ['d7|2027-01-20']), null); // already sent
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-18'), ['d7|2027-01-20']).kind, 'd2');
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-20')).kind, 'd0');
  const late = deadlineReminder(dl, 'not_started', D('2027-01-21'));
  assert.equal(late.kind, 'overdue'); assert.equal(late.daysLate, 1); assert.equal(late.escalate, false);
  assert.equal(deadlineReminder(dl, 'draft', D('2027-01-25'), [late.key]), null);           // same week
  const week2 = deadlineReminder(dl, 'draft', D('2027-01-28'), [late.key]);
  assert.equal(week2.daysLate, 8); assert.equal(week2.escalate, true);
  assert.equal(deadlineReminder(dl, 'submitted', D('2027-01-28')), null);                  // done: no reminder
  assert.equal(deadlineReminder(D('2027-02-01'), 'draft', D('2027-01-25'), ['d7|2027-01-20']).kind, 'd7');   // a new deadline starts again
});

test('team check: coordinator not repeated as a member; only department people', () => {
  assert.deepEqual(cleanTeam({ coordinator: 'a', members: ['a', 'b', 'b'] }, ['a', 'b', 'c']).value, { coordinator: 'a', members: ['b'] });
  assert.match(cleanTeam({ coordinator: 'z', members: [] }, ['a']).error, /coordinator/);
  assert.match(cleanTeam({ coordinator: null, members: ['q'] }, ['a']).error, /member/);
});
