// An assessment marked on rubrics (lab experiments, lab internal test): the coordinator sets the experiments, the CO of
// each, the rubric(s) and how the marks are combined; each division's faculty enters the marks criterion by criterion
// (in the app or through a spreadsheet); attainment comes per experiment and per CO.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';
import QuestionPaper from '../../../components/obe/QuestionPaper.jsx';

const n2 = (v) => (v === null || v === undefined || v === '' ? '' : String(Math.round(Number(v) * 100) / 100));
const f2 = (v) => (v === null || v === undefined ? '–' : Number(v).toFixed(2));
let seq = 0; const uid = () => `k${Date.now()}${seq++}`;
const coText = (it) => it.cos.map((c) => (it.cos.length > 1 && it.coWeights?.[c] != null ? `CO${c} (${n2(it.coWeights[c])}%)` : `CO${c}`)).join(', ');
const sum = (list) => list.reduce((a, c) => a + (Number(c.max) || 0), 0);

/** CO weights (%) of a task on several COs: the saved ones, else an equal share (the last CO takes the rounding). */
function weightsFor(cos, saved) {
  if (cos.length < 2) return {};
  if (saved && cos.every((c) => saved[c] !== undefined && saved[c] !== null)) return Object.fromEntries(cos.map((c) => [c, n2(saved[c])]));
  const each = Math.round((100 / cos.length) * 100) / 100;
  return Object.fromEntries(cos.map((c, k) => [c, n2(k === cos.length - 1 ? 100 - each * (cos.length - 1) : each)]));
}
const wSum = (t) => t.cos.reduce((a, c) => a + (Number(t.w?.[c]) || 0), 0);

function setupFrom(a, items) {
  const r = a.rubric || {};
  return {
    taskWord: r.taskWord || 'Experiment', method: r.method || 'average', bestN: r.bestN || 1, outOf: r.outOf ?? '', blankAsZero: r.blankAsZero !== false,
    sets: (r.sets || []).map((s) => ({ ...s, criteria: s.criteria.map((c) => ({ ...c, max: n2(c.max), _k: uid() })), _k: uid() })),
    tasks: items.map((it) => ({ id: it._id, title: it.title || '', cos: it.cos, w: weightsFor(it.cos, it.coWeights), set: it.rubricSet || r.sets?.[0]?.key || 'R1', _k: uid() }))
  };
}

