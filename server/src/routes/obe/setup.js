// OBE set-up: institution, calculation rules, departments and their admins, the NBA outcome set
// (WKs, POs, competencies, PIs), each department's PSOs / PEOs, course categories and schemes.
// Super admin: everything. Department admin: their own department's vision, mission, PSOs and PEOs.
import { clearDepartmentFlags } from '../../services/obe/deptFlags.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Institution, Department, OutcomeSet, DepartmentOutcomes, CourseCategory, Scheme, User, AcademicYear } from '../../models/index.js';
import { pickVersion } from '../../services/obe/deptOutcomes.js';
import { authorize } from '../../middleware/auth.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { ROLES, hasAnyRole, canManageDepartment } from '../../utils/roles.js';
import { rulesWith } from '../../services/obe/attainment.js';
import { validateRules } from '../../services/obe/rules.js';
import { checkOutcome, applyCompetencyEdits, outcomeTree, piTotal } from '../../services/obe/outcomes.js';
import { applyToolEdits, slug } from '../../services/obe/toolTree.js';
import { outcomeUsed, usedPiIds, categoryCourseCount, departmentCourseCount } from '../../services/obe/usage.js';

const router = Router();
const superOnly = authorize(ROLES.SUPERADMIN);
const canSeeAll = (u) => hasAnyRole(u, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]);

/** A 400 answer that lists several problems (shown as a list on the page). */
const many = (res, error, errors, extra = {}) => res.status(400).json({ error, errors, ...extra });

async function institution() {
  return (await Institution.findOne({ key: 'main' })) || Institution.create({ key: 'main' });
}

// ====================================================================== institution and rules

router.get('/institution', asyncHandler(async (_req, res) => {
  const i = await institution();
  res.json({ name: i.name, address: i.address, vision: i.vision, mission: i.mission, maxUploadMb: i.maxUploadMb });
}));

router.put('/institution', superOnly, validate(z.object({
  name: z.string().max(200).default(''), address: z.string().max(400).default(''),
  vision: z.string().max(4000).default(''), mission: z.string().max(8000).default(''),
  maxUploadMb: z.coerce.number().default(10)
})), asyncHandler(async (req, res) => {
  const i = await institution();
  Object.assign(i, req.body, { maxUploadMb: Math.max(1, Math.min(50, req.body.maxUploadMb)) });
  await i.save();
  res.json({ ok: true });
}));

router.get('/rules', asyncHandler(async (_req, res) => {
  res.json(rulesWith((await institution()).calcRules));
}));

router.put('/rules', superOnly, asyncHandler(async (req, res) => {
  const i = await institution();
  const { rules, errors } = validateRules(req.body || {}, rulesWith(i.calcRules));
  if (errors.length) return many(res, 'The rules were not saved.', errors);
  i.calcRules = rules;
  i.markModified('calcRules');
  await i.save();
  res.json({ ok: true, rules, message: 'Calculation rules saved. They apply to the next attainment run.' });
}));

// ====================================================================== departments

const deptView = async (d) => {
  const admins = await User.find({ departmentRef: d._id, roles: ROLES.DEPT_ADMIN }).select('name email roles isActive').lean();
  const users = await User.countDocuments({ departmentRef: d._id });
  return { ...d.toObject(), admins, users };
};

router.get('/departments', asyncHandler(async (req, res) => {
  const q = canSeeAll(req.user) ? {} : { _id: req.user.departmentRef };
  const list = await Department.find(q).sort({ code: 1 });
  res.json(await Promise.all(list.map(deptView)));
}));

router.post('/departments', superOnly, validate(z.object({
  code: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9-]{1,9}$/, 'Use 2 to 10 letters or digits, e.g. CSE'),
  name: z.string().trim().min(3),
  noOutcomes: z.boolean().default(false)
})), asyncHandler(async (req, res) => {
  const code = req.body.code.toUpperCase();
  if (await Department.exists({ code })) throw httpError(409, `${code} already exists.`);
  const d = await Department.create({ code, name: req.body.name, noOutcomes: req.body.noOutcomes });
  clearDepartmentFlags();
  const set = await OutcomeSet.findOne({ isActive: true });
  if (set) await DepartmentOutcomes.create({ department: d._id, outcomeSet: set._id, outcomes: [] });
  res.status(201).json(await deptView(d));
}));

