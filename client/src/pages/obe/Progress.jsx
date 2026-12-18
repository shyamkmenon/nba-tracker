// Department admin: overview tiles and the progress board — every course file × the 16 checklist steps.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

const TILE_LINK = { progress: '/obe/progress?only=review', department: '/obe/department', faculty: '/obe/faculty', categories: '/obe/categories', courses: '/obe/courses', offerings: '/obe/offerings' };

export default function Progress() {
  const { deptId, picker, waiting } = useDepartment();
  const [ov, setOv] = useState(null);
  const [d, setD] = useState(null);
  const [f, setF] = useState(() => { const u = new URLSearchParams(window.location.search); return { year: u.get('year') || '', term: '', stream: '', cat: '', fac: '', only: u.get('only') || '' }; });
  const [msg, setMsg] = useState(null);
  const base = `/obe/departments/${deptId}`;
  useEffect(() => { if (deptId) api(`${base}/overview`).then(setOv).catch(() => {}); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!deptId) return;
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`${base}/progress${q ? `?${q}` : ''}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  }, [deptId, f]); // eslint-disable-line react-hooks/exhaustive-deps
  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <div className="page-head"><div><h1>Progress board</h1><p className="sub">Every course file of the department and where each step stands. Click a course or a cell to review it.</p></div>{picker}</div>
      <Msg msg={msg} />
      {ov && (
        <>
          {!ov.year && <p className="notice info">No academic year is marked current. Set one under <Link to="/obe/years">Years and schemes</Link>.</p>}
          {ov.missing.length > 0 && <p className="notice info">Still empty: {ov.missing.join(', ')}. Fill them under <Link to="/obe/institution">Institution</Link> and <Link to="/obe/department">My department</Link>.</p>}
          <div className="tiles">
            {ov.tiles.map((t) => (
              <Link key={t.label} className="tile" to={t.only ? `/obe/progress?only=${t.only}` : TILE_LINK[t.page]} onClick={() => t.page === 'progress' && setF({ ...f, only: t.only || 'review' })}><b>{t.n}</b>{t.label}</Link>
            ))}
          </div>
        </>
      )}
      {d && (
        <>
          <div className="pills" style={{ alignItems: 'end' }}>
            <label className="field">Academic year<select value={d.year || ''} onChange={set('year')}>{d.years.map((y) => <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}</select></label>
            <label className="field">Semester<select value={f.term} onChange={set('term')}><option value="">All</option><option value="odd">Odd</option><option value="even">Even</option></select></label>
            {d.streams.length > 0 && <label className="field">Stream<select value={f.stream} onChange={set('stream')}><option value="">All</option>{d.streams.map((s) => <option key={s._id} value={s._id}>{s.code}</option>)}</select></label>}
            <label className="field">Category<select value={f.cat} onChange={set('cat')}><option value="">All</option>{d.cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
            <label className="field">Faculty<select value={f.fac} onChange={set('fac')}><option value="">All</option>{d.facs.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
            <label className="field">Show<select value={f.only} onChange={set('only')}><option value="">All courses</option><option value="review">Waiting for review</option><option value="requests">Correction requests</option></select></label>
          </div>
          <div className="pills" style={{ fontSize: 13 }}>
            <span className="st st-submitted">● Submitted: {d.totals.submitted || 0} waiting for review</span>
            <span className="st st-approved">✓ Approved: {d.totals.approved || 0}</span>
            <span className="st st-returned">↩ Returned: {d.totals.returned || 0}</span>
            <span className="st st-in_progress">… In progress</span><span className="st st-not_started">Not started</span>
          </div>
          <div className="table-wrap">
            <table className="grid-tbl board">
              <thead><tr><th>Course</th><th>Coordinator</th>{d.acts.map((a) => <th key={a.key} className="c" title={a.label}>{a.short}</th>)}<th className="c">Done</th></tr></thead>
              <tbody>
                {d.offerings.map((o) => (
                  <tr key={o._id}>
                    <td style={{ minWidth: 200 }}><Link to={o.department ? `/course/${o._id}` : `/obe/review/${o._id}`} title={o.department ? `A ${o.department} course handled by your staff: you view and monitor it; ${o.department} reviews it` : undefined}><b>{o.code}</b></Link> <span style={{ fontSize: 13 }}>{o.name}</span>{o.department && <span className="chip grey" style={{ marginLeft: 4 }}>{o.department}</span>}
                      <div className="muted" style={{ fontSize: 12 }}>S{o.semesterNo} · {o.category} · {o.divisions}{o.isLocked && <> · <span className="chip grey">locked</span></>}{o.requests > 0 && <> · <Link className="chip warn" to={`/obe/review/${o._id}#requests`}>{o.requests} correction request{o.requests > 1 ? 's' : ''}</Link></>}</div></td>
                    <td style={{ fontSize: 13 }}>{o.coordinator}</td>
                    {d.acts.map((a) => { const c = o.cells[a.key]; return c.applicable
                      ? <td key={a.key} className={`c cell st-${c.status}`} title={c.title}><Link to={`/obe/review/${o._id}#${a.key}`} aria-label={c.title}>{c.sym || ' '}</Link></td>
                      : <td key={a.key} className="c cell na" title={c.title}>–</td>; })}
                    <td className="c"><b>{o.done}</b>/{o.total}</td>
                  </tr>
                ))}
                {!d.offerings.length && <tr><td colSpan={d.acts.length + 3} className="empty">No course offerings for this selection.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>Hover a cell to see the step and any remark.</p>
        </>
      )}
    </>
  );
}
