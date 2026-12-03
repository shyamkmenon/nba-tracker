import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, openFile, fmtDate } from '../api.js';
import { useAuth, VERIFIERS } from '../auth.jsx';

const TONE = { pending: 'warn', verified: 'good', rejected: 'bad' };
const TYPES = ['Question paper', 'Minutes / report', 'Certificate', 'Photo', 'Attendance', 'Rubric / marks', 'Document'];

function UploadForm({ task, files, reviewers, onDone, criterion = '', fileNoDefault = '' }) {
  const [title, setTitle] = useState(task?.title || '');
  const [type, setType] = useState('Document');
  const [fileNo, setFileNo] = useState(task?.evidenceFiles?.[0] || fileNoDefault);
  const [codes, setCodes] = useState(task?.criterionCodes?.join(', ') || criterion);
  const [reviewer, setReviewer] = useState('');
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!chosen.length) { setError('Choose at least one file.'); return; }
    const form = new FormData();
    chosen.forEach((f) => form.append('files', f));
    form.append('title', title); form.append('type', type); form.append('criterionCodes', codes);
    if (fileNo) form.append('fileNo', fileNo);
    if (task) form.append('task', task._id);
    if (reviewer) form.append('reviewer', reviewer);
    setBusy(true); setError('');
    try { await api('/evidence', { method: 'POST', form }); setChosen([]); onDone(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Upload evidence{task ? ` for: ${task.title}` : ''}</h2>
      {task && <p className="muted">Due {fmtDate(task.dueDate)} · {task.criterionCodes.join(', ')}</p>}
      {error && <div className="notice error">{error}</div>}
      <label className="field" style={{ border: '2px dashed var(--input)', borderRadius: 12, padding: 24, background: '#F8F9FB', alignItems: 'center', textAlign: 'center' }}>
        <span>Choose files (PDF, Word, Excel, images · up to 20 MB each)</span>
        <input type="file" multiple onChange={(e) => setChosen([...e.target.files])} style={{ height: 'auto', border: 0, background: 'transparent' }} />
      </label>
      {chosen.map((f) => <div key={f.name} className="muted">{f.name} · {Math.round(f.size / 1024)} KB</div>)}
      <label className="field">Title<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="grid2">
        <label className="field">Evidence type<select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="field">File no.<select value={fileNo} onChange={(e) => setFileNo(e.target.value)}><option value="">–</option>{files.map((f) => <option key={f.fileNo} value={f.fileNo}>{f.fileNo} {f.name.slice(0, 40)}</option>)}</select></label>
      </div>
      <label className="field">Counts towards (criterion codes, comma separated)<input value={codes} placeholder="e.g. 3.1A, 3.1B" onChange={(e) => setCodes(e.target.value)} /></label>
      <label className="field">Reviewer (cannot be you)<select value={reviewer} onChange={(e) => setReviewer(e.target.value)}><option value="">Any reviewer</option>{reviewers.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}</select></label>
      <button type="submit" className="btn primary" disabled={busy} style={{ alignSelf: 'flex-start' }}>{busy ? 'Uploading…' : 'Submit for verification'}</button>
    </form>
  );
}

export default function Evidence() {
  const { user, can } = useAuth();
  const [params, setParams] = useSearchParams();
  const taskId = params.get('task');
  const status = params.get('status') || '';
  const criterion = params.get('criterion') || '';
  const [task, setTask] = useState(null);
  const [items, setItems] = useState([]);
  const [files, setFiles] = useState([]);
  const [reviewers, setReviewers] = useState([]);
  const [msg, setMsg] = useState(null);
  const verifier = can(...VERIFIERS);

  const load = () => {
    const q = new URLSearchParams();
    if (taskId) q.set('task', taskId);
    if (status) q.set('status', status);
    if (criterion) q.set('criterion', criterion);
    if (!taskId && !status && !criterion && !verifier) q.set('mine', '1');
    api(`/evidence?${q}`).then(setItems).catch((e) => setMsg({ t: 'error', m: e.message }));
  };
  useEffect(() => {
    load();
    if (taskId) api(`/tasks/${taskId}`).then(setTask).catch((e) => setMsg({ t: 'error', m: e.message })); else setTask(null);
  }, [taskId, status, criterion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api('/evidence-files').then(setFiles).catch(() => {});
    api('/users').then((us) => setReviewers(us.filter((u) => u._id !== user._id && u.roles.some((r) => VERIFIERS.includes(r))))).catch(() => {});
  }, [user._id]);

  async function review(ev, decision) {
    const note = decision === 'rejected' ? window.prompt('Why is it rejected? The uploader will see this.') : '';
    if (decision === 'rejected' && !note) return;
    try { await api(`/evidence/${ev._id}/review`, { method: 'PATCH', body: { decision, note: note || '' } }); setMsg({ t: 'ok', m: `Marked ${decision}.` }); load(); } catch (e) { setMsg({ t: 'error', m: e.message }); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Evidence vault</h1><p className="sub">Only verified evidence counts. Someone other than the uploader must verify it.</p></div>
        <div className="pills">
          {[['', verifier ? 'All' : 'Mine'], ['pending', 'Waiting review'], ['verified', 'Verified'], ['rejected', 'Rejected']].map(([v, l]) => (
            <button key={v} type="button" className={`pill ${status === v && !taskId ? 'on' : ''}`} onClick={() => setParams(v ? { status: v } : {})}>{l}</button>
          ))}
        </div>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <div className="row">
        {(taskId ? task : true) && <div style={{ flex: '3 1 440px' }}><UploadForm key={task?._id || `free-${criterion}`} task={task} criterion={criterion} fileNoDefault={params.get('file') || ''} files={files} reviewers={reviewers} onDone={() => { setMsg({ t: 'ok', m: 'Uploaded. Waiting for verification.' }); load(); }} /></div>}
        <section className="card" style={{ flex: '2 1 360px' }}>
          <h2>{taskId ? 'Files for this task' : criterion ? `Evidence for ${criterion}` : 'Files'}</h2>
          {items.length === 0 && <p className="muted">Nothing here yet.</p>}
          {items.map((ev) => (
            <div key={ev._id} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 12, borderBottom: '1px solid var(--line-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <b style={{ fontSize: 14 }}>{ev.title}</b><span className={`chip ${TONE[ev.status]}`}>{ev.status}</span>
              </div>
              <span className="muted">{ev.criterionCodes.join(', ')} · {ev.fileNo || '–'} · {ev.uploadedBy?.name} · {fmtDate(ev.createdAt)}</span>
              {ev.reviewNote && <span className="muted">Note: {ev.reviewNote}</span>}
              <div className="pills">
                <button type="button" className="btn small" onClick={() => openFile(`/evidence/${ev._id}/download`).catch((e) => setMsg({ t: 'error', m: e.message }))}>Open</button>
                {verifier && ev.status === 'pending' && ev.uploadedBy?._id !== user._id && (
                  <>
                    <button type="button" className="btn small primary" onClick={() => review(ev, 'verified')}>Verify</button>
                    <button type="button" className="btn small" onClick={() => review(ev, 'rejected')}>Reject</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
