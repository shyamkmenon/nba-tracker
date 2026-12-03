// N6: Criteria 2 and 3 registers (no formulas in the manual): counts, PO / SDG lists, QAR tables below the evaluation tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { SPECS, runSpec, cleanSection } from '../src/services/nba/specs.js';
import { outcomesIn, sdgsIn, C23 } from '../src/services/nba/c23.js';
import { buildQar } from '../src/services/qar/build.js';

const CAY = '2026-27';
const val = (r, label) => r.rows.find((x) => x.label === label)?.values;

test('POs / PSOs and SDGs named in free text', () => {
  assert.deepEqual(outcomesIn('po1, PO 3; pso-2, PO12 and PO3'), ['PO1', 'PO3', 'PO12', 'PSO2']);
  assert.deepEqual(sdgsIn('SDG 6, sdg-11, 13, 18, 0'), [6, 11, 13]);
});

test('every C2 / C3 register keeps its own store and has no formula marks', () => {
  for (const [code, spec] of Object.entries(C23)) {
    assert.ok(SPECS[code], code);
    const stores = spec.sections.map((s) => s.store);
    assert.equal(new Set(stores).size, stores.length, `${code}: one store per section`);
    const r = runSpec(spec, CAY, {});
    assert.equal(r.error, null, code);
    assert.deepEqual(r.parts, {}, `${code}: marks are self-assessed`);
  }
});

test('2.3 internships: 2-week rule, feedback average, POs', () => {
  const rows = [{ student: 'A', days: '14', feedback: '4', pos: 'PO1, PO9' }, { student: 'B', days: '10', feedback: '5', pos: 'PSO1' }, { student: 'C', days: '30', pos: 'po9' }];
  const r = runSpec(SPECS['2.3'], CAY, { '2.3': { '2026-27': { rows } } });
  assert.equal(val(r, 'Students').CAY, 3);
  assert.equal(val(r, 'At least 2 weeks (14 days)').CAY, 2);
  assert.equal(val(r, 'Average feedback (out of 5)').CAY, 4.5);
  assert.equal(val(r, 'POs / PSOs addressed').CAY, 'PO1, PO9, PSO1');
  const after = r.qar[19].after;
  assert.equal(after[0].rows.length, 3);
  assert.equal(after[0].head[0], 'S.N.');
});

test('2.6 MOOCs: % of the department students (DS shared with 5.1)', () => {
  const mooc = { rows: [{ student: 'Anu' }, { student: 'anu ' }, { student: 'Biju' }] };
  const r = runSpec(SPECS['2.6'], CAY, { '2.6.mooc': { '2026-27': mooc }, C5: { '2026-27': { B: 60, C: 70, D: 70 } } });
  assert.equal(val(r, 'Different students').CAY, 2);
  assert.equal(val(r, '% of the students (DS)').CAY, 1);
});

test('2.1 calendar adherence and 3.2 revaluation ratios', () => {
  const r = runSpec(SPECS['2.1'], CAY, { '2.1': { '2026-27': { daysPlanned: 180, daysActual: 171 } } });
  assert.equal(val(r, 'Days held (% of planned)').CAY, 95);
  assert.equal(r.qar[17].after[0].rows[0][3], '95');
  const q = runSpec(SPECS['3.2'], CAY, { '3.2': { '2026-27': { courses: 40, scrutinised: 40, coMapped: 38, reval: 50, changed: 4 } } });
  assert.equal(val(q, 'Revaluation: results changed').CAY, 8);
  assert.equal(val(q, 'Mapped to COs').CAY, 95);
});

test('list rows with a wrong option are reported', () => {
  const sec = SPECS['2.2'].sections[0];
  const { errors } = cleanSection(sec, { rows: [{ title: 'Smart bin', type: 'Gadget' }] });
  assert.match(errors[0], /not one of/);
});

test('the registers are added below their evaluation tables in the QAR', async () => {
  const data = { '2.5': { '2026-27': { rows: [{ course: '24CSR504 Machine Learning', faculty: 'Dr. Anil Antony', kind: 'Case study', title: 'Crop classification from satellite images', pos: 'PO2, PO4' }] } } };
  const items = { '2.5': { narrative: '', qar: runSpec(SPECS['2.5'], CAY, data).qar } };
  const { buffer, report } = await buildQar({ template: fs.readFileSync(new URL('../../data/QAR_Template.docx', import.meta.url)), header: {}, items });
  assert.equal(report.dataTables, 1);
  const xml = await (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');
  assert.ok(xml.includes('Crop classification from satellite images'));
  assert.ok(xml.indexOf('Case studies and real-life examples used in teaching') > 0);
});
