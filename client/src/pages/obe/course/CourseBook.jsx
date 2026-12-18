// The complete course file in one click (PDF or Word), and the appendix: extra documents the faculty add to it.
import { useEffect, useState } from 'react';
import { api, downloadFile } from '../../../api.js';
import { useCourse, Messages } from './CourseShell.jsx';
import { Icon } from '../../../components/obe/CourseUI.jsx';

const CONTENTS = [
  'Facing sheet: course, code, category and type, offering and handling departments, faculty, batch, divisions',
  'Index with page numbers',
  'Vision and mission of the institute and the department, PEOs, POs, PSOs',
  'Course details and course outcomes',
  'Syllabus (the uploaded PDF, as it is)',
  'CO–WK, CO–PO–PSO mapping and justification',
  'Course plan, proposed and actual, of every division (the uploaded PDFs)',
  'Assessment tools, CO cut-offs and weights',
  'Every assessment: questions or rubrics, then for each division the result per question, CO levels and the marks of every student',
  'Internal marks of every division',
  'University result, course exit survey, course attainment, gap analysis and actions',
  'Appendix: the documents added below'
];

export default function CourseBook() {
  const { oid, data: shell } = useCourse();
  const [app, setApp] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [over, setOver] = useState(false);
  const base = `/obe/offerings/${oid}/book`;
  const load = () => api(`${base}/appendix`).then(setApp).catch((e) => setMsgs([{ t: 'error', m: e.message }]));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps

  const code = shell?.offering?.code || 'course';
  async function make(format) {
    setBusy(format); setMsgs([]);
    try { await downloadFile(`${base}?format=${format}`, `Course_file_${code}.${format}`); setMsgs([{ t: 'ok', m: `The course file (${format === 'pdf' ? 'PDF' : 'Word'}) is downloaded.` }]); }
    catch (e) { setMsgs([{ t: 'error', m: e.message }]); }
    finally { setBusy(''); }
  }
  async function add(e) {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData(); fd.append('file', file); fd.append('title', title);
    setBusy('add');
    try { const r = await api(`${base}/appendix`, { method: 'POST', form: fd }); setMsgs([{ t: 'ok', m: r.message }]); setTitle(''); setFile(null); e.target.reset(); await load(); }
    catch (err) { setMsgs([{ t: 'error', m: err.message }]); }
    finally { setBusy(''); }
  }
  async function remove(d) {
    if (!window.confirm(`Remove "${d.title}" from the appendix?`)) return;
    try { const r = await api(`${base}/appendix/${d._id}`, { method: 'DELETE' }); setMsgs([{ t: 'ok', m: r.message }]); await load(); }
    catch (err) { setMsgs([{ t: 'error', m: err.message }]); }
  }

  return (
    <>
      <Messages list={msgs} />
      <div className="hero">
        <div>
          <h2 style={{ margin: 0 }}>The complete course file</h2>
          <p style={{ margin: '6px 0 14px' }}>Everything entered in this course, with the uploaded syllabus and course plans, in the order of the index. Made fresh each time, so it always shows the latest data.</p>
          <div className="pills">
            <button type="button" className="btn primary" disabled={Boolean(busy)} onClick={() => make('pdf')}><Icon name="file" size={16} /> {busy === 'pdf' ? 'Making the PDF…' : 'Download PDF'}</button>
            <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => make('docx')}><Icon name="sheet" size={16} /> {busy === 'docx' ? 'Making the Word file…' : 'Download Word'}</button>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12.5, opacity: 0.85 }}>In Word, the uploaded PDFs appear as pictures of their pages, and Word asks to update the index when the file is opened: choose Yes to fill in the page numbers.</p>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>What is in it</h2>
        <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.7 }}>{CONTENTS.map((t) => <li key={t}>{t}</li>)}</ol>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Common parts appear once; the parts of each division (plans, marks, internal marks, results) follow in division order. Items not done yet are shown as "–" in the index.</p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Appendix</h2>
        <p className="muted" style={{ marginTop: 0 }}>Other documents for the course file: question papers, answer keys, sample answer scripts, lab manual, attendance register, minutes … (PDF). They come at the end, in this order.</p>
        {app && (app.list.length ? (
          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th className="c">No.</th><th>Title</th><th>File</th><th>Added by</th><th /></tr></thead>
              <tbody>{app.list.map((d, i) => (
                <tr key={d._id}>
                  <td className="c">A{i + 1}</td><td><b>{d.title}</b></td>
                  <td><button type="button" className="btn link small" onClick={() => downloadFile(`/obe/offerings/${oid}/docs/${d._id}/file?dl=1`, d.originalName).catch((e) => setMsgs([{ t: 'error', m: e.message }]))}>{d.originalName}</button></td>
                  <td style={{ fontSize: 13 }}>{d.uploadedBy}<div className="muted" style={{ fontSize: 12 }}>{new Date(d.uploadedAt).toLocaleDateString('en-GB')}</div></td>
                  <td>{d.canRemove && <button type="button" className="icon-btn" title="Remove" aria-label={`Remove ${d.title}`} onClick={() => remove(d)}><Icon name="trash" size={16} /></button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">No documents added yet.</p>)}
        {app?.canAdd && (
          <form onSubmit={add} style={{ marginTop: 12 }}>
            <label className="field">Title (shown in the index)<input required maxLength={160} placeholder="e.g. Question paper – CAT-1" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className={`dropzone ${over ? 'over' : ''}`} style={{ marginTop: 10 }}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}>
              <span className="ico"><Icon name="upload" size={22} /></span>
              <b>Drop the PDF here or click to choose</b>
              <small>PDF, up to {app.maxMb} MB</small>
              {file && <span className="file"><Icon name="file" size={14} /> {file.name}</span>}
              <input type="file" accept=".pdf,application/pdf" onChange={(e) => setFile(e.target.files[0] || null)} />
            </label>
            <div className="pills" style={{ marginTop: 12 }}><button type="submit" className="btn primary" disabled={!file || busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add to the appendix'}</button></div>
          </form>
        )}
      </div>
    </>
  );
}
