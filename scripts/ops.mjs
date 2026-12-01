#!/usr/bin/env node
// Infrastructure automation for Render + Supabase, run from GitHub Actions (.github/workflows/ops.yml).
// Secrets come from GitHub repository secrets and are never printed.
//
//   RENDER_API_KEY          Render account API key
//   SUPABASE_ACCESS_TOKEN   Supabase personal access token
//
// Commands:
//   status                       Show service, deploy, env-var names and Supabase project state
//   fix-database                 Point DATABASE_URL at the Supabase session pooler (IPv4), set
//                                SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY, wake a paused project, deploy
//   set-autodeploy <mode>        commit | checksPass | off
//   set-env <KEY> <value>        Set a NON-secret env var on Render (values show in the Actions UI)
//   generate-env <KEY>           Let Render generate a random secret value (e.g. SESSION_SECRET)
//   deploy                       Trigger a deploy

const RENDER_API = 'https://api.render.com/v1';
const SUPABASE_API = 'https://api.supabase.com/v1';
const SERVICE_NAME = process.env.RENDER_SERVICE_NAME || 'clinical-os';
const RENDER_KEY = process.env.RENDER_API_KEY || '';
const SUPABASE_TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';

function mask(value) {
  // Hide a value from GitHub Actions logs
  if (value && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${value}`);
}

function need(value, name) {
  if (!value) {
    console.error(`Missing ${name}. Add it under GitHub repo → Settings → Secrets and variables → Actions.`);
    process.exit(1);
  }
}

async function api(base, token, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // keep text
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → HTTP ${res.status}: ${(json && (json.message || json.error)) || text.slice(0, 200)}`);
  }
  return json;
}

const render = (method, path, body) => api(RENDER_API, RENDER_KEY, method, path, body);
const supabase = (method, path, body) => api(SUPABASE_API, SUPABASE_TOKEN, method, path, body);

async function getService() {
  need(RENDER_KEY, 'RENDER_API_KEY');
  const list = await render('GET', `/services?name=${encodeURIComponent(SERVICE_NAME)}&limit=20`);
  const match = (list || []).map(x => x.service || x).find(s => s.name === SERVICE_NAME);
  if (!match) throw new Error(`Render service "${SERVICE_NAME}" not found for this API key`);
  return match;
}

