import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { menuFor, whereIs } from './menu.js';
import { CayProvider, CaySelect } from './nba/Cay.jsx';
import { api, fmtDate } from '../api.js';
import { THEMES, getTheme, applyTheme } from '../theme.js';
import Footer from './Footer.jsx';

/** Closes a pop-up when you click outside it or press Escape. */
function useDismiss(ref, active, close) {
  useEffect(() => {
    if (!active) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [ref, active, close]);
}

function Bell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const load = () => api('/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  useDismiss(ref, open, () => setOpen(false));

  async function openItem(n) {
    if (!n.readAt) await api(`/notifications/${n._id}/read`, { method: 'PATCH' });
    setOpen(false); load();
    if (n.link) navigate(n.link);
  }
  return (
    <div className="bell" ref={ref}>
      <button type="button" className="tnav-btn" aria-label={`Notifications, ${data.unread} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>
        <span className="tnav-btn-text">Alerts</span>
      </button>
      {data.unread > 0 && <span className="count">{data.unread}</span>}
      {open && (
        <div className="dropdown">
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px' }}>
            <b>Notifications</b>
            <button type="button" className="btn link small" onClick={() => api('/notifications/read-all', { method: 'POST' }).then(load)}>Mark all read</button>
          </div>
          {data.items.length === 0 && <div className="item muted">Nothing yet.</div>}
          {data.items.map((n) => (
            <button type="button" key={n._id} className={`item ${n.readAt ? '' : 'unread'}`} onClick={() => openItem(n)} style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, font: 'inherit', cursor: 'pointer' }}>
              <div style={{ fontWeight: 600 }}>{n.title}</div>
              <div className="muted">{n.message}</div>
              <div className="muted">{fmtDate(n.createdAt)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const ICONS = {
  home: <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" />,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 21V5M8 7h7" /></>,
  award: <><circle cx="12" cy="9" r="6" /><path d="M8.5 14L7 22l5-3 5 3-1.5-8" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  building: <><path d="M4 21V4h10v17M14 9h6v12M2 21h20" /><path d="M7 8h4M7 12h4M7 16h4" /></>,
  bank: <path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  down: <path d="M6 9l6 6 6-6" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  out: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></>
};
const Icon = ({ name, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;

const initials = (name = '') => name.replace(/^(mr|mrs|ms|dr|prof)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

/** "Find a page": type part of a page name or what it is for; Enter or click opens it. "/" opens it anywhere. */
function FindPage({ menu, open, setOpen }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const term = q.trim().toLowerCase();
  const pages = useMemo(() => menu.flatMap((s) => s.items.map((i) => ({ ...i, section: s.label }))), [menu]);
  const hits = term ? pages.filter((i) => `${i.section} ${i.label} ${i.hint || ''}`.toLowerCase().includes(term)).slice(0, 12) : [];
  useEffect(() => { if (!open) { setQ(''); setSel(0); } }, [open]);
  useEffect(() => { setSel(0); }, [term]);
  const go = (i) => { setOpen(null); navigate(i.to); };
  return (
    <div className="tnav-pop-wrap">
      <button type="button" className="tnav-btn tnav-find" aria-expanded={open} aria-label="Find a page" title="Find a page ( / )" onClick={() => setOpen(open ? null : 'find')}>
        <Icon name="search" size={16} /><span className="tnav-btn-text">Find a page</span><kbd>/</kbd>
      </button>
      {open && (
        <div className="tnav-panel right find-panel" role="dialog" aria-label="Find a page">
          <label className="find-input"><Icon name="search" size={16} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a page name or what you want to do" aria-label="Find a page"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                if (e.key === 'Enter' && hits[sel]) go(hits[sel]);
              }} />
          </label>
          {!term && <p className="find-tip">Search all {pages.length} pages you can open. Use ↑ ↓ and Enter.</p>}
          {term && !hits.length && <p className="find-tip">No page matches "{q}".</p>}
          {hits.map((i, n) => (
            <button key={i.to} type="button" className={`tnav-link ${n === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(n)} onClick={() => go(i)}>
              <b>{i.label}</b><small>{i.section}{i.hint ? ` · ${i.hint}` : ''}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The person's button at the top right: name, roles, colour theme, password, sign out. */
function UserMenu({ open, setOpen }) {
  const { user, logout } = useAuth();
  const first = (user?.name || '').replace(/^(mr|mrs|ms|dr|prof)\.?\s+/i, '').split(/\s+/)[0];
  return (
    <div className="tnav-pop-wrap">
      <button type="button" className="tnav-user" aria-expanded={open} aria-label={`Account of ${user?.name}`} onClick={() => setOpen(open ? null : 'user')}>
        <span className="avatar">{initials(user?.name)}</span><span className="tnav-btn-text">{first}</span><Icon name="down" size={14} />
      </button>
      {open && (
        <div className="tnav-panel right user-panel">
          <div className="user-head">
            <span className="avatar big">{initials(user?.name)}</span>
            <div><b>{user?.name}</b><span>{user?.email}</span></div>
          </div>
          {user?.roles?.length > 0 && <div className="user-roles">{user.roles.map((r) => <span key={r}>{r.replace(/_/g, ' ')}</span>)}</div>}
          <div className="user-sec"><ThemePick /></div>
          <div className="user-sec">
            <Link className="tnav-link line" to="/password" onClick={() => setOpen(null)}><Icon name="key" size={16} /><b>Change password</b></Link>
            <button type="button" className="tnav-link line" onClick={logout}><Icon name="out" size={16} /><b>Sign out</b></button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The menu bar at the top: one button per section; each opens a panel with its pages. */
function TopNav({ menu, here }) {
  const [open, setOpen] = useState(null); // a section key, 'find', 'user' or 'mobile'
  const ref = useRef(null);
  const loc = useLocation();
  const close = useMemo(() => () => setOpen(null), []);
  useDismiss(ref, Boolean(open), close);
  useEffect(() => { setOpen(null); }, [loc.pathname]);
  // "/" opens "Find a page", as on many sites
  useEffect(() => {
    const k = (e) => { if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { e.preventDefault(); setOpen('find'); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, []);
  /** keeps an open section panel inside the window, however many sections the person's menu has */
  const fitInView = (el) => {
    if (!el) return;
    el.style.left = '0px'; el.style.right = 'auto';
    const r = el.getBoundingClientRect(); const vw = document.documentElement.clientWidth; const gap = 12;
    let shift = 0;
    if (r.right > vw - gap) shift = vw - gap - r.right;
    if (r.left + shift < gap) shift = gap - r.left;
    el.style.left = `${shift}px`;
  };
  // "My account" lives in the person's button at the right, not in the bar
  const bar = menu.filter((s) => s.key !== 'account');
  const isSection = open && bar.some((s) => s.key === open);
  return (
    <header className="tnav" ref={ref}>
      <button type="button" className="tnav-btn tnav-burger" aria-label={open === 'mobile' ? 'Close the menu' : 'Open the menu'} aria-expanded={open === 'mobile'} onClick={() => setOpen(open === 'mobile' ? null : 'mobile')}>
        <Icon name={open === 'mobile' ? 'close' : 'menu'} />
      </button>
      <Link to="/" className="tnav-brand"><b>NBA Tracker</b><span>CSE · B.Tech</span></Link>
      <nav className="tnav-sections" aria-label="Main menu">
        {bar.map((s, n) => {
          const isOpen = open === s.key;
          const wide = s.items.length > 6;
          return (
            <div key={s.key} className="tnav-pop-wrap">
              <button type="button" className={`tnav-sec ${here?.section.key === s.key ? 'here' : ''} ${isOpen ? 'open' : ''}`} aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : s.key)} onMouseEnter={() => { if (isSection) setOpen(s.key); }}>
                <Icon name={s.icon} size={16} /><span>{s.short || s.label}</span><span className="chev"><Icon name="down" size={14} /></span>
              </button>
              {isOpen && (
                <div ref={fitInView} className={`tnav-panel ${wide ? 'wide' : ''}`}>
                  <div className="tnav-panel-title">{s.label}</div>
                  <div className="tnav-panel-items">
                    {s.items.map((i) => (
                      <NavLink key={i.to} to={i.to} end={i.end} onClick={close}
                        className={() => `tnav-link ${here?.item.to === i.to ? 'active' : ''}`}>
                        <b>{i.label}</b>{i.hint && <small>{i.hint}</small>}
                      </NavLink>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="tnav-right">
        <FindPage menu={menu} open={open === 'find'} setOpen={setOpen} />
        <Bell />
        <UserMenu open={open === 'user'} setOpen={setOpen} />
      </div>
      {open === 'mobile' && (
        <div className="tnav-mobile">
          {bar.map((s) => (
            <div key={s.key} className="tnav-mobile-sec">
              <div className="tnav-panel-title"><Icon name={s.icon} size={16} /> {s.label}</div>
              {s.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} onClick={close} className={() => `tnav-link ${here?.item.to === i.to ? 'active' : ''}`}><b>{i.label}</b></NavLink>
              ))}
            </div>
          ))}
        </div>
      )}
    </header>
  );
}

/** Section › page (› detail) at the top of every page. */
function Breadcrumb({ here, path }) {
  if (!here) return <span />;
  const extra = !here.exact && path !== '/' ? (path.startsWith('/course/') ? 'Course file' : path.startsWith('/obe/review/') ? 'Review a course file' : path.startsWith('/nba/') ? `Sub-criterion ${decodeURIComponent(path.split('/')[2] || '')}` : null) : null;
  return (
    <nav className="crumbs" aria-label="You are here">
      <span>{here.section.label}</span><span aria-hidden="true">›</span>
      {extra ? <Link to={here.item.to}>{here.item.label}</Link> : <b>{here.item.label}</b>}
      {extra && <><span aria-hidden="true">›</span><b>{extra}</b></>}
    </nav>
  );
}

export default function Layout() {
  const { can } = useAuth();
  const loc = useLocation();
  const menu = useMemo(() => menuFor(can), [can]);
  const here = whereIs(menu, loc.pathname);
  return (
    <CayProvider>
      <div className="shell">
        <TopNav menu={menu} here={here} />
        <main className="main">
          <div className="topbar">
            <Breadcrumb here={here} path={loc.pathname} />
            <CaySelect />
          </div>
          <Outlet />
        </main>
        <Footer />
      </div>
    </CayProvider>
  );
}

/** R8.1: colour theme choice (kept in this browser). */
function ThemePick() {
  const [t, setT] = useState(getTheme());
  return (
    <div className="theme-pick" role="radiogroup" aria-label="Colour theme">
      <span className="theme-pick-label">Colour theme <em>{THEMES.find((x) => x.key === t)?.name}</em></span>
      {THEMES.map((x) => (
        <button key={x.key} type="button" role="radio" aria-checked={t === x.key} title={x.name} aria-label={x.name}
          className={t === x.key ? 'on' : ''} style={{ background: x.swatch }} onClick={() => { applyTheme(x.key); setT(x.key); }} />
      ))}
    </div>
  );
}
