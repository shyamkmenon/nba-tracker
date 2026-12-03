// O10: common paper vs. each division's own questions; locks after submission; who reviews.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES } from '../../src/services/obe/attainment.js';
import { formRows, formAnswers, validateRows, buildItems, summaryOf, scopeItems, ownItems, scopeAnswers, defaultMode, toolShortfalls } from '../../src/services/obe/assessments.js';
import { isLocked, lockedPages, requestProblem, openRequests } from '../../src/services/obe/locks.js';
import { canReviewDepartment } from '../../src/utils/roles.js';

let n = 0; const newId = () => `id${++n}`;

test('repeating tools (assignments) default to questions per division; exams to a common paper', () => {
  assert.equal(defaultMode({ multiple: true }), 'division');
  assert.equal(defaultMode({ multiple: false }), 'common');
});

test('each division sets its own questions, only on the COs the coordinator fixed', () => {
  const rowsA = formRows([{ key: 'a', qno: '1', cos: [1], max: 5, include: true }, { key: 'b', qno: '2', cos: [3], max: 5, include: true }]);
  assert.deepEqual(validateRows(rowsA, 4, formAnswers({}), [1, 2]).length, 1);          // CO3 is not allowed
  const okA = formRows([{ key: 'a', qno: '1', cos: [1], max: 5, include: true }, { key: 'b', qno: '2', cos: [2], max: 5, include: true }]);
  assert.deepEqual(validateRows(okA, 4, formAnswers({}), [1, 2]), []);
  const a = buildItems([], okA, formAnswers({}), newId, 'A', []);
  const okB = formRows([{ key: 'x', qno: '1', cos: [1, 2], max: 10, include: true }]);
  const b = buildItems(a.items, okB, formAnswers({}), newId, 'B', a.groups);
  assert.equal(b.items.length, 3);                                                    // A's questions are kept
  assert.deepEqual(ownItems(b.items, 'A').map((i) => i.division), ['A', 'A']);
  assert.deepEqual(ownItems(b.items, 'B').map((i) => i.division), ['B']);
  assert.equal(b.maxTotal, 10);                                                       // B's own total
  // editing B again does not touch A
  const b2 = buildItems(b.items, formRows([{ key: 'x', id: String(ownItems(b.items, 'B')[0]._id), qno: '1', cos: [2], max: 8, include: true }]), formAnswers({}), newId, 'B', b.groups);
  assert.equal(ownItems(b2.items, 'A').length, 2);
  assert.deepEqual(ownItems(b2.items, 'B')[0].cos, [2]);
});

test('choice groups belong to their division', () => {
  const rows = formRows([{ key: 'a', qno: '7', cos: [1], max: 5, group: 'A', include: true }, { key: 'b', qno: '8', cos: [1], max: 5, group: 'A', include: true }]);
  const a = buildItems([], rows, formAnswers({ A: 1 }), newId, 'A', []);
  const b = buildItems(a.items, rows, formAnswers({ A: 2 }), newId, 'B', a.groups);
  assert.deepEqual(scopeAnswers(b.groups, 'A'), { A: 1 });
  assert.deepEqual(scopeAnswers(b.groups, 'B'), { A: 2 });
});

test('all divisions together: each student is counted only on the questions of their own division', () => {
  const items = [
    { _id: 'c1', qno: '1', cos: [1], maxMarks: 10, group: null, division: null },  // common
    { _id: 'a1', qno: '2', cos: [2], maxMarks: 10, group: null, division: 'A' },
    { _id: 'b1', qno: '2', cos: [2], maxMarks: 10, group: null, division: 'B' }
  ];
  assert.deepEqual(scopeItems(items, 'A').map((i) => i._id), ['c1', 'a1']);
  const marksA = [{ c1: 10, a1: 10 }, { c1: 2, a1: 2 }];
  const marksB = [{ c1: 10, b1: 10 }, { c1: 10, b1: 10 }];
  const sA = summaryOf(scopeItems(items, 'A'), [], marksA, 2, DEFAULT_RULES);
  const all = summaryOf(items, [], [...marksA, ...marksB], 2, DEFAULT_RULES);
  // division B's students never answered A's question: they are left out of it, not counted as zero
  assert.equal(all.items.a1.attempted, 2);
  assert.equal(all.items.b1.attempted, 2);
  assert.ok(all.co[2] >= sA.co[2]);
});

test('division-wise assessments count for the set-up only after the coordinator fixes their COs', () => {
  const template = { label: 'root', children: [{ key: 'asg', label: 'Assignment', weight: 1, multiple: true, min: 2 }] };
  const noCos = [{ componentKey: 'asg', items: [], mode: 'division', cos: [] }, { componentKey: 'asg', items: [], mode: 'division', cos: [] }];
  const withCos = noCos.map((a) => ({ ...a, cos: [1] }));
  assert.ok(toolShortfalls(template, noCos, ['A', 'B'], null, true).length > 0);
  assert.deepEqual(toolShortfalls(template, withCos, ['A', 'B'], null, true), []);
});

const off = (status) => ({ checklist: [{ akey: 'co_pi_po', status }, { akey: 'cos', status: 'approved' }], divisionChecklist: [], unlockRequests: [] });

test('submitted and approved steps are locked; returned ones are open again', () => {
  assert.equal(isLocked(off('submitted'), 'co_pi_po'), true);
  assert.equal(isLocked(off('returned'), 'co_pi_po'), false);
  assert.deepEqual(lockedPages(off('in_progress')), { details: true, wk: false, po: false, pso: false, justify: false });
});

test('a correction request needs a locked page, a reason, and no request already waiting', () => {
  const o = off('submitted');
  assert.match(requestProblem(o, 'wk', 'fix the CO2 tick'), /not locked/);
  assert.match(requestProblem(o, 'po', 'fix'), /few words/);
  assert.equal(requestProblem(o, 'po', 'CO2 to PO3 should be 2'), null);
  o.unlockRequests.push({ page: 'po', status: 'open' });
  assert.equal(openRequests(o).length, 1);
  assert.match(requestProblem(o, 'po', 'CO2 to PO3 should be 2'), /already waiting/);
  assert.match(requestProblem(o, 'nope', 'a b c'), /cannot be locked/);
});

test('who may review a department: its HoD, PC, OBE coordinator and admin, and the super admin', () => {
  const d = 'dep1';
  assert.equal(canReviewDepartment({ roles: ['hod'], departmentRef: d }, d), true);
  assert.equal(canReviewDepartment({ roles: ['coordinator'], departmentRef: d }, d), true);
  assert.equal(canReviewDepartment({ roles: ['dept_admin'], departmentRef: d }, d), true);
  assert.equal(canReviewDepartment({ roles: ['hod'], departmentRef: 'other' }, d), false);
  assert.equal(canReviewDepartment({ roles: ['faculty'], departmentRef: d }, d), false);
  assert.equal(canReviewDepartment({ roles: ['superadmin'] }, d), true);
});
