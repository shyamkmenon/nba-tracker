// Statements of one academic year for one department: institute vision and mission, department vision and mission,
// PEOs and PSOs (and the PO set). They can change from year to year, so the QAR / SAR of a year uses that year's
// statements. At the start of a year they are copied from the year before (or, the first time, from the OBE set-up);
// the department admin / HoD / IQAC checks them and marks them verified. Verifying:
//  - saves the PSOs / PEOs as the version in force from that year (earlier years keep theirs; CO–PSO mappings stay),
//  - updates the department's (and the institute's) vision and mission in the OBE set-up when this is the latest year.
// The QAR of a year can be downloaded or frozen only after its statements are verified.
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { YearStatements, Department, Institution, AcademicYear, OutcomeSet } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole } from '../utils/roles.js';
import { pickCay, shift } from '../services/nba/years.js';
import { liveStatements } from '../services/nba/extra.js';
import { writeYearVersion } from '../services/obe/deptOutcomes.js';
import { statementProblems } from '../services/obe/versionRules.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const ALL = [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC];

/** Who may change and verify a department's statements: super admin, IQAC, and the department admin / HoD of it. */
export function canEditStatements(user, deptId) {
  if (hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.IQAC])) return true;
  return hasAnyRole(user, [ROLES.DEPT_ADMIN, ROLES.HOD]) && S(user.departmentRef) === S(deptId);
}

async function scope(req, src) {
  const depts = await Department.find({ isActive: true }).select('code name').sort({ code: 1 }).lean();
  if (!depts.length) throw httpError(400, 'No department is set up yet.');
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  const all = hasAnyRole(req.user, ALL);
  if (!all && S(req.user.departmentRef) !== S(dept._id)) throw httpError(403, 'You can open the statements of your own department only.');
  const yearDocs = await AcademicYear.find().select('label isCurrent').sort({ label: -1 }).lean();
  const cay = pickCay(src.cay, yearDocs);
  const years = [...new Set([...yearDocs.map((y) => pickCay(y.label)), cay, pickCay(null)])].sort().reverse();
  return { dept, cay, years, depts: all ? depts : depts.filter((d) => S(d._id) === S(dept._id)), canEdit: canEditStatements(req.user, dept._id) };
}

const pickFields = (x) => ({
  instVision: x.instVision || '', instMission: x.instMission || '', deptVision: x.deptVision || '', deptMission: x.deptMission || '',
  peos: (x.peos || []).map((p) => ({ code: p.code, statement: p.statement })),
  psos: (x.psos || []).map((p) => ({ code: p.code, title: p.title || '', statement: p.statement }))
});

/**
 * The statements of a year: the saved ones, else a draft copied from the latest earlier year that has them, else from
 * the OBE set-up. Not saved until someone saves or verifies.
 */
export async function statementsOf(deptId, cay) {
  const saved = await YearStatements.findOne({ department: deptId, cay }).populate('verifiedBy', 'name').populate('history.by', 'name').lean();
  if (saved) return { ...saved, saved: true };
  const prev = await YearStatements.findOne({ department: deptId, cay: { $lt: cay } }).sort({ cay: -1 }).lean();
  const live = await liveStatements(deptId, cay);
  const from = prev ? pickFields(prev) : pickFields(live);
  return { department: deptId, cay, ...from, outcomeSet: prev?.outcomeSet || live.outcomeSet, status: 'draft', copiedFrom: prev ? prev.cay : 'OBE set-up', saved: false, history: [] };
}

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const doc = await statementsOf(sc.dept._id, sc.cay);
  const set = doc.outcomeSet ? await OutcomeSet.findById(doc.outcomeSet).select('name').lean() : null;
  res.json({
    department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, years: sc.years, canEdit: sc.canEdit,
    statements: { ...pickFields(doc), status: doc.status, saved: doc.saved, copiedFrom: doc.copiedFrom || '', outcomeSetName: set?.name || '',
      verifiedBy: doc.verifiedBy?.name || '', verifiedAt: doc.verifiedAt || null,
      history: (doc.history || []).slice(-15).reverse().map((h) => ({ at: h.at, by: h.by?.name || '', action: h.action, note: h.note || '' })) },
    previousYear: shift(sc.cay, -1)
  });
}));

