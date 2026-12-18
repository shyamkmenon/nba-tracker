// Course file, rubric assessments and internal marks (mounted at /api/obe/offerings/:oid):
//   /assess/:aid/rubric           PUT: the coordinator sets the rubrics, the experiments (CO, rubric) and the method
//   /assess/:aid/rubric/marks     GET / PUT: a division's marks, criterion by criterion, entered in the app
//   /assess/:aid/rubric/template.csv, /assess/:aid/rubric/upload: the same marks through a spreadsheet
//   /internal, /internal.csv      the internal (CIA) marks sheet: attendance + each assessment converted + grace
import { Router } from 'express';
import path from 'node:path';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Offering, Assessment, Mark, Student, User } from '../../models/index.js';
import { notifyUser } from '../../services/notify.js';
import { normalizeTemplate } from '../../services/obe/toolTree.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { load, logAction, lettersOf, myDivisionsOf, canEditDivision, saveChecklist, reply } from './course.js';
import { touchStep } from '../../services/obe/checklist.js';
import { currentDivision } from '../../services/obe/documents.js';
import { readSheetRows } from '../../services/obe/sheetFiles.js';
import { csvLine, scopeItems, engineItems } from '../../services/obe/assessments.js';
import { applyChoice } from '../../services/obe/attainment.js';
import { itemLeaves } from '../../services/obe/checklist.js';
import { xround, toFloat } from '../../services/obe/php.js';
import { byRoll } from '../../services/obe/roster.js';
import { schemeOf, toolFraction, INTERNAL_METHODS, internalGroup, applyInternalWeights } from '../../services/obe/internalScheme.js';
import {
  METHODS, TASK_WORDS, readRubricForm, rubricItems, setOf, scoreTask, finalMark, csvHeading, matchColumns, idColumns, criterionStats
} from '../../services/obe/rubric.js';

const router = Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const blank = (v) => v === null || v === undefined || v === '';
const byReg = (x, y) => (x.regNo < y.regNo ? -1 : x.regNo > y.regNo ? 1 : 0);

