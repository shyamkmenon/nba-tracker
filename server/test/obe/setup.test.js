// O2: calculation-rule checks, outcome checks, competency / PI editing, the department outcome tree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRules } from '../../src/services/obe/rules.js';
import { checkOutcome, applyCompetencyEdits, outcomeTree, poWkMap, piTotal } from '../../src/services/obe/outcomes.js';
import { canManageDepartment } from '../../src/utils/roles.js';

const goodForm = {
  target_pct: '65', levels: ['70', '60', '50'], survey_min: '3', grade_other: '40', map_levels: ['10', '33', '67'],
  ignore_low_mapping: true, grades: [{ grade: 'o', mark: '96.25' }, { grade: 'A+', mark: '86.25' }, { grade: '', mark: '5' }, { grade: 'X', mark: '' }]
};

test('rules: a good form is saved, grades upper-cased, empty rows dropped', () => {
  const { rules, errors } = validateRules(goodForm);
  assert.deepEqual(errors, []);
  assert.deepEqual(rules.grade_marks, { O: 96.25, 'A+': 86.25 });
  assert.deepEqual(rules.levels, [70, 60, 50]);
  assert.equal(rules.ignore_low_mapping, true);
});

test('rules: every PHP check is applied', () => {
  const bad = { ...goodForm, target_pct: '0', levels: ['60', '60', '50'], survey_min: '6', map_levels: ['10', '5', '67'], grades: [] };
  const { errors } = validateRules(bad);
  assert.deepEqual(errors, [
    'Target % must be between 1 and 100.',
    'Level limits must go down: level 3 > level 2 > level 1.',
    'Survey cut-off must be 1 to 5.',
    'Enter at least one grade.',
    'Mapping limits must go up: blank-limit < value-1 limit < value-2 limit < 100.'
  ]);
});

test('outcomes: code, type and duplicates are checked', () => {
  const existing = [{ _id: 'a', code: 'PSO1' }];
  assert.equal(checkOutcome({ code: 'pso2', statement: 'Design systems' }, 'PSO', existing).value.code, 'PSO2');
  assert.match(checkOutcome({ code: 'PSO1', statement: 'x' }, 'PSO', existing).error, /already exists/);
  assert.equal(checkOutcome({ code: 'PSO1', statement: 'x' }, 'PSO', existing, 'a').error, undefined); // editing itself
  assert.match(checkOutcome({ code: 'PO3', statement: 'x' }, 'PSO', existing).error, /required/);
  assert.match(checkOutcome({ code: 'PSO3', statement: '  ' }, 'PSO', existing).error, /required/);
  assert.deepEqual(checkOutcome({ code: 'PO2', statement: 'x', wks: ['WK1', 'WK1', 'WK3'] }, 'PO', []).value.wks, ['WK1', 'WK3']);
  assert.deepEqual(checkOutcome({ code: 'PSO2', statement: 'x', wks: ['WK1'] }, 'PSO', []).value.wks, []);
});

const comps = () => [
  { _id: 'c1', code: '1.1', statement: 'Old comp', pis: [{ _id: 'p1', code: '1.1.1', statement: 'Old PI 1' }, { _id: 'p2', code: '1.1.2', statement: 'Old PI 2' }] },
  { _id: 'c2', code: '1.2', statement: 'Second', pis: [{ _id: 'p3', code: '1.2.1', statement: 'Used PI' }] }
];

test('competencies: change, add, and delete what nobody has used', () => {
  const { competencies, blocked } = applyCompetencyEdits(comps(), [
    { _id: 'c1', code: '1.1', statement: 'New comp text', pis: [{ _id: 'p1', code: '1.1.1', statement: 'New PI 1' }, { _id: 'p2', delete: true }, { code: '1.1.3', statement: 'Added PI' }, { code: '1.1.4', statement: '  ' }] },
    { code: '1.3', statement: 'New competency', pis: [{ code: '1.3.1', statement: 'Its PI' }] }
  ]);
  assert.deepEqual(blocked, []);
  assert.equal(competencies.length, 3); // c1 changed, new 1.3, c2 kept (not in the input)
  assert.equal(competencies[0].statement, 'New comp text');
  assert.deepEqual(competencies[0].pis.map((p) => p.statement), ['New PI 1', 'Added PI']);
  assert.equal(competencies[1].code, '1.3');
  assert.equal(competencies[2]._id, 'c2');
  assert.deepEqual(competencies.map((c) => c.sortOrder), [1, 2, 3]);
});

test('competencies: a PI that faculty have ticked cannot be deleted', () => {
  const used = (id) => id === 'p3';
  const r = applyCompetencyEdits(comps(), [{ _id: 'c2', code: '1.2', delete: true }, { _id: 'c1', code: '1.1', statement: 'Old comp', pis: [{ _id: 'p1', delete: true }] }], used);
  assert.deepEqual(r.blocked, ['competency 1.2']);
  assert.ok(r.competencies.some((c) => c._id === 'c2'));               // kept
  assert.deepEqual(r.competencies.find((c) => c._id === 'c1').pis.map((p) => p._id), ['p2']); // p1 deleted
  const r2 = applyCompetencyEdits(comps(), [{ _id: 'c2', code: '1.2', statement: 'Second', pis: [{ _id: 'p3', code: '1.2.1', delete: true }] }], used);
  assert.deepEqual(r2.blocked, ['PI 1.2.1']);
});

test('outcome tree: POs first, then PSOs; PEOs only when asked; PO-WK map', () => {
  const master = { outcomes: [{ _id: 'o2', type: 'PO', code: 'PO2', sortOrder: 2, wks: ['WK2'], competencies: [] }, { _id: 'o1', type: 'PO', code: 'PO1', sortOrder: 1, wks: [], competencies: [{ pis: [{}, {}] }] }] };
  const dept = { outcomes: [{ _id: 's1', type: 'PSO', code: 'PSO1', sortOrder: 1, competencies: [] }, { _id: 'e1', type: 'PEO', code: 'PEO1', sortOrder: 1, competencies: [] }] };
  assert.deepEqual(outcomeTree(master, dept).map((o) => o.code), ['PO1', 'PO2', 'PSO1']);
  assert.deepEqual(outcomeTree(master, dept, { withPeo: true }).map((o) => o.code), ['PO1', 'PO2', 'PSO1', 'PEO1']);
  assert.deepEqual(poWkMap(outcomeTree(master, dept)), { o2: ['WK2'] });
  assert.equal(piTotal(master.outcomes[1]), 2);
});

test('department admin can manage only their own department; super admin all', () => {
  const sup = { roles: ['superadmin'] };
  const adm = { roles: ['faculty', 'dept_admin'], departmentRef: 'd1' };
  const fac = { roles: ['faculty'], departmentRef: 'd1' };
  assert.equal(canManageDepartment(sup, 'd9'), true);
  assert.equal(canManageDepartment(adm, 'd1'), true);
  assert.equal(canManageDepartment(adm, 'd2'), false);
  assert.equal(canManageDepartment(fac, 'd1'), false);
});
