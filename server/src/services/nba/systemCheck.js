// Go-live checklist: what must be in place before the tracker is used for real. checks(facts) is pure (tested);
// the route gathers the facts from the database and the settings.
// Each check: { area, ok, must (true = needed before go-live), text, fix, manual (true = the app cannot see it: tick it yourself) }.

export function systemChecks(f) {
  const c = (area, ok, must, text, fix) => ({ area, ok: Boolean(ok), must, text, fix });
  return [
    c('Settings', f.production, false, 'Running in production mode (NODE_ENV=production)', 'Set NODE_ENV=production in server/.env on the server machine.'),
    c('Settings', f.jwtLength >= 32, true, 'A long random login secret (JWT_SECRET, 32+ characters)', 'Run "npm run setup:env" again or put a long random JWT_SECRET in server/.env.'),
    c('Settings', f.clientUrl && !/localhost|127\.0\.0\.1/.test(f.clientUrl), false, 'CLIENT_URL is the address people open (used in e-mail and QAR links)', 'Set CLIENT_URL in server/.env, e.g. http://192.168.1.20:5000 or the college domain.'),
    c('Settings', f.smtp, false, 'E-mail is set up (reminders also go by e-mail)', 'See EMAIL_SETUP.md: Brevo (BREVO_API_KEY) or SMTP (Gmail / Google Workspace app password) in server/.env; then "Send me a test e-mail" below.'),
    c('Settings', f.qarTemplate, true, 'The blank QAR template (data/QAR_Template.docx) is on the server', 'Copy data/QAR_Template.docx from the package.'),
    c('NBA structure', f.subCriteria >= 90, true, `NBA criteria loaded (${f.subCriteria} sub-criteria, ${f.rubric} rubric parts)`, 'NBA structure → Load from master sheet (super admin).'),
    c('NBA structure', f.templates.includes('T23') && f.templates.includes('T32'), true, 'Task templates include T23 (QAR) and T32 (faculty semester report)', 'NBA structure → Reload from master sheet.'),
    c('Institution', f.institutionName, true, 'Institution name, vision and mission entered', 'Institution set-up → Institution and rules.'),
    c('Institution', f.outcomeSet, true, 'An active POs / WKs set (NBA 2025, 11 POs)', 'Institution set-up → POs and WKs (run "npm run seed:obe" once to load the NBA set).'),
    c('Institution', f.departments > 0, true, `Departments set up (${f.departments})`, 'Institution set-up → Departments.'),
    c('Departments', f.deptsWithoutPeos.length === 0, true, f.deptsWithoutPeos.length ? `Vision, mission, PEOs or PSOs missing: ${f.deptsWithoutPeos.join(', ')}` : 'Every department has its vision, mission, PEOs and PSOs', 'Department set-up → My department (department admin / HoD).'),
    c('Departments', f.faculty > 0 && f.facultyNoDept === 0, true, f.facultyNoDept ? `${f.facultyNoDept} faculty account(s) not linked to a department` : `Faculty accounts linked to their departments (${f.faculty})`, 'Department set-up → Faculty, or Users and roles.'),
    c('Departments', f.coursesNoLtpc === 0, false, f.coursesNoLtpc ? `${f.coursesNoLtpc} course(s) without L-T-P-R and credits (needed for SAR 1.2.2 / 1.2.3)` : 'Every course has its L-T-P-R and credits', 'Department set-up → Courses: fill L, T, P, R and credits.'),
    c('Academic year', f.currentYear, true, f.currentYear ? `Current academic year: ${f.currentYear}` : 'No academic year is marked as current', 'Institution set-up → Years and schemes: add the year and mark it current.'),
    c('Academic year', f.semesterDates, true, 'The running semester has its start and last working day (reminders, QAR and semester-report due dates use them)', 'Tracker settings → Semesters.'),
    c('Academic year', f.tasksGenerated, true, 'Tasks generated for the running semester', 'Tracker settings → the semester → Generate tasks.'),
    c('People', f.reviewers > 0, true, 'Each department has an HoD / programme coordinator / department admin', 'Users and roles.'),
    c('People', f.superadmins >= 2, false, `Super admins: ${f.superadmins} (two avoid a single point of failure)`, 'Users and roles: give a second trusted person the super admin role.'),
    c('Workspaces', f.ownersGiven >= 0.8, false, `Sub-criteria with an owner: ${Math.round(f.ownersGiven * 100)}%`, 'Criterion workspaces → select sub-criteria → Give them to …'),
    { ...c('Data safety', false, false, 'A daily backup is planned (BACKUP-DATA.bat / backup.sh, kept on another disk or drive)', 'Schedule the backup script daily (Windows Task Scheduler / cron) and copy the backups off the machine.'), manual: true },
    { ...c('Data safety', false, false, 'The default admin password has been changed', 'Log in as the admin → My account → Change password.'), manual: true }
  ];
}
