// R4: the QAR evaluation report as a Word file (.docx), A4 landscape, in the layout of the IQAC sheet's PDF:
// a front page (audit details, marks summary, grades, signatures), then one table per criterion
// (S.N. | Sub-criteria | Max | Evaluation guidelines | Marks | Total | Observations of evaluators) with signatures.
import JSZip from 'jszip';
import { exportLogo, logoParagraphXml, addLogoToZip } from '../branding.js';
import { run, para, xmlEsc } from './docx.js';
import { fmt, META_FIELDS } from '../../../../shared/qarEval.js';

const B = '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders>';
const pad2 = (n) => String(n).padStart(2, '0');

/**
 * A table cell. c = text or { t, bold, center, fill, span (columns), vm ('restart' | 'continue' for rows merged down) }.
 * Text with new lines becomes several paragraphs.
 */
function cell(c, w, size) {
  const o = typeof c === 'object' && c !== null ? c : { t: c };
  const lines = String(o.t ?? '').split('\n');
  const pr = `<w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.span > 1 ? `<w:gridSpan w:val="${o.span}"/>` : ''}${o.vm ? `<w:vMerge${o.vm === 'restart' ? ' w:val="restart"' : ''}/>` : ''}${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}<w:tcMar><w:top w:w="30" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tcMar></w:tcPr>`;
  const ps = o.vm === 'continue' ? '<w:p/>' : lines.map((l) => para([run(l, { bold: o.bold, size })], { align: o.center ? 'center' : undefined, before: 0, after: 20 })).join('');
  return `<w:tc>${pr}${ps}</w:tc>`;
}

