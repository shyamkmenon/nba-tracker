// Faculty semester reports (mounted at /api/faculty-reports).
//
// Each faculty member, each semester:  add activities with their documents → Submit,  or  confirm "nothing to report".
// Every activity's document goes into the evidence vault (pending verification) under its sub-criterion and file
// (P.21–P.24), so it shows in that criterion's workspace. The semester task T32 reminds the faculty on a schedule
// (30, 14, 7, 2 and 0 days before the due date, then overdue, then to the HoD) and is closed by the report.
//
//   GET    /mine                  my report for a semester (?cay=&term=), my activities, my NBA profile
//   PUT    /mine/profile          update my NBA profile (SAR Table 5A)
//   POST   /mine/activities       add an activity (multipart: category, data (JSON), files)
//   DELETE /mine/activities/:id   remove an activity (while the report is open)
//   POST   /mine/submit           { mode: 'submit' | 'nothing', confirm, note }
//   GET    /                      reviewers: every faculty member's report for a semester
//   POST   /:id/review            reviewers: { action: 'verify' | 'return', remarks }
//   POST   /remind                reviewers: remind everyone who has not reported yet
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Department, AcademicYear, Semester, User, Evidence, FacultyReport, FacultyActivity, Task, TaskTemplate
} from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole, canReviewDepartment } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { CATEGORIES, categoryOf, cleanActivity, activityTitle, reportAction, REPORT_TEXT } from '../services/faculty/categories.js';
import { saveFile } from '../services/storage.js';
import { notifyUser } from '../services/notify.js';
import { env } from '../config/env.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const TEMPLATE = 'T32';

const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => cb(ALLOWED.includes(file.mimetype) ? null : Object.assign(new Error(`Upload a PDF, image or Word file (${file.originalname} is not one).`), { status: 400 }), ALLOWED.includes(file.mimetype))
});

/** The semester asked for (?cay=&term=), else the semester running today, else the current year's odd semester. */
async function pickSemester(src) {
  const years = await AcademicYear.find().select('label isCurrent').lean();
  if (src.cay && ['odd', 'even'].includes(src.term)) return { cay: pickCay(src.cay, years), term: src.term };
  const today = new Date();
  const running = await Semester.findOne({ startDate: { $lte: today } }).sort({ startDate: -1 }).populate('academicYear', 'label').lean();
  if (running?.academicYear?.label) return { cay: pickCay(running.academicYear.label), term: running.term === 'EVEN' ? 'even' : 'odd' };
  return { cay: pickCay(src.cay, years), term: src.term === 'even' ? 'even' : 'odd' };
}

async function semesterDoc(dept, cay, term) {
  const years = await AcademicYear.find().select('label').lean();
  const y = years.find((x) => pickCay(x.label) === cay);
  if (!y) return null;
  const sems = await Semester.find({ academicYear: y._id, term: term.toUpperCase() }).populate('program', 'department').lean();
  return sems.find((s) => String(s.program?.department || '').toUpperCase() === String(dept?.code || '').toUpperCase()) || sems[0] || null;
}

async function myDept(user) {
  if (!user.departmentRef) throw httpError(400, 'Your account is not linked to a department yet. Ask the department admin to add you under Department set-up → Faculty.');
  const dept = await Department.findById(user.departmentRef).select('code name').lean();
  if (!dept) throw httpError(400, 'Your department was not found.');
  return dept;
}

/** Keep the T32 task of this semester in step with the report. */
async function syncTask(report, status, by) {
  const dept = await Department.findById(report.department).select('code').lean();
  const sem = await semesterDoc(dept, report.cay, report.term);
  const tpl = await TaskTemplate.findOne({ code: TEMPLATE }).select('_id').lean();
  if (!sem || !tpl) return;
  const to = { submitted: 'submitted', nothing: 'submitted', verified: 'verified', returned: 'rejected', open: 'in_progress' }[status];
  const tasks = await Task.find({ semester: sem._id, template: tpl._id, assignee: report.user, status: { $ne: 'archived' } });
  for (const t of tasks) {
    if (t.status === to) continue;
    t.history.push({ by, from: t.status, to, note: `semester report: ${REPORT_TEXT[status]}` });
    t.status = to; await t.save();
  }
}

