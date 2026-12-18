// The department admin's review of course files (admin/progress.php, review.php, reports.php, index.php):
//   /api/obe/departments/:deptId/overview | progress | reports (+ CSV)
//   /api/obe/offerings/:oid/review        (GET: the steps; POST: approve / return / approve all / lock / unlock)
// Read: super admin, principal and the department's HoD / viewers; change: super admin and the department admin.
import { freezeIfApproved } from '../../services/obe/coVersions.js';
import { outcomesFor } from '../../services/obe/deptOutcomes.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Department, User, Offering, Course, Stream, CourseCategory, AcademicYear, AttainmentRun, ObeLog, OutcomeSet, DepartmentOutcomes, Institution
} from '../../models/index.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { ROLES, hasAnyRole, canManageDepartment, canReviewDepartment } from '../../utils/roles.js';
import { ACTIVITIES, ACTIVITY_KEYS } from '../../services/obe/activities.js';
import { applicableAkeys, offeringTemplate, STATUS_LABELS, PAGE_OF } from '../../services/obe/checklist.js';
import { DIVISION_KEYS } from '../../services/obe/attainmentRun.js';
import { outcomeTree } from '../../services/obe/outcomes.js';
import { plainTree } from '../../services/obe/courseFile.js';
import { letterSort } from '../../services/obe/offerings.js';
import { csvLine } from '../../services/obe/assessments.js';
import { SHORT, reviewStep, approveAll, boardCells, boardTotals, departmentAverages, f2, gapCount } from '../../services/obe/review.js';
import { logAction } from './course.js';
import { syncObeTasks } from '../../services/obe/taskSync.js';
import { setActivity } from '../../services/obe/checklist.js';
import { noOutcomeDepartments, handledOfferingsQuery } from '../../services/obe/deptFlags.js';
import { isLocked } from '../../services/obe/locks.js';
import { notifyUser } from '../../services/notify.js';

export const deptReviewRouter = Router({ mergeParams: true });
export const offeringReviewRouter = Router({ mergeParams: true });
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');

const canSeeDept = (user, deptId) => hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || canManageDepartment(user, deptId)
  || (hasAnyRole(user, [ROLES.HOD, ROLES.VIEWER, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR]) && S(user.departmentRef) === S(deptId));

deptReviewRouter.use(['/overview', '/progress', '/reports'], asyncHandler(async (req, _res, next) => {
  if (!isId(req.params.deptId)) throw httpError(404, 'Department not found.');
  const dept = await Department.findById(req.params.deptId).lean();
  if (!dept) throw httpError(404, 'Department not found.');
  if (!canSeeDept(req.user, dept._id)) throw httpError(403, 'Not your department.');
  req.dept = dept;
  req.canEdit = canReviewDepartment(req.user, dept._id);
  next();
}));

async function yearOf(q) {
  const years = await AcademicYear.find().sort({ label: -1 }).select('label isCurrent').lean();
  const id = isId(q.year) && years.some((y) => S(y._id) === q.year) ? q.year : S((years.find((y) => y.isCurrent) || years[0])?._id || '');
  return { years, yearId: id || null };
}

// ------------------------------------------------------------------ overview (admin/index.php)

