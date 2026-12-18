// OBE module, department level: streams, courses and course offerings (one course file per course and year).
// COs, mappings, documents, assessments and attainment are added to offerings in later steps (O4–O7).
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

const { ObjectId, Mixed } = mongoose.Schema.Types;
const live = { partialFilterExpression: { isDeleted: false } };   // archived records do not block a new one

// ---------- Streams: groups of courses (B.Tech core, a minor, honours …) ----------
const streamSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true, index: true },
  code: { type: String, required: true, uppercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
streamSchema.index({ department: 1, code: 1 }, { unique: true, ...live });
streamSchema.plugin(tracked, { name: 'Stream' });

// ---------- Courses: the catalogue entry (does not change each year) ----------
const courseSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true, index: true },
  code: { type: String, required: true, uppercase: true, trim: true },     // 24CSR504
  name: { type: String, required: true, trim: true },
  category: { type: ObjectId, ref: 'CourseCategory', required: true },
  scheme: { type: ObjectId, ref: 'Scheme', default: null },
  stream: { type: ObjectId, ref: 'Stream', default: null },
  semesterNo: { type: Number, min: 1, max: 8, required: true },
  courseType: { type: ObjectId, ref: 'CourseType', default: null },       // BSC, PCC, PCC-PBL, ESC, PCL …
  L: { type: Number, default: null, min: 0 },                              // lecture hours a week
  T: { type: Number, default: null, min: 0 },                              // tutorial
  P: { type: Number, default: null, min: 0 },                              // practical
  R: { type: Number, default: null, min: 0 },                              // project
  credits: { type: Number, default: null, min: 0 },
  hoursPerWeek: { type: Number, default: null, min: 0 },                   // contact hours a week
  ciaMarks: { type: Number, default: null, min: 0 },                       // continuous internal assessment
  eseMarks: { type: Number, default: null, min: 0 },                       // end semester examination
  ltpc: { type: String, default: '' },                                     // shown as L-T-P-R, e.g. 3-1-0-0 (kept in step)
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
courseSchema.index({ department: 1, code: 1, scheme: 1 }, { unique: true, ...live });
courseSchema.plugin(tracked, { name: 'Course' });

