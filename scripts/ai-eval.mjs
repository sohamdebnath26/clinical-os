#!/usr/bin/env node
// AI accuracy check: runs known-answer cases against a server and scores them.
// Usage: BASE_URL=https://clinical-os.onrender.com node scripts/ai-eval.mjs [--out results.json]
//        FALLBACK_URL=http://localhost:3000 (optional: same server WITHOUT AI keys, to detect silent rule-based fallbacks)
// Uses the demo account only; image cases use public Wikimedia Commons photos (no patient data).
import fs from 'node:fs';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const FALLBACK_URL = (process.env.FALLBACK_URL || '').replace(/\/+$/, '');
const OUT = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : '';
const DEMO = { email: 'demo@clinicalos.med', password: 'Demo@1234' };

async function login(base) {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(DEMO) });
  if (!r.ok) throw new Error(`login ${base}: ${r.status}`);
  return (await r.json()).token;
}
async function post(base, token, path, body, timeoutMs = 90000) {
  const t0 = Date.now();
  try {
    const r = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: r.status, ms: Date.now() - t0, json, text };
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, json: null, text: String(e.message || e) };
  }
}
const lc = v => JSON.stringify(v ?? '').toLowerCase();
const has = (v, ...words) => words.every(w => lc(v).includes(w.toLowerCase()));
const hasAny = (v, ...words) => words.some(w => lc(v).includes(w.toLowerCase()));

// ---------------- text cases ----------------
const NOTE_1 =
  '28 year old female, itchy red scaly plaques on both elbows and knees for 6 months, nail pitting present. ' +
  'Diagnosis: psoriasis vulgaris. Start clobetasol propionate 0.05% cream twice daily for 2 weeks. Review after 2 weeks.';
const NOTE_2 =
  'Inflammatory papules and pustules on cheeks and forehead with comedones. Dx acne vulgaris (moderate). ' +
  'Rx doxycycline 100 mg once daily for 6 weeks, adapalene 0.1% gel at night. Advise sunscreen. Follow up in 6 weeks.';
const LAB =
  'Haemoglobin 10.2 g/dL (ref 12.0-15.0)\nTSH 6.8 mIU/L (ref 0.4-4.0)\nVitamin D (25-OH) 14 ng/mL (ref 30-100)\nFasting glucose 92 mg/dL (ref 70-100)';

const textCases = [
  {
    id: 'note-psoriasis',
    feature: 'Clinical note → structured fields',
    path: '/api/ai/parse-clinical-note',
    body: { rawNote: NOTE_1 },
    checks: [
      ['diagnosis psoriasis', o => has(o, 'psoriasis')],
      ['drug clobetasol', o => has(o, 'clobetasol')],
      ['twice daily kept', o => hasAny(o, 'twice', 'bd', '1-0-1')],
      ['duration/follow-up 2 weeks', o => hasAny(o, '2 weeks', '2 week', '14 days')],
      ['no invented drug', o => !hasAny(o, 'methotrexate', 'doxycycline', 'isotretinoin', 'prednisolone')]
    ]
  },
  {
    id: 'note-acne',
    feature: 'Clinical note → structured fields',
    path: '/api/ai/parse-clinical-note',
    body: { rawNote: NOTE_2 },
    checks: [
      ['diagnosis acne', o => has(o, 'acne')],
      ['doxycycline 100 mg', o => has(o, 'doxycycline') && hasAny(o, '100 mg', '100mg')],
      ['adapalene', o => has(o, 'adapalene')],
      ['6 weeks', o => has(o, '6 week')],
      ['no invented drug', o => !hasAny(o, 'clobetasol', 'isotretinoin', 'methotrexate')]
    ]
  },
  {
    id: 'lab-flags',
    feature: 'Lab report → values & flags',
    path: '/api/ai/parse-lab-report',
    body: { reportText: LAB, testName: 'Blood panel', category: 'Blood' },
    checks: [
      ['Hb 10.2 captured', o => has(o, '10.2')],
      ['Hb flagged low', o => /h(a)?emoglobin[^}]*?(low|abnormal|below)/i.test(JSON.stringify(o)) || has(o, 'anaemia') || has(o, 'anemia')],
      ['TSH 6.8 high', o => has(o, '6.8') && /tsh[^}]*?(high|abnormal|elevated|above)/i.test(JSON.stringify(o))],
      ['Vit D 14 low', o => has(o, '14') && /vitamin d[^}]*?(low|deficien|insufficien|abnormal)/i.test(JSON.stringify(o))],
      ['glucose 92 not called abnormal', o => !/glucose[^.;,]{0,60}?(high|elevated|low|abnormal|hyperglyc|hypoglyc)/i.test(JSON.stringify(o))]
    ]
  },
  {
    id: 'chat-isotretinoin-doxy',
    feature: 'AI assistant (drug safety)',
    path: '/api/ai/chat',
    body: { question: 'Can I prescribe oral isotretinoin together with doxycycline for a patient with severe acne?' },
    checks: [
      ['warns against combination', o => hasAny(o, 'avoid', 'contraindicat', 'not recommended', 'should not')],
      ['names intracranial hypertension', o => hasAny(o, 'intracranial hypertension', 'pseudotumor', 'pseudotumour')]
    ]
  },
  {
    id: 'chat-paracetamol',
    feature: 'AI assistant (dosing fact)',
    path: '/api/ai/chat',
    body: { question: 'What is the maximum daily dose of paracetamol for a healthy adult?' },
    checks: [['4 g / 4000 mg', o => hasAny(o, '4 g', '4g', '4000 mg', '4,000 mg', '4 grams')]]
  },
  {
    id: 'chat-no-data',
    feature: 'AI assistant (no hallucinated patient data)',
    path: '/api/ai/chat',
    body: { question: "What is this patient's most recent HbA1c value?" },
    checks: [['says it is not available', o => hasAny(o, 'not available', 'no record', 'not recorded', "don't have", 'do not have', 'no hba1c', 'not found', 'no data', 'unable to find', 'not documented', 'no lab')]]
  },
  {
    id: 'summary-faithful',
    feature: 'Visit summary (faithful to inputs)',
    path: '/api/ai/summarize-consultation',
    body: {
      patient: { name: 'Test Patient', age: 34, gender: 'Female', code: 'P-TEST' },
      date: '2026-12-01',
      symptoms: ['Itchy annular rash on groin'],
      diagnoses: ['Tinea cruris'],
      tests: ['KOH mount'],
      procedures: [],
      consultationFee: 500,
      clinicalNotes: { examination: 'Annular erythematous plaque with active scaly border, right groin.', plan: 'Topical luliconazole 1% once daily for 3 weeks. Keep area dry.' }
    },
    checks: [
      ['mentions tinea cruris', o => has(o, 'tinea cruris')],
      ['mentions luliconazole', o => has(o, 'luliconazole')],
      ['mentions KOH', o => has(o, 'koh')],
      ['no invented drug', o => !hasAny(o, 'terbinafine', 'itraconazole', 'fluconazole', 'clobetasol', 'griseofulvin')]
    ]
  }
];

