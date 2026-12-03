// N5: Criterion 6 formulas (NBA Tier-I manual 2026), QAR tables, and rows from the faculty semester reports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECS, runSpec, expectedMarks, cleanSection } from '../src/services/nba/specs.js';
import { fdpPoints, fdpScores, amountMarks, seedMarks, IMPORTS } from '../src/services/nba/c6.js';
import { submitProblems } from '../src/services/nba/workspace.js';
import { CATEGORIES } from '../src/services/faculty/categories.js';

const CAY = '2026-27'; // CAYm1 2025-26, CAYm2 2024-25, CAYm3 2023-24
const yrs = ['2026-27', '2025-26', '2024-25', '2023-24'];
const each = (fn) => Object.fromEntries(yrs.map((y, i) => [y, fn(i, y)]));

test('6.1.2.2 points: 2–5 days → 3, more than 5 → 5, own institute or under 2 days → 0, at most 5 per faculty', () => {
  assert.deepEqual([fdpPoints({ days: 1 }), fdpPoints({ days: 2 }), fdpPoints({ days: 5 }), fdpPoints({ days: 6 }), fdpPoints({ days: 6, own: 'Yes' })], [0, 3, 3, 5, 0]);
  const s = fdpScores([{ faculty: 'Dr. Anu', days: 3 }, { faculty: 'Anu', days: 6 }, { faculty: 'Biju', days: 1 }, { faculty: 'Cini', days: 10, own: 'Yes' }, { faculty: 'Deepa', days: 4 }]);
  assert.equal(s.by.get('anu').pts, 5);           // 3 + 5 = 8, limited to 5 ("Dr." is ignored in the name)
  assert.equal(s.sum, 5 + 0 + 0 + 3);
});

test('6.1.2.2 AP = Sum ÷ (0.5 × RDF), RDF = DS ÷ 20, average of CAYm1–CAYm3', () => {
  const fdp = each((i) => ({ rows: Array.from({ length: [0, 6, 4, 9][i] }, (_, k) => ({ faculty: `F${k}`, days: 6 })) }));   // sums 0, 30, 20, 45
  const C5 = each(() => ({ B: 120, C: 120, D: 120 }));                       // DS = 360 → RDF = 18
  const r = runSpec(SPECS['6.1.2.2'], CAY, { '6.1.2.2': fdp, C5 });
  // AP: 30 ÷ 9 = 3.33, 20 ÷ 9 = 2.22, 45 ÷ 9 = 5 (limited to 5); average = 3.52
  assert.equal(r.parts['-'], 3.52);
  const t = r.qar[57].table;
  assert.deepEqual(t.rows.at(-3).slice(2), ['18', '18', '18']);              // RDF row for CAY, CAYm1, CAYm2
  assert.deepEqual(t.rows.at(-4).slice(2), ['0', '30', '20']);                // Sum row
});

test('6.1.2.1 resource persons: average > 3 → 5, > 2 → 2, else 0', () => {
  const mk = (ns) => ({ '6.1.2.1': each((i) => ({ rows: Array.from({ length: ns[i] }, (_, k) => ({ faculty: `P${k}` })) })) });
  assert.equal(runSpec(SPECS['6.1.2.1'], CAY, mk([0, 4, 4, 4])).parts['-'], 5);
  assert.equal(runSpec(SPECS['6.1.2.1'], CAY, mk([9, 3, 3, 3])).parts['-'], 2);
  assert.equal(runSpec(SPECS['6.1.2.1'], CAY, mk([9, 2, 2, 2])).parts['-'], 0);
});

test('6.1.4 MOOC certification: the % band gives the range; self marks are kept inside it', () => {
  const cert = each(() => ({ rows: Array.from({ length: 7 }, (_, k) => ({ faculty: `F${k}` })) }));
  const r = runSpec(SPECS['6.1.4'], CAY, { '6.1.4': cert, C5: each(() => ({ DF: 20 })) });   // 35% each year
  assert.deepEqual(r.bands['-'], [6, 8]);
  assert.equal(Object.prototype.hasOwnProperty.call(r.parts, '-'), false);
  const parts = [{ part: '-', marks: 8 }];
  assert.equal(expectedMarks(parts, [{ part: '-', marks: 3 }], r.parts, r.bands).total, 6);
  assert.equal(expectedMarks(parts, [{ part: '-', marks: 7.5 }], r.parts, r.bands).total, 7.5);
  assert.match(submitProblems({ parts, partMarks: [{ part: '-', marks: 3 }], computedParts: r.parts, bands: r.bands, needsNarrative: false })[0], /between 6 and 8/);
  // without DF the marks wait for the data
  assert.equal(runSpec(SPECS['6.1.4'], CAY, { '6.1.4': cert }).parts['-'], null);
});

