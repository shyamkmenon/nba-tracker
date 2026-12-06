// R7: the QAR evaluation reflects the workspaces; optional workspace sections; submission without marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepare, departmentStatus, applyDepartment, matchRecordKeys, evaluate } from '../../shared/qarEval.js';
import { catalog } from '../src/services/nba/records.js';
import { submitProblems, cleanView } from '../src/services/nba/workspace.js';

const sheet = prepare(JSON.parse(fs.readFileSync(new URL('../../data/qar_evaluation.json', import.meta.url))).criteria);

test('every record of the evaluation sheet is found in the Document Tracker', () => {
  const total = sheet.flatMap((c) => c.items).filter((i) => !i.group).flatMap((i) => i.blocks).reduce((a, b) => a + b.records.length, 0);
  assert.equal(matchRecordKeys(sheet, catalog().sections).size, total);
});

test('undecided records take the department status; the evaluator\'s decisions stay', () => {
  const states = { '1.1.1:1.1': { status: 'available' }, '1.1.1:1.2': { status: 'not_available', reason: 'Awaiting HoD signature' }, '1.1.1:1.3': { status: 'available' } };
  const dept = departmentStatus(sheet, catalog().sections, states);
  assert.equal(dept.get('1.1.1|A|1').reason, 'Awaiting HoD signature');
  const st = applyDepartment({ 'c:1.1.1|A|2': false, 'r:1.1.1|A|2': 'Link broken' }, dept);
  assert.equal(st['c:1.1.1|A|0'], true);                                     // department: available
  assert.equal(st['c:1.1.1|A|1'], false);
  assert.equal(st['r:1.1.1|A|1'], 'As per department: Awaiting HoD signature');
  assert.equal(st['c:1.1.1|A|2'], false);                                    // the evaluator unticked it: kept
  assert.equal(st['r:1.1.1|A|2'], 'Link broken');
  const it = evaluate(sheet, st).criteria[0].items.find((x) => x.no === '1.1.1');
  assert.match(it.observation.join(' '), /As per department: Awaiting HoD signature/);
});

test('workspace sections hidden: no marks / data needed to submit', () => {
  const parts = [{ part: 'A' }, { part: 'B' }];
  const base = { parts, partMarks: [], computedParts: { B: null }, narrative: 'x '.repeat(40) };
  assert.ok(submitProblems(base).length >= 2);
  assert.deepEqual(submitProblems({ ...base, checkMarks: false, checkData: false }), []);
  assert.deepEqual(cleanView({ nba: 1, marks: 0 }), { nba: true, data: false, marks: false });
});
