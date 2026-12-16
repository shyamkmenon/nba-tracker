// The assessments of a course, grouped by the tools of its template (course/assess.php).
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtDate } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export const MODE_TEXT = { common: 'Common paper', division: 'Questions per division' };

function AddForm({ leaf, count, onAdd, multi }) {
  const [name, setName] = useState(''); const [heldOn, setHeldOn] = useState(''); const [mode, setMode] = useState(leaf.mode); const [kind, setKind] = useState(leaf.kind);
  const ph = leaf.multiple ? `${leaf.label.replace(/s$/, '')} ${count + 1}` : leaf.label;
  return (
    <form className="pills" style={{ alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); onAdd(leaf.key, name, heldOn, mode, kind); }}>
      <input aria-label={`Name of the new ${leaf.label}`} placeholder={ph} value={name} onChange={(e) => setName(e.target.value)} style={{ minWidth: 220, height: 40 }} />
      <input type="date" aria-label="Date held (optional)" title="Date held (optional)" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} style={{ height: 40 }} />
      <select aria-label="How it is marked" title="Question paper: questions with COs and maximum marks, usually from the LMS file. Experiments with rubrics: lab experiments or lab tests, each with a CO, marked on rubric criteria." value={kind} onChange={(e) => setKind(e.target.value)} style={{ height: 40 }}>
        <option value="questions">Question paper</option>
        <option value="rubric">Experiments / tests marked on rubrics</option>
      </select>
      {multi && kind === 'questions' && (
        <select aria-label="How the questions are set" title="Common paper: you set one question paper for all divisions. Questions per division: you fix the COs; each division's faculty sets its own questions on them." value={mode} onChange={(e) => setMode(e.target.value)} style={{ height: 40 }}>
          <option value="common">Common paper (I set the questions)</option>
          <option value="division">Each division sets its own questions</option>
        </select>
      )}
      <button type="submit" className="btn primary">Add{count ? ' another' : ''}</button>
    </form>
  );
}

