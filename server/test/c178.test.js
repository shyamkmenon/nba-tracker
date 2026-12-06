// N8: Criterion 1 (from the OBE module), Criterion 7 registers, 8.3 and 8.4 (read from other sub-criteria).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECS, runSpec, storesOf } from '../src/services/nba/specs.js';
import { ltpcOf, courseHours } from '../src/services/nba/c1.js';
import { phdMarks } from '../src/services/nba/c78.js';

const CAY = '2026-27';
const val = (r, label) => r.rows.find((x) => x.label === label)?.values;
const extra = {
  institute: { vision: 'To be a centre of excellence', mission: 'M1. Quality education\nM2. Research' },
  department: { vision: 'Excellence in computing', mission: '1. Strong foundations\n2. Industry readiness\n3. Ethics' },
  peos: [{ code: 'PEO1', statement: 'Have successful careers' }, { code: 'PEO2', statement: 'Pursue higher studies' }, { code: 'PEO3', statement: 'Act ethically' }],
  psos: [{ code: 'PSO1', statement: 'Build software systems' }, { code: 'PSO2', statement: 'Apply AI' }],
  courses: [{ code: '24CST101', name: 'Programming', sem: 1, ltpc: '3-1-0-4', scheme: '2024' }, { code: '24CSL102', name: 'Programming Lab', sem: 1, ltpc: '0-0-3-2', scheme: '2024' }, { code: 'X', name: 'Old', sem: 1, ltpc: '3-0-0-3', scheme: '2019' }, { code: 'Y', name: 'No LTPC', sem: 2, ltpc: '', scheme: '2024' }]
};

test('L-T-P-C and the hours of a course (1 credit = 30 hours)', () => {
  assert.deepEqual(ltpcOf('3-1-0-4'), { L: 3, T: 1, P: 0, C: 4 });
  assert.equal(ltpcOf('three'), null);
  assert.deepEqual(courseHours('3-1-0-4', 14), { L: 42, T: 14, P: 0, SL: 64, total: 120, C: 4 });   // the template's example: 42 + 14 … = 120 = 4 × 30
});

test('1.2.2 takes the courses of the main scheme from the OBE module', () => {
  const r = runSpec(SPECS['1.2.2'], CAY, { '1.2.2': { '2026-27': { weeks: 14 } } }, extra);
  assert.equal(val(r, 'Courses in the table').CAY, 2);
  assert.equal(val(r, 'Total credits').CAY, 6);
  const t = r.qar[8].table;
  assert.deepEqual(t.rows[0], ['24CST101', 'Programming', '42', '14', '0', '64', '120', '120/30=4']);
  assert.deepEqual(t.rows.at(-1).slice(-2), ['180', '6']);
  assert.match(r.steps[0], /1 course\(s\) have no L-T-P-R and credits/);
});

test('1.1.2 / 1.3.1 check the PEOs and PSOs; 1.1.5 builds the PEO–mission matrix', () => {
  assert.match(runSpec(SPECS['1.1.2'], CAY, {}, extra).steps[0], /3 PEOs .* Within the range 3 to 5/);
  assert.match(runSpec(SPECS['1.1.2'], CAY, {}, { peos: [] }).steps[0], /No PEOs yet/);
  assert.match(runSpec(SPECS['1.3.1'], CAY, {}, extra).steps[0], /2 PSOs/);
  const mx = { '1.1.5': { '2026-27': { rows: [{ peo: 'PEO1', mission: 'M2', level: '3', why: 'Industry readiness leads to careers' }, { peo: 'peo 2', mission: 'm1', level: '2' }] } } };
  const r = runSpec(SPECS['1.1.5'], CAY, mx, extra);
  assert.equal(val(r, 'Without justification').CAY, 1);
  assert.deepEqual(r.qar[5].table.head, ['PEO Statements', 'M1', 'M2', 'M3']);
  assert.deepEqual(r.qar[5].table.rows.map((x) => x.slice(1)), [['-', '3', '-'], ['2', '-', '-'], ['-', '-', '-']]);
  const vm = runSpec(SPECS['1.1.1'], CAY, {}, extra).qar[1].after[0];
  assert.match(vm.rows[1][2], /M3\. Ethics/);
});

test('1.2.3 curriculum components: % of the total credits, QAR table 9', () => {
  const r = runSpec(SPECS['1.2.3'], CAY, { '1.2.3': { '2026-27': { c_bs: 20, c_pc: 60, h_pc: 900, c_proj: 20 } } });
  assert.equal(val(r, 'Total credits').CAY, 100);
  assert.deepEqual(r.qar[9].cells[4], { 1: '60%', 2: 900, 3: 60 });
  assert.deepEqual(r.qar[9].cells[10], { 1: '100' });
});

test('7.1 fills the template table; 7.3 days to fix a breakdown', () => {
  const r = runSpec(SPECS['7.1'], CAY, { '7.1': { '2026-27': { rows: [{ lab: 'Networks Lab', batch: '2', hours: '24', courses: 'CSL332', staff: 'Mr. X', designation: 'Lab Instructor', qualification: 'Diploma' }] } } });
  assert.equal(r.qar[70].table.rows[0][4], '24 h / week: CSL332');
  const m = runSpec(SPECS['7.3'], CAY, { '7.3.log': { '2026-27': { rows: [{ date: '2026-08-01', fixed: '2026-08-04' }, { date: '2026-09-01', fixed: '2026-09-02' }, { date: '2026-10-01' }] } } });
  assert.equal(val(m, 'Average days to fix').CAY, 2);
  assert.equal(val(m, 'Still open').CAY, 1);
});

test('8.3 reads 5.1 / 5.2 and 6.2.1: Ph.D. % of required, slabs 60 / 40 / 20', () => {
  assert.deepEqual(storesOf(SPECS['8.3']), ['C5', '6.2.1']);
  assert.deepEqual([61, 60, 41, 21, 20].map(phdMarks), [6, 4, 4, 2, 0]);
  const C5 = { '2025-26': { B: 120, C: 120, D: 120, X: 10 }, '2024-25': { B: 120, C: 120, D: 120, X: 8 }, '2023-24': { B: 120, C: 120, D: 120, X: 6 } };   // RF = 18
  const pub = { '2025-26': { rows: [{ type: 'Journal' }, { type: 'Journal' }, { type: 'Conference' }] }, '2023-24': { rows: [{ type: 'Journal' }] } };
  const r = runSpec(SPECS['8.3'], CAY, { C5, '6.2.1': pub });
  // (10 + 8 + 6) ÷ 18 → 55.56%, 44.44%, 33.33%; average 44.44% → 4
  assert.equal(r.parts.A, 4);
  assert.equal(val(r, 'Journal papers: change from CAYm3').CAYm1, 100);
  assert.deepEqual(r.qar[80].cells[1], { 1: '', 2: 10 });
});

test('8.4 reads the API of 4.3–4.5 and compares with CAYm3', () => {
  const d = { '4.3': { '2025-26': { X: 8, Y: 110, Z: 110 }, '2023-24': { X: 7, Y: 100, Z: 110 } } };
  const r = runSpec(SPECS['8.4'], CAY, d);
  assert.equal(val(r, 'First-year API (from 4.3)').CAYm1, 8);
  assert.equal(val(r, 'First-year API: change from CAYm3').CAYm1, 25.79);   // (8 − 6.36) ÷ 6.36, with the API rounded as shown
  assert.equal(r.qar[81].cells[1][2], 8);
});
