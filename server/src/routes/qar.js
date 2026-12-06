// The semester QAR (mounted at /api/qar), for one department, CAY and semester (odd / even):
//   GET  /            cover details, what is ready (per sub-criterion), frozen versions
//   PUT  /            save the cover details (programme, reporting period, prepared by, submission date)
//   GET  /download    the filled QAR (.docx): a fresh draft, or a frozen version (?version=n)
//   POST /freeze      HoD sign-off: keep this version (also in the evidence vault as P.28) and close the QAR task
//   POST /unfreeze    open it again, with a reason
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Criterion, Department, AcademicYear, Semester, Program, User, Evidence, NbaWorkspace, NbaYearData, QarReport, Task, TaskTemplate, YearStatements
} from '../models/index.js';
import { recordLinesFor } from '../services/nba/recordStore.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole, canReviewDepartment } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { STATUS_TEXT, words } from '../services/nba/workspace.js';
import { OBE_LINKS, SPECS, specFor, storesOf, runSpec } from '../services/nba/specs.js';
import { yearData } from '../services/nba/yearData.js';
import { loadExtra } from '../services/nba/extra.js';
import { ANCHOR } from '../services/qar/map.js';
import { buildQar } from '../services/qar/build.js';
import { gather } from './obe/nba.js';
import { facultyTable } from '../services/nba/c5.js';
import { ROLES as R } from '../utils/roles.js';
import { nbaTables } from '../services/obe/nbaLink.js';
import { saveFile, openFile } from '../services/storage.js';
import { env } from '../config/env.js';

const router = Router();
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');
const here = path.dirname(fileURLToPath(import.meta.url));
export const QAR_TEMPLATE = path.join(here, '..', '..', '..', 'data', 'QAR_Template.docx');
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

const canSee = (user, deptId) => hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || S(user.departmentRef) === S(deptId);
/** Who signs the QAR off (freeze / unfreeze): the HoD, the department admin, the super admin. */
const canFreeze = (user, deptId) => hasAnyRole(user, [ROLES.SUPERADMIN]) || (S(user.departmentRef) === S(deptId) && hasAnyRole(user, [ROLES.HOD, ROLES.DEPT_ADMIN]));

async function scope(req, src) {
  const depts = await Department.find({ isActive: true }).select('code name coTargetLevel').sort({ code: 1 }).lean();
  if (!depts.length) throw httpError(400, 'No department is set up yet.');
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  if (!canSee(req.user, dept._id)) throw httpError(403, 'You can open the QAR of your own department only.');
  const yearDocs = await AcademicYear.find().select('label isCurrent startDate endDate').sort({ label: -1 }).lean();
  const cay = pickCay(src.cay, yearDocs);
  const term = src.term === 'even' ? 'even' : 'odd';
  const yearDoc = yearDocs.find((y) => pickCay(y.label) === cay) || null;
  return {
    dept, cay, term, yearDoc, yearDocs,
    canEdit: canReviewDepartment(req.user, dept._id), canFreeze: canFreeze(req.user, dept._id),
    depts: hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) ? depts : depts.filter((d) => S(d._id) === S(dept._id))
  };
}

async function semesterOf(sc) {
  if (!sc.yearDoc) return null;
  const sems = await Semester.find({ academicYear: sc.yearDoc._id, term: sc.term.toUpperCase() }).populate('program', 'code name department').lean();
  return sems.find((s) => String(s.program?.department || '').toUpperCase() === String(sc.dept.code).toUpperCase()) || sems[0] || null;
}

