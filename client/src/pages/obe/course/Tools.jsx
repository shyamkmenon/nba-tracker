// Tools and weights of this course (course/tools.php): how the CO attainment is built, the CO cut-offs,
// the weight of each assessment and the tools themselves (Direct and Indirect groups, started from the category).
import { useEffect, useState } from 'react';
import { api } from '../../../api.js';
import ToolTreeEditor, { emptyEdits } from '../../../components/obe/ToolTreeEditor.jsx';
import { Icon, SecHead, LevelScale } from '../../../components/obe/CourseUI.jsx';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

const r4 = (x) => Math.round(Number(x) * 10000) / 10000;
const pctTxt = (x) => `${Math.round(Number(x) * 1000) / 10}%`;
const isLeaf = (n) => !n.children || n.children.length === 0;

/** "CO attainment = 0.8 × Direct + 0.2 × Indirect", one line for every group of the tree. */
function Formula({ tree }) {
  const lines = [];
  const walk = (n, name) => {
    if (isLeaf(n)) return;
    lines.push({ lhs: name, terms: n.children.map((c) => ({ w: r4(c.weight ?? 0), label: c.label })) });
    n.children.forEach((c) => walk(c, c.label));
  };
  walk(tree, 'CO attainment');
  return (
    <div className="formula">
      {lines.map((l, i) => (
        <div className="ln" key={i}><span className="lhs">{l.lhs} =</span>
          {l.terms.map((t, j) => <span key={j} style={{ display: 'contents' }}>{j > 0 && <span className="op">+</span>}<span className="term"><b>{t.w}</b>{t.label}</span></span>)}
        </div>
      ))}
    </div>
  );
}

/** Each assessment's share of the final CO attainment, as one bar. */
function Contribution({ rows }) {
  const items = rows.map((r) => ({ label: r.label, share: (r.scale ?? 1) * Number(r.weight || 0), top: r.groups?.[0]?.label ?? '' })).filter((x) => x.share > 0);
  const tops = [...new Set(items.map((x) => x.top))];
  const cls = (x, i) => `g${Math.min(tops.indexOf(x.top), 1)}${i % 2 ? ' alt' : ''}`;
  return (
    <>
      <div className="contrib" role="img" aria-label={items.map((x) => `${x.label} ${pctTxt(x.share)}`).join(', ')}>
        {items.map((x, i) => <div key={i} className={cls(x, i)} style={{ flexGrow: x.share }} title={`${x.label}: ${pctTxt(x.share)} of each CO's attainment`}>{x.share >= 0.07 ? `${x.label} · ${pctTxt(x.share)}` : ''}</div>)}
      </div>
      <div className="contrib-legend">
        {items.map((x, i) => <span key={i}><i className={cls(x, i)} style={{ background: undefined }} /><span className="nm">{x.label}</span><em>{pctTxt(x.share)}</em></span>)}
      </div>
    </>
  );
}

