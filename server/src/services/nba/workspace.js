// Rules of a criterion workspace: who may change it, and how its status moves.
//
//   not_started → draft (first save) → submitted (owner) → verified (reviewer)
//                                         ↘ returned (reviewer, with a remark) → submitted again …
// A submitted or verified workspace is locked; the reviewer returns it to open it again.
const words = (t) => (String(t || '').trim() ? String(t).trim().split(/\s+/).length : 0);
export const MIN_NARRATIVE_WORDS = 25;

export const STATUS_TEXT = { not_started: 'Not started', draft: 'In progress', submitted: 'Submitted', verified: 'Verified', returned: 'Returned' };
export const isLockedStatus = (s) => s === 'submitted' || s === 'verified';

/**
 * Is this user one who fills the workspace? The owner, and the coordinator of its criterion (R2); when nobody owns
 * it yet, also the reviewers.
 */
export function isEditor(ws, userId, isReviewer, isCoordinator = false) {
  const owner = ws?.owner ? String(ws.owner._id ?? ws.owner) : null;
  if (isCoordinator) return true;
  return owner ? owner === String(userId) : Boolean(isReviewer);
}

export function canEdit(ws, userId, isReviewer, isCoordinator = false) {
  return isEditor(ws, userId, isReviewer, isCoordinator) && !isLockedStatus(ws?.status || 'not_started');
}

/** Problems that stop a submission (empty list = may submit). */
export function submitProblems({ parts, partMarks, computedParts, narrative, needsNarrative = true, bands = {}, checkMarks = true, checkData = true }) {
  const out = [];
  if (!checkMarks) parts = checkData ? parts.filter((p) => Object.prototype.hasOwnProperty.call(computedParts || {}, p.part)) : [];
  const self = Object.fromEntries((partMarks || []).map((p) => [p.part, p.marks]));
  const byFormula = (p) => Object.prototype.hasOwnProperty.call(computedParts || {}, p.part);
  const missing = parts.filter((p) => !byFormula(p) && (self[p.part] === null || self[p.part] === undefined));
  if (checkMarks && missing.length) out.push(`Give the expected marks for part${missing.length > 1 ? 's' : ''} ${missing.map((p) => p.part).join(', ')}.`);
  const outside = parts.filter((p) => bands[p.part] && self[p.part] !== null && self[p.part] !== undefined && (self[p.part] < bands[p.part][0] || self[p.part] > bands[p.part][1]));
  if (checkMarks) for (const p of outside) out.push(`Part ${p.part}: the data puts the marks between ${bands[p.part][0]} and ${bands[p.part][1]}; you gave ${self[p.part]}.`);
  const waiting = parts.filter((p) => byFormula(p) && (computedParts[p.part] === null || computedParts[p.part] === undefined));
  if (checkData && waiting.length) out.push('Complete the data form, so that the marks can be worked out.');
  if (needsNarrative && words(narrative) < MIN_NARRATIVE_WORDS) out.push(`Write the answer for the SAR / QAR (at least ${MIN_NARRATIVE_WORDS} words; now ${words(narrative)}).`);
  return out;
}

/** Which optional sections of a workspace the department shows (R7): default all hidden. */
export const VIEW_DEFAULT = { nba: false, data: false, marks: false };
export const cleanView = (v) => ({ nba: Boolean(v?.nba), data: Boolean(v?.data), marks: Boolean(v?.marks) });

/** The next status after an action, or an error message. */
export function nextStatus(current, action, { remark = '' } = {}) {
  const s = current || 'not_started';
  switch (action) {
    case 'save': return isLockedStatus(s) ? { error: 'This workspace is submitted, so it is locked. Ask the reviewer to return it.' } : { status: s === 'not_started' ? 'draft' : s };
    case 'submit': return isLockedStatus(s) ? { error: 'Already submitted.' } : { status: 'submitted' };
    case 'verify': return s === 'submitted' ? { status: 'verified' } : { error: 'Only a submitted workspace can be verified.' };
    case 'return':
      if (!isLockedStatus(s)) return { error: 'Only a submitted or verified workspace can be returned.' };
      if (words(remark) < 3) return { error: 'Write a remark (a few words) saying what to correct.' };
      return { status: 'returned' };
    default: return { error: 'Unknown action.' };
  }
}
export { words };
