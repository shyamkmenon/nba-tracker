// The department's students list and the class list of a course file.
// The PC / HoD upload the list (Roll No, SR No, Register No, Name, Batch, Division …). A course file of a core course
// takes its class list from it: the students of its batch, each in their own division (all of them when the course
// has one division). Electives (program / open electives) keep the students their marks files bring.
import { Offering, Student } from '../../models/index.js';

const S = (x) => String(x?._id ?? x ?? '');
export const ELECTIVE_COMPONENTS = ['pe', 'oe'];
export const isElective = (course) => ELECTIVE_COMPONENTS.includes(course?.courseType?.component);

/** "2025", "2025-29", "2025 - 2029" → "2025-2029"; anything else is kept as written. */
export function normBatch(v) {
  const t = String(v ?? '').trim();
  let m = /^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/.exec(t);
  if (m) { const a = Number(m[1]); const b = m[2].length === 2 ? Math.floor(a / 100) * 100 + Number(m[2]) : Number(m[2]); return `${a}-${b}`; }
  m = /^(\d{4})$/.exec(t);
  if (m) return `${m[1]}-${Number(m[1]) + 4}`;
  return t;
}

/** The batch of a course offering: as set on the offering, else from the academic year and the semester. */
export function batchOf(off) {
  if (off.batch) return normBatch(off.batch);
  const start = parseInt(String(off.academicYear?.label || ''), 10);
  if (!start || !off.semesterNo) return '';
  const joined = start - Math.floor((Number(off.semesterNo) - 1) / 2);
  return `${joined}-${joined + 4}`;
}

/** "A", "CSE A", "S3 CSE-B", "Div C" → the division letter; '' when none. */
export function normDivision(v) {
  const m = /([A-Za-z])\s*$/.exec(String(v ?? '').trim());
  return m ? m[1].toUpperCase() : '';
}

/** Class-list order: roll number (as a number when it is one), then register number. */
export function byRoll(a, b) {
  const ra = String(a.rollNo || ''); const rb = String(b.rollNo || '');
  if (ra && rb && ra !== rb) {
    const na = Number(ra); const nb = Number(rb);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return ra.localeCompare(rb, undefined, { numeric: true });
  }
  if (ra && !rb) return -1;
  if (!ra && rb) return 1;
  return String(a.regNo).localeCompare(String(b.regNo), undefined, { numeric: true });
}

/**
 * Adds the students of the department's list to a core course's class list (never removes or moves anyone).
 * off: the offering as loaded (course.courseType populated, academicYear.label). Returns how many were added.
 */
export async function syncRoster(off) {
  if (off.isLocked || isElective(off.course)) return 0;
  const letters = (off.divisions || []).map((d) => d.letter);
  const batch = batchOf(off);
  if (!letters.length || !batch) return 0;
  const list = await Student.find({ department: off.department, batch, status: { $ne: 'left' } }).select('_id division').lean();
  if (!list.length) return 0;
  const have = new Set((off.students || []).map((s) => S(s.student)));
  const add = [];
  for (const s of list) {
    if (have.has(S(s._id))) continue;
    const div = letters.length === 1 ? letters[0] : (letters.includes(s.division) ? s.division : null);
    if (div) add.push({ student: s._id, division: div });
  }
  if (!add.length) return 0;
  await Offering.updateOne({ _id: off._id }, { $addToSet: { students: { $each: add } } });
  off.students = [...(off.students || []), ...add];
  return add.length;
}

// ------------------------------------------------------------------ the list file

export const LIST_COLUMNS = ['Sl. No', 'Roll No', 'SR No', 'Register No', 'Name', 'Batch', 'Division', 'Entry', 'Email', 'Phone'];

/** Which field a heading means (order matters: "Admission type" is entry, "Admission no" is the SR number). */
const HEADS = [
  ['sl', /^(sl|s)\.?\s*no\.?$|^serial|^sl\.?\s*number/],
  ['rollNo', /roll/],
  ['entry', /entry|lateral|admission\s*type|^type$/],
  ['batch', /batch|year\s*of\s*(admission|joining)|admission\s*year|joining\s*year/],
  ['srNo', /^sr\b|^sr\.|sr\s*(no|number)|admission\s*(no|number)|adm\.?\s*no|^admn/],
  ['regNo', /reg|university|ktu|^uni/],
  ['name', /name/],
  ['division', /^div|division|section|^class$/],
  ['email', /mail/],
  ['phone', /phone|mobile|contact/],
  ['status', /status/]
];
const fieldOf = (h) => { const t = String(h ?? '').trim().toLowerCase(); return t ? HEADS.find(([, re]) => re.test(t))?.[0] ?? null : null; };

/**
 * Rows of the students list → { rows: [{ regNo, name, rollNo, srNo, batch, division, entry, email, phone, status }], skipped, columns }.
 * The first row must be headings (any order; Sl. No and unknown columns are ignored).
 */
export function parseStudentRows(rows, defaults = {}) {
  const at = rows.findIndex((cells) => (cells || []).some((c) => fieldOf(c) === 'regNo') && (cells || []).some((c) => fieldOf(c) === 'name'));
  if (at < 0) return { rows: [], skipped: [], columns: [], error: 'The file needs a heading row with at least "Register No" and "Name".' };
  const idx = {};
  rows[at].forEach((h, i) => { const f = fieldOf(h); if (f && f !== 'sl' && idx[f] === undefined) idx[f] = i; });
  const out = []; const skipped = []; const seen = new Set();
  for (let r = at + 1; r < rows.length; r++) {
    const cells = rows[r] || [];
    const get = (f) => (idx[f] === undefined ? '' : String(cells[idx[f]] ?? '').trim());
    const regNo = get('regNo').toUpperCase().replace(/\s+/g, '');
    const name = get('name').replace(/\s+/g, ' ');
    if (!regNo && !name) continue;
    if (!regNo) { skipped.push(`${name} (no register number)`); continue; }
    if (!name) { skipped.push(`${regNo} (no name)`); continue; }
    if (seen.has(regNo)) { skipped.push(`${regNo} (twice in the file)`); continue; }
    seen.add(regNo);
    const e = get('entry').toLowerCase();
    const st = get('status').toLowerCase();
    out.push({
      regNo, name,
      rollNo: get('rollNo'), srNo: get('srNo'),
      batch: normBatch(get('batch') || defaults.batch || ''),
      division: normDivision(get('division') || defaults.division || ''),
      entry: /^l|lateral|let/.test(e) ? 'lateral' : 'regular',
      email: get('email').toLowerCase(), phone: get('phone'),
      status: /left|discontinu|tc|inactive|dropped/.test(st) ? 'left' : 'active'
    });
  }
  return { rows: out, skipped, columns: Object.keys(idx) };
}
