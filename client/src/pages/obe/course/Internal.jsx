// The internal (CIA) marks sheet of a course file: attendance, each assessment converted to its internal mark
// (rubric assessments by their method; question papers by their "converted to" mark), grace and the total.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const f2 = (v) => (v === null || v === undefined || v === '' ? '–' : String(Math.round(Number(v) * 100) / 100));

export default function Internal() {
  const { oid, div } = useCourse();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState({});
  const [max, setMax] = useState({ attendanceMax: '', graceMax: '' });
  const [file, setFile] = useState(null);
  const { msgs, setMsgs, busy, save } = useSave();
  const q = div ? `?div=${encodeURIComponent(div)}` : '';
  const load = () => api(`/obe/offerings/${oid}/internal${q}`).then((r) => { setD(r); setEdit({}); setMax({ attendanceMax: r.attendanceMax, graceMax: r.graceMax }); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const counted = d.cols.filter((c) => c.outOf);
  const skipped = d.cols.filter((c) => !c.outOf);
  const v = (r, k) => edit[r.student]?.[k] ?? (r[k] ?? '');
  const put = (r, k, x) => setEdit({ ...edit, [r.student]: { attendance: v(r, 'attendance'), grace: v(r, 'grace'), ...edit[r.student], [k]: x } });
  const saveRows = () => save(() => api(`/obe/offerings/${oid}/internal`, { method: 'PUT', body: { div: d.div || '', rows: Object.entries(edit).map(([student, x]) => ({ student, attendance: x.attendance === '' ? null : x.attendance, grace: x.grace === '' ? null : x.grace })) } }), load);
  const saveMax = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/internal`, { method: 'PUT', body: { div: d.div || '', ...max } }), load); };
  const tpl = () => downloadFile(`/obe/offerings/${oid}/internal/template.csv${q}`).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const upload = (e) => { e.preventDefault(); const form = e.target; const fd = new FormData(); fd.append('file', file); fd.append('div', d.div || ''); save(() => api(`/obe/offerings/${oid}/internal/upload`, { method: 'POST', form: fd }), async () => { form.reset(); setFile(null); await load(); }); };
  const csv = () => downloadFile(`/obe/offerings/${oid}/internal.csv${q}`).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const off = d.ciaMarks !== null && Math.abs(d.ciaMarks - d.maxTotal) > 0.001;
  return (
    <>
      <p style={{ margin: 0 }}><Link to={`/course/${oid}/assess${q}`}>← All assessments</Link></p>
      <div className="howto">How the internal mark is made up{d.multi ? ` (division ${d.div})` : ''}:
        <ul style={{ margin: '4px 0 0' }}>
          <li>Attendance, out of {f2(d.attendanceMax)}: entered below.</li>
          {counted.map((c) => <li key={c._id}><b>{c.name}</b>, out of {f2(c.outOf)}: {c.method}.</li>)}
          {d.graceMax > 0 && <li>Grace marks, up to {f2(d.graceMax)}: entered below (not part of the maximum).</li>}
        </ul>
        {skipped.length > 0 && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>Not counted (no "converted to" mark set on the assessment): {skipped.map((c) => c.name).join(', ')}.</div>}
      </div>
      <Messages list={msgs} />
      <div className="pills" style={{ alignItems: 'center' }}>
        <span>Maximum: <b>{f2(d.maxTotal)}</b></span>
        {d.ciaMarks !== null && <span className={`chip ${off ? 'bad' : 'good'}`}>{off ? `The course's CIA is ${f2(d.ciaMarks)}: the parts add up to ${f2(d.maxTotal)}` : `Matches the course's CIA of ${f2(d.ciaMarks)}`}</span>}
        {d.canCourse && (
          <form className="pills" style={{ alignItems: 'center', marginLeft: 'auto' }} onSubmit={saveMax}>
            <label style={{ fontSize: 14 }}>Attendance out of <input type="number" min="0" step="0.5" value={max.attendanceMax} style={{ width: 70, height: 34 }} onChange={(e) => setMax({ ...max, attendanceMax: e.target.value })} /></label>
            <label style={{ fontSize: 14 }}>Grace up to <input type="number" min="0" step="0.5" value={max.graceMax} style={{ width: 70, height: 34 }} onChange={(e) => setMax({ ...max, graceMax: e.target.value })} /></label>
            <button type="submit" className="btn small" disabled={busy}>Save</button>
          </form>
        )}
      </div>
      <div className="card">
        <div className="table-wrap" style={{ border: 0, maxHeight: 640 }}>
          <table className="grid-tbl">
            <thead><tr>
              <th>Register No</th><th>Name</th><th className="c">Attendance<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(d.attendanceMax)}</div></th>
              {counted.map((c) => <th key={c._id} className="c">{c.name}<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(c.outOf)}</div></th>)}
              {d.graceMax > 0 && <th className="c">Grace</th>}<th className="c">Total<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(d.maxTotal)}</div></th>
            </tr></thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.student}>
                  <td>{r.regNo}</td><td>{r.name}</td>
                  <td className="c">{d.canDiv ? <input aria-label={`Attendance of ${r.regNo}`} type="number" min="0" max={d.attendanceMax} step="0.5" value={v(r, 'attendance')} style={{ width: 64, height: 30 }} onChange={(e) => put(r, 'attendance', e.target.value)} /> : f2(r.attendance)}</td>
                  {counted.map((c) => <td key={c._id} className="c">{f2(r.vals[c._id])}</td>)}
                  {d.graceMax > 0 && <td className="c">{d.canDiv ? <input aria-label={`Grace marks of ${r.regNo}`} type="number" min="0" max={d.graceMax} step="0.5" value={v(r, 'grace')} style={{ width: 64, height: 30 }} onChange={(e) => put(r, 'grace', e.target.value)} /> : f2(r.grace)}</td>}
                  <td className="c"><b>{f2(r.total)}</b></td>
                </tr>
              ))}
              {!d.rows.length && <tr><td colSpan={counted.length + 4} className="muted">No students yet: they come in with the marks.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pills">
          {d.canDiv && <button type="button" className="btn primary" disabled={busy || !Object.keys(edit).length} onClick={saveRows}>Save attendance{d.graceMax > 0 ? ' and grace' : ''}</button>}
          <button type="button" className="btn" onClick={csv}>Download as CSV</button>
        </div>
        {d.canDiv && (
          <form className="pills" style={{ alignItems: 'center', borderTop: '1px solid #eef0f4', paddingTop: 10 }} onSubmit={upload}>
            <span className="muted" style={{ fontSize: 13 }}>Attendance{d.graceMax > 0 ? ' and grace marks' : ''} from a spreadsheet:</span>
            <button type="button" className="btn small" onClick={tpl}>⇩ Download template (class list)</button>
            <input type="file" accept=".csv,.xlsx" required aria-label="Attendance file" onChange={(e) => setFile(e.target.files[0])} />
            <button type="submit" className="btn" disabled={busy || !file}>Upload</button>
          </form>
        )}
      </div>
    </>
  );
}
