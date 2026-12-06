// R5: Action Taken Report (ATR) on a finalised QAR evaluation.
//   GET  /api/atr                       the ATR of a department, CAY, semester and evaluation (made when first opened)
//   GET  /api/atr/list                  every ATR of the departments the user may see, with progress
//   PUT  /api/atr/row/:key              action, deadline, responsible person, done (criterion coordinator)
//   PUT  /api/atr/row/:key/remark       remarks by IQAC (IQAC stage) or principal response (principal stage)
//   POST /api/atr/section/:crit/forward verify and send the criterion's rows to the next step (with a note)
//   POST /api/atr/section/:crit/return  send them back to the criterion coordinator (with a note)
//   POST /api/atr/forward-all           forward every criterion that waits at the user's step
//   POST /api/atr/sync                  take new / changed auditor remarks from the evaluation
//   GET  /api/atr/word                  the ATR as a Word file (the PDF is made in the browser)
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Department, AcademicYear, QarEvaluation, ActionReport, CriterionTeam, User, Institution } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole, canReviewDepartment } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { sheet, KIND_LABEL } from './qarEval.js';
import { evaluate } from '../../../shared/qarEval.js';
import { STAGES, STAGE_LABEL, STAGE_SHORT, nextStage, canActAt, rowsFromEvaluation, mergeRows, actionProblems, rowCounts } from '../services/nba/atr.js';
import { notifyUser } from '../services/notify.js';
import { buildAtrDocx } from '../services/qar/atrDocx.js';
import { todayInZone, toDateOnly, isoDay } from '../utils/dates.js';
import { env } from '../config/env.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const VIEW_ALL = [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.AUDITOR, ROLES.VIEWER];
const parse = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

async function scope(req, src) {
  const depts = await Department.find({ isActive: true }).select('code name').sort({ code: 1 }).lean();
  if (!depts.length) throw httpError(400, 'No department is set up yet.');
  const all = hasAnyRole(req.user, VIEW_ALL);
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  const own = S(req.user.departmentRef) === S(dept._id);
  if (!all && !own) throw httpError(403, 'You can open the action taken reports of your own department only.');
  const yearDocs = await AcademicYear.find().select('label isCurrent').sort({ label: -1 }).lean();
  return {
    dept, cay: pickCay(src.cay, yearDocs), term: src.term === 'even' ? 'even' : 'odd', kind: src.kind === 'department' ? 'department' : 'external',
    depts: all ? depts : depts.filter((d) => S(d._id) === S(dept._id)), reviewer: canReviewDepartment(req.user, dept._id)
  };
}

const teamsOf = async (sc) => new Map((await CriterionTeam.find({ department: sc.dept._id, cay: sc.cay }).select('code coordinator').lean()).map((t) => [Number(t.code.slice(1)), t]));

/** The people of each step, to tell them that rows wait for them. */
async function peopleAt(stage, deptId, crit, teams) {
  if (stage === 'action') {
    const c = teams.get(crit)?.coordinator;
    if (c) return User.find({ _id: c, isActive: { $ne: false } }).lean();
    return User.find({ departmentRef: deptId, roles: { $in: [ROLES.HOD, ROLES.COORDINATOR] }, isActive: { $ne: false } }).lean();
  }
  if (stage === 'pc') return User.find({ departmentRef: deptId, roles: ROLES.COORDINATOR, isActive: { $ne: false } }).lean();
  if (stage === 'hod') return User.find({ departmentRef: deptId, roles: ROLES.HOD, isActive: { $ne: false } }).lean();
  if (stage === 'iqac') return User.find({ roles: ROLES.IQAC, isActive: { $ne: false } }).lean();
  if (stage === 'principal') return User.find({ roles: ROLES.PRINCIPAL, isActive: { $ne: false } }).lean();
  return [];
}

const linkOf = (sc) => `/qar/atr?term=${sc.term}&kind=${sc.kind}&cay=${encodeURIComponent(sc.cay)}&id=${S(sc.dept._id)}`;

/**
 * The ATR of the evaluation: made from the finalised evaluation the first time, and brought up to date when the
 * evaluation was finalised again after a change. Returns { evaluation, atr } (atr null when not finalised yet).
 */
