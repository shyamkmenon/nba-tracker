# NBA Tracker — Setup Guide for a New Computer

This guide sets up the NBA Tracker (NBA Tier-I tracking with the OBE module) on any Windows, Linux or Mac computer.
Follow the steps in order; each one says what it does and how to check that it worked.

---

## 1. What is in the package

| Folder / file | What it is |
|---|---|
| `server/` | The program that stores and calculates everything (the "API"). Its settings are in `server/.env`. |
| `client/` | The web pages you see in the browser. |
| `data/` | `NBA_Tier1_Master.xlsx` (NBA criteria, marks, task templates, evidence files) and sample CSV files. |
| `windows/` | Double-click helpers for Windows: setup, start, backup, restore. |
| `linux-mac/` | The same helpers for Linux and macOS. |
| `README.md` | What every page and step of the app does. |
| `SETUP_GUIDE.md` | This guide. |

**Where is the data?** All data — users, criteria, tasks, course files, marks, and every uploaded PDF or
mark file — is kept in the **MongoDB database**, not in the project folder. So:

- Copying the folder to another laptop copies the **program**, not the data.
- To move the **data**, use the backup and restore helpers (section 6), or let all laptops use one shared
  online database (section 4, Option B).

---

## 2. Install three programs (once per computer)

| Program | Why | Where to get it | Check that it works |
|---|---|---|---|
| **Node.js 20 or newer** (choose the "LTS" version) | runs the app | https://nodejs.org | open *Command Prompt* and type `node -v` → shows `v20…` or higher |
| **MongoDB Community Server** | the database | https://www.mongodb.com/try/download/community | Windows: during install keep **"Install MongoDB as a Service"** ticked. Then *Services* shows **MongoDB Server** as *Running*. |
| **MongoDB Database Tools** (optional, for backups) | `mongodump` / `mongorestore` | https://www.mongodb.com/try/download/database-tools | `mongodump --version` |

Tips for Windows:

- While installing Node.js, keep the default ticks (it adds `node` and `npm` to PATH).
- *MongoDB Compass* (offered during the MongoDB install) is a free viewer for the database. It is useful but not needed.
- For Database Tools, unzip it (for example to `C:\mongodb-tools`) and add its `bin` folder to PATH:
  *Start → "Edit the system environment variables" → Environment Variables → Path → New → `C:\mongodb-tools\bin`*.
- If you will use an online database (Option B below), you can skip installing MongoDB Community Server.

---

## 3. Put the project on the computer

1. Unzip `nba-tracker-….zip` to a simple place, for example `D:\nba-tracker`.
   Avoid OneDrive-synced folders (syncing thousands of small package files makes it slow).
2. The folder must contain `server`, `client`, `data`, `windows` and `linux-mac`.

The package does **not** contain the downloaded packages (`node_modules`); the setup step downloads them.
**The first setup needs an internet connection** (about 150–250 MB to download).

---

## 4. First-time setup

### Option A — this laptop has its own database (simplest)

**Windows:** double-click `windows\1-SETUP.bat`. It does these five steps and stops with a clear message if one fails:

| Step | What happens |
|---|---|
| 1/5 | downloads the server packages (`npm install` in `server`) |
| 2/5 | creates `server\.env` (the settings file) with a new secret key; the database is `mongodb://127.0.0.1:27017/nba_tracker` |
| 3/5 | checks that MongoDB is running |
| 4/5 | loads the NBA criteria from `data\NBA_Tier1_Master.xlsx` (1000 marks) and the OBE starting data (POs, WKs, PSOs, competencies, PIs, course categories, CSE department) |
| 5/5 | downloads the web-page packages (`npm install` in `client`) |

At the end it asks to **create the first super admin** (email, name, password of 8+ characters). Answer `Y`.

**Linux / macOS:** in a terminal, inside the project folder:

```bash
chmod +x linux-mac/*.sh
./linux-mac/setup.sh
```

Running the setup again is safe: it keeps the existing `.env`, and loading the starting data never duplicates
or overwrites your edits.

### Option B — several laptops share ONE online database (recommended for a team)

With a free **MongoDB Atlas** database, every laptop sees the same data, and no backup copying is needed.

