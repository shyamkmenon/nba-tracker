// R2: criterion teams and deadlines for one CAY.
//   - The super admin / IQAC / department admin / HoD / PC choose a criterion coordinator and members for each criterion.
//   - The PC / OBE coordinator sets each criterion's deadline.
//   - The criterion coordinator gives each sub-criterion to a member and sets its deadline (on or before the criterion's).
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const fmtDay = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

function CritCard({ c, d, act, busy }) {
  const [open, setOpen] = useState(c.myRole === 'coordinator');
  const [coord, setCoord] = useState(c.coordinator?._id || '');
  const [members, setMembers] = useState(c.members.map((m) => m._id));
  const [deadline, setDeadline] = useState(c.deadline);
  const [rows, setRows] = useState(() => Object.fromEntries(c.subs.map((s) => [s.code, { owner: s.owner?._id || '', deadline: s.deadline }])));
  useEffect(() => {
    setCoord(c.coordinator?._id || ''); setMembers(c.members.map((m) => m._id)); setDeadline(c.deadline);
    setRows(Object.fromEntries(c.subs.map((s) => [s.code, { owner: s.owner?._id || '', deadline: s.deadline }])));
  }, [c]);
  const body = { department: d.department, cay: d.cay };
  const teamChanged = coord !== (c.coordinator?._id || '') || [...members].sort().join() !== c.members.map((m) => m._id).sort().join();
  const deadlineChanged = deadline !== c.deadline;
  const saveTeam = () => act(() => api(`/nba-teams/${c.code}`, { method: 'PUT', body: { ...body, ...(teamChanged ? { coordinator: coord || null, members } : {}), ...(deadlineChanged ? { deadline: deadline || null } : {}) } }));
  const changedSubs = c.subs.filter((s) => rows[s.code].owner !== (s.owner?._id || '') || rows[s.code].deadline !== s.deadline);
  const saveSubs = () => act(() => api(`/nba-teams/${c.code}/subs`, { method: 'PUT', body: { ...body, items: changedSubs.map((s) => ({ code: s.code, owner: rows[s.code].owner || null, deadline: rows[s.code].deadline || null })) } }));
  const team = [coord, ...members].filter(Boolean);
  const ownerChoices = d.can.review ? d.people : d.people.filter((p) => team.includes(p._id));
  const setRow = (code, patch) => setRows({ ...rows, [code]: { ...rows[code], ...patch } });
  const toggle = (id) => setMembers(members.includes(id) ? members.filter((x) => x !== id) : [...members, id]);

  return (
    <section className={`card crit-card${open ? ' is-open' : ''}`}>
      <button type="button" className="crit-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="chev" aria-hidden="true">▸</span>
        <h2>{c.code} · {c.title}</h2>
        <span className="crit-chips">
          <span className="muted">★ {c.coordinator ? c.coordinator.name : 'no coordinator'}</span>
          <span className="muted">{c.members.length} member{c.members.length === 1 ? '' : 's'}</span>
          <span className="muted">{c.deadline ? `due ${fmtDay(c.deadline)}` : 'no deadline'}</span>
          <span className="muted">{c.counts.owned}/{c.counts.total} given · {c.counts.done} submitted</span>
          {c.counts.overdue > 0 && <span className="st st-returned">{c.counts.overdue} overdue</span>}
          {c.myRole && <span className="kind form">{c.myRole === 'coordinator' ? 'You coordinate' : 'You are a member'}</span>}
        </span>
      </button>
      {open && (
        <>
          <div className="grid2" style={{ alignItems: 'start' }}>
            <label className="field">Criterion coordinator
              {d.can.teams
                ? <select value={coord} onChange={(e) => { setCoord(e.target.value); setMembers(members.filter((m) => m !== e.target.value)); }}><option value="">— nobody —</option>{d.people.map((p) => <option key={p._id} value={p._id}>{p.name}{p.designation ? `, ${p.designation}` : ''}</option>)}</select>
                : <b>{c.coordinator?.name || '—'}</b>}
            </label>
            <label className="field">Criterion deadline
              {d.can.deadlines ? <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /> : <b>{fmtDay(c.deadline)}</b>}
              <span className="muted" style={{ fontSize: 12 }}>Set by the PC / OBE coordinator. Sub-criterion deadlines must be on or before it.</span>
            </label>
          </div>
          <div className="field">Members
            {d.can.teams ? (
              <details>
                <summary style={{ cursor: 'pointer' }}>{members.length ? d.people.filter((p) => members.includes(p._id)).map((p) => p.name).join(', ') : 'Choose members…'}</summary>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 4, marginTop: 6 }}>
                  {d.people.filter((p) => p._id !== coord).map((p) => <label key={p._id} style={{ fontSize: 14, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6, fontWeight: 400 }}><input type="checkbox" checked={members.includes(p._id)} onChange={() => toggle(p._id)} /> {p.name}</label>)}
                </div>
              </details>
            ) : <span>{c.members.map((m) => m.name).join(', ') || '—'}</span>}
          </div>
          {(d.can.teams || d.can.deadlines) && (teamChanged || deadlineChanged) && <div className="pills"><button type="button" className="btn primary" disabled={busy} onClick={saveTeam}>Save {c.code} team{d.can.deadlines ? ' and deadline' : ''}</button></div>}

          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th style={{ width: 70 }}>Code</th><th>Sub-criterion</th><th style={{ width: 230 }}>Given to</th><th style={{ width: 160 }}>Deadline</th><th>Status</th></tr></thead>
              <tbody>
                {c.subs.map((s) => (
                  <tr key={s.code}>
                    <td><b><Link to={`/nba/${s.code}`}>{s.code}</Link></b></td>
                    <td>{s.title}</td>
                    <td>{c.canSubs
                      ? <select aria-label={`Owner of ${s.code}`} value={rows[s.code].owner} onChange={(e) => setRow(s.code, { owner: e.target.value })} style={{ width: '100%' }}><option value="">— nobody —</option>{ownerChoices.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}{rows[s.code].owner && !ownerChoices.some((p) => p._id === rows[s.code].owner) && <option value={rows[s.code].owner}>{s.owner?.name || 'someone else'}</option>}</select>
                      : (s.owner?.name || <span className="muted">—</span>)}</td>
                    <td>{c.canSubs
                      ? <><input type="date" aria-label={`Deadline of ${s.code}`} max={deadline || undefined} value={rows[s.code].deadline} onChange={(e) => setRow(s.code, { deadline: e.target.value })} />{!rows[s.code].deadline && c.deadline && <div className="muted" style={{ fontSize: 12 }}>uses {fmtDay(c.deadline)}</div>}</>
                      : fmtDay(s.effective)}
                      {s.overdue && <div style={{ fontSize: 12, color: 'var(--bad)', fontWeight: 600 }}>overdue</div>}</td>
                    <td><span className={`st st-${s.status}`}>{s.statusText}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {c.canSubs && changedSubs.length > 0 && <div className="pills"><button type="button" className="btn primary" disabled={busy} onClick={saveSubs}>Save {changedSubs.length} sub-criteri{changedSubs.length === 1 ? 'on' : 'a'}</button><button type="button" className="btn" onClick={() => setRows(Object.fromEntries(c.subs.map((s) => [s.code, { owner: s.owner?._id || '', deadline: s.deadline }])))}>Undo</button><span className="muted" style={{ fontSize: 13 }}>The people get a notice with their sub-criteria and deadlines.</span></div>}
        </>
      )}
    </section>
  );
}

export default function Teams() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [only, setOnly] = useState('');
  const q = `cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`;
  const load = () => api(`/nba-teams?${q}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setD(null); load(); }, [cay, dept]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); } finally { setBusy(false); }
  };
  if (!d) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const list = d.criteria.filter((c) => (only === 'mine' ? c.myRole : only === 'overdue' ? c.counts.overdue : only === 'nocoord' ? !c.coordinator : true));
  const total = d.criteria.reduce((a, c) => ({ subs: a.subs + c.counts.total, owned: a.owned + c.counts.owned, overdue: a.overdue + c.counts.overdue, coords: a.coords + (c.coordinator ? 1 : 0) }), { subs: 0, owned: 0, overdue: 0, coords: 0 });
  return (
    <>
      <Head />
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
        <label className="field">Show<select value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All criteria</option><option value="mine">My criteria</option><option value="overdue">With overdue sub-criteria</option><option value="nocoord">Without a coordinator</option></select></label>
        <span className="muted" style={{ fontSize: 14, paddingBottom: 10 }}>CAY {d.cay} (change it at the top right)</span>
        {d.can.teams && d.previousHasTeams && total.coords < d.criteria.length && <button type="button" className="btn" disabled={busy} onClick={() => act(() => api('/nba-teams/copy-previous', { method: 'POST', body: { department: d.department, cay: d.cay } }))}>Copy teams from {d.previous}</button>}
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}{msg.list && <ul style={{ margin: '4px 0 0' }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      <div className="tiles">
        <div className="tile"><span>Criteria with a coordinator</span><b>{total.coords}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {d.criteria.length}</span></b></div>
        <div className="tile"><span>Sub-criteria given to someone</span><b>{total.owned}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {total.subs}</span></b></div>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setOnly('overdue')}><span>Overdue sub-criteria</span><b style={{ color: total.overdue ? 'var(--bad)' : undefined }}>{total.overdue}</b></button>
      </div>
      {list.map((c) => <CritCard key={c.code} c={c} d={d} act={act} busy={busy} />)}
      {!list.length && <div className="empty">No criterion matches.</div>}
    </>
  );
}

function Head() {
  return (
    <div className="page-head"><div>
      <h1>Criterion teams and deadlines</h1>
      <p className="sub">Each criterion has a coordinator and members. The PC / OBE coordinator sets the criterion deadline; the criterion coordinator gives each sub-criterion to a member and sets its deadline. Reminders go out 7 and 2 days before, on the day, and every week when late.</p>
    </div></div>
  );
}
