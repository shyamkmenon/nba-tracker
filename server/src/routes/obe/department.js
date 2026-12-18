// OBE, one department (mounted at /api/obe/departments/:deptId):
// faculty (with CSV import), streams, courses (with CSV import) and course offerings with divisions.
// Read: super admin, principal, and the department's own people. Change: super admin and the department admin.
import { Router } from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { COMPONENT_KEYS, Department, User, Stream, Course, CourseType, Offering, CourseCategory, Scheme, OutcomeSet, AcademicYear, YearStatements, Student, Mark } from '../../models/index.js';
import { parseStudentRows, syncRoster, byRoll, normBatch, normDivision, LIST_COLUMNS } from '../../services/obe/roster.js';
import { csvLine } from '../../services/obe/assessments.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { ROLES, hasAnyRole, canManageDepartment } from '../../utils/roles.js';
import { readSheetRows } from '../../services/obe/sheetFiles.js';
import { ACTIVITY_KEYS } from '../../services/obe/activities.js';
import { syncObeTasks, ensureObeTasks } from '../../services/obe/taskSync.js';
import {
  checkCourse, checkCourseType, checkStream, parseCourseCsv, parseFacultyCsv, tempPassword, designationOf,
  postedDivisions, coordinatorFor, removedDivisions, syncChecklists, copiedDivisions, termOf, letterSort
} from '../../services/obe/offerings.js';
import { courseOfferingCount, offeringHasWork, divisionHasWork } from '../../services/obe/usage.js';

const router = Router({ mergeParams: true });
// the curriculum components of SAR Table 1.2.3 a course type can count towards
export const COMPONENTS = [['bs', 'Basic Sciences'], ['be', 'Basic Engineering'], ['hss', 'Humanities and Social Sciences'], ['pc', 'Program Core'], ['pe', 'Program Electives'], ['oe', 'Open Electives'], ['proj', 'Project(s)'], ['intern', 'Internships / Seminars'], ['other', 'Any other']];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const isId = (x) => mongoose.isValidObjectId(x);
const idOrNull = z.string().nullable().optional().transform((v) => (v ? v : null));

// ------------------------------------------------------------------ access

/** Loads the department; read = super admin, principal or a member; write = canManageDepartment. */
router.use(['/faculty', '/faculty-options', '/streams', '/courses', '/course-types', '/offerings', '/students'], asyncHandler(async (req, _res, next) => {
  if (!isId(req.params.deptId)) throw httpError(404, 'Department not found.');
  const dept = await Department.findById(req.params.deptId);
  if (!dept) throw httpError(404, 'Department not found.');
  const all = hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]);
  if (!all && String(req.user.departmentRef) !== String(dept._id)) throw httpError(403, 'Not your department.');
  req.dept = dept;
  req.canEdit = canManageDepartment(req.user, dept._id);
  // the students list: also the department's HoD and programme coordinator (PC)
  req.canStudents = req.canEdit || (String(req.user.departmentRef) === String(dept._id) && hasAnyRole(req.user, [ROLES.HOD, ROLES.COORDINATOR]));
  next();
}));
const write = (req, _res, next) => (req.canEdit ? next() : next(httpError(403, 'Only the department admin can change this.')));

const inDept = (req) => ({ department: req.dept._id });

// ================================================================== faculty

const facultyView = async (req) => {
  const users = await User.find({ departmentRef: req.dept._id }).sort({ isActive: -1, name: 1 }).lean();
  const counts = await Offering.aggregate([
    { $match: { department: req.dept._id, isDeleted: { $ne: true } } },
    { $project: { people: { $setUnion: [{ $filter: { input: '$divisions.faculty', cond: { $ne: ['$$this', null] } } }, { $cond: [{ $ifNull: ['$coordinator', false] }, ['$coordinator'], []] }] } } },
    { $unwind: '$people' }, { $group: { _id: '$people', n: { $sum: 1 } } }
  ]);
  const n = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  return users.map(({ passwordHash, ...u }) => ({ ...u, offerings: n[String(u._id)] || 0 }));
};

router.get('/faculty', asyncHandler(async (req, res) => res.json({ canEdit: req.canEdit, faculty: await facultyView(req) })));

/** Everyone who can teach a division: this department first, then the rest of the college. */
router.get('/faculty-options', asyncHandler(async (req, res) => {
  const [users, depts] = await Promise.all([User.find({ isActive: true }).select('name designation departmentRef').sort({ name: 1 }).lean(), Department.find().select('code').lean()]);
  const code = Object.fromEntries(depts.map((d) => [String(d._id), d.code]));
  res.json(users.map((u) => ({ _id: u._id, name: u.name, designation: u.designation, department: code[String(u.departmentRef)] || '', own: String(u.departmentRef) === String(req.dept._id) }))
    .sort((a, b) => (b.own - a.own) || a.name.localeCompare(b.name)));
}));

