// R5: the Action Taken Report as a Word file, in the college format (ACTION_TAKEN_REPORT): heading, audit details,
// the table Criterion | Sub Criterion | Auditor Remarks | Action Taken | Remarks by IQAC | Principal Response, and the
// sign-off (prepared by, approved by HoD, IQAC coordinator, principal) with the names and dates from the flow.
import { run, para } from './docx.js';
import { exportLogo, logoParagraphXml } from '../branding.js';
import { table, packDocx } from './evalDocx.js';

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10).split('-').reverse().join('-') : '');

/**
 * input: { institute, deptName, meta: { auditee, prog, date, dept, from, to, ay, aud1, aud2 }, kindLabel,
 *   rows: [{ key, crit, title, remarks, action, deadline, responsible, done, doneAt, iqacRemark, principalResponse }],
 *   critTitles: { 1: 'Outcome-Based Curriculum', … }, sign: { prepared, hod, iqac, principal } (each { name, at }) }
 */
export async function buildAtrDocx(input) {
  const { institute = '', deptName = '', meta = {}, rows = [], critTitles = {}, sign = {}, kindLabel = '' } = input;
  let body = '';
  // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
  const logo = await exportLogo();
  body += logo ? logoParagraphXml(logo, { maxWcm: 12, maxHcm: 2.8, after: 60 }) : para([run(institute, { bold: true, size: 28 })], { align: 'center', after: 40 });
  body += para([run(`Department of ${deptName || '_______________________'}`, { bold: true, size: 24 })], { align: 'center', after: 80 });
  body += para([run('ACTION TAKEN REPORT ON QAR AUDIT', { bold: true, size: 26, color: '1F3A5F' })], { align: 'center', after: 40 });
  if (kindLabel) body += para([run(kindLabel, { size: 18, color: '555555' })], { align: 'center', after: 160 });
  const L = (t) => ({ t, bold: true, fill: 'F2F4F7' });
  body += table([2600, 5300, 2900, 5000], [
    [L('Name of Auditee'), meta.auditee || '', L('Program / Degree'), meta.prog || ''],
    [L('Date of Audit'), meta.date ? meta.date.split('-').reverse().join('-') : '', L('Department'), meta.dept || deptName],
    [L('Reporting Period'), `From: ${meta.from || ''}     To: ${meta.to || ''}`, L('Academic Year and Semester'), meta.ay || ''],
    [L('Auditor 1 Name'), meta.aud1 || '', L('Auditor 2 Name'), meta.aud2 || '']
  ], { size: 18 });
  body += para('', { after: 160 });
  const H = (t) => ({ t, bold: true, center: true, fill: 'D9E2F3' });
  const widths = [1700, 2300, 3600, 3800, 2050, 2050];
  const out = [[H('Criterion'), H('Sub Criterion'), H('Auditor Remarks'), H('Action Taken'), H('Remarks by IQAC'), H('Principal Response')]];
  const crits = [...new Set(rows.filter((r) => !r.dropped).map((r) => r.crit))].sort((a, b) => a - b);
  for (const c of crits) {
    const list = rows.filter((r) => r.crit === c && !r.dropped);
    list.forEach((r, i) => {
      const vm = list.length > 1 ? (i === 0 ? 'restart' : 'continue') : undefined;
      const action = [r.action || '', r.deadline ? `Deadline: ${day(r.deadline)}` : '', r.responsible ? `Responsible: ${r.responsible}` : '', r.done ? `Completed${r.doneAt ? ` on ${day(r.doneAt)}` : ''}${r.doneNote ? ` — ${r.doneNote}` : ''}` : (r.deadline ? 'Status: open' : '')].filter(Boolean).join('\n');
      out.push([{ t: `Criterion ${c}${critTitles[c] ? `\n${critTitles[c]}` : ''}`, bold: true, vm }, `${r.key} ${r.title}`, r.remarks, action, r.iqacRemark || '', r.principalResponse || '']);
    });
  }
  if (crits.length === 0) out.push([{ t: 'No auditor remarks: every record was available.', span: 6, center: true }]);
  body += table(widths, out, { headRows: 1, size: 17 });
  body += para('', { after: 400 });
  const who = (x) => (x?.name ? `${x.name}${x.at ? `, ${day(x.at)}` : ''}` : '');
  const blank = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
  body += table([7700, 7700], [
    [{ t: `Prepared by: ${who(sign.prepared)}`, bold: true }, { t: `Approved by HOD: ${who(sign.hod)}`, bold: true }],
    [{ t: '\n\n' }, { t: '\n\n' }],
    [{ t: `IQAC Coordinator: ${who(sign.iqac)}`, bold: true }, { t: `Principal: ${who(sign.principal)}`, bold: true }]
  ], { size: 19 }).replace(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/, blank);
  return packDocx(body, { headerLeft: `${institute} — Action Taken Report on QAR Audit`, headerRight: `${meta.ay || ''}`, logo });
}
