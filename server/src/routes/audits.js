// R6: audit schedules, auditors' history, the criteria marks of all departments, and the action control matrix.
//   GET    /api/audits                 the schedules of a CAY (all departments / own department / my audits)
//   POST   /api/audits                 schedule an audit         PUT /api/audits/:id   change it   DELETE: cancel
//   GET    /api/audits/mine            an auditor's audits (history)
//   GET    /api/audits/overview        criteria marks of the evaluations of every department the user may see
//   GET    /api/audits/permissions     the action control matrix      PUT /api/audits/permissions   change it
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Department, AcademicYear, AuditSchedule, QarEvaluation, ActionReport, User } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { can, canAnywhere, SECTIONS, MATRIX_ROLES, DEFAULTS, getMatrix } from '../services/permissions.js';
import { savePermissions } from '../services/permissionStore.js';
import { auditWindow, cleanSchedule } from '../services/nba/audit.js';
import { sheet, KIND_LABEL } from './qarEval.js';
import { evaluate } from '../../../shared/qarEval.js';
import { rowCounts } from '../services/nba/atr.js';
import { notifyUser } from '../services/notify.js';
import { todayInZone, isoDay } from '../utils/dates.js';
import { env } from '../config/env.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const parse = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const day = (d) => (d ? isoDay(d).split('-').reverse().join('-') : '');

async function cayOf(src) {
  const yearDocs = await AcademicYear.find().select('label isCurrent').sort({ label: -1 }).lean();
  return pickCay(src.cay, yearDocs);
}

/** May the user change this schedule? 'all' (any field, any department), 'dept' (own department's), 'date' (date only), or ''. */
function editRight(user, deptId, kind) {
  if (can(user, 'schedule', 'manage', deptId) && canAnywhere(user, 'schedule', 'manage')) return 'all';
  if (can(user, 'schedule', 'date', deptId)) return kind === 'department' ? 'dept' : 'date';
  return '';
}

async function tell(schedule, title, message, extra = []) {
  const ids = [...(schedule.auditors || []), ...extra].map(S);
  const heads = await User.find({ departmentRef: schedule.department, roles: { $in: [ROLES.HOD, ROLES.COORDINATOR] }, isActive: { $ne: false } }).select('name email').lean();
  const people = await User.find({ _id: { $in: ids }, isActive: { $ne: false } }).select('name email').lean();
  const all = new Map([...people, ...heads].map((u) => [S(u._id), u]));
  for (const u of all.values()) await notifyUser(u, { type: 'audit', title, message, link: `/qar/schedule?cay=${encodeURIComponent(schedule.cay)}` }).catch(() => {});
}

router.get('/', asyncHandler(async (req, res) => {
  const cay = await cayOf(req.query);
  const depts = await Department.find({ isActive: true }).select('code name').sort({ code: 1 }).lean();
  const anywhere = canAnywhere(req.user, 'schedule', 'manage') || hasAnyRole(req.user, [ROLES.PRINCIPAL, ROLES.IQAC, ROLES.VIEWER]);
  const q = { cay };
  if (!anywhere) q.$or = [{ department: req.user.departmentRef || null }, { auditors: req.user._id }];
  const list = await AuditSchedule.find(q).populate('auditors', 'name email roles').populate('department', 'code name').populate('completedBy', 'name').sort({ date: 1 }).lean();
  const evals = await QarEvaluation.find({ cay }).select('department term kind status summary').lean();
  const evalOf = (s) => evals.find((e) => S(e.department) === S(s.department) && e.term === s.term && e.kind === s.kind);
  const today = todayInZone(env.timezone);
  const auditors = await User.find({ roles: ROLES.AUDITOR, isActive: { $ne: false } }).select('name email').sort({ name: 1 }).lean();
  const deptPeople = anywhere ? [] : await User.find({ departmentRef: req.user.departmentRef, isActive: { $ne: false } }).select('name').sort({ name: 1 }).lean();
  res.json({
    cay, kinds: KIND_LABEL,
    departments: (anywhere ? depts : depts.filter((d) => S(d._id) === S(req.user.departmentRef))).map((d) => ({ _id: S(d._id), code: d.code, name: d.name, right: { department: editRight(req.user, d._id, 'department'), external: editRight(req.user, d._id, 'external') } })),
    auditors: auditors.map((u) => ({ _id: S(u._id), name: u.name })), deptPeople: deptPeople.map((u) => ({ _id: S(u._id), name: u.name })),
    schedules: list.map((s) => {
      const ev = evalOf(s);
      const w = auditWindow(s, req.user._id, today);
      return {
        _id: S(s._id), department: s.department ? { _id: S(s.department._id), code: s.department.code } : null, term: s.term, kind: s.kind,
        date: isoDay(s.date), atrDue: isoDay(s.atrDue), note: s.note, status: s.status, completedBy: s.completedBy?.name || '', completedAt: s.completedAt,
        auditors: (s.auditors || []).map((a) => ({ _id: S(a._id), name: a.name })), today: isoDay(s.date) === isoDay(today),
        evaluation: ev ? { status: ev.status, summary: ev.summary } : null,
        right: s.department ? editRight(req.user, s.department._id, s.kind) : '', mine: w.assigned, open: w.open
      };
    })
  });
}));