const divOf = (ctx, user, wanted) => currentDivision(lettersOf(ctx.off), myDivisionsOf(ctx, user), wanted, null);
const lockedCheck = (ctx) => { if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.'); };

async function rubricAssessment(ctx, aid) {
  if (!isId(aid)) throw httpError(404, 'Assessment not found.');
  const a = await Assessment.findOne({ _id: aid, offering: ctx.off._id }).lean();
  if (!a) throw httpError(404, 'Assessment not found.');
  if (a.kind !== 'rubric') throw httpError(400, 'This assessment is a question paper, not marked on rubrics.');
  a.items = a.items || []; a.uploads = a.uploads || [];
  return a;
}

/** Students of one division (all when div is null), sorted by register number. */
async function classOf(off, div) {
  const ids = (off.students || []).filter((s) => div === null || s.division === div).map((s) => s.student);
  const divOfStudent = Object.fromEntries((off.students || []).map((s) => [S(s.student), s.division]));
  return (await Student.find({ _id: { $in: ids } }).select('regNo name rollNo').lean()).sort(byRoll).map((s) => ({ ...s, division: divOfStudent[S(s._id)] }));
}

// ------------------------------------------------------------------ evaluation panels (project reviews …)

const panelOf = (a, div) => (a.panel?.[div || ''] || []).filter((e) => e && e.id);
/** This user's place on the panel of a division (null when they are not on it). */
const myEntry = (a, div, user) => panelOf(a, div).find((e) => e.user && S(e.user) === S(user._id)) || null;
/** May this user enter evaluator evId's marks? The division's faculty (for anyone), or the evaluator themselves. */
const mayMark = (ctx, user, a, div, evId) => !ctx.off.isLocked && (canEditDivision(ctx, user, div) || Boolean(evId && myEntry(a, div, user)?.id === evId));
/** An evaluator who is not otherwise on the course sees and marks only their own column. */
function evaluatorScope(ctx, user, a, div, wanted) {
  const panel = panelOf(a, div);
  if (ctx.role !== 'evaluator') return { panel, ev: panel.find((e) => e.id === wanted) || null, onlyMine: false };
  const mine = myEntry(a, div, user);
  if (!mine) throw httpError(403, `You are not on the evaluation panel of ${lettersOf(ctx.off).length > 1 ? `division ${div}` : 'this course'} for ${a.name}.`);
  return { panel: [mine], ev: mine, onlyMine: true };
}
/** student id → division letter ('' with one division: the panel of a one-division course is kept under its letter). */
const divisionMap = (off) => { const one = lettersOf(off).length === 1 ? lettersOf(off)[0] : null; return new Map((off.students || []).map((s) => [S(s.student), one ?? s.division])); };

/**
 * A student's scores as the average of their division's evaluators, criterion by criterion (an evaluator who left a
 * criterion empty is not counted for it). null when the division has no panel or no evaluator has marked the student.
 */
function averaged(a, doc, div) {
  const ev = panelOf(a, div);
  if (!ev.length || !doc.panel) return null;
  const given = ev.map((e) => doc.panel[e.id]).filter(Boolean);
  if (!given.length) return null;
  const out = {};
  for (const it of a.items) {
    const id = S(it._id);
    // a task no evaluator has marked keeps the marks it has (entered before the panel was set)
    if (!given.some((g) => Object.values(g[id] || {}).some((v) => !blank(v)))) { out[id] = doc.rubric?.[id] || {}; continue; }
    for (const c of setOf(a.rubric, it).criteria) {
      const vals = given.map((g) => g[id]?.[c.key]).filter((v) => !blank(v)).map(Number).filter(Number.isFinite);
      (out[id] = out[id] || {})[c.key] = vals.length ? xround(vals.reduce((x, y) => x + y, 0) / vals.length, 2) : null;
    }
  }
  return out;
}

/** After rubric or marks changes: each task's total again from its criteria; tasks no longer there are dropped. */
async function recompute(a, off, studentIds = null) {
  const q = { assessment: a._id }; if (studentIds) q.student = { $in: studentIds };
  const docs = await Mark.find(q).lean();
  const ops = [];
  const divOf = divisionMap(off);
  for (const d of docs) {
    const rub = {}; const marks = {};
    const avg = averaged(a, d, divOf.get(S(d.student)));
    for (const it of a.items) {
      const id = S(it._id);
      const r = scoreTask(setOf(a.rubric, it), (avg ? avg[id] : d.rubric?.[id]) || {});
      rub[id] = r.scores; marks[id] = r.total;
    }
    ops.push({ updateOne: { filter: { _id: d._id }, update: { $set: { rubric: rub, marks } } } });
  }
  if (ops.length) await Mark.bulkWrite(ops, { ordered: false });
}

/** The "uploads" of a division = how many of its students have a mark; the attainment and the checklist read it. */
async function refreshUpload(ctx, a, div, user) {
  const ids = (ctx.off.students || []).filter((s) => s.division === div).map((s) => s.student);
  const docs = await Mark.find({ assessment: a._id, student: { $in: ids } }).select('marks').lean();
  const n = docs.filter((d) => Object.values(d.marks || {}).some((v) => !blank(v))).length;
  const uploads = a.uploads.filter((u) => u.division !== div);
  if (n) uploads.push({ division: div, uploadedBy: user._id, uploadedAt: new Date(), students: n });
  const status = n ? (['draft', 'configured'].includes(a.status) ? 'marks_loaded' : a.status) : (uploads.length ? a.status : 'configured');
  await Assessment.updateOne({ _id: a._id }, { $set: { uploads, status } });
  touchStep(ctx.off, 'marks', user._id, div);
  await saveChecklist(ctx);
  return n;
}

// ================================================================== set-up (coordinator)

const setupSchema = z.object({
  taskWord: z.string().default('Experiment'), method: z.string().default('average'), bestN: z.coerce.number().default(1),
  outOf: z.union([z.string(), z.number()]).default(''), blankAsZero: z.boolean().default(true),
  sets: z.array(z.object({ key: z.string().default(''), name: z.string().default(''), criteria: z.array(z.object({ key: z.string().default(''), label: z.string().default(''), max: z.union([z.string(), z.number()]).default('') })).default([]) })).default([]),
  tasks: z.array(z.object({ id: z.string().nullable().default(''), title: z.string().default(''), cos: z.array(z.coerce.number()).default([]), coWeights: z.record(z.union([z.string(), z.number(), z.null()])).optional(), set: z.string().default('') })).default([])
});

router.put('/assess/:aid/rubric', validate(setupSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  if (!ctx.canEdit && !ctx.canPanel) throw httpError(403, 'Only the coordinator, the PC or the HoD sets the experiments / reviews and rubrics.');
  const a = await rubricAssessment(ctx, req.params.aid);
  const { rubric, tasks, errors } = readRubricForm(req.body, ctx.cos.length);
  const known = new Set(a.items.map((it) => S(it._id)));
  for (const t of tasks) if (t.id && !known.has(t.id)) t.id = '';
  if (errors.length) return res.status(400).json({ error: 'Not saved. Please correct the points below.', errors });
  const items = rubricItems(tasks, () => new mongoose.Types.ObjectId());
  const maxTotal = xround(items.reduce((x, it) => x + it.maxMarks, 0), 2);
  const status = a.status === 'draft' ? 'configured' : a.status;
  await Assessment.updateOne({ _id: a._id }, { $set: { rubric, items, maxTotal, status, mode: 'common' } });
  const removed = a.items.filter((it) => !items.some((x) => S(x._id) === S(it._id)));
  a.rubric = rubric; a.items = items;
  await recompute(a, ctx.off);                    // totals again from the criteria; removed tasks' marks go
  touchStep(ctx.off, 'assessments', req.user._id);
  await saveChecklist(ctx);
  logAction(ctx.off._id, req.user, 'assessment:rubric', `${a.name}: ${items.length} ${rubric.taskWord.toLowerCase()}(s), ${rubric.sets.length} rubric(s), ${METHODS[rubric.method]}${rubric.method === 'best' ? ` ${rubric.bestN}` : ''}, out of ${rubric.outOf}`);
  reply(res, ctx, [{ t: 'ok', m: `Saved: ${items.length} ${rubric.taskWord.toLowerCase()}${items.length === 1 ? '' : 's'}${removed.length ? `; the marks of ${removed.length} removed one(s) were deleted` : ''}.` }]);
}));

// ================================================================== evaluation panel (PC / HoD)

/** The panel of every division and the department's faculty to pick from. */
router.get('/assess/:aid/panel', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await rubricAssessment(ctx, req.params.aid);
  const faculty = ctx.canPanel ? await User.find({ departmentRef: ctx.off.department, isActive: { $ne: false } }).select('name').sort({ name: 1 }).lean() : [];
  res.json({ canPanel: ctx.canPanel, divisions: lettersOf(ctx.off), panel: Object.fromEntries(lettersOf(ctx.off).map((l) => [l, panelOf(a, l)])), faculty: faculty.map((u) => ({ _id: S(u._id), name: u.name })) });
}));

