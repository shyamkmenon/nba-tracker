import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCriteriaSheet, parseTaskSheet, parseEvidenceSheet, parseCriterionLabel } from '../scripts/lib/parseMaster.js';

// Rows exported from NBA_Tier1_Master.xlsx (the Phase 0 master sheet)
const master = JSON.parse(readFileSync(new URL('./fixtures/master.json', import.meta.url), 'utf8'));

test('criterion label is read correctly', () => {
  assert.deepEqual(parseCriterionLabel('C8 Continuous Improvement (80)'), { code: 'C8', title: 'Continuous Improvement', maxMarks: 80 });
  assert.equal(parseCriterionLabel('rubbish'), null);
});

test('master sheet: 9 criteria, 1000 marks, no errors', () => {
  const r = parseCriteriaSheet(master['Criteria master']);
  assert.deepEqual(r.errors, []);
  assert.equal(r.total, 1000);
  assert.equal(r.criteria.filter((c) => c.level === 'criterion').length, 9);
  assert.equal(r.rubricItems.length, 171);
  const s22 = r.criteria.find((c) => c.code === '2.2');
  assert.equal(s22.maxMarks, 25);
  assert.equal(s22.parentCode, 'C2');
});

test('a wrong total is reported', () => {
  const rows = master['Criteria master'].map((r) => ({ ...r }));
  rows[0]['Part marks'] = 3; // 1.1.1 A was 1
  const r = parseCriteriaSheet(rows);
  assert.deepEqual(r.errors, ['1.1.1: parts add up to 7, but the maximum is 5']);
});

test('task templates are read with triggers and repeats', () => {
  const r = parseTaskSheet(master['Task templates']);
  assert.deepEqual(r.errors, []);
  assert.equal(r.templates.length, 31);
  const t = r.templates.find((x) => x.code === 'T01');
  assert.equal(t.trigger, 'SEM_START');
  assert.equal(t.offsetDays, -14);
  assert.deepEqual(t.reminderDays, [7, 2, 0]);
  assert.ok(r.templates.some((x) => x.repeat === 'WEEKLY'));
  assert.ok(r.templates.some((x) => x.trigger === 'EVENT'));
});

test('evidence files: 28 programme + 10 institute', () => {
  const f = parseEvidenceSheet(master['Evidence files']);
  assert.equal(f.filter((x) => x.level === 'PROGRAMME').length, 28);
  assert.equal(f.filter((x) => x.level === 'INSTITUTE').length, 10);
});