const schedBody = z.object({
  department: z.string().optional(), cay: z.string().optional(), term: z.string().optional(), kind: z.string().optional(),
  date: z.string().nullable().optional(), atrDue: z.string().nullable().optional(), auditors: z.array(z.string()).optional(), note: z.string().optional()
});

/** The people who may be chosen as auditors: external → users with the auditor role; department → the department's people too. */
async function auditorPool(kind, deptId) {
  const ext = await User.find({ roles: ROLES.AUDITOR, isActive: { $ne: false } }).select('_id').lean();
  const own = kind === 'department' ? await User.find({ departmentRef: deptId, isActive: { $ne: false } }).select('_id').lean() : [];
  return new Set([...ext, ...own].map((u) => S(u._id)));
}

router.post('/', validate(schedBody), asyncHandler(async (req, res) => {
  const cay = await cayOf(req.body);
  if (!isId(req.body.department)) throw httpError(400, 'Choose the department.');
  const dept = await Department.findById(req.body.department).select('code name').lean();
  if (!dept) throw httpError(404, 'Department not found.');
  const kind = req.body.kind === 'department' ? 'department' : 'external';
  const right = editRight(req.user, dept._id, kind);
  if (!right) throw httpError(403, kind === 'external' ? 'IQAC or the principal schedules external audits.' : 'The HoD, PC or IQAC schedules the department audit.');
  if (right === 'date' && req.body.auditors?.length) throw httpError(403, 'IQAC assigns the external auditors; you can set the date.');
  const r = cleanSchedule({ ...req.body, kind, term: req.body.term || 'odd' }, { allowedAuditors: await auditorPool(kind, dept._id) });
  if (r.error) throw httpError(400, r.error);
  if (await AuditSchedule.exists({ department: dept._id, cay, term: r.value.term, kind })) throw httpError(400, `${dept.code} already has a ${kind} audit for ${cay} ${r.value.term}. Change that one.`);
  const s = await AuditSchedule.create({ department: dept._id, cay, ...r.value, createdBy: req.user._id, history: [{ by: req.user._id, action: 'scheduled', note: r.value.date ? day(r.value.date) : '' }] });
  await tell(s, `QAR audit scheduled: ${dept.code} ${cay} ${s.term}`, `${KIND_LABEL[kind]} of ${dept.name}, ${cay} ${s.term} semester${s.date ? `, on ${day(s.date)}` : ' (date to be set)'}. The auditors can open the evaluation on the audit date.`);
  res.status(201).json({ ok: true, message: `Audit scheduled for ${dept.code}${s.date ? ` on ${day(s.date)}` : ''}.` });
}));

router.put('/:id', validate(schedBody), asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'Not found.');
  const s = await AuditSchedule.findById(req.params.id);
  if (!s) throw httpError(404, 'Not found.');
  const right = editRight(req.user, s.department, s.kind);
  if (!right) throw httpError(403, 'You cannot change this audit.');
  const input = right === 'date' ? { date: req.body.date, note: req.body.note } : { date: req.body.date, atrDue: req.body.atrDue, auditors: req.body.auditors, note: req.body.note };
  const r = cleanSchedule(input, { allowedAuditors: await auditorPool(s.kind, s.department) });
  if (r.error) throw httpError(400, r.error);
  const before = { date: isoDay(s.date), auditors: (s.auditors || []).map(S) };
  Object.assign(s, r.value);
  if (s.status === 'cancelled') s.status = 'scheduled';
  s.history.push({ by: req.user._id, action: 'changed', note: isoDay(s.date) !== before.date ? `date ${day(s.date)}` : '' });
  if (isoDay(s.date) !== before.date) s.sentKeys = [];
  await s.save();
  const dept = await Department.findById(s.department).select('code').lean();
  const added = (s.auditors || []).map(S).filter((a) => !before.auditors.includes(a));
  if (isoDay(s.date) !== before.date || added.length) await tell(s, `QAR audit ${dept.code} ${s.cay} ${s.term}: ${s.date ? `on ${day(s.date)}` : 'date to be set'}`, `${KIND_LABEL[s.kind]} — the audit date is ${s.date ? day(s.date) : 'not set yet'}.`);
  res.json({ ok: true, message: 'Audit saved.' });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'Not found.');
  const s = await AuditSchedule.findById(req.params.id);
  if (!s) throw httpError(404, 'Not found.');
  const right = editRight(req.user, s.department, s.kind);
  if (right !== 'all' && right !== 'dept') throw httpError(403, 'You cannot cancel this audit.');
  if (s.status === 'completed') throw httpError(400, 'A completed audit stays in the history.');
  s.status = 'cancelled'; s.history.push({ by: req.user._id, action: 'cancelled' });
  await s.save();
  res.json({ ok: true, message: 'Audit cancelled.' });
}));

