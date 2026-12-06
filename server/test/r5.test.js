// R5: action taken report — rows from the evaluation, the verification flow, who acts, the Word file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { prepare, evaluate } from '../../shared/qarEval.js';
import { STAGES, nextStage, canActAt, rowsFromEvaluation, mergeRows, actionProblems, rowCounts } from '../src/services/nba/atr.js';
import { buildAtrDocx } from '../src/services/qar/atrDocx.js';

const sheet = prepare(JSON.parse(fs.readFileSync(new URL('../../data/qar_evaluation.json', import.meta.url))).criteria);
const u = (roles, dept = 'd1') => ({ roles, departmentRef: dept });

test('rows: only sub-criteria with auditor remarks; remarks are the observations', () => {
  const st = {};
  // tick every record, then leave one out in 1.1.1 and add a remark in 2.1
  for (const c of sheet) for (const it of c.items) if (!it.group) for (const b of it.blocks) b.records.forEach((_, j) => { st[`c:${b.id}|${j}`] = true; });
  delete st['c:1.1.1|A|3']; st['r:1.1.1|A|3'] = 'Photos not yet taken';
  st['o:2.1|A'] = 'Lesson plans need dates.';
  const rows = rowsFromEvaluation(evaluate(sheet, st));
  assert.deepEqual(rows.map((r) => r.key), ['1.1.1', '2.1']);
  assert.match(rows[0].remarks, /Photos of V&M .*\(Photos not yet taken\)/);
  assert.equal(rows[1].crit, 2);
});

test('the flow: coordinator → PC → HoD → IQAC → principal → closed, and who may act', () => {
  assert.deepEqual(STAGES.map(nextStage), ['pc', 'hod', 'iqac', 'principal', 'closed', 'closed']);
  const d = { deptId: 'd1' };
  assert.equal(canActAt(u(['faculty']), 'action', { ...d, isCoordinator: true }), true);
  assert.equal(canActAt(u(['hod']), 'action', { ...d, hasCoordinator: true }), false);        // the coordinator writes
  assert.equal(canActAt(u(['hod']), 'action', { ...d, hasCoordinator: false }), true);        // no coordinator: HoD / PC
  assert.equal(canActAt(u(['coordinator']), 'pc', d), true);
  assert.equal(canActAt(u(['coordinator'], 'd2'), 'pc', d), false);
  assert.equal(canActAt(u(['hod']), 'hod', d), true);
  assert.equal(canActAt(u(['iqac'], null), 'iqac', d), true);
  assert.equal(canActAt(u(['principal'], null), 'principal', d), true);
  assert.equal(canActAt(u(['principal'], null), 'iqac', d), false);
  assert.equal(canActAt(u(['superadmin'], null), 'closed', d), false);
});

test('actions need a few words and a deadline; changed remarks keep the action', () => {
  const rows = mergeRows([], [{ key: '1.1.1', crit: 1, title: 'V&M', remarks: 'x' }, { key: '1.2.1', crit: 1, title: 'C', remarks: 'y' }]);
  rows[0].action = 'Photos taken and displayed'; rows[0].deadline = new Date('2027-01-10');
  const p = actionProblems(rows);
  assert.deepEqual(p, ['1.2.1: write the action taken / planned (a few words).', '1.2.1: give a deadline.']);
  const merged = mergeRows(rows, [{ key: '1.1.1', crit: 1, title: 'V&M', remarks: 'x2' }]);
  assert.equal(merged.find((r) => r.key === '1.1.1').action, 'Photos taken and displayed');
  assert.equal(merged.find((r) => r.key === '1.1.1').remarks, 'x2');
  assert.equal(merged.find((r) => r.key === '1.2.1').dropped, true);
  assert.deepEqual(actionProblems(merged), []);
  assert.deepEqual(rowCounts(merged, new Date('2027-01-20')), { total: 1, withAction: 1, done: 0, overdue: 1 });
});

test('the ATR Word file follows the college format', async () => {
  const buf = await buildAtrDocx({
    institute: 'Sahrdaya College', deptName: 'Computer Science and Engineering', meta: { auditee: 'HoD CSE', date: '2026-12-06', ay: '2026-27 Odd' },
    rows: [{ key: '1.1.1', crit: 1, title: 'V&M', remarks: 'Not available: Photos', action: 'Photos displayed', deadline: '2027-01-10', responsible: 'Priya', done: true, doneAt: '2027-01-08', iqacRemark: 'Verified', principalResponse: 'Approved' }],
    critTitles: { 1: 'Outcome-Based Curriculum' }, sign: { prepared: { name: 'Dr. A', at: '2027-01-02' }, hod: { name: 'Dr. H', at: '2027-01-03' } }
  });
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  for (const t of ['ACTION TAKEN REPORT ON QAR AUDIT', 'Auditor Remarks', 'Remarks by IQAC', 'Principal Response', 'Photos displayed', 'Deadline: 10-01-2027', 'Completed on 08-01-2027', 'Approved by HOD: Dr. H, 03-01-2027', 'Department of Computer Science and Engineering']) assert.ok(xml.includes(t), t);
});
