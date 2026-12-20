// R3: the records (documents to be kept) of each sub-criterion — status, uploads, links, templates, PC switches.
//   GET    /api/nba-records/ws/:code                     the sub-criterion's QAR sections and records with their status
//   PUT    /api/nba-records/ws/:code/:key                status (Available / Not available + reason) and link / location
//   POST   /api/nba-records/ws/:code/:key/files          upload files (they also go to the evidence vault)
//   DELETE /api/nba-records/ws/:code/:key/files/:fid     take a file off the record
//   GET    /api/nba-records/template/:key                download the record's template
//   GET    /api/nba-records/summary                      counts per criterion and sub-criterion (+ ?list=1 every record)
//   GET    /api/nba-records/export                       CSV of every record's status
//   GET    /api/nba-records/settings                     the PC's switches (upload / template / link) and templates
//   PUT    /api/nba-records/settings                     change switches
//   POST   /api/nba-records/settings/template/:key       the department's own template for a record
//   DELETE /api/nba-records/settings/template/:key       back to the built-in template
import { logoHtml } from '../services/branding.js';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { NbaRecord, NbaRecordSetting, NbaWorkspace, CriterionTeam, Evidence, Institution, Program } from '../models/index.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { scope, loadWorkspace } from './nbaWork.js';
import { canEdit, isLockedStatus } from '../services/nba/workspace.js';
import { canManageRecords, teamRole } from '../services/nba/teams.js';
import { catalog, sectionsOf, recordOf, keysOf, switchesOf, cleanStatus, countStates, templateDoc, templateName, TEMPLATE_DIR, STATUS_LABEL } from '../services/nba/records.js';
import { saveFile, openFile } from '../services/storage.js';
import { settingsOf, statesOf } from '../services/nba/recordStore.js';
import { env } from '../config/env.js';

const router = Router();
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);

const ALLOWED = [
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/csv'
];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 5 },
  fileFilter: (_req, f, cb) => cb(ALLOWED.includes(f.mimetype) ? null : Object.assign(new Error(`File type not allowed: ${f.originalname} (use PDF, Word, Excel, PowerPoint or an image)`), { status: 400 }), ALLOWED.includes(f.mimetype))
});
const WORD = ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const tplUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, f, cb) => cb(WORD.includes(f.mimetype) ? null : Object.assign(new Error('A template must be a Word file (.docx or .doc).'), { status: 400 }), WORD.includes(f.mimetype)) });

const pfList = (codes) => codes.map((c) => ({ code: c, desc: catalog().pfiles[c] || '' }));

// ------------------------------------------------------------------ one sub-criterion

router.get('/ws/:code', asyncHandler(async (req, res) => {
  const { sc, code, ws, isCoord } = await loadWorkspace(req, req.query);
  const secs = sectionsOf(code);
  const [states, settings] = await Promise.all([statesOf(sc.dept._id, sc.cay, { code }), settingsOf(sc.dept._id)]);
  const fileIds = [...states.values()].flatMap((r) => r.files || []);
  const files = new Map((fileIds.length ? await Evidence.find({ _id: { $in: fileIds } }).select('filename title status uploadedBy createdAt size').populate('uploadedBy', 'name').lean() : []).map((e) => [S(e._id), e]));
  const keys = keysOf(code);
  res.json({
    code, cay: sc.cay, department: S(sc.dept._id),
    sections: secs.map((s) => ({
      no: s.no, title: s.title, entries: s.entries || [],
      rows: s.rows.map((r) => ({
        criterion: r.criterion, item: r.item, p: pfList(r.p),
        records: r.records.map((x) => {
          const st = states.get(x.key);
          return {
            key: x.key, name: x.name, must: x.must, switches: switchesOf(x.key, settings),
            status: st?.status || '', reason: st?.reason || '', link: st?.link || '', updatedAt: st?.updatedAt || null,
            files: (st?.files || []).map((id) => files.get(S(id))).filter(Boolean).map((e) => ({ _id: S(e._id), filename: e.filename, status: e.status, by: e.uploadedBy?.name || '', at: e.createdAt, size: e.size }))
          };
        })
      }))
    })),
    counts: countStates(keys, (k) => states.get(k)),
    can: { edit: canEdit(ws, req.user._id, sc.isReviewer, isCoord), manage: canManageRecords(req.user, sc.dept._id) },
    locked: isLockedStatus(ws?.status || 'not_started'),
    statusLabel: STATUS_LABEL
  });
}));

