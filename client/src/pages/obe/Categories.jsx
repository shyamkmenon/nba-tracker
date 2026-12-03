// Super admin: course categories and their tools and weights (admin/categories.php).
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import ToolTreeEditor, { emptyEdits } from '../../components/obe/ToolTreeEditor.jsx';

export default function Categories() {
  const { can } = useAuth();
  const edit = can('superadmin');
  const [cats, setCats] = useState([]);
  const [sel, setSel] = useState(null);
  const [form, setForm] = useState(null);       // { name, description, isActive }
  const [tree, setTree] = useState(null);       // tree shown (the draft after a refused save)
  const [edits, setEdits] = useState(emptyEdits());
  const [msg, setMsg] = useState(null);
  const [copy, setCopy] = useState({ from: '', code: '', name: '' });

  const load = (keepId) => api('/obe/categories').then((l) => {
    setCats(l);
    const c = l.find((x) => x._id === (keepId ?? sel)) || null;
    if (c) open(c);
  }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function open(c) {
    setSel(c._id); setForm({ name: c.name, description: c.description || '', isActive: c.isActive });
    setTree(c.template); setEdits(emptyEdits());
  }

  async function save() {
    try {
      const r = await api(`/obe/categories/${sel}`, { method: 'PUT', body: { ...form, edits } });
      setMsg({ t: 'ok', m: r.message }); load(sel);
    } catch (err) {
      setMsg({ t: 'error', m: err.message, list: err.errors });
      if (err.data?.draft) { setTree(err.data.draft); setEdits(emptyEdits()); }
    }
  }
  async function makeCopy(e) {
    e.preventDefault();
    try { const r = await api('/obe/categories/copy', { method: 'POST', body: copy }); setMsg({ t: 'ok', m: r.message }); setCopy({ from: '', code: '', name: '' }); load(r.category._id); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  const cur = cats.find((c) => c._id === sel);
  return (
    <>
      <div className="page-head"><div><h1>Course categories</h1><p className="sub">Each category's tools and weights decide how CO attainment is calculated. Courses copy them; a course coordinator can adjust within the limits set here.</p></div></div>
      {msg && (
        <div className={`notice ${msg.t}`} role="status">{msg.m}
          {msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Courses</th><th>Status</th><th /></tr></thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c._id} style={sel === c._id ? { background: 'var(--accent-soft)' } : undefined}>
                <td><b>{c.code}</b></td><td>{c.name}</td><td>{c.courses}</td>
                <td>{c.isActive ? <span className="chip good">Active</span> : <span className="chip grey">Inactive</span>}</td>
                <td><button type="button" className="btn link small" onClick={() => { setMsg(null); open(c); }}>{edit ? 'Tools and weights' : 'View'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {cur && form && tree && (
        <section className="card">
          <h2>{cur.code} — tools and weights</h2>
          <div className="grid2">
            <label className="field">Name<input disabled={!edit} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Description<input disabled={!edit} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" style={{ height: 20, width: 20 }} disabled={!edit} checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />Active (can be chosen for new courses)</label>
          </div>
          <p className="muted">Under every group the weights must add up to 1. "Required" is how many of that tool every course must have (for example Theory: 2 assignments). "Can repeat" tools (assignments) share their weight; the split is used when there are 2, 3 or 4 of them.</p>
          <ToolTreeEditor tree={tree} edits={edits} onChange={setEdits} readOnly={!edit} />
          {edit && <div className="pills"><button type="button" className="btn primary" onClick={save}>Save</button><button type="button" className="btn" onClick={() => open(cur)}>Undo changes</button></div>}
        </section>
      )}

      {edit && (
        <form className="card" onSubmit={makeCopy}>
          <h2>New category from a copy</h2>
          <div className="grid2">
            <label className="field">Copy from<select required value={copy.from} onChange={(e) => setCopy({ ...copy, from: e.target.value })}><option value="">Choose…</option>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
            <label className="field">Code<input required placeholder="MINI_PROJECT" value={copy.code} onChange={(e) => setCopy({ ...copy, code: e.target.value })} /></label>
            <label className="field">Name<input required placeholder="Mini project" value={copy.name} onChange={(e) => setCopy({ ...copy, name: e.target.value })} /></label>
            <button type="submit" className="btn" style={{ alignSelf: 'end' }}>Create</button>
          </div>
        </form>
      )}
    </>
  );
}