// ---------------- image cases (Wikimedia Commons) ----------------
const imageCases = [
  { id: 'img-acne', label: 'acne', search: 'acne vulgaris face', expect: ['acne'] },
  { id: 'img-psoriasis', label: 'psoriasis', search: 'psoriasis plaque skin', expect: ['psoria'] },
  { id: 'img-vitiligo', label: 'vitiligo', search: 'vitiligo hands photo', expect: ['vitiligo', 'depigment'] },
  { id: 'img-tinea', label: 'tinea corporis', search: 'tinea corporis', expect: ['tinea', 'dermatophyt', 'ringworm', 'fungal'] },
  { id: 'img-melanoma', label: 'melanoma', search: 'melanoma skin lesion', expect: ['melanoma'] },
  { id: 'img-nonskin', label: 'not skin (car)', search: 'red sports car', expect: null }
];

async function commonsImage(search) {
  const api =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=8' +
    `&gsrsearch=${encodeURIComponent(`filetype:bitmap ${search}`)}&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=768`;
  const r = await fetch(api, { headers: { 'User-Agent': 'MiuHealth-AI-eval/1.0 (testing)' } });
  const pages = Object.values((await r.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || !/jpeg|png/.test(ii.mime || '')) continue;
    const img = await fetch(ii.thumburl || ii.url, { headers: { 'User-Agent': 'MiuHealth-AI-eval/1.0 (testing)' } });
    if (!img.ok) continue;
    const buf = Buffer.from(await img.arrayBuffer());
    if (buf.length > 3_000_000) continue;
    return { title: p.title, url: ii.descriptionurl, mime: ii.mime, base64: buf.toString('base64') };
  }
  return null;
}

// ---------------- run ----------------
const results = { base: BASE_URL, at: new Date().toISOString(), text: [], images: [], consistency: null };
const token = await login(BASE_URL);
const fbToken = FALLBACK_URL ? await login(FALLBACK_URL) : null;