const panelSchema = z.object({
  div: z.string(),
  evaluators: z.array(z.object({ id: z.string().default(''), name: z.string().default(''), user: z.string().nullable().default(null) })).max(12)
});

/** Set the evaluators of one division. Marks of an evaluator who stays are kept; the students' marks are averaged again. */
router.put('/assess/:aid/panel', validate(panelSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  if (!ctx.canPanel) throw httpError(403, 'Only the programme coordinator (PC) or the HoD sets the evaluation panel.');
  const a = await rubricAssessment(ctx, req.params.aid);
  const div = req.body.div;
  if (!lettersOf(ctx.off).includes(div)) throw httpError(400, `There is no division ${div}.`);
  const old = new Set(panelOf(a, div).map((e) => e.id));
  const oldUsers = new Set(panelOf(a, div).map((e) => S(e.user)).filter(Boolean));
  const users = new Map((await User.find({ _id: { $in: req.body.evaluators.map((e) => e.user).filter(isId) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const errors = []; const seen = new Set(); const list = [];
  req.body.evaluators.forEach((e, i) => {
    const user = e.user && users.has(e.user) ? e.user : null;
    const name = (e.name || '').replace(/\s+/g, ' ').trim().slice(0, 80) || (user ? users.get(user) : '');
    if (!name) { errors.push(`Evaluator ${i + 1}: give a name.`); return; }
    if (seen.has(name.toLowerCase())) { errors.push(`${name} is in the panel twice.`); return; }
    seen.add(name.toLowerCase());
    const id = e.id && old.has(e.id) ? e.id : `v${new mongoose.Types.ObjectId().toString().slice(-8)}`;
    list.push({ id, name, user });
  });
  if (errors.length) return res.status(400).json({ error: 'Not saved. Please correct the points below.', errors });
  const panel = { ...(a.panel || {}), [div]: list };
  if (!list.length) delete panel[div];
  await Assessment.updateOne({ _id: a._id }, { $set: { panel } });
  a.panel = panel;
  const ids = (ctx.off.students || []).filter((s) => lettersOf(ctx.off).length === 1 || s.division === div).map((s) => s.student);
  await recompute(a, ctx.off, ids);
  await refreshUpload(ctx, a, div, req.user);
  // evaluators with an account: told where to enter their marks
  const added = list.filter((e) => e.user && !oldUsers.has(S(e.user)) && S(e.user) !== S(req.user._id));
  if (added.length) {
    const code = ctx.off.course?.code || ''; const link = `/course/${S(ctx.off._id)}/assess/${S(a._id)}?div=${div}`;
    for (const u of await User.find({ _id: { $in: added.map((e) => e.user) } }).select('name email').lean()) {
      await notifyUser(u, { type: 'evaluation', title: `Evaluator: ${code} ${a.name}`, message: `You are on the evaluation panel of ${code} ${ctx.off.course?.name || ''}, ${a.name}${lettersOf(ctx.off).length > 1 ? `, division ${div}` : ''}. Enter your marks for each student on this page.`, link }).catch(() => {});
    }
  }
  logAction(ctx.off._id, req.user, 'assessment:panel', `${a.name}${lettersOf(ctx.off).length > 1 ? `, division ${div}` : ''}: ${list.map((e) => e.name).join(', ') || 'no panel'}`);
  reply(res, ctx, [{ t: 'ok', m: list.length ? `Panel of ${list.length} evaluator${list.length === 1 ? '' : 's'} saved${lettersOf(ctx.off).length > 1 ? ` for division ${div}` : ''}. Each student's mark is the average of the evaluators' marks.` : 'Panel removed: marks are entered directly again.' }]);
}));

// ================================================================== marks (each division's faculty)

router.get('/assess/:aid/rubric/marks', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await rubricAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.query.div);
  const multi = lettersOf(ctx.off).length > 1;
  const students = await classOf(ctx.off, multi ? div : null);
  const docs = new Map((await Mark.find({ assessment: a._id, student: { $in: students.map((s) => s._id) } }).lean()).map((d) => [S(d.student), d]));
  const { panel, ev, onlyMine } = evaluatorScope(ctx, req.user, a, div, req.query.evaluator);
  const rows = students.map((s) => {
    const d = docs.get(S(s._id));
    const totals = Object.fromEntries(a.items.map((it) => [S(it._id), d?.marks?.[S(it._id)] ?? null]));
    return { student: S(s._id), regNo: s.regNo, name: s.name, scores: (ev ? d?.panel?.[ev.id] : d?.rubric) || {}, totals: onlyMine ? {} : totals,
      // how many of the panel have marked the student (for each task)
      marked: panel.length ? Object.fromEntries(a.items.map((it) => [S(it._id), panel.filter((e) => Object.values(d?.panel?.[e.id]?.[S(it._id)] || {}).some((v) => !blank(v))).length])) : null, final: finalMark(a.rubric, a.items.map((it) => ({ mark: totals[S(it._id)], max: it.maxMarks }))) };
  });
  // class summary of each task's criteria (this division)
  const stats = Object.fromEntries(a.items.map((it) => [S(it._id), criterionStats(rows.map((r) => r.scores), setOf(a.rubric, it), S(it._id), ctx.rules.target_pct)]));
  const finals = rows.map((r) => r.final).filter((v) => v !== null);
  if (onlyMine) for (const row of rows) { row.final = null; row.marked = null; }
  res.json({ div, multi, panel, evaluator: ev?.id || null, onlyMine, myEvaluator: myEntry(a, div, req.user)?.id || null, canMarks: panel.length ? Boolean(ev) && mayMark(ctx, req.user, a, div, ev.id) : canEditDivision(ctx, req.user, div), rows, stats, finalAvg: !onlyMine && finals.length ? xround(finals.reduce((x, y) => x + y, 0) / finals.length, 2) : null });
}));

const marksSchema = z.object({
  div: z.string().default(''), evaluator: z.string().default(''),
  rows: z.array(z.object({
    student: z.string().nullable().default(''), regNo: z.string().default(''), name: z.string().default(''),
    scores: z.record(z.record(z.union([z.string(), z.number(), z.null()]))).default({})
  })).default([])
});

/** Save marks: only the tasks and criteria sent are changed; a new register number adds the student to this division. */
async function saveMarks(ctx, a, div, user, rows, evaluator = '') {
  const panel = panelOf(a, div);
  if (panel.length && !panel.some((e) => e.id === evaluator)) throw httpError(400, `Division ${div} is marked by a panel: choose the evaluator whose marks these are.`);
  if (!panel.length) evaluator = '';
  const base = evaluator ? `panel.${evaluator}` : 'rubric';
  const multi = lettersOf(ctx.off).length > 1;
  const enrolled = new Map((ctx.off.students || []).map((s) => [S(s.student), s]));
  const regs = [...new Set(rows.filter((r) => !r.student && r.regNo.trim()).map((r) => r.regNo.trim().toUpperCase()))];
  const found = new Map((await Student.find({ regNo: { $in: regs } }).lean()).map((s) => [s.regNo, s]));
  const items = new Map(a.items.map((it) => [S(it._id), it]));
  const warnings = []; const ops = []; let added = 0; let moved = 0; const touched = [];
  for (const r of rows) {
    let id = r.student && isId(r.student) ? r.student : '';
    if (!id) {
      const reg = r.regNo.trim().toUpperCase();
      if (!reg) continue;
      let st = found.get(reg);
      if (!st) { st = (await Student.create({ regNo: reg, name: r.name.trim() || reg })).toObject(); found.set(reg, st); }
      id = S(st._id);
    }
    const was = enrolled.get(id);
    if (!was && ctx.role === 'evaluator') { warnings.push(`${r.regNo || 'A student'} is not in the class list; an evaluator cannot add students.`); continue; }
    if (!was) { enrolled.set(id, { student: new mongoose.Types.ObjectId(id), division: div }); added++; }
    else if (was.division !== div) {
      if (multi) { warnings.push(`${r.regNo || 'A student'} is in division ${was.division}; their marks were not changed here.`); continue; }
      was.division = div; moved++;
    }
    const set = {};
    for (const [itemId, given] of Object.entries(r.scores || {})) {
      const it = items.get(itemId);
      if (!it) continue;
      const crit = setOf(a.rubric, it).criteria;
      for (const c of crit) {
        if (!(c.key in given)) continue;
        const sc = scoreTask({ criteria: [c] }, { [c.key]: given[c.key] });
        if (sc.errors.length) warnings.push(`${r.regNo || r.name}, ${it.qno}: ${sc.errors.join(' ')}`);
        set[`${base}.${itemId}.${c.key}`] = sc.scores[c.key];
      }
    }
    if (!Object.keys(set).length) continue;
    ops.push({ updateOne: { filter: { assessment: a._id, student: new mongoose.Types.ObjectId(id) }, update: { $set: { offering: ctx.off._id, ...set } }, upsert: true } });
    touched.push(new mongoose.Types.ObjectId(id));
  }
  if (ops.length) await Mark.bulkWrite(ops, { ordered: false });
  if (added || moved) { ctx.off.students = [...enrolled.values()]; await Offering.updateOne({ _id: ctx.off._id }, { $set: { students: ctx.off.students } }); }
  else ctx.off.students = [...enrolled.values()];
  if (touched.length) await recompute(a, ctx.off, touched);
  const n = await refreshUpload(ctx, a, div, user);
  return { saved: touched.length, added, warnings, n };
}

router.put('/assess/:aid/rubric/marks', validate(marksSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  const a = await rubricAssessment(ctx, req.params.aid);
  if (!mayMark(ctx, req.user, a, div, req.body.evaluator)) throw httpError(403, ctx.role === 'evaluator' ? 'You can enter only your own marks as an evaluator.' : `Only the faculty member of division ${div} enters its marks.`);
  if (ctx.role === 'evaluator') req.body.rows = req.body.rows.filter((x) => x.student);   // evaluators do not add students
  if (!a.items.length) throw httpError(400, 'The coordinator has not set up the experiments of this assessment yet.');
  const r = await saveMarks(ctx, a, div, req.user, req.body.rows, req.body.evaluator);
  const evName = panelOf(a, div).find((e) => e.id === req.body.evaluator)?.name;
  logAction(ctx.off._id, req.user, 'marks:rubric', `${a.name}: ${r.saved} students${lettersOf(ctx.off).length > 1 ? ` (division ${div})` : ''}${evName ? `, evaluator ${evName}` : ''}`);
  const msgs = [{ t: 'ok', m: `Marks saved for ${r.saved} student${r.saved === 1 ? '' : 's'}${r.added ? ` (${r.added} added to the class list)` : ''}.` }];
  if (r.warnings.length) msgs.push({ t: 'error', m: 'Please check:', list: r.warnings.slice(0, 30) });
  reply(res, ctx, msgs);
}));

