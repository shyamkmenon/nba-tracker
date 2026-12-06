// R3: documents and records of each sub-criterion (pure rules + the catalogue from data/nba_records.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, sectionsOf, recordOf, keysOf, switchesOf, cleanStatus, countStates, recordProblems, evidenceLine, templateDoc, templateName } from '../src/services/nba/records.js';
import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATE_DIR } from '../src/services/nba/records.js';

test('the catalogue: 78 QAR sections, 234 records, every ready template is on disk', () => {
  const c = catalog();
  assert.equal(c.sections.length, 78);
  assert.equal(c.byKey.size, 234);
  const docx = [...c.byKey.values()].filter((r) => r.docx).map((r) => r.docx);
  for (const f of new Set(docx)) assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, f)), f);
  assert.equal(recordOf('1.1.1:1.1').name, 'Institute Vision & Mission statement (approved copy)');
  assert.equal(recordOf('1.1.1:1.1').row.p[0], 'P.2');
});

test('QAR sections numbered differently go to the right workspace', () => {
  assert.deepEqual(sectionsOf('9.2').map((s) => s.no), ['9.1']);        // QAR 9.1 Mentoring → NBA 9.2
  assert.deepEqual(sectionsOf('4.1').map((s) => s.no), ['4.0', '4.1']); // admission details shown with 4.1
  assert.ok(keysOf('1.1.1').length === 13);
});

test('PC switches: record setting over the department default over "everything on"', () => {
  const m = new Map([['*', { upload: false }], ['1.1.1:1.1', { upload: true, link: false, customTemplate: { storageId: 'x', filename: 'Our.docx' } }]]);
  assert.deepEqual(switchesOf('1.1.1:1.1', m), { upload: true, template: true, link: false, customTemplate: 'Our.docx' });
  assert.deepEqual(switchesOf('1.1.1:1.2', m), { upload: false, template: true, link: true, customTemplate: '' });
  assert.deepEqual(switchesOf('1.1.1:1.2', new Map()), { upload: true, template: true, link: true, customTemplate: '' });
});

test('status: Not available needs a reason; counts and the submission check', () => {
  assert.match(cleanStatus({ status: 'not_available', reason: 'no' }).error, /reason/);
  assert.deepEqual(cleanStatus({ status: 'not-available', reason: 'Minutes not yet signed' }).value, { status: 'not_available', reason: 'Minutes not yet signed', link: '' });
  assert.equal(cleanStatus({ status: 'available', reason: 'x y z', link: ' Dept office, File 3 ' }).value.reason, '');
  assert.match(cleanStatus({ status: 'maybe' }).error, /Choose/);
  const st = new Map([['a', { status: 'available' }], ['b', { status: 'not_available' }]]);
  assert.deepEqual(countStates(['a', 'b', 'c'], (k) => st.get(k)), { total: 3, available: 1, notAvailable: 1, notSet: 1, pct: 33 });
  assert.match(recordProblems(['a', 'b', 'c'], (k) => st.get(k))[0], /1 not set/);
  assert.deepEqual(recordProblems(['a', 'b'], (k) => st.get(k)), []);
});

test('QAR / SAR lines and templates', () => {
  const r = recordOf('1.1.1:1.1');
  assert.deepEqual(evidenceLine(r, { status: 'available', link: 'Dept office, File 1' }, ['VM.pdf']), { fileNo: 'P.2', title: 'Institute Vision & Mission statement (approved copy) — VM.pdf · Dept office, File 1', status: 'available' });
  assert.match(evidenceLine(r, { status: 'not_available', reason: 'Awaiting BoS approval' }).title, /not available: Awaiting BoS approval/);
  assert.equal(evidenceLine(r, { status: '' }), null);
  const g = recordOf('1.2.1:1.1');
  assert.equal(templateName(g), '1.2.1-Documented-curriculum-development-revision-process-flowchart.doc');
  const html = templateDoc(g, { institute: 'Sahrdaya College', department: 'CSE', cay: '2026-27' });
  assert.match(html, /Sahrdaya College/); assert.match(html, /<th>Stakeholders involved<\/th>/); assert.match(html, /P\.3: Records of the program/);
});