router.patch('/departments/:id', validate(z.object({
  name: z.string().trim().min(3).optional(), vision: z.string().max(4000).optional(),
  mission: z.string().max(8000).optional(), isActive: z.boolean().optional(),
  obeTargetPct: z.union([z.coerce.number().min(1).max(100), z.null()]).optional(),
  noOutcomes: z.boolean().optional()
})), asyncHandler(async (req, res) => {
  const d = await Department.findById(req.params.id);
  if (!d) throw httpError(404, 'Department not found.');
  if (!canManageDepartment(req.user, d._id)) throw httpError(403, 'You can only change your own department.');
  const isSuper = hasAnyRole(req.user, [ROLES.SUPERADMIN]);
  const { name, isActive, vision, mission } = req.body;
  if (vision !== undefined) d.vision = vision;
  if (mission !== undefined) d.mission = mission;
  // the CO cut-off of the department: the PC (or the HoD / department admin) sets it for every course
  if (req.body.obeTargetPct !== undefined) d.obeTargetPct = req.body.obeTargetPct;
  if (isSuper && name !== undefined) d.name = name;
  if (isSuper && isActive !== undefined) d.isActive = isActive;
  // first year / basic sciences: no vision, mission, PEOs or PSOs (the super admin decides)
  if (isSuper && req.body.noOutcomes !== undefined) d.noOutcomes = req.body.noOutcomes;
  await d.save();
  clearDepartmentFlags();
  res.json(await deptView(d));
}));

router.delete('/departments/:id', superOnly, asyncHandler(async (req, res) => {
  const d = await Department.findById(req.params.id);
  if (!d) throw httpError(404, 'Department not found.');
  if (await departmentCourseCount(d._id)) throw httpError(400, 'This department has courses, so it cannot be removed. Mark it inactive instead.');
  if (await User.countDocuments({ departmentRef: d._id })) throw httpError(400, 'Move or archive the department\'s users first.');
  await d.softDelete();
  res.json({ ok: true });
}));

/** Appoint a department admin: an existing user (userId) or a new account (name, email, password). */
router.post('/departments/:id/admins', superOnly, validate(z.object({
  userId: z.string().optional(), name: z.string().trim().min(2).optional(),
  email: z.string().email().optional(), password: z.string().min(8, 'Use at least 8 characters').optional()
})), asyncHandler(async (req, res) => {
  const d = await Department.findById(req.params.id);
  if (!d) throw httpError(404, 'Department not found.');
  let user;
  if (req.body.userId) {
    user = await User.findById(req.body.userId);
    if (!user) throw httpError(404, 'User not found.');
    if (user.departmentRef && String(user.departmentRef) !== String(d._id)) throw httpError(400, `${user.name} belongs to another department.`);
  } else {
    if (!req.body.name || !req.body.email || !req.body.password) throw httpError(400, 'Give the name, email and a first password of the new admin.');
    if (await User.exists({ email: req.body.email.toLowerCase() })) throw httpError(409, 'A user with this email already exists. Choose them from the list instead.');
    user = new User({ name: req.body.name, email: req.body.email, passwordHash: await bcrypt.hash(req.body.password, 12), roles: ['faculty'], mustChangePassword: true });
  }
  user.departmentRef = d._id;
  user.department = d.code;
  if (!user.roles.includes(ROLES.DEPT_ADMIN)) user.roles.push(ROLES.DEPT_ADMIN);
  await user.save();
  res.status(201).json(await deptView(d));
}));

router.delete('/departments/:id/admins/:userId', superOnly, asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.userId, departmentRef: req.params.id });
  if (!user) throw httpError(404, 'This user is not an admin of the department.');
  user.roles = user.roles.filter((r) => r !== ROLES.DEPT_ADMIN);
  if (!user.roles.length) user.roles = ['faculty'];
  await user.save();
  res.json({ ok: true });
}));

