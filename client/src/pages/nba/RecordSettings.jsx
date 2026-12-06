// R3: the PC's record settings — for each record, whether faculty may upload a file, download the template, and give
// a link / location; and the department's own Word template in place of the built-in one.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile } from '../../api.js';

const enc = encodeURIComponent;
const SW = [['upload', 'Upload'], ['template', 'Template'], ['link', 'Link / location']];
const triVal = (v) => (v === null || v === undefined ? '' : v ? 'on' : 'off');
const fromTri = (v) => (v === '' ? null : v === 'on');

export default function RecordSettings() {
  const [params, setParams] = useSearchParams();
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [crit, setCrit] = useState('1');
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const q = dept ? `?department=${dept}` : '';
  const load = () => api(`/nba-records/settings${q}`).then((r) => { setD(r); setEdits({}); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [dept]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn) => { setBusy(true); setMsg(null); try { const r = await fn(); setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } finally { setBusy(false); } };
  if (!d) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const can = d.can.manage;
  const val = (key, k, own) => (edits[key]?.[k] !== undefined ? edits[key][k] : own);
  const set = (key, k, v) => setEdits({ ...edits, [key]: { ...(edits[key] || {}), [k]: v } });
  const saveAll = () => act(() => api('/nba-records/settings', { method: 'PUT', body: { department: d.department, items: Object.entries(edits).map(([key, x]) => ({ key, ...x })) } }));
  const upTpl = (key, file) => { if (!file) return; const fd = new FormData(); fd.append('file', file); if (dept) fd.append('department', dept); act(() => api(`/nba-records/settings/template/${enc(key)}`, { method: 'POST', form: fd })); };
  const secs = d.sections.filter((s) => String(s.crit) === crit);
  return (
    <>
      <Head />
      <p style={{ margin: 0 }}><Link to={`/nba/records${dept ? `?id=${dept}` : ''}`}>← Document status</Link></p>
      {d.departments.length > 1 && <label className="field" style={{ maxWidth: 360 }}>Department<select value={d.department} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {!can && <div className="notice info">Only the PC / OBE coordinator (or the HoD, department admin, IQAC) changes these settings.</div>}

      <div className="card">
        <h2>For every record (default)</h2>
        <div className="pills">
          {SW.map(([k, label]) => (
            <label key={k} className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" disabled={!can} checked={val('*', k, d.defaults[k])} onChange={(e) => set('*', k, e.target.checked)} /> {label}
            </label>
          ))}
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>A record set to "Default" below follows these. "On" or "Off" on a record overrides them.</p>
      </div>

      <div className="pills" style={{ gap: 6 }}>
        {[...new Set(d.sections.map((s) => String(s.crit)))].map((c) => <button key={c} type="button" className={`btn small${crit === c ? ' primary' : ''}`} onClick={() => setCrit(c)}>C{c}</button>)}
        {can && Object.keys(edits).length > 0 && <button type="button" className="btn primary" disabled={busy} onClick={saveAll} style={{ marginLeft: 'auto' }}>Save {Object.keys(edits).length} change(s)</button>}
      </div>

      {secs.map((s) => (
        <div key={s.no} className="card">
          <h2>{s.no} {s.title}{s.ws !== s.no && <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}> (shown in workspace {s.ws})</span>}</h2>
          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th>Record</th><th style={{ width: 70 }}>P file</th>{SW.map(([k, l]) => <th key={k} style={{ width: 110 }}>{l}</th>)}<th style={{ width: 280 }}>Template</th></tr></thead>
              <tbody>
                {s.records.map((r) => (
                  <tr key={r.key}>
                    <td>{r.name}</td>
                    <td>{r.p.join(', ')}</td>
                    {SW.map(([k]) => (
                      <td key={k}>
                        <select disabled={!can} value={triVal(val(r.key, k, r.own[k]))} onChange={(e) => set(r.key, k, fromTri(e.target.value))} aria-label={`${k} for ${r.name}`}>
                          <option value="">Default ({val('*', k, d.defaults[k]) ? 'on' : 'off'})</option><option value="on">On</option><option value="off">Off</option>
                        </select>
                      </td>
                    ))}
                    <td style={{ fontSize: 13 }}>
                      <div>{r.switches.customTemplate ? <b>Own: {r.switches.customTemplate}</b> : <span className="muted">{r.builtIn}</span>}</div>
                      <span className="pills" style={{ gap: 4 }}>
                        <button type="button" className="btn link small" onClick={() => downloadFile(`/nba-records/template/${enc(r.key)}${q}`).catch((e) => setMsg({ t: 'error', m: e.message }))}>Download</button>
                        {can && <label className="btn link small" style={{ cursor: 'pointer' }}>Upload own<input type="file" hidden accept=".doc,.docx" onChange={(e) => { upTpl(r.key, e.target.files[0]); e.target.value = ''; }} /></label>}
                        {can && r.switches.customTemplate && <button type="button" className="btn link small" onClick={() => act(() => api(`/nba-records/settings/template/${enc(r.key)}${q}`, { method: 'DELETE' }))}>Use built-in</button>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}

function Head() {
  return <div className="page-head"><div><h1>Record settings</h1><p className="sub">Decide, for each record, whether faculty upload a file, download a template and give a link or location. To change a template, download it, edit it in Word, and upload your version.</p></div></div>;
}
