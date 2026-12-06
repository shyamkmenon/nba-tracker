// Task templates, tasks, evidence, notifications and the audit log.
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';
import { TRIGGERS, REPEATS } from '../services/taskEngine.js';

const { ObjectId } = mongoose.Schema.Types;

export const TASK_STATUSES = ['not_started', 'in_progress', 'submitted', 'verified', 'rejected', 'archived'];

const taskTemplateSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },          // "T01"
  title: { type: String, required: true },
  trigger: { type: String, enum: TRIGGERS, required: true },
  offsetDays: { type: Number, default: 0 },
  repeat: { type: String, enum: REPEATS, default: 'SEMESTER' },
  ownerRole: { type: String, required: true },                  // duty or role name, e.g. "Course faculty"
  criterionCodes: { type: [String], default: [] },
  evidenceFiles: { type: [String], default: [] },
  reminderDays: { type: [Number], default: [7, 2, 0] },
  escalateAfterDays: { type: Number, default: 3 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
taskTemplateSchema.plugin(tracked, { name: 'TaskTemplate' });

const taskSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },          // stops duplicates when tasks are generated again
  semester: { type: ObjectId, ref: 'Semester', index: true },
  template: { type: ObjectId, ref: 'TaskTemplate' },
  title: { type: String, required: true },
  dueDate: { type: Date, required: true, index: true },
  assignee: { type: ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: TASK_STATUSES, default: 'not_started', index: true },
  criterionCodes: { type: [String], default: [] },
  evidenceFiles: { type: [String], default: [] },
  reminderDays: { type: [Number], default: [7, 2, 0] },
  escalateAfterDays: { type: Number, default: 3 },
  sentKeys: { type: [String], default: [] },                    // reminders already sent
  redFlag: { type: Boolean, default: false },
  // catch-up work of a semester that has already ended (entering past data): the original due date is kept for the
  // record; dueDate is the catch-up date. quiet = no reminders, escalations or red flags (no catch-up date given).
  catchUp: { type: Boolean, default: false },
  quiet: { type: Boolean, default: false },
  originalDue: { type: Date, default: null },
  link: { type: String, default: '' },                          // page to open, e.g. a course-file step
  description: { type: String, default: '' },                   // tasks made by hand (HoD / PC / OBE coordinator)
  category: { type: String, default: '' },                      // 'NBA' | 'OBE' for tasks made by hand
  createdBy: { type: ObjectId, ref: 'User', default: null },
  department: { type: ObjectId, ref: 'Department', default: null }, // tasks made by hand: the department
  source: {                                                     // set for course-file (OBE) tasks
    kind: { type: String, default: null },                      // 'obe'
    offering: { type: ObjectId, ref: 'Offering', default: null },
    akey: { type: String, default: null },
    division: { type: String, default: null }
  },
  comments: [{ user: { type: ObjectId, ref: 'User' }, text: String, at: { type: Date, default: Date.now } }],
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, from: String, to: String, note: String }]
}, { timestamps: true });
taskSchema.index({ 'source.offering': 1 });
taskSchema.plugin(tracked, { name: 'Task' });

const evidenceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  type: { type: String, default: 'Document' },                  // Question paper, Minutes, Certificate, Photo ...
  storageId: { type: ObjectId, required: true },                // GridFS file id
  filename: { type: String, required: true },
  contentType: { type: String },
  size: { type: Number },
  criterionCodes: { type: [String], default: [], index: true },
  fileNo: { type: String, index: true },                        // "P.13"
  semester: { type: ObjectId, ref: 'Semester' },
  task: { type: ObjectId, ref: 'Task', index: true },
  uploadedBy: { type: ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending', index: true },
  reviewNote: { type: String, default: '' },
  reviewedBy: { type: ObjectId, ref: 'User' },
  reviewedAt: { type: Date }
}, { timestamps: true });
evidenceSchema.plugin(tracked, { name: 'Evidence' });

const notificationSchema = new mongoose.Schema({
  user: { type: ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, required: true },                       // before_due, due_today, overdue, escalate, evidence_review ...
  title: { type: String, required: true },
  message: { type: String, default: '' },
  task: { type: ObjectId, ref: 'Task' },
  link: { type: String, default: '' },
  readAt: { type: Date, default: null }
}, { timestamps: true });

// The audit log itself is not "tracked" (that would log the log).
const auditLogSchema = new mongoose.Schema({
  collectionName: { type: String, required: true },
  docId: { type: ObjectId, required: true },
  action: { type: String, enum: ['create', 'update', 'archive'], required: true },
  user: { type: ObjectId, ref: 'User', default: null },
  changes: { type: [String], default: [] },
  at: { type: Date, default: Date.now, index: true }
});

export const TaskTemplate = mongoose.model('TaskTemplate', taskTemplateSchema);
export const Task = mongoose.model('Task', taskSchema);
export const Evidence = mongoose.model('Evidence', evidenceSchema, 'evidences');
export const Notification = mongoose.model('Notification', notificationSchema);
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