/** Rubrics, experiments and method (the coordinator). */
function Setup({ d, oid, aid, ro, onSaved }) {
  const a = d.assessment;
  const [f, setF] = useState(() => setupFrom(a, d.items));
  const [more, setMore] = useState(a.rubric?.taskWord === 'Test' ? 1 : 10);
  const { msgs, busy, save } = useSave();
  useEffect(() => { setF(setupFrom(a, d.items)); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const word = f.taskWord; const lw = word.toLowerCase();
  const setSet = (i, patch) => setF({ ...f, sets: f.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setCrit = (i, k, patch) => setSet(i, { criteria: f.sets[i].criteria.map((c, j) => (j === k ? { ...c, ...patch } : c)) });
  const setTask = (i, patch) => setF({ ...f, tasks: f.tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const toggleCo = (i, c) => { const cos = f.tasks[i].cos.includes(c) ? f.tasks[i].cos.filter((x) => x !== c) : [...f.tasks[i].cos, c].sort((x, y) => x - y); setTask(i, { cos, w: weightsFor(cos) }); };
  const setW = (i, c, v) => setTask(i, { w: { ...f.tasks[i].w, [c]: v } });
  const nextKey = () => { let k = f.sets.length + 1; while (f.sets.some((s) => s.key === `R${k}`)) k++; return `R${k}`; };
  const addSet = () => setF({ ...f, sets: [...f.sets, { key: nextKey(), name: `Rubric for ${lw} …`, criteria: [{ key: 'c1', label: '', max: '', _k: uid() }, { key: 'c2', label: '', max: '', _k: uid() }], _k: uid() }] });
  const delSet = (i) => {
    const key = f.sets[i].key; const rest = f.sets.filter((_, j) => j !== i);
    setF({ ...f, sets: rest, tasks: f.tasks.map((t) => (t.set === key ? { ...t, set: rest[0]?.key || '' } : t)) });
  };
  const addTasks = () => {
    const last = f.tasks[f.tasks.length - 1];
    const add = Array.from({ length: Math.max(1, Math.min(40, Number(more) || 1)) }, () => ({ id: '', title: '', cos: last ? [] : [], set: last?.set || f.sets[0]?.key || 'R1', _k: uid() }));
    setF({ ...f, tasks: [...f.tasks, ...add] });
  };
  const delTask = (i) => {
    const t = f.tasks[i];
    if (t.id && !window.confirm(`Remove ${word} ${i + 1}? Its marks are deleted when you save.`)) return;
    setF({ ...f, tasks: f.tasks.filter((_, j) => j !== i) });
  };
  const send = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/rubric`, { method: 'PUT', body: { ...f, tasks: f.tasks.map((t) => ({ id: t.id || '', title: t.title, cos: t.cos, ...(t.cos.length > 1 ? { coWeights: Object.fromEntries(t.cos.map((c) => [c, t.w?.[c] ?? ''])) } : {}), set: t.set })), sets: f.sets.map((s) => ({ key: s.key, name: s.name, criteria: s.criteria.map((c) => ({ key: c.key, label: c.label, max: c.max })) })) } }), onSaved);
  const totals = Object.fromEntries(f.sets.map((s) => [s.key, sum(s.criteria)]));
  return (
    <div className="card">
      <h2>{word}s, rubrics and method</h2>
      {ro && <p className="muted" style={{ fontSize: 13, margin: 0 }}>The coordinator sets these for all divisions.</p>}
      <Messages list={msgs} />
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Marked per<select disabled={ro} value={f.taskWord} onChange={(e) => setF({ ...f, taskWord: e.target.value })}>{d.taskWords.map((w) => <option key={w}>{w}</option>)}</select></label>
        <label className="field">Method<select disabled={ro} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(d.methods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {f.method === 'best' && <label className="field">N (best how many)<input type="number" min="1" max={f.tasks.length || 1} disabled={ro} value={f.bestN} style={{ width: 90 }} onChange={(e) => setF({ ...f, bestN: e.target.value })} /></label>}
        <label className="field" title="The internal mark this assessment is converted to">Converted to (marks)<input type="number" min="0" step="0.5" disabled={ro} value={f.outOf} style={{ width: 110 }} onChange={(e) => setF({ ...f, outOf: e.target.value })} /></label>
        <label style={{ fontSize: 14, paddingBottom: 10 }}><input type="checkbox" disabled={ro} checked={f.blankAsZero} onChange={(e) => setF({ ...f, blankAsZero: e.target.checked })} /> {/^[aeiou]/.test(lw) ? 'An' : 'A'} {lw} not done counts as 0</label>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {f.method === 'average' && `Each student's mark = average of their ${lw} percentages × ${f.outOf || '…'}.`}
        {f.method === 'best' && `Each student's mark = average of their best ${f.bestN} ${lw} percentages × ${f.outOf || '…'}.`}
        {f.method === 'total' && `Each student's mark = total of all ${lw}s ÷ total maximum × ${f.outOf || '…'}.`}
        {' '}Attainment does not depend on the method: every {lw} is counted for its CO.
      </p>

      <h3 style={{ fontSize: 15, margin: '6px 0 0' }}>Rubrics</h3>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>One common rubric for all {lw}s, or add more and choose, for each {lw}, the rubric it is marked on.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {f.sets.map((s, i) => (
          <div key={s._k} style={{ border: '1px solid var(--line, #dfe3ea)', borderRadius: 10, padding: 10, minWidth: 320, flex: '1 1 320px', maxWidth: 480 }}>
            <div className="pills" style={{ alignItems: 'center' }}>
              <span className="chip grey">{s.key}</span>
              <input aria-label="Rubric name" disabled={ro} value={s.name} style={{ flex: 1, height: 34 }} onChange={(e) => setSet(i, { name: e.target.value })} />
              {!ro && f.sets.length > 1 && <button type="button" className="btn small" onClick={() => delSet(i)}>Remove</button>}
            </div>
            <table className="grid-tbl" style={{ marginTop: 6 }}>
              <thead><tr><th>Criterion</th><th style={{ width: 80 }}>Max</th>{!ro && <th style={{ width: 30 }} />}</tr></thead>
              <tbody>
                {s.criteria.map((c, k) => (
                  <tr key={c._k}>
                    <td><input aria-label="Criterion" disabled={ro} value={c.label} placeholder="e.g. Viva voce" style={{ width: '100%', height: 32 }} onChange={(e) => setCrit(i, k, { label: e.target.value })} /></td>
                    <td><input aria-label="Maximum mark" type="number" min="0" step="0.5" disabled={ro} value={c.max} style={{ width: 70, height: 32 }} onChange={(e) => setCrit(i, k, { max: e.target.value })} /></td>
                    {!ro && <td><button type="button" className="btn small" aria-label="Remove criterion" onClick={() => setSet(i, { criteria: s.criteria.filter((_, j) => j !== k) })}>×</button></td>}
                  </tr>
                ))}
                <tr className="sum"><td>Total</td><td className="c"><b>{n2(totals[s.key])}</b></td>{!ro && <td />}</tr>
              </tbody>
            </table>
            {!ro && <button type="button" className="btn small" style={{ marginTop: 6 }} onClick={() => { let k = s.criteria.length + 1; while (s.criteria.some((c) => c.key === `c${k}`)) k++; setSet(i, { criteria: [...s.criteria, { key: `c${k}`, label: '', max: '', _k: uid() }] }); }}>Add a criterion</button>}
          </div>
        ))}
      </div>
      {!ro && <div><button type="button" className="btn small" onClick={addSet}>Add another rubric</button></div>}

      <h3 style={{ fontSize: 15, margin: '6px 0 0' }}>{word}s ({f.tasks.length})</h3>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="grid-tbl">
          <thead><tr><th>No.</th><th>Title</th>{Array.from({ length: d.coCount }, (_, c) => <th key={c} className="c">CO{c + 1}</th>)}{f.sets.length > 1 && <th>Rubric</th>}<th>Max</th>{!ro && <th />}</tr></thead>
          <tbody>
            {f.tasks.map((t, i) => (
              <tr key={t._k} style={!t.cos.length || (t.cos.length > 1 && Math.abs(wSum(t) - 100) > 0.01) ? { background: '#fff4e0' } : undefined}>
                <td className="c"><b>{word[0]}{i + 1}</b></td>
                <td><input aria-label={`Title of ${word} ${i + 1}`} disabled={ro} value={t.title} placeholder={`${word} ${i + 1}`} style={{ minWidth: 260, width: '100%', height: 32 }} onChange={(e) => setTask(i, { title: e.target.value })} /></td>
                {Array.from({ length: d.coCount }, (_, c) => (
                  <td key={c} className="c" style={{ whiteSpace: 'nowrap' }}>
                    <input type="checkbox" className="tick" aria-label={`CO${c + 1}`} disabled={ro} checked={t.cos.includes(c + 1)} onChange={() => toggleCo(i, c + 1)} />
                    {t.cos.length > 1 && t.cos.includes(c + 1) && (
                      <span className="co-w"><input type="number" min="1" max="99" step="any" aria-label={`Weight of CO${c + 1} in ${word} ${i + 1} (%)`} title={`Share of CO${c + 1} in this ${lw}, in %`} disabled={ro} value={t.w?.[c + 1] ?? ''} onChange={(e) => setW(i, c + 1, e.target.value)} />%</span>
                    )}
                  </td>
                ))}
                {f.sets.length > 1 && <td><select aria-label="Rubric" disabled={ro} value={t.set} onChange={(e) => setTask(i, { set: e.target.value })}>{f.sets.map((s) => <option key={s.key} value={s.key}>{s.key}: {s.name}</option>)}</select></td>}
                <td className="c">{n2(totals[t.set])}</td>
                {!ro && <td><button type="button" className="btn small" aria-label="Remove" onClick={() => delTask(i)}>×</button></td>}
              </tr>
            ))}
            {!f.tasks.length && <tr><td colSpan={d.coCount + 5} className="muted">No {lw}s yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {!ro && (
        <div className="pills" style={{ alignItems: 'center' }}>
          <span>Add</span><input type="number" min="1" max="40" aria-label={`How many ${lw}s to add`} value={more} style={{ width: 70, height: 36 }} onChange={(e) => setMore(e.target.value)} /><button type="button" className="btn" onClick={addTasks}>{lw}s</button>
          <button type="button" className="btn primary" disabled={busy} onClick={send}>Save {lw}s and rubrics</button>
          <span className="muted" style={{ fontSize: 13 }}>Rows in orange still need a CO, or their CO weights do not add up to 100%. {/^[aeiou]/.test(lw) ? 'An' : 'A'} {lw} on two or more COs counts for each CO by its weight in the attainment. Changing a rubric keeps the marks already entered for criteria that stay.</span>
        </div>
      )}
    </div>
  );
}

/** The evaluation panel of each division (project reviews …): set by the PC / HoD; shown to everyone. */
function Panel({ d, oid, aid, onSaved }) {
  const [p, setP] = useState(null);
  const [edit, setEdit] = useState({});           // { div: [{ id, name, user }] }
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/assess/${aid}/panel`).then((r) => { setP(r); setEdit({}); }).catch(() => setP(null));
  useEffect(() => { load(); }, [oid, aid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const any = p.divisions.some((l) => p.panel[l]?.length);
  if (!p.canPanel && !any) return null;
  const word = (d.assessment.rubric?.taskWord || 'Review').toLowerCase();
  const list = (l) => edit[l] ?? p.panel[l] ?? [];
  const setList = (l, v) => setEdit({ ...edit, [l]: v });
  const byName = new Map(p.faculty.map((u) => [u.name.toLowerCase(), u._id]));
  const send = (l) => save(() => api(`/obe/offerings/${oid}/assess/${aid}/panel`, { method: 'PUT', body: { div: l, evaluators: list(l).map((e) => ({ id: e.id || '', name: e.name, user: byName.get(String(e.name).trim().toLowerCase()) || null })) } }), async () => { await load(); onSaved(); });
  return (
    <div className="card">
      <h2>Evaluation panel</h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>When {/^[aeiou]/.test(word) ? 'an' : 'a'} {word} is marked by a panel, each evaluator's marks are entered separately and a student's mark is the average of the evaluators' marks, criterion by criterion (an evaluator who leaves a box empty is not counted for it). {p.canPanel ? 'The PC or the HoD sets the evaluators of each division.' : ''}</p>
      <Messages list={msgs} />
      <datalist id="panel-faculty">{p.faculty.map((u) => <option key={u._id} value={u.name} />)}</datalist>
      <div className="pills" style={{ alignItems: 'flex-start' }}>
        {p.divisions.map((l) => (
          <div key={l} className="panel-div">
            <b>{p.divisions.length > 1 ? `Division ${l}` : 'Evaluators'}</b> <span className="muted" style={{ fontSize: 12 }}>{list(l).length ? `${list(l).length} evaluator${list(l).length === 1 ? '' : 's'}` : 'no panel: marks entered directly'}</span>
            <ol style={{ margin: '6px 0', paddingLeft: 20 }}>
              {list(l).map((e, i) => (
                <li key={e.id || `n${i}`} style={{ marginBottom: 4 }}>
                  {p.canPanel
                    ? <><input list="panel-faculty" aria-label={`Evaluator ${i + 1}${p.divisions.length > 1 ? ` of division ${l}` : ''}`} value={e.name} placeholder="Name (pick a faculty member or type)" style={{ width: 240, height: 30 }} onChange={(ev) => setList(l, list(l).map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)))} />
                      <button type="button" className="btn small" aria-label="Remove evaluator" style={{ marginLeft: 4 }} onClick={() => setList(l, list(l).filter((_, j) => j !== i))}>×</button></>
                    : e.name}
                </li>
              ))}
            </ol>
            {p.canPanel && (
              <div className="pills">
                <button type="button" className="btn small" onClick={() => setList(l, [...list(l), { id: '', name: '', user: null }])}>Add evaluator</button>
                <button type="button" className="btn small primary" disabled={busy || edit[l] === undefined} onClick={() => send(l)}>Save{p.divisions.length > 1 ? ` division ${l}` : ''}</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Marks of one division, criterion by criterion. */
function Marks({ d, oid, aid, onSaved }) {
  const a = d.assessment;
  const [m, setM] = useState(null);
  const [task, setTask] = useState(d.items[0]?._id || '');
  const [evaluator, setEvaluator] = useState(null);   // null = the first evaluator once loaded; '' = the average
  const [edit, setEdit] = useState({});            // { studentId: { itemId: { key: value } } }
  const [news, setNews] = useState([]);            // new students: { _k, regNo, name, scores }
  const [file, setFile] = useState(null);
  const { msgs, setMsgs, busy, save } = useSave();
  const qs = (ev) => { const u = new URLSearchParams(); if (d.div) u.set('div', d.div); if (ev) u.set('evaluator', ev); const t = u.toString(); return t ? `?${t}` : ''; };
  const load = (ev = evaluator) => api(`/obe/offerings/${oid}/assess/${aid}/rubric/marks${qs(ev)}`).then((r) => {
    // a division with a panel: open the first evaluator's marks
    if (ev === null && r.panel?.length) { const first = r.myEvaluator || r.panel[0].id; setEvaluator(first); return load(first); }
    if (ev && !r.panel?.some((e) => e.id === ev)) { setEvaluator(null); return load(null); }
    setM(r); setEdit({}); setNews([]);
    return undefined;
  }).catch((e) => setMsgs([{ t: 'error', m: e.message }]));
  useEffect(() => { setEvaluator(null); load(null); }, [oid, aid, d.div, d.items.length, d.panelVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = qs(evaluator);
  useEffect(() => { if (!d.items.some((it) => it._id === task)) setTask(d.items[0]?._id || ''); }, [d.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const setsBy = useMemo(() => Object.fromEntries((a.rubric?.sets || []).map((s) => [s.key, s])), [a.rubric]);
  if (!d.items.length) return null;
  if (!m) return <div className="card"><div className="empty">Loading marks…</div></div>;
  const word = a.rubric?.taskWord || 'Experiment';
  const it = d.items.find((x) => x._id === task) || d.items[0];
  const set = setsBy[it.rubricSet] || a.rubric?.sets?.[0] || { criteria: [] };
  const ro = !m.canMarks;
  const val = (sid, key) => edit[sid]?.[it._id]?.[key] ?? m.rows.find((r) => r.student === sid)?.scores?.[it._id]?.[key] ?? '';
  const put = (sid, key, v) => setEdit({ ...edit, [sid]: { ...edit[sid], [it._id]: { ...edit[sid]?.[it._id], [key]: v } } });
  const rowTotal = (get) => { let t = 0; let any = false; for (const c of set.criteria) { const v = get(c.key); if (v !== '' && v !== null && v !== undefined) { t += Number(v) || 0; any = true; } } return any ? n2(t) : '–'; };
  const dirty = Object.keys(edit).length > 0 || news.some((x) => x.regNo.trim());
  const send = () => save(() => api(`/obe/offerings/${oid}/assess/${aid}/rubric/marks`, {
    method: 'PUT',
    body: { div: d.div || '', evaluator: evaluator || '', rows: [...Object.entries(edit).map(([student, scores]) => ({ student, scores })), ...news.filter((x) => x.regNo.trim()).map((x) => ({ student: '', regNo: x.regNo, name: x.name, scores: { [it._id]: x.scores } }))] }
  }), async () => { await load(); onSaved(); });
  const blankCsv = () => downloadFile(`/obe/offerings/${oid}/assess/${aid}/rubric/template.csv${q}`).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const uploadFile = (e) => {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', file); fd.append('div', d.div || ''); fd.append('evaluator', evaluator || '');
    const form = e.target;
    save(() => api(`/obe/offerings/${oid}/assess/${aid}/rubric/upload`, { method: 'POST', form: fd }), async () => { form.reset(); setFile(null); await load(); onSaved(); });
  };
  const pickEvaluator = (id) => { if (dirty && !window.confirm('You have marks not saved yet. Switch anyway? They are lost.')) return; setEvaluator(id); load(id); };
  const evName = m.panel?.find((e) => e.id === evaluator)?.name;
  const switchTo = (id) => { if (dirty && !window.confirm('You have marks not saved yet. Switch anyway? They stay in the form until you save.')) return; setTask(id); };
  const stats = m.stats[it._id] || [];
  return (
    <div className="card">
      <div className="page-head" style={{ alignItems: 'center' }}>
        <h2>Marks{d.multi ? `, division ${d.div}` : ''}</h2>
        <span className="muted" style={{ fontSize: 13 }}>{m.rows.length} students{m.finalAvg !== null && <> · class average {f2(m.finalAvg)} / {n2(a.rubric?.outOf)}</>}</span>
      </div>
      <Messages list={msgs} />
      {m.panel?.length > 0 && (
        <div className="pills panel-tabs" role="tablist" aria-label="Evaluator" style={{ alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 13 }}>Marks of</span>
          {m.panel.map((e) => <button type="button" key={e.id} role="tab" aria-selected={evaluator === e.id} className={`btn small ${evaluator === e.id ? 'primary' : ''}`} onClick={() => pickEvaluator(e.id)}>{e.name}{e.id === m.myEvaluator ? ' (you)' : ''}</button>)}
          {!m.onlyMine && <button type="button" role="tab" aria-selected={!evaluator} className={`btn small ${!evaluator ? 'primary' : ''}`} onClick={() => pickEvaluator('')}>Average (final)</button>}
          {m.onlyMine && <span className="muted" style={{ fontSize: 13 }}>You see and enter only your own marks; the faculty see the panel's average.</span>}
        </div>
      )}
      {m.panel?.length > 0 && !evaluator && <p className="muted" style={{ fontSize: 13, margin: 0 }}>The average of the {m.panel.length} evaluators: this is the mark used for the internal marks and the attainment. Choose an evaluator above to enter their marks.</p>}
      <div className="pills" role="tablist" aria-label={word}>
        {d.items.map((x) => <button type="button" key={x._id} role="tab" aria-selected={x._id === it._id} className={`btn small ${x._id === it._id ? 'primary' : ''}`} title={x.title || ''} onClick={() => switchTo(x._id)}>{x.qno}</button>)}
      </div>
      <p style={{ margin: 0 }}><b>{word} {it.qno.replace(/^\D+/, '')}{it.title ? `: ${it.title}` : ''}</b> <span className="muted" style={{ fontSize: 13 }}>{coText(it)} · {set.name} · out of {n2(it.maxMarks)}</span></p>
      <div className="table-wrap" style={{ border: 0, maxHeight: 560 }}>
        <table className="grid-tbl">
          <thead><tr><th>Register No</th><th>Name</th>{set.criteria.map((c) => <th key={c.key} className="c">{c.label}<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {n2(c.max)}</div></th>)}<th className="c">Total</th>{m.panel?.length > 0 && !evaluator && <th className="c">Marked by</th>}{!m.onlyMine && <th className="c" title={`${d.methods[a.rubric?.method] || ''}, converted`}>Mark / {n2(a.rubric?.outOf)}</th>}</tr></thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.student}>
                <td>{r.regNo}</td><td>{r.name}</td>
                {set.criteria.map((c) => {
                  const v = val(r.student, c.key); const over = v !== '' && v !== null && Number(v) > c.max;
                  return <td key={c.key} className="c">{ro ? n2(v) || <span className="muted">–</span> : <input aria-label={`${r.regNo} ${c.label}`} type="number" min="0" max={c.max} step="0.5" value={v ?? ''} style={{ width: 64, height: 30, ...(over ? { borderColor: '#c0392b', background: '#fdecea' } : {}) }} onChange={(e) => put(r.student, c.key, e.target.value)} />}</td>;
                })}
                <td className="c"><b>{rowTotal((k) => val(r.student, k))}</b></td>
                {m.panel?.length > 0 && !evaluator && <td className="c">{r.marked?.[it._id] ?? 0} / {m.panel.length}</td>}
                {!m.onlyMine && <td className="c">{f2(r.final)}</td>}
              </tr>
            ))}
            {!ro && news.map((x, i) => (
              <tr key={x._k}>
                <td><input aria-label="Register number" value={x.regNo} placeholder="Register No" style={{ width: 130, height: 30 }} onChange={(e) => setNews(news.map((y, j) => (j === i ? { ...y, regNo: e.target.value } : y)))} /></td>
                <td><input aria-label="Name" value={x.name} placeholder="Name" style={{ width: 180, height: 30 }} onChange={(e) => setNews(news.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></td>
                {set.criteria.map((c) => <td key={c.key} className="c"><input aria-label={`New student ${c.label}`} type="number" min="0" max={c.max} step="0.5" value={x.scores[c.key] ?? ''} style={{ width: 64, height: 30 }} onChange={(e) => setNews(news.map((y, j) => (j === i ? { ...y, scores: { ...y.scores, [c.key]: e.target.value } } : y)))} /></td>)}
                <td className="c">{rowTotal((k) => x.scores[k])}</td><td />
              </tr>
            ))}
            {!m.rows.length && !news.length && <tr><td colSpan={set.criteria.length + 4} className="muted">No students in {d.multi ? `division ${d.div}` : 'this course file'} yet. Add them below, or upload the sheet with register numbers and names.</td></tr>}
          </tbody>
          {stats.some((s) => s.n) && (
            <tfoot>
              <tr className="sum"><td colSpan={2}>Class average</td>{stats.map((s) => <td key={s.key} className="c">{f2(s.avg)}</td>)}<td colSpan={2} /></tr>
              <tr><td colSpan={2} className="muted" style={{ fontSize: 12 }}>% reaching {d.rules.target_pct}% of the criterion</td>{stats.map((s) => <td key={s.key} className="c">{s.pct ?? '–'}</td>)}<td colSpan={2} /></tr>
            </tfoot>
          )}
        </table>
      </div>
      {!ro && (
        <div className="pills" style={{ alignItems: 'center' }}>
          <button type="button" className="btn primary" disabled={busy || !dirty} onClick={send}>Save marks of {it.qno}{evName ? ` by ${evName}` : ''}</button>
          {!m.onlyMine && <button type="button" className="btn" onClick={() => setNews([...news, { _k: uid(), regNo: '', name: '', scores: {} }])}>Add a student</button>}
          <span className="muted" style={{ fontSize: 13 }}>Leave a box empty if the student did not do the {word.toLowerCase()}.</span>
        </div>
      )}
      <div className="pills" style={{ alignItems: 'center', borderTop: '1px solid #eef0f4', paddingTop: 10 }}>
        <button type="button" className="btn" onClick={blankCsv}>Download marks sheet (all {word.toLowerCase()}s{evName ? `, ${evName}` : ''})</button>
        {!ro && (
          <form className="pills" style={{ alignItems: 'center' }} onSubmit={uploadFile}>
            <input type="file" accept=".xlsx,.csv" required aria-label="Filled marks sheet" onChange={(e) => setFile(e.target.files[0])} />
            <button type="submit" className="btn" disabled={busy || !file}>Upload filled sheet{evName ? ` of ${evName}` : ''}</button>
          </form>
        )}
        <span className="muted" style={{ fontSize: 13 }}>The sheet has one column per {word.toLowerCase()} and criterion (e.g. "{d.items[0].qno} {a.rubric?.sets?.[0]?.criteria?.[0]?.label} [{n2(a.rubric?.sets?.[0]?.criteria?.[0]?.max)}]"). Fill it in Excel and upload it; empty cells leave marks unchanged.</span>
      </div>
    </div>
  );
}

/** Attainment per experiment and per CO (from the marks of this division). */
function Results({ d }) {
  const S = d.summary; const a = d.assessment;
  const word = a.rubric?.taskWord || 'Experiment';
  if (!S) return null;
  return (
    <div className="card">
      <h2>Attainment per {word.toLowerCase()}{d.multi ? `, division ${d.div}` : ''} ({S.students} students)</h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Achieved = scored at least the CO's cut-off of the {word.toLowerCase()}'s marks. Level: ≥{d.rules.levels[0]}% → 3, ≥{d.rules.levels[1]}% → 2, ≥{d.rules.levels[2]}% → 1, else 0. A CO's value = average level of its {word.toLowerCase()}s.</p>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="grid-tbl">
          <thead><tr><th>{word}</th><th>Title</th><th className="c">CO</th><th className="c">Max</th><th className="c">Cut-off</th><th className="c">Attempted</th><th className="c">Achieved</th><th className="c">% of students</th><th className="c">Level</th></tr></thead>
          <tbody>
            {S.items.map((r) => (
              <tr key={r.item._id}>
                <td><b>{r.item.qno}</b></td><td>{r.item.title || <span className="muted">–</span>}</td><td className="c">{coText(r.item)}</td><td className="c">{n2(r.item.maxMarks)}</td><td className="c">{r.cutoff ?? d.rules.target_pct}%</td>
                <td className="c">{r.attempted}</td><td className="c">{r.achieved}</td><td className="c">{r.attempted ? r.pct : '–'}</td>
                <td className={`val ${r.level ? `v${r.level}` : ''}`}>{r.level === null ? '–' : r.level}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ fontSize: 14, margin: '8px 0 0' }}>CO attainment in this assessment</h3>
      <table className="grid-tbl" style={{ maxWidth: 520 }}>
        <tbody>
          <tr>{Object.keys(S.co).map((c) => <th key={c} className="c">CO{c}</th>)}</tr>
          <tr>{Object.values(S.co).map((v, i) => <td key={i} className="val">{v === null ? <span className="muted" title={`No ${word.toLowerCase()} on this CO`}>–</span> : f2(v)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

export default function RubricAssessment({ d, reload }) {
  const { oid, div, data } = useCourse();
  const a = d.assessment;
  const [meta, setMeta] = useState({ name: a.name, heldOn: a.heldOn ? a.heldOn.slice(0, 10) : '', weight: a.weight ?? '' });
  const { msgs, busy, save } = useSave();
  const [panelVersion, setPanelVersion] = useState(0);
  useEffect(() => { setMeta({ name: a.name, heldOn: a.heldOn ? a.heldOn.slice(0, 10) : '', weight: a.weight ?? '' }); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = div ? `?div=${encodeURIComponent(div)}` : '';
  const saveMeta = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/assess/${a._id}`, { method: 'PATCH', body: { ...meta, weight: meta.weight === '' ? null : meta.weight } }), reload); };
  const roMeta = !d.canCourse;
  return (
    <>
      {data.role !== 'evaluator' && <p style={{ margin: 0 }}><Link to={`/course/${oid}/assess${q}`}>← All assessments</Link> · <Link to={`/course/${oid}/assess/internal${q}`}>Internal marks sheet</Link></p>}
      <form className="card" style={{ padding: '12px 16px' }} onSubmit={saveMeta}><div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Name<input disabled={roMeta} value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></label>
        <label className="field">Date<input type="date" disabled={roMeta} value={meta.heldOn} onChange={(e) => setMeta({ ...meta, heldOn: e.target.value })} /></label>
        <label className="field" title="Weight in the CO attainment. Leave blank to share the tool's weight equally among its assessments">Weight in attainment (optional)<input type="number" step="0.01" min="0" max="1" disabled={roMeta} value={meta.weight} placeholder="tool's share" style={{ width: 140 }} onChange={(e) => setMeta({ ...meta, weight: e.target.value })} /></label>
        {!roMeta && <button type="submit" className="btn" disabled={busy}>Save</button>}
        <span className="chip grey">Marked on rubrics</span>
      </div></form>
      <Messages list={msgs} />
      <Setup d={d} oid={oid} aid={a._id} ro={!d.canCourse && !d.canPanel} onSaved={reload} />
      {!d.items.length && <p className="notice info">{d.canCourse ? `Add the ${(a.rubric?.taskWord || 'experiment').toLowerCase()}s above, tick the CO of each, and save. Each division can then enter its marks.` : 'The coordinator has not set up the experiments yet.'}</p>}
      <QuestionPaper oid={oid} aid={a._id} div={d.div} />
      {d.items.length > 0 && <Panel d={d} oid={oid} aid={a._id} onSaved={() => setPanelVersion((v) => v + 1)} />}
      <Marks d={{ ...d, panelVersion }} oid={oid} aid={a._id} onSaved={reload} />
      <Results d={d} />
    </>
  );
}
