// One course file (mounted at /api/obe/offerings/:oid): overview and checklist, details and COs,
// CO-WK, CO-PO and CO-PSO (PI ticks), justification, final mapping tables and the Word / PDF report.
// Also /api/obe/my-courses (the faculty's list of course files).
// Access as in the PHP module: the admin (super admin / department admin) and the coordinator change the
// shared parts; division faculty and viewers (principal, HoD …) can read.
import { noOutcomeDepartments, handledOfferingsQuery } from '../../services/obe/deptFlags.js';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Offering, Assessment, Mark, CoMapping, CourseDocument, ObeLog, OutcomeSet, DepartmentOutcomes, Institution, Department, User, AcademicYear } from '../../models/index.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { ROLES, hasAnyRole, canManageDepartment, canReviewDepartment } from '../../utils/roles.js';
import { rulesWith } from '../../services/obe/attainment.js';
import { outcomeTree } from '../../services/obe/outcomes.js';
import { pairAllowed, wkSuggests, piCount } from '../../services/obe/mapping.js';
import { ACTIVITIES, ACTIVITY_KEYS } from '../../services/obe/activities.js';
import { DIVISION_KEYS } from '../../services/obe/attainmentRun.js';
import {
  applicableAkeys, courseProgress, nextStep, setActivity, touchStep, statusOf, offeringTemplate, PAGE_OF, PAGE_OWNER, STATUS_LABELS
} from '../../services/obe/checklist.js';
import {
  plainTree, plainCos, poWkOf, coWkOf, ticksOf, checkCos, recompute, missingJustifications, pruneUnsupported, visibleOutcomes,
  applyPiTicks, justificationCells, applyJustifications, mappingReport, mappingReportBody, reportDocument, reportFilename,
  REPORT_SECTIONS, DEFAULT_SECTIONS, divisionList, MIN_JUSTIFICATION_WORDS
} from '../../services/obe/courseFile.js';
import { wkAllowed } from '../../services/obe/mapping.js';
import { letterSort } from '../../services/obe/offerings.js';
import { DOC_TYPES, DIVISION_DOCS, pdfProblem, safeName, humanSize, currentDivision } from '../../services/obe/documents.js';
import { saveFile, openFile } from '../../services/storage.js';
import { syncObeTasks } from '../../services/obe/taskSync.js';
import { applyFrozen, openVersion, versionsOf } from '../../services/obe/coVersions.js';
import { outcomesFor } from '../../services/obe/deptOutcomes.js';
import { LOCK_PAGES, LOCK_MESSAGE, lockedPages, isLocked, openRequests, requestProblem } from '../../services/obe/locks.js';
import { notifyUser } from '../../services/notify.js';
import { syncRoster } from '../../services/obe/roster.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });

const router = Router({ mergeParams: true });
export const myCoursesRouter = Router();
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');

// ------------------------------------------------------------------ loading and access

/** Coordinator, member (division faculty), viewer, or '' (no access). */
export function roleIn(user, off) {
  const uid = S(user._id);
  if (S(off.coordinator) === uid) return 'coordinator';
  if (off.divisions.some((d) => S(d.faculty) === uid)) return 'member';
  // point 9: the HoD, PC, department admin and super admin monitor the course files; they view, not edit
  if (canManageDepartment(user, off.department)) return 'viewer';
  if (hasAnyRole(user, [ROLES.PRINCIPAL, ROLES.IQAC])) return 'viewer';
  if (hasAnyRole(user, [ROLES.HOD, ROLES.VIEWER, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.DEPT_ADMIN]) && S(user.departmentRef) === S(off.department)) return 'viewer';
  // the HoD / PC / department admin of the department whose staff handle the course (e.g. first year: maths, physics
  // taught in every branch) monitor it like their own department's (faculty populated with departmentRef)
  const handlers = [off.coordinator, ...off.divisions.map((d) => d.faculty)].filter((x) => x && x.departmentRef);
  if (user.departmentRef && hasAnyRole(user, [ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.DEPT_ADMIN]) && handlers.some((x) => S(x.departmentRef) === S(user.departmentRef))) return 'viewer';
  return '';
}

/**
 * An evaluator who has no other part in the course opens only the reviews whose panel they are on: the page of the
 * review and its marks (their own column), plus the frame of the course file. Everything else is refused.
 */
const EVALUATOR_ROUTES = [
  ['GET', /^\/$/],
  ['GET', /^\/assess\/([^/]+)$/],
  ['GET', /^\/assess\/([^/]+)\/panel$/],
  ['GET', /^\/assess\/([^/]+)\/rubric\/marks$/],
  ['PUT', /^\/assess\/([^/]+)\/rubric\/marks$/],
  ['GET', /^\/assess\/([^/]+)\/rubric\/template\.csv$/],
  ['POST', /^\/assess\/([^/]+)\/rubric\/upload$/]
];
function evaluatorGate(req, reviews) {
  const path = req.path.replace(/\/+$/, '') || '/';
  const hit = EVALUATOR_ROUTES.find(([m, re]) => m === req.method && re.test(path));
  const aid = hit && path.match(hit[1])[1];
  if (hit && (!aid || reviews.some((r) => S(r._id) === aid))) return;
  throw httpError(403, 'As an evaluator you can open only the reviews whose panel you are on.');
}

