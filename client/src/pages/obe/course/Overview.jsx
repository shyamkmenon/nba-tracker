// Course overview (course/index.php): what to do next, returned items, and the full checklist.
import { Link } from 'react-router-dom';
import { useCourse } from './CourseShell.jsx';

const SHORT = { proposed_plan: 'Proposed plan', actual_plan: 'Actual plan', marks: 'Assessments and marks', university: 'University result', exit_survey: 'Exit survey', division_attainment: 'Attainment' };
const PAGE_LINK = (oid, page, akey, l) => `/course/${oid}/${page}?div=${encodeURIComponent(l)}${akey === 'division_attainment' ? `&scope=${encodeURIComponent(l)}` : ''}`;

/** Point 9: every division's plans, marks, results, survey and attainment at a glance (view only for others). */
function Monitor({ data, oid }) {
  const m = data.monitor;
  if (!m.length || !m[0].steps.length) return null;
  const keys = m[0].steps.map((s) => s.akey);
  return (
    <div className="card">
      <h2>Divisions at a glance</h2>
      <p className="muted" style={{ margin: 0 }}>Each faculty member does these steps for their own division. Click a status to open that division's page{data.myDivisions.length ? '' : ' (view only)'}.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Division</th>{keys.map((k) => <th key={k}>{SHORT[k] || k}</th>)}</tr></thead>
          <tbody>
            {m.map((d) => (
              <tr key={d.letter}>
                <td><b>{d.letter}</b> <span className="muted">{d.faculty || 'no faculty yet'}</span>{data.myDivisions.includes(d.letter) && <span className="chip" style={{ marginLeft: 6 }}>yours</span>}</td>
                {d.steps.map((s) => (
                  <td key={s.akey}>
                    {s.page ? <Link to={PAGE_LINK(oid, s.page, s.akey, d.letter)}><span className={`st st-${s.status}`}>{data.statusLabels[s.status]}</span></Link> : <span className={`st st-${s.status}`}>{data.statusLabels[s.status]}</span>}
                    {s.remarks && s.status === 'returned' && <div style={{ fontSize: 12, color: 'var(--bad)' }}>{s.remarks}</div>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export default function Overview() {
  const { data, oid } = useCourse();
  const p = data.progress;
  const next = p.steps.find((s) => !['submitted', 'approved'].includes(s.status));
  const returned = data.checklist.filter((s) => s.status === 'returned');
  return (
    <>
      {returned.map((s) => (
        <div key={s.akey} className="notice error"><b>{s.label}</b> was returned by the reviewer{s.remarks ? `: ${s.remarks}` : '.'} {s.page && <Link to={`/course/${oid}/${s.page}`}>Open it</Link>}</div>
      ))}
      <div className="card">
        {next ? (
          <>
            <h2>Next: {next.label}</h2>
            <p className="muted">
              {p.done} of {p.total} items are submitted{data.cos.length ? `, ${data.cos.length} course outcomes entered` : ''}
              {data.missing ? `, ${data.missing} mapping${data.missing > 1 ? 's' : ''} still to justify` : ''}. Each step's <b>Save and continue</b> button takes you to the next one.
            </p>
            <Link className="btn primary" style={{ alignSelf: 'flex-start' }} to={`/course/${oid}/${next.page}`}>Continue with {next.label.charAt(0).toLowerCase() + next.label.slice(1)}</Link>
          </>
        ) : (<><h2>The course file is complete</h2><p className="muted">Every step is submitted. The HoD or programme coordinator will review and approve them. Submitted course details, COs, mappings and justifications are now locked; use <b>Request a correction</b> on a page to change one.</p></>)}
      </div>
      <Monitor data={data} oid={oid} />
      <p className="muted" style={{ fontSize: 13 }}>Faculty: {data.faculty.map((f) => f.name + (f.coordinator ? ' (coordinator)' : '')).join(', ') || '—'}</p>
      <div className="card">
        <h2>Checklist</h2>
        <table>
          <thead><tr><th>Item</th><th>Status</th><th>Last change</th></tr></thead>
          <tbody>
            {data.checklist.map((s) => (
              <tr key={s.akey} style={s.applicable ? undefined : { color: '#9aa39a' }}>
                <td>{s.applicable && s.page ? <Link to={`/course/${oid}/${s.page}`}>{s.label}</Link> : s.label}
                  {s.remarks && s.status !== 'returned' && <div className="muted" style={{ fontSize: 12 }}>Admin's note: {s.remarks}</div>}</td>
                <td>{s.applicable ? <span className={`st st-${s.status}`}>{data.statusLabels[s.status]}</span> : <span style={{ fontSize: 13 }}>not needed for this course</span>}</td>
                <td className="muted" style={{ fontSize: 12 }}>{s.applicable && s.status !== 'not_started' && s.updatedAt ? `${s.updatedBy ? `${s.updatedBy}, ` : ''}${when(s.updatedAt)}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
