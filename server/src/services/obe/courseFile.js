// The outcomes-and-mapping part of a course file (ported from public/course/details.php, wk.php,
// app/views/pi_mapping.php, justify.php, final.php and app/lib/MappingReport.php). Pure: no database.
//
// Shapes:
//   tree:  [{ id, code, title, type: 'PO'|'PSO', statement, wks: [wkCode], competencies: [{ code, statement, pis: [{ id, code, statement }] }] }]
//   cos:   [{ id, co_no, statement, bloom, kLevel, wks: [wkCode] }]
//   cells: [{ coId, outcomeId, piIds: [piId], strength, value, justification }]   one per CO x outcome
import { computeMapping, wkAllowed, pairAllowed, wkSuggests, wordCount, wkShort, draftJustification, piCount, MIN_JUSTIFICATION_WORDS } from './mapping.js';
import { phpInt, letterSort } from './offerings.js';
import { ptrim, numberFormat } from './php.js';

export const BLOOM = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];
export { MIN_JUSTIFICATION_WORDS };

const S = (x) => String(x);

/** The offering's outcome tree in plain form (string ids), POs before PSOs. */
export function plainTree(tree) {
  return tree.filter((o) => o.type === 'PO' || o.type === 'PSO').map((o) => ({
    id: S(o._id ?? o.id), code: o.code, title: o.title || '', type: o.type, statement: o.statement || '', wks: [...(o.wks || [])],
    competencies: (o.competencies || []).map((c) => ({ code: c.code || '', statement: c.statement || '', pis: (c.pis || []).map((p) => ({ id: S(p._id ?? p.id), code: p.code || '', statement: p.statement })) }))
  }));
}

/** The offering's COs in plain form. */
export const plainCos = (cos) => [...(cos || [])].sort((a, b) => a.coNo - b.coNo).map((c) => ({ id: S(c._id ?? c.id), co_no: c.coNo, statement: c.statement || '', bloom: c.bloom || '', kLevel: c.kLevel || '', wks: [...(c.wks || [])] }));

/** { outcomeId: [wkCode] } for POs that have WK links; { coId: [wkCode] } for COs. */
export const poWkOf = (tree) => Object.fromEntries(tree.filter((o) => o.type === 'PO' && o.wks.length).map((o) => [o.id, o.wks]));
export const coWkOf = (cos) => Object.fromEntries(cos.map((c) => [c.id, c.wks]));

/** { piId: [coId] } from the cells. */
export function ticksOf(cells) {
  const t = {};
  for (const c of cells) for (const p of c.piIds || []) (t[S(p)] = t[S(p)] || []).push(S(c.coId));
  return t;
}

// ------------------------------------------------------------------ details.php

/**
 * The CO form: { count, cos: [{ statement, bloom, kLevel }] (CO1 first) }.
 * Returns { n, rows: [{ co_no, statement, bloom, kLevel }], errors } — errors only when completing.
 */
export function checkCos(post, complete) {
  const n = Math.max(1, Math.min(6, phpInt(post.count)));
  const rows = []; const errors = [];
  for (let i = 1; i <= n; i++) {
    const r = (post.cos || [])[i - 1] || {};
    const statement = ptrim(String(r.statement ?? ''));
    const b = String(r.bloom ?? ''); const k = String(r.kLevel ?? '');
    rows.push({ co_no: i, statement, bloom: BLOOM.includes(b) ? b : '', kLevel: /^K[1-6]$/.test(k) ? k : '' });
    if (complete && wordCount(statement) < 3) errors.push(`CO${i} needs a full statement.`);
  }
  return { n, rows, errors };
}

// ------------------------------------------------------------------ mapping values

/**
 * Recalculate every CO x outcome cell from its PI ticks (recompute_mapping). Keeps justifications.
 * Cells of removed COs or outcomes are dropped; ticks on PIs that no longer exist are ignored in the count.
 */
export function recompute(cos, tree, cells, rules) {
  const byKey = new Map(cells.map((c) => [`${S(c.coId)}|${S(c.outcomeId)}`, c]));
  const vals = computeMapping(cos, tree, ticksOf(cells), rules);
  const out = [];
  for (const co of cos) for (const o of tree) {
    const old = byKey.get(`${co.id}|${o.id}`);
    const v = vals[co.id][o.id];
    out.push({ coId: co.id, outcomeId: o.id, piIds: (old?.piIds || []).map(S), strength: v.strength, value: v.value, justification: old?.justification ?? null });
  }
  return out;
}

