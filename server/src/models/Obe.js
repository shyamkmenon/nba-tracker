// OBE module: institution, departments, outcome sets, course categories, schemes.
// (Courses, offerings, assessments and attainment come in later steps.)
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const { ObjectId, Mixed } = mongoose.Schema.Types;

// ---------- Institution (one document) ----------
const institutionSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  name: { type: String, default: '' },
  address: { type: String, default: '' },
  vision: { type: String, default: '' },
  mission: { type: String, default: '' },          // one point per line
  maxUploadMb: { type: Number, default: 10, min: 1, max: 50 },
  calcRules: { type: Mixed, default: {} }           // saved on top of DEFAULT_RULES (see services/obe/attainment.js)
}, { timestamps: true, minimize: false });
institutionSchema.plugin(tracked, { name: 'Institution' });

// ---------- Departments ----------
const departmentSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },   // CSE
  name: { type: String, required: true, trim: true },                                  // Computer Science & Engineering
  vision: { type: String, default: '' },
  mission: { type: String, default: '' },          // one point per line
  isActive: { type: Boolean, default: true },
  coTargetLevel: { type: Number, default: 2, min: 0, max: 3 }   // the set attainment level for every CO (SAR 3.7.2)
}, { timestamps: true });
departmentSchema.plugin(tracked, { name: 'Department' });

// ---------- Outcomes: shared shape for POs (institution) and PSOs / PEOs (department) ----------
const piSchema = new mongoose.Schema({ code: { type: String, default: '' }, statement: { type: String, required: true }, sortOrder: { type: Number, default: 0 } });
const competencySchema = new mongoose.Schema({ code: { type: String, default: '' }, statement: { type: String, default: '' }, sortOrder: { type: Number, default: 0 }, pis: { type: [piSchema], default: [] } });
const outcomeSchema = new mongoose.Schema({
  type: { type: String, enum: ['PO', 'PSO', 'PEO'], required: true },
  code: { type: String, required: true },          // PO3, PSO2, PEO1
  title: { type: String, default: '' },            // Engineering Knowledge
  statement: { type: String, required: true },
  sortOrder: { type: Number, default: 0 },
  wks: { type: [String], default: [] },            // NBA rule: WK codes linked to this PO (POs only)
  competencies: { type: [competencySchema], default: [] }
});

/** The NBA master set, kept by the super admin: WK1-WK9 and the POs with their competencies and PIs. */
const outcomeSetSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },    // NBA 2025 (11 POs)
  isActive: { type: Boolean, default: true },              // the set new offerings use
  wks: { type: [new mongoose.Schema({ code: String, statement: String, sortOrder: Number })], default: [] },
  outcomes: { type: [outcomeSchema], default: [] }         // type PO only
}, { timestamps: true });
outcomeSetSchema.plugin(tracked, { name: 'OutcomeSet' });

/** A department's own outcomes (PSOs and PEOs) for one master set. */
const departmentOutcomesSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  outcomeSet: { type: ObjectId, ref: 'OutcomeSet', required: true },
  outcomes: { type: [outcomeSchema], default: [] }         // type PSO or PEO
}, { timestamps: true });
departmentOutcomesSchema.index({ department: 1, outcomeSet: 1 }, { unique: true });
departmentOutcomesSchema.plugin(tracked, { name: 'DepartmentOutcomes' });

// ---------- Course categories (template = tools and weights) ----------
const courseCategorySchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true },   // THEORY, LAB ...
  name: { type: String, required: true },
  description: { type: String, default: '' },
  template: { type: Mixed, required: true },        // root -> [Direct, Indirect] -> tools (see services/obe/toolTree.js)
  isActive: { type: Boolean, default: true }
}, { timestamps: true, minimize: false });
courseCategorySchema.plugin(tracked, { name: 'CourseCategory' });

// ---------- Curriculum schemes ----------
const schemeSchema = new mongoose.Schema({ name: { type: String, required: true, unique: true, trim: true } }, { timestamps: true });
schemeSchema.plugin(tracked, { name: 'Scheme' });

export const Institution = mongoose.model('Institution', institutionSchema, 'institution');
export const Department = mongoose.model('Department', departmentSchema, 'departments');
export const OutcomeSet = mongoose.model('OutcomeSet', outcomeSetSchema, 'outcomesets');
export const DepartmentOutcomes = mongoose.model('DepartmentOutcomes', departmentOutcomesSchema, 'departmentoutcomes');
export const CourseCategory = mongoose.model('CourseCategory', courseCategorySchema, 'coursecategories');
export const Scheme = mongoose.model('Scheme', schemeSchema, 'schemes');
