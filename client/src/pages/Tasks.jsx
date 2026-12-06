// R8: My tasks — one board for every kind of work: NBA sub-criteria given to me, criteria I coordinate,
// course-file steps of my courses, semester tasks, tasks given by the HoD / PC / OBE coordinator, and ATR actions.
// Tabs: My tasks · My criteria (criterion coordinators) · Department (PC / HoD) · Given by me (task givers).
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../api.js';

const TONE = { not_started: 'grey', in_progress: 'blue', submitted: 'warn', verified: 'good', rejected: 'bad', returned: 'bad', archived: 'grey' };
const SHOW = [['open', 'Open'], ['overdue', 'Overdue'], ['week', 'Due in 7 days'], ['done', 'Done'], ['all', 'All']];
const TABS = [['mine', 'My tasks'], ['criterion', 'My criteria'], ['department', 'Department'], ['byme', 'Given by me']];
const KINDS = [['', 'All kinds'], ['nba', 'NBA sub-criteria'], ['crit', 'NBA criteria'], ['obe', 'Course file'], ['manual', 'Given tasks'], ['task', 'Semester tasks'], ['atr', 'Action taken']];
const OPEN = ['not_started', 'in_progress', 'rejected'];
const L = { display: 'grid', gap: 4, fontWeight: 500 };
const day = (iso) => (iso ? fmtDate(`${iso}T00:00:00Z`) : '–');

