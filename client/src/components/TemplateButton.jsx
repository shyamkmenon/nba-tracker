// "Download template" next to an upload: the heading row the importer reads, with examples and help as "# " note
// rows that the import skips, so a filled template can be uploaded as it is.
import { useState } from 'react';
import { downloadFile } from '../api.js';

export default function TemplateButton({ name, query = '', label = 'Download template (CSV)' }) {
  const [err, setErr] = useState('');
  return (
    <>
      <button type="button" className="btn small" onClick={() => { setErr(''); downloadFile(`/templates/${name}${query ? `?${query}` : ''}`).catch((e) => setErr(e.message)); }}>⇩ {label}</button>
      {err && <span className="muted" role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}> {err}</span>}
    </>
  );
}
