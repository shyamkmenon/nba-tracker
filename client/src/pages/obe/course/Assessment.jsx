// One assessment (course/assessment.php): name and date; LMS upload → check the file → save marks;
// the questions (CO, max mark, choice group); per-division CO values and the result per question.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';
import RubricAssessment from './RubricAssessment.jsx';
import TemplateButton from '../../../components/TemplateButton.jsx';
import QuestionPaper from '../../../components/obe/QuestionPaper.jsx';
import { Icon, SecHead, Gauge, levelOf } from '../../../components/obe/CourseUI.jsx';

const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'];
const num = (v) => (v === null || v === undefined || v === '' ? '' : String(Math.round(Number(v) * 100) / 100));
const f2 = (v) => (v === null || v === undefined ? '–' : Number(v).toFixed(2));
const blankRow = (k) => ({ key: k, id: '', header: '', qno: '', option: '', cos: [], max: '', group: '', include: true, remove: false });
const optionOf = (qno) => { const m = /^\d+/.exec(qno); return m ? m[0] : qno; };

/** The editable question table (question_table in the PHP page). */
function QuestionTable({ rows, setRows, coCount, preview, ro, allowedCos = null }) {
  const off = (c) => allowedCos !== null && !allowedCos.includes(c);   // a CO the coordinator did not fix for this assessment
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleCo = (i, c) => set(i, { cos: rows[i].cos.includes(c) ? rows[i].cos.filter((x) => x !== c) : [...rows[i].cos, c].sort((a, b) => a - b) });
  return (
    <div className="table-wrap" style={{ boxShadow: 'none' }}>
      <table className="qedit">
        <thead><tr>
          {preview && <><th className="c">Use</th><th>Column heading in the file</th></>}
          <th>Question</th><th title="Main question number; Q7a and Q7b are both option 7">Option</th>
          <th>COs</th>
          <th>Max mark</th><th title="Questions in the same group are alternatives, e.g. Q7 OR Q8">Choice group</th>{!preview && <th className="c">Remove</th>}
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className={[preview && (!r.cos.length || !Number(r.max)) ? 'warnrow' : '', r.remove ? 'rm' : '', !r.id && !preview && !r.qno ? 'blank' : ''].join(' ')}>
              {preview && <><td className="c"><input type="checkbox" className="tick" aria-label={`Use ${r.header}`} checked={r.include} onChange={(e) => set(i, { include: e.target.checked })} /></td><td style={{ fontSize: 13 }}>{r.header}</td></>}
              <td><input aria-label="Question number" disabled={ro} value={r.qno} placeholder="Q" style={{ width: 70 }} onChange={(e) => set(i, { qno: e.target.value })} /></td>
              <td><input aria-label="Option" disabled={ro} value={r.option} placeholder={optionOf(r.qno.replace(/\s+/g, '').toLowerCase())} style={{ width: 58 }} onChange={(e) => set(i, { option: e.target.value })} /></td>
              <td><div className="cotoggles">{Array.from({ length: coCount }, (_, c) => (
                <label key={c} className="cotog" title={off(c + 1) ? 'Not one of the COs fixed for this assessment' : undefined}>
                  <input type="checkbox" aria-label={`CO${c + 1}`} disabled={ro || (off(c + 1) && !r.cos.includes(c + 1))} checked={r.cos.includes(c + 1)} onChange={() => toggleCo(i, c + 1)} /><span>CO{c + 1}</span>
                </label>
              ))}</div></td>
              <td><input aria-label="Max mark" type="number" step="0.5" min="0" disabled={ro} value={r.max} style={{ width: 80 }} onChange={(e) => set(i, { max: e.target.value })} /></td>
              <td><select aria-label="Choice group" disabled={ro} value={r.group} onChange={(e) => set(i, { group: e.target.value })}><option value="">— none —</option>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></td>
              {!preview && <td className="c">{r.id && <input type="checkbox" className="tick" aria-label="Remove" disabled={ro} checked={r.remove} onChange={(e) => set(i, { remove: e.target.checked })} />}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupInputs({ answers, setAnswers, ro, rows }) {
  const used = GROUPS.filter((g) => rows.some((r) => r.group === g && !r.remove));
  if (!used.length) return null;
  return (
    <div className="grpline"><b>Choice groups</b> · students answer
      {used.map((g) => <label key={g}>group {g}: <input type="number" min="1" max="5" disabled={ro} value={answers[g] ?? 1} onChange={(e) => setAnswers({ ...answers, [g]: e.target.value })} /></label>)}
      option(s). Example: "Answer either Q7 or Q8" → put all parts of Q7 and Q8 in group A, and A = 1.
    </div>
  );
}

function FirstStudents({ p }) {
  return (
    <>
      <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>First students in the file</h3>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="grid-tbl" style={{ fontSize: 13 }}>
          <thead><tr><th>{p.idColumn || 'ID'}</th><th>Name</th>{p.questions.map((q) => <th key={q.col} className="c">Q{q.qno}</th>)}</tr></thead>
          <tbody>{p.first.map((s, i) => <tr key={i}><td>{s.reg_no}</td><td>{s.name}</td>{p.questions.map((q) => <td key={q.col} className="c">{s.marks[q.col] === null ? <span className="muted">–</span> : s.marks[q.col]}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

/** A CO value with its level colour. */
function LvVal({ v, strong }) {
  if (v === null || v === undefined) return <span className="lvpill na">–</span>;
  return <span className={`lvpill l${levelOf(v)}`} style={strong ? { minWidth: 46 } : { minWidth: 46, fontWeight: 700 }}>{f2(v)}</span>;
}

/** % of students achieving each question, as bars coloured by level, with the level lines. */
function QChart({ S, rules }) {
  const [l3, l2, l1] = rules.levels.map(Number);
  return (
    <div className="qchart">
      <div className="qplot">
        {[[100, 'top'], [l3, ''], [l2, ''], [l1, '']].map(([y, c]) => <div key={y} className={`ref ${c}`} style={{ bottom: `${y}%` }}><span>{y}%</span></div>)}
        {S.items.map((r) => {
          const na = !r.attempted;
          return (
            <div key={r.item._id} className={`qbar ${na ? 'na' : `l${r.level}`}`} tabIndex={0} aria-label={`Q${r.item.qno}: ${na ? 'nobody attempted it' : `${r.pct}% achieved, level ${r.level}`}`}>
              {!na && <span className="v">{r.pct}</span>}
              <div className="fill" style={{ height: na ? undefined : `${Math.max(1, r.pct)}%` }} />
              <div className="tip"><b>Q{r.item.qno}</b> · {r.item.cos.map((c) => `CO${c}`).join(', ')}<br />
                {na ? 'Nobody attempted it' : <>{r.achieved} of {r.attempted} achieved ({r.pct}%)<br />Cut-off {r.cutoff ?? rules.target_pct}% of {num(r.item.maxMarks)} marks<br />Level {r.level}</>}</div>
            </div>
          );
        })}
      </div>
      <div className="qaxis">{S.items.map((r) => <div key={r.item._id}><b>Q{r.item.qno}</b><small>{r.item.cos.map((c) => `CO${c}`).join(',')}</small></div>)}</div>
      <div className="qlegend">
        {[0, 1, 2, 3].map((l) => <span key={l}><i style={{ background: `var(--l${l})` }} />Level {l}</span>)}
        <span><i style={{ background: 'repeating-linear-gradient(135deg, var(--line) 0 3px, transparent 3px 6px)', border: '1px dashed var(--line)' }} />Not attempted</span>
      </div>
    </div>
  );
}

/** "Check the file before saving" (the preview part of assessment.php). */
function Preview({ p, d, oid, aid, onDone, onCancel }) {
  const a = d.assessment;
  const [map, setMap] = useState(p.map);
  const [rows, setRows] = useState(p.rows.map((r) => ({ ...r, max: r.max ? num(r.max) : '' })));
  const [answers, setAnswers] = useState(Object.fromEntries(GROUPS.map((g) => [g, 1])));
  const [replaceOk, setReplaceOk] = useState(false);
  const [open, setOpen] = useState(false);
  const { msgs, busy, save } = useSave();
  const send = (mode) => save(() => api(`/obe/offerings/${oid}/assess/${aid}/confirm`, { method: 'POST', body: { token: p.token, div: p.div || '', mode, map, rows, answers, replaceOk } }), onDone);
  const defineForm = (
    <>
      <QuestionTable rows={rows} setRows={setRows} coCount={d.coCount} preview ro={false} allowedCos={p.allowedCos} />
      <GroupInputs answers={answers} setAnswers={setAnswers} ro={false} rows={rows} />
    </>
  );
  return (
    <div className="card" style={{ borderColor: '#c9d8fb' }}>
      <h2>Check the file before saving: {p.name}</h2>
      <p className="muted" style={{ margin: 0 }}>Found <b>{p.questions.length}</b> question columns and <b>{p.studentCount}</b> students{d.multi && !p.questionsOnly && <> for <b>division {p.div}</b></>}.{p.questionsOnly ? ' Only the questions are read from this file; each division uploads its own marks.' : (d.multi && " Saving replaces only this division's marks; the other divisions are not touched.")}</p>
      <Messages list={msgs} />
      {p.warnings.length > 0 && <details><summary style={{ fontSize: 13 }}><b>{p.warningCount} note(s) about the file</b></summary><ul style={{ fontSize: 13 }}>{p.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Headings found on row {p.headerRow}. Students identified by: <b>{p.idColumn || 'name'}</b>.{p.ignored.length > 0 && ` Columns not used: ${p.ignored.join(', ')}.`}</p>
      {p.mode === 'match' ? (
        <>
          <p style={{ margin: 0 }}>The questions {a.mode === 'division' && d.multi ? `of division ${p.div} ` : ''}are already set up{p.canDefine ? '' : ' by the coordinator'}. Check which column of your file holds the marks of each question.</p>
          <table className="grid-tbl" style={{ maxWidth: 760 }}>
            <thead><tr><th>Question</th><th>CO</th><th>Max mark</th><th>Column in your file</th></tr></thead>
            <tbody>{d.items.map((it) => (
              <tr key={it._id} style={!map[it._id] ? { background: '#fff4e0' } : undefined}>
                <td><b>Q{it.qno}</b>{it.group && <span className="muted" style={{ fontSize: 12 }}> group {it.group}</span>}</td>
                <td>{it.cos.map((c) => `CO${c}`).join(', ')}</td><td>{num(it.maxMarks)}</td>
                <td><select aria-label={`Column for Q${it.qno}`} value={map[it._id] ?? ''} onChange={(e) => setMap({ ...map, [it._id]: e.target.value })}><option value="">— not in this file —</option>{p.questions.map((q) => <option key={q.col} value={q.col}>{q.label}</option>)}</select></td>
              </tr>
            ))}</tbody>
          </table>
          <FirstStudents p={p} />
          <div className="savebar"><button type="button" className="btn primary" disabled={busy} onClick={() => send('match')}>Save marks{d.multi ? ` of division ${p.div}` : ''}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
          {p.canDefine && (
            <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
              <summary><b>Or replace the questions with the ones in this file</b> <span className="muted" style={{ fontSize: 13 }}>{a.mode === 'division' ? `(division ${p.div} only)` : '(coordinator)'}</span></summary>
              {defineForm}
              {p.others.length > 0 && <p><label><input type="checkbox" checked={replaceOk} onChange={(e) => setReplaceOk(e.target.checked)} /> I understand that this removes the marks already loaded by division {p.others.join(', ')}; they will need to upload again.</label></p>}
              <div className="savebar"><button type="button" className="btn" disabled={busy} onClick={() => send('define')}>Replace questions and save marks</button></div>
            </details>
          )}
        </>
      ) : (
        <>
          {p.suggestNotes.length > 0 && <div className="notice info"><b>Choice questions suggested from the marks</b> (check them below and change if wrong):<br />{p.suggestNotes.map((n, i) => <span key={i}>{n}<br /></span>)}</div>}
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>{a.mode === 'division' && d.multi ? `This file sets up division ${p.div}'s own questions. Use only ${a.cos.map((c) => `CO${c}`).join(', ')}, the COs the coordinator fixed.` : 'This file sets up the common questions of the assessment for all divisions.'} Rows in orange are missing a CO or maximum mark. Untick "Use" to leave a column out.</p>
          {defineForm}
          <FirstStudents p={p} />
          <div className="savebar"><button type="button" className="btn primary" disabled={busy} onClick={() => send('define')}>{p.questionsOnly ? 'Save questions' : 'Save questions and marks'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
        </>
      )}
    </div>
  );
}

export default function Assessment() {
  const { aid } = useParams();
  const { oid, div, data: shell } = useCourse();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [meta, setMeta] = useState({ name: '', heldOn: '', weight: '', mode: 'common', cos: [], outOf: '' });
  const [rows, setRows] = useState([]);
  const [answers, setAnswers] = useState({});
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [showMeta, setShowMeta] = useState(false);
  const [over, setOver] = useState(false);
  const { msgs, setMsgs, busy, save } = useSave();
  const q = div ? `?div=${encodeURIComponent(div)}` : '';
  const load = () => api(`/obe/offerings/${oid}/assess/${aid}${q}`).then((r) => {
    setD(r);
    setMeta({ name: r.assessment.name, heldOn: r.assessment.heldOn ? r.assessment.heldOn.slice(0, 10) : '', weight: r.assessment.weight ?? '', mode: r.assessment.mode, cos: r.assessment.cos, outOf: r.assessment.outOf ?? '' });
    const ro = !r.canQuestions;
    const have = r.items.map((it) => ({ key: `i${it._id}`, id: it._id, header: '', qno: it.qno, option: it.optionNo, cos: it.cos, max: num(it.maxMarks), group: it.group || '', include: true, remove: false }));
    setRows(ro ? have : [...have, ...Array.from({ length: r.items.length ? 2 : 8 }, (_, i) => blankRow(`n${i}`))]);
    setAnswers(r.answers);
  }).catch((e) => setErr(e.message));
  useEffect(() => { setPreview(null); load(); }, [oid, aid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err} <Link to={`/course/${oid}/assess`}>All assessments</Link></div>;
  if (!d) return <div className="empty">Loading…</div>;
  if (d.assessment.kind === 'rubric') return <RubricAssessment d={d} reload={load} />;
  const a = d.assessment;
  const ro = !d.canQuestions;                      // may change the questions shown here
  const roMeta = !d.canCourse;                     // name, date, weight, COs: the coordinator
  const perDiv = a.mode === 'division';
  const questionsOnly = !d.canDiv && d.canCourse && !perDiv;   // a coordinator who teaches no division sets the common paper from a file
  const allowed = perDiv ? a.cos : null;
  async function uploadFile(e) {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', file); fd.append('div', d.div || '');
    if (!file) return;
    try { setMsgs([]); const r = await api(`/obe/offerings/${oid}/assess/${aid}/upload`, { method: 'POST', form: fd }); setPreview(r.preview); e.target.reset(); setFile(null); }
    catch (x) { setMsgs([{ t: 'error', m: x.message }]); }
  }
  const saveMeta = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/assess/${aid}`, { method: 'PATCH', body: { ...meta, weight: meta.weight === '' ? null : meta.weight, outOf: meta.outOf === '' ? null : meta.outOf, cos: d.multi && meta.mode === 'division' ? meta.cos : undefined, mode: d.multi ? meta.mode : undefined } }), load); };
  const saveItems = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/items`, { method: 'PUT', body: { rows, answers, div: d.div || '' } }), load);
  const toggleMetaCo = (c) => setMeta({ ...meta, cos: meta.cos.includes(c) ? meta.cos.filter((x) => x !== c) : [...meta.cos, c].sort((x, y) => x - y) });
  const verify = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/verify`, { method: 'POST', body: { div: d.div || '' } }), load);
  const blank = () => downloadFile(`/obe/offerings/${oid}/assess/${aid}/template.csv${q}`, `${shell.offering.code}_${a.name}${d.multi ? `_div${d.div}` : ''}_marks.csv`.replace(/[^\w.-]+/g, '_')).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const S = d.summary;
  const coVals = d.multi && d.all ? d.all : S?.co;
  const STATUS = { draft: ['not_started', 'Draft'], configured: ['in_progress', 'Questions set'], marks_loaded: ['submitted', 'Marks loaded'], verified: ['approved', 'Checked'] };
  const [stc, stl] = STATUS[a.status] || ['not_started', a.status];
  return (
    <>
      <div className="hero">
        <div className="ahero">
          <div className="info">
            <Link className="back" to={`/course/${oid}/assess${q}`}><Icon name="arrowLeft" size={15} />All assessments</Link>
            <h2>{a.name}</h2>
            <div className="meta">
              <span className="chip">{stl}</span>
              {a.heldOn && <span className="chip">{new Date(a.heldOn).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>}
              {d.multi && <span className="chip">{perDiv ? 'Questions per division' : 'Common paper'}</span>}
              <span className="chip">{d.items.length} questions · max {a.maxTotal !== null && a.maxTotal !== undefined ? num(a.maxTotal) : '—'}</span>
              {a.weight !== null && a.weight !== undefined && <span className="chip">Weight {a.weight}</span>}
              {a.outOf ? <span className="chip">Internal mark /{a.outOf}</span> : null}
            </div>
            <div className="pills">
              <button type="button" className="btn small" onClick={() => setShowMeta(!showMeta)} aria-expanded={showMeta}><Icon name="settings" size={16} />{roMeta ? 'Details' : 'Settings'}</button>
              {S && <a className="btn small" href="#result"><Icon name="chart" size={16} />Result</a>}
              <a className="btn small" href="#questions"><Icon name="list" size={16} />Questions</a>
            </div>
          </div>
          {coVals && (
            <div className="cos" aria-label={`CO attainment in this assessment${d.multi && d.all ? ', all divisions' : ''}`}>
              {Object.entries(coVals).map(([c, v]) => <Gauge key={c} label={`CO${c}`} value={v} />)}
            </div>
          )}
        </div>
        {coVals && <span className="sub">Rings: each CO's attainment in this assessment (average level of its questions, out of 3){d.multi && d.all ? ', all divisions together' : ''}.</span>}
      </div>

      {showMeta && (
        <form className="card" onSubmit={saveMeta}>
          <SecHead icon="settings" title="Assessment details">{roMeta ? 'Set by the course coordinator.' : 'Name, date, weight and the internal mark this assessment is converted to.'}</SecHead>
          <div className="formgrid">
            <label className="field">Name<input disabled={roMeta} value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></label>
            <label className="field">Date held<input type="date" disabled={roMeta} value={meta.heldOn} onChange={(e) => setMeta({ ...meta, heldOn: e.target.value })} /></label>
            <label className="field" title="Leave blank to share the tool's weight equally among its assessments">Weight (optional)<input type="number" step="0.01" min="0" max="1" disabled={roMeta} value={meta.weight} placeholder="tool's share" onChange={(e) => setMeta({ ...meta, weight: e.target.value })} /></label>
            <label className="field" title="For the internal marks sheet: the mark this paper is converted to (e.g. 12.5 or 7.5). Leave blank if it does not count in the internal marks.">Internal mark (converted to)<input type="number" step="0.5" min="0" disabled={roMeta} value={meta.outOf} placeholder="not counted" onChange={(e) => setMeta({ ...meta, outOf: e.target.value })} /></label>
            {d.multi && (
              <label className="field">Questions set by
                <select disabled={roMeta} value={meta.mode} onChange={(e) => setMeta({ ...meta, mode: e.target.value })}>
                  <option value="common">Coordinator: one common paper</option>
                  <option value="division">Each division (on fixed COs)</option>
                </select>
              </label>
            )}
            {d.multi && meta.mode === 'division' && (
              <fieldset className="field wide" style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>COs this assessment addresses</legend>
                <div className="cotoggles">{Array.from({ length: d.coCount }, (_, c) => <label key={c} className="cotog"><input type="checkbox" disabled={roMeta} checked={meta.cos.includes(c + 1)} onChange={() => toggleMetaCo(c + 1)} /><span>CO{c + 1}</span></label>)}</div>
              </fieldset>
            )}
          </div>
          {!roMeta && <div className="pills"><button type="submit" className="btn primary">Save details</button><button type="button" className="btn" onClick={() => setShowMeta(false)}>Close</button></div>}
        </form>
      )}
      {d.multi && perDiv && <p className="notice info">Each division sets its own questions for this assessment, using only {a.cos.length ? a.cos.map((c) => `CO${c}`).join(', ') : 'the COs the coordinator fixes'}. For attainment, all divisions are taken together as one class: each student is counted on the questions of their own division.</p>}
      <Messages list={msgs} />

      {preview ? (
        <Preview p={preview} d={d} oid={oid} aid={aid} onCancel={() => setPreview(null)} onDone={async (r) => { setPreview(null); await load(); setMsgs(r.messages); }} />
      ) : (
        <>
          {((d.canDiv && (d.items.length > 0 || d.canQuestions)) || questionsOnly) && (
            <form className="card" onSubmit={uploadFile}>
              <SecHead icon="upload" title={`${questionsOnly ? 'Set up the common questions from an LMS file' : (d.myUpload ? 'Upload a corrected marks file' : 'Upload the marks file from the LMS')}${d.multi && !questionsOnly ? ` · division ${d.div}` : ''}`}
                actions={<TemplateButton name="lms-marks" query={`cos=${d.coCount}`} label="Example file (CSV)" />}>
                {questionsOnly ? 'You do not teach a division of this course, so only the questions (numbers, COs, maximum marks) are read from the file. Each division\'s faculty uploads its own marks.'
                  : d.myUpload ? `Loaded ${new Date(d.myUpload.uploadedAt).toLocaleString('en-IN')} by ${d.myUpload.by || '—'}, ${d.myUpload.students} students. A new file replaces this division's marks.`
                    : 'The question-wise mark report exactly as the LMS gives it.'}
              </SecHead>
              <label className={`dropzone ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}>
                <span className="ico"><Icon name="upload" size={22} /></span>
                <b>{file ? 'Ready to check' : 'Drop the .xlsx or .csv file here, or click to choose'}</b>
                {file ? <span className="file"><Icon name="file" size={15} />{file.name}</span>
                  : <small>Each question heading holds the number, maximum mark and CO, as the LMS writes them: <code>1. (3.00) CO1</code>. Title rows are skipped and choice questions are suggested.</small>}
                <input type="file" accept=".xlsx,.csv" aria-label="Marks file" onChange={(e) => setFile(e.target.files[0] || null)} />
              </label>
              <div className="pills" style={{ alignItems: 'center' }}>
                <button type="submit" className="btn primary" disabled={!file}>Upload and check</button>
                {file && <button type="button" className="btn" onClick={() => setFile(null)}>Clear</button>}
                {d.items.length > 0 && <button type="button" className="btn link" onClick={blank}>Download a blank CSV with these questions and the class list</button>}
                <span className="muted">Anything the app cannot read, you can fix on the next screen.</span>
              </div>
            </form>
          )}
          {d.noQuestions && !d.canQuestions && !questionsOnly && <p className="notice info">{d.noQuestions}</p>}

          <QuestionPaper oid={oid} aid={aid} div={d.div} />

          {d.multi && d.byDivision && (
            <div className="card">
              <SecHead icon="users" title="Divisions">Each division's marks and its CO attainment in this assessment. The last row takes all students together as one class.</SecHead>
              <div className="table-wrap" style={{ boxShadow: 'none' }}>
                <table className="ntbl divtbl">
                  <thead><tr><th>Division</th><th style={{ textAlign: 'left' }}>Faculty</th>{perDiv && <th>Own questions</th>}<th>Marks</th>{Array.from({ length: d.coCount }, (_, c) => <th key={c}>CO{c + 1}</th>)}</tr></thead>
                  <tbody>
                    {d.byDivision.map((r) => (
                      <tr key={r.letter}>
                        <td className={r.letter === d.div ? 'me' : ''}><span className="dv ok" style={{ background: r.letter === d.div ? 'var(--accent)' : undefined, color: r.letter === d.div ? '#fff' : undefined }}>{r.letter}</span></td>
                        <td style={{ textAlign: 'left' }}>{r.faculty || '—'}</td>{perDiv && <td>{r.questions || <span className="st st-not_started">none</span>}</td>}
                        <td>{r.students !== null ? `${r.students} students` : <span className="st st-not_started">Not loaded</span>}</td>
                        {Array.from({ length: d.coCount }, (_, c) => <td key={c}><LvVal v={r.co?.[c + 1] ?? null} /></td>)}
                      </tr>
                    ))}
                    {d.all && <tr><td><b>All</b></td><td colSpan={perDiv ? 3 : 2} className="muted" style={{ textAlign: 'left' }}>All students together</td>{Array.from({ length: d.coCount }, (_, c) => <td key={c}><LvVal v={d.all[c + 1] ?? null} strong /></td>)}</tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {S && (
            <div className="card" id="result">
              <SecHead icon="chart" title={`Result per question${d.multi ? `, division ${d.div}` : ''}`}
                actions={<>{d.canDiv && a.status === 'marks_loaded' && <button type="button" className="btn small" onClick={verify}><Icon name="check" size={16} />I have checked this</button>}
                  {a.status === 'verified' && <span className="st st-approved">Checked</span>}</>}>
                {S.students} students. The bar is the % of students who attempted the question and scored at least its CO's cut-off. The dashed lines are the levels.
              </SecHead>
              <QChart S={S} rules={d.rules} />
              <details>
                <summary className="muted" style={{ cursor: 'pointer', fontWeight: 600 }}>Show the numbers</summary>
                <div className="table-wrap" style={{ boxShadow: 'none', marginTop: 8 }}>
                  <table className="ntbl">
                    <thead><tr><th>Question</th>{S.items.map((r) => <th key={r.item._id}>Q{r.item.qno}{r.item.group && <div style={{ fontSize: 10.5, fontWeight: 500 }}>group {r.item.group}</div>}</th>)}</tr></thead>
                    <tbody>
                      <tr><td>CO</td>{S.items.map((r) => <td key={r.item._id}>{r.item.cos.map((c) => `CO${c}`).join(', ')}</td>)}</tr>
                      <tr><td>Max mark</td>{S.items.map((r) => <td key={r.item._id}>{num(r.item.maxMarks)}</td>)}</tr>
                      <tr><td>Cut-off</td>{S.items.map((r) => <td key={r.item._id}>{r.cutoff ?? d.rules.target_pct}%</td>)}</tr>
                      <tr><td>Attempted</td>{S.items.map((r) => <td key={r.item._id}>{r.attempted}</td>)}</tr>
                      <tr><td>Achieved</td>{S.items.map((r) => <td key={r.item._id}>{r.achieved}</td>)}</tr>
                      <tr><td>% of students</td>{S.items.map((r) => <td key={r.item._id}>{r.attempted ? r.pct : '–'}</td>)}</tr>
                      <tr><td>Level</td>{S.items.map((r) => <td key={r.item._id}><span className={`lvpill ${r.level === null ? 'na' : `l${r.level}`}`}>{r.level === null ? '–' : r.level}</span></td>)}</tr>
                    </tbody>
                  </table>
                </div>
              </details>
              <div>
                <h3 style={{ fontSize: 14, margin: '4px 0 10px' }}>CO attainment in this assessment{d.multi ? `, division ${d.div}` : ''} <span className="muted" style={{ fontWeight: 400 }}>· the average level of its questions</span></h3>
                <div className="pills">{Object.entries(S.co).map(([c, v]) => <Gauge key={c} label={`CO${c}`} value={v} />)}</div>
              </div>
            </div>
          )}

          <div className="card" id="questions">
            <SecHead icon="list" title={`${d.items.length ? 'Questions' : 'Or set up the questions by hand'}${perDiv && d.multi ? ` of division ${d.div}` : ''}`}>
              {ro ? (perDiv ? `Only division ${d.div}'s faculty member sets these questions.` : 'The coordinator sets the questions of this common paper.') + ' ' : ''}
              {d.items.length
                ? 'Correct a CO, maximum mark or choice group here; stored marks are kept. Empty rows at the end add new questions (they have no marks until you upload a file).'
                : 'Enter each question or rubric part, save, then download a blank CSV with these columns and the class list, fill it in Excel, and upload it above.'}
            </SecHead>
            <QuestionTable rows={rows} setRows={setRows} coCount={d.coCount} preview={false} ro={ro} allowedCos={allowed} />
            <GroupInputs answers={answers} setAnswers={setAnswers} ro={ro} rows={rows} />
            {!ro && (
              <div className="actbar">
                <button type="button" className="btn primary" disabled={busy} onClick={saveItems}>Save questions</button>
                <button type="button" className="btn" onClick={() => setRows([...rows, blankRow(`n${Date.now()}`)])}>Add a row</button>
                <span className="grow" />
                {d.items.length > 0 && <button type="button" className="btn small" onClick={blank}>Blank CSV for these questions</button>}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
