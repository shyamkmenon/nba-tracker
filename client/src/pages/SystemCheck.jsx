// Go-live checklist: what must be in place before the tracker is used for real, checked from the database and the
// server settings, with what to do for each item.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function SystemCheck() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = () => { setD(null); api('/sar/system-check').then(setD).catch((e) => setErr(e.message)); };
  useEffect(load, []);
  const head = <div className="page-head"><div><h1>Go-live check</h1><p className="sub">Everything the tracker needs before the department starts using it for real. Items marked "needed" must be done; the others are advised.</p></div><div><button type="button" className="btn" onClick={load}>Check again</button></div></div>;
  if (err) return <>{head}<div className="notice error">{err}</div></>;
  if (!d) return <>{head}<div className="empty">Checking…</div></>;
  const areas = [...new Set(d.checks.map((c) => c.area))];
  return (
    <>
      {head}
      <div className={`notice ${d.ready ? 'ok' : 'error'}`}>{d.ready ? `Ready to go live.${d.should ? ` ${d.should} advised item(s) left.` : ''}` : `${d.must} needed item(s) left before going live${d.should ? `, and ${d.should} advised` : ''}.`}</div>
      {areas.map((a) => (
        <div key={a} className="card">
          <h2>{a}</h2>
          {d.checks.filter((c) => c.area === a).map((c) => (
            <div key={c.text} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <b style={{ width: 20, color: c.manual ? 'var(--muted)' : (c.ok ? 'var(--good)' : 'var(--bad)') }}>{c.manual ? '?' : (c.ok ? '✓' : '✗')}</b>
              <div style={{ flex: 1 }}>
                <div>{c.text} {c.manual ? <span className="kind">check yourself</span> : (!c.ok && <span className={`kind ${c.must ? '' : 'form'}`} style={c.must ? { background: 'var(--bad-bg)', color: 'var(--bad)' } : undefined}>{c.must ? 'needed' : 'advised'}</span>)}</div>
                {(!c.ok || c.manual) && <div className="muted" style={{ fontSize: 13 }}>{c.fix}</div>}
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
