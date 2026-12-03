// Super admin: institution details and the calculation rules (admin/institution.php + admin/rules.php).
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';

function Problems({ msg }) {
  if (!msg) return null;
  return (
    <div className={`notice ${msg.t}`} role="status">
      {msg.m}
      {msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}

export default function Institution() {
  const { can } = useAuth();
  const edit = can('superadmin');
  const [inst, setInst] = useState(null);
  const [rules, setRules] = useState(null);
  const [msg, setMsg] = useState(null);
  const [rmsg, setRmsg] = useState(null);

  const load = () => Promise.all([api('/obe/institution'), api('/obe/rules')]).then(([i, r]) => {
    setInst(i);
    setRules({ ...r, grades: [...Object.entries(r.grade_marks).map(([grade, mark]) => ({ grade, mark: String(mark) })), { grade: '', mark: '' }] });
  }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []);

  async function saveInst(e) {
    e.preventDefault();
    try { await api('/obe/institution', { method: 'PUT', body: inst }); setMsg({ t: 'ok', m: 'Institution details saved.' }); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function saveRules(e) {
    e.preventDefault();
    try { const d = await api('/obe/rules', { method: 'PUT', body: rules }); setRmsg({ t: 'ok', m: d.message }); load(); } catch (err) { setRmsg({ t: 'error', m: err.message, list: err.errors }); }
  }

  if (!inst || !rules) return <div className="empty">Loading…</div>;
  const setR = (k, v) => setRules({ ...rules, [k]: v });
  const setArr = (k, i, v) => setRules({ ...rules, [k]: rules[k].map((x, j) => (j === i ? v : x)) });
  const setGrade = (i, k, v) => {
    const g = rules.grades.map((x, j) => (j === i ? { ...x, [k]: v } : x));
    if (g.at(-1).grade || g.at(-1).mark) g.push({ grade: '', mark: '' });
    setRules({ ...rules, grades: g });
  };

  return (
    <>
      <div className="page-head"><div><h1>Institution and calculation rules</h1><p className="sub">Used by every department. {edit ? '' : 'Only the super admin can change these.'}</p></div></div>

      <form className="card" onSubmit={saveInst}>
        <h2>Institution</h2>
        <Problems msg={msg} />
        <div className="grid2">
          <label className="field">Institution name<input disabled={!edit} value={inst.name} onChange={(e) => setInst({ ...inst, name: e.target.value })} /></label>
          <label className="field">Address<input disabled={!edit} value={inst.address} onChange={(e) => setInst({ ...inst, address: e.target.value })} /></label>
        </div>
        <label className="field">College vision<textarea rows={3} disabled={!edit} value={inst.vision} onChange={(e) => setInst({ ...inst, vision: e.target.value })} /></label>
        <label className="field">College mission (one point per line)<textarea rows={4} disabled={!edit} value={inst.mission} onChange={(e) => setInst({ ...inst, mission: e.target.value })} /></label>
        <label className="field" style={{ maxWidth: 320 }}>Largest file faculty may upload (MB, 1–50)<input type="number" min="1" max="50" disabled={!edit} value={inst.maxUploadMb} onChange={(e) => setInst({ ...inst, maxUploadMb: e.target.value })} /></label>
        {edit && <button className="btn primary" type="submit" style={{ alignSelf: 'flex-start' }}>Save</button>}
      </form>

      <form className="card" onSubmit={saveRules}>
        <h2>Calculation rules</h2>
        <Problems msg={rmsg} />
        <h3 style={{ margin: 0, fontSize: 15 }}>Question level</h3>
        <p className="muted">A student "achieves" a question when the mark is at least this % of the question's maximum mark.</p>
        <label className="field" style={{ maxWidth: 260 }}>Target % of maximum mark<input type="number" step="0.5" disabled={!edit} value={rules.target_pct} onChange={(e) => setR('target_pct', e.target.value)} /></label>

        <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>Attainment levels</h3>
        <p className="muted">% of students who achieved → level. Below the level-1 limit the level is 0.</p>
        <div className="grid2">
          {['Level 3', 'Level 2', 'Level 1'].map((l, i) => (
            <label key={l} className="field">{l} when % of students ≥<input type="number" step="0.5" disabled={!edit} value={rules.levels[i]} onChange={(e) => setArr('levels', i, e.target.value)} /></label>
          ))}
          <label className="field">Exit survey: rating counted as achieved from<input type="number" min="1" max="5" disabled={!edit} value={rules.survey_min} onChange={(e) => setR('survey_min', e.target.value)} /></label>
        </div>

        <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>CO–PO / CO–PSO mapping value</h3>
        <p className="muted">Mapping strength = % of a PO's PIs ticked for a CO. It becomes a value like this:</p>
        <div className="grid2">
          {['Blank (no mapping) below %', 'Value 1 up to %', 'Value 2 up to % (above → 3)'].map((l, i) => (
            <label key={l} className="field">{l}<input type="number" step="0.5" disabled={!edit} value={rules.map_levels[i]} onChange={(e) => setArr('map_levels', i, e.target.value)} /></label>
          ))}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" style={{ height: 18, width: 18 }} disabled={!edit} checked={Boolean(rules.ignore_low_mapping)} onChange={(e) => setR('ignore_low_mapping', e.target.checked)} />
          Leave out low mappings (value 1): keep only 2 and 3 in the final table, justifications, averages and attainment
        </label>

        <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>University grade → mark</h3>
        <p className="muted">Used for theory courses. A grade at or above the target % counts as achieved. To remove a grade, clear its row.</p>
        <table style={{ maxWidth: 420 }}>
          <thead><tr><th>Grade</th><th>Mark used</th></tr></thead>
          <tbody>
            {rules.grades.map((g, i) => (
              <tr key={i}>
                <td><input aria-label="Grade" placeholder={i === rules.grades.length - 1 ? 'new grade' : ''} disabled={!edit} value={g.grade} onChange={(e) => setGrade(i, 'grade', e.target.value)} /></td>
                <td><input aria-label="Mark" type="number" step="0.01" disabled={!edit} value={g.mark} onChange={(e) => setGrade(i, 'mark', e.target.value)} /></td>
              </tr>
            ))}
            <tr><td>Any other grade (F, FE, Ab)</td><td><input aria-label="Mark for other grades" type="number" step="0.01" disabled={!edit} value={rules.grade_other} onChange={(e) => setR('grade_other', e.target.value)} /></td></tr>
          </tbody>
        </table>
        {edit && <button className="btn primary" type="submit" style={{ alignSelf: 'flex-start' }}>Save rules</button>}
      </form>
    </>
  );
}