export async function load(req) {
  if (!isId(req.params.oid)) throw httpError(404, 'Course offering not found.');
  const off = await Offering.findById(req.params.oid)
    .populate({ path: 'course', select: 'code name ltpc semesterNo scheme courseType L T P R credits hoursPerWeek ciaMarks eseMarks', populate: [{ path: 'scheme', select: 'name' }, { path: 'courseType', select: 'code name component' }] })
    .populate('category', 'code name template').populate('academicYear', 'label')
    .populate('divisions.faculty', 'name designation departmentRef').populate('coordinator', 'name designation departmentRef').lean();
  if (!off) throw httpError(404, 'Course offering not found.');
  let role = roleIn(req.user, off);
  // a member of an evaluation panel (project reviews …) with no other part in the course: opens only those reviews
  let reviews = null;
  if (!role) {
    reviews = await Assessment.find({ offering: off._id, $or: off.divisions.map((d) => ({ [`panel.${d.letter}.user`]: S(req.user._id) })) }).select('name heldOn').sort({ heldOn: 1, name: 1 }).lean();
    if (reviews.length) { role = 'evaluator'; evaluatorGate(req, reviews); }
  }
  if (!role) throw httpError(403, 'You are not assigned to this course.');
  // a core course takes its class list from the department's students list (adds the ones not in it yet)
  await syncRoster(off);
  const [set, deptOut, inst, cells, dept] = await Promise.all([
    OutcomeSet.findById(off.outcomeSet).lean(),
    outcomesFor(off.department, off.outcomeSet, off.academicYear?.label),
    Institution.findOne({ key: 'main' }).lean(),
    CoMapping.find({ offering: off._id }).lean(),
    Department.findById(off.department).select('obeTargetPct').lean()
  ]);
  off.checklist = off.checklist || []; off.divisionChecklist = off.divisionChecklist || [];
  // COs frozen for this course from an earlier (or this) year come in here
  const coLock = await applyFrozen(off);
  const ctx = {
    coLock, reviews,
    off, role,
    canEdit: !off.isLocked && (role === 'admin' || role === 'coordinator'),
    canReview: canReviewDepartment(req.user, off.department),
    tree: plainTree(outcomeTree(set, deptOut)),
    wks: [...(set?.wks || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((w) => ({ code: w.code, statement: w.statement || '' })),
    rules: courseRules(rulesWith(inst?.calcRules || {}), dept?.obeTargetPct ?? null, off.coCutoffs),
    // the PC of the department may set the CO cut-offs and the weights of a course, like its coordinator
    isPC: hasAnyRole(req.user, [ROLES.SUPERADMIN]) || (hasAnyRole(req.user, [ROLES.COORDINATOR]) && S(req.user.departmentRef) === S(off.department)),
    institutionTargetPct: rulesWith(inst?.calcRules || {}).target_pct,
    deptTargetPct: dept?.obeTargetPct ?? null,
    cos: plainCos(off.cos),
    cells: cells.map((c) => ({ coId: S(c.coId), outcomeId: S(c.outcomeId), piIds: (c.piIds || []).map(S), strength: c.strength, value: c.value ?? null, justification: c.justification ?? null })),
    institutionName: inst?.name || '',
    maxMb: inst?.maxUploadMb || 10
  };
  ctx.canWeights = !off.isLocked && (ctx.canEdit || ctx.isPC);
  // the evaluation panels of reviews (projects): the PC or the HoD of the department
  ctx.isHod = hasAnyRole(req.user, [ROLES.HOD]) && S(req.user.departmentRef) === S(off.department);
  ctx.canPanel = !off.isLocked && (ctx.isPC || ctx.isHod || role === 'admin');
  ctx.template = offeringTemplate(off.templateSnapshot, off.category?.template);
  ctx.noOutcomes = (await noOutcomeDepartments()).has(S(off.department?._id ?? off.department));
  ctx.applicable = applicableAkeys(ACTIVITY_KEYS, ctx.template, off.divisions.length, { noPso: ctx.noOutcomes });
  return ctx;
}

/**
 * The rules of one course: the CO cut-off (target_pct) is the department's when the PC has set one, else the
 * institution's; co_target holds the cut-offs the coordinator changed for single COs ({ coNo: % }).
 */
export function courseRules(base, deptPct, coCutoffs) {
  const r = { ...base };
  if (deptPct !== null && deptPct !== undefined) r.target_pct = Number(deptPct);
  r.co_target = {};
  for (const [k, v] of Object.entries(coCutoffs || {})) if (v !== null && v !== '' && Number(v) > 0) r.co_target[Number(k)] = Number(v);
  return r;
}

/** Changes to the shared parts: the coordinator or the admin, and not locked. page: refuse if that step was submitted (locked). */
export function mustEdit(ctx, page = null) {
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!ctx.canEdit) throw httpError(403, 'This part of the course file is prepared by the coordinator.');
  if (page && lockedPages(ctx.off)[page]) throw httpError(403, LOCK_MESSAGE);
}

/** Division letters in order, and the ones this user teaches (only those can be changed by them). */
export const lettersOf = (off) => [...off.divisions].sort((a, b) => letterSort(a.letter, b.letter)).map((d) => d.letter);
export function myDivisionsOf(ctx, user) {
  // only the divisions the user teaches: everyone else (coordinator, PC, HoD, admins) views and monitors them
  return [...ctx.off.divisions].filter((d) => S(d.faculty) === S(user._id)).map((d) => d.letter).sort(letterSort);
}
/** May the user change this division's parts? Only its own faculty member (and not when the course file is locked). */
export const canEditDivision = (ctx, user, div) => !ctx.off.isLocked && div !== null && myDivisionsOf(ctx, user).includes(div);

const cellKey = (c) => `${c.coId}|${c.outcomeId}`;

/** Record an action in the course file's activity log (log_action). Never stops the request. */
export function logAction(offeringId, user, action, detail = '') {
  ObeLog.create({ offering: offeringId, user: user?._id ?? null, action, detail: String(detail).slice(0, 500) }).catch(() => {});
}

/** Write the cells that changed; remove cells of removed COs / outcomes. */
async function saveCells(ctx, next) {
  const old = new Map(ctx.cells.map((c) => [cellKey(c), c]));
  const keep = new Set(next.map(cellKey));
  const ops = [];
  for (const c of next) {
    const o = old.get(cellKey(c));
    const same = o && o.strength === c.strength && o.value === c.value && o.justification === c.justification
      && o.piIds.length === c.piIds.length && o.piIds.every((p, i) => p === c.piIds[i]);
    if (same) continue;
    ops.push({ updateOne: { filter: { offering: ctx.off._id, coId: c.coId, outcomeId: c.outcomeId }, update: { $set: { piIds: c.piIds, strength: c.strength, value: c.value, justification: c.justification } }, upsert: true } });
  }
  const gone = ctx.cells.filter((c) => !keep.has(cellKey(c)));
  for (const c of gone) ops.push({ deleteOne: { filter: { offering: ctx.off._id, coId: c.coId, outcomeId: c.outcomeId } } });
  if (ops.length) await CoMapping.bulkWrite(ops, { ordered: false });
  ctx.cells = next;
}

/** refresh_mapping: bring stored values up to date (rules may have changed), unless locked. */
export async function refresh(ctx) {
  if (!ctx.off.isLocked && ctx.cos.length) await saveCells(ctx, recompute(ctx.cos, ctx.tree, ctx.cells, ctx.rules));
}

export async function saveChecklist(ctx, extra = {}) {
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { checklist: ctx.off.checklist, divisionChecklist: ctx.off.divisionChecklist, ...extra } });
  syncObeTasks(ctx.off);                       // the course file's NBA tasks follow its steps (in the background)
}

