// Course types (BSC, PCC, PCC-PBL, ESC, PCL …): one list for the whole college. Each type belongs to a curriculum
// component of SAR Table 1.2.3 (Basic Sciences, Program Core …), so the credits and hours of that table can be added up
// from the courses.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

const blank = { code: '', name: '', component: 'pc', description: '' };

export default function CourseTypes() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState(blank);
  const [edit, setEdit] = useState(null);
  const base = `/obe/departments/${deptId}`;
  const load = () => deptId && api(`${base}/course-types`).then(setData).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => { try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); load(); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; } };
  async function save(e) {
    e.preventDefault();
    if (await run(() => (edit ? api(`${base}/course-types/${edit}`, { method: 'PATCH', body: form }) : api(`${base}/course-types`, { method: 'POST', body: form })))) { setForm(blank); setEdit(null); }
  }
  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  const can = data?.canEdit;
  const compName = Object.fromEntries((data?.components || []).map(([k, v]) => [k, v]));
  return (
    <>
      <div className="page-head"><div><h1>Course types</h1><p className="sub">The kinds of course (BSC, PCC, PCC-PBL, ESC, PCL …). The list is shared by all departments. Each type is counted under one curriculum component in SAR Table 1.2.3.</p></div>{picker}</div>
      <Msg msg={msg} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Course type</th><th>Counted in SAR 1.2.3 as</th><th>Courses</th><th /></tr></thead>
          <tbody>
            {(data?.types || []).map((t) => (
              <tr key={t._id} style={t.isActive ? undefined : { opacity: 0.5 }}>
                <td><b>{t.code}</b></td><td>{t.name}{t.description && <div className="muted" style={{ fontSize: 13 }}>{t.description}</div>}</td>
                <td>{compName[t.component] || t.component}</td><td>{t.courses}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {can && <button type="button" className="btn link small" onClick={() => { setEdit(t._id); setForm({ code: t.code, name: t.name, component: t.component, description: t.description || '' }); }}>Edit</button>}
                  {can && <button type="button" className="btn link small" onClick={() => run(() => api(`${base}/course-types/${t._id}`, { method: 'PATCH', body: { isActive: !t.isActive } }))}>{t.isActive ? 'Hide' : 'Show'}</button>}
                  {can && !t.courses && <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Delete ${t.code}?`)) run(() => api(`${base}/course-types/${t._id}`, { method: 'DELETE' })); }}>Delete</button>}
                </td>
              </tr>
            ))}
            {data && !data.types.length && <tr><td colSpan={5} className="empty">No course types yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {can && (
        <form className="card" onSubmit={save}>
          <h2>{edit ? `Edit ${form.code}` : 'Add a course type'}</h2>
          <div className="grid2">
            <label className="field">Short code<input required maxLength={20} placeholder="PCC-PBL" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
            <label className="field">Name<input required placeholder="Program core with project-based learning" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Counted in SAR 1.2.3 as<select value={form.component} onChange={(e) => setForm({ ...form, component: e.target.value })}>{(data?.components || []).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Note<input placeholder="optional" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          </div>
          <div className="pills"><button type="submit" className="btn primary">Save course type</button>{edit && <button type="button" className="btn" onClick={() => { setEdit(null); setForm(blank); }}>Cancel</button>}</div>
        </form>
      )}
    </>
  );
}
