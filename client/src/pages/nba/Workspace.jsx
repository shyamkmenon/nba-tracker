// One NBA sub-criterion for the selected CAY: what NBA looks at, the data form (when there is one), the OBE tables,
// the expected marks, the written answer for the SAR / QAR, the evidence, and verification.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';
import Records from '../../components/nba/Records.jsx';

const words = (t) => (String(t || '').trim() ? String(t).trim().split(/\s+/).length : 0);
const TYPE_TEXT = { FORMULA: 'Formula', COUNT_SLAB: 'Count / slab', EVIDENCE: 'Evidence', COMPUTED_EVIDENCE: 'Computed + evidence' };
const ACTION_TEXT = { saved: 'saved', submitted: 'submitted for verification', verified: 'verified', returned: 'returned', owner: 'owner set to' };

function ObeTable({ t }) {
  if (!t.rows?.length) return <p className="muted" style={{ margin: 0 }}>Nothing to show yet: no course file of this year has data for this table.</p>;
  return (
    <div className="table-wrap" style={{ border: 0 }}>
      <table className="grid-tbl">
        <thead><tr>{t.head.map((h, i) => <th key={i} className="c">{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={String(c.c || '').replace('bad', 'notmet')}>{c.t}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const fmtVal = (x, unit) => (x === null || x === undefined ? '–' : `${x}${unit || ''}`);

/** Paste rows copied from Excel / Google Sheets (columns in the order of the table; tab-separated). */
export function pasteRows(text, columns) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  return lines.map((l) => {
    const cells = l.split('\t');
    const row = {};
    columns.forEach((c, k) => {
      let x = (cells[k] ?? '').trim();
      if (c.options) x = c.options.find((o) => o.toLowerCase() === x.toLowerCase()) || x;
      if (c.type === 'date' && /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.test(x)) { const [, dd, mm, yy] = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); x = `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`; }
      row[c.key] = x;
    });
    return row;
  }).filter((r) => Object.values(r).some(Boolean));
}

function PasteRows({ columns, onRows }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open) return <button type="button" className="btn small" onClick={() => setOpen(true)}>Paste rows from Excel</button>;
  const rows = pasteRows(text, columns);
  return (
    <div className="howto" style={{ width: '100%' }}>
      <b>Paste rows</b> copied from Excel or Google Sheets, with the columns in this order: {columns.map((c) => c.label).join(' · ')}. Dates as dd/mm/yyyy or yyyy-mm-dd.
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%', marginTop: 6 }} aria-label="Rows to paste" />
      <div className="pills"><button type="button" className="btn small primary" disabled={!rows.length} onClick={() => { onRows(rows); setText(''); setOpen(false); }}>Add {rows.length} row{rows.length === 1 ? '' : 's'}</button><button type="button" className="btn small" onClick={() => { setText(''); setOpen(false); }}>Cancel</button></div>
    </div>
  );
}

/** One section of a data form: numbers by year, or a list of rows for each year. */
function FormSection({ sec, rows, values, ro, setVal, shared }) {
  // budgets are per financial year: CAY → CFY
  const head = (y) => <>{sec.fy ? y.rel.replace('CAY', 'CFY') : y.rel}<br /><span className="muted" style={{ fontWeight: 400 }}>{sec.fy ? `FY ${y.label}` : (y.note || y.label)}</span></>;
  const badge = sec.institute ? <span className="kind obe" style={{ marginLeft: 8 }} title="Kept once for the whole institute: every department sees and edits the same data">all departments</span> : (shared ? <span className="kind form" style={{ marginLeft: 8 }}>shared</span> : null);
  if (sec.list) {
    const L = { ...sec.list, columns: sec.list.columns.filter((c) => !c.hidden) };
    const rowsOf = (y) => values[y.label]?.[L.key] || [];
    const setRows = (y, list) => setVal(y.label, L.key, list);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h3 style={{ margin: '10px 0 0', fontSize: 15 }}>{sec.title}{badge}</h3>
        {sec.years.map((y, yi) => (
          <details key={y.label} open={yi === 0} className="list-year">
            <summary><b>{sec.fy ? y.rel.replace('CAY', 'CFY') : y.rel}</b> {y.label} · {rowsOf(y).length} row{rowsOf(y).length === 1 ? '' : 's'}</summary>
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="yeartbl listtbl">
                <thead><tr><th style={{ width: 36 }}>#</th>{L.columns.map((c) => <th key={c.key}>{c.label}{c.help && <div className="muted" style={{ fontWeight: 400, fontSize: 11 }}>{c.help}</div>}</th>)}{!ro && <th style={{ width: 40 }} />}</tr></thead>
                <tbody>
                  {rowsOf(y).map((r, i) => (
                    <tr key={i}><td title={r.ref ? 'Brought in from a faculty semester report' : undefined}>{i + 1}{r.ref ? <span className="kind form" style={{ marginLeft: 3, fontSize: 10 }}>R</span> : null}</td>
                      {L.columns.map((c) => <td key={c.key}>{c.options
                        ? <select disabled={ro} value={r[c.key] || ''} aria-label={`${c.label}, row ${i + 1}`} onChange={(e) => setRows(y, rowsOf(y).map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))}><option value="">—</option>{c.options.map((o) => <option key={o}>{o}</option>)}</select>
                        : <input type={c.type === 'date' ? 'date' : c.type === 'number' || c.type === 'int' ? 'number' : 'text'} step={c.type === 'number' ? 'any' : undefined} readOnly={ro} value={r[c.key] || ''} aria-label={`${c.label}, row ${i + 1}`} onChange={(e) => setRows(y, rowsOf(y).map((x, j) => (j === i ? { ...x, [c.key]: e.target.value } : x)))} />}</td>)}
                      {!ro && <td><button type="button" className="btn small" aria-label={`Remove row ${i + 1}`} onClick={() => setRows(y, rowsOf(y).filter((_, j) => j !== i))}>✕</button></td>}
                    </tr>
                  ))}
                  {!rowsOf(y).length && <tr><td colSpan={L.columns.length + 2} className="muted">No rows yet.</td></tr>}
                </tbody>
              </table>
            </div>
            {!ro && <div className="pills"><button type="button" className="btn small" onClick={() => setRows(y, [...rowsOf(y), {}])}>+ Add a row</button>
              {!rowsOf(y).length && sec.years[yi + 1] && rowsOf(sec.years[yi + 1]).length > 0 && <button type="button" className="btn small" onClick={() => setRows(y, rowsOf(sec.years[yi + 1]).map(({ ref, ...x }) => ({ ...x })))}>Copy the {rowsOf(sec.years[yi + 1]).length} rows of {sec.years[yi + 1].label}</button>}<PasteRows columns={L.columns} onRows={(more) => setRows(y, [...rowsOf(y), ...more])} /></div>}
          </details>
        ))}
        {rows.length > 0 && (
          <table className="yeartbl" style={{ maxWidth: 760 }}><thead><tr><th>Count</th>{sec.years.map((y) => <th key={y.label} className="c">{head(y)}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.label} style={{ background: '#F7F8FA' }}><td><b>{r.label}</b></td>{sec.years.map((y) => <td key={y.label} className="c"><b>{fmtVal(r.values?.[y.rel], r.unit)}</b></td>)}</tr>)}</tbody></table>
        )}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h3 style={{ margin: '10px 0 0', fontSize: 15 }}>{sec.title}{badge}</h3>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="yeartbl">
          <thead><tr><th>Item</th>{sec.years.map((y) => <th key={y.label} className="c">{head(y)}</th>)}</tr></thead>
          <tbody>
            {sec.fields.map((f) => (
              <tr key={f.key}><td>{f.label}{f.help && <div className="muted" style={{ fontSize: 12 }}>{f.help}</div>}</td>
                {sec.years.map((y) => <td key={y.label} className="c"><input type={f.type === 'text' ? 'text' : 'number'} className={f.type === 'text' ? 'wide' : undefined} step={f.type === 'int' ? 1 : 'any'} readOnly={ro} aria-label={`${f.label}, ${y.label}`} value={values[y.label]?.[f.key] ?? ''} onChange={(e) => setVal(y.label, f.key, e.target.value)} /></td>)}</tr>
            ))}
            {rows.map((r) => (
              <tr key={r.label} style={{ background: '#F7F8FA' }}><td><b>{r.label}</b></td>{sec.years.map((y) => <td key={y.label} className="c"><b>{fmtVal(r.values?.[y.rel], r.unit)}</b></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The page of one sub-criterion (/nba/:code). */
export default function Workspace() {
  const { code } = useParams();
  const { cay } = useCay();
  const [params] = useSearchParams();
  return <WorkspaceView code={code} cay={cay} dept={params.get('id') || ''} />;
}

/**
 * One sub-criterion's workspace. embedded: shown inside the list of criterion workspaces (an accordion row), so
 * without the back link and page heading; onChanged tells the list to refresh its status, owner and records.
 */
export function WorkspaceView({ code, cay, dept, embedded = false, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState(null);       // editable copy
  const [busy, setBusy] = useState(false);
  const [remark, setRemark] = useState('');
  const q = `cay=${encodeURIComponent(cay)}${dept ? `&department=${dept}` : ''}`;

  const load = () => api(`/nba-work/${encodeURIComponent(code)}?${q}`).then((r) => {
    setD(r); setErr('');
    setForm({
      partMarks: Object.fromEntries(r.parts.map((p) => { const m = r.workspace.partMarks.find((x) => x.part === p.part); return [p.part, { marks: m?.marks ?? '', note: m?.note || '' }]; })),
      narrative: r.workspace.narrative, evidence: r.workspace.evidence,
      values: r.form ? Object.fromEntries(r.form.sections.map((sec) => [sec.key, Object.fromEntries(sec.years.map((y) => [y.label, JSON.parse(JSON.stringify(sec.values[y.label] || {}))]))])) : {}
    });
  }).catch((e) => setErr(e.message));
  useEffect(() => { setD(null); load(); }, [code, cay, dept]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <>{!embedded && <p><Link to="/nba">← All criterion workspaces</Link></p>}<div className="notice error">{err}</div></>;
  if (!d || !form) return <div className="empty">Loading…</div>;

  const W = d.workspace; const ro = !d.can.edit;
  const V = d.view || { nba: false, data: false, marks: false };   // sections the department shows (R7)
  const body = (mode) => ({
    department: d.department, cay: d.cay, mode, narrative: form.narrative, evidence: form.evidence, values: form.values,
    partMarks: d.parts.map((p) => ({ part: p.part, marks: form.partMarks[p.part].marks === '' ? null : Number(form.partMarks[p.part].marks), note: form.partMarks[p.part].note }))
  });
  async function save(mode) {
    setBusy(true); setMsg(null);
    try { const r = await api(`/nba-work/${encodeURIComponent(code)}`, { method: 'PUT', body: body(mode) }); setMsg({ t: 'ok', m: r.message }); await load(); onChanged?.(); }
    catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); if (mode === 'submit') await load(); }
    finally { setBusy(false); }
  }
  // bring the verified activities of the faculty semester reports into the list (saves the form first)
  async function importReports() {
    setBusy(true); setMsg(null);
    try {
      await api(`/nba-work/${encodeURIComponent(code)}`, { method: 'PUT', body: body('save') });
      const r = await api(`/nba-work/${encodeURIComponent(code)}/import`, { method: 'POST', body: { department: d.department, cay: d.cay } });
      setMsg({ t: r.count ? 'ok' : 'info', m: r.message }); await load(); onChanged?.();
    } catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); }
    finally { setBusy(false); }
  }
  async function review(action) {
    setBusy(true); setMsg(null);
    try { const r = await api(`/nba-work/${encodeURIComponent(code)}/review`, { method: 'POST', body: { department: d.department, cay: d.cay, action, remarks: remark } }); setMsg({ t: 'ok', m: r.message }); setRemark(''); await load(); onChanged?.(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
    finally { setBusy(false); }
  }
  async function setOwner(owner) {
    try { const r = await api(`/nba-work/${encodeURIComponent(code)}/owner`, { method: 'PUT', body: { department: d.department, cay: d.cay, owner: owner || null } }); setMsg({ t: 'ok', m: r.message }); await load(); onChanged?.(); }
    catch (e) { setMsg({ t: 'error', m: e.message }); }
  }
  const setPart = (part, k, v) => setForm({ ...form, partMarks: { ...form.partMarks, [part]: { ...form.partMarks[part], [k]: v } } });
  // put the counts from the faculty profiles into the CAY column of every C5 section that has those fields
  const fillFromProfiles = () => {
    const c = d.suggest?.counts || {}; let n = 0;
    const values = { ...form.values };
    for (const sec of d.form.sections) {
      if (sec.store !== 'C5' || !sec.fields || !values[sec.key]?.[d.suggest.year]) continue;
      const row = { ...values[sec.key][d.suggest.year] };
      for (const f of sec.fields) if (typeof c[f.key] === 'number') { row[f.key] = c[f.key]; n += 1; }
      values[sec.key] = { ...values[sec.key], [d.suggest.year]: row };
    }
    setForm({ ...form, values });
    setMsg({ t: n ? 'ok' : 'info', m: n ? `${n} number(s) filled for ${d.suggest.year} from the faculty profiles. Check them and press Save.` : 'Nothing to fill in this form.' });
  };
  const setVal = (sec, year, key, v) => setForm((f) => ({ ...f, values: { ...f.values, [sec]: { ...f.values[sec], [year]: { ...f.values[sec][year], [key]: v } } } }));
  const computed = d.form?.result?.parts || {};
  const live = d.parts.reduce((a, p) => {
    const v = Object.prototype.hasOwnProperty.call(computed, p.part) ? computed[p.part] : form.partMarks[p.part].marks;
    return a + (v === '' || v === null || v === undefined ? 0 : Math.min(p.marks, Math.max(0, Number(v) || 0)));
  }, 0);
  const n = words(form.narrative);
  const formulaType = d.parts.some((p) => p.scoringType === 'FORMULA' || p.scoringType === 'COUNT_SLAB');
  const fileNos = [...new Set(d.parts.flatMap((p) => p.evidenceFiles))];
  const sharedStores = new Set(['4A', 'C5']);

  return (
    <>
      {embedded ? (
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 13 }}>{d.criterion.maxMarks} marks · CAY {d.cay} · <Link to={`/nba/${encodeURIComponent(d.criterion.code)}${dept ? `?id=${dept}` : ''}`}>Open on its own page ↗</Link></span>
          {V.marks && <span className="muted" style={{ fontSize: 13 }}>Expected: <b style={{ color: 'var(--navy)', fontSize: 16 }}>{Math.round(live * 100) / 100}</b> / {d.criterion.maxMarks}</span>}
        </div>
      ) : <>
      <p style={{ margin: 0 }}><Link to="/nba">← All criterion workspaces</Link></p>
      <div className="page-head">
        <div>
          <h1>{d.criterion.code} {d.criterion.title}</h1>
          <p className="sub">{d.criterion.parent ? `${d.criterion.parent.code} · ${d.criterion.parent.title}` : ''} · <b>{d.criterion.maxMarks} marks</b> · CAY {d.cay}</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <span className={`st st-${W.status}`} style={{ fontSize: 14 }}>{W.statusText}</span>
          {V.marks && <span className="muted" style={{ fontSize: 13 }}>Expected: <b style={{ color: 'var(--navy)', fontSize: 18 }}>{Math.round(live * 100) / 100}</b> / {d.criterion.maxMarks}</span>}
        </div>
      </div>
      </>}

      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}{msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      {W.status === 'returned' && W.remarks && <div className="notice error"><b>Returned for correction:</b> {W.remarks}</div>}
      {(W.status === 'submitted' || W.status === 'verified') && <div className="notice info">{W.status === 'submitted' ? 'Submitted for verification, so it is locked.' : `Verified${W.verifiedAt ? ` on ${fmtDate(W.verifiedAt)}` : ''}, so it is locked.`} The reviewer can return it if something must change.</div>}

      <div className="card">
        <div className="pills" style={{ alignItems: 'end', justifyContent: 'space-between' }}>
          <div><h2>Owner</h2><p className="muted" style={{ margin: 0, fontSize: 14 }}>{W.owner ? `${W.owner.name}${W.owner.designation ? `, ${W.owner.designation}` : ''} fills this sub-criterion.` : 'Nobody owns it yet. Until then, the HoD / programme coordinator can fill it.'}{d.team?.coordinator ? ` Criterion coordinator: ${d.team.coordinator.name} (can also fill it).` : ''}</p>
            {W.deadline && <p style={{ margin: '4px 0 0', fontSize: 14 }}>Deadline: <b style={{ color: W.deadline.overdue ? 'var(--bad)' : undefined }}>{fmtDate(W.deadline.date)}</b>{W.deadline.overdue ? ` — ${-W.deadline.daysLeft} day(s) overdue` : W.status !== 'submitted' && W.status !== 'verified' ? ` — ${W.deadline.daysLeft === 0 ? 'today' : `${W.deadline.daysLeft} day(s) left`}` : ''}{W.ownDeadline && W.criterionDeadline ? <span className="muted"> (criterion deadline {fmtDate(W.criterionDeadline)})</span> : !W.ownDeadline && W.criterionDeadline ? <span className="muted"> (the criterion's deadline)</span> : null}</p>}
          </div>
          {d.can.assign && (
            <label className="field">Change owner
              <select value={W.owner?._id || ''} onChange={(e) => setOwner(e.target.value)}>
                <option value="">— no owner —</option>
                {d.people.map((p) => <option key={p._id} value={p._id}>{p.name}{p.designation ? `, ${p.designation}` : ''}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {V.nba && <div className="card">
        <h2>What NBA looks at</h2>
        {d.criterion.guideline && <p className="howto">{d.criterion.guideline}</p>}
        <div className="table-wrap" style={{ border: 0 }}>
          <table>
            <thead><tr><th style={{ width: 50 }}>Part</th><th>What is assessed</th><th style={{ width: 70 }}>Marks</th><th>Type</th><th>Evidence file</th><th>Who / when</th></tr></thead>
            <tbody>{d.parts.map((p) => (
              <tr key={p.part}><td><b>{p.part}</b></td><td>{p.description}</td><td>{p.marks}</td><td>{TYPE_TEXT[p.scoringType] || p.scoringType}</td><td>{p.evidenceFiles.join(', ') || '–'}</td><td style={{ fontSize: 13 }}>{[p.ownerRole, p.timing].filter(Boolean).join(' · ') || '–'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>}

      <Records code={d.criterion.code} cay={d.cay} department={d.department} />

      {V.data && (d.form ? (
        <div className="card">
          <h2>Data</h2>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>Numbers are kept for each actual academic year (or batch), so a number entered once moves from CAY to CAYm1 to CAYm2 as the years pass. Sections marked "shared" are the same numbers in every sub-criterion that uses them.</p>
          {d.imports && (
            <div className="howto">
              <b>From the faculty semester reports:</b> {d.imports.count ? `${d.imports.count} verified activit${d.imports.count === 1 ? 'y is' : 'ies are'} not in the list yet.` : 'every verified activity is already in the list.'}
              {d.imports.waiting > 0 && ` ${d.imports.waiting} more wait${d.imports.waiting === 1 ? 's' : ''} for the coordinator to verify the document${d.imports.waiting === 1 ? '' : 's'} (Faculty semester reports).`}
              {' '}Rows brought in are marked <span className="kind form" style={{ fontSize: 10 }}>R</span>; you can still correct or remove them, and type rows for years before the app was used.
              {!ro && d.imports.count > 0 && <div style={{ marginTop: 6 }}><button type="button" className="btn small" disabled={busy} onClick={importReports}>Add the {d.imports.count} reported activit{d.imports.count === 1 ? 'y' : 'ies'} to the list</button> <span className="muted" style={{ fontSize: 13 }}>Your changes are saved first.</span></div>}
            </div>
          )}
          {d.suggest && !ro && (
            <div className="howto">
              <b>Faculty numbers for {d.suggest.year}</b> can be counted from the NBA profiles of the {d.suggest.people} faculty (My semester report → My NBA profile).
              {d.suggest.counts.missing?.length > 0 && <span> Profiles not complete: {d.suggest.counts.missing.slice(0, 8).join(', ')}{d.suggest.counts.missing.length > 8 ? ' …' : ''}.</span>}
              <div style={{ marginTop: 6 }}><button type="button" className="btn small" onClick={fillFromProfiles}>Fill {d.suggest.year} from faculty profiles</button> <span className="muted" style={{ fontSize: 13 }}>Check the numbers, then Save.</span></div>
            </div>
          )}
          {d.form.result.fill && !ro && (
            <div className="howto">
              <b>{d.form.result.fill.label}</b>{d.form.result.fill.note ? <span> {d.form.result.fill.note}</span> : null}
              <div style={{ marginTop: 6 }}><button type="button" className="btn small" onClick={() => { const f = d.form.result.fill; Object.entries(f.values).forEach(([k, v]) => setVal(f.section, f.year || 'CAY', k, String(v))); }}>Fill the table</button> <span className="muted" style={{ fontSize: 13 }}>Check the numbers, then Save.</span></div>
            </div>
          )}
          {d.form.sections.map((sec) => <FormSection key={sec.key} sec={sec} rows={d.form.result.rows.filter((r) => r.section === sec.key)} values={form.values[sec.key]} ro={ro} setVal={(y, k, v) => setVal(sec.key, y, k, v)} shared={sharedStores.has(sec.store)} />)}
          {d.form.result.rows.some((r) => !r.section) && (() => {
            // numbers worked out from other sub-criteria (no section of their own here)
            const free = d.form.result.rows.filter((r) => !r.section);
            const rels = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3', 'CAYm4', 'CAYm5', 'CAYm6'].filter((k) => free.some((r) => r.values && Object.prototype.hasOwnProperty.call(r.values, k)));
            return (
              <div className="table-wrap" style={{ border: 0 }}>
                <table className="yeartbl" style={{ maxWidth: 900 }}>
                  <thead><tr><th>Worked out</th>{rels.map((k) => <th key={k} className="c">{k}</th>)}</tr></thead>
                  <tbody>{free.map((r) => <tr key={r.label} style={{ background: '#F7F8FA' }}><td><b>{r.label}</b></td>{rels.map((k) => <td key={k} className="c"><b>{fmtVal(r.values?.[k], r.unit)}</b></td>)}</tr>)}</tbody>
                </table>
              </div>
            );
          })()}
          {d.form.result.error && <div className="notice error">{d.form.result.error}</div>}
          {d.form.result.steps.length > 0 && <div className="howto"><b>How the marks are worked out</b><ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{d.form.result.steps.map((s) => <li key={s}>{s}</li>)}</ul></div>}
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Results update after Save.</p>
        </div>
      ) : formulaType && !d.obe ? (
        <div className="notice info">The data form for {d.criterion.code} is not set up yet. It will be added when the department shares this sub-criterion's requirements. Until then, give your expected marks below (if the "Expected marks" section is shown).</div>
      ) : null)}

      {V.data && d.faculty && (
        <div className="card">
          <h2>From the faculty semester reports</h2>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>What the faculty reported for {d.criterion.code} ({d.categories.map((c) => c.label).join('; ')}) in {d.cay} and the two years before. Their documents are in the evidence list below once uploaded. <Link to="/faculty-reports">Faculty semester reports</Link></p>
          {!d.faculty.length ? <p className="muted" style={{ margin: 0 }}>Nothing reported yet.</p> : (
            <table>
              <thead><tr><th>Year</th><th>Faculty</th><th>Activity</th><th>Date</th><th>Document</th></tr></thead>
              <tbody>{d.faculty.map((a) => (
                <tr key={a._id}><td>{a.cay} {a.term}</td><td>{a.by}</td><td>{a.title}</td><td>{a.date ? fmtDate(a.date) : '—'}</td>
                  <td>{a.evidence.map((e) => <span key={e._id} className={`chip ${{ verified: 'good', rejected: 'bad' }[e.status] || 'warn'}`} style={{ marginRight: 4 }}>{e.status}</span>)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {V.data && d.obe && (
        <div className="card">
          <h2>From the OBE course files ({d.cay})</h2>
          {d.obe.missingYear ? <p className="notice info">The academic year {d.cay} is not set up in the app yet (Institution set-up → Years and schemes), so there are no course files for it.</p>
            : <>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{d.obe.courses} course file(s). These tables fill themselves as the course files are completed. <Link to="/obe/nba">Open all OBE tables for the SAR / QAR</Link></p>
              {d.obe.tables.map((t) => <div key={t.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><h3 style={{ margin: '8px 0 0', fontSize: 15 }}>{t.title}</h3><ObeTable t={t} /></div>)}
            </>}
        </div>
      )}

      {V.marks && <div className="card">
        <h2>Expected marks</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>For each part, the marks you expect NBA to give, with a short reason. Parts worked out by a formula are filled in for you.</p>
        <div className="table-wrap" style={{ border: 0 }}>
          <table>
            <thead><tr><th style={{ width: 50 }}>Part</th><th>What is assessed</th><th style={{ width: 120 }}>Expected</th><th>Reason (for the reviewer)</th></tr></thead>
            <tbody>{d.parts.map((p) => {
              const auto = Object.prototype.hasOwnProperty.call(computed, p.part);
              return (
                <tr key={p.part}>
                  <td><b>{p.part}</b></td><td style={{ fontSize: 14 }}>{p.description}</td>
                  <td>{auto ? <span><b>{computed[p.part] ?? '–'}</b> / {p.marks}<br /><span className="kind form">{computed[p.part] === null ? 'formula: data needed' : 'formula'}</span></span>
                    : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><input type="number" min="0" max={p.marks} step="0.5" readOnly={ro} style={{ width: 70 }} aria-label={`Expected marks for part ${p.part}`} value={form.partMarks[p.part].marks} onChange={(e) => setPart(p.part, 'marks', e.target.value)} /> / {p.marks}{d.form?.result?.bands?.[p.part] && <span className="kind form" title="The data puts the marks in this range">range {d.form.result.bands[p.part].join('–')}</span>}</span>}</td>
                  <td><textarea rows={2} readOnly={ro} aria-label={`Reason for part ${p.part}`} value={form.partMarks[p.part].note} onChange={(e) => setPart(p.part, 'note', e.target.value)} style={{ width: '100%' }} /></td>
                </tr>
              );
            })}
            <tr style={{ background: '#F7F8FA' }}><td colSpan={2} style={{ textAlign: 'right' }}><b>Total</b></td><td><b>{Math.round(live * 100) / 100}</b> / {d.criterion.maxMarks}</td><td /></tr>
            </tbody>
          </table>
        </div>
      </div>}

      {d.can.answer !== false && <div className="card">
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Answer for the SAR / QAR</h2>
          <span className={`wordcount ${n < d.minWords ? 'bad' : 'good'}`}>{n} words{n < d.minWords ? ` (at least ${d.minWords} to submit)` : ''}</span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Write what the department does for this sub-criterion, as it should appear in the report: the process, the numbers, and where the evidence is.</p>
        <textarea rows={10} readOnly={ro} aria-label="Answer for the SAR / QAR" value={form.narrative} onChange={(e) => setForm({ ...form, narrative: e.target.value })} style={{ width: '100%' }} />
      </div>}

      <div className="card">
        <div className="pills" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Evidence</h2>
          <Link className="btn" to={`/evidence?criterion=${encodeURIComponent(d.criterion.code)}${fileNos[0] ? `&file=${encodeURIComponent(fileNos[0])}` : ''}`}>Upload evidence</Link>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Files in the evidence vault tagged {d.criterion.code}{fileNos.length ? ` or filed under ${fileNos.join(', ')}` : ''}. Tick the ones that support this answer.</p>
        {!d.evidence.length ? <p className="muted" style={{ margin: 0 }}>No evidence uploaded yet.</p> : (
          <div>{d.evidence.map((e) => (
            <label key={e._id} className="ev-row">
              <input type="checkbox" disabled={ro} checked={form.evidence.includes(e._id)} onChange={(x) => setForm({ ...form, evidence: x.target.checked ? [...form.evidence, e._id] : form.evidence.filter((y) => y !== e._id) })} />
              <span style={{ flex: 1 }}><b>{e.title}</b> <span className="muted">· {e.type}{e.fileNo ? ` · ${e.fileNo}` : ''} · {e.by} · {fmtDate(e.at)}</span></span>
              <span className={`chip ${e.status === 'verified' ? 'good' : e.status === 'rejected' ? 'bad' : 'warn'}`}>{e.status}</span>
            </label>
          ))}</div>
        )}
      </div>

      {(d.can.edit || d.can.review) && (
        <div className="savebar">
          {d.can.edit && <>
            <button type="button" className="btn" disabled={busy} onClick={() => save('save')}>Save</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => save('submit')}>Submit for verification</button>
          </>}
          {d.can.review && (W.status === 'submitted' || W.status === 'verified') && <>
            <input style={{ flex: '1 1 260px', height: 38 }} placeholder="Remark (needed to return)" value={remark} onChange={(e) => setRemark(e.target.value)} aria-label="Reviewer's remark" />
            {W.status === 'submitted' && <button type="button" className="btn primary" disabled={busy} onClick={() => review('verify')}>Verify</button>}
            <button type="button" className="btn danger" disabled={busy} onClick={() => review('return')}>Return for correction</button>
          </>}
        </div>
      )}
      {!d.can.edit && !d.can.review && !d.can.fill && <p className="muted" style={{ fontSize: 13 }}>You can view this workspace. {W.owner ? `${W.owner.name} fills it.` : ''}</p>}

      {d.history.length > 0 && (
        <details className="card">
          <summary style={{ cursor: 'pointer' }}><b>History</b></summary>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14 }}>{d.history.map((h, i) => <li key={i}>{fmtDate(h.at)} · {h.by} {ACTION_TEXT[h.action] || h.action}{h.note ? `: ${h.note}` : ''}</li>)}</ul>
        </details>
      )}
    </>
  );
}
