# NBA Tracker — Phase 1 (Core tracker)

A MERN web app (MongoDB, Express, React, Node) for tracking NBA Tier-I work in the CSE department.

**Phase 1 includes:** login with roles, the NBA criteria tree (add / edit / archive), task templates,
semester dates → automatic tasks with due dates, evidence upload and verification, nightly reminders
and escalation, notifications, and an audit log. Nothing is ever really deleted; it is archived.

**Comes later:** OBE engine (Phase 2), score predictor and activities (Phase 3), QAR generator (Phase 4).

> **New computer?** See **SETUP_GUIDE.md** (or `SETUP_GUIDE.pdf`): install, one-click setup and start
> (`windows/` and `linux-mac/` folders), sharing one database, and moving data with backup / restore.

---

## 1. What you need on the computer

| Software | Version | Check with |
| --- | --- | --- |
| Node.js | 20 or newer | `node -v` |
| MongoDB | 6 or newer (local), or a free MongoDB Atlas cluster | `mongosh` |
| Git (optional) | any | `git --version` |

## 2. Set up the server (API)

```bash
cd server
npm install                 # downloads the packages listed in package.json
cp .env.example .env        # then open .env and fill in MONGO_URI and JWT_SECRET
npm test                    # 22 tests for due dates, reminders and the master sheet
npm run seed                # loads ../data/NBA_Tier1_Master.xlsx (criteria, parts, task templates, files)
                            # (or: sign in as super admin → NBA criteria → "Load the NBA structure")
npm run create-admin -- admin@yourcollege.ac.in "Admin Name" "a-strong-password"
npm run dev                 # API runs on http://localhost:5000
```

`npm run seed` stops and lists the problems if the marks in the sheet do not add up to 1000.
Fix the sheet and run it again. It is safe to run many times; it updates, never duplicates.

To use your latest master sheet, download it from the Sheet as .xlsx and run
`npm run seed -- path/to/your-file.xlsx`.

## 3. Set up the client (web pages)

Open a second terminal:

```bash
cd client
npm install
npm run dev                 # opens on http://localhost:5173
```

Sign in with the admin account you created.

## 4. First-time steps inside the app

1. **Users** → add faculty. Give each person **roles** (what they can do) and **duties**
   (which tasks they get). Duties must match the *Owner role* names in the task templates,
   for example `Project coordinator`, `Placement coordinator`, `Internship coordinator`.
   *Course faculty*, *All faculty*, *Mentors* and *Project guides* go to everyone with the Faculty role.
2. **Settings → 1** → add the programme and the academic year (tick *Current year* for CAY).
3. **Settings → 2** → add the semester dates and click **Create tasks**.
   The result tells you which tasks wait for a date (for example the result date) and which
   duties nobody has yet (those tasks go to the coordinator).
4. Faculty see their tasks in **My tasks**, upload evidence, and a reviewer verifies it.

When dates change, edit them and click **Create tasks** again. Tasks that were never started
move to the new date; nothing is duplicated.

## 5. How reminders work

Every night at 01:00 (India time) the server checks open tasks:

| When | Who gets it |
| --- | --- |
| 7 days and 2 days before the due date | task owner |
| On the due date | task owner and the coordinator |
| 1 day overdue | task owner |
| 3 days overdue | HoD |
| 7 days overdue | red flag on the dashboard |
| Every Monday | each person gets one email listing all their open NBA tasks |

Each reminder is sent only once. Without SMTP settings in `.env`, emails are printed in the
server console, which is handy for testing. A super admin can run the check at once with
`POST /api/admin/run-reminders`.

## 6. Roles

| Role | Can do |
| --- | --- |
| superadmin | everything |
| hod, coordinator | manage criteria, templates, semesters, users; see all tasks |
| criterion_owner, obe_coordinator | verify evidence; see all tasks |
| faculty, lab_incharge | own tasks and uploads |
| principal | see everything, read the audit log |
| viewer | read only |

Nobody can verify their own evidence.

## 7. Folder layout

```
nba-tracker/
├── data/NBA_Tier1_Master.xlsx      master sheet from Phase 0
├── server/
│   ├── src/
│   │   ├── config/      settings (.env) and database connection
│   │   ├── models/      MongoDB collections (User, Semester, Criterion, Task, Evidence ...)
│   │   ├── middleware/  login check, role check, validation, errors
│   │   ├── routes/      API endpoints
│   │   ├── services/    task engine, reminder rules, reminder job, email, file storage
│   │   └── utils/       dates, roles, request context
│   ├── scripts/         seed.js (load master sheet), createAdmin.js
│   └── test/            unit tests (node --test)
└── client/
    └── src/
        ├── pages/       Login, Dashboard, Tasks, Criteria, Evidence, Settings, Users
        └── components/  Layout (menu + notifications)
```

## 8. Main API endpoints

| Method | Path | What it does |
| --- | --- | --- |
| POST | /api/auth/login | sign in, returns a token |
| GET | /api/criteria | full criteria tree with rubric parts |
| POST/PATCH/DELETE | /api/criteria, /api/criteria/:code, /api/rubric/:id | manage the structure |
| GET/POST/PATCH/DELETE | /api/task-templates | manage task templates |
| POST | /api/semesters/:id/generate-tasks | create the semester's tasks |
| GET | /api/tasks/mine?filter=all\|week\|overdue\|done | my tasks |
| PATCH | /api/tasks/:id/status | start / submit a task |
| POST | /api/evidence (form-data, field `files`) | upload evidence |
| PATCH | /api/evidence/:id/review | verify or reject |
| GET | /api/dashboard/summary | dashboard numbers |
| GET | /api/audit | who changed what |

## 9. Before going live (Phase 5 list)

- Long random `JWT_SECRET`, HTTPS, daily MongoDB backup.
- Real SMTP settings for email.
- Run behind Nginx with PM2 or Docker.

---

## OBE module (moved from PHP — all 9 steps done)

The department's PHP OBE module is being rebuilt inside this app, for many departments.
The plan is in the doc "OBE Module — PHP to MERN Conversion Plan".

**Done (O1): the calculation engine and file readers**, in `server/src/services/obe/`:

| File | Copied from (PHP) | What it does |
| --- | --- | --- |
| `attainment.js` | `app/lib/Attainment.php` | the 5 attainment steps, choice questions, grades, surveys |
| `toolTree.js` | `app/lib/ToolTree.php`, `normalize_template()` | tools-and-weights rules, Direct/Indirect templates |
| `mapping.js` | `app/lib/CourseData.php` | CO–PO/PSO strength and value, WK limits, draft justifications |
| `lmsReader.js`, `sheetFiles.js` | `app/lib/LmsCsv.php` | LMS mark files (.xlsx / .csv), headings, choice suggestions |
| `results.js` | `app/lib/Results.php` | university result and survey sheets |
| `attainmentRun.js` | `AttainmentRun.php`, `Assessments.php`, `Divisions.php` | template expansion, per-assessment summary, status rules |
| `php.js` | — | PHP's exact rounding, trim and number rules |

