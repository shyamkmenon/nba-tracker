// Course file, assessment part (mounted at /api/obe/offerings/:oid): tools and weights (course/tools.php),
// the assessments of the course (assess.php) and one assessment with its questions, LMS upload,
// preview, corrections, choice groups and marks per division (assessment.php, app/lib/Assessments.php).
import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Offering, Assessment, Mark, Student, UploadPreview, CourseDocument } from '../../models/index.js';
import { asyncHandler, validate, httpError } from '../../middleware/common.js';
import { load, logAction, lettersOf, myDivisionsOf, canEditDivision, saveChecklist, progressOf, nextOf, reply } from './course.js';
import { applyToolEdits, leavesByKey, normalizeTemplate, templateLeaves } from '../../services/obe/toolTree.js';
import { expandTemplate } from '../../services/obe/attainmentRun.js';
import { itemLeaves, setActivity, touchStep, statusOf } from '../../services/obe/checklist.js';
import { readLmsFile } from '../../services/obe/lmsReader.js';
import { currentDivision, pdfProblem, safeName } from '../../services/obe/documents.js';
import {
  GROUPS, A_STATUS, formRows, formAnswers, validateRows, buildItems, summaryOf, newAssessmentName, toolShortfalls,
  previewRows, guessMap, checkMap, regOf, templateCsv, templateFilename, defaultMode, scopeItems, ownItems, scopeAnswers
} from '../../services/obe/assessments.js';
import { saveFile } from '../../services/storage.js';
import { defaultRubric, looksRubric, looksTest, METHODS, TASK_WORDS } from '../../services/obe/rubric.js';
import { byRoll } from '../../services/obe/roster.js';

const router = Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const qpUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });   // question papers (PDF; the institution's limit is checked)
const isId = (x) => mongoose.isValidObjectId(x);
const S = (x) => String(x?._id ?? x ?? '');
const col = (name) => mongoose.connection.collection(name);

/** Tool keys that already have data: assessments, or survey responses (O7). */
async function usedKeys(off) {
  const a = await Assessment.distinct('componentKey', { offering: off._id });
  const s = await col('surveyresponses').distinct('toolKey', { offering: off._id });
  return [...new Set([...a, ...s].filter(Boolean).map(String))];
}

// ================================================================== tools and weights

/** Each assessment with the weight it gets in the attainment (its own, or its share of the tool's weight). */
export async function weightRows(ctx) {
  const list = await Assessment.find({ offering: ctx.off._id }).sort({ seqNo: 1, _id: 1 }).select('componentKey name weight').lean();
  const byKey = {};
  for (const a of list) (byKey[a.componentKey] = byKey[a.componentKey] || []).push({ id: S(a._id), name: a.name, weight: a.weight ?? null });
  const tree = expandTemplate(ctx.template, byKey, [])[0];
  const leaves = Object.fromEntries(templateLeaves(ctx.template).map((l) => [l.key, l]));
  const rows = [];
  // groups: the groups above the row, outer first, with their weights; scale = the product of those weights,
  // so scale × weight is the row's share of the final CO attainment
  const walk = (n, path, groups) => {
    if (!n.children || !n.children.length) {
      const own = n.source?.startsWith('a') ? list.find((a) => S(a._id) === n.source.slice(1)) : null;
      rows.push({ path, label: n.label, tool: n.tool || (own ? null : n.label), aid: own ? S(own._id) : null, weight: n.weight, own: own ? own.weight ?? null : null, input: n.input || (own ? 'items' : leaves[n.key]?.input || 'items'), missing: Boolean(n.missing), groups, scale: groups.reduce((x, g) => x * g.weight, 1) });
      return;
    }
    for (const c of n.children) walk(c, [...path, `${n.label} (${n.weight ?? 1})`], [...groups, { label: n.label, weight: Number(n.weight ?? 1) }]);
  };
  for (const c of tree.children || []) walk(c, [], []);
  return rows;
}

router.get('/tools', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const code = ctx.off.category?.code || '';
  const base = normalizeTemplate(ctx.off.category?.template || {}, code);
  const current = normalizeTemplate(ctx.template, code);
  res.json({
    canWeights: ctx.canWeights, isPC: ctx.isPC, weights: await weightRows(ctx), levels: ctx.rules.levels,
    cutoff: { institution: ctx.institutionTargetPct, department: ctx.deptTargetPct, course: ctx.rules.target_pct, cos: ctx.cos.map((c) => ({ co: c.co_no, statement: c.statement, pct: ctx.off.coCutoffs?.[c.co_no] ?? null })) },
    tree: current, base, used: await usedKeys(ctx.off), changed: JSON.stringify(current) !== JSON.stringify(base),
    hasRuns: (await col('attainmentruns').countDocuments({ offering: ctx.off._id }, { limit: 1 })) > 0,
    canEdit: ctx.canWeights, category: ctx.off.category?.name || '', categoryCode: code, next: nextOf(ctx, 'tools')
  });
}));

/** CO cut-offs and weights: the coordinator or the department's PC; never a division's faculty alone. */
function mustWeights(ctx) {
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!ctx.canWeights) throw httpError(403, 'Only the course coordinator or the programme coordinator (PC) can change the CO cut-offs and weights.');
}

function mustCoordinate(ctx, message) {
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!ctx.canEdit) throw httpError(403, message);
}

