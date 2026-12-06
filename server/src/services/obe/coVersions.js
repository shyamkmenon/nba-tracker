// Frozen COs. Once the COs of a course file are approved (by the course coordinator's reviewer: HoD / PC / OBE
// coordinator / department admin), they are frozen for that course code from that academic year on: the course files
// of the same and later years take these COs and cannot change them. To revise them (a new syllabus), the PC opens a
// new version from a later year (or the same year) with a reason; approving that year's COs freezes the new version.
// Years before a version's fromYear keep the older version.
import mongoose from 'mongoose';
import { CourseCoVersion, Offering, AcademicYear } from '../../models/index.js';

import { versionFor, coLockOf, sameCos } from './versionRules.js';

export { versionFor, coLockOf, sameCos };
const S = (x) => String(x?._id ?? x ?? '');

/** The offering's COs with the frozen statements put in, keeping each CO's id (so its mappings stay). */
export function withFrozenCos(offCos = [], version) {
  const byNo = Object.fromEntries((offCos || []).map((c) => [c.coNo, c]));
  return version.cos.map((v) => ({
    _id: byNo[v.coNo]?._id || new mongoose.Types.ObjectId(),
    coNo: v.coNo, statement: v.statement, bloom: v.bloom || '', kLevel: v.kLevel || '',
    wks: byNo[v.coNo]?.wks?.length ? byNo[v.coNo].wks : (v.wks || [])
  }));
}

const plain = (cos) => (cos || []).map((c) => ({ coNo: c.coNo, statement: c.statement || '', bloom: c.bloom || '', kLevel: c.kLevel || '', wks: c.wks || [] }));

async function yearLabel(off) {
  if (off.academicYear?.label) return off.academicYear.label;
  return (await AcademicYear.findById(off.academicYear).select('label').lean())?.label || '';
}

/**
 * Loading a course file: if a frozen version is in force for its year, put the frozen COs in (when different) and mark
 * the COs step approved. Returns { locked, version, message, changed }.
 */
export async function applyFrozen(off) {
  const year = await yearLabel(off);
  const versions = await CourseCoVersion.find({ course: off.course?._id || off.course }).lean();
  const lock = coLockOf(versions, year);
  if (!lock.locked) return { ...lock, year, versions };
  let changed = false;
  if (!sameCos(plain(off.cos), lock.version.cos)) {
    off.cos = withFrozenCos(off.cos, lock.version);
    changed = true;
  }
  const row = (off.checklist || []).find((r) => r.akey === 'cos');
  if (!row || row.status !== 'approved') {
    const v = { akey: 'cos', status: 'approved', remarks: `Frozen COs from ${lock.version.fromYear}`, updatedBy: lock.version.approvedBy || null, updatedAt: new Date() };
    if (row) Object.assign(row, v); else (off.checklist = off.checklist || []).push(v);
    changed = true;
  }
  if (changed) await Offering.updateOne({ _id: off._id }, { $set: { cos: off.cos, checklist: off.checklist } });
  return { ...lock, year, versions, changed };
}

/** After a review: when the COs step of a course file is approved, freeze them for its course from its year. */
export async function freezeIfApproved(off, userId) {
  const row = (off.checklist || []).find((r) => r.akey === 'cos');
  if (row?.status !== 'approved' || !(off.cos || []).length) return null;
  const year = await yearLabel(off);
  const course = off.course?._id || off.course;
  const versions = await CourseCoVersion.find({ course }).lean();
  const cur = versionFor(versions, year);
  if (cur && cur.status === 'frozen') return null;                 // the COs already came from a frozen version
  const doc = { course, fromYear: year, status: 'frozen', cos: plain(off.cos), sourceOffering: off._id, approvedBy: userId, approvedAt: new Date() };
  if (cur && cur.status === 'open' && cur.fromYear === year) await CourseCoVersion.updateOne({ _id: cur._id }, { $set: doc });
  else await CourseCoVersion.updateOne({ course, fromYear: year }, { $set: doc }, { upsert: true });
  return year;
}

/**
 * The PC opens a new CO version from this course file's year (with a reason): its COs can be changed again; the COs
 * step goes back to the coordinator as "returned". Earlier years keep their versions.
 */
export async function openVersion(off, userId, reason) {
  const year = await yearLabel(off);
  const course = off.course?._id || off.course;
  await CourseCoVersion.updateOne({ course, fromYear: year }, {
    $set: { status: 'open', reason, openedBy: userId, openedAt: new Date() },
    $setOnInsert: { cos: plain(off.cos), sourceOffering: off._id }
  }, { upsert: true });
  const row = (off.checklist || []).find((r) => r.akey === 'cos');
  const v = { akey: 'cos', status: 'returned', remarks: `New CO version opened from ${year}: ${reason}`, updatedBy: userId, updatedAt: new Date() };
  if (row) Object.assign(row, v); else (off.checklist = off.checklist || []).push(v);
  await Offering.updateOne({ _id: off._id }, { $set: { checklist: off.checklist } });
  return year;
}

/** Versions of a course for the course file page (newest first). */
export async function versionsOf(courseId) {
  const vs = await CourseCoVersion.find({ course: courseId }).sort({ fromYear: -1 }).populate('approvedBy', 'name').populate('openedBy', 'name').lean();
  return vs.map((v) => ({ fromYear: v.fromYear, status: v.status, count: v.cos.length, approvedBy: v.approvedBy?.name || '', approvedAt: v.approvedAt, reason: v.reason, openedBy: v.openedBy?.name || '', openedAt: v.openedAt }));
}

export { S as idText };