`server/src/seed/obe-seed.json` holds the starting data from the PHP seed (POs, WKs, PSOs, 44 competencies,
102 PIs, 9 course categories, the 16-step checklist).

**Checks**

- `npm test` runs the PHP module's own workbook tests against the JavaScript engine (no PHP needed).
- `node scripts/obe-differential.mjs 400 1` runs random inputs through **both** the original PHP code
  (`test/obe/php-reference/`) and the JavaScript code and compares every result. Needs PHP 8 (`php -v`).
  Last run: 39,600 of 39,600 cases identical.

### O2 — departments and super admin set-up

Load the starting OBE data once (safe to run again; it only adds what is missing):

```
cd server
npm run seed:obe
npm run seed:obe -- --admin hod.cse@sahrdaya.ac.in            # make this user the CSE department admin
npm run seed:obe -- --dept ECE "Electronics & Communication Engineering"   # add another department
```

New pages (left menu, "OBE set-up"):

| Page | Who | What |
| --- | --- | --- |
| Institution and rules | super admin | college name, vision, mission, upload limit; attainment calculation rules |
| Departments | super admin, principal | add departments, appoint / remove department admins, mark inactive |
| POs and WKs | super admin (others read) | WK1–WK9 text; POs with WK links, competencies and PIs |
| My department | department admin, HoD | department vision and mission; PSOs and PEOs with their PIs |
| Course categories | super admin | tools and weights of each category; copy a category |
| Years and schemes | super admin, HoD, coordinator | academic years (add, make current, delete if unused); schemes |

New role: `dept_admin` (one department). A user's department is set on the Users page.

### O3 — the department admin's set-up

Left menu, "Department" (department admin and HoD; the super admin and principal pick a department at the top):

| Page | What |
| --- | --- |
| Faculty | add one person, or many from a CSV / Excel file (`name, email, designation`); edit, reset password, deactivate. New people get a temporary password shown once, and must choose their own the first time they sign in. |
| Streams | groups of courses (B.Tech core, a minor, honours); tick the courses of each stream |
| Courses | the course catalogue; many from a file (`code, name, category_code, semester, ltpc, scheme, stream_code`) |
| Course offerings | one course file per course and year: batch, divisions A, B, C … each with its faculty member, and the coordinator. Copy all offerings from another year, with or without the same faculty. |

Sample files: `data/samples/faculty-sample.csv`, `data/samples/courses-sample.csv`.
Faculty from another department can be chosen for a division (they are listed under "Other departments").
An offering cannot be deleted once work is entered; a division with marks, results or documents cannot be removed.

### O4 — the course file: COs and mappings

Left menu → **My courses (OBE)**. Each faculty member sees the course files they coordinate or teach;
the department admin can choose "All courses of the department". Opening a course shows the steps on the left:

1. **Course details and COs** — up to 6 COs with Bloom's level and K-level.
2. **CO–WK mapping** — tick the WKs each CO uses; the CO–PO suggestion (NBA PO–WK rule) updates as you tick.
3. **CO–PO mapping** — tick the PIs each CO helps achieve. Only POs supported by the CO–WK step are shown, and
   a CO can be ticked only where its WKs support the PO. Strength = ticked PIs ÷ all PIs × 100; value 1/2/3 by the rules.
4. **CO–PSO mapping** — the same for the department's PSOs.
5. **Justification** — a paragraph (25+ words) for each cell with a value; "Write a draft" gives a starting text.
6. **Final mapping table** — final CO–PO–PSO table with average row, CO–WK tables, strengths, WK remarks;
   copy any table into Word, or download the report as Word or PDF.

"Save draft" keeps the work; "Save and continue" marks the step submitted and opens the next one.
Only the coordinator (and the department admin) change these parts; division faculty can view them.

Check against the PHP report code (needs PHP): `npm run check:report` — last run: 300 of 300 random course files identical.

### O5 — course documents

Course file → **Syllabus and course plans**:

- **Syllabus** — one for the course, uploaded by the coordinator.
- **Proposed** and **actual course plan** — one of each per division, uploaded by that division's faculty
  (or the coordinator). A division bar at the top switches between divisions; other divisions are view-only.

Only real PDF files are accepted, up to the size set under Institution and rules (default 10 MB).
Uploading again keeps the earlier file as a previous version. Uploading marks the checklist item as submitted.
Files are stored in MongoDB (GridFS bucket `coursefiles`) and are sent only to people who can open the course file.

### O6 — tools and weights, assessments and marks

Course file → **Tools and weights**: the Direct and Indirect groups from the course category. The coordinator can
change weights, add tools (quiz, case study, alumni survey …) and raise how many are required, but not remove the
category's own tools or go below its minimums. "Go back to the category's tools and weights" undoes it.

Course file → **Assessments and marks**:

1. The coordinator adds each assessment under its tool (Internal exam 1, Assignment 1, Assignment 2 …).
2. Open it and upload the LMS mark report (.xlsx or .csv, as the LMS gives it). The app reads the headings
   (`1. (3.00) CO1`), skips title rows, suggests choice groups (Q5 or Q6) from the marks, and shows
   **Check the file before saving**: fix any CO, maximum mark or choice group, untick columns not needed, then save.
   The first file sets up the questions for all divisions.
3. Each division's faculty uploads their own division's file; its columns are matched to the same questions.
   Saving replaces only that division's marks.
4. The page shows the result per question (attempted, achieved, %, level) and the CO value of the assessment,
   per division and for all students. Questions can also be set up by hand, and a blank CSV with the questions and
   class list can be downloaded (for rubric-based tools).
5. **Mark complete**: the coordinator completes the set-up, each division its marks; required tools are checked
   (theory: 2 internal exams, at least 2 assignments).

Uploaded mark files are kept as evidence. Check against the PHP form code (needs PHP): `npm run check:assess`.

### O7 — university result, exit survey, attainment, gap analysis

Course file → **University result and survey** (per division):

- University result: upload the exam-cell sheet (.xlsx/.csv). The app finds the heading row, the student-ID column and
  this course's grade (or mark) column, shows how many match the class list, and lets you change the columns before saving.
  Or type the grades / marks for the class list. Lab courses use the end-semester mark and its maximum.
- Exit survey (and any other rating survey in the tools): upload the responses (e.g. Google Forms export);
  columns with CO1, CO2 … are matched automatically; ratings may be 1–5 or words ("Agree").
  Or enter how many students gave each rating (paper survey).

Course file → **Attainment**: shows what is missing, then **Calculate** saves a run (each run is kept).
Check the tables (CO by tool, CO direct/indirect/final, CO–PO/PSO with target and Met / Not met), then **Mark as final**.
With several divisions, each division calculates and finalises its own attainment first; the coordinator then calculates
the combined result (all students as one class), with a table comparing the divisions. Download the
**Course Attainment Report** as Word or PDF.

