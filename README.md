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

## Environment variables

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` (or `GEMINI_API_KEYS`, comma-separated) | Gemini AI features |
| `GROQ_API_KEY(S)`, `OPENROUTER_API_KEY` | Optional fallback / faster AI providers |
| `DATABASE_URL` | Postgres (Supabase) — **required in production**, otherwise data lives on Render's ephemeral disk |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Object storage for photos/PDFs |
| `SESSION_SECRET` | Signs login tokens (Render generates it via `render.yaml`) |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Sending WhatsApp messages |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Receiving Meta webhooks (signature is required) |
| `GOOGLE_CLIENT_ID` | Verifying Google ID tokens for Google sign-in |
| `DATA_DIR` | Where the JSON store and uploads live (default `./data`, `./uploads`) |
| `ALLOW_RUNTIME_DB_CONFIG` | Set to `true` only to allow changing the database from the app (unsafe on multi-clinic servers) |

## Project docs

- `PRODUCTION_READINESS_AUDIT.md` — production readiness review
- `improvements/` — roadmap notes (AI imaging models, decision support, telehealth, data architecture)
