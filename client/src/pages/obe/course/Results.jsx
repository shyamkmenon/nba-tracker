// University result (grades or end-semester marks) and the course exit survey, per division (course/results.php).
import { useEffect, useState } from 'react';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

/** The file to fill in, with the class list of the course (or division) already in it. */
function ClassFileButton({ oid, kind, div }) {
  const [err, setErr] = useState('');
  return (
    <>
      <button type="button" className="btn small" title="Register numbers and names of the class are filled in; add only the results"
        onClick={() => { setErr(''); downloadFile(`/obe/offerings/${oid}/results/template.csv?kind=${kind}${div ? `&div=${div}` : ''}`).catch((e) => setErr(e.message)); }}>⇩ File with the class list</button>
      {err && <span role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}> {err}</span>}
    </>
  );
}

const n2 = (v) => (v === null || v === undefined || v === '' ? '' : String(Math.round(Number(v) * 100) / 100));

function UniPreview({ p, oid, onDone, onCancel }) {
  const [f, setF] = useState({ idCol: p.idCol, valCol: p.valCol, nameCol: p.nameCol ?? '', maxMark: p.max ?? '' });
  const { msgs, busy, save } = useSave();
  const opts = (none) => (<>{none && <option value="">— none —</option>}{p.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}</>);
  const warn = p.classCount && p.match < p.total * 0.8;
  const submit = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/results/uni/confirm`, { method: 'POST', body: { token: p.token, div: p.div || '', headerRow: p.headerRow, ...f, nameCol: f.nameCol === '' ? null : Number(f.nameCol) } }), onDone); };
  return (
    <form onSubmit={submit} style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>Check the file: {p.name}</h3>
      <Messages list={msgs} />
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Headings found on row {p.headerRow + 1}. Result column chosen by {p.why}. The columns you choose below are used when you save, so change them if they are wrong.</p>
      <div className="grid2">
        <label className="field">Student ID column<select value={f.idCol} onChange={(e) => setF({ ...f, idCol: Number(e.target.value) })}>{opts(false)}</select></label>
        <label className="field">{p.kind === 'grade' ? 'Grade' : 'Mark'} column<select value={f.valCol} onChange={(e) => setF({ ...f, valCol: Number(e.target.value) })}>{opts(false)}</select></label>
        <label className="field">Name column (optional)<select value={f.nameCol} onChange={(e) => setF({ ...f, nameCol: e.target.value })}>{opts(true)}</select></label>
        {p.kind === 'mark' && <label className="field">Maximum mark of the exam<input type="number" step="0.5" min="1" required value={f.maxMark} onChange={(e) => setF({ ...f, maxMark: e.target.value })} /></label>}
      </div>
      <p className={`notice ${warn && !p.elsewhere ? 'error' : 'info'}`} style={{ margin: 0 }}>{p.total} students in the file. {p.classCount ? `${p.match} of them match the class list (${p.classCount} students).` : 'There is no class list yet (no marks uploaded), so every student in the file will be added.'}
        {p.elsewhere ? ` ${p.elsewhere} belong to other divisions and will be left out.` : ''}{warn ? ' Many do not match: check that the ID column uses the same numbers as the LMS (Admission No).' : ''}</p>
      <table className="grid-tbl" style={{ maxWidth: 640, fontSize: 13 }}>
        <thead><tr><th>ID</th><th>Name</th><th>{p.kind === 'grade' ? 'Grade' : 'Mark'}</th><th>In class list</th></tr></thead>
        <tbody>{p.first.map((r, i) => <tr key={i}><td>{r.id}</td><td>{r.name}</td><td>{r.value}</td><td>{r.where === 'yes' ? '✓' : <span className="muted">{r.where}</span>}</td></tr>)}</tbody>
      </table>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Saving replaces the university result already stored for this {p.div ? 'division' : 'course'}.</p>
      <div className="pills"><button type="submit" className="btn primary" disabled={busy}>Save university result</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function SurveyPreview({ p, cos, oid, onDone, onCancel }) {
  const [map, setMap] = useState(Object.fromEntries(p.headers.map((_, i) => [i, p.map[i] ? String(p.map[i]) : ''])));
  const { msgs, busy, save } = useSave();
  const submit = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/results/survey/confirm`, { method: 'POST', body: { token: p.token, div: p.div || '', headerRow: p.headerRow, map: Object.fromEntries(Object.entries(map).filter(([, v]) => v)) } }), onDone); };
  return (
    <form onSubmit={submit} style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 style={{ fontSize: 14, margin: 0 }}>Check the file: {p.name} ({p.resp} rows)</h3>
      <Messages list={msgs} />
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Choose the CO for each question column. Columns with "CO1", "CO2" … in the heading are matched automatically. Ratings may be numbers (1–5) or words such as "Agree".</p>
      <table className="grid-tbl" style={{ fontSize: 13 }}>
        <thead><tr><th>Column heading</th><th>Example answers</th><th>Belongs to</th></tr></thead>
        <tbody>{p.headers.map((h, i) => (
          <tr key={i}><td>{h}</td><td className="muted">{p.examples[i].join(' | ')}</td>
            <td><select aria-label={`CO for ${h}`} value={map[i]} onChange={(e) => setMap({ ...map, [i]: e.target.value })}><option value="">— not a CO question —</option>{cos.map((c) => <option key={c} value={c}>CO{c}</option>)}</select></td></tr>
        ))}</tbody>
      </table>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Saving replaces the ratings already stored for this {p.div ? 'division' : 'course'}.</p>
      <div className="pills"><button type="submit" className="btn primary" disabled={busy}>Save survey</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function SurveyCard({ t, d, oid, labels, statusS, run, onUpload, preview, setPreview, reload }) {
  const ro = !d.canDiv;
  const [counts, setCounts] = useState(() => Object.fromEntries(d.cos.map((c) => [c, Object.fromEntries([1, 2, 3, 4, 5].map((r) => [r, t.summary[c]?.hist?.[r] ?? 0]))])));
  const [file, setFile] = useState(null);
  const total = Object.values(t.summary).reduce((a, s) => a + (s.responses || 0), 0);
  return (
    <div className="card">
      <div className="page-head" style={{ alignItems: 'center' }}><h2>{t.label}{d.multi ? ` – division ${d.div}` : ''}</h2><span className={`st st-${statusS}`}>{labels[statusS]}</span></div>
      {!d.cos.length ? <p className="notice info">Enter the COs first.</p> : (
        <>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>Each student rates each CO from 1 to 5. A rating of {n2(d.rules.survey_min)} or more counts as achieved.</p>
          <table className="grid-tbl" style={{ maxWidth: 900 }}>
            <thead><tr><th>CO</th>{[1, 2, 3, 4, 5].map((r) => <th key={r} className="c">{r === 1 ? 'Rated 1' : r}</th>)}<th className="c">Responses</th><th className="c">≥ {n2(d.rules.survey_min)}</th><th className="c">%</th><th className="c">Level</th></tr></thead>
            <tbody>{d.cos.map((c) => { const s = t.summary[c] || { hist: {} }; return (
              <tr key={c}><td className="co">CO{c}</td>{[1, 2, 3, 4, 5].map((r) => <td key={r} className="c">{s.hist?.[r] ?? 0}</td>)}
                <td className="c">{s.responses || 0}</td><td className="c">{s.achieved || 0}</td><td className="c">{s.responses ? n2(s.pct) : '–'}</td>
                <td className={`val ${s.level ? `v${s.level}` : ''}`}>{s.level === null || s.level === undefined ? '–' : s.level}</td></tr>); })}</tbody>
          </table>
          {preview ? <SurveyPreview p={preview} cos={d.cos} oid={oid} onDone={async () => { setPreview(null); await reload(); }} onCancel={() => setPreview(null)} /> : !ro && (
            <>
              <form className="pills" style={{ alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); onUpload(file, t.key); e.target.reset(); }}>
                <span className="muted" style={{ fontSize: 13 }}>Upload the survey responses (e.g. Google Forms → Download responses, .xlsx or .csv):</span>
                <input type="file" accept=".xlsx,.csv" required aria-label={`${t.label} responses file`} onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Upload and check</button><ClassFileButton oid={oid} kind="survey" div={d.multi ? d.div : ""} />
              </form>
              <details><summary style={{ fontSize: 13 }}><b>…or enter how many students gave each rating</b> (survey taken on paper)</summary>
                <table className="grid-tbl" style={{ maxWidth: 620, marginTop: 8 }}>
                  <thead><tr><th>CO</th>{[1, 2, 3, 4, 5].map((r) => <th key={r} className="c">Rated {r}</th>)}</tr></thead>
                  <tbody>{d.cos.map((c) => <tr key={c}><td className="co">CO{c}</td>{[1, 2, 3, 4, 5].map((r) => <td key={r} className="c"><input type="number" min="0" aria-label={`CO${c} rated ${r}`} style={{ width: 64 }} value={counts[c][r]} onChange={(e) => setCounts({ ...counts, [c]: { ...counts[c], [r]: e.target.value } })} /></td>)}</tr>)}</tbody>
                </table>
                <p><button type="button" className="btn primary" onClick={() => run(() => api(`/obe/offerings/${oid}/results/survey/counts`, { method: 'PUT', body: { div: d.div || '', tool: t.key, counts } }))}>Save counts</button> <span className="muted" style={{ fontSize: 13 }}>This replaces any survey ratings already stored.</span></p>
              </details>
            </>
          )}
          {!ro && total > 0 && !preview && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => run(() => api(`/obe/offerings/${oid}/results/complete`, { method: 'POST', body: { div: d.div || '', what: 'exit_survey' } }))}>Mark exit survey complete</button>}
        </>
      )}
    </div>
  );
}

