import { Router } from 'express';
import { z } from 'zod';
import { Task, TASK_STATUSES } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { hasAnyRole, MANAGERS, ROLES } from '../utils/roles.js';
import { todayInZone, addDays } from '../utils/dates.js';
import { env } from '../config/env.js';

const router = Router();
const OPEN = ['not_started', 'in_progress', 'rejected'];

function filterFor(name) {
  const today = todayInZone(env.timezone);
  switch (name) {
    case 'week': return { status: { $in: OPEN }, dueDate: { $gte: today, $lte: addDays(today, 7) } };
    case 'overdue': return { status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lt: today } };
    case 'done': return { status: { $in: ['submitted', 'verified'] } };
    case 'open': return { status: { $in: OPEN } };
    default: return { status: { $ne: 'archived' } };
  }
}

/** My tasks. ?filter=all|week|overdue|done|open */
router.get('/mine', asyncHandler(async (req, res) => {
  const tasks = await Task.find({ assignee: req.user._id, ...filterFor(req.query.filter) }).sort({ dueDate: 1 }).limit(500);
  res.json(tasks);
}));

/** Everyone's tasks (HoD, coordinator, principal). ?semester=&status=&assignee=&filter= */
router.get('/', asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, [...MANAGERS, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.CRITERION_OWNER])) throw httpError(403, 'You can only see your own tasks.');
  const q = filterFor(req.query.filter);
  if (req.query.semester) q.semester = req.query.semester;
  if (req.query.assignee) q.assignee = req.query.assignee;
  if (req.query.status && TASK_STATUSES.includes(req.query.status)) q.status = req.query.status;
  if (req.query.criterion) q.criterionCodes = req.query.criterion;
  res.json(await Task.find(q).populate('assignee', 'name email').sort({ dueDate: 1 }).limit(1000));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const t = await Task.findById(req.params.id).populate('assignee', 'name email').populate('comments.user', 'name');
  if (!t) throw httpError(404, 'Task not found.');
  const mine = String(t.assignee?._id) === String(req.user._id);
  if (!mine && !hasAnyRole(req.user, [...MANAGERS, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.CRITERION_OWNER])) throw httpError(403, 'Not your task.');
  res.json(t);
}));

/**
 * Change status. The owner can move between not_started / in_progress / submitted.
 * Only verifying evidence (see evidence routes) or a manager sets "verified".
 */
router.patch('/:id/status', validate(z.object({ status: z.enum(TASK_STATUSES), note: z.string().max(500).optional() })), asyncHandler(async (req, res) => {
  const t = await Task.findById(req.params.id);
  if (!t) throw httpError(404, 'Task not found.');
  const mine = String(t.assignee) === String(req.user._id);
  const manager = hasAnyRole(req.user, MANAGERS);
  const ownerAllowed = ['not_started', 'in_progress', 'submitted'];
  if (!manager && !(mine && ownerAllowed.includes(req.body.status))) throw httpError(403, 'You cannot set this status.');
  t.history.push({ by: req.user._id, from: t.status, to: req.body.status, note: req.body.note });
  t.status = req.body.status;
  await t.save();
  res.json(t);
}));

/** Managers can move a due date or hand a task to someone else. */
router.patch('/:id', validate(z.object({ dueDate: z.coerce.date().optional(), assignee: z.string().optional(), note: z.string().optional() })), asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, MANAGERS)) throw httpError(403, 'Only the HoD or coordinator can change this.');
  const t = await Task.findById(req.params.id);
  if (!t) throw httpError(404, 'Task not found.');
  if (req.body.dueDate) { t.dueDate = req.body.dueDate; t.sentKeys = []; t.redFlag = false; }
  if (req.body.assignee) t.assignee = req.body.assignee;
  t.history.push({ by: req.user._id, from: t.status, to: t.status, note: req.body.note || 'due date / owner changed' });
  await t.save();
  res.json(t);
}));

router.post('/:id/comments', validate(z.object({ text: z.string().min(1).max(1000) })), asyncHandler(async (req, res) => {
  const t = await Task.findById(req.params.id);
  if (!t) throw httpError(404, 'Task not found.');
  t.comments.push({ user: req.user._id, text: req.body.text });
  await t.save();
  res.status(201).json(t.comments.at(-1));
}));

export default router;
