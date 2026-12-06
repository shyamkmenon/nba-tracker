// R2: daily deadline reminders for NBA sub-criteria (run by the nightly reminder job).
//   - The owner (or, when nobody owns it, the criterion coordinator) is reminded 7 and 2 days before the deadline,
//     on the day, the day after, and every 7 days while it is overdue (see deadlineReminder in teams.js).
//   - The criterion coordinator gets one list of the overdue sub-criteria of the criterion; after 7 days overdue the
//     HoD and PC of the department get it too.
// The deadline of a sub-criterion is its own one, else the criterion's (the earlier one when both are set).
import { Criterion, CriterionTeam, NbaWorkspace, User } from '../../models/index.js';
import { notifyUser } from '../notify.js';
import { deadlineReminder, reminderText, effectiveDeadline } from './teams.js';
import { ROLES } from '../../utils/roles.js';
import { addDays, isoDay } from '../../utils/dates.js';

const S = (x) => String(x?._id ?? x ?? '');

export async function runNbaDeadlines(today) {
  const soon = addDays(today, 8);
  // department + CAY pairs that have a deadline coming up or passed
  const [teams, wsWithDeadline] = await Promise.all([
    CriterionTeam.find({ deadline: { $ne: null, $lte: soon } }).lean(),
    NbaWorkspace.find({ deadline: { $ne: null, $lte: soon }, status: { $nin: ['submitted', 'verified'] } }).select('department cay').lean()
  ]);
  const pairs = new Map();
  for (const x of [...teams, ...wsWithDeadline]) pairs.set(`${S(x.department)}|${x.cay}`, { department: x.department, cay: x.cay });
  if (!pairs.size) return { sent: 0 };
  const subs = await Criterion.find({ level: 'sub', isActive: { $ne: false } }).select('code title parentCode').lean();
  let sent = 0;
  for (const { department, cay } of pairs.values()) {
    const [tms, wss, users] = await Promise.all([
      CriterionTeam.find({ department, cay }),
      NbaWorkspace.find({ department, cay }),
      User.find({ departmentRef: department, isActive: { $ne: false } }).select('name email roles').lean()
    ]);
    const teamOf = new Map(tms.map((t) => [t.code, t]));
    const wsOf = new Map(wss.map((w) => [w.code, w]));
    const userOf = new Map(users.map((u) => [S(u._id), u]));
    const late = new Map();   // criterion → [{ code, title, owner, days, escalate }]
    for (const s of subs) {
      const team = teamOf.get(s.parentCode);
      let ws = wsOf.get(s.code);
      const eff = effectiveDeadline(ws?.deadline, team?.deadline);
      if (!eff) continue;
      const r = deadlineReminder(eff, ws?.status || 'not_started', today, ws?.sentKeys || []);
      if (!r) continue;
      const to = userOf.get(S(ws?.owner)) || userOf.get(S(team?.coordinator));
      if (to) {
        await notifyUser(to, { type: r.kind === 'overdue' ? 'overdue' : r.kind === 'd0' ? 'due_today' : 'before_due', ...reminderText(r, s.code, s.title, cay), link: `/nba/${s.code}?cay=${cay}` }).catch(() => {});
        sent++;
      }
      if (!ws) { ws = new NbaWorkspace({ department, cay, code: s.code }); wsOf.set(s.code, ws); }
      ws.sentKeys = [...new Set([...(ws.sentKeys || []).filter((k) => k.endsWith(`|${isoDay(eff)}`)), r.key])];
      await ws.save();
      if (r.kind === 'overdue') (late.get(s.parentCode) || late.set(s.parentCode, []).get(s.parentCode)).push({ code: s.code, owner: userOf.get(S(ws.owner))?.name || 'no owner', days: r.daysLate, escalate: r.escalate });
    }
    // one list per criterion to its coordinator; after 7 days also to the HoD and PC
    const heads = users.filter((u) => (u.roles || []).some((x) => [ROLES.HOD, ROLES.COORDINATOR].includes(x)));
    for (const [code, list] of late) {
      const team = teamOf.get(code);
      const text = list.map((x) => `${x.code} (${x.owner}, ${x.days} day${x.days === 1 ? '' : 's'} late)`).join('; ');
      const msg = { type: 'escalate', title: `${code}: ${list.length} sub-criteri${list.length === 1 ? 'on' : 'a'} overdue`, message: `CAY ${cay}: ${text}.`, link: `/nba/teams?cay=${cay}` };
      const coord = userOf.get(S(team?.coordinator));
      const sentTo = new Set();
      if (coord && !list.every((x) => S(wsOf.get(x.code)?.owner) === S(coord._id))) { await notifyUser(coord, msg).catch(() => {}); sentTo.add(S(coord._id)); sent++; }
      if (list.some((x) => x.escalate)) for (const h of heads) if (!sentTo.has(S(h._id))) { await notifyUser(h, msg).catch(() => {}); sentTo.add(S(h._id)); sent++; }
    }
  }
  return { sent };
}