/** The cover details: what was saved, else sensible defaults from the programme and the semester dates. */
async function headerOf(sc, rep, sem) {
  const prog = sem?.program || await Program.findOne({ department: sc.dept.code }).lean() || await Program.findOne().lean();
  const h = rep?.header || {};
  return {
    program: h.program || prog?.name || `B.Tech ${sc.dept.name}`,
    degree: h.degree || 'Bachelor of Technology',
    from: h.from || day(sem?.startDate),
    to: h.to || day(sem?.lastWorkingDay),
    preparedBy: h.preparedBy?.length ? h.preparedBy : [],
    submissionDate: h.submissionDate || ''
  };
}
const semesterAy = (sc) => `${sc.term === 'odd' ? 'Odd' : 'Even'} semester, AY ${sc.cay}`;

/** Everything the QAR takes from the workspaces of this CAY. */
async function workspaceItems(sc) {
  const [subs, wss] = await Promise.all([
    Criterion.find({ level: 'sub', isActive: { $ne: false } }).select('code title parentCode order').sort({ order: 1 }).lean(),
    NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay }).lean()
  ]);
  const stores = [...new Set(Object.values(SPECS).flatMap(storesOf))];
  const data = await yearData(sc.dept._id, stores);
  const extra = await loadExtra(sc.dept._id, sc.cay);
  const evIds = wss.flatMap((w) => w.evidence || []);
  const evs = evIds.length ? await Evidence.find({ _id: { $in: evIds } }).select('title fileNo status').lean() : [];
  const evOf = new Map(evs.map((e) => [S(e._id), e]));
  const wsOf = new Map(wss.map((w) => [w.code, w]));
  const recLines = await recordLinesFor(sc.dept._id, sc.cay);     // R3: records marked Available / Not available
  const items = {}; const rows = [];
  for (const s of subs) {
    const w = wsOf.get(s.code);
    const evidence = [...(w?.evidence || []).map((id) => evOf.get(S(id))).filter(Boolean).map((e) => ({ fileNo: e.fileNo || '', title: e.title, status: e.status })), ...(recLines.get(s.code) || [])];
    const status = w?.status || 'not_started';
    const spec = specFor(s.code);
    const qar = spec ? runSpec(spec, sc.cay, data, extra).qar : {};
    items[s.code] = { title: s.title, narrative: w?.narrative || '', status, statusText: STATUS_TEXT[status], evidence, link: `${env.clientUrl}/nba/${s.code}?cay=${sc.cay}`, qar };
    rows.push({ code: s.code, title: s.title, parent: s.parentCode, status, words: words(w?.narrative || ''), evidence: evidence.length, inTemplate: ANCHOR[s.code] !== undefined, obe: Boolean(OBE_LINKS[s.code]), form: Boolean(spec) });
  }
  // SAR Table 5A (QAR table 49): the department's faculty, from their NBA profiles
  const fac = await User.find({ departmentRef: sc.dept._id, roles: R.FACULTY }).select('name designation qualification hasPhD joiningDate nbaProfile isActive').sort({ name: 1 }).lean();
  if (items['5.1']) items['5.1'].qar = { ...(items['5.1'].qar || {}), 49: { table: facultyTable(fac) } };
  return { items, rows, order: subs.map((s) => s.code) };
}

async function obeData(sc) {
  if (!sc.yearDoc) return null;
  const { courses, codes } = await gather({ dept: sc.dept, yearId: sc.yearDoc._id, term: sc.term });
  return { tables: nbaTables(courses, codes, sc.dept.coTargetLevel ?? 2), codes, courses: courses.length, withRun: courses.filter((c) => c.run).length };
}

async function build(sc, rep) {
  if (!fs.existsSync(QAR_TEMPLATE)) throw httpError(500, 'The blank QAR template (data/QAR_Template.docx) is missing on the server.');
  const sem = await semesterOf(sc);
  const header = { ...(await headerOf(sc, rep, sem)), semesterAy: semesterAy(sc) };
  const { items, order } = await workspaceItems(sc);
  const obe = await obeData(sc);
  return buildQar({ template: fs.readFileSync(QAR_TEMPLATE), header, items, obe, codeOrder: order });
}
const fileName = (sc, v) => `QAR_${sc.dept.code}_${sc.cay}_${sc.term === 'odd' ? 'Odd' : 'Even'}${v ? `_v${v}` : '_draft'}.docx`.replace(/[^\w.-]+/g, '_');

