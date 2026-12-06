// NBA criterion workspaces (mounted at /api/nba-work), for one department and one CAY.
//
//   GET  /                     every sub-criterion: owner, status, expected marks (the start of the score predictor)
//   GET  /:code                one workspace: rubric parts, data form, marks, written answer, evidence, OBE tables
//   PUT  /:code                save (or submit) the workspace
//   POST /:code/review         verify or return (HoD, programme coordinator, OBE coordinator, dept. admin)
//   PUT  /:code/owner          give the workspace to a faculty member
//   POST /assign               give several sub-criteria to one person
//   POST /:code/import         bring the faculty semester-report activities into the form's list (C6)
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Criterion, RubricItem, Department, AcademicYear, User, Evidence, NbaWorkspace, NbaYearData, FacultyActivity, YearStatements, CriterionTeam, AppSetting
} from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ROLES, hasAnyRole, canReviewDepartment } from '../utils/roles.js';
import { pickCay, yearsBack } from '../services/nba/years.js';
import { SPECS, OBE_LINKS, specFor, storesOf, yearCols, cleanSection, runSpec, expectedMarks, isInstituteStore } from '../services/nba/specs.js';
import { yearData, ownerOf } from '../services/nba/yearData.js';
import { loadExtra } from '../services/nba/extra.js';
import { STATUS_TEXT, MIN_NARRATIVE_WORDS, isEditor, canEdit, submitProblems, nextStatus, words, VIEW_DEFAULT, cleanView } from '../services/nba/workspace.js';
import { notifyUser } from '../services/notify.js';
import { recordIssues, recordCountsFor } from '../services/nba/recordStore.js';
import { can } from '../services/permissions.js';
import { VIEW_ALL, criterionOf, teamRole, canOpenWorkspace, effectiveDeadline, canSetTeams, canSetCriterionDeadlines } from '../services/nba/teams.js';
import { diffDays, todayInZone, isoDay } from '../utils/dates.js';
import { env } from '../config/env.js';
import { profileCounts } from '../services/nba/c5.js';
import { CATEGORIES } from '../services/faculty/categories.js';
import { shift, startOf, yearOfDate } from '../services/nba/years.js';
import { IMPORTS } from '../services/nba/c6.js';
import { gather } from './obe/nba.js';
import { nbaTables, TABLE_TITLES } from '../services/obe/nbaLink.js';

const router = Router();
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');

/** May this user open the department's workspaces? Its members, the principal, viewers and the super admin. */
const canSee = (user, deptId) => hasAnyRole(user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) || S(user.departmentRef) === S(deptId);

/** Department and CAY from the query (or the body), with the access check. */
export async function scope(req, src = req.query) {
  const depts = await Department.find({ isActive: true }).select('code name coTargetLevel').sort({ code: 1 }).lean();
  if (!depts.length) throw httpError(400, 'No department is set up yet. The super admin adds departments under Institution set-up → Departments.');
  const id = isId(src.department) ? String(src.department) : (S(req.user.departmentRef) || S(depts[0]._id));
  const dept = depts.find((d) => S(d._id) === id) || depts[0];
  if (!canSee(req.user, dept._id)) throw httpError(403, 'You can open the workspaces of your own department only.');
  const yearDocs = await AcademicYear.find().select('label isCurrent').sort({ label: -1 }).lean();
  const cay = pickCay(src.cay, yearDocs);
  return {
    dept, cay, yearDocs, isReviewer: canReviewDepartment(req.user, dept._id), viewAll: hasAnyRole(req.user, VIEW_ALL),
    depts: hasAnyRole(req.user, [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC]) ? depts : depts.filter((d) => S(d._id) === S(dept._id))
  };
}

/** Year labels offered in the CAY menu: the academic years set up in the app, plus the years around today. */
function yearChoices(sc) {
  const set = new Set(sc.yearDocs.map((y) => pickCay(y.label)));
  set.add(sc.cay); set.add(pickCay(null));
  return [...set].sort().reverse();
}

/** The criterion teams of the department and CAY: Map 'C4' → team (lean, coordinator and members as ids). */
export async function teamsOf(sc) {
  const list = await CriterionTeam.find({ department: sc.dept._id, cay: sc.cay }).lean();
  return new Map(list.map((t) => [t.code, t]));
}

