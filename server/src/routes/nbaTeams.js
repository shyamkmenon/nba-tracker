// R2: QAR roles and deadlines for one department and CAY.
//   GET  /api/nba-teams                 every criterion: its team, deadline, and its sub-criteria (owner, deadline, status)
//   PUT  /api/nba-teams/:code           team of a criterion (coordinator, members) and / or its deadline
//   PUT  /api/nba-teams/:code/subs      owners and deadlines of the criterion's sub-criteria (criterion coordinator)
//   POST /api/nba-teams/copy-previous   copy the coordinators and members of the year before (no deadlines)
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Criterion, CriterionTeam, NbaWorkspace, User } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { scope } from './nbaWork.js';
import { canSetTeams, canSetCriterionDeadlines, teamRole, cleanTeam, effectiveDeadline, subDeadlineProblem, criterionOf } from '../services/nba/teams.js';
import { STATUS_TEXT } from '../services/nba/workspace.js';
import { notifyUser } from '../services/notify.js';
import { shift } from '../services/nba/years.js';
import { toDateOnly, isoDay, diffDays, todayInZone } from '../utils/dates.js';
import { env } from '../config/env.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const person = (u) => (u ? { _id: S(u._id), name: u.name, designation: u.designation || '' } : null);

/** '' or null → null; 'yyyy-mm-dd' → the date; anything else → an error. */
function dateOrNull(v, what) {
  if (v === null || v === undefined || v === '') return null;
  const d = toDateOnly(`${String(v).slice(0, 10)}T00:00:00Z`);
  if (!d) throw httpError(400, `${what}: not a date.`);
  return d;
}

async function deptPeople(sc) {
  return User.find({ departmentRef: sc.dept._id, isActive: { $ne: false } }).select('name designation email').sort({ name: 1 }).lean();
}

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const [crits, teams, wss, people] = await Promise.all([
    Criterion.find({ isActive: { $ne: false } }).sort({ order: 1 }).select('code title level parentCode maxMarks').lean(),
    CriterionTeam.find({ department: sc.dept._id, cay: sc.cay }).lean(),
    NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay }).select('code owner status deadline').lean(),
    deptPeople(sc)
  ]);
  const byId = new Map(people.map((p) => [S(p._id), p]));
  const teamOf = new Map(teams.map((t) => [t.code, t]));
  const wsOf = new Map(wss.map((w) => [w.code, w]));
  const today = todayInZone(env.timezone);
  const me = S(req.user._id);
  const can = { teams: canSetTeams(req.user, sc.dept._id), deadlines: canSetCriterionDeadlines(req.user, sc.dept._id), review: sc.isReviewer };
  const criteria = crits.filter((c) => c.level === 'criterion').map((c) => {
    const t = teamOf.get(c.code);
    const role = teamRole(t, me);
    const subs = crits.filter((s) => s.parentCode === c.code).map((s) => {
      const w = wsOf.get(s.code);
      const eff = effectiveDeadline(w?.deadline, t?.deadline);
      const status = w?.status || 'not_started';
      return {
        code: s.code, title: s.title, maxMarks: s.maxMarks, owner: person(byId.get(S(w?.owner))), status, statusText: STATUS_TEXT[status],
        deadline: w?.deadline ? isoDay(w.deadline) : '', effective: eff ? isoDay(eff) : '',
        overdue: Boolean(eff && diffDays(eff, today) < 0 && !['submitted', 'verified'].includes(status))
      };
    });
    return {
      code: c.code, title: c.title, maxMarks: c.maxMarks, myRole: role,
      coordinator: person(byId.get(S(t?.coordinator))), members: (t?.members || []).map((m) => person(byId.get(S(m)))).filter(Boolean),
      deadline: t?.deadline ? isoDay(t.deadline) : '',
      canSubs: sc.isReviewer || role === 'coordinator',
      subs,
      counts: { total: subs.length, owned: subs.filter((s) => s.owner).length, done: subs.filter((s) => ['submitted', 'verified'].includes(s.status)).length, overdue: subs.filter((s) => s.overdue).length }
    };
  });
  const prev = shift(sc.cay, -1);
  res.json({
    departments: sc.depts, department: S(sc.dept._id), cay: sc.cay, previous: prev,
    previousHasTeams: prev ? Boolean(await CriterionTeam.exists({ department: sc.dept._id, cay: prev })) : false,
    people: people.map(person), can, criteria
  });
}));

const teamBody = z.object({
  department: z.string().optional(), cay: z.string().optional(),
  coordinator: z.string().nullable().optional(), members: z.array(z.string()).max(60).optional(),
  deadline: z.string().nullable().optional()
});

