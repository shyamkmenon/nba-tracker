// Gap analysis (course/gaps.php): for each PO / PSO below target in the final run, an observation and an action.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export default function Gaps() {
  const { oid } = useCourse();
  const [d, setD] = useState(null);
  const [obs, setObs] = useState({});
  const [act, setAct] = useState({});
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/gaps`).then((r) => {
    setD(r);
    setObs(Object.fromEntries(Object.entries(r.saved).map(([k, v]) => [k, v.observation])));
    setAct(Object.fromEntries(Object.entries(r.saved).map(([k, v]) => [k, v.actionPlan])));
  }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const ro = !d.canEdit;
  const submit = (mode) => save(() => api(`/obe/offerings/${oid}/gaps`, { method: 'PUT', body: { obs, act, mode } }), mode === 'draft' ? load : undefined);
  const box = (k, label, rows, val, set) => <label className="field">{label}<textarea rows={rows} readOnly={ro} value={val[k] || ''} onChange={(e) => set({ ...val, [k]: e.target.value })} /></label>;
  return (
    <>
      <p className="howto">For every PO or PSO whose attainment is below its target in the final run, write what you observed (why it was low) and the action you propose for the next offering (e.g. extra tutorials, more problem-solving, changes to assessments).</p>
      <Messages list={msgs} />
      {!d.final ? <p className="notice info">Calculate the attainment and mark a run as final first, on the <Link to={`/course/${oid}/attainment`}>Attainment</Link> step.</p> : (
        <>
          {!d.final.gaps.length && <div className="card"><p style={{ color: '#15803d', margin: 0 }}>✓ Every PO and PSO met its target in the final run (#{d.final.runNo}). You may add general remarks below and mark this step complete.</p></div>}
          {d.final.gaps.map((g) => (
            <div className="card" key={g.code}>
              <h2>{g.code}{g.title ? `: ${g.title}` : ''} <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>target {Number(g.target).toFixed(2)}, attained <b style={{ color: 'var(--bad)' }}>{Number(g.attained).toFixed(2)}</b></span></h2>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>{g.statement}</p>
              <div className="grid2">{box(g.code, 'Observation (why it was below target)', 4, obs, setObs)}{box(g.code, 'Action proposed for the next offering', 4, act, setAct)}</div>
            </div>
          ))}
          <div className="card">
            <h2>General remarks (optional)</h2>
            <div className="grid2">{box('_general', 'Observation', 3, obs, setObs)}{box('_general', 'Action', 3, act, setAct)}</div>
          </div>
          {!ro && <div className="savebar"><button type="button" className="btn" disabled={busy} onClick={() => submit('draft')}>Save draft</button><button type="button" className="btn primary" disabled={busy} onClick={() => submit('complete')}>Save and finish</button></div>}
        </>
      )}
    </>
  );
}