export const progressOf = (ctx) => courseProgress(ctx.off.checklist, ctx.applicable, ctx.off.templateSnapshot);
export const nextOf = (ctx, page) => nextStep(progressOf(ctx), page);

/** The answer of every save: messages, the next page (after "Save and continue") and the new progress. */
export const reply = (res, ctx, messages, next = null) => res.json({ ok: true, messages, next, progress: progressOf(ctx) });

// ------------------------------------------------------------------ overview

router.get('/', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const uid = S(req.user._id);
  const ids = [...new Set([...off.checklist, ...off.divisionChecklist].map((r) => S(r.updatedBy)).concat((off.unlockRequests || []).map((r) => S(r.by))).filter(Boolean))];
  const names = Object.fromEntries((await User.find({ _id: { $in: ids } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const st = Object.fromEntries(off.checklist.map((r) => [r.akey, r]));
  const checklist = ACTIVITIES.map((a) => {
    const r = st[a.key] || {};
    return { akey: a.key, label: a.label, status: r.status || 'not_started', remarks: r.remarks || null, updatedAt: r.updatedAt || null, updatedBy: names[S(r.updatedBy)] || '', applicable: ctx.applicable.includes(a.key), page: PAGE_OF[a.key] || null };
  });
  const divisions = [...off.divisions].sort((a, b) => letterSort(a.letter, b.letter)).map((d) => ({ letter: d.letter, faculty: d.faculty ? { _id: S(d.faculty), name: d.faculty.name } : null }));
  const myDivisions = divisions.filter((d) => d.faculty?._id === uid).map((d) => d.letter);
  const faculty = [];
  const seen = new Set();
  for (const d of divisions) if (d.faculty && !seen.has(d.faculty._id)) { seen.add(d.faculty._id); faculty.push({ name: d.faculty.name, coordinator: d.faculty._id === S(off.coordinator) }); }
  if (off.coordinator && !seen.has(S(off.coordinator))) faculty.push({ name: off.coordinator.name, coordinator: true });
  const poWk = poWkOf(ctx.tree);
  res.json({
    offering: {
      _id: off._id, code: off.course?.code, name: off.course?.name, ltpc: off.course?.ltpc || '', scheme: off.course?.scheme?.name || '',
      L: off.course?.L ?? null, T: off.course?.T ?? null, P: off.course?.P ?? null, R: off.course?.R ?? null, credits: off.course?.credits ?? null,
      hoursPerWeek: off.course?.hoursPerWeek ?? null, ciaMarks: off.course?.ciaMarks ?? null, eseMarks: off.course?.eseMarks ?? null,
      courseType: off.course?.courseType ? { code: off.course.courseType.code, name: off.course.courseType.name } : null,
      category: off.category?.name, categoryCode: off.category?.code, semesterNo: off.semesterNo, term: off.term, year: off.academicYear?.label,
      batch: off.batch || '', isLocked: off.isLocked, divisions, coordinator: off.coordinator ? { _id: S(off.coordinator), name: off.coordinator.name } : null, department: off.department
    },
    role: ctx.role, canEdit: ctx.canEdit, canReview: ctx.canReview, myDivisions, faculty,
    reviews: ctx.reviews ? ctx.reviews.map((a) => ({ _id: S(a._id), name: a.name })) : null,
    locked: lockedPages(off), lockPages: LOCK_PAGES,
    requests: openRequests(off).map((r) => ({ _id: r._id, page: r.page, reason: r.reason, at: r.at, by: names[S(r.by)] || '' })),
    // point 9: every division's plans, marks, results, survey and attainment at a glance (for monitoring)
    monitor: divisions.map((d) => ({ letter: d.letter, faculty: d.faculty?.name || '', steps: DIVISION_KEYS.filter((k) => ctx.applicable.includes(k)).map((k) => {
      const r = off.divisionChecklist.find((x) => x.division === d.letter && x.akey === k) || {};
      return { akey: k, page: PAGE_OF[k], status: r.status || 'not_started', remarks: r.remarks || null };
    }) })),
    progress: progressOf(ctx), checklist, statusLabels: STATUS_LABELS, pageOwner: PAGE_OWNER,
    cos: ctx.cos, missing: ctx.cos.length ? missingJustifications(ctx.cells) : 0,
    used: ctx.cos.filter((c) => c.wks.length || ctx.cells.some((m) => m.coId === c.id && m.piIds.length)).map((c) => c.co_no),
    ref: {
      outcomes: ctx.tree.map((o) => ({ id: o.id, type: o.type, code: o.code, title: o.title, statement: o.statement, piCount: piCount(o) })),
      wks: ctx.wks, poWk
    },
    rules: { map_levels: ctx.rules.map_levels, ignore_low_mapping: Boolean(ctx.rules.ignore_low_mapping) },
    minWords: MIN_JUSTIFICATION_WORDS,
    coLock: { locked: Boolean(ctx.coLock?.locked), message: ctx.coLock?.message || '', fromYear: ctx.coLock?.version?.fromYear || '', status: ctx.coLock?.version?.status || '', reason: ctx.coLock?.version?.reason || '' },
    coVersions: await versionsOf(off.course?._id),
    canOpenCoVersion: ctx.canReview
  });
}));

/** The PC (HoD / OBE coordinator / department admin) opens a new version of the frozen COs from this year, with a reason. */
router.post('/co-version', validate(z.object({ reason: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  if (!ctx.canReview) throw httpError(403, 'Only the PC, HoD, OBE coordinator or department admin can open a new CO version.');
  const reason = req.body.reason.trim();
  if (reason.split(/\s+/).filter(Boolean).length < 3) throw httpError(400, 'Write the reason for the new CO version (e.g. "syllabus revised by BoS on …").');
  const year = await openVersion(ctx.off, req.user._id, reason);
  logAction(ctx.off._id, req.user, 'cos:new-version', `from ${year}: ${reason}`);
  res.json({ ok: true, message: `A new CO version is open from ${year}. The course coordinator can now change the COs; approving them freezes the new version. Earlier years keep their COs.` });
}));

// ------------------------------------------------------------------ details and COs (details.php)

router.put('/cos', validate(z.object({ count: z.union([z.string(), z.number()]).default(4), mode: z.enum(['draft', 'complete']).default('draft'), cos: z.array(z.object({ statement: z.string().default(''), bloom: z.string().default(''), kLevel: z.string().default('') })).default([]) })), asyncHandler(async (req, res) => {
  const ctx = await load(req); mustEdit(ctx, 'details');
  if (ctx.coLock?.locked) throw httpError(403, ctx.coLock.message);
  const complete = req.body.mode === 'complete';
  const { rows, errors } = checkCos(req.body, complete);
  if (errors.length) return res.status(400).json({ error: 'Not saved.', errors });
  const old = Object.fromEntries((ctx.off.cos || []).map((c) => [c.coNo, c]));
  const gone = (ctx.off.cos || []).filter((c) => c.coNo > rows.length && (c.wks?.length || ctx.cells.some((m) => m.coId === S(c._id) && m.piIds.length)));
  const lockedLater = ['co_wk', 'co_pi_po', 'co_pi_pso', 'justification'].filter((k) => isLocked(ctx.off, k));
  if (gone.length && lockedLater.length) throw httpError(403, `Removing ${gone.map((c) => `CO${c.coNo}`).join(', ')} would change mapping steps that are submitted and locked. Ask the HoD or PC to unlock those steps too.`);
  const cos = rows.map((r) => {
    const o = old[r.co_no];
    return { _id: o?._id || new mongoose.Types.ObjectId(), coNo: r.co_no, statement: r.statement, bloom: r.bloom, kLevel: r.kLevel, wks: o?.wks || [] };
  });
  ctx.off.cos = cos;
  ctx.cos = plainCos(cos);
  const uid = req.user._id;
  if (complete) { setActivity(ctx.off, 'course_info', 'submitted', null, uid); setActivity(ctx.off, 'cos', 'submitted', null, uid); }
  else { touchStep(ctx.off, 'course_info', uid); touchStep(ctx.off, 'cos', uid); }
  await saveChecklist(ctx, { cos });
  await saveCells(ctx, recompute(ctx.cos, ctx.tree, ctx.cells, ctx.rules));      // removed COs lose their mappings
  logAction(ctx.off._id, req.user, 'cos:save', `${cos.length} COs${complete ? ', completed' : ''}`);
  reply(res, ctx, [{ t: 'ok', m: complete ? 'Course outcomes saved.' : 'Draft saved.' }], complete ? nextOf(ctx, 'details') : null);
}));

// ------------------------------------------------------------------ CO-WK (wk.php)

router.put('/co-wk', validate(z.object({ wks: z.record(z.array(z.string())).default({}), mode: z.enum(['draft', 'complete']).default('draft') })), asyncHandler(async (req, res) => {
  const ctx = await load(req); mustEdit(ctx, 'wk');
  if (!ctx.cos.length) throw httpError(400, 'Enter the COs first under Details & COs.');
  const valid = new Set(ctx.wks.map((w) => w.code));
  const order = ctx.wks.map((w) => w.code);
  const cos = (ctx.off.cos || []).map((c) => ({ ...c, wks: order.filter((code) => valid.has(code) && (req.body.wks[S(c._id)] || []).includes(code)) }));
  ctx.off.cos = cos; ctx.cos = plainCos(cos);
  const uid = req.user._id;
  const messages = [];
  const { cells, removed } = pruneUnsupported(ctx.cos, ctx.tree, ctx.cells);
  if (removed && isLocked(ctx.off, 'co_pi_po')) throw httpError(403, `These WK changes would remove ${removed} PI tick(s) on the CO–PO page, which is submitted and locked. Ask the HoD or PC to unlock CO–PO mapping too.`);
  if (removed) { touchStep(ctx.off, 'co_pi_po', uid); messages.push({ t: 'error', m: `${removed} PI tick(s) on the CO–PO page were removed because the WKs you chose no longer support those POs.` }); }
  const complete = req.body.mode === 'complete';
  const empty = ctx.cos.filter((c) => !c.wks.length);
  if (complete && empty.length) {
    touchStep(ctx.off, 'co_wk', uid);
    messages.push({ t: 'error', m: `Saved, but not marked complete: ${empty.map((c) => `CO${c.co_no}`).join(', ')} has no WK ticked.` });
  } else {
    if (complete) setActivity(ctx.off, 'co_wk', 'submitted', null, uid); else touchStep(ctx.off, 'co_wk', uid);
    if (!removed) messages.push({ t: 'ok', m: complete ? 'CO–WK mapping saved.' : 'Draft saved.' });
  }
  await saveChecklist(ctx, { cos });
  await saveCells(ctx, recompute(ctx.cos, ctx.tree, cells, ctx.rules));
  logAction(ctx.off._id, req.user, 'co_wk:save', removed ? `${removed} PI tick(s) removed` : '');
  reply(res, ctx, messages, complete && !empty.length ? nextOf(ctx, 'wk') : null);
}));

// ------------------------------------------------------------------ CO-PO / CO-PSO (pi_mapping.php)

const typeOf = (req) => {
  const t = String(req.params.type).toUpperCase();
  if (t !== 'PO' && t !== 'PSO') throw httpError(404, 'Not found.');
  return t;
};

router.get('/mapping/:type', asyncHandler(async (req, res) => {
  const type = typeOf(req);
  const ctx = await load(req);
  await refresh(ctx);
  const { list, hidden } = visibleOutcomes(type, ctx.cos, ctx.tree);
  const poWk = poWkOf(ctx.tree); const coWk = coWkOf(ctx.cos);
  const allowed = wkAllowed(ctx.cos, coWk, poWk);
  res.json({
    type, hidden, cos: ctx.cos, canEdit: ctx.canEdit,
    outcomes: list.map((o) => ({
      ...o, piCount: piCount(o), wkLinked: Boolean(poWk[o.id]),
      allowed: Object.fromEntries(ctx.cos.map((c) => [c.id, pairAllowed(allowed, poWk, c.id, o.id)])),
      suggests: Object.fromEntries(ctx.cos.map((c) => [c.id, wkSuggests(coWk, poWk, c.id, o.id)]))
    })),
    ticks: ticksOf(ctx.cells),
    rules: { map_levels: ctx.rules.map_levels, ignore_low_mapping: Boolean(ctx.rules.ignore_low_mapping) }
  });
}));

router.put('/mapping/:type', validate(z.object({ ticks: z.record(z.array(z.string())).default({}), mode: z.enum(['draft', 'complete']).default('draft') })), asyncHandler(async (req, res) => {
  const type = typeOf(req);
  const ctx = await load(req); mustEdit(ctx, type.toLowerCase());
  if (!ctx.cos.length) throw httpError(400, 'Enter the COs first under Details & COs.');
  const akey = type === 'PO' ? 'co_pi_po' : 'co_pi_pso';
  const base = recompute(ctx.cos, ctx.tree, ctx.cells, ctx.rules);
  const before = missingJustifications(base);
  const next = recompute(ctx.cos, ctx.tree, applyPiTicks(type, ctx.cos, ctx.tree, base, req.body.ticks), ctx.rules);
  const uid = req.user._id;
  const complete = req.body.mode === 'complete';
  if (complete) setActivity(ctx.off, akey, 'submitted', null, uid); else touchStep(ctx.off, akey, uid);
  // new mapping cells without a justification re-open the justification step
  if (missingJustifications(next) > before && ['submitted', 'approved'].includes(statusOf(ctx.off, 'justification'))) touchStep(ctx.off, 'justification', uid);
  await saveCells(ctx, next);
  await saveChecklist(ctx);
  logAction(ctx.off._id, req.user, `mapping:${type.toLowerCase()}`, complete ? 'completed' : 'draft');
  reply(res, ctx, [{ t: 'ok', m: complete ? `CO–${type} mapping saved.` : 'Draft saved.' }], complete ? nextOf(ctx, type.toLowerCase()) : null);
}));

// ------------------------------------------------------------------ justification (justify.php)

router.get('/justify', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  await refresh(ctx);
  res.json({ canEdit: ctx.canEdit, minWords: MIN_JUSTIFICATION_WORDS, cells: justificationCells(ctx.cos, ctx.tree, ctx.cells, ctx.wks) });
}));

router.put('/justify', validate(z.object({ texts: z.record(z.string()).default({}), mode: z.enum(['draft', 'complete']).default('draft') })), asyncHandler(async (req, res) => {
  const ctx = await load(req); mustEdit(ctx, 'justify');
  await refresh(ctx);
  const need = justificationCells(ctx.cos, ctx.tree, ctx.cells, ctx.wks);
  const { cells, short } = applyJustifications(ctx.cells, need, req.body.texts);
  await saveCells(ctx, cells);
  const complete = req.body.mode === 'complete';
  const uid = req.user._id;
  let messages; let next = null;
  if (complete && short.length) {
    touchStep(ctx.off, 'justification', uid);
    messages = [{ t: 'error', m: `Saved, but not marked complete. These need at least ${MIN_JUSTIFICATION_WORDS} words: ${short.join(', ')}` }];
  } else if (complete && !need.length) {
    messages = [{ t: 'error', m: 'There are no mappings to justify yet.' }];
  } else {
    if (complete) setActivity(ctx.off, 'justification', 'submitted', null, uid); else touchStep(ctx.off, 'justification', uid);
    messages = [{ t: 'ok', m: complete ? 'Justifications saved.' : 'Draft saved.' }];
    if (complete) next = nextOf(ctx, 'justify');
  }
  await saveChecklist(ctx);
  logAction(ctx.off._id, req.user, 'justification:save', complete ? 'completed' : 'draft');
  reply(res, ctx, messages, next);
}));

// ------------------------------------------------------------------ final mapping and the report (final.php)

router.get('/final', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  await refresh(ctx);
  res.json({
    hasCos: ctx.cos.length > 0, report: mappingReport(ctx.cos, ctx.tree, ctx.cells, ctx.wks),
    sections: REPORT_SECTIONS, defaultSections: DEFAULT_SECTIONS, ignoreLow: Boolean(ctx.rules.ignore_low_mapping),
    next: nextOf(ctx, 'final')
  });
}));

