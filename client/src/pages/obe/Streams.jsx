// Department admin: streams (groups of courses such as the B.Tech core, a minor or honours).
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

const blank = { code: '', name: '', description: '' };

export default function Streams() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState(blank);
  const [edit, setEdit] = useState(null);
  const [pick, setPick] = useState(null);        // stream whose courses are being ticked
  const [courses, setCourses] = useState([]);
  const [ticked, setTicked] = useState(new Set());
  const base = `/obe/departments/${deptId}`;
  const load = () => deptId && api(`${base}/streams`).then(setData).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setData(null); setPick(null); load(); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => { try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); load(); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; } };
  async function save(e) {
    e.preventDefault();
    if (await run(() => (edit ? api(`${base}/streams/${edit}`, { method: 'PATCH', body: form }) : api(`${base}/streams`, { method: 'POST', body: form })))) { setForm(blank); setEdit(null); }
  }
  async function openPick(s) {
    const r = await api(`${base}/courses`);
    const active = r.courses.filter((c) => c.isActive);
    setCourses(active);
    setTicked(new Set(active.filter((c) => c.stream?._id === s._id).map((c) => c._id)));
    setPick(s);
  }
  async function saveCourses() {
    if (await run(() => api(`${base}/streams/${pick._id}/courses`, { method: 'PUT', body: { courseIds: [...ticked] } }))) setPick(null);
  }
  const toggle = (id) => setTicked((t) => { const n = new Set(t); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  const can = data?.canEdit;
  return (
    <>
      <div className="page-head"><div><h1>Streams</h1><p className="sub">A stream groups the courses of one programme or track, for example the B.Tech core, a minor or honours. A course is in one stream.</p></div>{picker}</div>
      <Msg msg={msg} />
      {pick ? (
        <section className="card">
          <h2>Courses in {pick.code} – {pick.name}</h2>
          <p className="muted">Tick the courses of this stream. A course already in another stream moves here if you tick it.</p>
          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th /><th>Sem</th><th>Course</th><th>Category</th><th>Now in</th></tr></thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c._id}>
                    <td><input type="checkbox" aria-label={c.code} checked={ticked.has(c._id)} onChange={() => toggle(c._id)} /></td>
                    <td>{c.semesterNo}</td><td><b>{c.code}</b> {c.name}</td><td>{c.category?.name}</td><td>{c.stream?.code || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pills"><button type="button" className="btn primary" onClick={saveCourses}>Save courses</button><button type="button" className="btn" onClick={() => setPick(null)}>Back</button></div>
        </section>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Code</th><th>Stream</th><th>Courses</th><th>By category</th><th /></tr></thead>
              <tbody>
                {(data?.streams || []).map((s) => (
                  <tr key={s._id} style={s.isActive ? undefined : { opacity: 0.5 }}>
                    <td><b>{s.code}</b></td><td>{s.name}{s.description && <div className="muted" style={{ fontSize: 13 }}>{s.description}</div>}</td>
                    <td>{s.courses}</td><td style={{ fontSize: 13 }}>{s.byCategory}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {can && <button type="button" className="btn link small" onClick={() => openPick(s)}>Courses</button>}
                      {can && <button type="button" className="btn link small" onClick={() => { setEdit(s._id); setForm({ code: s.code, name: s.name, description: s.description || '' }); }}>Edit</button>}
                      {can && <button type="button" className="btn link small" onClick={() => run(() => api(`${base}/streams/${s._id}`, { method: 'PATCH', body: { isActive: !s.isActive } }))}>{s.isActive ? 'Hide' : 'Show'}</button>}
                      {can && !s.courses && <button type="button" className="btn link small" onClick={() => { if (window.confirm('Delete this stream?')) run(() => api(`${base}/streams/${s._id}`, { method: 'DELETE' })); }}>Delete</button>}
                    </td>
                  </tr>
                ))}
                {data && !data.streams.length && <tr><td colSpan={5} className="empty">No streams yet. Add the first one below.</td></tr>}
              </tbody>
            </table>
          </div>
          {data?.noStream > 0 && <p className="muted">{data.noStream} active course(s) are not in any stream yet.</p>}
          {can && (
            <form className="card" onSubmit={save}>
              <h2>{edit ? `Edit ${form.code}` : 'Add a stream'}</h2>
              <div className="grid2">
                <label className="field">Short code<input required maxLength={20} placeholder="CORE" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
                <label className="field">Name<input required placeholder="B.Tech CSE core" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label className="field">Note<input placeholder="optional" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              </div>
              <div className="pills"><button type="submit" className="btn primary">Save stream</button>{edit && <button type="button" className="btn" onClick={() => { setEdit(null); setForm(blank); }}>Cancel</button>}</div>
            </form>
          )}
        </>
      )}
    </>
  );
}
