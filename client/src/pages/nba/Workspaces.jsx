// NBA criterion workspaces: every sub-criterion of C1–C9 for the selected CAY, one tab per criterion, with its owner,
// deadline, records and status, and the percentage of completion. Each sub-criterion opens in place (an accordion):
// the ones a faculty member owns are open from the start; the rest (a criterion coordinator's others, and all of
// them for the PC / HoD who see the whole department) open on a click.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useCay, relYears } from '../../components/nba/Cay.jsx';
import { WorkspaceView } from './Workspace.jsx';

const fmtDay = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export default function Workspaces() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [f, setF] = useState({ status: '', who: params.get('mine') ? 'me' : '', q: '' });
  const [sel, setSel] = useState([]);
  const [to, setTo] = useState('');
  // the criterion tab, remembered for this browser tab
  const [tab, setTabState] = useState(() => { try { return sessionStorage.getItem('nba-tab') || ''; } catch { return ''; } });
  const setTab = (code) => { setTabState(code); try { sessionStorage.setItem('nba-tab', code); } catch { /* ignore */ } };
  const [busy, setBusy] = useState(false);
  // sub-criteria opened in place (code → true / false); once opened, a workspace stays mounted so its unsaved
  // changes survive closing the row
  const [open, setOpen] = useState({});
  const [seen, setSeen] = useState({});
  const dept = params.get('id') || '';
  const load = () => api(`/nba-work?cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); setSel([]); setOpen({}); setSeen({}); }, [cay, dept]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = useMemo(() => {
    if (!d) return [];
    const q = f.q.trim().toLowerCase();
    return d.criteria.map((c) => ({
      ...c,
      subs: c.subs.filter((s) => (!f.status || s.status === f.status)
        && (!f.who || (f.who === 'me' ? s.owner?._id === d.me : f.who === 'none' ? !s.owner : s.owner?._id === f.who))
        && (!q || `${s.code} ${s.title} ${s.owner?.name || ''}`.toLowerCase().includes(q)))
    })).filter((c) => c.subs.length);
  }, [d, f]);

  if (err) return <><Head cay={cay} /><div className="notice error">{err}</div></>;
  if (!d) return <><Head cay={cay} /><div className="empty">Loading…</div></>;
  if (!d.criteria.length) return <><Head cay={cay} /><div className="notice info">The NBA criteria are not loaded yet. Open <Link to="/criteria">NBA structure</Link> to load them from the master sheet.</div></>;

  const filtering = Boolean(f.status || f.who || f.q);
  const mine = d.criteria.flatMap((c) => c.subs).filter((s) => s.owner?._id === d.me);
  const toggle = (code) => setSel(sel.includes(code) ? sel.filter((x) => x !== code) : [...sel, code]);
  async function assign() {
    try { const r = await api('/nba-work/assign', { method: 'POST', body: { department: d.department, cay: d.cay, codes: sel, owner: to || null } }); setMsg({ t: 'ok', m: r.message }); setSel([]); load(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  }
  // completion: every record marked Available / Not available counts; a sub-criterion with no records counts when submitted
  const done = (st) => st === 'submitted' || st === 'verified';
  const completion = (subs) => {
    let got = 0; let all = 0;
    for (const s of subs) {
      if (s.records?.total) { all += s.records.total; got += s.records.total - s.records.notSet; } else { all += 1; got += done(s.status) ? 1 : 0; }
    }
    return all ? Math.round((got / all) * 100) : 0;
  };
  const allSubs = d.criteria.flatMap((c) => c.subs);
  const pct = completion(allSubs);
  const cur = d.criteria.find((c) => c.code === tab) || d.criteria[0];
  const c = show.find((x) => x.code === cur.code) || { ...cur, subs: [] };
  const n = (st) => cur.subs.filter((s) => s.status === st).length;
  // open from the start: the sub-criteria the faculty member owns (a criterion coordinator's others stay closed)
  const ownOf = new Set(allSubs.filter((s) => s.owner?._id === d.me).map((s) => s.code));
  const isOpen = (code) => open[code] ?? Boolean(d.limited && ownOf.has(code));
  // a row that is or was open keeps its workspace mounted (hidden when closed)
  const keep = (codes) => setSeen((x) => ({ ...x, ...Object.fromEntries(codes.map((k) => [k, true])) }));
  const setOpenOne = (code, v) => { setOpen((o) => ({ ...o, [code]: v })); keep([code]); };
  const setOpenAll = (v) => { keep(c.subs.filter((s) => v || isOpen(s.code)).map((s) => s.code)); setOpen((o) => ({ ...o, ...Object.fromEntries(c.subs.map((s) => [s.code, v])) })); };
  const setView = async (k, v) => {
    setBusy(true);
    try { const r = await api('/nba-work/view', { method: 'PUT', body: { department: d.department, ...d.view, [k]: v } }); setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } finally { setBusy(false); }
  };
  return (
    <>
      <Head cay={d.cay} />
      {d.statementsVerified === false && <div className="notice info"><b>Year statements of {d.cay} not verified.</b> Criterion 1 and the QAR use the vision, mission, PEOs and PSOs of {d.cay}. Check them on <Link to={`/nba/statements?id=${d.department}`}>Year statements</Link>.</div>}
      {d.departments.length > 1 && (
        <label className="field" style={{ maxWidth: 360 }}>Department
          <select value={d.department} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>
            {d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}
          </select>
        </label>
      )}
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {d.limited && <div className="notice info">You see the sub-criteria given to you{d.can.coordinates.length ? ` and every sub-criterion of ${d.can.coordinates.join(', ')} (you are its criterion coordinator)` : ''}.</div>}
      <p className="pills" style={{ margin: 0, gap: 16 }}>
        {(d.canReview || d.can.teams || d.can.deadlines || d.can.coordinates.length > 0) && <Link to={`/nba/teams${dept ? `?id=${dept}` : ''}`}>Criterion teams and deadlines →</Link>}
        <Link to={`/nba/records${dept ? `?id=${dept}` : ''}`}>Document status →</Link>
        {d.canReview && <Link to="/qar">QAR evaluation →</Link>}
      </p>
      <div className="tiles">
        <div className="tile" style={{ flex: '1 1 260px' }}><span>Completion</span><b>{pct}%</b><div className="score-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div></div>
        <div className="tile"><span>Sub-criteria verified</span><b>{allSubs.filter((s) => s.status === 'verified').length}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {allSubs.length}</span></b></div>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: 'submitted' })}><span>Waiting for verification</span><b>{d.counts.submitted}</b></button>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: 'returned' })}><span>Returned for correction</span><b>{d.counts.returned}</b></button>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, status: 'not_started' })}><span>Not started</span><b>{d.counts.not_started}</b></button>
        <button type="button" className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setF({ ...f, who: 'me', status: '' })}><span>Mine</span><b>{mine.length}</b></button>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Completion counts every record marked Available or Not available in "Documents and records"; a sub-criterion without records counts when it is submitted. The marks are given in the QAR evaluation.</p>

      {d.canSetView && (
        <div className="card" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, padding: '10px 16px' }}>
          <b style={{ fontSize: 14 }}>Sections shown in every workspace:</b>
          {[['nba', 'What NBA looks at'], ['data', 'Data'], ['marks', 'Expected marks']].map(([k, l]) => (
            <label key={k} style={{ display: 'flex', flexDirection: 'row', gap: 6, alignItems: 'center', fontWeight: 400, fontSize: 14 }}><input type="checkbox" disabled={busy} checked={Boolean(d.view?.[k])} onChange={(e) => setView(k, e.target.checked)} /> {l}</label>
          ))}
          <span className="muted" style={{ fontSize: 12 }}>(department admin / PC; hidden for everyone when unticked)</span>
        </div>
      )}

      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Status<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option>{Object.entries(d.statusText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="field">Owner<select value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="">Everyone</option><option value="me">Mine</option><option value="none">No owner yet</option>{d.people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>
        <label className="field" style={{ flex: '1 1 220px' }}>Find<input value={f.q} placeholder="code, title or name" onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        {(f.status || f.who || f.q) && <button type="button" className="btn" onClick={() => setF({ status: '', who: '', q: '' })}>Clear</button>}
      </div>

      {d.canReview && sel.length > 0 && (
        <div className="card" style={{ flexDirection: 'row', alignItems: 'end', flexWrap: 'wrap', gap: 10, position: 'sticky', top: 'calc(var(--hdr-h) + 8px)', zIndex: 3 }}>
          <b style={{ alignSelf: 'center' }}>{sel.length} selected</b>
          <label className="field">Give them to<select value={to} onChange={(e) => setTo(e.target.value)}><option value="">— nobody (remove owner) —</option>{d.people.map((p) => <option key={p._id} value={p._id}>{p.name}{p.designation ? `, ${p.designation}` : ''}</option>)}</select></label>
          <button type="button" className="btn primary" onClick={assign}>Assign</button>
          <button type="button" className="btn" onClick={() => setSel([])}>Clear selection</button>
        </div>
      )}

      <div className="qe">
        <div className="q-tabs" role="tablist">
          {d.criteria.map((x) => {
            const m = filtering ? (show.find((y) => y.code === x.code)?.subs.length || 0) : null;
            return (
              <button key={x.code} type="button" role="tab" aria-selected={x.code === cur.code} className={`q-tab${x.code === cur.code ? ' on' : ''}`} onClick={() => setTab(x.code)} title={x.title}>
                Criterion {x.code.slice(1)}<small>{filtering ? `${m} match${m === 1 ? '' : 'es'}` : `${completion(x.subs)}% complete`}</small>
              </button>
            );
          })}
        </div>
      </div>

      <section className="card" style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0, marginTop: -1 }}>
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{cur.code} · {cur.title.replace(/\s*\(\d+\)\s*$/, '')} <span className="muted" style={{ fontWeight: 400, fontSize: 14 }}>({cur.maxMarks} marks)</span></h2>
          <span className="crit-chips">
            <span className="muted">{n('verified')} of {cur.subs.length} verified</span>
            {n('returned') > 0 && <span className="st st-returned">{n('returned')} returned</span>}
            {n('submitted') > 0 && <span className="st st-submitted">{n('submitted')} to verify</span>}
            {cur.subs.some((s) => s.deadline?.overdue) && <span className="st st-returned">{cur.subs.filter((s) => s.deadline?.overdue).length} overdue</span>}
            {cur.team?.coordinator && <span className="muted" title="Criterion coordinator">★ {cur.team.coordinator.name}</span>}
            {cur.team?.deadline && <span className="muted">due {fmtDay(cur.team.deadline)}</span>}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: 420 }}><div className="score-bar" style={{ flex: 1 }}><span style={{ width: `${completion(cur.subs)}%` }} /></div><b>{completion(cur.subs)}% complete</b></div>
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 13 }}>{d.limited && c.subs.some((s) => ownOf.has(s.code)) ? `Your sub-criteria are open below: fill them here.${c.subs.some((s) => !ownOf.has(s.code)) ? ' Open any other to see or update it.' : ''}` : 'Open a sub-criterion to see and update it here.'}</span>
          {c.subs.length > 1 && <span className="pills"><button type="button" className="btn small" onClick={() => setOpenAll(true)}>Open all</button><button type="button" className="btn small" onClick={() => setOpenAll(false)}>Close all</button></span>}
        </div>
        <div className={`ws-acc${d.canReview ? ' sel' : ''}`}>
          <div className="ws-row ws-headrow">
            {d.canReview && <span><input type="checkbox" aria-label={`Select all of ${c.code}`} checked={c.subs.length > 0 && c.subs.every((s) => sel.includes(s.code))} onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...c.subs.map((s) => s.code)])] : sel.filter((x) => !c.subs.some((s) => s.code === x)))} /></span>}
            <span>Sub-criterion</span><span className="num">Max</span><span>Owner</span><span>Deadline</span><span title="Records with a status / all records">Records</span><span>Status</span>
          </div>
          {c.subs.map((s) => {
            const on = isOpen(s.code);
            return (
              <div key={s.code} className={`ws-item${on ? ' open' : ''}`}>
                <div className="ws-row">
                  {d.canReview && <span><input type="checkbox" aria-label={`Select ${s.code}`} checked={sel.includes(s.code)} onChange={() => toggle(s.code)} /></span>}
                  <button type="button" className="ws-toggle" aria-expanded={on} onClick={() => setOpenOne(s.code, !on)}>
                    <span className="ws-caret" aria-hidden="true">{on ? '▾' : '▸'}</span>
                    <span><b>{s.code}</b> {s.title}{s.status === 'returned' && s.remarks && <span style={{ display: 'block', fontSize: 12, color: 'var(--bad)' }}>Remark: {s.remarks}</span>}</span>
                  </button>
                  <span className="num" data-l="Max">{s.maxMarks}</span>
                  <span data-l="Owner">{s.owner ? s.owner.name : <span className="muted">—</span>}</span>
                  <span data-l="Deadline" style={{ whiteSpace: 'nowrap', color: s.deadline?.overdue ? 'var(--bad)' : undefined, fontWeight: s.deadline?.overdue ? 600 : undefined }}>{s.deadline ? fmtDay(s.deadline.date) : <span className="muted">—</span>}{s.deadline?.overdue && <span style={{ display: 'block', fontSize: 12 }}>{-s.deadline.daysLeft} day(s) late</span>}</span>
                  <span data-l="Records" style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{s.records?.total ? <span style={{ color: s.records.notSet ? 'var(--muted)' : 'var(--good)' }} title={`${s.records.available} available, ${s.records.notAvailable} not available, ${s.records.notSet} not set`}>{s.records.total - s.records.notSet}/{s.records.total}{s.records.notAvailable ? <span style={{ color: 'var(--bad)' }}> · {s.records.notAvailable} n/a</span> : null}</span> : <span className="muted">—</span>}</span>
                  <span><span className={`st st-${s.status}`}>{d.statusText[s.status]}</span></span>
                </div>
                {(on || seen[s.code]) && <div className="ws-body" hidden={!on}><WorkspaceView code={s.code} cay={d.cay} dept={dept} embedded onChanged={load} /></div>}
              </div>
            );
          })}
          {!c.subs.length && <p className="empty">{filtering ? 'No sub-criterion of this criterion matches the filter.' : 'Nothing here.'}</p>}
        </div>
      </section>
    </>
  );
}

function Head({ cay }) {
  return (
    <div className="page-head">
      <div>
        <h1>Criterion workspaces</h1>
        <p className="sub">One workspace for each sub-criterion: its documents and records, the written answer for the SAR / QAR, and its evidence.</p>
        <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>{relYears(cay, 4).map((y) => `${y.rel} ${y.label}`).join(' · ')} — change the CAY at the top right.</p>
      </div>
    </div>
  );
}
