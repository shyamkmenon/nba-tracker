// Reading .csv and .xlsx files into rows of text (JavaScript copy of LmsCsv::rows / csvRows / xlsxRows / unzip).
// The .xlsx reader works like the PHP one: it unzips the file itself (Node's zlib) and reads the first sheet's XML,
// so both apps see exactly the same cell values. No extra package is needed.
//
// Rows are returned as an array of [rowIndex, cells[]] pairs (row indices may have gaps, as in Excel).

import zlib from 'node:zlib';
import path from 'node:path';

export function fileError(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

/** All rows of a .csv or .xlsx file. buffer: file contents; originalName: to see the extension. */
export function readSheetRows(buffer, originalName = '') {
  const ext = path.extname(originalName).toLowerCase().replace('.', '');
  // a row whose first cell starts with "#" is a note (the downloadable templates carry their examples and help that way)
  const rows = (ext === 'xlsx' ? xlsxRows(buffer) : csvRows(buffer))
    .filter(([, cells]) => !/^\s*#\s*[A-Za-z]/.test(String((cells || []).find((c) => String(c ?? '').trim() !== '') ?? '').replace(/^\uFEFF/, '')));
  if (!rows.length) throw fileError('The file is empty.');
  return rows;
}

// ---------------------------------------------------------------- CSV

/** Rows of a CSV file (comma or semicolon), like PHP fgetcsv(). */
export function csvRows(buffer) {
  let text = (Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer)).replace(/^\uFEFF/, '');
  const firstLine = text.split('\n', 1)[0];
  const delim = (firstLine.split(';').length - 1) > (firstLine.split(',').length - 1) ? ';' : ',';
  const rows = [];
  let row = []; let field = ''; let inQuotes = false; let i = 0; let fieldStarted = false;
  const endField = () => { row.push(field); field = ''; fieldStarted = false; };
  const endRow = () => {
    endField();
    // PHP returns [null] for an empty line; keep it as one empty cell so line numbers stay right
    rows.push(row.length === 1 && row[0] === "" ? [null] : row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += ch; i += 1; continue;
    }
    if (ch === '"' && !fieldStarted) { inQuotes = true; fieldStarted = true; i += 1; continue; }
    if (ch === delim) { endField(); i += 1; continue; }
    if (ch === '\r' && text[i + 1] === '\n') { endRow(); i += 2; continue; }
    if (ch === '\n' || ch === '\r') { endRow(); i += 1; continue; }
    field += ch; fieldStarted = true; i += 1;
  }
  if (field !== '' || row.length || fieldStarted) endRow();
  if (rows.length) rows[0][0] = String(rows[0][0] ?? '').replace(/^\uFEFF/, '');
  return rows.map((r, idx) => [idx, r]);
}

// ---------------------------------------------------------------- XLSX

/** Read files out of a zip archive (an .xlsx is a zip). names: exact names; pattern: RegExp for more. */
export function unzip(buffer, names, pattern = /^$/) {
  const data = Buffer.from(buffer);
  const want = (n) => names.includes(n) || pattern.test(n);
  if (data.length < 22) throw fileError('This is not a valid .xlsx file.');
  const eocd = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw fileError('This is not a valid .xlsx file.');
  const total = data.readUInt16LE(eocd + 10);
  let p = data.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < total; i += 1) {
    if (data.readUInt32LE(p) !== 0x02014b50) throw fileError('The .xlsx file is damaged.');
    const method = data.readUInt16LE(p + 10);
    const csize = data.readUInt32LE(p + 20);
    const nlen = data.readUInt16LE(p + 28);
    const elen = data.readUInt16LE(p + 30);
    const clen = data.readUInt16LE(p + 32);
    const local = data.readUInt32LE(p + 42);
    const name = data.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + elen + clen;
    if (!want(name)) continue;
    const lnlen = data.readUInt16LE(local + 26);
    const lelen = data.readUInt16LE(local + 28);
    const start = local + 30 + lnlen + lelen;
    const raw = data.subarray(start, start + csize);
    if (method === 0) out[name] = raw.toString('utf8');
    else if (method === 8) {
      try { out[name] = zlib.inflateRawSync(raw).toString('utf8'); } catch { throw fileError('The .xlsx file could not be unpacked.'); }
    } else throw fileError('This .xlsx file uses an unsupported compression. Save it again in Excel, or save as CSV.');
  }
  return out;
}

const decodeXml = (s) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&');

/** Text of every <t> element in a piece of XML (phonetic <rPh> parts left out). */
function textOf(xml) {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  const re = /<t(?:\s[^>]*)?\/>|<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(clean))) out += decodeXml(m[1] ?? '');
  return out;
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : null;
};

/** Rows of the first sheet of an .xlsx file (values only; formatting is ignored). */
export function xlsxRows(buffer) {
  const files = unzip(buffer, ['xl/sharedStrings.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'], /^xl\/worksheets\/sheet\d+\.xml$/);
  const shared = [];
  if (files['xl/sharedStrings.xml'] !== undefined) {
    const re = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
    let m;
    while ((m = re.exec(files['xl/sharedStrings.xml']))) shared.push(textOf(m[1] ?? ''));
  }
  let sheet = 'xl/worksheets/sheet1.xml';
  const wb = files['xl/workbook.xml'] || ''; const rels = files['xl/_rels/workbook.xml.rels'] || '';
  const sm = wb.match(/<sheet\b[^>]*r:id="([^"]+)"/);
  if (wb && rels && sm) {
    const esc = sm[1].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const tm = rels.match(new RegExp(`<Relationship\\b[^>]*Id="${esc}"[^>]*Target="([^"]+)"`));
    if (tm) sheet = `xl/${tm[1].replace(/^\/?xl\//, '').replace(/^\/+/, '')}`;
  }
  const xml = files[sheet];
  if (xml === undefined) throw fileError('The first sheet of the .xlsx file could not be read.');
  const dataPart = (xml.match(/<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/) || [])[1] || '';
  const rows = new Map();
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rm;
  while ((rm = rowRe.exec(dataPart))) {
    const rAttr = attr(` ${rm[1]}`, 'r');
    const ri = rAttr !== null ? Number(rAttr) - 1 : (rows.size ? Math.max(...rows.keys()) + 1 : 0);
    const cells = new Map(); let next = 1;
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(rm[2] || ''))) {
      const tag = ` ${cm[1]}`; const inner = cm[2] || '';
      let col = next;
      const ref = attr(tag, 'r');
      const lm = ref ? ref.match(/^([A-Z]+)/) : null;
      if (lm) { col = 0; for (const ch of lm[1]) col = col * 26 + (ch.charCodeAt(0) - 64); }
      next = col + 1;
      const type = attr(tag, 't') ?? '';
      const vm = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
      const v = vm ? decodeXml(vm[1]) : '';
      let value;
      if (type === 's') value = shared[Math.trunc(Number(v)) || 0] ?? '';
      else if (type === 'inlineStr') {
        // like PHP $c->is->t: the first <t> directly inside <is> (rich-text runs are not read)
        const im = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/);
        const direct = im ? im[1].replace(/<r\b[\s\S]*?<\/r>/g, '').replace(/<rPh\b[\s\S]*?<\/rPh>/g, '') : '';
        const tm = direct.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/);
        value = tm ? decodeXml(tm[1]) : '';
      }
      else value = v;
      cells.set(col - 1, value);
    }
    if (cells.size) {
      const max = Math.max(...cells.keys());
      const r = Array(max + 1).fill('');
      for (const [k, v] of cells) r[k] = v;
      rows.set(ri, r);
    }
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]);
}