router.put('/:code', validate(teamBody), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  const code = String(req.params.code).toUpperCase();
  const crit = await Criterion.findOne({ code, level: 'criterion' }).select('code title').lean();
  if (!crit) throw httpError(404, `${code} is not a criterion.`);
  const changingTeam = req.body.coordinator !== undefined || req.body.members !== undefined;
  const changingDeadline = req.body.deadline !== undefined;
  if (changingTeam && !canSetTeams(req.user, sc.dept._id)) throw httpError(403, 'Only the super admin, IQAC, department admin, HoD or PC chooses criterion coordinators and members.');
  if (changingDeadline && !canSetCriterionDeadlines(req.user, sc.dept._id)) throw httpError(403, 'Only the PC / OBE coordinator (or the HoD, department admin, IQAC) sets criterion deadlines.');
  const team = await CriterionTeam.findOne({ department: sc.dept._id, cay: sc.cay, code }) || new CriterionTeam({ department: sc.dept._id, cay: sc.cay, code });
  const people = await deptPeople(sc);
  const name = (id) => people.find((p) => S(p._id) === S(id))?.name || '';
  const before = { coordinator: S(team.coordinator), members: (team.members || []).map(S) };
  const notes = [];
  if (changingTeam) {
    const r = cleanTeam({ coordinator: req.body.coordinator !== undefined ? req.body.coordinator : team.coordinator, members: req.body.members !== undefined ? req.body.members : team.members }, people.map((p) => p._id));
    if (r.error) throw httpError(400, r.error);
    team.coordinator = r.value.coordinator; team.members = r.value.members;
    team.history.push({ by: req.user._id, action: 'team', note: `coordinator ${name(r.value.coordinator) || '—'}; ${r.value.members.length} member(s)` });
  }
  if (changingDeadline) {
    const d = dateOrNull(req.body.deadline, `${code} deadline`);
    team.deadline = d; team.deadlineBy = req.user._id; team.sentKeys = [];
    team.history.push({ by: req.user._id, action: 'deadline', note: d ? isoDay(d) : 'removed' });
    if (d) {
      const later = await NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay, code: { $regex: `^${code.slice(1)}\\.` }, deadline: { $gt: d } }).select('code').lean();
      if (later.length) notes.push(`${later.map((w) => w.code).join(', ')} had a later deadline; ${code}'s deadline (${isoDay(d)}) now counts for them`);
    }
  }
  await team.save();
  // tell the people who were added
  const link = `/nba/teams?cay=${sc.cay}`;
  const users = new Map(people.map((p) => [S(p._id), p]));
  if (changingTeam) {
    if (team.coordinator && S(team.coordinator) !== before.coordinator && S(team.coordinator) !== S(req.user._id)) {
      await notifyUser(users.get(S(team.coordinator)), { type: 'nba_team', title: `You are the ${code} criterion coordinator`, message: `${req.user.name} made you the coordinator of ${code} ${crit.title} for CAY ${sc.cay}. Give its sub-criteria to the members and set their deadlines.`, link }).catch(() => {});
    }
    for (const m of team.members.map(S).filter((x) => !before.members.includes(x) && x !== S(req.user._id))) {
      await notifyUser(users.get(m), { type: 'nba_team', title: `You are in the ${code} team`, message: `${req.user.name} added you to the ${code} ${crit.title} team for CAY ${sc.cay}.`, link: `/nba?cay=${sc.cay}&mine=1` }).catch(() => {});
    }
  }
  if (changingDeadline && team.deadline && team.coordinator && S(team.coordinator) !== S(req.user._id)) {
    await notifyUser(users.get(S(team.coordinator)), { type: 'nba_deadline', title: `${code} deadline: ${isoDay(team.deadline)}`, message: `${req.user.name} set the deadline of ${code} (CAY ${sc.cay}) to ${isoDay(team.deadline)}. Set the sub-criterion deadlines on or before it.`, link }).catch(() => {});
  }
  res.json({ ok: true, message: `${code} saved.${notes.length ? ` Note: ${notes.join('; ')}.` : ''}` });
}));

const subsBody = z.object({
  department: z.string().optional(), cay: z.string().optional(),
  items: z.array(z.object({ code: z.string(), owner: z.string().nullable().optional(), deadline: z.string().nullable().optional() })).min(1).max(100)
});

