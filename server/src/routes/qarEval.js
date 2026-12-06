// R4: QAR evaluation (the IQAC auditor evaluation sheet), per department, CAY and semester, by the department
// (internal audit) or by an external auditor / evaluator — the same sheet and the same calculation.
//   GET  /api/qar-eval              the sheet, the saved state, who may do what, the other evaluation's summary
//   PUT  /api/qar-eval              save the state (ticks, reasons, marks, remarks, audit details)
//   POST /api/qar-eval/propose      ticks and reasons proposed from the department's Document status (not saved)
//   POST /api/qar-eval/finalise     finalise (locks it)          POST /api/qar-eval/reopen   open it again
//   GET  /api/qar-eval/word         the report as a Word file (the PDF is made in the browser)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Department, AcademicYear, QarEvaluation, Institution, Program, Semester } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole, canReviewDepartment } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { catalog } from '../services/nba/records.js';
import { statesOf } from '../services/nba/recordStore.js';
import { buildEvaluationDocx } from '../services/qar/evalDocx.js';
import { prepare, evaluate, cleanState, finaliseProblems, proposeFromRecords, fmt } from '../../../shared/qarEval.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const here = path.dirname(fileURLToPath(import.meta.url));
let SHEET = null;
/** The sheet (data/qar_evaluation.json), prepared once. */
export function sheet() {
  if (!SHEET) {
    const raw = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'data', 'qar_evaluation.json'), 'utf8'));
    SHEET = { raw: raw.criteria, prepared: prepare(raw.criteria) };
  }
  return SHEET;
}

export const KIND_LABEL = { department: 'Department evaluation (internal audit)', external: 'External audit / evaluation' };
const VIEW_ALL = [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.AUDITOR, ROLES.VIEWER];

/** Who may fill an evaluation of this department: department → its HoD / PC / OBE coordinator / admin, IQAC, super admin; external → auditors, IQAC, super admin. */
export function canEvaluate(user, deptId, kind) {
  if (hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.IQAC])) return true;
  if (kind === 'external') return hasAnyRole(user, [ROLES.AUDITOR]);
  return canReviewDepartment(user, deptId);
}
/** Who may open them: the evaluators, the principal, viewers, and the department's reviewers. */
const canView = (user, deptId) => hasAnyRole(user, VIEW_ALL) || canReviewDepartment(user, deptId);

async function scope(req, src) {
  const depts = await Department.find({ isActive: true }).select('code name').sort({ code: 1 }).lean();
  if (!depts.length) throw httpError(400, 'No department is set up yet.');
  const all = hasAnyRole(req.user, VIEW_ALL);
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  if (!canView(req.user, dept._id)) throw httpError(403, 'QAR evaluations are open to the HoD, PC, OBE coordinator, department admin, IQAC, principal and auditors.');
  const yearDocs = await AcademicYear.find().select('label isCurrent').sort({ label: -1 }).lean();
  const cay = pickCay(src.cay, yearDocs);
  const term = src.term === 'even' ? 'even' : 'odd';
  const kind = src.kind === 'external' ? 'external' : 'department';
  return { dept, cay, term, kind, yearDocs, depts: all ? depts : depts.filter((d) => S(d._id) === S(dept._id)), canEdit: canEvaluate(req.user, dept._id, kind) };
}

const parse = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/** Audit details to start with: department, programme, AY and semester, reporting period (semester dates). */
async function defaults(sc) {
  const yearDoc = await AcademicYear.findOne({ label: { $in: [sc.cay, sc.cay.replace(/^(\d{4})-(\d{2})$/, (m, a, b) => `${a}-20${b}`)] } }).lean();
  const sems = yearDoc ? await Semester.find({ academicYear: yearDoc._id, term: sc.term.toUpperCase() }).populate('program', 'name department').lean() : [];
  const sem = sems.find((s) => String(s.program?.department || '').toUpperCase() === String(sc.dept.code).toUpperCase()) || sems[0];
  const prog = sem?.program || await Program.findOne({ department: sc.dept.code }).lean();
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10).split('-').reverse().join('-') : '');
  return {
    'm:dept': sc.dept.name, 'm:prog': prog?.name || `B.Tech ${sc.dept.name}`,
    'm:ay': `${sc.cay} ${sc.term === 'odd' ? 'Odd' : 'Even'} semester`,
    'm:from': day(sem?.startDate), 'm:to': day(sem?.lastWorkingDay)
  };
}

