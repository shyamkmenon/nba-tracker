# Going live with the NBA Tracker — checklist

The app has a page for this: **Administration → Go-live check**. It looks at the settings and the database and
shows a ✓ or ✗ for each item below, with what to do. Items marked *needed* must be done before real use.

## 1. The server machine (IT / super admin)
1. Install on one machine that stays on (see `SETUP_GUIDE.md`): `windows/1-SETUP.bat` or `linux-mac/setup.sh`.
2. In `server/.env`:
   - `NODE_ENV=production`
   - `JWT_SECRET` — a long random text (the setup script makes one)
   - `CLIENT_URL` — the address people will open, e.g. `http://192.168.1.20:5000`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` — so reminders also go by e-mail
3. Start with `3-START-FOR-NETWORK.bat` / `start-for-network.sh` so other computers in the college can open it.
4. Log in as the admin and **change the default password** (My account → Change password).
5. Plan a **daily backup** (`BACKUP-DATA.bat` / `backup.sh` in Windows Task Scheduler or cron) and copy the
   backups to another disk or drive every week.

## 2. NBA and OBE structure (super admin)
1. NBA structure → **Load from master sheet** (criteria, rubric parts, task templates T01–T32).
2. Run `npm run seed:obe` once (in `server/`) to load the NBA 2025 POs and WKs, or enter them under
   Institution set-up → POs and WKs.
3. Institution set-up → Institution and rules: name, address, **vision and mission**.
4. Institution set-up → Departments: each department and its department admin.
5. Give a second trusted person the super admin role (Users and roles).

## 3. Each department (department admin / HoD)
1. Department set-up → My department: **vision, mission, PEOs, PSOs** (C1 reads them from here).
2. Department set-up → Faculty: every faculty account, linked to the department.
3. Courses (with **L-T-P-C**, e.g. 3-1-0-4), streams and course offerings of the year.
4. Each faculty member fills **My NBA profile** (My semester report page) — it gives Table 5A and the C5 counts.

## 4. The academic year (super admin / HoD / coordinator)
1. Institution set-up → Years and schemes: add the year and **mark it current**.
2. Tracker settings → Semesters: start date and **last working day** of each semester (the QAR and the faculty
   semester report are due after the last working day; reminders count from it).
3. Tracker settings → the semester → **Generate tasks** (the faculty get their semester-report task and notice).

## 5. Start the NBA work (HoD / programme coordinator)
1. Criterion workspaces → select sub-criteria → **Give them to** the owners (one person per sub-criterion or group).
2. Owners fill the data forms, write the answers, attach evidence and submit; reviewers verify or return.
3. Watch **Visit readiness and SAR**: six checks per sub-criterion and what is still to do. Download the SAR draft
   from there at any time.
4. At the end of each semester: faculty semester reports (due last working day + 3 days), then the **Semester QAR**
   (due last working day + 7 days), signed off by the HoD.

## 6. A short training (one hour is enough)
- Faculty: My courses (OBE course file), My semester report, My tasks.
- Owners: a criterion workspace — data form, "Paste rows from Excel", "Copy the rows of the previous year",
  expected marks, answer, evidence, submit.
- HoD / coordinators: assigning owners, verify / return, Faculty semester reports, QAR sign-off, Visit readiness.
