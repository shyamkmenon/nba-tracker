// CO–WK mapping and the CO–PO mapping it suggests by the NBA PO–WK rules (course/wk.php).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export default function CoWk() {
  const { data, oid } = useCourse();
  const { cos, ref } = data;
  const ro = !data.canEdit;
  const [ticks, setTicks] = useState(() => Object.fromEntries(cos.map((c) => [c.id, [...c.wks]])));
  const { msgs, busy, save } = useSave();
  const pos = ref.outcomes.filter((o) => o.type === 'PO');
  const toggle = (co, wk) => setTicks((t) => ({ ...t, [co]: t[co].includes(wk) ? t[co].filter((x) => x !== wk) : [...t[co], wk] }));
  const submit = (mode) => save(() => api(`/obe/offerings/${oid}/co-wk`, { method: 'PUT', body: { wks: ticks, mode } }));

  if (!cos.length) return <p className="notice info">Enter the COs first under <Link to={`/course/${oid}/details`}>Details &amp; COs</Link>.</p>;
  return (
    <>
      <div className="howto"><ol>
        <li>Read each WK: point at its heading, or open <b>Reference</b> at the top right.</li>
        <li>Tick a box when the CO clearly uses that kind of knowledge.</li>
        <li>The lower table shows which POs this suggests, using the NBA PO–WK rules. It guides the next step.</li>
      </ol></div>
      <Messages list={msgs} />
      <div className="card">
        <h2>CO – WK mapping</h2>
        <div className="table-wrap" style={{ border: 0 }}>
          <table className="grid-tbl">
            <thead><tr><th>CO</th><th style={{ minWidth: 260 }}>Course Outcome</th>{ref.wks.map((w) => <th key={w.code} className="c" title={w.statement} style={{ cursor: 'help' }}>{w.code}</th>)}</tr></thead>
            <tbody>
              {cos.map((c) => (
                <tr key={c.id}>
                  <td className="co">CO{c.co_no}</td><td style={{ fontSize: 13 }}>{c.statement || <span className="muted">(no statement yet)</span>}</td>
                  {ref.wks.map((w) => <td key={w.code} className="c"><input type="checkbox" className="tick" aria-label={`CO${c.co_no} – ${w.code}`} title={`CO${c.co_no} – ${w.code}`} disabled={ro} checked={ticks[c.id].includes(w.code)} onChange={() => toggle(c.id, w.code)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!ro && <div className="savebar"><button type="button" className="btn" disabled={busy} onClick={() => submit('draft')}>Save draft</button><button type="button" className="btn primary" disabled={busy} onClick={() => submit('complete')}>Save and continue</button></div>}
      </div>
      <div className="card">
        <h2>CO – PO mapping with respect to WK <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>(updates as you tick)</span></h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Y = at least one WK linked to this PO is ticked for the CO. POs with no WK link stay blank.</p>
        <div className="table-wrap" style={{ border: 0 }}>
          <table className="grid-tbl">
            <thead><tr><th>CO</th>{pos.map((p) => <th key={p.id} className="c">{p.code}</th>)}</tr></thead>
            <tbody>{cos.map((c) => <tr key={c.id}><td className="co">CO{c.co_no}</td>{pos.map((p) => <td key={p.id} className="c" style={{ color: '#15803d', fontWeight: 700 }}>{(ref.poWk[p.id] || []).some((w) => ticks[c.id].includes(w)) ? 'Y' : ''}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}
