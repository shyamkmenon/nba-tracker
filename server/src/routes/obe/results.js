// Course file, results and attainment part (mounted at /api/obe/offerings/:oid):
//   university result and exit survey (course/results.php), attainment runs and the attainment report
//   (attainment.php), and gap analysis (gaps.php). Calculation rules are in services/obe/attainmentBuild.js.
import { logoHtml } from '../../services/branding.js';
import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Offering, Assessment, Mark, Student, UploadPreview, UniversityResult, SurveyResponse, AttainmentRun, ImprovementAction, Department, User } from '../../models/index.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { load, logAction, refresh, lettersOf, myDivisionsOf, canEditDivision, saveChecklist, progressOf, nextOf, reply } from './course.js';
import { setActivity, touchStep, statusOf, resultInputs } from '../../services/obe/checklist.js';
import { templateLeaves } from '../../services/obe/toolTree.js';
import { readSheetRows } from '../../services/obe/sheetFiles.js';
import { normGrade, VALID_GRADES, inspectResultSheet, resultRows, universitySummary, surveySummary, parseRating, inspectSurveySheet } from '../../services/obe/results.js';
import { summaryOf, toolShortfalls, scopeItems, csvLine } from '../../services/obe/assessments.js';
import { buildAttainment, attainmentTables, divisionComparison } from '../../services/obe/attainmentBuild.js';
import { currentDivision } from '../../services/obe/documents.js';
import { tableWord, reportDocument, esc } from '../../services/obe/courseFile.js';
import { wordCount } from '../../services/obe/mapping.js';
import { letterSort } from '../../services/obe/offerings.js';
import { isNumeric, toFloat, num } from '../../services/obe/php.js';
import { item as itemResult } from '../../services/obe/attainment.js';
import { byRoll } from '../../services/obe/roster.js';

const router = Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);
const GRADES = ['', 'O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F', 'FE', 'AB'];

const divOf = (ctx, user, wanted) => currentDivision(lettersOf(ctx.off), myDivisionsOf(ctx, user), wanted, null);
const isNum = (v) => isNumeric(v);
const uniKindOf = (inputs) => ('university_grade' in inputs ? 'grade' : ('university_mark' in inputs ? 'mark' : null));
/** Rating survey tools of the template, in order: [{ key, label }] (survey_tools). */
export const surveyTools = (template) => templateLeaves(template).filter((l) => (l.input ?? '') === 'survey').map((l) => ({ key: l.key, label: l.label }));

/** Student ids of one division (null: all). */
const studentsOf = (off, div) => new Set((off.students || []).filter((s) => div === null || s.division === div).map((s) => S(s.student)));

/** Class list: { REGNO: { _id, regNo, name, division } } (class_list). */
export async function classList(off, div = null) {
  const enrol = (off.students || []).filter((s) => div === null || s.division === div);
  const st = await Student.find({ _id: { $in: enrol.map((s) => s.student) } }).select('regNo name rollNo').lean();
  const divOfS = Object.fromEntries(enrol.map((s) => [S(s.student), s.division]));
  return Object.fromEntries(st.sort(byRoll).map((s) => [s.regNo.toUpperCase(), { _id: S(s._id), regNo: s.regNo, name: s.name, division: divOfS[S(s._id)] }]));
}

/** student_id(): find or add the student by register number and put them in the division. */
async function enrol(off, reg, name, div) {
  const regNo = String(reg).trim().toUpperCase();
  let st = await Student.findOne({ regNo });
  if (st) { if (name !== '' && st.name !== name) { st.name = name; await st.save(); } }
  else st = await Student.create({ regNo, name: name !== '' ? name : regNo });
  const e = (off.students || []).find((s) => S(s.student) === S(st._id));
  if (e) e.division = div; else (off.students = off.students || []).push({ student: st._id, division: div });
  return st._id;
}

export async function uniSummaryOf(off, kind, rules, div) {
  const keep = div === null ? null : studentsOf(off, div);
  const rows = (await UniversityResult.find({ offering: off._id }).lean()).filter((r) => keep === null || keep.has(S(r.student)));
  return universitySummary(rows.map((r) => ({ grade: r.grade, mark: r.mark, max_mark: r.maxMark })), kind, rules);
}

export async function surveySummaryOf(off, cos, tool, rules, div) {
  const q = { offering: off._id, toolKey: tool };
  if (div !== null) q.division = div;
  const resp = await SurveyResponse.find(q).lean();
  const out = {};
  for (const c of cos) {
    const ratings = [];
    for (const r of resp) { const v = r.ratings?.[c.co_no] ?? r.ratings?.[String(c.co_no)]; if (v !== undefined && v !== null) ratings.push(v); }
    out[c.co_no] = surveySummary(ratings, rules);
  }
  return out;
}