const facultyFields = {
  name: z.string().trim().min(2, 'Give the full name.'),
  email: z.string().trim().toLowerCase().email('Give a correct email.'),
  designation: z.string().optional()
};

router.post('/faculty', write, validate(z.object(facultyFields)), asyncHandler(async (req, res) => {
  const designation = designationOf(req.body.designation);
  const found = await User.findOne({ email: req.body.email });
  if (found) {
    if (found.departmentRef && String(found.departmentRef) !== String(req.dept._id)) throw httpError(409, `${found.name} already belongs to another department.`);
    if (found.departmentRef) throw httpError(409, `${found.name} is already in this department.`);
    found.departmentRef = req.dept._id; found.department = req.dept.code;
    await found.save();
    return res.json({ ok: true, message: `${found.name} already had an account and is now in ${req.dept.code}. Their password is unchanged.` });
  }
  const pw = tempPassword();
  await User.create({ name: req.body.name, email: req.body.email, designation, roles: [ROLES.FACULTY], departmentRef: req.dept._id, department: req.dept.code, passwordHash: await bcrypt.hash(pw, 12), mustChangePassword: true });
  res.status(201).json({ ok: true, message: `${req.body.name} added. Give them the temporary password shown below.`, passwords: [{ name: req.body.name, email: req.body.email, password: pw }] });
}));

async function ownUser(req) {
  if (!isId(req.params.uid)) throw httpError(404, 'User not found.');
  const u = await User.findOne({ _id: req.params.uid, departmentRef: req.dept._id });
  if (!u) throw httpError(404, 'This person is not in this department.');
  return u;
}

router.patch('/faculty/:uid', write, validate(z.object({ ...facultyFields, isActive: z.boolean() }).partial()), asyncHandler(async (req, res) => {
  const u = await ownUser(req);
  if (req.body.isActive === false && String(u._id) === String(req.user._id)) throw httpError(400, 'You cannot deactivate yourself.');
  if (u.roles.includes(ROLES.SUPERADMIN) && !hasAnyRole(req.user, [ROLES.SUPERADMIN])) throw httpError(403, 'Only a super admin can change a super admin.');
  if (req.body.email && req.body.email !== u.email && await User.exists({ email: req.body.email })) throw httpError(409, 'Another user already has this email.');
  if (req.body.name !== undefined) u.name = req.body.name;
  if (req.body.email !== undefined) u.email = req.body.email;
  if (req.body.designation !== undefined) u.designation = designationOf(req.body.designation);
  if (req.body.isActive !== undefined) u.isActive = req.body.isActive;
  await u.save();
  res.json({ ok: true, message: 'Saved.' });
}));

router.post('/faculty/:uid/reset-password', write, asyncHandler(async (req, res) => {
  const u = await ownUser(req);
  if (u.roles.includes(ROLES.SUPERADMIN) && !hasAnyRole(req.user, [ROLES.SUPERADMIN])) throw httpError(403, 'Only a super admin can reset a super admin.');
  const pw = tempPassword();
  const full = await User.findById(u._id).select('+passwordHash');
  full.passwordHash = await bcrypt.hash(pw, 12);
  full.mustChangePassword = true;
  await full.save();
  res.json({ ok: true, message: `Password of ${u.name} reset.`, passwords: [{ name: u.name, email: u.email, password: pw }] });
}));

/** CSV or Excel: name, email, designation. New people get a temporary password; people with an account but no department are linked. */
router.post('/faculty/import', write, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw httpError(400, 'Choose a CSV or Excel file.');
  const { rows, skipped } = parseFacultyCsv(readSheetRows(req.file.buffer, req.file.originalname).map(([, cells]) => cells));
  const passwords = []; const linked = [];
  for (const r of rows) {
    const found = await User.findOne({ email: r.email });
    if (found) {
      if (found.departmentRef) { skipped.push(`${r.email} (already exists)`); continue; }
      found.departmentRef = req.dept._id; found.department = req.dept.code;
      await found.save();
      linked.push(found.name);
      continue;
    }
    const pw = tempPassword();
    await User.create({ name: r.name, email: r.email, designation: r.designation, roles: [ROLES.FACULTY], departmentRef: req.dept._id, department: req.dept.code, passwordHash: await bcrypt.hash(pw, 12), mustChangePassword: true });
    passwords.push({ name: r.name, email: r.email, password: pw });
  }
  const message = `${passwords.length} user(s) added.` + (linked.length ? ` ${linked.length} existing account(s) linked: ${linked.join(', ')}.` : '') + (skipped.length ? ` Skipped: ${skipped.join('; ')}` : '');
  res.status(passwords.length || linked.length ? 200 : 400).json({ ok: passwords.length + linked.length > 0, message, error: passwords.length || linked.length ? undefined : message, passwords });
}));

// ================================================================== streams

