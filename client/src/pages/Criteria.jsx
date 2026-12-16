import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, MANAGERS } from '../auth.jsx';
import TemplateButton from '../components/TemplateButton.jsx';

const TYPES = { FORMULA: 'Formula', COUNT_SLAB: 'Count / slab', EVIDENCE: 'Evidence', COMPUTED_EVIDENCE: 'Computed + evidence' };

/** No criteria in the database yet: the NBA master workbook has not been loaded. */
function EmptyStructure({ superadmin, onLoaded }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  async function loadIt(force = false) {
    setBusy(true);
    const fd = new FormData();
    if (file) fd.append('file', file);
    if (force) fd.append('force', '1');
    try { const r = await api('/criteria/load-master', { method: 'POST', form: fd }); onLoaded({ t: 'ok', m: r.message }); }
    catch (e) { onLoaded({ t: 'error', m: e.message, list: e.errors }); }
    finally { setBusy(false); }
  }
  return (
    <div className="card">
      <h2>The NBA criteria are not loaded yet</h2>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>The Tier-I structure (C1–C9, sub-criteria, rubric parts, task templates and evidence files, 1000 marks) comes from the master workbook <code>NBA_Tier1_Master.xlsx</code>. It has not been loaded into this database.</p>
      {superadmin ? (
        <>
          <p style={{ margin: 0, fontSize: 14 }}>Press the button to load it from the copy in the project's <code>data</code> folder, or choose an updated workbook first. Running it again later is safe: existing items are updated, nothing is deleted.</p>
          <div className="pills" style={{ alignItems: 'center' }}>
            <input type="file" accept=".xlsx" aria-label="Master workbook (optional)" onChange={(e) => setFile(e.target.files[0] || null)} />
            <TemplateButton name="nba-master" label="Download the master workbook (template)" />
            <button type="button" className="btn primary" disabled={busy} onClick={() => loadIt(false)}>{busy ? 'Loading…' : 'Load the NBA structure'}</button>
          </div>
          <p className="muted" style={{ margin: 0 }}>Or, on the server: <code>cd server && npm run seed</code></p>
        </>
      ) : <p className="notice info" style={{ margin: 0 }}>Ask the super admin to load it (NBA criteria page → Load the NBA structure, or <code>npm run seed</code> on the server).</p>}
    </div>
  );
}