/** The record of this workspace, with the edit check. */
async function editable(req, src) {
  const ctx = await loadWorkspace(req, src);
  const rec = recordOf(String(req.params.key));
  if (!rec || rec.section.ws !== ctx.code) throw httpError(404, 'That record is not in this sub-criterion.');
  if (!canEdit(ctx.ws, req.user._id, ctx.sc.isReviewer, ctx.isCoord)) {
    throw httpError(403, ctx.ws && isLockedStatus(ctx.ws.status) ? 'This sub-criterion is submitted, so its records are locked. The reviewer can return it.' : 'Only the owner of this sub-criterion (or its criterion coordinator) can change its records.');
  }
  const doc = await NbaRecord.findOne({ department: ctx.sc.dept._id, cay: ctx.sc.cay, key: rec.key }) || new NbaRecord({ department: ctx.sc.dept._id, cay: ctx.sc.cay, key: rec.key, code: ctx.code });
  const switches = switchesOf(rec.key, await settingsOf(ctx.sc.dept._id));
  return { ...ctx, rec, doc, switches };
}

router.put('/ws/:code/:key', validate(z.object({ department: z.string().optional(), cay: z.string().optional(), status: z.string().default(''), reason: z.string().max(2000).default(''), link: z.string().max(1000).default('') })), asyncHandler(async (req, res) => {
  const { rec, doc, switches } = await editable(req, req.body);
  const r = cleanStatus(req.body);
  if (r.error) throw httpError(400, r.error);
  if (r.value.link && !switches.link && r.value.link !== doc.link) throw httpError(400, 'The PC has turned off links / locations for this record.');
  const before = doc.status;
  Object.assign(doc, r.value, { updatedBy: req.user._id });
  if (before !== doc.status) doc.history.push({ by: req.user._id, action: doc.status || 'cleared', note: doc.reason });
  await doc.save();
  res.json({ ok: true, message: `${rec.name}: ${STATUS_LABEL[doc.status]}.` });
}));

router.post('/ws/:code/:key/files', upload.array('files', 5), asyncHandler(async (req, res) => {
  const { sc, code, rec, doc, switches } = await editable(req, req.body);
  if (!switches.upload) throw httpError(400, 'The PC has turned off uploads for this record. Give the link or location instead.');
  if (!req.files?.length) throw httpError(400, 'Choose a file.');
  for (const f of req.files) {
    const storageId = await saveFile({ buffer: f.buffer, filename: f.originalname, contentType: f.mimetype, metadata: { uploadedBy: S(req.user._id), record: rec.key, department: S(sc.dept._id), cay: sc.cay } });
    const ev = await Evidence.create({
      title: `${code} · ${rec.name} (${sc.cay})`, type: 'Record', storageId, filename: f.originalname, contentType: f.mimetype, size: f.size,
      criterionCodes: [code], fileNo: rec.row.p[0] || '', uploadedBy: req.user._id
    });
    doc.files.push(ev._id);
  }
  if (!doc.status) doc.status = 'available';                 // an upload means the record is there
  doc.updatedBy = req.user._id;
  doc.history.push({ by: req.user._id, action: 'upload', note: req.files.map((f) => f.originalname).join(', ') });
  await doc.save();
  res.status(201).json({ ok: true, message: `${req.files.length} file(s) added to "${rec.name}". They are also in the evidence vault (${rec.row.p[0] || ''}).` });
}));

router.delete('/ws/:code/:key/files/:fid', asyncHandler(async (req, res) => {
  const { rec, doc } = await editable(req, req.query);
  const fid = String(req.params.fid);
  if (!doc.files.some((x) => S(x) === fid)) throw httpError(404, 'That file is not on this record.');
  doc.files = doc.files.filter((x) => S(x) !== fid);
  doc.history.push({ by: req.user._id, action: 'file removed', note: fid });
  await doc.save();
  // the evidence-vault copy goes too, unless it was already verified (then it stays in the vault)
  const ev = await Evidence.findById(fid);
  if (ev && ev.status !== 'verified' && ev.type === 'Record') await ev.softDelete?.(req.user._id).catch(() => {});
  res.json({ ok: true, message: `File taken off "${rec.name}".` });
}));

// ------------------------------------------------------------------ templates