router.get('/streams', asyncHandler(async (req, res) => {
  const [streams, courses] = await Promise.all([
    Stream.find(inDept(req)).sort({ isActive: -1, code: 1 }).lean(),
    Course.find({ ...inDept(req) }).populate('category', 'name').lean()
  ]);
  const view = streams.map((s) => {
    const mine = courses.filter((c) => String(c.stream) === String(s._id));
    const by = {};
    for (const c of mine) by[c.category?.name || '?'] = (by[c.category?.name || '?'] || 0) + 1;
    return { ...s, courses: mine.length, byCategory: Object.keys(by).sort().map((k) => `${k} ${by[k]}`).join(', ') };
  });
  res.json({ canEdit: req.canEdit, streams: view, noStream: courses.filter((c) => !c.stream && c.isActive).length });
}));

async function saveStream(req, s) {
  const r = checkStream(req.body);
  if (r.error) throw httpError(400, r.error);
  if (await Stream.exists({ ...inDept(req), code: r.value.code, _id: { $ne: s?._id } })) throw httpError(409, `The code ${r.value.code} is already used.`);
  const doc = s || new Stream(inDept(req));
  Object.assign(doc, r.value);
  await doc.save();
  return doc;
}
const streamSchema = z.object({ code: z.string().default(''), name: z.string().default(''), description: z.string().default('') });
const streamBody = validate(streamSchema);

router.post('/streams', write, streamBody, asyncHandler(async (req, res) => {
  const s = await saveStream(req, null);
  res.status(201).json({ ok: true, message: `Stream ${s.code} saved.` });
}));

async function ownStream(req) {
  if (!isId(req.params.sid)) throw httpError(404, 'Stream not found.');
  const s = await Stream.findOne({ _id: req.params.sid, ...inDept(req) });
  if (!s) throw httpError(404, 'Stream not found.');
  return s;
}

router.patch('/streams/:sid', write, asyncHandler(async (req, res) => {
  const s = await ownStream(req);
  if (Object.keys(req.body).length === 1 && typeof req.body.isActive === 'boolean') {
    s.isActive = req.body.isActive; await s.save();
    return res.json({ ok: true, message: 'Updated.' });
  }
  req.body = streamSchema.parse(req.body);
  await saveStream(req, s);
  res.json({ ok: true, message: `Stream ${s.code} saved.` });
}));

router.delete('/streams/:sid', write, asyncHandler(async (req, res) => {
  const s = await ownStream(req);
  if (await Course.exists({ stream: s._id })) throw httpError(400, 'This stream still has courses. Move them out first, or hide the stream.');
  await s.softDelete();
  res.json({ ok: true, message: 'Deleted.' });
}));

/** Tick the courses of a stream; a ticked course in another stream moves here. */
router.put('/streams/:sid/courses', write, validate(z.object({ courseIds: z.array(z.string()) })), asyncHandler(async (req, res) => {
  const s = await ownStream(req);
  const ids = req.body.courseIds.filter(isId);
  await Course.updateMany({ ...inDept(req), stream: s._id }, { $set: { stream: null } });
  const r = await Course.updateMany({ ...inDept(req), _id: { $in: ids } }, { $set: { stream: s._id } });
  res.json({ ok: true, message: `${r.modifiedCount ?? ids.length} course(s) in this stream.` });
}));

// ================================================================== courses

async function schemeId(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  const s = (await Scheme.findOne({ name: n })) || (await Scheme.create({ name: n }));
  return s._id;
}

router.get('/courses', asyncHandler(async (req, res) => {
  const q = inDept(req);
  if (isId(req.query.category)) q.category = req.query.category;
  if (Number(req.query.sem)) q.semesterNo = Number(req.query.sem);
  if (req.query.stream === 'none') q.stream = null;
  else if (isId(req.query.stream)) q.stream = req.query.stream;
  const courses = await Course.find(q).populate('category', 'code name').populate('courseType', 'code name component').populate('scheme', 'name').populate('stream', 'code name').sort({ isActive: -1, semesterNo: 1, code: 1 }).lean();
  const counts = await Offering.aggregate([{ $match: { ...inDept(req), isDeleted: { $ne: true } } }, { $group: { _id: '$course', n: { $sum: 1 } } }]);
  const n = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ canEdit: req.canEdit, courses: courses.map((c) => ({ ...c, offerings: n[String(c._id)] || 0 })) });
}));

const num = z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v === null || v === undefined ? '' : String(v)));
const courseBody = z.object({
  code: z.string().default(''), name: z.string().default(''), category: z.string().default(''),
  semesterNo: z.union([z.string(), z.number()]).default(''), ltpc: z.string().default(''), courseType: idOrNull,
  L: num, T: num, P: num, R: num, credits: num, hoursPerWeek: num, ciaMarks: num, eseMarks: num,
  scheme: idOrNull, newScheme: z.string().default(''), stream: idOrNull
});

