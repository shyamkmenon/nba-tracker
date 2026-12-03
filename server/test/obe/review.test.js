// O8: the admin's review — approve, return (with a remark), approve all, progress cells, department averages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewStep, approveAll, boardCells, boardTotals, departmentAverages, gapCount, reviewTargets } from '../../src/services/obe/review.js';
import { syncChecklists } from '../../src/services/obe/offerings.js';
import { setActivity, statusOf } from '../../src/services/obe/checklist.js';
import { ACTIVITIES, ACTIVITY_KEYS } from '../../src/services/obe/activities.js';

const fresh = (letters) => ({ divisions: letters.map((letter) => ({ letter })), ...syncChecklists({}, ACTIVITY_KEYS, letters) });

test('approve only what is submitted; return needs a remark', () => {
  const off = fresh(['A']);
  assert.deepEqual(reviewStep(off, 'approve', 'cos', null, '', ['A'], ACTIVITY_KEYS), { ok: false, message: 'Only a submitted step can be approved.' });
  setActivity(off, 'cos', 'submitted');
  assert.deepEqual(reviewStep(off, 'approve', 'cos', null, '', ['A'], ACTIVITY_KEYS), { ok: true, message: 'Approved.' });
  assert.equal(statusOf(off, 'cos'), 'approved');
  assert.equal(reviewStep(off, 'return', 'cos', null, 'fix it', ['A'], ACTIVITY_KEYS).message, 'Write a short remark so the faculty knows what to change.');
  assert.deepEqual(reviewStep(off, 'return', 'cos', null, 'CO3 needs a verb', ['A'], ACTIVITY_KEYS), { ok: true, message: 'Returned to the faculty with your remark.' });
  assert.equal(statusOf(off, 'cos'), 'returned');
  assert.equal(off.checklist.find((r) => r.akey === 'cos').remarks, 'CO3 needs a verb');
  assert.equal(reviewStep(off, 'return', 'co_wk', null, 'please tick more WKs', ['A'], ACTIVITY_KEYS).message, 'This step has not been started.');
  assert.equal(reviewStep(off, 'approve', 'nothing', null, '', ['A'], ACTIVITY_KEYS).ok, false);
});

test('division items: one division, or every division at once', () => {
  const off = fresh(['A', 'B']);
  assert.deepEqual(reviewTargets('marks', 'B', ['A', 'B']), ['B']);
  assert.deepEqual(reviewTargets('marks', '', ['A', 'B']), ['A', 'B']);
  assert.deepEqual(reviewTargets('cos', 'B', ['A', 'B']), [null]);
  setActivity(off, 'marks', 'submitted', null, null, 'A');
  setActivity(off, 'marks', 'submitted', null, null, 'B');
  reviewStep(off, 'approve', 'marks', 'A', '', ['A', 'B'], ACTIVITY_KEYS);
  assert.equal(statusOf(off, 'marks', 'A'), 'approved');
  assert.equal(statusOf(off, 'marks'), 'submitted');                // A approved + B submitted
  reviewStep(off, 'return', 'marks', '', 'marks of Q5 are missing', ['A', 'B'], ACTIVITY_KEYS);
  assert.equal(statusOf(off, 'marks', 'A'), 'returned');
  assert.equal(statusOf(off, 'marks', 'B'), 'returned');
  assert.equal(statusOf(off, 'marks'), 'returned');
});

test('approve all', () => {
  const off = fresh(['A', 'B']);
  setActivity(off, 'cos', 'submitted'); setActivity(off, 'co_wk', 'submitted'); setActivity(off, 'syllabus', 'in_progress');
  setActivity(off, 'proposed_plan', 'submitted', null, null, 'A'); setActivity(off, 'proposed_plan', 'submitted', null, null, 'B');
  assert.deepEqual(approveAll(off), { ok: true, message: '4 item(s) approved.' });
  assert.equal(statusOf(off, 'proposed_plan'), 'approved');
  assert.equal(statusOf(off, 'syllabus'), 'in_progress');
});

test('progress board cells and totals', () => {
  const off = fresh(['A', 'B']);
  setActivity(off, 'cos', 'submitted'); setActivity(off, 'course_info', 'approved'); setActivity(off, 'co_wk', 'returned', 'add WK3 for CO2');
  setActivity(off, 'marks', 'submitted', null, null, 'A');
  const app = ACTIVITY_KEYS.filter((k) => k !== 'university');
  const b = boardCells(off, ACTIVITIES, app);
  assert.equal(b.done, 2); assert.equal(b.total, 15);
  assert.equal(b.cells.cos.sym, '●'); assert.equal(b.cells.course_info.sym, '✓'); assert.equal(b.cells.co_wk.sym, '↩');
  assert.match(b.cells.co_wk.title, /— add WK3 for CO2$/);
  assert.match(b.cells.marks.title, /\(A: Submitted; B: Not started\)$/);
  assert.equal(b.cells.university.applicable, false);
  assert.deepEqual(boardTotals([off]), { submitted: 1, approved: 1, returned: 1 });
});

test('department averages over the final runs', () => {
  const courses = [{ po: { PO1: { target: 2.5, attained: 2.1 }, PO2: { target: 2, attained: 2.2 } } }, { po: { PO1: { target: 3, attained: 2.4 } } }];
  const avg = departmentAverages(courses, ['PO1', 'PO2', 'PSO1']);
  assert.ok(Math.abs(avg.PO1.att - 2.25) < 1e-9); assert.equal(avg.PO1.tgt, 2.75); assert.equal(avg.PO1.n, 2);
  assert.equal(avg.PO2.n, 1); assert.deepEqual(avg.PSO1, { att: null, tgt: null, n: 0 });
  assert.equal(gapCount(courses[0].po), 1);
});
