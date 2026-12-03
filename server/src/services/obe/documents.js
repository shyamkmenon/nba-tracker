// Course documents (ported from app/lib/Uploads.php and public/course/docs.php): checks and names. No database.
import path from 'node:path';

export const DOC_TYPES = { syllabus: 'Syllabus', proposed_plan: 'Proposed course plan', actual_plan: 'Actual course plan' };
export const DIVISION_DOCS = ['proposed_plan', 'actual_plan'];

/** The reason a file is refused, or null if it is a good PDF. maxMb from the institution settings. */
export function pdfProblem(buffer, maxMb) {
  if (!buffer || !buffer.length) return 'Please choose a file.';
  if (buffer.length > maxMb * 1024 * 1024) return `The file is larger than ${maxMb} MB.`;
  if (buffer.length < 100) return 'The file is empty.';
  // check the real content, not just the name: PDF files start with "%PDF-"
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') return 'Only PDF files are accepted. Save the document as PDF and upload again.';
  return null;
}

/** The name shown for the file: letters, digits, . - _ space and brackets; at most 180 characters. */
export function safeName(name) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  const clean = [...base.replace(/[^\p{L}\p{N}_.\- ()]+/gu, '_')].slice(0, 180).join('');
  return clean || 'document.pdf';
}

/** 1.4 MB / 230 KB (Uploads.php human_size). */
export function humanSize(b) {
  if (b >= 1048576) return `${Math.round((b / 1048576) * 10) / 10} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

/**
 * The division a page works on (Divisions.php current_division): the one asked for if it exists,
 * else the one used last, else the user's first division, else the first division.
 */
export function currentDivision(all, mine, wanted, last) {
  const w = String(wanted ?? '').trim().toUpperCase();
  if (w && all.includes(w)) return w;
  if (last && all.includes(last)) return last;
  return mine[0] ?? all[0] ?? null;
}
