// R6: audit schedules — pure rules.
//   - An assigned auditor can open and fill the evaluation only ON the audit date (in the college time zone), and only
//     until the audit is completed. Before the date the page says when it opens; after completion access ends.
//   - The audit is completed when the evaluation is finalised (an auditor confirms it).
import { isoDay } from '../../utils/dates.js';

const S = (x) => String(x?._id ?? x ?? '');

/** { assigned, open, readOnly, reason } for this user and schedule on this day. */
export function auditWindow(schedule, userId, today) {
  const assigned = Boolean(schedule && (schedule.auditors || []).some((a) => S(a) === S(userId)));
  if (!assigned) return { assigned: false, open: false, reason: 'You are not an auditor of this audit.' };
  if (schedule.status === 'cancelled') return { assigned, open: false, reason: 'This audit was cancelled.' };
  if (schedule.status === 'completed') return { assigned, open: false, revoked: true, reason: 'You completed this audit, so your access to it has ended. Your audit history keeps the result.' };
  if (!schedule.date) return { assigned, open: false, reason: 'The audit date is not set yet.' };
  const d = isoDay(schedule.date); const t = isoDay(today);
  if (t < d) return { assigned, open: false, early: true, reason: `The audit opens on ${d.split('-').reverse().join('-')} (the audit date).` };
  if (t > d) return { assigned, open: false, late: true, reason: `The audit date (${d.split('-').reverse().join('-')}) has passed. Ask IQAC to set a new date.` };
  return { assigned, open: true, reason: '' };
}

/** Check a schedule change: { error } or { value }. auditors must be people of the list; dates yyyy-mm-dd. */
export function cleanSchedule(input, { allowedAuditors = null } = {}) {
  const out = {};
  if (input.term !== undefined) { if (!['odd', 'even'].includes(input.term)) return { error: 'Choose the odd or even semester.' }; out.term = input.term; }
  if (input.kind !== undefined) { if (!['department', 'external'].includes(input.kind)) return { error: 'Choose a department or an external audit.' }; out.kind = input.kind; }
  for (const k of ['date', 'atrDue']) {
    if (input[k] === undefined) continue;
    if (!input[k]) { out[k] = null; continue; }
    const d = new Date(`${String(input[k]).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return { error: `${k === 'date' ? 'Audit date' : 'ATR due date'}: not a date.` };
    out[k] = d;
  }
  if (out.date && out.atrDue && out.atrDue < out.date) return { error: 'The ATR due date must be after the audit date.' };
  if (input.auditors !== undefined) {
    const list = [...new Set((input.auditors || []).map(S).filter(Boolean))];
    if (list.length > 4) return { error: 'At most 4 auditors.' };
    if (allowedAuditors && list.some((a) => !allowedAuditors.has(a))) return { error: 'Choose auditors from the list.' };
    out.auditors = list;
  }
  if (input.note !== undefined) out.note = String(input.note || '').slice(0, 1000);
  return { value: out };
}