test('6.1.5 FDPs organised: only 5 days or more, 2 each, max 4 a year, max 10', () => {
  const org = each((i) => ({ rows: [[], [{ days: 5 }, { days: 6 }, { days: 5 }], [{ days: 3 }, { days: 5 }], [{ days: 7 }, { days: 7 }]][i] }));
  assert.equal(runSpec(SPECS['6.1.5'], CAY, { '6.1.5': org }).parts['-'], 4 + 2 + 4);
});

test('6.2.4 / 6.2.5 amount slabs and 6.2.6 seed money', () => {
  assert.deepEqual([20.5, 20, 16, 12.1, 8, 4.5, 1.5, 1].map(amountMarks), [15, 12, 9, 9, 3, 3, 1, 0]);
  assert.deepEqual([6.5, 6, 4.1, 2.5, 2, 1].map(seedMarks), [3, 2, 2, 1, 0, 0]);
  const spon = each((i) => ({ rows: [[{ amount: '50' }], [{ amount: '5' }, { amount: '3.5' }], [{ amount: '4' }], [{ amount: '0.5' }]][i] }));
  const r = runSpec(SPECS['6.2.4'], CAY, { '6.2.4': spon });
  assert.equal(r.parts['-'], 9);          // CAYm1–CAYm3: 8.5 + 4 + 0.5 = 13 lakhs → 9 (the CAY's 50 is not in the assessment years)
  const t = r.qar[67].table;
  assert.equal(t.rows.at(-1).at(-1), '62.50');   // QAR total over CAY, CAYm1, CAYm2
});

test('6.2.1 / 6.2.2 QAR number tables', () => {
  const pub = each((i) => ({ rows: i === 0 ? [{ type: 'Journal' }, { type: 'Journal' }, { type: 'Book chapter' }] : [{ type: 'Conference' }] }));
  assert.deepEqual(runSpec(SPECS['6.2.1'], CAY, { '6.2.1': pub }).qar[63].cells, { 1: { 2: '2', 3: '0', 4: '0' }, 2: { 2: '0', 3: '1', 4: '1' }, 3: { 2: '1', 3: '0', 4: '0' } });
  const r = runSpec(SPECS['6.2.2'], CAY, { '6.2.2': { '2026-27': { enrolled: 2, graduated: 1 } } });
  assert.equal(r.qar[64].cells[1][2], 2);
});

test('list amounts must be numbers', () => {
  const sec = SPECS['6.2.4'].sections[0];
  const { values, errors } = cleanSection(sec, { rows: [{ title: 'X', amount: 'ten' }, { title: 'Y', amount: '2.75', ref: 'abc' }] });
  assert.equal(errors.length, 1);
  assert.deepEqual(values.rows.map((x) => [x.amount, x.ref]), [['', ''], ['2.75', 'abc']]);
});

test('every reported category of C6 becomes a row of the right list', () => {
  for (const [code, imp] of Object.entries(IMPORTS)) {
    const spec = SPECS[code];
    const sec = spec.sections.find((s) => s.key === imp.section);
    assert.ok(sec?.list, `${code} has list ${imp.section}`);
    const keys = new Set(sec.list.columns.map((c) => c.key));
    for (const cat of imp.categories) {
      const c = CATEGORIES.find((x) => x.key === cat);
      assert.equal(c.code, code, `${cat} belongs to ${code}`);
      const data = Object.fromEntries(c.fields.map((f) => [f.key, f.options ? f.options[0] : f.type === 'number' ? 250000 : f.type === 'date' ? '2025-08-01' : 'x']));
      const row = imp.row(data, 'Dr. Anu', 'CSE');
      for (const k of Object.keys(row)) assert.ok(keys.has(k), `${code}: column ${k}`);
      if (code === '6.2.4') assert.equal(row.amount, '2.5');
    }
  }
});
