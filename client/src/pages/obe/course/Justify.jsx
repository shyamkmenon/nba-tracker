// A justification paragraph for every non-blank CO–PO and CO–PSO mapping (course/justify.php).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const words = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export default function Justify() {
  const { data: shell, oid } = useCourse();
  const [d, setD] = useState(null);
  const [texts, setTexts] = useState({});
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/justify`).then((r) => { setD(r); setTexts(Object.fromEntries(r.cells.map((c) => [`${c.coId}|${c.outcomeId}`, c.justification || '']))); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const ro = !shell.canEdit; const MIN = d.minWords;
  if (!d.cells.length) return <p className="notice info">No mapping has a value yet. Complete <Link to={`/course/${oid}/po`}>CO–PO</Link> and <Link to={`/course/${oid}/pso`}>CO–PSO</Link> first.</p>;
  const key = (c) => `${c.coId}|${c.outcomeId}`;
  const done = d.cells.filter((c) => words(texts[key(c)] || '') >= MIN).length;
  const draft = (c) => { if ((texts[key(c)] || '').trim() && !window.confirm('Replace the text in this box with a new draft?')) return; setTexts({ ...texts, [key(c)]: c.draft }); };
  function draftAll() {
    let n = 0; const t = { ...texts };
    for (const c of d.cells) if (!(t[key(c)] || '').trim()) { t[key(c)] = c.draft; n++; }
    setTexts(t);
    setNote(n ? `${n} empty box(es) filled with a draft. Please read and edit them before saving.` : 'Every box already has text.');
  }
  const submit = (mode) => save(() => api(`/obe/offerings/${oid}/justify`, { method: 'PUT', body: { texts, mode } }));
  let lastCo = null;
  return (
    <>
      <p className="howto">For each CO–PO and CO–PSO cell that has a value, explain in a paragraph (at least {MIN} words) <i>how</i> the CO helps students reach that outcome. The ticked PIs and the WK suggestion are shown to help you. Example: "CO2 requires students to formulate the cost function and apply gradient descent, which uses mathematical modelling (PI 1.1.1) …"</p>
      <Messages list={msgs} />
      {note && <div className="notice info" role="status">{note}</div>}
      {!ro && <div className="pills" style={{ alignItems: 'center' }}><button type="button" className="btn" onClick={draftAll}>Draft all empty boxes</button><span className="muted" style={{ fontSize: 13 }}>Drafts are a starting point built from the CO, the outcome and the PIs you ticked. Read and edit each one so it describes your course.</span></div>}
      {d.cells.map((c) => {
        const head = c.coId !== lastCo ? (lastCo = c.coId) : null;
        const n = words(texts[key(c)] || '');
        return (
          <div key={key(c)}>
            {head && <h2 style={{ margin: '18px 0 8px' }}>CO{c.co_no} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>{c.coStatement}</span></h2>}
            <div className="card jcard">
              <div>
                <b>CO{c.co_no} to {c.code}</b>{c.title ? ` ${c.title}` : ''} <span className={`vchip v${c.value}`}>value {c.value}</span>{' '}
                <span className="muted" style={{ fontSize: 12 }}>{Math.round(c.strength * 10) / 10}% of PIs</span>{' '}
                {c.wkHint === 'supports' && <span className="yn y">WK supports</span>}
                {c.wkHint === 'none' && <span className="yn n">no WK support — explain carefully</span>}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{c.statement}</p>
              <div style={{ fontSize: 13 }}>Applicable PIs: <b>{c.pis.map((p) => p.code).join(', ')}</b>
                <details><summary>show wording</summary><ul>{c.pis.map((p) => <li key={p.id}><b>{p.code}</b> {p.statement}</li>)}</ul></details>
              </div>
              <textarea aria-label={`Justification CO${c.co_no} to ${c.code}`} rows={5} readOnly={ro} value={texts[key(c)] || ''} onChange={(e) => setTexts({ ...texts, [key(c)]: e.target.value })} />
              <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`chip ${n < MIN ? 'bad' : 'good'}`}>{n} words{n < MIN ? ` (at least ${MIN} needed)` : ''}</span>
                {!ro && <button type="button" className="btn small" onClick={() => draft(c)}>Write a draft</button>}
              </div>
            </div>
          </div>
        );
      })}
      {!ro && (
        <div className="savebar">
          <button type="button" className="btn" disabled={busy} onClick={() => submit('draft').then(load)}>Save draft</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => submit('complete')}>Save and continue</button>
          <span className="muted" style={{ fontSize: 13 }}>{done} of {d.cells.length} done</span>
        </div>
      )}
    </>
  );
}