router.put('/tools', validate(z.object({ edits: z.record(z.any()).default({}), then: z.enum(['stay', 'continue']).default('stay') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustWeights(ctx);
  const code = ctx.off.category?.code || '';
  const base = normalizeTemplate(ctx.off.category?.template || {}, code);
  const current = normalizeTemplate(ctx.template, code);
  const { tree, errors } = applyToolEdits(current, req.body.edits, { base, used: await usedKeys(ctx.off) });
  if (errors.length) return res.status(400).json({ error: 'Not saved. Please correct the points below.', errors, draft: tree });
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { templateSnapshot: tree } });
  logAction(ctx.off._id, req.user, 'tools:save');
  ctx.off.templateSnapshot = tree;
  reply(res, ctx, [{ t: 'ok', m: 'Tools and weights saved.' }], req.body.then === 'continue' ? nextOf(ctx, 'tools') : null);
}));

router.post('/tools/reset', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustWeights(ctx);
  const base = normalizeTemplate(ctx.off.category?.template || {}, ctx.off.category?.code || '');
  const keys = Object.keys(leavesByKey(base));
  const lost = (await usedKeys(ctx.off)).filter((k) => !keys.includes(k));
  if (lost.length) throw httpError(400, `Cannot go back to the category's tools: ${lost.join(', ')} already has assessments or survey data.`);
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { templateSnapshot: base } });
  ctx.off.templateSnapshot = base;
  reply(res, ctx, [{ t: 'ok', m: "Tools and weights reset to the category's." }]);
}));

/** CO cut-offs of this course: { coNo: % or null (= the department's / institution's) }. */
router.put('/cutoffs', validate(z.object({ cos: z.record(z.union([z.literal(''), z.null(), z.coerce.number()])).default({}) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustWeights(ctx);
  const known = new Set(ctx.cos.map((c) => c.co_no));
  const out = {}; const errors = [];
  for (const [k, v] of Object.entries(req.body.cos)) {
    const co = Number(k);
    if (!known.has(co) || v === null || v === '') continue;
    if (!(v >= 1 && v <= 100)) { errors.push(`CO${co}: the cut-off is a % between 1 and 100.`); continue; }
    out[co] = Number(v);
  }
  if (errors.length) return res.status(400).json({ error: 'Not saved.', errors });
  await Offering.updateOne({ _id: ctx.off._id }, { $set: { coCutoffs: Object.keys(out).length ? out : null } });
  logAction(ctx.off._id, req.user, 'cutoffs:save', Object.entries(out).map(([c, p]) => `CO${c} ${p}%`).join(', ') || 'all from the department');
  reply(res, ctx, [{ t: 'ok', m: 'CO cut-offs saved. Attainment uses them from the next calculation.' }]);
}));

/** The weight of single assessments: { assessmentId: weight or null (= its share of the tool's weight) }. */
router.put('/weights', validate(z.object({ assessments: z.record(z.union([z.literal(''), z.null(), z.coerce.number()])).default({}) })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustWeights(ctx);
  const ids = Object.keys(req.body.assessments).filter(isId);
  const own = new Set((await Assessment.find({ offering: ctx.off._id, _id: { $in: ids } }).select('_id').lean()).map((a) => S(a._id)));
  const errors = []; const ops = [];
  for (const [id, v] of Object.entries(req.body.assessments)) {
    if (!own.has(id)) continue;
    const w = v === null || v === '' ? null : Number(v);
    if (w !== null && !(w >= 0 && w <= 1)) { errors.push('A weight is a share between 0 and 1 (leave it blank for the tool\'s share).'); continue; }
    ops.push({ updateOne: { filter: { _id: id }, update: { $set: { weight: w } } } });
  }
  if (errors.length) return res.status(400).json({ error: 'Not saved.', errors: [...new Set(errors)] });
  if (ops.length) await Assessment.bulkWrite(ops);
  logAction(ctx.off._id, req.user, 'weights:save', `${ops.length} assessment(s)`);
  reply(res, ctx, [{ t: 'ok', m: 'Weights saved.' }]);
}));

// ================================================================== helpers for assessments
//
// An assessment is either a COMMON question paper for all divisions (internal exams: the coordinator sets the
// questions; each division uploads its marks against them), or DIVISION-WISE (assignments, class tests: the
// coordinator fixes the COs and weight; each division's faculty sets its own questions on those COs).
// Attainment treats all divisions as one class: a division's own questions are answered only by its students.

const divOf = (ctx, user, wanted) => currentDivision(lettersOf(ctx.off), myDivisionsOf(ctx, user), wanted, null);

/** Student ids of one division (null: all). */
const divisionStudents = (off, div) => new Set((off.students || []).filter((s) => div === null || s.division === div).map((s) => S(s.student)));

async function marksOf(off, aid, div = null) {
  const docs = await Mark.find({ assessment: aid }).lean();
  const keep = div === null ? null : divisionStudents(off, div);
  return docs.filter((d) => keep === null || keep.has(S(d.student))).map((d) => d.marks || {});
}

/** refresh_assessment_steps: after a change, the set-up (and this division's marks) go back to "in progress". */
async function refreshSteps(ctx, user, div = null) {
  const list = await Assessment.find({ offering: ctx.off._id }).select('uploads').lean();
  if (list.length) touchStep(ctx.off, 'assessments', user._id);
  if (div !== null && list.some((a) => (a.uploads || []).some((u) => u.division === div))) touchStep(ctx.off, 'marks', user._id, div);
  await saveChecklist(ctx);
}

