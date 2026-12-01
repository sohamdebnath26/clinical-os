#!/usr/bin/env node
// Smoke test: quick end-to-end check that the main API routes respond correctly.
// Usage:
//   npm run test:smoke                                  (against http://localhost:3000)
//   BASE_URL=https://clinical-os.onrender.com npm run test:smoke
//   SMOKE_WRITE=1 npm run test:smoke                    (also creates + deletes a test patient)
// Read-only by default so it is safe to run against the live site.

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const WRITE = process.env.SMOKE_WRITE === '1';
const DOCTOR = { email: 'demo@clinicalos.med', password: 'Demo@1234' };
const RECEPTIONIST = { email: 'receptionist@clinicalos.med', password: 'Demo@1234' };

let passed = 0;
let failed = 0;

async function call(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response (e.g. HTML)
  }
  return { status: res.status, json, text };
}

async function check(name, fn) {
  const start = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name} (${Date.now() - start}ms)`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

function expectStatus(r, status) {
  expect(r.status === status, `expected HTTP ${status}, got ${r.status}: ${r.text.slice(0, 200)}`);
}

async function login(creds) {
  const r = await call('POST', '/api/auth/login', { body: creds });
  expectStatus(r, 200);
  expect(r.json?.token, 'login response has no token');
  return r.json.token;
}

async function main() {
  console.log(`Smoke testing ${BASE_URL}${WRITE ? ' (with writes)' : ''}\n`);

  await check('GET /api/health', async () => {
    const r = await call('GET', '/api/health');
    expectStatus(r, 200);
    expect(r.json?.status === 'ok', 'health status is not ok');
  });

  await check('GET / serves the app HTML', async () => {
    const r = await call('GET', '/');
    expectStatus(r, 200);
    expect(r.text.includes('<div id="root">'), 'index.html root element missing');
  });

  await check('Protected route rejects missing token', async () => {
    const r = await call('GET', '/api/patients');
    expectStatus(r, 401);
  });

  await check('Login rejects wrong password', async () => {
    const r = await call('POST', '/api/auth/login', {
      body: { email: DOCTOR.email, password: 'wrong-password' }
    });
    expectStatus(r, 401);
  });

  let token = '';
  await check('Doctor login', async () => {
    token = await login(DOCTOR);
  });
  if (!token) {
    console.log('\nCannot continue without a doctor session.');
    return;
  }

  await check('GET /api/auth/me', async () => {
    const r = await call('GET', '/api/auth/me', { token });
    expectStatus(r, 200);
    expect(r.json?.doctor?.email === DOCTOR.email, 'wrong doctor returned');
  });

  let patients = [];
  await check('GET /api/patients', async () => {
    const r = await call('GET', '/api/patients', { token });
    expectStatus(r, 200);
    expect(Array.isArray(r.json?.patients), 'patients is not an array');
    patients = r.json.patients;
  });

  await check('No two patients share a patient code', async () => {
    const codes = patients.map(p => p.patientCode).filter(Boolean);
    const dups = codes.filter((c, i) => codes.indexOf(c) !== i);
    expect(dups.length === 0, `duplicate codes: ${[...new Set(dups)].join(', ')}`);
  });

  const readRoutes = [
    '/api/appointments',
    '/api/prescriptions',
    '/api/formulary',
    '/api/dashboard/stats',
    '/api/dashboard/revenue',
    '/api/subscription',
    '/api/staff',
    '/api/audit/verify',
    '/api/clinic/cloud-status'
  ];
  for (const route of readRoutes) {
    await check(`GET ${route}`, async () => {
      const r = await call('GET', route, { token });
      expectStatus(r, 200);
      if (route === '/api/clinic/cloud-status') {
        const c = r.json || {};
        console.log(
          `      cloud DB configured=${c.configured} connected=${c.connected} storage=${c.supabaseStorageConfigured}`
        );
        if (c.error) {
          // Only print a coarse category: CI logs are public, so never print hosts/users
          const e = String(c.error);
          const kinds = ['ENETUNREACH', 'ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'timeout', 'password authentication',
            'SSL', 'self-signed', 'Tenant or user not found', 'does not exist', 'too many', 'Invalid URL', 'EHOSTUNREACH'];
          const hit = kinds.filter(k => e.toLowerCase().includes(k.toLowerCase()));
          console.log(`      cloud DB error type: ${hit.length ? hit.join(', ') : 'other (' + e.length + ' chars)'}`);
        }
      }
    });
  }

  if (patients[0]?.id) {
    const pid = encodeURIComponent(patients[0].id);
    for (const sub of ['', '/consultations', '/timeline', '/images', '/prescriptions', '/reports']) {
      await check(`GET /api/patients/:id${sub}`, async () => {
        const r = await call('GET', `/api/patients/${pid}${sub}`, { token });
        expectStatus(r, 200);
      });
    }
  }

  // ---- Audit fixes (30 Nov 2026), read-only ----
  const istDay = offsetDays => new Date(Date.now() + (5.5 * 3600 + offsetDays * 86400) * 1000).toISOString().slice(0, 10);
  const ageFromDob = dob => {
    const [y, m, d] = dob.split('-').map(Number);
    const t = istDay(0).split('-').map(Number);
    return t[0] - y - (t[1] < m || (t[1] === m && t[2] < d) ? 1 : 0);
  };
  await check('Unknown API path returns JSON 404', async () => {
    const r = await call('GET', '/api/this-route-does-not-exist');
    expectStatus(r, 404);
    expect(r.json?.error, 'expected a JSON error body');
  });
  await check('robots.txt blocks search indexing', async () => {
    const r = await call('GET', '/robots.txt');
    expectStatus(r, 200);
    expect(/Disallow:\s*\/\s*$/m.test(r.text), 'robots.txt does not disallow /');
  });
  await check('Patient ages match date of birth (also on appointments)', async () => {
    const patients = (await call('GET', '/api/patients', { token })).json?.patients || [];
    for (const p of patients) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(p.dateOfBirth || '')) {
        expect(p.age === ageFromDob(p.dateOfBirth), `${p.patientCode}: age ${p.age} but DOB ${p.dateOfBirth}`);
      }
    }
    const ages = new Map(patients.map(p => [p.id, p.age]));
    const appts = (await call('GET', '/api/appointments', { token })).json?.appointments || [];
    for (const a of appts) {
      if (ages.has(a.patientId) && a.patientAge !== undefined) {
        expect(a.patientAge === ages.get(a.patientId), `appointment ${a.id}: age ${a.patientAge} vs patient ${ages.get(a.patientId)}`);
        const pat = patients.find(x => x.id === a.patientId);
        expect(!a.patientName || a.patientName === pat.fullName, `appointment ${a.id}: name "${a.patientName}" vs patient "${pat.fullName}"`);
      }
    }
  });
  await check('Follow-ups due counts only open follow-ups (overdue or next 7 days)', async () => {
    const stats = (await call('GET', '/api/dashboard/stats', { token })).json?.stats;
    const appts = (await call('GET', '/api/appointments', { token })).json?.appointments || [];
    const limit = istDay(7);
    const expected = appts.filter(
      a => a.type === 'follow_up' && a.date && a.date <= limit && ['scheduled', 'checked_in'].includes(a.status)
    ).length;
    expect(stats?.followUpsDue === expected, `followUpsDue ${stats?.followUpsDue}, expected ${expected}`);
  });

  // ---- Speed fixes (30 Nov 2026), read-only ----
  await check('Login page does not preload PDF code; build files cached for a year', async () => {
    const html = (await call('GET', '/')).text;
    expect(!/modulepreload[^>]*(pdf|jspdf|html2canvas)/i.test(html), 'index.html preloads PDF code');
    const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    expect(asset, 'no entry script found in index.html');
    const res = await fetch(`${BASE_URL}${asset}`);
    const cc = res.headers.get('cache-control') || '';
    expect(/max-age=31536000/.test(cc) && /immutable/.test(cc), `entry script Cache-Control is "${cc}"`);
  });
  await check('Page addresses (/patients/<id>, /revenue) serve the app', async () => {
    for (const path of ['/revenue', '/patients/some-id']) {
      const r = await call('GET', path);
      expectStatus(r, 200);
      expect(/<div id="root">/.test(r.text), `${path} did not return the app page`);
    }
  });

  await check('Receptionist is blocked from clinical routes', async () => {
    const recToken = await login(RECEPTIONIST);
    const r = await call('GET', '/api/prescriptions', { token: recToken });
    expectStatus(r, 403);
  });

  if (WRITE) {
    let createdId = '';
    await check('POST /api/patients (create test patient)', async () => {
      const r = await call('POST', '/api/patients', {
        token,
        body: {
          fullName: `Smoke Test ${Date.now()}`,
          age: 30,
          gender: 'Other',
          mobile: `9${String(Date.now()).slice(-9)}`,
          forceCreate: true
        }
      });
      expectStatus(r, 201);
      createdId = r.json?.patient?.id;
      expect(createdId, 'created patient has no id');
    });
    if (createdId) {
      const pid = encodeURIComponent(createdId);
      await check('New patient has no invented vitals', async () => {
        const r = await call('GET', `/api/patients/${pid}/vitals`, { token });
        expectStatus(r, 200);
        expect(Array.isArray(r.json?.vitals) && r.json.vitals.length === 0, 'expected empty vitals');
      });
      await check('Vitals are saved on the server (invalid rows dropped)', async () => {
        const r = await call('PUT', `/api/patients/${pid}/vitals`, {
          token,
          body: {
            vitals: [
              { id: 'v1', date: '2026-01-10', weightKg: 70.04, heightCm: 175 },
              { id: 'bad', date: 'not-a-date', weightKg: 70, heightCm: 175 },
              { id: 'bad2', date: '2026-01-11', weightKg: -5, heightCm: 175 }
            ]
          }
        });
        expectStatus(r, 200);
        const back = await call('GET', `/api/patients/${pid}/vitals`, { token });
        expect(back.json?.vitals?.length === 1 && back.json.vitals[0].weightKg === 70, 'vitals not persisted correctly');
      });
      await check('Another clinic cannot see this patient or its vitals', async () => {
        // A freshly registered (non-demo) clinic must not see another clinic's patients
        const other = await call('POST', '/api/auth/register', {
          body: { name: 'Dr. Isolation Test', email: `isolation.${Date.now()}@example.com`, password: 'Isolation#123' }
        });
        expectStatus(other, 201);
        const r = await call('GET', `/api/patients/${pid}/vitals`, { token: other.json.token });
        expectStatus(r, 404);
        const list = await call('GET', '/api/patients', { token: other.json.token });
        expect(!(list.json?.patients || []).some(p => p.id === createdId), 'patient visible to another clinic');
      });
      await check('New doctor gets no invented registration number or phone', async () => {
        const r = await call('POST', '/api/auth/register', {
          body: { name: 'Dr. Fresh Signup', email: `fresh.${Date.now()}@example.com`, password: 'Fresh#12345' }
        });
        expectStatus(r, 201);
        const d = r.json?.doctor || {};
        expect(!d.registrationNumber, `registration number invented: ${d.registrationNumber}`);
        expect(!/555|98765/.test(String(d.phone || '')), `phone invented: ${d.phone}`);
      });
      await check('Patient codes stay unique (duplicate code is replaced)', async () => {
        const first = await call('GET', `/api/patients/${pid}`, { token });
        const code = first.json?.patient?.patientCode;
        const dup = await call('POST', '/api/patients', {
          token,
          body: { fullName: `Smoke Dup ${Date.now()}`, age: 31, gender: 'Other', mobile: `8${String(Date.now()).slice(-9)}`, patientCode: code, forceCreate: true }
        });
        expectStatus(dup, 201);
        const dupId = dup.json?.patient?.id;
        const dupCode = dup.json?.patient?.patientCode;
        if (dupId) await call('DELETE', `/api/patients/${encodeURIComponent(dupId)}`, { token });
        expect(code && dupCode && dupCode !== code, `duplicate code ${dupCode} was accepted`);
      });
      await check('Age is calculated from date of birth, not the typed age', async () => {
        const r = await call('PUT', `/api/patients/${pid}`, { token, body: { dateOfBirth: '2000-01-15', age: 99 } });
        expect(r.status < 400, `update failed with HTTP ${r.status}`);
        const back = await call('GET', `/api/patients/${pid}`, { token });
        expect(back.json?.patient?.age === ageFromDob('2000-01-15'), `age ${back.json?.patient?.age}`);
      });
      await check('AI failure never returns an invented image result', async () => {
        const tinySkinPng =
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
        const r = await call('POST', '/api/ai/analyze-image', {
          token,
          body: { imageBase64: tinySkinPng, mimeType: 'image/png', patientId: pid }
        });
        if (r.status >= 500) {
          expect(/unavailable/i.test(r.json?.error || ''), `unexpected error: ${r.json?.error}`);
          expect(!r.json?.analysis, 'an analysis was returned together with an error');
        }
      });
      await check('Opening New Consultation twice reuses the empty draft', async () => {
        const a = await call('POST', '/api/consultations', { token, body: { patientId: createdId } });
        const b = await call('POST', '/api/consultations', { token, body: { patientId: createdId } });
        expect(a.status === 201 && b.status === 201, `HTTP ${a.status}/${b.status}`);
        expect(a.json?.consultation?.id && a.json.consultation.id === b.json?.consultation?.id, 'a second empty draft was created');
      });
      await check('DELETE /api/patients/:id (remove test patient)', async () => {
        const r = await call('DELETE', `/api/patients/${encodeURIComponent(createdId)}`, { token });
        expectStatus(r, 200);
      });
    }
  }

  // ---- Security regression checks ----
  await check('Cloud DB cannot be repointed from inside the app', async () => {
    const r = await call('POST', '/api/clinic/cloud-connect', {
      token,
      body: { databaseUrl: 'postgresql://attacker:x@127.0.0.1:1/x' }
    });
    expectStatus(r, 403);
  });

  await check('Session token in URL (?token=) is not accepted', async () => {
    const r = await call('GET', `/api/patients?token=${encodeURIComponent(token)}`);
    expectStatus(r, 401);
  });

  await check('Tampered session token is rejected', async () => {
    const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    const r = await call('GET', '/api/auth/me', { token: tampered });
    expectStatus(r, 401);
  });

  await check('Unsigned WhatsApp webhook is rejected', async () => {
    const r = await call('POST', '/api/whatsapp/webhook', {
      body: { entry: [{ changes: [{ value: { messages: [{ from: '919999999999', text: { body: 'smoke' } }] } }] }] }
    });
    expect(r.status === 401 || r.status === 503, `expected 401/503, got ${r.status}`);
  });

  await check('Google sign-in rejects unverifiable ID tokens', async () => {
    const r = await call('POST', '/api/auth/google', { body: { idToken: 'not-a-real-token' } });
    expect(r.status === 401 || r.status === 501, `expected 401/501, got ${r.status}`);
  });

  await check('Logout revokes the token', async () => {
    const r = await call('POST', '/api/auth/logout', { token });
    expect(r.status < 400, `logout failed with HTTP ${r.status}`);
    const after = await call('GET', '/api/auth/me', { token });
    expectStatus(after, 401);
    const restore = await call('POST', '/api/auth/restore', { token });
    expectStatus(restore, 401);
  });

  if (process.env.SMOKE_REVOKED_TOKEN) {
    await check('Token revoked before a restart stays revoked', async () => {
      const r = await call('GET', '/api/auth/me', { token: process.env.SMOKE_REVOKED_TOKEN });
      expectStatus(r, 401);
    });
  }
  if (process.env.SMOKE_TOKEN_OUT) {
    const fs = await import('node:fs');
    fs.writeFileSync(process.env.SMOKE_TOKEN_OUT, token);
  }
}

main()
  .catch(err => {
    failed++;
    console.error('Smoke test crashed:', err);
  })
  .finally(() => {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  });
