// The department's students list (HoD / PC): upload from Excel or CSV, add, edit, remove; one tab per batch.
// Core course files take their class lists from it, so the faculty's marks, attendance and result files come filled in.
import { useEffect, useMemo, useState } from 'react';
import { api, downloadFile } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';
import TemplateButton from '../../components/TemplateButton.jsx';
import { Icon } from '../../components/obe/CourseUI.jsx';

const blank = { regNo: '', name: '', rollNo: '', srNo: '', batch: '', division: '', entry: 'regular', email: '', phone: '', status: 'active' };

export default function Students() {
  const { deptId, picker, waiting } = useDepartment();
  const [data, setData] = useState(null);
  const [batch, setBatch] = useState(null);
  const [div, setDiv] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState(null);         // null = closed; { ...student, _id? }
  const [file, setFile] = useState(null);
  const [over, setOver] = useState(false);
  const [up, setUp] = useState({ batch: '', division: '' });
  const [busy, setBusy] = useState(false);
  const base = `/obe/departments/${deptId}/students`;

  const load = (b = batch) => deptId && api(`${base}${b ? `?batch=${encodeURIComponent(b)}` : ''}`).then((d) => { setData(d); setBatch(d.batch); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setData(null); setBatch(null); load(null); }, [deptId]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn, after) => {
    setBusy(true);
    try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); after?.(); await load(); return true; } catch (e) { setMsg({ t: 'error', m: e.message }); return false; } finally { setBusy(false); }
  };

  const list = data?.students || [];
  const divisions = useMemo(() => [...new Set(list.map((s) => s.division || '–'))].sort(), [list]);
  const shown = list.filter((s) => (!div || (s.division || '–') === div) && (!q || `${s.regNo} ${s.name} ${s.rollNo} ${s.srNo}`.toLowerCase().includes(q.toLowerCase())));
  const info = data?.batches?.find((b) => b.batch === batch);
  const can = data?.canEdit;

  async function importFile(e) {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData(); fd.append('file', file); fd.append('batch', up.batch); fd.append('division', up.division);
    await run(() => api(`${base}/import`, { method: 'POST', form: fd }), () => { setFile(null); e.target.reset(); });
  }
  async function save(e) {
    e.preventDefault();
    const { _id, ...body } = form;
    await run(() => (_id ? api(`${base}/${_id}`, { method: 'PATCH', body }) : api(base, { method: 'POST', body })), () => setForm(null));
  }

  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  return (
    <>
      <div className="page-head">
        <div><h1>Students</h1><p className="sub">The students of each batch with their division. Core course files take their class list from here, so the files the faculty download already carry the register numbers and names.</p></div>
        {picker}
      </div>
      <Msg msg={msg} />

      {data && data.batches.length > 0 && (
        <>
          <div className="seg" role="tablist" aria-label="Batch">
            {data.batches.map((b) => (
              <button key={b.batch} type="button" role="tab" aria-selected={b.batch === batch} className={b.batch === batch ? 'on' : ''} onClick={() => { setDiv(''); load(b.batch); }}>
                {b.batch || 'No batch'}{b.semesters && <span style={{ fontWeight: 500, opacity: 0.8 }}>{b.semesters}</span>}<span className="n">{b.n}</span>
              </button>
            ))}
          </div>

          {info && (
            <div className="stiles" style={{ margin: '14px 0' }}>
              <div className="stile s-approved"><span className="ico"><Icon name="users" /></span><div><small>Students</small><b>{info.n}{list.some((s) => s.status === 'left') ? ` (${list.filter((s) => s.status === 'left').length} left)` : ''}</b></div></div>
              <div className="stile s-submitted"><span className="ico"><Icon name="calendar" /></span><div><small>In {data.year}</small><b>{info.semesters || '–'}</b></div></div>
              <div className="stile"><span className="ico"><Icon name="layers" /></span><div><small>Divisions</small><b>{Object.entries(info.divisions).sort().map(([d, n]) => `${d}: ${n}`).join(' · ')}</b></div></div>
              <div className="stile"><span className="ico"><Icon name="arrowLeft" /></span><div><small>Lateral entry</small><b>{list.filter((s) => s.entry === 'lateral').length}</b></div></div>
            </div>
          )}

          <div className="card">
            <div className="pills" style={{ alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="pills" style={{ alignItems: 'center' }}>
                <div className="seg" aria-label="Division">
                  <button type="button" className={!div ? 'on' : ''} onClick={() => setDiv('')}>All<span className="n">{list.length}</span></button>
                  {divisions.map((d) => <button key={d} type="button" className={div === d ? 'on' : ''} onClick={() => setDiv(d)}>Div {d}<span className="n">{list.filter((s) => (s.division || '–') === d).length}</span></button>)}
                </div>
                <input type="search" placeholder="Search name or number" aria-label="Search students" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
              </div>
              <div className="pills">
                <button type="button" className="btn small" onClick={() => downloadFile(`${base}/export.csv?batch=${encodeURIComponent(batch || '')}`).catch((e) => setMsg({ t: 'error', m: e.message }))}><Icon name="sheet" size={15} /> Download this list</button>
                {can && <button type="button" className="btn small primary" onClick={() => setForm({ ...blank, batch: batch || '', division: div && div !== '–' ? div : '' })}>+ Add a student</button>}
              </div>
            </div>
            <div className="table-wrap" style={{ border: 0 }}>
              <table>
                <thead><tr><th className="c">Sl. No</th><th>Roll No</th><th>SR No</th><th>Register No</th><th>Name</th><th className="c">Division</th><th>Entry</th><th>Email</th><th>Phone</th>{can && <th />}</tr></thead>
                <tbody>
                  {shown.map((s, i) => (
                    <tr key={s._id} style={s.status === 'left' ? { opacity: 0.5 } : undefined}>
                      <td className="c muted">{i + 1}</td><td>{s.rollNo}</td><td>{s.srNo}</td><td><b>{s.regNo}</b></td>
                      <td>{s.name}{s.status === 'left' && <span className="tag" style={{ marginLeft: 6 }}>left</span>}</td>
                      <td className="c">{s.division || '–'}</td><td>{s.entry === 'lateral' ? 'Lateral' : 'Regular'}</td>
                      <td style={{ fontSize: 13 }}>{s.email}</td><td style={{ fontSize: 13 }}>{s.phone}</td>
                      {can && (
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button type="button" className="btn link small" onClick={() => setForm({ ...blank, ...s })}>Edit</button>
                          <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Remove ${s.name} from the list?`)) run(() => api(`${base}/${s._id}`, { method: 'DELETE' })); }}>Remove</button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {!shown.length && <tr><td colSpan={can ? 10 : 9} className="empty">No student matches.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {data && !data.batches.length && (
        <div className="notice info">No students yet. {can ? 'Upload the list of a batch below: download the template, fill it from your class register, and upload it.' : 'The HoD or the programme coordinator uploads the students list.'}</div>
      )}

      {form && (
        <form className="card" onSubmit={save}>
          <h2>{form._id ? `Edit ${form.name}` : 'Add a student'}</h2>
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <label className="field">Register No<input required value={form.regNo} onChange={(e) => setForm({ ...form, regNo: e.target.value })} /></label>
            <label className="field">Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Roll No<input value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value })} /></label>
            <label className="field">SR No<input value={form.srNo} onChange={(e) => setForm({ ...form, srNo: e.target.value })} /></label>
            <label className="field">Batch<input required placeholder="2025-2029" value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} /></label>
            <label className="field">Division<input placeholder="A" maxLength={10} value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} /></label>
            <label className="field">Entry<select value={form.entry} onChange={(e) => setForm({ ...form, entry: e.target.value })}><option value="regular">Regular</option><option value="lateral">Lateral</option></select></label>
            <label className="field">Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label className="field">Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
            {form._id && <label className="field">Status<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="active">Studying</option><option value="left">Left (not in new class lists)</option></select></label>}
          </div>
          <div className="pills"><button type="submit" className="btn primary" disabled={busy}>{form._id ? 'Save' : 'Add'}</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      {can && (
        <form className="card" onSubmit={importFile}>
          <h2>Upload a students list (Excel or CSV)</h2>
          <p className="muted" style={{ marginTop: 0 }}>Columns: <code>Sl. No, Roll No, SR No, Register No, Name, Batch, Division, Entry, Email, Phone</code> in any order; only Register No and Name are required. Uploading again updates the students already in the list.</p>
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <label className="field">Batch, if the file has no Batch column
              <input list="batches" placeholder="2025-2029" value={up.batch} onChange={(e) => setUp({ ...up, batch: e.target.value })} />
              <datalist id="batches">{(data?.batches || []).map((b) => <option key={b.batch} value={b.batch} />)}</datalist>
            </label>
            <label className="field">Division, if the file has no Division column<input placeholder="A" maxLength={10} value={up.division} onChange={(e) => setUp({ ...up, division: e.target.value })} /></label>
          </div>
          <label className={`dropzone ${over ? 'over' : ''}`} style={{ marginTop: 10 }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}>
            <span className="ico"><Icon name="upload" size={22} /></span>
            <b>Drop the file here or click to choose</b>
            <small>.xlsx or .csv</small>
            {file && <span className="file"><Icon name="file" size={14} /> {file.name}</span>}
            <input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
          <div className="pills" style={{ marginTop: 12 }}>
            <button type="submit" className="btn primary" disabled={!file || busy}>{busy ? 'Uploading…' : 'Upload'}</button>
            <TemplateButton name="students" label="Template (CSV)" />
          </div>
        </form>
      )}
    </>
  );
}
