// Fill the department's blank QAR (Word) for one semester, keeping its own layout:
//   • the cover table (programme, semester / AY, reporting period, prepared by, submission date);
//   • the "Document/Link/Location" column of each evaluation table: the evidence picked in the sub-criterion's
//     workspace, and a link to the workspace in the NBA Tracker;
//   • the OBE tables: 1.3.2 (POs and courses), 1.5 (programme articulation matrix), 3.8.1 (PO / PSO attainment),
//     and the OBE tables of 1.4.1, 1.4.2, 3.7.1, 3.7.2, 8.1.1 and 8.1.2 added under their sections;
//   • the department's written answer of each sub-criterion, under its section.
// Tables whose first words differ from the expected template are left untouched and reported.
import JSZip from 'jszip';
import { QAR_TABLES, ANCHOR, TEMPLATE_TABLE_COUNT } from './map.js';
import { findTables, tableText, para, run, makeTable, applyEdits, addLinks, ensureRelNs } from './docx.js';

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const plain = (t) => ({ head: t.head, rows: t.rows.map((r) => r.map((c) => (c && typeof c === 'object' ? String(c.t ?? '') : String(c ?? '')))) });

/** OBE tables added under the section they belong to: [table index in the template, key in the OBE tables]. */
const OBE_EXTRA = [[13, 't141'], [14, 't142'], [31, 't371'], [32, 't372'], [77, 't811'], [78, 't812']];

/** Does the template still look like the one the map was made from? Returns { ok: Set of table numbers, problems }. */
export function checkTemplate(xml) {
  const spans = findTables(xml);
  const ok = new Set(); const problems = [];
  if (spans.length !== TEMPLATE_TABLE_COUNT) problems.push(`The template has ${spans.length} tables; ${TEMPLATE_TABLE_COUNT} were expected. Tables that no longer match are left as they are.`);
  for (const t of QAR_TABLES) {
    const s = spans[t.i];
    if (!s) continue;
    const text = tableText(xml.slice(s.start, s.end));
    if (norm(text[0]?.[0]).startsWith(t.sig) && (t.kind !== 'eval' || (text[0]?.length || 0) === t.cols)) ok.add(t.i);
    else problems.push(`Table ${t.i + 1}${t.code ? ` (${t.code})` : ''} does not match the expected template, so it was not filled.`);
  }
  return { ok, problems };
}

/**
 * Build the filled QAR.
 *   template: Buffer of the blank QAR
 *   header:   { program, degree, semesterAy, from, to, preparedBy: [names], submissionDate }
 *   items:    { [code]: { narrative, status, statusText, evidence: [{ fileNo, title }], link, qar: { [table]: { cells } | { table } } } }
 *   obe:      { tables (from nbaTables) , codes: ['PO1', …, 'PSO3'], courses: n } or null
 * Returns { buffer, report: { answers, evidenceCells, obeTables, problems } }.
 */
