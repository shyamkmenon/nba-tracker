// The SAR (Self-Assessment Report, NBA Tier-I 2026) as a Word document, built from everything in the workspaces:
// a cover, the marks summary, Part A (institute and programme), and Part B — every criterion and sub-criterion with
// its data (the form's tables), the numbers worked out and how, the OBE tables, the self-assessment of each rubric
// part, the written answer and the evidence list.
// The document is made from scratch (no template): body XML from the QAR helpers (para, run, makeTable), the styles of
// the department's QAR template when available (same fonts and headings), and a header / footer with page numbers.
import JSZip from 'jszip';
import { exportLogo, logoParagraphXml, addLogoToZip } from '../branding.js';
import { para, run, makeTable, xmlEsc } from '../qar/docx.js';

const f = (x) => (x === null || x === undefined || x === '' ? '–' : String(x));
const H = (text, level) => para([run(text)], { style: `Heading${level}`, before: level === 1 ? 240 : 160, after: 80 });
const P = (text, opts = {}) => para([run(text, opts)], { after: 80 });
const small = (text) => para([run(text, { size: 18, italic: true, color: '555555' })], { after: 60 });
const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const table = (head, rows, opts = {}) => {
  if (!rows.length) return '';
  const text = head.map((_, j) => j).filter((j) => rows.some((r) => Array.isArray(r) && String(r[j] ?? '').length > 14));
  const widths = opts.widths || head.map((h, j) => {
    const word = Math.max(...String(h).split(/\s+/).map((x) => x.length));
    const cell = Math.max(0, ...rows.map((r) => (Array.isArray(r) ? String(r[j] ?? '').length : 0)));
    return Math.max(word * 0.55, Math.sqrt(Math.min(cell, 80)) * 1.6, 2.2);
  });
  return makeTable(head, rows, { total: 9300, widths, textCols: opts.textCols || text, size: head.length > 7 ? 14 : 17 }) + para('', { after: 80 });
};
const yearHead = (y, sec) => (sec?.fy ? `${y.rel.replace('CAY', 'CFY')} (FY ${y.label})` : `${y.rel} (${y.label})`);
const cellText = (c) => (c && typeof c === 'object' ? String(c.t ?? '') : String(c ?? ''));

/** The data form of one sub-criterion: its sections, the numbers worked out, and the steps. */
function formXml(form) {
  if (!form) return '';
  let x = '';
  for (const sec of form.sections) {
    const res = form.rows.filter((r) => r.section === sec.key);
    if (sec.list) {
      const cols = sec.list.columns.filter((c) => !c.hidden);
      const withRows = sec.years.filter((y) => (sec.values[y.label]?.[sec.list.key] || []).length);
      x += P(sec.title, { bold: true });
      if (!withRows.length) x += small('No entries.');
      for (const y of withRows) {
        const rows = sec.values[y.label][sec.list.key].map((r, i) => [String(i + 1), ...cols.map((c) => String(r[c.key] ?? ''))]);
        x += small(yearHead(y, sec)) + table(['S.N.', ...cols.map((c) => c.label)], rows);
      }
      if (res.length) x += table(['Count', ...sec.years.map((y) => yearHead(y, sec))], res.map((r) => [r.label, ...sec.years.map((y) => `${f(r.values?.[y.rel])}${r.values?.[y.rel] !== null && r.values?.[y.rel] !== undefined && r.unit ? r.unit : ''}`)]));
    } else {
      const filled = sec.fields.some((fl) => sec.years.some((y) => sec.values[y.label]?.[fl.key] !== null && sec.values[y.label]?.[fl.key] !== undefined && sec.values[y.label]?.[fl.key] !== ''));
      x += P(sec.title, { bold: true });
      if (!filled) { x += small('Not entered yet.'); continue; }
      const rows = sec.fields.map((fl) => [fl.label, ...sec.years.map((y) => f(sec.values[y.label]?.[fl.key]))]);
      for (const r of res) rows.push([r.label, ...sec.years.map((y) => `${f(r.values?.[y.rel])}${r.values?.[y.rel] !== null && r.values?.[y.rel] !== undefined && r.unit ? r.unit : ''}`)]);
      x += table(['Item', ...sec.years.map((y) => yearHead(y, sec))], rows, { widths: [5, ...sec.years.map(() => 1.6)], textCols: [0] });
    }
  }
  const free = form.rows.filter((r) => !r.section);
  if (free.length) {
    const rels = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'].filter((k) => free.some((r) => r.values && Object.prototype.hasOwnProperty.call(r.values, k)));
    x += table(['Worked out', ...rels], free.map((r) => [r.label, ...rels.map((k) => `${f(r.values?.[k])}${r.values?.[k] !== null && r.values?.[k] !== undefined && r.unit ? r.unit : ''}`)]), { widths: [5, ...rels.map(() => 1.4)], textCols: [0] });
  }
  if (form.steps?.length) {
    x += P('How the marks are worked out', { bold: true, size: 20 });
    for (const s of form.steps) x += para([run(`•  ${s}`, { size: 19 })], { after: 40 });
  }
  if (form.error) x += P(form.error, { color: 'C00000' });
  return x;
}

/**
 * input: { institute, department, programme, cay, generatedAt, summary: [{ code, title, max, expected }],
 *   partA: [[label, value]], criteria: [{ code, title, max, expected, subs: [{ code, title, max, status, owner,
 *   marks: { total, parts: [{ part, description, max, marks, source, note }] }, form, obe: [{ title, head, rows }],
 *   narrative, evidence: [{ fileNo, title, status }] }] }], styles (styles.xml text or null) }
 */
