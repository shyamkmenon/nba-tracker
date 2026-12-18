// My courses (dashboard.php): the course files I coordinate or teach; the department admin can see all.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';

export default function MyCourses() {
  const [data, setData] = useState(null);
  const [f, setF] = useState({ year: '', term: '', all: '' });
  const [err, setErr] = useState('');
  const [evals, setEvals] = useState([]);
  useEffect(() => { api('/obe/my-courses/evaluations').then((r) => setEvals(r.items)).catch(() => setEvals([])); }, []);
  useEffect(() => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/obe/my-courses${q ? `?${q}` : ''}`).then(setData).catch((e) => setErr(e.message));
  }, [f]);
  const all = f.all === '1';
  return (
    <>
      <div className="page-head"><div><h1>{all ? 'Course files of the department' : 'My courses'}</h1><p className="sub">Open a course file to work on its COs, mappings and, later, assessments and attainment.</p></div></div>
      {err && <div className="notice error">{err}</div>}
      <div className="pills" style={{ alignItems: 'end' }}>
        <label className="field">Academic year<select value={data?.year || ''} onChange={(e) => setF({ ...f, year: e.target.value })}>{(data?.years || []).map((y) => <option key={y._id} value={y._id}>{y.label}{y.isCurrent ? ' (current)' : ''}</option>)}</select></label>
        <label className="field">Semester<select value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })}><option value="">All</option><option value="odd">Odd</option><option value="even">Even</option></select></label>
        {data?.canSeeAll && <label className="field">Show<select value={f.all} onChange={(e) => setF({ ...f, all: e.target.value })}><option value="">Only my courses</option><option value="1">All courses of the department</option></select></label>}
      </div>
      {evals.length > 0 && !all && (
        <section className="card">
          <h2 style={{ margin: 0 }}>Reviews you evaluate</h2>
          <p className="muted" style={{ fontSize: 13, margin: '2px 0 8px' }}>You are on the evaluation panel of these. Enter your own marks for each student; the student's mark is the average of the panel's marks.</p>
          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th>Course</th><th>Review</th><th>Division</th><th>Your marks</th><th /></tr></thead>
              <tbody>
                {evals.map((e) => (
                  <tr key={`${e.assessment}-${e.divisionKey}`}>
                    <td><b>{e.code}</b> {e.course} <span className="muted" style={{ fontSize: 12 }}>{e.year}, sem {e.semesterNo}</span></td>
                    <td>{e.name}</td><td>{e.division || '–'}</td>
                    <td><span className={`chip ${e.students && e.marked >= e.students ? 'good' : e.marked ? '' : 'bad'}`}>{e.marked} of {e.students} students</span>{e.locked && <span className="chip grey" style={{ marginLeft: 4 }}>locked</span>}</td>
                    <td><Link className="btn small primary" to={`/course/${e.offering}/assess/${e.assessment}?div=${e.divisionKey}`}>Enter marks</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Sem</th><th>Course</th><th>Category</th><th>{all ? 'Coordinator and divisions' : 'Your part'}</th><th style={{ width: 180 }}>Progress</th><th /></tr></thead>
          <tbody>
            {(data?.courses || []).map((c) => (
              <tr key={c._id}>
                <td>{c.semesterNo}</td><td><b>{c.code}</b> {c.name}{c.otherDepartment && c.department && <span className="chip grey" style={{ marginLeft: 4 }} title={`A ${c.department} course`}>{c.department}</span>}</td><td>{c.category}</td>
                <td style={{ fontSize: 13 }}>
                  {all ? (<>{c.coordinator ? <>{c.coordinator} <span className="chip blue">coordinator</span></> : <span className="chip grey">no coordinator</span>}<div>{c.divisions.map((d) => `${d.letter}: ${d.faculty || '—'}`).join(' · ')}</div></>)
                    : (<>{c.role === 'coordinator' && <span className="chip blue">Coordinator</span>} {c.mine.length ? `Division ${c.mine.join(', ')}` : (c.role === 'coordinator' ? '' : 'View only')}{c.role !== 'coordinator' && c.coordinator && <div className="muted">Coordinator: {c.coordinator}</div>}</>)}
                </td>
                <td><div className="meter-track"><div className="meter-fill" style={{ width: `${c.pct}%` }} /></div><span className="muted" style={{ fontSize: 12 }}>{c.pct}% · {c.done} of {c.total}</span></td>
                <td><Link className="btn small primary" to={`/course/${c._id}`}>Open</Link></td>
              </tr>
            ))}
            {data && !data.courses.length && <tr><td colSpan={6} className="empty">No courses for this selection. {all ? 'Add them on the Course offerings page.' : 'Ask the department admin to assign your courses.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