async function saveCourse(req, c) {
  const r = checkCourse(req.body);
  if (r.error) throw httpError(400, r.error);
  const v = r.value;
  if (!isId(v.category) || !await CourseCategory.exists({ _id: v.category })) throw httpError(400, 'Choose a course category.');
  if (v.stream && !await Stream.exists({ _id: v.stream, ...inDept(req) })) throw httpError(400, 'That stream is not in this department.');
  if (v.courseType && (!isId(v.courseType) || !await CourseType.exists({ _id: v.courseType }))) throw httpError(400, 'Choose a course type from the list.');
  v.scheme = req.body.newScheme.trim() ? await schemeId(req.body.newScheme) : (isId(v.scheme) ? v.scheme : null);
  if (await Course.exists({ ...inDept(req), code: v.code, scheme: v.scheme, _id: { $ne: c?._id } })) throw httpError(409, `${v.code} already exists in this scheme.`);
  const doc = c || new Course(inDept(req));
  Object.assign(doc, v);
  await doc.save();
  return doc;
}

router.post('/courses', write, validate(courseBody), asyncHandler(async (req, res) => {
  const c = await saveCourse(req, null);
  res.status(201).json({ ok: true, message: `${c.code} saved.` });
}));

async function ownCourse(req) {
  if (!isId(req.params.cid)) throw httpError(404, 'Course not found.');
  const c = await Course.findOne({ _id: req.params.cid, ...inDept(req) });
  if (!c) throw httpError(404, 'Course not found.');
  return c;
}

router.patch('/courses/:cid', write, asyncHandler(async (req, res) => {
  const c = await ownCourse(req);
  if (Object.keys(req.body).length === 1 && typeof req.body.isActive === 'boolean') {
    c.isActive = req.body.isActive; await c.save();
    return res.json({ ok: true, message: 'Updated.' });
  }
  req.body = courseBody.parse(req.body);
  await saveCourse(req, c);
  res.json({ ok: true, message: `${c.code} saved.` });
}));

router.delete('/courses/:cid', write, asyncHandler(async (req, res) => {
  const c = await ownCourse(req);
  if (await courseOfferingCount(c._id)) throw httpError(400, `${c.code} has course offerings, so it cannot be deleted. Hide it instead.`);
  await c.softDelete();
  res.json({ ok: true, message: `${c.code} deleted.` });
}));

/** CSV or Excel: code, name, category_code, semester, type_code, L, T, P, R, credits, hours_per_week, cia, ese, scheme, stream_code
 *  (the old layout code, name, category_code, semester, ltpc, scheme, stream_code is still read). */
router.post('/courses/import', write, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw httpError(400, 'Choose a CSV or Excel file.');
  const cats = await CourseCategory.find({ isActive: true }).lean();
  const streams = await Stream.find(inDept(req)).lean();
  const types = await CourseType.find({ isActive: true }).lean();
  const { rows, skipped } = parseCourseCsv(readSheetRows(req.file.buffer, req.file.originalname).map(([, cells]) => cells), {
    catByCode: Object.fromEntries(cats.map((c) => [c.code, c._id])),
    streamByCode: Object.fromEntries(streams.map((s) => [s.code, s._id])),
    typeByCode: Object.fromEntries(types.map((t) => [t.code, t._id]))
  });
  let added = 0;
  for (const r of rows) {
    const scheme = await schemeId(r.schemeName);
    if (await Course.exists({ ...inDept(req), code: r.code, scheme })) { skipped.push(`${r.code} (exists)`); continue; }
    const { line, schemeName, ...fields } = r;
    await Course.create({ ...inDept(req), ...fields, scheme });
    added++;
  }
  const message = `${added} course(s) added.` + (skipped.length ? ` Skipped: ${skipped.join(', ')}` : '');
  res.status(added ? 200 : 400).json({ ok: added > 0, message, error: added ? undefined : message });
}));

// ================================================================== course types (one list for the institution)
// Like streams, the department admin can add types; the list is shared by all departments.

router.get('/course-types', asyncHandler(async (req, res) => {
  const [types, used] = await Promise.all([
    CourseType.find().sort({ isActive: -1, sortOrder: 1, code: 1 }).lean(),
    Course.aggregate([{ $match: { courseType: { $ne: null }, isDeleted: { $ne: true } } }, { $group: { _id: '$courseType', n: { $sum: 1 } } }])
  ]);
  const n = Object.fromEntries(used.map((u) => [String(u._id), u.n]));
  res.json({ canEdit: req.canEdit, components: COMPONENTS, types: types.map((t) => ({ ...t, courses: n[String(t._id)] || 0 })) });
}));