router.get('/assess/:aid/rubric/template.csv', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await rubricAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.query.div);
  const multi = lettersOf(ctx.off).length > 1;
  const students = await classOf(ctx.off, multi ? div : null);
  const docs = new Map((await Mark.find({ assessment: a._id }).lean()).map((d) => [S(d.student), d]));
  const { ev } = evaluatorScope(ctx, req.user, a, div, req.query.evaluator);
  const from = (d) => (ev ? d?.panel?.[ev.id] : d?.rubric);
  const cols = a.items.flatMap((it) => setOf(a.rubric, it).criteria.map((c) => ({ it, c })));
  const head = ['Register No', 'Student Name', ...cols.map(({ it, c }) => csvHeading(it, c))];
  const body = students.map((s) => csvLine([s.regNo, s.name, ...cols.map(({ it, c }) => from(docs.get(S(s._id)))?.[S(it._id)]?.[c.key] ?? '')])).join('');
  const help = ev ? csvLine([`# Marks given by ${ev.name}. Upload this file on the marks page with ${ev.name} chosen as the evaluator.`]) : '';
  const file = `${ctx.off.course?.code || 'course'}_${a.name}${multi ? `_div${div}` : ''}${ev ? `_${ev.name}` : ''}_rubric_marks.csv`.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.send(`﻿${csvLine(head)}${body}${help}`);
}));