// ------------------------------------------------------------------ status page

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const rep = await QarReport.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term }).populate('versions.by', 'name').populate('history.by', 'name').lean();
  const sem = await semesterOf(sc);
  const { rows } = await workspaceItems(sc);
  const obe = await obeData(sc);
  const due = sem?.lastWorkingDay ? new Date(new Date(sem.lastWorkingDay).getTime() + 7 * 86400e3) : null;
  const years = [...new Set([...sc.yearDocs.map((y) => pickCay(y.label)), sc.cay, pickCay(null)])].sort().reverse();
  res.json({
    departments: sc.depts, department: S(sc.dept._id), cay: sc.cay, term: sc.term, years, semesterAy: semesterAy(sc),
    header: await headerOf(sc, rep, sem), status: rep?.status || 'draft',
    semester: sem ? { startDate: sem.startDate, lastWorkingDay: sem.lastWorkingDay, due } : null, yearMissing: !sc.yearDoc,
    versions: (rep?.versions || []).map((v) => ({ no: v.no, filename: v.filename, size: v.size, at: v.at, by: v.by?.name || '', note: v.note })),
    history: (rep?.history || []).slice(-15).reverse().map((h) => ({ at: h.at, by: h.by?.name || '', action: h.action, note: h.note })),
    rows, statusText: STATUS_TEXT,
    obe: obe ? { courses: obe.courses, withRun: obe.withRun } : { courses: 0, withRun: 0 },
    can: { edit: sc.canEdit, freeze: sc.canFreeze },
    statements: await statementsState(sc)
  });
}));

/** Are the vision, mission, PEOs and PSOs of this year verified? (Year statements page) */
async function statementsState(sc) {
  const ys = await YearStatements.findOne({ department: sc.dept._id, cay: sc.cay }).select('status verifiedAt').lean();
  return { verified: ys?.status === 'verified', saved: Boolean(ys), verifiedAt: ys?.verifiedAt || null };
}

const headerBody = z.object({
  department: z.string().optional(), cay: z.string().optional(), term: z.enum(['odd', 'even']),
  header: z.object({ program: z.string().max(200).default(''), degree: z.string().max(200).default(''), from: z.string().max(40).default(''), to: z.string().max(40).default(''),
    preparedBy: z.array(z.string().max(120)).max(8).default([]), submissionDate: z.string().max(40).default('') })
});

router.put('/', validate(headerBody), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canEdit) throw httpError(403, 'The HoD, programme coordinator, OBE coordinator or department admin prepares the QAR.');
  const rep = await QarReport.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term }) || new QarReport({ department: sc.dept._id, cay: sc.cay, term: sc.term });
  if (rep.status === 'frozen') throw httpError(400, 'This QAR is signed off (frozen). The HoD can open it again to change it.');
  const h = req.body.header;
  rep.header = { ...h, preparedBy: h.preparedBy.map((x) => x.trim()).filter(Boolean) };
  await rep.save();
  res.json({ ok: true, message: 'Cover details saved.' });
}));

router.get('/download', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const rep = await QarReport.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term }).lean();
  const want = req.query.version ? Number(req.query.version) : null;
  const latest = rep?.status === 'frozen' && rep.versions.length ? rep.versions[rep.versions.length - 1] : null;
  const v = want ? rep?.versions.find((x) => x.no === want) : (req.query.draft ? null : latest);
  if (want && !v) throw httpError(404, 'That version does not exist.');
  res.setHeader('Content-Type', DOCX);
  if (v) {
    res.setHeader('Content-Disposition', `attachment; filename="${v.filename}"`);
    return openFile(v.storageId).on('error', () => res.status(404).end()).pipe(res);
  }
  const { buffer, report } = await build(sc, rep);
  res.setHeader('Content-Disposition', `attachment; filename="${fileName(sc, null)}"`);
  res.setHeader('X-Qar-Report', encodeURIComponent(JSON.stringify({ answers: report.answers, evidenceCells: report.evidenceCells, obeTables: report.obeTables, problems: report.problems.length })));
  res.send(buffer);
}));

