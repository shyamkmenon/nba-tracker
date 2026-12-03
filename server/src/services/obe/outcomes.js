// Outcomes (POs, PSOs, PEOs) with their competencies and PIs: checks and edits
// (same rules as public/admin/outcomes.php and outcome.php), and the combined outcome tree of a department.
import { ptrim } from './php.js';

export const OUTCOME_CODE = /^(PO|PSO|PEO)\d{1,2}$/;
const id = (x) => (x?._id ?? x?.id ?? '').toString();

/** Check an outcome form. existing: other outcomes in the same list. Returns { value, error }. */
export function checkOutcome(input, type, existing, selfId = null) {
  const code = ptrim(String(input.code ?? '')).toUpperCase();
  const statement = ptrim(String(input.statement ?? ''));
  if (!['PO', 'PSO', 'PEO'].includes(type) || !OUTCOME_CODE.test(code) || !code.startsWith(type) || (type === 'PO' && code.startsWith('PSO')) || statement === '') {
    return { error: `Code (like ${type}3) and statement are required.` };
  }
  if (existing.some((o) => o.code === code && id(o) !== String(selfId ?? ''))) return { error: `${code} already exists.` };
  return {
    value: {
      type, code, statement,
      title: ptrim(String(input.title ?? '')),
      sortOrder: Math.trunc(Number(input.sortOrder) || 0),
      ...(type === 'PO' ? { wks: [...new Set((input.wks || []).map(String))] } : { wks: [] })
    }
  };
}

/**
 * Apply the competency / PI editor to one outcome (outcome.php).
 * input: [{ _id?, code, statement, delete?, pis: [{ _id?, code, statement, delete? }] }]
 *   - an existing competency or PI can be changed or deleted; one that faculty have used (isPiUsed) is kept
 *   - new ones (no _id) are added when they have a statement
 *   - existing items left out of the input are kept as they are
 * Returns { competencies, blocked: ['competency 1.2', 'PI 1.2.3'] }.
 */
export function applyCompetencyEdits(current, input, isPiUsed = () => false) {
  const byId = new Map(current.map((c) => [id(c), c]));
  const seen = new Set();
  const out = []; const blocked = [];
  for (const c of input) {
    const cid = c._id ? String(c._id) : null;
    const old = cid ? byId.get(cid) : null;
    if (cid && !old) continue; // not part of this outcome
    if (old) {
      seen.add(cid);
      if (c.delete) {
        if (old.pis.some((p) => isPiUsed(id(p)))) { blocked.push(`competency ${ptrim(c.code ?? old.code)}`); out.push(old); }
        continue;
      }
      const oldPis = new Map(old.pis.map((p) => [id(p), p]));
      const seenPi = new Set(); const pis = [];
      for (const p of c.pis || []) {
        const pid = p._id ? String(p._id) : null;
        const op = pid ? oldPis.get(pid) : null;
        if (pid && !op) continue;
        if (op) {
          seenPi.add(pid);
          if (p.delete) { if (isPiUsed(pid)) { blocked.push(`PI ${ptrim(p.code ?? op.code)}`); pis.push(op); } continue; }
          const st = ptrim(p.statement ?? '');
          pis.push(st !== '' ? { ...plain(op), code: ptrim(p.code ?? ''), statement: st } : op);
        } else if (ptrim(p.statement ?? '') !== '') {
          pis.push({ code: ptrim(p.code ?? ''), statement: ptrim(p.statement) });
        }
      }
      for (const [pid, op] of oldPis) if (!seenPi.has(pid)) pis.push(op);
      out.push({ ...plain(old), code: ptrim(c.code ?? ''), statement: ptrim(c.statement ?? ''), pis: pis.map((p, i) => ({ ...plain(p), sortOrder: i + 1 })) });
    } else if (ptrim(c.statement ?? '') !== '') {
      const pis = (c.pis || []).filter((p) => ptrim(p.statement ?? '') !== '').map((p, i) => ({ code: ptrim(p.code ?? ''), statement: ptrim(p.statement), sortOrder: i + 1 }));
      out.push({ code: ptrim(c.code ?? ''), statement: ptrim(c.statement), pis });
    }
  }
  for (const [cid, c] of byId) if (!seen.has(cid)) out.push(c);
  return { competencies: out.map((c, i) => ({ ...plain(c), sortOrder: i + 1 })), blocked };
}

/** A Mongoose sub-document or a plain object -> plain object (keeps _id). */
function plain(x) {
  return typeof x?.toObject === 'function' ? x.toObject() : { ...x };
}

/**
 * The outcome tree a department works with: the institution's POs, then the department's PSOs
 * (PEOs only when asked). Sorted as outcome_tree() in CourseData.php: POs before PSOs, then by sort order.
 */
export function outcomeTree(masterSet, deptOutcomes, { withPeo = false } = {}) {
  const list = [...(masterSet?.outcomes || []), ...(deptOutcomes?.outcomes || [])]
    .map(plain)
    .filter((o) => (withPeo ? true : o.type !== 'PEO'));
  const rank = { PO: 0, PSO: 1, PEO: 2 };
  return list.sort((a, b) => (rank[a.type] - rank[b.type]) || (a.sortOrder - b.sortOrder) || String(a._id).localeCompare(String(b._id)));
}

/** { outcomeId: [wkCode, ...] } for the POs that have WK links (the NBA rule). */
export function poWkMap(tree) {
  const m = {};
  for (const o of tree) if (o.type === 'PO' && o.wks?.length) m[id(o)] = [...o.wks];
  return m;
}

/** Number of PIs of an outcome. */
export const piTotal = (o) => (o.competencies || []).reduce((a, c) => a + (c.pis || []).length, 0);
