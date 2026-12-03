// Super admin: the NBA outcome set: WK1-WK9 and the POs with their WK links, competencies and PIs.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import OutcomeEditor from '../../components/obe/OutcomeEditor.jsx';

export default function Outcomes() {
  const { can } = useAuth();
  const edit = can('superadmin');
  const [set, setSet] = useState(null);
  const [tab, setTab] = useState('po');
  const [wks, setWks] = useState([]);
  const [msg, setMsg] = useState(null);
  const load = () => api('/obe/outcome-sets/active').then((s) => { setSet(s); setWks(s.wks.map((w) => ({ ...w }))); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []);

  async function saveWks(e) {
    e.preventDefault();
    try { const r = await api(`/obe/outcome-sets/${set._id}/wks`, { method: 'PUT', body: { wks } }); setMsg({ t: 'ok', m: r.message }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  if (!set) return msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>;
  return (
    <>
      <div className="page-head">
        <div><h1>Programme outcomes <span className="chip grey">{set.name}</span></h1><p className="sub">POs and WKs come from NBA and are shared by every department. Each department adds its own PSOs on its department page.</p></div>
      </div>
      <div className="pills" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'po'} className={`pill ${tab === 'po' ? 'on' : ''}`} onClick={() => setTab('po')}>POs ({set.outcomes.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'wk'} className={`pill ${tab === 'wk' ? 'on' : ''}`} onClick={() => setTab('wk')}>WK1–WK9</button>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      {tab === 'po' && (
        <OutcomeEditor outcomes={set.outcomes} types={['PO']} endpoint={`/obe/outcome-sets/${set._id}/outcomes`} wks={set.wks} canEdit={edit} onChange={load} setMsg={setMsg} />
      )}
      {tab === 'wk' && (
        <form className="card" onSubmit={saveWks}>
          <h2>Knowledge and Attitude Profile</h2>
          <p className="muted">Which WKs belong to which PO is set when you edit a PO.</p>
          <table>
            <tbody>
              {wks.map((w, i) => (
                <tr key={w.code}>
                  <td style={{ width: 70 }}><b>{w.code}</b></td>
                  <td><textarea aria-label={w.code} rows={3} disabled={!edit} style={{ width: '100%' }} value={w.statement} onChange={(e) => setWks(wks.map((x, j) => (j === i ? { ...x, statement: e.target.value } : x)))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {edit && <button type="submit" className="btn primary" style={{ alignSelf: 'flex-start' }}>Save</button>}
        </form>
      )}
    </>
  );
}
