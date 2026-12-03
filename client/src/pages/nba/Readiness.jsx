// Visit readiness: every sub-criterion checked (owner, data, marks, answer, evidence, verification), what is still to
// be done, and the SAR as a Word document.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';

const CHECKS = [['owner', 'Owner given'], ['data', 'Data entered'], ['marks', 'Marks given'], ['answer', 'Answer written'], ['evidence', 'Evidence attached'], ['verified', 'Verified']];
const tone = (p) => (p >= 80 ? 'good' : p >= 50 ? 'warn' : 'bad');

export default function Readiness() {
  const { cay } = useCay();
  const [params] = useSearchParams();
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState([]);
  const [only, setOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const q = `cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`;
  useEffect(() => { setD(null); api(`/sar/readiness?${q}`).then(setD).catch((e) => setErr(e.message)); }, [q]);

  async function sar() {
    setBusy(true); setMsg(null);
    try { await downloadFile(`/sar/download?${q}`, `SAR_${cay}_draft.docx`); setMsg({ t: 'ok', m: 'The SAR draft is downloaded. Check it in Word before you share it.' }); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
    finally { setBusy(false); }
  }

  const head = (
    <div className="page-head">
      <div><h1>Visit readiness and SAR</h1><p className="sub">For CAY {cay}: what is done and what is still to do in every sub-criterion, and the Self-Assessment Report built from the workspaces.</p></div>
      <div><button type="button" className="btn primary" disabled={busy || !d} onClick={sar}>{busy ? 'Building the SAR…' : 'Download the SAR (Word)'}</button></div>
    </div>
  );
  if (err) return <>{head}<div className="notice error">{err}</div></>;
  if (!d) return <>{head}<div className="empty">Checking every sub-criterion…</div></>;

  const flip = (code) => setOpen(open.includes(code) ? open.filter((x) => x !== code) : [...open, code]);
  return (
    <>
      {head}
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <div className="tiles">
        <div className="tile"><span>Readiness</span><b>{d.score}%</b><div className="score-bar"><span style={{ width: `${d.score}%` }} /></div><span>of all checks passed</span></div>
        <div className="tile"><span>Expected score</span><b>{d.expected} <small style={{ fontSize: 14 }}>/ {d.max}</small></b><span>{Math.round((d.expected / (d.max || 1)) * 100)}%</span></div>
        {CHECKS.slice(1).map(([k, label]) => <div key={k} className="tile"><span>{label}</span><b>{d.counts[k]}</b><span>of {d.total}</span></div>)}
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Each sub-criterion has six checks: an owner, its data (the form, or the OBE course files), expected marks for every part, an answer of at least 25 words, evidence attached, and verification by the reviewer. Faculty activities reported this year: {d.facultyActivities} (from {d.faculty} faculty).</p>
      <div className="pills" style={{ justifyContent: 'space-between' }}>
        <label style={{ fontSize: 14, display: "inline-flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Show only what still needs work</label>
        <span className="pills"><button type="button" className="btn small" onClick={() => setOpen(d.criteria.map((c) => c.code))}>Open all</button><button type="button" className="btn small" onClick={() => setOpen([])}>Close all</button></span>
      </div>
      {d.criteria.map((c) => {
        const subs = only ? c.subs.filter((s) => s.checks.some((k) => !k.ok)) : c.subs;
        const isOpen = open.includes(c.code);
        return (
          <section key={c.code} className={`card crit-card${isOpen ? ' is-open' : ''}`}>
            <button type="button" className="crit-head" aria-expanded={isOpen} onClick={() => flip(c.code)}>
              <span className="chev" aria-hidden="true">▸</span>
              <h2>{c.code} · {c.title.replace(/\s*\(\d+\)\s*$/, '')}</h2>
              <span className="crit-chips"><span className={`chip ${tone(c.score)}`}>{c.score}% ready</span>{subs.length > 0 && only && <span className="muted">{subs.length} to finish</span>}</span>
              <span style={{ minWidth: 150, display: 'flex', alignItems: 'center', gap: 8 }}><div className="score-bar" style={{ flex: 1 }}><span style={{ width: `${Math.min(100, (c.expected / c.max) * 100)}%` }} /></div><b>{c.expected} / {c.max}</b></span>
            </button>
            {isOpen && (subs.length ? (
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="ws-table">
                  <thead><tr><th style={{ width: 70 }}>Code</th><th>Sub-criterion</th><th>Owner</th>{CHECKS.map(([k, l]) => <th key={k} className="c" style={{ fontSize: 11 }}>{l}</th>)}<th className="num">Expected</th></tr></thead>
                  <tbody>{subs.map((s) => (
                    <tr key={s.code}>
                      <td><b><Link to={`/nba/${s.code}`}>{s.code}</Link></b></td>
                      <td>{s.title}<div style={{ fontSize: 12, color: 'var(--bad)' }}>{s.checks.filter((k) => !k.ok).map((k) => k.text).join(' · ')}</div></td>
                      <td>{s.owner || <span className="muted">—</span>}</td>
                      {CHECKS.map(([k]) => { const ok = s.checks.find((x) => x.key === k)?.ok; return <td key={k} className="c" title={s.checks.find((x) => x.key === k)?.text} style={{ textAlign: 'center', color: ok ? 'var(--good)' : 'var(--bad)', fontWeight: 700 }}>{ok ? '✓' : '✗'}</td>; })}
                      <td className="num">{s.expected} / {s.max}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="muted" style={{ margin: 0 }}>Everything here is done.</p>)}
          </section>
        );
      })}
    </>
  );
}
