import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { menuFor, whereIs } from './menu.js';
import { CayProvider, CaySelect } from './nba/Cay.jsx';
import { api, fmtDate } from '../api.js';
import { THEMES, getTheme, applyTheme } from '../theme.js';

function Bell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const load = () => api('/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);

  async function openItem(n) {
    if (!n.readAt) await api(`/notifications/${n._id}/read`, { method: 'PATCH' });
    setOpen(false); load();
    if (n.link) navigate(n.link);
  }
  return (
    <div className="bell">
      <button type="button" className="btn small" aria-label={`Notifications, ${data.unread} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>
        Alerts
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
  chev: <path d="M9 6l6 6-6 6" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  out: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11" />,
  side: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>
};
const Icon = ({ name, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;

const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };

/** The left menu: sections that open and close, each with its pages; a search box; can shrink to icons. */
function Sidebar({ menu, here, collapsed, setCollapsed, mobileOpen, closeMobile }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(() => store.get('menu_open', ['home', 'teaching']));
  const [q, setQ] = useState('');
  const searchRef = useRef(null);
  const toggle = (k) => { const next = open.includes(k) ? open.filter((x) => x !== k) : [...open, k]; setOpen(next); store.set('menu_open', next); };
  const term = q.trim().toLowerCase();
  const shown = term
    ? menu.map((s) => ({ ...s, items: s.items.filter((i) => `${s.label} ${i.label} ${i.hint || ''}`.toLowerCase().includes(term)) })).filter((s) => s.items.length)
    : menu;
  // "/" jumps to the search box, as on many sites
  useEffect(() => {
    const k = (e) => { if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); setCollapsed(false); setTimeout(() => searchRef.current?.focus(), 0); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [setCollapsed]);
  // the section of the page you open is opened for you; after that you can close it like any other
  const hereKey = here?.section.key;
  useEffect(() => { if (hereKey) setOpen((o) => (o.includes(hereKey) ? o : [...o, hereKey])); }, [hereKey]);
  const isOpen = (s) => Boolean(term) || open.includes(s.key);
  return (
    <>
      <div className={`nav-scrim ${mobileOpen ? 'open' : ''}`} onClick={closeMobile} />
      <nav className={`nav ${collapsed ? 'mini' : ''} ${mobileOpen ? 'open' : ''}`} aria-label="Main menu">
        <div className="brand">
          <div><b>NBA Tracker</b><span>CSE · B.Tech</span></div>
          <button type="button" className="nav-icon-btn hide-mobile" title={collapsed ? 'Show the full menu' : 'Shrink the menu to icons'} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} onClick={() => setCollapsed(!collapsed)}><Icon name="side" /></button>
        </div>
        {!collapsed && (
          <label className="nav-search"><Icon name="search" size={16} />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a page   ( / )" aria-label="Find a page"
              onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && shown[0]) { e.currentTarget.blur(); setQ(''); document.getElementById(`m-${shown[0].items[0].to}`)?.click(); } }} />
          </label>
        )}
        <div className="nav-scroll">
          {shown.map((s) => (
            <div key={s.key} className={`nsec ${here?.section.key === s.key ? 'here' : ''}`}>
              {collapsed ? (
                <NavLink to={s.items[0].to} end={s.items[0].end} className={`nsec-icon ${here?.section.key === s.key ? 'active' : ''}`} title={`${s.label}: ${s.items.map((i) => i.label).join(', ')}`} aria-label={s.label}><Icon name={s.icon} /></NavLink>
              ) : (
                <>
                  <button type="button" className="nsec-head" aria-expanded={isOpen(s)} onClick={() => toggle(s.key)}>
                    <Icon name={s.icon} /><span>{s.label}</span><span className={`nsec-chev ${isOpen(s) ? 'on' : ''}`}><Icon name="chev" size={14} /></span>
                  </button>
                  {isOpen(s) && (
                    <div className="nsec-items">
                      {s.items.map((i) => (
                        <NavLink key={i.to} id={`m-${i.to}`} to={i.to} end={i.end} title={i.hint} onClick={() => { setQ(''); closeMobile(); }}
                          className={({ isActive }) => (isActive || (here?.item.to === i.to) ? 'active' : '')}>
                          {i.label}{term && i.hint && <small>{i.hint}</small>}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          {term && !shown.length && <p className="nav-none">No page matches "{q}".</p>}
        </div>
        <div className="me">
          {collapsed ? (
            <button type="button" className="nav-icon-btn" title={`Sign out (${user?.name})`} aria-label="Sign out" onClick={logout}><Icon name="out" /></button>
          ) : (
            <>
              <span className="me-name">{user?.name}</span>
              <span>{user?.roles?.join(', ')}</span>
              <ThemePick />
              <button type="button" className="btn small" onClick={logout}>Sign out</button>
            </>
          )}
        </div>
      </nav>
    </>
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
  // a course file has its own step list on the left, so there the main menu starts as icons (its own setting)
  const inCourse = loc.pathname.startsWith('/course/');
  const [mini, setMini] = useState(() => ({ page: store.get('menu_mini', false), course: store.get('menu_mini_course', true) }));
  const collapsed = inCourse ? mini.course : mini.page;
  const setCollapsed = (v) => { const next = inCourse ? { ...mini, course: v } : { ...mini, page: v }; setMini(next); store.set(inCourse ? 'menu_mini_course' : 'menu_mini', v); };
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);
  return (
    <CayProvider>
      <div className={`shell ${collapsed ? 'mini' : ''}`}>
        <Sidebar menu={menu} here={here} collapsed={collapsed && !mobileOpen} setCollapsed={setCollapsed} mobileOpen={mobileOpen} closeMobile={() => setMobileOpen(false)} />
        <main className="main">
          <div className="topbar">
            <button type="button" className="btn small show-mobile" aria-label="Open the menu" onClick={() => setMobileOpen(true)}><Icon name="menu" /> Menu</button>
            <Breadcrumb here={here} path={loc.pathname} />
            <CaySelect />
            <Bell />
          </div>
          <Outlet />
        </main>
      </div>
    </CayProvider>
  );
}

/** R8.1: colour theme choice (kept in this browser). */
function ThemePick() {
  const [t, setT] = useState(getTheme());
  return (
    <div className="theme-pick" role="radiogroup" aria-label="Colour theme">
      <span style={{ width: '100%' }}>Colour theme: {THEMES.find((x) => x.key === t)?.name}</span>
      {THEMES.map((x) => (
        <button key={x.key} type="button" role="radio" aria-checked={t === x.key} title={x.name} aria-label={x.name}
          className={t === x.key ? 'on' : ''} style={{ background: x.swatch }} onClick={() => { applyTheme(x.key); setT(x.key); }} />
      ))}
    </div>
  );
}
