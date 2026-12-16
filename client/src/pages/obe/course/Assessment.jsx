// One assessment (course/assessment.php): name and date; LMS upload → check the file → save marks;
// the questions (CO, max mark, choice group); per-division CO values and the result per question.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';
import RubricAssessment from './RubricAssessment.jsx';
import TemplateButton from '../../../components/TemplateButton.jsx';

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
    <div className="table-wrap" style={{ border: 0 }}>
      <table className="grid-tbl">
        <thead><tr>
          {preview && <><th>Use</th><th>Column heading in the file</th></>}
          <th>Question no.</th><th title="Main question number; Q7a and Q7b are both option 7">Option</th>
          {Array.from({ length: coCount }, (_, c) => <th key={c} className="c" style={off(c + 1) ? { color: '#b0b6bf' } : undefined} title={off(c + 1) ? 'Not one of the COs fixed for this assessment' : undefined}>CO{c + 1}</th>)}
          <th>Max mark</th><th title="Questions in the same group are alternatives, e.g. Q7 OR Q8">Choice group</th>{!preview && <th>Remove</th>}
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} style={preview && (!r.cos.length || !Number(r.max)) ? { background: '#fff4e0' } : undefined}>
              {preview && <><td className="c"><input type="checkbox" aria-label={`Use ${r.header}`} checked={r.include} onChange={(e) => set(i, { include: e.target.checked })} /></td><td style={{ fontSize: 13 }}>{r.header}</td></>}
              <td><input aria-label="Question number" disabled={ro} value={r.qno} style={{ width: 70, height: 34 }} onChange={(e) => set(i, { qno: e.target.value })} /></td>
              <td><input aria-label="Option" disabled={ro} value={r.option} placeholder={optionOf(r.qno.replace(/\s+/g, '').toLowerCase())} style={{ width: 54, height: 34 }} onChange={(e) => set(i, { option: e.target.value })} /></td>
              {Array.from({ length: coCount }, (_, c) => <td key={c} className="c"><input type="checkbox" className="tick" aria-label={`CO${c + 1}`} disabled={ro || (off(c + 1) && !r.cos.includes(c + 1))} checked={r.cos.includes(c + 1)} onChange={() => toggleCo(i, c + 1)} /></td>)}
              <td><input aria-label="Max mark" type="number" step="0.5" min="0" disabled={ro} value={r.max} style={{ width: 74, height: 34 }} onChange={(e) => set(i, { max: e.target.value })} /></td>
              <td><select aria-label="Choice group" disabled={ro} value={r.group} onChange={(e) => set(i, { group: e.target.value })}><option value="">— none —</option>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></td>
              {!preview && <td className="c">{r.id && <input type="checkbox" aria-label="Remove" disabled={ro} checked={r.remove} onChange={(e) => set(i, { remove: e.target.checked })} />}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupInputs({ answers, setAnswers, ro }) {
  return (
    <p className="muted" style={{ fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: 0 }}>Students answer
      {GROUPS.map((g) => <label key={g}>group {g}: <input type="number" min="1" max="5" disabled={ro} value={answers[g] ?? 1} style={{ width: 52 }} onChange={(e) => setAnswers({ ...answers, [g]: e.target.value })} /></label>)}
      option(s). Example: "Answer either Q7 or Q8" → put all parts of Q7 and Q8 in group A, and A = 1.
    </p>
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
      <GroupInputs answers={answers} setAnswers={setAnswers} ro={false} />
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
    try { setMsgs([]); const r = await api(`/obe/offerings/${oid}/assess/${aid}/upload`, { method: 'POST', form: fd }); setPreview(r.preview); e.target.reset(); setFile(null); }
    catch (x) { setMsgs([{ t: 'error', m: x.message }]); }
  }
  const saveMeta = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/assess/${aid}`, { method: 'PATCH', body: { ...meta, weight: meta.weight === '' ? null : meta.weight, outOf: meta.outOf === '' ? null : meta.outOf, cos: d.multi && meta.mode === 'division' ? meta.cos : undefined, mode: d.multi ? meta.mode : undefined } }), load); };
  const saveItems = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/items`, { method: 'PUT', body: { rows, answers, div: d.div || '' } }), load);
  const toggleMetaCo = (c) => setMeta({ ...meta, cos: meta.cos.includes(c) ? meta.cos.filter((x) => x !== c) : [...meta.cos, c].sort((x, y) => x - y) });
  const verify = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/verify`, { method: 'POST', body: { div: d.div || '' } }), load);
  const blank = () => downloadFile(`/obe/offerings/${oid}/assess/${aid}/template.csv${q}`, `${shell.offering.code}_${a.name}${d.multi ? `_div${d.div}` : ''}_marks.csv`.replace(/[^\w.-]+/g, '_')).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const S = d.summary;
  return (
    <>
      <p style={{ margin: 0 }}><Link to={`/course/${oid}/assess${q}`}>← All assessments</Link></p>
      <form className="card pills" style={{ alignItems: 'end', padding: '12px 16px' }} onSubmit={saveMeta}>
        <label className="field">Name<input disabled={roMeta} value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></label>
        <label className="field">Date held<input type="date" disabled={roMeta} value={meta.heldOn} onChange={(e) => setMeta({ ...meta, heldOn: e.target.value })} /></label>
        <label className="field" title="Leave blank to share the tool's weight equally among its assessments">Weight (optional)<input type="number" step="0.01" min="0" max="1" disabled={roMeta} value={meta.weight} placeholder="tool's share" style={{ width: 120 }} onChange={(e) => setMeta({ ...meta, weight: e.target.value })} /></label>
        <label className="field" title="For the internal marks sheet: the mark this paper is converted to (e.g. 12.5 or 7.5). Leave blank if it does not count in the internal marks.">Internal mark (converted to)<input type="number" step="0.5" min="0" disabled={roMeta} value={meta.outOf} placeholder="not counted" style={{ width: 130 }} onChange={(e) => setMeta({ ...meta, outOf: e.target.value })} /></label>
        {d.multi && (
          <label className="field">Questions set by
            <select disabled={roMeta} value={meta.mode} onChange={(e) => setMeta({ ...meta, mode: e.target.value })}>
              <option value="common">Coordinator: one common paper</option>
              <option value="division">Each division (on fixed COs)</option>
            </select>
          </label>
        )}
        {d.multi && meta.mode === 'division' && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontSize: 13 }}>COs this assessment addresses</legend>
            <div className="pills">{Array.from({ length: d.coCount }, (_, c) => <label key={c} style={{ fontSize: 14 }}><input type="checkbox" disabled={roMeta} checked={meta.cos.includes(c + 1)} onChange={() => toggleMetaCo(c + 1)} /> CO{c + 1}</label>)}</div>
          </fieldset>
        )}
        {!roMeta && <button type="submit" className="btn">Save</button>}
        <span className="muted" style={{ fontSize: 13 }}>Maximum total{perDiv && d.multi ? `, division ${d.div}` : ''}: {a.maxTotal !== null && a.maxTotal !== undefined ? num(a.maxTotal) : '—'}</span>
      </form>
      {d.multi && perDiv && <p className="notice info" style={{ margin: 0 }}>Each division sets its own questions for this assessment, using only {a.cos.length ? a.cos.map((c) => `CO${c}`).join(', ') : 'the COs the coordinator fixes'}. For attainment, all divisions are taken together as one class: each student is counted on the questions of their own division.</p>}
      <Messages list={msgs} />

      {preview ? (
        <Preview p={preview} d={d} oid={oid} aid={aid} onCancel={() => setPreview(null)} onDone={async (r) => { setPreview(null); await load(); setMsgs(r.messages); }} />
      ) : (
        <>
          {((d.canDiv && (d.items.length > 0 || d.canQuestions)) || questionsOnly) && (
            <form className="card" onSubmit={uploadFile}>
              <h2>{questionsOnly ? 'Set up the common questions from an LMS file' : (d.myUpload ? 'Upload a corrected marks file' : 'Upload the marks file from the LMS')}{d.multi && !questionsOnly ? ` – division ${d.div}` : ''}</h2>
              {questionsOnly && <p className="muted" style={{ fontSize: 13, margin: 0 }}>You do not teach a division of this course, so only the questions (numbers, COs, maximum marks) are read from the file. Each division's faculty uploads its own marks.</p>}
              {d.myUpload && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Loaded {new Date(d.myUpload.uploadedAt).toLocaleString('en-IN')} by {d.myUpload.by || '—'}, {d.myUpload.students} students. A new file replaces this division's marks.</p>}
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>Upload the question-wise mark report exactly as the LMS gives it (.xlsx or .csv). Each question heading should contain the question number, maximum mark and CO, as the LMS writes them: <code>1. (3.00) CO1</code>. Title rows at the top are skipped, and choice questions are suggested automatically. Anything the app cannot read, you can fix on the next screen.
                {d.items.length > 0 && <> You can also <button type="button" className="btn link" onClick={blank}>download a blank CSV</button> with these questions and the class list.</>}</p>
              <div className="pills" style={{ alignItems: 'center' }}><input type="file" accept=".xlsx,.csv" required aria-label="Marks file" onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Upload and check</button><TemplateButton name="lms-marks" query={`cos=${d.coCount}`} label="Example file (CSV)" /></div>
            </form>
          )}
          {d.noQuestions && !d.canQuestions && !questionsOnly && <p className="notice info">{d.noQuestions}</p>}

          {d.multi && d.byDivision && (
            <div className="card">
              <h2>Divisions</h2>
              <table className="grid-tbl" style={{ maxWidth: 860 }}>
                <thead><tr><th>Division</th><th>Faculty</th>{perDiv && <th>Own questions</th>}<th>Marks</th>{Array.from({ length: d.coCount }, (_, c) => <th key={c} className="c">CO{c + 1}</th>)}</tr></thead>
                <tbody>
                  {d.byDivision.map((r) => (
                    <tr key={r.letter} className={r.letter === d.div ? 'sum' : ''}>
                      <td className="c"><b>{r.letter}</b></td><td>{r.faculty || '—'}</td>{perDiv && <td className="c">{r.questions || <span className="st st-not_started">none</span>}</td>}
                      <td>{r.students !== null ? `${r.students} students` : <span className="st st-not_started">Not loaded</span>}</td>
                      {Array.from({ length: d.coCount }, (_, c) => <td key={c} className="c">{f2(r.co?.[c + 1] ?? null)}</td>)}
                    </tr>
                  ))}
                  {d.all && <tr><td className="c"><b>All</b></td><td colSpan={perDiv ? 3 : 2} className="muted" style={{ fontSize: 13 }}>All students together (one class)</td>{Array.from({ length: d.coCount }, (_, c) => <td key={c} className="val">{f2(d.all[c + 1] ?? null)}</td>)}</tr>}
                </tbody>
              </table>
            </div>
          )}

          {S && (
            <div className="card">
              <div className="page-head" style={{ alignItems: 'center' }}>
                <h2>Result per question{d.multi ? `, division ${d.div}` : ''} ({S.students} students)</h2>
                {d.canDiv && a.status === 'marks_loaded' && <button type="button" className="btn small" onClick={verify}>I have checked this</button>}
                {a.status === 'verified' && <span className="st st-approved">Checked</span>}
              </div>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>Achieved = scored at least {d.rules.target_pct}% of the question's marks. % is out of the students who attempted it. Level: ≥{d.rules.levels[0]}% → 3, ≥{d.rules.levels[1]}% → 2, ≥{d.rules.levels[2]}% → 1, else 0.</p>
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="grid-tbl">
                  <tbody>
                    <tr><th>Question</th>{S.items.map((r) => <th key={r.item._id} className="c">Q{r.item.qno}{r.item.group && <div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>group {r.item.group}</div>}</th>)}</tr>
                    <tr><td>CO</td>{S.items.map((r) => <td key={r.item._id} className="c">{r.item.cos.map((c) => `CO${c}`).join(',')}</td>)}</tr>
                    <tr><td>Max mark</td>{S.items.map((r) => <td key={r.item._id} className="c">{num(r.item.maxMarks)}</td>)}</tr>
                    <tr><td>Attempted</td>{S.items.map((r) => <td key={r.item._id} className="c">{r.attempted}</td>)}</tr>
                    <tr><td>Achieved</td>{S.items.map((r) => <td key={r.item._id} className="c">{r.achieved}</td>)}</tr>
                    <tr><td>% of students</td>{S.items.map((r) => <td key={r.item._id} className="c">{r.attempted ? r.pct : '–'}</td>)}</tr>
                    <tr className="sum"><td>Level</td>{S.items.map((r) => <td key={r.item._id} className={`val ${r.level ? `v${r.level}` : ''}`}>{r.level === null ? '–' : r.level}</td>)}</tr>
                  </tbody>
                </table>
              </div>
              <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>CO attainment in this assessment (average level of its questions)</h3>
              <table className="grid-tbl" style={{ maxWidth: 520 }}>
                <tbody>
                  <tr>{Object.keys(S.co).map((c) => <th key={c} className="c">CO{c}</th>)}</tr>
                  <tr>{Object.values(S.co).map((v, i) => <td key={i} className="val">{v === null ? <span className="muted" title="Not tested in this assessment">–</span> : f2(v)}</td>)}</tr>
                </tbody>
              </table>
            </div>
          )}

          <div className="card" id="questions">
            <h2>{d.items.length ? 'Questions' : 'Or set up the questions by hand'}{perDiv && d.multi ? ` of division ${d.div}` : ''}</h2>
            {ro && <p className="muted" style={{ fontSize: 13, margin: 0 }}>{perDiv ? `Only division ${d.div}'s faculty member sets these questions.` : 'The coordinator sets the questions of this common paper.'}</p>}
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>{d.items.length
              ? 'Correct a CO, maximum mark or choice group here; stored marks are kept. Empty rows at the end add new questions (they will have no marks until you upload a file).'
              : 'Useful for rubric-based tools (seminar, project reviews, lab). Enter each question or rubric part, save, then download a blank CSV with these columns and the class list, fill it in Excel, and upload it above.'}</p>
            <QuestionTable rows={rows} setRows={setRows} coCount={d.coCount} preview={false} ro={ro} allowedCos={allowed} />
            <GroupInputs answers={answers} setAnswers={setAnswers} ro={ro} />
            {!ro && (
              <div className="pills">
                <button type="button" className="btn primary" disabled={busy} onClick={saveItems}>Save questions</button>
                <button type="button" className="btn" onClick={() => setRows([...rows, blankRow(`n${Date.now()}`)])}>Add a row</button>
                {d.items.length > 0 && <button type="button" className="btn" onClick={blank}>Download blank CSV for these questions</button>}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
