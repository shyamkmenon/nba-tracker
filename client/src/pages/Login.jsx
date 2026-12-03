import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email, password); navigate('/'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <section className="side">
        <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.08em', color: '#AFC0DD' }}>DEPARTMENT OF CSE</span>
        <h1>NBA Tracker</h1>
        <p>One place for NBA Tier-I tasks, evidence, OBE attainment and semester QAR reports.</p>
      </section>
      <main>
        <form onSubmit={submit}>
          <div><h2 style={{ fontSize: 24 }}>Sign in</h2><p className="muted">Use your college email.</p></div>
          {error && <div className="notice error" role="alert">{error}</div>}
          <label className="field">Email<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field">Password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button type="submit" className="btn primary" disabled={busy} style={{ height: 48 }}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="muted" style={{ textAlign: 'center' }}>Forgot your password? Ask the NBA coordinator to reset it.</p>
        </form>
      </main>
    </div>
  );
}
