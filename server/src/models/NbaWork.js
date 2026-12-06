// NBA criterion workspaces (N1).
//
// One WORKSPACE per department, CAY and sub-criterion: who owns it, its status, the self-assessed marks of each
// rubric part, the written answer (narrative) and the evidence picked for it.
// Number data is kept per ACTUAL academic year (NbaYearData), not per "CAYm1": a number entered for 2025-26 is
// CAYm1 when 2026-27 is the CAY and CAYm2 when 2027-28 is the CAY, without entering it again.
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const { ObjectId } = mongoose.Schema.Types;

export const WS_STATUSES = ['not_started', 'draft', 'submitted', 'verified', 'returned'];

const partMarkSchema = new mongoose.Schema({
  part: { type: String, required: true },          // rubric part "A", "B" … or "-"
  marks: { type: Number, default: null },          // self-assessed (null = not given yet)
  note: { type: String, default: '' }              // why these marks (for the reviewer)
}, { _id: false });

const workspaceSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },           // "2026-27"
  code: { type: String, required: true },          // sub-criterion "4.1"
  owner: { type: ObjectId, ref: 'User', default: null },
  status: { type: String, enum: WS_STATUSES, default: 'not_started' },
  partMarks: { type: [partMarkSchema], default: [] },
  narrative: { type: String, default: '' },
  evidence: { type: [ObjectId], ref: 'Evidence', default: [] },
  remarks: { type: String, default: '' },          // the reviewer's last remark
  submittedBy: { type: ObjectId, ref: 'User', default: null }, submittedAt: { type: Date, default: null },
  verifiedBy: { type: ObjectId, ref: 'User', default: null }, verifiedAt: { type: Date, default: null },
  deadline: { type: Date, default: null },         // R2: set by the criterion coordinator (on or before the criterion's)
  deadlineBy: { type: ObjectId, ref: 'User', default: null },
  sentKeys: { type: [String], default: [] },       // deadline reminders already sent ("d2|2027-01-15" …)
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
workspaceSchema.index({ department: 1, cay: 1, code: 1 }, { unique: true });
workspaceSchema.plugin(tracked, { name: 'NbaWorkspace' });

// R2: the team of one criterion (C1 … C9) for one department and CAY: a criterion coordinator, members, and the
// criterion's deadline (set by the PC / OBE coordinator). The coordinator gives the sub-criteria to members (the
// workspace "owner") and sets each sub-criterion's deadline.
const teamSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },
  code: { type: String, required: true },          // "C4"
  coordinator: { type: ObjectId, ref: 'User', default: null },
  members: { type: [ObjectId], ref: 'User', default: [] },
  deadline: { type: Date, default: null },
  deadlineBy: { type: ObjectId, ref: 'User', default: null },
  sentKeys: { type: [String], default: [] },       // overdue summaries already sent to the coordinator
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
teamSchema.index({ department: 1, cay: 1, code: 1 }, { unique: true });

// R3: the status of one record (document to be kept) of one department and CAY: Available (with uploaded files and /
// or a link or location) or Not available (with the reason). Uploaded files are evidence-vault documents.
const recordSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },
  key: { type: String, required: true },           // "1.1.1:1.2" (see data/nba_records.json)
  code: { type: String, required: true },          // the sub-criterion workspace, e.g. "1.1.1"
  status: { type: String, enum: ['', 'available', 'not_available'], default: '' },
  reason: { type: String, default: '' },
  link: { type: String, default: '' },             // link or location (e.g. "Dept office, File 3")
  files: { type: [ObjectId], ref: 'Evidence', default: [] },
  updatedBy: { type: ObjectId, ref: 'User', default: null },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
recordSchema.index({ department: 1, cay: 1, key: 1 }, { unique: true });
recordSchema.index({ department: 1, cay: 1, code: 1 });

// R3: what the PC allows for each record of the department (key '*' = the default for every record): upload,
// template download, link / location; and the department's own template that replaces the built-in one.
const recordSettingSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  key: { type: String, required: true },
  upload: { type: Boolean, default: null },
  template: { type: Boolean, default: null },
  link: { type: Boolean, default: null },
  customTemplate: {
    storageId: { type: ObjectId, default: null }, filename: { type: String, default: '' }, contentType: { type: String, default: '' },
    by: { type: ObjectId, ref: 'User', default: null }, at: { type: Date, default: null }
  },
  updatedBy: { type: ObjectId, ref: 'User', default: null }
}, { timestamps: true, minimize: false });
recordSettingSchema.index({ department: 1, key: 1 }, { unique: true });

// R4: a QAR evaluation (the IQAC auditor evaluation sheet) of one department, CAY and semester; by the department
// (internal audit) or by an external auditor / evaluator. The sheet's state is kept as JSON text (its keys hold dots).
const evaluationSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },
  term: { type: String, enum: ['odd', 'even'], required: true },
  kind: { type: String, enum: ['department', 'external'], required: true },
  state: { type: String, default: '{}' },
  status: { type: String, enum: ['draft', 'final'], default: 'draft' },
  summary: { got: { type: Number, default: 0 }, max: { type: Number, default: 0 }, pct: { type: Number, default: 0 }, grades: { type: String, default: '' } },
  finalisedBy: { type: ObjectId, ref: 'User', default: null }, finalisedAt: { type: Date, default: null },
  updatedBy: { type: ObjectId, ref: 'User', default: null },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