export async function ensureAtr(sc, user) {
  const ev = await QarEvaluation.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind });
  if (!ev) return { evaluation: null, atr: null };
  let atr = await ActionReport.findOne({ evaluation: ev._id });
  const fresh = () => rowsFromEvaluation(evaluate(sheet().prepared, parse(ev.state)));
  if (!atr) {
    if (ev.status !== 'final') return { evaluation: ev, atr: null };
    const rows = mergeRows([], fresh());
    atr = await ActionReport.create({
      evaluation: ev._id, department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind, rows, createdBy: user._id, syncedAt: new Date(),
      sections: [...new Set(rows.map((r) => r.crit))].map((crit) => ({ crit, stage: 'action', history: [{ by: user._id, to: 'action', action: 'opened', note: 'Auditor remarks taken from the finalised evaluation' }] }))
    });
    const teams = await teamsOf(sc);
    for (const s of atr.sections) {
      const n = rows.filter((r) => r.crit === s.crit).length;
      for (const u of await peopleAt('action', sc.dept._id, s.crit, teams)) {
        await notifyUser(u, { type: 'atr', title: `ATR: ${n} auditor remark(s) in Criterion ${s.crit}`, message: `The QAR audit (${KIND_LABEL[sc.kind]}, ${sc.cay} ${sc.term}) left ${n} remark(s) in Criterion ${s.crit}. Write the action taken and a deadline for each.`, link: linkOf(sc) }).catch(() => {});
      }
    }
  } else if (ev.status === 'final' && ev.finalisedAt && (!atr.syncedAt || ev.finalisedAt > atr.syncedAt)) {
    await sync(atr, fresh(), user);
  }
  return { evaluation: ev, atr };
}

/** Take new / changed remarks; a criterion that gets new remarks goes back to its coordinator. */
async function sync(atr, freshRows, user) {
  const before = new Map(atr.rows.map((r) => [r.key, r.remarks]));
  const merged = mergeRows(atr.rows.map((r) => r.toObject()), freshRows);
  const changedCrits = new Set(merged.filter((r) => !r.dropped && before.get(r.key) !== r.remarks).map((r) => r.crit));
  atr.rows = merged;
  for (const crit of new Set(merged.filter((r) => !r.dropped).map((r) => r.crit))) {
    let s = atr.sections.find((x) => x.crit === crit);
    if (!s) { atr.sections.push({ crit, stage: 'action', history: [] }); s = atr.sections.find((x) => x.crit === crit); }
    if (changedCrits.has(crit) && s.stage !== 'action') {
      s.history.push({ by: user._id, from: s.stage, to: 'action', action: 'reopened', note: 'The evaluation was changed: new or changed auditor remarks' });
      s.stage = 'action';
    }
  }
  atr.syncedAt = new Date();
  await atr.save();
  return changedCrits.size;
}

