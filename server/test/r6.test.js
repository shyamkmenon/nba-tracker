// R6: action control matrix, audit windows, schedule checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, canAnywhere, setMatrix, DEFAULTS, getMatrix } from '../src/services/permissions.js';
import { auditWindow, cleanSchedule } from '../src/services/nba/audit.js';
import { canSetTeams } from '../src/services/nba/teams.js';
import { canActAt } from '../src/services/nba/atr.js';

const u = (roles, dept = 'd1', id = 'u1') => ({ _id: id, roles, departmentRef: dept });
const D = (s) => new Date(`${s}T00:00:00Z`);

test('matrix defaults keep the earlier rules; department roles only in their own department', () => {
  setMatrix(null);
  assert.equal(can(u(['hod']), 'statements', 'edit', 'd1'), true);
  assert.equal(can(u(['hod']), 'statements', 'edit', 'd2'), false);
  assert.equal(can(u(['iqac'], null), 'statements', 'edit', 'd2'), true);
  assert.equal(can(u(['faculty']), 'teams', 'edit', 'd1'), false);
  assert.equal(can(u(['superadmin'], null), 'anything', 'x', 'd9'), true);
  assert.equal(canAnywhere(u(['iqac'], null), 'schedule', 'manage'), true);
  assert.equal(canAnywhere(u(['hod']), 'schedule', 'date'), false);
});

test('changing the matrix changes the rights at once (teams, ATR steps)', () => {
  setMatrix({ teams: { edit: ['hod'] }, atr: { pc: ['coordinator', 'obe_coordinator'] } });
  assert.equal(canSetTeams(u(['coordinator']), 'd1'), false);
  assert.equal(canSetTeams(u(['hod']), 'd1'), true);
  assert.equal(canActAt(u(['obe_coordinator']), 'pc', { deptId: 'd1' }), true);
  assert.deepEqual(getMatrix().statements.edit, DEFAULTS.statements.edit);      // untouched sections keep their defaults
  setMatrix({ teams: { edit: ['hod', 'not-a-role'] } });
  assert.deepEqual(getMatrix().teams.edit, ['hod']);
  setMatrix(null);
});

test('auditors work only on the audit date and lose access when they complete', () => {
  const s = { auditors: ['a1'], date: D('2027-01-15'), status: 'scheduled' };
  assert.equal(auditWindow(s, 'a1', D('2027-01-15')).open, true);
  assert.match(auditWindow(s, 'a1', D('2027-01-14')).reason, /opens on 15-01-2027/);
  assert.match(auditWindow(s, 'a1', D('2027-01-16')).reason, /has passed/);
  assert.equal(auditWindow(s, 'x', D('2027-01-15')).assigned, false);
  const done = auditWindow({ ...s, status: 'completed' }, 'a1', D('2027-01-15'));
  assert.equal(done.open, false); assert.equal(done.revoked, true);
  assert.equal(auditWindow({ ...s, date: null }, 'a1', D('2027-01-15')).open, false);
});

test('schedule checks', () => {
  assert.match(cleanSchedule({ date: '2027-01-15', atrDue: '2027-01-10' }).error, /after the audit date/);
  assert.match(cleanSchedule({ auditors: ['z'] }, { allowedAuditors: new Set(['a']) }).error, /from the list/);
  assert.deepEqual(cleanSchedule({ auditors: ['a', 'a'], date: '' }, { allowedAuditors: new Set(['a']) }).value, { auditors: ['a'], date: null });
  assert.match(cleanSchedule({ term: 'summer' }).error, /odd or even/);
});
