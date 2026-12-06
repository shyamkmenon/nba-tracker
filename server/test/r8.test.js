import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nbaItem, critItem, taskItem, atrItem, inCriteria, sortItems, cleanManual, dueFacts } from '../src/services/taskBoard.js';
import { can, setMatrix, DEFAULTS } from '../src/services/permissions.js';

const today = new Date('2027-01-10T00:00:00Z');
const names = new Map([['u1', 'Anu'], ['u2', 'Biju'], ['u3', 'Cini']]);
const ST = { not_started: 'Not started', in_progress: 'In progress', submitted: 'Submitted', verified: 'Verified', returned: 'Returned' };

test('r8: a sub-criterion given to a member is a task with its effective deadline', () => {
  const x = nbaItem({ sub: { code: '4.1', title: 'Enrolment ratio' }, ws: { owner: 'u1', status: 'in_progress' }, team: { coordinator: 'u2' }, effective: new Date('2027-01-08T00:00:00Z'), statusText: ST, cay: '2026-27', today, names });
  assert.equal(x.owner.name, 'Anu'); assert.equal(x.crit, 'C4'); assert.equal(x.due, '2027-01-08');
  assert.equal(x.overdue, true); assert.equal(x.daysLeft, -2); assert.equal(x.link, '/nba/4.1?cay=2026-27');
  const done = nbaItem({ sub: { code: '4.1', title: 'x' }, ws: { owner: 'u1', status: 'submitted' }, team: null, effective: new Date('2027-01-08T00:00:00Z'), statusText: ST, cay: '2026-27', today, names });
  assert.equal(done.overdue, false); assert.equal(done.done, true);
  assert.equal(nbaItem({ sub: { code: '4.2', title: 'x' }, ws: null, team: null, effective: null, statusText: ST, cay: '2026-27', today, names }).owner, null);
});

test('r8: a criterion the coordinator leads shows its progress', () => {
  const subs = [{ done: true, owner: { _id: 'u1' } }, { done: false, owner: null }];
  const c = critItem({ crit: { code: 'C4', title: 'Students performance' }, team: { coordinator: 'u2', deadline: new Date('2027-01-20T00:00:00Z') }, subItems: subs, cay: '2026-27', today, names });
  assert.match(c.statusText, /1 of 2 sub-criteria submitted · 1 without owner/);
  assert.equal(c.status, 'in_progress'); assert.equal(c.daysLeft, 10); assert.equal(c.owner.name, 'Biju');
});

test('r8: Task documents become board items of the right kind', () => {
  const base = { _id: 't1', title: 'CS101: Course outcomes', dueDate: new Date('2027-01-05T00:00:00Z'), assignee: 'u1', status: 'not_started', criterionCodes: ['3.7.2'] };
  assert.equal(taskItem({ ...base, source: { kind: 'obe' } }, { today, names, me: 'u1' }).kind, 'obe');
  assert.equal(taskItem({ ...base, source: { kind: 'obe' } }, { today, names, me: 'u1' }).category, 'OBE');
  const m = taskItem({ ...base, source: { kind: 'manual' }, category: 'NBA', createdBy: 'u3' }, { today, names, me: 'u1' });
  assert.equal(m.kind, 'manual'); assert.equal(m.createdBy.name, 'Cini'); assert.equal(m.mine, true); assert.equal(m.overdue, true);
  assert.equal(taskItem({ ...base, quiet: true }, { today, names, me: 'u1' }).overdue, false);
  assert.equal(taskItem({ ...base }, { today, names, me: 'u1' }).kind, 'task');
});

test('r8: ATR action and criterion filter', () => {
  const a = atrItem({ _id: 'a1', cay: '2026-27', term: 'odd', kind: 'external' }, { key: '2.1.1', crit: 2, action: 'Hold PAC meeting', responsible: 'u2', deadline: new Date('2027-02-01T00:00:00Z'), done: false }, { today, names });
  assert.equal(a.kind, 'atr'); assert.equal(a.owner.name, 'Biju'); assert.equal(a.link, '/qar/atr?cay=2026-27&term=odd&kind=external');
  assert.equal(inCriteria({ criterionCodes: ['3.7.2'] }, new Set(['C3'])), true);
  assert.equal(inCriteria({ criterionCodes: ['3.7.2'] }, new Set(['C4'])), false);
  assert.equal(inCriteria({ crit: 'C4', code: '4.1' }, new Set(['C4'])), true);
});

test('r8: sorting puts open work first, earliest due first', () => {
  const s = sortItems([{ title: 'b', done: true, due: '2027-01-01' }, { title: 'c', done: false, due: '' }, { title: 'a', done: false, due: '2027-02-01' }]);
  assert.deepEqual(s.map((x) => x.title), ['a', 'c', 'b']);
  assert.deepEqual(dueFacts(null, false, today), { due: '', daysLeft: null, overdue: false });
});

test('r8: a task given by hand is checked', () => {
  const ids = ['u1', 'u2'];
  assert.match(cleanManual({ title: 'x' }, ids).error, /title/);
  assert.match(cleanManual({ title: 'Collect minutes' }, ids).error, /due date/);
  assert.match(cleanManual({ title: 'Collect minutes', dueDate: '2027-01-20' }, ids).error, /at least one/);
  assert.match(cleanManual({ title: 'Collect minutes', dueDate: '2027-01-20', assignees: ['u9'] }, ids).error, /this department/);
  assert.match(cleanManual({ title: 'Collect minutes', dueDate: '2027-01-20', assignees: ['u1'], link: 'javascript:x' }, ids).error, /link/);
  const ok = cleanManual({ title: ' Collect minutes ', category: 'OBE', dueDate: '2027-01-20', assignees: ['u1', 'u1', 'u2'], criterionCodes: ['2.1.1', 'bad', '2.1.1'], link: '/nba/2.1.1' }, ids);
  assert.equal(ok.title, 'Collect minutes'); assert.equal(ok.category, 'OBE'); assert.deepEqual(ok.assignees, ['u1', 'u2']);
  assert.deepEqual(ok.criterionCodes, ['2.1.1']); assert.equal(ok.dueDate.toISOString().slice(0, 10), '2027-01-20');
});

test('r8: the answer section and task giving follow the access matrix', () => {
  setMatrix(null);
  const d = 'd1';
  const fac = { roles: ['faculty'], departmentRef: d };
  const pc = { roles: ['coordinator'], departmentRef: d };
  const obe = { roles: ['obe_coordinator'], departmentRef: d };
  assert.equal(can(fac, 'ws_answer', 'edit', d), false);
  assert.equal(can(pc, 'ws_answer', 'edit', d), true);
  assert.equal(can(obe, 'tasks', 'assign', d), true);
  assert.equal(can(obe, 'tasks', 'assign', 'd2'), false);
  assert.equal(can(fac, 'tasks', 'assign', d), false);
  setMatrix({ ...DEFAULTS, ws_answer: { edit: ['faculty'] } });
  assert.equal(can(fac, 'ws_answer', 'edit', d), true);
  setMatrix(null);
});