router.get('/template/:key', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const rec = recordOf(String(req.params.key));
  if (!rec) throw httpError(404, 'Unknown record.');
  const settings = await settingsOf(sc.dept._id);
  const sw = switchesOf(rec.key, settings);
  if (!sw.template && !sc.isReviewer) throw httpError(403, 'The PC has turned off the template for this record.');
  const own = settings.get(rec.key)?.customTemplate;
  if (own?.storageId) {
    res.setHeader('Content-Type', own.contentType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${own.filename.replace(/"/g, '')}"`);
    return openFile(own.storageId).on('error', () => res.status(404).end()).pipe(res);
  }
  const file = rec.docx ? path.join(TEMPLATE_DIR, rec.docx) : null;
  if (file && fs.existsSync(file)) {
    res.setHeader('Content-Type', WORD[1]);
    res.setHeader('Content-Disposition', `attachment; filename="${rec.docx}"`);
    return fs.createReadStream(file).pipe(res);
  }
  const inst = await Institution.findOne({ key: 'main' }).select('name').lean();
  const prog = await Program.findOne({ department: sc.dept.code }).select('name').lean();
  res.setHeader('Content-Type', 'application/msword');
  res.setHeader('Content-Disposition', `attachment; filename="${templateName(rec)}"`);
  res.send(templateDoc(rec, { logoTag: await logoHtml(req), institute: inst?.name, department: sc.dept.name, deptCode: sc.dept.code, program: prog?.name || `B.Tech ${sc.dept.name}`, cay: sc.cay }));
}));

// ------------------------------------------------------------------ summary and export

/** Which sub-criteria the user may see (as on the Criterion workspaces page). */
async function visibleCodes(req, sc) {
  if (sc.viewAll || sc.isReviewer) return null;          // all
  const [teams, owned] = await Promise.all([
    CriterionTeam.find({ department: sc.dept._id, cay: sc.cay }).select('code coordinator members').lean(),
    NbaWorkspace.find({ department: sc.dept._id, cay: sc.cay, owner: req.user._id }).select('code').lean()
  ]);
  const crits = teams.filter((t) => teamRole(t, req.user._id) === 'coordinator').map((t) => t.code.slice(1));
  return (code) => owned.some((w) => w.code === code) || crits.includes(code.split('.')[0]);
}

router.get('/summary', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const see = await visibleCodes(req, sc);
  const states = await statesOf(sc.dept._id, sc.cay);
  const secs = catalog().sections.filter((s) => !see || see(s.ws));
  const byWs = new Map();
  for (const s of secs) (byWs.get(s.ws) || byWs.set(s.ws, []).get(s.ws)).push(s);
  const crits = Object.entries(catalog().critTitles).map(([n, title]) => {
    const subs = [...byWs.entries()].filter(([ws]) => ws.split('.')[0] === n).map(([ws, list]) => {
      const keys = list.flatMap((s) => s.rows.flatMap((r) => r.records.map((x) => x.key)));
      return { code: ws, sections: list.map((s) => `${s.no} ${s.title}`), ...countStates(keys, (k) => states.get(k)) };
    });
    const keys = secs.filter((s) => String(s.crit) === n).flatMap((s) => s.rows.flatMap((r) => r.records.map((x) => x.key)));
    return { code: `C${n}`, title, ...countStates(keys, (k) => states.get(k)), subs };
  }).filter((c) => c.subs.length);
  const all = secs.flatMap((s) => s.rows.flatMap((r) => r.records.map((x) => x.key)));
  const out = { department: S(sc.dept._id), departments: sc.depts, cay: sc.cay, totals: countStates(all, (k) => states.get(k)), criteria: crits, limited: Boolean(see) };
  if (req.query.list) {
    out.records = secs.flatMap((s) => s.rows.flatMap((r) => r.records.map((x) => {
      const st = states.get(x.key);
      return { key: x.key, ws: s.ws, section: s.no, name: x.name, p: r.p, status: st?.status || '', reason: st?.reason || '', link: st?.link || '', files: (st?.files || []).length, updatedAt: st?.updatedAt || null };
    })));
  }
  res.json(out);
}));

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

router.get('/export', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const see = await visibleCodes(req, sc);
  const states = await statesOf(sc.dept._id, sc.cay);
  const lines = [['Sub-criterion', 'QAR section', 'Evaluation criteria', 'P file', 'Record', 'Status', 'Reason (not available)', 'Link / location', 'Files', 'Updated']];
  for (const s of catalog().sections.filter((x) => !see || see(x.ws))) {
    for (const r of s.rows) {
      for (const x of r.records) {
        const st = states.get(x.key);
        lines.push([s.ws, `${s.no} ${s.title}`, r.criterion, r.p.join(', '), x.name, STATUS_LABEL[st?.status || ''], st?.reason || '', st?.link || '', (st?.files || []).length, st?.updatedAt ? new Date(st.updatedAt).toISOString().slice(0, 10) : '']);
      }
    }
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="NBA-records-${sc.dept.code}-${sc.cay}.csv"`);
  res.send(`﻿${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}`);
}));

// ------------------------------------------------------------------ the PC's settings

router.get('/settings', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  const settings = await settingsOf(sc.dept._id);
  const def = settings.get('*');
  res.json({
    department: S(sc.dept._id), departments: sc.depts, can: { manage: canManageRecords(req.user, sc.dept._id) },
    defaults: { upload: def?.upload ?? true, template: def?.template ?? true, link: def?.link ?? true },
    sections: catalog().sections.map((s) => ({
      no: s.no, ws: s.ws, crit: s.crit, title: s.title,
      records: s.rows.flatMap((r) => r.records.map((x) => {
        const own = settings.get(x.key);
        return { key: x.key, name: x.name, p: r.p, builtIn: x.docx ? 'Word template (ready)' : 'Generated Word template', own: { upload: own?.upload ?? null, template: own?.template ?? null, link: own?.link ?? null }, switches: switchesOf(x.key, settings) };
      }))
    }))
  });
}));