Course file → **Gap analysis**: for each PO / PSO below target in the final run, an observation and an action
(5+ words each), plus general remarks. "Save and finish" completes the course file.

Checks against the PHP code (need PHP): `npm run check:all` runs all four comparisons
(engine, mapping report, assessment forms, attainment). Last runs: all identical.

### O8 — progress board, review and department reports

Left menu, "Department" (department admin; HoD, principal and viewers can look):

- **Progress board** — tiles (steps waiting for review, outcomes, PIs, faculty, courses, offerings) and a grid of every
  course file × the 16 steps: ● submitted, ✓ approved, ↩ returned, … in progress, – not needed. Filters: year, semester,
  stream, category, faculty, "waiting for review". Hover a cell for the step, remarks and each division's status.
- **Review** (click a course or cell) — approve a submitted step, or return it with a remark (3+ words) that the faculty
  sees on the course overview; division steps can be approved / returned per division or for all at once;
  "Approve all submitted"; **Lock** (faculty can then view but not change) and Unlock; recent activity of the course file.
- **Attainment reports** — PO/PSO and CO attainment of every course from its final run, department average and average
  target per PO/PSO, courses below target in red, CSV downloads, and the courses still without a final run.

### O9 — OBE linked to the NBA Tracker

- **Course-file tasks.** Settings → a semester → *Generate tasks* now also makes one NBA task for every step of every
  course file of that semester (same academic year and odd/even term, in the programme's department): the coordinator
  gets the shared steps, each division's faculty its own (marks, plans, results, division attainment). Due dates come
  from the semester calendar (start, mid-term, last working day, result date); reminders, escalation and red flags
  work as for every task, and the reminder opens the course-file page. The general templates T03, T04, T18, T19 and T20
  are then left out (the course files do that work). Generating again updates due dates and assignees, never duplicates.
- **Status follows the course file.** When a step is submitted the task is *submitted*; approved → *verified*;
  returned → *rejected* (the faculty sees the remark); in progress → *in progress*.
- **OBE for SAR / QAR** (left menu): the course-level tables of the QAR / SAR for a department and a year (or one
  semester) — 1.3.2 POs and their courses, 1.4.1 COs, 1.4.2 course articulation matrix, 3.7.1 assessment tools,
  3.7.2 CO attainment against the set level, 3.8.1 PO/PSO attainment by course with the direct attainment,
  8.1.1 / 8.1.2 actions. Download as Word, or **save to the evidence vault** as P.5, P.15 or P.12 with their criteria.
  The set attainment level for every CO (default 2) is set there by the department admin.
- **Dashboard** shows the OBE course files of the current year: complete, waiting for review, and your open steps.

### O10 — who does what in a course file (the 10-point review)

| # | Step | Who does it | Who checks it |
|---|------|-------------|---------------|
| 1 | COs, CO–PO, CO–PSO, CO–WK mappings, justifications | Course coordinator | — |
| 2 | Verify mappings, justifications, final mapping | — | HoD, programme coordinator (PC), OBE/IQAC coordinator, dept. admin |
| 3 | Syllabus | Course coordinator | Reviewer |
| 4 | Proposed and actual course plans | Each division's faculty | Reviewer |
| 5 | Tools and weights | Course coordinator | Reviewer |
| 6 | Internal tests, class tests, assignments; marks as CSV | Coordinator sets up; each division's faculty loads its own marks | Reviewer |
| 7 | University result and course exit survey | Each division's faculty | Reviewer |
| 8 | Attainment of the division | Each division's faculty | Reviewer |

- **Monitoring (point 9).** The coordinator, HoD, PC, dept. admin and super admin can open every division's plans,
  assessments and marks, results and surveys, and attainment. They **view** these; only that division's faculty can
  change them. The course *Overview* has a "Divisions at a glance" table. Reviewers also see a **Review** box at the
  top of each page to approve or return that step without going to the review screen.
- **Common paper or questions per division.** When adding an assessment, the coordinator chooses:
  - *Common paper* (default for internal exams): the coordinator sets the questions once; every division uploads its
    marks against them.
  - *Each division sets its own questions* (default for assignments and class tests): the coordinator fixes the COs
    and (optionally) the weight; each division's faculty enters or uploads its own questions, and only those COs are
    allowed.
  - For attainment, **all divisions are one class**. A student is counted only on the questions of their own
    division; a question their division did not have is "not attempted", not zero.
- **Weight of one assessment.** Leave it blank to share the tool's weight equally (as before), or type a weight.
- **Lock after submission (point 10).** Once the course details and COs, CO–WK, CO–PO, CO–PSO or justifications are
  submitted, that page is locked, also for the coordinator and for a single faculty member who teaches the course
  alone. To correct it, press **Request a correction** on the page and write what to change. The HoD, PC, OBE
  coordinator and dept. admin get a notification; on the review screen they **Unlock for correction** (the step goes
  back as *Returned*) or **Decline** with a note. The progress board shows a "Correction requests waiting" tile.
- Faculty of other divisions never edit the coordinator's parts (course details, COs, mappings, justifications,
  tools, common questions).

### Menu (sections and pages)

The left menu is grouped into sections; click a section to open or close it. The section of the page you are on
stays open, and the bar at the top of every page shows where you are (Section › Page).

| Section | Pages |
|---|---|
| Home | Dashboard, My tasks |
| Teaching (OBE) | My courses (and every course file) |
| NBA accreditation | NBA criteria, Evidence vault, OBE tables for SAR / QAR |
| Monitoring and review | Progress board (and course review), Attainment reports |
| Department set-up | My department, Faculty, Streams, Courses, Course offerings |
| Institution set-up | Institution and rules, Departments, POs and WKs, Course categories, Years and schemes |
| Administration | Tracker settings, Users and roles |
| My account | Change password |

- Everyone sees only the pages their role allows; a section with no allowed page is hidden.
- **Find a page:** type in the box at the top of the menu (or press `/`), then Enter to open the first match.
- The button next to the title shrinks the menu to icons. Inside a course file the menu starts as icons, because the
  course file has its own step list.
- On a phone the menu opens from the **Menu** button.
- **Adding pages later:** add one line to `client/src/components/menu.js` (section, label, path, roles). The menu,
  the search and the "you are here" bar all read that one list.

### N1 — NBA criterion workspaces (foundation)

**CAY.** The box **CAY** at the top right of every page chooses the year the NBA pages work on. Any year can be the
CAY: CAYm1, CAYm2 and CAYm3 are the 1, 2 and 3 years before it (CAY 2026-27 → CAYm1 2025-26, CAYm2 2024-25).
A link from a notification sets the CAY itself.