router.put('/:code/subs', validate(subsBody), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  const code = String(req.params.code).toUpperCase();
  const team = await CriterionTeam.findOne({ department: sc.dept._id, cay: sc.cay, code });
  const isCoord = teamRole(team, req.user._id) === 'coordinator';
  if (!sc.isReviewer && !isCoord) throw httpError(403, `Only the ${code} criterion coordinator (or the HoD / PC / department admin) gives its sub-criteria to members and sets their deadlines.`);
  const subs = new Map((await Criterion.find({ parentCode: code, level: 'sub' }).select('code title').lean()).map((s) => [s.code, s]));
  const people = await deptPeople(sc);
  const inTeam = new Set([S(team?.coordinator), ...(team?.members || []).map(S)].filter(Boolean));
  const problems = [];
  const plan = [];
  for (const it of req.body.items) {
    if (!subs.has(it.code)) { problems.push(`${it.code} is not a sub-criterion of ${code}.`); continue; }
    const p = {};
    if (it.owner !== undefined) {
      if (it.owner && (!isId(it.owner) || !people.some((x) => S(x._id) === it.owner))) { problems.push(`${it.code}: that person is not an active member of this department.`); continue; }
      if (it.owner && !sc.isReviewer && !inTeam.has(it.owner)) { problems.push(`${it.code}: ${people.find((x) => S(x._id) === it.owner)?.name} is not in the ${code} team.`); continue; }
      p.owner = it.owner || null;
    }
    if (it.deadline !== undefined) {
      const d = dateOrNull(it.deadline, `${it.code} deadline`);
      const bad = subDeadlineProblem(d, team?.deadline, it.code);
      if (bad) { problems.push(bad); continue; }
      p.deadline = d;
    }
    plan.push([it.code, p]);
  }
  if (problems.length) return res.status(400).json({ error: 'Nothing was saved.', errors: problems });
  let changed = 0;
  const told = new Map();   // owner id → [codes]
  for (const [c, p] of plan) {
    const ws = await NbaWorkspace.findOne({ department: sc.dept._id, cay: sc.cay, code: c }) || new NbaWorkspace({ department: sc.dept._id, cay: sc.cay, code: c });
    let any = false;
    if (p.owner !== undefined && S(ws.owner) !== S(p.owner)) {
      ws.owner = p.owner; any = true;
      ws.history.push({ by: req.user._id, action: 'owner', note: people.find((x) => S(x._id) === S(p.owner))?.name || 'no owner' });
      if (p.owner && p.owner !== S(req.user._id)) (told.get(p.owner) || told.set(p.owner, []).get(p.owner)).push(c);
      if (p.owner && team && !inTeam.has(p.owner)) { team.members.addToSet(p.owner); inTeam.add(p.owner); }
    }
    if (p.deadline !== undefined && isoDay(ws.deadline) !== isoDay(p.deadline)) {
      ws.deadline = p.deadline; ws.deadlineBy = req.user._id; ws.sentKeys = []; any = true;
      ws.history.push({ by: req.user._id, action: 'deadline', note: p.deadline ? isoDay(p.deadline) : 'removed' });
      if (ws.owner && S(ws.owner) !== S(req.user._id) && p.deadline) (told.get(S(ws.owner)) || told.set(S(ws.owner), []).get(S(ws.owner))).push(c);
    }
    if (any) { await ws.save(); changed++; }
  }
  if (team?.isModified()) await team.save();
  for (const [uid, codes] of told) {
    const u = people.find((x) => S(x._id) === uid);
    const list = [...new Set(codes)];
    const lines = await NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay, code: { $in: list } }).select('code deadline').lean();
    const eff = (w) => effectiveDeadline(w.deadline, team?.deadline);
    await notifyUser(u, { type: 'nba_owner', title: `NBA ${list.join(', ')}: given to you`, message: `${req.user.name} gave you ${lines.map((w) => `${w.code}${eff(w) ? ` (due ${isoDay(eff(w))})` : ''}`).join(', ')} for CAY ${sc.cay}.`, link: `/nba?cay=${sc.cay}&mine=1` }).catch(() => {});
  }
  res.json({ ok: true, message: changed ? `${changed} sub-criteri${changed === 1 ? 'on' : 'a'} of ${code} saved.` : 'Nothing changed.' });
}));

router.post('/copy-previous', validate(z.object({ department: z.string().optional(), cay: z.string().optional() })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!canSetTeams(req.user, sc.dept._id)) throw httpError(403, 'Only the super admin, IQAC, department admin, HoD or PC chooses criterion teams.');
  const prev = shift(sc.cay, -1);
  const old = await CriterionTeam.find({ department: sc.dept._id, cay: prev }).lean();
  if (!old.length) throw httpError(400, `No teams were set for ${prev}.`);
  const active = new Set((await deptPeople(sc)).map((p) => S(p._id)));
  let n = 0;
  for (const t of old) {
    if (await CriterionTeam.exists({ department: sc.dept._id, cay: sc.cay, code: t.code })) continue;
    await CriterionTeam.create({
      department: sc.dept._id, cay: sc.cay, code: t.code,
      coordinator: active.has(S(t.coordinator)) ? t.coordinator : null, members: (t.members || []).filter((m) => active.has(S(m))),
      history: [{ by: req.user._id, action: 'copied', note: `from ${prev}` }]
    });
    n++;
  }
  res.json({ ok: true, message: n ? `${n} criterion team(s) copied from ${prev} (without deadlines). Set the deadlines for ${sc.cay}.` : `Every criterion already has a team for ${sc.cay}.` });
}));

export { criterionOf };
export default router;
