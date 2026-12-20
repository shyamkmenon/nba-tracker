// The course file as one PDF: the facing sheet, the index (with page numbers), every section, and the uploaded PDFs
// (syllabus, course plans, appendix) merged in as they are, page by page.
// Each section is made with pdfmake; pdf-lib joins them and the uploaded files, then writes the page numbers.
import PdfPrinter from 'pdfmake';
import vfsFonts from 'pdfmake/build/vfs_fonts.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const V = vfsFonts.pdfMake ? vfsFonts.pdfMake.vfs : vfsFonts;
const font = (f) => Buffer.from(V[f], 'base64');
const printer = new PdfPrinter({ Roboto: { normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'), italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf') } });

const BLUE = '#1F4E8C';
const FILL = { v1: '#EEF4F0', v2: '#CFE3D9', v3: '#8FC1A9' };
const A4 = [595.28, 841.89];
// the page numbers use a built-in PDF font, which has only plain Latin letters
const ascii = (t) => String(t).replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E]/g, ' ');

const make = (def) => new Promise((resolve, reject) => {
  const doc = printer.createPdfKitDocument(def);
  const chunks = [];
  doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
  doc.end();
});

const cellText = (c) => (c && typeof c === 'object' ? String(c.t ?? '') : String(c ?? ''));
const cellClass = (c) => (c && typeof c === 'object' ? String(c.c || '') : '');

function tableNode(b) {
  const first = b.rows[0] || [];
  const txt = b.head.map((_, i) => cellClass(first[i]).includes('txt'));
  const size = b.small ? 7 : 9;
  const head = b.head.map((h) => ({ text: String(h), bold: true, fillColor: '#D9E2F3', alignment: 'center', fontSize: size }));
  const body = b.rows.map((r) => r.map((c) => {
    const cl = cellClass(c); const m = /v([123])/.exec(cl);
    return { text: cellText(c), fontSize: size, alignment: cl.includes('txt') ? 'left' : 'center', bold: cl === 'co' || cl.includes('val'), fillColor: m ? FILL[`v${m[1]}`] : undefined };
  }));
  const widths = b.widths || b.head.map((_, i) => (txt[i] ? '*' : 'auto'));
  if (!widths.includes('*')) widths[widths.length - 1] = 'auto';
  return { table: { headerRows: 1, dontBreakRows: true, widths, body: [head, ...body] }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => '#777', vLineColor: () => '#777', paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2, paddingBottom: () => 2 }, margin: [0, 2, 0, 8] };
}

/** One block of the book model → pdfmake content. */
function blockNode(b) {
  switch (b.type) {
    case 'h': return { text: b.text, fontSize: 11.5, bold: true, color: BLUE, margin: [0, 8, 0, 4] };
    case 'p': return { text: b.text, fontSize: b.size || 10, bold: Boolean(b.bold), italics: Boolean(b.italic), color: b.muted ? '#555' : '#000', margin: [0, 2, 0, 4], alignment: b.center ? 'center' : 'left' };
    case 'list': return { [b.numbered ? 'ol' : 'ul']: b.items.map((t) => ({ text: t, fontSize: 10, margin: [0, 1, 0, 1] })), margin: [0, 2, 0, 6] };
    case 'kv': return {
      table: { widths: [150, '*'], body: b.rows.map(([k, v]) => [{ text: k, bold: true, fontSize: 10, fillColor: '#F2F5FA' }, { text: String(v ?? ''), fontSize: 10 }]) },
      layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => '#999', vLineColor: () => '#999', paddingTop: () => 4, paddingBottom: () => 4, paddingLeft: () => 6, paddingRight: () => 6 }, margin: [0, 2, 0, 10]
    };
    case 'table': return tableNode(b);
    case 'sign': return { columns: b.items.map((t) => ({ stack: [{ text: '\n\n\n____________________', alignment: 'center' }, { text: t, alignment: 'center', fontSize: 10 }] })), margin: [0, 24, 0, 0] };
    case 'spacer': return { text: ' ', margin: [0, b.size || 10, 0, 0] };
    default: return null;
  }
}

const docDef = (content, landscape) => ({
  pageSize: 'A4', pageOrientation: landscape ? 'landscape' : 'portrait', pageMargins: [40, 42, 40, 46],
  defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.15 }, content
});

async function sectionPdf(part) {
  const content = [{ text: `${part.no ? `${part.no}  ` : ''}${part.title}`, fontSize: part.level > 1 ? 13 : 15, bold: true, color: BLUE, margin: [0, 0, 0, 8] }];
  for (const b of part.blocks || []) { const n = blockNode(b); if (n) content.push(n); }
  return make(docDef(content, part.landscape));
}