deptReviewRouter.get('/overview', asyncHandler(async (req, res) => {
  const d = req.dept;
  const year = await AcademicYear.findOne({ isCurrent: true }).select('label').lean();
  const offs = year ? await Offering.find({ department: d._id, academicYear: year._id }).select('checklist unlockRequests').lean() : [];
  const set = await OutcomeSet.findOne({ isActive: true }).lean();
  const dout = set ? await outcomesFor(d._id, set._id, year?.label) : null;
  const tree = set ? outcomeTree(set, dout) : [];
  const inst = await Institution.findOne({ key: 'main' }).lean();
  const missing = [['Institution name', inst?.name], ['College vision', inst?.vision], ['College mission', inst?.mission], ['Department vision', d.vision], ['Department mission', d.mission]]
    .filter(([, v]) => !String(v ?? '').trim()).map(([l]) => l);
  res.json({
    year: year?.label || null, missing, canEdit: req.canEdit,
    tiles: [
      { page: 'progress', label: 'Steps waiting for your review', n: offs.reduce((a, o) => a + (o.checklist || []).filter((r) => r.status === 'submitted').length, 0) },
      { page: 'progress', only: 'requests', label: 'Correction requests waiting', n: offs.reduce((a, o) => a + (o.unlockRequests || []).filter((r) => r.status === 'open').length, 0) },
      { page: 'department', label: 'POs, PSOs and PEOs', n: tree.length },
      { page: 'department', label: 'Performance indicators', n: tree.reduce((a, o) => a + (o.competencies || []).reduce((b, c) => b + (c.pis || []).length, 0), 0) },
      { page: 'faculty', label: 'Active faculty', n: await User.countDocuments({ departmentRef: d._id, isActive: true }) },
      { page: 'categories', label: 'Course categories', n: await CourseCategory.countDocuments({ isActive: true }) },
      { page: 'courses', label: 'Courses', n: await Course.countDocuments({ department: d._id, isActive: true }) },
      { page: 'offerings', label: `Offerings in ${year?.label || '—'}`, n: offs.length }
    ]
  });
}));

// ------------------------------------------------------------------ progress board (admin/progress.php)