router.get('/final/download', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  await refresh(ctx);
  const kind = req.query.format === 'pdf' ? 'pdf' : 'word';
  const sections = req.query.s ? String(req.query.s).split(',') : DEFAULT_SECTIONS;
  const withAvg = req.query.avg !== '0';
  const { off } = ctx;
  const dept = await Department.findById(off.department).select('name').lean();
  const faculty = [];
  const seen = new Set();
  for (const d of [...off.divisions].sort((a, b) => letterSort(a.letter, b.letter))) {
    if (d.faculty && !seen.has(S(d.faculty))) { seen.add(S(d.faculty)); faculty.push({ name: d.faculty.name, designation: d.faculty.designation, coordinator: S(d.faculty) === S(off.coordinator) }); }
  }
  if (off.coordinator && !seen.has(S(off.coordinator))) faculty.unshift({ name: off.coordinator.name, designation: off.coordinator.designation, coordinator: true });
  faculty.sort((a, b) => (b.coordinator - a.coordinator) || a.name.localeCompare(b.name));   // coordinator first, as in PHP (ORDER BY role)
  const d = new Date();
  const meta = {
    institution: ctx.institutionName, department: dept?.name || '', code: off.course?.code || '', name: off.course?.name || '',
    category: off.category?.name || '', ltpc: off.course?.ltpc || '', credits: off.course?.credits ?? null, semester: off.semesterNo, scheme: off.course?.scheme?.name || '',
    year: off.academicYear?.label || '', batchDivision: `${off.batch || ''} / ${divisionList(off.divisions)}`, faculty,
    ignoreLow: Boolean(ctx.rules.ignore_low_mapping),
    date: `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
  };
  const body = mappingReportBody(mappingReport(ctx.cos, ctx.tree, ctx.cells, ctx.wks), ctx.cos, ctx.wks, meta, sections, withAvg);
  const name = reportFilename(meta.code);
  const doc = reportDocument(body, 'CO-PO-PSO Mapping', name, kind);
  if (kind === 'pdf') { res.type('html').send(doc); return; }
  res.setHeader('Content-Type', 'application/msword; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.doc"`);
  res.send(doc);
}));

