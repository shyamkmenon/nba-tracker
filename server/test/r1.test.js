// R1: course numbers, frozen CO versions, year versions of PSOs / PEOs, year statements, SAR 1.2.2 / 1.2.3 from the
// structured course fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { versionFor, coLockOf, sameCos, pickVersion, statementProblems, fieldsFromOldLtpc } from '../src/services/obe/versionRules.js';
import { courseNumbers } from '../src/services/obe/offerings.js';
import { courseHours, componentsFromCourses } from '../src/services/nba/c1.js';
import { SPECS, runSpec } from '../src/services/nba/specs.js';

test('course numbers: L-T-P-R, credits, hours a week; old L-T-P-C text still read', () => {
  const a = courseNumbers({ L: '3', T: '1', P: '0', R: '', credits: '4', hoursPerWeek: '', ciaMarks: '40', eseMarks: '60' });
  assert.equal(a.error, undefined);
  assert.equal(a.value.ltpc, '3-1-0-0'); assert.equal(a.value.hoursPerWeek, 4); assert.equal(a.value.credits, 4); assert.equal(a.value.ciaMarks, 40);
  const b = courseNumbers({ ltpc: '2-0-2-3' });
  assert.equal(b.value.L, 2); assert.equal(b.value.P, 2); assert.equal(b.value.R, 0); assert.equal(b.value.credits, 3); assert.equal(b.value.hoursPerWeek, 4);
  assert.deepEqual(fieldsFromOldLtpc({ ltpc: '3-0-0-3' }), { L: 3, T: 0, P: 0, R: 0, credits: 3, hoursPerWeek: 3, ltpc: '3-0-0-0' });
  assert.equal(fieldsFromOldLtpc({ ltpc: '3-0-0-3', L: 3 }), null);
});

test('frozen COs: the version of a year is the latest from-year at or before it', () => {
  const vs = [{ fromYear: '2024-25', status: 'frozen', cos: [] }, { fromYear: '2027-28', status: 'open', cos: [] }];
  assert.equal(versionFor(vs, '2023-24'), null);
  assert.equal(versionFor(vs, '2026-27').fromYear, '2024-25');
  assert.equal(coLockOf(vs, '2026-27').locked, true);           // 2026-27 keeps the 2024-25 COs
  assert.equal(coLockOf(vs, '2027-28').locked, false);          // the PC opened a new version from 2027-28
  assert.equal(coLockOf(vs, '2023-24').locked, false);          // before any version
  const c = [{ coNo: 1, statement: 'Apply X ', bloom: 'Apply', kLevel: 'K3' }];
  assert.equal(sameCos(c, [{ coNo: 1, statement: 'Apply X', bloom: 'Apply', kLevel: 'K3' }]), true);
  assert.equal(sameCos(c, [{ coNo: 1, statement: 'Apply Y', bloom: 'Apply', kLevel: 'K3' }]), false);
});

test('PSO / PEO versions by year', () => {
  const docs = [{ fromYear: '', n: 'first' }, { fromYear: '2026-27', n: 'new' }];
  assert.equal(pickVersion(docs, '2025-26').n, 'first');
  assert.equal(pickVersion(docs, '2026-27').n, 'new');
  assert.equal(pickVersion(docs, '').n, 'new');               // no year = the latest
});

test('year statements: what stops verifying', () => {
  const ok = { instVision: 'v', instMission: 'm', deptVision: 'v', deptMission: 'm', peos: [{ code: 'PEO1', statement: 's' }], psos: [{ code: 'PSO1', statement: 's' }] };
  assert.deepEqual(statementProblems(ok), []);
  const bad = statementProblems({ ...ok, deptVision: ' ', psos: [{ code: 'PSO1', statement: 'a' }, { code: 'pso1', statement: '' }] });
  assert.ok(bad.includes('Department vision is empty.'));
  assert.ok(bad.some((p) => /appears twice/.test(p)));
  assert.ok(bad.some((p) => /statement is empty/.test(p)));
});

test('1.2.2 hours from L, T, P, R and credits; 1.2.3 filled from course types', () => {
  assert.deepEqual(courseHours({ L: 3, T: 0, P: 2, R: 1, credits: 4 }, 15), { L: 45, T: 0, P: 45, SL: 30, total: 120, C: 4 });
  assert.deepEqual(courseHours({ ltpc: '3-1-0-4' }, 14), { L: 42, T: 14, P: 0, SL: 64, total: 120, C: 4 });   // old course
  const courses = [
    { code: 'A', scheme: '2024', component: 'pc', credits: 4, L: 3, T: 1, P: 0, R: 0, hoursPerWeek: 4 },
    { code: 'B', scheme: '2024', component: 'pc', credits: 3, L: 2, T: 0, P: 2, R: 0, hoursPerWeek: null },
    { code: 'C', scheme: '2024', component: 'bs', credits: 3, L: 3, T: 0, P: 0, R: 0, hoursPerWeek: 3 },
    { code: 'D', scheme: '2024', component: '', credits: 2, L: 2, T: 0, P: 0, R: 0 },
    { code: 'E', scheme: '2019', component: 'pc', credits: 4, L: 4, T: 0, P: 0, R: 0 }
  ];
  const f = componentsFromCourses(courses, 15);
  assert.equal(f.scheme, '2024'); assert.equal(f.count, 3); assert.equal(f.untyped, 1);
  assert.deepEqual(f.values, { c_pc: 7, h_pc: 120, c_bs: 3, h_bs: 45 });
  const r = runSpec(SPECS['1.2.3'], '2026-27', { '1.2.2': { '2026-27': { weeks: 15 } } }, { courses });
  assert.equal(r.fill.section, 'cc');
  assert.equal(r.fill.values.c_pc, 7);
  assert.match(r.fill.note, /1 course\(s\) have no course type/);
});
