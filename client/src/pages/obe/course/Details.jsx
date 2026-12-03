// Course details (set by the admin) and the course outcomes CO1..CO6 (course/details.php).
import { useState } from 'react';
import { api } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const BLOOM = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];

export default function Details() {
  const { data, oid } = useCourse();
  const o = data.offering;
  const ro = !data.canEdit;
  const [count, setCount] = useState(data.cos.length || 4);
  const [rows, setRows] = useState(() => Array.from({ length: 6 }, (_, i) => {
    const c = data.cos.find((x) => x.co_no === i + 1);
    return { statement: c?.statement || '', bloom: c?.bloom || '', kLevel: c?.kLevel || '' };
  }));
  const { msgs, busy, save } = useSave();
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  function changeCount(n) {
    const lost = data.used.filter((c) => c > n);
    if (lost.length && !window.confirm(`CO${lost.join(', CO')} already has mapping ticks. Saving with ${n} COs will delete them. Continue?`)) return;
    setCount(n);
  }
  const submit = (mode) => save(() => api(`/obe/offerings/${oid}/cos`, { method: 'PUT', body: { count, mode, cos: rows.slice(0, count) } }));
  const det = [['Course code', o.code, 'Category', o.category], ['Course name', o.name, 'L-T-P-C', o.ltpc || '—'], ['Semester', o.semesterNo, 'Scheme', o.scheme || '—'], ['Academic year', o.year, 'Batch / divisions', `${o.batch || '—'} / ${o.divisions.map((d) => d.letter).join(', ')}`]];
  return (
    <>
      <p className="howto">Course details are set by the admin; tell the admin if anything is wrong. Write each CO in full, starting with an action verb (Apply, Analyze, Design …). A course can have up to 6 COs, usually 4.</p>
      <div className="card">
        <h2>Course details</h2>
        <table style={{ maxWidth: 760 }}><tbody>{det.map((r) => <tr key={r[0]}><th>{r[0]}</th><td>{r[1]}</td><th>{r[2]}</th><td>{r[3]}</td></tr>)}</tbody></table>
      </div>
      <form className="card" onSubmit={(e) => e.preventDefault()}>
        <Messages list={msgs} />
        <div className="page-head" style={{ alignItems: 'center' }}>
          <h2>Course Outcomes</h2>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Number of COs
            <select disabled={ro} value={count} onChange={(e) => changeCount(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map((i) => <option key={i}>{i}</option>)}</select>
          </label>
        </div>
        <p className="muted" style={{ margin: 0 }}>After the successful completion of the course, students will be able to:</p>
        <table>
          <thead><tr><th style={{ width: 60 }}>CO</th><th>Statement</th><th style={{ width: 160 }}>Bloom's level</th><th style={{ width: 90 }}>K-level</th></tr></thead>
          <tbody>
            {rows.slice(0, count).map((r, i) => (
              <tr key={i}>
                <td className="co">CO{i + 1}</td>
                <td><textarea aria-label={`CO${i + 1} statement`} rows={2} readOnly={ro} style={{ width: '100%' }} value={r.statement} onChange={(e) => set(i, { statement: e.target.value })} /></td>
                <td><select aria-label={`CO${i + 1} Bloom's level`} disabled={ro} value={r.bloom} onChange={(e) => { const ix = BLOOM.indexOf(e.target.value); set(i, { bloom: e.target.value, kLevel: ix >= 0 && !r.kLevel ? `K${ix + 1}` : r.kLevel }); }}><option value="">— select —</option>{BLOOM.map((b) => <option key={b}>{b}</option>)}</select></td>
                <td><select aria-label={`CO${i + 1} K-level`} disabled={ro} value={r.kLevel} onChange={(e) => set(i, { kLevel: e.target.value })}><option value="">—</option>{[1, 2, 3, 4, 5, 6].map((k) => <option key={k}>K{k}</option>)}</select></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ro && (
          <div className="savebar">
            <button type="button" className="btn" disabled={busy} onClick={() => submit('draft')}>Save draft</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => submit('complete')}>Save and continue</button>
            <span className="muted" style={{ fontSize: 13 }}>Changing COs later is allowed; the step goes back to "In progress".</span>
          </div>
        )}
      </form>
    </>
  );
}