/** Non-blank mapping cells that still need a justification. */
export const missingJustifications = (cells) => cells.filter((c) => c.value !== null && c.value !== undefined && wordCount(c.justification) < MIN_JUSTIFICATION_WORDS).length;

/** Remove PI ticks the CO-WK step no longer supports (prune_unsupported_ticks). Returns { cells, removed }. */
export function pruneUnsupported(cos, tree, cells) {
  const poWk = poWkOf(tree); const allowed = wkAllowed(cos, coWkOf(cos), poWk);
  let removed = 0;
  const next = cells.map((c) => {
    if (pairAllowed(allowed, poWk, S(c.coId), S(c.outcomeId))) return c;
    removed += (c.piIds || []).length;
    return { ...c, piIds: [] };
  });
  return { cells: next, removed };
}

/** The outcomes shown on the CO-PO / CO-PSO page; POs not selected by the CO-WK step are hidden. */
export function visibleOutcomes(type, cos, tree) {
  const list = tree.filter((o) => o.type === type);
  if (type !== 'PO') return { list, hidden: [], allowed: {} };
  const poWk = poWkOf(tree); const allowed = wkAllowed(cos, coWkOf(cos), poWk);
  const hidden = [];
  const shown = list.filter((o) => {
    if (!poWk[o.id]) return true;
    if (Object.values(allowed).some((l) => l.map(S).includes(o.id))) return true;
    hidden.push(o.code);
    return false;
  });
  return { list: shown, hidden, allowed };
}

/**
 * Save the CO-PO or CO-PSO page (pi_mapping.php): ticks = { piId: [coId] } for the outcomes shown.
 * PO page: every PO tick is replaced (hidden POs lose theirs, as in PHP). PSO page: only PSO ticks.
 * Ticks on unknown PIs / COs or on pairs the CO-WK step does not allow are ignored.
 */
export function applyPiTicks(type, cos, tree, cells, ticks) {
  const { list, allowed } = visibleOutcomes(type, cos, tree);
  const poWk = poWkOf(tree);
  const coIds = new Set(cos.map((c) => c.id));
  const piOutcome = {};
  for (const o of list) for (const c of o.competencies) for (const p of c.pis) piOutcome[p.id] = o.id;
  const typeOf = Object.fromEntries(tree.map((o) => [o.id, o.type]));
  const fresh = new Map();
  for (const [pi, cs] of Object.entries(ticks || {})) {
    const oid = piOutcome[pi];
    if (!oid) continue;
    for (const co of [...new Set((cs || []).map(S))]) {
      if (!coIds.has(co) || !pairAllowed(allowed, poWk, co, oid)) continue;
      const k = `${co}|${oid}`;
      (fresh.get(k) || fresh.set(k, []).get(k)).push(pi);
    }
  }
  return cells.map((c) => (typeOf[S(c.outcomeId)] === type ? { ...c, piIds: fresh.get(`${S(c.coId)}|${S(c.outcomeId)}`) || [] } : c));
}

// ------------------------------------------------------------------ justify.php

/** Every cell that needs a justification, with the ticked PIs, WK hint and a draft paragraph. */
export function justificationCells(cos, tree, cells, wks) {
  const byKey = new Map(cells.map((c) => [`${S(c.coId)}|${S(c.outcomeId)}`, c]));
  const poWk = poWkOf(tree); const coWk = coWkOf(cos);
  const wkByCode = Object.fromEntries(wks.map((w) => [w.code, w]));
  const out = [];
  for (const co of cos) for (const o of tree) {
    const m = byKey.get(`${co.id}|${o.id}`);
    if (!m || m.value === null || m.value === undefined) continue;
    const ticked = new Set((m.piIds || []).map(S));
    const pis = o.competencies.flatMap((c) => c.pis).filter((p) => ticked.has(p.id));
    const common = wks.map((w) => w.code).filter((code) => (coWk[co.id] || []).includes(code) && (poWk[o.id] || []).includes(code));
    const wkTexts = Object.fromEntries(common.map((code) => [code, wkShort(wkByCode[code].statement)]));
    out.push({
      coId: co.id, co_no: co.co_no, coStatement: co.statement, outcomeId: o.id, code: o.code, title: o.title, type: o.type, statement: o.statement,
      value: m.value, strength: m.strength, pis, justification: m.justification || '',
      wkHint: o.type === 'PO' && poWk[o.id] ? (wkSuggests(coWk, poWk, co.id, o.id) ? 'supports' : 'none') : null,
      draft: draftJustification(co, o, pis, m.value, piCount(o), wkTexts)
    });
  }
  return out;
}