const typeBody = validate(z.object({ code: z.string().default(''), name: z.string().default(''), component: z.string().default('other'), description: z.string().default('') }));
router.post('/course-types', write, typeBody, asyncHandler(async (req, res) => {
  const r = checkCourseType(req.body, COMPONENT_KEYS);
  if (r.error) throw httpError(400, r.error);
  if (await CourseType.exists({ code: r.value.code })) throw httpError(409, `${r.value.code} already exists.`);
  await CourseType.create({ ...r.value, sortOrder: await CourseType.countDocuments() });
  res.status(201).json({ ok: true, message: `${r.value.code} added.` });
}));
router.patch('/course-types/:tid', write, asyncHandler(async (req, res) => {
  if (!isId(req.params.tid)) throw httpError(404, 'Course type not found.');
  const t = await CourseType.findById(req.params.tid);
  if (!t) throw httpError(404, 'Course type not found.');
  if (Object.keys(req.body).length === 1 && typeof req.body.isActive === 'boolean') { t.isActive = req.body.isActive; await t.save(); return res.json({ ok: true, message: 'Updated.' }); }
  const r = checkCourseType(req.body, COMPONENT_KEYS);
  if (r.error) throw httpError(400, r.error);
  if (await CourseType.exists({ code: r.value.code, _id: { $ne: t._id } })) throw httpError(409, `${r.value.code} already exists.`);
  Object.assign(t, r.value); await t.save();
  res.json({ ok: true, message: `${t.code} saved.` });
}));
router.delete('/course-types/:tid', write, asyncHandler(async (req, res) => {
  if (!isId(req.params.tid)) throw httpError(404, 'Course type not found.');
  const t = await CourseType.findById(req.params.tid);
  if (!t) throw httpError(404, 'Course type not found.');
  if (await Course.exists({ courseType: t._id })) throw httpError(400, `${t.code} is used by courses. Hide it instead.`);
  await t.softDelete();
  res.json({ ok: true, message: `${t.code} deleted.` });
}));

// ================================================================== course offerings

const offeringView = (o) => ({
  ...o,
  divisions: [...o.divisions].sort((a, b) => letterSort(a.letter, b.letter))
});

router.get('/offerings', asyncHandler(async (req, res) => {
  const years = await AcademicYear.find().sort({ label: -1 }).lean();
  const yearId = isId(req.query.year) ? req.query.year : (years.find((y) => y.isCurrent) || years[0])?._id;
  if (!yearId) return res.json({ canEdit: req.canEdit, years, year: null, offerings: [] });
  let list = await Offering.find({ ...inDept(req), academicYear: yearId })
    .populate({ path: 'course', select: 'code name semesterNo stream', populate: { path: 'stream', select: 'code' } })
    .populate('category', 'name').populate('divisions.faculty', 'name').populate('coordinator', 'name')
    .select('-checklist -divisionChecklist').lean();
  if (isId(req.query.stream)) list = list.filter((o) => String(o.course?.stream?._id) === req.query.stream);
  list.sort((a, b) => a.semesterNo - b.semesterNo || String(a.course?.code).localeCompare(String(b.course?.code)));
  res.json({ canEdit: req.canEdit, years, year: String(yearId), offerings: list.map(offeringView) });
}));

const divisionsBody = {
  batch: z.string().trim().max(20).default(''),
  coordinator: idOrNull,
  divisions: z.array(z.object({ letter: z.string().default(''), faculty: z.string().nullable().optional() })).default([])
};

/** Checks that every faculty member (and the coordinator) is an active user. */
async function checkPeople(divs, coordinator) {
  const ids = [...new Set([...divs.map((d) => d.faculty), coordinator].filter(Boolean))];
  if (ids.some((x) => !isId(x))) throw httpError(400, 'Choose the faculty from the list.');
  const n = await User.countDocuments({ _id: { $in: ids }, isActive: true });
  if (n !== ids.length) throw httpError(400, 'A chosen faculty member is not an active user.');
}

function applyDivisions(o, divs, coordinator, userId) {
  o.divisions = divs;
  o.coordinator = coordinator || null;
  const c = syncChecklists({ checklist: o.checklist?.map((r) => r.toObject?.() ?? r), divisionChecklist: o.divisionChecklist?.map((r) => r.toObject?.() ?? r) }, ACTIVITY_KEYS, divs.map((d) => d.letter), userId);
  o.checklist = c.checklist;
  o.divisionChecklist = c.divisionChecklist;
}

/** The PO set of a course offering: the one in the department's statements of that year, else the active set. */
async function activeSetId(deptId = null, yearLabel = '') {
  if (deptId && yearLabel) {
    const ys = await YearStatements.findOne({ department: deptId, cay: yearLabel }).select('outcomeSet').lean();
    if (ys?.outcomeSet) return ys.outcomeSet;
  }
  const set = await OutcomeSet.findOne({ isActive: true }).select('_id');
  if (!set) throw httpError(400, 'No outcome set yet. Ask the super admin to run the OBE seed.');
  return set._id;
}

