// Faculty semester reports (N4): each faculty member reports the semester's activities with documents,
// or confirms there is nothing to report. Each activity is filed in the evidence vault and feeds its sub-criterion.
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const { ObjectId } = mongoose.Schema.Types;

const reportSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  user: { type: ObjectId, ref: 'User', required: true },
  cay: { type: String, required: true },                 // academic year "2026-27"
  term: { type: String, enum: ['odd', 'even'], required: true },
  status: { type: String, enum: ['open', 'submitted', 'nothing', 'verified', 'returned'], default: 'open' },
  note: { type: String, default: '' },                   // faculty's note
  remarks: { type: String, default: '' },                // reviewer's last remark
  submittedAt: { type: Date, default: null },
  verifiedBy: { type: ObjectId, ref: 'User', default: null }, verifiedAt: { type: Date, default: null },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
reportSchema.index({ department: 1, user: 1, cay: 1, term: 1 }, { unique: true });
reportSchema.plugin(tracked, { name: 'FacultyReport' });

const activitySchema = new mongoose.Schema({
  report: { type: ObjectId, ref: 'FacultyReport', required: true, index: true },
  department: { type: ObjectId, ref: 'Department', required: true },
  user: { type: ObjectId, ref: 'User', required: true },
  cay: { type: String, required: true },
  term: { type: String, enum: ['odd', 'even'], required: true },
  category: { type: String, required: true },            // key in services/faculty/categories.js
  code: { type: String, default: '' },                   // sub-criterion it feeds ("6.1.2.2")
  title: { type: String, required: true },
  date: { type: String, default: '' },                   // main date of the activity (yyyy-mm-dd)
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  evidence: { type: [ObjectId], ref: 'Evidence', default: [] }
}, { timestamps: true, minimize: false });
activitySchema.index({ department: 1, code: 1, cay: 1 });
activitySchema.plugin(tracked, { name: 'FacultyActivity' });

export const FacultyReport = mongoose.model('FacultyReport', reportSchema, 'facultyreports');
export const FacultyActivity = mongoose.model('FacultyActivity', activitySchema, 'facultyactivities');