const tri = z.union([z.boolean(), z.null()]).optional();
router.put('/settings', validate(z.object({ department: z.string().optional(), items: z.array(z.object({ key: z.string(), upload: tri, template: tri, link: tri })).min(1).max(300) })), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!canManageRecords(req.user, sc.dept._id)) throw httpError(403, 'Only the PC / OBE coordinator (or the HoD, department admin, IQAC) changes these settings.');
  let n = 0;
  for (const it of req.body.items) {
    if (it.key !== '*' && !recordOf(it.key)) continue;
    const set = {};
    for (const k of ['upload', 'template', 'link']) if (it[k] !== undefined) set[k] = it.key === '*' && it[k] === null ? true : it[k];
    await NbaRecordSetting.updateOne({ department: sc.dept._id, key: it.key }, { $set: { ...set, updatedBy: req.user._id } }, { upsert: true });
    n++;
  }
  res.json({ ok: true, message: `${n} setting(s) saved.` });
}));

router.post('/settings/template/:key', tplUpload.single('file'), asyncHandler(async (req, res) => {
  const sc = await scope(req, req.body);
  if (!canManageRecords(req.user, sc.dept._id)) throw httpError(403, 'Only the PC / OBE coordinator (or the HoD, department admin, IQAC) changes templates.');
  const rec = recordOf(String(req.params.key));
  if (!rec) throw httpError(404, 'Unknown record.');
  if (!req.file) throw httpError(400, 'Choose a Word file.');
  const storageId = await saveFile({ buffer: req.file.buffer, filename: req.file.originalname, contentType: req.file.mimetype, metadata: { kind: 'record-template', key: rec.key, department: S(sc.dept._id) } });
  await NbaRecordSetting.updateOne({ department: sc.dept._id, key: rec.key }, { $set: { customTemplate: { storageId, filename: req.file.originalname, contentType: req.file.mimetype, by: req.user._id, at: new Date() }, updatedBy: req.user._id } }, { upsert: true });
  res.json({ ok: true, message: `"${rec.name}" now uses your template ${req.file.originalname}.` });
}));

router.delete('/settings/template/:key', asyncHandler(async (req, res) => {
  const sc = await scope(req, req.query);
  if (!canManageRecords(req.user, sc.dept._id)) throw httpError(403, 'Only the PC / OBE coordinator (or the HoD, department admin, IQAC) changes templates.');
  const rec = recordOf(String(req.params.key));
  if (!rec) throw httpError(404, 'Unknown record.');
  await NbaRecordSetting.updateOne({ department: sc.dept._id, key: rec.key }, { $set: { customTemplate: { storageId: null, filename: '', contentType: '', by: null, at: null } } });
  res.json({ ok: true, message: `"${rec.name}" uses the built-in template again.` });
}));

export { isId };
export default router;