/** Deadline facts for the screen: { date, daysLeft, overdue } (date as yyyy-mm-dd), or null. */
function deadlineInfo(date, status) {
  if (!date) return null;
  const left = diffDays(date, todayInZone(env.timezone));
  return { date: isoDay(date), daysLeft: left, overdue: left < 0 && status !== 'submitted' && status !== 'verified' };
}

const person = (u) => (u ? { _id: u._id, name: u.name, designation: u.designation || '' } : null);

async function subCriterion(code) {
  const c = await Criterion.findOne({ code, level: 'sub' }).lean();
  if (!c) throw httpError(404, `Sub-criterion ${code} is not in the NBA structure. (Is the master sheet loaded?)`);
  const parent = await Criterion.findOne({ code: c.parentCode }).select('code title maxMarks').lean();
  const parts = (await RubricItem.find({ criterionCode: code }).lean()).sort((a, b) => a.part.localeCompare(b.part));
  return { c, parent, parts };
}

// ---------------------------------------------------------------- overview (all sub-criteria)

/** R7: which optional sections the department's workspaces show ("What NBA looks at", "Data", "Expected marks"). */
async function viewOf(deptId) {
  const doc = await AppSetting.findOne({ key: `ws-view:${S(deptId)}` }).lean();
  return cleanView(doc?.value || VIEW_DEFAULT);
}

router.put('/view', validate(z.object({ department: z.string().optional(), nba: z.boolean(), data: z.boolean(), marks: z.boolean() })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!can(req.user, 'ws_view', 'edit', sc.dept._id)) throw httpError(403, 'Only the department admin or PC shows or hides these sections.');
  const value = cleanView(req.body);
  await AppSetting.updateOne({ key: `ws-view:${S(sc.dept._id)}` }, { $set: { value, updatedBy: req.user._id } }, { upsert: true });
  res.json({ ok: true, message: `Workspace sections: ${[['nba', 'What NBA looks at'], ['data', 'Data'], ['marks', 'Expected marks']].map(([k, l]) => `${l} ${value[k] ? 'shown' : 'hidden'}`).join(', ')}.` });
}));