/** Store the posted texts ({ 'coId|outcomeId': text }); returns { cells, short: ['CO1–PO2', …] }. */
export function applyJustifications(cells, need, texts) {
  const want = new Set(need.map((c) => `${c.coId}|${c.outcomeId}`));
  const short = [];
  for (const c of need) if (wordCount(texts?.[`${c.coId}|${c.outcomeId}`] ?? '') < MIN_JUSTIFICATION_WORDS) short.push(`CO${c.co_no}–${c.code}`);
  const next = cells.map((c) => {
    const k = `${S(c.coId)}|${S(c.outcomeId)}`;
    if (!want.has(k)) return c;
    const t = ptrim(String(texts?.[k] ?? ''));
    return { ...c, justification: t === '' ? null : t };
  });
  return { cells: next, short };
}

// ------------------------------------------------------------------ MappingReport.php

const cell = (t, c = '') => ({ t: String(t), c });
const pct1 = (s) => numberFormat(Number(s || 0), 1).replace(/0+$/, '').replace(/\.$/, '');

/** The mapping tables of one offering, as data: { final, wkT, wkPo, str, just, flags }. */
export function mappingReport(cos, tree, cells, wks) {
  const byKey = new Map(cells.map((c) => [`${S(c.coId)}|${S(c.outcomeId)}`, c]));
  const get = (co, o) => byKey.get(`${co.id}|${o.id}`);
  const poWk = poWkOf(tree); const coWk = coWkOf(cos);
  const pos = tree.filter((o) => o.type === 'PO');

  const final = { head: ['CO', ...tree.map((o) => o.code)], rows: [], avg: [] };
  const cols = {};
  for (const co of cos) {
    const r = [cell(`CO${co.co_no}`, 'co')];
    tree.forEach((o, i) => {
      const v = get(co, o)?.value ?? null;
      r.push(cell(v === null ? '-' : v, v ? `val v${v}` : 'val'));
      if (v !== null) (cols[i] = cols[i] || []).push(v);
    });
    final.rows.push(r);
  }
  final.avg = [cell('Average', 'co'), ...tree.map((o, i) => cell(cols[i] ? numberFormat(cols[i].reduce((a, b) => a + b, 0) / cols[i].length, 2) : '-', 'val'))];

  const wkT = { head: ['CO', 'Course Outcome', ...wks.map((w) => w.code)], rows: cos.map((co) => [cell(`CO${co.co_no}`, 'co'), cell(co.statement, 'txt'), ...wks.map((w) => cell(co.wks.includes(w.code) ? 'y' : '', 'c yes'))]) };
  const wkPo = { head: ['CO', ...pos.map((o) => o.code)], rows: cos.map((co) => [cell(`CO${co.co_no}`, 'co'), ...pos.map((o) => cell(wkSuggests(coWk, poWk, co.id, o.id) ? 'Y' : '', 'c yes'))]) };
  const str = { head: ['CO', ...tree.map((o) => `${o.code} (${piCount(o)} PIs)`)], rows: cos.map((co) => [cell(`CO${co.co_no}`, 'co'), ...tree.map((o) => cell(pct1(get(co, o)?.strength ?? 0), 'c'))]) };

  const just = { head: ['CO', 'PO / PSO', 'Value', 'Justification'], rows: [] };
  for (const co of cos) for (const o of tree) {
    const m = get(co, o);
    if (!m || m.value === null) continue;
    just.rows.push([cell(`CO${co.co_no}`, 'co'), cell(o.code, 'c'), cell(m.value, `val v${m.value}`), cell(m.justification || '(not written yet)', 'txt')]);
  }

  const flags = [];
  for (const co of cos) for (const o of pos) {
    const links = poWk[o.id] || [];
    if (!links.length) continue;
    const v = get(co, o)?.value ?? null;
    const w = wkSuggests(coWk, poWk, co.id, o.id);
    const names = links.join(', ');
    if (v !== null && !w) flags.push(['warn', `CO${co.co_no} to ${o.code} has value ${v} from the PIs, but none of ${names} is ticked for CO${co.co_no}. Check the CO–WK step or the PI ticks.`]);
    else if (v === null && w) flags.push(['info', `CO${co.co_no} to ${o.code}: the WK mapping suggests a link, but too few PIs are ticked for a value of 2 or 3.`]);
  }
  return { final, wkT, wkPo, str, just, flags };
}