async function stash(req, ctx, kind, meta = {}) {
  const f = req.file;
  if (!f) throw httpError(400, 'Please choose a file.');
  const ext = path.extname(f.originalname || '').toLowerCase().replace('.', '');
  if (!['csv', 'xlsx'].includes(ext)) throw httpError(400, 'Upload an .xlsx or .csv file.');
  if (f.size > 5 * 1024 * 1024) throw httpError(400, 'The file is larger than 5 MB.');
  let rows;
  try { rows = readSheetRows(f.buffer, f.originalname); } catch (e) { throw httpError(400, `This file could not be read: ${e.message}`); }
  const token = crypto.randomBytes(12).toString('hex');
  const name = path.basename(f.originalname);
  await UploadPreview.create({ token, assessment: ctx.off._id, user: req.user._id, name, data: f.buffer, kind, meta });
  return { token, name, rows };
}
async function stashed(ctx, kind, token) {
  const pv = await UploadPreview.findOne({ token: String(token).replace(/[^a-f0-9]/g, ''), assessment: ctx.off._id, kind });
  if (!pv) throw httpError(400, 'The uploaded file has expired. Please upload it again.');
  return { pv, rows: readSheetRows(pv.data, pv.name) };
}
function mustDiv(ctx, user, div) {
  if (!canEditDivision(ctx, user, div)) throw httpError(403, `Only the faculty of division ${div} can change its results.`);
}

// ================================================================== university result and exit survey

router.get('/results', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off, rules } = ctx;
  const inputs = resultInputs(ctx.template);
  const uniKind = uniKindOf(inputs);
  const tools = surveyTools(ctx.template);
  const div = divOf(ctx, req.user, req.query.div);
  const multi = lettersOf(off).length > 1;
  const row = (akey) => off.divisionChecklist.find((r) => r.akey === akey && r.division === div) || {};
  const cls = Object.values(await classList(off, div));
  const have = Object.fromEntries((await UniversityResult.find({ offering: off._id, student: { $in: cls.map((s) => s._id) } }).lean()).map((r) => [S(r.student), { grade: r.grade, mark: r.mark, maxMark: r.maxMark }]));
  const uni = uniKind ? await uniSummaryOf(off, uniKind, rules, div) : null;
  const surveys = [];
  for (const t of tools) surveys.push({ ...t, summary: ctx.cos.length ? await surveySummaryOf(off, ctx.cos, t.key, rules, div) : {} });
  res.json({
    uniKind, tools: surveys, cos: ctx.cos.map((c) => c.co_no), div, multi, canDiv: canEditDivision(ctx, req.user, div), category: off.category?.name || '',
    statusU: row('university').status || 'not_started', remarksU: row('university').remarks || null,
    statusS: row('exit_survey').status || 'not_started', remarksS: row('exit_survey').remarks || null,
    uni, classList: cls, have, grades: GRADES,
    rules: { target_pct: rules.target_pct, survey_min: rules.survey_min, grade_marks: rules.grade_marks, grade_other: rules.grade_other }
  });
}));

/** University result or exit survey file with the class list already in it (Register No, Name): only the results to fill in. */
router.get('/results/template.csv', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const kind = ['grade', 'mark', 'survey'].includes(req.query.kind) ? req.query.kind : 'grade';
  const div = typeof req.query.div === 'string' && lettersOf(ctx.off).includes(req.query.div) ? req.query.div : null;
  const list = Object.values(await classList(ctx.off, div));
  const cos = ctx.cos.map((c) => c.co_no).sort((a, b) => a - b);
  const short = (t) => { const w = String(t || '').trim().split(/\s+/); return w.length > 12 ? `${w.slice(0, 12).join(' ')} …` : w.join(' '); };
  const head = kind === 'survey'
    ? ['Timestamp', 'Register No', 'Student Name', ...cos.map((n) => `CO${n}: ${short(ctx.cos.find((c) => c.co_no === n)?.statement) || `How well can you … (CO${n})`}`)]
    : ['Register No', 'Student Name', kind === 'mark' ? 'Mark' : 'Grade'];
  const body = list.map((s) => csvLine(kind === 'survey' ? ['', s.regNo, s.name, ...cos.map(() => '')] : [s.regNo, s.name, ''])).join('');
  const help = kind === 'survey' ? '# Fill a rating 1-5 (or Strongly disagree … Strongly agree) for each CO; leave a student\'s row empty if they did not answer.'
    : kind === 'mark' ? '# Fill the end-semester (external) mark; AB for absent. Empty rows are skipped.'
      : '# Fill the grade: O, A+, A, B+, B, C, P, F, FE or Ab. Empty rows are skipped.';
  const note = list.length ? '' : csvLine(['# The class list of this course is empty: ask the PC or HoD to upload the students list, or type the register numbers.']);
  const name = `${ctx.off.course?.code || 'course'}_${kind === 'survey' ? 'exit_survey' : `university_${kind}s`}${div ? `_div${div}` : ''}`.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
  res.send(`\uFEFF${csvLine(head)}${body}${csvLine([help])}${note}`);
}));

router.post('/results/uni/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const kind = uniKindOf(resultInputs(ctx.template));
  if (!kind) throw httpError(400, 'This course does not use a university result.');
  const { token, name, rows } = await stash(req, ctx, 'uni');
  const ins = inspectResultSheet(rows, kind, ctx.off.course?.code || '');
  let nameCol = null;
  ins.headers.forEach((h, i) => { if (nameCol === null && i !== ins.id_col && i !== ins.val_col && String(h ?? '').toLowerCase().includes('name')) nameCol = i; });
  res.json({ ok: true, preview: await uniPreview(ctx, rows, ins, nameCol, div, token, name, kind) });
}));

