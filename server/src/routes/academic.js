// Programmes, academic years, semesters, and creating a semester's tasks.
import { Router } from 'express';
import { z } from 'zod';
import { Program, AcademicYear, Semester, TaskTemplate, Task, User, Department, Offering } from '../models/index.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { MANAGERS, ROLES } from '../utils/roles.js';
import { yearOfferingCount } from '../services/obe/usage.js';
import { planSemesterTasks } from '../services/taskEngine.js';
import { planObeTasks, OBE_COVERED_TEMPLATES } from '../services/obe/nbaLink.js';
import { applicableAkeys, offeringTemplate } from '../services/obe/checklist.js';
import { noOutcomeDepartments } from '../services/obe/deptFlags.js';
import { ACTIVITY_KEYS, ACTIVITY_LABEL } from '../services/obe/activities.js';

/** The OBE course files of a semester: same academic year and odd/even term, in the programme's department. */
async function semesterOfferings(semester) {
  const program = await Program.findById(semester.program).select('department').lean();
  const dept = program ? await Department.findOne({ code: String(program.department || '').toUpperCase() }).select('_id').lean() : null;
  if (!dept) return [];
  const list = await Offering.find({ department: dept._id, academicYear: semester.academicYear._id ?? semester.academicYear, term: semester.term.toLowerCase() })
    .populate('course', 'code name').populate('category', 'template').select('course category templateSnapshot coordinator divisions').lean();
  const noPso = (await noOutcomeDepartments()).has(String(dept._id));
  return list.map((o) => ({
    _id: o._id, code: o.course?.code || '', name: o.course?.name || '', coordinator: o.coordinator || null,
    divisions: o.divisions.map((d) => ({ letter: d.letter, faculty: d.faculty || null })),
    applicable: applicableAkeys(ACTIVITY_KEYS, offeringTemplate(o.templateSnapshot, o.category?.template), o.divisions.length, { noPso }),
    labels: ACTIVITY_LABEL
  }));
}

import { notifyUser } from '../services/notify.js';
import { todayInZone } from '../utils/dates.js';
import { env } from '../config/env.js';
const router = Router();
const manage = authorize(...MANAGERS);

// ---------- Programmes ----------
router.get('/programs', asyncHandler(async (_req, res) => res.json(await Program.find().sort({ code: 1 }))));
router.post('/programs', manage, validate(z.object({
  code: z.string().min(2), name: z.string().min(2), degree: z.string().default('B.Tech'), department: z.string().default('CSE'),
  intake: z.number().int().min(0).default(0), lateralIntake: z.number().int().min(0).default(0), startYear: z.number().int().optional()
})), asyncHandler(async (req, res) => res.status(201).json(await Program.create(req.body))));

// ---------- Academic years ----------
router.get('/academic-years', asyncHandler(async (_req, res) => res.json(await AcademicYear.find().sort({ startDate: -1 }))));
router.post('/academic-years', manage, validate(z.object({
  label: z.string().regex(/^\d{4}-\d{2}$/, 'Use the form 2026-27'), startDate: z.coerce.date(), endDate: z.coerce.date(), isCurrent: z.boolean().default(false)
})), asyncHandler(async (req, res) => {
  if (req.body.isCurrent) await AcademicYear.updateMany({}, { isCurrent: false });
  res.status(201).json(await AcademicYear.create(req.body));
}));

router.patch('/academic-years/:id/current', authorize(...MANAGERS, ROLES.SUPERADMIN), asyncHandler(async (req, res) => {
  const y = await AcademicYear.findById(req.params.id);
  if (!y) throw httpError(404, 'Academic year not found.');
  await AcademicYear.updateMany({}, { isCurrent: false });
  y.isCurrent = true;
  await y.save();
  res.json({ ok: true, message: `${y.label} is now the current academic year.` });
}));

router.delete('/academic-years/:id', authorize(...MANAGERS, ROLES.SUPERADMIN), asyncHandler(async (req, res) => {
  const y = await AcademicYear.findById(req.params.id);
  if (!y) throw httpError(404, 'Academic year not found.');
  if (y.isCurrent) throw httpError(400, 'The current year cannot be deleted. Make another year current first.');
  if (await yearOfferingCount(y._id) || await Semester.exists({ academicYear: y._id })) throw httpError(400, 'This year has course offerings or semesters, so it cannot be deleted.');
  await y.softDelete();
  res.json({ ok: true, message: `${y.label} deleted.` });
}));

// ---------- Semesters ----------
const semesterBody = z.object({
  program: z.string(),
  academicYear: z.string(),
  term: z.enum(['ODD', 'EVEN']),
  startDate: z.coerce.date(),
  midTermDate: z.coerce.date().optional(),
  lastWorkingDay: z.coerce.date().optional(),
  resultDate: z.coerce.date().optional(),
  status: z.enum(['PLANNED', 'RUNNING', 'CLOSED']).optional()
});

router.get('/semesters', asyncHandler(async (_req, res) => {
  res.json(await Semester.find().populate('academicYear program').sort({ startDate: -1 }));
}));

router.post('/semesters', manage, validate(semesterBody), asyncHandler(async (req, res) => {
  res.status(201).json(await Semester.create(req.body));
}));

router.patch('/semesters/:id', manage, validate(semesterBody.partial().omit({ program: true, academicYear: true, term: true })), asyncHandler(async (req, res) => {
  const s = await Semester.findById(req.params.id);
  if (!s) throw httpError(404, 'Semester not found.');
  Object.assign(s, req.body);
  await s.save();
  res.json(s);
}));

