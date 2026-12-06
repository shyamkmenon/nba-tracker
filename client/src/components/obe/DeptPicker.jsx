// The department a department page works on: ?id=<department> in the address, else the user's own.
// The super admin and the principal get a box to switch department.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';

export function useDepartment() {
  const { user, can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [depts, setDepts] = useState([]);
  const all = can('superadmin', 'principal', 'iqac');
  useEffect(() => { if (all) api('/obe/departments').then(setDepts).catch(() => {}); }, [all]);
  const id = params.get('id') || user?.departmentRef || (all ? depts[0]?._id : null) || null;
  const dept = depts.find((d) => d._id === id);
  const picker = all && depts.length > 0 ? (
    <label className="field" style={{ maxWidth: 360 }}>Department
      <select value={id || ''} onChange={(e) => { const p = new URLSearchParams(params); p.set('id', e.target.value); setParams(p); }}>
        {depts.map((d) => <option key={d._id} value={d._id}>{d.code} · {d.name}</option>)}
      </select>
    </label>
  ) : null;
  return { deptId: id, dept, picker, waiting: all && !depts.length && !id };
}

/** Shows temporary passwords once, with a copy button. */
export function PasswordList({ list, onClose }) {
  if (!list?.length) return null;
  const text = list.map((p) => `${p.name}\t${p.email}\t${p.password}`).join('\n');
  return (
    <div className="card" style={{ borderColor: '#f3d9a4', background: '#fffaf0' }} role="status">
      <h2>Temporary passwords — copy them now, they are shown only once</h2>
      <div className="table-wrap" style={{ border: 0 }}>
        <table>
          <thead><tr><th>Name</th><th>Email (login)</th><th>Temporary password</th></tr></thead>
          <tbody>{list.map((p) => <tr key={p.email}><td>{p.name}</td><td>{p.email}</td><td><code style={{ fontSize: 15 }}>{p.password}</code></td></tr>)}</tbody>
        </table>
      </div>
      <p className="muted">Each person must choose a new password the first time they sign in.</p>
      <div className="pills">
        <button type="button" className="btn small" onClick={() => navigator.clipboard?.writeText(text)}>Copy all</button>
        <button type="button" className="btn small" onClick={onClose}>I have saved them</button>
      </div>
    </div>
  );
}

/** Notice with an optional list of problems. */
export function Msg({ msg }) {
  if (!msg) return null;
  return (
    <div className={`notice ${msg.t}`} role="status">{msg.m}
      {msg.list?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}
    </div>
  );
}
