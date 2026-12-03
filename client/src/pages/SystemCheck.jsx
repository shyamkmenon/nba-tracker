// Go-live checklist: what must be in place before the tracker is used for real, checked from the database and the
// server settings, with what to do for each item.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function SystemCheck() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [mail, setMail] = useState(null);
  const [busy, setBusy] = useState('');
  const post = async (path, key) => {
    setBusy(key); setMail(null);
    try { const r = await api(path, { method: 'POST' }); setMail({ t: r.ok ? 'ok' : 'error', m: r.message }); }
    catch (e) { setMail({ t: 'error', m: e.message }); }
    finally { setBusy(''); }
  };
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
      <div className="card">
        <h2>E-mail and reminders</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Reminders go out every night (REMINDER_CRON in server/.env), both inside the app and by e-mail: before the due date (as set in each task template), on the due date, when overdue, and to the HoD after the escalation days. Mondays bring a weekly summary e-mail.</p>
        <div className="pills">
          <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => post('/sar/test-mail', 'mail')}>{busy === 'mail' ? 'Sending…' : 'Send me a test e-mail'}</button>
          <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => post('/sar/run-reminders', 'rem')}>{busy === 'rem' ? 'Running…' : 'Run the reminders now (super admin)'}</button>
        </div>
        {mail && <div className={`notice ${mail.t}`}>{mail.m}</div>}
      </div>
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
