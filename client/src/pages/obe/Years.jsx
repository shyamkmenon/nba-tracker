// Super admin: academic years (add, make current, delete if unused) and curriculum schemes.
import { useEffect, useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';

export default function Years() {
  const { can } = useAuth();
  const edit = can('superadmin', 'hod', 'coordinator');
  const [years, setYears] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [msg, setMsg] = useState(null);
  const [y, setY] = useState({ label: '', startDate: '', endDate: '' });
  const [scheme, setScheme] = useState('');
  const load = () => Promise.all([api('/academic-years'), api('/obe/schemes')]).then(([a, s]) => { setYears(a); setSchemes(s); }).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []);
  const run = async (fn, ok) => { try { const r = await fn(); setMsg({ t: 'ok', m: r?.message || ok }); load(); } catch (e) { setMsg({ t: 'error', m: e.message }); } };

  return (
    <>
      <div className="page-head"><div><h1>Academic years and schemes</h1><p className="sub">One year is the current year (CAY). Course offerings and semesters belong to a year.</p></div></div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <section className="card">
        <h2>Academic years</h2>
        <div className="table-wrap" style={{ border: 0 }}>
          <table>
            <thead><tr><th>Year</th><th>From</th><th>To</th><th>Status</th><th /></tr></thead>
            <tbody>
              {years.map((x) => (
                <tr key={x._id}>
                  <td><b>{x.label}</b></td><td>{fmtDate(x.startDate)}</td><td>{fmtDate(x.endDate)}</td>
                  <td>{x.isCurrent && <span className="chip good">Current</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {edit && !x.isCurrent && <button type="button" className="btn link small" onClick={() => run(() => api(`/academic-years/${x._id}/current`, { method: 'PATCH' }))}>Make current</button>}
                    {edit && !x.isCurrent && <button type="button" className="btn link small" onClick={() => { if (window.confirm(`Delete ${x.label}?`)) run(() => api(`/academic-years/${x._id}`, { method: 'DELETE' })); }}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {edit && (
          <form className="grid2" onSubmit={(e) => { e.preventDefault(); run(() => api('/academic-years', { method: 'POST', body: y }), `${y.label} added.`).then(() => setY({ label: '', startDate: '', endDate: '' })); }}>
            <label className="field">Year<input required placeholder="2027-28" pattern="\d{4}-\d{2}" title="Write the year like 2027-28" value={y.label} onChange={(e) => setY({ ...y, label: e.target.value })} /></label>
            <label className="field">From<input type="date" required value={y.startDate} onChange={(e) => setY({ ...y, startDate: e.target.value })} /></label>
            <label className="field">To<input type="date" required value={y.endDate} onChange={(e) => setY({ ...y, endDate: e.target.value })} /></label>
            <button type="submit" className="btn" style={{ alignSelf: 'end' }}>Add year</button>
          </form>
        )}
      </section>
      <section className="card">
        <h2>Curriculum schemes</h2>
        <p>{schemes.map((s) => s.name).join(', ') || <span className="muted">None yet.</span>}</p>
        {can('superadmin') && (
          <form className="grid2" onSubmit={(e) => { e.preventDefault(); run(() => api('/obe/schemes', { method: 'POST', body: { name: scheme } }), `${scheme} added.`).then(() => setScheme('')); }}>
            <label className="field">New scheme<input required placeholder="2028 Scheme" value={scheme} onChange={(e) => setScheme(e.target.value)} /></label>
            <button type="submit" className="btn" style={{ alignSelf: 'end' }}>Add scheme</button>
          </form>
        )}
      </section>
    </>
  );
}
