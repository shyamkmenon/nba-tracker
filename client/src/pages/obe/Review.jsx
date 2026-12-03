// Department admin: review one course file — approve / return each step (per division where it applies),
// approve all submitted, lock / unlock, and the recent activity (admin/review.php).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Msg } from '../../components/obe/DeptPicker.jsx';

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export function ReviewButtons({ s, akey, div, can, act }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  if (!can) return null;
  const label = div ? ` ${div}` : '';
  return (
    <div className="pills" style={{ alignItems: 'flex-start' }}>
      {s.status === 'submitted' && <button type="button" className={`btn small ${div ? '' : 'primary'}`} onClick={() => act({ action: 'approve', akey, div })}>Approve{label}</button>}
      {['submitted', 'approved', 'in_progress'].includes(s.status) && (open ? (
        <form style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 280 }} onSubmit={(e) => { e.preventDefault(); act({ action: 'return', akey, div, remarks: why }).then((ok) => ok && (setOpen(false), setWhy(''))); }}>
          <textarea rows={2} required placeholder={`What should ${div ? `division ${div}` : 'the faculty'} change?`} value={why} onChange={(e) => setWhy(e.target.value)} />
          <div className="pills"><button type="submit" className="btn small danger">Return with remark</button><button type="button" className="btn small" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      ) : <button type="button" className="btn small" onClick={() => setOpen(true)}>Return{label}…</button>)}
    </div>
  );
}

const PAGE_NAME = { details: 'Course details and COs', wk: 'CO – WK mapping', po: 'CO – PO mapping', pso: 'CO – PSO mapping', justify: 'Justifications' };

function UnlockRequest({ r, oid, can, act }) {
  const [note, setNote] = useState('');
  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div><b>{PAGE_NAME[r.page] || r.page}</b> <span className="muted" style={{ fontSize: 13 }}>asked by {r.by || '—'}, {when(r.at)} · <Link to={`/course/${oid}/${r.page}`}>view the page</Link></span></div>
      <div>Reason: {r.reason}</div>
      {can && (
        <div className="pills" style={{ alignItems: 'center' }}>
          <input style={{ minWidth: 260 }} placeholder="Note to the faculty (needed to decline)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="btn small primary" onClick={() => act({ action: 'unlock_steps', request: r._id, remarks: note })}>Unlock for correction</button>
          <button type="button" className="btn small danger" onClick={() => act({ action: 'decline', request: r._id, remarks: note })}>Decline</button>
        </div>
      )}
    </div>
  );
}