// ------------------------------------------------------------------ Word / PDF (MappingReport.php table_word, send_report)

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const nl2br = (s) => s.replace(/(\r\n|\n\r|\n|\r)/g, '<br />$1');
const mbLen = (s) => [...String(s)].length;

/** A table with inline styles that Word understands. */
export function tableWord(t, withAvg = false) {
  const cs = 'border:solid windowtext 1.0pt;padding:3pt 5pt;font-family:Calibri,Arial,sans-serif;font-size:10pt;vertical-align:middle;';
  const fill = { v1: '#EEF4F0', v2: '#CFE3D9', v3: '#8FC1A9' };
  let h = '<table border="1" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:none;width:100%"><tr>';
  const txtCol = (t.rows[0] || []).map((c) => c.c.includes('txt'));
  t.head.forEach((x, i) => {
    const w = txtCol[i] ? '' : ` width="${mbLen(x) > 5 ? 64 : 46}"`;
    h += `<th${w} style="${cs}background:#D9E2F3;font-weight:bold;text-align:center;${txtCol[i] ? '' : 'white-space:nowrap;'}">${esc(x)}</th>`;
  });
  h += '</tr>';
  const rows = withAvg && t.avg?.length ? [...t.rows, t.avg] : t.rows;
  for (const r of rows) {
    h += '<tr>';
    for (const c of r) {
      const isTxt = c.c.includes('txt');
      let st = cs + (isTxt ? 'text-align:left;' : 'text-align:center;white-space:nowrap;');
      if (c.c === 'co' || c.c.includes('val')) st += 'font-weight:bold;';
      const m = /v([123])/.exec(c.c);
      if (m) st += `background:${fill[`v${m[1]}`]};`;
      const w = isTxt ? '' : ` width="${mbLen(c.t) > 5 ? 64 : 46}"`;
      h += `<td${w} style="${st}">${nl2br(esc(c.t))}</td>`;
    }
    h += '</tr>';
  }
  return `${h}</table>`;
}

export const REPORT_SECTIONS = { course: 'Course details & COs', wk: 'CO–WK mapping', wkpo: 'CO–PO mapping w.r.t. WK', final: 'Final CO–PO–PSO mapping', strength: 'Mapping strength (%)', just: 'Justifications', flags: 'WK consistency remarks' };
export const DEFAULT_SECTIONS = ['course', 'wk', 'wkpo', 'final', 'just'];

/**
 * The body of the mapping report (final.php "download").
 * meta: { institution, department, code, name, category, ltpc, semester, scheme, year, batchDivision, faculty: [{ name, designation, coordinator }], ignoreLow, date: 'dd-mm-yyyy' }
 */
