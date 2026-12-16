// Department admin: the course catalogue — code, name, category, course type, semester, L-T-P-R, credits, hours a week,
// CIA / ESE marks, scheme, stream; CSV import.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';
import TemplateButton from '../../components/TemplateButton.jsx';

const NUMS = ['L', 'T', 'P', 'R', 'credits', 'hoursPerWeek', 'ciaMarks', 'eseMarks'];
const blank = { code: '', name: '', category: '', courseType: '', semesterNo: '1', L: '', T: '', P: '', R: '0', credits: '', hoursPerWeek: '', ciaMarks: '', eseMarks: '', scheme: '', newScheme: '', stream: '' };
const show = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
const SEMS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function Courses() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [cats, setCats] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [streams, setStreams] = useState([]);
  const [types, setTypes] = useState([]);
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
  useEffect(() => {
    if (!deptId) return;
    api(`${base}/streams`).then((s) => setStreams(s.streams.filter((x) => x.isActive))).catch(() => {});
    api(`${base}/course-types`).then((t) => setTypes(t.types.filter((x) => x.isActive))).catch(() => {});
  }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [deptId, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); load(); api('/obe/schemes').then(setSchemes).catch(() => {}); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; }
  };
  async function save(e) {
    e.preventDefault();
    const body = { ...form, scheme: form.scheme || null, stream: form.stream || null, courseType: form.courseType || null };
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
            <label className="field">Course type<select value={form.courseType} onChange={set('courseType')}><option value="">—</option>{types.map((t) => <option key={t._id} value={t._id}>{t.code} – {t.name}</option>)}</select></label>
            <div className="field" style={{ gridColumn: 'span 2' }}>L – T – P – R (hours a week)
              <div style={{ display: 'flex', gap: 6 }}>{['L', 'T', 'P', 'R'].map((k) => <input key={k} type="number" min="0" step="any" style={{ flex: '1 1 0', minWidth: 0, width: '100%' }} placeholder={k} aria-label={`${k} hours a week`} value={form[k]} onChange={set(k)} />)}</div>
              <span className="muted" style={{ fontSize: 12 }}>L lecture, T tutorial, P practical, R project / research</span></div>
            <label className="field">Credits<input type="number" min="0" step="any" value={form.credits} onChange={set('credits')} /></label>
            <label className="field">Contact hours a week<input type="number" min="0" step="any" placeholder={`${['L', 'T', 'P', 'R'].reduce((a, k) => a + (Number(form[k]) || 0), 0)} (L+T+P+R)`} value={form.hoursPerWeek} onChange={set('hoursPerWeek')} /></label>
            <label className="field">CIA marks<input type="number" min="0" step="any" placeholder="40" value={form.ciaMarks} onChange={set('ciaMarks')} /></label>
            <label className="field">ESE marks<input type="number" min="0" step="any" placeholder="60" value={form.eseMarks} onChange={set('eseMarks')} /></label>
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
          <thead><tr><th>Sem</th><th>Code</th><th>Name</th><th>Category</th><th>Type</th><th>Stream</th><th>L-T-P-R</th><th>Credits</th><th>Hrs/wk</th><th>CIA / ESE</th><th>Scheme</th><th>Offerings</th><th /></tr></thead>
          <tbody>
            {(data?.courses || []).map((c) => (
              <tr key={c._id} style={c.isActive ? undefined : { opacity: 0.5 }}>
                <td>{c.semesterNo}</td><td><b>{c.code}</b></td><td>{c.name}</td><td>{c.category?.name}</td><td>{c.courseType?.code || '—'}</td><td>{c.stream?.code || '—'}</td><td style={{ whiteSpace: 'nowrap' }}>{c.ltpc}</td><td>{show(c.credits)}</td><td>{show(c.hoursPerWeek)}</td><td>{c.ciaMarks != null || c.eseMarks != null ? `${show(c.ciaMarks)} / ${show(c.eseMarks)}` : ''}</td><td>{c.scheme?.name}</td><td>{c.offerings}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {can && <button type="button" className="btn link small" onClick={() => { setEdit(c._id); setForm({ code: c.code, name: c.name, category: c.category?._id || '', courseType: c.courseType?._id || '', semesterNo: String(c.semesterNo), ...Object.fromEntries(NUMS.map((k) => [k, show(c[k])])), scheme: c.scheme?._id || '', newScheme: '', stream: c.stream?._id || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>}
                  {can && <button type="button" className="btn link small" onClick={() => run(() => api(`${base}/courses/${c._id}`, { method: 'PATCH', body: { isActive: !c.isActive } }))}>{c.isActive ? 'Hide' : 'Show'}</button>}
                  {can && !c.offerings && <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Delete ${c.code}?`)) run(() => api(`${base}/courses/${c._id}`, { method: 'DELETE' })); }}>Delete</button>}
                </td>
              </tr>
            ))}
            {data && !data.courses.length && <tr><td colSpan={13} className="empty">No courses yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {can && (
        <form className="card" onSubmit={importFile}>
          <h2>Add many courses from a CSV or Excel file</h2>
          <p className="muted">Columns (in this order): <code>code, name, category_code, semester, type_code, L, T, P, R, credits, hours_per_week, cia, ese, scheme, stream_code</code>. Leave a cell empty if you do not know it; hours a week is L+T+P+R when empty. Old files with <code>code, name, category_code, semester, ltpc, scheme, stream_code</code> (ltpc like 3-1-0-4) still work. Category codes: {cats.map((c) => c.code).join(', ')}.{types.length > 0 && ` Type codes: ${types.map((t) => t.code).join(', ')}.`}{streams.length > 0 && ` Stream codes: ${streams.map((s) => s.code).join(', ')}.`}</p>
          <div className="pills"><input type="file" accept=".csv,.xlsx" required onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Import</button><TemplateButton name="courses" query={`dept=${deptId}`} /></div>
        </form>
      )}
    </>
  );
}
