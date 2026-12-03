// O4: course file — COs, CO-WK pruning, PI ticks, justification, checklist and progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCos, recompute, applyPiTicks, pruneUnsupported, visibleOutcomes, missingJustifications, justificationCells, applyJustifications, ticksOf } from '../../src/services/obe/courseFile.js';
import { applicableAkeys, courseProgress, nextStep, setActivity, touchStep, statusOf } from '../../src/services/obe/checklist.js';
import { syncChecklists } from '../../src/services/obe/offerings.js';
import { DEFAULT_RULES } from '../../src/services/obe/attainment.js';
import { ACTIVITY_KEYS } from '../../src/services/obe/activities.js';

const pis = (pre, n) => Array.from({ length: n }, (_, i) => ({ id: `${pre}${i + 1}`, code: `${pre}.${i + 1}`, statement: `Apply skill ${pre}${i + 1}` }));
const tree = [
  { id: 'po1', type: 'PO', code: 'PO1', title: 'Engineering knowledge', statement: 's', wks: ['WK1', 'WK2'], competencies: [{ code: '1.1', statement: '', pis: pis('a', 3) }] },
  { id: 'po8', type: 'PO', code: 'PO8', title: '', statement: 's', wks: [], competencies: [{ code: '8.1', statement: '', pis: pis('h', 2) }] },
  { id: 'po2', type: 'PO', code: 'PO2', title: '', statement: 's', wks: ['WK4'], competencies: [{ code: '2.1', statement: '', pis: pis('b', 4) }] },
  { id: 'pso1', type: 'PSO', code: 'PSO1', title: '', statement: 's', wks: [], competencies: [{ code: 'P.1', statement: '', pis: pis('p', 2) }] }
];
const wks = ['WK1', 'WK2', 'WK3', 'WK4'].map((code) => ({ code, statement: `Knowledge of ${code} (detail)` }));
const cosWith = (w1, w2) => [{ id: 'c1', co_no: 1, statement: 'Apply models', wks: w1 }, { id: 'c2', co_no: 2, statement: 'Design systems', wks: w2 }];

test('CO form: 1 to 6 COs, levels checked, full statements needed to complete', () => {
  const r = checkCos({ count: '9', cos: [{ statement: ' Apply the basics well ', bloom: 'Apply', kLevel: 'K3' }, { statement: 'x', bloom: 'Guess', kLevel: 'K9' }] }, true);
  assert.equal(r.n, 6);
  assert.deepEqual(r.rows[0], { co_no: 1, statement: 'Apply the basics well', bloom: 'Apply', kLevel: 'K3' });
  assert.deepEqual(r.rows[1], { co_no: 2, statement: 'x', bloom: '', kLevel: '' });
  assert.deepEqual(r.errors, ['CO2 needs a full statement.', 'CO3 needs a full statement.', 'CO4 needs a full statement.', 'CO5 needs a full statement.', 'CO6 needs a full statement.']);
  assert.equal(checkCos({ count: '', cos: [] }, false).n, 1);
  assert.deepEqual(checkCos({ count: 2, cos: [] }, false).errors, []);
});

test('PO page shows only POs the CO-WK step selects, plus POs with no WK link', () => {
  const v = visibleOutcomes('PO', cosWith(['WK1'], []), tree);
  assert.deepEqual(v.list.map((o) => o.code), ['PO1', 'PO8']);
  assert.deepEqual(v.hidden, ['PO2']);
  assert.deepEqual(visibleOutcomes('PSO', cosWith([], []), tree).list.map((o) => o.code), ['PSO1']);
});

test('PI ticks: only allowed pairs are kept; values follow the strength', () => {
  const cos = cosWith(['WK1'], ['WK3']);
  let cells = recompute(cos, tree, [], DEFAULT_RULES);
  assert.equal(cells.length, 8);
  // c2 has no WK of PO1, so its PO1 ticks are refused; PO8 has no WK link, so any CO may be ticked
  cells = recompute(cos, tree, applyPiTicks('PO', cos, tree, cells, { a1: ['c1', 'c2'], a2: ['c1'], a3: ['c1'], h1: ['c2'], zz: ['c1'], p1: ['c1'] }), DEFAULT_RULES);
  const get = (co, o) => cells.find((c) => c.coId === co && c.outcomeId === o);
  assert.deepEqual(get('c1', 'po1'), { coId: 'c1', outcomeId: 'po1', piIds: ['a1', 'a2', 'a3'], strength: 100, value: 3, justification: null });
  assert.deepEqual(get('c2', 'po1').piIds, []);
  assert.equal(get('c2', 'po8').strength, 50); assert.equal(get('c2', 'po8').value, 2);
  assert.deepEqual(get('c1', 'pso1').piIds, [], 'PSO ticks are not taken from the PO page');
  // the PSO page keeps the PO ticks
  cells = applyPiTicks('PSO', cos, tree, cells, { p1: ['c1'] });
  assert.deepEqual(get('c1', 'po1').piIds, ['a1', 'a2', 'a3']);
  assert.deepEqual(cells.find((c) => c.coId === 'c1' && c.outcomeId === 'pso1').piIds, ['p1']);
  assert.deepEqual(ticksOf(cells).a1, ['c1']);
});