/**
 * Create (or top up) the semester's tasks from the templates.
 * Safe to run again after dates change or new templates are added: existing tasks are kept and
 * only missing ones are created. A task that was never started and is no longer in the plan
 * (because its date moved or its template was archived) is archived, and a new one is made.
 */
router.post('/semesters/:id/generate-tasks', manage, asyncHandler(async (req, res) => {
  const semester = await Semester.findById(req.params.id).populate('academicYear');
  if (!semester) throw httpError(404, 'Semester not found.');
  const [allTemplates, users] = await Promise.all([TaskTemplate.find({ isActive: true }), User.find({ isActive: true })]);

  // Course files of this semester (OBE): their steps become tasks, and replace the general course-faculty templates.
  const offerings = await semesterOfferings(semester);
  const templates = offerings.length ? allTemplates.filter((t) => !OBE_COVERED_TEMPLATES.includes(t.code)) : allTemplates;
  const { plans, skipped, unassigned } = planSemesterTasks({
    semester: semester.toObject({ virtuals: true }), academicYear: semester.academicYear, templates, users
  });
  if (offerings.length) {
    for (const t of allTemplates.filter((x) => OBE_COVERED_TEMPLATES.includes(x.code))) skipped.push({ template: t.code, reason: 'done through the course files (OBE)' });
    const obe = planObeTasks({ semester: semester.toObject({ virtuals: true }), academicYear: semester.academicYear, offerings });
    plans.push(...obe.plans.map((p) => ({ ...p, template: null })));
    skipped.push(...obe.skipped);
  }

  // A semester that has already ended (entering past data): its tasks are catch-up work. With a catch-up date,
  // every task is due on that date and the reminders count down to it; without one, the tasks are quiet (no reminders,
  // no escalation, not counted as overdue). The original due date is kept on each task for the record.
  const today = todayInZone(env.timezone);
  const ended = semester.lastWorkingDay && new Date(semester.lastWorkingDay) < today;
  let catchUpBy = null;
  if (req.body?.catchUpBy) {
    catchUpBy = new Date(`${String(req.body.catchUpBy).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(catchUpBy.getTime()) || catchUpBy < today) throw httpError(400, 'The catch-up date must be today or later.');
  }
  if (ended) {
    for (const p of plans) {
      p.catchUp = true; p.originalDue = p.dueDate;
      if (catchUpBy) { p.dueDate = catchUpBy > p.dueDate ? catchUpBy : p.dueDate; p.quiet = false; } else p.quiet = true;
    }
    semester.catchUpBy = catchUpBy;
  }

  const keys = plans.map((p) => p.key);
  const stale = await Task.find({ semester: semester._id, status: 'not_started', $or: [{ template: { $ne: null } }, { 'source.kind': 'obe' }], key: { $nin: keys } });
  for (const t of stale) {
    t.history.push({ by: req.user._id, from: t.status, to: 'archived', note: 'no longer in plan (date or template changed)' });
    t.status = 'archived';
    t.key = `${t.key}:archived:${Date.now()}`; // frees the key in case the old date comes back
    await t.save();
  }

  let created = 0;
  const reportTpl = allTemplates.find((t) => t.code === 'T32');
  const opened = [];   // faculty whose semester report task is new: tell them it is open
  for (const { key, ...p } of plans) {
    const r = await Task.updateOne(
      { key },
      { $setOnInsert: { ...p, semester: semester._id, status: 'not_started', history: [{ by: req.user._id, to: 'not_started', note: 'created from template' }] } },
      { upsert: true }
    );
    if (r.upsertedCount) { created += 1; if (reportTpl && String(p.template) === String(reportTpl._id)) opened.push(p); }
  }
  for (const p of opened.filter((x) => !x.quiet)) {
    const u = users.find((x) => String(x._id) === String(p.assignee));
    if (u) await notifyUser(u, { type: 'report_open', title: 'Your semester activity report is open', message: `Add your activities of this semester (FDPs, MOOCs, publications, memberships …) with their documents as they happen, or confirm at the end that there is nothing to report. Due ${p.dueDate.toISOString().slice(0, 10)}.`, link: p.link || '/my-report' }).catch(() => {});
  }
  semester.tasksGeneratedAt = new Date();
  await semester.save();
  // tasks that already exist keep their status, but follow a changed due date, link or assignee of a course file
  for (const p of plans.filter((x) => x.source?.kind === 'obe')) {
    await Task.updateOne({ key: p.key, status: { $in: ['not_started', 'in_progress', 'rejected'] } }, { $set: { dueDate: p.dueDate, assignee: p.assignee, link: p.link, title: p.title } });
  }
  // catch-up: tasks that were already there follow a new catch-up date (or become quiet)
  if (ended) {
    for (const p of plans) await Task.updateOne({ key: p.key, status: { $in: ['not_started', 'in_progress', 'rejected'] } }, { $set: { dueDate: p.dueDate, quiet: p.quiet, catchUp: true, originalDue: p.originalDue } });
  }
  res.json({ catchUp: Boolean(ended), quiet: Boolean(ended && !catchUpBy), catchUpBy, planned: plans.length, created, alreadyThere: plans.length - created, archived: stale.length, skipped, unassigned, courseFiles: offerings.length });
}));

export default router;
