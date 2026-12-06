# Working on a home PC, saving to GitHub, and updating the server

There are three computers in this plan:

| Computer | What it is for | Database |
|---|---|---|
| **Home PC** | Corrections and testing | Its own MongoDB, holding a **copy** of the server's data |
| **GitHub** | Keeps every version of the code | No data (code only) |
| **Server PC** (college) | The real app that faculty use | The real data |

The work goes in one direction: **home PC → GitHub → server PC**. Data never goes to GitHub. The home PC gets a copy of the
data from a backup file.

---

## Part A — Set up the home PC (one time)

### A1. Install these four programs

1. **Node.js 22 LTS**: https://nodejs.org (the "LTS" button). Keep all the default options.
2. **MongoDB Community Server**: https://www.mongodb.com/try/download/community. Choose "Complete" and keep
   "Install MongoDB as a Service" ticked, so the database starts by itself with Windows. MongoDB Compass (to look at
   the data) is offered in the same installer; you can tick it.
3. **MongoDB Database Tools**: https://www.mongodb.com/try/download/database-tools (the .msi). These give `mongodump`
   (backup) and `mongorestore` (restore). After installing, add the folder
   `C:\Program Files\MongoDB\Tools\100\bin` to PATH (Start → "Edit the system environment variables" → Environment
   Variables → Path → New). Open a **new** Command Prompt and type `mongodump --version` to check.
4. **Git**: https://git-scm.com/download/win. Keep the default options. Then, in a Command Prompt, give Git your name and e-mail
   once:
   ```
   git config --global user.name "Anil Antony"
   git config --global user.email "anilantony@sahrdaya.ac.in"
   ```

### A2. Get the code

The GitHub repository you used for Render holds the older code (N9.x). Download it, then put the latest package (R1.1) on top of it:

```
cd /d D:\
git clone https://github.com/YOUR-USER/YOUR-REPO.git nba-tracker
```

(Use your own repository address from GitHub → the green **Code** button.)

Then unzip **nba-tracker-R1.1.zip** somewhere else and copy everything inside its `nba-tracker` folder into
`D:\nba-tracker`, replacing the old files. Don't delete the hidden `.git` folder in `D:\nba-tracker`, because that folder is the link to GitHub.

### A3. Install and make the settings file

Double-click `windows\1-SETUP.bat`. It installs the packages, makes `server\.env` (with a new secret key and the local
database `nba_tracker`), and checks MongoDB.

- When it asks **"Create the first super admin account now?"**, answer **N** if you will copy the server's data in step A4,
  because that data already has the accounts.
- Leave the e-mail settings out of the home PC's `server\.env`. Then the home PC **never sends e-mails** to faculty while you
  test; the e-mails are only printed in the server window.

### A4. Copy the data from the server PC

1. **On the server PC:** double-click `windows\BACKUP-DATA.bat`. A file such as `backups\nba_tracker_2026-12-06_1430.gz` is
   made. It holds all the data: users, criteria, tasks, course files, marks and every uploaded document.
2. Carry that file to the home PC on a pen drive or through Google Drive.
3. **On the home PC:** drag the .gz file onto `windows\RESTORE-DATA.bat` and type `YES`.
4. Bring the copied data up to the new code version. In a Command Prompt:
   ```
   cd /d D:\nba-tracker\server
   npm run db:update
   ```
   It prints what it changed, for example "12 course types added; 35 course(s) given L-T-P-R …", and ends with
   "The database is now at version 1."

You log in on the home PC with the same e-mails and passwords as on the server, because they are in the copied data.

> If the real data is on **MongoDB Atlas** (the Render test), make the backup the same way on any computer whose
> `server\.env` has the Atlas link as `MONGO_URI`, then restore it on the home PC.
> Don't point the home PC at the real database itself: testing would change the real data.

### A5. Run it

Double-click `windows\2-START.bat`. The app opens at http://localhost:5173.
To check the versions, open http://localhost:5000/api/health. It should show `"app":"R1.1","db":1`.

---

## Part B — Save your work to GitHub

Render rebuilds the online app every time the **main** branch changes. So do the day-to-day work in a separate branch
called **dev**, and move it to **main** only after testing.