async function ownAssessment(ctx, aid) {
  if (!isId(aid)) throw httpError(404, 'Assessment not found.');
  const a = await Assessment.findOne({ _id: aid, offering: ctx.off._id }).lean();
  if (!a) throw httpError(404, 'Assessment not found.');
  a.mode = a.mode || 'common'; a.cos = a.cos || []; a.items = a.items || []; a.groups = a.groups || [];
  return a;
}

/** The scope of the questions a user works on: null = the common paper, 'A' = division A's own questions. */
const scopeOf = (a, div) => (a.mode === 'division' ? div : null);

/** May the user set up the questions of this scope? Common paper: the coordinator. Division-wise: that division's faculty. */
const canSetQuestions = (ctx, user, a, div) => (a.mode === 'division' ? canEditDivision(ctx, user, div) && a.cos.length > 0 : ctx.canEdit);

const noQuestionsMessage = (a, div) => (a.mode === 'division'
  ? (a.cos.length ? `Division ${div} has not set up its questions for this assessment yet.` : 'The coordinator has not fixed the COs of this assessment yet.')
  : "The coordinator has not set up the questions of this assessment yet. Once they have, you can load your division's marks.");

const itemView = (it, groups) => ({ ...it, _id: S(it._id), answerCount: it.group ? (groups.find((g) => g.label === it.group && (g.division ?? null) === (it.division ?? null))?.answerCount ?? 1) : null });

// ================================================================== the assessments of the course (assess.php)

router.get('/assess', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const div = divOf(ctx, req.user, req.query.div);
  const letters = lettersOf(off);
  const list = await Assessment.find({ offering: off._id }).sort({ seqNo: 1, _id: 1 }).lean();
  const marks = await Mark.aggregate([{ $match: { assessment: { $in: list.map((a) => a._id) } } }, { $group: { _id: '$assessment', n: { $sum: 1 } } }]);
  const nOf = Object.fromEntries(marks.map((m) => [S(m._id), m.n]));
  const leaves = itemLeaves(ctx.template).map((l) => ({ key: l.key, label: l.label, path: (l.path || []).slice(1), weight: l.weight, multiple: Boolean(l.multiple), min: l.min ?? 1, mode: defaultMode(l), kind: looksRubric(l) ? 'rubric' : 'questions' }));
  const row = (akey, d = null) => (d === null ? off.checklist.find((r) => r.akey === akey) : off.divisionChecklist.find((r) => r.akey === akey && r.division === d)) || {};
  res.json({
    div, divisions: letters, multi: letters.length > 1, hasCos: ctx.cos.length > 0,
    canCourse: ctx.canEdit, canDiv: canEditDivision(ctx, req.user, div),
    setup: { status: statusOf(off, 'assessments') }, marks: { status: row('marks', div).status || 'not_started', remarks: row('marks', div).remarks || null }, allMarks: { status: statusOf(off, 'marks') },
    leaves,
    assessments: list.map((a) => ({
      _id: a._id, componentKey: a.componentKey, name: a.name, heldOn: a.heldOn, mode: a.mode || 'common', cos: a.cos || [], weight: a.weight ?? null,
      kind: a.kind || 'questions', taskWord: a.rubric?.taskWord || null, outOf: a.kind === 'rubric' ? (a.rubric?.outOf ?? null) : (a.outOf ?? null),
      items: ownItems(a.items, (a.mode || 'common') === 'division' ? div : null).length, students: nOf[S(a._id)] || 0,
      questionsBy: Object.fromEntries(letters.map((l) => [l, (a.items || []).filter((it) => it.division === l).length])),
      status: a.status, statusLabel: A_STATUS[a.status]?.[0] || a.status, statusClass: A_STATUS[a.status]?.[1] || 'not_started',
      uploads: Object.fromEntries((a.uploads || []).map((u) => [u.division, u.students]))
    })),
    next: nextOf(ctx, 'assess')
  });
}));

router.post('/assess', validate(z.object({ component: z.string(), name: z.string().default(''), heldOn: z.string().default(''), mode: z.enum(['common', 'division', '']).default(''), kind: z.enum(['questions', 'rubric', '']).default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustCoordinate(ctx, 'Only the coordinator can add or delete assessments.');
  const leaf = itemLeaves(ctx.template).find((l) => l.key === req.body.component);
  if (!leaf) throw httpError(400, 'Unknown assessment type.');
  const count = await Assessment.countDocuments({ offering: ctx.off._id, componentKey: leaf.key });
  if (count && !leaf.multiple) throw httpError(400, `${leaf.label} already exists.`);
  const name = newAssessmentName(req.body.name, leaf, count);
  // with one division there is nothing to split: the faculty's own questions are the common paper
  // rubric kind: experiments / tests set by the coordinator for all divisions, each marked on a rubric
  const kind = req.body.kind || (looksRubric(leaf) ? 'rubric' : 'questions');
  const mode = kind === 'rubric' ? 'common' : (lettersOf(ctx.off).length > 1 ? (req.body.mode || defaultMode(leaf)) : 'common');
  const a = await Assessment.create({ offering: ctx.off._id, componentKey: leaf.key, name, seqNo: count + 1, heldOn: req.body.heldOn ? new Date(req.body.heldOn) : null, status: 'draft', mode, kind, rubric: kind === 'rubric' ? defaultRubric(looksTest(leaf) || /test|exam/i.test(name)) : null });
  await refreshSteps(ctx, req.user);
  logAction(ctx.off._id, req.user, 'assessment:add', `${name} (${mode === 'division' ? 'questions per division' : 'common paper'})`);
  res.status(201).json({ ok: true, aid: a._id, messages: [{ t: 'ok', m: `${name} added.${kind === 'rubric' ? ' Now set its experiments, their COs and the rubric(s); a usual rubric is filled in to start from.' : (mode === 'division' ? ' Now choose the COs it addresses; each division then sets its own questions.' : '')}` }], progress: progressOf(ctx) });
}));

router.delete('/assess/:aid', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustCoordinate(ctx, 'Only the coordinator can add or delete assessments.');
  const a = await ownAssessment(ctx, req.params.aid);
  await Mark.deleteMany({ assessment: a._id });
  await UploadPreview.deleteMany({ assessment: a._id });
  await Assessment.deleteOne({ _id: a._id });
  logAction(ctx.off._id, req.user, 'assessment:delete', a.name);
  reply(res, ctx, [{ t: 'ok', m: `${a.name} deleted.` }]);
}));

