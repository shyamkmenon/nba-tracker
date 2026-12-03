import mongoose from 'mongoose';
import { ALL_ROLES } from '../utils/roles.js';
import { tracked } from './plugins/tracked.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  roles: { type: [{ type: String, enum: ALL_ROLES }], default: ['faculty'] },
  // Job titles that decide which tasks the user gets, e.g. "Project coordinator", "Placement coordinator".
  duties: { type: [String], default: [] },
  department: { type: String, default: 'CSE' },             // NBA Tracker: department label
  departmentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null }, // OBE: the department record
  designation: { type: String, enum: ['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other'], default: 'Assistant Professor' },
  qualification: { type: String, default: '' },
  hasPhD: { type: Boolean, default: false },
  joiningDate: { type: Date },
  // NBA faculty profile (SAR Table 5A), kept up to date by the faculty member in the semester report
  nbaProfile: {
    pan: { type: String, default: '' },
    apaarId: { type: String, default: '' },
    highestDegree: { type: String, enum: ['', 'Ph.D.', 'M.Tech / M.E.', 'Other PG', 'UG'], default: '' },
    university: { type: String, default: '' },
    specialization: { type: String, default: '' },
    designationAtJoining: { type: String, default: '' },
    designatedOn: { type: Date, default: null },          // date the present designation was given
    phdOn: { type: Date, default: null },                 // date the Ph.D. was awarded (so past years count it right)
    association: { type: String, enum: ['', 'Regular', 'Contractual'], default: '' },
    contractType: { type: String, enum: ['', 'Full time', 'Part time'], default: '' },
    firstYearOnly: { type: Boolean, default: false },     // 100% teaching load in first-year courses (FF in 5.1)
    leftOn: { type: Date, default: null },
    updatedAt: { type: Date, default: null }
  },
  isActive: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  lastLoginAt: { type: Date }
}, { timestamps: true });

userSchema.set('toJSON', {
  transform: (_doc, ret) => { delete ret.passwordHash; delete ret.__v; return ret; }
});

userSchema.plugin(tracked, { name: 'User' });

export const User = mongoose.model('User', userSchema);
