// Department attainment reports from the final run of each course file (admin/reports.php): PO/PSO and CO
// attainment by course, department averages, CSV downloads, and the courses still without a final run.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../api.js';
import { useDepartment, Msg } from '../../components/obe/DeptPicker.jsx';

const f2 = (x) => (x === null || x === undefined ? '' : Number(x).toFixed(2));

export default function Reports() {
  const { deptId, picker, waiting } = useDepartment();
  const [d, setD] = useState(null);
  const [f, setF] = useState({ year: '', term: '', stream: '' });
  const [msg, setMsg] = useState(null);
  const base = `/obe/departments/${deptId}/reports`;
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  useEffect(() => { if (deptId) api(`${base}${q ? `?${q}` : ''}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message })); }, [deptId, q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (waiting) return <div className="empty">Loading…</div>;
  if (!deptId) return <div className="notice info">Your account is not linked to a department yet.</div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const csv = (kind) => {
    const y = d.years.find((x) => x._id === d.year)?.label || '';
    downloadFile(`${base}?${q ? `${q}&` : ''}csv=${kind}`, `${kind === 'co' ? 'CO' : 'PO_PSO'}_attainment_${`${d.department.code}_${y}${f.term ? `_${f.term}` : ''}`.replace(/[^\w-]/g, '_')}.csv`).catch((e) => setMsg({ t: 'error', m: e.message }));
  };
  return (
    <>
      <div className="page-head"><div><h1>Department attainment reports</h1><p className="sub">Built from the <b>final</b> attainment run of each course file.</p></div>{picker}</div>
      <Msg msg={msg} />
      {d && (
        <>
          <div className="pills" style={{ alignItems: 'end' }}>
            <label className="field">Academic year<select value={d.year || ''} onChange={set('year')}>{d.years.map((y) => <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}</select></label>
            <label className="field">Semester<select value={f.term} onChange={set('term')}><option value="">All</option><option value="odd">Odd</option><option value="even">Even</option></select></label>
            {d.streams.length > 0 && <label className="field">Stream<select value={f.stream} onChange={set('stream')}><option value="">All</option>{d.streams.map((s) => <option key={s._id} value={s._id}>{s.code} – {s.name}</option>)}</select></label>}
          </div>
          <p className="muted" style={{ margin: 0 }}>{d.withRun.length} of {d.total} course offerings have a final run.</p>

          <div className="card">
            <div className="page-head" style={{ alignItems: 'center' }}><h2>PO / PSO attainment by course</h2><button type="button" className="btn small" onClick={() => csv('po')}>Download CSV</button></div>
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="grid-tbl">
                <thead><tr><th>Course</th>{d.codes.map((c) => <th key={c} className="c">{c}</th>)}<th className="c">Below target</th></tr></thead>
                <tbody>
                  {d.withRun.map((o) => (
                    <tr key={o._id}>
                      <td><Link to={`/course/${o._id}/attainment?scope=all&run=${o.run}`}><b>{o.code}</b></Link> <span className="muted" style={{ fontSize: 12 }}>S{o.semesterNo}</span></td>
                      {d.codes.map((c) => { const r = o.po[c]; const low = r && r.attained !== null && Number(r.attained) < Number(r.target); return <td key={c} className={`c ${low ? 'notmet' : ''}`} title={r ? `target ${f2(r.target)}` : ''}>{r ? f2(r.attained) : ''}</td>; })}
                      <td className="c">{o.gaps}</td>
                    </tr>
                  ))}
                  {d.withRun.length > 0 ? (
                    <>
                      <tr className="sum"><td>Department average</td>{d.codes.map((c) => <td key={c} className="c">{f2(d.avg[c].att)}</td>)}<td /></tr>
                      <tr className="sum"><td>Average target</td>{d.codes.map((c) => <td key={c} className="c">{f2(d.avg[c].tgt)}</td>)}<td /></tr>
                      <tr><td className="muted" style={{ fontSize: 12 }}>Courses mapped</td>{d.codes.map((c) => <td key={c} className="c muted" style={{ fontSize: 12 }}>{d.avg[c].n}</td>)}<td /></tr>
                    </>
                  ) : <tr><td colSpan={d.codes.length + 2} className="empty">No course has a final attainment run yet.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>Red = below that course's target. Department average = plain average over the courses mapped to that PO/PSO.</p>
          </div>

          <div className="card">
            <div className="page-head" style={{ alignItems: 'center' }}><h2>CO attainment by course</h2><button type="button" className="btn small" onClick={() => csv('co')}>Download CSV</button></div>
            <table className="grid-tbl" style={{ maxWidth: 900 }}>
              <thead><tr><th>Course</th><th>Category</th>{d.cos.map((k) => <th key={k} className="c">CO{k}</th>)}</tr></thead>
              <tbody>{d.withRun.map((o) => <tr key={o._id}><td><b>{o.code}</b> <span style={{ fontSize: 13 }}>{o.name}</span></td><td style={{ fontSize: 13 }}>{o.category}</td>{d.cos.map((k) => <td key={k} className="c">{f2(o.co[k] ?? null)}</td>)}</tr>)}</tbody>
            </table>
          </div>

          {d.without.length > 0 && (
            <div className="card">
              <h2>Courses without a final attainment run ({d.without.length})</h2>
              <p style={{ fontSize: 14, margin: 0 }}>{d.without.map((o, k) => <span key={o._id}>{k > 0 && ' · '}<Link to={`/obe/review/${o._id}`}>{o.code}</Link></span>)}</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
