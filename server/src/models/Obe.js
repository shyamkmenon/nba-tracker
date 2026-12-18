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
  // a department with no programme of its own (first year / basic sciences: maths, physics …): HoD, staff and courses,
  // but no vision, mission, PEOs or PSOs; its courses map COs to POs only
  noOutcomes: { type: Boolean, default: false },
  coTargetLevel: { type: Number, default: 2, min: 0, max: 3 },  // the set attainment level for every CO (SAR 3.7.2)
  // CO cut-off: a student "achieves" a question when scoring at least this % of its marks. Set by the PC for the
  // department; null = the institution's rule. Each course's coordinator may change it per CO (Offering.coCutoffs).
  obeTargetPct: { type: Number, default: null, min: 1, max: 100 }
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
// fromYear: '' = the first version; '2027-28' = PSOs / PEOs changed from that academic year on (set when the year's
// statements are verified). The version for a year = the latest one whose fromYear <= that year.
const departmentOutcomesSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  outcomeSet: { type: ObjectId, ref: 'OutcomeSet', required: true },
  fromYear: { type: String, default: '' },
  outcomes: { type: [outcomeSchema], default: [] }         // type PSO or PEO
}, { timestamps: true });
departmentOutcomesSchema.index({ department: 1, outcomeSet: 1, fromYear: 1 }, { unique: true });
departmentOutcomesSchema.plugin(tracked, { name: 'DepartmentOutcomes' });

// ---------- Statements of one academic year (vision, mission, PEOs, PSOs and the PO set) ----------
// QAR / SAR work of a year uses these. A new year starts as a copy of the previous one; the department admin, HoD or
// IQAC coordinator checks them and marks them verified. Verifying writes changed PSOs / PEOs as a new version of the
// department's outcomes (from that year), so the OBE course files of that year and later use them.
const yearStatementsSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  cay: { type: String, required: true },                   // '2026-27'
  instVision: { type: String, default: '' },
  instMission: { type: String, default: '' },              // one point per line
  deptVision: { type: String, default: '' },
  deptMission: { type: String, default: '' },
  outcomeSet: { type: ObjectId, ref: 'OutcomeSet', default: null },   // the POs (NBA set) of the year
  peos: { type: [new mongoose.Schema({ code: String, statement: String }, { _id: false })], default: [] },
  psos: { type: [new mongoose.Schema({ code: String, title: String, statement: String }, { _id: false })], default: [] },
  status: { type: String, enum: ['draft', 'verified'], default: 'draft' },
  copiedFrom: { type: String, default: '' },               // the year it was copied from
  verifiedBy: { type: ObjectId, ref: 'User', default: null },
  verifiedAt: { type: Date, default: null },
  history: { type: [new mongoose.Schema({ at: { type: Date, default: Date.now }, by: { type: ObjectId, ref: 'User' }, action: String, note: String }, { _id: false })], default: [] }
}, { timestamps: true, minimize: false });
yearStatementsSchema.index({ department: 1, cay: 1 }, { unique: true });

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
export const YearStatements = mongoose.model('YearStatements', yearStatementsSchema, 'yearstatements');
export const CourseCategory = mongoose.model('CourseCategory', courseCategorySchema, 'coursecategories');
export const Scheme = mongoose.model('Scheme', schemeSchema, 'schemes');
