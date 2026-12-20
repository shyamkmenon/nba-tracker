// OBE → NBA (mounted at /api/obe/nba): the course-level tables of the QAR / SAR for one department and year
// (1.3.2, 1.4.1, 1.4.2, 3.7.1, 3.7.2, 3.8.1, 8.1.1, 8.1.2), as a page, a Word file, or saved to the evidence vault
// (P.5, P.15, P.12) so the NBA dashboard counts them. Also the CO set level and the course-file task counts.
import { logoHtml } from '../../services/branding.js';
import { outcomesFor } from '../../services/obe/deptOutcomes.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Department, AcademicYear, Offering, CoMapping, AttainmentRun, ImprovementAction, OutcomeSet, DepartmentOutcomes, Institution, Task, Evidence
} from '../../models/index.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { ROLES, hasAnyRole, canManageDepartment } from '../../utils/roles.js';
import { outcomeTree } from '../../services/obe/outcomes.js';
import { plainTree, plainCos, tableWord, reportDocument, esc } from '../../services/obe/courseFile.js';
import { offeringTemplate } from '../../services/obe/checklist.js';
import { nbaTables, EVIDENCE_PACKS, TABLE_TITLES } from '../../services/obe/nbaLink.js';
import { saveFile } from '../../services/storage.js';

const router = Router();
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');

const canSee = (user, deptId) => hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || canManageDepartment(user, deptId)
  || (hasAnyRole(user, [ROLES.HOD, ROLES.VIEWER, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.CRITERION_OWNER]) && S(user.departmentRef) === S(deptId));

/** Department, year and term from the query, with access check. */
async function scope(req, src = req.query) {
  const depts = await Department.find({ isActive: true }).select('code name coTargetLevel').sort({ code: 1 }).lean();
  const id = isId(src.department) ? src.department : S(req.user.departmentRef) || S(depts[0]?._id);
  const dept = depts.find((d) => S(d._id) === id);
  if (!dept) throw httpError(404, 'Department not found.');
  if (!canSee(req.user, dept._id)) throw httpError(403, 'Not your department.');
  const years = await AcademicYear.find().sort({ label: -1 }).select('label isCurrent').lean();
  const yearId = isId(src.year) && years.some((y) => S(y._id) === src.year) ? src.year : S((years.find((y) => y.isCurrent) || years[0])?._id || '');
  const term = ['odd', 'even'].includes(src.term) ? src.term : '';
  return {
    dept, years, yearId: yearId || null, term, yearLabel: years.find((y) => S(y._id) === yearId)?.label || '',
    depts: hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) ? depts : depts.filter((d) => S(d._id) === S(dept._id))
  };
}