**Criterion workspaces** (menu: NBA accreditation → Criterion workspaces, `/nba`). One workspace for each
sub-criterion, for the selected department and CAY:

| Part of the page | What it holds |
|---|---|
| Owner | the person who fills it; the HoD / PC / OBE coordinator / dept. admin gives sub-criteria to people (one by one, or tick several and *Assign*) |
| What NBA looks at | the rubric parts, marks, scoring type and evidence file numbers from the master sheet |
| Data | the data form, when the sub-criterion has one (see below) |
| From the OBE course files | 1.3.2, 1.4.1, 1.4.2, 3.7.1, 3.7.2, 3.8.1, 8.1.1 and 8.1.2 show their OBE tables for the CAY |
| Expected marks | for each rubric part: worked out by the form, or the owner's self-assessed marks with a reason |
| Answer for the SAR / QAR | the written answer (at least 25 words to submit) |
| Evidence | files of the evidence vault tagged with the code or its file number; tick the ones that support the answer; *Upload evidence* opens the vault with the code filled in |

Status: *Not started → In progress → Submitted* (locked) *→ Verified*, or *Returned* with a remark (open again).
The overview page adds up the expected marks of all sub-criteria: the first version of the score predictor.

**Data forms** are added criterion by criterion from the department's requirements, in
`server/src/services/nba/specs.js` (the format is described at the top of that file). Numbers are stored for each
actual academic year, so a number entered once moves from CAY to CAYm1 to CAYm2 as the CAY changes. Until a
sub-criterion has a form, its workspace takes self-assessed marks.

**QAR task.** Template T23 is now "Prepare and approve the semester QAR", due 7 days after the semester's last
working day. On an existing database, the super admin presses **Reload from master sheet** on the NBA structure
page (or runs `npm run seed`), then generates the semester's tasks again.

### N2 — Semester QAR

Menu: **NBA accreditation → Semester QAR** (`/qar`). Choose the semester (odd / even); the year is the CAY at the
top right.

- **The file** is the department's own blank QAR (`data/QAR_Template.docx`), filled in — its layout is not changed:
  - the cover table (programme, degree, semester / AY, reporting period, prepared by, submission date);
  - the *Document/Link/Location* column of each evaluation table: the evidence ticked in that sub-criterion's
    workspace, and a link to the workspace;
  - from the OBE course files: 1.3.2 (POs / PSOs and their courses), 1.5 (programme articulation matrix),
    3.8.1 (course-wise and direct PO / PSO attainment), and the OBE tables of 1.4.1, 1.4.2, 3.7.1, 3.7.2, 8.1.1 and
    8.1.2 under their sections;
  - each workspace's written answer under its section ("Department's response – 2.1"); sub-criteria the blank QAR
    has no section for go to "Other sub-criteria" at the end.
  The C4–C9 number tables are filled as their data forms are added (N3 onward).
- **Download draft (Word)** at any time. **Sign off and freeze** (HoD or department admin) keeps that file as a
  version, files it in the evidence vault as **P.28**, and marks the semester's QAR task (T23) done.
  **Open again for changes** (with a reason) allows edits; signing off again makes the next version.
- The QAR task (T23) is due 7 days after the semester's last working day and opens this page.
- If the blank QAR is replaced by a different layout, tables that no longer match are left unfilled and the map in
  `server/src/services/qar/map.js` must be updated.
- New package: `jszip` (installed by `1-SETUP.bat` / `npm install`).

### N3 — Criterion 4: Students' Performance (data forms)

Every sub-criterion of C4 now has a data form in its workspace, built from the NBA Tier-I manual (2026) tables and
the department's QAR tables. The formula marks go into the expected score and the QAR.

| Code | Form (years) | How the marks are worked out |
|---|---|---|
| 4.1 | Table 4A: N, N1, N2, N3, N4 for CAY … CAYm3 | ER = (N1 + N4) ÷ N for CAY, CAYm1, CAYm2; average ER as %: ≥ 90 → 20, ≥ 80 → 17, ≥ 70 → 14, ≥ 60 → 11, ≥ 50 → 8, ≥ 40 → 5, else 0 |
| 4.2 | LYG, LYGm1, LYGm2 (batches admitted CAYm4, CAYm5, CAYm6): N, N1–N4, N52–N54, N61–N63, B | A = N1 + N2 + N3 + N4 + N5 − N6, at least N + N2; SR = B ÷ A × 100; points = 1.5 × average SR ÷ 10 |
| 4.3–4.5 | X, Y, Z for CAY … CAYm3 | API = X × (Y ÷ Z); marks = average API of CAYm1, CAYm2, CAYm3 (max 10) |
| 4.6 | LYG … LYGm2: N, N2, FS, X, Y, Z; and GATE / GRE / UGC-NET metrics (QAR) | P = (X + Y + Z) ÷ FS × 100, FS at least N + N2; points = 0.3 × average P |
| 4.7.1–4.7.4 | Lists for each year: societies and events, participations, department publications, student papers | counts shown for each part; marks self-assessed (the manual gives no slabs) |

- The admission numbers of a batch (store "4A") are entered once and shared by 4.1, 4.2 and 4.6.
- Marks appear only when all the years a formula needs are entered; until then the workspace says which years are
  missing.
- The QAR now fills Table 4A, 4.1, 4.2, 4.3–4.5 (CAY), 4.6, the entrance-examination metrics, and the 4.7 lists.

### N4 — Criterion 5: Faculty Information, and the faculty semester report

**Faculty semester report (all faculty).** Menu → Home → *My semester report*.

- Each semester every faculty member adds the semester's activities, each with its document (PDF, image or Word):
  membership (6.1.1), resource person (6.1.2.1), FDP / STTP attended (6.1.2.2), MOOC / e-content developed (6.1.3),
  MOOC certificate (6.1.4), student innovation support (6.1.6), faculty internship (6.1.7), publication (6.2.1),
  Ph.D. guidance (6.2.2), patent / product (6.2.3), sponsored project (6.2.4), consultancy (6.2.5), seed money (6.2.6),
  higher qualification (5.2) and "other".
- Each activity goes to its sub-criterion workspace (card "From the faculty semester reports") and the document goes to
  the evidence vault with the right file number (P.21–P.24), waiting for verification.
- If there is nothing to report, the faculty member ticks a confirmation and presses *Confirm: nothing to report*.
- The coordinator / HoD opens Menu → Monitoring and review → *Faculty semester reports*: who has reported, what, and
  the documents; *Verify* (also verifies the documents) or *Return for correction* with a remark; *Remind faculty who
  have not reported*.
- **Time-based reminders.** Task T32 is created for every faculty member when the semester's tasks are generated (due
  last working day + 3 days). Faculty are told when the report opens, then reminded 30, 14, 7 and 2 days before and on
  the due day; the coordinators get one summary on the due day, and the HoD one summary 3 days after (who is still
  pending). Submitting or confirming "nothing" closes the task automatically.
