// R6: reminders for scheduled audits: the day before and on the audit date, to the auditors and the HoD / PC.
import { AuditSchedule, User, Department } from '../../models/index.js';
import { notifyUser } from '../notify.js';
import { ROLES } from '../../utils/roles.js';
import { addDays, isoDay } from '../../utils/dates.js';

const S = (x) => String(x?._id ?? x ?? '');

export async function runAuditReminders(today) {
  const list = await AuditSchedule.find({ status: 'scheduled', date: { $gte: today, $lte: addDays(today, 1) } });
  let sent = 0;
  for (const s of list) {
    const kind = isoDay(s.date) === isoDay(today) ? 'today' : 'tomorrow';
    const key = `${kind}|${isoDay(s.date)}`;
    if ((s.sentKeys || []).includes(key)) continue;
    const dept = await Department.findById(s.department).select('code name').lean();
    const people = await User.find({ $or: [{ _id: { $in: s.auditors } }, { departmentRef: s.department, roles: { $in: [ROLES.HOD, ROLES.COORDINATOR] } }], isActive: { $ne: false } }).select('name email').lean();
    for (const u of people) {
      await notifyUser(u, { type: 'audit', title: `QAR audit ${kind}: ${dept?.code} ${s.cay} ${s.term}`, message: `The ${s.kind === 'external' ? 'external' : 'department'} QAR audit of ${dept?.name} is ${kind === 'today' ? 'today' : 'tomorrow'} (${isoDay(s.date).split('-').reverse().join('-')}). Auditors: open "My audits" on the day to fill the evaluation.`, link: (s.auditors || []).some((a) => S(a) === S(u._id)) ? '/my-audits' : `/qar/schedule?cay=${encodeURIComponent(s.cay)}` }).catch(() => {});
      sent++;
    }
    s.sentKeys = [...(s.sentKeys || []), key];
    await s.save();
  }
  return { sent };
}
