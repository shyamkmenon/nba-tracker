// Small helpers to fill a Word (.docx) file's main XML (word/document.xml) without changing its look.
// The QAR template has no tables inside tables, so plain text scanning is enough and safe here.

export const xmlEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Where each top-level table starts and ends in the XML: [{ start, end }] in document order. */
export function findTables(xml) {
  const out = []; const re = /<w:tbl>|<w:tbl\s[^>]*>|<\/w:tbl>/g;
  let depth = 0; let start = -1; let m;
  while ((m = re.exec(xml))) {
    if (m[0].startsWith('</')) { depth -= 1; if (depth === 0) out.push({ start, end: m.index + m[0].length }); }
    else { if (depth === 0) start = m.index; depth += 1; }
  }
  return out;
}

export const rowsOf = (tbl) => tbl.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) || [];
export const cellsOf = (row) => row.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g) || [];

/** The plain text of a piece of XML (paragraphs joined by new lines). */
export function textOf(x) {
  return (x.match(/<w:p[\s>][\s\S]*?<\/w:p>|<w:p\/>|<w:p [^>]*\/>/g) || [])
    .map((p) => unesc((p.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:br\/>/g) || []).map((t) => (t === '<w:br/>' ? '\n' : t.replace(/<[^>]+>/g, ''))).join('')))
    .join('\n').trim();
}

/** The text of every cell of a table: [[row 0 cells], [row 1 cells], …]. */
export const tableText = (tbl) => rowsOf(tbl).map((r) => cellsOf(r).map(textOf));

/**
 * A run of text. opts: { bold, italic, size (half-points), color, link (relationship id) }.
 * New lines become line breaks.
 */
export function run(text, opts = {}) {
  const rPr = [opts.bold ? '<w:b/><w:bCs/>' : '', opts.italic ? '<w:i/><w:iCs/>' : '', opts.color ? `<w:color w:val="${opts.color}"/>` : '',
    opts.link ? '<w:u w:val="single"/>' : '', opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : ''].join('');
  const parts = String(text ?? '').split('\n');
  const body = parts.map((p, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEsc(p)}</w:t>`).join('');
  const r = `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${body}</w:r>`;
  return opts.link ? `<w:hyperlink r:id="${opts.link}" w:history="1">${r}</w:hyperlink>` : r;
}

/** A paragraph from runs (strings are plain runs). opts: { style, align, before, after } */
export function para(runs, opts = {}) {
  const list = (Array.isArray(runs) ? runs : [runs]).map((r) => (r.startsWith('<w:') ? r : run(r)));
  const pPr = [opts.style ? `<w:pStyle w:val="${opts.style}"/>` : '', (opts.before !== undefined || opts.after !== undefined) ? `<w:spacing w:before="${opts.before ?? 0}" w:after="${opts.after ?? 0}"/>` : '',
    opts.align ? `<w:jc w:val="${opts.align}"/>` : ''].join('');
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${list.join('')}</w:p>`;
}

/** Replace the paragraphs of one cell, keeping the cell's own properties (width, borders, shading). */
export function setCell(cell, paragraphsXml) {
  const pr = (cell.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/) || [''])[0];
  const open = cell.match(/^<w:tc[^>]*>/)[0];
  return `${open}${pr}${paragraphsXml || '<w:p/>'}</w:tc>`;
}

/** Change cells of a table: fill(rowIndex, cellIndex, cellXml, cellText) returns new paragraphs XML or null (keep). */
export function fillTable(tbl, fill) {
  let i = -1;
  return tbl.replace(/<w:tr[\s>][\s\S]*?<\/w:tr>/g, (row) => {
    i += 1; let j = -1; const r = i;
    return row.replace(/<w:tc[\s>][\s\S]*?<\/w:tc>/g, (cell) => {
      j += 1;
      const p = fill(r, j, cell, textOf(cell));
      return p === null || p === undefined ? cell : setCell(cell, p);
    });
  });
}

const BORDER = '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders>';

