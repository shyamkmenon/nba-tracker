// Database updates. They run every time the server starts, and by hand with  npm run db:update  (or the
// UPDATE-APP script). Each step is safe to run again and again: it only changes what is still old.
// The database remembers the last version it was updated to (collection "appmeta", key "db"), so
// npm run db:status  shows whether a database is up to date with the code.
//
// To add a change later: add a step to STEPS below with the next version number. Never edit an old step.
import mongoose from 'mongoose';
import { CriterionTeam, NbaWorkspace, NbaRecord, NbaRecordSetting, QarEvaluation, Task, ActionReport, AuditSchedule, AppSetting } from '../models/index.js';
import { Course, CourseType, CourseCoVersion, DepartmentOutcomes, Offering, YearStatements } from '../models/index.js';
import { fieldsFromOldLtpc } from './obe/versionRules.js';
import { sameCos } from './obe/coVersions.js';

export const DEFAULT_COURSE_TYPES = [
  ['BSC', 'Basic Science Course', 'bs'], ['ESC', 'Engineering Science Course', 'be'], ['HMC', 'Humanities and Management Course', 'hss'],
  ['PCC', 'Program Core Course', 'pc'], ['PCC-PBL', 'Program Core Course with Project-Based Learning', 'pc'], ['PCL', 'Program Core Lab', 'pc'],
  ['PEC', 'Program Elective Course', 'pe'], ['OEC', 'Open Elective Course', 'oe'], ['PRJ', 'Project', 'proj'],
  ['SEM', 'Seminar', 'intern'], ['INT', 'Internship', 'intern'], ['MNC', 'Mandatory Non-Credit Course', 'other']
];

export { fieldsFromOldLtpc };

/** R1: course types, course numbers, frozen COs, versioned department outcomes. */
async function r1() {
  const done = [];
  // 1. department outcomes: one version per (department, set, fromYear) — old documents are the first version
  const r1 = await DepartmentOutcomes.updateMany({ fromYear: { $exists: false } }, { $set: { fromYear: '' } });
  if (r1.modifiedCount) done.push(`${r1.modifiedCount} outcome list(s) marked as the first version`);
  try { await DepartmentOutcomes.syncIndexes(); } catch (e) { console.warn('[migrate] outcome indexes:', e.message); }
  await Promise.all([CourseType.init(), CourseCoVersion.init(), YearStatements.init()]).catch((e) => console.warn('[migrate] indexes:', e.message));

  // 2. course types
  if (!(await CourseType.countDocuments())) {
    await CourseType.insertMany(DEFAULT_COURSE_TYPES.map(([code, name, component], i) => ({ code, name, component, sortOrder: i })));
    done.push(`${DEFAULT_COURSE_TYPES.length} course types added`);
  }

  // 3. courses: old "ltpc" (L-T-P-C) → L, T, P, R, credits, hours a week
  let n = 0;
  for (const c of await Course.find({ $or: [{ L: null }, { L: { $exists: false } }], ltpc: { $ne: '' } }).select('ltpc L').lean()) {
    const f = fieldsFromOldLtpc(c);
    if (f) { await Course.updateOne({ _id: c._id }, { $set: f }); n++; }
  }
  if (n) done.push(`${n} course(s) given L-T-P-R, credits and hours from their old L-T-P-C`);

  // 4. frozen COs: course files whose COs are already approved, oldest year first
  if (!(await CourseCoVersion.estimatedDocumentCount())) {
    const offs = await Offering.find({ checklist: { $elemMatch: { akey: 'cos', status: 'approved' } }, 'cos.0': { $exists: true } })
      .populate('academicYear', 'label').select('course academicYear cos checklist').lean();
    offs.sort((a, b) => String(a.academicYear?.label).localeCompare(String(b.academicYear?.label)));
    const last = new Map(); let v = 0;
    for (const o of offs) {
      const cos = (o.cos || []).map((c) => ({ coNo: c.coNo, statement: c.statement || '', bloom: c.bloom || '', kLevel: c.kLevel || '', wks: c.wks || [] }));
      const prev = last.get(String(o.course));
      if (prev && sameCos(prev, cos)) continue;
      const row = o.checklist.find((r) => r.akey === 'cos');
      await CourseCoVersion.updateOne({ course: o.course, fromYear: o.academicYear?.label || '' }, { $setOnInsert: { status: 'frozen', cos, sourceOffering: o._id, approvedBy: row?.updatedBy || null, approvedAt: row?.updatedAt || new Date() } }, { upsert: true });
      last.set(String(o.course), cos); v++;
    }
    if (v) done.push(`${v} approved CO set(s) frozen`);
  }
  return done;
}

