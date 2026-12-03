# Free online test deployment (Render + MongoDB Atlas + GitHub)

For testing only. When the corrections are done, move to the college server (see `SETUP_GUIDE.md` and `GO_LIVE.md`).

| Part | Service | Free limit that matters |
|---|---|---|
| Code | GitHub (private repository) | free |
| Application (server + pages) | Render, free web service | sleeps after 15 minutes without visits; about 1 minute to wake up |
| Database (also holds the uploaded files) | MongoDB Atlas, free cluster | 512 MB storage in all |

Uploaded files (evidence, course documents, frozen QARs) are kept inside MongoDB (GridFS), not on Render's disk,
so they survive Render's restarts. They count towards Atlas's 512 MB: during the test, upload small PDFs.

## Step 1 — The database (MongoDB Atlas)
1. Sign up at mongodb.com/atlas (Google login is fine). Create a **Free** cluster; region **Mumbai (ap-south-1)**.
2. Database Access → Add user: a user name and a strong password (letters and digits only, to keep the
   connection string simple).
3. Network Access → Add IP address → **Allow access from anywhere (0.0.0.0/0)** (Render's address changes).
4. Connect → Drivers → copy the connection string. Put your password in it and add the database name
   `nba_tracker` before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/nba_tracker?retryWrites=true&w=majority`

## Step 2 — The code (GitHub)
1. Create a **private** repository on github.com, e.g. `nba-tracker`.
2. Upload the project folder (GitHub Desktop is the easiest: Add existing repository → Publish).
   `.gitignore` already keeps out `node_modules`, `dist`, `.env` and `backups` — never upload `server/.env`.

## Step 3 — The application (Render)
1. Sign up at render.com with the GitHub account (Render may ask for a card to verify; the free plan is not charged).
2. New → **Blueprint** → choose the repository. Render reads `render.yaml` and asks for:
   - `MONGO_URI` — the Atlas connection string from step 1
   - `CLIENT_URL` — leave a dot for now; after the first deploy put the address Render gives,
     e.g. `https://nba-tracker-xxxx.onrender.com`, and save (it redeploys)
   (`JWT_SECRET` is made automatically.)
3. Wait for "Live" (the first build takes a few minutes). Open the address.

## Step 4 — First data (from your own laptop, once)
Render's free plan has no command window, so run the set-up scripts on your laptop against the Atlas database:
1. In `server/.env` on your laptop, set `MONGO_URI` to the **Atlas** connection string (keep a copy of the old line).
2. In the `server` folder run:
   - `npm run seed` — the NBA structure from the master sheet
   - `npm run seed:obe` — the NBA 2025 POs and WKs
   - `npm run create-admin` — the super admin account
3. Put your old `MONGO_URI` back if you also use the laptop copy.
4. Log in on the Render address and follow **Administration → Go-live check**.

## Step 5 — Keeping it awake (needed for reminders)
A sleeping app cannot send the daily reminders. A free "uptime" service can visit it every 10 minutes:
UptimeRobot (uptimerobot.com) or cron-job.org → new HTTP monitor → `https://<your address>/api/health`, every
10 minutes. One service running all month stays inside Render's 750 free hours.

## Updating after corrections
Replace the changed files in the repository (GitHub Desktop → Commit → Push). Render builds and restarts on its own.
The data in Atlas is not touched.

## Moving to the college server later
Take a backup from Atlas with `BACKUP-DATA.bat` / `backup.sh` (set `MONGO_URI` to Atlas first), install on the
server as in `SETUP_GUIDE.md`, then `RESTORE-DATA.bat` / `restore.sh` into the server's database.
