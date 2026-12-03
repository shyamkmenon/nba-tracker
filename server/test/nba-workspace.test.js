// N1: CAY years, data-form engine, expected marks, workspace rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shift, yearsBack, pickCay, yearOfDate, startOf } from '../src/services/nba/years.js';
import { cleanSection, runSpec, expectedMarks, yearCols, OBE_LINKS } from '../src/services/nba/specs.js';
import { nextStatus, submitProblems, isEditor, canEdit } from '../src/services/nba/workspace.js';

test('CAY years count back from any selected year', () => {
  assert.equal(shift('2026-27', -1), '2025-26');
  assert.equal(shift('2099-00', 1), '2100-01');
  assert.deepEqual(yearsBack('2026-27', 3), [{ rel: 'CAY', label: '2026-27' }, { rel: 'CAYm1', label: '2025-26' }, { rel: 'CAYm2', label: '2024-25' }]);
  assert.equal(yearsBack('2027-28', 4)[3].label, '2024-25');
  assert.equal(startOf('2026-2027'), 2026);
  assert.equal(pickCay('2026-2027'), '2026-27');
});

test('the CAY defaults to the current academic year, else today\'s year (June to May)', () => {
  assert.equal(pickCay('', [{ label: '2025-26', isCurrent: false }, { label: '2026-27', isCurrent: true }]), '2026-27');
  assert.equal(yearOfDate(new Date(2026, 5, 1)), '2026-27');   // 1 June 2026
  assert.equal(yearOfDate(new Date(2027, 4, 31)), '2026-27');  // 31 May 2027
});

const SPEC = {
  sections: [{ key: 'adm', title: 'Admissions', store: 'T', years: ['CAY', 'CAYm1', 'CAYm2'], fields: [{ key: 'N', label: 'Sanctioned intake', type: 'int', min: 0 }, { key: 'A', label: 'Admitted', type: 'int', min: 0 }] }],
  compute(v) {
    const r = (y) => (v.adm[y].N ? (v.adm[y].A / v.adm[y].N) * 100 : null);
    const xs = ['CAY', 'CAYm1', 'CAYm2'].map(r).filter((x) => x !== null);
    const a = xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
    return { rows: [{ label: 'Ratio', values: { CAY: r('CAY') }, unit: '%' }], parts: { '-': a >= 90 ? 20 : 10 }, steps: [`Average ${a}`] };
  }
};

test('a data form checks the numbers typed', () => {
  const sec = SPEC.sections[0];
  const { values, errors } = cleanSection(sec, { N: '120', A: 'abc' });
  assert.equal(values.N, 120);
  assert.match(errors[0], /Admitted.*not a number/);
  assert.match(cleanSection(sec, { N: '-3' }).errors[0], /less than 0/);
  assert.match(cleanSection(sec, { N: '2.5' }).errors[0], /whole number/);
  assert.equal(cleanSection(sec, { N: '' }).values.N, null);
  assert.deepEqual(Object.keys(cleanSection(sec, { N: '5' }).values), ['N']);     // only what was sent is saved
});

test('a list form keeps filled rows and checks the choices', () => {
  const sec = { key: 'p', title: 'P', store: 'P', years: ['CAY'], list: { key: 'rows', columns: [{ key: 'name', label: 'Name' }, { key: 'level', label: 'Level', options: ['State', 'National'] }] } };
  const r = cleanSection(sec, { rows: [{ name: 'Hackathon', level: 'National' }, { name: '', level: '' }, { name: 'Expo', level: 'Galactic' }] });
  assert.equal(r.values.rows.length, 2);
  assert.match(r.errors[0], /Galactic/);
});