router.get('/', asyncHandler(async (req, res) => {
  const sc = await scope(req);
  const [all, items, wss, people] = await Promise.all([
    Criterion.find({ isActive: { $ne: false } }).sort({ order: 1 }).lean(),
    RubricItem.find().select('criterionCode part marks scoringType').lean(),
    NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay }).populate('owner', 'name designation').lean(),
    User.find({ departmentRef: sc.dept._id, isActive: { $ne: false } }).select('name designation roles').sort({ name: 1 }).lean()
  ]);
  const partsOf = new Map();
  items.forEach((it) => { if (!partsOf.has(it.criterionCode)) partsOf.set(it.criterionCode, []); partsOf.get(it.criterionCode).push(it); });
  const wsOf = new Map(wss.map((w) => [w.code, w]));
  const teams = await teamsOf(sc);
  const recCounts = await recordCountsFor(sc.dept._id, sc.cay);
  const me = S(req.user._id);
  const seeAll = sc.viewAll || sc.isReviewer;
  const pname = new Map(people.map((p) => [S(p._id), p]));
  const data = await yearData(sc.dept._id, [...new Set(Object.values(SPECS).flatMap(storesOf))]);
  const extra = await loadExtra(sc.dept._id, sc.cay);
  const counts = Object.fromEntries(Object.keys(STATUS_TEXT).map((k) => [k, 0]));
  let max = 0; let expected = 0; let verified = 0;
  const criteria = all.filter((c) => c.level === 'criterion').map((c) => {
    const subs = all.filter((s) => s.parentCode === c.code).map((s) => {
      const ws = wsOf.get(s.code);
      const spec = specFor(s.code);
      const parts = (partsOf.get(s.code) || []).sort((a, b) => a.part.localeCompare(b.part));
      const run = spec ? runSpec(spec, sc.cay, data, extra) : null;
      const em = expectedMarks(parts, ws?.partMarks || [], run?.parts || {}, run?.bands || {});
      const status = ws?.status || 'not_started';
      counts[status] += 1;
      if (status === 'verified') verified += em.total;
      const team = teams.get(c.code);
      return {
        code: s.code, title: s.title, maxMarks: s.maxMarks, owner: person(ws?.owner), status, expected: em.total, complete: em.complete,
        deadline: deadlineInfo(effectiveDeadline(ws?.deadline, team?.deadline), status),
        visible: seeAll || teamRole(team, me) === 'coordinator' || S(ws?.owner) === me,
        records: recCounts.get(s.code) || null,
        hasForm: Boolean(spec), obe: Boolean(OBE_LINKS[s.code]), scoring: [...new Set(parts.map((p) => p.scoringType))], remarks: ws?.remarks || ''
      };
    });
    const exp = subs.reduce((a, s) => a + s.expected, 0);
    max += c.maxMarks; expected += exp;
    const t = teams.get(c.code);
    return {
      code: c.code, title: c.title, maxMarks: c.maxMarks, expected: Math.round(exp * 100) / 100, subs,
      team: t ? { coordinator: person(pname.get(S(t.coordinator))), members: (t.members || []).map((m) => person(pname.get(S(m)))).filter(Boolean), deadline: t.deadline ? isoDay(t.deadline) : '' } : null,
      myRole: teamRole(t, me)
    };
  });
  // a member sees only their own sub-criteria; a coordinator all of their criterion (R2)
  const shown = seeAll ? criteria : criteria.map((c) => ({ ...c, subs: c.subs.filter((s) => s.visible) })).filter((c) => c.subs.length);
  res.json({
    departments: sc.depts, department: S(sc.dept._id), cay: sc.cay, rel: yearsBack(sc.cay, 4), years: yearChoices(sc),
    canReview: sc.isReviewer, me: S(req.user._id), statusText: STATUS_TEXT, counts,
    total: { max, expected: Math.round(expected * 100) / 100, verified: Math.round(verified * 100) / 100 },
    criteria: shown, limited: !seeAll, people: people.map(person),
    can: { teams: canSetTeams(req.user, sc.dept._id), deadlines: canSetCriterionDeadlines(req.user, sc.dept._id), coordinates: criteria.filter((c) => c.myRole === 'coordinator').map((c) => c.code) },
    view: await viewOf(sc.dept._id), canSetView: can(req.user, 'ws_view', 'edit', sc.dept._id),
    statementsVerified: (await YearStatements.findOne({ department: sc.dept._id, cay: sc.cay }).select('status').lean())?.status === 'verified'
  });
}));


// ---------------------------------------------------------------- activities from the faculty semester reports (C6)

/** The academic year an activity belongs to: from its date, else the year of the report. */
const activityYear = (a) => (/^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? yearOfDate(new Date(`${a.date}T12:00:00`)) : a.cay);

/**
 * Reported activities of this sub-criterion that are not in the list yet, per year label of the list section.
 * Returns { section, years: { '2025-26': [row …] }, waiting (not yet verified), count } or null.
 */
async function importable(sc, code, spec, data) {
  const imp = IMPORTS[code];
  if (!imp || !spec) return null;
  const sec = spec.sections.find((x) => x.key === imp.section);
  const labels = new Set(yearCols(sc.cay, sec.years).map((y) => y.label));
  const acts = await FacultyActivity.find({ department: sc.dept._id, category: { $in: imp.categories } }).populate('user', 'name').lean();
  const evIds = acts.flatMap((a) => a.evidence || []);
  const evs = new Map((evIds.length ? await Evidence.find({ _id: { $in: evIds } }).select('status').lean() : []).map((e) => [S(e._id), e.status]));
  const stored = data[sec.store] || {};
  const have = new Set(Object.values(stored).flatMap((y) => (y?.[sec.list.key] || []).map((r) => r.ref)).filter(Boolean));
  const years = {}; let count = 0; let waiting = 0;
  for (const a of acts) {
    const year = activityYear(a);
    if (!labels.has(year) || have.has(S(a._id))) continue;
    const ok = (a.evidence || []).length > 0 && (a.evidence || []).every((id) => evs.get(S(id)) === 'verified');
    if (!ok) { waiting += 1; continue; }
    const row = Object.fromEntries(Object.entries(imp.row(a.data || {}, a.user?.name || '', sc.dept.code)).map(([k, x]) => [k, x === undefined || x === null ? '' : String(x).slice(0, 500)]));
    (years[year] = years[year] || []).push({ ...row, ref: S(a._id) });
    count += 1;
  }
  return { section: sec, years, count, waiting };
}

