// The course file as a Word document (.docx): the same book model as the PDF. Word cannot hold PDF pages, so the
// uploaded PDFs (syllabus, course plans, appendix) come in as pictures of their pages. The index is a Word table of
// contents: Word fills in its page numbers when the file is opened (it asks to update the fields).
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType, ImageRun,
  TableOfContents, Footer, PageNumber, AlignmentType, PageOrientation, BorderStyle, PageBreak, SectionType
} from 'docx';
import { pdfPageImages } from './pdfPages.js';

const BLUE = '1F4E8C';
const FILL = { v1: 'EEF4F0', v2: 'CFE3D9', v3: '8FC1A9' };
const FONT = 'Calibri';
const MARGIN = 720;                                   // twips: 0.5 inch
const px = (pt) => Math.round(pt * 96 / 72);          // docx sizes pictures in pixels (96 per inch)

const run = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: FONT, size: Math.round((o.size || 10) * 2), bold: o.bold, italics: o.italic, color: o.color });
const para = (text, o = {}) => new Paragraph({ alignment: o.center ? AlignmentType.CENTER : (o.right ? AlignmentType.RIGHT : AlignmentType.LEFT), spacing: { before: o.before ?? 40, after: o.after ?? 80 }, children: String(text ?? '').split('\n').flatMap((line, i) => (i ? [new TextRun({ break: 1 }), run(line, o)] : [run(line, o)])) });

const border = { style: BorderStyle.SINGLE, size: 4, color: '777777' };
const borders = { top: border, bottom: border, left: border, right: border };
const cellText = (c) => (c && typeof c === 'object' ? String(c.t ?? '') : String(c ?? ''));
const cellClass = (c) => (c && typeof c === 'object' ? String(c.c || '') : '');

function cell(text, o = {}) {
  return new TableCell({
    borders, shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    margins: { top: 40, bottom: 40, left: 70, right: 70 },
    width: o.width ? { size: o.width, type: WidthType.DXA } : undefined,
    children: [new Paragraph({ alignment: o.left ? AlignmentType.LEFT : AlignmentType.CENTER, children: String(text).split('\n').flatMap((line, i) => (i ? [new TextRun({ break: 1 }), run(line, o)] : [run(line, o)])) })]
  });
}

function tableNode(b) {
  const size = b.small ? 7 : 9;
  const head = new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((h) => cell(h, { bold: true, fill: 'D9E2F3', size })) });
  const rows = b.rows.map((r) => new TableRow({
    cantSplit: true,
    children: r.map((c) => { const cl = cellClass(c); const m = /v([123])/.exec(cl); return cell(cellText(c), { size, left: cl.includes('txt'), bold: cl === 'co' || cl.includes('val'), fill: m ? FILL[`v${m[1]}`] : undefined }); })
  }));
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [head, ...rows] });
}

function blockNodes(b) {
  switch (b.type) {
    case 'h': return [new Paragraph({ spacing: { before: 200, after: 80 }, children: [run(b.text, { size: 11.5, bold: true, color: BLUE })] })];
    case 'p': return [para(b.text, { size: b.size || 10, bold: b.bold, italic: b.italic, color: b.muted ? '555555' : undefined, center: b.center })];
    case 'list': return b.items.map((t, i) => new Paragraph({ spacing: { after: 40 }, indent: { left: 360, hanging: 260 }, children: [run(`${b.numbered ? `${i + 1}.` : '•'}\t${t}`)] }));
    case 'kv': return [new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: b.rows.map(([k, v]) => new TableRow({ cantSplit: true, children: [cell(k, { bold: true, left: true, fill: 'F2F5FA', width: 2900 }), cell(String(v ?? ''), { left: true })] }))
    }), para('')];
    case 'table': return [tableNode(b), para('', { after: 60 })];
    case 'sign': return [para('', { before: 400 }), new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: b.items.map((t) => new TableCell({ borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } }, children: [para('____________________', { center: true }), para(t, { center: true })] })) })]
    })];
    case 'spacer': return [para('')];
    default: return [];
  }
}

