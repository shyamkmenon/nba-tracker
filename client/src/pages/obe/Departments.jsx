// Super admin: departments and their admins.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';

function AdminForm({ dept, users, onDone, setMsg }) {
  const [mode, setMode] = useState('existing');
  const [userId, setUserId] = useState('');
  const [nu, setNu] = useState({ name: '', email: '', password: '' });
  const candidates = users.filter((u) => !u.departmentRef || u.departmentRef === dept._id).filter((u) => !u.roles.includes('dept_admin') || u.departmentRef !== dept._id);
  async function submit(e) {
    e.preventDefault();
    try {
      await api(`/obe/departments/${dept._id}/admins`, { method: 'POST', body: mode === 'existing' ? { userId } : nu });
      setMsg({ t: 'ok', m: 'Department admin added.' }); onDone();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  return (
    <form className="card" style={{ background: '#F8F9FB', padding: 16 }} onSubmit={submit}>
      <div className="pills">
        <button type="button" className={`pill ${mode === 'existing' ? 'on' : ''}`} onClick={() => setMode('existing')}>Choose an existing user</button>
        <button type="button" className={`pill ${mode === 'new' ? 'on' : ''}`} onClick={() => setMode('new')}>Create a new account</button>
      </div>
      {mode === 'existing' ? (
        <label className="field">User<select required value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Choose…</option>{candidates.map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email}</option>)}</select></label>
      ) : (
        <div className="grid2">
          <label className="field">Name<input required value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></label>
          <label className="field">Email<input type="email" required value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></label>
          <label className="field">First password (8+ characters)<input type="password" minLength={8} required value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></label>
        </div>
      )}
      <button type="submit" className="btn primary small" style={{ alignSelf: 'flex-start' }}>Add as department admin</button>
    </form>
  );
}

export default function Departments() {
  const { can } = useAuth();
  const isSuper = can('superadmin');
  const [list, setList] = useState([]);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const [nd, setNd] = useState({ code: '', name: '', noOutcomes: false });
  const [adding, setAdding] = useState(null);
  const load = () => {
    api('/obe/departments').then(setList).catch((e) => setMsg({ t: 'error', m: e.message }));
    if (isSuper) api('/users').then(setUsers).catch(() => {});
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e) {
    e.preventDefault();
    try { await api('/obe/departments', { method: 'POST', body: nd }); setMsg({ t: 'ok', m: `${nd.code.toUpperCase()} added.` }); setNd({ code: '', name: '', noOutcomes: false }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function removeAdmin(d, u) {
    if (!window.confirm(`Remove ${u.name} as admin of ${d.code}? Their account stays.`)) return;
    try { await api(`/obe/departments/${d._id}/admins/${u._id}`, { method: 'DELETE' }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function toggleOutcomes(d) {
    const to = !d.noOutcomes;
    if (!window.confirm(to ? `Mark ${d.code} as a department without vision, mission, PEOs and PSOs (e.g. first year / basic sciences)? Its courses will map COs to POs only.` : `Give ${d.code} its own vision, mission, PEOs and PSOs again?`)) return;
    try { await api(`/obe/departments/${d._id}`, { method: 'PATCH', body: { noOutcomes: to } }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function toggle(d) {
    try { await api(`/obe/departments/${d._id}`, { method: 'PATCH', body: { isActive: !d.isActive } }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  return (
    <>
      <div className="page-head"><div><h1>Departments</h1><p className="sub">Each department has its own admin, PSOs, courses and reports. POs, WKs and the calculation rules are shared.</p></div></div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {isSuper && (
        <form className="card" onSubmit={add}>
          <h2>Add a department</h2>
          <div className="grid2">
            <label className="field">Code<input required placeholder="ECE" value={nd.code} onChange={(e) => setNd({ ...nd, code: e.target.value })} /></label>
            <label className="field">Name<input required placeholder="Electronics & Communication Engineering" value={nd.name} onChange={(e) => setNd({ ...nd, name: e.target.value })} /></label>
            <button type="submit" className="btn primary" style={{ alignSelf: 'end' }}>Add</button>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}><input type="checkbox" checked={nd.noOutcomes} onChange={(e) => setNd({ ...nd, noOutcomes: e.target.checked })} />No vision, mission, PEOs or PSOs <span className="muted">(e.g. a first-year / basic sciences department handling maths, physics …: it has an HoD, staff and courses, and its courses map COs to POs only)</span></label>
        </form>
      )}
      {list.map((d) => (
        <section key={d._id} className="card" style={d.isActive ? undefined : { opacity: 0.6 }}>
          <div className="page-head">
            <div><h2>{d.code} · {d.name}</h2><p className="muted" style={{ marginTop: 4 }}>{d.users} user(s){d.isActive ? '' : ' · inactive'}{d.noOutcomes && <> · <span className="chip grey">no vision, mission, PEOs, PSOs</span></>}</p></div>
            <div className="pills">
              <Link className="btn small" to={`/obe/department?id=${d._id}`}>{d.noOutcomes ? 'Department settings' : 'Vision, mission and PSOs'}</Link>
              {isSuper && <button type="button" className="btn small" onClick={() => toggleOutcomes(d)}>{d.noOutcomes ? 'Add vision, mission, PEOs, PSOs' : 'No vision, mission, PEOs, PSOs'}</button>}
              {isSuper && <button type="button" className="btn small" onClick={() => toggle(d)}>{d.isActive ? 'Mark inactive' : 'Mark active'}</button>}
            </div>
          </div>
          <div>
            <b style={{ fontSize: 14 }}>Department admins</b>
            {d.admins.length === 0 && <p className="muted">None yet.</p>}
            <ul style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 14 }}>
              {d.admins.map((u) => (
                <li key={u._id}>{u.name} <span className="muted">{u.email}</span>{isSuper && <button type="button" className="btn link small" onClick={() => removeAdmin(d, u)}>Remove</button>}</li>
              ))}
            </ul>
          </div>
          {isSuper && (adding === d._id
            ? <AdminForm dept={d} users={users} setMsg={setMsg} onDone={() => { setAdding(null); load(); }} />
            : <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(d._id)}>+ Add department admin</button>)}
        </section>
      ))}
    </>
  );
}