router.post('/assess/:aid/rubric/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  const a = await rubricAssessment(ctx, req.params.aid);
  if (!mayMark(ctx, req.user, a, div, String(req.body.evaluator || ''))) throw httpError(403, ctx.role === 'evaluator' ? 'You can upload only your own marks as an evaluator.' : `Only the faculty member of division ${div} enters its marks.`);
  if (!a.items.length) throw httpError(400, 'The coordinator has not set up the experiments of this assessment yet.');
  const f = req.file;
  if (!f) throw httpError(400, 'Please choose a file.');
  const ext = path.extname(f.originalname || '').toLowerCase();
  if (!['.csv', '.xlsx'].includes(ext)) throw httpError(400, 'Upload the marks as .xlsx or .csv (download the blank sheet to see the columns).');
  let rows;
  try { rows = readSheetRows(f.buffer, f.originalname); } catch (e) { throw httpError(400, `This file could not be read: ${e.message}`); }
  rows = rows.map((r) => (Array.isArray(r?.[1]) ? r[1] : r));          // the reader gives [rowNo, cells]
  const hi = rows.findIndex((r) => r.some((c) => /reg|admission|roll/i.test(String(c ?? ''))));
  if (hi < 0) throw httpError(400, 'No "Register No" column was found. Use the blank sheet downloaded from this page.');
  const header = rows[hi].map((c) => String(c ?? '').replace(/^﻿/, '').trim().replace(/^"(.*)"$/, '$1'));
  const { reg, name } = idColumns(header);
  const map = matchColumns(header, a.items, a.rubric);
  if (!Object.keys(map).length) throw httpError(400, 'None of the columns matches an experiment and criterion, e.g. "E1 Viva voce [2]". Use the blank sheet downloaded from this page.');
  const list = [];
  for (const r of rows.slice(hi + 1)) {
    const regNo = String(r[reg] ?? '').trim();
    if (!regNo) continue;
    const scores = {};
    for (const [col, { itemId, key }] of Object.entries(map)) {
      const v = r[col];
      (scores[itemId] = scores[itemId] || {})[key] = blank(v) || String(v).trim() === '' ? null : String(v).trim();
    }
    list.push({ student: '', regNo, name: name >= 0 ? String(r[name] ?? '').trim() : '', scores });
  }
  // known students go by id, so a name spelled differently in the file does not matter
  const known = new Map((await Student.find({ regNo: { $in: list.map((x) => x.regNo.toUpperCase()) } }).select('regNo').lean()).map((s) => [s.regNo, S(s._id)]));
  for (const x of list) x.student = known.get(x.regNo.toUpperCase()) || '';
  if (ctx.role === 'evaluator') list.splice(0, list.length, ...list.filter((x) => x.student));
  const r = await saveMarks(ctx, a, div, req.user, list, String(req.body.evaluator || ''));
  const unused = header.filter((h, i) => h && i !== reg && i !== name && !map[i]);
  logAction(ctx.off._id, req.user, 'marks:rubric-upload', `${a.name}: ${r.saved} students from ${f.originalname}`);
  const msgs = [{ t: 'ok', m: `Marks read from ${f.originalname}: ${r.saved} student${r.saved === 1 ? '' : 's'}${r.added ? ` (${r.added} added to the class list)` : ''}, ${Object.keys(map).length} criterion columns.` }];
  if (unused.length) msgs.push({ t: 'info', m: `Columns not used: ${unused.slice(0, 12).join(', ')}${unused.length > 12 ? ' …' : ''}` });
  if (r.warnings.length) msgs.push({ t: 'error', m: 'Please check:', list: r.warnings.slice(0, 30) });
  reply(res, ctx, msgs);
}));

// ================================================================== internal (CIA) marks sheet