const summaryOf = (result) => ({ got: Math.round(result.got * 100) / 100, max: result.max, pct: Math.round(result.pct * 10) / 10, grades: result.criteria.map((c) => c.grade).join('') });

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const [doc, others] = await Promise.all([
    QarEvaluation.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind }).populate('finalisedBy', 'name').populate('updatedBy', 'name').lean(),
    QarEvaluation.find({ department: sc.dept._id, cay: sc.cay, term: sc.term }).select('kind status summary updatedAt').lean()
  ]);
  const state = doc ? parse(doc.state) : await defaults(sc);
  const result = evaluate(sheet().prepared, state);
  res.json({
    department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, term: sc.term, kind: sc.kind, kinds: KIND_LABEL,
    sheet: sheet().raw, state, saved: Boolean(doc), status: doc?.status || 'draft',
    finalisedBy: doc?.finalisedBy?.name || '', finalisedAt: doc?.finalisedAt || null, updatedBy: doc?.updatedBy?.name || '', updatedAt: doc?.updatedAt || null,
    summary: summaryOf(result),
    others: others.map((o) => ({ kind: o.kind, status: o.status, summary: o.summary, updatedAt: o.updatedAt })),
    can: { edit: sc.canEdit && doc?.status !== 'final', finalise: sc.canEdit, reopen: sc.canEdit || hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.IQAC]) },
    institute: (await Institution.findOne({ key: 'main' }).select('name').lean())?.name || ''
  });
}));

const body = z.object({ department: z.string().optional(), cay: z.string().optional(), term: z.string().optional(), kind: z.string().optional(), state: z.record(z.any()) });

router.put('/', validate(body), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, sc.kind === 'external' ? 'Only an auditor (or IQAC) fills the external evaluation.' : 'Only the HoD, PC, OBE coordinator, department admin or IQAC fills the department evaluation.');
  const doc = await QarEvaluation.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind }) || new QarEvaluation({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind });
  if (doc.status === 'final') throw httpError(400, 'This evaluation is finalised. Reopen it to change it.');
  const state = cleanState(sheet().prepared, req.body.state);
  const result = evaluate(sheet().prepared, state);
  doc.state = JSON.stringify(state); doc.summary = summaryOf(result); doc.updatedBy = req.user._id;
  if (doc.isNew) doc.history.push({ by: req.user._id, action: 'started' });
  await doc.save();
  res.json({ ok: true, summary: doc.summary, savedAt: doc.updatedAt });
}));

router.post('/propose', validate(body.partial({ state: true })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  const states = Object.fromEntries((await statesOf(sc.dept._id, sc.cay)).entries());
  const r = proposeFromRecords(sheet().prepared, catalog().sections, states);
  res.json({ ...r, message: r.matched ? `${r.matched} of ${r.total} records filled from the department's Document status (Available → ticked; Not available → its reason). Check them; you can change any tick.` : 'The department has not marked any record yet (Document status).' });
}));

router.post('/finalise', validate(body.partial({ state: true })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, 'You cannot finalise this evaluation.');
  const doc = await QarEvaluation.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind });
  if (!doc) throw httpError(400, 'Nothing saved yet.');
  const state = parse(doc.state);
  const problems = finaliseProblems(evaluate(sheet().prepared, state), state);
  if (problems.length) return res.status(400).json({ error: 'Not finalised yet.', errors: problems });
  doc.status = 'final'; doc.finalisedBy = req.user._id; doc.finalisedAt = new Date();
  doc.history.push({ by: req.user._id, action: 'finalised', note: `${fmt(doc.summary.got)} / ${doc.summary.max}` });
  await doc.save();
  // R5: open (or bring up to date) the action taken report, and tell the criterion coordinators
  const { ensureAtr } = await import('./atr.js');
  const r = await ensureAtr(sc, req.user).catch((e) => { console.error('[atr]', e); return {}; });
  const n = r.atr ? r.atr.rows.filter((x) => !x.dropped).length : 0;
  res.json({ ok: true, message: `Evaluation finalised: ${fmt(doc.summary.got)} of ${doc.summary.max} (${doc.summary.pct}%).${n ? ` The action taken report has ${n} auditor remark(s); the criterion coordinators were told.` : ''}` });
}));

router.post('/reopen', validate(body.partial({ state: true }).extend({ note: z.string().default('') })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit && !hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.IQAC])) throw httpError(403, 'You cannot reopen this evaluation.');
  const r = await QarEvaluation.updateOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind }, { $set: { status: 'draft', finalisedBy: null, finalisedAt: null }, $push: { history: { at: new Date(), by: req.user._id, action: 'reopened', note: req.body.note } } });
  if (!r.matchedCount) throw httpError(404, 'Nothing saved yet.');
  res.json({ ok: true, message: 'The evaluation is open for changes again.' });
}));

router.get('/word', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const doc = await QarEvaluation.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term, kind: sc.kind }).lean();
  const state = doc ? parse(doc.state) : await defaults(sc);
  const result = evaluate(sheet().prepared, state);
  const institute = (await Institution.findOne({ key: 'main' }).select('name').lean())?.name || '';
  const buf = await buildEvaluationDocx({ result, state, institute, kindLabel: KIND_LABEL[sc.kind], status: doc?.status || 'draft' });
  const name = ['QAR-Evaluation', sc.dept.code, sc.cay, sc.term, sc.kind].join('-').replace(/[^A-Za-z0-9-]+/g, '-');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.docx"`);
  res.send(buf);
}));

export default router;
