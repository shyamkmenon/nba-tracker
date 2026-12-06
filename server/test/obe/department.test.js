// O3: department rules (streams, courses, CSV imports, divisions, checklist), as in the PHP admin pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  phpInt, streamCode, courseCode, checkCourse, checkStream, parseCourseCsv, parseFacultyCsv, designationOf, tempPassword,
  postedDivisions, coordinatorFor, nextLetter, offeringFaculty, removedDivisions, syncChecklists, copiedDivisions, termOf
} from '../../src/services/obe/offerings.js';
import { csvRows as pairs } from '../../src/services/obe/sheetFiles.js';
const csvRows = (b) => pairs(b).map(([, c]) => c);
import { DIVISION_KEYS } from '../../src/services/obe/attainmentRun.js';

test('PHP (int) cast', () => {
  assert.equal(phpInt('3'), 3); assert.equal(phpInt(' 5a'), 5); assert.equal(phpInt('x'), 0); assert.equal(phpInt(''), 0); assert.equal(phpInt(7), 7);
});

test('codes are cleaned as in PHP', () => {
  assert.equal(streamCode('b tech-core!'), 'BTECH-CORE');
  assert.equal(courseCode('  24csr   504 '), '24CSR 504');
  assert.equal(termOf(5), 'odd'); assert.equal(termOf(6), 'even');
});

test('course and stream checks', () => {
  assert.equal(checkCourse({ code: '24CSR504', name: 'ML', category: 'x', semesterNo: '9' }).error, 'Code, name, category and a semester from 1 to 8 are needed.');
  assert.equal(checkCourse({ code: '', name: 'ML', category: 'x', semesterNo: 5 }).error !== undefined, true);
  assert.deepEqual(checkCourse({ code: '24csr504', name: ' Machine Learning ', category: 'c1', semesterNo: '5', ltpc: '3-1-0-4' }).value,
    { code: '24CSR504', name: 'Machine Learning', category: 'c1', semesterNo: 5, courseType: null, L: 3, T: 1, P: 0, R: 0, credits: 4, hoursPerWeek: 4, ciaMarks: null, eseMarks: null, ltpc: '3-1-0-0', stream: null, scheme: null });
  // the new fields: L-T-P-R, credits, hours a week (default L+T+P+R), CIA and ESE
  assert.deepEqual(checkCourse({ code: 'X', name: 'Y', category: 'c', semesterNo: 3, courseType: 't1', L: '2', T: '', P: '2', R: '1', credits: '4', ciaMarks: '40', eseMarks: '60' }).value,
    { code: 'X', name: 'Y', category: 'c', semesterNo: 3, courseType: 't1', L: 2, T: 0, P: 2, R: 1, credits: 4, hoursPerWeek: 5, ciaMarks: 40, eseMarks: 60, ltpc: '2-0-2-1', stream: null, scheme: null });
  assert.match(checkCourse({ code: 'X', name: 'Y', category: 'c', semesterNo: 3, credits: 'four' }).error, /Credits: use a number/);
  assert.equal(checkStream({ code: '!!', name: 'x' }).error, 'A short code and a name are needed.');
  assert.deepEqual(checkStream({ code: 'core', name: 'B.Tech core' }).value, { code: 'CORE', name: 'B.Tech core', description: '' });
});

test('course CSV import skips like courses.php', () => {
  const rows = csvRows(Buffer.from('﻿code,name,category_code,semester,ltpc,scheme,stream_code\n24csr504,Machine Learning,theory,5,3-1-0-4,2024 Scheme,core\nX1,Bad sem,THEORY,9\nX2,No stream,THEORY,3,,,MINOR\nX3,No cat,NOPE,3\n\nX4,Fine,LAB,4'));
  const { rows: ok, skipped } = parseCourseCsv(rows, { catByCode: { THEORY: 't', LAB: 'l' }, streamByCode: { CORE: 's' } });
  assert.deepEqual(ok.map((r) => [r.code, r.category, r.semesterNo, r.schemeName, r.stream]), [['24CSR504', 't', 5, '2024 Scheme', 's'], ['X4', 'l', 4, '', null]]);
  assert.deepEqual(skipped, ['line 3', 'line 4 (no stream MINOR)', 'line 5', 'line 6']);
  assert.deepEqual([ok[0].L, ok[0].credits, ok[0].ltpc], [3, 4, '3-1-0-0']);
});

test('course CSV import, the new layout with course type, L-T-P-R, credits, hours, CIA and ESE', () => {
  const rows = csvRows(Buffer.from('code,name,category_code,semester,type_code,L,T,P,R,credits,hours_per_week,cia,ese,scheme,stream_code\n24CSR504,Machine Learning,THEORY,5,PCC-PBL,3,0,0,2,4,5,40,60,2024,CORE\nX1,Bad type,THEORY,5,ZZZ,3,0,0,0,3,,,,,\nX2,Bad number,THEORY,5,PCC-PBL,x,0,0,0,3,,,,,'));
  const { rows: ok, skipped } = parseCourseCsv(rows, { catByCode: { THEORY: 't' }, streamByCode: { CORE: 's' }, typeByCode: { 'PCC-PBL': 'pbl' } });
  assert.deepEqual(ok.map((r) => [r.code, r.courseType, r.L, r.R, r.credits, r.hoursPerWeek, r.ciaMarks, r.eseMarks, r.ltpc, r.schemeName, r.stream]), [['24CSR504', 'pbl', 3, 2, 4, 5, 40, 60, '3-0-0-2', '2024', 's']]);
  assert.deepEqual(skipped, ['line 3 (no course type ZZZ)', 'line 4 (L (lecture): use a number (0 or more).)']);
});

