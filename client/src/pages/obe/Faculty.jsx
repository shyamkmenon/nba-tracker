// Department admin: the department's faculty — add one, add many from a file, edit, reset password, deactivate.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, PasswordList, Msg } from '../../components/obe/DeptPicker.jsx';
import TemplateButton from '../../components/TemplateButton.jsx';

const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other'];
const blank = { name: '', email: '', designation: 'Assistant Professor' };

export default function Faculty() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [pw, setPw] = useState(null);
  const [form, setForm] = useState(blank);
  const [edit, setEdit] = useState(null);       // user id being edited
  const [file, setFile] = useState(null);
  const base = `/obe/departments/${deptId}/faculty`;
  const load = () => deptId && api(base).then(setData).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setData(null); load(); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); if (r.passwords?.length) setPw(r.passwords); load(); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; }
  };
  async function save(e) {
    e.preventDefault();
    const ok = await run(() => (edit ? api(`${base}/${edit}`, { method: 'PATCH', body: form }) : api(base, { method: 'POST', body: form })));
    if (ok) { setForm(blank); setEdit(null); }
  }
  async function importFile(e) {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', file);
    if (await run(() => api(`${base}/import`, { method: 'POST', form: fd }))) { setFile(null); e.target.reset(); }
  }

  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet. Ask the super admin to add you to your department.</div>;
  const list = data?.faculty || [];
  const can = data?.canEdit;
  return (
    <>
      <div className="page-head"><div><h1>Faculty</h1><p className="sub">People of this department. They sign in with their email. Faculty from other departments can still be chosen for a division.</p></div>{picker}</div>
      <Msg msg={msg} />
      <PasswordList list={pw} onClose={() => setPw(null)} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Email (login)</th><th>Designation</th><th>Roles</th><th>Courses</th><th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u._id} style={u.isActive ? undefined : { opacity: 0.55 }}>
                <td><b>{u.name}</b>{u.mustChangePassword && <div className="muted" style={{ fontSize: 12 }}>has not signed in yet</div>}</td>
                <td>{u.email}</td><td>{u.designation}</td>
                <td style={{ fontSize: 13 }}>{u.roles.join(', ')}</td><td>{u.offerings}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {can && <button type="button" className="btn link small" onClick={() => { setEdit(u._id); setForm({ name: u.name, email: u.email, designation: u.designation }); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }}>Edit</button>}
                  {can && <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Make a new temporary password for ${u.name}?`)) run(() => api(`${base}/${u._id}/reset-password`, { method: 'POST' })); }}>Reset password</button>}
                  {can && <button type="button" className="btn link small" onClick={() => run(() => api(`${base}/${u._id}`, { method: 'PATCH', body: { isActive: !u.isActive } }))}>{u.isActive ? 'Deactivate' : 'Activate'}</button>}
                </td>
              </tr>
            ))}
            {data && !list.length && <tr><td colSpan={6} className="empty">No faculty yet. Add them below.</td></tr>}
          </tbody>
        </table>
      </div>
      {can && (
        <form className="card" onSubmit={save}>
          <h2>{edit ? 'Edit faculty member' : 'Add a faculty member'}</h2>
          <div className="grid2">
            <label className="field">Full name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label className="field">Designation<select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>{DESIGNATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
          </div>
          {!edit && <p className="muted">A temporary password is made and shown once. If the email already has an account with no department, that account is added to this department instead.</p>}
          <div className="pills"><button type="submit" className="btn primary">{edit ? 'Save' : 'Add'}</button>{edit && <button type="button" className="btn" onClick={() => { setEdit(null); setForm(blank); }}>Cancel</button>}</div>
        </form>
      )}
      {can && (
        <form className="card" onSubmit={importFile}>
          <h2>Add many from a CSV or Excel file</h2>
          <p className="muted">Columns: <code>name, email, designation</code>. The first row may be headings. Temporary passwords are shown once after the import.</p>
          <div className="pills"><input type="file" accept=".csv,.xlsx" required onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Import</button><TemplateButton name="faculty" /></div>
        </form>
      )}
    </>
  );
}
