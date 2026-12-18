// Notifications, dashboard summary, audit log, and a manual "run reminders now" for admins.
import { Router } from 'express';
import { Notification, Task, Evidence, AuditLog, Criterion, AcademicYear, Semester, Offering, NbaWorkspace } from '../models/index.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/common.js';
import { ROLES, MANAGERS } from '../utils/roles.js';
import { runReminders } from '../services/reminderJob.js';
import { todayInZone, addDays } from '../utils/dates.js';
import { env } from '../config/env.js';

const router = Router();
const OPEN = ['not_started', 'in_progress', 'rejected'];

router.get('/notifications', asyncHandler(async (req, res) => {
  const items = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
  const unread = await Notification.countDocuments({ user: req.user._id, readAt: null });
  res.json({ items, unread });
}));

router.patch('/notifications/:id/read', asyncHandler(async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { readAt: new Date() });
  res.json({ ok: true });
}));

router.post('/notifications/read-all', asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() });
  res.json({ ok: true });
}));

// "2026-27", "2026–2027", "2026/27" → 2026
const startOf = (label) => { const m = /^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/.exec(String(label || '').trim()); return m ? Number(m[1]) : null; };
const labelOf = (y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

/**
 * The work of one academic year (the CAY chosen in the top bar; default: the current year): the tasks of its
 * semesters and course files (a task with neither counts by its due date), the evidence of those semesters and tasks
 * (else by upload date), the NBA criterion workspaces of that CAY and its OBE course files.
 */
async function yearScope(cayParam) {
  const years = await AcademicYear.find().select('label isCurrent startDate endDate').lean();
  const cur = years.find((y) => y.isCurrent);
  const s = startOf(cayParam) ?? startOf(cur?.label) ?? (() => { const d = new Date(); return d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1; })();
  const doc = years.find((y) => startOf(y.label) === s) || null;
  const from = doc?.startDate ? new Date(doc.startDate) : new Date(Date.UTC(s, 5, 1));
  const to = doc?.endDate ? new Date(new Date(doc.endDate).getTime() + 86400000) : new Date(Date.UTC(s + 1, 5, 1));
  const sems = doc ? (await Semester.find({ academicYear: doc._id }).select('_id').lean()).map((x) => x._id) : [];
  const offs = doc ? (await Offering.find({ academicYear: doc._id }).select('_id').lean()).map((x) => x._id) : [];
  const task = { $or: [{ semester: { $in: sems } }, { 'source.offering': { $in: offs } }, { semester: null, 'source.offering': null, dueDate: { $gte: from, $lt: to } }] };
  return { cay: labelOf(s), doc, isCurrent: Boolean(doc?.isCurrent) || (!cur && !doc), from, to, sems, task };
}

/** Dashboard: tasks, evidence, NBA workspaces and OBE course files of the chosen CAY. */
router.get('/dashboard/summary', asyncHandler(async (req, res) => {
  const today = todayInZone(env.timezone);
  const week = addDays(today, 7);
  const me = req.user._id;
  const y = await yearScope(req.query.cay);
  const T = (q) => ({ $and: [y.task, q] });
  const yearTasks = await Task.find(y.task).select('_id').lean();
  const ev = { isDeleted: { $ne: true }, $or: [{ semester: { $in: y.sems } }, { task: { $in: yearTasks.map((t) => t._id) } }, { semester: null, task: null, createdAt: { $gte: y.from, $lt: y.to } }] };
  const E = (q) => ({ $and: [ev, q] });
  const wsQ = { cay: y.cay, ...(req.user.departmentRef && !req.user.roles.some((r) => ['superadmin', 'principal'].includes(r)) ? { department: req.user.departmentRef } : {}) };
  const [myOpen, myOverdue, myWeek, deptOverdue, redFlags, evTotal, evVerified, evPending, byCriterion, criteria, wsAll, wsMine] = await Promise.all([
    Task.countDocuments(T({ assignee: me, status: { $in: OPEN } })),
    Task.countDocuments(T({ assignee: me, status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lt: today } })),
    Task.countDocuments(T({ assignee: me, status: { $in: OPEN }, dueDate: { $gte: today, $lte: week } })),
    Task.countDocuments(T({ status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lt: today } })),
    Task.countDocuments(T({ status: { $in: OPEN }, redFlag: true })),
    Evidence.countDocuments(ev),
    Evidence.countDocuments(E({ status: 'verified' })),
    Evidence.countDocuments(E({ status: 'pending' })),
    Evidence.aggregate([
      { $match: ev },
      { $unwind: '$criterionCodes' },
      { $group: { _id: '$criterionCodes', total: { $sum: 1 }, verified: { $sum: { $cond: [{ $eq: ['$status', 'verified'] }, 1, 0] } } } }
    ]),
    Criterion.find({ level: 'sub' }).select('code parentCode').lean(),
    NbaWorkspace.find(wsQ).select('status').lean(),
    NbaWorkspace.find({ ...wsQ, owner: me }).select('status').lean()
  ]);

  // Roll evidence counts up from sub-criteria (2.2) to criteria (C2).
  const parentOf = new Map(criteria.map((c) => [c.code, c.parentCode]));
  const perCriterion = {};
  for (const row of byCriterion) {
    // "3.1 A", "3.1A" and "3.1" all belong to sub-criterion 3.1, which belongs to C3.
    const sub = String(row._id).match(/^\d+(\.\d+)*/)?.[0];
    const top = parentOf.get(sub) || 'Other';
    perCriterion[top] = perCriterion[top] || { total: 0, verified: 0 };
    perCriterion[top].total += row.total;
    perCriterion[top].verified += row.verified;
  }
  const count = (list) => list.reduce((a, w) => ({ ...a, [w.status]: (a[w.status] || 0) + 1 }), {});

  // OBE course files of the year (all departments the user can see are counted together)
  let obe = null;
  if (y.doc) {
    const q = { academicYear: y.doc._id };
    if (!req.user.roles.some((r) => ['superadmin', 'principal'].includes(r)) && req.user.departmentRef) q.department = req.user.departmentRef;
    const offs = await Offering.find(q).select('_id checklist').lean();
    obe = {
      year: y.doc.label, courseFiles: offs.length,
      complete: offs.filter((o) => (o.checklist || []).some((r) => r.akey === 'improvement' && ['submitted', 'approved'].includes(r.status))).length,
      waitingReview: offs.reduce((a, o) => a + (o.checklist || []).filter((r) => r.status === 'submitted').length, 0),
      myOpenSteps: await Task.countDocuments({ assignee: me, 'source.kind': 'obe', 'source.offering': { $in: offs.map((o) => o._id) }, status: { $in: OPEN } })
    };
  }
  res.json({
    cay: y.cay, isCurrent: y.isCurrent, known: Boolean(y.doc),
    obe,
    nba: { total: wsAll.length, byStatus: count(wsAll), mine: wsMine.length, mineByStatus: count(wsMine) },
    me: { open: myOpen, overdue: myOverdue, dueThisWeek: myWeek },
    department: { overdue: deptOverdue, redFlags, evidence: { total: evTotal, verified: evVerified, pending: evPending } },
    evidenceByCriterion: perCriterion
  });
}));

router.get('/audit', authorize(...MANAGERS, ROLES.PRINCIPAL, ROLES.IQAC), asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.collection) q.collectionName = req.query.collection;
  res.json(await AuditLog.find(q).populate('user', 'name').sort({ at: -1 }).limit(200));
}));

router.post('/admin/run-reminders', authorize(ROLES.SUPERADMIN), asyncHandler(async (_req, res) => {
  res.json(await runReminders());
}));

export default router;