/**
 * A new bordered table. head: ['Course', 'PO1', …]; rows: [['C101', '2.1', …], …].
 * widths: relative widths per column (default: text columns wider). total: table width in twips (dxa).
 */
export function makeTable(head, rows, { total = 9000, widths = null, size = 18, headFill = 'FFF2CC', textCols = [] } = {}) {
  const n = head.length;
  const rel = widths || head.map((_, i) => (textCols.includes(i) ? 3 : 1));
  const sum = rel.reduce((a, b) => a + b, 0);
  const w = rel.map((x) => Math.max(300, Math.floor((x / sum) * total)));
  const cell = (t, k, isHead) => `<w:tc><w:tcPr><w:tcW w:w="${w[k]}" w:type="dxa"/>${isHead ? `<w:shd w:val="clear" w:color="auto" w:fill="${headFill}"/>` : ''}<w:tcMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tcMar></w:tcPr>`
    + para([run(t, { bold: isHead, size })], { align: textCols.includes(k) ? undefined : 'center', before: 20, after: 20 }) + '</w:tc>';
  const tr = (cells, isHead) => `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map((t, k) => cell(t ?? '', k, isHead)).join('')}</w:tr>`;
  // a row { span: 'CAY (2026-27)' } is one cell across the whole table (a sub-heading)
  const spanRow = (t) => `<w:tr><w:tc><w:tcPr><w:tcW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:gridSpan w:val="${n}"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:tcPr>${para([run(t, { bold: true, size })], { before: 20, after: 20 })}</w:tc></w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:jc w:val="center"/>${BORDER}<w:tblLayout w:type="fixed"/></w:tblPr>`
    + `<w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>`
    + tr(head.slice(0, n), true) + rows.map((r) => (r && !Array.isArray(r) && r.span !== undefined ? spanRow(r.span) : tr(head.map((_, k) => r[k]), false))).join('') + '</w:tbl>';
}

/**
 * Apply edits to the document XML by table number. edits: { [tableIndex]: { replace?: xml, fill?: fn, after?: xml } }
 * plus { end: xml } to add before the final section properties. Tables are counted in the original document.
 */
export function applyEdits(xml, edits) {
  const tables = findTables(xml);
  let out = ''; let pos = 0;
  tables.forEach((t, i) => {
    const e = edits[i];
    out += xml.slice(pos, t.start);
    let tbl = xml.slice(t.start, t.end);
    if (e?.fill) tbl = fillTable(tbl, e.fill);
    if (e?.replace !== undefined) tbl = e.replace;
    out += tbl + (e?.after || '');
    pos = t.end;
  });
  let rest = xml.slice(pos);
  if (edits.end && edits.endBefore) {
    // before the paragraph that holds this text (e.g. the "Declaration" heading), so the signature stays last
    const t = rest.indexOf(`>${edits.endBefore}<`);
    const p = t >= 0 ? rest.lastIndexOf('<w:p ', t) : -1;
    const q = t >= 0 ? rest.lastIndexOf('<w:p>', t) : -1;
    const at = Math.max(p, q);
    if (at >= 0) return out + rest.slice(0, at) + edits.end + rest.slice(at);
  }
  if (edits.end) {
    const k = rest.lastIndexOf('<w:sectPr');
    rest = k >= 0 ? rest.slice(0, k) + edits.end + rest.slice(k) : rest.replace('</w:body>', `${edits.end}</w:body>`);
  }
  return out + rest;
}

/** Add external hyperlinks to word/_rels/document.xml.rels. links: [{ id, url }]. */
export function addLinks(relsXml, links) {
  const add = links.map((l) => `<Relationship Id="${l.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEsc(l.url)}" TargetMode="External"/>`).join('');
  return relsXml.replace('</Relationships>', `${add}</Relationships>`);
}

/** Make sure the document declares the "r" namespace used by hyperlinks. */
export function ensureRelNs(xml) {
  return /xmlns:r=/.test(xml.slice(0, 3000)) ? xml : xml.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
}
