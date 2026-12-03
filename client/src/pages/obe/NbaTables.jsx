// OBE → NBA: the course-level tables of the QAR / SAR for a department and year, built from the course files;
// download as Word, or save to the evidence vault (P.5, P.15, P.12) with their criteria.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../api.js';
import { Msg } from '../../components/obe/DeptPicker.jsx';

function Table({ t }) {
  if (!t.rows.length) return <p className="muted" style={{ margin: 0 }}>Nothing to show yet.</p>;
  return (
    <div className="table-wrap" style={{ border: 0 }}>
      <table className="grid-tbl">
        <thead><tr>{t.head.map((h, i) => <th key={i} className="c">{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={c.c.replace('bad', 'notmet')}>{c.t}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const SECTIONS = [
  ['Criterion 1: CO–PO/PSO mapping', 'mapping', ['t132', 't141', 't142']],
  ['Criterion 3: CO and PO/PSO attainment', null, ['t371', 't372', 't38', 't38sum']],
  ['Criterion 8: actions taken', null, ['t811', 't812']]
];

export default function NbaTables() {
  const [d, setD] = useState(null);
  const [f, setF] = useState({ department: '', year: '', term: '' });
  const [level, setLevel] = useState('');
  const [msg, setMsg] = useState(null);
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const load = () => api(`/obe/nba${q ? `?${q}` : ''}`).then((r) => { setD(r); setLevel(String(r.coTarget)); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return msg ? <Msg msg={msg} /> : <div className="empty">Loading…</div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const T = d.tables; const s = T.summary;
  const dept = d.departments.find((x) => x._id === d.department);
  const yearLabel = d.years.find((y) => y._id === d.year)?.label || '';
  const word = (pack) => downloadFile(`/obe/nba/word?department=${d.department}&year=${d.year || ''}&term=${d.term}${pack ? `&pack=${pack}` : ''}`,
    `OBE_${pack ? d.packs[pack].fileNo.replace('.', '') : 'QAR'}_${`${dept?.code}_${yearLabel}${d.term ? `_${d.term}` : ''}`.replace(/[^\w.-]+/g, '_')}.doc`).catch((e) => setMsg({ t: 'error', m: e.message }));
  const save = async (pack) => {
    try { const r = await api('/obe/nba/evidence', { method: 'POST', body: { department: d.department, year: d.year || '', term: d.term, pack } }); setMsg({ t: 'ok', m: r.message }); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  const saveLevel = async (e) => {
    e.preventDefault();
    try { const r = await api('/obe/nba/co-target', { method: 'PATCH', body: { department: d.department, level } }); setMsg({ t: 'ok', m: r.message }); load(); }
    catch (x) { setMsg({ t: 'error', m: x.message }); }
  };
  return (
    <>
      <div className="page-head">
        <div><h1>OBE for SAR / QAR</h1><p className="sub">The course-level tables of the Quality Assurance Report and the SAR, filled from the course files and their final attainment runs.</p></div>
        <button type="button" className="btn primary" onClick={() => word(null)}>Download all as Word</button>
      </div>
      <Msg msg={msg} />
      <div className="pills" style={{ alignItems: 'end' }}>
        {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={set('department')}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code} · {x.name}</option>)}</select></label>}
        <label className="field">Academic year<select value={d.year || ''} onChange={set('year')}>{d.years.map((y) => <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}</select></label>
        <label className="field">Semester (for a semester QAR)<select value={d.term} onChange={set('term')}><option value="">Whole year</option><option value="odd">Odd</option><option value="even">Even</option></select></label>
      </div>
      <div className="kpis">
        <div className="kpi"><span>Course files</span><b>{s.courses}</b></div>
        <div className="kpi"><span>With a final attainment run</span><b>{s.withRun}</b></div>
        <div className="kpi"><span>COs below the set level</span><b style={{ color: s.cosBelow ? 'var(--bad)' : undefined }}>{s.cosBelow}</b></div>
        <div className="kpi"><span>Course POs/PSOs below target</span><b style={{ color: s.posBelow ? 'var(--bad)' : undefined }}>{s.posBelow}</b></div>
      </div>
      <div className="card">
        <p style={{ margin: 0 }}>Course-file tasks in the NBA Tracker: <b>{d.tasks.total}</b> · done {d.tasks.done} · open {d.tasks.open} · <span style={{ color: d.tasks.overdue ? 'var(--bad)' : undefined }}>overdue {d.tasks.overdue}</span>.
          {!d.tasks.total && ' They are made when a semester\'s tasks are generated (Settings → semester → Generate tasks).'}</p>
        {s.without.length > 0 && <p className="muted" style={{ margin: 0, fontSize: 13 }}>No final attainment run yet: {s.without.join(', ')}. They are left out of the attainment tables.</p>}
        <form className="pills" style={{ alignItems: 'end' }} onSubmit={saveLevel}>
          <label className="field">Set attainment level for every CO (SAR 3.7.2)<input type="number" min="0" max="3" step="0.1" disabled={!d.canEdit} value={level} onChange={(e) => setLevel(e.target.value)} style={{ width: 120 }} /></label>
          {d.canEdit && <button type="submit" className="btn">Save level</button>}
          <span className="muted" style={{ fontSize: 13 }}>A CO below this level is listed under 8.1.1.</span>
        </form>
      </div>
      {SECTIONS.map(([title, , keys]) => (
        <section key={title} className="card">
          <h2>{title}</h2>
          {keys.map((k) => (
            <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3 style={{ fontSize: 15, margin: '10px 0 0' }}>{d.titles[k]}</h3>
              {k === 't38sum' && <p className="muted" style={{ fontSize: 13, margin: 0 }}>Direct attainment = average over the courses addressing the PO/PSO. Fill the indirect row from the programme-level surveys (exit, alumni, employer) in the Word file.</p>}
              <Table t={T[k]} />
            </div>
          ))}
        </section>
      ))}
      <div className="card">
        <h2>Save to the evidence vault</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Each file is saved as a Word document with its evidence number and criteria, and waits for verification like any other evidence. The NBA dashboard counts it under its criteria.</p>
        <table>
          <thead><tr><th>Evidence file</th><th>Tables</th><th>Criteria</th><th /></tr></thead>
          <tbody>{Object.entries(d.packs).map(([k, p]) => (
            <tr key={k}><td><b>{p.fileNo}</b> {p.title}</td><td style={{ fontSize: 13 }}>{p.tables.map((t) => d.titles[t].split(' ')[0]).join(', ')}</td><td>{p.criteria.join(', ')}</td>
              <td style={{ whiteSpace: 'nowrap' }}><button type="button" className="btn small" onClick={() => word(k)}>Word</button> {d.canEdit && <button type="button" className="btn small primary" onClick={() => save(k)}>Save as {p.fileNo}</button>}</td></tr>
          ))}</tbody>
        </table>
        <p style={{ margin: 0 }}><Link to="/evidence">Open the evidence vault</Link></p>
      </div>
    </>
  );
}
