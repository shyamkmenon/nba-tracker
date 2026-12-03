import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Evidence, Task, User } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { hasAnyRole, MANAGERS, VERIFIERS } from '../utils/roles.js';
import { saveFile, openFile } from '../services/storage.js';
import { notifyUser } from '../services/notify.js';
import { env } from '../config/env.js';

const router = Router();

const ALLOWED = [
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv'
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => cb(ALLOWED.includes(file.mimetype) ? null : Object.assign(new Error(`File type not allowed: ${file.originalname}`), { status: 400 }), ALLOWED.includes(file.mimetype))
});

const meta = z.object({
  title: z.string().min(2),
  type: z.string().default('Document'),
  criterionCodes: z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(z.string()).default([])),
  fileNo: z.string().optional(),
  task: z.string().optional(),
  semester: z.string().optional(),
  reviewer: z.string().optional()
});

/** Upload one or more files (form field "files") with their details. */
router.post('/', upload.array('files', 10), validate(meta), asyncHandler(async (req, res) => {
  if (!req.files?.length) throw httpError(400, 'Choose at least one file.');
  let task = null;
  if (req.body.task) {
    task = await Task.findById(req.body.task);
    if (!task) throw httpError(404, 'Task not found.');
    if (String(task.assignee) !== String(req.user._id) && !hasAnyRole(req.user, MANAGERS)) throw httpError(403, 'Not your task.');
  }
  const created = [];
  for (const f of req.files) {
    const storageId = await saveFile({ buffer: f.buffer, filename: f.originalname, contentType: f.mimetype, metadata: { uploadedBy: String(req.user._id) } });
    created.push(await Evidence.create({
      title: req.files.length > 1 ? `${req.body.title} (${f.originalname})` : req.body.title,
      type: req.body.type,
      storageId,
      filename: f.originalname,
      contentType: f.mimetype,
      size: f.size,
      criterionCodes: req.body.criterionCodes.length ? req.body.criterionCodes : (task?.criterionCodes || []),
      fileNo: req.body.fileNo || task?.evidenceFiles?.[0],
      semester: req.body.semester || task?.semester,
      task: task?._id,
      uploadedBy: req.user._id
    }));
  }
  if (task && ['not_started', 'in_progress', 'rejected'].includes(task.status)) {
    task.history.push({ by: req.user._id, from: task.status, to: 'submitted', note: `${created.length} file(s) uploaded` });
    task.status = 'submitted';
    await task.save();
  }
  // Tell the chosen reviewer (if any) that something is waiting.
  if (req.body.reviewer && req.body.reviewer !== String(req.user._id)) {
    const reviewer = await User.findById(req.body.reviewer);
    if (reviewer) await notifyUser(reviewer, { type: 'evidence_review', title: 'Evidence to verify', message: `${req.user.name} uploaded "${req.body.title}".`, link: '/evidence?status=pending' });
  }
  res.status(201).json(created);
}));

/** List evidence. ?task=&criterion=&status=&mine=1&fileNo= */
router.get('/', asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.task) q.task = req.query.task;
  if (req.query.criterion) q.criterionCodes = req.query.criterion;
  if (req.query.fileNo) q.fileNo = req.query.fileNo;
  if (req.query.status) q.status = req.query.status;
  if (req.query.mine === '1') q.uploadedBy = req.user._id;
  res.json(await Evidence.find(q).populate('uploadedBy reviewedBy', 'name').sort({ createdAt: -1 }).limit(500));
}));

router.get('/:id/download', asyncHandler(async (req, res) => {
  const ev = await Evidence.findById(req.params.id);
  if (!ev) throw httpError(404, 'Evidence not found.');
  res.setHeader('Content-Type', ev.contentType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(ev.filename)}"`);
  openFile(ev.storageId).on('error', () => res.status(404).end()).pipe(res);
}));

/** Verify or reject. The uploader can never verify their own evidence. */
router.patch('/:id/review', validate(z.object({ decision: z.enum(['verified', 'rejected']), note: z.string().max(1000).default('') })), asyncHandler(async (req, res) => {
  if (!hasAnyRole(req.user, VERIFIERS)) throw httpError(403, 'You cannot verify evidence.');
  const ev = await Evidence.findById(req.params.id).populate('uploadedBy');
  if (!ev) throw httpError(404, 'Evidence not found.');
  if (String(ev.uploadedBy._id) === String(req.user._id)) throw httpError(403, 'Someone else must verify your upload.');
  if (req.body.decision === 'rejected' && !req.body.note) throw httpError(400, 'Please say why it is rejected.');

  ev.status = req.body.decision;
  ev.reviewNote = req.body.note;
  ev.reviewedBy = req.user._id;
  ev.reviewedAt = new Date();
  await ev.save();

  // Keep the task in step: all files verified -> task verified; any rejected -> task back to the owner.
  if (ev.task) {
    const task = await Task.findById(ev.task);
    const all = await Evidence.find({ task: ev.task });
    const next = all.some((x) => x.status === 'rejected') ? 'rejected' : all.every((x) => x.status === 'verified') ? 'verified' : task.status;
    if (task && next !== task.status) {
      task.history.push({ by: req.user._id, from: task.status, to: next, note: req.body.note || 'evidence reviewed' });
      task.status = next;
      if (next === 'rejected') task.sentKeys = task.sentKeys.filter((k) => !k.startsWith('remind'));
      await task.save();
    }
  }
  await notifyUser(ev.uploadedBy, {
    type: `evidence_${req.body.decision}`,
    title: `Evidence ${req.body.decision}: ${ev.title}`,
    message: req.body.note ? `Reviewer's note: ${req.body.note}` : 'No note.',
    link: ev.task ? `/tasks?focus=${ev.task}` : '/evidence'
  });
  res.json(ev);
}));

/** Archive. The uploader can archive while it is still pending; managers any time. */
router.delete('/:id', asyncHandler(async (req, res) => {
  const ev = await Evidence.findById(req.params.id);
  if (!ev) throw httpError(404, 'Evidence not found.');
  const mine = String(ev.uploadedBy) === String(req.user._id);
  if (!(hasAnyRole(req.user, MANAGERS) || (mine && ev.status === 'pending'))) throw httpError(403, 'You cannot remove this file.');
  await ev.softDelete();
  res.json({ ok: true });
}));

export default router;