/** The coordinator completes the set-up; each division's faculty completes its marks (one press does both when allowed). */
router.post('/assess/complete', validate(z.object({ div: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  const canCourse = ctx.canEdit; const canDiv = canEditDivision(ctx, req.user, div);
  if (!canCourse && !canDiv) throw httpError(403, 'You can view this course file, not change it.');
  const letters = lettersOf(ctx.off); const multi = letters.length > 1;
  const list = await Assessment.find({ offering: ctx.off._id }).select('componentKey items uploads mode cos').lean();
  const msgs = []; const bad = [];
  if (canCourse) {
    const short = toolShortfalls(ctx.template, list, letters, null, true);
    if (short.length) bad.push(`Set-up not complete. ${short.join(' ')}`);
    else { setActivity(ctx.off, 'assessments', 'submitted', null, req.user._id); msgs.push('Assessment set-up completed.'); }
  }
  if (canDiv) {
    const short = toolShortfalls(ctx.template, list, letters, div);
    if (short.length) bad.push(`${multi ? `Marks of division ${div}` : 'Marks'} not complete. ${short.join(' ')}`);
    else { setActivity(ctx.off, 'marks', 'submitted', null, req.user._id, div); msgs.push(`${multi ? `Marks of division ${div}` : 'Marks'} completed.`); }
  }
  await saveChecklist(ctx);
  if (bad.length) return reply(res, ctx, [{ t: 'error', m: [...msgs, ...bad].join(' ') }]);
  reply(res, ctx, [{ t: 'ok', m: msgs.join(' ') }], nextOf(ctx, 'assess'));
}));

// ================================================================== one assessment (assessment.php)

router.get('/assess/:aid', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const a = await ownAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.query.div);
  const letters = lettersOf(off); const multi = letters.length > 1;
  const coCount = ctx.cos.length;
  const groups = a.groups;
  const scope = scopeOf(a, div);
  const own = ownItems(a.items, scope);                       // the questions shown in the editor
  const mine = scopeItems(a.items, div);                      // what this division answers
  const ups = Object.fromEntries((a.uploads || []).map((u) => [u.division, u]));
  const names = Object.fromEntries(off.divisions.map((d) => [d.letter, d.faculty?.name || '']));
  const myUp = ups[div] || null;
  let byDivision = null; let all = null; let summary = null;
  if (a.items.length) {
    if (multi) {
      byDivision = [];
      for (const l of letters) {
        const u = ups[l]; const its = scopeItems(a.items, l);
        const s = u && its.length ? summaryOf(its, groups, await marksOf(off, a._id, l), coCount, ctx.rules) : null;
        byDivision.push({ letter: l, faculty: names[l], students: u ? u.students : null, questions: ownItems(a.items, a.mode === 'division' ? l : null).length, co: s ? s.co : null });
      }
      if (Object.keys(ups).length > 1) all = summaryOf(a.items, groups, await marksOf(off, a._id), coCount, ctx.rules).co;
    }
    if (myUp && mine.length) {
      const s = summaryOf(mine, groups, await marksOf(off, a._id, multi ? div : null), coCount, ctx.rules);
      summary = { students: s.students, co: s.co, items: mine.map((it) => ({ ...s.items[S(it._id)], item: itemView(it, groups) })) };
    }
  }
  const uploader = myUp?.uploadedBy ? (await mongoose.model('User').findById(myUp.uploadedBy).select('name').lean())?.name : null;
  res.json({
    assessment: { _id: a._id, name: a.name, heldOn: a.heldOn, maxTotal: a.mode === 'division' ? (a.maxTotals?.[div] ?? null) : a.maxTotal, status: a.status, componentKey: a.componentKey, mode: a.mode, cos: a.cos, weight: a.weight ?? null, kind: a.kind || 'questions', rubric: a.rubric || null, outOf: a.outOf ?? null },
    methods: METHODS, taskWords: TASK_WORDS,
    items: own.map((it) => itemView(it, groups)), answers: formAnswers(scopeAnswers(groups, scope)),
    coCount, div, multi, divisions: letters.map((l) => ({ letter: l, faculty: names[l] })),
    canCourse: ctx.canEdit, canPanel: ctx.canPanel, canDiv: canEditDivision(ctx, req.user, div), canQuestions: canSetQuestions(ctx, req.user, a, div),
    noQuestions: own.length ? null : noQuestionsMessage(a, div),
    myUpload: myUp ? { uploadedAt: myUp.uploadedAt, students: myUp.students, by: uploader } : null,
    byDivision, all, summary, groupsList: GROUPS,
    rules: { target_pct: ctx.rules.target_pct, levels: ctx.rules.levels }
  });
}));

