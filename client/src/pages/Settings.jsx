import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api.js';

const TRIGGERS = { SEM_START: 'Semester start', MID_TERM: 'Mid-term', LAST_WORKING_DAY: 'Last working day', RESULT_DATE: 'Result date', YEAR_START: 'Year start', YEAR_END: 'Year end', EVENT: 'On each event' };
const REPEATS = { SEMESTER: 'Every semester', WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly', ON_EVENT: 'On each event' };
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

function SetupCard({ programs, years, reload, setMsg }) {
  const [p, setP] = useState({ code: 'CSE-BTECH', name: 'B.Tech Computer Science & Engineering', intake: 60, lateralIntake: 6 });
  const [y, setY] = useState({ label: '2026-27', startDate: '2026-07-01', endDate: '2027-06-30', isCurrent: true });
  const save = async (path, body, ok) => { try { await api(path, { method: 'POST', body }); setMsg({ t: 'ok', m: ok }); reload(); } catch (e) { setMsg({ t: 'error', m: e.message }); } };
  return (
    <section className="card">
      <h2>1. Programme and academic year</h2>
      <p className="muted">Programmes: {programs.map((x) => x.code).join(', ') || 'none yet'} · Years: {years.map((x) => x.label + (x.isCurrent ? ' (CAY)' : '')).join(', ') || 'none yet'}</p>
      <form className="grid2" onSubmit={(e) => { e.preventDefault(); save('/programs', { ...p, intake: Number(p.intake), lateralIntake: Number(p.lateralIntake) }, 'Programme added.'); }}>
        <label className="field">Programme code<input value={p.code} onChange={(e) => setP({ ...p, code: e.target.value })} /></label>
        <label className="field">Name<input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label className="field">Sanctioned intake (N)<input type="number" value={p.intake} onChange={(e) => setP({ ...p, intake: e.target.value })} /></label>
        <label className="field">Lateral intake (N2)<input type="number" value={p.lateralIntake} onChange={(e) => setP({ ...p, lateralIntake: e.target.value })} /></label>
        <button type="submit" className="btn" style={{ alignSelf: 'end' }}>Add programme</button>
      </form>
      <form className="grid2" onSubmit={(e) => { e.preventDefault(); save('/academic-years', y, 'Academic year added.'); }}>
        <label className="field">Academic year<input value={y.label} onChange={(e) => setY({ ...y, label: e.target.value })} /></label>
        <label className="field">Starts<input type="date" value={y.startDate} onChange={(e) => setY({ ...y, startDate: e.target.value })} /></label>
        <label className="field">Ends<input type="date" value={y.endDate} onChange={(e) => setY({ ...y, endDate: e.target.value })} /></label>
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" style={{ height: 20, width: 20 }} checked={y.isCurrent} onChange={(e) => setY({ ...y, isCurrent: e.target.checked })} />Current year (CAY)</label>
        <button type="submit" className="btn" style={{ alignSelf: 'end' }}>Add year</button>
      </form>
    </section>
  );
}

function SemesterCard({ programs, years, semesters, reload, setMsg }) {
  const blank = { program: programs[0]?._id || '', academicYear: years[0]?._id || '', term: 'ODD', startDate: '', midTermDate: '', lastWorkingDay: '', resultDate: '' };
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [result, setResult] = useState(null);
  const [catchUp, setCatchUp] = useState(null);   // { id, label, date } — a semester that has already ended
  useEffect(() => { if (!editing) setForm((f) => ({ ...f, program: f.program || programs[0]?._id || '', academicYear: f.academicYear || years[0]?._id || '' })); }, [programs, years, editing]);

  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v !== ''));
    try {
      if (editing) {
        const { program, academicYear, term, ...dates } = body; // eslint-disable-line no-unused-vars
        await api(`/semesters/${editing}`, { method: 'PATCH', body: dates });
      } else await api('/semesters', { method: 'POST', body });
      setMsg({ t: 'ok', m: 'Semester dates saved. Now create its tasks.' }); setEditing(null); setForm(blank); reload();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  const ended = (s) => s.lastWorkingDay && new Date(s.lastWorkingDay) < new Date(new Date().toDateString());
  async function generate(id, body = {}) {
    try { setResult(await api(`/semesters/${id}/generate-tasks`, { method: 'POST', body })); setCatchUp(null); reload(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  return (
    <section className="card">
      <h2>2. Semester dates</h2>
      <p className="muted">All task due dates are worked out from these. You can change them later and create tasks again; nothing is duplicated.</p>
      <form className="grid2" onSubmit={save}>
        <label className="field">Programme<select disabled={Boolean(editing)} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })}>{programs.map((p) => <option key={p._id} value={p._id}>{p.code}</option>)}</select></label>
        <label className="field">Academic year<select disabled={Boolean(editing)} value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })}>{years.map((y) => <option key={y._id} value={y._id}>{y.label}</option>)}</select></label>
        <label className="field">Term<select disabled={Boolean(editing)} value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })}><option value="ODD">Odd</option><option value="EVEN">Even</option></select></label>
        <label className="field">Semester start<input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
        <label className="field">Mid-term<input type="date" value={form.midTermDate} onChange={(e) => setForm({ ...form, midTermDate: e.target.value })} /></label>
        <label className="field">Last working day<input type="date" value={form.lastWorkingDay} onChange={(e) => setForm({ ...form, lastWorkingDay: e.target.value })} /></label>
        <label className="field">Result date (expected)<input type="date" value={form.resultDate} onChange={(e) => setForm({ ...form, resultDate: e.target.value })} /></label>
        <div className="pills" style={{ alignSelf: 'end' }}>
          <button type="submit" className="btn primary" disabled={!programs.length || !years.length}>{editing ? 'Save dates' : 'Add semester'}</button>
          {editing && <button type="button" className="btn" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}
        </div>
      </form>
      {catchUp && (
        <div className="howto">
          <b>The {catchUp.label} has already ended.</b> Its tasks will be <b>catch-up work</b> (entering past data). Each task keeps its real due date for the record.
          <ul style={{ margin: '6px 0', paddingLeft: 20 }}>
            <li><b>With a catch-up date:</b> every task is due on that date, and the reminders count down to it.</li>
            <li><b>Without a date:</b> the tasks are created quietly — no reminders, no escalation to the HoD, and they are not counted as overdue.</li>
          </ul>
          <div className="pills" style={{ alignItems: 'end' }}>
            <label className="field">Catch-up date<input type="date" value={catchUp.date} onChange={(e) => setCatchUp({ ...catchUp, date: e.target.value })} /></label>
            <button type="button" className="btn primary" disabled={!catchUp.date} onClick={() => generate(catchUp.id, { catchUpBy: catchUp.date })}>Create with this catch-up date</button>
            <button type="button" className="btn" onClick={() => generate(catchUp.id, {})}>Create quietly (no reminders)</button>
            <button type="button" className="btn" onClick={() => setCatchUp(null)}>Cancel</button>
          </div>
        </div>
      )}
      {result && (
        <div className="notice ok">
          {result.catchUp && <div><b>Catch-up semester:</b> {result.quiet ? 'tasks created quietly (no reminders).' : `every task is due on ${fmtDate(result.catchUpBy)}.`}</div>}
          Tasks planned: {result.planned} · new: {result.created} · already there: {result.alreadyThere} · archived (date changed): {result.archived}
          {result.skipped.length > 0 && <div>Waiting for a date: {result.skipped.map((s) => s.template).join(', ')}</div>}
          {result.unassigned.length > 0 && <div>No one has these duties (given to the coordinator): {[...new Set(result.unassigned.map((u) => u.ownerRole))].join(', ')}</div>}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Semester</th><th>Start</th><th>Last working day</th><th>Result</th><th>Tasks created</th><th /></tr></thead>
          <tbody>
            {semesters.map((s) => (
              <tr key={s._id}>
                <td>{s.program?.code} · {s.academicYear?.label} {s.term === 'ODD' ? 'Odd' : 'Even'}</td>
                <td>{fmtDate(s.startDate)}</td><td>{fmtDate(s.lastWorkingDay)}</td><td>{fmtDate(s.resultDate)}</td>
                <td>{s.tasksGeneratedAt ? fmtDate(s.tasksGeneratedAt) : 'Not yet'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn small" onClick={() => { setEditing(s._id); setForm({ program: s.program?._id, academicYear: s.academicYear?._id, term: s.term, startDate: day(s.startDate), midTermDate: day(s.midTermDate), lastWorkingDay: day(s.lastWorkingDay), resultDate: day(s.resultDate) }); }}>Edit dates</button>{' '}
                  <button type="button" className="btn small primary" onClick={() => (ended(s) ? setCatchUp({ id: s._id, label: `${s.academicYear?.label} ${s.term === 'ODD' ? 'odd' : 'even'} semester`, date: s.catchUpBy ? day(s.catchUpBy) : '' }) : generate(s._id))}>{ended(s) ? 'Create catch-up tasks' : 'Create tasks'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TemplatesCard({ setMsg }) {
  const [list, setList] = useState([]);
  const [edit, setEdit] = useState(null);
  const load = () => api('/task-templates').then(setList).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault();
    const body = {
      title: edit.title, trigger: edit.trigger, offsetDays: Number(edit.offsetDays), repeat: edit.repeat, ownerRole: edit.ownerRole,
      criterionCodes: String(edit.criterionCodes).split(',').map((s) => s.trim()).filter(Boolean), isActive: edit.isActive
    };
    try {
      if (edit._id) await api(`/task-templates/${edit._id}`, { method: 'PATCH', body });
      else await api('/task-templates', { method: 'POST', body: { ...body, code: edit.code } });
      setMsg({ t: 'ok', m: 'Template saved. Click "Create tasks" on the semester to apply it.' }); setEdit(null); load();
    } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }
  async function archive(t) {
    if (!window.confirm(`Archive template ${t.code}?`)) return;
    try { await api(`/task-templates/${t._id}`, { method: 'DELETE' }); load(); } catch (err) { setMsg({ t: 'error', m: err.message }); }
  }

  return (
    <section className="card">
      <div className="page-head"><h2>3. Task templates ({list.length})</h2>
        <button type="button" className="btn small" onClick={() => setEdit({ code: `T${String(list.length + 1).padStart(2, '0')}`, title: '', trigger: 'SEM_START', offsetDays: 0, repeat: 'SEMESTER', ownerRole: 'Course faculty', criterionCodes: '', isActive: true })}>+ Add template</button>
      </div>
      {edit && (
        <form className="card" style={{ background: '#F8F9FB' }} onSubmit={save}>
          <div className="grid2">
            {!edit._id && <label className="field">Code<input required value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></label>}
            <label className="field">Task<input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
            <label className="field">Trigger<select value={edit.trigger} onChange={(e) => setEdit({ ...edit, trigger: e.target.value })}>{Object.entries(TRIGGERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Days after trigger (minus = before)<input type="number" value={edit.offsetDays} onChange={(e) => setEdit({ ...edit, offsetDays: e.target.value })} /></label>
            <label className="field">Repeat<select value={edit.repeat} onChange={(e) => setEdit({ ...edit, repeat: e.target.value })}>{Object.entries(REPEATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Owner (duty or role)<input required value={edit.ownerRole} onChange={(e) => setEdit({ ...edit, ownerRole: e.target.value })} /></label>
            <label className="field">Criterion codes<input value={edit.criterionCodes} onChange={(e) => setEdit({ ...edit, criterionCodes: e.target.value })} /></label>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" style={{ height: 20, width: 20 }} checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />Active</label>
          </div>
          <div className="pills"><button type="submit" className="btn primary">Save</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>
      )}
      <div className="table-wrap">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>Code</th><th>Task</th><th>Trigger</th><th>Days</th><th>Repeat</th><th>Owner</th><th /></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t._id} style={t.isActive ? undefined : { opacity: 0.55 }}>
                <td>{t.code}</td><td>{t.title}<div className="muted">{t.criterionCodes.join(', ')}</div></td>
                <td>{TRIGGERS[t.trigger]}</td><td>{t.offsetDays > 0 ? `+${t.offsetDays}` : t.offsetDays}</td><td>{REPEATS[t.repeat]}</td><td>{t.ownerRole}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn link small" onClick={() => setEdit({ ...t, criterionCodes: t.criterionCodes.join(', ') })}>Edit</button>
                  <button type="button" className="btn link small" onClick={() => archive(t)}>Archive</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Settings() {
  const [programs, setPrograms] = useState([]);
  const [years, setYears] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [msg, setMsg] = useState(null);
  const reload = () => Promise.all([api('/programs'), api('/academic-years'), api('/semesters')])
    .then(([p, y, s]) => { setPrograms(p); setYears(y); setSemesters(s); })
    .catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { reload(); }, []);

  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><p className="sub">For the HoD and NBA / programme coordinator. Every change is logged with name and date.</p></div></div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <SetupCard programs={programs} years={years} reload={reload} setMsg={setMsg} />
      <SemesterCard programs={programs} years={years} semesters={semesters} reload={reload} setMsg={setMsg} />
      <TemplatesCard setMsg={setMsg} />
    </>
  );
}
