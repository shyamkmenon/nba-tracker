// Final CO–PO–PSO mapping, WK tables, strengths and remarks; copy a table; Word / PDF download (course/final.php).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile, openFile } from '../../../api.js';
import { useCourse } from './CourseShell.jsx';

function Table({ t, id, withAvg }) {
  const rows = withAvg && t.avg?.length ? [...t.rows, t.avg] : t.rows;
  return (
    <table className="grid-tbl" id={id}>
      <thead><tr>{t.head.map((h, i) => <th key={i} className="c">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={c.c}>{c.t}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Copy a table with Word-friendly styles (and plain text for Excel). */
async function copyTable(id) {
  const t = document.getElementById(id);
  const cs = 'border:1px solid #000;padding:3pt 5pt;font-family:Calibri,Arial;font-size:10pt;';
  const fill = { v1: '#EEF4F0', v2: '#CFE3D9', v3: '#8FC1A9' };
  let html = '<table style="border-collapse:collapse">';
  [...t.rows].forEach((r) => {
    html += '<tr>';
    [...r.cells].forEach((x) => {
      let s = cs + (x.tagName === 'TH' ? 'background:#D9E2F3;font-weight:bold;text-align:center;' : (x.classList.contains('txt') ? '' : 'text-align:center;'));
      const v = [...x.classList].find((k) => /^v[123]$/.test(k));
      if (v) s += `background:${fill[v]};font-weight:bold;`;
      const tag = x.tagName.toLowerCase();
      html += `<${tag} style="${s}">${x.innerHTML}</${tag}>`;
    });
    html += '</tr>';
  });
  html += '</table>';
  const plain = [...t.rows].map((r) => [...r.cells].map((c) => c.innerText.trim()).join('\t')).join('\n');
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new window.ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
      return 'Copied — paste into Word or Excel';
    }
  } catch { /* fall through */ }
  try { await navigator.clipboard.writeText(plain); return 'Copied as plain text'; } catch { return 'Copy blocked: select the table and press Ctrl+C'; }
}

export default function Final() {
  const { oid, data: shell } = useCourse();
  const [d, setD] = useState(null);
  const [avg, setAvg] = useState(true);
  const [sel, setSel] = useState([]);
  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api(`/obe/offerings/${oid}/final`).then((r) => { setD(r); setSel(r.defaultSections); }).catch((e) => setErr(e.message)); }, [oid]);
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  if (!d.hasCos) return <p className="notice info">Enter COs and complete the mapping steps first.</p>;
  const R = d.report;
  const copy = async (id) => { setToast(await copyTable(id)); setTimeout(() => setToast(''), 2000); };
  const q = `?s=${sel.join(',')}&avg=${avg ? 1 : 0}`;
  const fname = `CO-PO-PSO_Mapping_${String(shell.offering.code).replace(/[^\w.-]+/g, '_')}.doc`;
  const dl = async (kind) => {
    try {
      if (kind === 'word') await downloadFile(`/obe/offerings/${oid}/final/download${q}&format=word`, fname);
      else await openFile(`/obe/offerings/${oid}/final/download${q}&format=pdf`);
    } catch (e) { setErr(e.message); }
  };
  const nextStep = shell.progress.steps.find((s) => s.page === d.next);
  return (
    <>
      <p className="howto">These tables are built from the earlier steps. Check the remarks, then copy a table into Word or download the Word document.</p>
      <div className="card">
        <div className="page-head" style={{ alignItems: 'center' }}><h2>Final CO – PO – PSO mapping</h2>
          <div className="pills" style={{ alignItems: 'center' }}><label style={{ fontSize: 13 }}><input type="checkbox" checked={avg} onChange={(e) => setAvg(e.target.checked)} /> Average row</label><button type="button" className="btn small" onClick={() => copy('tFinal')}>Copy table</button></div></div>
        <div className="table-wrap" style={{ border: 0 }}><Table t={R.final} id="tFinal" withAvg={avg} /></div>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>3 = high, 2 = medium{d.ignoreLow ? ', "-" = no mapping (low mappings are left out). The average counts only the 2s and 3s.' : ', 1 = low, "-" = no mapping.'}</p>
      </div>
      <div className="card">
        <h2>Remarks: does the PI mapping agree with the WK mapping?</h2>
        {!R.flags.length ? <p style={{ color: '#15803d', margin: 0 }}>✓ They agree for every CO.</p> : (
          R.flags.length > 3
            ? <details><summary>{R.flags.length} places where the WK mapping suggests a link that the PIs do not give (or the reverse)</summary><ul>{R.flags.map(([k, m]) => <li key={m} style={k === 'warn' ? { color: 'var(--bad)' } : undefined}>{m}</li>)}</ul></details>
            : <ul style={{ margin: 0 }}>{R.flags.map(([k, m]) => <li key={m} style={k === 'warn' ? { color: 'var(--bad)' } : undefined}>{m}</li>)}</ul>
        )}
      </div>
      <div className="card">
        <div className="page-head" style={{ alignItems: 'center' }}><h2>CO – WK mapping</h2><button type="button" className="btn small" onClick={() => copy('tWk')}>Copy table</button></div>
        <div className="table-wrap" style={{ border: 0 }}><Table t={R.wkT} id="tWk" /></div>
        <div className="page-head" style={{ alignItems: 'center' }}><h2>CO – PO mapping with respect to WK</h2><button type="button" className="btn small" onClick={() => copy('tWkPo')}>Copy table</button></div>
        <div className="table-wrap" style={{ border: 0 }}><Table t={R.wkPo} id="tWkPo" /></div>
      </div>
      <div className="card">
        <div className="page-head" style={{ alignItems: 'center' }}><h2>Mapping strength (% of PIs)</h2><button type="button" className="btn small" onClick={() => copy('tStr')}>Copy table</button></div>
        <div className="table-wrap" style={{ border: 0 }}><Table t={R.str} id="tStr" /></div>
      </div>
      <div className="card">
        <h2>Download the mapping report</h2>
        <div className="pills">
          {Object.entries(d.sections).map(([k, l]) => (
            <label key={k} style={{ fontSize: 14 }}><input type="checkbox" checked={sel.includes(k)} onChange={(e) => setSel(e.target.checked ? [...sel, k] : sel.filter((x) => x !== k))} /> {l}</label>
          ))}
        </div>
        <div className="pills"><button type="button" className="btn primary" onClick={() => dl('word')}>Download Word</button><button type="button" className="btn" onClick={() => dl('pdf')}>Download PDF</button></div>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>PDF opens a print-ready page: choose "Save as PDF" as the printer (A4, landscape).</p>
      </div>
      {nextStep && <div className="savebar"><Link className="btn primary" to={`/course/${oid}/${nextStep.page}`}>Continue to {nextStep.label.charAt(0).toLowerCase() + nextStep.label.slice(1)}</Link></div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
