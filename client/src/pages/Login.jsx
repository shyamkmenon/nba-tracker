import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Footer from '../components/Footer.jsx';

// the college's email domain: people type only the part before it (a full address typed or pasted is used as it is)
const DOMAIN = 'sahrdaya.ac.in';
const fullEmail = (x) => { const v = String(x || '').trim().toLowerCase(); return v.includes('@') ? v : `${v}@${DOMAIN}`; };

const FEATURES = [
  ['M4 5h16v14H4z M8 9h8 M8 13h5', 'Criterion workspaces', 'Every NBA Tier-I sub-criterion with its records, data and SAR answer.'],
  ['M5 19V9 M12 19V5 M19 19v-7', 'OBE attainment', 'Course files, CO–PO mapping and attainment worked out for you.'],
  ['M6 3h9l4 4v14H6z M14 3v5h5 M9 13l2 2 4-4', 'Evidence and reviews', 'One vault for documents, verified by the reviewers, ready for the QAR.']
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(fullEmail(email), password); navigate('/'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <section className="login-side">
        <div className="login-brand">
          <span className="login-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26"><path fill="currentColor" d="M12 3 1 8.5 12 14l9-4.5V16h2V8.5L12 3zm-6 9.7V16c0 1.9 2.7 3.5 6 3.5s6-1.6 6-3.5v-3.3L12 16l-6-3.3z" /></svg>
          </span>
          <span>
            <b>Sahrdaya College of Engineering &amp; Technology</b>
            <small>Autonomous · Department of Computer Science &amp; Engineering</small>
          </span>
        </div>
        <div className="login-hero">
          <h1>NBA Tracker</h1>
          <p>Accreditation work for the department in one place: from course files to the Self Assessment Report.</p>
          <ul className="login-features">
            {FEATURES.map(([d, t, s]) => (
              <li key={t}>
                <span className="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                <span><b>{t}</b><small>{s}</small></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <main className="login-main">
        <form className="login-card" onSubmit={submit}>
          <div>
            <h2>Sign in</h2>
            <p className="muted">Welcome back. Sign in with your college email.</p>
          </div>
          {error && <div className="notice error" role="alert">{error}</div>}
          <label className="field">College email
            <span className="mail">
              <input type="text" required inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="your.name" aria-describedby="mail-domain"
                value={email} onChange={(e) => setEmail(e.target.value.replace(/\s/g, ''))} />
              {!email.includes('@') && <span className="mail-domain" id="mail-domain">@{DOMAIN}</span>}
            </span>
          </label>
          <label className="field">Password
            <span className="pw">
              <input type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="pw-toggle" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            </span>
          </label>
          <button type="submit" className="btn primary login-go" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="muted login-help">Forgot your password? Ask your department's NBA coordinator to reset it.</p>
        </form>
        <Footer className="on-login" />
      </main>
    </div>
  );
}
