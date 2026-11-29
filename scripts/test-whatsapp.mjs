#!/usr/bin/env node
// End-to-end test of the WhatsApp pipeline against a fake Meta Graph API.
// Starts: a mock Graph API (port 4555) + the built server (port 3100) pointed at it.
// Usage: npm run build && node scripts/test-whatsapp.mjs

import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GRAPH_PORT = 4555;
const APP_PORT = 3100;
const APP = `http://localhost:${APP_PORT}`;
const PLATFORM_SECRET = 'platform-app-secret';
const CLINIC_B_SECRET = 'clinic-b-own-app-secret';

// ---------------- fake Meta Graph API ----------------
const sent = []; // messages the app asked Meta to send
const numbers = {
  '111111111111': { display_phone_number: '+91 90000 11111', verified_name: 'Clinic A Skin', token: 'token-a' },
  '222222222222': { display_phone_number: '+91 90000 22222', verified_name: 'Clinic B Derma', token: 'token-b' }
};
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

const graph = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean); // [v21.0, id, edge?]
    const auth = req.headers.authorization || '';
    const send = (code, obj, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type });
      res.end(type === 'application/json' ? JSON.stringify(obj) : obj);
    };
    if (parts[0] === 'media-file') return send(200, PNG, 'image/png');
    const [, id, edge] = parts;
    const num = numbers[id];
    if (num && !edge && req.method === 'GET') {
      if (auth !== `Bearer ${num.token}`) return send(401, { error: { code: 190, message: 'Invalid OAuth access token' } });
      return send(200, { display_phone_number: num.display_phone_number, verified_name: num.verified_name, quality_rating: 'GREEN' });
    }
    if (num && edge === 'messages' && req.method === 'POST') {
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      if (body.status === 'read') return send(200, { success: true });
      if (body.to === '919999999999') return send(400, { error: { code: 131030, message: 'Recipient not in allowed list' } });
      const mid = `wamid.${crypto.randomBytes(6).toString('hex')}`;
      sent.push({ from: id, ...body, mid });
      return send(200, { messages: [{ id: mid }] });
    }
    if (num && edge === 'media' && req.method === 'POST') return send(200, { id: 'uploaded-media-1' });
    if (id === '333333333333' && edge === 'message_templates') {
      return send(200, {
        data: [
          { name: 'clinic_message', language: 'en', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hello {{1}}, message from {{2}}: {{3}}' }] },
          { name: 'report_ready', language: 'en', status: 'PENDING', components: [{ type: 'BODY', text: 'x' }] }
        ]
      });
    }
    if (id === 'inbound-media-1' && req.method === 'GET') {
      return send(200, { url: `http://localhost:${GRAPH_PORT}/media-file/1`, mime_type: 'image/png', file_size: PNG.length });
    }
    send(404, { error: { code: 100, message: `Unknown path ${url.pathname}` } });
  });
});

