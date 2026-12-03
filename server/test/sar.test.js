// N9: the SAR document and the readiness checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { SPECS, runSpec, expectedMarks } from '../src/services/nba/specs.js';
import { buildSar, stylesFrom } from '../src/services/sar/build.js';
import { checksOf, hasData } from '../src/services/nba/readiness.js';

const CAY = '2026-27';

test('readiness checks of a sub-criterion', () => {
  const base = { owner: 'Priya M', status: 'verified', narrative: 'word '.repeat(30), form: true, data: true, formula: false, complete: true, evidence: 2, obe: false };
  assert.ok(checksOf(base).every((k) => k.ok));
  const bad = checksOf({ ...base, owner: '', formula: true, narrative: 'short', evidence: 0, status: 'submitted' });
  assert.deepEqual(bad.filter((k) => !k.ok).map((k) => k.key), ['owner', 'data', 'answer', 'evidence', 'verified']);
  assert.match(bad.find((k) => k.key === 'verified').text, /waiting for the reviewer/);
  assert.equal(checksOf({ ...base, obe: true, obeCourses: 0 }).find((k) => k.key === 'data').ok, false);
  assert.equal(hasData(runSpec(SPECS['4.1'], CAY, {})), false);
  assert.equal(hasData(runSpec(SPECS['4.1'], CAY, { '4A': { '2026-27': { N: 120 } } })), true);
});

test('the SAR document: cover, summary, Part A, every sub-criterion with its data and self-assessment', async () => {
  const run = runSpec(SPECS['9.1'], CAY, { 'I:9.1': { '2026-27': { S4: 300, NS1: 18, NS2: 3 }, '2025-26': { S4: 300, NS1: 16, NS2: 2 }, '2024-25': { S4: 240, NS1: 10, NS2: 2 } } });
  const parts = [{ part: '-', marks: 5, description: 'FYSFR slabs' }];
  const em = expectedMarks(parts, [], run.parts, run.bands);
  const tpl = fs.readFileSync(new URL('../../data/QAR_Template.docx', import.meta.url));
  const buffer = await buildSar({
    institute: { name: 'Sahrdaya College of Engineering and Technology' }, department: { code: 'CSE', name: 'Computer Science and Engineering' }, cay: CAY, generatedAt: '03 Dec 2026',
    partA: [['Name of the institution', 'Sahrdaya College of Engineering and Technology'], ['Faculty in the department', '42']], styles: await stylesFrom(tpl),
    criteria: [{ code: 'C9', title: 'Student Support System and Governance (120)', max: 120, expected: 4, subs: [{
      code: '9.1', title: 'First year student-faculty ratio', max: 5, statusText: 'In progress', owner: 'Priya M', narrative: 'The first-year faculty …',
      marks: { total: em.total, parts: em.parts.map((p) => ({ ...p, description: 'FYSFR slabs', note: '' })) }, form: { sections: run.sections, rows: run.rows, steps: run.steps, error: run.error }, obe: [], evidence: [{ fileNo: 'I.1', title: 'Appointment orders', status: 'verified' }] }] }]
  });
  const zip = await JSZip.loadAsync(buffer);
  for (const f of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/header1.xml', 'word/footer1.xml']) assert.ok(zip.file(f), f);
  const xml = await zip.file('word/document.xml').async('string');
  for (const t of ['Self-Assessment Report (SAR)', 'Summary of the self-assessment', 'Part A: Institutional and programme information', '9.1 First year student-faculty ratio (5)', 'S4 = Sanctioned intake of all UG programmes', 'Average = 86.00%', 'I.1 · Appointment orders (verified)', 'Declaration']) assert.ok(xml.includes(t), t);
  assert.ok(xml.includes('CAYm1 (2025-26)'));
});

test('go-live checklist: what is needed, what is only advised', async () => {
  const { systemChecks } = await import('../src/services/nba/systemCheck.js');
  const good = { production: true, jwtLength: 64, clientUrl: 'http://192.168.1.20:5000', smtp: true, qarTemplate: true, subCriteria: 97, rubric: 180, templates: ['T23', 'T32'], institutionName: true, outcomeSet: true, departments: 1, deptsWithoutPeos: [], faculty: 30, facultyNoDept: 0, coursesNoLtpc: 0, currentYear: '2026-27', semesterDates: true, tasksGenerated: true, reviewers: 1, superadmins: 2, ownersGiven: 1 };
  assert.ok(systemChecks(good).filter((x) => !x.manual).every((x) => x.ok));
  const bad = systemChecks({ ...good, jwtLength: 10, templates: ['T23'], deptsWithoutPeos: ['CSE'], superadmins: 1 });
  assert.deepEqual(bad.filter((x) => !x.ok && x.must).map((x) => x.area), ['Settings', 'NBA structure', 'Departments']);
  assert.ok(bad.find((x) => x.text.includes('Super admins')).must === false);
  assert.match(bad.find((x) => x.area === 'Departments' && !x.ok).text, /CSE/);
});
