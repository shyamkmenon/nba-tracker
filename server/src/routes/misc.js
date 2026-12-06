// Notifications, dashboard summary, audit log, and a manual "run reminders now" for admins.
import { Router } from 'express';
import { Notification, Task, Evidence, AuditLog, Criterion, AcademicYear, Offering } from '../models/index.js';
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

/**
 * Phase 1 dashboard: task and evidence counts.
 * (Marks per criterion and the 6-year conditions come in Phase 3 with the score predictor.)
 */
router.get('/dashboard/summary', asyncHandler(async (req, res) => {
  const today = todayInZone(env.timezone);
  const week = addDays(today, 7);
  const me = req.user._id;
  const [myOpen, myOverdue, myWeek, deptOverdue, redFlags, evTotal, evVerified, evPending, byCriterion, criteria] = await Promise.all([
    Task.countDocuments({ assignee: me, status: { $in: OPEN } }),
    Task.countDocuments({ assignee: me, status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lt: today } }),
    Task.countDocuments({ assignee: me, status: { $in: OPEN }, dueDate: { $gte: today, $lte: week } }),
    Task.countDocuments({ status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lt: today } }),
    Task.countDocuments({ status: { $in: OPEN }, redFlag: true }),
    Evidence.countDocuments(),
    Evidence.countDocuments({ status: 'verified' }),
    Evidence.countDocuments({ status: 'pending' }),
    Evidence.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      { $unwind: '$criterionCodes' },
      { $group: { _id: '$criterionCodes', total: { $sum: 1 }, verified: { $sum: { $cond: [{ $eq: ['$status', 'verified'] }, 1, 0] } } } }
    ]),
    Criterion.find({ level: 'sub' }).select('code parentCode').lean()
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

  // OBE course files of the current year (all departments the user can see are counted together)
  const year = await AcademicYear.findOne({ isCurrent: true }).select('_id label').lean();
  let obe = null;
  if (year) {
    const q = { academicYear: year._id };
    if (!req.user.roles.some((r) => ['superadmin', 'principal'].includes(r)) && req.user.departmentRef) q.department = req.user.departmentRef;
    const offs = await Offering.find(q).select('checklist').lean();
    obe = {
      year: year.label, courseFiles: offs.length,
      complete: offs.filter((o) => (o.checklist || []).some((r) => r.akey === 'improvement' && ['submitted', 'approved'].includes(r.status))).length,
      waitingReview: offs.reduce((a, o) => a + (o.checklist || []).filter((r) => r.status === 'submitted').length, 0),
      myOpenSteps: await Task.countDocuments({ assignee: me, 'source.kind': 'obe', status: { $in: OPEN } })
    };
  }
  res.json({
    obe,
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
