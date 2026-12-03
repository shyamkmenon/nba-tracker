// Outcomes list (POs, or a department's PSOs and PEOs) with add / edit / delete,
// and the competencies-and-PIs editor of one outcome (React versions of outcomes.php and outcome.php).
import { useState } from 'react';
import { api } from '../../api.js';

const blankOutcome = (type) => ({ code: '', title: '', statement: '', sortOrder: 0, wks: [], type });

function OutcomeForm({ value, wks, onSave, onCancel }) {
  const [f, setF] = useState(value);
  return (
    <form className="card" style={{ background: '#F8F9FB' }} onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <h2>{value._id ? `Edit ${value.code}` : `New ${value.type}`}</h2>
      <div className="grid2">
        <label className="field">Code<input required placeholder={`${value.type}1`} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
        <label className="field">Short title (optional)<input placeholder="Engineering Knowledge" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field">Order<input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></label>
      </div>
      <label className="field">Statement<textarea required rows={3} value={f.statement} onChange={(e) => setF({ ...f, statement: e.target.value })} /></label>
      {value.type === 'PO' && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontSize: 14, fontWeight: 500, marginBottom: 8 }}>WKs linked to this PO (NBA rule)</legend>
          <div className="pills">
            {wks.map((w) => (
              <label key={w.code} className={`pill ${f.wks.includes(w.code) ? 'on' : ''}`} title={w.statement} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" style={{ height: 16, width: 16 }} checked={f.wks.includes(w.code)} onChange={() => setF({ ...f, wks: f.wks.includes(w.code) ? f.wks.filter((x) => x !== w.code) : [...f.wks, w.code] })} />{w.code}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="pills"><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

/** Competencies and PIs of one outcome. */
export function PiEditor({ outcome, endpoint, readOnly, onSaved, onClose }) {
  const prefix = outcome.code.replace(/\D/g, '');
  const [comps, setComps] = useState(() => outcome.competencies.map((c) => ({ ...c, pis: [...c.pis.map((p) => ({ ...p })), { code: '', statement: '' }] })));
  const [newComp, setNewComp] = useState({ code: `${prefix}.${outcome.competencies.length + 1}`, statement: '', pis: [{ code: '', statement: '' }, { code: '', statement: '' }] });
  const [msg, setMsg] = useState(null);

  const upd = (ci, k, v) => setComps(comps.map((c, i) => (i === ci ? { ...c, [k]: v } : c)));
  const updPi = (ci, pi, k, v) => setComps(comps.map((c, i) => (i !== ci ? c : { ...c, pis: c.pis.map((p, j) => (j === pi ? { ...p, [k]: v } : p)) })));

  async function save() {
    const competencies = [...comps.map((c) => ({ ...c, pis: c.pis.filter((p) => p._id || p.statement.trim()) })), ...(newComp.statement.trim() ? [newComp] : [])];
    try {
      const r = await api(`${endpoint}/${outcome._id}/competencies`, { method: 'PUT', body: { competencies } });
      setMsg({ t: r.blocked?.length ? 'error' : 'ok', m: r.message });
      onSaved();
    } catch (e) { setMsg({ t: 'error', m: e.message }); }
  }

  return (
    <section className="card">
      <div className="page-head">
        <div><h2>{outcome.code} — competencies and PIs</h2><p className="muted" style={{ marginTop: 4 }}>{outcome.statement}</p></div>
        <button type="button" className="btn small" onClick={onClose}>Close</button>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {comps.map((c, ci) => (
        <div key={c._id || ci} className="card" style={{ padding: 16, gap: 10, opacity: c.delete ? 0.5 : 1 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr auto', gap: 10, alignItems: 'start' }}>
            <input aria-label="Competency code" disabled={readOnly} value={c.code} onChange={(e) => upd(ci, 'code', e.target.value)} />
            <textarea aria-label="Competency" rows={2} disabled={readOnly} value={c.statement} onChange={(e) => upd(ci, 'statement', e.target.value)} />
            {!readOnly && <label className="muted"><input type="checkbox" checked={Boolean(c.delete)} onChange={(e) => upd(ci, 'delete', e.target.checked)} /> delete</label>}
          </div>
          {c.pis.map((p, pi) => (
            <div key={p._id || `n${pi}`} style={{ display: 'grid', gridTemplateColumns: '90px 1fr auto', gap: 10, paddingLeft: 24, opacity: p.delete ? 0.5 : 1 }}>
              <input aria-label="PI code" placeholder={p._id ? '' : `${c.code}.${pi + 1}`} disabled={readOnly} value={p.code} onChange={(e) => updPi(ci, pi, 'code', e.target.value)} />
              <input aria-label="Performance indicator" placeholder={p._id ? '' : 'New PI (leave empty to skip)'} disabled={readOnly} value={p.statement} onChange={(e) => updPi(ci, pi, 'statement', e.target.value)} />
              {!readOnly && p._id ? <label className="muted"><input type="checkbox" checked={Boolean(p.delete)} onChange={(e) => updPi(ci, pi, 'delete', e.target.checked)} /> delete</label> : <span />}
            </div>
          ))}
        </div>
      ))}
      {!readOnly && (
        <div className="card" style={{ padding: 16, gap: 10, background: '#F8F9FB' }}>
          <b>Add a competency</b>
          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
            <input aria-label="New competency code" value={newComp.code} onChange={(e) => setNewComp({ ...newComp, code: e.target.value })} />
            <textarea aria-label="New competency" rows={2} placeholder="Competency (leave empty to skip)" value={newComp.statement} onChange={(e) => setNewComp({ ...newComp, statement: e.target.value })} />
          </div>
          {newComp.pis.map((p, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10, paddingLeft: 24 }}>
              <input aria-label="New PI code" placeholder={`${newComp.code}.${i + 1}`} value={p.code} onChange={(e) => setNewComp({ ...newComp, pis: newComp.pis.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)) })} />
              <input aria-label="New PI" placeholder="Performance indicator" value={p.statement} onChange={(e) => setNewComp({ ...newComp, pis: newComp.pis.map((x, j) => (j === i ? { ...x, statement: e.target.value } : x)) })} />
            </div>
          ))}
          <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setNewComp({ ...newComp, pis: [...newComp.pis, { code: '', statement: '' }] })}>+ one more PI</button>
        </div>
      )}
      {!readOnly && <button type="button" className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={save}>Save competencies and PIs</button>}
      <p className="muted">A PI that faculty have already ticked for a CO cannot be deleted.</p>
    </section>
  );
}

/**
 * outcomes: list to show; types: which types can be added here (['PO'] or ['PSO','PEO']);
 * endpoint: '/obe/outcome-sets/<id>/outcomes' or '/obe/departments/<id>/outcomes'
 */
export default function OutcomeEditor({ outcomes, types, endpoint, wks = [], canEdit, onChange, setMsg }) {
  const [form, setForm] = useState(null);
  const [pisOf, setPisOf] = useState(null);
  const wkCodes = (o) => (o.wks || []).join(', ');

  async function save(f) {
    try {
      const r = f._id
        ? await api(`${endpoint}/${f._id}`, { method: 'PATCH', body: f })
        : await api(endpoint, { method: 'POST', body: f });
      setMsg({ t: 'ok', m: r.message }); setForm(null); onChange();
    } catch (e) { setMsg({ t: 'error', m: e.message }); }
  }
  async function remove(o) {
    if (!window.confirm(`Delete ${o.code}? This cannot be undone.`)) return;
    try { const r = await api(`${endpoint}/${o._id}`, { method: 'DELETE' }); setMsg({ t: 'ok', m: r.message }); onChange(); } catch (e) { setMsg({ t: 'error', m: e.message }); }
  }

  const current = pisOf ? outcomes.find((o) => o._id === pisOf) : null;
  return (
    <>
      {canEdit && !form && (
        <div className="pills">{types.map((t) => <button key={t} type="button" className="btn small" onClick={() => setForm(blankOutcome(t))}>+ Add {t}</button>)}</div>
      )}
      {form && <OutcomeForm value={form} wks={wks} onSave={save} onCancel={() => setForm(null)} />}
      <div className="table-wrap">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>Code</th><th>Statement</th>{types.includes('PO') && <th>WKs</th>}<th>Competencies</th><th>PIs</th><th /></tr></thead>
          <tbody>
            {outcomes.length === 0 && <tr><td colSpan={6} className="empty">None yet.</td></tr>}
            {outcomes.map((o) => (
              <tr key={o._id}>
                <td><b>{o.code}</b>{o.title && <div className="muted">{o.title}</div>}</td>
                <td style={{ maxWidth: 520 }}>{o.statement}</td>
                {types.includes('PO') && <td>{wkCodes(o) || <span className="muted">none</span>}</td>}
                <td>{o.competencies.length}</td>
                <td>{o.piCount ?? o.competencies.reduce((a, c) => a + c.pis.length, 0)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn link small" onClick={() => setPisOf(o._id)}>{canEdit && o.editable !== false ? 'Competencies & PIs' : 'View PIs'}</button>
                  {canEdit && o.editable !== false && <button type="button" className="btn link small" onClick={() => setForm({ ...blankOutcome(o.type), ...o })}>Edit</button>}
                  {canEdit && o.editable !== false && <button type="button" className="btn link small" onClick={() => remove(o)}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {current && <PiEditor key={current._id} outcome={current} endpoint={endpoint} readOnly={!canEdit || current.editable === false} onSaved={onChange} onClose={() => setPisOf(null)} />}
    </>
  );
}
