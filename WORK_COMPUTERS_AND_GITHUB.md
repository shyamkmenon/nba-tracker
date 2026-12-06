# Working from any computer with GitHub

The plan:

- **GitHub** keeps the code. Every computer gets the code from it with `git clone`, and sends changes back with `git push`.
- **Render + MongoDB Atlas** is the **live** app that faculty use. When the `main` branch on GitHub changes, Render
  rebuilds the app by itself.
- **Work computers** are any computers you use (home, college, laptop). You change and test the code there.

```
 work computer  ──git push──►  GitHub (dev → main)  ──auto deploy──►  Render  ──►  live database (Atlas)
      │                                                                              │
      └──────────── working database (a COPY of the live data, for testing) ◄────────┘  npm run db:copy-live
```

## The two databases

| Database | Used by | Example link (in `server\.env`) |
|---|---|---|
| **Live**: the real data | Render (its `MONGO_URI` setting) | `mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/nba_tracker?...` |
| **Working**: a copy for testing | The work computers (`MONGO_URI`) | the same link, ending in **`/nba_tracker_dev`** |

The working database sits in the same Atlas cluster under another name, so every work computer, wherever it is, uses
the same test data without installing MongoDB. (If you prefer, a work computer can use its own local MongoDB instead:
`mongodb://127.0.0.1:27017/nba_tracker`.)

Testing never touches the real data. The free Atlas cluster holds 512 MB in total, so keep an eye on the size; the copy
command prints it.

### Two kinds of "database change". Understand this before starting.

1. **Changes to the database's structure**: a new table, a new field, or old values that need converting (as in R1:
   course types, L-T-P-R, frozen COs). These are written **in the code**, as a numbered step in
   `server/src/services/migrate.js`. They travel through GitHub with the code. When Render starts the new version, the
   step runs on the live database by itself.
2. **Data you type into the app**: users, course types you add, statements, marks and so on. This data stays in the database
   where you typed it. Anything typed into the **working** database is test data and does **not** go to the live app.
   Enter real data in the live app.

---

## Part A — Set up a work computer (once per computer)

1. Install **Node.js 22 LTS** (https://nodejs.org) and **Git** (https://git-scm.com/download/win). The first time, tell Git
   who you are:
   ```
   git config --global user.name "Anil Antony"
   git config --global user.email "anilantony@sahrdaya.ac.in"
   ```
2. Get the code into any folder:
   ```
   cd /d D:\
   git clone https://github.com/YOUR-USER/YOUR-REPO.git nba-tracker
   cd nba-tracker
   git checkout dev
   ```
   (If `dev` does not exist yet, see Part B1.)
3. Make the settings file with the **working** database link:
   ```
   cd server
   npm run setup:env -- "mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/nba_tracker_dev?retryWrites=true&w=majority"
   ```
   Then open `server\.env` in Notepad and put the **live** link on the line `LIVE_MONGO_URI=`. It is only read, to copy
   the data. Leave the e-mail lines empty, so a work computer never sends e-mails to faculty.
4. Double-click `windows\1-SETUP.bat`. It installs the packages and checks the database. Answer **N** to "create the
   first super admin", because the copied data has the accounts.
5. Copy the live data into the working database: double-click **`windows\COPY-LIVE-DATA.bat`** and type `YES`.
   It reads the live database (never writes to it), replaces the working database with a copy, and brings the copy
   up to this code's database version.
6. Start: `windows\2-START.bat`, then open http://localhost:5173. Log in with your normal live e-mail and password.

> **Keep the two database links safe**, for example in a private note on your phone. Never put them in GitHub.
> `server\.env` is kept out of GitHub by `.gitignore`. Check `git status` before every commit anyway.

---

## Part B — Daily work

### B1. The first time only: make the `dev` branch and send R1.1

On the computer that has the latest code (R1.1):
```
cd /d D:\nba-tracker
git checkout -b dev
git status          (check that server/.env is NOT listed)
git add .
git commit -m "R1.1: course settings rework, year statements, database updates"
git push -u origin dev
```
The first push opens a browser window to sign in to GitHub.

### B2. Every working session

| Step | Command / file |
|---|---|
| 1. Get the latest code (from any other computer) | `windows\5-UPDATE-APP.bat`. It does git pull, installs new packages, updates the working database and builds the pages. Or just `git pull` |
| 2. (Sometimes) refresh the test data from live | `windows\COPY-LIVE-DATA.bat` |
| 3. Run and test | `windows\2-START.bat` |
| 4. Save and send | `git add .` → `git commit -m "what changed"` → `git push` |

Always push before you leave a computer, so the next computer can pull your work.

### B3. Put the tested work live

1. **Rehearse the update on real data:** run `COPY-LIVE-DATA.bat`. The working database becomes a fresh copy of live, and the
   new database steps run on it. Check the app. If it works here, it will work on live.
2. (Recommended) **Back up the live data:** `windows\BACKUP-LIVE-DATA.bat`. This needs the free
   "MongoDB Database Tools" installed. The file goes to `backups\LIVE_nba_tracker_<date>.gz`. Keep it on Google Drive.
3. On GitHub: **Pull requests → New pull request → base `main` ← compare `dev` → Create → Merge**.
4. Render rebuilds by itself (about 5 minutes). When it starts, the database steps run on the live database.
   Check https://YOUR-APP.onrender.com/api/health. It shows the code and database versions, for example
   `"app":"R1.1","db":1`.

---

## How the database steps work (for later phases)

- Each phase that changes the structure adds **one new numbered step** to `STEPS` in `server/src/services/migrate.js`.
  Old steps are never edited.
- The database remembers the last step it ran (collection `appmeta`).
  - `npm run db:status` (in `server`) shows: `Database version: 1   Code version: 1`.
  - `npm run db:update` runs the missing steps by hand. They also run on every server start, on work computers and on Render.
- Every step changes only what is still old, so running it again does no harm.
- If a live update ever goes wrong: restore the live backup from B3 step 2 and merge the previous code back to `main`.
  Ask for help before doing this.

## Quick check-list

| I want to… | Do this |
|---|---|
| Use a new computer | Part A |
| Get the latest code | `5-UPDATE-APP.bat` (or `git pull`) |
| Fresh copy of the real data for testing | `COPY-LIVE-DATA.bat` |
| Save my changes | `git add .` → `git commit -m "…"` → `git push` |
| Put tested work live | Pull request `dev` → `main` → Merge |
| Back up the live data | `BACKUP-LIVE-DATA.bat` |
| Is a database up to date? | `npm run db:status`, or open `/api/health` |
