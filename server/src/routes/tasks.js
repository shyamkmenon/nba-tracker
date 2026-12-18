import { Router } from 'express';
import { z } from 'zod';
import { Task, TASK_STATUSES, Criterion, CriterionTeam, NbaWorkspace, ActionReport, User } from '../models/index.js';
import { scope } from './nbaWork.js';
import { can } from '../services/permissions.js';
import { notifyUser } from '../services/notify.js';
import { effectiveDeadline, teamRole } from '../services/nba/teams.js';
import { STATUS_TEXT } from '../services/nba/workspace.js';
import { pickCay } from '../services/nba/years.js';
import { nbaItem, critItem, taskItem, atrItem, inCriteria, sortItems, cleanManual, KIND_TEXT } from '../services/taskBoard.js';
import crypto from 'node:crypto';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { hasAnyRole, MANAGERS, ROLES } from '../utils/roles.js';
import { todayInZone, addDays } from '../utils/dates.js';
import { env } from '../config/env.js';
import { noOutcomeDepartments } from '../services/obe/deptFlags.js';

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

const S = (x) => String(x?._id ?? x ?? '');

/**
 * R8: the task board. Lists for the tabs:
 *   mine        everything given to me (sub-criteria I own, criteria I coordinate, course-file / semester tasks,
 *               tasks given by hand, ATR actions)
 *   criterion   all the work of the criteria I coordinate (criterion coordinators)
 *   department  all the work of the department (PC / HoD / dept admin, and the institute-level viewers)
 *   byme        tasks I gave by hand
 */
router.get('/board', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const me = S(req.user._id);
  const today = todayInZone(env.timezone);
  const deptId = sc.dept._id;
  const [people, crits, teams, wss] = await Promise.all([
    User.find({ departmentRef: deptId, isActive: { $ne: false } }).select('name designation').sort({ name: 1 }).lean(),
    Criterion.find({ isActive: { $ne: false } }).sort({ order: 1 }).select('code title level parentCode').lean(),
    CriterionTeam.find({ department: deptId, cay: sc.cay }).lean(),
    NbaWorkspace.find({ department: deptId, cay: sc.cay }).select('code owner status deadline').lean()
  ]);
  const ids = people.map((p) => p._id);
  const [tasks, atrs] = await Promise.all([
    Task.find({ status: { $ne: 'archived' }, $or: [{ assignee: { $in: ids } }, { department: deptId }, { assignee: req.user._id }, { createdBy: req.user._id }] })
      .sort({ dueDate: 1 }).limit(3000).lean(),
    ActionReport.find({ department: deptId, cay: sc.cay }).select('cay term kind rows').lean()
  ]);
  const extra = [...tasks.map((t) => t.createdBy), ...tasks.map((t) => t.assignee)].map(S).filter((x) => x && !people.some((p) => S(p._id) === x));
  const others = extra.length ? await User.find({ _id: { $in: [...new Set(extra)] } }).select('name').lean() : [];
  const names = new Map([...people, ...others].map((p) => [S(p._id), p.name]));

  const teamOf = new Map(teams.map((t) => [t.code, t]));
  const wsOf = new Map(wss.map((w) => [w.code, w]));
  const nba = []; const critRows = [];
  // A first-year department has no SAR of its own, so it carries no NBA criteria rows.
  const noNba = (await noOutcomeDepartments()).has(S(deptId));
  for (const c of noNba ? [] : crits.filter((x) => x.level === 'criterion')) {
    const team = teamOf.get(c.code);
    const subs = crits.filter((x) => x.parentCode === c.code).map((sub) => {
      const ws = wsOf.get(sub.code);
      return nbaItem({ sub, ws, team, effective: effectiveDeadline(ws?.deadline, team?.deadline), statusText: STATUS_TEXT, cay: sc.cay, today, names });
    });
    nba.push(...subs);
    critRows.push(critItem({ crit: c, team, subItems: subs, cay: sc.cay, today, names }));
  }
  const taskRows = tasks.map((t) => taskItem(t, { today, names, me }));
  const atrRows = atrs.flatMap((a) => (a.rows || []).filter((r) => r.responsible && !r.dropped).map((r) => atrItem(a, r, { today, names })));

  const myCrits = new Set(teams.filter((t) => teamRole(t, me) === 'coordinator').map((t) => t.code));
  const mine = [
    ...nba.filter((x) => x.owner?._id === me), ...critRows.filter((x) => myCrits.has(x.code)),
    ...taskRows.filter((x) => x.owner?._id === me), ...atrRows.filter((x) => x.owner?._id === me)
  ];
  const inDept = (x) => !x.owner || names.has(x.owner._id);
  const criterion = myCrits.size ? [...critRows.filter((x) => myCrits.has(x.code)), ...nba.filter((x) => myCrits.has(x.crit)),
    ...taskRows.filter((x) => x.kind !== 'obe' && inCriteria(x, myCrits) && inDept(x)), ...atrRows.filter((x) => myCrits.has(x.crit))] : null;
  const seeAll = sc.isReviewer || sc.viewAll;
  const department = seeAll ? [...critRows, ...nba, ...taskRows.filter(inDept), ...atrRows] : null;
  const mayAssign = can(req.user, 'tasks', 'assign', deptId);
  const byme = taskRows.filter((x) => x.kind === 'manual' && x.createdBy?._id === me);

  const years = [...new Set([...sc.yearDocs.map((y) => pickCay(y.label)), sc.cay, pickCay(null)])].sort().reverse();
  res.json({
    department: S(deptId), departments: sc.depts, cay: sc.cay, years, me,
    tabs: { mine: sortItems(mine), criterion: criterion && sortItems(criterion), department: department && sortItems(department), byme: mayAssign || byme.length ? sortItems(byme) : null },
    myCriteria: [...myCrits].sort(),
    can: { assign: mayAssign, verify: sc.isReviewer },
    people: people.map((p) => ({ _id: S(p._id), name: p.name, designation: p.designation || '' })),
    criteria: noNba ? [] : crits.filter((c) => c.level === 'sub').map((c) => ({ code: c.code, title: c.title })),
    kindText: KIND_TEXT
  });
}));

