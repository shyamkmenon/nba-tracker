// N4: Criterion 5 formulas (NBA Tier-I manual 2026 examples) and the faculty semester report rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECS, runSpec } from '../src/services/nba/specs.js';
import { sfrMarks, cadreMarks, required, profileCounts, facultyTable } from '../src/services/nba/c5.js';
import { CATEGORIES, categoryOf, cleanActivity, activityTitle, reportAction } from '../src/services/faculty/categories.js';

// The manual's 5.1 example (CAY 2023-24): S = 2,357 / 2,345 / 2,307, F = 120 / 124 / 125
const C5 = {
  '2023-24': { B: 1964, C: 0, D: 0, AS: 393, DF: 95, AFal: 25, X: 30, Y: 80, AF1: 10, AF2: 20, AF3: 70, AFd: 95, A: 1, Bx: 2, Cx: 1, Dx: 1, Ex: 90 },
  '2022-23': { B: 1954, C: 0, D: 0, AS: 391, DF: 99, AFal: 25, X: 28, Y: 82, AF1: 9, AF2: 21, AF3: 72, AFd: 99, A: 0, Bx: 3, Cx: 2, Dx: 0, Ex: 94 },
  '2021-22': { B: 1919, C: 0, D: 0, AS: 388, DF: 100, AFal: 25, X: 25, Y: 85, AF1: 9, AF2: 20, AF3: 74, AFd: 100, A: 2, Bx: 10, Cx: 2, Dx: 1, Ex: 85 }
};

test('5.1 SFR: 19.64, 18.91, 18.46, average 19.00 → 21 marks', () => {
  const r = runSpec(SPECS['5.1'], '2023-24', { C5 });
  const s = r.rows.find((x) => x.label.startsWith('SFR')).values;
  assert.deepEqual([s.CAY, s.CAYm1, s.CAYm2], [19.64, 18.91, 18.46]);
  assert.equal(r.parts['-'], 21);
  assert.deepEqual([sfrMarks(14.9), sfrMarks(15), sfrMarks(18.99), sfrMarks(25), sfrMarks(25.1)], [30, 27, 24, 15, 0]);
});

test('5.2 FQI = 2.5 × (10X + 4Y) ÷ RF, RF = S ÷ 20 as a whole number', () => {
  assert.equal(required(2357), 117);
  const r = runSpec(SPECS['5.2'], '2023-24', { C5 });
  const f = r.rows.find((x) => x.label.startsWith('FQI')).values;
  assert.equal(f.CAY, 13.25);                         // 2.5 × (300 + 320) ÷ 117
  assert.ok(r.parts['-'] > 0 && r.parts['-'] <= 25);
  const none = runSpec(SPECS['5.2'], '2023-24', { C5: { '2023-24': { X: 1, Y: 1 } } });
  assert.match(none.steps[0], /in 5\.1 first/);
});

test('5.3 cadre: the manual\'s cases 1 and 2 give 25 (case 2 is 32, limited to 25); no Professors and Associates → 0', () => {
  assert.equal(cadreMarks({ AF1: 1, RF1: 1, AF2: 2, RF2: 2, AF3: 6, RF3: 6 }), 25);
  assert.equal(cadreMarks({ AF1: 1, RF1: 1, AF2: 4, RF2: 2, AF3: 8, RF3: 9 }), 25);
  assert.equal(cadreMarks({ AF1: 0, RF1: 1, AF2: 0, RF2: 2, AF3: 9, RF3: 9 }), 0);
  const r = runSpec(SPECS['5.3'], '2023-24', { C5 });
  assert.ok(r.parts['-'] > 0);
});

test('5.5 retention: the manual example gives FR 9.36 and 9.87 (RF = 98 and 97)', () => {
  const r = runSpec(SPECS['5.5'], '2023-24', { C5 });
  const fr = r.rows.find((x) => x.label.startsWith('FR')).values;
  assert.equal(fr.CAY, 9.36); assert.equal(fr.CAYm1, 9.87);
  assert.equal(r.rows[0].values.CAY, 98);
  assert.ok(r.parts['-'] <= 10);
});

test('5.4: part A for any visiting faculty, part B 3 marks for each year with 50 hours or more', () => {
  const d = { 5.4: { '2022-23': { people: [{ name: 'Dr X', hours: '30' }, { name: 'Mr Y', hours: '25' }] }, '2021-22': { people: [{ name: 'Z', hours: '20' }] }, '2020-21': { people: [{ name: 'W', hours: '60' }] } } };
  const r = runSpec(SPECS['5.4'], '2023-24', d);
  assert.deepEqual(r.parts, { A: 1, B: 6 });
  assert.equal(r.qar[53].table.rows.at(-1)[4], '20');     // CAYm2 2021-22 → shown with its total
  assert.deepEqual(runSpec(SPECS['5.4'], '2023-24', {}).parts, { A: null, B: null });
});