async function uniPreview(ctx, rows, ins, nameCol, div, token, name, kind) {
  const list = resultRows(rows, ins.header_row, ins.id_col, ins.val_col, nameCol);
  const cls = await classList(ctx.off, div); const all = await classList(ctx.off);
  const match = list.filter((r) => cls[r.id]).length;
  const elsewhere = list.filter((r) => all[r.id] && all[r.id].division !== div).length;
  return {
    token, name, kind, div, headerRow: ins.header_row, why: ins.why || 'position', max: ins.max ?? null,
    headers: ins.headers.map((h, i) => (String(h ?? '') === '' ? `(column ${i + 1})` : String(h).slice(0, 50))),
    idCol: ins.id_col, valCol: ins.val_col, nameCol,
    total: list.length, match, elsewhere, classCount: Object.keys(cls).length,
    first: list.slice(0, 8).map((r) => ({ ...r, where: cls[r.id] ? 'yes' : (all[r.id] ? `division ${all[r.id].division}` : 'new') }))
  };
}

router.post('/results/uni/confirm', validate(z.object({
  token: z.string(), div: z.string().default(''), headerRow: z.coerce.number().int(), idCol: z.coerce.number().int(), valCol: z.coerce.number().int(),
  nameCol: z.union([z.coerce.number().int(), z.null(), z.literal('')]).default(null), maxMark: z.union([z.string(), z.number()]).default('')
})), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const kind = uniKindOf(resultInputs(ctx.template));
  if (!kind) throw httpError(400, 'This course does not use a university result.');
  const { pv, rows } = await stashed(ctx, 'uni', req.body.token);
  const max = toFloat(req.body.maxMark);
  if (kind === 'mark' && max <= 0) throw httpError(400, 'Enter the maximum mark of the end-semester exam.');
  const nameCol = req.body.nameCol === '' || req.body.nameCol === null ? null : req.body.nameCol;
  const list = resultRows(rows, req.body.headerRow, req.body.idCol, req.body.valCol, nameCol);
  const all = await classList(off);
  const mine = [...studentsOf(off, div)];
  if (mine.length) await UniversityResult.deleteMany({ offering: off._id, student: { $in: mine } });
  let saved = 0; let elsewhere = 0; const skipped = []; const ops = [];
  for (const r of list) {
    if (all[r.id] && all[r.id].division !== div) { elsewhere++; continue; }   // another division's student
    let grade = null; let mark = null;
    if (kind === 'grade') {
      grade = normGrade(r.value);
      if (!VALID_GRADES.includes(grade)) { skipped.push(`${r.id} ("${r.value}")`); continue; }
    } else if (isNum(r.value)) mark = toFloat(r.value);
    else if (normGrade(r.value) === 'AB') grade = 'AB';
    else { skipped.push(`${r.id} ("${r.value}")`); continue; }
    const sid = await enrol(off, r.id, r.name, div);
    ops.push({ updateOne: { filter: { offering: off._id, student: sid }, update: { $set: { grade, mark, maxMark: kind === 'mark' ? max : null } }, upsert: true } });
    saved++;
  }
  if (ops.length) await UniversityResult.bulkWrite(ops, { ordered: false });
  await Offering.updateOne({ _id: off._id }, { $set: { students: off.students } });
  await UploadPreview.deleteOne({ _id: pv._id });
  touchStep(off, 'university', req.user._id, div);
  await saveChecklist(ctx);
  const multi = lettersOf(off).length > 1;
  logAction(off._id, req.user, 'university:upload', `${saved} results${multi ? ` (division ${div})` : ''}`);
  const m = `University result saved for ${saved} students${multi ? ` of division ${div}` : ''}.${elsewhere ? ` ${elsewhere} student(s) of other divisions in the file were left out.` : ''}${skipped.length ? ` Skipped ${skipped.length} row(s) with no valid ${kind}: ${skipped.slice(0, 8).join(', ')}${skipped.length > 8 ? ' …' : ''}` : ''}`;
  reply(res, ctx, [{ t: saved ? 'ok' : 'error', m }]);
}));

router.put('/results/uni/manual', validate(z.object({ div: z.string().default(''), maxMark: z.union([z.string(), z.number()]).default(''), values: z.record(z.string()).default({}) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const kind = uniKindOf(resultInputs(ctx.template));
  if (!kind) throw httpError(400, 'This course does not use a university result.');
  const max = toFloat(req.body.maxMark);
  if (kind === 'mark' && max <= 0) throw httpError(400, 'Enter the maximum mark of the end-semester exam.');
  const mine = studentsOf(off, div);
  let n = 0; const ops = [];
  for (const [sid, raw] of Object.entries(req.body.values)) {
    if (!mine.has(sid)) continue;
    const v = String(raw).trim();
    if (v === '') { ops.push({ deleteOne: { filter: { offering: off._id, student: sid } } }); continue; }
    let row;
    if (kind === 'grade') { const g = normGrade(v); if (!VALID_GRADES.includes(g)) continue; row = { grade: g, mark: null, maxMark: null }; }
    else if (normGrade(v) === 'AB') row = { grade: 'AB', mark: null, maxMark: max };
    else if (isNum(v)) row = { grade: null, mark: toFloat(v), maxMark: max };
    else continue;
    ops.push({ updateOne: { filter: { offering: off._id, student: sid }, update: { $set: row }, upsert: true } });
    n++;
  }
  if (ops.length) await UniversityResult.bulkWrite(ops, { ordered: false });
  touchStep(off, 'university', req.user._id, div);
  await saveChecklist(ctx);
  logAction(off._id, req.user, 'university:manual', `${n} results`);
  reply(res, ctx, [{ t: 'ok', m: `University result saved for ${n} students.` }]);
}));

router.post('/results/survey/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const tools = surveyTools(ctx.template);
  if (!tools.length) throw httpError(400, 'This course does not use a survey.');
  const tool = tools.some((t) => t.key === req.body.tool) ? req.body.tool : tools[0].key;
  const { token, name, rows } = await stash(req, ctx, 'survey', { tool });
  const [hr, map] = inspectSurveySheet(rows, ctx.cos.length);
  const after = rows.filter(([ri]) => ri > hr);
  const header = rows.find(([ri]) => ri === hr)?.[1] || [];
  const examples = header.map((_, i) => {
    const ex = [];
    for (const [, r] of after) { if (String(r[i] ?? '').trim() !== '') ex.push(String(r[i])); if (ex.length >= 3) break; }
    return ex;
  });
  const resp = after.filter(([, r]) => r.some((x) => String(x ?? '').trim() !== '')).length;
  res.json({ ok: true, preview: { token, name, tool, div, headerRow: hr, headers: header.map((h) => String(h ?? '').slice(0, 90)), examples, map, resp } });
}));