// ---------------- helpers ----------------
let passed = 0;
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
async function call(method, p, { token, body, headers } = {}) {
  const r = await fetch(APP + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function webhookBody(phoneNumberId, { messages = [], statuses = [], contacts = [] }) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneNumberId, display_phone_number: 'x' }, contacts, messages, statuses } }] }]
  });
}
const sign = (raw, secret) => `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
async function postWebhook(raw, secret) {
  return call('POST', '/api/whatsapp/webhook', { body: raw, headers: secret ? { 'X-Hub-Signature-256': sign(raw, secret) } : {} });
}
async function threadFor(token, phoneLast10) {
  const r = await call('GET', '/api/whatsapp/threads', { token });
  return (r.json?.threads || []).find(t => (t.phone || '').replace(/\D/g, '').endsWith(phoneLast10));
}
async function register(name) {
  const r = await call('POST', '/api/auth/register', {
    body: { name, email: `${name.replace(/\W/g, '').toLowerCase()}.${Date.now()}@example.com`, password: 'Clinic#12345', clinicName: name }
  });
  expect(r.status === 201, `register ${name}: ${r.status} ${r.text}`);
  return r.json.token;
}

// ---------------- run ----------------
await new Promise(r => graph.listen(GRAPH_PORT, r));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cos-wa-'));
const app = spawn('node', ['dist-server/server.mjs'], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(APP_PORT),
    DATA_DIR: dataDir,
    DATABASE_URL: '',
    SESSION_SECRET: 'test-session-secret-0123456789',
    WHATSAPP_GRAPH_BASE: `http://localhost:${GRAPH_PORT}`,
    WHATSAPP_APP_SECRET: PLATFORM_SECRET,
    WHATSAPP_VERIFY_TOKEN: 'platform-verify',
    WHATSAPP_ACCESS_TOKEN: '',
    REMINDER_INTERVAL_MS: '1000'
  },
  stdio: ['ignore', 'pipe', 'pipe']
});
let appLog = '';
app.stdout.on('data', d => (appLog += d));
app.stderr.on('data', d => (appLog += d));
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(`${APP}/api/health`)).ok) break;
  } catch {}
  await sleep(200);
}