const reportView = (r) => ({ _id: r?._id || null, status: r?.status || 'open', statusText: REPORT_TEXT[r?.status || 'open'], note: r?.note || '', remarks: r?.remarks || '', submittedAt: r?.submittedAt || null, verifiedAt: r?.verifiedAt || null });
const activityView = (a, evs = new Map()) => ({
  _id: a._id, category: a.category, code: a.code, title: a.title, date: a.date, data: a.data, createdAt: a.createdAt,
  evidence: (a.evidence || []).map((id) => evs.get(S(id))).filter(Boolean).map((e) => ({ _id: e._id, filename: e.filename, status: e.status, reviewNote: e.reviewNote || '' }))
});
async function evidenceMap(acts) {
  const ids = acts.flatMap((a) => a.evidence || []);
  const evs = ids.length ? await Evidence.find({ _id: { $in: ids } }).select('filename status reviewNote').lean() : [];
  return new Map(evs.map((e) => [S(e._id), e]));
}

const profileView = (u) => ({
  name: u.name, designation: u.designation || '', qualification: u.qualification || '', hasPhD: Boolean(u.hasPhD), joiningDate: u.joiningDate || null,
  ...(u.nbaProfile?.toObject ? u.nbaProfile.toObject() : (u.nbaProfile || {}))
});

// ------------------------------------------------------------------ my report

router.get('/mine', asyncHandler(async (req, res) => {
  const dept = await myDept(req.user);
  const { cay, term } = await pickSemester(req.query);
  const sem = await semesterDoc(dept, cay, term);
  const rep = await FacultyReport.findOne({ department: dept._id, user: req.user._id, cay, term }).lean();
  const acts = rep ? await FacultyActivity.find({ report: rep._id }).sort({ createdAt: 1 }).lean() : [];
  const evs = await evidenceMap(acts);
  const tpl = await TaskTemplate.findOne({ code: TEMPLATE }).select('offsetDays').lean();
  const due = sem?.lastWorkingDay ? new Date(new Date(sem.lastWorkingDay).getTime() + (tpl?.offsetDays ?? 3) * 86400e3) : null;
  const past = await FacultyReport.find({ department: dept._id, user: req.user._id }).select('cay term status').sort({ cay: -1, term: -1 }).limit(12).lean();
  const me = await User.findById(req.user._id).lean();
  res.json({
    cay, term, semester: sem ? { startDate: sem.startDate, lastWorkingDay: sem.lastWorkingDay, due } : null,
    report: reportView(rep), activities: acts.map((a) => activityView(a, evs)), categories: CATEGORIES,
    past: past.map((p) => ({ cay: p.cay, term: p.term, status: p.status, statusText: REPORT_TEXT[p.status] })),
    profile: profileView(me), department: { code: dept.code, name: dept.name }
  });
}));

const profileBody = z.object({
  designation: z.enum(['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other']).optional(),
  qualification: z.string().max(200).optional(), joiningDate: z.string().optional().nullable(),
  pan: z.string().max(12).optional(), apaarId: z.string().max(40).optional(),
  highestDegree: z.enum(['', 'Ph.D.', 'M.Tech / M.E.', 'Other PG', 'UG']).optional(), university: z.string().max(200).optional(),
  specialization: z.string().max(200).optional(), designationAtJoining: z.string().max(80).optional(), designatedOn: z.string().optional().nullable(), phdOn: z.string().optional().nullable(),
  association: z.enum(['', 'Regular', 'Contractual']).optional(), contractType: z.enum(['', 'Full time', 'Part time']).optional(), firstYearOnly: z.boolean().optional()
});