/** Everything the page needs. */
async function view(req, sc, ev, atr) {
  const teams = await teamsOf(sc);
  const people = await User.find({ departmentRef: sc.dept._id, isActive: { $ne: false } }).select('name designation').sort({ name: 1 }).lean();
  const name = new Map(people.map((p) => [S(p._id), p.name]));
  const historyUsers = new Map((await User.find({ _id: { $in: atr.sections.flatMap((s) => s.history.map((h) => h.by)) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const today = todayInZone(env.timezone);
  const st = parse(ev.state);
  const critTitles = Object.fromEntries(sheet().raw.map((c) => [c.crit, c.title]));
  const sections = atr.sections.slice().sort((a, b) => a.crit - b.crit).map((s) => {
    const coord = teams.get(s.crit)?.coordinator;
    const isCoordinator = S(coord) === S(req.user._id);
    const rows = atr.rows.filter((r) => r.crit === s.crit);
    return {
      crit: s.crit, title: critTitles[s.crit] || '', stage: s.stage, stageLabel: STAGE_LABEL[s.stage],
      coordinator: coord ? name.get(S(coord)) || '' : '',
      can: { act: canActAt(req.user, s.stage, { deptId: sc.dept._id, isCoordinator, hasCoordinator: Boolean(coord) }) },
      // the coordinator writes actions at the "action" step, and may mark them done at any step
      isCoordinator: isCoordinator || hasAnyRole(req.user, [ROLES.SUPERADMIN]) || (!coord && canActAt(req.user, 'action', { deptId: sc.dept._id, hasCoordinator: false })),
      counts: rowCounts(rows, today),
      rows: rows.map((r) => ({
        key: r.key, title: r.title, remarks: r.remarks, marks: r.marks, max: r.max, action: r.action, deadline: isoDay(r.deadline),
        responsible: S(r.responsible) || '', responsibleName: name.get(S(r.responsible)) || '', done: r.done, doneAt: r.doneAt, doneNote: r.doneNote,
        overdue: Boolean(r.deadline && !r.done && toDateOnly(r.deadline) < today), iqacRemark: r.iqacRemark, principalResponse: r.principalResponse, dropped: r.dropped
      })),
      history: s.history.slice(-12).reverse().map((h) => ({ at: h.at, by: historyUsers.get(S(h.by)) || '', from: h.from ? STAGE_SHORT[h.from] : '', to: h.to ? STAGE_SHORT[h.to] : '', action: h.action, note: h.note || '' }))
    };
  });
  const all = atr.rows;
  return {
    ready: true, department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, term: sc.term, kind: sc.kind, kinds: KIND_LABEL,
    stages: STAGES, stageShort: STAGE_SHORT,
    meta: Object.fromEntries(['auditee', 'prog', 'date', 'dept', 'from', 'to', 'ay', 'aud1', 'aud2'].map((k) => [k, st[`m:${k}`] || ''])),
    evaluation: { status: ev.status, summary: ev.summary, finalisedAt: ev.finalisedAt },
    counts: rowCounts(all, today), sections, people: people.map((p) => ({ _id: S(p._id), name: p.name })),
    institute: (await Institution.findOne({ key: 'main' }).select('name').lean())?.name || ''
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const { evaluation: ev, atr } = await ensureAtr(sc, req.user);
  const base = { ready: false, department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, term: sc.term, kind: sc.kind, kinds: KIND_LABEL };
  if (!ev) return res.json({ ...base, message: `There is no ${KIND_LABEL[sc.kind].toLowerCase()} for ${sc.cay} ${sc.term} semester yet.` });
  if (!atr) return res.json({ ...base, message: `The ${KIND_LABEL[sc.kind].toLowerCase()} is not finalised yet. The action taken report opens when it is finalised.` });
  res.json(await view(req, sc, ev, atr));
}));

router.get('/list', asyncHandler(async (req, res) => {
  const all = hasAnyRole(req.user, VIEW_ALL);
  const q = all ? {} : { department: req.user.departmentRef };
  const list = await ActionReport.find(q).populate('department', 'code name').sort({ cay: -1, term: -1 }).lean();
  const today = todayInZone(env.timezone);
  res.json(list.map((a) => ({
    department: a.department ? { _id: S(a.department._id), code: a.department.code } : null, cay: a.cay, term: a.term, kind: a.kind,
    counts: rowCounts(a.rows, today), stages: Object.fromEntries(STAGES.map((s) => [s, a.sections.filter((x) => x.stage === s).length]))
  })));
}));

/** The ATR, the row and the section, for a change. */
async function loadRow(req, src) {
  const sc = await scope(req, src);
  const { atr } = await ensureAtr(sc, req.user);
  if (!atr) throw httpError(400, 'The action taken report is not open yet (the evaluation is not finalised).');
  const row = atr.rows.find((r) => r.key === String(req.params.key));
  if (!row) throw httpError(404, 'That sub-criterion has no auditor remark.');
  const sec = atr.sections.find((s) => s.crit === row.crit);
  const teams = await teamsOf(sc);
  const coord = teams.get(row.crit)?.coordinator;
  const isCoordinator = S(coord) === S(req.user._id) || hasAnyRole(req.user, [ROLES.SUPERADMIN]) || (!coord && canActAt(req.user, 'action', { deptId: sc.dept._id, hasCoordinator: false }));
  return { sc, atr, row, sec, teams, isCoordinator };
}

const rowBody = z.object({
  department: z.string().optional(), cay: z.string().optional(), term: z.string().optional(), kind: z.string().optional(),
  action: z.string().max(4000).optional(), deadline: z.string().nullable().optional(), responsible: z.string().nullable().optional(),
  done: z.boolean().optional(), doneNote: z.string().max(1000).optional()
});

router.put('/row/:key', validate(rowBody), asyncHandler(async (req, res) => {
  const { sc, atr, row, sec, isCoordinator } = await loadRow(req, req.body);
  if (!isCoordinator) throw httpError(403, `Only the Criterion ${row.crit} coordinator writes the action taken.`);
  const editing = ['action', 'deadline', 'responsible'].some((k) => req.body[k] !== undefined);
  if (editing && sec.stage !== 'action') throw httpError(400, `Criterion ${row.crit} is with the ${STAGE_SHORT[sec.stage]} now. Ask them to return it to change the action or deadline.`);
  if (req.body.action !== undefined) row.action = req.body.action.trim();
  if (req.body.deadline !== undefined) {
    const d = req.body.deadline ? toDateOnly(`${req.body.deadline.slice(0, 10)}T00:00:00Z`) : null;
    if (req.body.deadline && !d) throw httpError(400, 'Not a date.');
    if (isoDay(d) !== isoDay(row.deadline)) row.sentKeys = [];
    row.deadline = d;
  }
  if (req.body.responsible !== undefined) {
    if (req.body.responsible && !(await User.exists({ _id: req.body.responsible, departmentRef: sc.dept._id }))) throw httpError(400, 'The responsible person must be in this department.');
    row.responsible = req.body.responsible || null;
  }
  if (req.body.done !== undefined) { row.done = req.body.done; row.doneAt = req.body.done ? new Date() : null; }
  if (req.body.doneNote !== undefined) row.doneNote = req.body.doneNote.trim();
  row.updatedBy = req.user._id;
  atr.markModified('rows');
  await atr.save();
  res.json({ ok: true });
}));

router.put('/row/:key/remark', validate(rowBody.extend({ text: z.string().max(4000) })), asyncHandler(async (req, res) => {
  const { sc, atr, row, sec } = await loadRow(req, req.body);
  if (!['iqac', 'principal'].includes(sec.stage) || !canActAt(req.user, sec.stage, { deptId: sc.dept._id })) throw httpError(403, sec.stage === 'iqac' ? 'Only IQAC writes these remarks.' : sec.stage === 'principal' ? 'Only the principal responds here.' : `Criterion ${row.crit} is at the ${STAGE_SHORT[sec.stage]} step.`);
  if (sec.stage === 'iqac') row.iqacRemark = req.body.text.trim(); else row.principalResponse = req.body.text.trim();
  row.updatedBy = req.user._id;
  atr.markModified('rows');
  await atr.save();
  res.json({ ok: true });
}));

const moveBody = z.object({ department: z.string().optional(), cay: z.string().optional(), term: z.string().optional(), kind: z.string().optional(), note: z.string().max(2000).default('') });

/** Move one criterion's rows forward (or back). Returns a message; throws on a problem. */
async function move(req, sc, atr, crit, dir, note, teams) {
  const sec = atr.sections.find((s) => s.crit === crit);
  if (!sec) throw httpError(404, `Criterion ${crit} has no auditor remarks.`);
  const coord = teams.get(crit)?.coordinator;
  const isCoordinator = S(coord) === S(req.user._id);
  if (!canActAt(req.user, sec.stage, { deptId: sc.dept._id, isCoordinator, hasCoordinator: Boolean(coord) })) throw httpError(403, `Criterion ${crit} is at the ${STAGE_SHORT[sec.stage]} step; you cannot act on it.`);
  const rows = atr.rows.filter((r) => r.crit === crit);
  if (dir === 'forward' && sec.stage === 'action') {
    const p = actionProblems(rows);
    if (p.length) throw Object.assign(httpError(400, `Criterion ${crit} is not complete.`), { errors: p });
  }
  if (dir === 'return' && sec.stage === 'action') throw httpError(400, 'It is already with the criterion coordinator.');
  if (dir === 'return' && note.trim().split(/\s+/).filter(Boolean).length < 3) throw httpError(400, 'Write why it is returned (a few words).');
  const from = sec.stage;
  sec.stage = dir === 'forward' ? nextStage(from) : 'action';
  sec.history.push({ by: req.user._id, from, to: sec.stage, action: dir === 'forward' ? (from === 'action' ? 'submitted' : from === 'principal' ? 'approved' : 'verified') : 'returned', note });
  atr.markModified('sections');
  const people = await peopleAt(sec.stage === 'closed' ? 'action' : sec.stage, sc.dept._id, crit, teams);
  const title = sec.stage === 'closed' ? `ATR Criterion ${crit}: approved by the principal` : dir === 'return' ? `ATR Criterion ${crit} returned by ${req.user.name}` : `ATR Criterion ${crit}: ${STAGE_LABEL[sec.stage]}`;
  for (const u of people) {
    if (S(u._id) === S(req.user._id)) continue;
    await notifyUser(u, { type: 'atr', title, message: `${KIND_LABEL[sc.kind]}, ${sc.cay} ${sc.term} semester.${note ? ` Note: ${note}` : ''}`, link: linkOf(sc) }).catch(() => {});
  }
  return `Criterion ${crit}: ${dir === 'return' ? 'returned to the criterion coordinator' : sec.stage === 'closed' ? 'approved and closed' : `sent to the ${STAGE_SHORT[sec.stage]}`}.`;
}

for (const dir of ['forward', 'return']) {
  router.post(`/section/:crit/${dir}`, validate(moveBody), asyncHandler(async (req, res) => {
    const sc = await scope(req, req.body);
    const { atr } = await ensureAtr(sc, req.user);
    if (!atr) throw httpError(400, 'The action taken report is not open yet.');
    try {
      const message = await move(req, sc, atr, Number(req.params.crit), dir, req.body.note, await teamsOf(sc));
      await atr.save();
      res.json({ ok: true, message });
    } catch (e) {
      if (e.errors) return res.status(e.status || 400).json({ error: e.message, errors: e.errors });
      throw e;
    }
  }));
}

router.post('/forward-all', validate(moveBody), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  const { atr } = await ensureAtr(sc, req.user);
  if (!atr) throw httpError(400, 'The action taken report is not open yet.');
  const teams = await teamsOf(sc);
  const done = []; const skipped = [];
  for (const s of atr.sections.filter((x) => x.stage !== 'action' && x.stage !== 'closed')) {
    try { done.push(await move(req, sc, atr, s.crit, 'forward', req.body.note, teams)); } catch (e) { if (e.status !== 403) skipped.push(`C${s.crit}: ${e.message}`); }
  }
  if (!done.length) throw httpError(400, skipped[0] || 'Nothing waits for you.');
  await atr.save();
  res.json({ ok: true, message: done.join(' ') });
}));

router.post('/sync', validate(moveBody), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.reviewer && !hasAnyRole(req.user, [ROLES.IQAC, ROLES.SUPERADMIN])) throw httpError(403, 'Only the HoD, PC or IQAC takes the remarks again.');
  const { evaluation: ev, atr } = await ensureAtr(sc, req.user);
  if (!atr) throw httpError(400, 'The action taken report is not open yet.');
  if (ev.status !== 'final') throw httpError(400, 'The evaluation was reopened; finalise it first.');
  const n = await sync(atr, rowsFromEvaluation(evaluate(sheet().prepared, parse(ev.state))), req.user);
  res.json({ ok: true, message: n ? `${n} criterion section(s) had new or changed remarks and went back to their coordinators.` : 'The remarks are the same as in the evaluation.' });
}));