test('the formula reads the stored years relative to the CAY', () => {
  const data = { T: { '2026-27': { N: 120, A: 120 }, '2025-26': { N: 120, A: 108 }, '2024-25': { N: 120, A: 114 } } };
  const r = runSpec(SPEC, '2026-27', data);
  assert.equal(r.parts['-'], 20);          // (100 + 90 + 95) / 3 = 95 ≥ 90
  assert.equal(r.rows[0].values.CAY, 100);
  const next = runSpec(SPEC, '2027-28', data);   // 2027-28 not entered: its ratio is missing, 2026-27 is now CAYm1
  assert.equal(next.sections[0].years[1].label, '2026-27');
  assert.equal(next.rows[0].values.CAY, null);
  const broken = runSpec({ ...SPEC, compute() { throw new Error('x'); } }, '2026-27', data);
  assert.match(broken.error, /could not be worked out/);
});

test('LYG columns are the batches admitted four, five and six years before the CAY', () => {
  assert.deepEqual(yearCols('2023-24', ['LYG', 'LYGm1', 'LYGm2']).map((y) => y.label), ['2019-20', '2018-19', '2017-18']);
  assert.equal(yearCols('2023-24', ['LYG'])[0].note, 'batch admitted 2019-20');
});

test('expected marks: formula parts win, self-assessed marks are capped at the part maximum', () => {
  const parts = [{ part: 'A', marks: 7 }, { part: 'B', marks: 3 }];
  const e = expectedMarks(parts, [{ part: 'A', marks: 9 }, { part: 'B', marks: 2 }], {});
  assert.equal(e.total, 9);                // 7 (capped) + 2
  assert.equal(e.complete, true);
  const f = expectedMarks(parts, [{ part: 'B', marks: null }], { A: 5 });
  assert.deepEqual(f.parts.map((p) => p.source), ['formula', null]);
  assert.equal(f.total, 5);
  assert.equal(f.complete, false);
});

test('workspace status: save, submit, verify, return with a remark', () => {
  assert.equal(nextStatus('not_started', 'save').status, 'draft');
  assert.equal(nextStatus('returned', 'save').status, 'returned');
  assert.equal(nextStatus('draft', 'submit').status, 'submitted');
  assert.match(nextStatus('submitted', 'save').error, /locked/);
  assert.equal(nextStatus('submitted', 'verify').status, 'verified');
  assert.match(nextStatus('draft', 'verify').error, /Only a submitted/);
  assert.match(nextStatus('verified', 'return', { remark: 'fix' }).error, /remark/);
  assert.equal(nextStatus('verified', 'return', { remark: 'add the 2024-25 numbers' }).status, 'returned');
});

test('a submission needs marks for every part not worked out by a formula, and a written answer', () => {
  const parts = [{ part: 'A', marks: 7 }, { part: 'B', marks: 3 }];
  const p = submitProblems({ parts, partMarks: [{ part: 'B', marks: 2 }], computedParts: {}, narrative: 'too short' });
  assert.equal(p.length, 2);
  assert.match(p[0], /part A/);
  const ok = submitProblems({ parts, partMarks: [{ part: 'B', marks: 2 }], computedParts: { A: 7 }, narrative: 'word '.repeat(25) });
  assert.deepEqual(ok, []);
});

test('who fills a workspace: its owner; with no owner, the reviewers; nobody while it is locked', () => {
  assert.equal(isEditor({ owner: 'u1' }, 'u1', false), true);
  assert.equal(isEditor({ owner: 'u1' }, 'u2', true), false);
  assert.equal(isEditor({ owner: null }, 'u2', true), true);
  assert.equal(isEditor(null, 'u2', false), false);
  assert.equal(canEdit({ owner: 'u1', status: 'submitted' }, 'u1', false), false);
  assert.equal(canEdit({ owner: 'u1', status: 'returned' }, 'u1', false), true);
});

test('the OBE-filled sub-criteria are linked to their tables', () => {
  assert.deepEqual(Object.keys(OBE_LINKS).sort(), ['1.3.2', '1.4.1', '1.4.2', '3.7.1', '3.7.2', '3.8.1', '8.1.1', '8.1.2']);
});