router.post('/offerings', write, validate(z.object({ course: z.string().default(''), year: z.string().default(''), ...divisionsBody })), asyncHandler(async (req, res) => {
  const course = isId(req.body.course) ? await Course.findOne({ _id: req.body.course, ...inDept(req), isActive: true }) : null;
  const year = isId(req.body.year) ? await AcademicYear.findById(req.body.year) : null;
  if (!course || !year) throw httpError(400, 'Choose an academic year and a course.');
  const divs = postedDivisions(req.body.divisions);
  if (!divs.length) throw httpError(400, 'Add at least one division with its faculty member.');
  const coord = coordinatorFor(divs, req.body.coordinator);
  await checkPeople(divs, coord);
  if (await Offering.exists({ course: course._id, academicYear: year._id })) throw httpError(409, `${course.code} already has a course file in this year. Add divisions to it with Divisions and faculty.`);
  const o = new Offering({ ...inDept(req), course: course._id, academicYear: year._id, semesterNo: course.semesterNo, term: termOf(course.semesterNo), batch: req.body.batch, outcomeSet: await activeSetId(req.dept._id, year.label), category: course.category });
  applyDivisions(o, divs, coord, req.user._id);
  await o.save();
  const t = await ensureObeTasks(o._id, req.user._id);       // R8: the course-file tasks appear in the faculty's My tasks
  res.status(201).json({ ok: true, message: `${course.code} added with ${divs.length} division(s).${t.created ? ` ${t.created} course-file task(s) given to the faculty.` : ''}` });
}));

async function ownOffering(req) {
  if (!isId(req.params.oid)) throw httpError(404, 'Course offering not found.');
  const o = await Offering.findOne({ _id: req.params.oid, ...inDept(req) });
  if (!o) throw httpError(404, 'Course offering not found.');
  return o;
}

router.put('/offerings/:oid', write, validate(z.object(divisionsBody)), asyncHandler(async (req, res) => {
  const o = await ownOffering(req);
  const divs = postedDivisions(req.body.divisions);
  if (!divs.length) throw httpError(400, 'Keep at least one division with its faculty member.');
  const coord = coordinatorFor(divs, req.body.coordinator);
  await checkPeople(divs, coord);
  for (const d of removedDivisions(o.divisions, divs)) {
    if (await divisionHasWork(o, d)) throw httpError(400, `Division ${d} already has marks, results or documents, so it cannot be removed. Give it a faculty member instead.`);
  }
  applyDivisions(o, divs, coord, req.user._id);
  o.batch = req.body.batch;
  await o.save();
  await ensureObeTasks(o._id, req.user._id);                 // R8: hand the tasks to the new faculty
  syncObeTasks(o, req.user._id);
  res.json({ ok: true, message: 'Divisions and faculty saved.' });
}));

router.delete('/offerings/:oid', write, asyncHandler(async (req, res) => {
  const o = await ownOffering(req);
  if (await offeringHasWork(o)) throw httpError(400, 'Faculty have already entered data for this offering, so it cannot be deleted.');
  await o.softDelete();
  res.json({ ok: true, message: 'Deleted.' });
}));

/** Copy last year's offerings (with or without the same faculty) into a year. */
router.post('/offerings/copy', write, validate(z.object({ from: z.string().default(''), to: z.string().default(''), withFaculty: z.boolean().default(true) })), asyncHandler(async (req, res) => {
  const { from, to, withFaculty } = req.body;
  if (!isId(from) || !isId(to) || from === to) throw httpError(400, 'Choose a different year to copy from.');
  const toYear = await AcademicYear.findById(to).select('label').lean();
  if (!toYear) throw httpError(400, 'Choose the year to copy into.');
  const setId = await activeSetId(req.dept._id, toYear.label);
  const old = await Offering.find({ ...inDept(req), academicYear: from }).populate('course', 'isActive category');
  const active = new Set((await User.find({ isActive: true }).select('_id').lean()).map((u) => String(u._id)));
  let n = 0;
  for (const o of old) {
    if (!o.course?.isActive) continue;
    if (await Offering.exists({ course: o.course._id, academicYear: to })) continue;
    const divs = copiedDivisions(o.divisions, withFaculty, (id) => active.has(id));
    const coord = withFaculty && o.coordinator && active.has(String(o.coordinator)) ? String(o.coordinator) : null;
    const nw = new Offering({ ...inDept(req), course: o.course._id, academicYear: to, semesterNo: o.semesterNo, term: o.term, batch: '', outcomeSet: setId, category: o.course.category });
    applyDivisions(nw, divs, coord, req.user._id);
    await nw.save();
    await ensureObeTasks(nw._id, req.user._id);
    n++;
  }
  res.json({ ok: true, message: `${n} offering(s) copied with their divisions.` + (withFaculty ? ' Check the faculty, as they may have changed.' : ' Now assign faculty to each division.') });
}));

// ================================================================== students list (PC / HoD)

