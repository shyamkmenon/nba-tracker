# E-mail reminders — set-up

The app already decides **who gets what and when**. You only connect it to a way of sending e-mail.

## What is sent (already built)
- Every day at the time in `REMINDER_CRON` (suggested 8 am: `REMINDER_CRON=0 8 * * *`), for every open task:
  - **before the due date** on the days set in the task template (e.g. 30, 14, 7, 2 days before; default 7 and 2),
  - **on the due date** (also to the programme coordinators),
  - **overdue** (once), and **to the HoD** after the escalation days (default 3),
  - the faculty semester report (T32): one summary to the coordinators / HoD instead of one mail per faculty.
- **Mondays:** one summary e-mail per person with all their open tasks.
- Also: semester report opened, NBA sub-criterion given / submitted / verified / returned, course-file review steps.
- Catch-up tasks created *quietly* get no reminders.

Each e-mail is also a notice inside the app (bell icon). The due dates come from the semester dates and the task
templates (Tracker settings): change the **reminder days** or **escalation days** of a template there.

## Choose how to send

### Option A — Brevo (recommended for Render; free 300 e-mails a day)
Render's free plan blocks the normal mail ports, so use Brevo's e-mail API (it works over HTTPS).
1. Sign up at brevo.com (free). **Senders, domains & dedicated IPs → Senders → Add a sender**: use an address of the
   college, e.g. `nba-tracker@sahrdaya.ac.in` or `iqac@sahrdaya.ac.in`, and confirm the e-mail Brevo sends to it.
   (Better delivery: also authenticate the domain `sahrdaya.ac.in` in Brevo — the website/IT person adds the DNS
   records Brevo shows.)
2. **SMTP & API → API keys → Generate a new API key**. Copy it.
3. Settings:
   - **Render:** Environment → add `BREVO_API_KEY` = the key, and `MAIL_FROM` = `NBA Tracker <nba-tracker@sahrdaya.ac.in>`
     (the same address you verified). Save — Render restarts.
   - **Server computer:** the same two lines in `server\.env`, then restart the app.

### Option B — Gmail / Google Workspace (college server or GCP; not Render free)
If the college e-mail is Google Workspace (…@sahrdaya.ac.in on Gmail):
1. Use a separate account for the app, e.g. `nba-tracker@sahrdaya.ac.in` (ask the e-mail admin).
2. In that account: **Google Account → Security → 2-Step Verification → on**, then **App passwords → create**
   ("NBA Tracker"). Copy the 16-letter password.
3. In `server\.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=nba-tracker@sahrdaya.ac.in
   SMTP_PASS=the16letterapppassword
   MAIL_FROM="NBA Tracker <nba-tracker@sahrdaya.ac.in>"
   ```
4. Restart the app. (If the college network blocks port 587, try `SMTP_PORT=465`.)

## Test
1. Make sure every user's e-mail address in **Users and roles** is correct.
2. **Administration → Go-live check → Send me a test e-mail.** It sends to your own address and shows the error if it
   fails. Check the spam folder the first time (mark it "Not spam").
3. **Run the reminders now** (super admin) sends today's reminders at once instead of waiting for the next run.

## Good practice
- Keep the reminder days few (e.g. 7, 2, 0) so faculty do not get tired of mails.
- The free Brevo plan allows 300 e-mails a day — enough for one department; for the whole college consider a paid
  plan or Google Workspace SMTP on the college server / GCP.