/** Everything nbaTables() needs, from the course files of the department in that year (and term). */
export async function gather(sc) {
  if (!sc.yearId) return { courses: [], codes: [] };
  const offs = await Offering.find({ department: sc.dept._id, academicYear: sc.yearId, ...(sc.term ? { term: sc.term } : {}) })
    .populate('course', 'code name').populate('category', 'name template').select('course category templateSnapshot semesterNo cos outcomeSet').lean();
  const ids = offs.map((o) => o._id);
  const [cells, runs, acts] = await Promise.all([
    CoMapping.find({ offering: { $in: ids } }).select('offering outcomeId value').lean(),
    AttainmentRun.find({ offering: { $in: ids }, division: null, isFinal: true }).select('offering co outcomes').lean(),
    ImprovementAction.find({ offering: { $in: ids } }).select('offering code observation actionPlan').lean()
  ]);
  const set = await OutcomeSet.findById(offs[0]?.outcomeSet).lean() || await OutcomeSet.findOne({ isActive: true }).lean();
  const dout = set ? await outcomesFor(sc.dept._id, set._id, (await AcademicYear.findById(sc.yearId).select('label').lean())?.label) : null;
  const tree = set ? plainTree(outcomeTree(set, dout)) : [];
  const codeOf = Object.fromEntries(tree.map((o) => [o.id, o.code]));
  const courses = offs.map((o) => {
    const mine = cells.filter((c) => S(c.offering) === S(o._id));
    const mapAvg = {};
    for (const o2 of tree) {
      const v = mine.filter((c) => S(c.outcomeId) === o2.id && c.value !== null && c.value !== undefined).map((c) => c.value);
      mapAvg[o2.code] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    }
    const r = runs.find((x) => S(x.offering) === S(o._id));
    return {
      _id: o._id, code: o.course?.code || '', name: o.course?.name || '', semesterNo: o.semesterNo, category: o.category?.name || '',
      template: offeringTemplate(o.templateSnapshot, o.category?.template), cos: plainCos(o.cos), mapAvg,
      run: r ? { co: Object.fromEntries((r.co || []).map((c) => [c.coNo, c.final ?? null])), po: Object.fromEntries((r.outcomes || []).map((x) => [x.code || codeOf[S(x.outcomeId)], { target: x.target ?? null, attained: x.attained ?? null }])) } : null,
      actions: acts.filter((a) => S(a.offering) === S(o._id)).map((a) => ({ code: a.code, observation: a.observation, actionPlan: a.actionPlan }))
    };
  });
  return { courses, codes: tree.map((o) => o.code) };
}

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req);
  const { courses, codes } = await gather(sc);
  const coTarget = sc.dept.coTargetLevel ?? 2;
  const T = nbaTables(courses, codes, coTarget);
  const offIds = courses.map((c) => c._id);
  const today = new Date();
  const [open, overdue, done, total] = await Promise.all([
    Task.countDocuments({ 'source.offering': { $in: offIds }, status: { $in: ['not_started', 'in_progress', 'rejected'] } }),
    Task.countDocuments({ 'source.offering': { $in: offIds }, status: { $in: ['not_started', 'in_progress', 'rejected'] }, dueDate: { $lt: today } }),
    Task.countDocuments({ 'source.offering': { $in: offIds }, status: { $in: ['submitted', 'verified'] } }),
    Task.countDocuments({ 'source.offering': { $in: offIds }, status: { $ne: 'archived' } })
  ]);
  res.json({
    departments: sc.depts, department: S(sc.dept._id), years: sc.years, year: sc.yearId, term: sc.term,
    coTarget, canEdit: canManageDepartment(req.user, sc.dept._id), tables: T, titles: TABLE_TITLES, packs: EVIDENCE_PACKS,
    tasks: { total, open, overdue, done }
  });
}));

router.patch('/co-target', validate(z.object({ department: z.string(), level: z.coerce.number().min(0).max(3) })), asyncHandler(async (req, res) => {
  if (!isId(req.body.department) || !canManageDepartment(req.user, req.body.department)) throw httpError(403, 'Only the department admin sets the CO attainment level.');
  await Department.updateOne({ _id: req.body.department }, { $set: { coTargetLevel: req.body.level } });
  res.json({ ok: true, message: `Set attainment level for every CO: ${req.body.level}.` });
}));

