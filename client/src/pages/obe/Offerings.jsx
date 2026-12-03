// Department admin: course offerings — one course file per course and year, taught in divisions (A, B, C …),
// each by one faculty member, with one coordinator for the whole course. Copy last year's offerings.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

function nextLetter(rows) {
  const used = rows.map((r) => r.letter.toUpperCase());
  let c = 'A';
  while (used.includes(c)) c = String.fromCharCode(c.charCodeAt(0) + 1);
  return c;
}

function FacultySelect({ value, onChange, people, label, empty }) {
  const own = people.filter((p) => p.own); const other = people.filter((p) => !p.own);
  const opt = (p) => <option key={p._id} value={p._id}>{p.name}{p.designation ? `, ${p.designation}` : ''}{!p.own && p.department ? ` (${p.department})` : ''}</option>;
  return (
    <select aria-label={label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      <optgroup label="This department">{own.map(opt)}</optgroup>
      {other.length > 0 && <optgroup label="Other departments">{other.map(opt)}</optgroup>}
    </select>
  );
}

/** Batch, coordinator and the division rows (shared by "add" and "edit"). */
function DivisionForm({ value, onChange, people }) {
  const rows = value.divisions;
  const setRow = (i, patch) => onChange({ ...value, divisions: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <>
      <div className="grid2">
        <label className="field">Batch<input placeholder="2024-2028" value={value.batch} onChange={(e) => onChange({ ...value, batch: e.target.value })} /></label>
        <label className="field">Course coordinator<FacultySelect label="Course coordinator" value={value.coordinator} people={people} empty="— the faculty of the first division —" onChange={(v) => onChange({ ...value, coordinator: v })} /></label>
      </div>
      <p className="muted" style={{ margin: 0 }}>Divisions and the faculty member who teaches each. A row with nobody chosen is left out when you save.</p>
      <table>
        <thead><tr><th style={{ width: 110 }}>Division</th><th>Faculty member</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td><input aria-label="Division" maxLength={5} style={{ width: 70, height: 36 }} value={r.letter} onChange={(e) => setRow(i, { letter: e.target.value })} /></td>
              <td><FacultySelect label={`Faculty of division ${r.letter}`} value={r.faculty} people={people} empty="— nobody yet —" onChange={(v) => setRow(i, { faculty: v })} /></td>
              <td><button type="button" className="btn small" onClick={() => onChange({ ...value, divisions: rows.filter((_, j) => j !== i) })}>Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...value, divisions: [...rows, { letter: nextLetter(rows), faculty: '' }] })}>Add a division</button>
    </>
  );
}

const fresh = () => ({ course: '', batch: '', coordinator: '', divisions: [{ letter: 'A', faculty: '' }] });