/** The coordinator: name, date, weight (blank = the tool's share), how questions are set, and the COs (division-wise). */
router.patch('/assess/:aid', validate(z.object({
  name: z.string().default(''), heldOn: z.string().nullable().default(''), weight: z.union([z.string(), z.number(), z.null()]).default(null),
  mode: z.enum(['common', 'division']).optional(), cos: z.array(z.coerce.number().int()).optional(),
  outOf: z.union([z.string(), z.number(), z.null()]).optional()
})), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  mustCoordinate(ctx, 'Only the coordinator can change the set-up of an assessment.');
  const a = await ownAssessment(ctx, req.params.aid);
  const set = { name: req.body.name.trim() || a.name, heldOn: req.body.heldOn ? new Date(req.body.heldOn) : null };
  const w = req.body.weight === null || req.body.weight === '' ? null : Number(req.body.weight);
  if (w !== null && (!(w >= 0) || w > 1)) throw httpError(400, 'The weight is a share between 0 and 1 (leave it blank to use the tool\'s split).');
  set.weight = w;
  if (req.body.outOf !== undefined) {
    const o = req.body.outOf === null || req.body.outOf === '' ? null : Number(req.body.outOf);
    if (o !== null && !(o >= 0)) throw httpError(400, 'The internal mark it is converted to must be a number (leave it blank if it does not count).');
    set.outOf = o;
  }
  const mode = a.kind === 'rubric' ? 'common' : (req.body.mode || a.mode);
  if (mode !== a.mode) {
    if (a.items.length) throw httpError(400, 'Questions are already set up, so the way they are set cannot change. Delete and add the assessment again to change it.');
    set.mode = mode;
  }
  if (req.body.cos) {
    const cos = [...new Set(req.body.cos)].filter((c) => c >= 1 && c <= ctx.cos.length).sort((x, y) => x - y);
    if (mode === 'division' && !cos.length) throw httpError(400, 'Choose at least one CO that this assessment addresses.');
    const outside = a.items.filter((it) => it.division && it.cos.some((c) => !cos.includes(c)));
    if (outside.length) throw httpError(400, `Division ${[...new Set(outside.map((it) => it.division))].join(', ')} already has questions on a CO you removed. Ask them to change those questions first.`);
    set.cos = cos;
  }
  await Assessment.updateOne({ _id: a._id }, { $set: set });
  logAction(ctx.off._id, req.user, 'assessment:setup', `${set.name}${set.cos ? `: ${set.cos.map((c) => `CO${c}`).join(', ')}` : ''}${w !== null ? `, weight ${w}` : ''}`);
  reply(res, ctx, [{ t: 'ok', m: 'Saved.' }]);
}));

const rowsSchema = z.array(z.object({
  key: z.union([z.string(), z.number()]).optional(), id: z.string().optional().nullable(), header: z.string().optional().nullable(),
  qno: z.union([z.string(), z.number()]).optional(), option: z.union([z.string(), z.number()]).optional().nullable(), cos: z.array(z.union([z.string(), z.number()])).default([]),
  max: z.union([z.string(), z.number()]).optional().nullable(), group: z.string().optional().nullable(), include: z.boolean().optional(), remove: z.boolean().optional()
})).default([]);

/** Save one scope's questions: replaces that scope's items and groups; other scopes are kept. */
async function saveScope(a, scope, items, groups, maxTotal) {
  const set = { items, groups };
  if (a.mode === 'division') set[`maxTotals.${scope}`] = maxTotal; else set.maxTotal = maxTotal;
  await Assessment.updateOne({ _id: a._id }, { $set: set });
}

/** Edit the questions (marks are kept) or set them up by hand. */
router.put('/assess/:aid/items', validate(z.object({ rows: rowsSchema, answers: z.record(z.any()).default({}), div: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await ownAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.body.div);
  const scope = scopeOf(a, div);
  if (a.kind === 'rubric') throw httpError(400, 'This assessment is marked on rubrics: set its experiments on the rubric form.');
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked by the admin. You can view it, not change it.');
  if (!canSetQuestions(ctx, req.user, a, div)) throw httpError(403, a.mode === 'division' ? (a.cos.length ? `Only the faculty member of division ${div} sets its questions.` : 'The coordinator has not fixed the COs of this assessment yet.') : 'Only the coordinator can change the questions of this common paper.');
  const rows = formRows(req.body.rows).filter((r) => r.id || r.qno !== '' || r.max > 0).map((r) => ({ ...r, include: true }));
  const answers = formAnswers(req.body.answers);
  const errors = validateRows(rows, ctx.cos.length, answers, a.mode === 'division' ? a.cos : null);
  if (!rows.length) errors.push('Enter at least one question.');
  if (errors.length) return res.status(400).json({ error: 'Not saved.', errors });
  const { items, groups, maxTotal } = buildItems(a.items, rows, answers, () => new mongoose.Types.ObjectId(), scope, a.groups);
  const status = a.status === 'draft' ? 'configured' : (a.status === 'verified' ? 'marks_loaded' : a.status);
  await saveScope(a, scope, items, groups, maxTotal);
  await Assessment.updateOne({ _id: a._id }, { $set: { status } });
  await refreshSteps(ctx, req.user, a.mode === 'division' ? div : null);
  logAction(ctx.off._id, req.user, 'assessment:questions', `${a.name}${scope ? ` (division ${scope})` : ''}: ${ownItems(items, scope).length} questions`);
  reply(res, ctx, [{ t: 'ok', m: 'Questions saved.' }]);
}));