- *My NBA profile* (on the same page): designation and date, joining date, highest degree, university,
  specialisation, PAN, APAAR ID, regular / contractual. This fills SAR Table 5A in the QAR and the faculty counts.

**Criterion 5 data forms.**

| Code | Form (years) | How the marks are worked out |
|---|---|---|
| 5.1 | CAY … CAYm2: students in UG (B, C, D) + other UG + PG; DF, AF, PoP, FF | S = students; F = DF + AF + PoP − FF (FF = first-year-only faculty); SFR = S ÷ F; average SFR: below 15 → 30, below 17 → 27, below 19 → 24, below 21 → 21, below 23 → 18, up to 25 → 15, above 25 → 0 |
| 5.2 | CAY … CAYm2: X (Ph.D.), Y (M.Tech) | RF = S ÷ 20; FQI = 2.5 × (10X + 4Y) ÷ RF; marks = average FQI (max 25) |
| 5.3 | CAY … CAYm2: AF1 (Prof.), AF2 (Assoc.), AF3 (Asst.) | RF1 = RF ÷ 9, RF2 = 2RF ÷ 9, RF3 = 6RF ÷ 9; cadre marks on 3-year averages (0 if no Prof. and no Assoc.) |
| 5.4 | List: visiting / adjunct faculty with hours, per year | A: 1 mark if any in CAYm1–m3; B: 3 marks for each year with ≥ 50 hours |
| 5.5 | CAY … CAYm2: AF and A … E (by years of service) | FR = (B + 2C + 3D + 4E) ÷ RF × 2.5, max 10; average |

- *Fill CAY from faculty profiles* in a C5 workspace counts DF, X, Y, AF1–AF3, A–E … from the NBA profiles (as on
  31 May of the CAY). Check, then Save.
- RF is taken as a whole number (S ÷ 20 rounded down), as in the manual's example.

**After copying N4:** no new packages. NBA structure → *Reload from master sheet* (adds T32), then generate the
semester's tasks again (Tracker settings → the semester → Generate tasks) so the faculty get their T32 task and the first notice.

### N5 — Criterion 6: Faculty Contributions (data forms, fed by the semester reports)

Every sub-criterion of C6 has a data form. Most are lists kept per academic year (CAY … CAYm3). The marks use the
manual's assessment years **CAYm1, CAYm2, CAYm3**; the QAR tables 55–69 show CAY, CAYm1 and CAYm2, as in the
department's QAR template.

| Code | Form | How the marks are worked out |
|---|---|---|
| 6.1.1 | Memberships list | no formula — self-assessed (out of 5) |
| 6.1.2.1 | Resource persons list | average no. of different faculty a year: more than 3 → 5, more than 2 → 2, else 0 |
| 6.1.2.2 | FDP / STTP participation list (days, own institute?) + students DS (shared with 5.1) | points: 2–5 days → 3, more than 5 → 5 (max. 5 per faculty a year; own institute's programmes don't count); RDF = DS ÷ 20; AP = Sum ÷ (0.5 × RDF), max. 5; average of 3 years |
| 6.1.3 | MOOCs / e-content developed | self-assessed: A (SWAYAM MOOC, 4), B (e-content, 3) |
| 6.1.4 | MOOC certificates + DF (shared with 5.1) | % of faculty, averaged: more than 30% → 6–8; 20–30% → 3–5; below 20% → 0–2 (*range*: you give marks inside it) |
| 6.1.5 | FDPs organised by the department | only 5 days or more; 2 each, max. 4 a year, max. 10 |
| 6.1.6 | Student innovation support + DF | % of faculty: more than 30% → 7–10; 20–30% → 4–6; below 20% → 0–3 (range) |
| 6.1.7 | Industry internship / training / collaboration + DF | same bands as 6.1.6 (range) |
| 6.2.1 | Publications list | counts of journal / conference / book; A and B self-assessed |
| 6.2.2 | Ph.D. enrolled / graduated (numbers) | self-assessed |
| 6.2.3 | Patents, working models, prototypes | counts; A, B, C self-assessed |
| 6.2.4, 6.2.5 | Sponsored projects / consultancy (amount in lakhs) | total of 3 years: more than 20 L → 15, 16 → 12, 12 → 9, 8 → 6, 4 → 3, 1 → 1, else 0 |
| 6.2.6 | Seed money (received, utilised) | A: more than 6 L → 3, 4 → 2, 2 → 1, else 0; B (utilisation) self-assessed |

- **Range parts** (6.1.4, 6.1.6, 6.1.7): the data decides the band; the owner gives marks inside it, and submitting
  outside the band is stopped.
