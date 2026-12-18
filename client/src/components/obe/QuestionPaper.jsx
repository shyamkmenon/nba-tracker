// The question paper (PDF) of one assessment: one for a common paper, one per division for a division-wise assessment.
// The course file places it right after the assessment. Upload, replace (the old one is kept as a record), view, remove.
import { useEffect, useState } from 'react';
import { api, downloadFile } from '../../api.js';
import { Icon, SecHead } from './CourseUI.jsx';

export default function QuestionPaper({ oid, aid, div }) {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);
  const [over, setOver] = useState(null);
  const base = `/obe/offerings/${oid}/assess/${aid}/qp`;
  const load = () => api(base).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [oid, aid]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(slot, file) {
    if (!file) return;
    const fd = new FormData(); fd.append('file', file); if (slot.division) fd.append('div', slot.division);
    setBusy(slot.division || '-'); setMsg(null);
    try { const r = await api(base, { method: 'POST', form: fd }); setMsg({ t: 'ok', m: r.message }); await load(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
    finally { setBusy(null); }
  }
  async function remove(slot) {
    if (!window.confirm('Remove this question paper from the course file?')) return;
    try { const r = await api(`${base}/${slot.current._id}`, { method: 'DELETE' }); setMsg({ t: 'ok', m: r.message }); await load(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  }
  if (!d) return null;
  // division-wise: show the division being viewed first, then the others
  const slots = [...d.list].sort((x, y) => (y.division === div) - (x.division === div));
  return (
    <div className="card" id="question-paper">
      <SecHead icon="file" title="Question paper">{d.mode === 'division' ? 'Each division uploads its own question paper (PDF).' : 'The question paper (PDF), uploaded by the course coordinator.'} It goes into the course file right after this assessment.</SecHead>
      {msg && <p className={`notice ${msg.t === 'ok' ? 'ok' : 'error'}`} role="status">{msg.m}</p>}
      <div className="qp-grid">
        {slots.map((s) => {
          const key = s.division || '-';
          return (
            <div key={key} className={`qp-slot ${s.current ? 'has' : ''}`}>
              {s.division && <div className="qp-div">Division {s.division}</div>}
              {s.current ? (
                <div className="qp-file">
                  <span className="ico"><Icon name="file" size={20} /></span>
                  <div>
                    <button type="button" className="btn link" style={{ padding: 0, fontWeight: 600 }} onClick={() => downloadFile(`/obe/offerings/${oid}/docs/${s.current._id}/file?dl=1`, s.current.originalName).catch((e) => setMsg({ t: 'error', m: e.message }))}>{s.current.originalName}</button>
                    <small>{s.current.uploadedBy}, {new Date(s.current.uploadedAt).toLocaleDateString('en-GB')}{s.current.versionNo > 1 ? ` · version ${s.current.versionNo}` : ''}</small>
                  </div>
                  {s.canUpload && <button type="button" className="icon-btn" title="Remove" aria-label="Remove the question paper" onClick={() => remove(s)}><Icon name="trash" size={16} /></button>}
                </div>
              ) : <p className="muted" style={{ margin: '4px 0 8px' }}>Not uploaded yet.</p>}
              {s.canUpload && (
                <label className={`dropzone small ${over === key ? 'over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver(null)}
                  onDrop={(e) => { e.preventDefault(); setOver(null); send(s, e.dataTransfer.files[0]); }}>
                  <b>{busy === key ? 'Uploading…' : s.current ? 'Drop a new PDF to replace it, or click' : 'Drop the PDF here, or click to choose'}</b>
                  <small>PDF, up to {d.maxMb} MB</small>
                  <input type="file" accept=".pdf,application/pdf" onChange={(e) => { send(s, e.target.files[0]); e.target.value = ''; }} />
                </label>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