// ------------------------------------------------------------------ request to unlock a submitted step

/** The editor of a locked step asks the HoD / PC to unlock it for a correction. */
router.post('/unlock-request', validate(z.object({ page: z.string(), reason: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!ctx.canEdit) throw httpError(403, 'This part of the course file is prepared by the coordinator.');
  const problem = requestProblem(ctx.off, req.body.page, req.body.reason);
  if (problem) throw httpError(400, problem);
  const reason = req.body.reason.trim();
  const akeys = LOCK_PAGES[req.body.page].filter((k) => isLocked(ctx.off, k));
  await Offering.updateOne({ _id: ctx.off._id }, { $push: { unlockRequests: { page: req.body.page, akeys, reason, by: req.user._id, at: new Date(), status: 'open' } } });
  logAction(ctx.off._id, req.user, 'unlock:request', `${req.body.page}: ${reason}`);
  // tell the department's reviewers (HoD, PC, OBE coordinator, department admin)
  const reviewers = await User.find({ departmentRef: ctx.off.department, isActive: true, roles: { $in: [ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.DEPT_ADMIN] } });
  const title = `Unlock request: ${ctx.off.course?.code} – ${ACTIVITIES.find((a) => a.key === akeys[0])?.label || req.body.page}`;
  for (const u of reviewers) {
    if (S(u._id) === S(req.user._id)) continue;
    await notifyUser(u, { type: 'unlock_request', title, message: `${req.user.name} asks to correct "${title.split(' – ')[1]}" of ${ctx.off.course?.code}: ${reason}`, link: `/obe/review/${ctx.off._id}` }).catch(() => {});
  }
  res.json({ ok: true, messages: [{ t: 'ok', m: 'Request sent to the HoD and programme coordinator. You will be told when the step is unlocked.' }] });
}));