router.post('/assess/:aid/verify', validate(z.object({ div: z.string().default('') })), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const div = divOf(ctx, req.user, req.body.div);
  if (!canEditDivision(ctx, req.user, div)) throw httpError(403, `Only the faculty member of division ${div} can load its marks.`);
  const a = await ownAssessment(ctx, req.params.aid);
  await Assessment.updateOne({ _id: a._id, status: 'marks_loaded' }, { $set: { status: 'verified' } });
  reply(res, ctx, [{ t: 'ok', m: 'Marked as checked.' }]);
}));

/** A blank CSV with the division's questions and class list. */
router.get('/assess/:aid/template.csv', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await ownAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.query.div);
  const ids = [...divisionStudents(ctx.off, div)];
  const students = (await Student.find({ _id: { $in: ids } }).select('regNo name rollNo').lean()).sort(byRoll);
  const multi = lettersOf(ctx.off).length > 1;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${templateFilename(ctx.off.course?.code || 'course', a.name, div, multi)}"`);
  res.send(templateCsv(scopeItems(a.items, div), students));
}));

// ------------------------------------------------------------------ LMS upload: check before saving

function previewOf(parsed, a, ctx, div, token, name, questionsOnly) {
  const scope = scopeOf(a, div);
  const mine = scopeItems(a.items, div);
  const others = (a.uploads || []).map((u) => u.division).filter((d) => d !== div);
  return {
    token, name, div, questionsOnly,
    questions: Object.entries(parsed.questions).map(([c, q]) => ({ col: c, label: q.label, qno: q.qno, option: q.option, cos: q.cos, max: q.max })),
    studentCount: parsed.students.length,
    first: parsed.students.slice(0, 5).map((s) => ({ reg_no: s.reg_no, name: s.name, marks: s.marks })),
    warnings: parsed.warnings.slice(0, 30), warningCount: parsed.warnings.length,
    headerRow: parsed.header_row, idColumn: parsed.id_column, ignored: parsed.ignored, suggestNotes: parsed.suggest_notes,
    rows: previewRows(parsed, ctx.cos.length, a.mode === 'division' ? a.cos : null), map: guessMap(mine, parsed), others: a.mode === 'division' ? [] : others,
    // define = this file sets up the questions of this scope; match = they exist, match the file's columns to them
    mode: questionsOnly || !ownItems(a.items, scope).length ? 'define' : 'match',
    canDefine: canSetQuestions(ctx, ctx.user, a, div), allowedCos: a.mode === 'division' ? a.cos : null
  };
}

router.post('/assess/:aid/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  ctx.user = req.user;
  const a = await ownAssessment(ctx, req.params.aid);
  if (a.kind === 'rubric') throw httpError(400, 'This assessment is marked on rubrics: use the rubric marks sheet on this page.');
  const div = divOf(ctx, req.user, req.body.div);
  const canDiv = canEditDivision(ctx, req.user, div);
  // the coordinator who teaches no division can still read a file to set up the common paper's questions
  const questionsOnly = !canDiv && a.mode === 'common' && ctx.canEdit && !ctx.off.isLocked;
  if (!canDiv && !questionsOnly) throw httpError(403, `Only the faculty member of division ${div} can load its marks.`);
  if (!ownItems(a.items, scopeOf(a, div)).length && !canSetQuestions(ctx, req.user, a, div)) throw httpError(400, noQuestionsMessage(a, div));
  const f = req.file;
  if (!f) throw httpError(400, 'Please choose a file.');
  if (f.size > 5 * 1024 * 1024) throw httpError(400, 'The file is larger than 5 MB.');
  const ext = path.extname(f.originalname || '').toLowerCase().replace('.', '');
  if (!['csv', 'xlsx'].includes(ext)) throw httpError(400, 'Upload the LMS export as .xlsx or .csv.');
  let parsed;
  try { parsed = readLmsFile(f.buffer, f.originalname); } catch (e) { throw httpError(400, `This file could not be read: ${e.message}`); }
  if (!Object.keys(parsed.questions).length) throw httpError(400, 'No question columns were found. Each question heading must contain a question number and a CO or a maximum mark, e.g. "1. (3.00) CO1" or "Q1 (CO1) [5]".');
  const token = crypto.randomBytes(12).toString('hex');
  const name = path.basename(f.originalname || `marks.${ext}`);
  await UploadPreview.create({ token, assessment: a._id, user: req.user._id, name, data: f.buffer });
  res.json({ ok: true, preview: previewOf(parsed, a, ctx, div, token, name, questionsOnly) });
}));

