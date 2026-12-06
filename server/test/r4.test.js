// R4: QAR evaluation sheet — calculation (shared/qarEval.js), proposals from the Document status, the Word report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { prepare, evaluate, cleanState, finaliseProblems, proposeFromRecords, gradeOf, r05 } from '../../shared/qarEval.js';
import { catalog } from '../src/services/nba/records.js';
import { buildEvaluationDocx } from '../src/services/qar/evalDocx.js';

const raw = JSON.parse(fs.readFileSync(new URL('../../data/qar_evaluation.json', import.meta.url))).criteria;
const sheet = prepare(raw);
const item = (no) => sheet.flatMap((c) => c.items).find((i) => i.no === no);

test('the sheet: 9 criteria, 900 marks (programme level), part marks add up to each sub-criterion', () => {
  assert.equal(sheet.length, 9);
  assert.equal(sheet.reduce((a, c) => a + c.max, 0), 900);
  for (const c of sheet) {
    const subs = c.items.filter((i) => !i.group);
    for (const it of subs) assert.equal(it.parts.reduce((a, p) => a + p.marks, 0), it.max, it.no);
  }
});

test('document-based marks: in proportion to the records ticked, rounded to 0.5; typed marks win', () => {
  // 1.1.1 A has 6 records (1 mark), B has 4 (2 marks), C has 3 (2 marks)
  const st = { 'c:1.1.1|A|0': true, 'c:1.1.1|A|1': true, 'c:1.1.1|A|2': true, 'c:1.1.1|B|0': true, 'c:1.1.1|C|0': true, 'c:1.1.1|C|1': true, 'c:1.1.1|C|2': true };
  const r = evaluate(sheet, st);
  const it = r.criteria[0].items.find((i) => i.no === '1.1.1');
  assert.deepEqual(it.parts.map((p) => p.val), [0.5, 0.5, 2]);   // 1×3/6 = 0.5; 2×1/4 = 0.5; 2×3/3 = 2
  assert.equal(it.tot, 3);
  assert.match(it.observation[0], /^A\. Not available: Institute|^A\. Not available: Photos/);
  const typed = evaluate(sheet, { ...st, 'v:1.1.1|B': 1.5 });
  assert.equal(typed.criteria[0].items.find((i) => i.no === '1.1.1').tot, 4);
  assert.equal(r05(2 * 2 / 3), 1.5);
});

test('formula parts wait for typed marks; group totals; grades', () => {
  const r = evaluate(sheet, {});
  assert.ok(r.todo > 0);
  const e = r.criteria[3].items.find((i) => !i.group && i.kind === 'e');
  assert.equal(e.parts[0].val, null);
  assert.equal(gradeOf(75), 'Y'); assert.equal(gradeOf(74.9), 'C'); assert.equal(gradeOf(40), 'W'); assert.equal(gradeOf(39.9), 'D');
  const st = { 'v:1.1.2|A': 5, 'v:1.1.1|A': 1, 'g:1': 'C' };
  const c1 = evaluate(sheet, st).criteria[0];
  assert.equal(c1.items.find((i) => i.group && i.no === '1.1').tot, 6);
  assert.equal(c1.grade, 'C'); assert.equal(c1.autoGrade, 'D');
});

test('saved state is cleaned; finalising needs marks, reasons, date and auditor', () => {
  const st = cleanState(sheet, { 'c:1.1.1|A|0': 1, 'v:1.1.2|A': 9, 'x:y': 1, 'g:1': 'Q', 'm:date': '2026-12-06', 'r:1.1.1|A|1': '  ' });
  assert.deepEqual(st, { 'c:1.1.1|A|0': true, 'v:1.1.2|A': 5, 'm:date': '2026-12-06' });
  const p = finaliseProblems(evaluate(sheet, st), st);
  assert.ok(p.some((x) => /still to enter/.test(x))); assert.ok(p.some((x) => /without a reason/.test(x))); assert.ok(p.some((x) => /auditor 1/.test(x)));
});

test('ticks proposed from the Document status match records by name', () => {
  const states = { '1.1.1:1.1': { status: 'available' }, '1.1.1:1.2': { status: 'not_available', reason: 'Awaiting HoD signature' } };
  const r = proposeFromRecords(sheet, catalog().sections, states);
  assert.equal(r.matched, 2);
  assert.equal(r.set['c:1.1.1|A|0'], true);
  assert.equal(r.set['r:1.1.1|A|1'], 'As per department: Awaiting HoD signature');
  // most records of the sheet are found in the Document Tracker
  const all = {}; for (const k of catalog().byKey.keys()) all[k] = { status: 'available' };
  const x = proposeFromRecords(sheet, catalog().sections, all);
  assert.ok(x.matched / x.total > 0.8, `${x.matched}/${x.total}`);
});

test('the Word report opens as a .docx with every criterion', async () => {
  const st = { 'm:date': '2026-12-06', 'm:aud1': 'Dr. A', 'c:1.1.1|A|0': true, 'o:1.1.1|A': 'Display boards seen in labs.' };
  const buf = await buildEvaluationDocx({ result: evaluate(sheet, st), state: st, institute: 'Sahrdaya College', kindLabel: 'Department evaluation' });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  for (let i = 1; i <= 9; i++) assert.ok(xml.includes(`Criterion ${i}:`), `criterion ${i}`);
  assert.ok(xml.includes('Display boards seen in labs.'));
  assert.ok(xml.includes('06-12-2026'));
  assert.ok(xml.includes('w:orient="landscape"'));
});
