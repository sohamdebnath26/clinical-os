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
      await check('DELETE /api/patients/:id (remove test patient)', async () => {
        const r = await call('DELETE', `/api/patients/${encodeURIComponent(createdId)}`, { token });
        expectStatus(r, 200);
      });
    }
  }

  await check('Logout', async () => {
    const r = await call('POST', '/api/auth/logout', { token });
    expect(r.status < 400, `logout failed with HTTP ${r.status}`);
  });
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
