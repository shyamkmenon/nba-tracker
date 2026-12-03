// N7: Criterion 9 — FYSFR (manual example), budgets, institute-level stores, QAR tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { SPECS, runSpec, storesOf, isInstituteStore } from '../src/services/nba/specs.js';
import { fysfrMarks, C9 } from '../src/services/nba/c9.js';
import { buildQar } from '../src/services/qar/build.js';

const CAY = '2026-27';
const val = (r, label) => r.rows.find((x) => x.label === label)?.values;

test('9.1 FYSFR: the manual example — 100%, 88%, 70%, average 86% → 4 marks', () => {
  const fy = { '2026-27': { S4: 300, NS1: 18, NS2: 3 }, '2025-26': { S4: 300, NS1: 16, NS2: 2 }, '2024-25': { S4: 240, NS1: 10, NS2: 2 } };
  const r = runSpec(SPECS['9.1'], CAY, { 'I:9.1': fy });
  assert.deepEqual(Object.values(val(r, 'RF4 = S4 ÷ 20')), [15, 15, 12]);
  const p = val(r, 'Percentage = (NS1 × 0.8 + NS2 × 0.2) ÷ RF4');
  assert.deepEqual([p.CAY, p.CAYm1, p.CAYm2], [100, 88, 70]);
  assert.equal(r.parts['-'], 4);
  assert.deepEqual([95, 90, 80, 79.9, 60, 50, 49].map(fysfrMarks), [5, 4, 4, 3, 2, 1, 0]);
  assert.equal(runSpec(SPECS['9.1'], CAY, {}).parts['-'], null);
  assert.equal(r.qar.end.after[0].rows.at(-1).at(-1), '86.00%');
});

test('institute-level items are kept once for all departments', () => {
  for (const code of ['9.1', '9.6.1', '9.6.2', '9.6.3', '9.7', '9.10', '9.11', '9.12', '9.13']) assert.ok(storesOf(SPECS[code]).every(isInstituteStore), code);
  for (const code of ['9.2', '9.3.1', '9.8', '9.14']) assert.ok(storesOf(SPECS[code]).every((s) => !isInstituteStore(s)), code);
  assert.deepEqual(storesOf(SPECS['9.5']).map(isInstituteStore).sort(), [false, false, true]);   // E-cell for the institute, activities per department
  for (const [code, spec] of Object.entries(C9)) {
    const keys = spec.sections.map((s) => `${s.store}|${(s.fields || []).map((f) => f.key).join(',')}${s.list ? 'rows' : ''}`);
    assert.equal(new Set(keys).size, keys.length, code);
    assert.equal(runSpec(spec, CAY, {}).error, null, code);
  }
});

test('9.8 programme budget: totals, % spent, per student, QAR tables 84 and 85', () => {
  const d = { '9.8': { '2025-26': { demanded: 30, allocated: 25, students: 480, b_lab: 12, a_lab: 11, b_software: 6, a_software: 5.5, b_fdp: 2, a_fdp: 1.5 }, '2026-27': { b_lab: 14, a_lab: 4 } } };
  const r = runSpec(SPECS['9.8'], CAY, d);
  assert.equal(val(r, 'Total actual expenses (lakhs)').CAYm1, 18);
  assert.equal(val(r, '% spent (actual ÷ allocated)').CAYm1, 72);
  assert.equal(val(r, 'Expenditure per student (Rs.)').CAYm1, 3750);
  assert.deepEqual(r.qar[84].cells[2], { 0: 30, 1: 25, 2: 18, 3: '72.00', 4: '3750' });
  assert.deepEqual(r.qar[85].cells[1], { 1: 14, 2: 4, 3: 12, 4: 11 });
  assert.deepEqual(r.qar[85].cells[8], { 1: 14, 2: 4, 3: 20, 4: 18 });
});

test('9.7 institute budget utilisation and 9.3.1 participation', () => {
  const r = runSpec(SPECS['9.7'], CAY, { 'I:9.7': { '2025-26': { fee: 1500, govt: 0, students: 2400, b_salary: 1000, a_salary: 980, b_lab: 200, a_lab: 150 } } });
  assert.equal(val(r, 'Budget utilised').CAYm1, 94.17);
  assert.equal(val(r, 'Expenditure per student (Rs.)').CAYm1, 47083);
  const f = runSpec(SPECS['9.3.1'], CAY, { '9.3.1.fb': { '2026-27': { enrolled: 480, responded: 432 } } });
  assert.equal(val(f, 'Students who took part').CAY, 90);
});

test('the C9 tables without a place in the template go with the answers at the end of the QAR', async () => {
  const fy = { '2026-27': { S4: 300, NS1: 18, NS2: 3 } };
  const items = { '9.1': { title: 'First year student-faculty ratio', narrative: '', qar: runSpec(SPECS['9.1'], CAY, { 'I:9.1': fy }).qar },
    '9.14': { narrative: '', qar: runSpec(SPECS['9.14'], CAY, { '9.14': { '2026-27': { rows: [{ what: 'Blood donation camp', kind: 'Community service', students: '60' }] } } }).qar } };
  const { buffer, report } = await buildQar({ template: fs.readFileSync(new URL('../../data/QAR_Template.docx', import.meta.url)), header: {}, items, codeOrder: ['9.1', '9.14'] });
  assert.equal(report.dataTables, 2);
  const xml = await (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');
  assert.ok(xml.includes('Table 9.1.1: First-year student–faculty ratio'));
  assert.ok(xml.indexOf('Blood donation camp') < xml.indexOf('Table 9.1.1'));   // 9.14 under its table; 9.1 at the end
});
