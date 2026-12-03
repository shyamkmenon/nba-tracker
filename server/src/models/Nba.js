// The NBA structure, stored as data so coordinators can change it without code:
// criteria (C1..C9 and sub-criteria), rubric items (parts A, B, C ...), evidence files (P.1..P.28, I.1..I.10).
import mongoose from 'mongoose';
import { tracked } from './plugins/tracked.js';

export const SCORING_TYPES = ['FORMULA', 'COUNT_SLAB', 'EVIDENCE', 'COMPUTED_EVIDENCE'];

const criterionSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, trim: true },  // "C2" or "2.2"
  title: { type: String, required: true },
  level: { type: String, enum: ['criterion', 'sub'], required: true },
  parentCode: { type: String, default: null },                        // "C2" for "2.2"
  maxMarks: { type: Number, required: true, min: 0 },
  order: { type: Number, default: 0 },
  guideline: { type: String, default: '' },                           // what the evaluator looks at
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
criterionSchema.plugin(tracked, { name: 'Criterion' });

const rubricItemSchema = new mongoose.Schema({
  criterionCode: { type: String, required: true, index: true },       // "2.2"
  part: { type: String, required: true },                             // "A", "B" or "-" if no parts
  description: { type: String, required: true },
  marks: { type: Number, required: true, min: 0 },
  scoringType: { type: String, enum: SCORING_TYPES, default: 'EVIDENCE' },
  evidenceFiles: { type: [String], default: [] },                     // ["P.8"]
  ownerRole: { type: String, default: '' },
  timing: { type: String, default: '' }
}, { timestamps: true });
rubricItemSchema.index({ criterionCode: 1, part: 1 }, { unique: true });
rubricItemSchema.plugin(tracked, { name: 'RubricItem' });

const evidenceFileSchema = new mongoose.Schema({
  fileNo: { type: String, required: true, unique: true },             // "P.13"
  level: { type: String, enum: ['PROGRAMME', 'INSTITUTE'], required: true },
  name: { type: String, required: true },
  criteriaFed: { type: String, default: '' }
}, { timestamps: true });
evidenceFileSchema.plugin(tracked, { name: 'EvidenceFile' });

export const Criterion = mongoose.model('Criterion', criterionSchema, 'criteria');
export const RubricItem = mongoose.model('RubricItem', rubricItemSchema, 'rubricitems');
export const EvidenceFile = mongoose.model('EvidenceFile', evidenceFileSchema, 'evidencefiles');
