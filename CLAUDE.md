# Clinical OS — notes for Claude (read first)

## The product
Clinical OS ("Cliniq") is a cloud EMR + clinic-management web app, mainly for dermatology/cosmetology clinics in India.
- Users: doctors (full access), receptionists (no clinical features), patients (no login: QR/portal links).
- Multi-clinic: one server hosts many clinics; each clinic must only see its own data. Demo accounts share demo data.
- Features: patients & walk-ins, consultations (AI note parsing), prescriptions (formulary, QR verification),
  clinical imaging (body map, AI analysis, ABCDE, lesion progression), lab-report parsing, appointments,
  WhatsApp inbox, patient reply portal, revenue, hash-chained audit log, backups.

## Where things are
- GitHub: https://github.com/sohamdebnath26/clinical-os (branch `main`; Soham wants changes pushed directly to main)
- Live: https://clinical-os.onrender.com (Render, free plan). Render auto-deploy is OFF: the CI `deploy` job deploys
  each main commit via the Render API after all tests pass, then smoke-tests the live site (don't turn auto-deploy back on:
  "After CI checks pass" would wait on that job forever).
- Database: Supabase Postgres (session pooler) + Supabase Storage for photos/PDFs. Free Supabase projects pause
  after ~1 week idle → app loses DB (ENOTFOUND). Fix = restore project (Ops `fix-database` does it).
- Stack: React 19 + Vite + Tailwind (src/), Express server (server.ts, server/), Gemini AI (server/ai.ts).
  Data = one JSON document in memory, mirrored to Postgres as a single blob (planned migration to real tables).
- Demo logins: demo@clinicalos.med / Demo@1234, receptionist@clinicalos.med / Demo@1234.

## How Claude works on it (Soham's preferences)
- Automate everything possible; don't ask for permission for routine work; push straight to `main`.
- Very short, precise answers; define technical terms in brackets; minimal changes to existing code structure.
- Never type secret keys anywhere; Soham adds secrets to GitHub himself.
- Team: Soham codes alone; two medical students handle business + legality and know NO technical terms. Whenever a
  feature/change has legal or regulatory impact (CDSCO medical-device software, DPDP Act patient data/consent, data sent to
  AI companies or abroad, e-prescriptions/NMC rules, patient photos, WhatsApp messaging consent, medical claims in
  marketing), flag it and give Soham a short, plain-language WhatsApp-style message he can forward to them.
- Verify every change: `npm run lint`, `npm run build`, `npm run test:smoke`, `npm run test:whatsapp`, `npm run test:e2e`,
  then CI on push, then a live smoke test after Render deploys.

## Google AI Studio (decided 2 Dec 2026)
AI Studio app "clinical-os" (imported from GitHub 2 Dec) is a PRACTICE COPY only: it is not synced and must never
"Force push" to this repo. When Soham likes a change there, Claude copies it into this repo, runs all tests, pushes.
Its preview should not get DATABASE_URL / SUPABASE_* secrets (would write to the live database).

## Automation built
- `npm run test:smoke` (scripts/smoke.mjs): ~41 checks (incl. API 404, robots.txt, ages from DOB, follow-ups count); `BASE_URL=https://clinical-os.onrender.com` for live (read-only).
- GitHub Actions CI (.github/workflows/ci.yml): npm audit gate (high+), type-check, build, start server, e2e, smoke,
  WhatsApp test on each push; on main a `deploy` job then deploys that commit to Render and smoke-tests live.
  Manual run with `base_url` input smoke-tests the live site. Actions pinned at v7.
- Ops workflow (.github/workflows/ops.yml + scripts/ops.mjs) using repo secrets RENDER_API_KEY and SUPABASE_ACCESS_TOKEN:
  `status`, `fix-database`, `set-autodeploy <commit|checksPass|off>`, `set-env KEY value`, `generate-env KEY`, `deploy [sha]`,
  `set-build <command>`. Render service name: clinical-os. Build: `npm ci --include=dev && npm run build`; start: `npm start`.
- Daily backups (server/backup.ts): full DB snapshot gzipped to PRIVATE Supabase bucket `clinical-backups/daily/`
  (IST date), keeps 14 days; runs 2 min after boot then hourly check. Restore = gunzip, write payload to vault row.