export default function Criteria() {
  const { can } = useAuth();
  const manager = can(...MANAGERS);
  const [data, setData] = useState({ tree: [], total: 0, loading: true });
  const [openTop, setOpenTop] = useState('C1');
  const [selCode, setSelCode] = useState('1.1.1');
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);       // { title, maxMarks, guideline }
  const [newPart, setNewPart] = useState(null);  // { part, description, marks, scoringType }
  const [newSub, setNewSub] = useState(null);    // { code, title, maxMarks }

  const load = () => api('/criteria').then((d) => setData({ ...d, loading: false })).catch((e) => { setData({ tree: [], total: 0, loading: false }); setMsg({ t: 'error', m: e.message }); });
  useEffect(() => { load(); }, []);

  const top = data.tree.find((c) => c.code === openTop);
  const sel = top?.children.find((s) => s.code === selCode) || top?.children[0];
  const partsSum = sel ? sel.rubric.reduce((a, r) => a + r.marks, 0) : 0;
  const subsSum = top ? top.children.reduce((a, s) => a + s.maxMarks, 0) : 0;

  async function run(fn, ok) {
    try { await fn(); setMsg({ t: 'ok', m: ok }); setEdit(null); setNewPart(null); setNewSub(null); load(); } catch (e) { setMsg({ t: 'error', m: e.message }); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>NBA structure</h1><p className="sub">The Tier-I criteria, rubric parts and marks, stored as data. Total now: {data.total} marks. To fill a sub-criterion for a year, open <Link to="/nba">Criterion workspaces</Link>.</p></div>
        <div className="pills">
          {can('superadmin') && data.tree.length > 0 && <button type="button" className="btn" title="Read data/NBA_Tier1_Master.xlsx again: changed items are updated, nothing is deleted" onClick={async () => {
            if (!window.confirm('Reload the criteria, rubric parts, task templates and evidence files from the master sheet? Changed items are updated; nothing is deleted.')) return;
            try { const r = await api('/criteria/load-master', { method: 'POST', form: new FormData() }); setMsg({ t: 'ok', m: r.message }); load(); }
            catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); }
          }}>Reload from master sheet</button>}
          {manager && top && <button type="button" className="btn" onClick={() => setNewSub({ code: '', title: '', maxMarks: 0 })}>+ Add sub-criterion to {top.code}</button>}
        </div>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}{msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      {data.loading && <div className="empty">Loading…</div>}
      {!data.loading && !data.tree.length && <EmptyStructure superadmin={can('superadmin')} onLoaded={(m) => { setMsg(m); load(); }} />}
      {data.tree.length > 0 && <div className="row">
        <section className="card tree" aria-label="Criteria tree" style={{ flex: '1 1 280px', padding: 12, gap: 2 }}>
          {data.tree.map((c) => (
            <div key={c.code}>
              <button type="button" className="top" aria-expanded={openTop === c.code} onClick={() => { setOpenTop(c.code); setSelCode(c.children[0]?.code); }}>
                <span>{c.code} {c.title}</span><span className="muted">{c.maxMarks}</span>
              </button>
              {openTop === c.code && c.children.map((s) => (
                <button type="button" key={s.code} className={`sub ${sel?.code === s.code ? 'sel' : ''}`} onClick={() => setSelCode(s.code)}>
                  <span>{s.code} {s.title}</span><span className="muted">{s.maxMarks}</span>
                </button>
              ))}
            </div>
          ))}
        </section>

        <section className="card" style={{ flex: '2 1 480px' }}>
          {newSub && top && (
            <form className="card" style={{ background: '#F8F9FB' }} onSubmit={(e) => { e.preventDefault(); run(() => api('/criteria', { method: 'POST', body: { ...newSub, maxMarks: Number(newSub.maxMarks), level: 'sub', parentCode: top.code } }), 'Sub-criterion added.'); }}>
              <h2>New sub-criterion under {top.code}</h2>
              <div className="grid2">
                <label className="field">Code<input required placeholder="e.g. 2.9" value={newSub.code} onChange={(e) => setNewSub({ ...newSub, code: e.target.value })} /></label>
                <label className="field">Max marks<input type="number" min="0" required value={newSub.maxMarks} onChange={(e) => setNewSub({ ...newSub, maxMarks: e.target.value })} /></label>
              </div>
              <label className="field">Title<input required value={newSub.title} onChange={(e) => setNewSub({ ...newSub, title: e.target.value })} /></label>
              <div className="pills"><button className="btn primary" type="submit">Add</button><button className="btn" type="button" onClick={() => setNewSub(null)}>Cancel</button></div>
            </form>
          )}
          {top && subsSum !== top.maxMarks && <div className="notice info">{top.code}: sub-criteria add up to {subsSum}, but the criterion is worth {top.maxMarks}.</div>}
          {!sel && <p className="muted">Choose a sub-criterion.</p>}
          {sel && (
            <>
              <div className="page-head">
                <div>
                  <span className="muted">{top.code} · {top.title}</span>
                  <h2 style={{ fontSize: 22, marginTop: 4 }}>{sel.code} {sel.title}</h2>
                  <p className="muted" style={{ marginTop: 4 }}>Max {sel.maxMarks} marks</p>
                </div>
                {manager && (
                  <div className="pills">
                    <button type="button" className="btn small" onClick={() => setEdit({ title: sel.title, maxMarks: sel.maxMarks, guideline: sel.guideline || '' })}>Edit</button>
                    <button type="button" className="btn small" onClick={() => { if (window.confirm(`Archive ${sel.code}? It can be restored from the database.`)) run(() => api(`/criteria/${encodeURIComponent(sel.code)}`, { method: 'DELETE' }), `${sel.code} archived.`); }}>Archive</button>
                  </div>
                )}
              </div>
              {edit && (
                <form className="card" style={{ background: '#F8F9FB' }} onSubmit={(e) => { e.preventDefault(); run(() => api(`/criteria/${encodeURIComponent(sel.code)}`, { method: 'PATCH', body: { ...edit, maxMarks: Number(edit.maxMarks) } }), 'Saved.'); }}>
                  <label className="field">Title<input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
                  <label className="field">Max marks<input type="number" min="0" value={edit.maxMarks} onChange={(e) => setEdit({ ...edit, maxMarks: e.target.value })} /></label>
                  <label className="field">What the evaluator looks at<textarea value={edit.guideline} onChange={(e) => setEdit({ ...edit, guideline: e.target.value })} /></label>
                  <div className="pills"><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => setEdit(null)}>Cancel</button></div>
                </form>
              )}
              {sel.guideline && <p>{sel.guideline}</p>}
              {partsSum !== sel.maxMarks && <div className="notice info">Parts add up to {partsSum}, but the maximum is {sel.maxMarks}.</div>}
              <div className="table-wrap" style={{ border: 0 }}>
                <table style={{ minWidth: 560 }}>
                  <thead><tr><th>Part</th><th>What is assessed</th><th>Marks</th><th>Scoring</th><th>File</th>{manager && <th />}</tr></thead>
                  <tbody>
                    {sel.rubric.map((r) => (
                      <tr key={r._id}>
                        <td><b>{r.part}</b></td><td>{r.description}<div className="muted">{r.ownerRole} · {r.timing}</div></td>
                        <td>{r.marks}</td><td><span className="chip grey">{TYPES[r.scoringType]}</span></td>
                        <td><Link to={`/evidence?criterion=${encodeURIComponent(sel.code)}`}>{r.evidenceFiles.join(', ')}</Link></td>
                        {manager && <td><button type="button" className="btn link small" onClick={() => { if (window.confirm(`Archive part ${r.part}?`)) run(() => api(`/rubric/${r._id}`, { method: 'DELETE' }), 'Part archived.'); }}>Archive</button></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {manager && !newPart && <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setNewPart({ part: '', description: '', marks: 0, scoringType: 'EVIDENCE' })}>+ Add part</button>}
              {newPart && (
                <form className="card" style={{ background: '#F8F9FB' }} onSubmit={(e) => { e.preventDefault(); run(() => api(`/criteria/${encodeURIComponent(sel.code)}/rubric`, { method: 'POST', body: { ...newPart, marks: Number(newPart.marks) } }), 'Part added.'); }}>
                  <div className="grid2">
                    <label className="field">Part<input required placeholder="A, B, C…" value={newPart.part} onChange={(e) => setNewPart({ ...newPart, part: e.target.value })} /></label>
                    <label className="field">Marks<input type="number" min="0" required value={newPart.marks} onChange={(e) => setNewPart({ ...newPart, marks: e.target.value })} /></label>
                    <label className="field">Scoring<select value={newPart.scoringType} onChange={(e) => setNewPart({ ...newPart, scoringType: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  </div>
                  <label className="field">What is assessed<input required value={newPart.description} onChange={(e) => setNewPart({ ...newPart, description: e.target.value })} /></label>
                  <div className="pills"><button className="btn primary" type="submit">Add part</button><button className="btn" type="button" onClick={() => setNewPart(null)}>Cancel</button></div>
                </form>
              )}
            </>
          )}
        </section>
      </div>}
    </>
  );
}