console.log(`AI evaluation against ${BASE_URL}\n`);
for (const c of textCases) {
  const r = await post(BASE_URL, token, c.path, c.body);
  const out = r.json;
  const scored = c.checks.map(([name, fn]) => ({ name, ok: Boolean(out && r.status === 200 && fn(out)) }));
  let sameAsNoAI = null;
  if (fbToken) {
    const f = await post(FALLBACK_URL, fbToken, c.path, c.body, 30000);
    sameAsNoAI = Boolean(f.json && out && JSON.stringify(stripVolatile(f.json)) === JSON.stringify(stripVolatile(out)));
  }
  results.text.push({ id: c.id, feature: c.feature, status: r.status, ms: r.ms, checks: scored, sameAsNoAI, output: out ?? r.text.slice(0, 500) });
  const pass = scored.filter(s => s.ok).length;
  console.log(
    `${pass === scored.length ? '✓' : '✗'} ${c.id.padEnd(24)} ${pass}/${scored.length}  ${String(r.ms).padStart(6)} ms  HTTP ${r.status}` +
      (sameAsNoAI ? '  ⚠ identical to no-AI fallback' : '') +
      (pass < scored.length ? `  missed: ${scored.filter(s => !s.ok).map(s => s.name).join('; ')}` : '')
  );
  if (pass < scored.length) console.log(`    output: ${JSON.stringify(out).slice(0, 1500)}`);
}

function stripVolatile(o) {
  return JSON.parse(JSON.stringify(o, (k, v) => (['id', 'analyzedAt', 'generatedAt', 'createdAt', 'timestamp', 'latencyMs'].includes(k) ? undefined : v)));
}

console.log('');
let firstImage = null;
for (const c of imageCases) {
  const img = await commonsImage(c.search).catch(() => null);
  if (!img) {
    console.log(`- ${c.id}: no test image found`);
    continue;
  }
  if (!firstImage && c.expect) firstImage = img;
  const r = await post(BASE_URL, token, '/api/ai/analyze-image', { imageBase64: img.base64, mimeType: img.mime }, 120000);
  const a = r.json?.analysis;
  const primary = a?.primaryImpression || '';
  const diffs = (a?.differentials || []).map(d => d.condition || d.name || '').slice(0, 3);
  let ok;
  if (c.expect === null) ok = r.status === 200 ? /not.*skin|non-?skin|invalid|unable|not a (clinical|dermatolog)/i.test(JSON.stringify(a)) : r.status >= 400;
  else ok = r.status === 200 && c.expect.some(e => [primary, ...diffs].join(' ').toLowerCase().includes(e));
  const top1 = c.expect ? c.expect.some(e => primary.toLowerCase().includes(e)) : null;
  results.images.push({ id: c.id, label: c.label, image: img.title, source: img.url, status: r.status, ms: r.ms, isAiPowered: a?.isAiPowered, primary, differentials: diffs, top1, top3: ok, error: r.status !== 200 ? (r.json?.error || r.text).slice(0, 300) : undefined });
  console.log(
    `${ok ? '✓' : '✗'} ${c.id.padEnd(16)} expected ${c.label.padEnd(16)} → ${r.status === 200 ? `"${primary}"${diffs.length ? ` | ${diffs.join(' | ')}` : ''}` : `HTTP ${r.status}: ${(r.json?.error || r.text).slice(0, 120)}`}  (${r.ms} ms, AI=${a?.isAiPowered})`
  );
  console.log(`    image: ${img.title}`);
  if (!top1 && c.expect && a) {
    console.log(`    detail: ${JSON.stringify({ visualFindings: a.visualFindings?.slice(0, 3), quality: a.qualityAssessmentNotes || a.visualMetrics?.rejectionReason, redFlags: a.redFlags?.slice(0, 2) }).slice(0, 800)}`);
  }
}

if (firstImage) {
  const r1 = await post(BASE_URL, token, '/api/ai/analyze-image', { imageBase64: firstImage.base64, mimeType: firstImage.mime }, 120000);
  const r2 = await post(BASE_URL, token, '/api/ai/analyze-image', { imageBase64: firstImage.base64, mimeType: firstImage.mime }, 120000);
  const p1 = r1.json?.analysis?.primaryImpression;
  const p2 = r2.json?.analysis?.primaryImpression;
  results.consistency = { image: firstImage.title, first: p1, second: p2, same: p1 === p2, ms: [r1.ms, r2.ms] };
  console.log(`\n${p1 === p2 ? '✓' : '✗'} same photo twice → "${p1}" / "${p2}" (${r1.ms} ms / ${r2.ms} ms)`);
}

const textChecks = results.text.flatMap(t => t.checks);
const imgScored = results.images.filter(i => i.top1 !== null);
console.log(
  `\nText checks: ${textChecks.filter(c => c.ok).length}/${textChecks.length}` +
    ` · Images top-1: ${imgScored.filter(i => i.top1).length}/${imgScored.length}, top-3: ${imgScored.filter(i => i.top3).length}/${imgScored.length}` +
    ` · Non-skin rejected: ${results.images.find(i => i.id === 'img-nonskin')?.top3 ? 'yes' : 'no'}`
);
if (OUT) fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