router.put('/mine/profile', validate(profileBody), asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id);
  const b = req.body;
  const date = (x) => (x ? new Date(x) : null);
  if (b.designation) u.designation = b.designation;
  if (b.qualification !== undefined) u.qualification = b.qualification;
  if (b.joiningDate !== undefined) u.joiningDate = date(b.joiningDate);
  const p = u.nbaProfile || {};
  for (const k of ['pan', 'apaarId', 'highestDegree', 'university', 'specialization', 'designationAtJoining', 'association', 'contractType', 'firstYearOnly']) if (b[k] !== undefined) p[k] = typeof b[k] === 'string' ? b[k].trim() : b[k];
  if (b.pan !== undefined) p.pan = b.pan.trim().toUpperCase();
  if (b.designatedOn !== undefined) p.designatedOn = date(b.designatedOn);
  if (b.phdOn !== undefined) p.phdOn = date(b.phdOn);
  p.updatedAt = new Date();
  u.nbaProfile = p;
  if (p.highestDegree) u.hasPhD = p.highestDegree === 'Ph.D.';
  await u.save();
  res.json({ ok: true, message: 'Your NBA profile is saved.' });
}));

router.post('/mine/activities', upload.array('files', 5), asyncHandler(async (req, res) => {
  const dept = await myDept(req.user);
  const { cay, term } = await pickSemester(req.body);
  const cat = categoryOf(req.body.category);
  if (!cat) throw httpError(400, 'Choose what kind of activity this is.');
  let raw = {};
  try { raw = JSON.parse(req.body.data || '{}'); } catch { throw httpError(400, 'The activity details could not be read.'); }
  const { data, errors } = cleanActivity(cat, raw);
  if (!req.files?.length) errors.push('Attach the document (certificate, letter, paper …) as proof.');
  if (errors.length) return res.status(400).json({ error: 'Not added yet.', errors });
  const rep = await FacultyReport.findOne({ department: dept._id, user: req.user._id, cay, term }) || new FacultyReport({ department: dept._id, user: req.user._id, cay, term });
  const step = reportAction(rep.status, 'add');
  if (step.error) throw httpError(400, step.error);
  if (!rep._id || rep.isNew) await rep.save();
  const sem = await semesterDoc(dept, cay, term);
  const title = activityTitle(cat, data);
  const evidence = [];
  for (const f of req.files) {
    const storageId = await saveFile({ buffer: f.buffer, filename: f.originalname, contentType: f.mimetype, metadata: { uploadedBy: S(req.user._id), kind: 'faculty-report' } });
    const ev = await Evidence.create({
      title: `${req.user.name}: ${cat.label} – ${title}`.slice(0, 300), type: 'Certificate', storageId, filename: f.originalname, contentType: f.mimetype, size: f.size,
      criterionCodes: cat.code ? [cat.code] : [], fileNo: cat.fileNo || undefined, semester: sem?._id, uploadedBy: req.user._id
    });
    evidence.push(ev._id);
  }
  const mainDate = data.date || data.from || '';
  await FacultyActivity.create({ report: rep._id, department: dept._id, user: req.user._id, cay, term, category: cat.key, code: cat.code, title, date: mainDate, data, evidence });
  if (rep.status === 'open') await syncTask(rep, 'open', req.user._id);
  res.status(201).json({ ok: true, message: `Added: ${cat.label}. The document is in the evidence vault${cat.code ? ` under ${cat.code}` : ''}, waiting for verification.` });
}));

router.delete('/mine/activities/:id', asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'Not found.');
  const a = await FacultyActivity.findOne({ _id: req.params.id, user: req.user._id });
  if (!a) throw httpError(404, 'Not found.');
  const rep = await FacultyReport.findById(a.report);
  const step = reportAction(rep?.status, 'add');
  if (step.error) throw httpError(400, step.error);
  await Evidence.updateMany({ _id: { $in: a.evidence }, status: 'pending' }, { $set: { isDeleted: true } });
  await FacultyActivity.deleteOne({ _id: a._id });
  res.json({ ok: true, message: 'Removed.' });
}));

