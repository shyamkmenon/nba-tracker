// The PHP OBE module's own engine tests (tests/test_attainment.php, test_templates.php, test_xlsx.php),
// run against the JavaScript engine. Values come from the department's Excel workbooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from '../../src/services/obe/attainment.js';
import { normalizeTemplate, applyToolEdits, leavesByKey } from '../../src/services/obe/toolTree.js';
import { readLmsFile } from '../../src/services/obe/lmsReader.js';

const fx = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const json = (name) => JSON.parse(readFileSync(fx(name), 'utf8'));
const r2 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? null : Math.round(v * 100) / 100]));

test('CAT sheet: % and level per question, then CO values', () => {
  const F = json('theory_fixture.json');
  const items = []; const pcts = []; const lvls = [];
  for (const q of F.cat) {
    const r = A.item(q.marks, Number(q.max));
    pcts.push(r.pct); lvls.push(r.level); items.push({ cos: q.cos, level: r.level });
  }
  assert.deepEqual(pcts, [50, 17, 50, 50, 43, 0, 60, 33, 33, 43, 71, 100, 80, 83]);
  assert.deepEqual(lvls, [1, 0, 1, 1, 0, 0, 2, 0, 0, 0, 3, 3, 3, 3]);
  assert.deepEqual(r2(A.assessmentCO(items, 4)), { 1: 1.5, 2: 0.6, 3: 1.6, 4: null });
});

test('University grades: % of all students at 65 or more -> level', () => {
  const F = json('theory_fixture.json');
  const res = F.grades.map((col) => A.item(col.map((g) => A.gradeMark(String(g))), 100, A.DEFAULT_RULES, col.length));
  assert.deepEqual(res.map((r) => r.pct), [40, 20, 50, 60, 20, 60, 100, 100, 100]);
  assert.deepEqual(res.map((r) => r.level), [0, 0, 1, 2, 0, 2, 3, 3, 3]);
});

test('Internal, direct and final CO attainment (Theory workbook)', () => {
  const cat1 = { 1: 1.5, 2: 0.6, 3: 1.6, 4: null }; const cat2 = { 1: null, 2: null, 3: 2.25, 4: 1.8 };
  const a1 = { 1: 3, 2: 3, 3: null, 4: 2.8 }; const a2 = { 1: 3, 2: 3, 3: 3, 4: 3 };
  const int = A.weighted([{ weight: 0.4, values: cat1 }, { weight: 0.4, values: cat2 }, { weight: 0.1, values: a1 }, { weight: 0.1, values: a2 }], 4);
  assert.deepEqual(int, { 1: 2.0, 2: 1.4, 3: 2.04, 4: 2.17 });
  const dir = A.weighted([{ weight: 0.4, values: int }, { weight: 0.6, values: { 1: 2, 2: 2, 3: 2, 4: 2 } }], 4);
  assert.deepEqual(dir, { 1: 2.0, 2: 1.76, 3: 2.02, 4: 2.07 });
  const fin = A.weighted([{ weight: 0.8, values: dir }, { weight: 0.2, values: { 1: 3, 2: 3, 3: 2, 4: 3 } }], 4);
  assert.deepEqual(fin, { 1: 2.2, 2: 2.01, 3: 2.02, 4: 2.26 });

  const tree = { label: 'Course', children: [
    { label: 'Direct', weight: 0.8, children: [
      { label: 'Internal', weight: 0.4, children: [
        { label: 'CAT 1', weight: 0.4, source: 'cat1' }, { label: 'CAT 2', weight: 0.4, source: 'cat2' },
        { label: 'Asg 1', weight: 0.1, source: 'a1' }, { label: 'Asg 2', weight: 0.1, source: 'a2' }] },
      { label: 'University', weight: 0.6, source: 'univ' }] },
    { label: 'Indirect', weight: 0.2, source: 'survey' }] };
  const ev = A.evaluate(tree, { cat1, cat2, a1, a2, univ: { 1: 2, 2: 2, 3: 2, 4: 2 }, survey: { 1: 3, 2: 3, 3: 2, 4: 3 } }, 4);
  assert.deepEqual(ev.values, { 1: 2.2, 2: 2.01, 3: 2.02, 4: 2.26 });
});

test('CO-PO and CO-PSO attainment rows', () => {
  const fin = { 1: 2.2, 2: 2.01, 3: 2.02, 4: 2.26 };
  const map = { 1: { PO3: 3, PO4: 2, PO5: 3, PO7: 3, PSO4: 1 }, 2: { PO3: 2, PO4: 3, PO5: 3, PSO1: 2, PSO4: 2 },
    3: { PO3: 3, PO4: 2, PO5: 2, PO7: 3, PO12: 2, PSO1: 3, PSO2: 3, PSO3: 2, PSO4: 2 },
    4: { PO3: 3, PO4: 3, PO5: 2, PO7: 3, PO12: 2, PSO1: 3, PSO2: 3, PSO3: 2, PSO4: 2 } };
  const oa = A.outcomeAttainment(fin, map, ['PO3', 'PO4', 'PO5', 'PO7', 'PO12', 'PSO1', 'PSO4']);
  assert.deepEqual([oa.cells[1].PO3, oa.cells[1].PO4, oa.cells[1].PO5, oa.cells[1].PSO4], [2.2, 1.47, 2.2, 0.73]);
  assert.deepEqual(['PO3', 'PO4', 'PO5', 'PO7', 'PO12'].map((c) => oa.attainment[c]), [1.96, 1.77, 1.77, 2.16, 1.43]);
  assert.deepEqual([oa.attainment.PSO1, oa.attainment.PSO4], [1.87, 1.23]);
});