- Uptime workflow (.github/workflows/uptime.yml): pings live site every 10 min (keep-awake + alert email on failure);
  daily 10:00 IST check fails if last backup >2 days old (`lastBackup` in /api/health).
- Browser e2e test (scripts/e2e.mjs, `npm run test:e2e`, Playwright): login → patients → profile → new consultation →
  sign → checks server stored it → cookie session restore → sign out clears browser patient data. Local only (writes data). Locally: `CHROME_PATH=/usr/bin/google-chrome`. Runs in CI.
- Auto WhatsApp reminders (server.ts runAutoReminders, every 10 min / REMINDER_INTERVAL_MS): clinics with a connected
  number get `appointment_reminder` template the day before (9am–8pm IST) and 2h before; flags on the appointment stop
  repeats; moving date/time resets them. Patient replies CONFIRM / RESCHEDULE / CANCEL (YES/OK/1/2 only after a reminder)
  update the next upcoming appointment (`patientResponse`) + automatic WhatsApp acknowledgement. Badges in Appointments.
- Dependabot (.github/dependabot.yml): weekly npm PRs (Mon 09:00 IST), monthly Actions PRs; merge when CI green.

## Done in the first session (all live)
Security: cloud-connect DB takeover blocked; login tokens expire (30 days); logout persists across restarts;
deleted staff can't be restored; no tokens in URLs; WhatsApp webhook signature required; Google sign-in audience check;
random passwords for SSO/Google accounts; SESSION_SECRET set on Render.
Cleanup: removed AI Studio leftovers (public/assets/aistudio, metadata.json, bun.lock, unused components), README rewritten,
package-lock fixed.
Patient safety / data: dashboard no longer shows invented clinical facts or fake stats; vitals chart no longer invents
history and vitals are stored on the server (GET/PUT /api/patients/:id/vitals); patient caches cleared from the browser
on logout; single session restore; unique patient codes (duplicates P-24620 repaired at startup).
Performance/UI: server pre-compiled with esbuild (dist-server/server.mjs, ~2.5x faster start); phone layout fixed
(header buttons, 2x2 stats, patient cards).
WhatsApp (one number per clinic, Meta Cloud API): Settings → WhatsApp connects a clinic's number (phone number ID, WABA ID,
encrypted access token + app secret, per-clinic webhook verify token). Sends replies/PDFs/reminders from the clinic number;
24h rule with approved templates (clinic_message, appointment_reminder, report_ready); webhook routed by phone_number_id,
clinic-scoped threads, retries de-duplicated, media downloaded, delivery ticks, STOP/START opt-out. Removed fake
"auto-simulate reply" and demo threads for real clinics. No clinic has connected a real number yet.

