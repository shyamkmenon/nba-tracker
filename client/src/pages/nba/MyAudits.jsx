// R6: an auditor's audits — today's audit opens the evaluation; earlier audits stay as history (the result only).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';

export default function MyAudits() {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/audits/mine').then(setList).catch((e) => setMsg({ t: 'error', m: e.message })); }, []);
  return (
    <>
      <div className="page-head"><div><h1>My audits</h1><p className="sub">The QAR audits you are an auditor of. The evaluation opens on the audit date; when you complete it, your access ends and the result stays here.</p></div></div>
      {msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
      {!list ? <div className="empty">Loading…</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Department</th><th>Semester</th><th>Audit</th><th>Status</th><th>Result</th><th /></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a._id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{a.date ? fmtDate(a.date) : 'not set'}</td>
                  <td><b>{a.department?.code}</b> {a.department?.name}</td>
                  <td>{a.cay} {a.term}</td>
                  <td>{a.kind === 'external' ? 'External' : 'Department'}</td>
                  <td>{a.status === 'completed' ? <span className="st st-verified">Completed {fmtDate(a.completedAt)}</span> : a.open ? <span className="st st-submitted">Open today</span> : <span className="muted" style={{ fontSize: 13 }}>{a.reason}</span>}</td>
                  <td>{a.evaluation ? `${a.evaluation.summary.got} / ${a.evaluation.summary.max} (${a.evaluation.summary.pct}%)` : '—'}</td>
                  <td>{a.status !== 'completed' && <Link className={`btn small${a.open ? ' primary' : ''}`} to={`/qar?term=${a.term}&kind=${a.kind}&id=${a.department?._id}&cay=${encodeURIComponent(a.cay)}`}>{a.open ? 'Open the evaluation' : 'View the sheet'}</Link>}</td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={7} className="empty">No audits assigned to you.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