/** R2: criterion teams (coordinator, members, deadline) and sub-criterion deadlines. */
async function r2() {
  const done = [];
  await CriterionTeam.init().catch((e) => console.warn('[migrate] team indexes:', e.message));
  const r = await NbaWorkspace.updateMany({ deadline: { $exists: false } }, { $set: { deadline: null, sentKeys: [] } });
  if (r.modifiedCount) done.push(`${r.modifiedCount} workspace(s) ready for deadlines`);
  return done;
}

/** R3: records (documents to be kept) of each sub-criterion, and the PC's switches and templates. */
async function r3() {
  await Promise.all([NbaRecord.init(), NbaRecordSetting.init()]).catch((e) => console.warn('[migrate] record indexes:', e.message));
  return [];
}

/** R4: QAR evaluations (department / external). */
async function r4() {
  await QarEvaluation.init().catch((e) => console.warn('[migrate] evaluation indexes:', e.message));
  // the QAR task (T23) now opens the QAR document page; /qar is the evaluation sheet
  const r = await Task.updateMany({ link: { $regex: '^/qar\\?' } }, [{ $set: { link: { $replaceOne: { input: '$link', find: '/qar?', replacement: '/qar/report?' } } } }]);
  return r.modifiedCount ? [`${r.modifiedCount} QAR task link(s) now open "QAR document (Word)"`] : [];
}

/** R5: action taken reports. */
async function r5() {
  await ActionReport.init().catch((e) => console.warn('[migrate] ATR indexes:', e.message));
  return [];
}

/** R6: audit schedules and app settings (the action control matrix). */
async function r6() {
  await Promise.all([AuditSchedule.init(), AppSetting.init()]).catch((e) => console.warn('[migrate] schedule indexes:', e.message));
  return [];
}

/** The database updates in order. version = a whole number that only goes up. */
export const STEPS = [
  { version: 1, name: 'R1 general and course settings', run: r1 },
  { version: 2, name: 'R2 QAR roles and deadlines', run: r2 },
  { version: 3, name: 'R3 QAR documents and records', run: r3 },
  { version: 4, name: 'R4 QAR evaluation', run: r4 },
  { version: 5, name: 'R5 action taken report', run: r5 },
  { version: 6, name: 'R6 audit schedule and permissions', run: r6 }
];
export const DB_VERSION = STEPS.at(-1).version;

const meta = () => mongoose.connection.db.collection('appmeta');

/** The version the database was last updated to (0 = never). */
export async function dbStatus() {
  const m = await meta().findOne({ key: 'db' });
  return { version: m?.version || 0, codeVersion: DB_VERSION, updatedAt: m?.updatedAt || null, log: (m?.log || []).slice(-10) };
}

/** Runs every step (each one only changes what is still old) and records the version. Returns the changes made. */
export async function migrate({ quiet = false } = {}) {
  const before = (await meta().findOne({ key: 'db' }))?.version || 0;
  const done = [];
  for (const step of STEPS) {
    const changes = await step.run();
    if (changes.length) done.push(...changes.map((c) => `${step.name}: ${c}`));
  }
  const entry = { at: new Date(), from: before, to: DB_VERSION, changes: done };
  await meta().updateOne({ key: 'db' }, { $set: { version: DB_VERSION, updatedAt: new Date() }, $push: { log: { $each: [entry], $slice: -50 } } }, { upsert: true });
  if (!quiet && done.length) console.log(`[migrate] ${done.join('; ')}`);
  if (!quiet && before !== DB_VERSION) console.log(`[migrate] database version ${before} → ${DB_VERSION}`);
  return { before, after: DB_VERSION, changes: done };
}