test('Choice questions and assignment weights', () => {
  const qs = { '7a': { option: '7', group: 'G' }, '7b': { option: '7', group: 'G' }, '8a': { option: '8', group: 'G' }, '8b': { option: '8', group: 'G' }, 1: { option: '1', group: null } };
  assert.deepEqual(A.applyChoice({ '7a': 3, '7b': 1, '8a': 0, '8b': 0, 1: 4 }, qs, { G: { answer: 1 } }), { '7a': 3, '7b': 1, '8a': null, '8b': null, 1: 4 });
  assert.deepEqual(A.applyChoice({ '7a': 0, '7b': 0, '8a': 2, '8b': null, 1: 0 }, qs, { G: { answer: 1 } }), { '7a': null, '7b': null, '8a': 2, '8b': null, 1: 0 });
  assert.deepEqual(A.assignmentWeights(3), [0.08, 0.08, 0.04]);
});

test('Every category template matches its workbook (seed shape and Direct/Indirect shape)', () => {
  const T = json('templates.json'); const F = json('category_fixture.json');
  for (const norm of [false, true]) {
    for (const [code, c] of Object.entries(F)) {
      const src = {};
      for (const [k, vals] of Object.entries(c.sources)) src[k] = Object.fromEntries(Object.entries(vals).map(([co, v]) => [co, v === null || v === '' ? null : Number(v)]));
      const tpl = norm ? normalizeTemplate(T[code], code) : T[code];
      if (norm) { assert.equal(tpl.children[0].role, 'direct', code); assert.equal(tpl.children[1].role, 'indirect', code); }
      const ev = A.evaluate(tpl, src, 4);
      const want = (arr) => arr.map((x) => (x === null ? null : Math.round(Number(x) * 100) / 100));
      assert.deepEqual(Object.values(ev.children[0].values), want(c.direct), `${code} direct`);
      assert.deepEqual(Object.values(ev.values), want(c.final), `${code} final`);
    }
  }
  const mins = Object.fromEntries(Object.entries(leavesByKey(normalizeTemplate(T.THEORY, 'THEORY'))).map(([k, l]) => [k, l.min]));
  assert.equal(mins.cat1, 1); assert.equal(mins.cat2, 1); assert.equal(mins.assignment, 2);
});

test('Tools and weights: the coordinator cannot remove a category tool or go below its minimum', () => {
  const T = json('templates.json');
  const base = normalizeTemplate(T.THEORY, 'THEORY');
  // find the path of the assignment tool
  let asgPath = null;
  const walk = (n, p) => { if (n.key === 'assignment') asgPath = p; (n.children || []).forEach((c, i) => walk(c, `${p}.${i}`)); };
  walk(base, 'r');
  const { errors } = applyToolEdits(base, { del: { [asgPath]: 1 }, min: { [asgPath]: 1 } }, { base });
  assert.ok(errors.some((e) => e.includes('cannot be removed')));
  assert.ok(errors.some((e) => e.includes('requires at least 2')));
  const ok = applyToolEdits(base, {}, { base });
  assert.deepEqual(ok.errors, []);
});

test('LMS export (.xlsx): 62 students, 8 questions, Admission No, heading row 4, choice groups A and B', () => {
  const r = readLmsFile(readFileSync(fx('lms_sample_anon.xlsx')), 'x.xlsx');
  assert.equal(r.students.length, 62);
  assert.equal(Object.keys(r.questions).length, 8);
  assert.equal(r.id_column, 'Admission No');
  assert.equal(r.header_row, 4);
  assert.deepEqual([...new Set(Object.values(r.suggest))], ['A', 'B']);
});

test('LMS CSV: headings, students and marks', () => {
  const r = readLmsFile(readFileSync(fx('sample_cat.csv')), 'x.csv');
  assert.ok(Object.keys(r.questions).length > 0);
  assert.equal(r.students[1].reg_no, 'SHR23CS002');
  assert.deepEqual(r.students[1].marks, { 3: 4, 4: 1, 5: 3, 6: 2, 7: 4, 8: 3, 9: 1, 10: null, 11: null, 12: null });
});

test('Starting data from the PHP seed: outcomes, PIs, categories, checklist', () => {
  const seed = JSON.parse(readFileSync(new URL('../../src/seed/obe-seed.json', import.meta.url), 'utf8'));
  const outs = seed.outcomeSet.outcomes;
  assert.equal(seed.outcomeSet.wks.length, 9);
  assert.equal(outs.filter((o) => o.type === 'PO').length, 11);
  assert.equal(outs.filter((o) => o.type === 'PSO').length, 3);
  assert.equal(outs.reduce((a, o) => a + o.competencies.length, 0), 44);
  assert.equal(outs.reduce((a, o) => a + o.competencies.reduce((b, c) => b + c.pis.length, 0), 0), 102);
  assert.equal(outs.reduce((a, o) => a + o.wks.length, 0), 17);
  assert.equal(seed.categories.length, 9);
  for (const c of seed.categories) assert.deepEqual(applyToolEdits(c.template, {}).errors, [], `${c.code} weights`);
  assert.equal(seed.activities.length, 16);
  assert.equal(seed.activities[13].key, 'division_attainment');
});
