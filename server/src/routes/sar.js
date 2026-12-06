// The SAR and visit readiness (mounted at /api/sar), for one department and one CAY.
//
//   GET /readiness   every sub-criterion checked: owner, data, marks, answer, evidence, verification; issues to fix
//   GET /download    the SAR as a Word document (draft), built from all the workspaces
import fs from 'node:fs';
import { Router } from 'express';
import {
  Criterion, RubricItem, User, Evidence, NbaWorkspace, Institution, Program, FacultyActivity, TaskTemplate, OutcomeSet,
  Department, DepartmentOutcomes, Course, AcademicYear, Semester, Task
} from '../models/index.js';
import { systemChecks } from '../services/nba/systemCheck.js';
import { env } from '../config/env.js';
import { sendMailOrThrow, mailMode } from '../services/mailer.js';
import { recordLinesFor, recordCountsFor } from '../services/nba/recordStore.js';
import { asyncHandler, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole } from '../utils/roles.js';
import { pickCay } from '../services/nba/years.js';
import { SPECS, OBE_LINKS, specFor, storesOf, runSpec, expectedMarks } from '../services/nba/specs.js';
import { STATUS_TEXT } from '../services/nba/workspace.js';
import { yearData } from '../services/nba/yearData.js';
import { loadExtra } from '../services/nba/extra.js';
import { gather } from './obe/nba.js';
import { nbaTables, TABLE_TITLES } from '../services/obe/nbaLink.js';
import { buildSar, stylesFrom } from '../services/sar/build.js';
import { QAR_TEMPLATE } from './qar.js';
import { scope } from './nbaWork.js';
import { checksOf, hasData } from '../services/nba/readiness.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const r2 = (x) => Math.round(x * 100) / 100;

/** Everything about every sub-criterion of a department for a CAY (shared by readiness and the SAR). */
async function collect(sc, { withObe = false } = {}) {
  const [all, items, wss] = await Promise.all([
    Criterion.find({ isActive: { $ne: false } }).sort({ order: 1 }).lean(),
    RubricItem.find().lean(),
    NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay }).populate('owner', 'name').lean()
  ]);
  const data = await yearData(sc.dept._id, [...new Set(Object.values(SPECS).flatMap(storesOf))]);
  const extra = await loadExtra(sc.dept._id, sc.cay);
  const evIds = wss.flatMap((w) => w.evidence || []);
  const evs = new Map((evIds.length ? await Evidence.find({ _id: { $in: evIds } }).select('title fileNo status').lean() : []).map((e) => [S(e._id), e]));
  const wsOf = new Map(wss.map((w) => [w.code, w]));
  const [recLines, recCounts] = await Promise.all([recordLinesFor(sc.dept._id, sc.cay), recordCountsFor(sc.dept._id, sc.cay)]);
  const partsOf = new Map();
  for (const it of items) { if (!partsOf.has(it.criterionCode)) partsOf.set(it.criterionCode, []); partsOf.get(it.criterionCode).push(it); }

  let obe = null;
  const yearDoc = sc.yearDocs.find((y) => pickCay(y.label) === sc.cay);
  if (yearDoc) {
    const { courses, codes } = await gather({ dept: sc.dept, yearId: yearDoc._id, term: '' });
    obe = { courses: courses.length, T: withObe ? nbaTables(courses, codes, sc.dept.coTargetLevel ?? 2) : null };
  }

  return all.filter((c) => c.level === 'criterion').map((c) => {
    const subs = all.filter((s) => s.parentCode === c.code).map((s) => {
      const w = wsOf.get(s.code);
      const parts = (partsOf.get(s.code) || []).sort((a, b) => a.part.localeCompare(b.part));
      const spec = specFor(s.code);
      const run = spec ? runSpec(spec, sc.cay, data, extra) : null;
      const em = expectedMarks(parts, w?.partMarks || [], run?.parts || {}, run?.bands || {});
      const ev = (w?.evidence || []).map((id) => evs.get(S(id))).filter(Boolean);
      const sub = {
        code: s.code, title: s.title, max: s.maxMarks, status: w?.status || 'not_started', statusText: STATUS_TEXT[w?.status || 'not_started'],
        owner: w?.owner?.name || '', narrative: w?.narrative || '', remarks: w?.remarks || '',
        form: Boolean(spec), data: hasData(run), formula: Object.values(run?.parts || {}).some((x) => x === null),
        complete: em.complete, expected: em.total, evidence: ev.length, verifiedEvidence: ev.filter((e) => e.status === 'verified').length,
        obe: Boolean(OBE_LINKS[s.code]), obeCourses: obe?.courses || 0,
        records: recCounts.get(s.code) || null
      };
      sub.checks = checksOf(sub);
      sub.score = sub.checks.filter((k) => k.ok).length / sub.checks.length;
      sub.sar = {
        marks: { total: em.total, parts: em.parts.map((p) => { const rp = parts.find((x) => x.part === p.part); const own = (w?.partMarks || []).find((x) => x.part === p.part); return { ...p, description: rp?.description || '', note: own?.note || '' }; }) },
        form: run ? { sections: run.sections, rows: run.rows, steps: run.steps, error: run.error } : null,
        obe: OBE_LINKS[s.code] && obe?.T ? OBE_LINKS[s.code].map((k) => ({ title: TABLE_TITLES[k], ...(obe.T[k] || { head: [], rows: [] }) })) : [],
        evidence: [...ev.map((e) => ({ fileNo: e.fileNo || '', title: e.title, status: e.status })), ...(recLines.get(s.code) || [])]
      };
      return sub;
    });
    const expected = subs.reduce((a, x) => a + x.expected, 0);
    return { code: c.code, title: c.title, max: c.maxMarks, expected: r2(expected), subs, score: subs.length ? subs.reduce((a, x) => a + x.score, 0) / subs.length : 0 };
  });
}