## Done 30 Nov 2026 (audit)
Logout clears legacy vitals, local drafts and browser-vault copies; valid cookie without stored token restores the session;
unknown /api/* → JSON 404; robots.txt Disallow all; npm audit clean. Revenue: removed duplicate card with invented fallback
figures, no estimated MRR/+15%; "MRR" → "Repeat patients (30d)". Dashboard "Follow-ups due" = open follow-up appointments
(IST); completed visits not "overdue"; ages computed from DOB (patients + appointments); dates en-IN ("30 Nov 2026").
Speed (30 Nov): hashed /assets cached 1 year (immutable) + reload-once on stale chunk (vite:preloadError in main.tsx);
pdf-vendor manual chunk removed (it captured Vite's preload helper → login page loaded 600 KB PDF code); WhatsAppShareModal
builds the PDF only when open, jspdf imported on demand; page URLs without a router: App.tsx parseAppPath + pushState/popstate
(/dashboard, /patients/<id>, /revenue ...). Dashboard + patient list lazy (entry 433→322 KB), prefetched on login page.
Professional (30 Nov): no invented doctor/clinic/phone/registration fallbacks anywhere (UI, PDFs, WhatsApp text); WhatsApp
links never fall back to 919876543210 (opens contact picker instead); random REG-/SSO-/G-MD- registration numbers no longer
created and removed at startup (db.clearGeneratedRegistrationNumbers, preset demo accounts kept); Settings warns if empty.
Dark mode: index.css has generated rules for every light bg / dark text / light border class used in src (re-run the
scan if new colours are added); touchscreens get 40px min tap targets (opt out with class tap-compact).
Appointments show the patient's current name/code/mobile (synced in db.refreshAges). Dependabot majors done (1 Dec):
@google/genai 3 (client pinned to apiVersion 'v1beta' — v3 defaults to /v1; verified identical requests vs v2 with a fake
Gemini server), dotenv 18 (only dotenv.config() used), motion removed (unused).

## AI safety (30 Nov 2026)
No invented clinical results: analyzeClinicalImage / compareClinicalImages / assessABCDEAnalysis throw AI_UNAVAILABLE_MESSAGE
when no model answers (routes return 500 with that text; screens show it). Only the "not a skin photo" quality gate still
returns without AI. ConsultationModal: getInitialDermSummary returns blanks (it used to pre-fill template findings,
"94% Match · High", default "Pigmentation / Dark spots"); no "Verified"/"High confidence" before the AI answers.
AiSuggestionNotice ("AI suggestion, not a diagnosis") on image analyzer, progression, ABCDE, visit AI summary, AI chat,
image-report chat. Signing a visit with AI content needs the "I have reviewed the AI-generated content" tick; server
stores aiReviewedAt + aiReviewedBy (from the signed-in doctor).
Measurements (1 Dec): image metrics carry source 'pixels' (browser canvas) or 'file-hash' (placeholder from file
bytes — NOT a measurement; old untagged ones detected by recomputing). AI prompts get telemetry only when measured.
keepOnlyMeasuredProgressionData: comparison numbers only when both photos were pixel-measured, never swapped; size in
mm never shown from photos (no scale); ABCDE diameter = doctor's caliper, else AI, else 0 (shown "not measured").
npm run test:measurements guards this.
AI accuracy check (1 Dec): .github/workflows/ai-eval.yml + scripts/ai-eval.mjs (manual): known-answer text cases, 6
Wikimedia images, comparison against a no-AI copy (silent fallbacks), `ops ai-models` lists models the keys can use.
Result 1 Dec: text 22/23 (miss = scoring rule), images 4/4 real photos correct (top-1), car rejected; ~5 s text,
17–45 s images (default "thinking"). Groq llama-3.3-70b-versatile no longer offered (skipped 1 h on 404).
No invented AI content (1 Dec): image analysis never defaults to "Atopic Eczema"/stock plan (missingAiField → next
model); lab parser without AI returns only the user's text (flag pending, no template histology/lab names) and the AI
path doesn't fill gaps from templates; visit comparison throws AI_UNAVAILABLE_MESSAGE instead of a template
"Moderate Improvement"; AI time limits raised (3–5.5 s → 12–30 s per model). test:measurements covers these.
Still open (AI): one AI provider + pinned model + de-identified payloads; AI gateway with
schema-validated output and logging; evaluation set in CI; DPDP consent; CDSCO intended-use wording.

## Prescription safety (1 Dec 2026)
ConsultationModal Rx form starts empty (route stays Oral); a medicine is only added with dose + frequency + duration
(missingRxFields); fields reset after each Add; signing with a half-typed medicine is blocked (never auto-added with
defaults); library picks never invent missing frequency/duration. e2e step guards it. Tabs wrap below lg (tablets).

## Open to-do list (suggested order)
1. ~~Daily automatic database backups~~ (done).
2. Error alerts (Sentry or similar); ~~uptime alert~~ (done); Supabase keep-awake (daily backup = daily activity).
3. ~~Automatic WhatsApp reminders + CONFIRM/RESCHEDULE replies~~ (done; untested with a real Meta number).
4. Meta Embedded Signup ("Connect WhatsApp" in one click) — needs Meta Tech Provider approval.
5. Move from single JSON blob to real Postgres tables (step by step, backup first).
6. Staging site (second Render service from a `staging` branch).
7. ~~Browser test; Dependabot~~ (done). ~~Timeline after signing; empty draft per New Consultation~~ (fixed 1 Dec:
   App re-mounts PatientProfileView via profileReloadKey; db.createConsultation reuses the doctor's untouched draft).
8. Split very large files (ConsultationModal 5.3k lines, MessagesView 2.6k, server.ts ~6k).