### B1. The first time (after copying R1.1 in step A2)

```
cd /d D:\nba-tracker
git checkout -b dev
git status
```

`git status` lists the changed files. **Check that `server/.env` is NOT in the list.** It is kept out by `.gitignore`, but
look every time. If it ever appears, stop and don't commit.

```
git add .
git commit -m "R1: course types, course numbers, frozen COs, year statements, database updates"
git push -u origin dev
```

The first push opens a browser window to sign in to GitHub. Sign in once and Git remembers it.

### B2. Every time after a correction

```
git add .
git commit -m "Short note of what changed"
git push
```

### B3. When the tested work is ready for the server

On GitHub: open the repository → **Pull requests** → **New pull request** → base: `main`, compare: `dev` →
**Create pull request** → **Merge pull request**.

Render then rebuilds the online app by itself, and its database (Atlas) is updated when the new server starts.

---

## Part C — Update the server PC

### C1. Link the server PC to GitHub (one time)

At present, the server PC folder was made from a zip, so it is not linked to GitHub. Make a linked copy next to it:

1. Close the NBA Tracker window on the server PC.
2. Make a backup: `windows\BACKUP-DATA.bat`.
3. In a Command Prompt (Git must be installed on the server PC too):
   ```
   cd /d C:\
   git clone https://github.com/YOUR-USER/YOUR-REPO.git nba-tracker-git
   ```
4. Copy **`server\.env`** and the **`backups`** folder from the old folder into `C:\nba-tracker-git`.
   The `.env` holds the server's secret key and database address. Keep it the same, so everyone stays logged in and the
   same database is used.
5. Double-click `C:\nba-tracker-git\windows\5-UPDATE-APP.bat` (it installs, updates the database and builds the pages).
6. Start with `C:\nba-tracker-git\windows\3-START-FOR-NETWORK.bat`. The address stays the same (http://202.54.1.119:5000).
7. When everything works for a few days, you can delete the old folder. Use the new folder's .bat files from now on.

The uploaded documents are stored inside MongoDB (not in the folder), so nothing else needs copying.

### C2. Every update after that

1. Close the NBA Tracker window.
2. Double-click `windows\5-UPDATE-APP.bat`. It does five things:
   1. **makes a backup** of the data (in `backups\`);
   2. **gets the new code** from GitHub (`git pull` of the main branch);
   3. installs any new packages;
   4. **updates the database** to the new code (`npm run db:update`);
   5. builds the web pages.
3. Start again with `windows\3-START-FOR-NETWORK.bat`.

---

## How the database updates work

When a new version changes the database (a new table, a new field, or old values that need converting), the change
is written as a numbered **step** in `server/src/services/migrate.js`. R1 is step 1.

- The database remembers the last step it ran (in a small collection called `appmeta`).
- `npm run db:status` shows `Database version: 1   Code version: 1`. If the database number is smaller than the code number,
  the database still needs updating.
- `npm run db:update` runs the steps. Each step only changes what is still old, so running it twice does no harm.
- The steps also run by themselves every time the server starts, including on Render, so a forgotten update
  still happens.
- If an update stops with an error, nothing is half-changed in a harmful way. Fix the cause (usually MongoDB not running)
  and run it again.
- **Going back:** if a new version misbehaves, restore the backup that `5-UPDATE-APP.bat` made (drag it onto
  `RESTORE-DATA.bat`) and go back to the earlier code with `git checkout <older commit>`. Ask before doing this on the server.

## Quick check-list

| I want to… | Do this |
|---|---|
| Start work at home | `2-START.bat` |
| Get fresh real data at home | Server: `BACKUP-DATA.bat` → Home: `RESTORE-DATA.bat` → `npm run db:update` |
| Save my changes | `git add .` → `git commit -m "…"` → `git push` |
| Send tested work to the server | GitHub pull request dev → main → Merge |
| Update the server PC | close app → `5-UPDATE-APP.bat` → `3-START-FOR-NETWORK.bat` |
| Is the database up to date? | `npm run db:status` (in `server`) or open `/api/health` |