// ------------------------------------------------------------------ documents (docs.php, Uploads.php, download.php)

const docView = (d, names) => ({ _id: d._id, originalName: d.originalName, versionNo: d.versionNo, size: humanSize(d.size), uploadedBy: names[S(d.uploadedBy)] || '', uploadedAt: d.uploadedAt });

router.get('/docs', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const all = lettersOf(off); const mine = myDivisionsOf(ctx, req.user);
  const div = currentDivision(all, mine, req.query.div, null);
  const docs = await CourseDocument.find({ offering: off._id, docType: { $in: Object.keys(DOC_TYPES) } }).sort({ versionNo: -1 }).lean();
  const names = Object.fromEntries((await User.find({ _id: { $in: [...new Set(docs.map((d) => S(d.uploadedBy)))] } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const listOf = (type, d) => docs.filter((x) => x.docType === type && (type === 'syllabus' ? true : x.division === d)).map((x) => docView(x, names));
  const row = (type, d) => (d === null || !DIVISION_DOCS.includes(type) ? off.checklist.find((r) => r.akey === type) : off.divisionChecklist.find((r) => r.akey === type && r.division === d)) || {};
  const box = (type, d) => { const r = row(type, d); return { type, label: DOC_TYPES[type], list: listOf(type, d), status: r.status || 'not_started', remarks: r.remarks || null }; };
  const facultyOf = Object.fromEntries(off.divisions.map((d) => [d.letter, d.faculty?.name || '']));
  res.json({
    div, divisions: all.map((l) => ({ letter: l, faculty: facultyOf[l] })), myDivisions: mine, maxMb: ctx.maxMb,
    canEditCourse: ctx.canEdit, canEditDivision: canEditDivision(ctx, req.user, div),
    syllabus: box('syllabus', null),
    plans: DIVISION_DOCS.map((t) => box(t, div)),
    all: all.map((l) => ({ letter: l, faculty: facultyOf[l], docs: DIVISION_DOCS.map((t) => { const b = box(t, l); return { type: t, current: b.list[0] || null, status: b.status }; }) })),
    next: nextOf(ctx, 'docs')
  });
}));

router.post('/docs', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const type = String(req.body.docType || '');
  if (!DOC_TYPES[type]) throw httpError(400, 'Unknown document type.');
  const perDiv = DIVISION_DOCS.includes(type);
  const all = lettersOf(ctx.off);
  const div = perDiv ? currentDivision(all, myDivisionsOf(ctx, req.user), req.body.div, null) : null;
  const allowed = perDiv ? canEditDivision(ctx, req.user, div) : ctx.canEdit;
  if (!allowed) throw httpError(403, perDiv ? `Only the faculty of division ${div} can upload this.` : 'Only the coordinator can upload the syllabus.');
  const problem = pdfProblem(req.file?.buffer, ctx.maxMb);
  if (problem) throw httpError(400, problem);
  const name = safeName(req.file.originalname);
  const storageId = await saveFile({ buffer: req.file.buffer, filename: name, contentType: 'application/pdf', bucketName: 'coursefiles', metadata: { offering: S(ctx.off._id), docType: type, division: div, uploadedBy: S(req.user._id) } });
  const q = { offering: ctx.off._id, docType: type, division: div };
  const last = await CourseDocument.findOne(q).sort({ versionNo: -1 }).select('versionNo').lean();
  await CourseDocument.updateMany(q, { $set: { isCurrent: false } });
  await CourseDocument.create({ ...q, originalName: name, storageId, mimeType: 'application/pdf', size: req.file.size, versionNo: (last?.versionNo || 0) + 1, isCurrent: true, uploadedBy: req.user._id, uploadedAt: new Date() });
  setActivity(ctx.off, type, 'submitted', null, req.user._id, perDiv ? div : null);
  await saveChecklist(ctx);
  logAction(ctx.off._id, req.user, `doc:${type}`, `${name}${perDiv ? ` (division ${div})` : ''}`);
  reply(res, ctx, [{ t: 'ok', m: `${DOC_TYPES[type]} uploaded${perDiv ? ` for division ${div}` : ''}.` }]);
}));