router.get('/readiness', asyncHandler(async (req, res) => {
  const sc = await scope(req);
  const criteria = await collect(sc);
  const subs = criteria.flatMap((c) => c.subs);
  const counts = {};
  for (const k of ['owner', 'data', 'marks', 'answer', 'evidence', 'verified']) counts[k] = subs.filter((s) => s.checks.find((x) => x.key === k).ok).length;
  const [pending, people] = await Promise.all([
    FacultyActivity.countDocuments({ department: sc.dept._id, cay: sc.cay }),
    User.countDocuments({ departmentRef: sc.dept._id, roles: ROLES.FACULTY, isActive: { $ne: false } })
  ]);
  res.json({
    departments: sc.depts, department: S(sc.dept._id), cay: sc.cay,
    total: subs.length, counts, score: subs.length ? r2((subs.reduce((a, s) => a + s.score, 0) / subs.length) * 100) : 0,
    max: criteria.reduce((a, c) => a + c.max, 0), expected: r2(criteria.reduce((a, c) => a + c.expected, 0)),
    facultyActivities: pending, faculty: people,
    criteria: criteria.map((c) => ({ code: c.code, title: c.title, max: c.max, expected: c.expected, score: r2(c.score * 100),
      subs: c.subs.map((s) => ({ code: s.code, title: s.title, max: s.max, expected: s.expected, status: s.status, statusText: s.statusText, owner: s.owner, score: r2(s.score * 100), checks: s.checks })) }))
  });
}));

router.get('/download', asyncHandler(async (req, res) => {
  const sc = await scope(req);
  const criteria = await collect(sc, { withObe: true });
  const [inst, programs, faculty, ext] = await Promise.all([
    Institution.findOne({ key: 'main' }).lean(),
    Program.find().lean().catch(() => []),
    User.find({ departmentRef: sc.dept._id, roles: ROLES.FACULTY, isActive: { $ne: false } }).select('designation').lean(),
    loadExtra(sc.dept._id, sc.cay)
  ]);
  const prog = (programs || []).find((p) => String(p.department || '').toUpperCase() === sc.dept.code || String(p.code || '').toUpperCase().startsWith(sc.dept.code)) || null;
  const cadre = (d) => faculty.filter((u) => u.designation === d).length;
  const partA = [
    ['Name of the institution', inst?.name], ['Address', inst?.address], ['Vision of the institution', inst?.vision], ['Mission of the institution', inst?.mission],
    ['Department', `${sc.dept.name} (${sc.dept.code})`], ['Programme', prog?.name || `B.Tech ${sc.dept.name}`], ['Vision of the department', ext.department.vision], ['Mission of the department', ext.department.mission],
    ['Programme educational objectives', ext.peos.map((p) => `${p.code}: ${p.statement}`).join('\n')], ['Programme specific outcomes', ext.psos.map((p) => `${p.code}: ${p.statement}`).join('\n')],
    ['Sanctioned intake', prog ? `${prog.intake || ''}${prog.lateralIntake ? ` + ${prog.lateralIntake} lateral entry` : ''}` : ''], ['Programme started', prog?.startYear || ''],
    ['Faculty in the department', `${faculty.length} (Professors ${cadre('Professor')}, Associate Professors ${cadre('Associate Professor')}, Assistant Professors ${cadre('Assistant Professor')})`],
    ['Current academic year (CAY)', sc.cay]
  ];
  const styles = fs.existsSync(QAR_TEMPLATE) ? await stylesFrom(fs.readFileSync(QAR_TEMPLATE)) : null;
  const buffer = await buildSar({
    institute: { name: inst?.name || '' }, department: { code: sc.dept.code, name: sc.dept.name }, programme: prog?.name || `B.Tech ${sc.dept.name}`,
    cay: sc.cay, generatedAt: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), partA, styles,
    criteria: criteria.map((c) => ({ code: c.code, title: c.title, max: c.max, expected: c.expected, subs: c.subs.map((s) => ({ code: s.code, title: s.title, max: s.max, statusText: s.statusText, owner: s.owner, narrative: s.narrative, ...s.sar })) }))
  });
  const name = `SAR_${sc.dept.code}_${sc.cay}_draft.docx`.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
}));

// ------------------------------------------------------------------ go-live checklist

