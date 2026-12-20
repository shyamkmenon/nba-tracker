// R4: the QAR evaluation report as a PDF, made in the browser with jsPDF + AutoTable (client/public/vendor), in the
// layout of the IQAC sheet: front page (audit details, marks summary, signatures) and one table per criterion.
import { exportLogoDataUrl } from '../../branding.js';
import { fmt } from '../../../../shared/qarEval.js';

let loading = null;
/** Loads jsPDF + AutoTable once (about 400 KB, only when a PDF is wanted). */
export function loadJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/jspdf-autotable.min.js';
      s.onload = () => (window.jspdf?.jsPDF ? resolve(window.jspdf) : reject(new Error('The PDF maker did not load.')));
      s.onerror = () => { loading = null; reject(new Error('Could not load the PDF maker (/vendor/jspdf-autotable.min.js).')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// jsPDF's built-in fonts know only Latin-1: replace curly quotes and other symbols
const A = (s) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '-');
const pad2 = (n) => String(n).padStart(2, '0');

export async function makePdf({ result, state, institute = '', kindLabel = '', draft = false, save = true }) {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const M = 12;
  const line = { lineColor: [0, 0, 0], lineWidth: 0.2 };
  const sign = (y0) => {
    let y = y0;
    if (y > H - 16) { doc.addPage(); y = 30; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.line(M, y, M + 70, y); doc.line(W - M - 70, y, W - M, y);
    doc.text('Signature (Program Evaluator 1)', M + 35, y + 5, { align: 'center' });
    doc.text('Signature (Program Evaluator 2)', W - M - 35, y + 5, { align: 'center' });
  };
  const m = (k) => A(state[`m:${k}`] || '');
  const date = state['m:date'] ? state['m:date'].split('-').reverse().join('-') : '';

  // front page (the college's logo on top, unless the super admin turned it off)
  const logo = await exportLogoDataUrl();
  if (logo) { const h = 17; const w = Math.min(105, (logo.w / logo.h) * h); doc.addImage(logo.url, 'PNG', (W - w) / 2, 8, w, (w / logo.w) * logo.h); }
  const y = logo ? 34 : 24;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(31, 58, 95);
  doc.text('QAR AUDITOR EVALUATION SHEET - UG Engineering Program', W / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(60);
  doc.text(A(`${institute} | NBA Accreditation | Prepared & Owned by IQAC`), W / 2, y + 6, { align: 'center' });
  doc.text(A(`Part B - Program Assessment Worksheet (Program Level Criteria, to be assessed by Evaluator) | UG Engineering Tier-I${kindLabel ? ` | ${kindLabel}` : ''}${draft ? ' | DRAFT' : ''}`), W / 2, y + 11, { align: 'center' });
  doc.setTextColor(0);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.text('AUDIT DETAILS', M, y + 21);
  const L = { fontStyle: 'bold', fillColor: [242, 244, 247] };
  doc.autoTable({
    startY: y + 23, margin: { left: M, right: M }, theme: 'grid', styles: { fontSize: 9, cellPadding: 2, textColor: 0, ...line },
    columnStyles: { 0: { cellWidth: 40 }, 2: { cellWidth: 45 } },
    body: [
      [{ content: 'Name of Auditee', styles: L }, m('auditee'), { content: 'Program / Degree', styles: L }, m('prog')],
      [{ content: 'Date of Audit', styles: L }, date, { content: 'Department', styles: L }, m('dept')],
      [{ content: 'Reporting Period', styles: L }, `From: ${m('from')}          To: ${m('to')}`, { content: 'Academic Year and Semester', styles: L }, m('ay')],
      [{ content: 'Auditor 1 Name', styles: L }, m('aud1'), { content: 'Auditor 2 Name', styles: L }, m('aud2')]
    ]
  });
  let yy = doc.lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.text('MARKS SUMMARY - CRITERIA-WISE', M, yy);
  const bold = { fontStyle: 'bold' };
  const rows = result.criteria.map((c) => [A(`Criterion ${c.crit} - ${c.title}`), c.max, fmt(c.got), `${fmt(Math.round(c.pct * 10) / 10)}%`, c.grade]);
  rows.push([{ content: 'GRAND TOTAL', styles: bold }, { content: result.max, styles: bold }, { content: fmt(result.got), styles: bold }, { content: `${fmt(Math.round(result.pct * 10) / 10)}%`, styles: bold }, '']);
  doc.autoTable({
    startY: yy + 2, margin: { left: M }, tableWidth: 175, theme: 'grid',
    styles: { fontSize: 9, cellPadding: 1.8, textColor: 0, ...line }, headStyles: { fillColor: [240, 242, 245], textColor: 0, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 1: { halign: 'center', cellWidth: 25 }, 2: { halign: 'center', cellWidth: 28, fontStyle: 'bold' }, 3: { halign: 'center', cellWidth: 20 }, 4: { halign: 'center', cellWidth: 18, fontStyle: 'bold' } },
    head: [['Criterion', 'Max Marks', 'Auditor Score', '%', 'Grade']], body: rows
  });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(80);
  doc.text("Grade: Y = 75% or above; C = 60% to < 75%; W = 40% to < 60%; D = below 40% of the criterion's maximum marks.", M, doc.lastAutoTable.finalY + 4);
  doc.setTextColor(0);
  sign(Math.min(doc.lastAutoTable.finalY + 16, H - 16));

  // one section per criterion
  for (const c of result.criteria) {
    doc.addPage();
    const body = [];
    for (const it of c.items) {
      if (it.group) {
        body.push([{ content: it.no, styles: bold }, { content: A(it.title), styles: bold }, { content: pad2(it.max), styles: { ...bold, halign: 'center' } }, '', '', { content: fmt(it.tot), styles: { ...bold, halign: 'center' } }, '']);
        continue;
      }
      const n = it.parts.length;
      it.parts.forEach((p, i) => {
        const r = [];
        if (i === 0) r.push({ content: it.no, rowSpan: n }, { content: A(it.title), rowSpan: n }, { content: pad2(it.max), rowSpan: n, styles: { halign: 'center' } });
        r.push(A(p.text + (n > 1 ? ` (${pad2(p.marks)})` : '')), { content: p.val === null ? '' : fmt(p.val), styles: { halign: 'center' } });
        if (i === 0) r.push({ content: fmt(it.tot), rowSpan: n, styles: { halign: 'center', fontStyle: 'bold' } }, { content: A(it.observation.join('\n')), rowSpan: n });
        body.push(r);
      });
    }
    const B = { fontStyle: 'bold', fillColor: [240, 242, 245] };
    body.push([{ content: `Total of Criterion ${c.crit}:`, colSpan: 2, styles: B }, { content: c.max, styles: { ...B, halign: 'center' } }, { content: `Overall Marks Awarded for Criterion ${c.crit}:`, colSpan: 2, styles: B }, { content: fmt(c.got), styles: { ...B, halign: 'center' } }, { content: `Grade (Y,C,W,D) Awarded for Criterion ${c.crit}: ${c.grade}`, styles: B }]);
    const HS = { fontStyle: 'bold', halign: 'center', valign: 'middle' };
    doc.autoTable({
      startY: 18, margin: { left: M, right: M, top: 18, bottom: 14 }, theme: 'grid',
      styles: { fontSize: 7.6, cellPadding: 1.4, textColor: 0, valign: 'top', overflow: 'linebreak', ...line },
      headStyles: { fillColor: [255, 255, 255], textColor: 0, ...line },
      columnStyles: { 0: { cellWidth: 15 }, 1: { cellWidth: 42 }, 2: { cellWidth: 13 }, 3: { cellWidth: 66 }, 4: { cellWidth: 16 }, 5: { cellWidth: 16 } },
      head: [
        [{ content: A(`Criterion ${c.crit}: ${c.title} (${c.max})`), colSpan: 7, styles: { fontStyle: 'bold', fontSize: 9 } }],
        [{ content: 'S.N.', rowSpan: 2, styles: HS }, { content: 'Sub-Criteria', rowSpan: 2, styles: HS }, { content: 'Max. Marks', rowSpan: 2, styles: HS }, { content: 'Evaluation Guidelines (Marks)', rowSpan: 2, styles: HS }, { content: 'Marks Awarded', colSpan: 2, styles: HS }, { content: 'Observations of Evaluators (Provide Justifications/ Reasons)', rowSpan: 2, styles: HS }],
        [{ content: 'Marks', styles: HS }, { content: 'Total', styles: HS }]
      ],
      body, rowPageBreak: 'avoid'
    });
    sign(doc.lastAutoTable.finalY + 20);
  }

  // running header and page numbers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(0);
    doc.setFont('helvetica', 'bold'); doc.text(A(`${institute} - QAR Auditor Evaluation Sheet`), M, 9);
    doc.setFont('helvetica', 'normal'); doc.text('Prepared & Owned by IQAC | Confidential - For Auditor Use Only', W - M, 9, { align: 'right' });
    doc.setLineWidth(0.3); doc.line(M, 10.5, W - M, 10.5);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 6, { align: 'right' });
  }
  const name = ['QAR-Evaluation', state['m:dept'], state['m:ay'], kindLabel.split(' ')[0]].filter(Boolean).join('-').replace(/[^A-Za-z0-9-]+/g, '-');
  if (save) doc.save(`${name}.pdf`);
  return doc;
}