router.post('/assess/:aid/confirm', validate(z.object({
  token: z.string(), div: z.string().default(''), mode: z.enum(['match', 'define']).default('match'),
  map: z.record(z.union([z.string(), z.number()]).nullable()).default({}), rows: rowsSchema, answers: z.record(z.any()).default({}), replaceOk: z.boolean().default(false)
})), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const { off } = ctx;
  const a = await ownAssessment(ctx, req.params.aid);
  const div = divOf(ctx, req.user, req.body.div);
  const canDiv = canEditDivision(ctx, req.user, div);
  const questionsOnly = !canDiv && a.mode === 'common' && ctx.canEdit && !off.isLocked;
  if (!canDiv && !questionsOnly) throw httpError(403, `Only the faculty member of division ${div} can load its marks.`);
  const token = String(req.body.token).replace(/[^a-f0-9]/g, '');
  const pv = await UploadPreview.findOne({ token, assessment: a._id });
  if (!pv) throw httpError(400, 'The uploaded file has expired. Please upload it again.');
  const parsed = readLmsFile(pv.data, pv.name);
  const withReg = parsed.students.filter((s) => s.reg_no !== '' || s.name !== '');
  const scope = scopeOf(a, div);
  const existing = ownItems(a.items, scope);
  const define = questionsOnly || !existing.length || req.body.mode === 'define';
  const errors = [];
  if (!withReg.length && !questionsOnly) errors.push('No student rows were found in the file.');
  let rows; let answers; let colToItem = {};
  if (define) {
    if (!canSetQuestions(ctx, req.user, a, div)) errors.push(a.mode === 'division' ? noQuestionsMessage(a, div) : 'Only the coordinator can change the questions of this common paper.');
    const others = scope === null ? (a.uploads || []).map((u) => u.division).filter((d) => questionsOnly || d !== div) : [];
    if (existing.length && others.length && !req.body.replaceOk) errors.push(`Tick the box to confirm: replacing the questions removes the marks already loaded by division(s) ${others.join(', ')}.`);
    rows = formRows(req.body.rows); answers = formAnswers(req.body.answers);
    errors.push(...validateRows(rows, ctx.cos.length, answers, a.mode === 'division' ? a.cos : null));
  } else {
    const m = checkMap(scopeItems(a.items, div), parsed, req.body.map);
    errors.push(...m.errors); colToItem = m.colToItem;
  }
  if (errors.length) return res.status(400).json({ error: 'Not saved yet. Please correct the points below.', errors });

  const multi = lettersOf(off).length > 1;
  let uploads = a.uploads || [];
  if (define) {
    // new questions for this scope: the common paper's old questions and every mark go; a division's own: only its own
    const built = buildItems(a.items.filter((it) => (it.division ?? null) !== scope), rows.map((r) => ({ ...r, id: '' })), answers, () => new mongoose.Types.ObjectId(), scope, a.groups);
    colToItem = built.colToItem;
    if (scope === null) { await Mark.deleteMany({ assessment: a._id }); uploads = []; await Assessment.updateOne({ _id: a._id }, { $set: { uploads: [] } }); }
    await saveScope(a, scope, built.items, built.groups, built.maxTotal);
    a.items = built.items;
  }
  if (questionsOnly) {
    await Assessment.updateOne({ _id: a._id }, { $set: { status: a.status === 'draft' ? 'configured' : a.status } });
    await UploadPreview.deleteOne({ _id: pv._id });
    await refreshSteps(ctx, req.user);
    logAction(off._id, req.user, 'assessment:questions', `${a.name}: questions read from ${pv.name}`);
    return reply(res, ctx, [{ t: 'ok', m: `Questions of ${a.name} saved from the file. Each division now uploads its own marks file.` }]);
  }
  // load_division_marks: this division's old marks for this assessment are replaced; other divisions are not touched
  const old = [...divisionStudents(off, div)];
  if (old.length) await Mark.deleteMany({ assessment: a._id, student: { $in: old } });
  const regs = [...new Set(parsed.students.filter((s) => s.reg_no !== '' || s.name !== '').map(regOf))];
  const found = new Map((await Student.find({ regNo: { $in: regs } }).lean()).map((s) => [s.regNo, s]));
  const enrolled = new Map((off.students || []).map((s) => [S(s.student), s]));
  let n = 0; let moved = 0; const ops = []; const nameFix = [];
  for (const s of parsed.students) {
    if (s.reg_no === '' && s.name === '') continue;
    const reg = regOf(s);
    let st = found.get(reg);
    if (!st) { st = (await Student.create({ regNo: reg, name: s.name !== '' ? s.name : reg })).toObject(); found.set(reg, st); }
    else if (s.name !== '' && st.name !== s.name) { nameFix.push({ updateOne: { filter: { _id: st._id }, update: { $set: { name: s.name } } } }); st.name = s.name; }
    const was = enrolled.get(S(st._id));
    if (was && was.division !== div && multi) moved++;
    if (was) was.division = div; else enrolled.set(S(st._id), { student: st._id, division: div });
    const set = {};
    for (const [c, itemId] of Object.entries(colToItem)) set[`marks.${itemId}`] = s.marks[c] ?? null;
    ops.push({ updateOne: { filter: { assessment: a._id, student: st._id }, update: { $set: { offering: off._id, ...set } }, upsert: true } });
    n++;
  }
  if (nameFix.length) await Student.bulkWrite(nameFix, { ordered: false });
  if (ops.length) await Mark.bulkWrite(ops, { ordered: false });
  off.students = [...enrolled.values()];
  uploads = [...uploads.filter((u) => u.division !== div), { division: div, uploadedBy: req.user._id, uploadedAt: new Date(), students: n }];
  const status = ['draft', 'configured'].includes(a.status) ? 'marks_loaded' : a.status;
  await Assessment.updateOne({ _id: a._id }, { $set: { uploads, status } });
  await Offering.updateOne({ _id: off._id }, { $set: { students: off.students } });

  // keep the file as evidence (doc type lms_csv), then forget the preview
  try {
    const ext = path.extname(pv.name).toLowerCase() === '.xlsx' ? 'xlsx' : 'csv';
    const ctype = ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv';
    const storageId = await saveFile({ buffer: pv.data, filename: pv.name, contentType: ctype, bucketName: 'coursefiles', metadata: { offering: S(off._id), assessment: S(a._id), division: div } });
    const last = await CourseDocument.findOne({ assessment: a._id, docType: 'lms_csv' }).sort({ versionNo: -1 }).select('versionNo').lean();
    await CourseDocument.updateMany({ assessment: a._id, docType: 'lms_csv', division: div }, { $set: { isCurrent: false } });
    await CourseDocument.create({ offering: off._id, docType: 'lms_csv', division: div, assessment: a._id, originalName: pv.name.slice(0, 180), storageId, mimeType: ctype, size: pv.data.length, versionNo: (last?.versionNo || 0) + 1, isCurrent: true, uploadedBy: req.user._id });
  } catch (e) { console.error('[obe] could not keep the marks file:', e.message); }   // the evidence copy is best-effort
  await UploadPreview.deleteOne({ _id: pv._id });

  await refreshSteps(ctx, req.user, div);
  logAction(off._id, req.user, 'marks:upload', `${a.name}: ${n} students${multi ? ` (division ${div})` : ''}`);
  reply(res, ctx, [{ t: 'ok', m: `Marks saved for ${n} students${multi ? ` of division ${div}` : ''}.${moved ? ` ${moved} of them were listed in another division before and are now in division ${div}.` : ''} Check the summary below.` }]);
}));

