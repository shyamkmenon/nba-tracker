// R6: action control matrix — which role may do which action in each NBA / QAR section. The super admin may do
// everything. Department roles (HoD, PC, department admin, OBE coordinator …) act only in their own department;
// IQAC, principal, auditor and viewer act in every department. Relations still apply on top (a criterion
// coordinator for their criterion, an auditor on the audit date …).
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const LABEL = {
  principal: 'Principal', iqac: 'IQAC', hod: 'HoD', coordinator: 'PC', obe_coordinator: 'OBE coord.', dept_admin: 'Dept admin',
  criterion_owner: 'Criterion owner', faculty: 'Faculty', lab_incharge: 'Lab in-charge', auditor: 'Auditor', viewer: 'Viewer'
};

export default function Permissions() {
  const [d, setD] = useState(null);
  const [m, setM] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/audits/permissions').then((r) => { setD(r); setM(JSON.parse(JSON.stringify(r.matrix))); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []);
  if (!d || !m) return <><Head />{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  const ro = !d.canEdit;
  const has = (s, a, r) => (m[s]?.[a] || []).includes(r);
  const toggle = (s, a, r) => {
    const list = m[s][a];
    setM({ ...m, [s]: { ...m[s], [a]: list.includes(r) ? list.filter((x) => x !== r) : [...list, r] } });
  };
  const changed = JSON.stringify(m) !== JSON.stringify(d.matrix);
  const isDefault = (s, a) => [...(m[s][a] || [])].sort().join() === [...d.defaults[s][a]].sort().join();
  const save = async () => { setBusy(true); try { const r = await api('/audits/permissions', { method: 'PUT', body: { matrix: m } }); setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } finally { setBusy(false); } };
  return (
    <>
      <Head />
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {ro && <div className="notice info">Only the super admin changes the matrix. You can see it.</div>}
      <div className="table-wrap">
        <table className="perm">
          <thead>
            <tr><th style={{ minWidth: 260 }}>Section · action</th>{d.roles.map((r) => <th key={r} className="c" style={{ fontSize: 12 }}>{LABEL[r] || r}</th>)}<th /></tr>
          </thead>
          <tbody>
            {d.sections.flatMap((s) => [
              <tr key={s.key} className="perm-sec"><td colSpan={d.roles.length + 2}><b>{s.label}</b></td></tr>,
              ...s.actions.map((a) => (
                <tr key={`${s.key}.${a.key}`}>
                  <td style={{ paddingLeft: 22, fontSize: 14 }}>{a.label}</td>
                  {d.roles.map((r) => <td key={r} className="c"><input type="checkbox" disabled={ro} checked={has(s.key, a.key, r)} onChange={() => toggle(s.key, a.key, r)} aria-label={`${a.label}: ${LABEL[r] || r}`} /></td>)}
                  <td>{!ro && !isDefault(s.key, a.key) && <button type="button" className="btn link small" onClick={() => setM({ ...m, [s.key]: { ...m[s.key], [a.key]: [...d.defaults[s.key][a.key]] } })}>default</button>}</td>
                </tr>
              ))
            ])}
          </tbody>
        </table>
      </div>
      {!ro && (
        <div className="savebar">
          <button type="button" className="btn primary" disabled={busy || !changed} onClick={save}>Save the matrix</button>
          {changed && <button type="button" className="btn" onClick={() => setM(JSON.parse(JSON.stringify(d.matrix)))}>Undo changes</button>}
        </div>
      )}
    </>
  );
}

function Head() {
  return (
    <div className="page-head"><div>
      <h1>Action control matrix</h1>
      <p className="sub">Which role may do what in each NBA / QAR section. The super admin may do everything. HoD, PC, department admin and OBE coordinator act only in their own department; IQAC, principal, auditor and viewer in every department. Other rules still apply on top: a criterion coordinator works on their own criterion, and an auditor only on the audit date.</p>
    </div></div>
  );
}