const studentsWrite = (req, _res, next) => (req.canStudents ? next() : next(httpError(403, 'Only the HoD, the programme coordinator or the department admin can change the students list.')));
const studentView = (s) => ({ _id: s._id, regNo: s.regNo, name: s.name, rollNo: s.rollNo || '', srNo: s.srNo || '', batch: s.batch || '', division: s.division || '', entry: s.entry || 'regular', email: s.email || '', phone: s.phone || '', status: s.status || 'active' });

/** "2025-2029" in 2026-27 → "S3 / S4" (the year of study of the batch). */
function semestersOf(batch, yearLabel) {
  const joined = parseInt(batch, 10); const now = parseInt(String(yearLabel || ''), 10);
  if (!joined || !now) return '';
  const y = now - joined + 1;
  return y >= 1 && y <= 4 ? `S${2 * y - 1} / S${2 * y}` : (y > 4 ? 'passed out' : '');
}

/** Fills the class lists of the department's open core course files from the list. Returns how many course files changed. */
async function syncDepartmentRosters(deptId) {
  const offs = await Offering.find({ department: deptId, isLocked: { $ne: true }, isDeleted: { $ne: true } })
    .populate({ path: 'course', select: 'courseType', populate: { path: 'courseType', select: 'component' } })
    .populate('academicYear', 'label').select('department course academicYear semesterNo batch divisions students isLocked').lean();
  let changed = 0;
  for (const o of offs) if (await syncRoster(o)) changed++;
  return changed;
}

router.get('/students', asyncHandler(async (req, res) => {
  const [groups, year] = await Promise.all([
    Student.aggregate([{ $match: { department: req.dept._id } }, { $group: { _id: { b: '$batch', d: '$division' }, n: { $sum: 1 } } }]),
    AcademicYear.findOne({ isCurrent: true }).select('label').lean()
  ]);
  const map = {};
  for (const g of groups) {
    const b = g._id.b || ''; (map[b] = map[b] || { batch: b, n: 0, divisions: {} });
    map[b].n += g.n; map[b].divisions[g._id.d || '–'] = g.n;
  }
  const batches = Object.values(map).sort((a, b) => b.batch.localeCompare(a.batch)).map((b) => ({ ...b, semesters: semestersOf(b.batch, year?.label) }));
  const batch = typeof req.query.batch === 'string' && map[req.query.batch] ? req.query.batch : (batches[0]?.batch ?? null);
  const students = batch === null ? [] : (await Student.find({ department: req.dept._id, batch }).lean()).sort((a, b) => (a.division || '').localeCompare(b.division || '') || byRoll(a, b)).map(studentView);
  res.json({ canEdit: req.canStudents, year: year?.label || '', batches, batch, students, columns: LIST_COLUMNS });
}));

/** CSV or Excel with a heading row: Roll No, SR No, Register No, Name, Batch, Division, Entry, Email, Phone (any order). */
router.post('/students/import', studentsWrite, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw httpError(400, 'Choose a CSV or Excel file.');
  const parsed = parseStudentRows(readSheetRows(req.file.buffer, req.file.originalname).map(([, cells]) => cells), { batch: req.body.batch || '', division: req.body.division || '' });
  if (parsed.error) throw httpError(400, parsed.error);
  const skipped = [...parsed.skipped];
  const noBatch = parsed.rows.filter((r) => !r.batch);
  if (noBatch.length) throw httpError(400, `${noBatch.length} student(s) have no batch (e.g. ${noBatch[0].regNo}). Add a Batch column (2025-2029) or choose the batch above the file.`);
  const found = new Map((await Student.find({ regNo: { $in: parsed.rows.map((r) => r.regNo) } }).lean()).map((s) => [s.regNo, s]));
  // a student first seen in a marks file under their SR (admission) number: same person, so their register number is corrected
  const bySr = new Map((await Student.find({ regNo: { $in: parsed.rows.filter((r) => r.srNo && !found.has(r.regNo)).map((r) => r.srNo.toUpperCase()) } }).lean()).map((s) => [s.regNo, s]));
  const ops = []; let added = 0; let updated = 0; const renamed = [];
  for (const r of parsed.rows) {
    let old = found.get(r.regNo);
    const viaSr = !old && r.srNo ? bySr.get(r.srNo.toUpperCase()) : null;
    if (viaSr && (!viaSr.department || String(viaSr.department) === String(req.dept._id)) && !viaSr.srNo) {
      old = viaSr; renamed.push(`${viaSr.regNo} → ${r.regNo}`);
    }
    if (old?.department && String(old.department) !== String(req.dept._id)) { skipped.push(`${r.regNo} (in another department's list)`); continue; }
    // empty cells do not wipe what is already known
    const set = { department: req.dept._id, name: r.name, batch: r.batch, entry: r.entry, status: r.status };
    for (const k of ['rollNo', 'srNo', 'division', 'email', 'phone']) if (r[k] !== '') set[k] = r[k];
    if (old) { ops.push({ updateOne: { filter: { _id: old._id }, update: { $set: old.regNo !== r.regNo ? { ...set, regNo: r.regNo } : set } } }); updated++; }
    else { ops.push({ insertOne: { document: { regNo: r.regNo, ...set } } }); added++; }
  }
  if (ops.length) await Student.bulkWrite(ops, { ordered: false });
  const courses = ops.length ? await syncDepartmentRosters(req.dept._id) : 0;
  const message = `${added} student(s) added, ${updated} updated.` + (courses ? ` The class lists of ${courses} course file(s) now include them.` : '')
    + (renamed.length ? ` ${renamed.length} student(s) known by their SR number now have their register number (${renamed.slice(0, 5).join(', ')}${renamed.length > 5 ? ' …' : ''}); their marks stay with them.` : '')
    + (skipped.length ? ` Skipped ${skipped.length}: ${skipped.slice(0, 10).join('; ')}${skipped.length > 10 ? ' …' : ''}` : '');
  res.status(ops.length ? 200 : 400).json({ ok: ops.length > 0, message, error: ops.length ? undefined : message });
}));

