# Pocket Chart – MedScribe AI

AI-assisted clinical documentation with video consultation (capstone project).
The doctor talks to the patient, in the room or over video, and the chart fills itself. Anything uncertain waits for the doctor's review.

> **Prototype. Do not use with real patient data.** There is no backend, no real authentication and no encryption of saved data. The "AI" is a rule-based language engine, not a trained model.

## Requirements

- **Node.js 18 or newer** (LTS recommended) from https://nodejs.org. Check with `node -v`.
- **Google Chrome or Microsoft Edge** for voice input.
- An internet connection for speech recognition (the browser's speech service).

## Run it

- **Windows:** double-click `start.bat`
- **macOS / Linux:** run `./start.sh`
- **Manually:**

```bash
npm install      # first time only
npm run dev      # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server, for use on this computer |
| `npm run share` | Builds, then serves over HTTPS on your Wi-Fi so a phone can join a video call |
| `npm run build` | Type-checks and builds into `dist/` |
| `npm run preview` | Serves the built `dist/` folder, including video call signalling |
| `npm run serve` | Production server for the built app and video signalling (Node 22.18+) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |

## Demo login

Any email and password. Pick **Doctor** or **Administrator**.

| | Doctor | Administrator |
|---|---|---|
| Charts, voice, video consultation | Yes | Yes |
| Upload or remove lab reports | – | Yes |
| System Admin (register patients, assign doctors) | – | Yes |
| Delete patients | – | Yes |

## Features

### Auto form filling by voice

**Patient Charts → patient → New Patient Chart → mic** (or press Space).

- Fills the form while you speak: complaint, symptoms, duration, severity, vitals, lab values, history, allergies, medicines, diagnosis, prescription, advice and next visit.
- Understands **English, Hinglish and Hindi**. Choose हिंदी as the language when speaking pure Hindi.
- Understands spoken numbers ("one forty over ninety", "ek sau tees by assi"), denials ("no fever", "bukhar nahi hai"), self-corrections ("120, sorry, 110"), and questions with their answers.
- Never overwrites something you typed. Values under 80% confidence wait for review.
- Shows the words each value came from.
- Warns when a medicine clashes with a recorded allergy.

### Video consultation

**Video Consultation → Start visit.**

1. Copy the invite link and click **Open room**.
2. The patient opens the link (no login), enters a name and asks to join.
3. Click **Admit**. Tell the patient about notes, then click **Start notes**.
4. Click **End & review chart**, check the filled form and save.

It includes a waiting room, mute, camera, screen share, chat, live captions from both sides and automatic reconnection.
Patient captions are sent only if the patient agrees. Only the doctor's words can create a diagnosis or prescription.

**Testing on one computer:** open the invite link in a second window. Both windows share one microphone, so mute one of them or use headphones.

**Testing with a phone on the same Wi-Fi:**

1. Run `npm run share` and allow Node.js in the Windows Firewall prompt (private networks).
2. On the computer open `https://localhost:4173` and accept the certificate warning (the certificate is self-signed).
3. Start a visit. The invite link uses the computer's Wi-Fi address. Open it on the phone and accept the warning there too.

While `npm run share` runs, anyone on that network can open the app. Use it only on a network you trust.

**Calls across different networks** need public HTTPS hosting (see Deploy below). STUN is enough for many networks; strict mobile or office networks also need a TURN server. Pass ICE servers at build time, for example `VITE_ICE_SERVERS='[{"urls":"turn:host:3478","username":"u","credential":"p"}]'`.

**Google Meet / Zoom / Teams:** choose **Use Meet / Zoom** in the lobby. The call happens there and the notes are taken here from this computer's microphone.

### Voice understanding test

**Voice Test** has three modes:

- **Read aloud:** scores hearing (words) and understanding (fields) separately.
- **Say anything:** shows what was understood from free speech.
- **Test all sentences:** runs the built-in regression sentences without a microphone. This is not a clinical accuracy figure.

### Also included

- Medical record with the latest value of every field, and printable previous charts.
- Flagged values, worked out from the current charts.
- Lab report upload and viewer, imaging report viewer.
- Activity log, notifications, dark mode and a mobile layout.

## Deploy

Video calls need one long-running Node process, so static or serverless hosting (GitHub Pages, Vercel functions) will not work as is.

[render.yaml](render.yaml) describes a free Render web service:

1. Push this repository to GitHub.
2. In Render choose **New → Blueprint**, pick the repository and branch, then **Apply**.
3. Render gives an HTTPS URL. Camera, microphone and invite links work there.

The free instance sleeps after 15 minutes without traffic and takes about a minute to wake. Rooms are in memory, so a restart means opening the room again.

A deployed copy is public and any login works. Each visitor has their own browser-local data. Use demo data only.

## Where data is kept

- Charts, drafts, patients and activity: this browser's `localStorage`.
- Uploaded files: this browser's IndexedDB.
- **Settings → Reset demo data** restores the samples.
- Calls are not recorded. Audio and video go directly between the two browsers.
- Speech recognition audio is processed by the browser vendor's online service.

## How it works

```
speech ─► useSpeech ─► transcript ─► extractFields ─► autofill ─► chart draft ─► review ─► saved chart
                           ▲          normalise          only confident values,
     patient's captions ───┘          questions/answers  never over typed ones
     (WebRTC data channel)            negation
```

## Project structure

```
server/consultation.ts      video call signalling (in-memory rooms)
server/start.mjs            production server: built app + signalling
src/
  App.tsx                   routes and login state
  pages/                    Dashboard, Patients, PatientChart, Consultations, ConsultationRoom,
                            JoinConsultation, VoiceTest, Flagged, ActivityLog, Admin, Settings
  components/               ChartForm, DictationPanel, UnderstoodFields, LiveNotes, CallStage,
                            MedicalRecord, LabReports, modals, navigation
  lib/
    extractFields.ts        text to chart fields with confidence and evidence
    understanding/          normalise (numbers, Hindi), context (questions, negation), vocabulary
    autofill.ts             rules for writing into the form
    clinical.ts             flags, validation, allergy checks
    store.ts, actions.ts    saved data and every change to it
    useConsultation.ts      WebRTC call
    useLocalMedia.ts        camera, microphone, screen share
    useSpeech.ts            browser speech recognition
    voiceTests.ts           sentences for the Voice Test page
  data/mockData.ts          sample data
public/reports/             sample lab PDFs (node scripts/generate-sample-reports.mjs rebuilds them)
```

## Known limits

- Rules miss phrasings they do not know. Always review before saving.
- The allergy check covers a few drug families. It is not a drug interaction checker.
- Roles are enforced only in the browser.
- Video calls need a single Node server (dev, share or serve), so static-only hosting will not run them.

## Troubleshooting

- **`npm` not recognised:** install Node.js and reopen the terminal.
- **esbuild or rollup binary errors:** delete `node_modules` and run `npm install`.
- **Port 5173 in use:** use the URL printed in the terminal.
- **Microphone or camera blocked:** use the icon in the address bar to allow it. Other devices need `npm run share`.
- **Camera stopped during a call:** close other apps using it, then tap the camera button to retry.
