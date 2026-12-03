// Faculty semester reports, for the HoD / coordinators: who has reported, what they added (with documents),
// verify or return each report, and remind everyone who has not reported yet.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate, openFile } from '../../api.js';

const TONE = { open: 'warn', submitted: 'blue', nothing: 'blue', verified: 'good', returned: 'bad' };
const EV_TONE = { pending: 'warn', verified: 'good', rejected: 'bad' };
const shiftYear = (y, k) => { const s = Number(String(y).slice(0, 4)) + k; return Number.isFinite(s) ? `${s}-${String((s + 1) % 100).padStart(2, '0')}` : y; };

function Row({ r, d, onDone }) {
  const [openRow, setOpenRow] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState(null);
  const R = r.report;
  const catOf = (k) => d.categories.find((c) => c.key === k) || { label: k };
  const review = async (action) => {
    if (action === 'return' && !remarks.trim()) { setMsg({ t: 'error', m: 'Write what should be corrected.' }); return; }
    try { const x = await api(`/faculty-reports/${R._id}/review`, { method: 'POST', body: { action, remarks } }); setMsg({ t: 'ok', m: x.message }); onDone(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  return (
    <>
      <tr onClick={() => setOpenRow(!openRow)} style={{ cursor: 'pointer' }}>
        <td><b>{r.user.name}</b><div className="muted" style={{ fontSize: 13 }}>{r.user.designation}</div></td>
        <td><span className={`chip ${TONE[R.status]}`}>{R.statusText}</span>{R.submittedAt && <div className="muted" style={{ fontSize: 13 }}>{fmtDate(R.submittedAt)}</div>}</td>
        <td style={{ textAlign: 'center' }}>{r.activities.length}</td>
        <td style={{ fontSize: 13 }}>{[...new Set(r.activities.map((a) => catOf(a.category).code || 'other'))].join(', ') || '—'}</td>
        <td style={{ textAlign: 'right' }}><button type="button" className="btn small">{openRow ? 'Close' : 'Open'}</button></td>
      </tr>
      {openRow && (
        <tr><td colSpan={5} style={{ background: 'var(--line-2)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {R.status === 'nothing' && <div className="notice info">Confirmed that there was nothing to report this semester.{R.note ? ` Note: ${R.note}` : ''}</div>}
            {R.status === 'open' && !r.activities.length && <div className="muted">Nothing added yet.</div>}
            {R.note && R.status !== 'nothing' && <div><b>Note:</b> {R.note}</div>}
            {R.remarks && <div><b>Remark:</b> {R.remarks}</div>}
            {r.activities.map((a) => (
              <div key={a._id} className="ev-row" style={{ alignItems: 'center' }}>
                <span className="kind form">{catOf(a.category).code || 'other'}</span>
                <span style={{ flex: 1 }}>{a.title}{a.date && <span className="muted"> · {fmtDate(a.date)}</span>}</span>
                {a.evidence.map((e) => <button key={e._id} type="button" className={`chip ${EV_TONE[e.status]}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => openFile(`/evidence/${e._id}/download`).catch(() => {})}>{e.filename.slice(0, 24)} · {e.status}</button>)}
              </div>
            ))}
            {d.canReview && (R.status === 'submitted' || R.status === 'nothing') && (
              <div className="pills" style={{ alignItems: 'end' }}>
                <label className="field" style={{ flex: '1 1 320px' }}>Remark (needed to return)<input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
                <button type="button" className="btn primary" onClick={() => review('verify')}>Verify{r.activities.length ? ' (and its documents)' : ''}</button>
                <button type="button" className="btn" onClick={() => review('return')}>Return for correction</button>
              </div>
            )}
            {d.canReview && R.status === 'verified' && (
              <div className="pills" style={{ alignItems: 'end' }}>
                <label className="field" style={{ flex: '1 1 320px' }}>Reopen with a remark<input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
                <button type="button" className="btn" onClick={() => review('return')}>Return for correction</button>
              </div>
            )}
            {msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
          </div>
        </td></tr>
      )}
    </>
  );
}

export default function FacultyReports() {
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [filter, setFilter] = useState('all');
  const qs = `department=${params.get('department') || ''}&cay=${encodeURIComponent(params.get('cay') || '')}&term=${params.get('term') || ''}`;
  const load = () => api(`/faculty-reports?${qs}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps
  const head = <div className="page-head"><div><h1>Faculty semester reports</h1><p className="sub">Each faculty member reports the semester's activities with documents, or confirms there is nothing. Verified items flow into Criteria 5 and 6.</p></div></div>;
  if (!d) return <>{head}{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const set = (k, v) => setParams({ department: d.department, cay: d.cay, term: d.term, [k]: v });
  const remind = async () => {
    setMsg(null);
    try { const r = await api('/faculty-reports/remind', { method: 'POST', body: { department: d.department, cay: d.cay, term: d.term } }); setMsg({ t: 'ok', m: r.message }); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  const pending = (d.counts.open || 0) + (d.counts.returned || 0);
  const rows = d.rows.filter((r) => filter === 'all' || (filter === 'todo' ? ['open', 'returned'].includes(r.report.status) : filter === 'review' ? ['submitted', 'nothing'].includes(r.report.status) : r.report.status === 'verified'));
  return (
    <>
      {head}
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => set('department', e.target.value)}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code}</option>)}</select></label>}
        <label className="field">Academic year<select value={d.cay} onChange={(e) => set('cay', e.target.value)}>{[1, 0, -1, -2, -3].map((k) => shiftYear(d.cay, k)).map((y) => <option key={y}>{y}</option>)}</select></label>
        <label className="field">Semester<select value={d.term} onChange={(e) => set('term', e.target.value)}><option value="odd">Odd semester</option><option value="even">Even semester</option></select></label>
        {d.canReview && <button type="button" className="btn" disabled={!pending} onClick={remind}>Remind {pending} faculty who have not reported</button>}
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <div className="tiles">
        <div className="tile"><span>Due</span><b style={{ fontSize: 20 }}>{d.due ? fmtDate(d.due) : '—'}</b><span>{d.due ? '' : 'Set the semester dates in Tracker settings'}</span></div>
        <div className="tile"><span>Not reported yet</span><b>{pending}</b><span>of {d.rows.length} faculty</span></div>
        <div className="tile"><span>Waiting for review</span><b>{(d.counts.submitted || 0) + (d.counts.nothing || 0)}</b><span>{d.counts.nothing || 0} with nothing to report</span></div>
        <div className="tile"><span>Verified</span><b>{d.counts.verified || 0}</b></div>
      </div>
      <div className="card">
        <h2>Activities this semester, by NBA item</h2>
        <div className="pills">{d.categories.filter((c) => d.byCategory[c.key]).map((c) => <span key={c.key} className="chip blue">{c.code ? `${c.code} ` : ''}{c.label}: {d.byCategory[c.key]}</span>)}{!Object.values(d.byCategory).some(Boolean) && <span className="muted">None yet.</span>}</div>
      </div>
      <div className="card">
        <div className="pills">{[['all', 'Everyone'], ['todo', 'Not reported'], ['review', 'To review'], ['done', 'Verified']].map(([k, l]) => <button key={k} type="button" className={`btn small${filter === k ? ' primary' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}</div>
        {!d.rows.length ? <p className="muted">No faculty accounts in this department yet (Department set-up → Faculty).</p> : (
          <table>
            <thead><tr><th>Faculty</th><th>Status</th><th>Activities</th><th>NBA items</th><th /></tr></thead>
            <tbody>{rows.map((r) => <Row key={r.user._id} r={r} d={d} onDone={load} />)}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