/** A question paper's mark for one student as a fraction of its maximum (after choices); null when not written. */
function paperFraction(a, div, row) {
  const its = scopeItems(a.items, div); const eng = engineItems(its, a.groups);
  const qmeta = new Map(eng.map((it) => [it.id, { option: it.option_no, group: it.choice_group_id ? `G${it.choice_group_id}` : null }]));
  const groups = {}; for (const it of eng) if (it.choice_group_id) groups[`G${it.choice_group_id}`] = { answer: Math.trunc(toFloat(it.answer_count)) };
  const full = Object.fromEntries(eng.map((it) => [it.id, row?.[it.id] ?? null]));
  if (Object.values(full).every(blank)) return null;
  const clean = Object.keys(groups).length ? applyChoice(full, qmeta, groups) : full;
  const total = Object.values(clean).filter((v) => !blank(v)).reduce((x, v) => x + toFloat(v), 0);
  const max = a.mode === 'division' ? toFloat(a.maxTotals?.[div]) : toFloat(a.maxTotal);
  return max > 0 ? Math.min(1, total / max) : null;
}

/** Does an assessment count for this division yet? (its marks are in) */
const countsFor = (a, div, multi) => (a.kind === 'rubric' ? true : (a.uploads || []).some((u) => !multi || u.division === div));

/**
 * The internal marks sheet of one division (div; null = all): attendance, each internal tool (its assessments taken
 * automatically, averaged or the best, scaled to the tool's marks), grace and the total.
 */
export async function sheet(ctx, div) {
  const { off } = ctx;
  const multi = lettersOf(off).length > 1;
  const students = await classOf(off, multi ? div : null);
  const all = (await Assessment.find({ offering: off._id }).lean()).sort((x, y) => (x.seqNo ?? 0) - (y.seqNo ?? 0));
  const scheme = schemeOf(off, ctx.template, all);
  const out = new Set(scheme.excluded);
  const listOf = (key) => all.filter((a) => a.componentKey === key);
  const byTool = Object.fromEntries(scheme.tools.map((t) => [t.key, listOf(t.key).filter((a) => !out.has(S(a._id)))]));
  const view = (t) => {
    const list = listOf(t.key);
    return { _id: t.key, key: t.key, name: t.label, group: t.group || '', kind: 'tool', outOf: t.marks, method: t.method, methodText: INTERNAL_METHODS[t.method], optional: t.optional, included: t.included,
      assessments: list.map((a) => ({ _id: S(a._id), name: a.name, included: !out.has(S(a._id)), counted: !out.has(S(a._id)) && countsFor(a, div, multi) })) };
  };
  const cols = scheme.tools.map(view);
  const allTools = scheme.allTools.map(view);
  const marks = await Mark.find({ assessment: { $in: all.map((a) => a._id) }, student: { $in: students.map((s) => s._id) } }).lean();
  const at = new Map(marks.map((m) => [`${S(m.assessment)}:${S(m.student)}`, m.marks || {}]));
  const cia = off.cia || {};
  const rows = students.map((s) => {
    const vals = {}; const parts = {};
    for (const t of scheme.tools) {
      const fr = [];
      for (const a of byTool[t.key].filter((x) => countsFor(x, div, multi))) {
        const row = at.get(`${S(a._id)}:${S(s._id)}`);
        let f;
        if (a.kind === 'rubric') {
          const fm = row ? finalMark(a.rubric, a.items.map((it) => ({ mark: row[S(it._id)] ?? null, max: it.maxMarks }))) : null;
          f = fm === null ? null : (toFloat(a.rubric?.outOf) > 0 ? fm / toFloat(a.rubric.outOf) : null);
          if (f === null && !row) continue;                     // no rubric marks yet for this student: not counted
        } else f = paperFraction(a, s.division, row);
        fr.push(f === null ? 0 : f);                            // absent in a counted assessment = 0
        (parts[t.key] = parts[t.key] || []).push({ name: a.name, pct: f === null ? null : xround(f * 100, 1) });
      }
      const k = toolFraction(fr, t.method);
      vals[t.key] = k === null ? null : xround(k * t.marks, 2);
    }
    const attendance = cia.attendance?.[S(s._id)] ?? null; const grace = cia.grace?.[S(s._id)] ?? null;
    const got = [attendance, grace, ...Object.values(vals)].filter((v) => !blank(v)).map(toFloat);
    return { student: S(s._id), regNo: s.regNo, name: s.name, division: s.division, attendance, grace, vals, parts, total: got.length ? xround(got.reduce((x, y) => x + y, 0), 2) : null };
  });
  return { cols, allTools, rows, attendanceMax: scheme.attendanceMax, graceMax: scheme.graceMax, maxTotal: scheme.maxTotal, ciaMarks: scheme.ciaMarks, schemeSaved: scheme.saved, multi, div };
}

router.get('/internal', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.query.div);
  res.json({ ...(await sheet(ctx, div)), canDiv: canEditDivision(ctx, req.user, div), canCourse: ctx.canEdit, canScheme: ctx.canWeights, hasInternalGroup: Boolean(internalGroup(ctx.template)), divisions: lettersOf(ctx.off) });
}));

/** Put the internal scheme's proportions (attendance left out) as the weights of the Internal group of the tools. */
function syncInternalWeights(ctx, scheme) {
  const code = ctx.off.category?.code || '';
  const tree = normalizeTemplate(ctx.template, code);
  const g = internalGroup(tree);
  if (!g) return null;
  return applyInternalWeights(g, scheme) ? tree : null;
}

