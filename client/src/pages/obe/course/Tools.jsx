// Tools and weights of this course (course/tools.php): Direct and Indirect groups, started from the category.
import { useEffect, useState } from 'react';
import { api } from '../../../api.js';
import ToolTreeEditor, { emptyEdits } from '../../../components/obe/ToolTreeEditor.jsx';
import { useCourse, useSave, Messages } from './CourseShell.jsx';

export default function Tools() {
  const { oid } = useCourse();
  const [d, setD] = useState(null);
  const [tree, setTree] = useState(null);   // the saved tree; the editor shows the edits on top of it
  const [edits, setEdits] = useState(emptyEdits());
  const [err, setErr] = useState('');
  const { msgs, busy, save } = useSave();
  const load = () => api(`/obe/offerings/${oid}/tools`).then((r) => { setD(r); setTree(r.tree); setEdits(emptyEdits()); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="notice error">{err}</div>;
  if (!d) return <div className="empty">Loading…</div>;
  const ro = !d.canEdit;
  // a refused save keeps the changes on screen, so they can be corrected and sent again
  const submit = (then) => save(() => api(`/obe/offerings/${oid}/tools`, { method: 'PUT', body: { edits, then } }), load);
  const reset = () => { if (window.confirm("Go back to the category's tools and weights?")) save(() => api(`/obe/offerings/${oid}/tools/reset`, { method: 'POST' }), load); };
  return (
    <>
      <p className="howto">Attainment combines a <b>Direct</b> group (internal exams, assignments, other learning activities, the university result) and an <b>Indirect</b> group (the course exit survey and any other rating survey). Each number is a weight inside its group, and the weights of each group add up to 1. These start from the {d.category} category. You can change the weights, add tools such as a quiz, a case study or an alumni survey, and raise how many of a tool are required. The category's own tools and minimums stay{d.categoryCode === 'THEORY' ? ' (for theory courses: 2 internal exams and at least 2 assignments)' : ''}. The calculation itself does not change.</p>
      {d.hasRuns && <p className="notice info">Attainment has already been calculated. Saved runs keep the weights they used; new runs use what you save here.</p>}
      <Messages list={msgs} />
      <div className="card">
        <ToolTreeEditor tree={tree} edits={edits} onChange={setEdits} readOnly={ro} base={d.base} used={d.used} />
        {!ro && (
          <div className="savebar">
            <button type="button" className="btn primary" disabled={busy} onClick={() => submit('continue')}>Save and continue</button>
            <button type="button" className="btn" disabled={busy} onClick={() => submit('stay')}>Save</button>
            <span className="muted" style={{ fontSize: 13 }}>{d.changed ? 'This course uses its own tools and weights.' : "This course uses the category's tools and weights."}</span>
          </div>
        )}
      </div>
      {!ro && d.changed && <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={reset}>Go back to the category's tools and weights</button>}
    </>
  );
}