// ---------------------------------------------------------------- one workspace

export async function loadWorkspace(req, src) {
  const sc = await scope(req, src);
  const code = String(req.params.code);
  const { c, parent, parts } = await subCriterion(code);
  const ws = await NbaWorkspace.findOne({ department: sc.dept._id, cay: sc.cay, code });
  const team = await CriterionTeam.findOne({ department: sc.dept._id, cay: sc.cay, code: parent?.code || criterionOf(code) }).lean();
  const isCoord = teamRole(team, req.user._id) === 'coordinator';
  if (!canOpenWorkspace({ viewAll: sc.viewAll, isReviewer: sc.isReviewer, isCoordinator: isCoord, ownerId: ws?.owner, userId: req.user._id })) {
    throw httpError(403, `${code} is given to another member. You can open the sub-criteria given to you (and, as a criterion coordinator, all of your criterion).`);
  }
  return { sc, code, c, parent, parts, ws, team, isCoord };
}

router.get('/:code', asyncHandler(async (req, res) => {
  const { sc, code, c, parent, parts, ws, team, isCoord } = await loadWorkspace(req, req.query);
  const spec = specFor(code);
  const data = spec ? await yearData(sc.dept._id, storesOf(spec)) : {};
  const run = spec ? runSpec(spec, sc.cay, data, await loadExtra(sc.dept._id, sc.cay)) : null;
  const em = expectedMarks(parts, ws?.partMarks || [], run?.parts || {}, run?.bands || {});
  const files = [...new Set(parts.flatMap((p) => p.evidenceFiles || []))];
  const evidence = await Evidence.find({ $or: [{ criterionCodes: code }, ...(files.length ? [{ fileNo: { $in: files } }] : []), { _id: { $in: ws?.evidence || [] } }] })
    .select('title type filename fileNo criterionCodes status createdAt uploadedBy').populate('uploadedBy', 'name').sort({ createdAt: -1 }).limit(200).lean();
  let obe = null;
  if (OBE_LINKS[code]) {
    const yearDoc = sc.yearDocs.find((y) => pickCay(y.label) === sc.cay);
    if (yearDoc) {
      const { courses, codes } = await gather({ dept: sc.dept, yearId: yearDoc._id, term: '' });
      const T = nbaTables(courses, codes, sc.dept.coTargetLevel ?? 2);
      obe = { tables: OBE_LINKS[code].map((k) => ({ key: k, title: TABLE_TITLES[k], ...(T[k] || { head: [], rows: [] }) })), courses: courses.length };
    } else obe = { tables: [], courses: 0, missingYear: true };
  }
  const people = await User.find({ departmentRef: sc.dept._id, isActive: { $ne: false } }).select('name designation').sort({ name: 1 }).lean();

  // the CAY numbers that can be counted from the faculty profiles (C5)
  let suggest = null;
  if (spec?.sections.some((x) => x.store === 'C5')) {
    const fac = await User.find({ departmentRef: sc.dept._id, roles: ROLES.FACULTY }).select('name designation hasPhD joiningDate isActive nbaProfile').lean();
    const end = new Date(Date.UTC(startOf(sc.cay) + 1, 4, 31));              // 31 May at the end of the CAY
    const counts = profileCounts(fac, end < new Date() ? end : new Date());
    suggest = { year: sc.cay, counts, people: fac.length };
  }

  // what the faculty reported in their semester reports for this sub-criterion (CAY and the two years before)
  let faculty = null;
  if (CATEGORIES.some((c) => c.code === code)) {
    const acts = await FacultyActivity.find({ department: sc.dept._id, code, cay: { $in: [sc.cay, shift(sc.cay, -1), shift(sc.cay, -2)] } })
      .populate('user', 'name').sort({ cay: -1, date: -1 }).limit(500).lean();
    const evIds = acts.flatMap((a) => a.evidence || []);
    const evs = new Map((evIds.length ? await Evidence.find({ _id: { $in: evIds } }).select('status').lean() : []).map((e) => [S(e._id), e.status]));
    faculty = acts.map((a) => ({ _id: a._id, cay: a.cay, term: a.term, by: a.user?.name || '', title: a.title, date: a.date, data: a.data,
      evidence: (a.evidence || []).map((id) => ({ _id: id, status: evs.get(S(id)) || 'pending' })) }));
  }
  const imp = await importable(sc, code, spec, data);
  const imports = imp ? { section: imp.section.key, count: imp.count, waiting: imp.waiting } : null;
  const owner = ws?.owner ? await User.findById(ws.owner).select('name designation').lean() : null;
  const history = ws ? await Promise.all((ws.history || []).slice(-20).reverse().map(async (h) => ({ at: h.at, action: h.action, note: h.note, by: (await User.findById(h.by).select('name').lean())?.name || '' }))) : [];
  res.json({
    department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, years: yearChoices(sc),
    criterion: { code: c.code, title: c.title, maxMarks: c.maxMarks, guideline: c.guideline || '', parent },
    parts: parts.map((p) => ({ part: p.part, description: p.description, marks: p.marks, scoringType: p.scoringType, evidenceFiles: p.evidenceFiles, ownerRole: p.ownerRole, timing: p.timing })),
    form: spec ? {
      sections: run.sections.map((s) => ({ key: s.key, title: s.title, store: s.store, institute: isInstituteStore(s.store), fy: Boolean(s.fy), years: s.years, fields: s.fields || null, list: s.list || null, values: s.values })),
      result: { rows: run.rows, parts: run.parts, bands: run.bands, steps: run.steps, fill: run.fill, error: run.error }
    } : null,
    workspace: {
      status: ws?.status || 'not_started', statusText: STATUS_TEXT[ws?.status || 'not_started'], owner: person(owner), remarks: ws?.remarks || '',
      partMarks: ws?.partMarks || [], narrative: ws?.narrative || '', evidence: (ws?.evidence || []).map(S),
      submittedAt: ws?.submittedAt || null, verifiedAt: ws?.verifiedAt || null,
      deadline: deadlineInfo(effectiveDeadline(ws?.deadline, team?.deadline), ws?.status || 'not_started'),
      criterionDeadline: team?.deadline ? isoDay(team.deadline) : '', ownDeadline: ws?.deadline ? isoDay(ws.deadline) : ''
    },
    team: team ? { coordinator: person(people.find((p) => S(p._id) === S(team.coordinator))), members: (team.members || []).map(S) } : null,
    expected: em, minWords: MIN_NARRATIVE_WORDS,
    evidence: evidence.map((e) => ({ _id: e._id, title: e.title, type: e.type, filename: e.filename, fileNo: e.fileNo || '', status: e.status, at: e.createdAt, by: e.uploadedBy?.name || '' })),
    obe, history, suggest, faculty, imports, categories: faculty ? CATEGORIES.filter((c) => c.code === code) : [],
    can: { edit: canEdit(ws, req.user._id, sc.isReviewer, isCoord), fill: isEditor(ws, req.user._id, sc.isReviewer, isCoord), review: sc.isReviewer, assign: sc.isReviewer || isCoord,
      answer: can(req.user, 'ws_answer', 'edit', sc.dept._id) },   // R8: "Answer for the SAR / QAR" (access matrix)
    // whom the owner can be: anyone in the department (reviewers), the criterion's members (its coordinator)
    people: (sc.isReviewer || !team ? people : people.filter((p) => S(p._id) === S(team.coordinator) || (team.members || []).some((m) => S(m) === S(p._id)))).map(person),
    statusText: STATUS_TEXT,
    view: await viewOf(sc.dept._id)
  });
}));