/** A table: widths (dxa) per grid column; rows = [[cell, …]] (a spanned cell counts its columns); head rows repeat. */
export function table(widths, rows, { headRows = 0, size = 17 } = {}) {
  const tr = (r, i) => {
    let col = 0;
    const cells = r.map((c) => {
      const span = (typeof c === 'object' && c?.span) || 1;
      const w = widths.slice(col, col + span).reduce((a, b) => a + b, 0); col += span;
      return cell(c, w, size);
    }).join('');
    return `<w:tr>${i < headRows ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells}</w:tr>`;
  };
  const W = widths.reduce((a, b) => a + b, 0);
  return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/>${B}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${rows.map(tr).join('')}</w:tbl>`;
}

const signatures = () => table([7000, 1700, 7000], [[{ t: '\n\n\nSignature (Program Evaluator 1)', bold: true, center: true }, '', { t: '\n\n\nSignature (Program Evaluator 2)', bold: true, center: true }]], { size: 18 })
  .replace(B, '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>');

/**
 * input: { result (evaluate()), state, institute, kindLabel, cay, term, status }
 * Returns a Buffer (.docx).
 */
export async function buildEvaluationDocx({ result, state, institute = '', kindLabel = '', status = 'draft' }) {
  const m = (k) => String(state[`m:${k}`] || '');
  const date = m('date') ? m('date').split('-').reverse().join('-') : '';
  const HEAD = 'F0F2F5';
  let body = '';
  // front page (the college's logo on top, unless the super admin turned it off)
  const logo = await exportLogo();
  body += logoParagraphXml(logo, { maxWcm: 11, maxHcm: 2.6, after: 100 });
  body += para([run('QAR AUDITOR EVALUATION SHEET — UG Engineering Program', { bold: true, size: 30, color: '1F3A5F' })], { align: 'center', before: 0, after: 60 });
  body += para([run(`${institute} | NBA Accreditation | Prepared & Owned by IQAC`, { size: 19, color: '444444' })], { align: 'center', after: 20 });
  body += para([run(`Part B — Program Assessment Worksheet (Program Level Criteria, to be assessed by Evaluator) | UG Engineering Tier-I${kindLabel ? ` | ${kindLabel}` : ''}${status === 'final' ? '' : ' | DRAFT'}`, { size: 19, color: '444444' })], { align: 'center', after: 200 });
  body += para([run('AUDIT DETAILS', { bold: true, size: 21 })], { after: 60 });
  const L = (t) => ({ t, bold: true, fill: 'F2F4F7' });
  body += table([2600, 5300, 2900, 5000], [
    [L('Name of Auditee'), m('auditee'), L('Program / Degree'), m('prog')],
    [L('Date of Audit'), date, L('Department'), m('dept')],
    [L('Reporting Period'), `From: ${m('from')}     To: ${m('to')}`, L('Academic Year and Semester'), m('ay')],
    [L('Auditor 1 Name'), m('aud1'), L('Auditor 2 Name'), m('aud2')]
  ], { size: 18 });
  body += para([run('MARKS SUMMARY — CRITERIA-WISE', { bold: true, size: 21 })], { before: 200, after: 60 });
  const H = (t) => ({ t, bold: true, center: true, fill: HEAD });
  body += table([6200, 1500, 1700, 1200, 1100], [
    [H('Criterion'), H('Max Marks'), H('Auditor Score'), H('%'), H('Grade')],
    ...result.criteria.map((c) => [`Criterion ${c.crit} — ${c.title}`, { t: String(c.max), center: true }, { t: fmt(c.got), center: true, bold: true }, { t: `${fmt(Math.round(c.pct * 10) / 10)}%`, center: true }, { t: c.grade, center: true, bold: true }]),
    [{ t: 'GRAND TOTAL', bold: true }, { t: String(result.max), center: true, bold: true }, { t: fmt(result.got), center: true, bold: true }, { t: `${fmt(Math.round(result.pct * 10) / 10)}%`, center: true, bold: true }, '']
  ], { headRows: 1, size: 18 });
  body += para([run('Grade: Y = 75% or above; C = 60% to < 75%; W = 40% to < 60%; D = below 40% of the criterion\'s maximum marks.', { size: 15, color: '555555' })], { before: 60, after: 200 });
  body += signatures();

  // one section per criterion
  const widths = [800, 2600, 800, 3900, 900, 900, 5800];
  for (const c of result.criteria) {
    body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    const rows = [
      [{ t: `Criterion ${c.crit}: ${c.title} (${c.max})`, bold: true, span: 7 }],
      [{ t: 'S.N.', bold: true, center: true, vm: 'restart' }, { t: 'Sub-Criteria', bold: true, center: true, vm: 'restart' }, { t: 'Max. Marks', bold: true, center: true, vm: 'restart' }, { t: 'Evaluation Guidelines (Marks)', bold: true, center: true, vm: 'restart' }, { t: 'Marks Awarded', bold: true, center: true, span: 2 }, { t: 'Observations of Evaluators (Provide Justifications / Reasons)', bold: true, center: true, vm: 'restart' }],
      [{ vm: 'continue' }, { vm: 'continue' }, { vm: 'continue' }, { vm: 'continue' }, { t: 'Marks', bold: true, center: true }, { t: 'Total', bold: true, center: true }, { vm: 'continue' }]
    ];
    for (const it of c.items) {
      if (it.group) { rows.push([{ t: it.no, bold: true }, { t: it.title, bold: true }, { t: pad2(it.max), bold: true, center: true }, '', '', { t: fmt(it.tot), bold: true, center: true }, '']); continue; }
      const n = it.parts.length;
      it.parts.forEach((p, i) => {
        const first = i === 0; const vm = n > 1 ? (first ? 'restart' : 'continue') : undefined;
        rows.push([
          { t: it.no, vm }, { t: it.title, vm }, { t: pad2(it.max), center: true, vm },
          `${p.text}${n > 1 ? ` (${pad2(p.marks)})` : ''}`,
          { t: p.val === null ? '' : fmt(p.val), center: true },
          { t: fmt(it.tot), center: true, bold: true, vm },
          { t: it.observation.join('\n'), vm }
        ]);
      });
    }
    rows.push([{ t: `Total of Criterion ${c.crit}:`, bold: true, span: 2, fill: HEAD }, { t: String(c.max), bold: true, center: true, fill: HEAD }, { t: `Overall Marks Awarded for Criterion ${c.crit}:`, bold: true, span: 2, fill: HEAD }, { t: fmt(c.got), bold: true, center: true, fill: HEAD }, { t: `Grade (Y, C, W, D) Awarded for Criterion ${c.crit}: ${c.grade}`, bold: true, fill: HEAD }]);
    body += table(widths, rows, { headRows: 3, size: 16 });
    body += para('', { after: 120 }) + signatures();
  }

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="900" w:right="680" w:bottom="800" w:left="680" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:tbl><w:tblPr><w:tblW w:w="15478" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="9000"/><w:gridCol w:w="6478"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="9000" w:type="dxa"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">${xmlEsc(`${institute} — QAR Auditor Evaluation Sheet`)}</w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="6478" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">Prepared &amp; Owned by IQAC | Confidential — For Auditor Use Only</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/></w:hdr>`;
  const fld = (t) => `<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> ${t} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r>${fld('PAGE')}<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>${fld('NUMPAGES')}</w:p></w:ftr>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Verdana" w:hAnsi="Verdana" w:cs="Arial"/><w:sz w:val="18"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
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

export { META_FIELDS };

/** A .docx package around a body (A4 landscape) with a running header and page numbers. */
export async function packDocx(body, { headerLeft = '', headerRight = '', logo = null } = {}) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="900" w:right="680" w:bottom="800" w:left="680" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="15400"/></w:tabs></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">${xmlEsc(headerLeft)}</w:t></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:tab/><w:t xml:space="preserve">${xmlEsc(headerRight)}</w:t></w:r></w:p></w:hdr>`;
  const fld = (t) => `<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> ${t} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r>${fld('PAGE')}<w:r><w:rPr><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>${fld('NUMPAGES')}</w:p></w:ftr>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="20"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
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