- **From the faculty semester reports:** the workspace shows how many *verified* activities are not in the list yet,
  and the button *Add the … reported activities to the list* brings them in (once each; marked **R**; amounts in
  rupees become lakhs; the year comes from the activity's date). Older years are typed in by hand.
- The semester report form asks two new things: for FDPs, "Organised by our own institute?"; for MOOCs developed,
  "SWAYAM / NPTEL MOOC or other e-content"; also place / link for innovation events and amount utilised for seed money.

**After copying N5:** no new packages and nothing to reload.

### N6 — Criteria 2 and 3 (registers) and the criteria accordion

**Criterion workspaces page:** each criterion (C1 … C9) is now a closed panel; click it to open (one at a time).
Its heading still shows the verified count, *returned* / *to verify* / *mine* chips and the expected marks.
*Open all* / *Close all*; when a filter or search is used, every matching criterion opens.

**C2 and C3 data forms.** The manual gives no formula for these sub-criteria — evaluators judge each part from the
documents. So each form is a **register** of what they ask to see, kept per year (CAY, CAYm1, CAYm2), with counts and
the POs / PSOs and SDGs named in the rows listed automatically. Marks stay self-assessed. In the QAR, each register
(CAY rows) is placed under its evaluation table.

| Code | Registers |
|---|---|
| 2.1 | A calendar adherence (days and hours planned vs held, %); B pedagogical initiatives; C slow / advanced learner support; E experiments planned vs conducted, open-ended |
| 2.2 | Capstone projects: type, guide, POs / PSOs, SDGs, factors, guide meetings, outcome (counts by type, prototypes, average meetings) |
| 2.3 | Internships: company, area, dates, days (count of ≥ 14 days), POs, feedback (average) |
| 2.4 | Seminars; mini / micro projects (with POs) |
| 2.5 | Case studies and real-life examples (courses covered, POs) |
| 2.6 | Student MOOC certificates (% of students DS, shared with 5.1); self-learning facilities |
| 2.7 | Complex engineering problems with WP features and SDGs |
| 2.8 | Industry partial delivery (hours), industry courses / training (students), industry labs, impact and actions |
| 3.1 | Internal papers: courses, scrutinised, CO-mapped, all COs covered, feedback given (%) |
| 3.2 | SEE papers: scrutinised / moderated, CO-mapped, revaluation applied vs changed (%) |
| 3.3 – 3.5 | Lab evaluation and rubrics; internship relevance and rubrics; project rubrics (criterion, levels, weight, COs, POs) |
| 3.6 | Student work on SDGs |

- **Paste rows from Excel:** every list has this button — copy rows from Excel / Google Sheets (columns in the
  table's order) and paste; dates can be dd/mm/yyyy.
- 3.7.1, 3.7.2 and 3.8.1 continue to come from the OBE course files.

**After copying N6:** no new packages and nothing to reload.

### N7 — Criterion 9: Student Support System and Governance

| Code | Form | Marks |
|---|---|---|
| 9.1 | S4 (intake of all UG programmes), NS1 (BS / HSS / management faculty), NS2 (engineering-science faculty) — **institute** | RF4 = S4 ÷ 20; % = (NS1 × 0.8 + NS2 × 0.2) ÷ RF4 × 100; average of CAY, CAYm1, CAYm2: more than 90 → 5, 80–90 → 4, 70–80 → 3, 60–70 → 2, 50–60 → 1, else 0 |
| 9.2 | Mentoring system (types, mentors, students, frequency, senior–junior) + activities and impact | self-assessed; students per mentor shown |
| 9.3.1 / 9.3.2 | Feedback on teaching (process, rounds, participation %, analysis) + corrective measures; feedback on facilities | self-assessed |
| 9.4 | T&P cell (facilities, staff), training calendar, higher-studies support | self-assessed |
| 9.5 | E-cell (**institute**), awareness / incubation programmes, student entrepreneurs | self-assessed |
| 9.6.1 – 9.6.3 | Strategic plan / IDP and goals, governing bodies (meetings, external members, ATR), service rules and policies, website disclosures — **institute** | self-assessed |
| 9.7 | Income, students, budget vs actual by item, per financial year CFY … CFYm3 — **institute** | utilisation %, expenditure per student |
| 9.8 | Programme budget: demanded, allocated, students, budget vs actual by item | % spent, expenditure per student |
| 9.9 – 9.14 | Learning resources; e-governance, SDG initiatives, NEP initiatives, appraisal system (**institute**); outreach | self-assessed |

- **Institute-level data** (marked *all departments*) is kept once: every department sees and edits the same numbers.
- Budgets use financial years: CFY has the same label as the CAY (e.g. FY 2026-27 = April 2026 – March 2027).
- QAR: mentoring (82), teaching feedback (83), programme budget (84, 85) and outreach (86) are filled in the template;
  the other C9 tables are placed with the answers under "Other sub-criteria", which now comes **before** the
  Declaration (so the signature stays last).

**After copying N7:** no new packages and nothing to reload.

### N8 — Criterion 1 (rest), Criterion 7 and Criterion 8 (8.2–8.4)

**C1 takes the vision, mission, PEOs, PSOs and courses from the OBE module** (Department set-up → My department,
Courses; Institution set-up for the institute's vision and mission) — nothing is typed twice.

| Code | Form | What is worked out / filled |
|---|---|---|
| 1.1.1 | Approval records | institute and department vision / mission table in the QAR; warns if missing |
| 1.1.2, 1.3.1 | (none — from the OBE module) | checks 3–5 PEOs and up to 3 PSOs; lists them in the QAR |
| 1.1.3, 1.1.4 | Steps with stakeholders; places and activities of dissemination | stakeholder groups involved |
| 1.1.5 | PEO × mission point, level 1/2/3, justification | QAR table 5 (the matrix); cells without justification |
| 1.2.1, 1.2.4 | Curriculum review meetings; NEP 2020 actions | counts |
| 1.2.2 | Weeks in a semester, scheme | QAR table 8 from the courses' L-T-P-C: hours = per week × weeks; total = credits × 30; self-learning = the rest |
| 1.2.3 | Credits and hours of each curriculum component | % of the total credits; QAR table 9 |
| 7.1 – 7.5 | Labs and technical staff; additional facilities; maintenance schedule and breakdowns (days to fix); safety measures; project / research labs and CoE | QAR tables 70, 71, 74, 75 |
| 8.2 | Academic audits: recommendation, plan, action, status | actions done |
| 8.3 | (reads 5.1 / 5.2 and 6.2.1) | A: Ph.D. faculty ÷ required faculty (RF = S ÷ 20), average of CAYm1–CAYm3: more than 60% → 6, 40% → 4, 20% → 2; journal / conference papers and their change from CAYm3; QAR table 80 |
| 8.4 | (reads 4.3 – 4.5) | first-, second- and third-year API and their change from CAYm3; QAR table 81 |

- **Copy from the previous year:** an empty list offers "Copy the N rows of <previous year>" (labs, facilities and
  safety measures change little each year).
- No formula in the manual for C1, C7, 8.2, 8.3 B–C and 8.4: those marks stay self-assessed.

**After copying N8:** no new packages and nothing to reload. Fill vision, mission, PEOs, PSOs and the courses'
L-T-P-C in the OBE module first.

### N9 — SAR builder, visit readiness and go-live check

- **Visit readiness and SAR** (Menu → NBA accreditation): every sub-criterion gets six checks — owner given, data
  entered (the form or the OBE course files), expected marks for every part, answer written (25+ words), evidence
  attached, verified. Readiness % per criterion and overall, the expected score, and what is still to do (each ✗ says
  what to do). Criteria as panels; "Show only what still needs work".
- **Download the SAR (Word)**: a draft Self-Assessment Report built from all the workspaces — cover, summary of
  marks by criterion, Part A (institute, department, programme, vision, mission, PEOs, PSOs, faculty), and Part B:
  for every sub-criterion its data tables (all years), the numbers worked out and how, the OBE tables, the
  self-assessment of each rubric part with the reason, the answer and the evidence list; declaration at the end.
  Styles come from the department's QAR template; header with the college name, page numbers in the footer.
- **Go-live check** (Menu → Administration; super admin, principal, HoD, department admin): settings, NBA structure,
  institution, departments, academic year, people, workspaces, data safety — ✓ / ✗ with what to do. See `GO_LIVE.md`.

**After copying N9:** no new packages and nothing to reload.

### Free online test deployment
See `DEPLOY_FREE.md` (GitHub + Render + MongoDB Atlas, with `render.yaml`).

### One computer as the server
See `SERVER_PC_SETUP.md` (fresh start, firewall with `windows\4-ALLOW-NETWORK-ACCESS.bat`, auto start, backups).

### Catch-up semesters (entering past semesters)
For a semester that has already ended, Tracker settings → **Create catch-up tasks**: either a catch-up date (every
task is due then and reminders count down to it) or *quietly* (no reminders, no escalation, not counted as overdue).
Each task keeps its real due date (`originalDue`) and shows a *catch-up* label. Data of any year is entered with the
CAY selector set to that year (numbers are kept per actual year, so nothing shifts). Faculty profile counts for a
past year use the joining date, the leaving date, the Ph.D. award date and the date of the present designation.

### E-mail reminders
See `EMAIL_SETUP.md`: Brevo e-mail API (`BREVO_API_KEY`, works on Render's free plan) or SMTP (Gmail / Google
Workspace app password). Go-live check → **Send me a test e-mail** and **Run the reminders now**.

## R1 — General and course settings (rework, Dec 2026)

What changed, in short:

- **Course types** (Department set-up → Course types): one list for all departments — BSC, ESC, HMC, PCC, PCC-PBL, PCL,
  PEC, OEC, PRJ, SEM, INT, MNC are added on first start. Add more like streams. Each type says which curriculum
  component of SAR Table 1.2.3 it is counted in.
- **Courses** now keep: course type, L, T, P, R (hours a week), credits, contact hours a week (empty = L+T+P+R),
  CIA marks and ESE marks. Old courses with "3-1-0-4" are converted on first start (R = 0, credits = 4).
  CSV import: `code, name, category_code, semester, type_code, L, T, P, R, credits, hours_per_week, cia, ese, scheme, stream_code`
  (the old 7-column file still works).
- **Frozen COs**: when the COs of a course file are approved, they are frozen for that course code from that year on.
  Later years' course files take them automatically and cannot change them. The PC / HoD opens a new version (with a
  reason) from the course file's Details page; approving the new COs freezes the new version. Earlier years keep theirs.
- **Year statements** (NBA accreditation → Year statements): institute and department vision and mission, PEOs and PSOs
  for each academic year. Copied from the year before; the department admin / HoD / IQAC checks and verifies them.
  Verifying saves the PSOs / PEOs as the version in force from that year (CO–PSO mappings carry on), and updates the
  OBE set-up's vision and mission when it is the latest year. The QAR cannot be signed off before the year's statements
  are verified.
- **SAR 1.2.2** uses L, T, P (+R) and credits; **SAR 1.2.3** has a "Fill the table" button that adds up credits and
  contact hours by course type.
- New role **IQAC coordinator** (`iqac`): sees all departments, edits year statements.

Database: new collections `coursetypes`, `coursecoversions`, `yearstatements`; new fields on `courses`;
`departmentoutcomes.fromYear`. All are added automatically when the server starts (services/migrate.js) — nothing to run by hand.

### R1.1 — work computers, GitHub and database updates
- `WORK_COMPUTERS_AND_GITHUB.md`: clone on any computer, test on a working copy of the live data (`npm run db:copy-live`,
  `windows/COPY-LIVE-DATA.bat`), work in a `dev` branch, merge to `main` → Render deploys and updates the live database.
- `windows/BACKUP-LIVE-DATA.bat`: backup of the live database (`LIVE_MONGO_URI`).
- `windows/5-UPDATE-APP.bat` (`linux-mac/update.sh`): backup → git pull → npm install → `npm run db:update` → build.
- `npm run db:status` / `npm run db:update` (in `server`): numbered database update steps (`services/migrate.js`,
  version kept in the `appmeta` collection); they also run when the server starts. `/api/health` shows the code and database versions.
- Restore puts a backup into this computer's database even when the backup came from a database with another name (e.g. Atlas).

## R2 — QAR roles and deadlines (Dec 2026)
- **NBA accreditation → Criterion teams and deadlines** (`/nba/teams`), per department and CAY:
  - super admin / IQAC / department admin / HoD / PC choose a **criterion coordinator** and **members** for C1 … C9
    ("Copy teams from last year" copies them without deadlines);
  - the PC / OBE coordinator (also HoD, department admin, IQAC) sets each **criterion deadline**;
  - the criterion coordinator gives each sub-criterion to a member and sets its **deadline** (on or before the criterion's;
    a sub-criterion without its own deadline uses the criterion's).
- The criterion coordinator can open and fill every sub-criterion of the criterion; a member sees only the sub-criteria
  given to them (Criterion workspaces shows a note). HoD / PC / department admin / OBE coordinator and the view-all roles see all.
- Deadline reminders (nightly job): 7 and 2 days before, on the day, the day after and every 7 days when late — to the owner
  (or the coordinator when nobody owns it); a list of overdue sub-criteria to the coordinator, and after 7 days to the HoD and PC.
- Database step 2: collection `criterionteams`; `nbaworkspaces.deadline`, `deadlineBy`, `sentKeys`.

## R3 — QAR documents and records (Dec 2026)
- Each sub-criterion workspace has **Documents and records** (the NBA Document Tracker design): for every evaluation
  criterion, its item and related P / I file(s), the records to keep (234 records in 78 QAR sections, `data/nba_records.json`).
  Per record: **Upload** (goes to the evidence vault with the P file), **Template** (23 ready Word templates for 1.1.x in
  `data/record-templates`, a generated Word template for the others), **Link / location**, and **Status** —
  Available, or Not available with the reason. Every record needs a status before the sub-criterion can be submitted.
- QAR sections numbered differently from the NBA master sheet are shown in the nearest workspace
  (QAR 3.8 → 3.8.1, 4.0 → 4.1, 4.7.5 → 4.6, 5.0 → 5.1, 7.6 → 7.1, 9.1 → 9.2, 9.2 → 9.3.1, 9.3 → 9.8).
- **NBA accreditation → Document status** (`/nba/records`): totals, per criterion / sub-criterion, the list with filters, CSV export.
  HoD / PC / OBE coordinator / IQAC / principal see all; criterion coordinators their criteria; members their sub-criteria.
- **Record settings** (`/nba/records/settings`, PC / OBE coordinator, HoD, dept admin, IQAC): turn Upload / Template /
  Link on or off for every record or one record; upload the department's own Word template for a record, or go back to the built-in one.
- The QAR and SAR "Document / Link / Location" lists now include the records (available ones with file names and
  location; not available ones with the reason). Readiness: the evidence check needs every record's status set.
- The data-entry tables of the design are the existing data forms of each workspace (kept as they were).
- Database step 3: collections `nbarecords`, `nbarecordsettings`.

## R4 — QAR evaluation (Dec 2026)
- **NBA accreditation → QAR evaluation** (`/qar`) is now the IQAC auditor evaluation sheet (UG Engineering Tier-I,
  `data/qar_evaluation.json`): Front Page (audit details, marks summary with grades, audit status) and Criterion 1–9 tabs.
  - Tick each record that is available; an unticked record needs a reason. Document-based parts: marks = part maximum ×
    records ticked ÷ records, rounded to 0.5. Formula / band parts: the evaluator types the marks. Any calculated mark can be
    typed over ("use calculated" brings it back). Grade per criterion from % (Y ≥ 75, C 60–75, W 40–60, D < 40) or an override.
  - "Observations of Evaluators" fill themselves from the records not available and their reasons; the evaluator adds remarks.
  - Two evaluations per department, CAY and semester: **by the department** (HoD / PC / OBE coordinator / dept admin, IQAC)
    and **external auditor** (new role `auditor`, IQAC). Same sheet, same calculation (`shared/qarEval.js`, used by the
    server and the web page). Saved automatically; Finalise locks it (needs all marks, all reasons, audit date, auditor 1); Reopen.
  - "Fill from Document status": ticks and reasons proposed from the department's records (R3); files and links are not shown.
  - Downloads: **PDF** (made in the browser with jsPDF + AutoTable from `client/public/vendor`) and **Word** (`/api/qar-eval/word`).
- The earlier QAR page (cover details, filled Word QAR, HoD sign-off) moved to **QAR document (Word)** (`/qar/report`).
- Database step 4: collection `qarevaluations`.

## R5 — Action Taken Report (Dec 2026)
- **NBA accreditation → Action taken report** (`/qar/atr`), in the college ACTION TAKEN REPORT format: one per finalised
  QAR evaluation (external or department). Rows = sub-criteria with auditor remarks (records not available with reasons,
  and the auditor's remarks), taken from the evaluation when it is finalised (the criterion coordinators are told).
- Each criterion's rows go: **criterion coordinator** (action taken, deadline, responsible person) → **PC** verifies →
  **HoD** verifies → **IQAC** (remarks by IQAC) → **Principal** (principal response) → closed. Any verifier can return
  them to the coordinator with a note; the next person is told at each step. "Forward all waiting for me" for verifiers.
- The coordinator ticks "Action completed" when an action is done (any step). Nightly reminders for open actions:
  7 and 2 days before the deadline, on the day, the day after and weekly when late — to the responsible person and
  the coordinator; after 7 days late also to the HoD and PC.
- If the evaluation is reopened, changed and finalised again, new / changed remarks are taken in and that criterion goes
  back to its coordinator (actions already written are kept).
- Downloads: **Word** (`/api/atr/word`, with the sign-off names and dates from the flow) and **PDF** (browser).
- Database step 5: collection `actionreports`.

## R6 — views, audit schedule and permissions (Dec 2026)
- **Audit schedule** (`/qar/schedule`): for each department, CAY and semester, an external audit and/or a department
  (internal) audit with its date, auditors, ATR due date. IQAC / principal schedule audits and assign auditors for any
  department; the HoD / PC / department admin set the date of their department's audits and schedule the internal audit.
  Auditors and the HoD / PC are told when it is scheduled or changed, the day before, and on the day.
- **Auditor access**: an assigned auditor can open the evaluation only from the schedule (My audits), can fill it **only on
  the audit date**, and clicks **Complete audit** (confirmation) — the evaluation is finalised, the schedule is completed,
  the action taken report opens, and the auditor's access ends. The "auditor" role alone gives no access.
- **My audits** (`/my-audits`): an auditor's audits — today's opens the evaluation; completed ones stay as history with the result.
- **Criteria marks of departments** (`/qar/overview`): marks and grade of every criterion per department and semester
  (external or department evaluation), with the ATR progress. IQAC / principal / viewer: all departments; HoD / PC /
  OBE coordinator / department admin: own department. View only.
- **Action control matrix** (`/permissions`, super admin edits; IQAC / principal see it): roles × sections × actions for
  year statements, criterion teams, deadlines, record settings, department / external evaluation, ATR steps (PC, HoD,
  IQAC, principal), audit schedule, and the marks overview. Defaults = the earlier rules. Department roles act only in their
  own department. Stored in `appsettings` (key "permissions"), applied at once.
- Database step 6: collections `auditschedules`, `appsettings`.

## R7 — corrections (Dec 2026)
- **Criterion workspaces** now has one tab per criterion (as the QAR evaluation page) instead of the accordion.
- "Expected score" is replaced by **Completion %**: every record marked Available or Not available counts; a
  sub-criterion without records counts when it is submitted. Expected marks columns are gone (marks are given in the QAR evaluation).
- **"What NBA looks at", "Data" and "Expected marks"** are hidden in every workspace by default. The department admin / PC
  shows them with the tick boxes on the Criterion workspaces page (action control matrix: "Criterion workspace sections").
  When hidden, submitting a workspace does not ask for expected marks or data.
- **The QAR evaluation reflects the workspaces**: each record shows the department's status ("Dept: available / not
  available — remark / not marked") and the workspace status and owner of each sub-criterion. Every record the evaluator
  has not decided takes the department's status (available → ticked; not available → the faculty's remark becomes the
  reason, so it appears in the Observations). The evaluator's own ticks and reasons are kept; unticking is saved as a decision.
  On finalising, the undecided records are fixed with the department's status.
- No database change (settings use the `appsettings` collection, key `ws-view:<department>`).

## R8 — My tasks for everyone (Dec 2026)
- **My tasks** (`/tasks`) is one list of all work given to a person, read live from the app:
  - NBA sub-criteria the person owns (from *QAR roles & deadlines*), due on the sub-criterion's deadline (or the criterion's);
  - criteria the person coordinates, with progress ("3 of 5 sub-criteria submitted");
  - course-file steps of the person's courses — made **as soon as the course and its divisions / faculty are saved**
    (when the semester's tasks were generated); a change of faculty hands the open tasks to the new person;
  - semester-calendar tasks, Action Taken Report actions, and tasks given by hand.
- Tabs: **My tasks** (everyone) · **My criteria** (criterion coordinators: all the work of their criteria) ·
  **Department** (PC / HoD / dept admin: all workspace work of the department) · **Given by me** (task givers).
- **Give a task**: HoD, PC and OBE coordinator (matrix section *Tasks made by hand*) give an NBA or OBE task with a
  due date to one or more faculty; the faculty marks it done, the giver verifies or returns it. Reminders as for all tasks.
- **Answer for the SAR / QAR** in each workspace is now hidden for faculty. Who sees and writes it is set in the access
  control matrix (section *Answer for the SAR / QAR*; default: HoD, PC, dept admin, OBE coordinator, IQAC, principal).
  When it is hidden, a workspace can be submitted without the answer.
- API: `GET /api/tasks/board?cay=&department=`, `POST /api/tasks/manual`. No database step is needed (new task fields
  have defaults).

## R8.1 — colour themes (Dec 2026)
- Five colour themes: **Indigo & Gold** (default), Teal & Coral, Maroon & Gold, Forest & Sand, Classic Navy (the old look).
- Each user picks one with the round colour buttons in the menu, above *Sign out*. The choice is kept in that browser.
- Files: `client/src/themes.css` (colours as CSS variables, one block per theme), `client/src/theme.js` (list + picker).
  To change the default, edit `'indigo'` in `theme.js`. No server or database change.
