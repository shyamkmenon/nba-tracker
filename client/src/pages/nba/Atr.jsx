// R5: Action Taken Report on a QAR audit. After an evaluation is finalised, every sub-criterion with an auditor remark
// is a row. The criterion coordinator writes the action taken, a deadline and the responsible person; then each
// criterion goes: PC verifies → HoD verifies → IQAC adds remarks → principal responds → closed. Any verifier can
// return it to the coordinator. Deadlines bring reminders until the action is marked done.
import { exportLogoDataUrl } from '../../branding.js';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, downloadFile, fmtDate } from '../../api.js';
import { useCay } from '../../components/nba/Cay.jsx';
import { loadJsPdf } from './qarEvalPdf.js';

const FORWARD = { action: 'Submit to PC', pc: 'Verify and send to HoD', hod: 'Verify and send to IQAC', iqac: 'Send to Principal', principal: 'Approve and close' };
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

function Pipeline({ stage, stages, short }) {
  const at = stages.indexOf(stage);
  return (
    <span className="atr-pipe">
      {stages.map((s, i) => <span key={s} className={`atr-step${i < at ? ' done' : i === at ? ' now' : ''}`}>{short[s]}</span>)}
    </span>
  );
}

function Row({ r, sec, d, q, setMsg, reload }) {
  const [x, setX] = useState(r);
  useEffect(() => setX(r), [r]);
  const coordEdit = sec.isCoordinator && sec.stage === 'action';
  const save = async (patch) => {
    try { await api(`/atr/row/${encodeURIComponent(r.key)}`, { method: 'PUT', body: { ...q, ...patch } }); await reload(); } catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  const remark = async (text) => {
    try { await api(`/atr/row/${encodeURIComponent(r.key)}/remark`, { method: 'PUT', body: { ...q, text } }); await reload(); } catch (e) { setMsg({ t: 'error', m: e.message }); }
  };
  const canIqac = sec.can.act && sec.stage === 'iqac';
  const canPrin = sec.can.act && sec.stage === 'principal';
  return (
    <tr style={r.dropped ? { opacity: 0.45 } : undefined}>
      <td><b><Link to={`/nba/${r.key}`}>{r.key}</Link></b><div style={{ fontSize: 12.5 }}>{r.title}</div><div className="muted" style={{ fontSize: 12 }}>{r.marks} / {r.max} marks</div>{r.dropped && <div className="muted" style={{ fontSize: 12 }}>(remark withdrawn)</div>}</td>
      <td style={{ fontSize: 13, whiteSpace: 'pre-line' }}>{r.remarks}</td>
      <td>
        {coordEdit
          ? <textarea rows={3} style={{ width: '100%' }} placeholder="Action taken / planned" value={x.action} onChange={(e) => setX({ ...x, action: e.target.value })} onBlur={() => x.action !== r.action && save({ action: x.action })} />
          : <div style={{ fontSize: 13, whiteSpace: 'pre-line' }}>{r.action || <span className="muted">Not written yet</span>}</div>}
        <div className="pills" style={{ gap: 8, marginTop: 6, alignItems: 'center', fontSize: 13 }}>
          {coordEdit
            ? <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontWeight: 400 }}>Deadline <input type="date" value={x.deadline} onChange={(e) => { setX({ ...x, deadline: e.target.value }); save({ deadline: e.target.value || null }); }} /></label>
            : r.deadline && <span>Deadline: <b style={{ color: r.overdue ? 'var(--bad)' : undefined }}>{day(r.deadline)}</b></span>}
          {coordEdit
            ? <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontWeight: 400 }}>Responsible <select value={x.responsible} onChange={(e) => { setX({ ...x, responsible: e.target.value }); save({ responsible: e.target.value || null }); }}><option value="">—</option>{d.people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>
            : r.responsibleName && <span>Responsible: {r.responsibleName}</span>}
        </div>
        <div style={{ marginTop: 6, fontSize: 13 }}>
          {sec.isCoordinator && !r.dropped
            ? <label style={{ display: 'flex', flexDirection: 'row', gap: 6, alignItems: 'center', fontWeight: 600, color: r.done ? 'var(--good)' : undefined }}><input type="checkbox" checked={r.done} onChange={(e) => save({ done: e.target.checked })} /> Action completed{r.doneAt ? ` on ${fmtDate(r.doneAt)}` : ''}</label>
            : r.done ? <b style={{ color: 'var(--good)' }}>✓ Completed {r.doneAt ? fmtDate(r.doneAt) : ''}</b> : r.deadline ? <span className={r.overdue ? 'bad' : 'muted'} style={r.overdue ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>{r.overdue ? 'Overdue' : 'Open'}</span> : null}
          {sec.isCoordinator && r.done && <input style={{ width: '100%', marginTop: 4 }} placeholder="Completion note (optional)" value={x.doneNote || ''} onChange={(e) => setX({ ...x, doneNote: e.target.value })} onBlur={() => x.doneNote !== r.doneNote && save({ doneNote: x.doneNote })} />}
          {!sec.isCoordinator && r.doneNote && <div className="muted">{r.doneNote}</div>}
        </div>
      </td>
      <td>{canIqac
        ? <textarea rows={3} style={{ width: '100%' }} placeholder="Remarks by IQAC" value={x.iqacRemark} onChange={(e) => setX({ ...x, iqacRemark: e.target.value })} onBlur={() => x.iqacRemark !== r.iqacRemark && remark(x.iqacRemark)} />
        : <div style={{ fontSize: 13, whiteSpace: 'pre-line' }}>{r.iqacRemark}</div>}</td>
      <td>{canPrin
        ? <textarea rows={3} style={{ width: '100%' }} placeholder="Principal response" value={x.principalResponse} onChange={(e) => setX({ ...x, principalResponse: e.target.value })} onBlur={() => x.principalResponse !== r.principalResponse && remark(x.principalResponse)} />
        : <div style={{ fontSize: 13, whiteSpace: 'pre-line' }}>{r.principalResponse}</div>}</td>
    </tr>
  );
}