const schemeSchema = z.object({
  attendanceMax: z.union([z.string(), z.number()]), graceMax: z.union([z.string(), z.number()]).default(0),
  tools: z.record(z.object({ marks: z.union([z.string(), z.number()]).default(0), method: z.enum(['average', 'best']).default('average'), included: z.boolean().default(true) })),
  excluded: z.array(z.string()).default([]),
  syncWeights: z.boolean().default(true)
});

/** The internal scheme: marks of attendance and of each internal tool, and how a tool's assessments combine. */
router.put('/internal/scheme', validate(schemeSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  if (!ctx.canWeights) throw httpError(403, 'Only the course coordinator or the programme coordinator (PC) sets the internal mark scheme.');
  const all = await Assessment.find({ offering: ctx.off._id }).select('componentKey kind outOf name').lean();
  const current = schemeOf(ctx.off, ctx.template, all);
  const errors = [];
  const num = (v, what) => { const n = Number(String(v).trim()); if (String(v).trim() === '' || !Number.isFinite(n) || n < 0) { errors.push(`${what}: give a mark of 0 or more.`); return 0; } return n; };
  const attendanceMax = num(req.body.attendanceMax, 'Attendance');
  const graceMax = num(req.body.graceMax, 'Grace');
  const scheme = {};
  for (const t of current.allTools) {
    const v = req.body.tools[t.key];
    const included = !t.optional || (v ? v.included !== false : t.included);
    scheme[t.key] = { marks: !included ? 0 : v ? num(v.marks, t.label) : t.marks, method: v?.method || t.method, included };
  }
  if (!Object.values(scheme).some((t) => t.included)) errors.push('Choose at least one tool for the internal mark.');
  const ids = new Set(all.map((a) => S(a._id)));
  const excluded = [...new Set(req.body.excluded.filter((x) => ids.has(x)))];
  const total = attendanceMax + Object.values(scheme).reduce((x, t) => x + t.marks, 0);
  const cia = ctx.off.course?.ciaMarks;
  if (cia != null && Math.abs(total - cia) > 1e-6) errors.push(`Attendance and the tools add up to ${xround(total, 2)}, but the course's internal (CIA) marks are ${cia}.`);
  if (errors.length) return res.status(400).json({ error: 'Not saved. Please correct the points below.', errors: [...new Set(errors)] });
  const next = { attendance: {}, grace: {}, ...(ctx.off.cia || {}), attendanceMax, graceMax, scheme, excluded };
  const set = { cia: next };
  ctx.off.cia = next;
  let synced = false;
  if (req.body.syncWeights) {
    const tree = syncInternalWeights(ctx, schemeOf(ctx.off, ctx.template, all));
    if (tree) { set.templateSnapshot = tree; ctx.off.templateSnapshot = tree; synced = true; }
  }
  await Offering.updateOne({ _id: ctx.off._id }, { $set: set });
  logAction(ctx.off._id, req.user, 'internal:scheme', `attendance ${attendanceMax}, ${current.allTools.filter((t) => scheme[t.key].included).map((t) => `${t.label} ${scheme[t.key].marks} (${scheme[t.key].method})`).join(', ')}${excluded.length ? `; ${excluded.length} assessment(s) left out` : ''}${synced ? '; attainment weights updated' : ''}`);
  reply(res, ctx, [{ t: 'ok', m: `Internal mark scheme saved${synced ? ', and the Internal tools\u2019 attainment weights now follow it' : ''}.` }]);
}));

const ciaSchema = z.object({
  div: z.string().default(''),
  attendanceMax: z.union([z.string(), z.number()]).optional(), graceMax: z.union([z.string(), z.number()]).optional(),
  rows: z.array(z.object({ student: z.string(), attendance: z.union([z.string(), z.number(), z.null()]).default(null), grace: z.union([z.string(), z.number(), z.null()]).default(null) })).default([])
});

router.put('/internal', validate(ciaSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  const div = divOf(ctx, req.user, req.body.div);
  const cia = { attendanceMax: 5, graceMax: 0, attendance: {}, grace: {}, ...(ctx.off.cia || {}) };
  const errors = [];
  if (req.body.attendanceMax !== undefined || req.body.graceMax !== undefined) {
    if (!ctx.canWeights) throw httpError(403, 'Only the course coordinator or the PC sets the maximum marks of the internal sheet.');
    const am = toFloat(req.body.attendanceMax ?? cia.attendanceMax); const gm = toFloat(req.body.graceMax ?? cia.graceMax);
    if (am < 0 || gm < 0) errors.push('Maximum marks cannot be negative.');
    cia.attendanceMax = am; cia.graceMax = gm;
  }
  if (req.body.rows.length) {
    if (!canEditDivision(ctx, req.user, div)) throw httpError(403, `Only the faculty member of division ${div} enters its attendance and grace marks.`);
    const mine = new Set((ctx.off.students || []).filter((s) => lettersOf(ctx.off).length === 1 || s.division === div).map((s) => S(s.student)));
    for (const r of req.body.rows) {
      if (!mine.has(r.student)) continue;
      for (const [k, max] of [['attendance', cia.attendanceMax], ['grace', cia.graceMax]]) {
        const v = r[k];
        if (blank(v) || String(v).trim() === '') { delete cia[k][r.student]; continue; }
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > max + 1e-9) { errors.push(`${k === 'attendance' ? 'Attendance' : 'Grace'} mark ${v} is not between 0 and ${max}.`); continue; }
        cia[k][r.student] = n;
      }
    }
  }
  if (errors.length) return res.status(400).json({ error: 'Not saved. Please correct the points below.', errors: [...new Set(errors)] });
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { cia } });
  ctx.off.cia = cia;
  logAction(ctx.off._id, req.user, 'internal:save', req.body.rows.length ? `division ${div}: ${req.body.rows.length} rows` : `attendance max ${cia.attendanceMax}, grace max ${cia.graceMax}`);
  reply(res, ctx, [{ t: 'ok', m: 'Internal marks saved.' }]);
}));

