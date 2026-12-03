// Syllabus (coordinator, one for the course) and the proposed and actual course plans (one per division), as PDF.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, openFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const when = (d) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function DocCard({ box, title, note, canUpload, oid, div, onUpload, labels, busy }) {
  const [file, setFile] = useState(null);
  const cur = box.list[0];
  const view = (d) => openFile(`/obe/offerings/${oid}/docs/${d._id}/file`).catch(() => {});
  async function submit(e) {
    e.preventDefault();
    const fd = new FormData();
    fd.append('docType', box.type); if (div) fd.append('div', div); fd.append('file', file);
    if (await onUpload(fd)) { setFile(null); e.target.reset(); }
  }
  return (
    <div className="card">
      <div className="page-head" style={{ alignItems: 'center' }}><h2>{title}</h2><span className={`st st-${box.status}`}>{labels[box.status]}</span></div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{note}</p>
      {box.remarks && box.status === 'returned' && <p className="notice error">Admin's note: {box.remarks}</p>}
      {cur ? (
        <p style={{ margin: 0 }}>Current: <button type="button" className="btn link" onClick={() => view(cur)}><b>{cur.originalName}</b></button>
          <span className="muted" style={{ fontSize: 13 }}> · version {cur.versionNo} · {cur.size} · {cur.uploadedBy}, {when(cur.uploadedAt)}</span></p>
      ) : <p className="muted" style={{ margin: 0 }}>Not uploaded yet.</p>}
      {canUpload && (
        <form className="pills" style={{ alignItems: 'center' }} onSubmit={submit}>
          <input type="file" accept="application/pdf,.pdf" required aria-label={`${title} PDF`} onChange={(e) => setFile(e.target.files[0])} />
          <button type="submit" className="btn primary" disabled={busy}>{cur ? 'Upload a new version' : 'Upload'}</button>
        </form>
      )}
      {box.list.length > 1 && (
        <details>
          <summary className="muted" style={{ fontSize: 13 }}>Previous versions ({box.list.length - 1})</summary>
          <table style={{ marginTop: 6 }}>
            <thead><tr><th>Version</th><th>File</th><th>Size</th><th>Uploaded</th></tr></thead>
            <tbody>{box.list.slice(1).map((d) => <tr key={d._id}><td>{d.versionNo}</td><td><button type="button" className="btn link" onClick={() => view(d)}>{d.originalName}</button></td><td>{d.size}</td><td style={{ fontSize: 13 }}>{d.uploadedBy}, {when(d.uploadedAt)}</td></tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}

export default function Docs() {
  const { data: shell, oid, div } = useCourse();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/docs${div ? `?div=${encodeURIComponent(div)}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const labels = shell.statusLabels;
  const many = d.divisions.length > 1;
  const who = d.divisions.find((x) => x.letter === d.div)?.faculty;
  const onUpload = async (fd) => Boolean(await save(() => api(`/obe/offerings/${oid}/docs`, { method: 'POST', form: fd }), load));
  const nextStep = shell.progress.steps.find((s) => s.page === d.next);
  const view = (doc) => openFile(`/obe/offerings/${oid}/docs/${doc._id}/file`).catch(() => {});
  return (
    <>
      <p className="howto">Upload each document as a PDF (up to {d.maxMb} MB). Uploading again keeps the older file as a previous version. The syllabus is one for the course and is uploaded by the coordinator; each division uploads its own proposed and actual course plans (the actual plan usually at the end of the semester).</p>
      <Messages list={msgs} />
      <DocCard box={d.syllabus} title="Syllabus" note="One for the whole course, from the coordinator." canUpload={d.canEditCourse} oid={oid} div={null} onUpload={onUpload} labels={labels} busy={busy} />
      {d.plans.map((b) => (
        <DocCard key={b.type} box={b} title={`${b.label}${d.div && many ? ` – division ${d.div}` : ''}`} note={`For division ${d.div}${who ? ` (${who})` : ''}.`} canUpload={d.canEditDivision} oid={oid} div={d.div} onUpload={onUpload} labels={labels} busy={busy} />
      ))}
      {many && (
        <div className="card">
          <h2>Course plans of all divisions</h2>
          <table>
            <thead><tr><th>Division</th><th>Faculty</th><th>Proposed plan</th><th>Actual plan</th></tr></thead>
            <tbody>
              {d.all.map((r) => (
                <tr key={r.letter}><td><b>{r.letter}</b></td><td>{r.faculty || '—'}</td>
                  {r.docs.map((x) => <td key={x.type}>{x.current && <button type="button" className="btn link" onClick={() => view(x.current)}>{x.current.originalName}</button>} <span className={`st st-${x.status}`}>{labels[x.status]}</span></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextStep && <div className="savebar"><Link className="btn primary" to={`/course/${oid}/${nextStep.page}`}>Continue to {nextStep.label.charAt(0).toLowerCase() + nextStep.label.slice(1)}</Link><span className="muted" style={{ fontSize: 13 }}>The actual course plan can be uploaded later in the semester.</span></div>}
    </>
  );
}
