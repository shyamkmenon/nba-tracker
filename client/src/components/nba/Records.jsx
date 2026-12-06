// R3: "Documents and records" of one sub-criterion (the NBA Document Tracker design): for each evaluation criterion,
// the related P file(s) and the records to keep. For each record: upload the file(s) (made with the template), or give
// a link / location, and set the status: Available, or Not available with the reason. The PC decides which of
// upload / template / link each record offers (Records settings).
import { useEffect, useState } from 'react';
import { api, downloadFile, openFile, fmtDate } from '../../api.js';

const enc = encodeURIComponent;

function RecordRow({ r, i, base, q, ro, reload, setMsg, lead }) {
  const [status, setStatus] = useState(r.status);
  const [reason, setReason] = useState(r.reason);
  const [link, setLink] = useState(r.link);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setStatus(r.status); setReason(r.reason); setLink(r.link); }, [r]);
  const sw = r.switches;
  const dirty = status !== r.status || reason !== r.reason || link !== r.link;
  const run = async (fn) => {
    setBusy(true);
    try { const x = await fn(); setMsg({ t: 'ok', m: x.message }); await reload(); } catch (e) { setMsg({ t: 'error', m: e.message }); } finally { setBusy(false); }
  };
  const save = (over = {}) => {
    const body = { status, reason, link, ...over };
    if (body.status === 'not_available' && body.reason.trim().split(/\s+/).filter(Boolean).length < 3) return;   // wait for the reason
    run(() => api(`${base}/${enc(r.key)}`, { method: 'PUT', body: { ...q, ...body } }));
  };
  const uploadFiles = (files) => {
    if (!files?.length) return;
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    Object.entries(q).forEach(([k, v]) => fd.append(k, v));
    run(() => api(`${base}/${enc(r.key)}/files`, { method: 'POST', form: fd }));
  };
  const cls = status === 'available' ? 'rec-ok' : status === 'not_available' ? 'rec-no' : '';
  return (
    <tr>
      {lead && <>
        <td rowSpan={lead.n} className="rec-crit">{lead.row.criterion}</td>
        <td rowSpan={lead.n} className="rec-item">{lead.row.item}</td>
        <td rowSpan={lead.n} className="rec-pfile">{lead.row.p.map((p) => <div key={p.code}><span className="rec-code">{p.code}</span><div className="muted" style={{ fontSize: 12 }}>{p.desc}</div></div>)}</td>
      </>}
      <td className="rec-name"><span className="muted">{i + 1}.</span> {r.name}
        {r.must?.length > 0 && <details className="rec-must"><summary>What it must contain</summary><ul>{r.must.map((m) => <li key={m}>{m}</li>)}<li>Records of the last three years, wherever applicable.</li></ul></details>}
      </td>
      <td>
        <div className="rec-doc">
          {r.files.map((f) => (
            <span key={f._id} className="rec-file">
              <button type="button" className="btn link small" onClick={() => openFile(`/evidence/${f._id}/download`).catch((e) => setMsg({ t: 'error', m: e.message }))} title={`${f.by} · ${fmtDate(f.at)} · ${f.status}`}>✓ {f.filename}</button>
              {!ro && <button type="button" className="btn link small" aria-label={`Remove ${f.filename}`} onClick={() => { if (window.confirm(`Take ${f.filename} off this record?`)) run(() => api(`${base}/${enc(r.key)}/files/${f._id}?${new URLSearchParams(q)}`, { method: 'DELETE' })); }}>✕</button>}
            </span>
          ))}
          {!r.files.length && sw.upload && <span className="muted" style={{ fontSize: 12 }}>No file uploaded</span>}
          <span className="pills" style={{ gap: 6 }}>
            {sw.upload && !ro && <label className="btn small primary" style={{ cursor: 'pointer' }}>⇪ Upload file<input type="file" multiple hidden disabled={busy} onChange={(e) => { uploadFiles(e.target.files); e.target.value = ''; }} /></label>}
            {sw.template && <button type="button" className="btn small" onClick={() => downloadFile(`/nba-records/template/${enc(r.key)}?${new URLSearchParams(q)}`).catch((e) => setMsg({ t: 'error', m: e.message }))} title={sw.customTemplate ? `Department template: ${sw.customTemplate}` : 'Built-in template'}>⇩ Template</button>}
          </span>
          {sw.link && <input type="text" placeholder="Link or location (e.g. Dept office, File 3)" readOnly={ro} value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => { if (link !== r.link) save(); }} aria-label={`Link or location for ${r.name}`} />}
          {!sw.link && r.link && <span style={{ fontSize: 12 }}>{r.link}</span>}
        </div>
      </td>
      <td>
        <select className={`rec-status ${cls}`} disabled={ro || busy} value={status} aria-label={`Status for ${r.name}`} onChange={(e) => { setStatus(e.target.value); if (e.target.value !== 'not_available') save({ status: e.target.value }); }}>
          <option value="">Select status</option><option value="available">Available</option><option value="not_available">Not available</option>
        </select>
        {status === 'not_available' && (
          <div style={{ marginTop: 6 }}>
            <label className="rec-why">Reason not available
              <textarea rows={2} readOnly={ro} value={reason} placeholder="e.g. Minutes not yet signed by HoD; expected by Jan 2027" onChange={(e) => setReason(e.target.value)} />
            </label>
            {!ro && dirty && <button type="button" className="btn small primary" disabled={busy} onClick={() => save()}>Save</button>}
          </div>
        )}
        {r.updatedAt && <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>updated {fmtDate(r.updatedAt)}</div>}
      </td>
    </tr>
  );
}

