// Patient-safety test: progression comparisons must never show invented measurements.
// Run: npx tsx scripts/test-measurements.ts
import { keepOnlyMeasuredProgressionData, extractBufferVisualMetrics, isMeasuredVisualMetrics, parseLabOrBiopsyReportWithAI, comparePatientVisits, AI_UNAVAILABLE_MESSAGE } from '../server/ai.js';

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}`);
  if (!ok) failed++;
};

// two different fake JPEG payloads
const imgA = Buffer.from('ffd8ffe0' + '11'.repeat(400), 'hex').toString('base64');
const imgB = Buffer.from('ffd8ffe0' + '22'.repeat(400), 'hex').toString('base64');
const fake = {
  id: 'x',
  overallProgression: 'Moderate Improvement' as const,
  progressionScore: 30,
  visualComparisonObservations: [],
  treatmentResponseSummary: '',
  recommendedAdjustments: [],
  improvementMetrics: [{ parameter: 'Erythema', pastValue: '56/100', currentValue: '34/100', deltaLabel: '', status: 'improved' as const, clinicalInterpretation: '' }],
  pastImageExtraction: { label: 'A', erythemaIndex: 56, pigmentationIndex: 48, borderIrregularity: 42, estimatedDiameterMm: 6.2 } as any,
  currentImageExtraction: { label: 'B', erythemaIndex: 34, pigmentationIndex: 30, borderIrregularity: 24, estimatedDiameterMm: 4.1 } as any,
  roiComparisons: [{ id: 'r' } as any]
};

console.log('Measurement honesty test\n');

const placeholder = extractBufferVisualMetrics(imgA, 'image/jpeg');
check('file-derived placeholder metrics are tagged as not measured', placeholder.source === 'file-hash' && !isMeasuredVisualMetrics(placeholder, imgA, 'image/jpeg'));
const untaggedOld = { ...placeholder, source: undefined };
check('old untagged placeholders are still detected', !isMeasuredVisualMetrics(untaggedOld as any, imgA, 'image/jpeg'));

const noMetrics = keepOnlyMeasuredProgressionData(fake as any, {
  imageA: { base64: imgA, mimeType: 'image/jpeg' } as any,
  imageB: { base64: imgB, mimeType: 'image/jpeg' } as any
} as any);
check('no measurements → no numeric rows', (noMetrics.improvementMetrics || []).length === 0);
check('no measurements → snapshot indices removed', noMetrics.pastImageExtraction?.erythemaIndex === undefined && noMetrics.currentImageExtraction?.pigmentationIndex === undefined);
check('no measurements → ROI numbers removed', (noMetrics.roiComparisons || []).length === 0);
check('diameter in mm always removed', noMetrics.pastImageExtraction?.estimatedDiameterMm === undefined);
check('explains that nothing was measured', /No measurements/.test(noMetrics.measurementNote || ''));

const realA = { ...placeholder, source: 'pixels' as const, erythemaIndex: 30, pigmentationIndex: 20, borderIrregularity: 10 };
const realB = { ...placeholder, source: 'pixels' as const, erythemaIndex: 60, pigmentationIndex: 25, borderIrregularity: 12 };
const measured = keepOnlyMeasuredProgressionData(fake as any, {
  imageA: { base64: imgA, mimeType: 'image/jpeg', visualMetrics: realA } as any,
  imageB: { base64: imgB, mimeType: 'image/jpeg', visualMetrics: realB } as any
} as any);
const red = measured.improvementMetrics?.find(m => /Redness/.test(m.parameter));
check('measured → real values used, never swapped to fit the AI verdict', red?.pastValue === '30/100' && red?.currentValue === '60/100' && red?.status === 'worsened');
check('measured → snapshot shows measured values', measured.pastImageExtraction?.erythemaIndex === 30 && measured.currentImageExtraction?.erythemaIndex === 60);
check('measured → still no diameter in mm', measured.currentImageExtraction?.estimatedDiameterMm === undefined);

// ---- No AI available: nothing may be invented ----
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEYS;
delete process.env.GROQ_API_KEY;
const biopsy = await parseLabOrBiopsyReportWithAI({ testName: 'Skin punch biopsy', reportText: '' });
check(
  'lab parser without AI: no template findings, flag pending, no lab name',
  !/munro|parakeratosis|psoriasiform/i.test(JSON.stringify(biopsy)) && biopsy.resultFlag === 'pending' && biopsy.labName === '' && biopsy.isAiPowered === false
);
let visitThrew = '';
try {
  await comparePatientVisits({
    patient: { id: 'p', fullName: 'Test', age: 30, gender: 'Female' } as any,
    visitA: { id: 'a', consultationDate: '2026-11-01T10:00:00Z', symptoms: ['itch'], diagnoses: ['Eczema'], prescriptions: [], tests: [], clinicalNotes: {} } as any,
    visitB: { id: 'b', consultationDate: '2026-11-20T10:00:00Z', symptoms: [], diagnoses: ['Eczema'], prescriptions: [], tests: [], clinicalNotes: {} } as any
  } as any);
} catch (e) {
  visitThrew = (e as Error).message;
}
check('visit comparison without AI: "AI unavailable", not a template verdict', visitThrew === AI_UNAVAILABLE_MESSAGE);

console.log(`\n${failed ? failed + ' failed' : 'all passed'}`);
process.exit(failed ? 1 : 0);