// ---------- Course types (the curriculum classification, kept for the whole institution) ----------
// component = the curriculum component of SAR 1.2.3 the type counts towards.
export const COMPONENT_KEYS = ['bs', 'be', 'hss', 'pc', 'pe', 'oe', 'proj', 'intern', 'other'];
const courseTypeSchema = new mongoose.Schema({
  code: { type: String, required: true, uppercase: true, trim: true },     // PCC-PBL
  name: { type: String, required: true, trim: true },                      // Program Core Course with Project-Based Learning
  component: { type: String, enum: COMPONENT_KEYS, default: 'other' },
  description: { type: String, default: '' },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
courseTypeSchema.index({ code: 1 }, { unique: true, ...live });
courseTypeSchema.plugin(tracked, { name: 'CourseType' });

// ---------- CO versions: the approved COs of a course code, frozen from one academic year on ----------
// The version in force for a year = the latest one whose fromYear <= that year. status 'open' = the PC has opened a new
// version (with a reason); the course file of fromYear may then change its COs, and approving them freezes it.
const coVersionSchema = new mongoose.Schema({
  course: { type: ObjectId, ref: 'Course', required: true, index: true },
  fromYear: { type: String, required: true },                              // '2026-27'
  status: { type: String, enum: ['frozen', 'open'], default: 'frozen' },
  cos: { type: [new mongoose.Schema({ coNo: Number, statement: String, bloom: String, kLevel: String, wks: [String] }, { _id: false })], default: [] },
  sourceOffering: { type: ObjectId, ref: 'Offering', default: null },
  approvedBy: { type: ObjectId, ref: 'User', default: null },
  approvedAt: { type: Date, default: null },
  reason: { type: String, default: '' },                                   // why a new version was opened
  openedBy: { type: ObjectId, ref: 'User', default: null },
  openedAt: { type: Date, default: null }
}, { timestamps: true });
coVersionSchema.index({ course: 1, fromYear: 1 }, { unique: true });

// ---------- Course offerings ----------
const divisionSchema = new mongoose.Schema({
  letter: { type: String, required: true },                     // A, B, C …
  faculty: { type: ObjectId, ref: 'User', default: null }       // null = nobody yet
}, { _id: false });

const checkSchema = new mongoose.Schema({
  akey: { type: String, required: true },
  status: { type: String, enum: ['not_started', 'in_progress', 'submitted', 'approved', 'returned'], default: 'not_started' },
  remarks: { type: String, default: null },
  updatedBy: { type: ObjectId, ref: 'User', default: null },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

const divisionCheckSchema = new mongoose.Schema({ division: { type: String, required: true } }, { _id: false });
divisionCheckSchema.add(checkSchema);

// A course outcome (CO1..CO6) with its CO-WK ticks (WK codes)
const coSchema = new mongoose.Schema({
  coNo: { type: Number, min: 1, max: 6, required: true },
  statement: { type: String, default: '' },
  bloom: { type: String, default: '' },
  kLevel: { type: String, default: '' },
  wks: { type: [String], default: [] }
});

const offeringSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true, index: true },
  course: { type: ObjectId, ref: 'Course', required: true },
  academicYear: { type: ObjectId, ref: 'AcademicYear', required: true, index: true },
  semesterNo: { type: Number, min: 1, max: 8, required: true },
  term: { type: String, enum: ['odd', 'even'], required: true },
  batch: { type: String, default: '' },                         // 2024-2028
  outcomeSet: { type: ObjectId, ref: 'OutcomeSet', required: true },
  category: { type: ObjectId, ref: 'CourseCategory', required: true }, // copied from the course
  templateSnapshot: { type: Mixed, default: null },             // frozen when attainment is first run (O7)
  isLocked: { type: Boolean, default: false },
  divisions: { type: [divisionSchema], default: [] },
  coordinator: { type: ObjectId, ref: 'User', default: null },
  checklist: { type: [checkSchema], default: [] },
  divisionChecklist: { type: [divisionCheckSchema], default: [] },
  cos: { type: [coSchema], default: [] },
  // requests to unlock a submitted step for a correction (course details, COs, mappings, justification)
  unlockRequests: { type: [new mongoose.Schema({
    page: String, akeys: [String], reason: String, by: { type: ObjectId, ref: 'User' }, at: { type: Date, default: Date.now },
    status: { type: String, enum: ['open', 'done', 'declined'], default: 'open' }, doneBy: { type: ObjectId, ref: 'User', default: null }, doneAt: Date, note: String
  })], default: [] },
  // students of the course file and the division each is in (filled from the marks files)
  students: { type: [new mongoose.Schema({ student: { type: ObjectId, ref: 'Student', required: true }, division: { type: String, required: true } }, { _id: false })], default: [] },
  // internal (CIA) marks sheet: { attendanceMax, graceMax, attendance: { studentId: mark }, grace: { studentId: mark } }
  cia: { type: Mixed, default: null },
  // CO cut-offs of this course: { coNo: % }; a CO not listed uses the department's (or the institution's) cut-off
  coCutoffs: { type: Mixed, default: null }
}, { timestamps: true, minimize: false });
offeringSchema.index({ course: 1, academicYear: 1 }, { unique: true, ...live });
offeringSchema.index({ 'divisions.faculty': 1 });
offeringSchema.index({ coordinator: 1 });
offeringSchema.plugin(tracked, { name: 'Offering' });

// ---------- CO-PO / CO-PSO mapping: one cell per CO x outcome ----------
// piIds = the ticked PIs ("y"); strength = % of the outcome's PIs; value = 1/2/3 or null; the faculty's justification.
const coMappingSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  coId: { type: ObjectId, required: true },
  outcomeId: { type: ObjectId, required: true },
  piIds: { type: [ObjectId], default: [] },
  strength: { type: Number, default: 0 },
  value: { type: Number, default: null },
  justification: { type: String, default: null }
}, { timestamps: true });
coMappingSchema.index({ offering: 1, coId: 1, outcomeId: 1 }, { unique: true });
coMappingSchema.index({ outcomeId: 1 });
coMappingSchema.index({ piIds: 1 });

// ---------- Course documents: syllabus (one per course), proposed and actual plans (one per division) ----------
// Every upload is kept; the newest of each (offering, docType, division) is current. Files in GridFS bucket "coursefiles".
const courseDocumentSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  docType: { type: String, enum: ['syllabus', 'proposed_plan', 'actual_plan', 'question_paper', 'answer_key', 'lms_csv', 'other'], required: true },
  division: { type: String, default: null },
  assessment: { type: ObjectId, default: null },
  title: { type: String, default: '' },           // appendix documents (docType 'other'): the title shown in the course file's index
  originalName: { type: String, required: true },
  storageId: { type: ObjectId, required: true },
  mimeType: { type: String, default: 'application/pdf' },
  size: { type: Number, default: 0 },
  versionNo: { type: Number, default: 1 },
  isCurrent: { type: Boolean, default: true },
  uploadedBy: { type: ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now }
}, { timestamps: true });
courseDocumentSchema.index({ offering: 1, docType: 1, division: 1, versionNo: -1 });
courseDocumentSchema.plugin(tracked, { name: 'CourseDocument' });

