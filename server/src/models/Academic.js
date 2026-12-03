// Programme, academic year and semester.
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const programSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, trim: true },   // e.g. "CSE-BTECH"
  name: { type: String, required: true },                             // "B.Tech Computer Science & Engineering"
  degree: { type: String, default: 'B.Tech' },
  department: { type: String, default: 'CSE' },
  intake: { type: Number, default: 0 },          // N (sanctioned intake)
  lateralIntake: { type: Number, default: 0 },   // N2
  startYear: { type: Number }
}, { timestamps: true });
programSchema.plugin(tracked, { name: 'Program' });

const academicYearSchema = new mongoose.Schema({
  label: { type: String, required: true, unique: true },   // "2026-27"
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isCurrent: { type: Boolean, default: false }              // CAY
}, { timestamps: true });
academicYearSchema.plugin(tracked, { name: 'AcademicYear' });

const semesterSchema = new mongoose.Schema({
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  term: { type: String, enum: ['ODD', 'EVEN'], required: true },
  startDate: { type: Date, required: true },
  midTermDate: { type: Date },
  lastWorkingDay: { type: Date },
  resultDate: { type: Date },
  status: { type: String, enum: ['PLANNED', 'RUNNING', 'CLOSED'], default: 'PLANNED' },
  tasksGeneratedAt: { type: Date },
  catchUpBy: { type: Date, default: null }      // catch-up date for a semester entered after it ended (past data)
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

semesterSchema.index({ program: 1, academicYear: 1, term: 1 }, { unique: true });
// Yearly tasks (surveys, audits, PO attainment) are created in the odd semester only.
semesterSchema.virtual('isFirstOfYear').get(function () { return this.term === 'ODD'; });
semesterSchema.plugin(tracked, { name: 'Semester' });

export const Program = mongoose.model('Program', programSchema);
export const AcademicYear = mongoose.model('AcademicYear', academicYearSchema);
export const Semester = mongoose.model('Semester', semesterSchema);