async function facingPdf(f) {
  const content = [
    // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
    f.logo ? { image: f.logo.dataUri, fit: [380, 120], alignment: 'center', margin: [0, 16, 0, 2] } : { text: f.institution, fontSize: 17, bold: true, alignment: 'center', margin: [0, 30, 0, 2] },
    f.address ? { text: f.address, fontSize: 10, alignment: 'center', color: '#444' } : null,
    { text: `Department of ${f.department}`, fontSize: 13, alignment: 'center', margin: [0, 8, 0, 0] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.2, lineColor: BLUE }], margin: [0, 16, 0, 0] },
    { text: 'COURSE FILE', fontSize: 26, bold: true, alignment: 'center', color: BLUE, margin: [0, 40, 0, 6], characterSpacing: 2 },
    { text: `${f.code}  ${f.name}`, fontSize: 16, bold: true, alignment: 'center', margin: [0, 0, 0, 4] },
    { text: `Academic year ${f.year}  ·  Semester ${f.semester}`, fontSize: 11, alignment: 'center', color: '#444', margin: [0, 0, 0, 30] },
    blockNode({ type: 'kv', rows: f.rows }),
    blockNode({ type: 'sign', items: f.signs })
  ].filter(Boolean);
  return make(docDef(content, false));
}

async function indexPdf(entries, startOf) {
  const body = [[{ text: 'No.', bold: true, fillColor: '#D9E2F3' }, { text: 'Contents', bold: true, fillColor: '#D9E2F3' }, { text: 'Page', bold: true, fillColor: '#D9E2F3', alignment: 'right' }]];
  for (const e of entries) body.push([
    { text: e.no || '', fontSize: e.level > 1 ? 9.5 : 10.5, bold: e.level === 1 },
    { text: e.title, fontSize: e.level > 1 ? 9.5 : 10.5, bold: e.level === 1, margin: [e.level > 1 ? 14 : 0, 0, 0, 0], color: e.missing ? '#888' : '#000' },
    { text: e.missing ? '–' : String(startOf(e) ?? ''), alignment: 'right', fontSize: e.level > 1 ? 9.5 : 10.5 }
  ]);
  return make(docDef([
    { text: 'INDEX', fontSize: 16, bold: true, color: BLUE, alignment: 'center', margin: [0, 0, 0, 12] },
    { table: { headerRows: 1, widths: [40, '*', 40], body }, layout: { hLineWidth: (i) => (i <= 1 ? 0.8 : 0.3), vLineWidth: () => 0, hLineColor: () => '#999', paddingTop: () => 4, paddingBottom: () => 4 } }
  ], false));
}

/** A placeholder page for a document that is missing or could not be read. */
const notePart = (part, text) => sectionPdf({ ...part, blocks: [{ type: 'p', text, muted: true, italic: true }] });

async function loadPdf(buf) {
  try { const d = await PDFDocument.load(buf, { ignoreEncryption: true }); return d.getPageCount() ? d : null; } catch { return null; }
}

/** book: { facing, parts: [{ no, title, level, landscape, blocks, pdf?, missing?, inIndex }], footer } → Buffer */
export async function renderBookPdf(book) {
  const segs = [];
  // a missing item (plan not uploaded, no marks yet) gets no page: the index shows "–" for it
  for (const part of book.parts.filter((p) => !p.missing)) {
    let doc = null; let attached = false;
    if (part.pdf) { doc = await loadPdf(part.pdf); attached = Boolean(doc); if (!doc) doc = await loadPdf(await notePart(part, 'The uploaded file could not be read (it may be damaged or password-protected). Upload it again as a normal PDF.')); }
    else doc = await loadPdf(await sectionPdf(part));
    segs.push({ part, doc, attached, pages: doc.getPageCount() });
  }
  const facing = await PDFDocument.load(await facingPdf(book.facing));
  const entries = book.parts.filter((p) => p.inIndex !== false);
  // the index's own length moves every page number after it: make it until its length is stable
  let indexPages = 1; let index;
  for (let pass = 0; pass < 3; pass++) {
    const start = new Map(); let page = facing.getPageCount() + indexPages + 1;
    for (const s of segs) { start.set(s.part, page); page += s.pages; }
    index = await PDFDocument.load(await indexPdf(entries, (e) => start.get(e)));
    if (index.getPageCount() === indexPages) break;
    indexPages = index.getPageCount();
  }

  const out = await PDFDocument.create();
  out.setTitle(book.title); out.setAuthor(book.author || ''); out.setCreator('NBA Tracker');
  const labels = [];
  const add = async (src, label = null) => {
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p, i) => { out.addPage(p); labels.push(label ? (i === 0 ? label : `${label} (continued)`) : null); });
  };
  await add(facing); await add(index);
  for (const s of segs) await add(s.doc, s.attached ? `${s.part.no ? `${s.part.no} ` : ''}${s.part.title}` : null);

  const f = await out.embedFont(StandardFonts.Helvetica);
  const total = out.getPageCount();
  out.getPages().forEach((p, i) => {
    if (i === 0) return;
    const { width, height } = p.getSize();
    const foot = ascii(`${book.footer}  |  Page ${i + 1} of ${total}`);
    p.drawText(foot, { x: width - 28 - f.widthOfTextAtSize(foot, 7.5), y: 16, size: 7.5, font: f, color: rgb(0.35, 0.35, 0.35) });
    if (labels[i]) p.drawText(ascii(labels[i]), { x: 28, y: height - 16, size: 7.5, font: f, color: rgb(0.12, 0.3, 0.55) });
  });
  return Buffer.from(await out.save());
}

export { A4 };
