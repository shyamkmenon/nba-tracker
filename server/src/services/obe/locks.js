// Submitted course-level steps are locked (point 10 of the review): once the course details, COs, mappings and
// justifications are submitted, they cannot be changed until the HoD / PC unlocks them on request. Pure.
import { statusOf } from './checklist.js';

/** Pages whose steps lock on submission, and their checklist keys. */
export const LOCK_PAGES = {
  details: ['course_info', 'cos'],
  wk: ['co_wk'],
  po: ['co_pi_po'],
  pso: ['co_pi_pso'],
  justify: ['justification']
};
export const LOCK_KEYS = Object.values(LOCK_PAGES).flat();
const LOCKED = ['submitted', 'approved'];

/** Is this step locked now? */
export const isLocked = (off, akey) => LOCK_KEYS.includes(akey) && LOCKED.includes(statusOf(off, akey));

/** { page: true | false } for the lockable pages. */
export const lockedPages = (off) => Object.fromEntries(Object.entries(LOCK_PAGES).map(([p, keys]) => [p, keys.some((k) => isLocked(off, k))]));

/** The message for a locked page. */
export const LOCK_MESSAGE = 'This step was submitted and is locked. To make a correction, send a request to the HoD or programme coordinator from this page; they will unlock it.';

/** Open unlock requests of an offering. */
export const openRequests = (off) => (off.unlockRequests || []).filter((r) => r.status === 'open');

/** Validate a request: the page must be lockable and locked, and the reason at least 3 words. Returns an error or null. */
export function requestProblem(off, page, reason) {
  if (!LOCK_PAGES[page]) return 'This step cannot be locked.';
  if (!LOCK_PAGES[page].some((k) => isLocked(off, k))) return 'This step is not locked; you can change it now.';
  if (String(reason ?? '').trim().split(/\s+/).filter(Boolean).length < 3) return 'Write what you want to correct (a few words).';
  if (openRequests(off).some((r) => r.page === page)) return 'A request for this step is already waiting for the HoD / PC.';
  return null;
}