router.get('/internal.csv', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.query.div);
  const s = await sheet(ctx, div);
  const f = (v) => (v === null || v === undefined ? '' : v);
  const head = ['Register No', 'Student Name', ...(s.multi ? ['Division'] : []), `Attendance (${s.attendanceMax})`, ...s.cols.filter((c) => c.outOf).map((c) => `${c.name} (${c.outOf})`), 'Grace', `Total (${s.maxTotal})`];
  const body = s.rows.map((r) => csvLine([r.regNo, r.name, ...(s.multi ? [r.division] : []), f(r.attendance), ...s.cols.filter((c) => c.outOf).map((c) => f(r.vals[c._id])), f(r.grace), f(r.total)])).join('');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${`${ctx.off.course?.code || 'course'}_internal_marks${s.multi ? `_div${div}` : ''}`.replace(/[^\w.-]+/g, '_')}.csv"`);
  res.send(`﻿${csvLine(head)}${body}`);
}));

/** Template for attendance and grace marks: the class list of the division with its current values. */
router.get('/internal/template.csv', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.query.div);
  const s = await sheet(ctx, div);
  const head = ['Register No', 'Student Name', `Attendance (out of ${s.attendanceMax})`, ...(s.graceMax > 0 ? [`Grace (up to ${s.graceMax})`] : [])];
  const body = s.rows.map((r) => csvLine([r.regNo, r.name, r.attendance ?? '', ...(s.graceMax > 0 ? [r.grace ?? ''] : [])])).join('');
  const help = csvLine(['# Fill the attendance mark (not the percentage) of each student and upload this file. Empty cells are not changed; students not in the list are ignored.']);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${`${ctx.off.course?.code || 'course'}_attendance${s.multi ? `_div${div}` : ''}`.replace(/[^\w.-]+/g, '_')}.csv"`);
  res.send(`\uFEFF${csvLine(head)}${body}${help}`);
}));

router.post('/internal/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  const div = divOf(ctx, req.user, req.body.div);
  if (!canEditDivision(ctx, req.user, div)) throw httpError(403, `Only the faculty member of division ${div} enters its attendance and grace marks.`);
  if (!req.file) throw httpError(400, 'Please choose a file.');
  let rows;
  try { rows = readSheetRows(req.file.buffer, req.file.originalname).map((r) => (Array.isArray(r?.[1]) ? r[1] : r)); } catch (e) { throw httpError(400, `This file could not be read: ${e.message}`); }
  const hi = rows.findIndex((r) => r.some((c) => /reg|admission|roll/i.test(String(c ?? ''))));
  if (hi < 0) throw httpError(400, 'No "Register No" column was found. Download the template from this page.');
  const head = rows[hi].map((c) => String(c ?? '').toLowerCase());
  const reg = head.findIndex((h) => /reg|admission|roll/.test(h));
  const att = head.findIndex((h) => h.includes('attendance'));
  const gr = head.findIndex((h) => h.includes('grace'));
  if (att < 0 && gr < 0) throw httpError(400, 'No "Attendance" or "Grace" column was found. Download the template from this page.');
  const cia = { attendanceMax: 5, graceMax: 0, attendance: {}, grace: {}, ...(ctx.off.cia || {}) };
  const multi = lettersOf(ctx.off).length > 1;
  const mine = await classOf(ctx.off, multi ? div : null);
  const byReg = new Map(mine.map((st) => [String(st.regNo).toUpperCase(), S(st._id)]));
  const errors = []; let n = 0; const unknown = [];
  for (const r of rows.slice(hi + 1)) {
    const key = String(r[reg] ?? '').trim().toUpperCase();
    if (!key) continue;
    const sid = byReg.get(key);
    if (!sid) { unknown.push(key); continue; }
    let touched = false;
    for (const [col, k, max] of [[att, 'attendance', cia.attendanceMax], [gr, 'grace', cia.graceMax]]) {
      if (col < 0) continue;
      const v = String(r[col] ?? '').trim();
      if (v === '') continue;
      const x = Number(v);
      if (!Number.isFinite(x) || x < 0 || x > max + 1e-9) { errors.push(`${key}: ${k} ${v} is not between 0 and ${max}.`); continue; }
      cia[k] = { ...cia[k], [sid]: x }; touched = true;
    }
    if (touched) n++;
  }
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { cia } });
  ctx.off.cia = cia;
  logAction(ctx.off._id, req.user, 'internal:upload', `${req.file.originalname}: ${n} students`);
  const msgs = [{ t: 'ok', m: `Attendance / grace read for ${n} student${n === 1 ? '' : 's'}.` }];
  if (unknown.length) msgs.push({ t: 'info', m: `Not in ${multi ? `division ${div}` : 'the class list'}, so skipped: ${unknown.slice(0, 15).join(', ')}${unknown.length > 15 ? ' …' : ''}` });
  if (errors.length) msgs.push({ t: 'error', m: 'Please check:', list: errors.slice(0, 30) });
  reply(res, ctx, msgs);
}));

export { TASK_WORDS };
export default router;