function NewTask({ d, onDone }) {
  const empty = { title: '', category: 'NBA', codes: '', dueDate: '', description: '', link: '', assignees: [] };
  const [f, setF] = useState(empty);
  const [who, setWho] = useState('');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const people = d.people.filter((p) => !who || p.name.toLowerCase().includes(who.toLowerCase()));
  const toggle = (id) => setF({ ...f, assignees: f.assignees.includes(id) ? f.assignees.filter((x) => x !== id) : [...f.assignees, id] });
  async function save(e) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await api('/tasks/manual', { method: 'POST', body: {
        department: d.department, title: f.title, category: f.category, dueDate: f.dueDate, description: f.description, link: f.link,
        assignees: f.assignees, criterionCodes: f.codes.split(/[\s,;]+/).filter(Boolean)
      } });
      setMsg(r.message); setF(empty); onDone();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <form className="card" onSubmit={save} style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>Give a new task</h2>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>The task appears in each chosen person's <b>My tasks</b>, with reminders 7 days and 2 days before and on the due date.</p>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <label style={{ ...L, gridColumn: '1 / -1' }}>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Collect the minutes of the DAB meeting" required /></label>
        <label style={L}>Kind<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="NBA">NBA</option><option value="OBE">OBE</option></select></label>
        <label style={L}>Due date<input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} required /></label>
        <label style={L}>Sub-criteria (optional)<input list="tb-codes" style={{ width: "100%", boxSizing: "border-box" }} value={f.codes} onChange={(e) => setF({ ...f, codes: e.target.value })} placeholder="e.g. 2.1.1, 2.1.2" /></label>
        <label style={L}>Link to open (optional)<input style={{ width: "100%", boxSizing: "border-box" }} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="/nba/2.1.1 or https://…" /></label>
        <label style={{ ...L, gridColumn: '1 / -1' }}>What to do (optional)<textarea rows={3} style={{ width: '100%' }} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      </div>
      <datalist id="tb-codes">{d.criteria.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}</datalist>
      <div>
        <div className="pills" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <b>Give to ({f.assignees.length} chosen)</b>
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Search a name" aria-label="Search a name" style={{ maxWidth: 220 }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 4, maxHeight: 220, overflow: 'auto', marginTop: 6 }}>
          {people.map((p) => (
            <label key={p._id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
              <input type="checkbox" checked={f.assignees.includes(p._id)} onChange={() => toggle(p._id)} />
              <span>{p.name}{p.designation ? <span className="muted"> · {p.designation}</span> : null}</span>
            </label>
          ))}
        </div>
      </div>
      {err && <div className="notice error">{err}</div>}
      {msg && <div className="notice">{msg}</div>}
      <div><button type="submit" className="btn primary" disabled={busy}>Give the task</button></div>
    </form>
  );
}

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const focus = params.get('focus');
  const [d, setD] = useState(null);
  const [tab, setTab] = useState(params.get('tab') || 'mine');
  const [show, setShow] = useState('open');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    const s = new URLSearchParams();
    if (params.get('department')) s.set('department', params.get('department'));
    if (params.get('cay')) s.set('cay', params.get('cay'));
    return api(`/tasks/board?${s}`).then((r) => { setD(r); setError(''); }).catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, [params.get('department'), params.get('cay')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focus) setShow('all'); }, [focus]);

  const tabs = d ? TABS.filter(([k]) => d.tabs[k]) : [];
  const cur = d && d.tabs[tab] ? tab : 'mine';
  const list = useMemo(() => {
    if (!d) return [];
    const words = q.trim().toLowerCase();
    return (d.tabs[cur] || []).filter((x) => {
      if (kind && x.kind !== kind) return false;
      if (show === 'open' && x.done) return false;
      if (show === 'done' && !x.done) return false;
      if (show === 'overdue' && !x.overdue) return false;
      if (show === 'week' && (x.done || x.daysLeft === null || x.daysLeft < 0 || x.daysLeft > 7)) return false;
      if (words && !`${x.title} ${x.code} ${x.owner?.name || ''} ${x.description || ''}`.toLowerCase().includes(words)) return false;
      return true;
    });
  }, [d, cur, kind, show, q]);
  const counts = useMemo(() => {
    const all = d?.tabs[cur] || [];
    return { open: all.filter((x) => !x.done).length, overdue: all.filter((x) => x.overdue).length };
  }, [d, cur]);

  async function setStatus(x, status, ask) {
    let note;
    if (ask) { note = window.prompt(ask); if (note === null) return; }
    try { await api(`/tasks/${x.taskId}/status`, { method: 'PATCH', body: { status, note: note || undefined } }); load(); } catch (e) { setError(e.message); }
  }
  const pick = (k, v) => { const s = new URLSearchParams(params); if (v) s.set(k, v); else s.delete(k); setParams(s); };

  if (!d) return <>{error ? <div className="notice error">{error}</div> : <p className="muted">Loading…</p>}</>;
  const showOwner = cur !== 'mine';
  const manages = (x) => x.kind === 'manual' && (x.createdBy?._id === d.me || d.can.verify || d.can.assign);

  return (
    <>
      <div className="page-head">
        <div><h1>My tasks</h1><p className="sub">Everything given to you: NBA sub-criteria, criteria you coordinate, course-file steps of your courses, tasks from the HoD / PC / OBE coordinator, and actions of the Action Taken Report.</p></div>
        <div className="pills" style={{ alignItems: 'center' }}>
          {d.departments.length > 1 && <select aria-label="Department" value={d.department} onChange={(e) => pick('department', e.target.value)}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code}</option>)}</select>}
          <select aria-label="CAY" value={d.cay} onChange={(e) => pick('cay', e.target.value)}>{d.years.map((y) => <option key={y} value={y}>CAY {y}</option>)}</select>
          {d.can.assign && <button type="button" className={`btn ${adding ? '' : 'primary'}`} onClick={() => setAdding(!adding)}>{adding ? 'Close' : '+ Give a task'}</button>}
        </div>
      </div>
      {adding && <NewTask d={d} onDone={() => { load(); setTab('byme'); }} />}

      <div className="pills" role="tablist" aria-label="Whose tasks">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={cur === k} className={`pill ${cur === k ? 'on' : ''}`} onClick={() => setTab(k)}>{label} <span className="muted">({d.tabs[k].filter((x) => !x.done).length})</span></button>)}
      </div>
      {cur === 'criterion' && <p className="muted" style={{ margin: '4px 0' }}>All the work of the criteria you coordinate: {d.myCriteria.join(', ')}.</p>}
      <div className="pills" style={{ alignItems: 'center', marginTop: 6 }}>
        {SHOW.map(([k, label]) => <button key={k} type="button" className={`pill ${show === k ? 'on' : ''}`} onClick={() => setShow(k)}>{label}{k === 'open' ? ` (${counts.open})` : k === 'overdue' ? ` (${counts.overdue})` : ''}</button>)}
        <select aria-label="Kind of task" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search tasks" style={{ maxWidth: 200 }} />
      </div>
      {error && <div className="notice error">{error}</div>}

      <div className="table-wrap">
        <table style={{ minWidth: 820 }}>
          <thead><tr><th>Task</th><th>Kind</th>{showOwner && <th>Given to</th>}<th>Due</th><th>Status</th><th><span style={{ position: 'absolute', left: -9999 }}>Action</span></th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={showOwner ? 6 : 5} className="empty">{cur === 'mine' && show === 'open' ? 'Nothing open. Well done!' : 'No tasks here.'}</td></tr>}
            {list.map((x) => {
              const mine = x.owner?._id === d.me;
              const tone = x.overdue ? 'bad' : x.kind === 'crit' ? (x.done ? 'good' : x.status === 'in_progress' ? 'blue' : 'grey') : (TONE[x.status] || 'grey');
              return (
                <tr key={x.id} style={focus && focus === x.taskId ? { background: 'var(--accent-soft)' } : undefined}>
                  <td style={{ fontWeight: 500 }}>
                    {x.title}
                    {x.catchUp && <span className="kind form" style={{ marginLeft: 6 }}>catch-up</span>}
                    {x.description && <div className="muted" style={{ fontWeight: 400, fontSize: 13, whiteSpace: 'pre-wrap' }}>{x.description}</div>}
                    {x.kind === 'manual' && x.createdBy && <div className="muted" style={{ fontWeight: 400, fontSize: 12 }}>Given by {x.createdBy.name}{x.code ? ` · ${x.code}` : ''}</div>}
                  </td>
                  <td><span className="chip grey">{x.category}</span> <span className="muted" style={{ fontSize: 13 }}>{d.kindText[x.kind]}</span></td>
                  {showOwner && <td>{x.owner?.name || <span className="muted">no one yet</span>}</td>}
                  <td style={{ whiteSpace: 'nowrap', color: x.overdue ? 'var(--bad)' : undefined, fontWeight: x.overdue ? 600 : 400 }}>
                    {day(x.due)}
                    {x.daysLeft !== null && !x.done && <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{x.daysLeft < 0 ? `${-x.daysLeft} day(s) late` : x.daysLeft === 0 ? 'today' : `in ${x.daysLeft} day(s)`}</div>}
                  </td>
                  <td><span className={`chip ${tone}`}>{x.overdue ? 'Overdue' : x.statusText}</span>{x.overdue && x.kind === 'crit' && <div className="muted" style={{ fontSize: 12 }}>{x.statusText}</div>}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {x.taskId && mine && x.status === 'not_started' && <button type="button" className="btn small" onClick={() => setStatus(x, 'in_progress')}>Start</button>}{' '}
                    {x.kind === 'manual' && mine && OPEN.includes(x.status) && <button type="button" className="btn small primary" onClick={() => setStatus(x, 'submitted', 'Mark as done. A note for the person who gave the task (optional):')}>Mark done</button>}{' '}
                    {manages(x) && x.status === 'submitted' && <>
                      <button type="button" className="btn small primary" onClick={() => setStatus(x, 'verified')}>Verify</button>{' '}
                      <button type="button" className="btn small" onClick={() => setStatus(x, 'rejected', 'Why is it returned?')}>Return</button>{' '}
                    </>}
                    {manages(x) && x.status !== 'verified' && cur === 'byme' && <button type="button" className="btn small" onClick={() => { if (window.confirm('Remove this task?')) setStatus(x, 'archived'); }}>Remove</button>}{' '}
                    {x.link ? <Link className={`btn small ${!x.done && mine ? 'primary' : ''}`} to={x.link}>Open</Link>
                      : x.kind === 'task' ? <Link className={`btn small ${OPEN.includes(x.status) && mine ? 'primary' : ''}`} to={`/evidence?task=${x.taskId}`}>{OPEN.includes(x.status) && mine ? 'Upload evidence' : 'View'}</Link> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">NBA sub-criteria and criteria come from <b>QAR roles &amp; deadlines</b>; course-file steps appear when a course is given to you; reminders reach you 7 days and 2 days before, and on the due date.</p>
    </>
  );
}
