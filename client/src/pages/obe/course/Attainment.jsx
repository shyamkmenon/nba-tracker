// Attainment (course/attainment.php): readiness check, calculate (saves a run), tables, final run, runs, report.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile, openFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

function Table({ t }) {
  return (
    <table className="grid-tbl">
      <thead><tr>{t.head.map((h, i) => <th key={i} className="c">{h}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={c.c.replace('ok', 'met').replace('bad', 'notmet')} style={c.c.includes('grp') ? { fontWeight: 700 } : undefined}>{c.t}</td>)}</tr>)}</tbody>
    </table>
  );
}
const when = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Attainment() {
  const { data: shell, oid } = useCourse();
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const scope = params.get('scope') || '';
  const runId = params.get('run') || '';
  const load = () => api(`/obe/offerings/${oid}/attainment?scope=${encodeURIComponent(scope)}${runId ? `&run=${runId}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid, scope, runId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const L = shell.statusLabels; const ro = !d.canEdit;
  const div = d.scope === 'all' ? null : d.scope;
  const setQ = (patch) => { const q = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => (v ? q.set(k, v) : q.delete(k))); setParams(q); };
  const calc = () => save(() => api(`/obe/offerings/${oid}/attainment/calculate`, { method: 'POST', body: { scope: d.scope } }), (r) => { if (S(r.run) === runId) load(); else setQ({ run: String(r.run) }); });
  const final = () => save(() => api(`/obe/offerings/${oid}/attainment/final`, { method: 'POST', body: { scope: d.scope, run: String(d.run._id) } }), load);
  const fname = `Attainment_${`${shell.offering.code}_${shell.offering.year}${div ? `_div${div}` : ''}`.replace(/[^\w.-]+/g, '_')}.doc`;
  const report = (kind) => (kind === 'word'
    ? downloadFile(`/obe/offerings/${oid}/attainment/report?scope=${d.scope}&run=${d.run._id}&format=word`, fname)
    : openFile(`/obe/offerings/${oid}/attainment/report?scope=${d.scope}&run=${d.run._id}&format=pdf`)).catch((e) => setErr(e.message));
  const R = d.run; const T = R?.tables;
  return (
    <>
      {d.multi && (
        <nav className="divbar" aria-label="Attainment of">
          <span className="muted" style={{ fontSize: 13 }}>Attainment of</span>
          {d.divisions.map((x) => <button type="button" key={x.letter} className={d.scope === x.letter ? 'on' : ''} title={L[x.status]} onClick={() => setQ({ scope: x.letter, run: '' })}><b>Division {x.letter}</b><span>{x.faculty || '—'} · {L[x.status]}</span></button>)}
          <button type="button" className={d.scope === 'all' ? 'on' : ''} onClick={() => setQ({ scope: 'all', run: '' })}><b>Combined</b><span>all divisions · coordinator</span></button>
        </nav>
      )}
      {div === null && d.multi ? <p className="howto">The combined attainment treats the students of all divisions as one class, with the course's tools and weights. Each division first calculates and marks its own attainment as final; the coordinator then calculates the combined result here and marks it as final.</p>
        : div !== null ? <div className="howto">Attainment of division {div} only: its own marks, university result and exit survey, with the course's tools and weights.<ol><li>Check the list below for anything missing.</li><li>Press <b>Calculate</b>; each calculation is saved as a run.</li><li>Check the tables, then press <b>Mark as final</b>. The coordinator combines the divisions after that.</li></ol></div>
          : <div className="howto">This uses everything entered in the earlier steps, with the course's <Link to={`/course/${oid}/tools`}>tools and weights</Link>.<ol><li>Check the list below for anything missing.</li><li>Press <b>Calculate</b>. Each calculation is saved as a run, so you can compare.</li><li>Check the tables, then press <b>Mark as final</b>. Then do the gap analysis.</li></ol></div>}
      {div === null && !d.isCoordinator && <p className="notice info">The combined attainment is calculated by the coordinator. You can view it.</p>}
      {div !== null && ro && <p className="notice info">You are viewing division {div}. Only its faculty member and the coordinator can calculate it.</p>}
      <Messages list={msgs} />

      <div className="card">
        <div className="page-head" style={{ alignItems: 'center' }}><h2>Ready to calculate?</h2><span className={`st st-${d.status}`}>{L[d.status]}</span></div>
        {div === null && d.multi && <p className={`notice ${d.waiting.length ? 'error' : 'ok'}`} style={{ margin: 0 }}>{d.waiting.length ? `Divisions not yet final: ${d.waiting.join(', ')}. You can calculate now to look, but the combined result can be final only when every division is.` : '✓ Every division has marked its attainment as final.'}</p>}
        {!d.live ? <p className="notice info">Enter the COs first.</p> : (
          <>
            {d.live.warnings.length ? d.live.warnings.map((w) => <div key={w} className="notice error" style={{ margin: 0 }}>{w}</div>) : <p style={{ color: '#15803d', margin: 0 }}>✓ All inputs are present.</p>}
            {d.live.notes.length > 0 && <p className="muted" style={{ fontSize: 13, margin: 0 }}>{d.live.notes.map((n) => <span key={n}>{n}<br /></span>)}</p>}
            {!ro && <button type="button" className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={calc}>Calculate {div !== null ? `division ${div}'s` : (d.multi ? 'combined' : '')} attainment</button>}
          </>
        )}
      </div>

      {R && (
        <div className="card">
          <div className="page-head" style={{ alignItems: 'center' }}>
            <h2>Run #{R.runNo} <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>{when(R.runAt)} by {R.by}</span> {R.isFinal ? <span className="st st-approved">Final</span> : <span className="st st-in_progress">Not final</span>}</h2>
            <div className="pills">
              {!ro && !R.isFinal && <button type="button" className="btn primary" disabled={busy} onClick={final}>Mark as final</button>}
              <button type="button" className="btn" onClick={() => report('word')}>Download Word</button>
              <button type="button" className="btn" onClick={() => report('pdf')}>Download PDF</button>
            </div>
          </div>
          {R.warnings.length > 0 && <details><summary style={{ fontSize: 13 }}>{R.warnings.length} note(s) from this run</summary><ul style={{ fontSize: 13 }}>{R.warnings.map((w) => <li key={w}>{w}</li>)}</ul></details>}
          <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>CO attainment by assessment tool</h3>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>Each tool's value for a CO is the average level of its questions for that CO. Bold rows combine the rows under them with their weights; a tool without that CO is left out of the average.</p>
          <div className="table-wrap" style={{ border: 0 }}><Table t={T.byTool} /></div>
          <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>CO attainment</h3>
          <div className="table-wrap" style={{ border: 0, maxWidth: 640 }}><Table t={T.co} /></div>
          <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>CO – PO / PSO attainment</h3>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>Cell = CO attainment × mapping value ÷ 3. Target = average mapping value in the column. Attained = average of the column.</p>
          <div className="table-wrap" style={{ border: 0 }}>{T.used.length ? <Table t={T.po} /> : <p className="muted">No CO–PO/PSO mapping yet.</p>}</div>
          {d.comparison && (
            <>
              <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>Divisions compared</h3>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>Each division's own final attainment, beside the combined result of all students.</p>
              <div className="table-wrap" style={{ border: 0, maxWidth: 760 }}><Table t={d.comparison.co} /></div>
              {d.comparison.po && <div className="table-wrap" style={{ border: 0 }}><Table t={d.comparison.po} /></div>}
            </>
          )}
          {R.isFinal && div === null && <p style={{ margin: 0 }}>{R.gaps.length ? <><b>{R.gaps.length} outcome(s) below target:</b> {R.gaps.join(', ')}. </> : 'All targets met. '}<Link className="btn small" to={`/course/${oid}/gaps`}>Go to gap analysis</Link></p>}
        </div>
      )}

      {d.runs.length > 0 && (
        <div className="card">
          <h2>All runs{d.multi ? (div === null ? ', combined' : `, division ${div}`) : ''}</h2>
          <table style={{ maxWidth: 640 }}>
            <thead><tr><th>Run</th><th>When</th><th>By</th><th /></tr></thead>
            <tbody>{d.runs.map((r) => <tr key={r._id}><td>#{r.runNo} {r.isFinal && <span className="st st-approved">Final</span>}</td><td>{when(r.runAt)}</td><td>{r.by}</td>
              <td>{R && String(r._id) === String(R._id) ? <span className="muted" style={{ fontSize: 13 }}>showing</span> : <button type="button" className="btn small" onClick={() => setQ({ run: String(r._id) })}>View</button>}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

const S = (x) => String(x ?? '');