function Section({ s, d, q, act, busy, setMsg, reload }) {
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(s.can.act || s.isCoordinator || s.counts.overdue > 0);
  return (
    <section className={`card crit-card${open ? ' is-open' : ''}`}>
      <button type="button" className="crit-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="chev" aria-hidden="true">▸</span>
        <h2>Criterion {s.crit} · {s.title}</h2>
        <span className="crit-chips">
          <Pipeline stage={s.stage} stages={d.stages} short={d.stageShort} />
          <span className="muted">{s.counts.total} remark{s.counts.total === 1 ? '' : 's'} · {s.counts.done} done</span>
          {s.counts.overdue > 0 && <span className="st st-returned">{s.counts.overdue} overdue</span>}
          {s.can.act && <span className="kind form">Waiting for you</span>}
        </span>
      </button>
      {open && (
        <>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Criterion coordinator: <b>{s.coordinator || 'not set (HoD / PC write the actions)'}</b> · Now: <b>{s.stageLabel}</b></p>
          <div className="table-wrap" style={{ border: 0 }}>
            <table className="atr-table">
              <thead><tr><th style={{ width: '13%' }}>Sub criterion</th><th style={{ width: '24%' }}>Auditor remarks</th><th style={{ width: '29%' }}>Action taken</th><th style={{ width: '17%' }}>Remarks by IQAC</th><th style={{ width: '17%' }}>Principal response</th></tr></thead>
              <tbody>{s.rows.map((r) => <Row key={r.key} r={r} sec={s} d={d} q={q} setMsg={setMsg} reload={reload} />)}</tbody>
            </table>
          </div>
          {s.can.act && (
            <div className="pills" style={{ alignItems: 'end' }}>
              <label className="field" style={{ flex: '1 1 300px' }}>Note (needed when returning)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder={s.stage === 'action' ? 'optional' : 'e.g. Verified; deadlines are fine'} /></label>
              <button type="button" className="btn primary" disabled={busy} onClick={() => act(() => api(`/atr/section/${s.crit}/forward`, { method: 'POST', body: { ...q, note } }).then((r) => { setNote(''); return r; }))}>{FORWARD[s.stage]}</button>
              {s.stage !== 'action' && <button type="button" className="btn" disabled={busy} onClick={() => act(() => api(`/atr/section/${s.crit}/return`, { method: 'POST', body: { ...q, note } }).then((r) => { setNote(''); return r; }))}>Return to coordinator</button>}
            </div>
          )}
          {s.history.length > 0 && (
            <details><summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>History</summary>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>{s.history.map((h, i) => <li key={i}>{fmtDate(h.at)} · {h.by} · {h.action}{h.from || h.to ? ` (${h.from || '—'} → ${h.to})` : ''}{h.note ? ` — ${h.note}` : ''}</li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

async function atrPdf(d) {
  const { jsPDF } = await loadJsPdf();
  const A = (t) => String(t ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '-');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const M = 12;
  // the college's logo (it carries the name) in place of the name, unless the super admin turned it off
  const logo = await exportLogoDataUrl();
  let o = 0;
  doc.setFont('helvetica', 'bold');
  if (logo) { const h = 18; const w = Math.min(110, (logo.w / logo.h) * h); doc.addImage(logo.url, 'PNG', (W - w) / 2, 7, w, (w / logo.w) * logo.h); o = 12; }
  else { doc.setFontSize(13); doc.text(A(d.institute), W / 2, 16, { align: 'center' }); }
  doc.setFontSize(11); doc.text(A(`Department of ${d.meta.dept || ''}`), W / 2, 22 + o, { align: 'center' });
  doc.setFontSize(12); doc.setTextColor(31, 58, 95); doc.text('ACTION TAKEN REPORT ON QAR AUDIT', W / 2, 29 + o, { align: 'center' }); doc.setTextColor(0);
  const L = { fontStyle: 'bold', fillColor: [242, 244, 247] }; const m = d.meta;
  doc.autoTable({ startY: 33 + o, margin: { left: M, right: M }, theme: 'grid', styles: { fontSize: 8.5, cellPadding: 1.6, textColor: 0, lineColor: [0, 0, 0], lineWidth: 0.2 },
    body: [[{ content: 'Name of Auditee', styles: L }, A(m.auditee), { content: 'Program / Degree', styles: L }, A(m.prog)], [{ content: 'Date of Audit', styles: L }, m.date ? m.date.split('-').reverse().join('-') : '', { content: 'Department', styles: L }, A(m.dept)], [{ content: 'Reporting Period', styles: L }, A(`From: ${m.from}    To: ${m.to}`), { content: 'Academic Year and Semester', styles: L }, A(m.ay)], [{ content: 'Auditor 1 Name', styles: L }, A(m.aud1), { content: 'Auditor 2 Name', styles: L }, A(m.aud2)]] });
  const body = [];
  for (const s of d.sections) {
    const rows = s.rows.filter((r) => !r.dropped);
    rows.forEach((r, i) => {
      const action = [r.action, r.deadline ? `Deadline: ${day(r.deadline)}` : '', r.responsibleName ? `Responsible: ${r.responsibleName}` : '', r.done ? `Completed${r.doneAt ? ` on ${fmtDate(r.doneAt)}` : ''}` : r.deadline ? (r.overdue ? 'Status: overdue' : 'Status: open') : ''].filter(Boolean).join('\n');
      const row = [];
      if (i === 0) row.push({ content: A(`Criterion ${s.crit}\n${s.title}`), rowSpan: rows.length, styles: { fontStyle: 'bold' } });
      row.push(A(`${r.key} ${r.title}`), A(r.remarks), A(action), A(r.iqacRemark), A(r.principalResponse));
      body.push(row);
    });
  }
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 6, margin: { left: M, right: M, top: 14, bottom: 14 }, theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 1.4, textColor: 0, valign: 'top', lineColor: [0, 0, 0], lineWidth: 0.2 },
    headStyles: { fillColor: [217, 226, 243], textColor: 0, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 36 }, 2: { cellWidth: 62 }, 3: { cellWidth: 66 } },
    head: [['Criterion', 'Sub Criterion', 'Auditor Remarks', 'Action Taken', 'Remarks by IQAC', 'Principal Response']],
    body: body.length ? body : [[{ content: 'No auditor remarks.', colSpan: 6 }]], rowPageBreak: 'avoid' });
  let y = doc.lastAutoTable.finalY + 18;
  if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 30; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text('Prepared by:', M, y); doc.text('Approved by HOD:', W / 2 + 10, y);
  doc.text('IQAC Coordinator:', M, y + 16); doc.text('Principal:', W / 2 + 10, y + 16);
  doc.save(`ATR-${(m.dept || 'Dept').replace(/[^A-Za-z0-9]+/g, '-')}-${d.cay}-${d.term}.pdf`);
}

export default function Atr() {
  const { cay } = useCay();
  const [params, setParams] = useSearchParams();
  const term = params.get('term') === 'even' ? 'even' : 'odd';
  const kind = params.get('kind') === 'department' ? 'department' : 'external';
  const dept = params.get('id') || '';
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = { cay, term, kind, ...(dept ? { department: dept } : {}) };
  const qs = new URLSearchParams(q).toString();
  const load = useCallback(() => api(`/atr?${qs}`).then(setD).catch((e) => setMsg({ t: 'error', m: e.message })), [qs]);
  useEffect(() => { setD(null); load(); }, [load]);
  const setP = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p); };
  const act = async (fn) => { setBusy(true); setMsg(null); try { const r = await fn(); if (r?.message) setMsg({ t: 'ok', m: r.message }); await load(); } catch (e) { setMsg({ t: 'error', m: e.message, list: e.errors }); } finally { setBusy(false); } };

  const head = (
    <div className="page-head"><div><h1>Action taken report</h1><p className="sub">Auditor remarks of a finalised QAR evaluation, with the action taken for each. Flow: criterion coordinator → PC → HoD → IQAC → principal.</p></div>
      <div className="pills" style={{ alignItems: 'end' }}>
        {d?.departments?.length > 1 && <label className="field">Department<select value={d.department} onChange={(e) => setP('id', e.target.value)}>{d.departments.map((x) => <option key={x._id} value={x._id}>{x.code}</option>)}</select></label>}
        <label className="field">Semester<select value={term} onChange={(e) => setP('term', e.target.value)}><option value="odd">{cay} odd</option><option value="even">{cay} even</option></select></label>
        <label className="field">Audit<select value={kind} onChange={(e) => setP('kind', e.target.value)}><option value="external">External auditor</option><option value="department">By the department</option></select></label>
      </div>
    </div>
  );
  if (!d) return <>{head}{msg ? <div className={`notice ${msg.t}`}>{msg.m}</div> : <div className="empty">Loading…</div>}</>;
  if (!d.ready) return <>{head}<div className="notice info">{d.message} <Link to={`/qar?term=${term}&kind=${kind}${dept ? `&id=${dept}` : ''}`}>Open the QAR evaluation →</Link></div></>;
  const c = d.counts;
  const waiting = d.sections.filter((s) => s.can.act && s.stage !== 'action').length;
  return (
    <>
      {head}
      <div className="pills" style={{ alignItems: 'center' }}>
        <span className="muted" style={{ fontSize: 13 }}>{d.kinds[d.kind]} · {d.meta.date ? `audit on ${day(d.meta.date)}` : ''} · score {d.evaluation.summary.got} / {d.evaluation.summary.max}{d.evaluation.status !== 'final' && ' · the evaluation was reopened'}</span>
        <span style={{ flex: 1 }} />
        {waiting > 1 && <button type="button" className="btn primary" disabled={busy} onClick={() => act(() => api('/atr/forward-all', { method: 'POST', body: q }))}>{`Forward all ${waiting} waiting for me`}</button>}
        <button type="button" className="btn" disabled={busy} onClick={() => act(async () => { await atrPdf(d); })}>⇩ PDF</button>
        <button type="button" className="btn" disabled={busy} onClick={() => act(async () => { await downloadFile(`/atr/word?${qs}`); })}>⇩ Word</button>
        <button type="button" className="btn link small" disabled={busy} onClick={() => act(() => api('/atr/sync', { method: 'POST', body: q }))} title="If the evaluation was changed and finalised again">Take remarks again</button>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}{msg.list?.length > 0 && <ul style={{ margin: '4px 0 0' }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      <div className="tiles">
        <div className="tile"><span>Sub-criteria with remarks</span><b>{c.total}</b></div>
        <div className="tile"><span>Actions written</span><b>{c.withAction}</b></div>
        <div className="tile"><span>Actions completed</span><b style={{ color: 'var(--good)' }}>{c.done}</b></div>
        <div className="tile"><span>Overdue</span><b style={{ color: c.overdue ? 'var(--bad)' : undefined }}>{c.overdue}</b></div>
        <div className="tile" style={{ flex: '1 1 300px' }}><span>Criteria at each step</span><div style={{ fontSize: 13, marginTop: 4 }}>{d.stages.map((s) => `${d.stageShort[s]} ${d.sections.filter((x) => x.stage === s).length}`).join(' · ')}</div></div>
      </div>
      {!d.sections.length && <div className="notice ok">No auditor remarks: every record was available. Nothing to act on.</div>}
      {d.sections.map((s) => <Section key={s.crit} s={s} d={d} q={q} act={act} busy={busy} setMsg={setMsg} reload={load} />)}
    </>
  );
}