/** The Word document of the chosen tables (pack: all | mapping | co | po). */
async function document(req, src) {
  const sc = await scope(req, src);
  const { courses, codes } = await gather(sc);
  const coTarget = sc.dept.coTargetLevel ?? 2;
  const T = nbaTables(courses, codes, coTarget);
  const pack = EVIDENCE_PACKS[src.pack] || null;
  const keys = pack ? pack.tables : Object.keys(TABLE_TITLES);
  const inst = await Institution.findOne({ key: 'main' }).select('name').lean();
  const H = (s) => `<h2 style="font-family:Calibri,Arial;color:#1F4E8C;font-size:13pt;margin:14pt 0 6pt">${esc(s)}</h2>`;
  const P = (s) => `<p style="font-family:Calibri,Arial;font-size:10pt;margin:3pt 0">${s}</p>`;
  const period = `${sc.yearLabel}${sc.term ? `, ${sc.term} semester` : ''}`;
  // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
  const logoTag = await logoHtml(req);
  let b = (logoTag || `<p style="text-align:center;font-family:Calibri,Arial;font-size:13pt;font-weight:bold;margin:0">${esc(inst?.name || '')}</p>`)
    + `<p style="text-align:center;font-family:Calibri,Arial;font-size:11pt;margin:0 0 6pt">Department of ${esc(sc.dept.name)}</p>`
    + `<p style="text-align:center;font-family:Calibri,Arial;font-size:14pt;font-weight:bold;color:#1F4E8C;margin:4pt 0 4pt">${esc(pack ? pack.title : 'Course-level tables for the QAR / SAR')}</p>`
    + P(`<b>Academic year:</b> ${esc(period)} &nbsp; <b>Course files:</b> ${T.summary.courses} (${T.summary.withRun} with a final attainment run) &nbsp; <b>Set attainment level for every CO:</b> ${coTarget}`);
  if (T.summary.without.length) b += P(`<i>No final attainment run yet: ${esc(T.summary.without.join(', '))}.</i>`);
  for (const k of keys) {
    const t = T[k];
    b += H(TABLE_TITLES[k]);
    if (k === 't38sum') b += P('Direct attainment of a PO / PSO = average over all courses addressing it (from the final runs). Indirect attainment comes from the programme-level surveys (exit, alumni, employer): enter it from the survey analysis.');
    b += t.rows.length ? tableWord(t) : P('<i>Nothing to show.</i>');
  }
  const d = new Date();
  b += P(`<br><br>OBE coordinator: ____________________${'&nbsp;'.repeat(20)}HoD: ____________________${'&nbsp;'.repeat(14)}Date: ${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`);
  const name = `OBE_${pack ? pack.fileNo.replace('.', '') : 'QAR'}_${`${sc.dept.code}_${sc.yearLabel}${sc.term ? `_${sc.term}` : ''}`.replace(/[^\w.-]+/g, '_')}`;
  return { sc, pack, name, doc: reportDocument(b, pack ? pack.title : 'OBE tables for the QAR / SAR', name, 'word') };
}

router.get('/word', asyncHandler(async (req, res) => {
  const { name, doc } = await document(req, req.query);
  res.setHeader('Content-Type', 'application/msword; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.doc"`);
  res.send(doc);
}));

/** Save one pack as evidence (P.5, P.15 or P.12) with its criteria, for the evidence vault and the dashboard. */
router.post('/evidence', validate(z.object({ department: z.string(), year: z.string().default(''), term: z.string().default(''), pack: z.enum(['mapping', 'co', 'po']) })), asyncHandler(async (req, res) => {
  if (!isId(req.body.department) || !canManageDepartment(req.user, req.body.department)) throw httpError(403, 'Only the department admin saves OBE tables as evidence.');
  const { sc, pack, name, doc } = await document(req, req.body);
  const buffer = Buffer.from(doc, 'utf8');
  const filename = `${name}.doc`;
  const storageId = await saveFile({ buffer, filename, contentType: 'application/msword', metadata: { source: 'obe', department: S(sc.dept._id), pack: req.body.pack } });
  const ev = await Evidence.create({
    title: `${pack.title} – ${sc.dept.code} ${sc.yearLabel}${sc.term ? ` (${sc.term})` : ''}`, type: 'OBE report', storageId, filename,
    contentType: 'application/msword', size: buffer.length, criterionCodes: pack.criteria, fileNo: pack.fileNo, uploadedBy: req.user._id, status: 'pending'
  });
  res.status(201).json({ ok: true, id: ev._id, message: `Saved to the evidence vault as ${pack.fileNo} (${pack.criteria.join(', ')}), waiting for verification.` });
}));

export default router;