router.get('/mine', asyncHandler(async (req, res) => {
  const list = await AuditSchedule.find({ auditors: req.user._id, status: { $ne: 'cancelled' } }).populate('department', 'code name').sort({ date: -1 }).lean();
  const evals = await QarEvaluation.find({ $or: list.map((s) => ({ department: s.department?._id, cay: s.cay, term: s.term, kind: s.kind })) }).select('department cay term kind status summary finalisedAt').lean().catch(() => []);
  const today = todayInZone(env.timezone);
  res.json(list.map((s) => {
    const ev = list.length ? evals.find((e) => S(e.department) === S(s.department?._id) && e.cay === s.cay && e.term === s.term && e.kind === s.kind) : null;
    const w = auditWindow(s, req.user._id, today);
    return {
      _id: S(s._id), department: s.department ? { _id: S(s.department._id), code: s.department.code, name: s.department.name } : null, cay: s.cay, term: s.term, kind: s.kind,
      date: isoDay(s.date), status: s.status, completedAt: s.completedAt, open: w.open, reason: w.reason,
      evaluation: ev ? { status: ev.status, summary: ev.summary, finalisedAt: ev.finalisedAt } : null
    };
  }));
}));

router.get('/overview', asyncHandler(async (req, res) => {
  const cay = await cayOf(req.query);
  const all = can(req.user, 'overview', 'all');
  const own = can(req.user, 'overview', 'own', req.user.departmentRef);
  if (!all && !own) throw httpError(403, 'The criteria marks of departments are open to IQAC, the principal, and the HoD / PC of a department.');
  const depts = await Department.find({ isActive: true, ...(all ? {} : { _id: req.user.departmentRef }) }).select('code name').sort({ code: 1 }).lean();
  const [evals, atrs, scheds] = await Promise.all([
    QarEvaluation.find({ cay, department: { $in: depts.map((d) => d._id) } }).lean(),
    ActionReport.find({ cay, department: { $in: depts.map((d) => d._id) } }).select('department term kind rows sections').lean(),
    AuditSchedule.find({ cay, department: { $in: depts.map((d) => d._id) } }).select('department term kind date status').lean()
  ]);
  const today = todayInZone(env.timezone);
  const crits = sheet().raw.map((c) => ({ crit: c.crit, title: c.title, max: c.max }));
  const rows = [];
  for (const d of depts) {
    for (const term of ['odd', 'even']) {
      for (const kind of ['external', 'department']) {
        const ev = evals.find((e) => S(e.department) === S(d._id) && e.term === term && e.kind === kind);
        const sc = scheds.find((x) => S(x.department) === S(d._id) && x.term === term && x.kind === kind);
        if (!ev && !sc) continue;
        const r = ev ? evaluate(sheet().prepared, parse(ev.state)) : null;
        const atr = atrs.find((a) => S(a.department) === S(d._id) && a.term === term && a.kind === kind);
        rows.push({
          department: { _id: S(d._id), code: d.code, name: d.name }, term, kind,
          schedule: sc ? { date: isoDay(sc.date), status: sc.status } : null,
          evaluation: ev ? { status: ev.status, got: r.got, max: r.max, pct: Math.round(r.pct * 10) / 10, criteria: r.criteria.map((c) => ({ crit: c.crit, got: c.got, pct: Math.round(c.pct * 10) / 10, grade: c.grade })) } : null,
          atr: atr ? { ...rowCounts(atr.rows, today), closed: atr.sections.filter((s) => s.stage === 'closed').length, sections: atr.sections.length } : null
        });
      }
    }
  }
  res.json({ cay, all, criteria: crits, kinds: KIND_LABEL, rows });
}));

router.get('/permissions', asyncHandler(async (req, res) => {
  res.json({ sections: SECTIONS, roles: MATRIX_ROLES, matrix: getMatrix(), defaults: DEFAULTS, canEdit: hasAnyRole(req.user, [ROLES.SUPERADMIN]) });
}));

router.put('/permissions', validate(z.object({ matrix: z.record(z.record(z.array(z.string()))) })), asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, [ROLES.SUPERADMIN])) throw httpError(403, 'Only the super admin changes the action control matrix.');
  await savePermissions(req.body.matrix, req.user._id);
  res.json({ ok: true, message: 'Action control matrix saved. It applies at once.' });
}));

export default router;
