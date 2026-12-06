// The semester QAR: cover details, what is ready, the filled Word file (the department's own blank QAR, filled from
// the criterion workspaces and the OBE course files), and the HoD's sign-off that freezes a version.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const blankHeader = { program: '', degree: '', from: '', to: '', preparedBy: [], submissionDate: '' };

export default function Qar() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const term = params.get('term') === 'even' ? 'even' : 'odd';
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [h, setH] = useState(blankHeader);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [show, setShow] = useState('todo');
  const q = `cay=${encodeURIComponent(cay)}&term=${term}${dept ? `&department=${dept}` : ''}`;
  const load = () => api(`/qar?${q}`).then((r) => { setD(r); setH({ ...blankHeader, ...r.header, preparedBy: r.header.preparedBy.length ? r.header.preparedBy : [''] }); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setD(null); load(); }, [cay, term, dept]); // eslint-disable-line react-hooks/exhaustive-deps
  const setP = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p); };

  if (!d) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const frozen = d.status === 'frozen';
  const ro = !d.can.edit || frozen;
  const body = { department: d.department, cay: d.cay, term: d.term };
  const act = async (fn) => { setBusy(true); setMsg(null); try { const r = await fn(); if (r?.message) setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } finally { setBusy(false); } };
  const saveHeader = (e) => { e.preventDefault(); act(() => api('/qar', { method: 'PUT', body: { ...body, header: { ...h, preparedBy: h.preparedBy.filter((x) => x.trim()) } } })); };
  const dl = (extra, name) => act(() => downloadFile(`/qar/download?${q}${extra}`, name));
  const latest = d.versions[d.versions.length - 1];
  const fname = (v) => `QAR_${d.cay}_${d.term === 'odd' ? 'Odd' : 'Even'}${v ? `_v${v}` : '_draft'}.docx`;

  const rows = d.rows;
  const ready = rows.filter((r) => r.words >= 25).length;
  const verified = rows.filter((r) => r.status === 'verified').length;
  const withEv = rows.filter((r) => r.evidence > 0).length;
  const list = rows.filter((r) => (show === 'todo' ? r.words < 25 || r.status !== 'verified' : show === 'outside' ? !r.inTemplate : true));

  return (
    <>
      <Head />
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => setP('id', e.target.value)}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
        <label className="field">Semester
          <select value={term} onChange={(e) => setP('term', e.target.value)}><option value="odd">Odd semester</option><option value="even">Even semester</option></select>
        </label>
        <span className="muted" style={{ fontSize: 14, paddingBottom: 10 }}>AY {d.cay} (the CAY at the top right)</span>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {d.statements && !d.statements.verified && <div className="notice info"><b>Year statements of {d.cay} not verified.</b> The QAR prints the vision, mission, PEOs and PSOs of its own year. Check and verify them on <Link to={`/nba/statements${dept ? `?id=${dept}` : ''}`}>Year statements</Link> before the QAR is signed off.</div>}
      {d.yearMissing && <div className="notice info">The academic year {d.cay} is not set up in the app yet (Institution set-up → Years and schemes), so the OBE tables of this year are empty.</div>}

      <div className="tiles">
        <div className="tile"><span>Status</span><b style={{ fontSize: 20 }}>{frozen ? `Signed off (v${latest?.no})` : 'Draft'}</b><span>{frozen ? `${fmtDate(latest?.at)} · ${latest?.by}` : 'Not signed off yet'}</span></div>
        <div className="tile"><span>Due</span><b style={{ fontSize: 20 }}>{d.semester?.due ? fmtDate(d.semester.due) : '—'}</b><span>{d.semester?.lastWorkingDay ? `Last working day ${fmtDate(d.semester.lastWorkingDay)} + 7 days` : 'Semester dates not set'}</span></div>
        <div className="tile"><span>Answers written (25+ words)</span><b>{ready}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {rows.length}</span></b></div>
        <div className="tile"><span>Sub-criteria verified</span><b>{verified}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {rows.length}</span></b></div>
        <div className="tile"><span>With evidence picked</span><b>{withEv}</b></div>
        <div className="tile"><span>OBE course files with final attainment</span><b>{d.obe.withRun}<span style={{ fontSize: 15, color: 'var(--muted)' }}> / {d.obe.courses}</span></b></div>
      </div>

      <div className="card">
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>The QAR file</h2>
          <div className="pills">
            <button type="button" className="btn" disabled={busy} onClick={() => dl('&draft=1', fname(null))}>{busy ? 'Working…' : 'Download draft (Word)'}</button>
            {frozen && <button type="button" className="btn primary" disabled={busy} onClick={() => dl('', fname(latest.no))}>Download signed-off version</button>}
          </div>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>The department's own blank QAR, filled in: the cover table; the Document/Link/Location column with the evidence picked in each workspace (and a link to it); the OBE tables (1.3.2, 1.5, 3.8.1, and the tables of 1.4.1, 1.4.2, 3.7.1, 3.7.2, 8.1.1, 8.1.2); and each workspace's written answer under its section. The C4–C9 number tables fill in as their data forms are added. Open the file in Word to check and finish it.</p>
        {d.can.freeze && !frozen && (
          <div className="pills" style={{ alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <input style={{ flex: '1 1 260px', height: 38 }} placeholder="Note for this version (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note for this version" />
            <button type="button" className="btn primary" disabled={busy} onClick={() => { if (window.confirm('Sign off this QAR? The file is frozen as a new version and kept in the evidence vault (P.28).')) act(() => api('/qar/freeze', { method: 'POST', body: { ...body, note } })).then(() => setNote('')); }}>Sign off and freeze</button>
          </div>
        )}
        {d.can.freeze && frozen && (
          <div className="pills" style={{ alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <input style={{ flex: '1 1 260px', height: 38 }} placeholder="Why it must change (needed)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Reason to open the QAR again" />
            <button type="button" className="btn danger" disabled={busy} onClick={() => act(() => api('/qar/unfreeze', { method: 'POST', body: { ...body, reason: note } })).then(() => setNote(''))}>Open again for changes</button>
          </div>
        )}
        {!d.can.freeze && <p className="muted" style={{ margin: 0, fontSize: 13 }}>The HoD (or the department admin) signs off the QAR.</p>}
      </div>

      <form className="card" onSubmit={saveHeader}>
        <h2>Cover details</h2>
        <div className="pills">
          <label className="field" style={{ flex: '2 1 300px' }}>Name of the programme<input readOnly={ro} value={h.program} onChange={(e) => setH({ ...h, program: e.target.value })} /></label>
          <label className="field" style={{ flex: '1 1 220px' }}>Title of the degree<input readOnly={ro} value={h.degree} onChange={(e) => setH({ ...h, degree: e.target.value })} /></label>
        </div>
        <div className="pills">
          <label className="field">Semester / AY<input readOnly value={d.semesterAy} /></label>
          <label className="field">Reporting period from<input readOnly={ro} value={h.from} placeholder="e.g. 15 Jul 2026" onChange={(e) => setH({ ...h, from: e.target.value })} /></label>
          <label className="field">to<input readOnly={ro} value={h.to} placeholder="e.g. 20 Nov 2026" onChange={(e) => setH({ ...h, to: e.target.value })} /></label>
          <label className="field">Submission date<input readOnly={ro} value={h.submissionDate} placeholder="e.g. 27 Nov 2026" onChange={(e) => setH({ ...h, submissionDate: e.target.value })} /></label>
        </div>
        <div className="field">Prepared by
          {h.preparedBy.map((n, i) => (
            <div key={i} className="pills" style={{ alignItems: 'center' }}>
              <input readOnly={ro} style={{ flex: '1 1 260px' }} value={n} aria-label={`Prepared by ${i + 1}`} onChange={(e) => setH({ ...h, preparedBy: h.preparedBy.map((x, j) => (j === i ? e.target.value : x)) })} />
              {!ro && h.preparedBy.length > 1 && <button type="button" className="btn small" onClick={() => setH({ ...h, preparedBy: h.preparedBy.filter((_, j) => j !== i) })}>Remove</button>}
            </div>
          ))}
          {!ro && h.preparedBy.length < 8 && <div><button type="button" className="btn small" onClick={() => setH({ ...h, preparedBy: [...h.preparedBy, ''] })}>+ Add a name</button></div>}
        </div>
        {!ro && <div><button type="submit" className="btn primary" disabled={busy}>Save cover details</button></div>}
        {frozen && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Signed off: open it again to change the cover details.</p>}
      </form>

      <div className="card">
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>What goes into the QAR</h2>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Show
            <select value={show} onChange={(e) => setShow(e.target.value)}>
              <option value="todo">Not ready yet</option><option value="all">All sub-criteria</option><option value="outside">Not in the QAR template</option>
            </select>
          </label>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Each workspace's written answer goes under its section. Sub-criteria that the blank QAR has no section for go to "Other sub-criteria" at the end.</p>
        <div className="table-wrap" style={{ border: 0 }}>
          <table>
            <thead><tr><th style={{ width: 70 }}>Code</th><th>Sub-criterion</th><th>Status</th><th className="c">Answer (words)</th><th className="c">Evidence</th><th>In the QAR</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.code}>
                <td><b><Link to={`/nba/${r.code}`}>{r.code}</Link></b></td><td>{r.title}{r.obe && <span className="kind obe" style={{ marginLeft: 6 }}>OBE tables</span>}</td>
                <td><span className={`st st-${r.status}`}>{d.statusText[r.status]}</span></td>
                <td className="c" style={{ color: r.words < 25 ? 'var(--bad)' : 'var(--good)', fontWeight: 700 }}>{r.words}</td>
                <td className="c">{r.evidence || '–'}</td>
                <td style={{ fontSize: 13 }}>{r.inTemplate ? 'Under its section' : 'Other sub-criteria (end)'}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="muted">Nothing to show.</td></tr>}</tbody>
          </table>
        </div>
      </div>

      {(d.versions.length > 0 || d.history.length > 0) && (
        <div className="card">
          <h2>Signed-off versions</h2>
          {!d.versions.length ? <p className="muted" style={{ margin: 0 }}>None yet.</p> : (
            <table><thead><tr><th>Version</th><th>Signed off</th><th>By</th><th>Note</th><th /></tr></thead>
              <tbody>{[...d.versions].reverse().map((v) => <tr key={v.no}><td>v{v.no}</td><td>{fmtDate(v.at)}</td><td>{v.by}</td><td>{v.note || '–'}</td><td><button type="button" className="btn small" onClick={() => dl(`&version=${v.no}`, v.filename)}>Download</button></td></tr>)}</tbody>
            </table>
          )}
          {d.history.length > 0 && <details><summary style={{ cursor: 'pointer' }}>History</summary><ul style={{ fontSize: 14 }}>{d.history.map((x, i) => <li key={i}>{fmtDate(x.at)} · {x.by} {x.action}{x.note ? `: ${x.note}` : ''}</li>)}</ul></details>}
        </div>
      )}
    </>
  );
}

function Head() {
  return (
    <div className="page-head">
      <div><h1>Semester QAR</h1><p className="sub">The Quality Assurance Report of a semester, in the department's own QAR format, filled from the criterion workspaces and the OBE course files. Due one week after the last working day.</p></div>
    </div>
  );
}