async function getEnvVars(serviceId) {
  const out = {};
  let cursor = '';
  for (let page = 0; page < 10; page++) {
    const rows = await render('GET', `/services/${serviceId}/env-vars?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
    if (!rows || rows.length === 0) break;
    for (const row of rows) {
      const ev = row.envVar || row;
      out[ev.key] = ev.value;
      mask(ev.value);
    }
    cursor = rows[rows.length - 1].cursor;
    if (!cursor || rows.length < 100) break;
  }
  return out;
}

async function setEnvVar(serviceId, key, payload) {
  await render('PUT', `/services/${serviceId}/env-vars/${encodeURIComponent(key)}`, payload);
  console.log(`  ✓ ${key} updated`);
}

function projectRefFromDatabaseUrl(dbUrl) {
  try {
    const u = new URL(dbUrl);
    const hostMatch = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    if (hostMatch) return hostMatch[1];
    const userMatch = decodeURIComponent(u.username).match(/^postgres\.([a-z0-9]+)$/);
    if (userMatch) return userMatch[1];
  } catch {
    // ignore
  }
  return '';
}

async function findSupabaseProject(preferredRef) {
  need(SUPABASE_TOKEN, 'SUPABASE_ACCESS_TOKEN');
  const projects = (await supabase('GET', '/projects')) || [];
  if (preferredRef) {
    const p = projects.find(x => x.ref === preferredRef || x.id === preferredRef);
    if (p) return p;
    console.log(`  ! Project ${preferredRef} from DATABASE_URL is not in this Supabase account`);
  }
  if (projects.length === 1) return projects[0];
  const named = projects.find(x => /clinic|cliniq/i.test(x.name || ''));
  if (named) return named;
  throw new Error(
    `Could not pick a Supabase project automatically (${projects.length} found: ${projects
      .map(p => p.name)
      .join(', ')}). Set SUPABASE_PROJECT_REF as a repo variable.`
  );
}

async function waitForProjectActive(ref) {
  for (let i = 0; i < 40; i++) {
    const p = await supabase('GET', `/projects/${ref}`);
    if (p?.status === 'ACTIVE_HEALTHY') return p;
    console.log(`  … project status ${p?.status}, waiting`);
    await new Promise(r => setTimeout(r, 15000));
  }
  throw new Error('Supabase project did not become healthy in 10 minutes');
}

async function cmdStatus() {
  const svc = await getService();
  console.log(`Render service: ${svc.name} (${svc.id})`);
  console.log(`  branch=${svc.branch} autoDeploy=${svc.autoDeploy} autoDeployTrigger=${svc.autoDeployTrigger ?? 'n/a'} suspended=${svc.suspended}`);
  const esd = svc.serviceDetails?.envSpecificDetails || {};
  console.log(`  plan=${svc.serviceDetails?.plan} runtime=${svc.serviceDetails?.runtime ?? svc.serviceDetails?.env}`);
  console.log(`  buildCommand="${esd.buildCommand ?? ''}" startCommand="${esd.startCommand ?? ''}"`);
  const deploys = await render('GET', `/services/${svc.id}/deploys?limit=3`);
  for (const row of deploys || []) {
    const d = row.deploy || row;
    console.log(`  deploy ${d.status} commit=${d.commit?.id?.slice(0, 7) ?? '-'} at ${d.finishedAt || d.createdAt}`);
  }
  const env = await getEnvVars(svc.id);
  console.log(`  env vars set: ${Object.keys(env).sort().join(', ')}`);
  if (SUPABASE_TOKEN) {
    const ref = process.env.SUPABASE_PROJECT_REF || projectRefFromDatabaseUrl(env.DATABASE_URL || '');
    const project = await findSupabaseProject(ref);
    console.log(`Supabase project: ${project.name} (${project.ref || project.id}) status=${project.status} region=${project.region}`);
    if (env.DATABASE_URL) {
      const host = (() => {
        try {
          return new URL(env.DATABASE_URL).hostname;
        } catch {
          return 'unparseable';
        }
      })();
      const kind = host.endsWith('pooler.supabase.com') ? 'pooler (IPv4, OK for Render)' : host.startsWith('db.') ? 'direct (IPv6-only, fails on Render)' : 'other';
      console.log(`  DATABASE_URL host type: ${kind}`);
    }
  }
}

async function cmdFixDatabase() {
  const svc = await getService();
  const env = await getEnvVars(svc.id);
  const current = env.DATABASE_URL || '';
  if (!current) throw new Error('DATABASE_URL is not set on Render, so there is no database password to reuse');

  const ref = process.env.SUPABASE_PROJECT_REF || projectRefFromDatabaseUrl(current);
  const project = await findSupabaseProject(ref);
  const projectRef = project.ref || project.id;
  console.log(`Supabase project: ${project.name} (${projectRef}) status=${project.status}`);

  if (project.status === 'INACTIVE') {
    console.log('  Project is paused → restoring');
    await supabase('POST', `/projects/${projectRef}/restore`);
  }
  if (project.status !== 'ACTIVE_HEALTHY') await waitForProjectActive(projectRef);

  // Session pooler (IPv4, port 5432) — Supabase's direct db.<ref>.supabase.co host is IPv6-only
  const poolers = await supabase('GET', `/projects/${projectRef}/config/database/pooler`);
  const pooler = (Array.isArray(poolers) ? poolers : [poolers]).find(p => !p.database_type || p.database_type === 'PRIMARY');
  if (!pooler?.db_host) throw new Error('Supabase did not return a pooler host');

  const oldUrl = new URL(current);
  const password = oldUrl.password; // reused as-is (still percent-encoded)
  if (!password) throw new Error('Existing DATABASE_URL has no password to reuse');
  mask(decodeURIComponent(password));
  const newUrl = `postgresql://${encodeURIComponent(pooler.db_user || `postgres.${projectRef}`)}:${password}@${pooler.db_host}:5432/${pooler.db_name || 'postgres'}`;
  mask(newUrl);
  if (newUrl === current) {
    console.log('  DATABASE_URL already uses the session pooler');
  } else {
    await setEnvVar(svc.id, 'DATABASE_URL', { value: newUrl });
  }

  // Object storage credentials for photos/PDFs
  const keys = (await supabase('GET', `/projects/${projectRef}/api-keys?reveal=true`)) || [];
  const secret =
    keys.find(k => k.type === 'secret' && k.api_key) || keys.find(k => k.name === 'service_role' && k.api_key);
  if (secret) {
    mask(secret.api_key);
    if (env.SUPABASE_SERVICE_ROLE_KEY !== secret.api_key) {
      await setEnvVar(svc.id, 'SUPABASE_SERVICE_ROLE_KEY', { value: secret.api_key });
    }
  } else {
    console.log('  ! No secret/service_role key returned; storage not configured');
  }
  const supabaseUrl = `https://${projectRef}.supabase.co`;
  if (env.SUPABASE_URL !== supabaseUrl) await setEnvVar(svc.id, 'SUPABASE_URL', { value: supabaseUrl });
  if (!env.SESSION_SECRET) await setEnvVar(svc.id, 'SESSION_SECRET', { generateValue: true });

  await cmdDeploy(svc);
}

async function cmdSetAutodeploy(mode) {
  if (!['commit', 'checksPass', 'off'].includes(mode)) throw new Error('mode must be commit | checksPass | off');
  const svc = await getService();
  await render('PATCH', `/services/${svc.id}`, { autoDeployTrigger: mode });
  console.log(`  ✓ autoDeployTrigger = ${mode}`);
}

async function cmdSetEnv(key, value) {
  if (!key || value === undefined) throw new Error('usage: set-env KEY VALUE');
  const svc = await getService();
  await setEnvVar(svc.id, key, { value });
}

async function cmdGenerateEnv(key) {
  if (!key) throw new Error('usage: generate-env KEY');
  const svc = await getService();
  await setEnvVar(svc.id, key, { generateValue: true });
}

async function cmdDeploy(existingSvc, commitId) {
  const svc = existingSvc || (await getService());
  // With a commit SHA (from CI), deploy exactly that commit
  const d = await render('POST', `/services/${svc.id}/deploys`, commitId ? { commitId } : {});
  console.log(`  ✓ deploy started (${d?.id || 'queued'})`);
  const id = d?.id;
  if (!id) return;
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 10000));
    const cur = await render('GET', `/services/${svc.id}/deploys/${id}`);
    if (['live', 'build_failed', 'update_failed', 'canceled', 'deactivated'].includes(cur?.status)) {
      console.log(`  deploy ${cur.status}`);
      if (cur.status !== 'live') process.exitCode = 1;
      return;
    }
  }
  console.log('  deploy still running after 10 minutes');
  process.exitCode = 1;
}

