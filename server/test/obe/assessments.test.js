// O6: assessments — questions, choice groups, column matching, required tools, and a full LMS file run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readLmsFile } from '../../src/services/obe/lmsReader.js';
import { DEFAULT_RULES } from '../../src/services/obe/attainment.js';
import {
  formRows, formAnswers, validateRows, buildItems, summaryOf, newAssessmentName, toolShortfalls, previewRows, guessMap, checkMap, regOf, templateCsv
} from '../../src/services/obe/assessments.js';

let n = 0; const newId = () => `new${++n}`;

test('building the question list keeps ids (and so marks) of edited questions', () => {
  const existing = [{ _id: 'q1', qno: '1', optionNo: '1', csvHeader: '1. (3.00) CO1', maxMarks: 3, group: null, cos: [1] }, { _id: 'q2', qno: '2', optionNo: '2', csvHeader: null, maxMarks: 3, group: null, cos: [2] }];
  const rows = formRows([
    { key: 'a', id: 'q1', qno: '1', cos: [1, 2], max: 4, include: true },
    { key: 'b', id: 'q2', qno: '2', cos: [2], max: 3, include: true, remove: true },
    { key: 'c', qno: '7a', cos: [3], max: 5, group: 'A', include: true },
    { key: 'd', qno: '8a', cos: [3], max: 5, group: 'A', include: true }
  ]);
  const answers = formAnswers({ A: 1 });
  assert.deepEqual(validateRows(rows, 3, answers), []);
  const b = buildItems(existing, rows, answers, newId);
  assert.deepEqual(b.items.map((i) => [String(i._id), i.qno, i.optionNo, i.maxMarks, i.group, i.cos, i.csvHeader]),
    [['q1', '1', '1', 4, null, [1, 2], '1. (3.00) CO1'], ['new1', '7a', '7', 5, 'A', [3], null], ['new2', '8a', '8', 5, 'A', [3], null]]);
  assert.deepEqual(b.groups, [{ label: 'A', answerCount: 1, division: null }]);
  assert.equal(b.maxTotal, 9);
  assert.deepEqual(b.colToItem, { a: 'q1', c: 'new1', d: 'new2' });
});

test('question checks', () => {
  const rows = formRows([{ qno: '1', cos: [], max: 0, include: true }, { qno: '1', cos: [9], max: 2, include: true }, { qno: '7', cos: [1], max: 2, group: 'B', include: true }]);
  assert.deepEqual(validateRows(rows, 4, formAnswers({})), [
    'Q1: choose at least one CO.', 'Q1: enter the maximum mark.', 'Question 1 appears twice.', 'Q1: CO9 does not exist in this course (it has 4 COs).',
    'Choice group B has only one question option (7). A choice group needs at least two, e.g. Q7 and Q8.'
  ]);
});

test('names of new assessments', () => {
  assert.equal(newAssessmentName('', { label: 'Assignments', multiple: true }, 1), 'Assignment 2');
  assert.equal(newAssessmentName('', { label: 'Internal exam 1' }, 0), 'Internal exam 1');
  assert.equal(newAssessmentName(' Quiz A ', { label: 'Quizzes', multiple: true }, 0), 'Quiz A');
});

test('required tools: set-up, one division, every division', () => {
  const template = { label: 'r', children: [{ label: 'Direct', children: [
    { key: 'ie1', label: 'Internal exam 1', input: 'items', min: 1 }, { key: 'asg', label: 'Assignments', input: 'items', multiple: true, min: 2 }, { key: 'u', label: 'Univ', input: 'university_grade' }] }] };
  const list = [
    { componentKey: 'ie1', items: [1], uploads: [{ division: 'A' }, { division: 'B' }] },
    { componentKey: 'asg', items: [1], uploads: [{ division: 'A' }] },
    { componentKey: 'asg', items: [], uploads: [] }
  ];
  assert.deepEqual(toolShortfalls(template, list, ['A', 'B'], null, true), ['Assignments: at least 2 needed with questions set up, found 1.']);
  assert.deepEqual(toolShortfalls(template, list, ['A', 'B'], 'A'), ['Assignments: at least 2 needed with marks of division A, found 1.']);
  assert.deepEqual(toolShortfalls(template, list, ['A', 'B'], null), ['Assignments: at least 2 needed with marks of every division, found 0.']);
});

test('the real LMS export: questions, choice groups suggested, matching, and CO values', () => {
  const p = readLmsFile(readFileSync(new URL('./fixtures/lms_sample_anon.xlsx', import.meta.url)), 'lms_sample_anon.xlsx');
  const rows = previewRows(p, 4);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.filter((r) => r.group).map((r) => `${r.qno}:${r.group}`), ['5:A', '6:A', '7:B', '8:B']);
  const answers = formAnswers({});
  assert.deepEqual(validateRows(rows, 4, answers), []);
  const b = buildItems([], rows, answers, newId);
  // a second division's file is matched to the same questions by number
  const map = guessMap(b.items, p);
  assert.equal(Object.values(map).filter(Boolean).length, 8);
  const { colToItem, errors } = checkMap(b.items, p, map);
  assert.deepEqual(errors, []);
  assert.equal(Object.keys(colToItem).length, 8);
  assert.deepEqual(checkMap(b.items, p, { [b.items[0]._id]: '4', [b.items[1]._id]: '4' }).errors, ['Two questions are matched to the same column. Each column can fill one question.']);
  // marks as stored: { itemId: mark } per student
  const marks = p.students.filter((s) => s.reg_no || s.name).map((s) => Object.fromEntries(Object.entries(b.colToItem).map(([col, id]) => [id, s.marks[col] ?? null])));
  const s = summaryOf(b.items, b.groups, marks, 4, DEFAULT_RULES);
  assert.equal(s.students, p.students.length);
  for (const v of Object.values(s.co)) assert.ok(v === null || (v >= 0 && v <= 3));
  // choice: no student keeps marks in both Q5 and Q6
  const q5 = b.items.find((i) => i.qno === '5')._id; const q6 = b.items.find((i) => i.qno === '6')._id;
  assert.equal(s.items[q5].attempted + s.items[q6].attempted <= p.students.length, true);
  assert.ok(regOf({ reg_no: '', name: 'Anu K' }) === 'NAME-ANU K' && regOf({ reg_no: ' sct21cs001 ', name: '' }) === 'SCT21CS001');
});

test('blank marks CSV', () => {
  const csv = templateCsv([{ qno: '1a', cos: [1], maxMarks: 2.5 }, { qno: 'iv', cos: [2, 3], maxMarks: 5 }], [{ regNo: 'R1', name: 'Anu K' }]);
  assert.equal(csv, '﻿"Register No","Student Name","Q1A (CO1) [2.5]","IV (CO2,CO3) [5]"\nR1,"Anu K",,\n');
});