test('changing the CO-WK ticks removes PI ticks they no longer support', () => {
  let cos = cosWith(['WK1'], []);
  let cells = recompute(cos, tree, applyPiTicks('PO', cos, tree, recompute(cos, tree, [], DEFAULT_RULES), { a1: ['c1'], h1: ['c1'] }), DEFAULT_RULES);
  cos = cosWith(['WK3'], []);
  const { cells: pruned, removed } = pruneUnsupported(cos, tree, cells);
  assert.equal(removed, 1);
  assert.deepEqual(pruned.find((c) => c.coId === 'c1' && c.outcomeId === 'po8').piIds, ['h1']);
});

test('removed COs lose their cells; justifications are kept on recompute', () => {
  const cos = cosWith(['WK1'], ['WK1']);
  let cells = recompute(cos, tree, [], DEFAULT_RULES).map((c) => ({ ...c, justification: c.coId === 'c1' ? 'kept' : null }));
  cells = recompute([cos[0]], tree, cells, DEFAULT_RULES);
  assert.equal(cells.length, 4);
  assert.ok(cells.every((c) => c.justification === 'kept'));
});

test('justification: cells with a value, drafts, the 25-word rule', () => {
  const cos = cosWith(['WK1'], ['WK4']);
  let cells = recompute(cos, tree, applyPiTicks('PO', cos, tree, recompute(cos, tree, [], DEFAULT_RULES), { a1: ['c1'], a2: ['c1'], b1: ['c2'], b2: ['c2'], b3: ['c2'] }), DEFAULT_RULES);
  const need = justificationCells(cos, tree, cells, wks);
  assert.deepEqual(need.map((c) => `${c.co_no}-${c.code}-${c.value}`), ['1-PO1-2', '2-PO2-3']);
  assert.equal(need[0].wkHint, 'supports');
  assert.match(need[0].draft, /^CO1 – apply models – is mapped to PO1 \(Engineering knowledge\) with a medium correlation \(value 2\), as it addresses 2 of the 3 performance indicators/);
  assert.match(need[0].draft, /The CO draws on WK1 \(knowledge of WK1\), which the NBA links to PO1\.$/);
  assert.equal(missingJustifications(cells), 2);
  const long = Array.from({ length: 25 }, (_, i) => `w${i}`).join(' ');
  const r = applyJustifications(cells, need, { 'c1|po1': `  ${long}  `, 'c2|po2': 'too short' });
  assert.deepEqual(r.short, ['CO2–PO2']);
  cells = r.cells;
  assert.equal(cells.find((c) => c.coId === 'c1' && c.outcomeId === 'po1').justification, long);
  assert.equal(missingJustifications(cells), 1);
});

test('checklist: set, touch and progress', () => {
  const off = { divisions: [{ letter: 'A' }, { letter: 'B' }], ...syncChecklists({}, ACTIVITY_KEYS, ['A', 'B']) };
  const theory = { label: 'r', children: [{ label: 'Direct', children: [{ key: 'cat', label: 'CAT', input: 'items' }, { key: 'u', label: 'Univ', input: 'university_grade' }] }, { label: 'Indirect', children: [{ key: 'survey', label: 'Survey', input: 'survey' }] }] };
  const seminar = { label: 'r', children: [{ label: 'Direct', children: [{ key: 'rep', label: 'Report', input: 'rubric' }] }] };
  const app = applicableAkeys(ACTIVITY_KEYS, theory, 2);
  assert.equal(app.length, 16);
  assert.deepEqual(ACTIVITY_KEYS.filter((k) => !applicableAkeys(ACTIVITY_KEYS, seminar, 1).includes(k)), ['assessments', 'marks', 'university', 'exit_survey', 'division_attainment']);
  setActivity(off, 'course_info', 'submitted'); setActivity(off, 'cos', 'submitted');
  let p = courseProgress(off.checklist, app, null);
  assert.equal(p.steps[0].status, 'submitted'); assert.equal(p.done, 2); assert.equal(p.pct, 13);
  assert.equal(nextStep(p, 'details'), 'wk');
  touchStep(off, 'cos');
  assert.equal(statusOf(off, 'cos'), 'in_progress');
  p = courseProgress(off.checklist, app, null);
  assert.equal(p.steps[0].status, 'in_progress');
  // a division item: A submitted, B not started -> course row in progress; both submitted -> submitted
  setActivity(off, 'marks', 'submitted', null, null, 'A');
  assert.equal(statusOf(off, 'marks'), 'in_progress');
  setActivity(off, 'marks', 'submitted', null, null, 'B');
  assert.equal(statusOf(off, 'marks'), 'submitted');
  const sem = courseProgress(off.checklist, applicableAkeys(ACTIVITY_KEYS, seminar, 1), null);
  assert.ok(!sem.steps.some((s) => s.page === 'assess' || s.page === 'results'));
  assert.equal(courseProgress(off.checklist, app, { any: 1 }).steps.find((s) => s.page === 'tools').status, 'submitted');
});