// ---------- Students (by register number) ----------
// The department's students list (PC / HoD upload it): a course file of a core course takes its class list from here,
// by batch and division. Students first seen in a marks file have only regNo and name.
const studentSchema = new mongoose.Schema({
  regNo: { type: String, required: true, unique: true, uppercase: true, trim: true },   // university register number
  name: { type: String, required: true, trim: true },
  batch: { type: String, default: '' },                                                 // 2025-2029 (year of joining S1)
  department: { type: ObjectId, ref: 'Department', default: null },
  rollNo: { type: String, default: '', trim: true },                                    // class roll number
  srNo: { type: String, default: '', trim: true },                                      // SR / admission number
  division: { type: String, default: '', uppercase: true, trim: true },                 // A, B, C …
  entry: { type: String, enum: ['regular', 'lateral'], default: 'regular' },
  email: { type: String, default: '', trim: true, lowercase: true },
  phone: { type: String, default: '', trim: true },
  status: { type: String, enum: ['active', 'left'], default: 'active' }
}, { timestamps: true });
studentSchema.index({ department: 1, batch: 1, division: 1 });

// ---------- Assessments: internal exams, assignments, reviews … with their questions ----------
const itemSchema = new mongoose.Schema({
  qno: { type: String, required: true },          // 6a
  optionNo: { type: String, default: '' },        // 6  (main question, for choices)
  csvHeader: { type: String, default: null },     // the heading as the LMS wrote it
  maxMarks: { type: Number, required: true },
  group: { type: String, default: null },         // choice group A..F
  cos: { type: [Number], default: [] },           // CO numbers
  division: { type: String, default: null },      // null = common question paper; 'A' = only division A's question
  title: { type: String, default: '' },           // rubric kind: the experiment's / test's title
  rubricSet: { type: String, default: null },     // rubric kind: the key of the rubric this task is marked on
  coWeights: { type: mongoose.Schema.Types.Mixed, default: null } // a task on several COs: { coNo: % } adding up to 100 (null = each CO fully)
});
const assessmentSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true, index: true },
  componentKey: { type: String, required: true }, // the tool of the template (e.g. internal_exam_1, assignment)
  // common: one question paper for all divisions, set up by the coordinator (internal exams).
  // division: the coordinator fixes the COs (and weight); each division's faculty sets its own questions on them.
  mode: { type: String, enum: ['common', 'division'], default: 'common' },
  cos: { type: [Number], default: [] },           // division mode: the COs this assessment addresses
  // questions: a question paper (questions with COs and maximum marks, usually from the LMS file).
  // rubric: tasks (lab experiments, lab tests) each marked on the criteria of a rubric; see services/obe/rubric.js
  kind: { type: String, enum: ['questions', 'rubric'], default: 'questions' },
  rubric: { type: Mixed, default: null },         // rubric kind: { taskWord, sets, method, bestN, outOf, blankAsZero }
  outOf: { type: Number, default: null },         // internal marks: what this assessment is converted to (question kind)
  name: { type: String, required: true },
  seqNo: { type: Number, default: 1 },
  weight: { type: Number, default: null },        // null = the template's weight
  heldOn: { type: Date, default: null },
  maxTotal: { type: Number, default: null },
  status: { type: String, enum: ['draft', 'configured', 'marks_loaded', 'verified'], default: 'draft' },
  items: { type: [itemSchema], default: [] },
  groups: { type: [new mongoose.Schema({ label: String, answerCount: { type: Number, default: 1 }, division: { type: String, default: null } }, { _id: false })], default: [] },
  maxTotals: { type: Mixed, default: {} },        // division mode: { A: total, B: total }
  uploads: { type: [new mongoose.Schema({ division: String, uploadedBy: { type: ObjectId, ref: 'User' }, uploadedAt: Date, students: Number }, { _id: false })], default: [] },
  // rubric kind (project reviews …): the evaluation panel of each division, set by the PC / HoD:
  // { A: [{ id: 'v1a2b', name, user: userId | null }] }. Each evaluator marks; a student's mark is their average.
  panel: { type: Mixed, default: undefined }
}, { timestamps: true, minimize: false });
assessmentSchema.plugin(tracked, { name: 'Assessment' });