test('counting the CAY from the faculty profiles', () => {
  const asOf = new Date('2027-05-31');
  const u = (name, designation, deg, joined, extra = {}) => ({ name, designation, joiningDate: new Date(joined), nbaProfile: { highestDegree: deg, ...extra } });
  const c = profileCounts([u('A', 'Professor', 'Ph.D.', '2010-06-01'), u('B', 'Associate Professor', 'Ph.D.', '2024-01-02'), u('C', 'Assistant Professor', 'M.Tech / M.E.', '2026-08-01'),
    u('D', 'Assistant Professor', 'M.Tech / M.E.', '2020-01-01', { leftOn: new Date('2026-12-01') }), u('E', 'Assistant Professor', 'M.Tech / M.E.', '2025-07-01', { firstYearOnly: true })], asOf);
  assert.deepEqual([c.DF, c.X, c.Y, c.AF1, c.AF2, c.AF3, c.FF], [4, 2, 2, 1, 1, 2, 1]);
  assert.deepEqual([c.A, c.Bx, c.Cx, c.Dx, c.Ex], [1, 1, 0, 1, 1]);
  const t = facultyTable([u('A', 'Professor', 'Ph.D.', '2010-06-01', { leftOn: new Date('2026-01-01') })], asOf);
  assert.equal(t.head.length, 16);
  assert.deepEqual([t.rows[0][14], t.rows[0][15]], ['N', '01 Jan 2026']);
});

test('semester report activities: fields are checked, every category feeds a criterion', () => {
  const fdp = categoryOf('fdp');
  assert.equal(fdp.code, '6.1.2.2');
  const bad = cleanActivity(fdp, { program: 'AI FDP', from: '12/07/2026', days: 'five' });
  assert.ok(bad.errors.some((e) => /From: use a date/.test(e)));
  assert.ok(bad.errors.some((e) => /Number of days: use a number/.test(e)));
  assert.ok(bad.errors.some((e) => /Organised by is needed/.test(e)));
  const ok = cleanActivity(fdp, { program: 'AI FDP', from: '2026-07-12', days: '5', organiser: 'NIT Calicut', own: 'No', mode: 'Online' });
  assert.deepEqual(ok.errors, []);
  assert.equal(activityTitle(fdp, ok.data), 'AI FDP (NIT Calicut)');
  for (const c of CATEGORIES.filter((x) => x.key !== 'other')) assert.match(c.code, /^[56]\./);
});

test('semester report: submit needs an activity; "nothing to report" needs the tick; reviewers verify or return', () => {
  assert.match(reportAction('open', 'submit', { activities: 0 }).error, /at least one activity/);
  assert.equal(reportAction('open', 'submit', { activities: 2 }).status, 'submitted');
  assert.match(reportAction('open', 'nothing', { activities: 0, confirm: false }).error, /Tick the box/);
  assert.equal(reportAction('open', 'nothing', { activities: 0, confirm: true }).status, 'nothing');
  assert.match(reportAction('open', 'nothing', { activities: 1, confirm: true }).error, /Submit them instead/);
  assert.match(reportAction('submitted', 'add').error, /submitted/);
  assert.equal(reportAction('nothing', 'verify').status, 'verified');
  assert.match(reportAction('verified', 'return', { remark: 'fix' }).error, /remark/);
  assert.equal(reportAction('submitted', 'return', { remark: 'attach the FDP certificate' }).status, 'returned');
  assert.equal(reportAction('returned', 'add').status, 'returned');
});

test('profile counts for a past year: joining, leaving, a later Ph.D. and a later promotion', () => {
  const asOf = new Date('2026-05-31');
  const users = [
    { name: 'A', designation: 'Associate Professor', joiningDate: '2024-01-15', nbaProfile: { highestDegree: 'Ph.D.', phdOn: '2026-09-11', designatedOn: '2026-10-01', designationAtJoining: 'Assistant Professor' } },
    { name: 'B', designation: 'Professor', joiningDate: '2015-06-01', nbaProfile: { highestDegree: 'Ph.D.', phdOn: '2012-03-01' } },
    { name: 'C', designation: 'Assistant Professor', joiningDate: '2026-07-01', nbaProfile: { highestDegree: 'M.Tech / M.E.' } },          // joined after
    { name: 'D', designation: 'Assistant Professor', joiningDate: '2020-07-01', isActive: false, nbaProfile: { highestDegree: 'M.Tech / M.E.', leftOn: '2026-08-31' } }   // left after
  ];
  const c = profileCounts(users, asOf);
  assert.equal(c.DF, 3);                                   // A, B, D
  assert.deepEqual([c.X, c.Y], [1, 2]);                    // A's Ph.D. came later: counted as M.Tech in 2025-26
  assert.deepEqual([c.AF1, c.AF2, c.AF3], [1, 0, 2]);      // A was an Assistant Professor then
});
