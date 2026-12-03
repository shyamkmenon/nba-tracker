import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../api.js';

const STATUS = {
  not_started: ['Not started', 'grey'], in_progress: ['In progress', 'blue'], submitted: ['Submitted', 'warn'],
  verified: ['Verified', 'good'], rejected: ['Rejected', 'bad'], archived: ['Archived', 'grey']
};
const FILTERS = [['all', 'All'], ['week', 'Due this week'], ['overdue', 'Overdue'], ['done', 'Done']];
const OPEN = ['not_started', 'in_progress', 'rejected'];

export default function Tasks() {
  const [params] = useSearchParams();
  const focus = params.get('focus');
  const [filter, setFilter] = useState('all');
  const [tasks, setTasks] = useState([]);
  const [error, setError] = useState('');
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);

  const load = () => api(`/tasks/mine?filter=${filter}`).then(setTasks).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start(t) {
    try { await api(`/tasks/${t._id}/status`, { method: 'PATCH', body: { status: 'in_progress' } }); load(); } catch (e) { setError(e.message); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>My tasks</h1><p className="sub">Every NBA task given to you, with its due date and the criterion it feeds.</p></div>
      </div>
      <div className="pills" role="tablist" aria-label="Filter tasks">
        {FILTERS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={filter === id} className={`pill ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>{label}</button>)}
      </div>
      {error && <div className="notice error">{error}</div>}
      <div className="table-wrap">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>Task</th><th>Criterion · File</th><th>Due</th><th>Status</th><th><span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Action</span></th></tr></thead>
          <tbody>
            {tasks.length === 0 && <tr><td colSpan={5} className="empty">No tasks here.</td></tr>}
            {tasks.map((t) => {
              const overdue = OPEN.includes(t.status) && !t.quiet && new Date(t.dueDate) < today;
              const [label, tone] = overdue ? ['Overdue', 'bad'] : STATUS[t.status];
              return (
                <tr key={t._id} style={focus === t._id ? { background: 'var(--accent-soft)' } : undefined}>
                  <td style={{ fontWeight: 500 }}>{t.title}{t.catchUp && <span className="kind form" style={{ marginLeft: 6 }} title={t.originalDue ? `Catch-up work of a past semester; the real due date was ${fmtDate(t.originalDue)}` : 'Catch-up work of a past semester'}>catch-up</span>}</td>
                  <td className="muted">{t.criterionCodes.join(', ')} · {t.evidenceFiles.join(', ')}</td>
                  <td style={{ whiteSpace: 'nowrap', color: overdue ? 'var(--bad)' : undefined, fontWeight: overdue ? 600 : 400 }}>{fmtDate(t.dueDate)}</td>
                  <td><span className={`chip ${tone}`}>{label}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {t.status === 'not_started' && !t.link && <button type="button" className="btn small" onClick={() => start(t)}>Start</button>}{' '}
                    {t.link ? <Link className={`btn small ${OPEN.includes(t.status) ? 'primary' : ''}`} to={t.link}>Open in the course file</Link> : (<>
                      {OPEN.includes(t.status) && <Link className="btn small primary" to={`/evidence?task=${t._id}`}>Upload evidence</Link>}
                      {!OPEN.includes(t.status) && <Link className="btn small" to={`/evidence?task=${t._id}`}>View</Link>}
                    </>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">Reminders reach you 7 days and 2 days before, and on the due date. Tasks 3 days overdue go to the HoD.</p>
    </>
  );
}
