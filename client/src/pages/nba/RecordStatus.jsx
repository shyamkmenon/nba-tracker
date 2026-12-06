// R3: document status of the whole department for a CAY — how many records are available, not available or not set,
// by criterion and sub-criterion; the full list with filters; CSV export. Seen by the HoD / PC / OBE coordinator,
// IQAC and principal (everything), criterion coordinators (their criteria) and members (their sub-criteria).
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const LABEL = { '': 'Not set', available: 'Available', not_available: 'Not available' };

export default function RecordStatus() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [crit, setCrit] = useState('');
  const [f, setF] = useState({ status: 'todo', q: '' });
  const q = `cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`;
  useEffect(() => { setD(null); api(`/nba-records/summary?${q}&list=1`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message })); }, [cay, dept]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    if (!d) return [];
    const s = f.q.trim().toLowerCase();
    return d.records.filter((r) => (!crit || r.ws.split('.')[0] === crit.slice(1))
      && (f.status === '' || (f.status === 'todo' ? r.status !== 'available' : r.status === f.status))
      && (!s || `${r.ws} ${r.section} ${r.name} ${r.reason} ${r.link} ${r.p.join(' ')}`.toLowerCase().includes(s)));
  }, [d, crit, f]);
  if (!d) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const t = d.totals;
  return (
    <>
      <Head />
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
        <span className="muted" style={{ fontSize: 14, paddingBottom: 10 }}>CAY {d.cay}{d.limited ? ' · your sub-criteria only' : ''}</span>
        <button type="button" className="btn" onClick={() => downloadFile(`/nba-records/export?${q}`).catch((e) => setMsg({ t: 'error', m: e.message }))}>⇩ Export all status (CSV)</button>
        <Link className="btn" to={`/nba/records/settings${dept ? `?id=${dept}` : ''}`}>Record settings (PC)</Link>
      </div>
      {msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
      <div className="tiles">
        <div className="tile"><span>Total records</span><b>{t.total}</b></div>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: 'available' })}><span>Available</span><b style={{ color: 'var(--good)' }}>{t.available}</b></button>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: 'not_available' })}><span>Not available</span><b style={{ color: 'var(--bad)' }}>{t.notAvailable}</b></button>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: '' === f.status ? 'todo' : '' })}><span>Status not set</span><b>{t.notSet}</b></button>
        <div className="tile" style={{ flex: '1 1 240px' }}><span>Completion: <b>{t.pct}%</b> of records available</span><div className="score-bar"><span style={{ width: `${t.pct}%` }} /></div></div>
      </div>

      <div className="pills" style={{ gap: 6 }}>
        <button type="button" className={`btn small${!crit ? ' primary' : ''}`} onClick={() => setCrit('')}>All</button>
        {d.criteria.map((c) => <button key={c.code} type="button" className={`btn small${crit === c.code ? ' primary' : ''}`} onClick={() => setCrit(c.code)} title={c.title}>{c.code} · {c.available}/{c.total}{c.notAvailable ? ` · ${c.notAvailable} n/a` : ''}</button>)}
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Sub-criterion</th><th>QAR sections</th><th className="num">Available</th><th className="num">Not available</th><th className="num">Not set</th><th style={{ width: 160 }}>Done</th></tr></thead>
          <tbody>
            {d.criteria.filter((c) => !crit || c.code === crit).flatMap((c) => c.subs).map((s) => (
              <tr key={s.code}>
                <td><b><Link to={`/nba/${s.code}#records`}>{s.code}</Link></b></td>
                <td style={{ fontSize: 13 }}>{s.sections.join('; ')}</td>
                <td className="num" style={{ color: 'var(--good)' }}>{s.available}</td>
                <td className="num" style={{ color: s.notAvailable ? 'var(--bad)' : undefined }}>{s.notAvailable}</td>
                <td className="num">{s.notSet}</td>
                <td><div className="score-bar"><span style={{ width: `${s.pct}%` }} /></div><span className="muted" style={{ fontSize: 12 }}>{s.pct}% of {s.total}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 style={{ marginTop: 8 }}>Records</h2>
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Show<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="todo">Not available or not set</option><option value="">All</option><option value="available">Available</option><option value="not_available">Not available</option></select></label>
        <label className="field" style={{ flex: '1 1 240px' }}>Find<input value={f.q} placeholder="record, reason, P file …" onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        <span className="muted" style={{ paddingBottom: 10 }}>{list.length} record(s)</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Sub-criterion</th><th>P file</th><th>Record</th><th>Status</th><th>Reason / link / location</th><th className="num">Files</th><th>Updated</th></tr></thead>
          <tbody>
            {list.slice(0, 400).map((r) => (
              <tr key={r.key}>
                <td><Link to={`/nba/${r.ws}#records`}>{r.ws}</Link>{r.section !== r.ws && <div className="muted" style={{ fontSize: 11 }}>QAR {r.section}</div>}</td>
                <td>{r.p.join(', ')}</td>
                <td>{r.name}</td>
                <td><span className={`st ${r.status === 'available' ? 'st-verified' : r.status === 'not_available' ? 'st-returned' : 'st-not_started'}`}>{LABEL[r.status]}</span></td>
                <td style={{ fontSize: 13 }}>{r.status === 'not_available' ? <span style={{ color: 'var(--bad)' }}>{r.reason}</span> : r.link}</td>
                <td className="num">{r.files || ''}</td>
                <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{r.updatedAt ? fmtDate(r.updatedAt) : ''}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={7} className="empty">No record matches.</td></tr>}
          </tbody>
        </table>
      </div>
      {list.length > 400 && <p className="muted">Showing the first 400. Narrow the list with the filters, or export the CSV.</p>}
    </>
  );
}

function Head() {
  return <div className="page-head"><div><h1>Document status</h1><p className="sub">Every record (document) to be kept for the QAR / NBA visit, from the P files: available, not available (with the reason) or not set yet.</p></div></div>;
}