export default function Records({ code, cay, department }) {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const q = { cay, ...(department ? { department } : {}) };
  const base = `/nba-records/ws/${enc(code)}`;
  const load = () => api(`${base}?${new URLSearchParams(q)}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { setD(null); load(); }, [code, cay, department]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d && window.location.hash === '#records') document.getElementById('records')?.scrollIntoView({ behavior: 'smooth' }); }, [Boolean(d)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : null;
  if (!d.sections.length) return null;
  const ro = !d.can.edit;
  const c = d.counts;
  return (
    <div className="card" id="records">
      <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Documents and records</h2>
        <span className="pills" style={{ gap: 8, fontSize: 13 }}>
          <span className="st st-verified">{c.available} available</span>
          {c.notAvailable > 0 && <span className="st st-returned">{c.notAvailable} not available</span>}
          <span className="st st-not_started">{c.notSet} not set</span>
          <b>{c.pct}% of {c.total}</b>
        </span>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        Keep each record as listed in the NBA P files. Download the template, fill it, and upload it (it also goes to the evidence vault), or give the link / location.
        Then mark it <b>Available</b>, or <b>Not available</b> with the reason. Every record needs a status before the sub-criterion is submitted.
        {ro && (d.locked ? ' This sub-criterion is submitted, so its records are locked.' : ' Only the owner (or the criterion coordinator) changes these.')}
      </p>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {d.sections.map((s) => (
        <div key={s.no} style={{ marginTop: 10 }}>
          {d.sections.length > 1 || s.no !== code ? <h3 style={{ margin: '6px 0' }}>QAR {s.no} {s.title}</h3> : null}
          <div className="table-wrap">
            <table className="rec-table">
              <thead><tr><th style={{ width: '17%' }}>Evaluation criteria</th><th style={{ width: '13%' }}>Item</th><th style={{ width: '12%' }}>Related P file</th><th style={{ width: '22%' }}>Records / documents to keep</th><th style={{ width: '22%' }}>Document / link / location</th><th style={{ width: '14%' }}>Status</th></tr></thead>
              {s.rows.map((row) => (
                <tbody key={row.criterion} className="rec-group">
                  {row.records.map((r, i) => <RecordRow key={r.key} r={r} i={i} base={base} q={q} ro={ro} reload={load} setMsg={setMsg} lead={i === 0 ? { n: row.records.length, row } : null} />)}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
