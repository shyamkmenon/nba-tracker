// CO-WK / CO-PO / CO-PSO mapping rules (pure parts of app/lib/CourseData.php).
//
// Data shapes used here:
//   outcomes:  [{ id, code, title, type: 'PO'|'PSO', statement, competencies: [{ code, statement, pis: [{ id, code, statement }] }] }]
//   cos:       [{ id, co_no, statement }]
//   ticks:     { piId: [coId, ...] }           the CO-PI "y" ticks
//   coWk:      { coId: [wkId, ...] }           the CO-WK ticks
//   poWk:      { outcomeId: [wkId, ...] }      the NBA rule linking WKs to POs

import { xround, ptrim, lcfirst } from './php.js';

export const MIN_JUSTIFICATION_WORDS = 25;

export const piCount = (outcome) => outcome.competencies.reduce((a, c) => a + c.pis.length, 0);

/** Strength % -> mapping value 1/2/3, or null below the first limit (limits from the calculation rules). */
export function mapValue(strength, rules) {
  const lv = rules.map_levels ?? [10, 33, 67];
  if (strength < lv[0]) return null;
  if (strength <= lv[1]) return rules.ignore_low_mapping ? null : 1;
  if (strength <= lv[2]) return 2;
  return 3;
}

/**
 * Strength (% of the outcome's PIs ticked for the CO) and value for every CO x outcome.
 * Returns { coId: { outcomeId: { strength, value } } }. The value is decided on the exact %, as Excel does.
 */
export function computeMapping(cos, outcomes, ticks, rules) {
  const out = {};
  for (const co of cos) {
    out[co.id] = {};
    for (const o of outcomes) {
      const n = piCount(o);
      let hit = 0;
      for (const c of o.competencies) for (const p of c.pis) if ((ticks[p.id] || []).map(String).includes(String(co.id))) hit += 1;
      const raw = n ? (hit * 100) / n : 0;
      out[co.id][o.id] = { strength: xround(raw, 2), value: mapValue(raw, rules) };
    }
  }
  return out;
}

const intersects = (a = [], b = []) => a.some((x) => b.map(String).includes(String(x)));

/** Does the WK mapping suggest a link between this CO and this PO? */
export const wkSuggests = (coWk, poWk, coId, outcomeId) => intersects(coWk[coId], poWk[outcomeId]);

/** CO-PO pairs the CO-WK step allows: { coId: [outcomeId, ...] } for POs that have WK links. */
export function wkAllowed(cos, coWk, poWk) {
  const ok = {};
  for (const c of cos) {
    for (const [po, wks] of Object.entries(poWk)) {
      if (intersects(coWk[c.id], wks)) (ok[c.id] = ok[c.id] || []).push(po);
    }
  }
  return ok;
}

/** May this CO be ticked for this outcome? PSOs and POs without WK links: always. */
export function pairAllowed(allowed, poWk, coId, outcomeId) {
  return !(poWk[outcomeId] && poWk[outcomeId].length) || (allowed[coId] || []).map(String).includes(String(outcomeId));
}

/** Words in a text (for the 25-word minimum). */
export function wordCount(s) {
  const t = ptrim(s ?? '');
  return t === '' ? 0 : t.split(/\s+/u).filter(Boolean).length;
}

/** Short name of a WK for sentences: its first phrase, lower-cased. */
export function wkShort(statement) {
  let s = ptrim(String(statement).split(/[(:;]|, (?:that|which|including)\b/)[0]);
  const w = s.split(/[ \t\n\v\f\r]+/);
  if (w.length > 7) s = `${w.slice(0, 7).join(' ')} …`;
  return lcfirst(s.replace(/[. ,]+$/, ''));
}

/**
 * A first draft of the justification for one CO-PO/PSO cell, for the faculty member to edit.
 * Built from the CO, the outcome, the ticked PIs, the mapping value and the supporting WKs.
 * wkTexts: { WK3: 'short name', ... }
 */
export function draftJustification(co, o, pis, value, totalPis, wkTexts) {
  const lc = (s) => lcfirst(ptrim(String(s).replace(/[ \t\n\v\f\r]+/g, ' ')).replace(/\.+$/, ''));
  const lvl = value === 3 ? 'high' : value === 2 ? 'medium' : 'low';
  const name = o.code + (o.title ? ` (${o.title})` : '');
  let t = `CO${co.co_no} – ${lc(co.statement)} – is mapped to ${name} with a ${lvl} correlation (value ${value}), `
    + `as it addresses ${pis.length} of the ${totalPis} performance indicators of this outcome. `;
  const acts = pis.slice(0, 3).map((p) => lc(p.statement));
  if (acts.length) {
    const last = acts.pop();
    t += `While achieving this CO, students ${acts.length ? `${acts.join('; ')}; and ` : ''}${last}`
      + ` (PI ${pis.slice(0, 3).map((p) => p.code).join(', ')})${pis.length > 3 ? ', among others' : ''}. `;
  }
  const parts = Object.entries(wkTexts).map(([k, v]) => `${k} (${v})`);
  if (parts.length) {
    const last = parts.pop();
    t += `The CO draws on ${parts.length ? `${parts.join(', ')} and ` : ''}${last}, which the NBA links to ${o.code}.`;
  } else if (o.type === 'PSO') {
    t += 'This supports the programme-specific outcome through the course content and its assessments.';
  }
  return ptrim(t);
}