const saveBody = z.object({
  department: z.string().optional(), cay: z.string().optional(),
  mode: z.enum(['save', 'submit']).default('save'),
  partMarks: z.array(z.object({ part: z.string(), marks: z.union([z.number(), z.string(), z.null()]).optional(), note: z.string().max(2000).default('') })).default([]),
  narrative: z.string().max(60000).default(''),
  evidence: z.array(z.string()).default([]),
  values: z.record(z.record(z.record(z.any()))).default({})   // { section: { '2026-27': { N: 120, … } } }
});

router.put('/:code', validate(saveBody), asyncHandler(async (req, res) => {
  const { sc, code, parts, ws: found, isCoord } = await loadWorkspace(req, req.body);
  const ws = found || new NbaWorkspace({ department: sc.dept._id, cay: sc.cay, code });
  if (!isEditor(ws, req.user._id, sc.isReviewer, isCoord)) throw httpError(403, ws.owner ? 'Only the owner of this sub-criterion fills it. The HoD / programme coordinator can change the owner.' : 'Only the HoD / programme coordinator can fill a sub-criterion that has no owner yet.');
  const step = nextStatus(ws.status, req.body.mode === 'submit' ? 'submit' : 'save');
  if (step.error) throw httpError(403, step.error);

  // the data form: one record per actual academic year shown in the form
  const spec = specFor(code);
  const errors = [];
  if (spec) {
    for (const sec of spec.sections) {
      const allowed = new Set(yearCols(sc.cay, sec.years).map((y) => y.label));
      for (const [year, raw] of Object.entries(req.body.values[sec.key] || {})) {
        if (!allowed.has(year)) continue;
        const { values, errors: e } = cleanSection(sec, raw);
        errors.push(...e.map((m) => `${sec.title}, ${year}: ${m}`));
        if (e.length || !Object.keys(values).length) continue;
        const set = Object.fromEntries(Object.entries(values).map(([k, x]) => [`values.${k}`, x]));
        await NbaYearData.updateOne({ department: ownerOf(sc.dept._id, sec.store), code: sec.store, year }, { $set: { ...set, updatedBy: req.user._id } }, { upsert: true });
      }
    }
  }
  if (errors.length) return res.status(400).json({ error: 'Some numbers were not saved.', errors });

  const byPart = Object.fromEntries(parts.map((p) => [p.part, p]));
  ws.partMarks = req.body.partMarks.filter((p) => byPart[p.part]).map((p) => {
    const raw = p.marks === '' || p.marks === undefined ? null : p.marks;
    const n = raw === null ? null : Number(raw);
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > byPart[p.part].marks)) throw httpError(400, `Part ${p.part}: marks must be between 0 and ${byPart[p.part].marks}.`);
    return { part: p.part, marks: n, note: p.note };
  });
  const mayAnswer = can(req.user, 'ws_answer', 'edit', sc.dept._id);   // R8: others keep the saved answer as it is
  if (mayAnswer) ws.narrative = req.body.narrative;
  ws.evidence = req.body.evidence.filter(isId);

  if (req.body.mode === 'submit') {
    const run = spec ? runSpec(spec, sc.cay, await yearData(sc.dept._id, storesOf(spec)), await loadExtra(sc.dept._id, sc.cay)) : null;
    const view = await viewOf(sc.dept._id);
    const problems = [...submitProblems({ parts, partMarks: ws.partMarks, computedParts: run?.parts || {}, bands: run?.bands || {}, narrative: ws.narrative, needsNarrative: mayAnswer, checkMarks: view.marks, checkData: view.data }),
      ...(await recordIssues(sc.dept._id, sc.cay, code))];
    if (problems.length) {
      ws.status = nextStatus(ws.status, 'save').status;
      await ws.save();
      return res.status(400).json({ error: 'Saved, but not submitted yet.', errors: problems });
    }
    ws.status = 'submitted'; ws.submittedBy = req.user._id; ws.submittedAt = new Date();
    ws.history.push({ by: req.user._id, action: 'submitted' });
    await ws.save();
    const reviewers = await User.find({ departmentRef: sc.dept._id, isActive: { $ne: false }, roles: { $in: [ROLES.HOD, ROLES.COORDINATOR, ROLES.DEPT_ADMIN] } }).select('_id email').lean();
    await Promise.all(reviewers.filter((u) => S(u._id) !== S(req.user._id)).map((u) => notifyUser(u, {
      type: 'nba_submitted', title: `NBA ${code} submitted for verification`, message: `${req.user.name} submitted ${code} for CAY ${sc.cay}.`, link: `/nba/${code}?cay=${sc.cay}`
    }).catch(() => {})));
    return res.json({ ok: true, message: `${code} submitted for verification. It is locked until the reviewer verifies or returns it.` });
  }
  ws.status = step.status;
  if (!ws.history.length || ws.history[ws.history.length - 1].action !== 'saved' || Date.now() - new Date(ws.history[ws.history.length - 1].at) > 3600e3) ws.history.push({ by: req.user._id, action: 'saved' });
  await ws.save();
  res.json({ ok: true, message: 'Saved.' });
}));

