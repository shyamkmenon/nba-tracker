# One computer as the server (college network) — fresh start

One computer runs the app and the database. Everyone else opens it in a browser at
`http://<server-computer-address>:5000`. Nothing goes to the internet.

## Choose the server computer
- A desktop that can stay **on during working hours** (better: always on), connected by cable to the college network.
- Windows 10/11, at least 8 GB RAM and 20 GB free disk.
- Power settings: *Sleep → Never* (Settings → System → Power).
- Ask the network admin to give it a **fixed IP address** (or reserve its address in the router), so the address
  people use does not change. Example used below: `192.168.1.20`.

## Step 1 — Install three programs
1. **Node.js LTS** (version 20 or newer) — nodejs.org
2. **MongoDB Community Server** — keep *"Install MongoDB as a Service"* ticked
3. **MongoDB Database Tools** — for backups (add its `bin` folder to PATH; see SETUP_GUIDE.md section 2)

## Step 2 — Put a clean copy of the project
1. Unzip the latest package to `D:\nba-tracker` (not on the Desktop, not in OneDrive).
2. **Fresh start:** make sure there is **no** `server\.env` file in it. (The package never contains one. If you
   copied the folder from a laptop instead, delete `server\.env` and the `node_modules` folders.)

## Step 3 — Setup (new keys, new empty database)
Double-click `windows\1-SETUP.bat`. It:
- downloads the packages (needs internet once),
- creates a **new** `server\.env` with a **new random secret key**,
- creates a **new empty database** `nba_tracker` in this computer's MongoDB,
- loads the NBA criteria and the POs / WKs,
- asks for the **super admin** e-mail, name and password — choose a new, strong password.

Nothing from the laptop testing (users, passwords, data) comes along.

## Step 4 — Settings for the network
Open `D:\nba-tracker\server\.env` in Notepad and change:
```
NODE_ENV=production
CLIENT_URL=http://192.168.1.20:5000        <- this computer's fixed address
```
Fill the `SMTP_…` lines if the college mail can be used (otherwise notices are shown only inside the app).

## Step 5 — Open the door in the firewall (once)
Right-click `windows\4-ALLOW-NETWORK-ACCESS.bat` → **Run as administrator**. It allows port 5000 and shows the
computer's address.

## Step 6 — Start
Double-click `windows\3-START-FOR-NETWORK.bat` and keep the window open (minimised).
- On the server: `http://localhost:5000`
- From other computers: `http://192.168.1.20:5000`

To start it automatically after a restart: Task Scheduler → Create Basic Task → *When the computer starts* →
Start a program → `D:\nba-tracker\windows\3-START-FOR-NETWORK.bat`.

## Step 7 — Backups (every day)
`windows\BACKUP-DATA.bat` saves the whole database (with uploaded files) into `backups\`. Schedule it daily in Task
Scheduler (e.g. 6 pm; in *Add arguments* type `auto` so it does not wait for a key press) and copy the `backups` folder to a pen drive or Google Drive every week.

## Step 8 — Inside the app
Log in as the super admin and follow **Administration → Go-live check** (and `GO_LIVE.md`).

## Updating to a corrected version later
1. Stop the app (close its window). Run `BACKUP-DATA.bat` first.
2. Unzip the new package **over** `D:\nba-tracker` — it never contains `server\.env`, so your keys and settings stay.
3. In `server` and `client` run `npm install` once (or run `1-SETUP.bat` again: it keeps the existing `.env` and data).
4. Start again with `3-START-FOR-NETWORK.bat`. The data stays in MongoDB.

## If other computers cannot open it
- Is the window of `3-START-FOR-NETWORK.bat` open and does `http://localhost:5000` work on the server?
- Same network? Try `ping 192.168.1.20` from the other computer.
- Firewall: run `4-ALLOW-NETWORK-ACCESS.bat` again as administrator; some antivirus programs have their own firewall.
