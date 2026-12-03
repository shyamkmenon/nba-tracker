// NBA structure: criteria tree, rubric items, evidence files, task templates.
// Everyone can read; managers can add, edit and archive.
import { Router } from 'express';
import { z } from 'zod';
import { Criterion, RubricItem, EvidenceFile, TaskTemplate, SCORING_TYPES } from '../models/index.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { MANAGERS } from '../utils/roles.js';
import { TRIGGERS, REPEATS } from '../services/taskEngine.js';
import multer from 'multer';
import { readMaster, saveMaster, DEFAULT_MASTER } from '../services/nbaMaster.js';

const router = Router();
const manage = authorize(...MANAGERS);

// ---------- Criteria ----------

/** Whole tree: C1..C9, each with its sub-criteria and their rubric parts. */
router.get('/criteria', asyncHandler(async (_req, res) => {
  const [all, items] = await Promise.all([Criterion.find().sort({ order: 1 }).lean(), RubricItem.find().sort({ part: 1 }).lean()]);
  const parts = new Map();
  items.forEach((it) => { if (!parts.has(it.criterionCode)) parts.set(it.criterionCode, []); parts.get(it.criterionCode).push(it); });
  const tree = all.filter((c) => c.level === 'criterion').map((c) => ({
    ...c,
    children: all.filter((s) => s.parentCode === c.code).map((s) => ({ ...s, rubric: parts.get(s.code) || [] }))
  }));
  res.json({ tree, total: tree.reduce((a, c) => a + c.maxMarks, 0) });
}));

/**
 * The super admin loads (or reloads) the NBA structure from the master workbook: the one in the data folder,
 * or an uploaded .xlsx. Codes already there are updated; nothing is deleted.
 */
const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
router.post('/criteria/load-master', authorize('superadmin'), sheetUpload.single('file'), asyncHandler(async (req, res) => {
  let m;
  try { m = readMaster(req.file ? req.file.buffer : DEFAULT_MASTER); } catch (e) {
    throw httpError(400, req.file ? `This workbook could not be read: ${e.message}` : `The master workbook (data/NBA_Tier1_Master.xlsx) could not be read on the server: ${e.message} Upload it instead.`);
  }
  const force = req.body?.force === '1' || req.query.force === '1';
  if (m.errors.length && !force) return res.status(400).json({ error: 'The workbook has problems, so nothing was loaded.', errors: m.errors.slice(0, 30) });
  const r = await saveMaster(m);
  res.json({ ok: true, result: r, message: `Loaded ${m.crit.criteria.length} criteria and sub-criteria (${r.total} marks), ${m.crit.rubricItems.length} rubric parts, ${m.tasks.templates.length} task templates and ${m.files.length} evidence files.` });
}));

const criterionBody = z.object({
  code: z.string().min(1),
  title: z.string().min(2),
  level: z.enum(['criterion', 'sub']),
  parentCode: z.string().nullable().optional(),
  maxMarks: z.number().min(0),
  order: z.number().optional(),
  guideline: z.string().optional()
});

router.post('/criteria', manage, validate(criterionBody), asyncHandler(async (req, res) => {
  if (req.body.level === 'sub') {
    if (!req.body.parentCode || !await Criterion.exists({ code: req.body.parentCode, level: 'criterion' })) throw httpError(400, 'Choose a valid parent criterion (C1..C9).');
  }
  res.status(201).json(await Criterion.create(req.body));
}));

router.patch('/criteria/:code', manage, validate(criterionBody.partial().omit({ code: true, level: true })), asyncHandler(async (req, res) => {
  const c = await Criterion.findOne({ code: req.params.code });
  if (!c) throw httpError(404, 'Criterion not found.');
  Object.assign(c, req.body);
  await c.save();
  res.json(c);
}));

router.delete('/criteria/:code', manage, asyncHandler(async (req, res) => {
  const c = await Criterion.findOne({ code: req.params.code });
  if (!c) throw httpError(404, 'Criterion not found.');
  if (c.level === 'criterion' && await Criterion.exists({ parentCode: c.code })) throw httpError(400, 'Archive its sub-criteria first.');
  await c.softDelete();
  res.json({ ok: true });
}));

// ---------- Rubric parts ----------

const rubricBody = z.object({
  part: z.string().min(1),
  description: z.string().min(2),
  marks: z.number().min(0),
  scoringType: z.enum(SCORING_TYPES).default('EVIDENCE'),
  evidenceFiles: z.array(z.string()).default([]),
  ownerRole: z.string().default(''),
  timing: z.string().default('')
});

router.post('/criteria/:code/rubric', manage, validate(rubricBody), asyncHandler(async (req, res) => {
  if (!await Criterion.exists({ code: req.params.code, level: 'sub' })) throw httpError(404, 'Sub-criterion not found.');
  res.status(201).json(await RubricItem.create({ ...req.body, criterionCode: req.params.code }));
}));

router.patch('/rubric/:id', manage, validate(rubricBody.partial()), asyncHandler(async (req, res) => {
  const r = await RubricItem.findById(req.params.id);
  if (!r) throw httpError(404, 'Rubric item not found.');
  Object.assign(r, req.body);
  await r.save();
  res.json(r);
}));

router.delete('/rubric/:id', manage, asyncHandler(async (req, res) => {
  const r = await RubricItem.findById(req.params.id);
  if (!r) throw httpError(404, 'Rubric item not found.');
  await r.softDelete();
  res.json({ ok: true });
}));

// ---------- Evidence files (P.1..P.28, I.1..I.10) ----------

router.get('/evidence-files', asyncHandler(async (_req, res) => {
  res.json(await EvidenceFile.find().sort({ level: -1, fileNo: 1 }).lean());
}));

// ---------- Task templates ----------

const templateBody = z.object({
  code: z.string().min(1),
  title: z.string().min(2),
  trigger: z.enum(TRIGGERS),
  offsetDays: z.number().int().default(0),
  repeat: z.enum(REPEATS).default('SEMESTER'),
  ownerRole: z.string().min(2),
  criterionCodes: z.array(z.string()).default([]),
  evidenceFiles: z.array(z.string()).default([]),
  reminderDays: z.array(z.number().int().min(0)).default([7, 2, 0]),
  escalateAfterDays: z.number().int().min(1).default(3),
  isActive: z.boolean().default(true)
});

router.get('/task-templates', asyncHandler(async (_req, res) => {
  res.json(await TaskTemplate.find().sort({ code: 1 }).lean());
}));

router.post('/task-templates', manage, validate(templateBody), asyncHandler(async (req, res) => {
  res.status(201).json(await TaskTemplate.create(req.body));
}));

router.patch('/task-templates/:id', manage, validate(templateBody.partial().omit({ code: true })), asyncHandler(async (req, res) => {
  const t = await TaskTemplate.findById(req.params.id);
  if (!t) throw httpError(404, 'Template not found.');
  Object.assign(t, req.body);
  await t.save();
  res.json(t);
}));

router.delete('/task-templates/:id', manage, asyncHandler(async (req, res) => {
  const t = await TaskTemplate.findById(req.params.id);
  if (!t) throw httpError(404, 'Template not found.');
  await t.softDelete();
  res.json({ ok: true });
}));

export default router;
