import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const ROLES = {
  superadmin: 'Super admin', dept_admin: 'Department admin (OBE)', principal: 'Principal', iqac: 'IQAC coordinator', hod: 'HoD', coordinator: 'NBA / Programme coordinator',
  criterion_owner: 'Criterion owner', obe_coordinator: 'OBE coordinator', faculty: 'Faculty', lab_incharge: 'Lab in-charge', auditor: 'External auditor / evaluator', viewer: 'Viewer (read only)'
};
const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other'];
const blank = { name: '', email: '', password: '', roles: ['faculty'], duties: '', designation: 'Assistant Professor', hasPhD: false, departmentRef: '' };

export default function Users() {
  const { user: me, can } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [depts, setDepts] = useState([]);
  const load = () => api('/users').then(setUsers).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); api('/obe/departments').then(setDepts).catch(() => {}); }, []);
  const deptCode = (id) => depts.find((d) => d._id === id)?.code || '';

  const toggleRole = (r) => setForm({ ...form, roles: form.roles.includes(r) ? form.roles.filter((x) => x !== r) : [...form.roles, r] });

  async function save(e) {
    e.preventDefault();
    const body = { name: form.name, email: form.email, roles: form.roles, duties: form.duties.split(',').map((s) => s.trim()).filter(Boolean), designation: form.designation, hasPhD: form.hasPhD, departmentRef: form.departmentRef || null };
    try {
      if (form._id) await api(`/users/${form._id}`, { method: 'PATCH', body });
      else await api('/users', { method: 'POST', body: { ...body, password: form.password } });
      setMsg({ t: 'ok', m: 'Saved.' }); setForm(null); load();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function archive(u) {
    if (!window.confirm(`Archive ${u.name}? Their tasks and history stay.`)) return;
    try { await api(`/users/${u._id}`, { method: 'DELETE' }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Users</h1><p className="sub">Roles decide what a person can do. Duties (e.g. "Project coordinator") decide which tasks they get.</p></div>
        <button type="button" className="btn primary" onClick={() => setForm(blank)}>+ Add user</button>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {form && (
        <form className="card" onSubmit={save}>
          <h2>{form._id ? `Edit ${form.name}` : 'New user'}</h2>
          <div className="grid2">
            <label className="field">Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            {!form._id && <label className="field">First password (8+ characters)<input type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>}
            <label className="field">Designation<select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>{DESIGNATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="field">Department<select value={form.departmentRef || ''} onChange={(e) => setForm({ ...form, departmentRef: e.target.value })}><option value="">–</option>{depts.map((d) => <option key={d._id} value={d._id}>{d.code} · {d.name}</option>)}</select></label>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" style={{ height: 20, width: 20 }} checked={form.hasPhD} onChange={(e) => setForm({ ...form, hasPhD: e.target.checked })} />Has Ph.D.</label>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontSize: 14, fontWeight: 500, marginBottom: 8 }}>Roles</legend>
            <div className="pills">
              {Object.entries(ROLES).filter(([r]) => r !== 'superadmin' || can('superadmin')).map(([r, l]) => (
                <label key={r} className={`pill ${form.roles.includes(r) ? 'on' : ''}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.roles.includes(r)} onChange={() => toggleRole(r)} style={{ height: 16, width: 16 }} />{l}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">Duties (comma separated, must match the "Owner role" names in task templates)<input placeholder="e.g. Project coordinator, Placement coordinator" value={form.duties} onChange={(e) => setForm({ ...form, duties: e.target.value })} /></label>
          <div className="pills"><button type="submit" className="btn primary">Save</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}
      <div className="table-wrap">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>Name</th><th>Dept.</th><th>Roles</th><th>Duties</th><th>Designation</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id} style={u.isActive ? undefined : { opacity: 0.55 }}>
                <td><b>{u.name}</b><div className="muted">{u.email}</div></td>
                <td>{deptCode(u.departmentRef) || '–'}</td>
                <td>{u.roles.map((r) => ROLES[r] || r).join(', ')}</td>
                <td>{u.duties.join(', ') || '–'}</td>
                <td>{u.designation}{u.hasPhD ? ', Ph.D.' : ''}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn link small" onClick={() => setForm({ ...blank, ...u, duties: u.duties.join(', '), departmentRef: u.departmentRef || '' })}>Edit</button>
                  {u._id !== me._id && <button type="button" className="btn link small" onClick={() => archive(u)}>Archive</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
