# Clinical OS — Medical EMR & Clinic Workspace

Clinical OS is an Electronic Medical Record (EMR) and clinic practice workspace for physicians and outpatient clinics, with a focus on dermatology: patients and walk-ins, consultations, prescriptions with a formulary and QR verification, clinical imaging with AI analysis and lesion progression, lab-report parsing, appointments, WhatsApp messaging, a patient reply portal, revenue and a hash-chained audit log.

**Live:** https://clinical-os.onrender.com

## Stack

- **Frontend:** React 19 + Vite + Tailwind CSS (`src/`)
- **Backend:** Express (`server.ts`, `server/`) — serves the REST API and the built SPA
- **AI:** Google Gemini (`server/ai.ts`), optional Groq / OpenRouter
- **Data:** JSON store in `data/`, synced to Postgres (Supabase) when `DATABASE_URL` is set; media in Supabase Storage

## Run locally

```bash
npm install
cp .env.example .env   # add your keys
npm run dev            # http://localhost:3000
```

Demo login: `demo@clinicalos.med` / `Demo@1234` (receptionist: `receptionist@clinicalos.med` / `Demo@1234`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm start` | Start the server (Vite dev middleware unless `NODE_ENV=production` and `dist/` exists) |
| `npm run build` | Build the frontend into `dist/` |
| `npm run lint` | Type-check (`tsc --noEmit`) |
| `npm run test:smoke` | Smoke-test the running server (see below) |

## Testing

`scripts/smoke.mjs` checks health, auth, role restrictions, the main API routes and security regressions in a few seconds.

```bash
npm run test:smoke                                          # local server, read-only
SMOKE_WRITE=1 npm run test:smoke                            # also creates/deletes a test patient
BASE_URL=https://clinical-os.onrender.com npm run test:smoke  # live site, read-only
```

GitHub Actions (`.github/workflows/ci.yml`) runs type-check → build → start server → smoke test on every push to `main`. Run it manually from the Actions tab with a `base_url` to smoke-test the live site.

## Deploy (Render)

`render.yaml` defines the web service (`autoDeploy: true`). Set **Auto-Deploy → "After CI Checks Pass"** in Render so failing commits are never deployed.

## WhatsApp (one number per clinic)

Each clinic connects its own WhatsApp Business number in **Settings → WhatsApp** (Meta Cloud API):
phone number ID, WhatsApp Business Account ID, a permanent System User access token and the app secret.
Tokens/secrets are stored encrypted (AES-256-GCM, key derived from `SESSION_SECRET`).

- **Sending:** inbox replies, reminders (`appointment_reminder` template) and PDFs go out from the clinic's number.
  Free text is only allowed within 24 h of the patient's last message; otherwise the inbox asks for an approved
  template (Settings can submit `clinic_message`, `appointment_reminder`, `report_ready` to Meta).
- **Receiving:** Meta calls `POST /api/whatsapp/webhook`. Each event is routed to the clinic that owns the
  receiving `phone_number_id`; text, photos, documents, voice notes and delivery ticks appear in the Inbox.
  Photos from known patients are filed in their chart. `STOP` pauses messaging; `START` resumes.
- **Not connected:** messages open in WhatsApp for manual sending (previous behaviour).
- Tested end-to-end against a fake Meta API: `npm run build && npm run test:whatsapp`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` (or `GEMINI_API_KEYS`, comma-separated) | Gemini AI features |
| `GROQ_API_KEY(S)`, `OPENROUTER_API_KEY` | Optional fallback / faster AI providers |
| `DATABASE_URL` | Postgres (Supabase) — **required in production**, otherwise data lives on Render's ephemeral disk |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Object storage for photos/PDFs |
| `SESSION_SECRET` | Signs login tokens (Render generates it via `render.yaml`) |
| `WHATSAPP_ACCESS_TOKEN` | Optional platform token for clinic numbers onboarded under your own Meta business (clinics can instead paste their own token in Settings) |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Optional platform Meta app secret / webhook verify token (each clinic also gets its own verify token and can save its own app secret) |
| `WHATSAPP_DEFAULT_COUNTRY_CODE` | Country code for 10-digit numbers (default `91`) |
| `GOOGLE_CLIENT_ID` | Verifying Google ID tokens for Google sign-in |
| `DATA_DIR` | Where the JSON store and uploads live (default `./data`, `./uploads`) |
| `ALLOW_RUNTIME_DB_CONFIG` | Set to `true` only to allow changing the database from the app (unsafe on multi-clinic servers) |

## Project docs

- `PRODUCTION_READINESS_AUDIT.md` — production readiness review
- `improvements/` — roadmap notes (AI imaging models, decision support, telehealth, data architecture)
