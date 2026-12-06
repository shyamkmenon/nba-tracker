// R5: daily reminders for the actions of the Action Taken Reports. An action with a deadline that is not done yet:
// the responsible person (or the criterion coordinator) is reminded 7 and 2 days before, on the day, the day after
// and every week while late; after 7 days late the HoD and PC are told too.
import { ActionReport, CriterionTeam, User } from '../../models/index.js';
import { notifyUser } from '../notify.js';
import { deadlineReminder } from './teams.js';
import { ROLES } from '../../utils/roles.js';
import { addDays, isoDay } from '../../utils/dates.js';

const S = (x) => String(x?._id ?? x ?? '');

export async function runAtrDeadlines(today) {
  const soon = addDays(today, 8);
  const reports = await ActionReport.find({ rows: { $elemMatch: { done: false, dropped: false, deadline: { $ne: null, $lte: soon } } } });
  let sent = 0;
  for (const atr of reports) {
    const [teams, users] = await Promise.all([
      CriterionTeam.find({ department: atr.department, cay: atr.cay }).select('code coordinator').lean(),
      User.find({ departmentRef: atr.department, isActive: { $ne: false } }).select('name email roles').lean()
    ]);
    const userOf = new Map(users.map((u) => [S(u._id), u]));
    const heads = users.filter((u) => (u.roles || []).some((r) => [ROLES.HOD, ROLES.COORDINATOR].includes(r)));
    const link = `/qar/atr?term=${atr.term}&kind=${atr.kind}&cay=${encodeURIComponent(atr.cay)}&id=${S(atr.department)}`;
    let changed = false;
    for (const row of atr.rows) {
      if (row.done || row.dropped || !row.deadline) continue;
      const r = deadlineReminder(row.deadline, 'open', today, row.sentKeys || []);
      if (!r) continue;
      const coord = userOf.get(S(teams.find((t) => t.code === `C${row.crit}`)?.coordinator));
      const to = [userOf.get(S(row.responsible)), coord].filter(Boolean);
      const title = r.kind === 'overdue' ? `ATR action overdue ${r.daysLate} day(s): ${row.key}` : r.kind === 'd0' ? `ATR action due today: ${row.key}` : `ATR action due in ${r.daysLeft} day(s): ${row.key}`;
      const message = `${row.key} ${row.title} (${atr.cay} ${atr.term}): ${row.action || 'action not written'} — deadline ${r.deadline}. Mark it done in the action taken report when it is completed.`;
      const tell = new Map(to.map((u) => [S(u._id), u]));
      if (r.kind === 'overdue' && r.escalate) for (const h of heads) tell.set(S(h._id), h);
      for (const u of tell.values()) { await notifyUser(u, { type: r.kind === 'overdue' ? (r.escalate ? 'escalate' : 'overdue') : r.kind === 'd0' ? 'due_today' : 'before_due', title, message, link }).catch(() => {}); sent++; }
      row.sentKeys = [...new Set([...(row.sentKeys || []).filter((k) => k.endsWith(`|${isoDay(row.deadline)}`)), r.key])];
      changed = true;
    }
    if (changed) { atr.markModified('rows'); await atr.save(); }
  }
  return { sent };
}
