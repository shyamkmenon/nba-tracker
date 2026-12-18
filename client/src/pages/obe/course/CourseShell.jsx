// The frame of one course file: the step list with progress on the left, the page on the right,
// and the Reference drawer (POs, WKs, PO–WK, PSOs, COs). Pages get { data, reload, oid, go } from useCourse().
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../../api.js';
import { ReviewButtons } from '../Review.jsx';

export const useCourse = () => useOutletContext();

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

/** The division a page works on: ?div=, else the one used last for this course, else my first, else the first. */
function pickDivision(all, mine, wanted, last) {
  const w = String(wanted || '').trim().toUpperCase();
  if (w && all.includes(w)) return w;
  if (last && all.includes(last)) return last;
  return mine[0] ?? all[0] ?? null;
}

const ROLE_TEXT = { admin: 'Admin', coordinator: 'Course coordinator', member: 'Faculty', viewer: 'View only', evaluator: 'Evaluator (your own review marks)' };
const REF_TAB = { wk: 'wk', pso: 'pso', details: 'po', po: 'po', '': 'cos', justify: 'cos', final: 'cos' };

function Reference({ data, open, onClose, tab, setTab }) {
  const { ref, cos } = data;
  const pos = ref.outcomes.filter((o) => o.type === 'PO'); const psos = ref.outcomes.filter((o) => o.type === 'PSO');
  const item = (b, t, key) => <div className="ref-item" key={key}><b>{b}</b><div className="rt">{t}</div></div>;
  return (
    <>
      <div className={`scrim ${open ? 'open' : ''}`} onClick={onClose} />
      <aside className={`drawer ${open ? 'open' : ''}`} aria-label="Reference" aria-hidden={!open}>
        <div className="dh"><b>Reference</b><button type="button" className="btn small" onClick={onClose}>Close ✕</button></div>
        <div className="pills" style={{ padding: '8px 16px' }}>
          {[['po', 'POs'], ['wk', 'WKs'], ['powk', 'PO – WK'], ['pso', 'PSOs'], ['cos', 'COs']].map(([k, l]) => <button key={k} type="button" className={`pill ${tab === k ? 'on' : ''}`} style={{ height: 32 }} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <div className="db">
          {tab === 'po' && pos.map((o) => item(`${o.code}${o.title ? `: ${o.title}` : ''}`, o.statement, o.id))}
          {tab === 'wk' && ref.wks.map((w) => item(w.code, w.statement, w.code))}
          {tab === 'powk' && <table><thead><tr><th>PO</th><th>WKs</th></tr></thead><tbody>{pos.map((o) => <tr key={o.id}><td>{o.code}</td><td>{(ref.poWk[o.id] || []).join(', ') || '—'}</td></tr>)}</tbody></table>}
          {tab === 'pso' && (psos.length ? psos.map((o) => item(o.code, o.statement, o.id)) : <p className="muted">The department has no PSOs yet.</p>)}
          {tab === 'cos' && (cos.length ? cos.map((c) => item(<>CO{c.co_no}{c.bloom && <span className="chip grey" style={{ marginLeft: 6 }}>{c.bloom}{c.kLevel ? ` · ${c.kLevel}` : ''}</span>}</>, c.statement, c.id)) : <p className="muted">No COs entered yet.</p>)}
        </div>
      </aside>
    </>
  );
}

/** A submitted course-level step is locked. Its editor can ask the HoD / PC to unlock it for a correction. */
function LockBanner({ data, page, oid, reload }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [msg, setMsg] = useState(null);
  const waiting = data.requests.find((r) => r.page === page);
  async function send(e) {
    e.preventDefault();
    try { const r = await api(`/obe/offerings/${oid}/unlock-request`, { method: 'POST', body: { page, reason: why } }); setMsg({ t: 'ok', m: r.messages[0].m }); setOpen(false); setWhy(''); await reload(); }
    catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  return (
    <div className="notice warn" role="status">
      <b>Submitted and locked.</b> This step was submitted, so it cannot be changed now.
      {data.canEdit && !data.offering.isLocked && (waiting
        ? <> Your correction request ({waiting.reason}) is waiting for the HoD / programme coordinator.</>
        : open ? (
          <form onSubmit={send} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <label htmlFor="why">What do you want to correct, and why?</label>
            <textarea id="why" rows={2} required value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. CO3 should map to PO2 with strength 2, not 1" />
            <div className="pills"><button type="submit" className="btn small primary">Send request to HoD / PC</button><button type="button" className="btn small" onClick={() => setOpen(false)}>Cancel</button></div>
          </form>
        ) : <> To correct it, <button type="button" className="btn small" onClick={() => setOpen(true)}>Request a correction</button></>)}
      {msg && <div className={`notice ${msg.t}`} style={{ marginTop: 8 }}>{msg.m}</div>}
    </div>
  );
}

/** For the HoD, PC and admins: approve or return this page's steps without leaving it. */
function ReviewBar({ data, page, div, oid, reload }) {
  const [msg, setMsg] = useState(null);
  const multi = data.offering.divisions.length > 1;
  const rows = data.checklist.filter((r) => r.page === page && r.applicable);
  if (!rows.length) return null;
  const mon = data.monitor.find((m) => m.letter === div);
  const act = async (body) => {
    try { const r = await api(`/obe/offerings/${oid}/review`, { method: 'POST', body: { akey: '', remarks: '', request: '', ...body, div: body.div || '' } }); setMsg({ t: 'ok', m: r.message }); await reload(); return true; }
    catch (e) { setMsg({ t: 'error', m: e.message }); return false; }
  };
  return (
    <div className="card" style={{ gap: 8, background: '#F7F9FC' }}>
      <div><b>Review</b> <span className="muted" style={{ fontSize: 13 }}>· <Link to={`/obe/review/${oid}`}>whole course file</Link></span></div>
      {rows.map((r) => {
        const d = mon?.steps.find((x) => x.akey === r.akey);
        const s = d ? { status: d.status, remarks: d.remarks } : r;
        return (
          <div key={r.akey} className="pills" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{r.label}{d && multi ? `, division ${div}` : ''}: <span className={`st st-${s.status}`}>{data.statusLabels[s.status]}</span>{s.remarks && <span style={{ fontSize: 13, color: 'var(--bad)' }}> Remark: {s.remarks}</span>}</span>
            <ReviewButtons s={s} akey={r.akey} div={d ? div : null} can={data.canReview} act={act} />
          </div>
        );
      })}
      {msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
    </div>
  );
}

export default function CourseShell() {
  const { oid } = useParams();
  const loc = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [refOpen, setRefOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const page = loc.pathname.split('/')[3] || '';
  const [tab, setTab] = useState(REF_TAB[page] || 'cos');
  const reload = useCallback(() => api(`/obe/offerings/${oid}`).then(setData).catch((e) => setErr(e.message)), [oid]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { setTab(REF_TAB[page] || 'cos'); window.scrollTo(0, 0); }, [page]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && setRefOpen(false); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);

  if (err) return <div className="notice error">{err} <Link to="/courses">Back to my courses</Link></div>;
  if (!data) return <div className="empty">Loading…</div>;
  const { offering: o, progress: p, role } = data;
  const go = (next) => navigate(next ? `/course/${oid}/${next}` : `/course/${oid}`);
  let group = null; let n = 0;
  const step = p.steps.find((s) => s.page === page);
  const owner = data.pageOwner[page] || 'course';
  const letters = o.divisions.map((d) => d.letter);
  const div = pickDivision(letters, data.myDivisions, params.get('div'), store.get(`div_${oid}`));
  const setDiv = (l) => { store.set(`div_${oid}`, l); const q = new URLSearchParams(params); q.set('div', l); setParams(q); };
  const divInfo = o.divisions.find((d) => d.letter === div);
  // an evaluator opens only the reviews whose panel they are on
  const reviews = role === 'evaluator' ? (data.reviews || []) : null;
  const aid = loc.pathname.split('/')[4] || '';
  if (reviews && reviews.length && !(page === 'assess' && reviews.some((r) => r._id === aid))) return <Navigate replace to={`/course/${oid}/assess/${reviews[0]._id}`} />;
  const pageLocked = Boolean(page && data.locked?.[page]);
  const view = pageLocked ? { ...data, canEdit: false } : data;   // a locked page opens read-only
  return (
    <div className="course-shell">
      <aside className="cfile" aria-label="Course file">
        <Link className="cfile-back" to="/courses">← My courses</Link>
        <div className="cfile-code">{o.code}</div>
        <div className="cfile-name">{o.name}</div>
        <div className="cfile-meta">{o.category}, semester {o.semesterNo}, {o.year}</div>
        <div className="cfile-role">
          <b>{role === 'viewer' && data.canReview ? 'Reviewer (view, approve, unlock)' : ROLE_TEXT[role]}</b>{role === 'member' && data.myDivisions.length > 0 && `, division ${data.myDivisions.join(', ')}`}
          {role !== 'coordinator' && o.coordinator && <div>Coordinator: {o.coordinator.name}</div>}
          <div>{o.divisions.length === 1 ? 'One division' : `${o.divisions.length} divisions`}: {o.divisions.map((d) => d.letter).join(', ')}</div>
        </div>
        {o.isLocked && <div className="cfile-lock">Locked by the admin. You can view, not change.</div>}
        {data.requests.length > 0 && data.canReview && <Link className="cfile-lock" to={`/obe/review/${oid}#requests`}>{data.requests.length} correction request(s) waiting</Link>}
        {reviews ? (
          <nav className="steps">
            <div className="step-group">Reviews you evaluate</div>
            {reviews.map((r) => <NavLink key={r._id} to={`/course/${oid}/assess/${r._id}`} className="step"><span className="step-mark" aria-hidden="true">✎</span><span>{r.name}</span></NavLink>)}
          </nav>
        ) : (<>
        <div className="meter" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}>
          <div><b style={{ fontSize: 20 }}>{p.pct}%</b> complete</div>
          <div className="meter-track"><div className="meter-fill" style={{ width: `${p.pct}%` }} /></div>
          <div className="muted" style={{ fontSize: 12 }}>{p.done} of {p.total} items submitted</div>
        </div>
        <nav className="steps">
          <NavLink end to={`/course/${oid}`} className="step-home">Overview</NavLink>
          {p.steps.map((s) => {
            n += 1;
            const head = s.group !== group ? (group = s.group) : null;
            const mark = ['submitted', 'approved'].includes(s.status) ? '✓' : s.status === 'returned' ? '!' : n;
            return (
              <div key={s.page}>
                {head && <div className="step-group">{head}</div>}
                <NavLink to={`/course/${oid}/${s.page}`} className={`step s-${s.status}`} title={data.statusLabels[s.status]}>
                  <span className="step-mark" aria-hidden="true">{mark}</span><span>{s.label}</span><span className="visually-hidden"> ({data.statusLabels[s.status]})</span>
                </NavLink>
              </div>
            );
          })}
          <NavLink to={`/course/${oid}/book`} className="step step-book"><span className="step-mark" aria-hidden="true">⇩</span><span>Course file (PDF / Word)</span></NavLink>
        </nav>
        </>)}
      </aside>
      <section className="cmain">
        <div className="page-head">
          <h1>{reviews ? (reviews.find((r) => r._id === aid)?.name || 'Review') : page === 'book' ? 'Course file' : page ? (step?.label || 'Course') : 'Overview'}</h1>
          <div className="pills">
            {step && !reviews && <span className={`st st-${step.status}`}>{data.statusLabels[step.status]}</span>}
            <button type="button" className="btn small" onClick={() => setRefOpen(true)}>Reference: PO · WK · PSO · COs</button>
          </div>
        </div>
        {pageLocked && !o.isLocked && <LockBanner data={data} page={page} oid={oid} reload={reload} />}
        {page && page !== 'book' && data.canReview && <ReviewBar data={data} page={page} div={div} oid={oid} reload={reload} />}
        {page && page !== 'book' && owner === 'course' && !data.canEdit && !o.isLocked && (
          <p className="notice info">This part of the course file is prepared by the coordinator{o.coordinator ? `, ${o.coordinator.name}` : ''}. You can view it; changes are made by the coordinator.</p>
        )}
        {page && owner !== 'course' && page !== 'attainment' && letters.length > 1 && (
          <nav className="divbar" aria-label="Division">
            <span className="muted" style={{ fontSize: 13 }}>Division</span>
            {o.divisions.map((d) => {
              const mine = data.myDivisions.includes(d.letter);
              return (
                <button type="button" key={d.letter} className={`${d.letter === div ? 'on' : ''} ${mine ? '' : 'other'}`} title={`${d.faculty?.name || 'No faculty yet'}${mine ? '' : ' (view only)'}`} onClick={() => setDiv(d.letter)}>
                  <b>{d.letter}</b><span>{d.faculty?.name || '—'}</span>
                </button>
              );
            })}
          </nav>
        )}
        {page && owner !== 'course' && page !== 'attainment' && div && !data.myDivisions.includes(div) && (
          <p className="notice info">You are viewing division {div}{divInfo?.faculty ? `, taught by ${divInfo.faculty.name}` : ''}.{role === 'evaluator' ? ' As an evaluator you enter only your own marks in the reviews whose panel you are on.' : ' Only its faculty member can change it; others view and monitor it.'}</p>
        )}
        <Outlet context={{ data: view, reload, oid, go, div }} />
      </section>
      <Reference data={data} open={refOpen} onClose={() => setRefOpen(false)} tab={tab} setTab={setTab} />
    </div>
  );
}

/** Messages from a save: [{ t, m }]. */
export function Messages({ list }) {
  if (!list?.length) return null;
  return list.map((x, i) => (
    <div key={i} className={`notice ${x.t}`} role="status">{x.m}
      {x.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{x.list.map((y) => <li key={y}>{y}</li>)}</ul>}
    </div>
  ));
}

/** Runs a save and handles the answer: messages, reload of the shell, and "continue" to the next page. */
export function useSave() {
  const { reload, go } = useCourse();
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  async function save(fn, after, onError) {
    setBusy(true);
    try {
      const r = await fn();
      setMsgs(r.messages || []);
      await reload();
      if (after) await after(r);
      if (r.next !== undefined && r.next !== null && !(r.messages || []).some((x) => x.t === 'error')) go(r.next);
      return r;
    } catch (e) {
      setMsgs([{ t: 'error', m: e.message, list: e.errors }]);
      if (onError) onError(e);
      return null;
    } finally { setBusy(false); }
  }
  return { msgs, setMsgs, busy, save };
}