const footer = (text) => new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(`${text}   ·   Page `, { size: 7.5, color: '595959' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 15, color: '595959' }), run(' of ', { size: 7.5, color: '595959' }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 15, color: '595959' })] })] });
const props = (landscape) => ({ page: { size: { orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } });
const heading = (part) => new Paragraph({ heading: part.level > 1 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_1, spacing: { after: 160 }, children: [run(`${part.no ? `${part.no}  ` : ''}${part.title}`, { size: part.level > 1 ? 13 : 15, bold: true, color: BLUE })] });

/** The pages of an attached PDF as pictures, each on its own page, fitted inside the margins. */
async function attachedNodes(part) {
  let pages;
  try { pages = await pdfPageImages(part.pdf); } catch { pages = null; }
  if (!pages?.length) return { landscape: false, nodes: [heading(part), para('The uploaded file could not be read (it may be damaged or password-protected). Upload it again as a normal PDF.', { italic: true, color: '555555' })] };
  const landscape = pages[0].width > pages[0].height;
  const [pw, ph] = landscape ? [841.89, 595.28] : [595.28, 841.89];
  const boxW = pw - 72; const boxH = ph - 72;
  const nodes = [heading(part)];
  pages.forEach((p, i) => {
    const room = i === 0 ? boxH - 46 : boxH - 6;      // the first page shares its page with the heading
    const k = Math.min(boxW / p.width, room / p.height);
    nodes.push(new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 },
      children: [...(i ? [new PageBreak()] : []), new ImageRun({ type: 'jpg', data: p.jpeg, transformation: { width: px(p.width * k), height: px(p.height * k) } })]
    }));
  });
  return { landscape, nodes };
}

/** book (see routes/obe/courseBook.js) → Buffer (.docx) */
export async function renderBookDocx(book) {
  const f = book.facing;
  const sections = [{
    properties: props(false),
    children: [
      // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
      f.logo ? (() => { const k = Math.min(500 / f.logo.w, 160 / f.logo.h); return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 360, after: 40 }, children: [new ImageRun({ type: 'png', data: f.logo.buf, transformation: { width: Math.round(f.logo.w * k), height: Math.round(f.logo.h * k) } })] }); })()
        : para(f.institution, { center: true, size: 17, bold: true, before: 600 }),
      ...(f.address ? [para(f.address, { center: true, size: 10, color: '444444' })] : []),
      para(`Department of ${f.department}`, { center: true, size: 13, before: 120 }),
      para('COURSE FILE', { center: true, size: 26, bold: true, color: BLUE, before: 900, after: 120 }),
      para(`${f.code}  ${f.name}`, { center: true, size: 16, bold: true }),
      para(`Academic year ${f.year}  ·  Semester ${f.semester}`, { center: true, size: 11, color: '444444', after: 500 }),
      ...blockNodes({ type: 'kv', rows: f.rows }),
      ...blockNodes({ type: 'sign', items: f.signs })
    ]
  }, {
    properties: props(false), footers: { default: footer(book.footer) },
    children: [
      para('INDEX', { center: true, size: 16, bold: true, color: BLUE, after: 200 }),
      new TableOfContents('Index', { hyperlink: true, headingStyleRange: '1-2' }),
      para('If the page numbers are empty, right-click the index and choose "Update Field".', { size: 8, italic: true, color: '777777', before: 200 })
    ]
  }];
  for (const part of book.parts) {
    if (part.pdf) {
      const a = await attachedNodes(part);
      sections.push({ properties: props(a.landscape), footers: { default: footer(book.footer) }, children: a.nodes });
      continue;
    }
    // a missing item (plan not uploaded, no marks yet) is only listed under the previous part, with no page of its own
    if (part.missing) { sections.push({ properties: { ...props(false), type: SectionType.CONTINUOUS }, footers: { default: footer(book.footer) }, children: [heading(part), para(part.blocks?.[0]?.text || 'Not available yet.', { italic: true, color: '777777' })] }); continue; }
    sections.push({ properties: props(part.landscape), footers: { default: footer(book.footer) }, children: [heading(part), ...(part.blocks || []).flatMap(blockNodes)] });
  }
  const doc = new Document({
    creator: 'NBA Tracker', title: book.title, features: { updateFields: true },
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections
  });
  return Packer.toBuffer(doc);
}
