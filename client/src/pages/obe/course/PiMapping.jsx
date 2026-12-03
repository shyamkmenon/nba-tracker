// CO–PO or CO–PSO mapping by performance indicators (app/views/pi_mapping.php).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export default function PiMapping({ type }) {
  const { data: shell, oid } = useCourse();
  const [d, setD] = useState(null);
  const [ticks, setTicks] = useState({});
  const [cur, setCur] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/mapping/${type.toLowerCase()}`).then((r) => {
    setD(r); setTicks(r.ticks); setDirty(false);
    setCur((c) => (r.outcomes.some((o) => o.id === c) ? c : r.outcomes[0]?.id || null));
  }).catch((e) => setErr(e.message));
  useEffect(() => { setD(null); load(); }, [type, oid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const lv = d?.rules.map_levels || [10, 33, 67]; const low = d?.rules.ignore_low_mapping;
  const mv = (s) => (s < lv[0] ? '' : s <= lv[1] ? (low ? '' : 1) : s <= lv[2] ? 2 : 3);
  const calc = useMemo(() => {
    const out = {};
    for (const o of d?.outcomes || []) {
      const ids = o.competencies.flatMap((c) => c.pis.map((p) => p.id));
      out[o.id] = Object.fromEntries(d.cos.map((c) => {
        const hit = ids.filter((p) => (ticks[p] || []).includes(c.id)).length;
        const s = o.piCount ? (hit * 100) / o.piCount : 0;
        return [c.id, { s, v: mv(s) }];
      }));
    }
    return out;
  }, [d, ticks]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  if (!d.cos.length) return <p className="notice info">Enter the COs first under <Link to={`/course/${oid}/details`}>Details &amp; COs</Link>.</p>;
  const ro = !shell.canEdit;
  const toggle = (pi, co) => { setTicks((t) => ({ ...t, [pi]: (t[pi] || []).includes(co) ? t[pi].filter((x) => x !== co) : [...(t[pi] || []), co] })); setDirty(true); };
  const submit = (mode) => save(() => api(`/obe/offerings/${oid}/mapping/${type.toLowerCase()}`, { method: 'PUT', body: { ticks, mode } }), () => { setDirty(false); if (mode === 'draft') load(); });
  const o = d.outcomes.find((x) => x.id === cur);
  let lastG = null;
  return (
    <>
      <div className="howto">For each {type}, tick the performance indicators (PIs) that a CO really helps students achieve.
        <ol>
          <li>Pick a {type} from the list on the left.{type === 'PO' && ' Only the POs selected by the CO–WK step are listed.'}</li>
          <li>For each PI, tick the COs that really help students achieve it.{type === 'PO' && ' A CO can be ticked only where its WKs support the PO.'}</li>
          <li>Mapping strength and value update at the foot of the table. One save stores every {type}.</li>
        </ol>
      </div>
      <Messages list={msgs} />
      {type === 'PO' && d.hidden.length > 0 && <p className="notice info">Not shown because no CO is linked to their WKs: {d.hidden.join(', ')}. To map one of them, tick the matching WK on the <Link to={`/course/${oid}/wk`}>CO–WK</Link> page first.</p>}
      {type === 'PO' && !d.outcomes.length && <p className="notice info">No PO is selected yet. Complete the <Link to={`/course/${oid}/wk`}>CO–WK</Link> step first.</p>}
      {type === 'PSO' && !d.outcomes.length && <p className="notice info">The department has no PSOs yet. The department admin adds them on the My department page.</p>}
      {o && (
        <div className="pi-layout">
          <div className="olist">
            {d.outcomes.map((x) => {
              const g = type === 'PSO' ? '' : (x.wkLinked ? 'Selected in CO–WK' : 'No WK link in the NBA rules');
              const head = g && g !== lastG ? (lastG = g) : null;
              return (
                <div key={x.id}>
                  {head && <div className="olist-group">{head}</div>}
                  <button type="button" className={x.id === cur ? 'on' : ''} onClick={() => setCur(x.id)}>
                    <div className="oc">{x.code}</div><div className="ot">{x.title || x.statement}</div>
                    <div className="chips">{d.cos.map((c) => { const v = calc[x.id][c.id].v; return <span key={c.id} className={`vchip ${v ? `v${v}` : ''}`}>{c.co_no}:{v || '–'}</span>; })}</div>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="card">
            <h2>{o.code}{o.title ? `: ${o.title}` : ''}</h2>
            <p className="muted" style={{ margin: 0 }}>{o.statement}</p>
            {type === 'PO' && (
              <div className="wkhint">{o.wkLinked ? (
                <>COs whose WKs support {o.code}: {d.cos.map((c) => <span key={c.id} className={`yn ${o.suggests[c.id] ? 'y' : 'n'}`}>CO{c.co_no}: {o.suggests[c.id] ? 'Y' : '—'}</span>)} <span className="muted" style={{ fontSize: 12 }}>Only these COs can be ticked.</span></>
              ) : <span className="muted">{o.code} has no WK link in the NBA rules, so every CO can be ticked. Map it only if the course really develops it.</span>}</div>
            )}
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="grid-tbl">
                <thead><tr><th>Competency</th><th>PI</th><th>Performance indicator</th>{d.cos.map((c) => <th key={c.id} className="c" title={c.statement} style={{ cursor: 'help' }}>CO{c.co_no}</th>)}</tr></thead>
                <tbody>
                  {o.competencies.map((comp) => comp.pis.map((p, k) => (
                    <tr key={p.id}>
                      {k === 0 && <td className="comp" rowSpan={comp.pis.length}><b>{comp.code}</b> {comp.statement}</td>}
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{p.code}</td><td style={{ fontSize: 13 }}>{p.statement}</td>
                      {d.cos.map((c) => (o.allowed[c.id]
                        ? <td key={c.id} className="c"><input type="checkbox" className="tick" aria-label={`CO${c.co_no} – PI ${p.code}`} disabled={ro} checked={(ticks[p.id] || []).includes(c.id)} onChange={() => toggle(p.id, c.id)} /></td>
                        : <td key={c.id} className="c off" title={`CO${c.co_no} has no WK linked to ${o.code}. Change the CO–WK step to allow it.`}>–</td>))}
                    </tr>
                  )))}
                  <tr className="sum"><td colSpan={3} style={{ textAlign: 'right' }}>Mapping Strength (%)</td>{d.cos.map((c) => <td key={c.id} className="c">{Math.round(calc[o.id][c.id].s * 10) / 10}%</td>)}</tr>
                  <tr className="sum"><td colSpan={3} style={{ textAlign: 'right' }}>Mapping Value</td>{d.cos.map((c) => { const v = calc[o.id][c.id].v; return <td key={c.id} className={`val ${v ? `v${v}` : ''}`}>{v === '' ? '–' : v}</td>; })}</tr>
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>{o.code} has {o.piCount} PIs. Strength = ticked PIs ÷ {o.piCount} × 100. Value: up to {lv[1]}% {low ? 'blank (low mappings are not used)' : `→ 1 (blank below ${lv[0]}%)`}, up to {lv[2]}% → 2, above → 3.</p>
          </div>
        </div>
      )}
      {!ro && d.outcomes.length > 0 && (
        <div className="savebar">
          <button type="button" className="btn" disabled={busy} onClick={() => submit('draft')}>Save draft</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => submit('complete')}>Save and continue</button>
          {dirty && <span className="muted" style={{ fontSize: 13 }}>Unsaved changes</span>}
        </div>
      )}
    </>
  );
}