// ====================================================================== the NBA outcome set (super admin)

async function activeSet() {
  const set = await OutcomeSet.findOne({ isActive: true });
  if (!set) throw httpError(404, 'No outcome set yet. Run the OBE seed (npm run seed:obe).');
  return set;
}

router.get('/outcome-sets/active', asyncHandler(async (_req, res) => {
  const set = await activeSet();
  res.json({ ...set.toObject(), outcomes: outcomeTree(set, null).map((o) => ({ ...o, piCount: piTotal(o) })) });
}));

router.put('/outcome-sets/:id/wks', superOnly, validate(z.object({ wks: z.array(z.object({ code: z.string(), statement: z.string() })) })), asyncHandler(async (req, res) => {
  const set = await OutcomeSet.findById(req.params.id);
  if (!set) throw httpError(404, 'Outcome set not found.');
  for (const w of req.body.wks) {
    const row = set.wks.find((x) => x.code === w.code);
    if (row && w.statement.trim() !== '') row.statement = w.statement.trim();
  }
  await set.save();
  res.json({ ok: true, message: 'WK statements saved.' });
}));

/** Shared create / change / delete / PI-editing logic for a list of outcomes inside a document. */
function outcomeRoutes(base, { load, allowedTypes, canEdit }) {
  const getDoc = async (req) => {
    const doc = await load(req);
    if (!doc) throw httpError(404, 'Not found.');
    if (!(await canEdit(req, doc))) throw httpError(403, 'You cannot change these outcomes.');
    return doc;
  };
  const getOutcome = (doc, oid) => {
    const o = doc.outcomes.id(oid);
    if (!o) throw httpError(404, 'Outcome not found.');
    return o;
  };

  router.post(base, asyncHandler(async (req, res) => {
    const doc = await getDoc(req);
    const type = String(req.body.type || allowedTypes[0]).toUpperCase();
    if (!allowedTypes.includes(type)) throw httpError(400, `Only ${allowedTypes.join(' / ')} can be added here.`);
    const { value, error } = checkOutcome(req.body, type, doc.outcomes);
    if (error) throw httpError(400, error);
    doc.outcomes.push({ ...value, competencies: [] });
    await doc.save();
    res.status(201).json({ ok: true, message: `${value.code} saved.`, id: doc.outcomes.at(-1)._id });
  }));

  router.patch(`${base}/:oid`, asyncHandler(async (req, res) => {
    const doc = await getDoc(req);
    const o = getOutcome(doc, req.params.oid);
    const { value, error } = checkOutcome(req.body, o.type, doc.outcomes, o._id);
    if (error) throw httpError(400, error);
    Object.assign(o, value);
    await doc.save();
    res.json({ ok: true, message: `${value.code} saved.` });
  }));

  router.delete(`${base}/:oid`, asyncHandler(async (req, res) => {
    const doc = await getDoc(req);
    const o = getOutcome(doc, req.params.oid);
    if (await outcomeUsed(o._id)) throw httpError(400, 'Faculty have already mapped COs to this outcome, so it cannot be deleted.');
    o.deleteOne();
    await doc.save();
    res.json({ ok: true, message: 'Deleted.' });
  }));

  router.put(`${base}/:oid/competencies`, validate(z.object({ competencies: z.array(z.any()) })), asyncHandler(async (req, res) => {
    const doc = await getDoc(req);
    const o = getOutcome(doc, req.params.oid);
    const used = await usedPiIds(o.competencies.flatMap((c) => c.pis.map((p) => p._id)));
    const { competencies, blocked } = applyCompetencyEdits(o.competencies, req.body.competencies, (pid) => used.has(String(pid)));
    o.competencies = competencies;
    await doc.save();
    res.json({ ok: true, blocked, message: blocked.length ? `Saved, but these were not deleted because faculty have used them: ${blocked.join(', ')}` : 'Saved.' });
  }));
}

outcomeRoutes('/outcome-sets/:id/outcomes', {
  load: (req) => OutcomeSet.findById(req.params.id),
  allowedTypes: ['PO'],
  canEdit: (req) => hasAnyRole(req.user, [ROLES.SUPERADMIN])
});