router.post('/results/survey/confirm', validate(z.object({ token: z.string(), div: z.string().default(''), headerRow: z.coerce.number().int(), map: z.record(z.union([z.string(), z.number()])).default({}) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const { pv, rows } = await stashed(ctx, 'survey', req.body.token);
  const coNos = new Set(ctx.cos.map((c) => c.co_no));
  const map = {};
  for (const [col, co] of Object.entries(req.body.map)) { const n = parseInt(co, 10); if (n >= 1 && coNos.has(n)) map[col] = n; }
  if (!Object.keys(map).length) throw httpError(400, 'Choose which column belongs to which CO.');
  const tool = pv.meta?.tool || 'survey';
  await SurveyResponse.deleteMany({ offering: off._id, division: div, toolKey: tool });
  let people = 0; let answers = 0; const docs = [];
  for (const [ri, r] of rows) {
    if (ri <= req.body.headerRow) continue;
    const ratings = {};
    for (const [col, co] of Object.entries(map)) {
      const rt = parseRating(String(r[col] ?? ''));
      if (rt === null) continue;
      ratings[co] = rt; answers++;
    }
    if (Object.keys(ratings).length) { people++; docs.push({ offering: off._id, division: div, toolKey: tool, respondent: `R${ri + 1}`, ratings }); }
  }
  if (docs.length) await SurveyResponse.insertMany(docs);
  await UploadPreview.deleteOne({ _id: pv._id });
  touchStep(off, 'exit_survey', req.user._id, div);
  await saveChecklist(ctx);
  const label = surveyTools(ctx.template).find((t) => t.key === tool)?.label || 'Survey';
  logAction(off._id, req.user, 'survey:upload', `${tool}: ${people} respondents (division ${div})`);
  reply(res, ctx, [{ t: people ? 'ok' : 'error', m: `${label} saved: ${people} students, ${answers} ratings.` }]);
}));

/** Survey taken on paper: how many students gave each rating, per CO. */
router.put('/results/survey/counts', validate(z.object({ div: z.string().default(''), tool: z.string().default('survey'), counts: z.record(z.record(z.union([z.string(), z.number()]))).default({}) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const tools = surveyTools(ctx.template);
  const tool = tools.some((t) => t.key === req.body.tool) ? req.body.tool : tools[0]?.key;
  if (!tool) throw httpError(400, 'This course does not use a survey.');
  const coNos = new Set(ctx.cos.map((c) => c.co_no));
  await SurveyResponse.deleteMany({ offering: off._id, division: div, toolKey: tool });
  let total = 0; const docs = [];
  for (const [co, counts] of Object.entries(req.body.counts)) {
    if (!coNos.has(parseInt(co, 10))) continue;
    for (const [rating, n0] of Object.entries(counts)) {
      const rt = parseInt(rating, 10); const n = Math.max(0, Math.min(2000, parseInt(n0, 10) || 0));
      if (rt < 1 || rt > 5) continue;
      for (let i = 0; i < n; i++) docs.push({ offering: off._id, division: div, toolKey: tool, respondent: 'count', ratings: { [parseInt(co, 10)]: rt } });
      total += n;
    }
  }
  if (docs.length) await SurveyResponse.insertMany(docs);
  touchStep(off, 'exit_survey', req.user._id, div);
  await saveChecklist(ctx);
  logAction(off._id, req.user, 'survey:counts', `${tool}: ${total} ratings`);
  reply(res, ctx, [{ t: 'ok', m: `${tools.find((t) => t.key === tool).label} saved (${total} ratings).` }]);
}));

router.post('/results/complete', validate(z.object({ div: z.string().default(''), what: z.enum(['university', 'exit_survey']) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off, rules } = ctx;
  const div = divOf(ctx, req.user, req.body.div); mustDiv(ctx, req.user, div);
  const kind = uniKindOf(resultInputs(ctx.template));
  const tools = surveyTools(ctx.template);
  const done = (k) => ['submitted', 'approved'].includes(statusOf(off, k, div));
  if (req.body.what === 'university' && kind) {
    if (!(await uniSummaryOf(off, kind, rules, div)).students) return reply(res, ctx, [{ t: 'error', m: 'Enter the university result first.' }]);
    setActivity(off, 'university', 'submitted', null, req.user._id, div);
    await saveChecklist(ctx);
    return reply(res, ctx, [{ t: 'ok', m: 'University result completed.' }], !tools.length || done('exit_survey') ? nextOf(ctx, 'results') : null);
  }
  if (req.body.what === 'exit_survey' && tools.length) {
    const missing = [];
    for (const t of tools) {
      const s = await surveySummaryOf(off, ctx.cos, t.key, rules, div);
      for (const c of ctx.cos) if (!s[c.co_no]?.responses) missing.push(`${tools.length > 1 ? `${t.label} ` : ''}CO${c.co_no}`);
    }
    if (missing.length) return reply(res, ctx, [{ t: 'error', m: `No survey ratings yet for ${missing.join(', ')}.` }]);
    setActivity(off, 'exit_survey', 'submitted', null, req.user._id, div);
    await saveChecklist(ctx);
    return reply(res, ctx, [{ t: 'ok', m: `${tools.length > 1 ? 'Surveys' : 'Exit survey'} completed.` }], !kind || done('university') ? nextOf(ctx, 'results') : null);
  }
  reply(res, ctx, []);
}));

// ================================================================== attainment

/** Gathers every input for build_attainment, for one division (div) or all students (null). */
async function gather(ctx, div) {
  const { off, rules } = ctx;
  const letters = lettersOf(off); const multi = letters.length > 1;
  const sDiv = multi ? div : null;                                   // with one division, its students are all the students
  const coNo = ctx.cos.map((c) => c.co_no);
  const all = await Assessment.find({ offering: off._id }).sort({ seqNo: 1, _id: 1 }).lean();
  const byKey = {}; const shown = [];
  for (const a of all) {
    if (!['marks_loaded', 'verified'].includes(a.status)) continue;
    if (sDiv !== null && !(a.uploads || []).some((u) => u.division === sDiv)) continue;
    (byKey[a.componentKey] = byKey[a.componentKey] || []).push({ id: S(a._id), name: a.name, weight: a.weight ?? null });
    shown.push(a);
  }
  const keep = sDiv === null ? null : studentsOf(off, sDiv);
  const marks = await Mark.find({ assessment: { $in: shown.map((a) => a._id) } }).lean();
  const assessmentCo = {};
  for (const a of shown) {
    const rows = marks.filter((m) => S(m.assessment) === S(a._id) && (keep === null || keep.has(S(m.student)))).map((m) => m.marks || {});
    // one division answers the common paper plus its own questions; all divisions together answer every question
    const items = sDiv === null ? (a.items || []) : scopeItems(a.items, sDiv);
    assessmentCo[S(a._id)] = summaryOf(items, a.groups || [], rows, coNo.length ? Math.max(...coNo) : 0, rules).co;
  }
  const inputs = resultInputs(ctx.template);
  const university = {};
  for (const [inp, kind] of [['university_grade', 'grade'], ['university_mark', 'mark']]) if (inputs[inp]) university[kind] = await uniSummaryOf(off, kind, rules, sDiv);
  const tools = surveyTools(ctx.template);
  const surveys = {};
  for (const t of tools) surveys[t.key] = ctx.cos.length ? await surveySummaryOf(off, ctx.cos, t.key, rules, sDiv) : {};
  // attendance: each student's attendance mark (internal marks sheet) against the course's cut-off
  let attendance = null;
  if (inputs.attendance) {
    const cia = off.cia || {}; const max = toFloat(cia.attendanceMax ?? 5);
    const ids = [...studentsOf(off, sDiv)];
    const r = max > 0 ? itemResult(ids.map((id) => cia.attendance?.[id] ?? null), max, rules) : { attempted: 0 };
    attendance = { ...r, max, cutoff: rules.target_pct };
  }
  const coNoOf = Object.fromEntries(ctx.cos.map((c) => [c.id, c.co_no]));
  const mapValue = {};
  for (const c of ctx.cells) { const k = coNoOf[c.coId]; if (k === undefined) continue; (mapValue[k] = mapValue[k] || {})[c.outcomeId] = c.value ?? null; }
  return buildAttainment({
    cos: ctx.cos, template: ctx.template, byKey, assessmentCo, resultInputs: inputs, university, surveyTools: tools, surveys, attendance,
    shortfalls: toolShortfalls(ctx.template, all, letters, sDiv), outcomes: ctx.tree.map((o) => ({ id: o.id, code: o.code })), mapValue,
    mappingEmpty: ctx.cells.length === 0, rules, at: new Date().toISOString(), division: div, divisions: letters
  });
}

/** What the page shows: one division ('A') or all divisions together ('all'). */
function scopeOf(ctx, user, wanted) {
  const letters = lettersOf(ctx.off); const multi = letters.length > 1;
  const w = String(wanted ?? '').toUpperCase();
  let scope;
  if (w === 'ALL' || !multi) scope = 'all';
  else if (w !== '' && letters.includes(w)) scope = w;
  else scope = ctx.role !== 'member' ? 'all' : divOf(ctx, user, null);
  const div = scope === 'all' ? null : scope;
  return { scope, div, multi, letters, canEdit: div === null ? ctx.canEdit : canEditDivision(ctx, user, div) };
}
const divisionsNotFinal = (off) => lettersOf(off).filter((d) => !['submitted', 'approved'].includes(statusOf(off, 'division_attainment', d)));

const runView = (r, names) => ({ _id: r._id, runNo: r.runNo, runAt: r.runAt, isFinal: r.isFinal, by: names[S(r.runBy)] || '' });

export async function finalRuns(off) {
  const out = {};
  for (const d of lettersOf(off)) out[d] = (await AttainmentRun.findOne({ offering: off._id, division: d, isFinal: true }).lean())?.detail || null;
  return out;
}

router.get('/attainment', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const sc = scopeOf(ctx, req.user, req.query.scope);
  const runs = await AttainmentRun.find({ offering: off._id, division: sc.div }).sort({ runNo: -1 }).select('-detail -template -rules').lean();
  const names = Object.fromEntries((await User.find({ _id: { $in: runs.map((r) => r.runBy) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  let pickId = isId(req.query.run) && runs.some((r) => S(r._id) === req.query.run) ? req.query.run : null;
  pickId = pickId || S(runs.find((r) => r.isFinal)?._id || runs[0]?._id || '') || null;
  const run = pickId ? await AttainmentRun.findById(pickId).lean() : null;
  if (ctx.cos.length) await refresh(ctx);
  const live = ctx.cos.length ? await gather(ctx, sc.div) : null;
  const facultyOf = Object.fromEntries(off.divisions.map((d) => [d.letter, d.faculty?.name || '']));
  let comparison = null;
  if (run && sc.div === null && sc.multi) comparison = divisionComparison(await finalRuns(off), run.detail);
  res.json({
    scope: sc.scope, multi: sc.multi, canEdit: sc.canEdit, isCoordinator: ctx.role === 'admin' || ctx.role === 'coordinator',
    divisions: sc.letters.map((l) => ({ letter: l, faculty: facultyOf[l], status: statusOf(off, 'division_attainment', l) })),
    status: sc.div === null ? statusOf(off, 'attainment') : statusOf(off, 'division_attainment', sc.div),
    waiting: sc.div === null && sc.multi ? divisionsNotFinal(off) : [],
    live: live ? { warnings: live.warnings, notes: live.notes } : null, hasCos: ctx.cos.length > 0,
    runs: runs.map((r) => runView(r, names)),
    run: run ? { ...runView(run, names), warnings: run.detail.warnings, notes: run.detail.notes, gaps: run.detail.gaps, tables: attainmentTables(run.detail) } : null,
    comparison, next: nextOf(ctx, 'attainment')
  });
}));

router.post('/attainment/calculate', validate(z.object({ scope: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const sc = scopeOf(ctx, req.user, req.body.scope);
  if (!sc.canEdit) throw httpError(403, sc.div === null ? 'Only the coordinator can calculate the combined attainment of all divisions.' : `Only the faculty of division ${sc.div} can calculate its attainment.`);
  if (!ctx.cos.length) throw httpError(400, 'Enter the COs first.');
  await refresh(ctx);
  const R = await gather(ctx, sc.div);
  if (!off.templateSnapshot) { await Offering.updateOne({ _id: off._id }, { $set: { templateSnapshot: ctx.template } }); off.templateSnapshot = ctx.template; }
  const last = await AttainmentRun.findOne({ offering: off._id }).sort({ runNo: -1 }).select('runNo').lean();
  const run = await AttainmentRun.create({
    offering: off._id, runNo: (last?.runNo || 0) + 1, division: sc.div, runBy: req.user._id, runAt: new Date(), rules: R.rules, template: R.template, detail: R, isFinal: false,
    co: Object.values(R.co).map((c) => ({ coNo: c.co_no, direct: c.direct, indirect: c.indirect, final: c.final })),
    outcomes: R.codes.filter((code) => !(R.po.target[code] === null && R.po.attainment[code] === null)).map((code) => ({ outcomeId: R.outcome_ids[code], code, target: R.po.target[code], attained: R.po.attainment[code] }))
  });
  logAction(off._id, req.user, 'attainment:run', `run ${run.runNo}${sc.div !== null ? ` (division ${sc.div})` : ''}`);
  const hasFinal = await AttainmentRun.exists({ offering: off._id, division: sc.div, isFinal: true });
  if (!hasFinal) {                    // an extra run for comparison does not reopen a finished step
    if (sc.div !== null) touchStep(off, 'division_attainment', req.user._id, sc.div);
    else { touchStep(off, 'attainment', req.user._id); if (!sc.multi) touchStep(off, 'division_attainment', req.user._id, sc.letters[0]); }
    await saveChecklist(ctx);
  }
  res.json({ ok: true, run: run._id, messages: [{ t: 'ok', m: `Attainment calculated and saved as run #${run.runNo}. Check the tables, then mark it as final.` }], progress: progressOf(ctx) });
}));

router.post('/attainment/final', validate(z.object({ scope: z.string().default(''), run: z.string() })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const sc = scopeOf(ctx, req.user, req.body.scope);
  if (!sc.canEdit) throw httpError(403, sc.div === null ? 'Only the coordinator can calculate the combined attainment of all divisions.' : `Only the faculty of division ${sc.div} can calculate its attainment.`);
  if (!isId(req.body.run)) throw httpError(404, 'Run not found.');
  const run = await AttainmentRun.findOne({ _id: req.body.run, offering: off._id, division: sc.div }).select('runNo').lean();
  if (!run) throw httpError(404, 'Run not found.');
  const all = await Assessment.find({ offering: off._id }).select('componentKey items uploads').lean();
  const short = toolShortfalls(ctx.template, all, sc.letters, sc.multi ? sc.div : null);
  const waiting = sc.div === null && sc.multi ? divisionsNotFinal(off) : [];
  if (short.length) throw httpError(400, `This run cannot be final yet. ${short.join(' ')}`);
  if (waiting.length) throw httpError(400, `The combined attainment can be final only after every division has marked its own attainment as final. Waiting for division ${waiting.join(', ')}.`);
  await AttainmentRun.updateMany({ offering: off._id, division: sc.div }, { $set: { isFinal: false } });
  await AttainmentRun.updateOne({ _id: run._id }, { $set: { isFinal: true } });
  logAction(off._id, req.user, 'attainment:final', `run ${run.runNo}${sc.div !== null ? ` (division ${sc.div})` : ''}`);
  if (sc.div !== null) {
    setActivity(off, 'division_attainment', 'submitted', null, req.user._id, sc.div);
    await saveChecklist(ctx);
    return reply(res, ctx, [{ t: 'ok', m: `Run ${run.runNo} is now the final attainment of division ${sc.div}.${divisionsNotFinal(off).length ? '' : ' Every division is done; the coordinator can now combine them.'}` }]);
  }
  setActivity(off, 'attainment', 'submitted', null, req.user._id);
  if (!sc.multi) setActivity(off, 'division_attainment', 'submitted', null, req.user._id, sc.letters[0]);
  if (statusOf(off, 'improvement') === 'not_started') touchStep(off, 'improvement', req.user._id);
  await saveChecklist(ctx);
  reply(res, ctx, [{ t: 'ok', m: `Run ${run.runNo} is now the final attainment of this course.` }], nextOf(ctx, 'attainment'));
}));

/** The Course Attainment Report of a run, as Word or a print-ready page ("Save as PDF"). */
router.get('/attainment/report', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const sc = scopeOf(ctx, req.user, req.query.scope);
  if (!isId(req.query.run)) throw httpError(404, 'Run not found.');
  const run = await AttainmentRun.findOne({ _id: req.query.run, offering: off._id, division: sc.div }).lean();
  if (!run) throw httpError(404, 'Run not found.');
  const R = run.detail; const T = attainmentTables(R);
  const kind = req.query.format === 'pdf' ? 'pdf' : 'word';
  const H = (s) => `<h2 style="font-family:Calibri,Arial;color:#1F4E8C;font-size:13pt;margin:14pt 0 6pt">${esc(s)}</h2>`;
  const P = (s) => `<p style="font-family:Calibri,Arial;font-size:10pt;margin:3pt 0">${s}</p>`;
  const dept = await Department.findById(off.department).select('name').lean();
  const faculty = [];
  const seen = new Set();
  if (off.coordinator) { faculty.push(`${off.coordinator.name} (Coordinator)`); seen.add(S(off.coordinator)); }
  for (const d of [...off.divisions].sort((a, b) => letterSort(a.letter, b.letter))) if (d.faculty && !seen.has(S(d.faculty))) { seen.add(S(d.faculty)); faculty.push(d.faculty.name); }
  const when = new Date(run.runAt);
  const stamp = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  const divText = sc.div === null ? (sc.multi ? `all divisions (${sc.letters.join(', ')})` : sc.letters[0]) : sc.div;
  // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
  const logoTag = await logoHtml(req);
  let b = (logoTag || `<p style="text-align:center;font-family:Calibri,Arial;font-size:13pt;font-weight:bold;margin:0">${esc(ctx.institutionName)}</p>`)
    + `<p style="text-align:center;font-family:Calibri,Arial;font-size:11pt;margin:0 0 6pt">Department of ${esc(dept?.name || '')}</p>`
    + '<p style="text-align:center;font-family:Calibri,Arial;font-size:14pt;font-weight:bold;color:#1F4E8C;margin:4pt 0 4pt">Course Attainment Report</p>'
    + P(`<b>Course:</b> ${esc(`${off.course?.code} ${off.course?.name}`)} &nbsp; <b>Category:</b> ${esc(off.category?.name || '')} &nbsp; <b>Semester:</b> ${off.semesterNo}`
      + ` &nbsp; <b>Academic year:</b> ${esc(off.academicYear?.label || '')} &nbsp; <b>Division:</b> ${esc(divText)}<br><b>Faculty:</b> ${esc(faculty.join(', '))}`
      + `<br><b>Calculated on:</b> ${esc(stamp)} (run #${run.runNo}${run.isFinal ? ', final' : ', not final'})`);
  const coT = { head: ['CO', 'Course Outcome'], rows: R.cos.map((c) => [{ t: `CO${c.co_no}`, c: 'co' }, { t: c.statement, c: 'txt' }]) };
  const rl = R.rules;
  b += H('Course Outcomes') + tableWord(coT)
    + H('Method') + P(`A student achieves a question when the mark is at least ${num(rl.target_pct)}% of its maximum. Level 3 when at least ${num(rl.levels[0])}% of students achieve it, level 2 from ${num(rl.levels[1])}%, level 1 from ${num(rl.levels[2])}%. CO value of a tool = average level of its questions for that CO. Tools are combined with the weights below; a tool that does not test a CO is left out of that CO's average. CO–PO attainment = CO attainment × mapping value ÷ 3.`)
    + (R.notes.length ? P(R.notes.map(esc).join('<br>')) : '')
    + H('CO attainment by assessment tool') + tableWord(T.byTool)
    + H('CO attainment') + tableWord(T.co)
    + H('CO – PO / PSO attainment') + tableWord(T.po);
  if (sc.div === null && sc.multi) {
    const cmp = divisionComparison(await finalRuns(off), R);
    if (cmp) b += H('Divisions compared') + P("Each division's own final attainment, beside the combined result of all students.") + tableWord(cmp.co) + (cmp.po ? `<br>${tableWord(cmp.po)}` : '');
  }
  const acts = await ImprovementAction.find({ offering: off._id }).lean();
  if (acts.length) {
    const order = Object.fromEntries(ctx.tree.map((o, i) => [o.code, i]));
    acts.sort((a, c) => (order[a.code] ?? 999) - (order[c.code] ?? 999));
    b += H('Gap analysis and actions') + tableWord({ head: ['PO / PSO', 'Observation', 'Action proposed'], rows: acts.map((x) => [{ t: x.code || 'General', c: 'co' }, { t: x.observation, c: 'txt' }, { t: x.actionPlan || '', c: 'txt' }]) });
  }
  if (R.warnings.length) b += `${H('Notes')}<ul>${R.warnings.map((w) => `<li style="font-family:Calibri,Arial;font-size:10pt">${esc(w)}</li>`).join('')}</ul>`;
  const d = new Date();
  b += P(`<br><br>Course coordinator: ____________________${'&nbsp;'.repeat(20)}HoD: ____________________${'&nbsp;'.repeat(14)}Date: ${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`);
  const name = `Attainment_${`${off.course?.code}_${off.academicYear?.label}${sc.div !== null ? `_div${sc.div}` : ''}`.replace(/[^\w.-]+/g, '_')}`;
  const doc = reportDocument(b, 'Course Attainment Report', name, kind);
  if (kind === 'pdf') return res.type('html').send(doc);
  res.setHeader('Content-Type', 'application/msword; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.doc"`);
  res.send(doc);
}));

// ================================================================== gap analysis (gaps.php)

router.get('/gaps', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const run = await AttainmentRun.findOne({ offering: ctx.off._id, division: null, isFinal: true }).lean();
  const saved = Object.fromEntries((await ImprovementAction.find({ offering: ctx.off._id }).lean()).map((a) => [a.code || '_general', { observation: a.observation === '-' && !a.code ? '' : a.observation, actionPlan: a.actionPlan || '' }]));
  const outs = Object.fromEntries(ctx.tree.map((o) => [o.code, { title: o.title, statement: o.statement }]));
  res.json({
    canEdit: ctx.canEdit,
    final: run ? { runNo: run.runNo, gaps: run.detail.gaps.map((code) => ({ code, ...(outs[code] || { title: '', statement: '' }), target: run.detail.po.target[code], attained: run.detail.po.attainment[code] })) } : null,
    saved
  });
}));

router.put('/gaps', validate(z.object({ obs: z.record(z.string()).default({}), act: z.record(z.string()).default({}), mode: z.enum(['draft', 'complete']).default('draft') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!ctx.canEdit) throw httpError(403, 'The gap analysis is written by the coordinator.');
  const run = await AttainmentRun.findOne({ offering: ctx.off._id, division: null, isFinal: true }).lean();
  if (!run) throw httpError(400, 'Calculate the attainment and mark a run as final first.');
  const { obs, act } = req.body;
  const keys = [...run.detail.gaps, '_general'];
  const idOf = Object.fromEntries(ctx.tree.map((o) => [o.code, o.id]));
  await ImprovementAction.deleteMany({ offering: ctx.off._id });
  const docs = [];
  for (const k of keys) {
    const o = String(obs[k] ?? '').trim(); const a = String(act[k] ?? '').trim();
    if (o === '' && a === '') continue;
    docs.push({ offering: ctx.off._id, outcomeId: k === '_general' ? null : idOf[k], code: k === '_general' ? null : k, observation: o !== '' ? o : '-', actionPlan: a !== '' ? a : null, createdBy: req.user._id });
  }
  if (docs.length) await ImprovementAction.insertMany(docs);
  const missing = run.detail.gaps.filter((k) => wordCount(obs[k] ?? '') < 5 || wordCount(act[k] ?? '') < 5);
  logAction(ctx.off._id, req.user, 'gaps:save', req.body.mode);
  if (req.body.mode === 'complete') {
    if (missing.length) {
      touchStep(ctx.off, 'improvement', req.user._id);
      await saveChecklist(ctx);
      return reply(res, ctx, [{ t: 'error', m: `Saved, but not marked complete. Write an observation and an action (5+ words each) for: ${missing.join(', ')}.` }]);
    }
    setActivity(ctx.off, 'improvement', 'submitted', null, req.user._id);
    await saveChecklist(ctx);
    return reply(res, ctx, [{ t: 'ok', m: 'Gap analysis saved. This course file is complete.' }], '');
  }
  touchStep(ctx.off, 'improvement', req.user._id);
  await saveChecklist(ctx);
  reply(res, ctx, [{ t: 'ok', m: 'Gap analysis saved as draft.' }]);
}));

export default router;
