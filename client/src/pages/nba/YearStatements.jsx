// Statements of an academic year: institute and department vision and mission, PEOs and PSOs. They can change from
// year to year, so the QAR / SAR of a year prints that year's statements. At the start of the year they are copied from
// the year before; the department admin / HoD / IQAC checks them and presses "Verify".
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const blankItem = (k, i) => ({ code: `${k}${i}`, title: '', statement: '' });

function Items({ kind, list, setList, ro, withTitle }) {
  const set = (i, patch) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <>
      <table style={{ maxWidth: 980 }}>
        <thead><tr><th style={{ width: 90 }}>Code</th>{withTitle && <th style={{ width: 200 }}>Short title</th>}<th>Statement</th>{!ro && <th style={{ width: 50 }} />}</tr></thead>
        <tbody>
          {list.map((o, i) => (
            <tr key={i}>
              <td><input readOnly={ro} aria-label={`${kind} ${i + 1} code`} value={o.code} onChange={(e) => set(i, { code: e.target.value })} style={{ width: 80 }} /></td>
              {withTitle && <td><input readOnly={ro} aria-label={`${kind} ${i + 1} title`} value={o.title || ''} onChange={(e) => set(i, { title: e.target.value })} style={{ width: '100%' }} /></td>}
              <td><textarea readOnly={ro} rows={2} aria-label={`${kind} ${i + 1} statement`} value={o.statement} onChange={(e) => set(i, { statement: e.target.value })} style={{ width: '100%' }} /></td>
              {!ro && <td><button type="button" className="btn link small" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button></td>}
            </tr>
          ))}
          {!list.length && <tr><td colSpan={4} className="empty">None yet.</td></tr>}
        </tbody>
      </table>
      {!ro && <button type="button" className="btn small" onClick={() => setList([...list, blankItem(kind, list.length + 1)])}>Add a {kind}</button>}
    </>
  );
}

export default function YearStatements() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = `cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`;
  const load = () => api(`/year-statements?${q}`).then((r) => { setD(r); setF(r.statements); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setD(null); load(); }, [cay, dept]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d || !f) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const st = d.statements;
  const verified = st.status === 'verified';
  const ro = !d.canEdit || verified;
  const body = { department: d.department, cay: d.cay, instVision: f.instVision, instMission: f.instMission, deptVision: f.deptVision, deptMission: f.deptMission, peos: f.peos, psos: f.psos.map((p) => ({ ...p, title: p.title || '' })) };
  const act = async (fn) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); } finally { setBusy(false); }
  };
  const text = (k, label, rows, hint) => (
    <label className="field">{label}{hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
      <textarea rows={rows} readOnly={ro} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} style={{ width: '100%' }} /></label>
  );
  return (
    <>
      <Head />
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
        <span className="muted" style={{ fontSize: 14, paddingBottom: 10 }}>AY {d.cay} (the CAY at the top right)</span>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}{msg.list && <ul style={{ margin: '4px 0 0' }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      {verified
        ? <div className="notice ok"><b>Verified</b> by {st.verifiedBy || '—'} on {fmtDate(st.verifiedAt)}. The QAR / SAR of {d.cay} uses these statements.</div>
        : <div className="notice info"><b>Not verified yet.</b> {st.saved ? 'A draft is saved.' : `Copied from ${st.copiedFrom || 'the OBE set-up'} — not saved yet.`} Check every statement for {d.cay}, change what has changed, then press <b>Verify</b>. The QAR of {d.cay} cannot be signed off before this.</div>}

      <div className="card">
        <h2>Institute</h2>
        {text('instVision', 'Vision', 3)}
        {text('instMission', 'Mission', 5, 'One point per line')}
      </div>
      <div className="card">
        <h2>Department</h2>
        {text('deptVision', 'Vision', 3)}
        {text('deptMission', 'Mission', 5, 'One point per line (M1, M2 …)')}
      </div>
      <div className="card">
        <h2>Programme Educational Objectives (PEOs)</h2>
        <Items kind="PEO" list={f.peos} setList={(l) => setF({ ...f, peos: l })} ro={ro} />
      </div>
      <div className="card">
        <h2>Programme Specific Outcomes (PSOs)</h2>
        <Items kind="PSO" list={f.psos} setList={(l) => setF({ ...f, psos: l })} ro={ro} withTitle />
        {st.outcomeSetName && <p className="muted" style={{ fontSize: 13 }}>Programme Outcomes (POs): {st.outcomeSetName} (Institution set-up → POs and WKs).</p>}
      </div>

      {d.canEdit && (
        <div className="savebar">
          {!verified && <button type="button" className="btn" disabled={busy} onClick={() => act(() => api('/year-statements', { method: 'PUT', body }))}>Save draft</button>}
          {!verified && <button type="button" className="btn primary" disabled={busy} onClick={() => { if (window.confirm(`Verify the statements of ${d.cay}? The PEOs / PSOs are saved in the OBE set-up from ${d.cay}; earlier years keep theirs.`)) act(() => api('/year-statements/verify', { method: 'POST', body })); }}>Verify for {d.cay}</button>}
          {verified && <button type="button" className="btn" disabled={busy} onClick={() => { const note = window.prompt('Why do the statements need to change?'); if (note) act(() => api('/year-statements/reopen', { method: 'POST', body: { department: d.department, cay: d.cay, note } })); }}>Reopen to change</button>}
        </div>
      )}
      {!d.canEdit && <p className="muted">The department admin, HoD or IQAC changes and verifies these statements.</p>}

      {st.history.length > 0 && (
        <div className="card">
          <h2>History</h2>
          <ul style={{ margin: 0, paddingLeft: 20 }}>{st.history.map((h, i) => <li key={i}>{fmtDate(h.at)} · {h.by} · {h.action}{h.note ? ` – ${h.note}` : ''}</li>)}</ul>
        </div>
      )}
    </>
  );
}

function Head() {
  return <div className="page-head"><div><h1>Year statements</h1><p className="sub">Vision, mission, PEOs and PSOs for one academic year. Check them at the start of every year; the QAR and SAR of the year print them.</p></div></div>;
}