deptReviewRouter.get('/progress', asyncHandler(async (req, res) => {
  const { years, yearId } = await yearOf(req.query);
  const d = req.dept;
  const term = ['odd', 'even'].includes(req.query.term) ? req.query.term : '';
  const [cats, streams] = await Promise.all([
    CourseCategory.find().select('name').sort({ _id: 1 }).lean(),
    Stream.find({ department: d._id, isActive: true }).select('code name').sort({ code: 1 }).lean()
  ]);
  if (!yearId) return res.json({ years, year: null, acts: [], offerings: [], totals: {}, cats, streams, facs: [], canEdit: req.canEdit });
  const all = await Offering.find({ ...(await handledOfferingsQuery(d._id)), academicYear: yearId })
    .populate({ path: 'course', select: 'code name stream' }).populate('category', 'name template').populate('department', 'code')
    .populate('coordinator', 'name').populate('divisions.faculty', 'name').lean();
  const facs = new Map();
  for (const o of all) { if (o.coordinator) facs.set(S(o.coordinator), o.coordinator.name); for (const x of o.divisions) if (x.faculty) facs.set(S(x.faculty), x.faculty.name); }
  let offs = all.filter((o) => (!term || o.term === term)
    && (!isId(req.query.cat) || S(o.category) === req.query.cat)
    && (!isId(req.query.stream) || S(o.course?.stream) === req.query.stream)
    && (!isId(req.query.fac) || S(o.coordinator) === req.query.fac || o.divisions.some((x) => S(x.faculty) === req.query.fac)));
  offs.sort((a, b) => a.semesterNo - b.semesterNo || String(a.course?.code).localeCompare(String(b.course?.code)));
  const totals = boardTotals(offs);
  if (req.query.only === 'review') offs = offs.filter((o) => (o.checklist || []).some((r) => r.status === 'submitted'));
  if (req.query.only === 'requests') offs = offs.filter((o) => (o.unlockRequests || []).some((r) => r.status === 'open'));
  const acts = ACTIVITIES.map((a) => ({ ...a, short: SHORT[a.key] || a.key }));
  const noOut = await noOutcomeDepartments();
  res.json({
    years, year: yearId, cats, streams, canEdit: req.canEdit, totals, acts,
    facs: [...facs.entries()].map(([_id, name]) => ({ _id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    offerings: offs.map((o) => {
      const app = applicableAkeys(ACTIVITY_KEYS, offeringTemplate(o.templateSnapshot, o.category?.template), o.divisions.length, { noPso: noOut.has(S(o.department?._id ?? o.department)) });
      const letters = o.divisions.map((x) => x.letter).sort(letterSort);
      return {
        _id: o._id, code: o.course?.code, name: o.course?.name, semesterNo: o.semesterNo, category: o.category?.name, isLocked: o.isLocked,
        department: S(o.department?._id ?? o.department) !== S(d._id) ? (o.department?.code || '') : '',      // handled for another department
        requests: (o.unlockRequests || []).filter((r) => r.status === 'open').length,
        divisions: letters.length > 1 ? `${letters.length} divisions` : `Div ${letters[0] || '—'}`, coordinator: o.coordinator?.name || '—',
        ...boardCells({ checklist: o.checklist || [], divisionChecklist: o.divisionChecklist || [] }, ACTIVITIES, app)
      };
    })
  });
}));

// ------------------------------------------------------------------ department reports (admin/reports.php)

deptReviewRouter.get('/reports', asyncHandler(async (req, res) => {
  const { years, yearId } = await yearOf(req.query);
  const d = req.dept;
  const term = ['odd', 'even'].includes(req.query.term) ? req.query.term : '';
  const streams = await Stream.find({ department: d._id, isActive: true }).select('code name').sort({ code: 1 }).lean();
  const yearLabel = years.find((y) => S(y._id) === yearId)?.label || '';
  let offs = yearId ? await Offering.find({ department: d._id, academicYear: yearId, ...(term ? { term } : {}) })
    .populate({ path: 'course', select: 'code name stream' }).populate('category', 'name').select('-checklist -divisionChecklist -students -cos').lean() : [];
  if (isId(req.query.stream)) offs = offs.filter((o) => S(o.course?.stream) === req.query.stream);
  offs.sort((a, b) => a.semesterNo - b.semesterNo || String(a.course?.code).localeCompare(String(b.course?.code)));
  const runs = await AttainmentRun.find({ offering: { $in: offs.map((o) => o._id) }, division: null, isFinal: true }).select('offering runNo co outcomes').lean();
  const runOf = Object.fromEntries(runs.map((r) => [S(r.offering), r]));
  const withRun = []; const without = [];
  let maxCo = 0;
  for (const o of offs) {
    const r = runOf[S(o._id)];
    const row = { _id: o._id, code: o.course?.code, name: o.course?.name, semesterNo: o.semesterNo, category: o.category?.name, divisions: o.divisions.map((x) => x.letter).sort(letterSort).join(', ') };
    if (!r) { without.push(row); continue; }
    row.run = r._id; row.runNo = r.runNo;
    row.co = Object.fromEntries((r.co || []).map((c) => [c.coNo, c.final ?? null]));
    row.po = Object.fromEntries((r.outcomes || []).map((x) => [x.code, { target: x.target ?? null, attained: x.attained ?? null }]));
    row.gaps = gapCount(row.po);
    maxCo = Math.max(maxCo, ...Object.keys(row.co).map(Number), 0);
    withRun.push(row);
  }
  // the outcome codes: POs then PSOs of the set used by the first course with a final run
  const setId = withRun.length ? offs.find((o) => S(o._id) === S(withRun[0]._id)).outcomeSet : (await OutcomeSet.findOne({ isActive: true }).select('_id').lean())?._id;
  const set = setId ? await OutcomeSet.findById(setId).lean() : null;
  const dout = set ? await outcomesFor(d._id, set._id, yearLabel) : null;
  const codes = set ? plainTree(outcomeTree(set, dout)).map((o) => o.code) : [];
  const avg = departmentAverages(withRun, codes);
  const cos = Array.from({ length: Math.max(1, maxCo) }, (_, i) => i + 1);

  if (req.query.csv === 'co' || req.query.csv === 'po') {
    const kind = req.query.csv;
    let out = '﻿';
    if (kind === 'co') {
      out += csvLine(['Semester', 'Course code', 'Course name', 'Category', 'Division', ...cos.map((k) => `CO${k}`)]);
      for (const o of withRun) out += csvLine([o.semesterNo, o.code, o.name, o.category, o.divisions, ...cos.map((k) => f2(o.co[k] ?? null))]);
    } else {
      out += csvLine(['Semester', 'Course code', 'Course name', 'Division', ...codes]);
      for (const o of withRun) out += csvLine([o.semesterNo, o.code, o.name, o.divisions, ...codes.map((c) => f2(o.po[c]?.attained ?? null))]);
      out += csvLine(['', 'Department average', '', '', ...codes.map((c) => f2(avg[c].att))]);
      out += csvLine(['', 'Average target', '', '', ...codes.map((c) => f2(avg[c].tgt))]);
    }
    const name = `${kind === 'co' ? 'CO' : 'PO_PSO'}_attainment_${`${d.code}_${yearLabel}${term ? `_${term}` : ''}`.replace(/[^\w-]/g, '_')}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    return res.send(out);
  }
  res.json({ years, year: yearId, streams, codes, cos, withRun, without, avg, total: offs.length, department: { code: d.code, name: d.name } });
}));

// ------------------------------------------------------------------ one course file (admin/review.php)

async function loadForReview(req) {
  if (!isId(req.params.oid)) throw httpError(404, 'Course offering not found.');
  const off = await Offering.findById(req.params.oid)
    .populate({ path: 'course', select: 'code name' }).populate('category', 'name template').populate('academicYear', 'label')
    .populate('coordinator', 'name').populate('divisions.faculty', 'name').select('-students').lean();
  if (!off) throw httpError(404, 'Course offering not found.');
  if (!canSeeDept(req.user, off.department) && !hasAnyRole(req.user, [ROLES.PRINCIPAL, ROLES.IQAC])) throw httpError(403, 'Only the HoD, programme coordinator or department admin reviews course files.');
  off.checklist = off.checklist || []; off.divisionChecklist = off.divisionChecklist || [];
  return off;
}

offeringReviewRouter.get('/review', asyncHandler(async (req, res) => {
  const off = await loadForReview(req);
  const letters = off.divisions.map((d) => d.letter).sort(letterSort);
  const app = applicableAkeys(ACTIVITY_KEYS, offeringTemplate(off.templateSnapshot, off.category?.template), off.divisions.length, { noPso: (await noOutcomeDepartments()).has(S(off.department?._id ?? off.department)) });
  const ids = [...new Set([...off.checklist, ...off.divisionChecklist].map((r) => S(r.updatedBy)).filter(Boolean))];
  const logs = await ObeLog.find({ offering: off._id }).sort({ createdAt: -1 }).limit(40).lean();
  for (const l of logs) if (l.user) ids.push(S(l.user));
  for (const r of off.unlockRequests || []) if (r.by) ids.push(S(r.by));
  const names = Object.fromEntries((await User.find({ _id: { $in: [...new Set(ids)] } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const rowOf = (r) => ({ status: r?.status || 'not_started', remarks: r?.remarks || null, updatedAt: r?.updatedAt || null, updatedBy: names[S(r?.updatedBy)] || '' });
  const counts = {};
  for (const r of off.checklist) counts[r.status] = (counts[r.status] || 0) + 1;
  const final = await AttainmentRun.findOne({ offering: off._id, division: null, isFinal: true }).select('runNo runAt').lean();
  const facultyOf = Object.fromEntries(off.divisions.map((d) => [d.letter, d.faculty?.name || '']));
  res.json({
    offering: { _id: off._id, code: off.course?.code, name: off.course?.name, category: off.category?.name, semesterNo: off.semesterNo, year: off.academicYear?.label, academicYear: off.academicYear?._id, isLocked: off.isLocked, coordinator: off.coordinator?.name || '', department: off.department },
    canEdit: canReviewDepartment(req.user, off.department), multi: letters.length > 1,
    requests: (off.unlockRequests || []).filter((r) => r.status === 'open').map((r) => ({ _id: r._id, page: r.page, akeys: r.akeys, reason: r.reason, at: r.at, by: names[S(r.by)] || '' })),
    divisions: letters.map((l) => ({ letter: l, faculty: facultyOf[l] })),
    counts, allApproved: (counts.approved || 0) === off.checklist.length && off.checklist.length > 0,
    final: final ? { runNo: final.runNo, runAt: final.runAt } : null, statusLabels: STATUS_LABELS,
    steps: ACTIVITIES.filter((a) => app.includes(a.key)).map((a) => ({
      akey: a.key, label: a.label, page: PAGE_OF[a.key] || null, isDiv: DIVISION_KEYS.includes(a.key),
      ...rowOf(off.checklist.find((r) => r.akey === a.key)),
      divisions: DIVISION_KEYS.includes(a.key) && letters.length > 1 ? letters.map((l) => ({ letter: l, faculty: facultyOf[l], ...rowOf(off.divisionChecklist.find((r) => r.akey === a.key && r.division === l)) })) : []
    })),
    log: logs.map((l) => ({ when: l.createdAt, who: names[S(l.user)] || '', action: l.action, detail: l.detail }))
  });
}));

offeringReviewRouter.post('/review', validate(z.object({ action: z.enum(['approve', 'return', 'approve_all', 'lock', 'unlock', 'unlock_steps', 'decline']), akey: z.string().default(''), div: z.string().default(''), remarks: z.string().default(''), request: z.string().default('') })), asyncHandler(async (req, res) => {
  const off = await loadForReview(req);
  if (!canReviewDepartment(req.user, off.department)) throw httpError(403, 'Only the HoD, programme coordinator or department admin can approve, return, unlock or lock a course file.');
  // an unlock request: unlock its steps for a correction (they go back to the faculty as "returned"), or decline it
  if (req.body.action === 'unlock_steps' || req.body.action === 'decline') {
    const r = (off.unlockRequests || []).find((x) => S(x._id) === req.body.request && x.status === 'open');
    if (!r) throw httpError(404, 'This request was already handled.');
    const note = req.body.remarks.trim();
    if (req.body.action === 'unlock_steps') {
      for (const k of r.akeys) if (isLocked(off, k)) setActivity(off, k, 'returned', `Unlocked for correction: ${r.reason}${note ? ` (${note})` : ''}`, req.user._id);
    } else if (note.split(/\s+/).filter(Boolean).length < 3) throw httpError(400, 'Write a short reason for declining.');
    r.status = req.body.action === 'unlock_steps' ? 'done' : 'declined'; r.doneBy = req.user._id; r.doneAt = new Date(); r.note = note;
    await Offering.updateOne({ _id: off._id }, { $set: { checklist: off.checklist, unlockRequests: off.unlockRequests } });
    syncObeTasks(off, req.user._id);
    logAction(off._id, req.user, `unlock:${req.body.action === 'unlock_steps' ? 'granted' : 'declined'}`, `${r.page}${note ? `: ${note}` : ''}`);
    const who = r.by ? await User.findById(r.by) : null;
    if (who) await notifyUser(who, { type: 'unlock_reply', title: `${off.course?.code}: correction ${req.body.action === 'unlock_steps' ? 'unlocked' : 'not allowed'}`, message: req.body.action === 'unlock_steps' ? `You can now correct it. ${note}` : note, link: `/course/${off._id}/${r.page}` }).catch(() => {});
    return res.json({ ok: true, message: req.body.action === 'unlock_steps' ? 'Unlocked. The faculty can correct it and submit again.' : 'Request declined.' });
  }
  const letters = off.divisions.map((d) => d.letter).sort(letterSort);
  const { action, akey, div, remarks } = req.body;
  let r;
  if (action === 'lock' || action === 'unlock') {
    await Offering.updateOne({ _id: off._id }, { $set: { isLocked: action === 'lock' } });
    logAction(off._id, req.user, `offering:${action}`);
    return res.json({ ok: true, message: action === 'lock' ? 'Course locked. Faculty can view but not change it.' : 'Course unlocked.' });
  }
  if (action === 'approve_all') r = approveAll(off, req.user._id);
  else r = reviewStep(off, action, akey, div || null, remarks, letters, ACTIVITY_KEYS, req.user._id);
  if (!r.ok) throw httpError(400, r.message);
  await Offering.updateOne({ _id: off._id }, { $set: { checklist: off.checklist, divisionChecklist: off.divisionChecklist } });
  const frozen = await freezeIfApproved(off, req.user._id);
  if (frozen) r.message = `${r.message} The COs of ${off.course?.code} are now frozen from ${frozen} for this and later years.`;
  syncObeTasks(off, req.user._id);
  logAction(off._id, req.user, `review:${action}`, `${akey}${div ? ` (division ${div})` : ''}${action === 'return' ? `: ${remarks}` : ''}`);
  res.json({ ok: true, message: r.message });
}));