export default function Review() {
  const { oid } = useParams();
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => api(`/obe/offerings/${oid}/review`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'center' }); }, [d]);
  if (!d) return msg ? <Msg msg={msg} /> : <div className="empty">Loading…</div>;
  const o = d.offering; const L = d.statusLabels;
  async function act(body) {
    try { const r = await api(`/obe/offerings/${oid}/review`, { method: 'POST', body: { akey: '', remarks: '', request: '', ...body, div: body.div || '' } }); setMsg({ t: 'ok', m: r.message }); await load(); return true; }
    catch (e) { setMsg({ t: 'error', m: e.message }); return false; }
  }
  const lock = () => { if (d.allApproved || window.confirm('Not every step is approved yet. Lock anyway?')) act({ action: 'lock' }); };
  let i = 0;
  return (
    <>
      <p style={{ margin: 0 }}><Link to={`/obe/progress?year=${o.academicYear}`}>← Progress board</Link></p>
      <div className="page-head"><div>
        <h1>{o.code} · {o.name}</h1>
        <p className="sub">{o.category} · Semester {o.semesterNo} · {o.year} · Coordinator: {o.coordinator || '—'} · {d.divisions.map((x) => `Division ${x.letter}: ${x.faculty || '—'}`).join(' · ')} · <Link to={`/course/${oid}`}>open the course as faculty see it</Link></p>
      </div></div>
      <Msg msg={msg} />
      <div className="card" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="pills" style={{ fontSize: 13, alignItems: 'center' }}>
          <span className="st st-submitted">{d.counts.submitted || 0} waiting for review</span>
          <span className="st st-approved">{d.counts.approved || 0} approved</span>
          <span className="st st-returned">{d.counts.returned || 0} returned</span>
          <span className="muted">{d.final ? `Final attainment: run #${d.final.runNo} (${new Date(d.final.runAt).toLocaleDateString('en-IN')})` : 'No final attainment yet'}</span>
        </div>
        {d.canEdit && (
          <div className="pills">
            {(d.counts.submitted || 0) > 0 && <button type="button" className="btn" onClick={() => act({ action: 'approve_all' })}>Approve all submitted</button>}
            {o.isLocked ? <><span className="chip grey">Locked</span><button type="button" className="btn" onClick={() => act({ action: 'unlock' })}>Unlock</button></>
              : <button type="button" className={`btn ${d.allApproved ? 'primary' : ''}`} onClick={lock}>Lock course</button>}
          </div>
        )}
      </div>
      {!d.canEdit && <p className="notice info">You can view this review. Approving, returning, unlocking and locking are done by the HoD, programme coordinator or department admin.</p>}
      {d.requests.length > 0 && (
        <div className="card" id="requests">
          <h2>Correction requests ({d.requests.length})</h2>
          <p className="muted" style={{ margin: 0 }}>A submitted step is locked. Unlocking sends it back to the faculty as "Returned" so they can correct it and submit again.</p>
          {d.requests.map((r) => <UnlockRequest key={r._id} r={r} oid={oid} can={d.canEdit} act={act} />)}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Step</th><th>Status</th><th>Last change</th><th>Review</th></tr></thead>
          <tbody>
            {d.steps.map((s) => (
              [
                <tr key={s.akey} id={s.akey}>
                  <td>{++i}</td>
                  <td>{s.label} <span className="muted" style={{ fontSize: 12 }}>{s.isDiv ? (d.multi ? 'all divisions' : `division ${d.divisions[0]?.letter}`) : 'coordinator'}</span>
                    {s.page && <> <Link style={{ fontSize: 13 }} to={`/course/${oid}/${s.page}`}>view</Link></>}
                    {s.remarks && <div style={{ fontSize: 13, color: 'var(--bad)' }}>Remark: {s.remarks}</div>}</td>
                  <td><span className={`st st-${s.status}`}>{L[s.status]}</span></td>
                  <td className="muted" style={{ fontSize: 12 }}>{s.status !== 'not_started' ? `${s.updatedBy}${s.updatedBy ? ', ' : ''}${when(s.updatedAt)}` : ''}</td>
                  <td><ReviewButtons s={s} akey={s.akey} div={null} can={d.canEdit} act={act} /></td>
                </tr>,
                ...s.divisions.map((x) => (
                  <tr key={`${s.akey}-${x.letter}`} style={{ fontSize: 13, background: '#FAFBFC' }}>
                    <td />
                    <td style={{ paddingLeft: 26 }}>Division {x.letter} <span className="muted">({x.faculty || '—'})</span>
                      {s.page && <> <Link to={`/course/${oid}/${s.page}?div=${encodeURIComponent(x.letter)}${s.akey === 'division_attainment' ? `&scope=${encodeURIComponent(x.letter)}` : ''}`}>view</Link></>}
                      {x.remarks && <div style={{ color: 'var(--bad)' }}>Remark: {x.remarks}</div>}</td>
                    <td><span className={`st st-${x.status}`}>{L[x.status]}</span></td>
                    <td className="muted" style={{ fontSize: 12 }}>{x.status !== 'not_started' ? `${x.updatedBy}${x.updatedBy ? ', ' : ''}${when(x.updatedAt)}` : ''}</td>
                    <td><ReviewButtons s={x} akey={s.akey} div={x.letter} can={d.canEdit} act={act} /></td>
                  </tr>
                ))
              ]
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Recent activity</h2>
        <table style={{ fontSize: 13 }}>
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead>
          <tbody>
            {d.log.map((l, k) => <tr key={k}><td style={{ whiteSpace: 'nowrap' }}>{when(l.when)}</td><td>{l.who}</td><td>{l.action}</td><td>{l.detail.slice(0, 120)}</td></tr>)}
            {!d.log.length && <tr><td colSpan={4} className="muted">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
