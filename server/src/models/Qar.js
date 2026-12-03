// The semester QAR of a department (N2): its cover details, and the frozen versions signed off by the HoD.
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const { ObjectId } = mongoose.Schema.Types;

const versionSchema = new mongoose.Schema({
  no: { type: Number, required: true },
  storageId: { type: ObjectId, required: true },      // GridFS file (bucket "evidence")
  evidence: { type: ObjectId, ref: 'Evidence', default: null },
  filename: { type: String, required: true },
  size: { type: Number, default: 0 },
  at: { type: Date, default: Date.now },
  by: { type: ObjectId, ref: 'User' },
  note: { type: String, default: '' }
}, { _id: false });

const qarSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },              // "2026-27"
  term: { type: String, enum: ['odd', 'even'], required: true },
  header: {
    program: { type: String, default: '' },
    degree: { type: String, default: '' },
    from: { type: String, default: '' },              // reporting period, as printed ("15 Jul 2026")
    to: { type: String, default: '' },
    preparedBy: { type: [String], default: [] },
    submissionDate: { type: String, default: '' }
  },
  status: { type: String, enum: ['draft', 'frozen'], default: 'draft' },
  versions: { type: [versionSchema], default: [] },
  history: [{ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }]
}, { timestamps: true });
qarSchema.index({ department: 1, cay: 1, term: 1 }, { unique: true });
qarSchema.plugin(tracked, { name: 'QarReport' });

export const QarReport = mongoose.model('QarReport', qarSchema, 'qarreports');
