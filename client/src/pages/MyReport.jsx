// My semester report: the faculty member adds the semester's activities with their documents (each one goes to its
// NBA sub-criterion and the evidence vault), or confirms there is nothing to report. Also the NBA profile (Table 5A).
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtDate, openFile } from '../api.js';

const TONE = { open: 'warn', submitted: 'blue', nothing: 'blue', verified: 'good', returned: 'bad' };
const EV_TONE = { pending: 'warn', verified: 'good', rejected: 'bad' };
const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other'];

function Field({ f, value, onChange }) {
  if (f.options) return <select value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">— choose —</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>;
  return <input type={f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'} value={value || ''} onChange={(e) => onChange(e.target.value)} />;
}

function AddActivity({ categories, onAdded, q }) {
  const [cat, setCat] = useState('');
  const [data, setData] = useState({});
  const [files, setFiles] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const c = categories.find((x) => x.key === cat);
  async function add(e) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const fd = new FormData();
    fd.append('category', cat); fd.append('data', JSON.stringify(data)); fd.append('cay', q.cay); fd.append('term', q.term);
    for (const f of files) fd.append('files', f);
    try { const r = await api('/faculty-reports/mine/activities', { method: 'POST', form: fd }); setMsg({ t: 'ok', m: r.message }); setData({}); setFiles([]); e.target.reset(); onAdded(); }
    catch (err) { setMsg({ t: 'error', m: err.message, list: err.errors }); }
    finally { setBusy(false); }
  }
  return (
    <form className="card" onSubmit={add}>
      <h2>Add an activity</h2>
      <label className="field" style={{ maxWidth: 520 }}>What kind of activity?
        <select value={cat} onChange={(e) => { setCat(e.target.value); setData({}); setMsg(null); }}>
          <option value="">— choose —</option>
          {categories.map((x) => <option key={x.key} value={x.key}>{x.label}{x.code ? ` (NBA ${x.code})` : ''}</option>)}
        </select>
      </label>
      {c && <p className="muted" style={{ margin: 0, fontSize: 14 }}>{c.hint}</p>}
      {c && (
        <>
          <div className="pills">
            {c.fields.map((f) => <label key={f.key} className="field" style={{ flex: f.type === 'date' || f.type === 'number' ? '0 1 180px' : f.options ? '0 1 240px' : '1 1 260px' }}>{f.label}{f.required ? ' *' : ''}<Field f={f} value={data[f.key]} onChange={(v) => setData({ ...data, [f.key]: v })} /></label>)}
          </div>
          <label className="field" style={{ maxWidth: 520 }}>Document (certificate, letter, paper …) * — PDF, image or Word, up to 5 files
            <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={(e) => setFiles([...e.target.files])} />
          </label>
          {msg && <div className={`notice ${msg.t}`}>{msg.m}{msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
          <div><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Uploading…' : 'Add this activity'}</button></div>
        </>
      )}
      {!c && msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
    </form>
  );
}

function Profile({ p, onSaved }) {
  const [f, setF] = useState(() => ({ ...p, joiningDate: p.joiningDate ? p.joiningDate.slice(0, 10) : '', designatedOn: p.designatedOn ? p.designatedOn.slice(0, 10) : '', phdOn: p.phdOn ? p.phdOn.slice(0, 10) : '' }));
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save(e) {
    e.preventDefault();
    try {
      const body = { designation: f.designation || undefined, qualification: f.qualification || '', joiningDate: f.joiningDate || null, pan: f.pan || '', apaarId: f.apaarId || '', highestDegree: f.highestDegree || '', university: f.university || '', specialization: f.specialization || '', designationAtJoining: f.designationAtJoining || '', designatedOn: f.designatedOn || null, phdOn: f.phdOn || null, association: f.association || '', contractType: f.contractType || '', firstYearOnly: Boolean(f.firstYearOnly) };
      const r = await api('/faculty-reports/mine/profile', { method: 'PUT', body }); setMsg({ t: 'ok', m: r.message }); onSaved();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  return (
    <details className="card">
      <summary style={{ cursor: 'pointer' }}><b>My NBA profile</b> <span className="muted" style={{ fontSize: 13 }}>(SAR Table 5A; used for faculty counts in Criterion 5){p.updatedAt ? ` · updated ${fmtDate(p.updatedAt)}` : ' · not filled yet'}</span></summary>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
        <div className="pills">
          <label className="field">Present designation<select value={f.designation || ''} onChange={set('designation')}><option value="">—</option>{DESIGNATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="field">Date the present designation was given<input type="date" value={f.designatedOn} onChange={set('designatedOn')} /></label>
          <label className="field">Designation when you joined here<select value={f.designationAtJoining || ''} onChange={set('designationAtJoining')}><option value="">—</option>{DESIGNATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="field">Date of joining this institution<input type="date" value={f.joiningDate} onChange={set('joiningDate')} /></label>
        </div>
        <div className="pills">
          <label className="field">Highest degree<select value={f.highestDegree || ''} onChange={set('highestDegree')}><option value="">—</option>{['Ph.D.', 'M.Tech / M.E.', 'Other PG', 'UG'].map((d) => <option key={d}>{d}</option>)}</select></label>
          {f.highestDegree === 'Ph.D.' && <label className="field">Date the Ph.D. was awarded<input type="date" value={f.phdOn} onChange={set('phdOn')} /></label>}
          <label className="field" style={{ flex: '1 1 220px' }}>University<input value={f.university || ''} onChange={set('university')} /></label>
          <label className="field" style={{ flex: '1 1 220px' }}>Area of specialisation<input value={f.specialization || ''} onChange={set('specialization')} /></label>
        </div>
        <div className="pills">
          <label className="field">PAN<input value={f.pan || ''} maxLength={10} onChange={set('pan')} /></label>
          <label className="field">APAAR faculty ID (if any)<input value={f.apaarId || ''} onChange={set('apaarId')} /></label>
          <label className="field">Nature of association<select value={f.association || ''} onChange={set('association')}><option value="">—</option><option>Regular</option><option>Contractual</option></select></label>
          {f.association === 'Contractual' && <label className="field">Contract<select value={f.contractType || ''} onChange={set('contractType')}><option value="">—</option><option>Full time</option><option>Part time</option></select></label>}
        </div>
        <label style={{ fontSize: 14 }}><input type="checkbox" checked={Boolean(f.firstYearOnly)} onChange={set('firstYearOnly')} /> I teach only first-year courses (100% first-year load)</label>
        {msg && <div className={`notice ${msg.t}`}>{msg.m}</div>}
        <div><button type="submit" className="btn primary">Save my profile</button></div>
      </form>
    </details>
  );
}

export default function MyReport() {
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const q = { cay: params.get('cay') || '', term: params.get('term') || '' };
  const load = () => api(`/faculty-reports/mine?cay=${encodeURIComponent(q.cay)}&term=${q.term}`).then((r) => { setD(r); setNote(r.report.note || ''); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [q.cay, q.term]); // eslint-disable-line react-hooks/exhaustive-deps
  const byCat = useMemo(() => {
    const m = new Map();
    for (const a of d?.activities || []) { if (!m.has(a.category)) m.set(a.category, []); m.get(a.category).push(a); }
    return m;
  }, [d]);
  if (!d) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;

  const R = d.report; const open = R.status === 'open' || R.status === 'returned';
  const cur = { cay: d.cay, term: d.term };
  const pick = (cay, term) => setParams({ cay, term });
  const act = async (body, mode) => {
    setMsg(null);
    try { const r = await api('/faculty-reports/mine/submit', { method: 'POST', body: { ...cur, mode, ...body } }); setMsg({ t: 'ok', m: r.message }); load(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  const remove = async (id) => { if (!window.confirm('Remove this activity and its document?')) return; try { await api(`/faculty-reports/mine/activities/${id}`, { method: 'DELETE' }); load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } };
  const catOf = (k) => d.categories.find((c) => c.key === k) || { label: k };
  const years = [...new Set([d.cay, ...d.past.map((p) => p.cay)])].sort().reverse();

  return (
    <>
      <Head />
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Academic year<select value={d.cay} onChange={(e) => pick(e.target.value, d.term)}>{[...new Set([...years, prevYear(d.cay), nextYear(d.cay)])].sort().reverse().map((y) => <option key={y}>{y}</option>)}</select></label>
        <label className="field">Semester<select value={d.term} onChange={(e) => pick(d.cay, e.target.value)}><option value="odd">Odd semester</option><option value="even">Even semester</option></select></label>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}

      <div className="tiles">
        <div className="tile"><span>Status</span><b style={{ fontSize: 20 }}><span className={`chip ${TONE[R.status]}`} style={{ fontSize: 15 }}>{R.statusText}</span></b>{R.submittedAt && <span>{fmtDate(R.submittedAt)}</span>}</div>
        <div className="tile"><span>Due</span><b style={{ fontSize: 20 }}>{d.semester?.due ? fmtDate(d.semester.due) : '—'}</b><span>{d.semester?.lastWorkingDay ? `Semester ends ${fmtDate(d.semester.lastWorkingDay)}` : 'Semester dates not set yet'}</span></div>
        <div className="tile"><span>Activities added</span><b>{d.activities.length}</b></div>
        <div className="tile"><span>Documents verified</span><b>{d.activities.flatMap((a) => a.evidence).filter((e) => e.status === 'verified').length}</b></div>
      </div>
      {R.status === 'returned' && R.remarks && <div className="notice error"><b>Returned for correction:</b> {R.remarks}</div>}
      {!open && <div className="notice info">{R.status === 'verified' ? 'Your report is verified.' : 'Your report is submitted.'} To add or change something, ask the coordinator to return it.</div>}

      {open && <AddActivity categories={d.categories} onAdded={load} q={cur} />}

      <div className="card">
        <h2>My activities this semester</h2>
        {!d.activities.length ? <p className="muted" style={{ margin: 0 }}>Nothing added yet. Add each activity with its document as it happens; or, at the end of the semester, confirm below that you have nothing to report.</p> : (
          [...byCat.entries()].map(([k, list]) => (
            <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>{catOf(k).label}{catOf(k).code ? <span className="kind form" style={{ marginLeft: 8 }}>NBA {catOf(k).code}</span> : null}</h3>
              {list.map((a) => (
                <div key={a._id} className="ev-row" style={{ alignItems: 'center' }}>
                  <span style={{ flex: 1 }}><b>{a.title}</b>{a.date && <span className="muted"> · {fmtDate(a.date)}</span>}</span>
                  {a.evidence.map((e) => <button key={e._id} type="button" className={`chip ${EV_TONE[e.status]}`} style={{ border: 0, cursor: 'pointer' }} title={e.reviewNote || 'Open the document'} onClick={() => openFile(`/evidence/${e._id}/download`).catch(() => {})}>{e.filename.slice(0, 24)} · {e.status}</button>)}
                  {open && <button type="button" className="btn small" onClick={() => remove(a._id)}>Remove</button>}
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {open && (
        <div className="card">
          <h2>Finish the report</h2>
          {d.activities.length > 0 ? (
            <>
              <label className="field">Note to the coordinator (optional)<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div><button type="button" className="btn primary" onClick={() => act({ note }, 'submit')}>Submit my report ({d.activities.length} activit{d.activities.length === 1 ? 'y' : 'ies'})</button></div>
            </>
          ) : (
            <>
              <label style={{ fontSize: 14 }}><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm that I had no activities to report for the {d.term} semester of {d.cay} (no FDP / STTP, MOOC, publication, membership, project or other item).</label>
              <div><button type="button" className="btn" disabled={!confirm} onClick={() => act({ confirm, note }, 'nothing')}>Confirm: nothing to report</button></div>
            </>
          )}
        </div>
      )}

      <Profile key={d.profile.updatedAt || 'p'} p={d.profile} onSaved={load} />

      {d.past.length > 0 && (
        <div className="card">
          <h2>My earlier reports</h2>
          <div className="pills">{d.past.map((p) => <button key={`${p.cay}${p.term}`} type="button" className="btn small" onClick={() => pick(p.cay, p.term)}>{p.cay} {p.term} · {p.statusText}</button>)}</div>
        </div>
      )}
    </>
  );
}

const prevYear = (y) => { const s = Number(String(y).slice(0, 4)); return Number.isFinite(s) ? `${s - 1}-${String(s % 100).padStart(2, '0')}` : y; };
const nextYear = (y) => { const s = Number(String(y).slice(0, 4)); return Number.isFinite(s) ? `${s + 1}-${String((s + 2) % 100).padStart(2, '0')}` : y; };

function Head() {
  return (
    <div className="page-head">
      <div><h1>My semester report</h1><p className="sub">Your activities of the semester — FDPs and STTPs, MOOCs, publications, memberships, projects, patents, guidance and more — each with its document. They go straight to the NBA criteria. If you had none, confirm it.</p></div>
    </div>
  );
}