/** Sends a stored document, only to the course's faculty, viewers and the admin. ?dl=1 to download. */
router.get('/docs/:docId/file', asyncHandler(async (req, res) => {
  if (!isId(req.params.oid) || !isId(req.params.docId)) throw httpError(404, 'File not found.');
  const off = await Offering.findById(req.params.oid).select('department coordinator divisions').lean();
  if (!off) throw httpError(404, 'File not found.');
  if (!roleIn(req.user, off)) throw httpError(403, 'You are not assigned to this course.');
  const d = await CourseDocument.findOne({ _id: req.params.docId, offering: off._id }).lean();
  if (!d) throw httpError(404, 'File not found.');
  const name = d.originalName.replace(/["\r\n]/g, '');
  res.setHeader('Content-Type', d.mimeType === 'application/pdf' ? 'application/pdf' : 'application/octet-stream');
  const ascii = name.replace(/[^\x20-\x7E]/g, '_');   // header values must be plain ASCII; the real name goes in filename*
  res.setHeader('Content-Disposition', `${req.query.dl === '1' ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  openFile(d.storageId, 'coursefiles').on('error', () => { if (!res.headersSent) res.status(404).json({ error: 'The file is missing on the server. Tell the admin.' }); else res.end(); }).pipe(res);
}));

// ================================================================== my courses (dashboard.php)

/** The reviews this user evaluates (evaluation panels), with how many students they have marked. */
myCoursesRouter.get('/evaluations', asyncHandler(async (req, res) => {
  const uid = S(req.user._id);
  const letters = 'ABCDEFGHIJKL'.split('');
  const list = await Assessment.find({ $or: letters.map((l) => ({ [`panel.${l}.user`]: uid })) }).select('name offering panel items heldOn').lean();
  if (!list.length) return res.json({ items: [] });
  const offs = new Map((await Offering.find({ _id: { $in: list.map((a) => a.offering) } }).populate('course', 'code name').populate('academicYear', 'label').select('course academicYear semesterNo students divisions isLocked').lean()).map((o) => [S(o._id), o]));
  const items = [];
  for (const a of list) {
    const o = offs.get(S(a.offering));
    if (!o) continue;
    const one = (o.divisions || []).length <= 1;
    for (const [div, panel] of Object.entries(a.panel || {})) {
      const me = (panel || []).find((e) => S(e.user) === uid);
      if (!me) continue;
      const ids = (o.students || []).filter((s) => one || s.division === div).map((s) => s.student);
      const marked = await Mark.countDocuments({ assessment: a._id, student: { $in: ids }, [`panel.${me.id}`]: { $exists: true } });
      items.push({ offering: S(o._id), assessment: S(a._id), code: o.course?.code || '', course: o.course?.name || '', year: o.academicYear?.label || '', semesterNo: o.semesterNo, name: a.name, division: one ? null : div, divisionKey: div, students: ids.length, marked, locked: Boolean(o.isLocked), heldOn: a.heldOn || null });
    }
  }
  items.sort((x, y) => String(y.year).localeCompare(String(x.year)) || String(x.code).localeCompare(String(y.code)) || String(x.name).localeCompare(String(y.name)));
  res.json({ items });
}));

myCoursesRouter.get('/', asyncHandler(async (req, res) => {
  const years = await AcademicYear.find().sort({ label: -1 }).lean();
  const yearId = isId(req.query.year) ? req.query.year : (years.find((y) => y.isCurrent) || years[0])?._id;
  const term = ['odd', 'even'].includes(req.query.term) ? req.query.term : null;
  if (!yearId) return res.json({ years, year: null, courses: [] });
  const uid = req.user._id;
  const q = { academicYear: yearId };
  if (term) q.term = term;
  const all = req.query.all === '1' && (hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || req.user.departmentRef);
  if (all) {
    if (!hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC])) Object.assign(q, await handledOfferingsQuery(req.user.departmentRef));
  } else q.$or = [{ coordinator: uid }, { 'divisions.faculty': uid }];
  const list = await Offering.find(q).populate('course', 'code name').populate('category', 'name template')
    .populate('divisions.faculty', 'name departmentRef').populate('coordinator', 'name departmentRef').populate('department', 'code').lean();
  const noOut = await noOutcomeDepartments();
  const courses = list.map((o) => {
    const role = roleIn(req.user, o);
    if (!role) return null;
    const app = applicableAkeys(ACTIVITY_KEYS, offeringTemplate(o.templateSnapshot, o.category?.template), o.divisions.length, { noPso: noOut.has(S(o.department?._id ?? o.department)) });
    const p = courseProgress(o.checklist, app, o.templateSnapshot);
    return {
      _id: o._id, code: o.course?.code, name: o.course?.name, category: o.category?.name, semesterNo: o.semesterNo, term: o.term,
      department: o.department?.code || '', otherDepartment: Boolean(req.user.departmentRef) && S(o.department?._id ?? o.department) !== S(req.user.departmentRef),
      coordinator: o.coordinator?.name || '', role,
      divisions: [...o.divisions].sort((a, b) => letterSort(a.letter, b.letter)).map((d) => ({ letter: d.letter, faculty: d.faculty?.name || '' })),
      mine: o.divisions.filter((d) => S(d.faculty) === S(uid)).map((d) => d.letter).sort(letterSort),
      done: p.done, total: p.total, pct: p.pct
    };
  }).filter(Boolean).sort((a, b) => a.semesterNo - b.semesterNo || String(a.code).localeCompare(String(b.code)));
  res.json({ years, year: String(yearId), courses, canSeeAll: Boolean(hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || hasAnyRole(req.user, [ROLES.DEPT_ADMIN, ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR])) });
}));

export default router;