router.post('/:code/review', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), action: z.enum(['verify', 'return']), remarks: z.string().max(2000).default('') })), asyncHandler(async (req, res) => {
  const { sc, code, ws } = await loadWorkspace(req, req.body);
  if (!sc.isReviewer) throw httpError(403, 'Only the HoD, programme coordinator, OBE coordinator or department admin verifies NBA workspaces.');
  if (!ws) throw httpError(400, 'Nothing has been entered for this sub-criterion yet.');
  const step = nextStatus(ws.status, req.body.action, { remark: req.body.remarks });
  if (step.error) throw httpError(400, step.error);
  ws.status = step.status;
  ws.remarks = req.body.action === 'return' ? req.body.remarks.trim() : (req.body.remarks.trim() || '');
  if (step.status === 'verified') { ws.verifiedBy = req.user._id; ws.verifiedAt = new Date(); }
  ws.history.push({ by: req.user._id, action: step.status, note: req.body.remarks.trim() });
  await ws.save();
  const to = ws.owner || ws.submittedBy;
  const toUser = to && S(to) !== S(req.user._id) ? await User.findById(to).select('_id email').lean() : null;
  if (toUser) {
    await notifyUser(toUser, {
      type: step.status === 'verified' ? 'nba_verified' : 'nba_returned',
      title: step.status === 'verified' ? `NBA ${code} verified` : `NBA ${code} returned for correction`,
      message: step.status === 'verified' ? `${req.user.name} verified ${code} (CAY ${sc.cay}).` : `${req.user.name}: ${req.body.remarks.trim()}`,
      link: `/nba/${code}?cay=${sc.cay}`
    }).catch(() => {});
  }
  res.json({ ok: true, message: step.status === 'verified' ? `${code} verified.` : `${code} returned to the owner with your remark.` });
}));


