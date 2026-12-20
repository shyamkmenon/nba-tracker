// Administration → Branding (super admin): the college's logos and favicon, the texts of the sign-in page and the
// footer, and whether the logo is printed on the exported PDF and Word files.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useBranding, setBranding, brandImg, loadBranding } from '../branding.js';

const EXPORTS = ['Course file (PDF and Word)', 'Course attainment report (Word)', 'OBE tables for the SAR / QAR (Word)', 'Self-Assessment Report (Word)',
  'QAR auditor evaluation sheet (PDF and Word)', 'Action taken report (PDF and Word)', 'Record templates of the document status page (Word)'];

/** Makes the picture small enough in the browser (keeping transparency) and returns a PNG. */
function toPng(file, [maxW, maxH]) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be read.'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('This file is not a picture the browser can open (use PNG, JPG, WEBP or SVG).')); };
    img.src = url;
  });
}

function ImageCard({ kind, info, b, onDone }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  async function choose(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setMsg(null);
    try {
      const png = await toPng(f, info.max);
      const fd = new FormData(); fd.append('file', png, `${kind}.png`);
      const r = await api(`/branding/img/${kind}`, { method: 'PUT', form: fd });
      onDone(r); setMsg({ t: 'ok', m: r.message });
    } catch (x) { setMsg({ t: 'error', m: x.message }); } finally { setBusy(false); }
  }
  async function reset() {
    setBusy(true); setMsg(null);
    try { const r = await api(`/branding/img/${kind}`, { method: 'DELETE' }); onDone(r); setMsg({ t: 'ok', m: r.message }); }
    catch (x) { setMsg({ t: 'error', m: x.message }); } finally { setBusy(false); }
  }
  const dark = kind === 'logo-light';
  return (
    <div className="brand-img card">
      <div className={`brand-preview${dark ? ' dark' : ''}${kind === 'favicon' ? ' square' : ''}`}>
        <img src={brandImg(kind, b)} alt={info.label} />
      </div>
      <div>
        <b>{info.label}</b> <span className={`chip ${info.custom ? 'good' : 'grey'}`}>{info.custom ? 'the college\'s own' : 'original'}</span>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>{info.use}. {info.w} × {info.h} pixels{kind === 'favicon' ? '; a square picture works best' : dark ? '; a white or light logo with a transparent background' : '; a transparent or white background'}.</p>
      </div>
      {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
      <div className="pills">
        <label className={`btn small${busy ? ' disabled' : ''}`}>{busy ? 'Saving…' : 'Upload a new picture'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden disabled={busy} onChange={choose} /></label>
        {info.custom && <button type="button" className="btn small" disabled={busy} onClick={reset}>Back to the original</button>}
      </div>
    </div>
  );
}

export default function Branding() {
  const b = useBranding();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadBranding(true).then((x) => setF({ appName: x.appName, tagline: x.tagline, showFeatures: x.showFeatures, credit: x.credit, copyright: x.copyright, logoInExports: x.logoInExports })); }, []);
  if (!f) return <div className="empty">Loading…</div>;
  const done = (r) => setBranding(r.branding);
  async function save(e) {
    e?.preventDefault(); setBusy(true); setMsg(null);
    try { const r = await api('/branding', { method: 'PUT', body: f }); done(r); setMsg({ t: 'ok', m: r.message }); }
    catch (x) { setMsg({ t: 'error', m: x.message }); } finally { setBusy(false); }
  }
  const field = (k, label, o = {}) => (
    <label className="field" style={{ flex: o.wide ? '1 1 100%' : '1 1 320px' }}>{label}
      {o.area ? <textarea rows={2} maxLength={o.max} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        : <input maxLength={o.max} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
    </label>
  );
  return (
    <>
      <div className="page-head"><div>
        <h1>Branding</h1>
        <p className="sub">The college's logos and favicon, the sign-in page, the footer of every page, and the logo on exported documents.</p>
      </div></div>

      <section className="card">
        <h2>Pictures</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Upload PNG, JPG, WEBP or SVG. Large pictures are made smaller before they are saved. "Back to the original" brings back the picture the app came with.</p>
        <div className="brand-grid">
          {Object.entries(b.images || {}).map(([k, info]) => <ImageCard key={k} kind={k} info={info} b={b} onDone={done} />)}
        </div>
      </section>

      <form className="card" onSubmit={save}>
        <h2>Sign-in page</h2>
        <div className="pills" style={{ alignItems: 'start' }}>
          {field('appName', 'Title', { max: 40 })}
          {field('tagline', 'Line under the title', { max: 240, area: true, wide: true })}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={f.showFeatures} onChange={(e) => setF({ ...f, showFeatures: e.target.checked })} /> Show the three cards (criterion workspaces, OBE attainment, evidence and reviews)</label>

        <h2 style={{ marginTop: 10 }}>Footer of every page</h2>
        <div className="pills" style={{ alignItems: 'start' }}>
          {field('credit', 'Designed & Developed with ♥ by the …', { max: 120 })}
          {field('copyright', '© year … All rights reserved.', { max: 160 })}
        </div>

        <h2 style={{ marginTop: 10 }}>Exported documents</h2>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={f.logoInExports} onChange={(e) => setF({ ...f, logoInExports: e.target.checked })} /> Print the colour logo in place of the college name on the first page of:</label>
        <ul style={{ margin: '0 0 0 26px', paddingLeft: 16, fontSize: 14 }} className="muted">{EXPORTS.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>The college name stays in the page headers. The attainment report, OBE tables and record templates link the logo from this site, so Word shows it there when the computer is online.</p>

        {msg && <div className={`notice ${msg.t}`} role="status">{msg.m}</div>}
        <div className="pills"><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </>
  );
}