export default function Offerings() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [year, setYear] = useState('');
  const [stream, setStream] = useState('');
  const [streams, setStreams] = useState([]);
  const [courses, setCourses] = useState([]);
  const [people, setPeople] = useState([]);
  const [msg, setMsg] = useState(null);
  const [add, setAdd] = useState(fresh());
  const [edit, setEdit] = useState(null);       // { id, title, batch, coordinator, divisions }
  const [copy, setCopy] = useState({ from: '', withFaculty: true });
  const base = `/obe/departments/${deptId}`;

  const load = () => {
    if (!deptId) return;
    const q = new URLSearchParams(Object.entries({ year, stream }).filter(([, v]) => v)).toString();
    api(`${base}/offerings${q ? `?${q}` : ''}`).then((d) => { setData(d); if (!year && d.year) setYear(d.year); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  };
  useEffect(() => {
    if (!deptId) return;
    setData(null); setEdit(null);
    api(`${base}/streams`).then((s) => setStreams(s.streams.filter((x) => x.isActive))).catch(() => {});
    api(`${base}/courses`).then((c) => setCourses(c.courses.filter((x) => x.isActive))).catch(() => {});
    api(`${base}/faculty-options`).then(setPeople).catch(() => {});
  }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [deptId, year, stream]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => { try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); load(); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; } };
  const body = (v) => ({ batch: v.batch, coordinator: v.coordinator || null, divisions: v.divisions.map((d) => ({ letter: d.letter, faculty: d.faculty || null })) });

  async function saveAdd(e) {
    e.preventDefault();
    if (await run(() => api(`${base}/offerings`, { method: 'POST', body: { course: add.course, year: data.year, ...body(add) } }))) setAdd(fresh());
  }
  async function saveEdit(e) {
    e.preventDefault();
    if (await run(() => api(`${base}/offerings/${edit.id}`, { method: 'PUT', body: body(edit) }))) setEdit(null);
  }
  async function doCopy(e) {
    e.preventDefault();
    await run(() => api(`${base}/offerings/copy`, { method: 'POST', body: { from: copy.from, to: data.year, withFaculty: copy.withFaculty } }));
  }
  function openEdit(o) {
    setEdit({ id: o._id, title: `${o.course?.code} ${o.course?.name}`, batch: o.batch || '', coordinator: o.coordinator?._id || '', divisions: o.divisions.map((d) => ({ letter: d.letter, faculty: d.faculty?._id || '' })) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  if (data && !data.years.length) return <div className="notice info">There are no academic years yet. Add one on the Years and schemes page first.</div>;
  const can = data?.canEdit;
  const yearLabel = data?.years.find((y) => y._id === data.year)?.label || '';
  const visibleCourses = stream ? courses.filter((c) => c.stream?._id === stream) : courses;
  return (
    <>
      <div className="page-head"><div><h1>Course offerings</h1><p className="sub">One course file per course and year. Each division (A, B, C …) has its own faculty member; the coordinator prepares the shared parts and combines the attainment of all divisions.</p></div>{picker}</div>
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Academic year<select value={data?.year || ''} onChange={(e) => { setYear(e.target.value); setEdit(null); }}>{(data?.years || []).map((y) => <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}</select></label>
        {streams.length > 0 && <label className="field">Stream<select value={stream} onChange={(e) => setStream(e.target.value)}><option value="">All</option>{streams.map((s) => <option key={s._id} value={s._id}>{s.code} – {s.name}</option>)}</select></label>}
      </div>
      <Msg msg={msg} />

      {edit && (
        <form className="card" onSubmit={saveEdit}>
          <h2>Divisions and faculty: {edit.title}</h2>
          <DivisionForm value={edit} onChange={setEdit} people={people} />
          <div className="pills"><button type="submit" className="btn primary">Save</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr><th>Sem</th><th>Course</th><th>Stream</th><th>Category</th><th>Coordinator</th><th>Divisions</th><th /></tr></thead>
          <tbody>
            {(data?.offerings || []).map((o) => (
              <tr key={o._id}>
                <td>{o.semesterNo}</td>
                <td><b>{o.course?.code}</b> {o.course?.name}{o.batch && <div className="muted" style={{ fontSize: 12 }}>Batch {o.batch}</div>}</td>
                <td>{o.course?.stream?.code || '—'}</td><td>{o.category?.name}</td>
                <td>{o.coordinator?.name || <span className="chip grey">none</span>}</td>
                <td style={{ fontSize: 13 }}>{o.divisions.map((d) => <div key={d.letter}><b>{d.letter}</b> {d.faculty?.name || <span className="chip grey">nobody</span>}</div>)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {can && <button type="button" className="btn link small" onClick={() => openEdit(o)}>Divisions and faculty</button>}
                  {can && <button type="button" className="btn link small" onClick={() => { if (window.confirm('Delete this offering?')) run(() => api(`${base}/offerings/${o._id}`, { method: 'DELETE' })); }}>Delete</button>}
                </td>
              </tr>
            ))}
            {data && !data.offerings.length && <tr><td colSpan={7} className="empty">No offerings in this year yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {can && !edit && (
        <form className="card" onSubmit={saveAdd}>
          <h2>Add a course offering to {yearLabel}</h2>
          <label className="field" style={{ maxWidth: 560 }}>Course<select required value={add.course} onChange={(e) => setAdd({ ...add, course: e.target.value })}><option value="">— choose —</option>{visibleCourses.map((c) => <option key={c._id} value={c._id}>S{c.semesterNo} · {c.code} {c.name}{c.stream ? ` (${c.stream.code})` : ''}</option>)}</select></label>
          <DivisionForm value={add} onChange={setAdd} people={people} />
          <button type="submit" className="btn primary" style={{ alignSelf: 'flex-start' }}>Add offering</button>
          {!courses.length && <p className="muted">Add courses first on the Courses page.</p>}
        </form>
      )}

      {can && !edit && data?.years.length > 1 && (
        <form className="card" onSubmit={doCopy}>
          <h2>Copy offerings from another year</h2>
          <div className="grid2">
            <label className="field">Copy from<select required value={copy.from} onChange={(e) => setCopy({ ...copy, from: e.target.value })}><option value="">Choose…</option>{data.years.filter((y) => y._id !== data.year).map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}</select></label>
            <label className="field">Faculty<select value={copy.withFaculty ? '1' : '0'} onChange={(e) => setCopy({ ...copy, withFaculty: e.target.value === '1' })}><option value="1">Copy the same faculty and coordinator</option><option value="0">Copy the divisions only</option></select></label>
          </div>
          <button type="submit" className="btn primary" style={{ alignSelf: 'flex-start' }}>Copy into {yearLabel}</button>
        </form>
      )}
    </>
  );
}