const studentBody = z.object({
  regNo: z.string().trim().min(1, 'Give the register number.').transform((v) => v.toUpperCase().replace(/\s+/g, '')),
  name: z.string().trim().min(2, 'Give the name.'),
  rollNo: z.string().trim().default(''), srNo: z.string().trim().default(''),
  batch: z.string().trim().min(4, 'Give the batch, e.g. 2025-2029.').transform(normBatch),
  division: z.string().trim().default('').transform(normDivision),
  entry: z.enum(['regular', 'lateral']).default('regular'),
  email: z.string().trim().toLowerCase().default(''), phone: z.string().trim().default(''),
  status: z.enum(['active', 'left']).default('active')
});

router.post('/students', studentsWrite, validate(studentBody), asyncHandler(async (req, res) => {
  const old = await Student.findOne({ regNo: req.body.regNo });
  if (old?.department && String(old.department) !== String(req.dept._id)) throw httpError(409, `${req.body.regNo} is in another department's list.`);
  if (old?.department) throw httpError(409, `${req.body.regNo} (${old.name}) is already in the list.`);
  if (old) await Student.updateOne({ _id: old._id }, { $set: { ...req.body, department: req.dept._id } });
  else await Student.create({ ...req.body, department: req.dept._id });
  const courses = await syncDepartmentRosters(req.dept._id);
  res.status(201).json({ ok: true, message: `${req.body.name} added.${courses ? ` Added to the class lists of ${courses} course file(s).` : ''}` });
}));

async function ownStudent(req) {
  if (!isId(req.params.sid)) throw httpError(404, 'Student not found.');
  const s = await Student.findOne({ _id: req.params.sid, department: req.dept._id });
  if (!s) throw httpError(404, 'This student is not in this department\'s list.');
  return s;
}

router.patch('/students/:sid', studentsWrite, validate(studentBody.partial()), asyncHandler(async (req, res) => {
  const s = await ownStudent(req);
  if (req.body.regNo && req.body.regNo !== s.regNo && await Student.exists({ regNo: req.body.regNo })) throw httpError(409, `Another student already has register number ${req.body.regNo}.`);
  Object.assign(s, req.body);
  await s.save();
  const courses = await syncDepartmentRosters(req.dept._id);
  res.json({ ok: true, message: `Saved.${courses ? ` Class lists of ${courses} course file(s) updated.` : ''}` });
}));

/** A student with marks or in a course file is only marked "left" (their marks stay); others are removed. */
router.delete('/students/:sid', studentsWrite, asyncHandler(async (req, res) => {
  const s = await ownStudent(req);
  const used = await Mark.exists({ student: s._id }) || await Offering.exists({ 'students.student': s._id });
  if (used) { s.status = 'left'; await s.save(); return res.json({ ok: true, message: `${s.name} has marks or is in a course file, so the entry is kept and marked as left. New course files will not include them.` }); }
  await Student.deleteOne({ _id: s._id });
  res.json({ ok: true, message: `${s.name} removed from the list.` });
}));

/** The list of one batch as a file in the template's columns: edit it and upload it again. */
router.get('/students/export.csv', asyncHandler(async (req, res) => {
  const batch = String(req.query.batch || '');
  const list = (await Student.find({ department: req.dept._id, ...(batch ? { batch } : {}) }).lean()).sort((a, b) => (a.batch || '').localeCompare(b.batch || '') || (a.division || '').localeCompare(b.division || '') || byRoll(a, b));
  const body = list.map((s, i) => csvLine([i + 1, s.rollNo || '', s.srNo || '', s.regNo, s.name, s.batch || '', s.division || '', s.entry === 'lateral' ? 'Lateral' : 'Regular', s.email || '', s.phone || ''])).join('');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${`${req.dept.code}_students${batch ? `_${batch}` : ''}`.replace(/[^\w.-]+/g, '_')}.csv"`);
  res.send(`﻿${csvLine(LIST_COLUMNS)}${body}`);
}));

export default router;