/** R8: HoD / PC / OBE coordinator (access matrix 'tasks' → 'assign') give an NBA or OBE task to faculty. */
router.post('/manual', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body || {});
  if (!can(req.user, 'tasks', 'assign', sc.dept._id)) throw httpError(403, 'You cannot give tasks in this department. (Access control: "Tasks made by hand".)');
  const people = await User.find({ departmentRef: sc.dept._id, isActive: { $ne: false } }).select('_id email name').lean();
  const c = cleanManual(req.body || {}, people.map((p) => p._id));
  if (c.error) throw httpError(400, c.error);
  const group = crypto.randomBytes(6).toString('hex');
  const made = [];
  for (const a of c.assignees) {
    made.push(await Task.create({
      key: `manual:${group}:${a}`, title: c.title, description: c.description, category: c.category, criterionCodes: c.criterionCodes,
      dueDate: c.dueDate, assignee: a, link: c.link, createdBy: req.user._id, department: sc.dept._id,
      source: { kind: 'manual' }, history: [{ by: req.user._id, to: 'not_started', note: 'task given' }]
    }));
    const u = people.find((p) => S(p._id) === a);
    if (u && S(u._id) !== S(req.user._id)) {
      await notifyUser(u, { type: 'task_assigned', title: `New ${c.category} task: ${c.title}`, message: `${req.user.name} gave you a task, due ${String(req.body.dueDate).slice(0, 10)}.${c.description ? ` ${c.description.slice(0, 200)}` : ''}`, link: '/tasks' }).catch(() => {});
    }
  }
  res.status(201).json({ ok: true, message: `Task given to ${made.length} faculty member${made.length === 1 ? '' : 's'}.`, ids: made.map((t) => S(t._id)) });
}));

/** May this user manage this task (verify, return, change, archive)? Managers; the person who gave it; task givers of its department. */
function mayManage(user, t) {
  if (hasAnyRole(user, MANAGERS)) return true;
  if (t.createdBy && S(t.createdBy) === S(user._id)) return true;
  return Boolean(t.department && can(user, 'tasks', 'assign', t.department));
}

router.get('/:id', asyncHandler(async (req, res) => {
  const t = await Task.findById(req.params.id).populate('assignee', 'name email').populate('comments.user', 'name');
  if (!t) throw httpError(404, 'Task not found.');
  const mine = String(t.assignee?._id) === String(req.user._id) || S(t.createdBy) === S(req.user._id);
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
  const manager = mayManage(req.user, t);
  const ownerAllowed = ['not_started', 'in_progress', 'submitted'];
  if (!manager && !(mine && ownerAllowed.includes(req.body.status))) throw httpError(403, 'You cannot set this status.');
  t.history.push({ by: req.user._id, from: t.status, to: req.body.status, note: req.body.note });
  t.status = req.body.status;
  await t.save();
  res.json(t);
}));

/** Managers can move a due date or hand a task to someone else. */
router.patch('/:id', validate(z.object({ dueDate: z.coerce.date().optional(), assignee: z.string().optional(), note: z.string().optional() })), asyncHandler(async (req, res) => {
  const t = await Task.findById(req.params.id);
  if (!t) throw httpError(404, 'Task not found.');
  if (!mayManage(req.user, t)) throw httpError(403, 'Only the HoD, the coordinator or the person who gave the task can change this.');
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