evaluationSchema.index({ department: 1, cay: 1, term: 1, kind: 1 }, { unique: true });

// R5: the Action Taken Report on a finalised QAR evaluation. Rows = sub-criteria with auditor remarks; each criterion's
// rows go through: criterion coordinator → PC → HoD → IQAC → Principal (see services/nba/atr.js).
const atrRowSchema = new mongoose.Schema({
  key: { type: String, required: true },           // sub-criterion, e.g. "1.1.1"
  crit: { type: Number, required: true },
  title: { type: String, default: '' },
  remarks: { type: String, default: '' },          // the auditor's remarks (from the evaluation)
  marks: { type: Number, default: 0 }, max: { type: Number, default: 0 },
  action: { type: String, default: '' },           // action taken / planned (criterion coordinator)
  deadline: { type: Date, default: null },
  responsible: { type: ObjectId, ref: 'User', default: null },
  done: { type: Boolean, default: false }, doneAt: { type: Date, default: null }, doneNote: { type: String, default: '' },
  iqacRemark: { type: String, default: '' },
  principalResponse: { type: String, default: '' },
  dropped: { type: Boolean, default: false },      // the remark went away when the evaluation was changed
  sentKeys: { type: [String], default: [] },
  updatedBy: { type: ObjectId, ref: 'User', default: null }
}, { _id: false, timestamps: false });
const atrSectionSchema = new mongoose.Schema({
  crit: { type: Number, required: true },
  stage: { type: String, enum: ['action', 'pc', 'hod', 'iqac', 'principal', 'closed'], default: 'action' },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, from: String, to: String, action: String, note: String }]
}, { _id: false });
const atrSchema = new mongoose.Schema({
  evaluation: { type: ObjectId, ref: 'QarEvaluation', required: true },
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },
  term: { type: String, enum: ['odd', 'even'], required: true },
  kind: { type: String, enum: ['department', 'external'], required: true },
  rows: { type: [atrRowSchema], default: [] },
  sections: { type: [atrSectionSchema], default: [] },
  createdBy: { type: ObjectId, ref: 'User', default: null },
  syncedAt: { type: Date, default: null }          // last time the rows were taken from the evaluation
}, { timestamps: true });
atrSchema.index({ department: 1, cay: 1, term: 1, kind: 1 }, { unique: true });

// R6: an audit on the calendar: which department, CAY and semester, by the department or an external auditor, on which
// date, by whom. The auditors can fill the evaluation only on the audit date; their access ends when they complete it.
const scheduleSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },
  term: { type: String, enum: ['odd', 'even'], required: true },
  kind: { type: String, enum: ['department', 'external'], required: true },
  date: { type: Date, default: null },
  auditors: { type: [ObjectId], ref: 'User', default: [] },
  atrDue: { type: Date, default: null },           // by when the action taken report should be closed
  note: { type: String, default: '' },
  status: { type: String, enum: ['scheduled', 'completed', 'cancelled'], default: 'scheduled' },
  completedBy: { type: ObjectId, ref: 'User', default: null }, completedAt: { type: Date, default: null }, confirmation: { type: String, default: '' },
  sentKeys: { type: [String], default: [] },
  createdBy: { type: ObjectId, ref: 'User', default: null },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
scheduleSchema.index({ department: 1, cay: 1, term: 1, kind: 1 }, { unique: true });

// R6: app settings kept in the database (e.g. key "permissions" = the action control matrix).
const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, default: {} },
  updatedBy: { type: ObjectId, ref: 'User', default: null }
}, { timestamps: true, minimize: false });

const yearDataSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  code: { type: String, required: true },          // sub-criterion
  year: { type: String, required: true },          // actual academic year "2025-26"
  values: { type: mongoose.Schema.Types.Mixed, default: {} },
  updatedBy: { type: ObjectId, ref: 'User', default: null }
}, { timestamps: true, minimize: false });
yearDataSchema.index({ department: 1, code: 1, year: 1 }, { unique: true });
yearDataSchema.plugin(tracked, { name: 'NbaYearData' });

export const NbaWorkspace = mongoose.model('NbaWorkspace', workspaceSchema, 'nbaworkspaces');
export const CriterionTeam = mongoose.model('CriterionTeam', teamSchema, 'criterionteams');
export const NbaRecord = mongoose.model('NbaRecord', recordSchema, 'nbarecords');
export const NbaRecordSetting = mongoose.model('NbaRecordSetting', recordSettingSchema, 'nbarecordsettings');
export const QarEvaluation = mongoose.model('QarEvaluation', evaluationSchema, 'qarevaluations');
export const ActionReport = mongoose.model('ActionReport', atrSchema, 'actionreports');
export const AuditSchedule = mongoose.model('AuditSchedule', scheduleSchema, 'auditschedules');
export const AppSetting = mongoose.model('AppSetting', settingSchema, 'appsettings');
export const NbaYearData = mongoose.model('NbaYearData', yearDataSchema, 'nbayeardata');
