// Small shared pieces of the course pages: icons, the level scale, CO gauges and status tiles (styles in course-ui.css).

const PATHS = {
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>,
  scale: <><path d="M12 3v18" /><path d="M5 7h14" /><path d="M5 7l-3 7a4 4 0 0 0 6 0z" /><path d="M19 7l-3 7a4 4 0 0 0 6 0z" /><path d="M8 21h8" /></>,
  tree: <><rect x="9" y="2" width="6" height="5" rx="1" /><rect x="2" y="17" width="6" height="5" rx="1" /><rect x="16" y="17" width="6" height="5" rx="1" /><path d="M12 7v5M5 17v-3h14v3" /></>,
  upload: <><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  list: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4" cy="6" r="1.2" /><circle cx="4" cy="12" r="1.2" /><circle cx="4" cy="18" r="1.2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  check: <path d="M5 12l5 5 9-10" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  sheet: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M10 3v18" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  layers: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>
};

export function Icon({ name, size = 20, stroke = 1.8 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  );
}

/** A section heading with an icon, a line of help and optional actions on the right. */
export function SecHead({ icon, title, children, actions }) {
  return (
    <div className="sec-head">
      <span className="ico"><Icon name={icon} /></span>
      <div className="ttl"><h2>{title}</h2>{children && <p>{children}</p>}</div>
      {actions && <div className="act">{actions}</div>}
    </div>
  );
}

/** % of students achieving → level: a bar from 0 to 100 with the level bands. levels = [70, 60, 50]. */
export function LevelScale({ levels = [70, 60, 50] }) {
  const [l3, l2, l1] = levels.map(Number);
  const bands = [[0, l1, 0], [l1, l2, 1], [l2, l3, 2], [l3, 100, 3]];
  return (
    <div className="lscale" role="img" aria-label={`Level 3 from ${l3}%, level 2 from ${l2}%, level 1 from ${l1}%, else level 0`}>
      <div className="bar">{bands.map(([a, b], i) => <span key={i} style={{ flexGrow: b - a }} />)}</div>
      <div className="lbl">{bands.map(([a, b, lv]) => <span key={lv} style={{ flexGrow: b - a }}><b>Level {lv}</b> · {lv === 0 ? `below ${b}%` : lv === 3 ? `${a}% and above` : `${a}–${b}%`}</span>)}</div>
    </div>
  );
}

export const levelOf = (v) => (v === null || v === undefined ? null : v >= 2.5 ? 3 : v >= 1.5 ? 2 : v >= 0.5 ? 1 : 0);

/** One CO's value out of 3, as a ring. */
export function Gauge({ label, value }) {
  const none = value === null || value === undefined;
  const lv = levelOf(value);
  return (
    <div className={`gauge ${none ? 'none' : `lv${lv}`}`} style={{ '--v': none ? 0 : Math.max(0, Math.min(1, value / 3)) }} title={none ? `${label}: not tested here` : `${label}: ${Number(value).toFixed(2)} of 3`}>
      <div className="ring"><b>{none ? '–' : Number(value).toFixed(2)}</b></div>
      <small>{label}</small>
    </div>
  );
}

const STATUS_ICON = { not_started: 'clock', in_progress: 'clock', draft: 'clock', submitted: 'check', approved: 'check', verified: 'check', returned: 'info' };

/** A status with its label, as a tile. */
export function StatusTile({ label, status, text }) {
  return (
    <div className={`stile s-${status}`}>
      <span className="ico"><Icon name={STATUS_ICON[status] || 'clock'} /></span>
      <div><small>{label}</small><b>{text}</b></div>
    </div>
  );
}