export function mappingReportBody(R, cos, wks, meta, sections, withAvg) {
  const on = Object.keys(REPORT_SECTIONS).filter((k) => sections.includes(k));
  const H = (s) => `<h2 style="font-family:Calibri,Arial;color:#1F4E8C;font-size:13pt;margin:14pt 0 6pt">${esc(s)}</h2>`;
  const P = (s, size = 10) => `<p style="font-family:Calibri,Arial;font-size:${size}pt;margin:3pt 0">${s}</p>`;
  let b = `<p style="text-align:center;font-family:Calibri,Arial;font-size:13pt;font-weight:bold;margin:0">${esc(meta.institution)}</p>`
    + `<p style="text-align:center;font-family:Calibri,Arial;font-size:11pt;margin:0 0 6pt">Department of ${esc(meta.department)}</p>`
    + `<p style="text-align:center;font-family:Calibri,Arial;font-size:14pt;font-weight:bold;color:#1F4E8C;margin:4pt 0 10pt">CO – PO – PSO Mapping : ${esc(`${meta.code} ${meta.name}`)}</p>`;
  if (on.includes('course')) {
    const fac = meta.faculty.map((f) => f.name + (f.coordinator ? ' (Coordinator)' : '')).join(', ');
    const pairs = [['Course code', meta.code], ['Course name', meta.name], ['Category', meta.category], ['L-T-P-R / credits', meta.ltpc ? `${meta.ltpc}${meta.credits != null ? ` / ${meta.credits}` : ''}` : ''],
      ['Semester', String(meta.semester)], ['Scheme', meta.scheme || ''], ['Academic year', meta.year], ['Batch / division', meta.batchDivision], ['Faculty', fac], ['', '']];
    const det = { head: ['Item', 'Detail', 'Item', 'Detail'], rows: [] };
    for (let i = 0; i < pairs.length; i += 2) det.rows.push([cell(pairs[i][0], 'txt'), cell(pairs[i][1], 'txt'), cell(pairs[i + 1][0], 'txt'), cell(pairs[i + 1][1], 'txt')]);
    b += H('Course details') + tableWord(det);
    const coT = { head: ['CO', 'Course Outcome', "Bloom's level", 'K-level'], rows: cos.map((c) => [cell(`CO${c.co_no}`, 'co'), cell(c.statement, 'txt'), cell(c.bloom, ''), cell(c.kLevel, '')]) };
    b += H('Course Outcomes') + P('After the successful completion of the course, students will be able to:') + tableWord(coT);
  }
  if (on.includes('wk')) {
    b += H('CO – WK Mapping') + tableWord(R.wkT)
      + P(`<span style="font-size:8.5pt;color:#555">${wks.map((w) => `<b>${esc(w.code)}</b>: ${esc(String(w.statement).replace(/\s*\([\s\S]*$/, ''))}`).join('<br>')}</span>`, 8.5);
  }
  if (on.includes('wkpo')) b += H('CO – PO Mapping with respect to WK') + tableWord(R.wkPo);
  if (on.includes('final')) b += H('Final CO – PO – PSO Mapping') + tableWord(R.final, withAvg)
    + P(`<span style="font-size:9pt;color:#555">3 – High, 2 – Medium${meta.ignoreLow ? '' : ', 1 – Low'}, "-" – No correlation (from the % of PIs mapped).</span>`, 9);
  if (on.includes('strength')) b += H('Mapping Strength (% of PIs mapped)') + tableWord(R.str);
  if (on.includes('just') && R.just.rows.length) b += H('Justification for mapping') + tableWord(R.just);
  if (on.includes('flags')) b += H('WK consistency remarks') + (R.flags.length ? `<ul>${R.flags.map((f) => `<li style="font-family:Calibri,Arial;font-size:10pt">${esc(f[1])}</li>`).join('')}</ul>` : P('The PI mapping and the WK mapping agree for every CO.'));
  const coord = meta.faculty.find((f) => f.coordinator) || meta.faculty[0] || null;
  b += P(`<br><br>Prepared by: ${esc(coord?.name ?? '')}${coord?.designation ? `, ${esc(coord.designation)}` : ''}${'&nbsp;'.repeat(20)}Verified by: ____________________${'&nbsp;'.repeat(14)}Date: ${meta.date}`);
  return b;
}

/** A report body as a Word file (HTML that Word opens) or a print-ready page ("Save as PDF"). */
export function reportDocument(body, title, filename, kind) {
  if (kind === 'pdf') {
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + esc(filename) + '</title><style>'
      + '@page{size:A4 landscape;margin:12mm}body{margin:0;background:#e9ece8;font-family:Calibri,Carlito,Arial,sans-serif;color:#000}'
      + '.sheet{background:#fff;max-width:277mm;margin:16px auto;padding:12mm;box-sizing:border-box}'
      + '.bar{position:sticky;top:0;background:#1c2b3f;color:#fff;padding:10px 18px;display:flex;gap:14px;align-items:center;font:14px "Segoe UI",system-ui,sans-serif}'
      + '.bar button{background:#1e6b57;color:#fff;border:0;border-radius:4px;padding:7px 16px;font:inherit;cursor:pointer}'
      + 'table{page-break-inside:auto}tr{page-break-inside:avoid}h2{page-break-after:avoid}'
      + '@media print{body{background:#fff}.bar{display:none}.sheet{margin:0;padding:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}'
      + '</style></head><body><div class="bar"><span>To save as PDF, choose “Save as PDF” as the printer. Paper: A4, landscape.</span><button onclick="print()">Print or save as PDF</button></div>'
      + `<div class="sheet">${body}</div><script>addEventListener("load",()=>setTimeout(()=>print(),400));</script></body></html>`;
  }
  return '﻿<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' + esc(title) + '</title>'
    + '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->'
    + '<style>@page Section1{size:841.9pt 595.3pt;mso-page-orientation:landscape;margin:42pt}div.Section1{page:Section1}</style></head><body><div class="Section1">' + body + '</div></body></html>';
}

export const reportFilename = (code) => `CO-PO-PSO_Mapping_${String(code).replace(/[^\w.-]+/g, '_')}`;

/** Division letters in order, for headings ("A, B"). */
export const divisionList = (divisions) => divisions.map((d) => d.letter).sort(letterSort).join(', ');