router.post('/:code/import', validate(z.object({ department: z.string().optional(), cay: z.string().optional() })), asyncHandler(async (req, res) => {
  const { sc, code, ws, isCoord } = await loadWorkspace(req, req.body);
  const spec = specFor(code);
  if (!IMPORTS[code] || !spec) throw httpError(400, `${code} does not take activities from the faculty semester reports.`);
  if (!canEdit(ws, req.user._id, sc.isReviewer, isCoord)) throw httpError(403, ws && ['submitted', 'verified'].includes(ws.status) ? 'This workspace is submitted, so it is locked.' : 'Only the owner of this sub-criterion (or the HoD / programme coordinator when it has no owner) can do this.');
  const data = await yearData(sc.dept._id, storesOf(spec));
  const imp = await importable(sc, code, spec, data);
  const key = imp.section.list.key;
  for (const [year, rows] of Object.entries(imp.years)) {
    const cur = data[imp.section.store]?.[year]?.[key] || [];
    await NbaYearData.updateOne({ department: ownerOf(sc.dept._id, imp.section.store), code: imp.section.store, year }, { $set: { [`values.${key}`]: [...cur, ...rows], updatedBy: req.user._id } }, { upsert: true });
  }
  const tail = imp.waiting ? ` ${imp.waiting} more ${imp.waiting === 1 ? 'is' : 'are'} waiting for the coordinator to verify the document${imp.waiting === 1 ? '' : 's'}.` : '';
  res.json({ ok: true, count: imp.count, message: imp.count ? `${imp.count} verified activit${imp.count === 1 ? 'y' : 'ies'} added to the list.${tail}` : `Nothing new to add.${tail}` });
}));

