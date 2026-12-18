// The internal (CIA) marks of a course file. The coordinator / PC sets the scheme: attendance and each tool of the
// Internal group of the course's tools, with its marks and how its assessments combine (average or best). The marks
// of the assessments come in automatically; the same tools (without attendance) make the Internal part of the attainment.
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../../api.js';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const f2 = (v) => (v === null || v === undefined || v === '' ? '–' : String(Math.round(Number(v) * 100) / 100));

export default function Internal() {
  const { oid, div } = useCourse();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState({});
  const [sch, setSch] = useState(null);
  const [file, setFile] = useState(null);
  const { msgs, setMsgs, busy, save } = useSave();
  const q = div ? `?div=${encodeURIComponent(div)}` : '';
  const load = () => api(`/obe/offerings/${oid}/internal${q}`).then((r) => { setD(r); setEdit({}); setSch({ attendanceMax: r.attendanceMax, graceMax: r.graceMax, syncWeights: true, tools: Object.fromEntries(r.allTools.map((c) => [c.key, { marks: c.outOf, method: c.method, included: c.included }])), excluded: r.allTools.flatMap((c) => c.assessments.filter((a) => !a.included).map((a) => a._id)) }); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid, div]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const counted = d.cols.filter((c) => c.outOf);
  const v = (r, k) => edit[r.student]?.[k] ?? (r[k] ?? '');
  const put = (r, k, x) => setEdit({ ...edit, [r.student]: { attendance: v(r, 'attendance'), grace: v(r, 'grace'), ...edit[r.student], [k]: x } });
  const saveRows = () => save(() => api(`/obe/offerings/${oid}/internal`, { method: 'PUT', body: { div: d.div || '', rows: Object.entries(edit).map(([student, x]) => ({ student, attendance: x.attendance === '' ? null : x.attendance, grace: x.grace === '' ? null : x.grace })) } }), load);
  const saveScheme = (e) => { e.preventDefault(); save(() => api(`/obe/offerings/${oid}/internal/scheme`, { method: 'PUT', body: { ...sch, syncWeights: d.hasInternalGroup && sch.syncWeights } }), load); };
  const setTool = (k, x) => setSch({ ...sch, tools: { ...sch.tools, [k]: { ...sch.tools[k], ...x } } });
  const inSch = sch ? Object.values(sch.tools).filter((t) => t.included) : [];
  const schToolSum = inSch.reduce((x, t) => x + Number(t.marks || 0), 0);
  const schTotal = sch ? Number(sch.attendanceMax || 0) + schToolSum : 0;
  const toggleAssess = (id) => setSch({ ...sch, excluded: sch.excluded.includes(id) ? sch.excluded.filter((x) => x !== id) : [...sch.excluded, id] });
  const tools = d ? (d.canScheme ? d.allTools : d.cols) : [];
  const tpl = () => downloadFile(`/obe/offerings/${oid}/internal/template.csv${q}`).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  const upload = (e) => { e.preventDefault(); const form = e.target; const fd = new FormData(); fd.append('file', file); fd.append('div', d.div || ''); save(() => api(`/obe/offerings/${oid}/internal/upload`, { method: 'POST', form: fd }), async () => { form.reset(); setFile(null); await load(); }); };
  const csv = () => downloadFile(`/obe/offerings/${oid}/internal.csv${q}`).catch((x) => setMsgs([{ t: 'error', m: x.message }]));
  return (
    <>
      <p style={{ margin: 0 }}><Link to={`/course/${oid}/assess${q}`}>← All assessments</Link></p>
      <div className="howto">The internal mark is attendance + {d.hasInternalGroup ? <>each <b>Internal</b> tool of the course's <Link to={`/course/${oid}/tools${q}`}>tools</Link></> : <>the tools and assessments the coordinator ticks below</>} + grace.
        The marks of a tool's assessments are taken from the marks entered (as a fraction of each paper's maximum), averaged or the best, and scaled to the tool's marks; a student absent in a counted assessment gets 0 for it.
        {d.hasInternalGroup ? ' The same tools, without attendance, are used for the Internal part of the CO attainment.' : ' Leaving a tool or assessment out of the internal mark does not change the CO attainment.'}</div>
      <Messages list={msgs} />
      <div className="card">
        <h3 style={{ margin: '0 0 8px' }}>Internal mark scheme{!d.schemeSaved && <span className="chip" style={{ marginLeft: 8, fontSize: 12 }}>suggested, not saved yet</span>}</h3>
        <form onSubmit={saveScheme}>
          <table className="grid-tbl">
            <thead><tr><th>Parameter</th><th className="c">Marks</th><th>Assessments taken</th><th>When there are several</th>{d.hasInternalGroup && <th className="c" title="The tool's share of the Internal part of the CO attainment when the proportions are used as weights">Share in attainment</th>}</tr></thead>
            <tbody>
              <tr>
                <td><b>Attendance</b></td>
                <td className="c">{d.canScheme ? <input aria-label="Attendance marks" type="number" min="0" step="0.5" value={sch.attendanceMax} style={{ width: 76, height: 30 }} onChange={(e) => setSch({ ...sch, attendanceMax: e.target.value })} /> : f2(d.attendanceMax)}</td>
                <td className="muted">Entered by each division's faculty below</td><td />{d.hasInternalGroup && <td className="c muted">not used</td>}
              </tr>
              {tools.map((c, ci) => { const on = !d.canScheme || sch.tools[c.key].included; const head = c.group && c.group !== tools[ci - 1]?.group; return (
                <Fragment key={c.key}>
                {head && (() => {
                  const sub = tools.filter((x) => x.group === c.group).reduce((x, t) => x + Number(d.canScheme ? sch.tools[t.key].marks || 0 : t.outOf || 0), 0);
                  const all = d.canScheme ? schToolSum : d.cols.reduce((x, t) => x + Number(t.outOf || 0), 0);
                  return <tr className="sum"><td colSpan={d.hasInternalGroup ? 5 : 4}><b>{c.group}</b> <span className="muted">· {f2(sub)} marks{all > 0 ? ` (${Math.round((sub / all) * 1000) / 10}% of the tools' marks)` : ''}</span></td></tr>;
                })()}
                <tr style={on ? undefined : { opacity: 0.55 }}>
                  <td style={c.group ? { paddingLeft: 24 } : undefined}>{d.canScheme && c.optional
                    ? <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" aria-label={`Count ${c.name} in the internal mark`} checked={on} onChange={(e) => setTool(c.key, { included: e.target.checked })} /><b>{c.name}</b></label>
                    : <b>{c.name}</b>}{!on && <div className="muted" style={{ fontSize: 12 }}>not counted</div>}</td>
                  <td className="c">{!on ? '–' : d.canScheme ? <input aria-label={`${c.name} marks`} type="number" min="0" step="0.5" value={sch.tools[c.key].marks} style={{ width: 76, height: 30 }} onChange={(e) => setTool(c.key, { marks: e.target.value })} /> : f2(c.outOf)}</td>
                  <td>{c.assessments.length ? c.assessments.map((a) => {
                    const inc = d.canScheme ? !sch.excluded.includes(a._id) : a.included;
                    const chip = <span className={`chip ${inc && a.counted ? 'good' : ''}`} style={inc ? undefined : { textDecoration: 'line-through' }} title={!inc ? 'Left out of the internal mark' : a.counted ? 'Marks in: counted' : 'No marks yet: not counted'}>{a.name}</span>;
                    return d.canScheme && on
                      ? <label key={a._id} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginRight: 8 }}><input type="checkbox" aria-label={`Count ${a.name} in the internal mark`} checked={inc} onChange={() => toggleAssess(a._id)} />{chip}</label>
                      : <span key={a._id} style={{ marginRight: 4 }}>{chip}</span>;
                  }) : <span className="muted">No assessment yet</span>}</td>
                  <td>{!on ? '' : d.canScheme ? <select aria-label={`${c.name}: how its assessments combine`} value={sch.tools[c.key].method} onChange={(e) => setTool(c.key, { method: e.target.value })} style={{ height: 30 }}><option value="average">Average</option><option value="best">Best</option></select> : (c.method === 'best' ? 'Best' : 'Average')}</td>
                  {d.hasInternalGroup && <td className="c">{!on ? '' : schToolSum > 0 ? `${Math.round((Number(sch.tools[c.key].marks || 0) / schToolSum) * 1000) / 10}%` : '–'}</td>}
                </tr>
                </Fragment>
              ); })}
              <tr>
                <td>Grace <span className="muted">(over the maximum)</span></td>
                <td className="c">{d.canScheme ? <input aria-label="Grace marks up to" type="number" min="0" step="0.5" value={sch.graceMax} style={{ width: 76, height: 30 }} onChange={(e) => setSch({ ...sch, graceMax: e.target.value })} /> : f2(d.graceMax)}</td>
                <td className="muted">Up to this, entered below</td><td />{d.hasInternalGroup && <td />}
              </tr>
              <tr><td><b>Total</b></td><td className="c"><b>{f2(d.canScheme ? schTotal : d.maxTotal)}</b></td>
                <td colSpan={d.hasInternalGroup ? 3 : 2}>{d.ciaMarks !== null && (Math.abs(d.ciaMarks - (d.canScheme ? schTotal : d.maxTotal)) > 0.001
                  ? <span className="chip bad">Must add up to the course's CIA of {f2(d.ciaMarks)}</span>
                  : <span className="chip good">Matches the course's CIA of {f2(d.ciaMarks)}</span>)}</td></tr>
            </tbody>
          </table>
          {!d.cols.length && <p className="muted">This course's tools have no internal tool. Add them under <Link to={`/course/${oid}/tools${q}`}>Tools and weights</Link>.</p>}
          {d.canScheme && (
            <div className="pills" style={{ alignItems: 'center', marginTop: 8 }}>
              {d.hasInternalGroup && <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={sch.syncWeights} onChange={(e) => setSch({ ...sch, syncWeights: e.target.checked })} /> Use these proportions as the weights of the Internal tools in the attainment</label>}
              <button type="submit" className="btn primary" disabled={busy} style={{ marginLeft: 'auto' }}>Save scheme</button>
            </div>
          )}
        </form>
      </div>
      <div className="card">
        <div className="table-wrap" style={{ border: 0, maxHeight: 640 }}>
          <table className="grid-tbl">
            <thead><tr>
              <th>Register No</th><th>Name</th><th className="c">Attendance<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(d.attendanceMax)}</div></th>
              {counted.map((c) => <th key={c._id} className="c">{c.name}<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(c.outOf)}</div></th>)}
              {d.graceMax > 0 && <th className="c">Grace</th>}<th className="c">Total<div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>/ {f2(d.maxTotal)}</div></th>
            </tr></thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.student}>
                  <td>{r.regNo}</td><td>{r.name}</td>
                  <td className="c">{d.canDiv ? <input aria-label={`Attendance of ${r.regNo}`} type="number" min="0" max={d.attendanceMax} step="0.5" value={v(r, 'attendance')} style={{ width: 64, height: 30 }} onChange={(e) => put(r, 'attendance', e.target.value)} /> : f2(r.attendance)}</td>
                  {counted.map((c) => <td key={c._id} className="c" title={(r.parts?.[c.key] || []).map((p) => `${p.name}: ${p.pct === null ? 'absent (0)' : `${p.pct}%`}`).join('\n')}>{f2(r.vals[c._id])}</td>)}
                  {d.graceMax > 0 && <td className="c">{d.canDiv ? <input aria-label={`Grace marks of ${r.regNo}`} type="number" min="0" max={d.graceMax} step="0.5" value={v(r, 'grace')} style={{ width: 64, height: 30 }} onChange={(e) => put(r, 'grace', e.target.value)} /> : f2(r.grace)}</td>}
                  <td className="c"><b>{f2(r.total)}</b></td>
                </tr>
              ))}
              {!d.rows.length && <tr><td colSpan={counted.length + 4} className="muted">No students yet: they come in with the marks.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pills">
          {d.canDiv && <button type="button" className="btn primary" disabled={busy || !Object.keys(edit).length} onClick={saveRows}>Save attendance{d.graceMax > 0 ? ' and grace' : ''}</button>}
          <button type="button" className="btn" onClick={csv}>Download as CSV</button>
        </div>
        {d.canDiv && (
          <form className="pills" style={{ alignItems: 'center', borderTop: '1px solid #eef0f4', paddingTop: 10 }} onSubmit={upload}>
            <span className="muted" style={{ fontSize: 13 }}>Attendance{d.graceMax > 0 ? ' and grace marks' : ''} from a spreadsheet:</span>
            <button type="button" className="btn small" onClick={tpl}>⇩ Download template (class list)</button>
            <input type="file" accept=".csv,.xlsx" required aria-label="Attendance file" onChange={(e) => setFile(e.target.files[0])} />
            <button type="submit" className="btn" disabled={busy || !file}>Upload</button>
          </form>
        )}
      </div>
    </>
  );
}
