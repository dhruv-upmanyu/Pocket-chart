# Pocket Chart – MedScribe AI

Clinical documentation with voice auto-fill and video consultation (capstone project).
The doctor talks to the patient, in the room or over video, and the chart fills itself. Anything uncertain waits for the doctor's review.

> **Not for real patient care.** The project is not certified or audited for health data (HIPAA, DPDP or similar). Use fictional data. The "AI" is a rule-based language engine, not a trained model.

## Run it locally

You need **Node.js 22.18 or newer** (https://nodejs.org) and **Chrome or Edge** for voice input.

- **Windows:** double-click `start.bat`
- **macOS / Linux:** `./start.sh`
- **Manually:** `npm install`, then `npm run dev`, then open http://localhost:5173

The first visit asks you to create the administrator. Tick "Load fictional sample patients" for a ready demo.
Local data is an embedded Postgres in `.data/` (git-ignored). No database install or account is needed.

| Command | What it does |
|---|---|
| `npm run dev` | API and app with hot reload, localhost only. Restart after editing `server/` |
| `npm test` | API, permission and security tests on a throwaway database |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run serve` | Production server (needs `DATABASE_URL` when `NODE_ENV=production`) |
| `npm run share` | HTTPS on your Wi-Fi, so a phone can join a call |
| `npm run admin:reset -- email` | One-time password link when every admin is locked out |
| `npm run backup:restore -- file` | Loads a full backup into a new, empty database |
| `npm run secrets` | Creates a setup code in `hosting-secrets.local` (git-ignored) |
| `npm run typecheck`, `npm run lint` | Static checks |

To run the tests on real Postgres, set `TEST_DATABASE_URL` to a localhost database with "test" in its name. **It is wiped.**

## Accounts and permissions

1. The first administrator is created at `/setup`. Hosted copies ask for the `SETUP_CODE`.
2. Others use **Request an account** and wait for approval, or an administrator creates the account and sends a one-time link.
3. Forgot password notifies the administrators, who send a one-time link. No email service is used.

| | Doctor | Administrator |
|---|---|---|
| Which patients | Only those assigned to them | All |
| Register, edit, archive, transfer patients | Own patients | All |
| Charts, voice, video, appointments | Own patients | All |
| Upload lab reports and imaging | – | Yes |
| Accounts, export everything, sample data, delete patients | – | Yes |

Sample doctors have no password. To sign in as one, an administrator clicks **Password link** next to them.

## Features

- **Voice auto-fill** (patient → New Patient Chart → mic): English, Hinglish and Hindi. Understands spoken numbers, denials, self-corrections and question/answer pairs. Never overwrites typed values, and shows the words each value came from.
- **Video consultation:** stable invite link, waiting room, screen share, chat, captions from both sides (the patient's only with consent), reconnection through server restarts. Only the doctor's words can create a diagnosis or prescription. There is also a Google Meet / Zoom notes mode.
- **Records:** charts with edit history, combined medical record, flagged values, allergy warnings, lab reports, imaging, printing and export.
- **Schedule:** appointments on real dates with double-booking protection, and follow-up booking from a saved chart.
- **Live:** changes appear on other screens at once. Drafts autosave to the account and follow it between devices.
- **Voice Test:** scores hearing and understanding separately, plus a regression suite.

## Security

- Passwords use scrypt. Session and reset tokens are stored only as SHA-256 hashes.
- Sessions are HttpOnly, SameSite=Strict cookies that can be revoked. They end after 4 hours idle or 24 hours in total.
- Every permission is checked on the server. Records someone may not see return "not found".
- Cross-site requests are refused, sign-in is rate limited, and a Content Security Policy is set.
- Uploads are checked by content and served only to people allowed to see that patient.
- The activity log is append-only in the database. Chart edits keep every previous version.
- Patient data is not written to browser storage.

## Deploy (Render)

[render.yaml](render.yaml) describes the web service and its Postgres database. With the Blueprint linked, a push to `main` deploys both. If a build or start fails, Render keeps the previous version serving.

For a new deployment of your own: run `npm run secrets`, put the SHA-256 of the code in `SETUP_CODE_SHA256`, push, then create the administrator at `/setup` with the code.

### The free database expires

Render stops a free database 30 days after creation, deletes it 14 days later, and keeps no backups. Administrators see the date on the dashboard.

Download **System Admin → System → Full backup** regularly, and always before that date. The file contains password hashes, so keep it private.

### Move to another database

1. Download a full backup.
2. Create the new database (for example at https://neon.tech, which does not expire) and copy its direct connection string.
3. In a terminal, set `DATABASE_URL` to that string and run `npm run backup:restore -- file.backup.gz`.
4. In `render.yaml` remove the `databases` block, replace the `fromDatabase` lines under `DATABASE_URL` with `sync: false`, remove `DATABASE_LIFETIME_DAYS`, and push.
5. In Render → Environment set `DATABASE_URL` to the new string and delete `DATABASE_LIFETIME_DAYS`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (required) |
| `SETUP_CODE` or `SETUP_CODE_SHA256` | The first-administrator code (16+ characters), or its hash |
| `DATABASE_LIFETIME_DAYS` | Shows the expiry warning for a free database |
| `CLIENT_IP_HEADER` | Header with the visitor IP, only behind a proxy that overwrites it |
| `ICE_SERVERS` | JSON list of STUN/TURN servers |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` | Optional relay for calls on strict networks |
| `FILE_QUOTA_MB` | Upload storage limit (600) |

Run one instance only: live updates and call rooms are held in that process.

## Video calls from a phone on the same Wi-Fi

1. `npm run share`, and allow Node.js in the Windows Firewall prompt (private networks). Stop `npm run dev` first, because they use the same local database.
2. Open `https://localhost:4173` and accept the certificate warning. On first run the setup code is printed in the terminal.
3. Start a visit. The invite link uses this computer's Wi-Fi address.

## Project structure

```
server/
  start.ts, dev.ts     production / development servers
  app.ts               routing, login and permission gate
  config.ts            environment
  consultation.ts      call signalling
  db/                  Postgres or embedded database, migrations
  lib/                 sessions, passwords, validation, live updates, shared rules
  routes/              auth, users, patients, charts, documents, appointments, calls, data
  seed/                optional sample data and PDFs
src/
  pages/, components/  screens
  lib/
    api, session, store, actions     talking to the server
    extractFields, understanding/    speech text to chart fields
    autofill, clinical               fill rules, flags, allergy checks
    useConsultation, useLocalMedia   video calls
tests/                 API tests
```

## Known limits

- The rules miss phrasings they do not know. Always review before saving.
- The allergy check covers a few drug families. It is not an interaction checker.
- No two-factor sign-in and no email or SMS delivery.
- Speech recognition sends audio to the browser vendor's service.
- Free hosting sleeps when idle, so the first visit can take about a minute.

## Troubleshooting

- **The local database is already open:** stop the other `npm run dev` or `npm run share`.
- **Port 5173 in use:** stop the other copy, or set `PORT`.
- **Microphone or camera blocked:** allow it from the address bar. Other devices need HTTPS.
- **Camera stopped during a call:** close other apps using it, then tap the camera button.