export async function buildSar(input) {
  const { institute = {}, department = {}, cay, criteria = [] } = input;
  let body = '';
  // cover
  // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
  const logo = await exportLogo();
  body += logo ? para('', { before: 1200, after: 0 }) + logoParagraphXml(logo, { maxWcm: 14, maxHcm: 4, after: 300 }) : para([run(institute.name || '', { bold: true, size: 32 })], { align: 'center', before: 1800, after: 200 });
  body += para([run('Self-Assessment Report (SAR)', { bold: true, size: 44 })], { align: 'center', after: 120 });
  body += para([run('NBA accreditation — Tier-I (2026 manual)', { size: 26 })], { align: 'center', after: 600 });
  body += para([run(input.programme || department.name || '', { bold: true, size: 28 })], { align: 'center', after: 120 });
  body += para([run(`Department of ${department.name || ''}`, { size: 24 })], { align: 'center', after: 120 });
  body += para([run(`Current academic year (CAY): ${cay}`, { size: 24 })], { align: 'center', after: 600 });
  body += para([run(`Draft generated by the NBA Tracker on ${input.generatedAt}. Numbers come from the criterion workspaces; check before submission.`, { italic: true, size: 18, color: '666666' })], { align: 'center' });
  body += pageBreak;

  // marks summary
  body += H('Summary of the self-assessment', 1);
  const tot = criteria.reduce((a, c) => ({ max: a.max + c.max, exp: a.exp + c.expected }), { max: 0, exp: 0 });
  body += table(['Criterion', 'Title', 'Maximum marks', 'Expected marks', '%'], [
    ...criteria.map((c) => [c.code, c.title.replace(/\s*\(\d+\)\s*$/, ''), String(c.max), String(c.expected), c.max ? `${Math.round((c.expected / c.max) * 100)}%` : '']),
    ['', 'Total', String(tot.max), String(Math.round(tot.exp * 100) / 100), tot.max ? `${Math.round((tot.exp / tot.max) * 100)}%` : '']
  ], { widths: [1.2, 5, 1.6, 1.6, 1], textCols: [1] });
  body += small('Expected marks: the marks worked out by a data form where the manual gives a formula, otherwise the self-assessed marks given in the workspace.');

  // Part A
  body += pageBreak + H('Part A: Institutional and programme information', 1);
  body += table(['Item', 'Details'], (input.partA || []).map(([k, v]) => [k, f(v)]), { widths: [3, 6], textCols: [0, 1] });

  // Part B
  body += pageBreak + H('Part B: Criteria', 1);
  for (const c of criteria) {
    body += H(`${c.code}: ${c.title}`, 1);
    body += small(`Maximum ${c.max} marks · expected ${c.expected}`);
    for (const s of c.subs) {
      body += H(`${s.code} ${s.title} (${s.max})`, 2);
      body += small(`Status: ${s.statusText}${s.owner ? ` · owner: ${s.owner}` : ''} · expected ${f(s.marks.total)} of ${s.max}`);
      body += formXml(s.form);
      for (const t of s.obe || []) {
        if (!t.rows?.length) continue;
        body += P(t.title, { bold: true });
        body += table(t.head.map(cellText), t.rows.map((r) => r.map(cellText)));
      }
      if (s.marks.parts.length) {
        body += P('Self-assessment', { bold: true });
        body += table(['Part', 'What is assessed', 'Max', 'Expected', 'Reason'], s.marks.parts.map((p) => [p.part, p.description, String(p.max), p.marks === null ? '–' : `${p.marks}${p.source === 'formula' ? ' (formula)' : ''}`, p.note || '']), { widths: [0.8, 4, 0.8, 1.4, 4], textCols: [1, 4] });
      }
      const lines = String(s.narrative || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      body += P('Response', { bold: true });
      body += lines.length ? lines.map((l) => para(l, { after: 80 })).join('') : small('Not written yet.');
      if (s.evidence?.length) {
        body += P('Evidence', { bold: true });
        body += s.evidence.map((e) => para([run(`•  ${e.fileNo ? `${e.fileNo} · ` : ''}${e.title}${e.status ? ` (${e.status})` : ''}`, { size: 19 })], { after: 30 })).join('');
      }
    }
  }
  body += pageBreak + H('Declaration', 1);
  body += P('I undertake that the information provided in this Self-Assessment Report is factually correct.');
  body += para('', { after: 600 }) + P('Date:') + P('Place:') + para([run('Signature of the Head of the Institution with seal', { bold: true })], { align: 'right', before: 600 });

  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr>';
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="555555"/></w:rPr><w:t xml:space="preserve">${xmlEsc(`${institute.name || ''} — SAR, ${department.code || ''} (CAY ${cay})`)}</w:t></w:r></w:p></w:hdr>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const styles = input.styles || `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1, 2].map((k) => `<w:style w:type="paragraph" w:styleId="Heading${k}"><w:name w:val="heading ${k}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="${k - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${k === 1 ? 30 : 25}"/></w:rPr></w:style>`).join('')}</w:styles>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>');
  zip.file('word/document.xml', doc);
  zip.file('word/styles.xml', styles);
  zip.file('word/header1.xml', header);
  zip.file('word/footer1.xml', footer);
  await addLogoToZip(zip, logo);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/** The styles of the QAR template (same fonts and headings), or null. */
export async function stylesFrom(templateBuffer) {
  try { return await (await JSZip.loadAsync(templateBuffer)).file('word/styles.xml').async('string'); } catch { return null; }
}