/** CO cut-offs: a student "achieves" a question when scoring at least this % of its marks. */
function Cutoffs({ d, oid, onSaved }) {
  const c = d.cutoff;
  const start = Object.fromEntries(c.cos.map((x) => [x.co, x.pct ?? '']));
  const [v, setV] = useState(start);
  const { msgs, busy, save } = useSave();
  const ro = !d.canWeights;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const from = c.department !== null ? `the department's ${c.department}%, set by the PC` : `the institution's ${c.institution}%`;
  const send = () => save(() => api(`/obe/offerings/${oid}/cutoffs`, { method: 'PUT', body: { cos: v } }), onSaved);
  return (
    <div className="card">
      <SecHead icon="target" title="CO cut-off">
        A student <b>achieves</b> a CO on a question, assignment or experiment when they score at least the CO's cut-off of its marks. A CO without its own cut-off uses {from}.{ro && ' Only the course coordinator or the PC can change these.'}
      </SecHead>
      <div>
        <p className="muted" style={{ marginBottom: 8 }}>Then the % of students who achieve it gives the level:</p>
        <LevelScale levels={d.levels} />
      </div>
      {c.cos.length ? (
        <div className="co-grid">
          {c.cos.map((x) => {
            const val = v[x.co];
            const eff = val === '' || val === null ? c.course : Number(val);
            const custom = val !== '' && val !== null;
            return (
              <div key={x.co} className={`co-card ${custom ? 'custom' : ''}`}>
                <div className="top"><span className="co-badge">CO{x.co}</span><span className={`tag ${custom ? 'acc' : ''}`}>{custom ? 'Own cut-off' : 'Default'}</span></div>
                <p className="stmt" title={x.statement}>{x.statement}</p>
                <div className="big">{eff}<small>%</small></div>
                {!ro && (
                  <div className="ctl">
                    <input type="range" className="rng" min="30" max="100" step="1" value={eff} aria-label={`Cut-off of CO${x.co} (slider)`} onChange={(e) => setV({ ...v, [x.co]: e.target.value })} />
                    <input type="number" min="1" max="100" step="1" aria-label={`Cut-off of CO${x.co}`} placeholder={String(c.course)} value={val ?? ''} onChange={(e) => setV({ ...v, [x.co]: e.target.value })} />
                  </div>
                )}
                <span className="note">Achieved with {eff}% of the marks or more{custom && !ro && <> · <button type="button" className="btn link" style={{ height: 'auto', padding: 0, fontSize: 12 }} onClick={() => setV({ ...v, [x.co]: '' })}>use the default</button></>}</span>
              </div>
            );
          })}
        </div>
      ) : <p className="notice info">Enter the COs first (Details &amp; COs).</p>}
      <Messages list={msgs} />
      {!ro && c.cos.length > 0 && (
        <div className="actbar">
          <button type="button" className="btn primary" disabled={busy || !dirty} onClick={send}>Save cut-offs</button>
          <button type="button" className="btn" onClick={() => setV(Object.fromEntries(c.cos.map((x) => [x.co, ''])))}>Use {c.course}% for all</button>
          <span className="grow" />
          {dirty ? <span className="dirty">Unsaved changes</span> : <span className="muted">Saved</span>}
        </div>
      )}
    </div>
  );
}

