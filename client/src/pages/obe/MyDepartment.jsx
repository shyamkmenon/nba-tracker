// Department admin: the department's vision, mission, PSOs and PEOs (the POs are shown, not edited).
// The super admin opens any department with ?id=<department id>.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import OutcomeEditor from '../../components/obe/OutcomeEditor.jsx';

export default function MyDepartment() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const id = params.get('id') || user.departmentRef;
  const [dept, setDept] = useState(null);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('pso');
  const [msg, setMsg] = useState(null);

  const load = () => {
    if (!id) return;
    api('/obe/departments').then((l) => setDept(l.find((d) => d._id === id) || null)).catch((e) => setMsg({ t: 'error', m: e.message }));
    api(`/obe/departments/${id}/outcomes`).then(setData).catch((e) => setMsg({ t: 'error', m: e.message }));
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveText(e) {
    e.preventDefault();
    try { await api(`/obe/departments/${id}`, { method: 'PATCH', body: { vision: dept.vision, mission: dept.mission } }); setMsg({ t: 'ok', m: 'Vision and mission saved.' }); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  async function saveCutoff(e) {
    e.preventDefault();
    const v = dept.obeTargetPct === '' || dept.obeTargetPct === null || dept.obeTargetPct === undefined ? null : Number(dept.obeTargetPct);
    try { await api(`/obe/departments/${id}`, { method: 'PATCH', body: { obeTargetPct: v } }); setMsg({ t: 'ok', m: v === null ? "CO cut-off: the institution's rule is used." : `CO cut-off set to ${v}% for the department's courses.` }); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  if (!id) return <div className="notice info">Your account is not linked to a department yet. Ask the super admin to add you to your department.</div>;
  if (!dept || !data) return msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>;
  const edit = data.canEdit;
  const own = data.outcomes.filter((o) => o.type !== 'PO');
  const pos = data.outcomes.filter((o) => o.type === 'PO');
  return (
    <>
      <div className="page-head"><div><h1>{dept.code} · {dept.name}</h1><p className="sub">Outcome set: {data.set.name}</p></div></div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {dept.noOutcomes && <div className="notice info">This department (e.g. first year / basic sciences) has no vision, mission, PEOs or PSOs of its own. Its courses map their COs to the POs only, and the course file leaves these sections out. The super admin can change this on the Departments page.</div>}
      {!dept.noOutcomes && <form className="card" onSubmit={saveText}>
        <h2>Department vision and mission</h2>
        <label className="field">Vision<textarea rows={3} disabled={!edit} value={dept.vision} onChange={(e) => setDept({ ...dept, vision: e.target.value })} /></label>
        <label className="field">Mission (one point per line)<textarea rows={4} disabled={!edit} value={dept.mission} onChange={(e) => setDept({ ...dept, mission: e.target.value })} /></label>
        {edit && <button type="submit" className="btn primary" style={{ alignSelf: 'flex-start' }}>Save</button>}
      </form>}
      <form className="card" onSubmit={saveCutoff}>
        <h2>CO cut-off for the department's courses</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>A student achieves a CO in a question, assignment or experiment when they score at least this % of its marks (normally 65%). Every course of the department uses it; a course coordinator can change it for single COs of their course. Faculty cannot change it. Leave it empty to use the institution's rule.</p>
        <div className="pills" style={{ alignItems: 'center' }}>
          <label style={{ fontSize: 14 }}>Cut-off <input type="number" min="1" max="100" step="1" disabled={!edit} value={dept.obeTargetPct ?? ''} placeholder="65" style={{ width: 90, height: 36 }} onChange={(e) => setDept({ ...dept, obeTargetPct: e.target.value })} /> %</label>
          {edit && <button type="submit" className="btn primary">Save</button>}
        </div>
      </form>
      <div className="pills" role="tablist">
        {!dept.noOutcomes && <button type="button" role="tab" aria-selected={tab === 'pso'} className={`pill ${tab === 'pso' ? 'on' : ''}`} onClick={() => setTab('pso')}>PSOs and PEOs ({own.length})</button>}
        <button type="button" role="tab" aria-selected={tab === 'po'} className={`pill ${tab === 'po' ? 'on' : ''}`} onClick={() => setTab('po')}>POs ({pos.length}, set by the super admin)</button>
      </div>
      {tab === 'pso' && !dept.noOutcomes && <OutcomeEditor outcomes={own} types={['PSO', 'PEO']} endpoint={`/obe/departments/${id}/outcomes`} canEdit={edit} onChange={load} setMsg={setMsg} />}
      {(tab === 'po' || dept.noOutcomes) && <OutcomeEditor outcomes={pos} types={['PO']} endpoint={`/obe/departments/${id}/outcomes`} wks={data.set.wks} canEdit={false} onChange={load} setMsg={setMsg} />}
    </>
  );
}
