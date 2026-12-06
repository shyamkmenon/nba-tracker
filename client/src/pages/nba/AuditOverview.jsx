// R6: criteria marks of every department (IQAC / principal: all departments; HoD / PC: own department), view only:
// the evaluations of each semester with the marks and grade of each criterion, and the action taken report progress.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const fmt = (n) => (Math.round(n * 100) / 100).toString();

export default function AuditOverview() {
  const { cay } = useCay();
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [kind, setKind] = useState('external');
  useEffect(() => { setD(null); api(`/audits/overview?cay=${encodeURIComponent(cay)}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message })); }, [cay]);
  const head = <div className="page-head"><div><h1>Criteria marks of departments</h1><p className="sub">QAR evaluation results of CAY {cay}, view only{d && !d.all ? ' (your department)' : ''}. Grade: Y ≥ 75%, C 60–75%, W 40–60%, D below 40%.</p></div>
    <label className="field">Evaluation<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="external">External audit</option><option value="department">By the department</option></select></label></div>;
  if (!d) return <>{head}{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const rows = d.rows.filter((r) => r.kind === kind);
  return (
    <>
      {head}
      <div className="table-wrap">
        <table className="qe-ov">
          <thead>
            <tr><th>Department</th><th>Semester</th><th>Audit date</th>{d.criteria.map((c) => <th key={c.crit} className="num" title={c.title}>C{c.crit}<div className="muted" style={{ fontWeight: 400, fontSize: 11 }}>/{c.max}</div></th>)}<th className="num">Total</th><th>ATR</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.department._id}-${r.term}`}>
                <td><b>{r.department.code}</b></td>
                <td>{r.term}</td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{r.schedule?.date ? fmtDate(r.schedule.date) : '—'}{r.schedule && <div className="muted" style={{ fontSize: 11 }}>{r.schedule.status}</div>}</td>
                {d.criteria.map((c) => {
                  const x = r.evaluation?.criteria.find((y) => y.crit === c.crit);
                  return <td key={c.crit} className="num">{x ? <><span className={`grade-chip g-${x.grade}`}>{x.grade}</span> {fmt(x.got)}</> : <span className="muted">—</span>}</td>;
                })}
                <td className="num"><b>{r.evaluation ? `${fmt(r.evaluation.got)}` : '—'}</b>{r.evaluation && <div className="muted" style={{ fontSize: 11 }}>{r.evaluation.pct}%{r.evaluation.status !== 'final' ? ' · draft' : ''}</div>}</td>
                <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{r.atr ? <Link to={`/qar/atr?term=${r.term}&kind=${r.kind}&id=${r.department._id}`}>{r.atr.done}/{r.atr.total} done{r.atr.overdue ? ` · ${r.atr.overdue} late` : ''}<div className="muted" style={{ fontSize: 11 }}>{r.atr.closed}/{r.atr.sections} criteria closed</div></Link> : <span className="muted">—</span>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={d.criteria.length + 5} className="empty">No {kind === 'external' ? 'external' : 'department'} evaluation for {d.cay} yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