router.get('/word', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const { evaluation: ev, atr } = await ensureAtr(sc, req.user);
  if (!atr) throw httpError(400, 'The action taken report is not open yet.');
  const v = await view(req, sc, ev, atr);
  const lastBy = (stage) => {
    const hs = atr.sections.flatMap((s) => s.history.filter((h) => h.from === stage && h.to !== 'action')).sort((a, b) => b.at - a.at);
    return hs[0] || null;
  };
  const users = new Map((await User.find({ _id: { $in: atr.sections.flatMap((s) => s.history.map((h) => h.by)) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const sign = Object.fromEntries([['prepared', 'action'], ['hod', 'hod'], ['iqac', 'iqac'], ['principal', 'principal']].map(([k, st]) => { const h = lastBy(st); return [k, h ? { name: users.get(S(h.by)) || '', at: h.at } : null]; }));
  const rows = v.sections.flatMap((s) => s.rows.map((r) => ({ ...r, crit: s.crit, responsible: r.responsibleName })));
  const buf = await buildAtrDocx({ institute: v.institute, deptName: sc.dept.name, meta: v.meta, rows, critTitles: Object.fromEntries(v.sections.map((s) => [s.crit, s.title])), sign, kindLabel: `${KIND_LABEL[sc.kind]} · ${sc.cay} ${sc.term} semester` });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${['ATR', sc.dept.code, sc.cay, sc.term, sc.kind].join('-').replace(/[^A-Za-z0-9-]+/g, '-')}.docx"`);
  res.send(buf);
}));

export default router;
