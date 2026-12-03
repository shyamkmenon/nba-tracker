// Department admin: the course catalogue — code, name, category, semester, L-T-P-C, scheme, stream; CSV import.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

const blank = { code: '', name: '', category: '', semesterNo: '1', ltpc: '', scheme: '', newScheme: '', stream: '' };
const SEMS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function Courses() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [cats, setCats] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [streams, setStreams] = useState([]);
  const [filter, setFilter] = useState({ category: '', sem: '', stream: '' });
  const [form, setForm] = useState(blank);
  const [edit, setEdit] = useState(null);
  const [file, setFile] = useState(null);
  const [msg, setMsg] = useState(null);
  const base = `/obe/departments/${deptId}`;

  const load = () => {
    if (!deptId) return;
    const q = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
    api(`${base}/courses${q ? `?${q}` : ''}`).then(setData).catch((e) => setMsg({ t: 'error', m: e.message }));
  };
  useEffect(() => {
    api('/obe/categories').then((c) => setCats(c.filter((x) => x.isActive))).catch(() => {});
    api('/obe/schemes').then(setSchemes).catch(() => {});
  }, []);
  useEffect(() => { if (deptId) api(`${base}/streams`).then((s) => setStreams(s.streams.filter((x) => x.isActive))).catch(() => {}); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [deptId, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); load(); api('/obe/schemes').then(setSchemes).catch(() => {}); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; }
  };
  async function save(e) {
    e.preventDefault();
    const body = { ...form, scheme: form.scheme || null, stream: form.stream || null };
    if (await run(() => (edit ? api(`${base}/courses/${edit}`, { method: 'PATCH', body }) : api(`${base}/courses`, { method: 'POST', body })))) { setForm(blank); setEdit(null); }
  }
  async function importFile(e) {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', file);
    if (await run(() => api(`${base}/courses/import`, { method: 'POST', form: fd }))) e.target.reset();
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  const can = data?.canEdit;
  return (
    <>
      <div className="page-head"><div><h1>Courses</h1><p className="sub">The course catalogue of the department. Each year's course file is made from it on the Course offerings page.</p></div>{picker}</div>
      <Msg msg={msg} />
      {can && (
        <form className="card" onSubmit={save}>
          <h2>{edit ? `Edit ${form.code}` : 'Add a course'}</h2>
          <div className="grid2">
            <label className="field">Course code<input required placeholder="24CSR504" value={form.code} onChange={set('code')} /></label>
            <label className="field">Course name<input required value={form.name} onChange={set('name')} /></label>
            <label className="field">Category<select required value={form.category} onChange={set('category')}><option value="">Choose…</option>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
            <label className="field">Semester<select value={form.semesterNo} onChange={set('semesterNo')}>{SEMS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="field">L-T-P-C<input placeholder="3-1-0-4" value={form.ltpc} onChange={set('ltpc')} /></label>
            <label className="field">Scheme<select value={form.scheme} onChange={set('scheme')}><option value="">—</option>{schemes.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></label>
            <label className="field">…or a new scheme<input placeholder="e.g. 2028 Scheme" value={form.newScheme} onChange={set('newScheme')} /></label>
            <label className="field">Stream<select value={form.stream} onChange={set('stream')}><option value="">—</option>{streams.map((s) => <option key={s._id} value={s._id}>{s.code} – {s.name}</option>)}</select></label>
          </div>
          <div className="pills"><button type="submit" className="btn primary">Save</button>{edit && <button type="button" className="btn" onClick={() => { setEdit(null); setForm(blank); }}>Cancel</button>}</div>
        </form>
      )}
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Category<select value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })}><option value="">All</option>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
        <label className="field">Semester<select value={filter.sem} onChange={(e) => setFilter({ ...filter, sem: e.target.value })}><option value="">All</option>{SEMS.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field">Stream<select value={filter.stream} onChange={(e) => setFilter({ ...filter, stream: e.target.value })}><option value="">All</option>{streams.map((s) => <option key={s._id} value={s._id}>{s.code}</option>)}<option value="none">Not in a stream</option></select></label>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Sem</th><th>Code</th><th>Name</th><th>Category</th><th>Stream</th><th>L-T-P-C</th><th>Scheme</th><th>Offerings</th><th /></tr></thead>
          <tbody>
            {(data?.courses || []).map((c) => (
              <tr key={c._id} style={c.isActive ? undefined : { opacity: 0.5 }}>
                <td>{c.semesterNo}</td><td><b>{c.code}</b></td><td>{c.name}</td><td>{c.category?.name}</td><td>{c.stream?.code || '—'}</td><td>{c.ltpc}</td><td>{c.scheme?.name}</td><td>{c.offerings}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {can && <button type="button" className="btn link small" onClick={() => { setEdit(c._id); setForm({ code: c.code, name: c.name, category: c.category?._id || '', semesterNo: String(c.semesterNo), ltpc: c.ltpc || '', scheme: c.scheme?._id || '', newScheme: '', stream: c.stream?._id || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>}
                  {can && <button type="button" className="btn link small" onClick={() => run(() => api(`${base}/courses/${c._id}`, { method: 'PATCH', body: { isActive: !c.isActive } }))}>{c.isActive ? 'Hide' : 'Show'}</button>}
                  {can && !c.offerings && <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Delete ${c.code}?`)) run(() => api(`${base}/courses/${c._id}`, { method: 'DELETE' })); }}>Delete</button>}
                </td>
              </tr>
            ))}
            {data && !data.courses.length && <tr><td colSpan={9} className="empty">No courses yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {can && (
        <form className="card" onSubmit={importFile}>
          <h2>Add many courses from a CSV or Excel file</h2>
          <p className="muted">Columns: <code>code, name, category_code, semester, ltpc, scheme, stream_code</code> (the last is optional). Category codes: {cats.map((c) => c.code).join(', ')}.{streams.length > 0 && ` Stream codes: ${streams.map((s) => s.code).join(', ')}.`}</p>
          <div className="pills"><input type="file" accept=".csv,.xlsx" required onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Import</button></div>
        </form>
      )}
    </>
  );
}