// ---------- Marks: one document per student per assessment; marks = { itemId: mark | null } ----------
const markSchema = new mongoose.Schema({
  assessment: { type: ObjectId, ref: 'Assessment', required: true },
  offering: { type: ObjectId, ref: 'Offering', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  marks: { type: Mixed, default: {} },
  rubric: { type: Mixed, default: {} },           // rubric kind: { itemId: { criterionKey: mark } }; marks holds each task's total
  panel: { type: Mixed, default: undefined }       // rubric kind with a panel: { evaluatorId: { itemId: { criterionKey: mark } } }; rubric = their average
}, { timestamps: true, minimize: false });
markSchema.index({ assessment: 1, student: 1 }, { unique: true });

// ---------- An uploaded LMS file waiting for the "check before saving" screen (removed after 6 hours) ----------
const uploadPreviewSchema = new mongoose.Schema({
  token: { type: String, required: true, unique: true },
  assessment: { type: ObjectId, required: true },
  user: { type: ObjectId, required: true },
  name: { type: String, required: true },
  data: { type: Buffer, required: true },
  kind: { type: String, default: 'marks' },       // marks | uni | survey
  meta: { type: Mixed, default: {} },             // survey: { tool }
  createdAt: { type: Date, default: Date.now, expires: 6 * 3600 }
});

// ---------- University result: theory grade, or the lab end-semester mark ----------
const universityResultSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  grade: { type: String, default: null },         // O, A+ … F, FE, AB
  mark: { type: Number, default: null },
  maxMark: { type: Number, default: null }
}, { timestamps: true });
universityResultSchema.index({ offering: 1, student: 1 }, { unique: true });

// ---------- Survey responses (course exit survey and other rating surveys): one per respondent ----------
const surveyResponseSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  division: { type: String, required: true },
  toolKey: { type: String, default: 'survey' },
  respondent: { type: String, default: null },    // "R5" (row of the file) or "count"
  ratings: { type: Mixed, default: {} }           // { coNo: 1..5 }
}, { timestamps: true, minimize: false });
surveyResponseSchema.index({ offering: 1, toolKey: 1, division: 1 });

// ---------- Attainment runs: every calculation is kept; one per scope (a division, or combined) is final ----------
const attainmentRunSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  runNo: { type: Number, required: true },        // #1, #2 … within the course file
  division: { type: String, default: null },      // null = all divisions together
  runBy: { type: ObjectId, ref: 'User', required: true },
  runAt: { type: Date, default: Date.now },
  rules: { type: Mixed, required: true },
  template: { type: Mixed, required: true },
  detail: { type: Mixed, required: true },        // everything the report needs
  isFinal: { type: Boolean, default: false },
  co: { type: [new mongoose.Schema({ coNo: Number, direct: Number, indirect: Number, final: Number }, { _id: false })], default: [] },
  outcomes: { type: [new mongoose.Schema({ outcomeId: ObjectId, code: String, target: Number, attained: Number }, { _id: false })], default: [] }
}, { timestamps: true, minimize: false });
attainmentRunSchema.index({ offering: 1, division: 1, runNo: -1 });

// ---------- Gap analysis: observation and action for each PO / PSO below target (outcome null = general) ----------
const improvementActionSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true, index: true },
  outcomeId: { type: ObjectId, default: null },
  code: { type: String, default: null },
  observation: { type: String, required: true },
  actionPlan: { type: String, default: null },
  createdBy: { type: ObjectId, ref: 'User', required: true }
}, { timestamps: true });

// ---------- Activity log of a course file (who did what, for the admin's review page) ----------
const obeLogSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'Offering', required: true },
  user: { type: ObjectId, ref: 'User', default: null },
  action: { type: String, required: true },
  detail: { type: String, default: '' }
}, { timestamps: { createdAt: true, updatedAt: false } });
obeLogSchema.index({ offering: 1, createdAt: -1 });

export const Stream = mongoose.model('Stream', streamSchema, 'streams');
export const Course = mongoose.model('Course', courseSchema, 'courses');
export const CourseType = mongoose.model('CourseType', courseTypeSchema, 'coursetypes');
export const CourseCoVersion = mongoose.model('CourseCoVersion', coVersionSchema, 'coursecoversions');
export const Offering = mongoose.model('Offering', offeringSchema, 'offerings');
export const CoMapping = mongoose.model('CoMapping', coMappingSchema, 'comappings');
export const CourseDocument = mongoose.model('CourseDocument', courseDocumentSchema, 'coursedocuments');
export const Student = mongoose.model('Student', studentSchema, 'students');
export const Assessment = mongoose.model('Assessment', assessmentSchema, 'assessments');
export const Mark = mongoose.model('Mark', markSchema, 'marks');
export const UploadPreview = mongoose.model('UploadPreview', uploadPreviewSchema, 'uploadpreviews');
export const UniversityResult = mongoose.model('UniversityResult', universityResultSchema, 'universityresults');
export const SurveyResponse = mongoose.model('SurveyResponse', surveyResponseSchema, 'surveyresponses');
export const AttainmentRun = mongoose.model('AttainmentRun', attainmentRunSchema, 'attainmentruns');
export const ImprovementAction = mongoose.model('ImprovementAction', improvementActionSchema, 'improvementactions');
export const ObeLog = mongoose.model('ObeLog', obeLogSchema, 'obelogs');
