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
import { Offering, Assessment, Mark, Student } from '../../models/index.js';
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

/** After rubric or marks changes: each task's total again from its criteria; tasks no longer there are dropped. */
async function recompute(a, studentIds = null) {
  const q = { assessment: a._id }; if (studentIds) q.student = { $in: studentIds };
  const docs = await Mark.find(q).lean();
  const ops = [];
  for (const d of docs) {
    const rub = {}; const marks = {};
    for (const it of a.items) {
      const id = S(it._id);
      const r = scoreTask(setOf(a.rubric, it), d.rubric?.[id] || {});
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
  tasks: z.array(z.object({ id: z.string().nullable().default(''), title: z.string().default(''), cos: z.array(z.coerce.number()).default([]), set: z.string().default('') })).default([])
});

router.put('/assess/:aid/rubric', validate(setupSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  lockedCheck(ctx);
  if (!ctx.canEdit) throw httpError(403, 'Only the coordinator sets the experiments and rubrics.');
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
  await recompute(a);                    // totals again from the criteria; removed tasks' marks go
  touchStep(ctx.off, 'assessments', req.user._id);
  await saveChecklist(ctx);
  logAction(ctx.off._id, req.user, 'assessment:rubric', `${a.name}: ${items.length} ${rubric.taskWord.toLowerCase()}(s), ${rubric.sets.length} rubric(s), ${METHODS[rubric.method]}${rubric.method === 'best' ? ` ${rubric.bestN}` : ''}, out of ${rubric.outOf}`);
  reply(res, ctx, [{ t: 'ok', m: `Saved: ${items.length} ${rubric.taskWord.toLowerCase()}${items.length === 1 ? '' : 's'}${removed.length ? `; the marks of ${removed.length} removed one(s) were deleted` : ''}.` }]);
}));

// ================================================================== marks (each division's faculty)

router.get('/assess/:aid/rubric/marks', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await rubricAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.query.div);
  const multi = lettersOf(ctx.off).length > 1;
  const students = await classOf(ctx.off, multi ? div : null);
  const docs = new Map((await Mark.find({ assessment: a._id, student: { $in: students.map((s) => s._id) } }).lean()).map((d) => [S(d.student), d]));
  const rows = students.map((s) => {
    const d = docs.get(S(s._id));
    const totals = Object.fromEntries(a.items.map((it) => [S(it._id), d?.marks?.[S(it._id)] ?? null]));
    return { student: S(s._id), regNo: s.regNo, name: s.name, scores: d?.rubric || {}, totals, final: finalMark(a.rubric, a.items.map((it) => ({ mark: totals[S(it._id)], max: it.maxMarks }))) };
  });
  // class summary of each task's criteria (this division)
  const stats = Object.fromEntries(a.items.map((it) => [S(it._id), criterionStats(rows.map((r) => r.scores), setOf(a.rubric, it), S(it._id), ctx.rules.target_pct)]));
  const finals = rows.map((r) => r.final).filter((v) => v !== null);
  res.json({ div, multi, canMarks: canEditDivision(ctx, req.user, div), rows, stats, finalAvg: finals.length ? xround(finals.reduce((x, y) => x + y, 0) / finals.length, 2) : null });
}));

const marksSchema = z.object({
  div: z.string().default(''),
  rows: z.array(z.object({
    student: z.string().nullable().default(''), regNo: z.string().default(''), name: z.string().default(''),
    scores: z.record(z.record(z.union([z.string(), z.number(), z.null()]))).default({})
  })).default([])
});

/** Save marks: only the tasks and criteria sent are changed; a new register number adds the student to this division. */
async function saveMarks(ctx, a, div, user, rows) {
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
        set[`rubric.${itemId}.${c.key}`] = sc.scores[c.key];
      }
    }
    if (!Object.keys(set).length) continue;
    ops.push({ updateOne: { filter: { assessment: a._id, student: new mongoose.Types.ObjectId(id) }, update: { $set: { offering: ctx.off._id, ...set } }, upsert: true } });
    touched.push(new mongoose.Types.ObjectId(id));
  }
  if (ops.length) await Mark.bulkWrite(ops, { ordered: false });
  if (added || moved) { ctx.off.students = [...enrolled.values()]; await Offering.updateOne({ _id: ctx.off._id }, { $set: { students: ctx.off.students } }); }
  else ctx.off.students = [...enrolled.values()];
  if (touched.length) await recompute(a, touched);
  const n = await refreshUpload(ctx, a, div, user);
  return { saved: touched.length, added, warnings, n };
}

router.put('/assess/:aid/rubric/marks', validate(marksSchema), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  if (!canEditDivision(ctx, req.user, div)) throw httpError(403, `Only the faculty member of division ${div} enters its marks.`);
  const a = await rubricAssessment(ctx, req.params.aid);
  if (!a.items.length) throw httpError(400, 'The coordinator has not set up the experiments of this assessment yet.');
  const r = await saveMarks(ctx, a, div, req.user, req.body.rows);
  logAction(ctx.off._id, req.user, 'marks:rubric', `${a.name}: ${r.saved} students${lettersOf(ctx.off).length > 1 ? ` (division ${div})` : ''}`);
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
  const cols = a.items.flatMap((it) => setOf(a.rubric, it).criteria.map((c) => ({ it, c })));
  const head = ['Register No', 'Student Name', ...cols.map(({ it, c }) => csvHeading(it, c))];
  const body = students.map((s) => csvLine([s.regNo, s.name, ...cols.map(({ it, c }) => docs.get(S(s._id))?.rubric?.[S(it._id)]?.[c.key] ?? '')])).join('');
  const file = `${ctx.off.course?.code || 'course'}_${a.name}${multi ? `_div${div}` : ''}_rubric_marks.csv`.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.send(`﻿${csvLine(head)}${body}`);
}));