export default function Results() {
  const { data: shell, oid, div } = useCourse();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [uniPv, setUniPv] = useState(null);
  const [svPv, setSvPv] = useState(null);       // { tool, preview }
  const [file, setFile] = useState(null);
  const [manual, setManual] = useState({});
  const [maxMark, setMaxMark] = useState('');
  const { msgs, setMsgs, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/results${div ? `?div=${encodeURIComponent(div)}` : ''}`).then((r) => {
    setD(r);
    setManual(Object.fromEntries(r.classList.map((s) => { const h = r.have[s._id]; return [s._id, h ? (r.uniKind === 'grade' ? h.grade || '' : (h.grade === 'AB' ? 'AB' : n2(h.mark))) : '']; })));
    const first = Object.values(r.have)[0]; setMaxMark(first?.maxMark ? n2(first.maxMark) : '');
  }).catch((e) => setErr(e.message));
  useEffect(() => { setUniPv(null); setSvPv(null); load(); }, [oid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const L = shell.statusLabels; const ro = !d.canDiv;
  const run = (fn) => save(fn, load);
  async function upUni(e) {
    e.preventDefault();
    const fd = new FormData(); fd.append('file', file); fd.append('div', d.div || '');
    try { setMsgs([]); const r = await api(`/obe/offerings/${oid}/results/uni/upload`, { method: 'POST', form: fd }); setUniPv(r.preview); e.target.reset(); } catch (x) { setMsgs([{ t: 'error', m: x.message }]); }
  }
  async function upSurvey(f, tool) {
    const fd = new FormData(); fd.append('file', f); fd.append('div', d.div || ''); fd.append('tool', tool);
    try { setMsgs([]); const r = await api(`/obe/offerings/${oid}/results/survey/upload`, { method: 'POST', form: fd }); setSvPv({ tool, preview: r.preview }); } catch (x) { setMsgs([{ t: 'error', m: x.message }]); }
  }
  const u = d.uni;
  return (
    <>
      <p className="howto">These are the last inputs for attainment. The university result gives one level for the whole course (it applies to every CO); the exit survey gives a level for each CO. Upload the files as you receive them (.xlsx or .csv), or type the values in.</p>
      {!d.uniKind && !d.tools.length && <p className="notice info">This course category ({d.category}) does not use a university result or an exit survey.</p>}
      <Messages list={msgs} />
      {d.uniKind && (
        <div className="card">
          <div className="page-head" style={{ alignItems: 'center' }}><h2>{d.uniKind === 'grade' ? 'University result (grades)' : 'End-semester lab exam (marks)'}{d.multi ? ` – division ${d.div}` : ''}</h2><span className={`st st-${d.statusU}`}>{L[d.statusU]}</span></div>
          {d.remarksU && d.statusU === 'returned' && <p className="notice error">Admin's note: {d.remarksU}</p>}
          {u.students > 0 && (
            <>
              <table className="grid-tbl" style={{ maxWidth: 760 }}>
                <thead><tr><th>Students with a result</th><th>Scored ≥ {n2(d.rules.target_pct)}%</th><th>% of students</th><th>Level (all COs)</th></tr></thead>
                <tbody><tr><td>{u.students}</td><td>{u.achieved}</td><td>{n2(u.pct)}</td><td className={`val ${u.level ? `v${u.level}` : ''}`}>{u.level ?? 0}</td></tr></tbody>
              </table>
              {Object.keys(u.distribution || {}).length > 0 && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Grades: {Object.keys(u.distribution).sort().map((g) => `${g}: ${u.distribution[g]}`).join(' · ')}. {Object.entries(d.rules.grade_marks || {}).map(([g, m]) => `${g} = ${m}`).join(', ')}, others = {n2(d.rules.grade_other)}.</p>}
            </>
          )}
          {uniPv ? <UniPreview p={uniPv} oid={oid} onDone={async () => { setUniPv(null); await load(); }} onCancel={() => setUniPv(null)} /> : !ro && (
            <>
              <form className="pills" style={{ alignItems: 'center' }} onSubmit={upUni}>
                <span className="muted" style={{ fontSize: 13 }}>Upload the result sheet from the exam cell (.xlsx or .csv):</span>
                <input type="file" accept=".xlsx,.csv" required aria-label="Result sheet" onChange={(e) => setFile(e.target.files[0])} /><button type="submit" className="btn primary">Upload and check</button><ClassFileButton oid={oid} kind={d.uniKind === 'mark' ? 'mark' : 'grade'} div={d.multi ? d.div : ''} />
              </form>
              {d.classList.length > 0 && (
                <details><summary style={{ fontSize: 13 }}><b>…or type the result for the class list ({d.classList.length} students)</b></summary>
                  {d.uniKind === 'mark' && <label className="field" style={{ maxWidth: 220, marginTop: 8 }}>Maximum mark<input type="number" step="0.5" min="1" required value={maxMark} onChange={(e) => setMaxMark(e.target.value)} /></label>}
                  <table className="grid-tbl" style={{ maxWidth: 640, fontSize: 13, marginTop: 8 }}>
                    <thead><tr><th>ID</th><th>Name</th><th>{d.uniKind === 'grade' ? 'Grade' : 'Mark (or AB)'}</th></tr></thead>
                    <tbody>{d.classList.map((s) => (
                      <tr key={s._id}><td>{s.regNo}</td><td>{s.name}</td><td>{d.uniKind === 'grade'
                        ? <select aria-label={`Grade of ${s.regNo}`} value={manual[s._id] ?? ''} onChange={(e) => setManual({ ...manual, [s._id]: e.target.value })}>{d.grades.map((g) => <option key={g} value={g}>{g === '' ? '—' : g}</option>)}</select>
                        : <input aria-label={`Mark of ${s.regNo}`} style={{ width: 80 }} value={manual[s._id] ?? ''} onChange={(e) => setManual({ ...manual, [s._id]: e.target.value })} />}</td></tr>
                    ))}</tbody>
                  </table>
                  <p><button type="button" className="btn primary" onClick={() => run(() => api(`/obe/offerings/${oid}/results/uni/manual`, { method: 'PUT', body: { div: d.div || '', maxMark, values: manual } }))}>Save</button></p>
                </details>
              )}
              {u.students > 0 && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => run(() => api(`/obe/offerings/${oid}/results/complete`, { method: 'POST', body: { div: d.div || '', what: 'university' } }))}>Mark university result complete</button>}
            </>
          )}
        </div>
      )}
      {d.tools.map((t) => (
        <SurveyCard key={t.key} t={t} d={d} oid={oid} labels={L} statusS={d.statusS} run={run} onUpload={upSurvey}
          preview={svPv?.tool === t.key ? svPv.preview : null} setPreview={(p) => setSvPv(p ? { tool: t.key, preview: p } : null)} reload={load} />
      ))}
    </>
  );
}
