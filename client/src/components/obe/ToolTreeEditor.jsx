// Tools-and-weights editor (React version of render_tool_tree() in ToolTree.php).
// It does not change the tree itself: it collects the edits in the same shape as the PHP form
//   { w: { path: weight }, l: { path: label }, min: { path: n }, del: { path: 1 }, new: { path: {...} } }
// and the server applies them with the same rules (services/obe/toolTree.js).

const INPUT_TYPES = {
  items: 'Question / rubric marks',
  university_grade: 'University grade (theory)',
  university_mark: 'End-semester mark (lab)',
  survey: 'Rating survey (1–5 per CO)',
  attendance: 'Attendance (counts for every CO)'
};
const ROLE_INPUTS = { direct: ['items', 'university_grade', 'university_mark', 'attendance'], indirect: ['survey'] };
const isLeaf = (n) => !n.children || n.children.length === 0;
const num = (v) => { const x = Math.round(Number(v || 0) * 10000) / 10000; return String(x); };

export function emptyEdits() { return { w: {}, l: {}, min: {}, del: {}, new: {} }; }

function leavesByKey(n, out = {}) {
  if (isLeaf(n)) { if (n.key) out[n.key] = n; return out; }
  n.children.forEach((c) => leavesByKey(c, out));
  return out;
}

export default function ToolTreeEditor({ tree, edits, onChange, readOnly = false, base = null, used = [] }) {
  const baseLeaves = base ? leavesByKey(base) : {};
  const set = (part, path, value) => onChange({ ...edits, [part]: { ...edits[part], [path]: value } });
  const weightOf = (n, p) => (edits.w[p] !== undefined ? edits.w[p] : n.weight ?? (p === 'r' ? 1 : 0));

  // weights of the children of every group (for the "adds up to" line)
  const sumOf = (n, p) => {
    const kids = (n.children || []).map((c, i) => Number(weightOf(c, `${p}.${i}`)) || 0);
    const added = edits.new[p]?.label?.trim() ? Number(edits.new[p].weight) || 0 : 0;
    return Math.round((kids.reduce((a, b) => a + b, 0) + added) * 10000) / 10000;
  };
  const sumLine = (n, p, prefix = 'weights here add up to ') => {
    const s = sumOf(n, p); const good = Math.abs(s - 1) < 0.0001;
    return <span className={`chip ${good ? 'good' : 'bad'}`}>{prefix}{s}{good ? ' ✓' : ' (must be 1)'}</span>;
  };

  const addRow = (p, role) => {
    if (readOnly) return null;
    const allowed = ROLE_INPUTS[role] ?? Object.keys(INPUT_TYPES);
    const v = edits.new[p] || { label: '', weight: '', input: allowed[0], multiple: false, min: 1 };
    const upd = (k, val) => set('new', p, { ...v, [k]: val });
    return (
      <li key={`add-${p}`} className="toolrow add">
        <span className="muted">Add a tool here:</span>
        <input className="w" type="number" step="0.01" min="0" max="1" placeholder="weight" aria-label="Weight of the new tool" value={v.weight} onChange={(e) => upd('weight', e.target.value)} />
        <input className="nm" placeholder={role === 'indirect' ? 'e.g. Alumni survey' : 'e.g. Quiz, Case study'} aria-label="Name of the new tool" value={v.label} onChange={(e) => upd('label', e.target.value)} />
        {allowed.length > 1 && <select aria-label="Type" value={v.input} onChange={(e) => upd('input', e.target.value)}>{allowed.map((k) => <option key={k} value={k}>{INPUT_TYPES[k]}</option>)}</select>}
        {allowed.includes('items') && (v.input ?? 'items') === 'items' && (
          <>
            <label className="muted"><input type="checkbox" checked={Boolean(v.multiple)} onChange={(e) => upd('multiple', e.target.checked)} /> can repeat</label>
            <label className="muted">required <input className="mn" type="number" min="0" max="10" value={v.min} onChange={(e) => upd('min', e.target.value)} /></label>
          </>
        )}
      </li>
    );
  };

  const node = (n, p, role) => {
    const r = n.role ?? role;
    const tool = isLeaf(n);
    const floor = Number(baseLeaves[n.key]?.min ?? 0);
    const removable = !readOnly && tool && !baseLeaves[n.key] && !used.includes(n.key);
    const removed = Boolean(edits.del[p]);
    return (
      <li key={p}>
        <div className="toolrow" style={removed ? { opacity: 0.45 } : undefined}>
          <input className="w" type="number" step="0.01" min="0" max="1" disabled={readOnly} aria-label={`Weight of ${n.label}`} value={weightOf(n, p)} onChange={(e) => set('w', p, e.target.value)} />
          <input className="nm" disabled={readOnly} aria-label="Name" value={edits.l[p] ?? n.label} onChange={(e) => set('l', p, e.target.value)} style={tool ? undefined : { fontWeight: 600 }} />
          {tool ? (
            <>
              <span className="muted">{INPUT_TYPES[n.input ?? 'items'] ?? n.input}{n.multiple ? ', can repeat' : ''}</span>
              {(n.input ?? 'items') === 'items' && (
                <label className="muted">required <input className="mn" type="number" min={floor} max={n.multiple ? 10 : 1} disabled={readOnly} value={edits.min[p] ?? n.min ?? 0} onChange={(e) => set('min', p, e.target.value)} /></label>
              )}
              {n.split && <span className="muted" title="How the weight is shared when there are 2, 3 or 4 of them">split {Object.entries(n.split).map(([k, v]) => `${k}: ${v.map(num).join('/')}`).join('; ')}</span>}
              {removable && <label className="muted"><input type="checkbox" checked={removed} onChange={(e) => set('del', p, e.target.checked ? 1 : 0)} /> remove</label>}
              {base && baseLeaves[n.key] && <span className="muted">from the category</span>}
            </>
          ) : <span className="muted">group</span>}
        </div>
        {!tool && (
          <ul className="tooltree">
            {n.children.map((c, i) => node(c, `${p}.${i}`, r))}
            {addRow(p, r)}
            <li key={`sum-${p}`}>{sumLine(n, p)}</li>
          </ul>
        )}
      </li>
    );
  };

  const groups = tree.children || [];
  return (
    <div className="tooleditor">
      <p className="toolrow">
        {groups.map((g, i) => (
          <span key={i}>{g.label} <b>{num(weightOf(g, `r.${i}`))}</b>{i < groups.length - 1 ? <span className="muted"> + </span> : null}</span>
        ))}
        <span className="muted"> = </span>{sumLine(tree, 'r', '')}
      </p>
      {groups.map((g, i) => {
        const p = `r.${i}`; const role = g.role ?? null;
        return (
          <section key={p} className="toolgroup">
            <header>
              <h3 style={{ margin: 0 }}>{g.label}</h3>
              <span className="muted">{role === 'indirect' ? 'surveys and other ratings' : role === 'direct' ? 'marks, exams and results' : ''}</span>
              <label className="muted">weight <input className="w" type="number" step="0.01" min="0" max="1" disabled={readOnly} aria-label={`Weight of ${g.label}`} value={weightOf(g, p)} onChange={(e) => set('w', p, e.target.value)} /></label>
              {sumLine(g, p)}
            </header>
            <ul className="tooltree">
              {(g.children || []).map((c, j) => node(c, `${p}.${j}`, role))}
              {addRow(p, role)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
