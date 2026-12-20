// The main menu, in one place. Each section has sub-items; each item lists the roles that see it
// (no roles = everyone). To add a new page later, add one line to the right section here — the top menu bar,
// the "Find a page" search and the breadcrumb at the top of every page all read this list.

const ADMINS = ['superadmin', 'dept_admin', 'principal', 'iqac', 'hod'];
const REVIEWERS = [...ADMINS, 'coordinator', 'obe_coordinator', 'viewer'];

export const MENU = [
  {
    key: 'home', label: 'Home', icon: 'home',
    items: [
      { to: '/', label: 'Dashboard', hint: 'Summary of tasks, evidence and course files', end: true },
      { to: '/tasks', label: 'My tasks', hint: 'Tasks assigned to me, due dates, submissions' },
      { to: '/my-audits', label: 'My audits', hint: 'QAR audits assigned to me: open on the audit date; history', roles: ['auditor', 'superadmin', 'iqac', 'hod', 'coordinator', 'faculty', 'obe_coordinator', 'dept_admin', 'principal'] },
      { to: '/my-report', label: 'My semester report', hint: 'FDPs, MOOCs, publications, memberships … with documents, or confirm nothing to report' }
    ]
  },
  {
    key: 'teaching', label: 'Teaching (OBE)', short: 'Teaching', icon: 'book',
    items: [
      { to: '/courses', label: 'My courses', hint: 'Course files: COs, mappings, plans, marks, attainment', also: ['/course/'] }
    ]
  },
  {
    key: 'nba', label: 'NBA accreditation', short: 'NBA', icon: 'award',
    items: [
      { to: '/nba/statements', label: 'Year statements', hint: 'Vision, mission, PEOs, PSOs of the year — check and verify at the start of every year' },
      { to: '/nba/teams', label: 'Criterion teams and deadlines', hint: 'Criterion coordinators, members, who has which sub-criterion, deadlines' },
      { to: '/nba/records', label: 'Document status', hint: 'Records to keep for each P file: available, not available (reason), not set; export', also: ['/nba/records/'] },
      { to: '/nba', label: 'Criterion workspaces', hint: 'Every sub-criterion for the CAY: owner, data, expected marks, answer, evidence', also: ['/nba/'] },
      { to: '/nba/readiness', label: 'Visit readiness and SAR', hint: 'What is done and still to do in every sub-criterion; download the SAR (Word)' },
      { to: '/qar', label: 'QAR evaluation', hint: 'Auditor evaluation sheet: tick records, marks, observations; PDF and Word (department or external auditor)', roles: [...REVIEWERS, 'auditor'] },
      { to: '/qar/schedule', label: 'Audit schedule', hint: 'Audit dates and auditors of each department and semester', roles: REVIEWERS },
      { to: '/qar/overview', label: 'Criteria marks of departments', hint: 'QAR evaluation marks and grades of every department (IQAC / principal) or your department', roles: REVIEWERS },
      { to: '/qar/atr', label: 'Action taken report', hint: 'Auditor remarks → actions and deadlines → PC → HoD → IQAC → principal' },
      { to: '/qar/report', label: 'QAR document (Word)', hint: 'Fill, download and sign off the department\'s QAR document of a semester', roles: REVIEWERS },
      { to: '/criteria', label: 'NBA structure', hint: 'Criteria C1–C9, rubric parts and marks (from the master sheet)' },
      { to: '/evidence', label: 'Evidence vault', hint: 'Uploaded proofs and their verification' },
      { to: '/obe/nba', label: 'OBE tables for SAR / QAR', hint: '1.3.2, 1.4.x, 3.7.x, 3.8, 8.1.x tables', roles: [...REVIEWERS, 'criterion_owner'] }
    ]
  },
  {
    key: 'monitor', label: 'Monitoring and review', short: 'Monitoring', icon: 'chart',
    items: [
      { to: '/obe/progress', label: 'Progress board', hint: 'Every course file × every step; review and correction requests', roles: REVIEWERS, also: ['/obe/review/'] },
      { to: '/obe/reports', label: 'Attainment reports', hint: 'Department CO / PO / PSO attainment', roles: REVIEWERS },
      { to: '/faculty-reports', label: 'Faculty semester reports', hint: 'Who has reported, their activities and documents; verify, return, remind', roles: REVIEWERS }
    ]
  },
  {
    key: 'dept', label: 'Department set-up', short: 'Department', icon: 'building',
    items: [
      { to: '/obe/department', label: 'My department', hint: 'Vision, mission, PEOs, PSOs, indicators', roles: ['dept_admin', 'hod'] },
      { to: '/obe/faculty', label: 'Faculty', hint: 'Faculty accounts and passwords', roles: ADMINS },
      { to: '/obe/students', label: 'Students', hint: 'Students list of each batch and division (Excel / CSV upload); class lists of the courses', roles: [...ADMINS, 'coordinator'] },
      { to: '/obe/streams', label: 'Streams', hint: 'Streams and minors of the programme', roles: ADMINS },
      { to: '/obe/course-types', label: 'Course types', hint: 'BSC, PCC, PCC-PBL, ESC … (all departments)', roles: ADMINS },
      { to: '/obe/courses', label: 'Courses', hint: 'Course list, import from CSV', roles: ADMINS },
      { to: '/obe/offerings', label: 'Course offerings', hint: 'Courses of a year, divisions, faculty, coordinator', roles: ADMINS }
    ]
  },
  {
    key: 'inst', label: 'Institution set-up', short: 'Institution', icon: 'bank',
    items: [
      { to: '/obe/institution', label: 'Institution and rules', hint: 'College details, attainment levels and targets', roles: ['superadmin'] },
      { to: '/obe/departments', label: 'Departments', hint: 'Departments and their admins', roles: ['superadmin', 'principal', 'iqac'] },
      { to: '/obe/outcomes', label: 'POs and WKs', hint: 'NBA programme outcomes and knowledge profiles', roles: ['superadmin', 'principal', 'iqac'] },
      { to: '/obe/categories', label: 'Course categories', hint: 'Assessment tools and weights per category', roles: ['superadmin', 'principal', 'iqac'] },
      { to: '/obe/years', label: 'Years and schemes', hint: 'Academic years and curriculum schemes', roles: ['superadmin', 'hod', 'coordinator'] }
    ]
  },
  {
    key: 'admin', label: 'Administration', short: 'Admin', icon: 'gear',
    items: [
      { to: '/settings', label: 'Tracker settings', hint: 'Semesters, calendars, task templates, reminders', roles: ['superadmin', 'hod', 'coordinator'] },
      { to: '/permissions', label: 'Action control matrix', hint: 'Which role may do which action in each NBA / QAR section', roles: ['superadmin', 'iqac', 'principal'] },
      { to: '/branding', label: 'Branding', hint: 'College logo, favicon, sign-in page, footer, logo on exported documents', roles: ['superadmin'] },
      { to: '/users', label: 'Users and roles', hint: 'Accounts, roles and duties', roles: ['superadmin', 'hod', 'coordinator'] },
      { to: '/system-check', label: 'Go-live check', hint: 'Settings, structure, people and data needed before real use', roles: ['superadmin', 'principal', 'iqac', 'hod', 'dept_admin'] }
    ]
  },
  {
    key: 'account', label: 'My account', icon: 'user',
    items: [
      { to: '/password', label: 'Change password', hint: 'Set a new password' }
    ]
  }
];

/** The menu as this user sees it: items they may open, and sections that still have items. */
export function menuFor(can) {
  return MENU.map((s) => ({ ...s, items: s.items.filter((i) => !i.roles || can(...i.roles)) })).filter((s) => s.items.length);
}

/** The section and item of a path (longest match wins), for the breadcrumb and the open section. */
export function whereIs(menu, path) {
  let best = null;
  for (const s of menu) {
    for (const i of s.items) {
      const prefixes = [i.to, ...(i.also || [])];
      for (const p of prefixes) {
        const hit = p === '/' ? path === '/' : (path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`));
        if (hit && (!best || p.length > best.len)) best = { section: s, item: i, len: p.length, exact: path === i.to };
      }
    }
  }
  return best;
}