// ================================================================== question paper (PDF) of an assessment
// A common paper has one file (the coordinator uploads it); a division-wise assessment has one per division (its faculty,
// or the coordinator). Every upload is kept; the newest is current. The course file places it after the assessment.

const qpMayUpload = (ctx, user, a, div) => !ctx.off.isLocked && (ctx.canEdit || (a.mode === 'division' && div !== null && canEditDivision(ctx, user, div)));
const qpView = (d, names) => (d ? { _id: S(d._id), originalName: d.originalName, versionNo: d.versionNo, size: d.size, uploadedBy: names[S(d.uploadedBy)] || '', uploadedAt: d.uploadedAt } : null);

router.get('/assess/:aid/qp', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await ownAssessment(ctx, req.params.aid);
  const letters = lettersOf(ctx.off);
  const slots = a.mode === 'division' ? letters : [null];
  const docs = await CourseDocument.find({ offering: ctx.off._id, assessment: a._id, docType: 'question_paper', isCurrent: true }).lean();
  const names = Object.fromEntries((await mongoose.model('User').find({ _id: { $in: docs.map((d) => d.uploadedBy) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  res.json({
    mode: a.mode, maxMb: ctx.maxMb,
    list: slots.map((l) => ({ division: l, current: qpView(docs.find((d) => (d.division ?? null) === l), names), canUpload: qpMayUpload(ctx, req.user, a, l) }))
  });
}));

router.post('/assess/:aid/qp', qpUpload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await ownAssessment(ctx, req.params.aid);
  const div = a.mode === 'division' ? String(req.body.div || '').toUpperCase() : null;
  if (div !== null && !lettersOf(ctx.off).includes(div)) throw httpError(400, 'Choose the division.');
  if (!qpMayUpload(ctx, req.user, a, div)) throw httpError(403, div ? `Only the faculty of division ${div} or the coordinator can upload this question paper.` : 'The question paper of a common assessment is uploaded by the coordinator.');
  const problem = pdfProblem(req.file?.buffer, ctx.maxMb);
  if (problem) throw httpError(400, problem);
  const name = safeName(req.file.originalname);
  const storageId = await saveFile({ buffer: req.file.buffer, filename: name, contentType: 'application/pdf', bucketName: 'coursefiles', metadata: { offering: S(ctx.off._id), docType: 'question_paper', assessment: S(a._id), division: div, uploadedBy: S(req.user._id) } });
  const q = { offering: ctx.off._id, assessment: a._id, docType: 'question_paper', division: div };
  const last = await CourseDocument.findOne(q).sort({ versionNo: -1 }).select('versionNo').lean();
  await CourseDocument.updateMany(q, { $set: { isCurrent: false } });
  await CourseDocument.create({ ...q, originalName: name, storageId, mimeType: 'application/pdf', size: req.file.size, versionNo: (last?.versionNo || 0) + 1, isCurrent: true, uploadedBy: req.user._id, uploadedAt: new Date() });
  logAction(ctx.off._id, req.user, 'doc:question_paper', `${a.name}${div ? ` (division ${div})` : ''}: ${name}`);
  res.json({ ok: true, message: `Question paper of ${a.name}${div ? `, division ${div},` : ''} uploaded.` });
}));

router.delete('/assess/:aid/qp/:docId', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const a = await ownAssessment(ctx, req.params.aid);
  if (!isId(req.params.docId)) throw httpError(404, 'File not found.');
  const d = await CourseDocument.findOne({ _id: req.params.docId, offering: ctx.off._id, assessment: a._id, docType: 'question_paper' });
  if (!d) throw httpError(404, 'File not found.');
  if (!qpMayUpload(ctx, req.user, a, d.division ?? null)) throw httpError(403, 'You cannot remove this question paper.');
  d.isCurrent = false; await d.save();          // kept as a record; the course file leaves it out
  logAction(ctx.off._id, req.user, 'doc:question_paper-remove', `${a.name}${d.division ? ` (division ${d.division})` : ''}`);
  res.json({ ok: true, message: 'Question paper removed.' });
}));

export default router;
