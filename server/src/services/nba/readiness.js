// Visit readiness: the checks of one sub-criterion (used by /api/sar/readiness).
import { MIN_NARRATIVE_WORDS, words } from './workspace.js';

/** Does a data form hold anything at all? (numbers or rows in any year) */
export function hasData(run) {
  return (run?.sections || []).some((sec) => Object.values(sec.values || {}).some((y) => Object.values(y || {}).some((x) => (Array.isArray(x) ? x.length > 0 : x !== null && x !== undefined && x !== ''))));
}

/**
 * The checks of one sub-criterion. Each check: { key, ok, text } — text says what to do when it fails.
 * sub: { owner, status, narrative, formula (parts waiting for data), form (has a data form), data (anything entered),
 *        complete (every part has marks), evidence (linked), verifiedEvidence, obe (OBE-filled), obeCourses }
 */
export function checksOf(sub) {
  const out = [
    { key: 'owner', ok: Boolean(sub.owner), text: 'Give it an owner' },
    { key: 'data', ok: sub.obe ? sub.obeCourses > 0 : (!sub.form || (sub.data && !sub.formula)), text: sub.obe ? 'Complete the OBE course files of the CAY' : (sub.formula ? 'Complete the data form (the formula is waiting for numbers)' : 'Enter the data form') },
    { key: 'marks', ok: sub.complete, text: 'Give the expected marks of every part' },
    { key: 'answer', ok: words(sub.narrative) >= MIN_NARRATIVE_WORDS, text: `Write the answer (at least ${MIN_NARRATIVE_WORDS} words)` },
    sub.records?.total
      ? { key: 'evidence', ok: sub.records.notSet === 0 && (sub.records.available > 0 || sub.evidence > 0), text: sub.records.notSet ? `Set the status of ${sub.records.notSet} record(s) in "Documents and records"` : 'Upload or locate at least one record' }
      : { key: 'evidence', ok: sub.evidence > 0, text: 'Attach evidence' },
    { key: 'verified', ok: sub.status === 'verified', text: sub.status === 'submitted' ? 'Verify it (waiting for the reviewer)' : 'Submit it for verification' }
  ];
  return out;
}

