// R4: QAR evaluation — the IQAC auditor evaluation sheet (UG Engineering Tier-I), for one department, CAY and
// semester. The department does it as an internal audit; an external auditor / evaluator uses the same sheet.
//   - Tick each record that is available. An unticked record is "not available" and needs a reason.
//   - Document-based parts get marks in proportion to the records ticked (rounded to 0.5); formula / band parts
//     are typed. A typed mark can replace a calculated one ("use calculated" brings it back).
//   - The reasons and the evaluator's remarks make the "Observations of Evaluators" column automatically.
//   - Saved automatically. Download the report as PDF (made in the browser) or Word (made by the server).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';
import { prepare, evaluate, fmt, GRADE_TEXT } from '../../../../shared/qarEval.js';
import { makePdf } from './qarEvalPdf.js';

const pad = (n) => String(n).padStart(2, '0');
const round1 = (n) => fmt(Math.round(n * 10) / 10);

export default function QarEval() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const term = params.get('term') === 'even' ? 'even' : 'odd';
  const kind = params.get('kind') === 'external' ? 'external' : 'department';
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [st, setSt] = useState({});
  const [tab, setTab] = useState('front');
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const pending = useRef(null);
  const q = `cay=${encodeURIComponent(cay)}&term=${term}&kind=${kind}${dept ? `&department=${dept}` : ''}`;

  const load = useCallback(() => api(`/qar-eval?${q}`).then((r) => { setD(r); setSt(r.state || {}); }).catch((e) => setMsg({ t: 'error', m: e.message })), [q]);
  useEffect(() => { setD(null); setMsg(null); load(); }, [load]);
  const setP = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p); };

  const prepared = useMemo(() => (d ? prepare(d.sheet) : []), [d]);
  const R = useMemo(() => (d ? evaluate(prepared, st) : null), [prepared, st, d]);
  const ro = !d?.can.edit;

  // save a little after the last change
  const flush = useCallback(async () => {
    if (!pending.current) return;
    const { body } = pending.current; pending.current = null; clearTimeout(timer.current);
    setSaving('Saving…');
    try { await api('/qar-eval', { method: 'PUT', body }); setSaving(`Saved ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`); } catch (e) { setSaving(''); setMsg({ t: 'error', m: `Not saved: ${e.message}` }); }
  }, []);
  useEffect(() => () => { flush(); }, [flush]);
  const update = (patch) => {
    if (ro) return;
    setSt((old) => {
      const next = { ...old };
      for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === '' || v === null) delete next[k]; else next[k] = v; }
      pending.current = { body: { department: d.department, cay: d.cay, term: d.term, kind: d.kind, state: next } };
      clearTimeout(timer.current); timer.current = setTimeout(flush, 700);
      setSaving('Not saved yet…');
      return next;
    });
  };
  const act = async (fn) => { setBusy(true); setMsg(null); try { await flush(); const r = await fn(); if (r?.message) setMsg({ t: 'ok', m: r.message }); } catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); } finally { setBusy(false); } };
  const body = d ? { department: d.department, cay: d.cay, term: d.term, kind: d.kind } : {};

  if (!d || !R) return <><div className="page-head"><div><h1>QAR evaluation</h1></div></div>{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;

  const propose = () => act(async () => {
    const r = await api('/qar-eval/propose', { method: 'POST', body });
    if (!r.matched) return r;
    const ticked = Object.keys(st).some((k) => k.startsWith('c:'));
    if (ticked && !window.confirm(`Replace the ticks and reasons of ${r.matched} records with the department's Document status?`)) return null;
    update(r.set);
    return r;
  });
  const pdf = () => act(async () => { await makePdf({ result: R, state: st, institute: d.institute, kindLabel: d.kinds[d.kind], draft: d.status !== 'final' }); return null; });
  const word = () => act(async () => { await downloadFile(`/qar-eval/word?${q}`); return null; });
  const finalise = () => {
    let extra = {};
    if (d.asAuditor) {
      if (!window.confirm('Complete the audit? The evaluation will be finalised and your access to it ends. The department then writes the action taken report.')) return;
      extra = { confirm: true, confirmation: `Audit completed by the auditor on ${new Date().toLocaleDateString('en-IN')}.` };
    }
    act(async () => { const r = await api('/qar-eval/finalise', { method: 'POST', body: { ...body, ...extra } }); await load(); return r; });
  };
  const reopen = () => { const note = window.prompt('Why is it opened again?'); if (note !== null) act(async () => { const r = await api('/qar-eval/reopen', { method: 'POST', body: { ...body, note } }); await load(); return r; }); };
  const other = d.others.find((o) => o.kind !== d.kind);

  return (
    <div className={`qe${ro ? ' q-ro' : ''}`}>
      <div className="q-top">
        <div>
          <h1>QAR AUDITOR EVALUATION SHEET — UG Engineering Program</h1>
          <p className="q-sub">{d.institute} | NBA Accreditation | Prepared &amp; Owned by IQAC</p>
          <p className="q-sub">Part B — Program Assessment Worksheet (Program Level Criteria, to be assessed by Evaluator) · UG Engineering Tier-I</p>
        </div>
        <div className="pills" style={{ alignItems: 'end', justifyContent: 'flex-end' }}>
          {d.departments.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => setP('id', e.target.value)}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code}</option>)}</select></label>}
          <label className="field">Semester<select value={term} onChange={(e) => setP('term', e.target.value)}><option value="odd">{d.cay} odd</option><option value="even">{d.cay} even</option></select></label>
          <label className="field">Evaluation<select value={kind} onChange={(e) => setP('kind', e.target.value)}><option value="department">By the department</option><option value="external">External auditor</option></select></label>
        </div>
      </div>

      <div className="pills" style={{ marginTop: 10, alignItems: 'center' }}>
        <span className={`st ${d.status === 'final' ? 'st-verified' : 'st-draft'}`}>{d.status === 'final' ? `Final · ${d.finalisedBy} ${fmtDate(d.finalisedAt)}` : 'Draft'}</span>
        <b style={{ fontSize: 16 }}>{fmt(R.got)} / {R.max} ({round1(R.pct)}%)</b>
        {!ro && <span className="muted" style={{ fontSize: 13 }}>{saving || (d.updatedAt ? `Last saved ${fmtDate(d.updatedAt)}${d.updatedBy ? ` by ${d.updatedBy}` : ''}` : 'Changes are saved automatically')}</span>}
        <span style={{ flex: 1 }} />
        {!ro && <button type="button" className="btn" disabled={busy} onClick={propose} title="Tick the records the department marked Available; copy the reasons of those marked Not available">Fill from Document status</button>}
        <button type="button" className="btn primary" disabled={busy} onClick={pdf}>⇩ PDF</button>
        <button type="button" className="btn" disabled={busy} onClick={word}>⇩ Word</button>
        {d.can.finalise && d.status !== 'final' && <button type="button" className="btn" disabled={busy} onClick={finalise}>{d.asAuditor ? 'Complete audit' : 'Finalise'}</button>}
        {d.status === 'final' && d.can.reopen && <button type="button" className="btn" disabled={busy} onClick={reopen}>Reopen</button>}
        {d.status === 'final' && <Link className="btn" to={`/qar/atr?term=${term}&kind=${kind}${dept ? `&id=${dept}` : ''}`}>Action taken report →</Link>}
        {!d.asAuditor && <Link className="btn link small" to={`/qar/report?term=${term}${dept ? `&id=${dept}` : ''}`}>QAR document (Word) →</Link>}
      </div>
      {d.window && !d.window.open && <div className="notice info" style={{ marginTop: 8 }}>{d.window.reason} You can look at the sheet now; ticking and marks open on the audit date.</div>}
      {d.schedule && !d.asAuditor && <p className="q-note">Audit {d.schedule.status === 'completed' ? 'completed' : 'scheduled'}{d.schedule.date ? ` on ${fmtDate(d.schedule.date)}` : ' (date not set)'} · {d.schedule.auditors} auditor(s){d.schedule.atrDue ? ` · ATR due ${fmtDate(d.schedule.atrDue)}` : ''} · <Link to={`/qar/schedule`}>Audit schedule</Link></p>}
      {msg && <div className={`notice ${msg.t}`} role="status" style={{ marginTop: 8 }}>{msg.m}{msg.list?.length > 0 && <ul style={{ margin: '4px 0 0' }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      <p className="q-note">The sheet reflects the criterion workspaces: each record shows the department's status ("Dept: …") with the faculty's remark, and every record you have not decided yet takes that status (available → ticked; not available → the remark becomes the reason). Tick each record that is available. An unticked record counts as <b>not available</b> and needs a reason; the reasons are gathered automatically into the Observations column. For document-based parts, marks are calculated in proportion to the records ticked (full marks when all are available, rounded to 0.5). Parts marked <b>Formula / band</b> need the marks typed. You can type over any calculated mark; your remarks are added to the observations.</p>

      <div className="q-tabs" role="tablist">
        <button type="button" role="tab" className={`q-tab${tab === 'front' ? ' on' : ''}`} onClick={() => setTab('front')}>Front Page<small>{fmt(R.got)} / {R.max}</small></button>
        {R.criteria.map((c) => <button key={c.crit} type="button" role="tab" className={`q-tab${String(tab) === String(c.crit) ? ' on' : ''}`} onClick={() => setTab(c.crit)}>Criterion {c.crit}<small>{fmt(c.got)} / {c.max}</small></button>)}
      </div>

      {tab === 'front'
        ? <Front d={d} R={R} st={st} update={update} ro={ro} go={(c) => { setTab(c); window.scrollTo(0, 0); }} other={other} />
        : <Crit c={R.criteria.find((x) => String(x.crit) === String(tab))} prep={prepared.find((x) => String(x.crit) === String(tab))} st={st} update={update} ro={ro} deptInfo={d.dept} />}
    </div>
  );
}

function Front({ d, R, st, update, ro, go, other }) {
  const inp = (k, type) => <input type={type || 'text'} readOnly={ro} value={st[`m:${k}`] || ''} onChange={(e) => update({ [`m:${k}`]: e.target.value })} />;
  return (
    <div>
      <h3>Audit Details</h3>
      <table className="ad"><tbody>
        <tr><td className="l">Name of Auditee</td><td>{inp('auditee')}</td><td className="l">Program / Degree</td><td>{inp('prog')}</td></tr>
        <tr><td className="l">Date of Audit</td><td>{inp('date', 'date')}</td><td className="l">Department</td><td>{inp('dept')}</td></tr>
        <tr><td className="l">Reporting Period</td><td><div className="pr">From: {inp('from')} To: {inp('to')}</div></td><td className="l">Academic Year and Semester</td><td>{inp('ay')}</td></tr>
        <tr><td className="l">Auditor 1 Name</td><td>{inp('aud1')}</td><td className="l">Auditor 2 Name</td><td>{inp('aud2')}</td></tr>
      </tbody></table>
      <h3>Marks Summary — Criteria-wise</h3>
      <table className="ms"><thead><tr><th>Criterion</th><th>Max Marks</th><th>Auditor Score</th><th>%</th><th>Grade</th></tr></thead><tbody>
        {R.criteria.map((c) => <tr key={c.crit}><td><button type="button" onClick={() => go(c.crit)}>Criterion {c.crit} — {c.title}</button></td><td>{c.max}</td><td>{fmt(c.got)}</td><td>{round1(c.pct)}%</td><td><span className={`grade ${c.grade}`}>{c.grade}</span></td></tr>)}
        <tr className="gt"><td>GRAND TOTAL</td><td>{R.max}</td><td>{fmt(R.got)}</td><td>{round1(R.pct)}%</td><td /></tr>
      </tbody></table>
      <p className="q-note">Auditor scores and grades are filled in automatically from each criterion's sheet. Click a criterion to open it.<br />
        Grade from % of the criterion's maximum marks (NBA): <b>Y</b> (complied) = 75% or above; <b>C</b> (concern) = 60% to below 75%; <b>W</b> (weakness) = 40% to below 60%; <b>D</b> (deficiency) = below 40%.</p>
      <h3>Audit Status</h3>
      <table className="sum"><thead><tr><th>Criterion</th><th>Title</th><th>Max. Marks</th><th>Marks Awarded</th><th>Records available</th><th>Not available</th><th>Reasons missing</th><th>Marks still to enter</th><th>Grade</th></tr></thead><tbody>
        {R.criteria.map((c) => <tr key={c.crit}><td>{c.crit}</td><td>{c.title}</td><td>{c.max}</td><td><b>{fmt(c.got)}</b></td><td>{c.have}</td><td>{c.miss}</td><td className={c.noReason ? 'bad' : 'good'}>{c.noReason}</td><td className={c.todo ? 'bad' : 'good'}>{c.todo}</td><td><b>{c.grade}</b></td></tr>)}
        <tr className="gt"><td colSpan={2}>Total</td><td>{R.max}</td><td>{fmt(R.got)}</td><td>{R.have}</td><td>{R.miss}</td><td>{R.noReason}</td><td>{R.todo}</td><td /></tr>
      </tbody></table>
      {other && <p className="q-note">{d.kinds[other.kind]} for this semester: <b>{fmt(other.summary.got)} / {other.summary.max} ({other.summary.pct}%)</b> · {other.status === 'final' ? 'final' : 'draft'}.</p>}
      <div className="sign"><div>Signature (Program Evaluator 1)</div><div>Signature (Program Evaluator 2)</div></div>
    </div>
  );
}

const DEPT = { available: ['Dept: available', 'dep-ok'], not_available: ['Dept: not available', 'dep-no'], '': ['Dept: not marked', 'dep-none'] };

function Records({ b, prepBlock, st, update, ro, dept }) {
  return (
    <>
      {b.p.map((x) => <span key={x} className="pfile">{x}</span>)}
      {prepBlock.records.map((r, j) => {
        const k = `${b.id}|${j}`; const on = Boolean(st[`c:${k}`]); const why = st[`r:${k}`] || '';
        return (
          <div key={k} className={`rec ${on ? 'yes' : 'no'}`}>
            <label><input type="checkbox" disabled={ro} checked={on} onChange={(e) => update({ [`c:${k}`]: e.target.checked })} /><span>{j + 1}. {r}</span></label>
            {dept?.[k] && <div className={`dep ${DEPT[dept[k].status][1]}`}>{DEPT[dept[k].status][0]}{dept[k].status === 'not_available' && dept[k].reason ? ` — ${dept[k].reason}` : ''}</div>}
            {!on && <div className="reason"><small>Not available — reason (required):</small><textarea readOnly={ro} className={why.trim() ? '' : 'empty'} placeholder="Why is this record not available?" value={why} onChange={(e) => update({ [`r:${k}`]: e.target.value })} /></div>}
          </div>
        );
      })}
      <div className="count">{b.ticked} of {b.total} records available</div>
    </>
  );
}

function Obs({ b, it, st, update, ro }) {
  return (
    <>
      <div className={`auto${b.gaps.length ? '' : ' ok'}`}>
        {!b.gaps.length
          ? <div className="hd">All {b.total} records available{it.kind === 'a' ? `. Full marks for ${b.label}` : ''}.</div>
          : <><div className="hd">Not available ({b.gaps.length} of {b.total} records):</div><ul>{b.gaps.map(([r, w]) => <li key={r}>{r}: {w ? <span className="rs">{w}</span> : <span className="nr">reason not given</span>}</li>)}</ul></>}
      </div>
      <textarea readOnly={ro} placeholder={`Additional remarks for ${b.label} (optional)`} value={st[`o:${b.id}`] || ''} onChange={(e) => update({ [`o:${b.id}`]: e.target.value })} />
    </>
  );
}

function Mark({ p, it, update, ro }) {
  const [text, setText] = useState(null);
  const shown = text !== null ? text : p.val === null ? '' : fmt(p.val);
  return (
    <td className="c mk">
      <input type="number" min="0" max={p.marks} step="0.5" readOnly={ro} aria-label={`Marks for ${p.key}`}
        className={p.val === null ? 'need' : p.typed && it.kind === 'a' ? 'man' : ''} placeholder={p.val === null ? 'enter' : ''} value={shown}
        onChange={(e) => { setText(e.target.value); update({ [`v:${p.key}`]: e.target.value === '' ? undefined : Math.max(0, Math.min(p.marks, Number(e.target.value))) }); }}
        onBlur={() => setText(null)} />
      <small>of {p.marks}</small>
      {p.typed && it.kind === 'a' && !ro && <button type="button" className="rst" onClick={() => update({ [`v:${p.key}`]: undefined })}>use calculated ({fmt(p.auto)})</button>}
    </td>
  );
}

function Crit({ c, prep, st, update, ro, deptInfo }) {
  const pb = (it, id) => prep.items.find((x) => x.no === it.no).blocks.find((b) => b.id === id);
  return (
    <div>
      <h2>Criterion {c.crit}: {c.title} ({c.max})</h2>
      <div className="table-wrap" style={{ border: 0 }}>
        <table className="sh">
          <colgroup><col style={{ width: '5%' }} /><col style={{ width: '12%' }} /><col style={{ width: '4.5%' }} /><col style={{ width: '16%' }} /><col style={{ width: '30%' }} /><col style={{ width: '7%' }} /><col style={{ width: '6.5%' }} /><col style={{ width: '19%' }} /></colgroup>
          <thead>
            <tr><th rowSpan={2}>S.N.</th><th rowSpan={2}>Sub-Criteria</th><th rowSpan={2}>Max. Marks</th><th rowSpan={2}>Evaluation Guidelines (Marks)</th><th rowSpan={2}>Records / Documents to be kept as per P file<br /><span style={{ fontWeight: 400, fontSize: 12 }}>(tick if available)</span></th><th colSpan={2}>Marks Awarded</th><th rowSpan={2}>Observations of Evaluators (Provide Justifications / Reasons)</th></tr>
            <tr className="sub2"><th>Marks</th><th>Total</th></tr>
          </thead>
          <tbody>
            {c.items.flatMap((it) => {
              if (it.group) return [<tr key={it.no} className="grp"><td className="c">{it.no}</td><td>{it.title}</td><td className="c">{pad(it.max)}</td><td colSpan={3} style={{ textAlign: 'right', fontWeight: 600, color: '#5b6475' }}>Total of {it.no} (auto):</td><td className="c"><span className="gtot">{fmt(it.tot)}</span><div style={{ fontSize: 12, fontWeight: 400, color: '#5b6475' }}>out of {it.max}</div></td><td /></tr>];
              const n = it.parts.length; const shared = it.blocks.length === 1 && it.blocks[0].id.endsWith('|S');
              return it.parts.map((p, i) => {
                const b = it.blocks.find((x) => x.id === (shared ? it.blocks[0].id : `${it.no}|${p.letter}`));
                return (
                  <tr key={p.key}>
                    {i === 0 && <><td className="c sn" rowSpan={n}>{it.no}</td><td rowSpan={n}>{it.title}{it.kind === 'e' && <><br /><span className="kind">Formula / band: enter marks</span></>}{deptInfo?.items?.[it.no] && <div className="dep dep-ws">Workspace {deptInfo.items[it.no].ws}: {deptInfo.items[it.no].statusText}{deptInfo.items[it.no].owner ? ` · ${deptInfo.items[it.no].owner}` : ''}</div>}</td><td className="c" rowSpan={n}><b>{pad(it.max)}</b></td></>}
                    <td><div className="pt">{p.text}{n > 1 ? ` (${pad(p.marks)})` : ''}</div></td>
                    {(!shared || i === 0) && <td rowSpan={shared ? n : 1}><Records b={b} prepBlock={pb(it, b.id)} st={st} update={update} ro={ro} dept={deptInfo?.recs} /></td>}
                    <Mark p={p} it={it} update={update} ro={ro} />
                    {i === 0 && <td className="c" rowSpan={n} style={{ verticalAlign: 'middle' }}><div className="total">{fmt(it.tot)}</div><div style={{ fontSize: 12, color: '#5b6475' }}>out of {it.max}</div>{it.pending > 0 && <div style={{ fontSize: 11, color: '#b3261e', fontWeight: 600 }}>{it.pending} to enter</div>}</td>}
                    {(!shared || i === 0) && <td className="obs" rowSpan={shared ? n : 1}><Obs b={b} it={it} st={st} update={update} ro={ro} /></td>}
                  </tr>
                );
              });
            })}
            <tr className="ctot">
              <td colSpan={2}>Total of Criterion {c.crit}:</td><td className="c">{c.max}</td>
              <td colSpan={3} style={{ textAlign: 'right' }}>Overall Marks Awarded for Criterion {c.crit}:</td>
              <td className="c"><span style={{ fontSize: 18 }}>{fmt(c.got)}</span> / {c.max}</td>
              <td>Grade (Y, C, W, D): <span className={`grade ${c.grade}`}>{c.grade}</span> <span style={{ fontWeight: 400 }}>{GRADE_TEXT[c.grade]}</span>
                <div style={{ fontSize: 11.5, fontWeight: 400, color: '#5b6475', marginTop: 4 }}>{round1(c.pct)}% of {c.max}{c.override ? ` · overridden (calculated ${c.autoGrade})` : c.todo ? ` · ${c.todo} mark(s) still to enter` : ''}</div>
                <select disabled={ro} value={st[`g:${c.crit}`] || ''} onChange={(e) => update({ [`g:${c.crit}`]: e.target.value || undefined })} style={{ fontSize: 12, fontWeight: 400, marginTop: 4 }}>
                  <option value="">Auto (from marks)</option><option value="Y">Override: Y</option><option value="C">Override: C</option><option value="W">Override: W</option><option value="D">Override: D</option>
                </select>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="sign"><div>Signature (Program Evaluator 1)</div><div>Signature (Program Evaluator 2)</div></div>
    </div>
  );
}