router.post('/mine/submit', validate(z.object({ cay: z.string().optional(), term: z.enum(['odd', 'even']).optional(), mode: z.enum(['submit', 'nothing']), confirm: z.boolean().default(false), note: z.string().max(1000).default('') })), asyncHandler(async (req, res) => {
  const dept = await myDept(req.user);
  const { cay, term } = await pickSemester(req.body);
  const rep = await FacultyReport.findOne({ department: dept._id, user: req.user._id, cay, term }) || new FacultyReport({ department: dept._id, user: req.user._id, cay, term });
  const n = rep._id ? await FacultyActivity.countDocuments({ report: rep._id }) : 0;
  const step = reportAction(rep.status, req.body.mode, { activities: n, confirm: req.body.confirm });
  if (step.error) throw httpError(400, step.error);
  rep.status = step.status; rep.note = req.body.note; rep.submittedAt = new Date(); rep.remarks = '';
  rep.history.push({ by: req.user._id, action: step.status, note: req.body.mode === 'nothing' ? 'confirmed nothing to report' : `${n} activit${n === 1 ? 'y' : 'ies'}` });
  await rep.save();
  await syncTask(rep, step.status, req.user._id);
  res.json({ ok: true, message: step.status === 'nothing' ? 'Thank you. Your confirmation that there is nothing to report is recorded.' : `Your report with ${n} activit${n === 1 ? 'y' : 'ies'} is submitted for verification.` });
}));

// ------------------------------------------------------------------ reviewers

async function reviewScope(req, src) {
  const depts = await Department.find({ isActive: true }).select('code name').sort({ code: 1 }).lean();
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]?._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  if (!dept) throw httpError(400, 'No department is set up yet.');
  if (!canReviewDepartment(req.user, dept._id) && !hasAnyRole(req.user, [ROLES.PRINCIPAL, ROLES.IQAC])) throw httpError(403, 'Only the HoD, programme coordinator, OBE coordinator or department admin sees the faculty reports.');
  const { cay, term } = await pickSemester(src);
  return { dept, depts: hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) ? depts : [dept], cay, term, canReview: canReviewDepartment(req.user, dept._id) };
}

router.get('/', asyncHandler(async (req, res) => {
  const sc = await reviewScope(req, req.query);
  const [people, reps] = await Promise.all([
    User.find({ departmentRef: sc.dept._id, isActive: { $ne: false }, roles: ROLES.FACULTY }).select('name designation email').sort({ name: 1 }).lean(),
    FacultyReport.find({ department: sc.dept._id, cay: sc.cay, term: sc.term }).lean()
  ]);
  const acts = await FacultyActivity.find({ department: sc.dept._id, cay: sc.cay, term: sc.term }).sort({ createdAt: 1 }).lean();
  const evs = await evidenceMap(acts);
  const repOf = new Map(reps.map((r) => [S(r.user), r]));
  const sem = await semesterDoc(sc.dept, sc.cay, sc.term);
  const tpl = await TaskTemplate.findOne({ code: TEMPLATE }).select('offsetDays').lean();
  const due = sem?.lastWorkingDay ? new Date(new Date(sem.lastWorkingDay).getTime() + (tpl?.offsetDays ?? 3) * 86400e3) : null;
  const rows = people.map((u) => {
    const r = repOf.get(S(u._id));
    const mine = acts.filter((a) => S(a.user) === S(u._id));
    return { user: { _id: u._id, name: u.name, designation: u.designation }, report: reportView(r), activities: mine.map((a) => activityView(a, evs)) };
  });
  const counts = Object.fromEntries(Object.keys(REPORT_TEXT).map((k) => [k, rows.filter((x) => x.report.status === k).length]));
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c.key, acts.filter((a) => a.category === c.key).length]));
  res.json({ departments: sc.depts, department: S(sc.dept._id), cay: sc.cay, term: sc.term, due, rows, counts, byCategory, categories: CATEGORIES, statusText: REPORT_TEXT, canReview: sc.canReview });
}));

