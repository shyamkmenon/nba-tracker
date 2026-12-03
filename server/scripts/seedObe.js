// Loads the OBE starting data (from the PHP module's seed) into the database.
//
//   npm run seed:obe                                  -> department CSE, "Computer Science & Engineering"
//   npm run seed:obe -- --dept ECE "Electronics & Communication Engineering"
//   npm run seed:obe -- --admin hod@college.ac.in     -> also make this existing user the department's admin
//
// Safe to run again: nothing that already exists is overwritten (your edits are kept).
import { readFileSync } from 'node:fs';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { Institution, Department, OutcomeSet, DepartmentOutcomes, CourseCategory, Scheme, User } from '../src/models/index.js';
import { ROLES } from '../src/utils/roles.js';

const seed = JSON.parse(readFileSync(new URL('../src/seed/obe-seed.json', import.meta.url), 'utf8'));
const args = process.argv.slice(2);
const argAfter = (flag, n = 1) => { const i = args.indexOf(flag); return i >= 0 ? args.slice(i + 1, i + 1 + n) : []; };
const [deptCode = 'CSE', deptName = 'Computer Science & Engineering'] = argAfter('--dept', 2);
const [adminEmail] = argAfter('--admin');
const S = seed.settings || {};
const log = (what, result) => console.log(`${what.padEnd(26)} ${result}`);

const toOutcome = (o) => ({
  type: o.type, code: o.code, title: o.title || '', statement: o.statement, sortOrder: o.sortOrder, wks: o.type === 'PO' ? o.wks : [],
  competencies: o.competencies.map((c, i) => ({ code: c.code, statement: c.statement, sortOrder: i + 1, pis: c.pis.map((p, k) => ({ code: p.code, statement: p.statement, sortOrder: k + 1 })) }))
});

await connectDb();

// 1. institution and calculation rules
const inst = (await Institution.findOne({ key: 'main' })) || new Institution({ key: 'main' });
let changed = [];
for (const [field, key] of [['name', 'institution_name'], ['address', 'institution_address'], ['vision', 'college_vision'], ['mission', 'college_mission']]) {
  if (!inst[field] && S[key]) { inst[field] = S[key]; changed.push(field); }
}
if (!inst.calcRules || !Object.keys(inst.calcRules).length) {
  try { inst.calcRules = JSON.parse(S.calc_rules || '{}'); changed.push('calculation rules'); } catch { inst.calcRules = {}; }
}
if (S.max_upload_mb && inst.isNew) inst.maxUploadMb = Number(S.max_upload_mb) || 10;
await inst.save();
log('Institution', changed.length ? `filled: ${changed.join(', ')}` : 'kept as it is');

// 2. the NBA outcome set: WKs and POs
let set = await OutcomeSet.findOne({ name: seed.outcomeSet.name });
if (!set) {
  if (await OutcomeSet.exists({ isActive: true })) await OutcomeSet.updateMany({}, { isActive: false });
  set = await OutcomeSet.create({
    name: seed.outcomeSet.name, isActive: true,
    wks: seed.outcomeSet.wks.map((w, i) => ({ code: w.code, statement: w.statement, sortOrder: i + 1 })),
    outcomes: seed.outcomeSet.outcomes.filter((o) => o.type === 'PO').map(toOutcome)
  });
  log('Outcome set', `created "${set.name}": ${set.wks.length} WKs, ${set.outcomes.length} POs`);
} else log('Outcome set', `"${set.name}" already there, kept`);

// 3. course categories
let made = 0;
for (const c of seed.categories) {
  if (await CourseCategory.exists({ code: c.code })) continue;
  await CourseCategory.create({ code: c.code, name: c.name, description: c.description || '', template: c.template });
  made += 1;
}
log('Course categories', `${made} created, ${seed.categories.length - made} already there`);

// 4. schemes
for (const name of seed.schemes) if (!(await Scheme.exists({ name }))) await Scheme.create({ name });
log('Schemes', seed.schemes.join(', '));

// 5. the department, with its PSOs
let dept = await Department.findOne({ code: deptCode.toUpperCase() });
if (!dept) {
  dept = await Department.create({ code: deptCode, name: deptName, vision: S.dept_vision || '', mission: S.dept_mission || '' });
  log('Department', `created ${dept.code} (${dept.name})`);
} else log('Department', `${dept.code} already there, kept`);

let dOut = await DepartmentOutcomes.findOne({ department: dept._id, outcomeSet: set._id });
if (!dOut) dOut = new DepartmentOutcomes({ department: dept._id, outcomeSet: set._id, outcomes: [] });
if (!dOut.outcomes.length && dept.code === 'CSE') {
  // the PSOs in the PHP seed are the CSE department's own
  dOut.outcomes = seed.outcomeSet.outcomes.filter((o) => o.type !== 'PO').map(toOutcome);
  log('Department outcomes', `${dOut.outcomes.length} PSOs / PEOs added from the seed`);
} else log('Department outcomes', `${dOut.outcomes.length} kept`);
await dOut.save();

// 6. link existing NBA Tracker users of this department to the department record
const linked = await User.updateMany({ departmentRef: null, department: dept.code }, { departmentRef: dept._id });
log('Users linked', String(linked.modifiedCount));

if (adminEmail) {
  const u = await User.findOne({ email: adminEmail.toLowerCase() });
  if (!u) log('Department admin', `no user with ${adminEmail}`);
  else {
    u.departmentRef = dept._id; u.department = dept.code;
    if (!u.roles.includes(ROLES.DEPT_ADMIN)) u.roles.push(ROLES.DEPT_ADMIN);
    await u.save();
    log('Department admin', `${u.name} is now admin of ${dept.code}`);
  }
}

await disconnectDb();
