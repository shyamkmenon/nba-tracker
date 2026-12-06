// R6: audit schedule of a CAY — which department is audited when, by whom (department audit or external auditor).
// IQAC / principal schedule audits and assign auditors for any department; the HoD / PC set the date of their own
// department's audits and schedule the department (internal) audit. Auditors can work only on the audit date.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const blank = { department: '', term: 'odd', kind: 'external', date: '', atrDue: '', auditors: [], note: '' };
const STATUS = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' };

function Editor({ d, init, onDone, onCancel, setMsg }) {
  const [f, setF] = useState(init);
  const dept = d.departments.find((x) => x._id === f.department);
  const right = init._id ? init.right : dept?.right?.[f.kind] || '';
  const pool = f.kind === 'external' ? d.auditors : [...d.auditors, ...d.deptPeople.filter((p) => !d.auditors.some((a) => a._id === p._id))];
  const toggle = (id) => setF({ ...f, auditors: f.auditors.includes(id) ? f.auditors.filter((x) => x !== id) : [...f.auditors, id] });
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { cay: d.cay, ...f, date: f.date || null, atrDue: f.atrDue || null };
      const r = init._id ? await api(`/audits/${init._id}`, { method: 'PUT', body }) : await api('/audits', { method: 'POST', body });
      setMsg({ t: 'ok', m: r.message }); onDone();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>{init._id ? 'Change the audit' : 'Schedule an audit'}</h2>
      <div className="grid2">
        <label className="field">Department<select disabled={Boolean(init._id)} required value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}><option value="">—</option>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>
        <label className="field">Semester<select disabled={Boolean(init._id)} value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })}><option value="odd">{d.cay} odd</option><option value="even">{d.cay} even</option></select></label>
        <label className="field">Audit<select disabled={Boolean(init._id)} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, auditors: [] })}><option value="external">External auditor</option><option value="department">By the department (internal)</option></select></label>
        <label className="field">Audit date<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        {right !== 'date' && <label className="field">Action taken report due<input type="date" value={f.atrDue} onChange={(e) => setF({ ...f, atrDue: e.target.value })} /></label>}
        <label className="field">Note<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="optional" /></label>
      </div>
      {right !== 'date' && (
        <div className="field">Auditors {f.kind === 'external' ? '(users with the role "External auditor / evaluator")' : '(external auditors or people of the department)'}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 4, marginTop: 4 }}>
            {pool.map((p) => <label key={p._id} style={{ display: 'flex', flexDirection: 'row', gap: 6, alignItems: 'center', fontWeight: 400, fontSize: 14 }}><input type="checkbox" checked={f.auditors.includes(p._id)} onChange={() => toggle(p._id)} /> {p.name}</label>)}
            {!pool.length && <span className="muted">No auditor accounts yet. Add users with the role "External auditor / evaluator" in Users.</span>}
          </div>
        </div>
      )}
      {right === 'date' && <p className="muted" style={{ fontSize: 13 }}>IQAC assigns the external auditors; you set the date.</p>}
      <div className="pills"><button type="submit" className="btn primary">Save</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function AuditSchedule() {
  const { cay } = useCay();
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = () => api(`/audits?cay=${encodeURIComponent(cay)}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setD(null); load(); }, [cay]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = async (s) => { if (!window.confirm('Cancel this audit?')) return; try { const r = await api(`/audits/${s._id}`, { method: 'DELETE' }); setMsg({ t: 'ok', m: r.message }); load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } };
  const head = <div className="page-head"><div><h1>Audit schedule</h1><p className="sub">QAR audits of CAY {cay}: department, semester, date and auditors. Auditors can fill the evaluation only on the audit date; their access ends when they complete it.</p></div></div>;
  if (!d) return <>{head}{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const canAdd = d.departments.some((x) => x.right.external || x.right.department);
  return (
    <>
      {head}
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {canAdd && !edit && <div><button type="button" className="btn primary" onClick={() => setEdit({ ...blank, department: d.departments.length === 1 ? d.departments[0]._id : '' })}>+ Schedule an audit</button></div>}
      {edit && <Editor d={d} init={edit} setMsg={setMsg} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Department</th><th>Semester</th><th>Audit</th><th>Date</th><th>Auditors</th><th>Status</th><th>Score</th><th>ATR due</th><th /></tr></thead>
          <tbody>
            {d.schedules.map((s) => (
              <tr key={s._id} style={s.status === 'cancelled' ? { opacity: 0.5 } : undefined}>
                <td><b>{s.department?.code}</b></td>
                <td>{s.term}</td>
                <td>{s.kind === 'external' ? 'External' : 'Department'}</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: s.today ? 700 : undefined, color: s.today ? 'var(--accent)' : undefined }}>{s.date ? fmtDate(s.date) : <span className="muted">not set</span>}{s.today && ' · today'}</td>
                <td style={{ fontSize: 13 }}>{s.auditors.map((a) => a.name).join(', ') || <span className="muted">—</span>}</td>
                <td><span className={`st ${s.status === 'completed' ? 'st-verified' : s.status === 'cancelled' ? 'st-not_started' : 'st-draft'}`}>{STATUS[s.status]}</span>{s.completedBy && <div className="muted" style={{ fontSize: 12 }}>{s.completedBy} {fmtDate(s.completedAt)}</div>}</td>
                <td>{s.evaluation ? `${s.evaluation.summary.got} / ${s.evaluation.summary.max} (${s.evaluation.summary.pct}%)${s.evaluation.status === 'final' ? '' : ' · draft'}` : <span className="muted">—</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{s.atrDue ? fmtDate(s.atrDue) : ''}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <Link className="btn link small" to={`/qar?term=${s.term}&kind=${s.kind}&id=${s.department?._id}`}>{s.mine && s.open ? 'Open audit' : 'Evaluation'}</Link>
                  {s.evaluation?.status === 'final' && <Link className="btn link small" to={`/qar/atr?term=${s.term}&kind=${s.kind}&id=${s.department?._id}`}>ATR</Link>}
                  {s.right && s.status !== 'completed' && <button type="button" className="btn link small" onClick={() => setEdit({ ...blank, ...s, department: s.department?._id, auditors: s.auditors.map((a) => a._id), right: s.right })}>Change</button>}
                  {(s.right === 'all' || s.right === 'dept') && s.status === 'scheduled' && <button type="button" className="btn link small" onClick={() => cancel(s)}>Cancel</button>}
                </td>
              </tr>
            ))}
            {!d.schedules.length && <tr><td colSpan={9} className="empty">No audit scheduled for {d.cay} yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
