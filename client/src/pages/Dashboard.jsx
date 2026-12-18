import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useCay } from '../components/nba/Cay.jsx';

const WS_TEXT = { not_started: 'not started', draft: 'in draft', submitted: 'submitted', returned: 'returned', verified: 'verified' };

export default function Dashboard() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const { cay } = useCay();
  useEffect(() => {
    let live = true;
    setD(null); setError('');
    api(`/dashboard/summary?cay=${encodeURIComponent(cay)}`).then((r) => { if (live) setD(r); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [cay]);

  if (error) return <div className="notice error">{error}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const ev = d.department.evidence;
  const pct = ev.total ? Math.round((ev.verified / ev.total) * 100) : 0;
  const crits = Object.entries(d.evidenceByCriterion).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));

  return (
    <>
      <div className="page-head">
        <div><h1>Welcome, {user.name}</h1><p className="sub">Your NBA work for CAY <b>{d.cay}</b> at a glance. Change the year with the CAY box at the top right.</p></div>
        <Link className="btn primary" to="/tasks">Open my tasks</Link>
      </div>
      {!d.isCurrent && <div className="notice info">You are looking at CAY {d.cay}{d.known ? ', not the current academic year' : ', which is not set up as an academic year yet'}. Tasks and evidence are those of its semesters and course files.</div>}
      <div className="kpis">
        <div className="kpi"><span>My open tasks</span><b>{d.me.open}</b></div>
        <div className="kpi"><span>Due in 7 days</span><b>{d.me.dueThisWeek}</b></div>
        <div className="kpi"><span>My overdue</span><b style={{ color: d.me.overdue ? 'var(--bad)' : undefined }}>{d.me.overdue}</b></div>
        <div className="kpi"><span>Evidence verified (dept.)</span><b>{pct}%</b></div>
      </div>
      {d.obe && d.obe.courseFiles > 0 && (
        <section className="card">
          <div className="page-head" style={{ alignItems: 'center' }}><h2>OBE course files, {d.obe.year}</h2><Link className="btn small" to="/courses">My courses</Link></div>
          <p style={{ margin: 0 }}>{d.obe.complete} of {d.obe.courseFiles} course files complete · {d.obe.waitingReview} step(s) waiting for review · {d.obe.myOpenSteps} course-file step(s) open for you</p>
        </section>
      )}
      {d.nba.total > 0 && (
        <section className="card">
          <div className="page-head" style={{ alignItems: 'center' }}><h2>NBA criterion workspaces, CAY {d.cay}</h2><Link className="btn small" to={`/nba?cay=${encodeURIComponent(d.cay)}`}>Open workspaces</Link></div>
          <p style={{ margin: 0 }}>{Object.keys(WS_TEXT).filter((k) => d.nba.byStatus[k]).map((k) => `${d.nba.byStatus[k]} ${WS_TEXT[k]}`).join(' · ')} (of {d.nba.total})
            {d.nba.mine > 0 && <> · yours: {Object.keys(WS_TEXT).filter((k) => d.nba.mineByStatus[k]).map((k) => `${d.nba.mineByStatus[k]} ${WS_TEXT[k]}`).join(', ')}</>}</p>
        </section>
      )}
      <div className="row">
        <section className="card">
          <h2>Department</h2>
          <p>Overdue tasks: <b>{d.department.overdue}</b></p>
          <p>Red-flagged (7+ days overdue): <b style={{ color: d.department.redFlags ? 'var(--bad)' : undefined }}>{d.department.redFlags}</b></p>
          <p>Evidence waiting for review: <b>{ev.pending}</b> <Link to="/evidence?status=pending">Review</Link></p>
        </section>
        <section className="card">
          <h2>Evidence by criterion</h2>
          {crits.length === 0 && <p className="muted">No evidence uploaded for CAY {d.cay} yet.</p>}
          {crits.map(([code, c]) => (
            <div key={code} style={{ display: 'grid', gridTemplateColumns: '60px 1fr 80px', gap: 12, alignItems: 'center', fontSize: 14 }}>
              <b>{code}</b>
              <div style={{ height: 10, background: 'var(--line-2)', borderRadius: 999, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${c.total ? (c.verified / c.total) * 100 : 0}%`, background: 'var(--good)' }} />
              </div>
              <span className="muted" style={{ textAlign: 'right' }}>{c.verified}/{c.total} verified</span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