test('faculty CSV import', () => {
  const rows = csvRows(Buffer.from('name,email,designation\nDr. Anu,ANU@x.edu,Asst. Prof.\n,b@x.edu,\nBen,not-an-email,\nCara,c@x.edu,Associate Professor\nCara again,C@x.edu,'));
  const { rows: ok, skipped } = parseFacultyCsv(rows);
  assert.deepEqual(ok.map((r) => [r.name, r.email, r.designation]), [['Dr. Anu', 'anu@x.edu', 'Assistant Professor'], ['Cara', 'c@x.edu', 'Associate Professor']]);
  assert.deepEqual(skipped, ['line 3 (no name or a wrong email)', 'line 4 (no name or a wrong email)', 'c@x.edu (twice in the file)']);
  assert.equal(designationOf('Prof & HoD'), 'Professor');
  assert.equal(designationOf('Lab instructor'), 'Other');
  assert.equal(designationOf('professor of practice'), 'Professor of Practice');
});

test('temporary passwords are 10 easy-to-read characters', () => {
  for (let i = 0; i < 50; i++) assert.match(tempPassword(), /^[A-HJ-NP-Za-km-z2-9]{10}$/);
});

test('posted divisions: blank rows left out, letters cleaned, sorted, last one wins', () => {
  const d = postedDivisions([{ letter: 'b', faculty: 'u2' }, { letter: ' a ', faculty: 'u1' }, { letter: 'C', faculty: '' }, { letter: '', faculty: 'u3' }, { letter: 'B', faculty: 'u4' }]);
  assert.deepEqual(d, [{ letter: 'A', faculty: 'u1' }, { letter: 'B', faculty: 'u4' }]);
  assert.equal(coordinatorFor(d, null), 'u1');
  assert.equal(coordinatorFor(d, 'u9'), 'u9');
  assert.equal(nextLetter(['A', 'b', 'D']), 'C');
  assert.deepEqual(offeringFaculty([{ letter: 'A', faculty: 'u1' }, { letter: 'B', faculty: 'u1' }, { letter: 'C', faculty: null }], 'u9'),
    [{ user: 'u1', role: 'member' }, { user: 'u9', role: 'coordinator' }]);
  assert.deepEqual(removedDivisions([{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }], [{ letter: 'B' }]), ['A', 'C']);
});

test('checklist: rows for every activity and division; course row = combined status', () => {
  const keys = ['course_info', 'cos', ...DIVISION_KEYS, 'attainment'];
  let c = syncChecklists({}, keys, ['A', 'B'], 'me');
  assert.equal(c.checklist.length, keys.length);
  assert.equal(c.divisionChecklist.length, 2 * DIVISION_KEYS.length);
  assert.ok(c.checklist.every((r) => r.status === 'not_started'));
  // B's marks approved, A's submitted -> course row "submitted"; then remove A -> "approved"
  c.divisionChecklist.find((r) => r.division === 'A' && r.akey === 'marks').status = 'submitted';
  c.divisionChecklist.find((r) => r.division === 'B' && r.akey === 'marks').status = 'approved';
  c = syncChecklists(c, keys, ['A', 'B'], 'me');
  assert.equal(c.checklist.find((r) => r.akey === 'marks').status, 'submitted');
  c = syncChecklists(c, keys, ['B'], 'me');
  assert.equal(c.checklist.find((r) => r.akey === 'marks').status, 'approved');
  assert.ok(c.divisionChecklist.every((r) => r.division === 'B'));
  // a new division C starts not_started, which pulls the course row back to in_progress
  c = syncChecklists(c, keys, ['B', 'C'], 'me');
  assert.equal(c.checklist.find((r) => r.akey === 'marks').status, 'in_progress');
  assert.equal(c.checklist.find((r) => r.akey === 'cos').status, 'not_started');
});

test('copy: faculty kept only when asked and still active', () => {
  const old = [{ letter: 'A', faculty: 'u1' }, { letter: 'B', faculty: 'u2' }];
  assert.deepEqual(copiedDivisions(old, true, (id) => id === 'u1'), [{ letter: 'A', faculty: 'u1' }, { letter: 'B', faculty: null }]);
  assert.deepEqual(copiedDivisions(old, false, () => true), [{ letter: 'A', faculty: null }, { letter: 'B', faculty: null }]);
  assert.deepEqual(copiedDivisions([], true, () => true), [{ letter: 'A', faculty: null }]);
});
