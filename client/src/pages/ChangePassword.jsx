// Choose a new password. Shown on its own after signing in with a temporary password.
import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Footer from '../components/Footer.jsx';

export default function ChangePassword({ forced = false }) {
  const { user, setUser, logout } = useAuth();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', again: '' });
  const [msg, setMsg] = useState(null);
  async function submit(e) {
    e.preventDefault();
    if (f.newPassword !== f.again) { setMsg({ t: 'error', m: 'The two new passwords are not the same.' }); return; }
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword: f.currentPassword, newPassword: f.newPassword } });
      setMsg({ t: 'ok', m: 'Password changed.' });
      setF({ currentPassword: '', newPassword: '', again: '' });
      setUser({ ...user, mustChangePassword: false });
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  const form = (
    <form className="card" style={{ maxWidth: 440 }} onSubmit={submit}>
      <h2>{forced ? `Welcome, ${user?.name}. Please choose your own password.` : 'Change password'}</h2>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <label className="field">{forced ? 'Temporary password' : 'Current password'}<input type="password" required autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></label>
      <label className="field">New password (8 or more characters)<input type="password" required minLength={8} autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></label>
      <label className="field">New password again<input type="password" required minLength={8} autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} /></label>
      <div className="pills"><button type="submit" className="btn primary">Save new password</button>{forced && <button type="button" className="btn" onClick={logout}>Sign out</button>}</div>
    </form>
  );
  return forced ? <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}><div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 16 }}>{form}</div><Footer /></div> : form;
}