async function setOwner(sc, code, ownerId, by) {
  const ws = await NbaWorkspace.findOne({ department: sc.dept._id, cay: sc.cay, code }) || new NbaWorkspace({ department: sc.dept._id, cay: sc.cay, code });
  ws.owner = ownerId || null;
  ws.history.push({ by, action: 'owner', note: ownerId ? (await User.findById(ownerId).select('name').lean())?.name || '' : 'no owner' });
  await ws.save();
  return ws;
}

async function checkOwner(sc, ownerId) {
  if (!ownerId) return null;
  if (!isId(ownerId)) throw httpError(400, 'Unknown person.');
  const u = await User.findById(ownerId).select('name email departmentRef isActive').lean();
  if (!u || u.isActive === false) throw httpError(400, 'Unknown person.');
  if (S(u.departmentRef) !== S(sc.dept._id)) throw httpError(400, `${u.name} is not a member of this department.`);
  return u;
}

/** R2: a person given a sub-criterion becomes a member of its criterion's team (when the criterion has a team). */
export async function joinTeam(sc, code, userId) {
  if (!userId) return;
  await CriterionTeam.updateOne({ department: sc.dept._id, cay: sc.cay, code: criterionOf(code), coordinator: { $ne: userId } }, { $addToSet: { members: userId } });
}

router.put('/:code/owner', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), owner: z.string().nullable().default(null) })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  const code = String(req.params.code);
  await subCriterion(code);
  const team = await CriterionTeam.findOne({ department: sc.dept._id, cay: sc.cay, code: criterionOf(code) }).lean();
  const isCoord = teamRole(team, req.user._id) === 'coordinator';
  if (!sc.isReviewer && !isCoord) throw httpError(403, 'Only the criterion coordinator, HoD, programme coordinator or department admin gives sub-criteria to people.');
  const u = await checkOwner(sc, req.body.owner);
  if (u && !sc.isReviewer && !['coordinator', 'member'].includes(teamRole(team, u._id))) throw httpError(400, `${u.name} is not a member of the ${criterionOf(code)} team. Ask the HoD / PC to add them to the team first.`);
  await setOwner(sc, code, u?._id, req.user._id);
  await joinTeam(sc, code, u?._id);
  if (u && S(u._id) !== S(req.user._id)) await notifyUser(u, { type: 'nba_owner', title: `You own NBA ${code}`, message: `${req.user.name} gave you sub-criterion ${code} for CAY ${sc.cay}.`, link: `/nba/${code}?cay=${sc.cay}` }).catch(() => {});
  res.json({ ok: true, message: u ? `${code} is now with ${u.name}.` : `${code} has no owner now.` });
}));

router.post('/assign', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), codes: z.array(z.string()).min(1).max(200), owner: z.string().nullable().default(null), onlyEmpty: z.boolean().default(false) })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!sc.isReviewer) throw httpError(403, 'Only the HoD, programme coordinator or department admin gives sub-criteria to people.');
  const u = await checkOwner(sc, req.body.owner);
  const subs = await Criterion.find({ code: { $in: req.body.codes }, level: 'sub' }).select('code').lean();
  let n = 0;
  for (const s of subs) {
    if (req.body.onlyEmpty) {
      const ws = await NbaWorkspace.findOne({ department: sc.dept._id, cay: sc.cay, code: s.code }).select('owner').lean();
      if (ws?.owner) continue;
    }
    await setOwner(sc, s.code, u?._id, req.user._id); await joinTeam(sc, s.code, u?._id); n += 1;
  }
  if (u && n && S(u._id) !== S(req.user._id)) await notifyUser(u, { type: 'nba_owner', title: `You own ${n} NBA sub-criteria`, message: `${req.user.name} gave you ${subs.map((s) => s.code).join(', ')} for CAY ${sc.cay}.`, link: `/nba?cay=${sc.cay}&mine=1` }).catch(() => {});
  res.json({ ok: true, message: n ? `${n} sub-criteria given to ${u ? u.name : 'nobody (owner removed)'}.` : 'Nothing changed.' });
}));

export { words };
export default router;