router.post('/:id/review', validate(z.object({ action: z.enum(['verify', 'return']), remarks: z.string().max(1000).default('') })), asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'Report not found.');
  const rep = await FacultyReport.findById(req.params.id);
  if (!rep) throw httpError(404, 'Report not found.');
  if (!canReviewDepartment(req.user, rep.department)) throw httpError(403, 'Only the HoD, programme coordinator, OBE coordinator or department admin verifies faculty reports.');
  if (S(rep.user) === S(req.user._id)) throw httpError(403, 'You cannot verify your own report.');
  const step = reportAction(rep.status, req.body.action, { remark: req.body.remarks });
  if (step.error) throw httpError(400, step.error);
  rep.status = step.status; rep.remarks = req.body.remarks.trim();
  if (step.status === 'verified') {
    rep.verifiedBy = req.user._id; rep.verifiedAt = new Date();
    const ids = (await FacultyActivity.find({ report: rep._id }).select('evidence').lean()).flatMap((a) => a.evidence);
    await Evidence.updateMany({ _id: { $in: ids }, status: 'pending' }, { $set: { status: 'verified', reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: 'Verified with the semester report' } });
  }
  rep.history.push({ by: req.user._id, action: step.status, note: rep.remarks });
  await rep.save();
  await syncTask(rep, step.status, req.user._id);
  const u = await User.findById(rep.user).select('_id email name').lean();
  await notifyUser(u, {
    type: step.status === 'verified' ? 'report_verified' : 'report_returned',
    title: step.status === 'verified' ? `Your ${rep.term} semester report (${rep.cay}) is verified` : `Your ${rep.term} semester report (${rep.cay}) needs a correction`,
    message: step.status === 'verified' ? `${req.user.name} verified your report.` : `${req.user.name}: ${rep.remarks}`,
    link: `/my-report?cay=${rep.cay}&term=${rep.term}`
  }).catch(() => {});
  res.json({ ok: true, message: step.status === 'verified' ? `${u?.name || 'The'} report is verified, with its documents.` : `Returned to ${u?.name || 'the faculty member'} with your remark.` });
}));

router.post('/remind', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), term: z.enum(['odd', 'even']).optional() })), asyncHandler(async (req, res) => {
  const sc = await reviewScope(req, req.body);
  if (!sc.canReview) throw httpError(403, 'Only the HoD, programme coordinator, OBE coordinator or department admin sends reminders.');
  const people = await User.find({ departmentRef: sc.dept._id, isActive: { $ne: false }, roles: ROLES.FACULTY }).select('_id email name').lean();
  const done = new Set((await FacultyReport.find({ department: sc.dept._id, cay: sc.cay, term: sc.term, status: { $in: ['submitted', 'nothing', 'verified'] } }).select('user').lean()).map((r) => S(r.user)));
  const todo = people.filter((u) => !done.has(S(u._id)));
  await Promise.all(todo.map((u) => notifyUser(u, {
    type: 'report_reminder', title: `Reminder: your ${sc.term} semester activity report (${sc.cay})`,
    message: `${req.user.name} reminds you to upload your activities of this semester with their documents, or to confirm that you have nothing to report.`,
    link: `/my-report?cay=${sc.cay}&term=${sc.term}`
  }).catch(() => {})));
  res.json({ ok: true, message: todo.length ? `Reminder sent to ${todo.length} faculty member${todo.length === 1 ? '' : 's'}.` : 'Everyone has already reported.' });
}));

export default router;