// Change the Render build command (e.g. to use the lockfile: npm ci)
async function cmdSetBuild(buildCommand) {
  if (!buildCommand) throw new Error('give the build command');
  const svc = await getService();
  await render('PATCH', `/services/${svc.id}`, { serviceDetails: { envSpecificDetails: { buildCommand } } });
  console.log(`  ✓ buildCommand = ${buildCommand}`);
}


// Which AI models do the configured keys actually have? (compares with the model names used in server/ai.ts)
async function cmdAiModels() {
  const svc = await getService();
  const env = await getEnvVars(svc.id);
  const fs = await import('node:fs');
  const code = fs.readFileSync(new URL('../server/ai.ts', import.meta.url), 'utf8');
  const used = [...new Set((code.match(/['"`](gemini-[a-z0-9.\-]+)['"`]/g) || []).map(m => m.slice(1, -1)))].sort();
  const keys = (env.GEMINI_API_KEYS || env.GEMINI_API_KEY || '').split(',').map(k => k.trim()).filter(Boolean);
  console.log(`Gemini keys configured: ${keys.length}`);
  if (keys[0]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${keys[0]}`);
    const j = await r.json();
    if (!r.ok) console.log(`  ✗ model list failed: HTTP ${r.status} ${j.error?.message || ''}`);
    const available = new Set((j.models || []).map(m => m.name.replace('models/', '')));
    console.log(`  available (${available.size}): ${[...available].filter(n => n.startsWith('gemini')).sort().join(', ')}`);
    for (const m of used) console.log(`  ${available.has(m) ? '✓' : '✗'} used in code: ${m}${available.has(m) ? '' : '  ← not available to this key'}`);
  }
  const groq = (env.GROQ_API_KEYS || env.GROQ_API_KEY || '').split(',')[0]?.trim();
  console.log(`Groq key configured: ${groq ? 'yes' : 'no'}`);
  if (groq) {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${groq}` } });
    const j = await r.json().catch(() => ({}));
    const ids = (j.data || []).map(m => m.id);
    console.log(`  ${ids.includes('llama-3.3-70b-versatile') ? '✓' : '✗'} llama-3.3-70b-versatile ${r.ok ? '' : `(HTTP ${r.status})`}`);
  }
  console.log(`OpenRouter key configured: ${env.OPENROUTER_API_KEY ? 'yes' : 'no'}`);
}

const [cmd, ...args] = process.argv.slice(2);
const commands = {
  'ai-models': () => cmdAiModels(),
  status: () => cmdStatus(),
  'fix-database': () => cmdFixDatabase(),
  'set-autodeploy': () => cmdSetAutodeploy(args[0]),
  'set-env': () => cmdSetEnv(args[0], args.slice(1).join(' ')),
  'generate-env': () => cmdGenerateEnv(args[0]),
  deploy: () => cmdDeploy(undefined, args[0]),
  'set-build': () => cmdSetBuild(args.join(' '))
};
if (!commands[cmd]) {
  console.error(`Unknown command "${cmd}". Use: ${Object.keys(commands).join(', ')}`);
  process.exit(1);
}
commands[cmd]().catch(err => {
  console.error(`✗ ${err.message}`);
  process.exit(1);
});