const item = z.object({ code: z.string().default(''), title: z.string().default(''), statement: z.string().default('') });
const body = z.object({
  department: z.string().optional(), cay: z.string().optional(),
  instVision: z.string().max(5000).default(''), instMission: z.string().max(10000).default(''),
  deptVision: z.string().max(5000).default(''), deptMission: z.string().max(10000).default(''),
  peos: z.array(item).max(20).default([]), psos: z.array(item).max(20).default([])
});

const clean = (b) => ({
  instVision: b.instVision.trim(), instMission: b.instMission.trim(), deptVision: b.deptVision.trim(), deptMission: b.deptMission.trim(),
  peos: b.peos.filter((o) => o.code.trim() || o.statement.trim()).map((o) => ({ code: o.code.trim(), statement: o.statement.trim() })),
  psos: b.psos.filter((o) => o.code.trim() || o.statement.trim()).map((o) => ({ code: o.code.trim(), title: o.title.trim(), statement: o.statement.trim() }))
});

async function saveDraft(sc, fields, user, action, note = '') {
  const cur = await statementsOf(sc.dept._id, sc.cay);
  const doc = await YearStatements.findOneAndUpdate(
    { department: sc.dept._id, cay: sc.cay },
    { $set: { ...fields, outcomeSet: cur.outcomeSet || null, status: 'draft', verifiedBy: null, verifiedAt: null, copiedFrom: cur.copiedFrom || '' },
      $push: { history: { at: new Date(), by: user._id, action, note } } },
    { upsert: true, new: true }
  );
  return doc;
}

router.put('/', validate(body), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, 'Only the department admin, HoD or IQAC can change the statements.');
  await saveDraft(sc, clean(req.body), req.user, 'saved');
  res.json({ ok: true, message: `Statements of ${sc.cay} saved as a draft. Verify them when they are right.` });
}));

router.post('/verify', validate(body), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, 'Only the department admin, HoD or IQAC can verify the statements.');
  const fields = clean(req.body);
  const problems = statementProblems(fields);
  if (problems.length) return res.status(400).json({ error: 'Not verified.', errors: problems });
  const doc = await saveDraft(sc, fields, req.user, 'verified');
  doc.status = 'verified'; doc.verifiedBy = req.user._id; doc.verifiedAt = new Date();
  await doc.save();
  const notes = [];
  // PSOs / PEOs → the version in force from this year in the OBE set-up
  if (doc.outcomeSet) {
    const list = [...fields.peos.map((o) => ({ type: 'PEO', ...o })), ...fields.psos.map((o) => ({ type: 'PSO', ...o }))];
    const r = await writeYearVersion(sc.dept._id, doc.outcomeSet, sc.cay, list);
    if (r !== 'unchanged') notes.push(`PEOs / PSOs saved in the OBE set-up from ${sc.cay}`);
  }
  // vision / mission in the OBE set-up: only when no later year is verified
  const later = await YearStatements.exists({ department: sc.dept._id, cay: { $gt: sc.cay }, status: 'verified' });
  if (!later) {
    await Department.updateOne({ _id: sc.dept._id }, { $set: { vision: fields.deptVision, mission: fields.deptMission } });
    const laterInst = await YearStatements.exists({ cay: { $gt: sc.cay }, status: 'verified' });
    if (!laterInst) await Institution.updateOne({ key: 'main' }, { $set: { vision: fields.instVision, mission: fields.instMission } });
    notes.push('vision and mission updated in the OBE set-up');
  }
  res.json({ ok: true, message: `Statements of ${sc.cay} verified${notes.length ? ` (${notes.join('; ')})` : ''}. The QAR / SAR of ${sc.cay} uses them.` });
}));

router.post('/reopen', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), note: z.string().default('') })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, 'Only the department admin, HoD or IQAC can reopen the statements.');
  const r = await YearStatements.updateOne({ department: sc.dept._id, cay: sc.cay }, { $set: { status: 'draft', verifiedBy: null, verifiedAt: null }, $push: { history: { at: new Date(), by: req.user._id, action: 'reopened', note: req.body.note } } });
  if (!r.matchedCount) throw httpError(404, 'No statements saved for this year yet.');
  res.json({ ok: true, message: `Statements of ${sc.cay} are open for change again. Verify them again before the QAR is downloaded.` });
}));

export default router;