try {
  console.log('WhatsApp pipeline test (fake Meta API)\n');
  const tokA = await register('Clinic A Skin');
  const tokB = await register('Clinic B Derma');

  await check('Clinic A cannot connect with a wrong token', async () => {
    const r = await call('PUT', '/api/clinic/whatsapp', { token: tokA, body: { phoneNumberId: '111111111111', accessToken: 'wrong' } });
    expect(r.status === 400 && /invalid|expired/i.test(r.json?.error || ''), `${r.status} ${r.text}`);
  });

  await check('Clinic A connects its number (verified with Meta)', async () => {
    const r = await call('PUT', '/api/clinic/whatsapp', { token: tokA, body: { phoneNumberId: '111111111111', wabaId: '333333333333', accessToken: 'token-a' } });
    expect(r.status === 200 && r.json.whatsapp.connected && r.json.whatsapp.displayPhone === '+91 90000 11111', r.text);
    expect(!JSON.stringify(r.json).includes('token-a'), 'access token leaked in response');
  });

  await check('Clinic B connects its own number + own app secret', async () => {
    const r = await call('PUT', '/api/clinic/whatsapp', { token: tokB, body: { phoneNumberId: '222222222222', accessToken: 'token-b', appSecret: CLINIC_B_SECRET } });
    expect(r.status === 200 && r.json.whatsapp.connected && r.json.whatsapp.hasOwnAppSecret, r.text);
  });

  await check('Same number cannot be connected by another clinic', async () => {
    const r = await call('PUT', '/api/clinic/whatsapp', { token: tokB, body: { phoneNumberId: '111111111111', accessToken: 'token-a' } });
    expect(r.status === 409, `${r.status} ${r.text}`);
  });

  await check('Webhook verification accepts a clinic verify token', async () => {
    const cfg = await call('GET', '/api/clinic/whatsapp', { token: tokB });
    const vt = cfg.json.whatsapp.verifyToken;
    const r = await fetch(`${APP}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${vt}&hub.challenge=42`);
    expect(r.status === 200 && (await r.text()) === '42', 'challenge not echoed');
    const bad = await fetch(`${APP}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42`);
    expect(bad.status === 403, 'bad verify token accepted');
  });

  // Patient P messages BOTH clinics from the same phone
  const P = '919812345678';
  const msgA = webhookBody('111111111111', { contacts: [{ wa_id: P, profile: { name: 'Riya' } }], messages: [{ id: 'wamid.in.A1', from: P, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Hi Clinic A, rash is worse' } }] });
  const msgB = webhookBody('222222222222', { contacts: [{ wa_id: P, profile: { name: 'Riya' } }], messages: [{ id: 'wamid.in.B1', from: P, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Hello Clinic B' } }] });

  await check('Unsigned / wrongly signed webhooks are rejected', async () => {
    expect((await postWebhook(msgA, null)).status === 401, 'unsigned accepted');
    expect((await postWebhook(msgA, 'wrong-secret')).status === 401, 'wrong signature accepted');
  });

  await check('Incoming messages are routed to the clinic that owns the number', async () => {
    expect((await postWebhook(msgA, PLATFORM_SECRET)).status === 200, 'A webhook failed');
    expect((await postWebhook(msgB, CLINIC_B_SECRET)).status === 200, 'B webhook (own secret) failed');
    await sleep(400);
    const tA = await threadFor(tokA, '9812345678');
    const tB = await threadFor(tokB, '9812345678');
    expect(tA && tB && tA.id !== tB.id, 'expected one separate thread per clinic');
    expect(tA.messages.some(m => m.text.includes('Clinic A')) && !tA.messages.some(m => m.text.includes('Clinic B')), 'clinic A thread mixed');
    expect(tB.messages.some(m => m.text.includes('Clinic B')) && !tB.messages.some(m => m.text.includes('Clinic A')), 'clinic B thread mixed');
    expect(tA.lastInboundAt, '24h window not opened');
  });

  await check('Meta retries do not duplicate messages', async () => {
    await postWebhook(msgA, PLATFORM_SECRET);
    await sleep(300);
    const tA = await threadFor(tokA, '9812345678');
    expect(tA.messages.filter(m => m.waMessageId === 'wamid.in.A1').length === 1, 'duplicate inbound message');
  });

  let outId;
  await check('Reply inside the 24h window is sent from the clinic number', async () => {
    const tA = await threadFor(tokA, '9812345678');
    const before = sent.length;
    const r = await call('POST', '/api/inbox/send-message', { token: tokA, body: { threadId: tA.id, recipientMobile: P, messageText: 'Please send a photo of the rash.' } });
    expect(r.status === 200 && r.json.dispatch.deliveryMode === 'cloud_api', `${r.status} ${r.text}`);
    const m = sent[before];
    expect(m && m.from === '111111111111' && m.to === P && m.type === 'text' && !m.text.body.includes('replyToken'), 'wrong outgoing payload');
    outId = m.mid;
  });

  await check('Delivery ticks update (and never go backwards)', async () => {
    const st = s => webhookBody('111111111111', { statuses: [{ id: outId, status: s, recipient_id: P, timestamp: '1' }] });
    await postWebhook(st('read'), PLATFORM_SECRET);
    await postWebhook(st('delivered'), PLATFORM_SECRET);
    await sleep(300);
    const tA = await threadFor(tokA, '9812345678');
    const m = tA.messages.find(x => x.waMessageId === outId);
    expect(m && m.deliveryStatus === 'read', `status is ${m?.deliveryStatus}`);
  });

  await check('Inbound photo is downloaded and stored', async () => {
    const raw = webhookBody('111111111111', { messages: [{ id: 'wamid.in.A2', from: P, timestamp: String(Math.floor(Date.now() / 1000)), type: 'image', image: { id: 'inbound-media-1', mime_type: 'image/png', caption: 'day 3' } }] });
    await postWebhook(raw, PLATFORM_SECRET);
    await sleep(500);
    const tA = await threadFor(tokA, '9812345678');
    const m = tA.messages.find(x => x.waMessageId === 'wamid.in.A2');
    expect(m && m.media?.url?.startsWith('/api/media/'), 'media not stored');
    const img = await fetch(APP + m.media.url, { headers: { Authorization: `Bearer ${tokA}` } });
    expect(img.ok, `media fetch ${img.status}`);
  });

  const NEW = '919870000001';
  await check('Outside the 24h window free text is refused (template required)', async () => {
    const r = await call('POST', '/api/inbox/send-message', { token: tokA, body: { recipientMobile: NEW, patientName: 'New Patient', messageText: 'Hello!' } });
    expect(r.status === 409 && r.json.code === 'WINDOW_CLOSED', `${r.status} ${r.text}`);
  });

  await check('Approved templates are listed', async () => {
    const r = await call('GET', '/api/whatsapp/templates', { token: tokA });
    expect(r.status === 200 && r.json.templates.length === 1 && r.json.templates[0].name === 'clinic_message' && r.json.templates[0].paramCount === 3, `${r.status} ${r.text}`);
  });

  await check('Template message starts a new conversation', async () => {
    const before = sent.length;
    const r = await call('POST', '/api/inbox/send-message', {
      token: tokA,
      body: { recipientMobile: NEW, patientName: 'New Patient', messageText: 'x', template: { name: 'clinic_message', language: 'en', bodyParams: ['New Patient', 'Clinic A', 'Your report is ready'], previewText: 'Hello New Patient, message from Clinic A: Your report is ready' } }
    });
    expect(r.status === 200, `${r.status} ${r.text}`);
    const m = sent[before];
    expect(m && m.type === 'template' && m.template.name === 'clinic_message' && m.template.components[0].parameters.length === 3, 'template payload wrong');
  });

  await check('Meta errors are shown, not hidden', async () => {
    const r = await call('POST', '/api/inbox/send-message', {
      token: tokA,
      body: { recipientMobile: '919999999999', patientName: 'Blocked', messageText: 'x', template: { name: 'clinic_message', language: 'en', bodyParams: ['a', 'b', 'c'] } }
    });
    expect(r.status === 502 && /allowed/i.test(r.json?.error || ''), `${r.status} ${r.text}`);
  });

  await check('STOP opts the patient out; sending is blocked', async () => {
    const raw = webhookBody('111111111111', { messages: [{ id: 'wamid.in.A3', from: P, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'STOP' } }] });
    await postWebhook(raw, PLATFORM_SECRET);
    await sleep(300);
    const tA = await threadFor(tokA, '9812345678');
    const r = await call('POST', '/api/inbox/send-message', { token: tokA, body: { threadId: tA.id, recipientMobile: P, messageText: 'Are you there?' } });
    expect(r.status === 409 && r.json.code === 'OPTED_OUT', `${r.status} ${r.text}`);
  });

  // ---------- automatic appointment reminders + patient replies ----------
  const Q = '919811112222';
  const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000);
  const fmt12 = d => {
    let h = d.getUTCHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${ap}`;
  };
  const remindersTo = to => sent.filter(m => m.to === to && m.type === 'template' && m.template?.name === 'appointment_reminder');
  let qPatientId;
  let soonApptId;
  await check('Reminder is sent automatically ~2h before an appointment', async () => {
    const pr = await call('POST', '/api/patients', { token: tokA, body: { fullName: 'Asha Remind', age: 30, gender: 'Female', mobile: '9811112222' } });
    expect(pr.status === 200 || pr.status === 201, `patient ${pr.status} ${pr.text}`);
    qPatientId = (pr.json.patient || pr.json).id;
    const at = new Date(istNow().getTime() + 60 * 60 * 1000); // in 1 hour (IST clock)
    const ar = await call('POST', '/api/appointments', { token: tokA, body: { patientId: qPatientId, date: at.toISOString().slice(0, 10), time: fmt12(at) } });
    expect(ar.status === 201, `appointment ${ar.status} ${ar.text}`);
    soonApptId = ar.json.appointment.id;
    for (let i = 0; i < 20 && remindersTo(Q).length === 0; i++) await sleep(250);
    expect(remindersTo(Q).length === 1, `expected 1 reminder, got ${remindersTo(Q).length}`);
    expect(remindersTo(Q)[0].from === '111111111111', 'reminder not sent from clinic A number');
  });

  await check('Automatic reminder is not repeated', async () => {
    await sleep(2500);
    expect(remindersTo(Q).length === 1, `reminder repeated: ${remindersTo(Q).length}`);
    const r = await call('GET', `/api/appointments?patientId=${qPatientId}`, { token: tokA });
    const a = r.json.appointments.find(x => x.id === soonApptId);
    expect(a.reminder2hSentAt && a.reminderSentAt, 'reminder flags not stored');
  });

  const reply = (id, body) =>
    webhookBody('111111111111', { contacts: [{ wa_id: Q, profile: { name: 'Asha' } }], messages: [{ id, from: Q, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] });

  await check('Patient replying CONFIRM confirms the appointment + gets an automatic reply', async () => {
    expect((await postWebhook(reply('wamid.in.Q1', 'Confirm'), PLATFORM_SECRET)).status === 200, 'webhook failed');
    await sleep(600);
    const r = await call('GET', `/api/appointments?patientId=${qPatientId}`, { token: tokA });
    const a = r.json.appointments.find(x => x.id === soonApptId);
    expect(a.patientResponse === 'confirmed' && a.status === 'scheduled', `response=${a.patientResponse} status=${a.status}`);
    expect(sent.some(m => m.to === Q && m.type === 'text' && /confirmed/i.test(m.text?.body || '')), 'no automatic confirmation reply');
  });

  await check('Patient replying RESCHEDULE flags the appointment for the clinic', async () => {
    expect((await postWebhook(reply('wamid.in.Q2', 'RESCHEDULE please'), PLATFORM_SECRET)).status === 200, 'webhook failed');
    await sleep(600);
    const r = await call('GET', `/api/appointments?patientId=${qPatientId}`, { token: tokA });
    const a = r.json.appointments.find(x => x.id === soonApptId);
    expect(a.patientResponse === 'reschedule_requested', `response=${a.patientResponse}`);
    const t = await threadFor(tokA, '9811112222');
    expect(/reschedule/i.test(t.statusLabel || ''), `thread label: ${t.statusLabel}`);
  });

  await check('Changing the appointment time resets reminders', async () => {
    const r = await call('PUT', `/api/appointments/${soonApptId}`, { token: tokA, body: { time: '11:59 PM', date: '2099-01-01' } });
    expect(r.status === 200 && !r.json.appointment.patientResponse && !r.json.appointment.reminderSentAt, r.text);
  });

  await check('Day-before reminder only between 9am and 8pm IST', async () => {
    const tomorrow = new Date(istNow().getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    const before = remindersTo(Q).length;
    const ar = await call('POST', '/api/appointments', { token: tokA, body: { patientId: qPatientId, date: tomorrow, time: '11:00 AM' } });
    expect(ar.status === 201, ar.text);
    await sleep(2500);
    const hour = istNow().getUTCHours();
    const expected = hour >= 9 && hour < 20 ? 1 : 0;
    expect(remindersTo(Q).length - before === expected, `IST hour ${hour}: expected ${expected} new, got ${remindersTo(Q).length - before}`);
  });

  await check('Clinic B cannot see clinic A threads', async () => {
    const r = await call('GET', '/api/whatsapp/threads', { token: tokB });
    expect(!(r.json.threads || []).some(t => (t.messages || []).some(m => /Clinic A|rash/.test(m.text))), 'cross-clinic leak');
  });

  await check('Disconnecting falls back to manual WhatsApp mode', async () => {
    await call('DELETE', '/api/clinic/whatsapp', { token: tokB });
    const r = await call('POST', '/api/inbox/send-message', { token: tokB, body: { recipientMobile: P, messageText: 'Manual hello' } });
    expect(r.status === 200 && r.json.dispatch.deliveryMode === 'whatsapp_gateway' && r.json.whatsappUrl.startsWith('https://wa.me/'), `${r.status} ${r.text}`);
  });
} finally {
  app.kill('SIGTERM');
  graph.close();
  if (failed) console.log('\n--- server log ---\n' + appLog.slice(-3000));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
