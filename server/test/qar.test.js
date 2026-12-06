// N2: filling the department's blank QAR (data/QAR_Template.docx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { findTables, tableText, fillTable, makeTable, applyEdits, para, run } from '../src/services/qar/docx.js';
import { buildQar, checkTemplate } from '../src/services/qar/build.js';
import { QAR_TABLES, ANCHOR, TEMPLATE_TABLE_COUNT } from '../src/services/qar/map.js';
import { nbaTables } from '../src/services/obe/nbaLink.js';
import { linkFor } from '../src/services/taskEngine.js';

const TEMPLATE = new URL('../../data/QAR_Template.docx', import.meta.url);
const docXml = async (buf) => (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');

test('docx helpers: find, read, fill and add tables without touching the rest', () => {
  const t = (a, b) => `<w:tbl><w:tblPr/><w:tr><w:tc><w:tcPr><w:tcW w:w="100"/></w:tcPr><w:p><w:r><w:t>${a}</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>${b}</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>`;
  const xml = `<w:body><w:p/>${t('Head', 'A &amp; B')}<w:p/>${t('X', 'Y')}<w:sectPr/></w:body>`;
  assert.equal(findTables(xml).length, 2);
  const one = xml.slice(findTables(xml)[0].start, findTables(xml)[0].end);
  assert.deepEqual(tableText(one), [['Head', ''], ['A & B', '']]);
  const filled = fillTable(one, (r, c) => (r === 1 && c === 1 ? para('P.1 <file>') : null));
  assert.deepEqual(tableText(filled)[1], ['A & B', 'P.1 <file>']);
  assert.match(filled, /<w:tcW w:w="100"\/>/);                  // the cell keeps its width
  const out = applyEdits(xml, { 1: { after: para([run('Answer', { bold: true })]) }, end: para('The end') });
  assert.ok(out.indexOf('Answer') > out.indexOf('>Y<'));
  assert.ok(out.indexOf('The end') < out.indexOf('<w:sectPr/>'));
  assert.deepEqual(tableText(makeTable(['Course', 'PO1'], [['C1', '2.00']])), [['Course', 'PO1'], ['C1', '2.00']]);
});

test('the map covers the template: every table matches, every anchor exists', async () => {
  const xml = await docXml(fs.readFileSync(TEMPLATE));
  assert.equal(findTables(xml).length, TEMPLATE_TABLE_COUNT);
  const { ok, problems } = checkTemplate(xml);
  assert.deepEqual(problems, []);
  assert.equal(ok.size, QAR_TABLES.length);
  for (const code of ['1.1.1', '1.3.2', '1.5', '2.1', '3.8.1', '4.1', '5.1', '6.2.6', '7.5', '8.1.2', '9.14']) assert.ok(ANCHOR[code] !== undefined, code);
  const changed = xml.replace('Name of the Program:', 'Programme name:');
  assert.match(checkTemplate(changed).problems[0], /Table 1 .*not match/);
});

test('a filled QAR: cover, evidence column, OBE tables and answers in place', async () => {
  const codes = ['PO1', 'PO2', 'PSO1'];
  const course = { _id: 'c', code: '24CSR504', name: 'Machine Learning', semesterNo: 5, category: 'Core', template: { children: [] }, cos: [{ co_no: 1, statement: 'Apply regression.' }],
    mapAvg: { PO1: 2.4, PO2: null, PSO1: 2 }, run: { co: { 1: 2.4 }, po: { PO1: { target: 2.4, attained: 2.2 }, PSO1: { target: 2, attained: 1.8 } } }, actions: [] };
  const { buffer, report } = await buildQar({
    template: fs.readFileSync(TEMPLATE),
    header: { program: 'B.Tech CSE', degree: 'Bachelor of Technology', semesterAy: 'Odd semester, AY 2026-27', from: '15 Jul 2026', to: '20 Nov 2026', preparedBy: ['A', 'B'], submissionDate: '27 Nov 2026' },
    items: {
      '1.1.1': { narrative: 'Our vision and mission are published.\nSecond paragraph.', statusText: 'Verified', evidence: [{ fileNo: 'P.1', title: 'V&M document' }], link: 'http://x/nba/1.1.1' },
      '9.4': { narrative: 'Placement training every semester.', statusText: 'Draft', evidence: [], link: '' }
    },
    obe: { tables: nbaTables([course], codes, 2), codes, courses: 1 }, codeOrder: ['1.1.1', '9.4']
  });
  assert.deepEqual(report.problems, []);
  assert.equal(report.answers, 2);
  const xml = await docXml(buffer);
  const tables = findTables(xml).map((s) => tableText(xml.slice(s.start, s.end)));
  assert.equal(tables[0][2][1], 'Odd semester, AY 2026-27');
  assert.equal(tables[0][4][1], '1) A\n2) B');
  assert.match(tables[1][1][2], /P\.1 · V&M document/);
  assert.equal(tables[1][2][2], 'As above');
  const pam = tables.find((t) => t[0][0] === 'Course code' && t[0].includes('PSO1'));
  assert.deepEqual(pam[1], ['24CSR504', 'Machine Learning', '2.40', '-', '2.00']);
  assert.ok(xml.indexOf("Department's response – 1.1.1") > 0);
  assert.ok(xml.indexOf('Other sub-criteria') < xml.indexOf("Department's response – 9.4"));   // 9.4 has no section in the template
  const rels = await (await JSZip.loadAsync(buffer)).file('word/_rels/document.xml.rels').async('string');
  assert.match(rels, /Target="http:\/\/x\/nba\/1\.1\.1" TargetMode="External"/);
});

test('the QAR task opens the semester QAR page', () => {
  assert.equal(linkFor({ code: 'T23' }, { term: 'EVEN' }, { label: '2026-27' }), '/qar/report?term=even&cay=2026-27');
  assert.equal(linkFor({ code: 'T01' }, { term: 'ODD' }, {}), '');
});
