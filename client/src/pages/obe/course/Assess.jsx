// The assessments of a course, grouped by the tools of its template (course/assess.php).
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtDate } from '../../../api.js';
import { Icon, StatusTile } from '../../../components/obe/CourseUI.jsx';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export const MODE_TEXT = { common: 'Common paper', division: 'Questions per division' };

/** The dashed "add" tile: a button that opens a small form. */
function AddTile({ leaf, count, onAdd, multi }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(''); const [heldOn, setHeldOn] = useState(''); const [mode, setMode] = useState(leaf.mode); const [kind, setKind] = useState(leaf.kind);
  const ph = leaf.multiple ? `${leaf.label.replace(/s$/, '')} ${count + 1}` : leaf.label;
  if (!open) {
    return (
      <div className="atile add">
        <button type="button" className="open" onClick={() => setOpen(true)}><span className="plus">+</span>Add {count ? 'another' : 'the'} {leaf.multiple ? leaf.label.replace(/s$/, '').toLowerCase() : leaf.label.toLowerCase()}</button>
      </div>
    );
  }
  return (
    <div className="atile add">
      <form onSubmit={(e) => { e.preventDefault(); onAdd(leaf.key, name, heldOn, mode, kind); }}>
        <b>New {leaf.label.replace(/s$/, '').toLowerCase()}</b>
        <input aria-label={`Name of the new ${leaf.label}`} placeholder={ph} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        <input type="date" aria-label="Date held (optional)" title="Date held (optional)" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} />
        <select aria-label="How it is marked" title="Question paper: questions with COs and maximum marks, usually from the LMS file. Experiments with rubrics: lab experiments or lab tests, each with a CO, marked on rubric criteria." value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="questions">Question paper</option>
          <option value="rubric">Experiments / tests marked on rubrics</option>
        </select>
        {multi && kind === 'questions' && (
          <select aria-label="How the questions are set" title="Common paper: you set one question paper for all divisions. Questions per division: you fix the COs; each division's faculty sets its own questions on them." value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="common">Common paper (I set the questions)</option>
            <option value="division">Each division sets its own questions</option>
          </select>
        )}
        <div className="row2"><button type="submit" className="btn primary" style={{ flex: 1 }}>Add</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
      </form>
    </div>
  );
}