1. Create a free account at https://www.mongodb.com/atlas and create a free (M0) cluster.
2. *Database Access* → add a database user with a password.
3. *Network Access* → add the IP addresses that may connect (for testing, `0.0.0.0/0` allows all;
   for real use, add the college's public IP).
4. *Connect → Drivers* → copy the address. It looks like
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/`
   Add the database name at the end: `…mongodb.net/nba_tracker`
5. Before running the setup, create the settings file with that address. Inside the `server` folder:

   ```
   npm install
   npm run setup:env -- "mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/nba_tracker"
   ```

   (or open `server\.env` in Notepad and change the `MONGO_URI=` line).
6. Run `windows\1-SETUP.bat` as in Option A. On the **second and later laptops**, answer `N` to "create the
   super admin" — the account already exists in the shared database.

### Option C — one computer serves the whole department network

Do Option A (or B) on one computer that stays on, then double-click `windows\3-START-FOR-NETWORK.bat`
(Linux/macOS: `./linux-mac/start-for-network.sh`). It builds the web pages once and serves everything on
**port 5000**:

- On that computer: `http://localhost:5000`
- From other computers on the same network: `http://<that-computer's-IP>:5000`
  (find the IP with `ipconfig` → *IPv4 Address*, e.g. `http://192.168.1.25:5000`)
- If other computers cannot open it, allow **Node.js** (or port 5000) in *Windows Defender Firewall*.

---

## 5. Daily use

| To | Windows | Linux / macOS |
|---|---|---|
| Start the app on this laptop | double-click `windows\2-START.bat` → the browser opens `http://localhost:5173` | `./linux-mac/start.sh`, then open `http://localhost:5173` |
| Stop it | close the two windows *NBA API* and *NBA WEB* | `Ctrl + C` |
| Serve it to other computers | `windows\3-START-FOR-NETWORK.bat` | `./linux-mac/start-for-network.sh` |

Sign in with the super admin account. Then follow **README.md → "First-time steps inside the app"**
(users and roles, academic year, semester dates, departments, courses, offerings).

---

## 6. Moving data between laptops (backup and restore)

Needed only with Option A (each laptop has its own database).

**Make a backup** (on the laptop that has the data): double-click `windows\BACKUP-DATA.bat`
(Linux/macOS: `./linux-mac/backup.sh`). It creates `backups\nba_tracker_YYYY-MM-DD_HHMM.gz`, which holds
**everything**, including all uploaded files. Copy that file to a pen drive or Google Drive.

**Restore it** (on the other laptop, after its setup): drag the `.gz` file onto `windows\RESTORE-DATA.bat`
(Linux/macOS: `./linux-mac/restore.sh backups/nba_tracker_….gz`) and type `YES`.
⚠ Restoring **replaces** that laptop's data with the backup.

Good habit: make a backup at the end of every week and before every update.

---

## 7. Installing a newer version of the app

1. **Back up the data** (section 6), and keep a copy of `server\.env`.
2. Unzip the new version to a new folder (for example `D:\nba-tracker-new`).
3. Copy your old `server\.env` into the new `server` folder.
4. Double-click `windows\1-SETUP.bat` in the new folder (it downloads any new packages and adds any new starting
   data; your data in the database is not touched). Answer `N` to "create the super admin".
5. Start with `2-START.bat` as usual. When all is well, delete the old folder.

---

## 8. If something goes wrong

| Message or problem | What to do |
|---|---|
| `'node' is not recognized` | Install Node.js (section 2), then close and reopen Command Prompt. |
| `Cannot reach the database` | Windows: *Services* → **MongoDB Server** → *Start*. Linux: `sudo systemctl start mongod`. Mac: `brew services start mongodb-community`. With Atlas: check the address in `server\.env` and the *Network Access* list. |
| `npm install` fails | Check the internet connection; on the college network a proxy may block npm — try another network. |
| `Missing setting MONGO_URI` / `JWT_SECRET` | `server\.env` is missing: in `server`, run `npm run setup:env`. |
| `EADDRINUSE: port 5000` (or 5173) | The app is already running in another window. Close it, or restart the computer. |
| Page opens but shows "Request failed" | The *NBA API* window is closed or shows an error; start `2-START.bat` again and read that window. |
| NBA criteria page empty / "0 marks" | The criteria are not loaded: sign in as super admin → *NBA criteria* → **Load the NBA structure**, or in `server` run `npm run seed`. |
| Forgot the super admin password | In `server`: `npm run create-admin -- new-admin@college.ac.in "Name" "NewPassword123"` creates another super admin; sign in with it and reset the old one on the *Users* page. |
| `mongodump` / `mongorestore` not found | Install *MongoDB Database Tools* and add its `bin` folder to PATH (section 2). |

---

## 9. Useful commands (inside the `server` folder)

| Command | What it does |
|---|---|
| `npm run check:db` | tells whether the database can be reached |
| `npm run seed` | (re)loads the NBA criteria from `data/NBA_Tier1_Master.xlsx` — safe to repeat |
| `npm run seed -- path\to\new-master.xlsx` | loads an updated master sheet |
| `npm run seed:obe` | (re)adds the OBE starting data — safe to repeat |
| `npm run seed:obe -- --dept ECE "Electronics & Communication Engineering"` | adds another department |
| `npm run seed:obe -- --admin hod.cse@college.ac.in` | makes an existing user the department admin |
| `npm run create-admin -- email "Name" "password"` | creates a super admin |
| `npm test` | runs the automatic checks (82 tests) |

---

## 10. Before real use on a server (later)

- Use a long random `JWT_SECRET` (the setup already makes one) and set `NODE_ENV=production` in `server\.env`.
- Put the app behind HTTPS (for example Nginx with a certificate) if it is opened from outside the college.
- Fill in the college email (SMTP) settings in `server\.env` so reminders are emailed; without them, emails are
  only printed in the *NBA API* window.
- Schedule a daily backup (`BACKUP-DATA.bat` with *Windows Task Scheduler*, or MongoDB Atlas's own backups).