export async function buildQar({ template, header, items = {}, obe = null, codeOrder = [] }) {
  const zip = await JSZip.loadAsync(template);
  let xml = await zip.file('word/document.xml').async('string');
  const { ok, problems } = checkTemplate(xml);
  const edits = {}; const links = []; const report = { answers: 0, evidenceCells: 0, obeTables: 0, dataTables: 0, problems };
  const linkId = (url) => { const id = `rIdQar${links.length + 1}`; links.push({ id, url }); return id; };
  const after = (i, x) => { if (!x) return; edits[i] = edits[i] || {}; edits[i].after = (edits[i].after || '') + x; };

  // cover table
  if (ok.has(0)) {
    const vals = [header.program, header.degree, header.semesterAy, [header.from, header.to].filter(Boolean).join('  to  '),
      (header.preparedBy || []).filter(Boolean).map((n, k) => `${k + 1}) ${n}`).join('\n'), header.submissionDate];
    edits[0] = { fill: (r, c) => (c === 1 && vals[r] ? para(vals[r]) : null) };
  }

  // evidence column of the evaluation tables
  for (const t of QAR_TABLES.filter((x) => x.kind === 'eval' && ok.has(x.i))) {
    const it = items[t.code];
    if (!it || (!it.evidence?.length && !it.link)) continue;
    const id = it.link ? linkId(it.link) : null;
    const first = [
      ...(it.evidence || []).map((e) => para([run(`${e.fileNo ? `${e.fileNo} · ` : ''}${e.title}`, { size: 18 })], { after: 40 })),
      id ? para([run(`NBA Tracker: ${t.code} (${it.evidence?.length ? 'evidence' : 'workspace'})`, { size: 18, color: '1F4E9E', link: id })]) : ''
    ].join('');
    edits[t.i] = { ...(edits[t.i] || {}), fill: (r, c) => (r === 1 && c === t.docCol ? first : (r > 1 && c === t.docCol && it.evidence?.length ? para([run('As above', { size: 18, italic: true })]) : null)) };
    if (it.evidence?.length) report.evidenceCells += 1;
  }

  // OBE tables
  const T = obe?.tables; const codes = obe?.codes || [];
  if (T && obe.courses > 0) {
    const pos = codes;
    const repl = (i, tbl) => { if (ok.has(i)) { edits[i] = { ...(edits[i] || {}), replace: tbl }; report.obeTables += 1; } };
    const t132 = plain(T.t132);
    repl(12, makeTable(['PO / PSO', 'List of courses'], t132.rows, { total: 9000, widths: [1, 5], textCols: [1] }));
    const t142 = plain(T.t142);
    repl(16, makeTable(['Course code', 'Course name', ...pos], t142.rows, { total: 9400, widths: [2.2, 4, ...pos.map(() => 1)], textCols: [1], size: 16 }));
    const t38 = plain(T.t38);
    const direct = T.summary?.direct || {};
    const f2 = (v) => (v === null || v === undefined ? '' : (Math.round(v * 100) / 100).toFixed(2));
    if (t38.rows.length) repl(33, makeTable(['Course', ...pos], [...t38.rows, ['Direct attainment', ...pos.map((c) => f2(direct[c]))]], { total: 9400, widths: [2.4, ...pos.map(() => 1)], size: 16 }));
    if (t38.rows.length) repl(35, makeTable(['Assessment', ...pos], [['Direct attainment', ...pos.map((c) => f2(direct[c]))], ['Indirect attainment', ...pos.map(() => '')], ['Overall attainment', ...pos.map(() => '')]], { total: 9400, widths: [2.4, ...pos.map(() => 1)], size: 16 }));
    for (const [i, key] of OBE_EXTRA) {
      const tb = T[key]; if (!tb?.rows?.length || !ok.has(i)) continue;
      const p = plain(tb);
      const n = p.head.length;
      const widths = { t141: [0.7, 1.6, 0.8, 6], t142: [2.2, 4, ...Array(Math.max(0, n - 2)).fill(1)], t371: [2.2, 2, 3, 1, 3],
        t372: [2.2, ...Array(Math.max(0, n - 2)).fill(1), 2], t811: [1.6, 0.9, 1.1, 1, 3, 3], t812: [1.6, 1, 1, 1, 3, 3] }[key];
      const text = { t141: [3], t142: [1], t371: [0, 1, 2, 4], t811: [4, 5], t812: [4, 5] }[key] || [];
      after(i, para([run(`From the OBE course files (${obe.courses} course file${obe.courses === 1 ? '' : 's'}):`, { bold: true, size: 18 })], { before: 120, after: 60 })
        + makeTable(p.head, p.rows, { total: 9400, widths: widths && widths.length === n ? widths : null, textCols: text, size: 16 }));
      report.obeTables += 1;
    }
  }

  // number tables and lists from the data forms (C4 onward): cells filled in place, lists rebuilt
  const cellsOf = {}; const tableOf = {}; const endTables = {};
  const tableXml = (t) => {
    const text = t.head.map((_, j) => j).filter((j) => t.rows.some((r) => Array.isArray(r) && String(r[j] || '').length > 14));
    // column widths follow the content: the longest word of the heading, and the length of the longest cell
    const widths = t.head.map((h, j) => {
      const word = Math.max(...String(h).split(/\s+/).map((x) => x.length));
      const cell = Math.max(0, ...t.rows.map((r) => (Array.isArray(r) ? String(r[j] ?? '').length : 0)));
      return Math.max(word * 0.55, Math.sqrt(Math.min(cell, 80)) * 1.6, 2.2);
    });
    return para([run(t.title, { bold: true, size: 18 })], { before: 160, after: 60 })
      + makeTable(t.head, t.rows, { total: 9600, widths, textCols: text, size: t.head.length > 7 ? 14 : 16 });
  };
  for (const [code, it] of Object.entries(items)) {
    for (const [k, out] of Object.entries(it.qar || {})) {
      if (k === 'end') { const xs = (out.after || []).filter((t) => t?.rows?.length); if (xs.length) { endTables[code] = xs.map(tableXml).join(''); report.dataTables = (report.dataTables || 0) + xs.length; } continue; }
      const i = Number(k);
      if (out.cells) for (const [r, cols] of Object.entries(out.cells)) for (const [c, val] of Object.entries(cols)) {
        if (val === '' || val === null || val === undefined) continue;
        ((cellsOf[i] = cellsOf[i] || {})[r] = cellsOf[i][r] || {})[c] = String(val);
      }
      if (out.table) tableOf[i] = out.table;
      if (out.after && ok.has(i)) {
        for (const t of out.after) {
          if (!t?.rows?.length) continue;
          after(i, tableXml(t));
          report.dataTables = (report.dataTables || 0) + 1;
        }
      }
    }
  }
  for (const [k, cells] of Object.entries(cellsOf)) {
    const i = Number(k); if (!ok.has(i)) continue;
    const prev = edits[i]?.fill;
    edits[i] = { ...(edits[i] || {}), fill: (r, c, cell, text) => (cells[r]?.[c] !== undefined ? para(cells[r][c]) : (prev ? prev(r, c, cell, text) : null)) };
    report.dataTables = (report.dataTables || 0) + 1;
  }
  for (const [k, t] of Object.entries(tableOf)) {
    const i = Number(k); if (!ok.has(i)) continue;
    const text = t.head.map((_, j) => j).filter((j) => j > 0 && t.rows.some((r) => Array.isArray(r) && String(r[j] || '').length > 12));
    const many = t.head.length > 10;
    edits[i] = { ...(edits[i] || {}), replace: makeTable(t.head, t.rows, { total: many ? 9800 : 9400, widths: t.widths && t.widths.length === t.head.length ? t.widths : t.head.map((_, j) => (j === 0 ? 0.6 : (text.includes(j) ? (many ? 1.6 : 3) : (many ? 1 : 1.4)))), textCols: t.textCols || text, size: many ? 13 : 18 }) };
    report.dataTables = (report.dataTables || 0) + 1;
  }

  // the written answers, under their sections (in the order of the template), or at the end
  const answer = (code, it) => {
    const lines = String(it.narrative || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return para([run(`Department's response – ${code}`, { bold: true }), run(it.statusText ? `   (${it.statusText})` : '', { italic: true, color: '666666', size: 18 })], { before: 160, after: 60 })
      + lines.map((l) => para(l, { after: 80 })).join('');
  };
  const rest = [];
  for (const code of codeOrder.length ? codeOrder : Object.keys(items)) {
    const it = items[code];
    const has = it && String(it.narrative || '').trim();
    if (!has && !endTables[code]) continue;
    const i = ANCHOR[code];
    const xml = (has ? answer(code, it) : para([run(`${code} ${it.title || ''}`.trim(), { bold: true })], { before: 160, after: 60 })) + (endTables[code] || '');
    if (i !== undefined && ok.has(i)) after(i, xml); else rest.push(xml);
    if (has) report.answers += 1;
  }
  if (rest.length) edits.end = para([run('Other sub-criteria', { bold: true, size: 28 })], { style: 'Heading1', before: 240 }) + rest.join('');
  edits.endBefore = 'Declaration';

  xml = ensureRelNs(applyEdits(xml, edits));
  zip.file('word/document.xml', xml);
  if (links.length) {
    const rels = await zip.file('word/_rels/document.xml.rels').async('string');
    zip.file('word/_rels/document.xml.rels', addLinks(rels, links));
  }
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer, report };
}