/** One assessment as a tile: what it is, its numbers, the divisions' marks. */
function ATile({ a, d, oid, q, onDelete }) {
  const rubric = a.kind === 'rubric';
  const qs = rubric ? a.items : a.mode === 'division' && d.multi ? d.divisions.reduce((s, x) => s + (a.questionsBy[x] || 0), 0) : a.items;
  const loaded = d.multi ? d.divisions.filter((x) => a.uploads[x] !== undefined).length : null;
  return (
    <div className="atile">
      <div className="t">
        <Link className="nm" to={`/course/${oid}/assess/${a._id}${q}`}>{a.name}</Link>
        {!d.multi && <span className={`st st-${a.statusClass}`}>{a.statusLabel}</span>}
        {d.multi && <span className={`tag ${loaded === d.divisions.length ? 'good' : loaded ? 'warn' : ''}`}>{loaded}/{d.divisions.length} divisions</span>}
      </div>
      <div className="sub">
        {a.heldOn && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="calendar" size={14} />{fmtDate(a.heldOn)}</span>}
        <span className="tag acc">{rubric ? 'Rubrics' : d.multi ? MODE_TEXT[a.mode] : 'Question paper'}</span>
        {a.mode === 'division' && d.multi && !rubric && <span className="tag">{a.cos.length ? a.cos.map((c) => `CO${c}`).join(', ') : 'COs not fixed yet'}</span>}
        {a.weight !== null && a.weight !== undefined && <span className="tag">Weight {a.weight}</span>}
        {a.outOf ? <span className="tag">Internal /{a.outOf}</span> : null}
      </div>
      <div className="nums">
        <div><b>{qs}</b><small>{rubric ? `${(a.taskWord || 'experiment').toLowerCase()}s` : 'questions'}</small></div>
        <div><b>{a.students}</b><small>students</small></div>
        <div><b>{d.multi ? `${loaded}/${d.divisions.length}` : (a.students ? '✓' : '–')}</b><small>marks in</small></div>
      </div>
      {d.multi && (
        <div className="divs">Marks:
          {d.divisions.map((x) => { const has = a.uploads[x] !== undefined; return <span key={x} className={`dv ${has ? 'ok' : (a.items ? 'wait' : '')}`} title={`Division ${x}: ${has ? `${a.uploads[x]} students` : 'no marks yet'}`}>{x}{has ? ' ✓' : ''}</span>; })}
        </div>
      )}
      <div className="foot">
        <Link className="btn small primary" to={`/course/${oid}/assess/${a._id}${q}`}>Open</Link>
        <span className="grow" />
        {d.canCourse && <button type="button" className="icon-btn" title={`Delete ${a.name}`} aria-label={`Delete ${a.name}`} onClick={() => onDelete(a)}><Icon name="trash" size={16} /></button>}
      </div>
    </div>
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
      <div className="stiles">
        <StatusTile label="Set-up (coordinator)" status={d.setup.status} text={L[d.setup.status]} />
        <StatusTile label={`Marks${d.multi ? `, division ${d.div}` : ''}`} status={d.marks.status} text={L[d.marks.status]} />
        {d.multi && <StatusTile label="All divisions" status={d.allMarks.status} text={L[d.allMarks.status]} />}
        <div className="stile num"><span className="ico"><Icon name="list" /></span><div><small>Assessments</small><b>{d.assessments.length}</b></div></div>
      </div>
      <details className="howto2">
        <summary><Icon name="info" size={18} />How this step works</summary>
        <div>
          <ol>
            <li>The coordinator adds each assessment. A <b>common paper</b> (e.g. Internal exam 1) has one set of questions for all divisions: the coordinator sets its questions, COs and maximum marks.</li>
            <li>For <b>questions per division</b> (e.g. assignments, class tests) the coordinator fixes the COs and the weight; each division's faculty then sets its own questions on those COs.</li>
            <li>Each division's faculty member opens the assessment and uploads their own division's LMS file; it is matched to the questions.</li>
            <li>Check the per-question summary, then come back here and press <b>Mark complete</b>.</li>
          </ol>
          The tools come from the course's <Link to={`/course/${oid}/tools`}>tools and weights</Link>. University results and the exit survey are on the results step.
        </div>
      </details>
      {!d.hasCos && <p className="notice info">Enter the COs first under <Link to={`/course/${oid}/details`}>Details &amp; COs</Link>; every question is tagged to a CO.</p>}
      {d.marks.remarks && d.marks.status === 'returned' && <div className="notice error">Reviewer's note on the marks: {d.marks.remarks}</div>}
      <Messages list={msgs} />
      <div className="toolsecs">
      {d.leaves.map((l) => {
        const rows = d.assessments.filter((a) => a.componentKey === l.key);
        const min = Number(l.min ?? 1);
        const canAdd = d.canCourse && d.hasCos && (!rows.length || l.multiple);
        return (
          <section className={`toolsec ${rows.length + (canAdd ? 1 : 0) > 1 ? 'wide' : ''}`} key={l.key}>
            <div className="toolsec-head">
              <div>
                <h2>{l.label}</h2>
                <span className="crumb">{l.path.join(' › ')} · weight {l.weight}{l.multiple ? ', shared by all of them' : ''}</span>
              </div>
              <div className="right">
                {min > 0 && (
                  <span className={`req ${rows.length >= min ? 'done' : ''}`} title={`Required: ${l.multiple ? `at least ${min}` : 'yes'}`}>
                    {Array.from({ length: Math.max(min, rows.length) }, (_, i) => <i key={i} className={i < rows.length ? 'on' : ''} />)}
                    {rows.length >= min ? 'Done' : `${rows.length} of ${min} required`}
                  </span>
                )}
              </div>
            </div>
            {(rows.length > 0 || canAdd) ? (
              <div className="atiles">
                {rows.map((a) => <ATile key={a._id} a={a} d={d} oid={oid} q={q} onDelete={del} />)}
                {canAdd && <AddTile leaf={l} count={rows.length} onAdd={add} multi={d.multi} />}
              </div>
            ) : <p className="muted">Not added yet.</p>}
          </section>
        );
      })}
      </div>
      {d.assessments.length > 0 && (
        <Link className="linkcard" to={`/course/${oid}/assess/internal${q}`}>
          <span className="ico"><Icon name="sheet" /></span>
          <div><b>Internal marks sheet</b><small>Attendance, each assessment converted to its internal mark (experiments by their method, lab test, papers), grace and the total.</small></div>
          <span className="go">→</span>
        </Link>
      )}
      {!d.leaves.length && <p className="notice info">This category has no mark-based tools. Ask the admin to check the category's tools and weights.</p>}
      {(d.canCourse || d.canDiv) && d.leaves.length > 0 && (
        <div className="actbar">
          <button type="button" className="btn primary" disabled={busy} onClick={complete}>Mark complete and continue</button>
          <span className="muted">{d.canCourse && d.canDiv ? `Completes the set-up and ${d.multi ? `division ${d.div}'s` : 'the'} marks.` : (d.canCourse ? 'Completes the set-up of the assessments.' : `Completes the marks of division ${d.div}.`)} Every required tool above needs its assessments.</span>
        </div>
      )}
    </>
  );
}