export default function Assess() {
  const { data: shell, oid, div } = useCourse();
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/assess${div ? `?div=${encodeURIComponent(div)}` : ''}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const L = shell.statusLabels;
  const q = d.div ? `?div=${encodeURIComponent(d.div)}` : '';
  const add = (component, name, heldOn, mode, kind) => save(() => api(`/obe/offerings/${oid}/assess`, { method: 'POST', body: { component, name, heldOn, kind, mode: d.multi ? mode : 'common' } }), (r) => navigate(`/course/${oid}/assess/${r.aid}${q}`));
  const del = (a) => { if (window.confirm(`Delete ${a.name} with all its questions and marks?`)) save(() => api(`/obe/offerings/${oid}/assess/${a._id}`, { method: 'DELETE' }), load); };
  const complete = () => save(() => api(`/obe/offerings/${oid}/assess/complete`, { method: 'POST', body: { div: d.div || '' } }), load);
  return (
    <>
      <div className="howto">The tools below come from the course's <Link to={`/course/${oid}/tools`}>tools and weights</Link>.
        <ol>
          <li>The coordinator adds each assessment. A <b>common paper</b> (e.g. Internal exam 1) has one set of questions for all divisions: the coordinator sets its questions, COs and maximum marks.</li>
          <li>For <b>questions per division</b> (e.g. assignments, class tests) the coordinator fixes the COs and the weight; each division's faculty then sets its own questions on those COs.</li>
          <li>Each division's faculty member opens the assessment and uploads their own division's LMS file; it is matched to the questions.</li>
          <li>Check the per-question summary, then come back here and press <b>Mark complete</b>.</li>
        </ol>
        University results and the exit survey are on the results step.</div>
      {!d.hasCos && <p className="notice info">Enter the COs first under <Link to={`/course/${oid}/details`}>Details &amp; COs</Link>; every question is tagged to a CO.</p>}
      <Messages list={msgs} />
      <div className="pills" style={{ alignItems: 'center', fontSize: 14 }}>
        <span className="muted">Set-up (coordinator): <span className={`st st-${d.setup.status}`}>{L[d.setup.status]}</span></span>
        <span className="muted">Marks{d.multi ? `, division ${d.div}` : ''}: <span className={`st st-${d.marks.status}`}>{L[d.marks.status]}</span></span>
        {d.multi && <span className="muted">All divisions: <span className={`st st-${d.allMarks.status}`}>{L[d.allMarks.status]}</span></span>}
      </div>
      {d.marks.remarks && d.marks.status === 'returned' && <div className="notice error">Reviewer's note on the marks: {d.marks.remarks}</div>}
      {d.leaves.map((l) => {
        const rows = d.assessments.filter((a) => a.componentKey === l.key);
        const min = Number(l.min ?? 1);
        return (
          <div className="card" key={l.key}>
            <div className="page-head" style={{ alignItems: 'center' }}>
              <h2>{l.label} <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>{l.path.join(' › ')} · weight {l.weight}{l.multiple ? ' (shared by all of them)' : ''}</span></h2>
              {min > 0 && <span className={`chip ${rows.length >= min ? 'good' : 'grey'}`}>Required: {l.multiple ? `at least ${min}` : 'yes'}</span>}
            </div>
            {rows.length > 0 && (
              <table>
                <thead><tr><th>Name</th><th>Date</th><th>Questions</th><th>Students</th><th>{d.multi ? 'Marks by division' : 'Status'}</th><th /></tr></thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a._id}>
                      <td><b>{a.name}</b>{a.kind === 'rubric' && <div className="muted" style={{ fontSize: 12 }}>Marked on rubrics{a.outOf ? ` · internal mark out of ${a.outOf}` : ''}</div>}{d.multi && a.kind !== 'rubric' && <div className="muted" style={{ fontSize: 12 }}>{MODE_TEXT[a.mode]}{a.mode === 'division' ? `: ${a.cos.length ? a.cos.map((c) => `CO${c}`).join(', ') : 'COs not fixed yet'}` : ''}{a.weight !== null ? ` · weight ${a.weight}` : ''}</div>}</td><td>{a.heldOn ? fmtDate(a.heldOn) : ''}</td><td>{a.kind === 'rubric' ? `${a.items} ${(a.taskWord || 'experiment').toLowerCase()}${a.items === 1 ? '' : 's'}` : a.mode === 'division' && d.multi ? d.divisions.map((x) => `${x}: ${a.questionsBy[x] || 0}`).join(', ') : a.items}</td><td>{a.students}</td>
                      <td>{d.multi ? d.divisions.map((x) => { const has = a.uploads[x] !== undefined; return <span key={x} className={`st st-${has ? 'submitted' : (a.items ? 'in_progress' : 'not_started')}`} style={{ marginRight: 4 }} title={`Division ${x}: ${has ? `${a.uploads[x]} students` : 'no marks yet'}`}>{x} {has ? '✓' : '–'}</span>; }) : <span className={`st st-${a.statusClass}`}>{a.statusLabel}</span>}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <Link className="btn small" to={`/course/${oid}/assess/${a._id}${q}`}>Open</Link>{' '}
                        {d.canCourse && <button type="button" className="btn small" onClick={() => del(a)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {d.canCourse && d.hasCos && (!rows.length || l.multiple) ? <AddForm leaf={l} count={rows.length} onAdd={add} multi={d.multi} /> : (!rows.length && <p className="muted" style={{ margin: 0 }}>Not added yet.</p>)}
          </div>
        );
      })}
      {d.assessments.length > 0 && (
        <div className="card" style={{ padding: '12px 16px' }}><div className="pills" style={{ alignItems: 'center' }}>
          <b>Internal marks</b>
          <span className="muted" style={{ fontSize: 13 }}>Attendance, each assessment converted to its internal mark (experiments by their method, lab test, papers), grace and the total.</span>
          <Link className="btn small" to={`/course/${oid}/assess/internal${q}`}>Open the internal marks sheet</Link>
        </div></div>
      )}
      {!d.leaves.length && <p className="notice info">This category has no mark-based tools. Ask the admin to check the category's tools and weights.</p>}
      {(d.canCourse || d.canDiv) && d.leaves.length > 0 && (
        <div className="savebar">
          <button type="button" className="btn primary" disabled={busy} onClick={complete}>Mark complete and continue</button>
          <span className="muted" style={{ fontSize: 13 }}>{d.canCourse && d.canDiv ? `Completes the set-up and ${d.multi ? `division ${d.div}'s` : 'the'} marks.` : (d.canCourse ? 'Completes the set-up of the assessments.' : `Completes the marks of division ${d.div}.`)} Every required tool above needs its assessments.</span>
        </div>
      )}
    </>
  );
}