/** The QAR task(s) of this semester (template T23) are done when the QAR is signed off. */
async function closeQarTask(sc, user) {
  const sem = await semesterOf(sc);
  const tpl = await TaskTemplate.findOne({ code: 'T23' }).select('_id').lean();
  if (!sem || !tpl) return 0;
  const tasks = await Task.find({ semester: sem._id, template: tpl._id, status: { $nin: ['verified', 'archived'] } });
  for (const t of tasks) { t.history.push({ by: user._id, from: t.status, to: 'verified', note: 'QAR signed off by the HoD' }); t.status = 'verified'; await t.save(); }
  return tasks.length;
}

router.post('/freeze', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), term: z.enum(['odd', 'even']), note: z.string().max(500).default('') })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canFreeze) throw httpError(403, 'Only the HoD (or the department admin) signs off the QAR.');
  const rep = await QarReport.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term }) || new QarReport({ department: sc.dept._id, cay: sc.cay, term: sc.term });
  if (rep.status === 'frozen') throw httpError(400, 'This QAR is already signed off.');
  if (!(await statementsState(sc)).verified) throw httpError(400, `Verify the vision, mission, PEOs and PSOs of ${sc.cay} first (NBA → Year statements). The QAR prints the statements of its own year.`);
  if (!rep.header?.program) rep.header = { ...(await headerOf(sc, null, await semesterOf(sc))) };
  const { buffer } = await build(sc, rep);
  const no = (rep.versions.at(-1)?.no || 0) + 1;
  const filename = fileName(sc, no);
  const storageId = await saveFile({ buffer, filename, contentType: DOCX, metadata: { kind: 'qar', department: S(sc.dept._id), cay: sc.cay, term: sc.term, version: no } });
  const ev = await Evidence.create({
    title: `QAR – ${semesterAy(sc)} (version ${no})`, type: 'QAR', storageId, filename, contentType: DOCX, size: buffer.length,
    criterionCodes: ['QAR'], fileNo: 'P.28', semester: (await semesterOf(sc))?._id, uploadedBy: req.user._id,
    status: 'verified', reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: 'Signed off by the HoD'
  });
  rep.versions.push({ no, storageId, evidence: ev._id, filename, size: buffer.length, by: req.user._id, note: req.body.note });
  rep.status = 'frozen';
  rep.history.push({ by: req.user._id, action: 'frozen', note: `version ${no}${req.body.note ? `: ${req.body.note}` : ''}` });
  await rep.save();
  const n = await closeQarTask(sc, req.user);
  res.json({ ok: true, message: `QAR signed off as version ${no}. It is kept in the evidence vault (P.28)${n ? ' and the QAR task is marked done' : ''}.` });
}));

router.post('/unfreeze', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), term: z.enum(['odd', 'even']), reason: z.string().max(500) })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.canFreeze) throw httpError(403, 'Only the HoD (or the department admin) can open a signed-off QAR again.');
  if (words(req.body.reason) < 3) throw httpError(400, 'Write the reason in a few words.');
  const rep = await QarReport.findOne({ department: sc.dept._id, cay: sc.cay, term: sc.term });
  if (!rep || rep.status !== 'frozen') throw httpError(400, 'This QAR is not signed off.');
  rep.status = 'draft';
  rep.history.push({ by: req.user._id, action: 'opened again', note: req.body.reason.trim() });
  await rep.save();
  res.json({ ok: true, message: 'The QAR is open again. Earlier versions are kept; signing off again makes a new version.' });
}));

export default router;