/** The weight each assessment gets in the attainment, grouped as in the tree. */
function Weights({ d, oid, onSaved }) {
  const start = Object.fromEntries(d.weights.filter((r) => r.aid).map((r) => [r.aid, r.own ?? '']));
  const [v, setV] = useState(start);
  const { msgs, busy, save } = useSave();
  const ro = !d.canWeights;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const send = () => save(() => api(`/obe/offerings/${oid}/weights`, { method: 'PUT', body: { assessments: v } }), onSaved);
  const eff = (r) => (r.aid && v[r.aid] !== '' && v[r.aid] !== null && v[r.aid] !== undefined ? Number(v[r.aid]) || 0 : Number(r.weight) || 0);
  const groups = [];
  for (const r of d.weights) {
    const k = r.path.join('|');
    let g = groups.find((x) => x.k === k);
    if (!g) { g = { k, path: r.groups || [], rows: [] }; groups.push(g); }
    g.rows.push(r);
  }
  // a group inside a group (Internal inside Direct) is shown as a row of its parent, so the parent adds up to 1
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.label === b[i].label);
  for (const g of [...groups]) {
    for (let n = g.path.length - 1; n >= 1; n--) {
      const up = g.path.slice(0, n); const sub = g.path[n];
      let parent = groups.find((x) => same(x.path, up));
      if (!parent) { parent = { k: up.map((x) => x.label).join('|'), path: up, rows: [] }; groups.splice(groups.indexOf(g), 0, parent); }
      if (!parent.rows.some((r) => r.sub && r.label === sub.label)) parent.rows.push({ sub: true, label: sub.label, weight: sub.weight, scale: up.reduce((x, y) => x * y.weight, 1), input: 'group' });
    }
  }
  // tree order: a parent block comes before the blocks of its sub-groups
  const isUnder = (child, parent) => child.path.length > parent.path.length && same(child.path.slice(0, parent.path.length), parent.path);
  for (const pg of [...groups].sort((a, b) => a.path.length - b.path.length)) {
    const first = groups.findIndex((x) => isUnder(x, pg));
    const at = groups.indexOf(pg);
    if (first !== -1 && first < at) { groups.splice(at, 1); groups.splice(first, 0, pg); }
  }
  const maxShare = Math.max(...d.weights.map((r) => (r.scale ?? 1) * eff(r)), 0.0001);
  return (
    <div className="card">
      <SecHead icon="scale" title="Weight of each assessment">
        Each weight is a share inside its group. A tool that repeats, such as assignments, shares its weight among its assessments unless you give one its own weight. A tool with no marks yet is left out of a CO and the others are scaled up, as in the attainment sheets.
      </SecHead>
      <Messages list={msgs} />
      {groups.map((g) => {
        const sum = r4(g.rows.reduce((s, r) => s + eff(r), 0));
        const ok = Math.abs(sum - 1) < 0.001;
        return (
          <section className="wt-group" key={g.k}>
            <div className="wt-head">
              <span className="wt-path">{g.path.map((p, i) => <span key={i} style={{ display: 'contents' }}>{i > 0 && <span className="sep">›</span>}{p.label} <small>{r4(p.weight)}</small></span>)}</span>
              <span className={`tag sp ${ok ? 'good' : 'warn'}`}>{ok ? `Adds up to 1 ✓` : `Adds up to ${sum}`}</span>
            </div>
            <div className="wt-stack" aria-hidden="true">{g.rows.map((r, i) => <span key={i} style={{ flexGrow: eff(r) }} title={`${r.label}: ${r4(eff(r))}`} />)}</div>
            {g.rows.map((r, i) => {
              const share = (r.scale ?? 1) * eff(r);
              return (
                <div className="wt-row" key={i}>
                  <div className="nm">
                    <b>{r.label}</b>
                    <div className="meta">
                      {r.sub && <span className="tag acc">Group · its assessments are listed in its own block</span>}
                      {r.tool && r.tool !== r.label && <span className="tag acc">{r.tool}</span>}
                      {r.input === 'attendance' && <span className="tag">Counts for every CO</span>}
                      {r.input === 'survey' && <span className="tag">Survey</span>}
                      {r.input?.startsWith('university') && <span className="tag">University result</span>}
                      {r.missing && <span className="tag warn">Not added yet</span>}
                      {r.aid && !ro && (v[r.aid] === '' || v[r.aid] === null) && <span className="tag">Tool's share</span>}
                    </div>
                  </div>
                  <div className="val">
                    {r.aid && !ro
                      ? <input type="number" min="0" max="1" step="0.01" aria-label={`Weight of ${r.label}`} placeholder={String(r4(r.weight))} value={v[r.aid] ?? ''} onChange={(e) => setV({ ...v, [r.aid]: e.target.value })} />
                      : <span className="ro">{r4(eff(r))}</span>}
                  </div>
                  <div className="share" title="Share of each CO's final attainment">
                    <span><b>{pctTxt(share)}</b> of the CO attainment</span>
                    <span className="trk"><span style={{ width: `${(share / maxShare) * 100}%` }} /></span>
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
      {!ro && d.weights.some((r) => r.aid) && (
        <div className="actbar">
          <button type="button" className="btn primary" disabled={busy || !dirty} onClick={send}>Save weights</button>
          <span className="muted">Leave a weight blank for the tool's share (shown in grey).</span>
          <span className="grow" />
          {dirty ? <span className="dirty">Unsaved changes</span> : <span className="muted">Saved</span>}
        </div>
      )}
    </div>
  );
}

const TABS = [['cutoffs', 'CO cut-offs', 'target'], ['weights', 'Assessment weights', 'scale'], ['tools', 'Tools', 'tree']];

export default function Tools() {
  const { oid } = useCourse();
  const [d, setD] = useState(null);
  const [tree, setTree] = useState(null);   // the saved tree; the editor shows the edits on top of it
  const [edits, setEdits] = useState(emptyEdits());
  const [err, setErr] = useState('');
  const [tab, setTab] = useState(() => { const h = window.location.hash.slice(1); return TABS.some(([k]) => k === h) ? h : 'cutoffs'; });
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/tools`).then((r) => { setD(r); setTree(r.tree); setEdits(emptyEdits()); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (k) => { setTab(k); window.history.replaceState(null, '', `#${k}`); };
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const ro = !d.canEdit;
  // a refused save keeps the changes on screen, so they can be corrected and sent again
  const submit = (then) => save(() => api(`/obe/offerings/${oid}/tools`, { method: 'PUT', body: { edits, then } }), load);
  const reset = () => { if (window.confirm("Go back to the category's tools and weights?")) save(() => api(`/obe/offerings/${oid}/tools/reset`, { method: 'POST' }), load); };
  const custom = d.cutoff.cos.filter((x) => x.pct !== null).length;
  const counts = { cutoffs: custom ? `${custom} own` : `${d.cutoff.course}%`, weights: d.weights.length, tools: null };
  return (
    <>
      <div className="hero">
        <div className="sec-head">
          <div className="ttl"><h2>How each CO's attainment is built</h2>
            <p>From the {d.category} category{d.changed ? ', changed for this course' : ''}. Every weight is a share inside its group, so each group adds up to 1.</p></div>
          <div className="act"><span className="chip">Cut-off {d.cutoff.course}%{custom ? ` · ${custom} CO${custom > 1 ? 's' : ''} own` : ''}</span>{ro && <span className="chip">View only</span>}</div>
        </div>
        <Formula tree={d.tree} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="sub"><b style={{ color: '#fff' }}>Share of the final CO attainment</b> · the weights above multiplied through</span>
          <Contribution rows={d.weights} />
        </div>
      </div>

      <div className="seg" role="tablist" aria-label="Parts of tools and weights">
        {TABS.map(([k, l, ic]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => pick(k)}>
            <Icon name={ic} size={17} />{l}{counts[k] !== null && <span className="n">{counts[k]}</span>}
          </button>
        ))}
      </div>

      {d.hasRuns && <p className="notice info">Attainment has already been calculated. Saved runs keep the weights they used; new runs use what you save here.</p>}

      {tab === 'cutoffs' && <Cutoffs key={`c${JSON.stringify(d.cutoff)}`} d={d} oid={oid} onSaved={load} />}
      {tab === 'weights' && <Weights key={`w${JSON.stringify(d.weights)}`} d={d} oid={oid} onSaved={load} />}
      {tab === 'tools' && (
        <div className="card">
          <SecHead icon="tree" title="Tools">
            Attainment combines a <b>Direct</b> group (internal exams, assignments, other activities, the university result) and an <b>Indirect</b> group (the course exit survey and other rating surveys). You can change the weights, add tools such as a quiz, a case study or an alumni survey, and raise how many of a tool are required. The category's own tools and minimums stay{d.categoryCode === 'THEORY' ? ' (for theory courses: 2 internal exams and at least 2 assignments)' : ''}.
          </SecHead>
          <Messages list={msgs} />
          <ToolTreeEditor tree={tree} edits={edits} onChange={setEdits} readOnly={ro} base={d.base} used={d.used} />
          {!ro && (
            <div className="actbar">
              <button type="button" className="btn primary" disabled={busy} onClick={() => submit('continue')}>Save and continue</button>
              <button type="button" className="btn" disabled={busy} onClick={() => submit('stay')}>Save</button>
              <span className="grow" />
              {d.changed && <button type="button" className="btn small" onClick={reset}>Go back to the category's tools</button>}
              <span className="muted">{d.changed ? 'This course uses its own tools and weights.' : "This course uses the category's tools and weights."}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}
