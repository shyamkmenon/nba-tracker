// N3: Criterion 4 formulas, checked against the worked examples of the NBA Tier-I manual (2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECS, runSpec, expectedMarks } from '../src/services/nba/specs.js';
import { erMarks, admittedA } from '../src/services/nba/c4.js';
import { submitProblems } from '../src/services/nba/workspace.js';

// The manual's example: CAY 2023-24 (Tables 4A, 4C, 4.1.1)
const A4 = {
  '2023-24': { N: 120, N1: 120, N2: 0, N4: 0 }, '2022-23': { N: 120, N1: 120, N2: 11, N4: 1 }, '2021-22': { N: 120, N1: 116, N2: 9, N4: 0 },
  '2020-21': { N: 120, N1: 120, N2: 10 },
  '2019-20': { N: 120, N1: 120, N2: 11, N52: 1, B: 123, FS: 128, PX: 90, PY: 10, PZ: 2 },
  '2018-19': { N: 120, N1: 120, N2: 10, N52: 1, N61: 1, B: 121, FS: 125, PX: 80, PY: 12, PZ: 0 },
  '2017-18': { N: 120, N1: 120, N2: 11, N52: 2, N53: 1, N54: 1, N61: 1, N62: 1, B: 124, FS: 120, PX: 85, PY: 5, PZ: 1 }
};

test('4.1 enrolment ratio: the manual example gives ER 1.00, 1.01, 0.97, average 0.99, so 20 marks', () => {
  const r = runSpec(SPECS['4.1'], '2023-24', { '4A': A4 });
  const er = r.rows.find((x) => x.label.startsWith('Enrolment')).values;
  assert.deepEqual([er.CAY, er.CAYm1, er.CAYm2], [1, 1.01, 0.97]);
  assert.equal(r.parts['-'], 20);
  assert.equal(r.rows.find((x) => x.label.startsWith('Total')).values.CAYm1, 132);
  assert.deepEqual([erMarks(90), erMarks(89.9), erMarks(40), erMarks(39.9)], [20, 17, 5, 0]);
});

test('4.1 waits for all three years before giving marks', () => {
  const r = runSpec(SPECS['4.1'], '2024-25', { '4A': A4 });   // 2024-25 not entered
  assert.equal(r.parts['-'], null);
  assert.match(r.steps[0], /CAY \(2024-25\)/);
  const e = expectedMarks([{ part: '-', marks: 20 }], [], r.parts);
  assert.equal(e.complete, false);
  assert.match(submitProblems({ parts: [{ part: '-', marks: 20 }], partMarks: [], computedParts: r.parts, narrative: 'x '.repeat(30) })[0], /data form/);
});

test('4.2 success rate: A from Tables 4A/4B (132, 130, 133) and the floor rule', () => {
  assert.deepEqual(admittedA(A4['2019-20']), { raw: 132, A: 132, raised: false });
  assert.equal(admittedA(A4['2017-18']).A, 133);
  assert.deepEqual(admittedA({ N: 120, N1: 100, N2: 10 }), { raw: 110, A: 130, raised: true });   // A < N + N2 → N + N2
  const r = runSpec(SPECS['4.2'], '2023-24', { '4A': A4 });
  const sr = r.rows.find((x) => x.label.startsWith('Success')).values;
  assert.deepEqual([sr.LYG, sr.LYGm1, sr.LYGm2], [93.18, 93.08, 93.23]);
  assert.equal(r.parts['-'], 13.97);                       // 1.5 × (93.16 / 10)
});

test('4.3–4.5 API = X × (Y ÷ Z), averaged over CAYm1, CAYm2, CAYm3', () => {
  const d = { '4.3': { '2022-23': { X: 8, Y: 110, Z: 120 }, '2021-22': { X: 7.5, Y: 100, Z: 100 }, '2020-21': { X: 7, Y: 90, Z: 120 } } };
  const r = runSpec(SPECS['4.3'], '2023-24', d);
  const api = r.rows[0].values;
  assert.deepEqual([api.CAYm1, api.CAYm2, api.CAYm3], [7.33, 7.5, 5.25]);
  assert.equal(r.parts['-'], 6.69);                        // (7.333 + 7.5 + 5.25) / 3
  assert.equal(SPECS['4.4'].sections[0].store, '4.4');
});

test('4.6 placement index: P = (X + Y + Z) ÷ FS × 100, FS at least N + N2, points 0.3 × average', () => {
  const r = runSpec(SPECS['4.6'], '2023-24', { '4A': A4 });
  const P = r.rows.find((x) => x.label.startsWith('Placement')).values;
  assert.equal(P.LYG, 77.86);                              // 102 / max(128, 131) × 100
  assert.equal(P.LYGm2, 69.47);                            // 91 / max(120, 131)
  assert.equal(r.parts['-'], 21.81);
});

test('4.7 lists give counts; the marks stay self-assessed', () => {
  const d = { '4.7.2': { '2023-24': { participations: [{ student: 'A', event: 'SIH', level: 'National', award: 'Winner' }, { student: 'B', event: 'Codeathon', level: 'State' }] } } };
  const r = runSpec(SPECS['4.7.2'], '2023-24', d);
  assert.deepEqual(r.parts, {});
  assert.deepEqual(r.rows.map((x) => x.values.CAY), [1, 1, 1]);
  assert.deepEqual(r.qar[45].table.rows[0], { span: 'CAY (2023-24)' });
  assert.equal(r.qar[45].table.rows[1][1], 'A');
});

test('the QAR cells: 4.1 fills Table 4A for CAY…CAYm3, 4.2 for the three graduated batches', () => {
  const a = runSpec(SPECS['4.1'], '2023-24', { '4A': A4 }).qar;
  const b = runSpec(SPECS['4.2'], '2023-24', { '4A': A4 }).qar;
  assert.equal(a[36].cells[2][3], 116);       // N1 of CAYm2
  assert.equal(b[36].cells[3][5], 11);        // N2 of LYG
  assert.equal(a[37].cells[5][1], '0.99');
  assert.equal(b[38].cells[3][1], '93.18');
});