// ====================================================================== a department's PSOs and PEOs

/** The department's PSOs / PEOs in force for the current academic year (versions: see services/obe/deptOutcomes.js). */
async function deptOutcomes(deptId) {
  const set = await activeSet();
  const year = (await AcademicYear.findOne({ isCurrent: true }).select('label').lean())?.label || '9999-99';
  const docs = await DepartmentOutcomes.find({ department: deptId, outcomeSet: set._id });
  let doc = pickVersion(docs, year);
  if (!doc) doc = await DepartmentOutcomes.create({ department: deptId, outcomeSet: set._id, fromYear: '', outcomes: [] });
  return { set, doc };
}

/** POs (institution) + this department's PSOs and PEOs, for the department page and the course pages. */
router.get('/departments/:id/outcomes', asyncHandler(async (req, res) => {
  if (!canSeeAll(req.user) && String(req.user.departmentRef) !== String(req.params.id)) throw httpError(403, 'Not your department.');
  const { set, doc } = await deptOutcomes(req.params.id);
  const tree = outcomeTree(set, doc, { withPeo: true }).map((o) => ({ ...o, piCount: piTotal(o), editable: o.type !== 'PO' }));
  res.json({ set: { _id: set._id, name: set.name, wks: set.wks }, departmentOutcomesId: doc._id, outcomes: tree, canEdit: canManageDepartment(req.user, req.params.id) });
}));

outcomeRoutes('/departments/:id/outcomes', {
  load: async (req) => (await deptOutcomes(req.params.id)).doc,
  allowedTypes: ['PSO', 'PEO'],
  canEdit: (req) => canManageDepartment(req.user, req.params.id)
});

// ====================================================================== course categories

router.get('/categories', asyncHandler(async (_req, res) => {
  const cats = await CourseCategory.find().sort({ isActive: -1, createdAt: 1 });
  res.json(await Promise.all(cats.map(async (c) => ({ ...c.toObject(), courses: await categoryCourseCount(c._id) }))));
}));

router.put('/categories/:id', superOnly, validate(z.object({
  name: z.string().trim().min(2).optional(), description: z.string().optional(),
  isActive: z.boolean().optional(), edits: z.record(z.any()).default({})
})), asyncHandler(async (req, res) => {
  const c = await CourseCategory.findById(req.params.id);
  if (!c) throw httpError(404, 'Category not found.');
  const { tree, errors } = applyToolEdits(c.template, req.body.edits);
  if (errors.length) return many(res, 'Not saved. Please correct the weights.', errors, { draft: tree });
  c.template = tree;
  c.markModified('template');
  if (req.body.name) c.name = req.body.name;
  if (req.body.description !== undefined) c.description = req.body.description;
  if (req.body.isActive !== undefined) c.isActive = req.body.isActive;
  await c.save();
  res.json({ ok: true, category: c, message: `${c.name} saved.` });
}));

router.post('/categories/copy', superOnly, validate(z.object({ from: z.string(), code: z.string().trim().min(2), name: z.string().trim().min(2) })), asyncHandler(async (req, res) => {
  const from = await CourseCategory.findById(req.body.from);
  if (!from) throw httpError(400, 'Choose a category to copy.');
  const code = slug(req.body.code).toUpperCase();
  if (await CourseCategory.exists({ code })) throw httpError(409, `Code ${code} already exists.`);
  const c = await CourseCategory.create({ code, name: req.body.name, template: from.template });
  res.status(201).json({ ok: true, category: c, message: 'Category created. Now adjust its tools and weights.' });
}));

// ====================================================================== schemes

router.get('/schemes', asyncHandler(async (_req, res) => res.json(await Scheme.find().sort({ name: 1 }))));
router.post('/schemes', superOnly, validate(z.object({ name: z.string().trim().min(2).max(60) })), asyncHandler(async (req, res) => {
  if (await Scheme.exists({ name: req.body.name })) throw httpError(409, `${req.body.name} already exists.`);
  res.status(201).json(await Scheme.create({ name: req.body.name }));
}));

export default router;
