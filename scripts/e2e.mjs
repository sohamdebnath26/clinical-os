// Browser end-to-end test: login → patients → patient profile → new consultation → sign.
// Writes data, so it only runs against a local server.  Usage: npm run test:e2e
// Optional: BASE_URL (default http://localhost:3000), CHROME_PATH (use an installed Chrome).
import { chromium } from '@playwright/test';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const DOCTOR = { email: 'demo@clinicalos.med', password: 'Demo@1234' };
const PATIENT_CODE = 'P-24618';
const DIAGNOSIS = 'Acne vulgaris';

if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE_URL)) {
  console.error(`Refusing to run the e2e test against ${BASE_URL} (it writes data). Use a local server.`);
  process.exit(1);
}

let passed = 0;
let failed = 0;
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name} (${Date.now() - t}ms)`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message.split('\n')[0] : err}`);
    throw err;
  }
}

async function api(path, token) {
  const r = await fetch(`${BASE_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json();
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));

console.log(`E2E browser test against ${BASE_URL}`);
try {
  const login = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DOCTOR)
  }).then(r => r.json());
  const token = login.token;
  const patients = await api('/api/patients', token);
  const patient = (patients.patients || patients).find(p => JSON.stringify(p).includes(PATIENT_CODE));
  if (!patient) throw new Error(`demo patient ${PATIENT_CODE} not found`);
  const before = await api(`/api/patients/${patient.id}/consultations`, token);
  const signedBefore = (before.consultations || before).filter(c => c.status === 'signed').length;

  await step('Doctor logs in', async () => {
    await page.goto(`${BASE_URL}/`);
    await page.fill('input[type=email]', DOCTOR.email);
    await page.fill('input[type=password]', DOCTOR.password);
    await page.click('button[type=submit]');
    await page.getByText(/Good (morning|afternoon|evening)/).waitFor();
  });

  await step('Patients list shows demo patient', async () => {
    await page.getByRole('button', { name: /^Patients$/ }).first().click();
    await page.locator('tr', { hasText: PATIENT_CODE }).waitFor();
  });

  await step('Patient profile opens', async () => {
    await page.locator('tr', { hasText: PATIENT_CODE }).locator('td').first().click();
    await page.getByRole('button', { name: 'New Consultation' }).waitFor();
  });

  await step('Consultation modal opens and diagnosis can be added', async () => {
    await page.getByRole('button', { name: 'New Consultation' }).click();
    await page.getByRole('button', { name: DIAGNOSIS, exact: true }).click();
  });

  await step('Consultation is signed', async () => {
    await page.getByRole('button', { name: '5. Review & Sign' }).click();
    await page.getByRole('button', { name: 'Sign & finish' }).click();
    await page.getByText('Consultation signed and saved').waitFor();
  });

  await step('Server stored the signed consultation with the diagnosis', async () => {
    const after = await api(`/api/patients/${patient.id}/consultations`, token);
    const signed = (after.consultations || after).filter(c => c.status === 'signed');
    if (signed.length !== signedBefore + 1) throw new Error(`signed count ${signedBefore} -> ${signed.length}`);
    if (!signed.some(c => JSON.stringify(c.diagnosis || c.diagnoses || '').includes(DIAGNOSIS))) {
      throw new Error('signed consultation has no diagnosis');
    }
  });

  await step('No JavaScript errors in the page', async () => {
    if (pageErrors.length) throw new Error(pageErrors.join(' | '));
  });
} catch {
  await page.screenshot({ path: 'e2e-failure.png', fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