router.post('/assess/:aid/rubric/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  if (!canEditDivision(ctx, req.user, div)) throw httpError(403, `Only the faculty member of division ${div} enters its marks.`);
  const a = await rubricAssessment(ctx, req.params.aid);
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
  const r = await saveMarks(ctx, a, div, req.user, list);
  const unused = header.filter((h, i) => h && i !== reg && i !== name && !map[i]);
  logAction(ctx.off._id, req.user, 'marks:rubric-upload', `${a.name}: ${r.saved} students from ${f.originalname}`);
  const msgs = [{ t: 'ok', m: `Marks read from ${f.originalname}: ${r.saved} student${r.saved === 1 ? '' : 's'}${r.added ? ` (${r.added} added to the class list)` : ''}, ${Object.keys(map).length} criterion columns.` }];
  if (unused.length) msgs.push({ t: 'info', m: `Columns not used: ${unused.slice(0, 12).join(', ')}${unused.length > 12 ? ' …' : ''}` });
  if (r.warnings.length) msgs.push({ t: 'error', m: 'Please check:', list: r.warnings.slice(0, 30) });
  reply(res, ctx, msgs);
}));

// ================================================================== internal (CIA) marks sheet

/** A question paper's converted mark for one student: (total after choices) / max total × outOf. */
function paperMark(a, div, row) {
  const its = scopeItems(a.items, div); const eng = engineItems(its, a.groups);
  const qmeta = new Map(eng.map((it) => [it.id, { option: it.option_no, group: it.choice_group_id ? `G${it.choice_group_id}` : null }]));
  const groups = {}; for (const it of eng) if (it.choice_group_id) groups[`G${it.choice_group_id}`] = { answer: Math.trunc(toFloat(it.answer_count)) };
  const full = Object.fromEntries(eng.map((it) => [it.id, row?.[it.id] ?? null]));
  if (Object.values(full).every(blank)) return null;
  const clean = Object.keys(groups).length ? applyChoice(full, qmeta, groups) : full;
  const total = Object.values(clean).filter((v) => !blank(v)).reduce((x, v) => x + toFloat(v), 0);
  const max = a.mode === 'division' ? toFloat(a.maxTotals?.[div]) : toFloat(a.maxTotal);
  return max > 0 ? xround((total / max) * toFloat(a.outOf), 2) : null;
}

export async function sheet(ctx, div) {
  const { off } = ctx;
  const multi = lettersOf(off).length > 1;
  const students = await classOf(off, multi ? div : null);
  const order = itemLeaves(ctx.template).map((l) => l.key);
  const list = (await Assessment.find({ offering: off._id }).lean())
    .sort((x, y) => (order.indexOf(x.componentKey) - order.indexOf(y.componentKey)) || ((x.seqNo ?? 0) - (y.seqNo ?? 0)));
  const cols = list.map((a) => ({ _id: S(a._id), name: a.name, kind: a.kind || 'questions', outOf: a.kind === 'rubric' ? toFloat(a.rubric?.outOf) || null : (a.outOf ?? null), method: a.kind === 'rubric' ? `${METHODS[a.rubric?.method] || ''}${a.rubric?.method === 'best' ? ` (N = ${a.rubric.bestN})` : ''}` : 'Total of the paper, converted' }));
  const marks = await Mark.find({ assessment: { $in: list.map((a) => a._id) }, student: { $in: students.map((s) => s._id) } }).lean();
  const at = new Map(marks.map((m) => [`${S(m.assessment)}:${S(m.student)}`, m.marks || {}]));
  const cia = off.cia || {};
  const attendanceMax = cia.attendanceMax ?? 5; const graceMax = cia.graceMax ?? 0;
  const rows = students.map((s) => {
    const vals = {};
    for (const a of list) {
      const row = at.get(`${S(a._id)}:${S(s._id)}`);
      const col = cols.find((c) => c._id === S(a._id));
      if (!col.outOf) { vals[S(a._id)] = null; continue; }
      vals[S(a._id)] = a.kind === 'rubric'
        ? (row ? finalMark(a.rubric, a.items.map((it) => ({ mark: row[S(it._id)] ?? null, max: it.maxMarks }))) : null)
        : paperMark(a, s.division, row);
    }
    const attendance = cia.attendance?.[S(s._id)] ?? null; const grace = cia.grace?.[S(s._id)] ?? null;
    const parts = [attendance, grace, ...Object.values(vals)].filter((v) => !blank(v)).map(toFloat);
    return { student: S(s._id), regNo: s.regNo, name: s.name, division: s.division, attendance, grace, vals, total: parts.length ? xround(parts.reduce((x, y) => x + y, 0), 2) : null };
  });
  const maxTotal = xround(attendanceMax + cols.reduce((x, c) => x + (c.outOf || 0), 0), 2);
  return { cols, rows, attendanceMax, graceMax, maxTotal, ciaMarks: off.course?.ciaMarks ?? null, multi, div };
}

router.get('/internal', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.query.div);
  res.json({ ...(await sheet(ctx, div)), canDiv: canEditDivision(ctx, req.user, div), canCourse: ctx.canEdit, divisions: lettersOf(ctx.off) });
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
    if (!ctx.canEdit) throw httpError(403, 'Only the coordinator sets the maximum marks of the internal sheet.');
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