router.get('/system-check', asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.HOD, ROLES.DEPT_ADMIN])) throw httpError(403, 'Only the super admin, principal, HoD or department admin sees the system check.');
  const [subs, rubric, tpls, inst, sets, depts, outs, users, courses, year, wss] = await Promise.all([
    Criterion.countDocuments({ level: 'sub' }), RubricItem.countDocuments(), TaskTemplate.find().select('code').lean(),
    Institution.findOne({ key: 'main' }).lean(), OutcomeSet.countDocuments({ isActive: true }),
    Department.find({ isActive: true }).select('code vision mission').lean(), DepartmentOutcomes.find().select('department outcomes.type').lean(),
    User.find({ isActive: { $ne: false } }).select('roles departmentRef').lean(),
    Course.find({ isActive: { $ne: false }, isDeleted: { $ne: true } }).select('ltpc credits L').lean(),
    AcademicYear.findOne({ isCurrent: true }).lean(), NbaWorkspace.find().select('owner cay').lean()
  ]);
  const sems = year ? await Semester.find({ academicYear: year._id }).lean() : [];
  const now = new Date();
  const running = sems.find((x) => x.startDate <= now && (!x.lastWorkingDay || x.lastWorkingDay >= new Date(now - 30 * 864e5))) || sems.sort((a, b) => b.startDate - a.startDate)[0];
  const S = (x) => String(x?._id ?? x ?? '');
  const deptsWithoutPeos = depts.filter((d) => {
    const o = outs.find((x) => S(x.department) === S(d._id));
    const types = new Set((o?.outcomes || []).map((x) => x.type));
    return !d.vision || !d.mission || !types.has('PEO') || !types.has('PSO');
  }).map((d) => d.code);
  const has = (u, r) => (u.roles || []).includes(r);
  const subCount = Math.max(1, subs);
  const facts = {
    production: env.nodeEnv === 'production', jwtLength: env.jwtSecret.length, clientUrl: env.clientUrl, smtp: mailMode() !== 'console',
    qarTemplate: fs.existsSync(QAR_TEMPLATE), subCriteria: subs, rubric, templates: tpls.map((t) => t.code),
    institutionName: Boolean(inst?.name && inst?.vision && inst?.mission), outcomeSet: sets > 0, departments: depts.length, deptsWithoutPeos,
    faculty: users.filter((u) => has(u, ROLES.FACULTY)).length, facultyNoDept: users.filter((u) => has(u, ROLES.FACULTY) && !u.departmentRef).length,
    coursesNoLtpc: courses.filter((c) => c.credits === null || c.credits === undefined || c.L === null || c.L === undefined).length, currentYear: year?.label || '',
    semesterDates: Boolean(running?.startDate && running?.lastWorkingDay), tasksGenerated: Boolean(running?.tasksGeneratedAt),
    reviewers: depts.length && depts.every((d) => users.some((u) => S(u.departmentRef) === S(d._id) && [ROLES.HOD, ROLES.COORDINATOR, ROLES.DEPT_ADMIN].some((r) => has(u, r)))) ? 1 : 0,
    superadmins: users.filter((u) => has(u, ROLES.SUPERADMIN)).length,
    ownersGiven: depts.length && year ? wss.filter((w) => w.owner && w.cay === pickCay(year.label)).length / (subCount * depts.length) : 0,
  };
  const checks = systemChecks(facts);
  res.json({ checks, must: checks.filter((x) => x.must && !x.ok).length, should: checks.filter((x) => !x.must && !x.ok && !x.manual).length, ready: checks.every((x) => !x.must || x.ok) });
}));

// ------------------------------------------------------------------ test e-mail

router.post('/test-mail', asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.HOD, ROLES.DEPT_ADMIN])) throw httpError(403, 'Only the super admin, principal, HoD or department admin can send a test e-mail.');
  const mode = mailMode();
  if (mode === 'console') return res.json({ ok: false, mode, message: 'E-mail is not set up yet: the server only prints e-mails in its window. Fill BREVO_API_KEY or the SMTP_ settings (see EMAIL_SETUP.md) and restart.' });
  try {
    await sendMailOrThrow({ to: req.user.email, subject: '[NBA Tracker] Test e-mail', text: `This is a test from the NBA Tracker (${env.clientUrl}).\nIf you can read this, reminders and alerts will reach the faculty by e-mail.` });
    res.json({ ok: true, mode, message: `Test e-mail sent to ${req.user.email} (through ${mode === 'brevo' ? 'Brevo' : 'SMTP'}). Check the inbox and the spam folder.` });
  } catch (e) {
    res.json({ ok: false, mode, message: `The e-mail could not be sent: ${e.message}` });
  }
}));

// ------------------------------------------------------------------ run the reminders now (to test)

router.post('/run-reminders', asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, [ROLES.SUPERADMIN])) throw httpError(403, 'Only the super admin can run the reminders by hand.');
  const { runReminders } = await import('../services/reminderJob.js');
  const r = await runReminders();
  res.json({ ok: true, message: `Reminders checked: ${r.checked} open task(s) looked at, ${r.sent} notice(s) sent.` });
}));

export default router;
