import React, { useState, useEffect, useRef } from 'react';
import {
  Patient,
  Consultation,
  AIImageAnalysisResult,
  ABCDEScoreResult,
  BodyMarker,
  VisualMorphologyMetrics,
  ClinicalImage
} from '../types';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { analyzeImageVisualFeatures } from '../utils/visualImageAnalyzer';
import { CLINICAL_SAMPLE_CASES, ClinicalPresetCase } from '../utils/clinicalSampleCases';
import { ClinicalImageReportModal } from './ClinicalImageReportModal';
import { DermoscopicToolModal } from './DermoscopicToolModal';
import { PinToBodyMapModal } from './PinToBodyMapModal';
import { WhatsAppShareModal, WhatsAppIcon } from './WhatsAppShareModal';
import { VoiceDictationButton } from './VoiceDictationButton';
import { ImageReportChatbot } from './ImageReportChatbot';
import { LesionProgressionModal } from './LesionProgressionModal';
import { MobileQrUploadModal } from './MobileQrUploadModal';
import { MarkdownView, renderInlineMarkdown } from './MarkdownView';
import {
  Camera,
  QrCode,
  Bot,
  Upload,
  Sparkles,
  AlertTriangle,
  FileText,
  User,
  Stethoscope,
  ChevronRight,
  RefreshCw,
  Search,
  Copy,
  Check,
  Eye,
  ShieldAlert,
  BookmarkPlus,
  BookmarkCheck,
  Printer,
  Ruler,
  MapPin
} from 'lucide-react';
import { AiSuggestionNotice } from './AiSuggestionNotice';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getPageStaggerVariants,
  GlassCard,
  StatusPill,
  LiveBadge,
  AnimatedBar,
  GlassFilterTabs
} from '../lib/motion';

interface ImageAnalyzerViewProps {
  initialPatientId?: string | null;
  onSelectPatient?: (patientId: string) => void;
  onStartConsultationForPatient?: (
    patient: Patient,
    prefill?: { diagnosis: string; notes: string }
  ) => void;
}

export const ImageAnalyzerView: React.FC<ImageAnalyzerViewProps> = ({
  initialPatientId,
  onSelectPatient,
  onStartConsultationForPatient
}) => {
  const { doctor } = useAuth();
  const reduced = useReducedMotion();

  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId || '');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientHistory, setPatientHistory] = useState<Consultation[]>([]);
  const [patientImages, setPatientImages] = useState<ClinicalImage[]>([]);
  const [showComparePrevCurrModal, setShowComparePrevCurrModal] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const [showPatientDropdown, setShowPatientDropdown] = useState(false);

  // Image input state
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [clinicalNotes, setClinicalNotes] = useState<string>('');
  const [anatomicalSite, setAnatomicalSite] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [showMobileQrModal, setShowMobileQrModal] = useState(false);

  // Analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<AIImageAnalysisResult | null>(null);
  const [visualMetrics, setVisualMetrics] = useState<VisualMorphologyMetrics | null>(null);
  const [isExtractingFeatures, setIsExtractingFeatures] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSavingToGallery, setIsSavingToGallery] = useState(false);
  const [savedToGallery, setSavedToGallery] = useState(false);

  // Step 4: Modals & Tool state
  const [showReportModal, setShowReportModal] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showDermoscopicModal, setShowDermoscopicModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [abcdeResult, setAbcdeResult] = useState<ABCDEScoreResult | null>(null);
  const [pinnedSuccess, setPinnedSuccess] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const reportChatInputRef = useRef<HTMLInputElement>(null);

  // Load patients on mount
  useEffect(() => {
    api.patients
      .list()
      .then(res => setPatients(res.patients || []))
      .catch(err => console.warn('Failed to load patients:', err));
  }, []);

  // When selectedPatientId changes, fetch details & timeline & images
  useEffect(() => {
    if (selectedPatientId) {
      Promise.all([
        api.patients.get(selectedPatientId),
        api.patients.getConsultations(selectedPatientId),
        api.patients.getImages(selectedPatientId).catch(() => ({ images: [] }))
      ])
        .then(([patRes, consultRes, imgRes]) => {
          setSelectedPatient(patRes.patient);
          setPatientHistory(consultRes.consultations || []);
          setPatientImages(imgRes.images || []);
        })
        .catch(err => {
          console.warn('Failed to fetch patient history:', err);
        });
    } else {
      setSelectedPatient(null);
      setPatientHistory([]);
      setPatientImages([]);
    }
  }, [selectedPatientId]);

  // Clean up camera stream on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    setIsCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err: unknown) {
      console.error('Camera error:', err);
      setCameraError('Unable to access camera. Please check permissions or upload a file.');
      setIsCameraActive(false);
    }
  };

  const resetImageState = () => {
    setImageSrc(null);
    setAnalysisResult(null);
    setVisualMetrics(null);
    setErrorMsg(null);
    setCopied(false);
    setSavedToGallery(false);
    setAbcdeResult(null);
    setPinnedSuccess(null);
    setAnalysisStep('');
    setActivePresetId(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const processImageFile = (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a JPG, PNG, or WebP image.');
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      setErrorMsg('Image size exceeds 12 MB limit.');
      return;
    }

    setErrorMsg(null);
    setAnalysisResult(null);
    setVisualMetrics(null);
    setAbcdeResult(null);
    setPinnedSuccess(null);
    setSavedToGallery(false);
    setCopied(false);
    setActivePresetId(null);
    setClinicalNotes('');
    setAnatomicalSite('');
    setMimeType(file.type);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setImageSrc(dataUrl);
      setIsExtractingFeatures(true);
      analyzeImageVisualFeatures(dataUrl)
        .then(metrics => setVisualMetrics(metrics))
        .finally(() => setIsExtractingFeatures(false));
    };
    reader.readAsDataURL(file);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleMobileImageUploaded = async (uploadedImage: ClinicalImage) => {
    stopCamera();
    setImageSrc(uploadedImage.url);
    setActivePresetId(null);
    setErrorMsg(null);
    setAnalysisResult(null);
    setSavedToGallery(true);

    setIsExtractingFeatures(true);
    try {
      const metrics = await analyzeImageVisualFeatures(uploadedImage.url);
      setVisualMetrics(metrics);
    } catch (err) {
      console.warn('Telemetry extraction error:', err);
    } finally {
      setIsExtractingFeatures(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processImageFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processImageFile(file);
    }
  };

  const handleSelectPreset = (preset: ClinicalPresetCase) => {
    setErrorMsg(null);
    setAnalysisResult(null);
    setVisualMetrics(null);
    setAbcdeResult(null);
    setPinnedSuccess(null);
    setSavedToGallery(false);
    setCopied(false);
    setActivePresetId(preset.id);
    setImageSrc(preset.dataUrl);
    setMimeType('image/svg+xml');
    setAnatomicalSite(preset.anatomicalSite);
    setClinicalNotes(preset.clinicalNote);
    setIsExtractingFeatures(true);
    analyzeImageVisualFeatures(preset.dataUrl)
      .then(metrics => setVisualMetrics(metrics))
      .finally(() => setIsExtractingFeatures(false));
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setErrorMsg(null);
      setAnalysisResult(null);
      setVisualMetrics(null);
      setAbcdeResult(null);
      setPinnedSuccess(null);
      setSavedToGallery(false);
      setCopied(false);
      setActivePresetId(null);
      setClinicalNotes('');
      setAnatomicalSite('');
      setImageSrc(dataUrl);
      setMimeType('image/jpeg');
      setIsExtractingFeatures(true);
      analyzeImageVisualFeatures(dataUrl)
        .then(metrics => setVisualMetrics(metrics))
        .finally(() => setIsExtractingFeatures(false));
    }
    stopCamera();
  };

  const handleAnalyze = async () => {
    if (!imageSrc) {
      setErrorMsg('Please upload or capture a clinical image first.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setAnalysisStep('Preprocessing visual image morphology...');

    const timer1 = setTimeout(() => {
      setAnalysisStep('Correlating patient longitudinal timeline & prescriptions...');
    }, 900);

    const timer2 = setTimeout(() => {
      setAnalysisStep('Synthesizing evidence-based differential diagnosis...');
    }, 1800);

    try {
      const fullQuery = [
        anatomicalSite ? `Anatomical site: ${anatomicalSite}.` : '',
        clinicalNotes ? `Doctor observation: ${clinicalNotes}` : ''
      ]
        .filter(Boolean)
        .join(' ');

      let metricsToSend = visualMetrics;
      if (!metricsToSend && imageSrc) {
        metricsToSend = await analyzeImageVisualFeatures(imageSrc);
        setVisualMetrics(metricsToSend);
      }

      const res = await api.ai.analyzeImage({
        imageBase64: imageSrc,
        mimeType,
        patientId: selectedPatientId || undefined,
        clinicalNotes: fullQuery || undefined,
        visualMetrics: metricsToSend || undefined
      });

      setAnalysisResult(res.analysis);
      if (res.analysis.visualMetrics && res.analysis.visualMetrics.source !== 'file-hash') {
        setVisualMetrics(res.analysis.visualMetrics);
      }
      if (res.patient && !selectedPatient) {
        setSelectedPatient(res.patient);
      }

      setTimeout(() => {
        document.getElementById('analysis-results-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Analysis failed';
      setErrorMsg(`AI analysis could not complete: ${msg}`);
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  const handleCopyReport = () => {
    if (!analysisResult) return;
    const lines = [
      `CLINICAL IMAGE DIAGNOSTIC REPORT`,
      `Date: ${new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })}`,
      selectedPatient
        ? `Patient: ${selectedPatient.fullName} (${selectedPatient.patientCode}, ${selectedPatient.age}y/${selectedPatient.gender})`
        : 'Patient: Unlinked Presentation',
      anatomicalSite ? `Anatomical Site: ${anatomicalSite}` : '',
      '',
      `PRIMARY DIAGNOSIS / IMPRESSION:`,
      `${analysisResult.primaryImpression}`,
      '',
      `01. DIFFERENTIAL DIAGNOSIS:`,
      ...analysisResult.differentials.map(
        (d, i) =>
          `${i + 1}. ${d.condition} (${d.confidence} Likelihood${
            d.icdCode ? ` · ICD-10: ${d.icdCode}` : ''
          })\n   ${d.rationale}`
      ),
      '',
      `02. KEY VISUAL FINDINGS & PATIENT CONTEXT:`,
      ...analysisResult.visualFindings.map(v => `• ${v}`),
      `History Correlation: ${analysisResult.timelineCorrelation}`,
      '',
      `03. RECOMMENDED TESTS & TREATMENT PLAN:`,
      `Tests / Workup:`,
      ...analysisResult.recommendedInvestigations.map(r => `• ${r}`),
      `Treatment Plan:`,
      analysisResult.suggestedManagementPlan,
      '',
      `04. RED FLAGS TO WATCH:`,
      ...analysisResult.redFlags.map(f => `• ${f}`),
      '',
      `Note: ${analysisResult.disclaimer}`
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard.writeText(lines).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleSaveToGallery = async () => {
    if (!selectedPatient || !imageSrc) return;
    setIsSavingToGallery(true);
    try {
      const extractedText = analysisResult
        ? `${analysisResult.primaryImpression}: ${analysisResult.visualFindings
            .slice(0, 2)
            .join('; ')}`
        : undefined;
      const res = await api.images.upload({
        patientId: selectedPatient.id,
        dataUrl: imageSrc,
        url: imageSrc,
        mimeType: mimeType || 'image/jpeg',
        filename: `ai_eval_${Date.now()}.jpg`,
        caption: analysisResult
          ? `${analysisResult.primaryImpression} (AI Evaluated)`
          : 'Clinical Image',
        bodyArea: anatomicalSite || undefined,
        modality: 'Clinical Photo',
        imageRole: 'current',
        examDate: new Date().toISOString().split('T')[0],
        extractedFindings: extractedText,
        visualMetrics: visualMetrics || undefined,
        tags: analysisResult?.differentials.map(d => d.condition) || ['AI Analyzed']
      });
      if (res?.image) {
        setPatientImages(prev => [res.image, ...prev.filter(i => i.id !== res.image.id)]);
      }
      setSavedToGallery(true);
      setTimeout(() => setSavedToGallery(false), 3000);
    } catch (err) {
      console.warn('Failed to save to gallery:', err);
    } finally {
      setIsSavingToGallery(false);
    }
  };

  const filteredPatients = patients.filter(
    p =>
      p.fullName.toLowerCase().includes(patientSearch.toLowerCase()) ||
      p.patientCode.toLowerCase().includes(patientSearch.toLowerCase()) ||
      (p.mobile && p.mobile.includes(patientSearch))
  );

  const pageVariants = getPageStaggerVariants(reduced);

  return (
    <motion.div
      variants={pageVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="space-y-6"
    >
      {/* Clean Workspace Header + Mode Switcher */}
      <GlassCard className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              MULTIMODAL CLINICAL VISION · TIMELINE-GROUNDED
            </span>
            <LiveBadge label="VISION AI" showGreenOrb />
          </div>
          <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
            AI Clinical Image Analyzer &amp; Lesion Progression
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5 max-w-2xl">
            Analyze single cutaneous specimens or compare Old vs. New clinical photographs side-by-side with objective delta telemetry.
          </p>
        </div>

        {/* Clean 2-Segment Sliding Mode Switcher */}
        <div className="self-start lg:self-center shrink-0">
          <GlassFilterTabs
            layoutGroupId="image-analyzer-mode"
            activeTab={showComparePrevCurrModal ? 'progression' : 'single'}
            onChange={id => setShowComparePrevCurrModal(id === 'progression')}
            tabs={[
              { id: 'single', label: 'Single Lesion Analysis' },
              { id: 'progression', label: 'Old vs. New Progression' }
            ]}
          />
        </div>
      </GlassCard>

      {/* Main Grid: Left = Input & Timeline, Right = Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Patient Context & Upload (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* 1. Patient Selector Card */}
          <GlassCard>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#34D399]" />
                Linked Patient Profile
              </label>
              {selectedPatient && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPatientId('');
                    setSelectedPatient(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Unlink
                </button>
              )}
            </div>

            {/* Custom Searchable Dropdown */}
            <div className="relative">
              <div
                onClick={() => setShowPatientDropdown(!showPatientDropdown)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900/70 hover:bg-slate-700/50 cursor-pointer transition text-sm"
              >
                {selectedPatient ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-slate-100 truncate">
                      {selectedPatient.fullName}
                    </span>
                    <StatusPill tone="blue" label={selectedPatient.patientCode} />
                    <span className="text-xs text-slate-300 shrink-0">
                      ({selectedPatient.age}y, {selectedPatient.gender})
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">Select a patient (or analyze unlinked)...</span>
                )}
                <ChevronRight
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    showPatientDropdown ? 'rotate-90' : ''
                  }`}
                />
              </div>

              <AnimatePresence>
                {showPatientDropdown && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="absolute z-30 left-0 right-0 mt-1.5 bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl max-h-64 overflow-y-auto p-2 text-slate-100"
                  >
                    <div className="relative mb-2">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search patient name, code, phone..."
                        value={patientSearch}
                        onChange={e => setPatientSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-900/70 border border-slate-600 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                        onClick={e => e.stopPropagation()}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPatientId('');
                        setSelectedPatient(null);
                        setShowPatientDropdown(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-700/50 transition cursor-pointer"
                    >
                      • No patient linked (Evaluate as isolated presentation)
                    </button>

                    {filteredPatients.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400">
                        No matching patients found
                      </div>
                    ) : (
                      filteredPatients.map(p => (
                        <div
                          key={p.id}
                          onClick={() => {
                            setSelectedPatientId(p.id);
                            setShowPatientDropdown(false);
                          }}
                          className={`px-3 py-2 rounded-xl cursor-pointer text-xs flex items-center justify-between transition ${
                            selectedPatientId === p.id
                              ? 'bg-[#3B82F6]/25 text-white font-semibold border border-[#3B82F6]/40'
                              : 'hover:bg-slate-700/50 text-slate-200'
                          }`}
                        >
                          <div>
                            <div className="font-medium text-slate-100">{p.fullName}</div>
                            <div className="text-[11px] text-slate-400">
                              {p.patientCode} · {p.age}y, {p.gender}
                            </div>
                          </div>
                          {p.primaryDiagnosis && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 max-w-[120px] truncate">
                              {p.primaryDiagnosis}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Selected Patient Highlights & Timeline Brief */}
            {selectedPatient && (
              <div className="mt-3 pt-3 border-t border-white/10 text-xs space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-900/50 border border-white/10 p-2.5 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Allergies
                    </span>
                    <span
                      className={`font-semibold ${
                        selectedPatient.allergies ? 'text-red-300' : 'text-slate-200'
                      }`}
                    >
                      {selectedPatient.allergies || 'NKDA (None documented)'}
                    </span>
                  </div>
                  <div className="bg-slate-900/50 border border-white/10 p-2.5 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Past Visits
                    </span>
                    <span className="font-semibold text-slate-200">
                      {patientHistory.length} consultation(s)
                    </span>
                  </div>
                </div>

                {selectedPatient.currentMedications && (
                  <div className="bg-slate-900/50 border border-white/10 p-2.5 rounded-xl">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Current Medications
                    </span>
                    <span className="text-slate-100 font-medium">
                      {selectedPatient.currentMedications}
                    </span>
                  </div>
                )}

                {/* Timeline History Pill Drawer */}
                {patientHistory.length > 0 && (
                  <div className="mt-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                      Timeline History Ingested by AI:
                    </span>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {patientHistory.slice(0, 3).map(c => (
                        <div
                          key={c.id}
                          className="p-2.5 rounded-xl bg-slate-900/40 border border-white/10 text-[11px] text-slate-200"
                        >
                          <div className="flex items-center justify-between font-semibold text-emerald-300">
                            <span>Visit on {c.consultationDate.split('T')[0]}</span>
                            {c.fee > 0 && <span className="text-[10px]">Signed</span>}
                          </div>
                          {c.diagnoses.length > 0 && (
                            <div className="text-slate-100 font-medium mt-0.5">
                              Diagnosis: {c.diagnoses.join(', ')}
                            </div>
                          )}
                          {c.prescriptions.length > 0 && (
                            <div className="text-slate-300 text-[10px] mt-0.5 truncate">
                              Rx: {c.prescriptions.map(p => p.medicineName).join(', ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          {/* 2. Image Capture / Upload Area */}
          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#34D399]" />
                Clinical Specimen Input
              </label>
              {imageSrc && (
                <StatusPill
                  tone={analysisResult ? 'green' : 'blue'}
                  label={analysisResult ? 'Analyzed' : 'Ready for Analysis'}
                />
              )}
            </div>

            {/* Quick Clinical Presets */}
            <div className="bg-slate-900/50 rounded-xl p-3 border border-white/10">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-cyan-300" />
                  Quick Specimen Presets
                </span>
                <span className="text-[10px] text-slate-400 font-medium">
                  Click any to test diagnosis
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {CLINICAL_SAMPLE_CASES.map(preset => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`text-left p-1.5 rounded-xl border transition flex items-center gap-2 cursor-pointer ${
                        isActive
                          ? 'border-[#3B82F6] bg-[#3B82F6]/20 shadow-[0_0_12px_rgba(59,130,246,0.35)]'
                          : 'border-white/10 bg-slate-900/60 hover:bg-slate-700/50'
                      }`}
                    >
                      <img
                        src={preset.dataUrl}
                        alt={preset.name}
                        className="w-6 h-6 rounded object-cover border border-white/15 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-slate-100 truncate">
                          {preset.shortName}
                        </div>
                        <div className="text-[9px] text-slate-400 truncate">
                          {preset.anatomicalSite}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera Viewport or Upload Dropzone */}
            {isCameraActive ? (
              <div className="relative rounded-xl overflow-hidden bg-black aspect-4/3 flex flex-col items-center justify-center border border-white/15">
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                <div className="absolute bottom-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white font-semibold text-xs rounded-xl shadow-lg flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Capture Photo
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-2 bg-slate-900/80 hover:bg-slate-900 text-slate-100 text-xs rounded-xl border border-white/15 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : imageSrc ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative rounded-xl overflow-hidden border transition bg-slate-950/40 ${
                  isDragging
                    ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/40'
                    : 'border-white/10'
                }`}
              >
                <img
                  src={imageSrc}
                  alt="Clinical specimen"
                  className="w-full max-h-72 object-contain mx-auto p-2"
                />

                {/* Single Clean Image Toolbar */}
                <div className="p-2.5 bg-slate-900/50 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 font-medium text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3 text-cyan-300" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMobileQrModal(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 font-medium text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <QrCode className="w-3 h-3 text-[#34D399]" />
                      Mobile QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDermoscopicModal(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 font-medium text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Ruler className="w-3 h-3 text-amber-300" />
                      Dermoscope
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={resetImageState}
                    className="text-[11px] text-red-300 hover:underline font-medium px-2 py-1 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center ${
                  isDragging
                    ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                    : 'border-slate-600 hover:border-cyan-400/50 hover:bg-slate-900/40'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/30 text-blue-300 flex items-center justify-center mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-100">
                  Click to upload or drag &amp; drop photograph
                </p>
                <p className="text-xs text-slate-400 mt-1">JPG, PNG, or WebP up to 12 MB</p>

                <div className="mt-4 flex items-center gap-2 flex-wrap justify-center">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={e => {
                      e.stopPropagation();
                      setShowMobileQrModal(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white text-xs font-semibold flex items-center gap-1.5 shadow-[0_6px_20px_rgba(59,130,246,0.45)] transition cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Scan QR from Mobile</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={e => {
                      e.stopPropagation();
                      startCamera();
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-600 bg-slate-900/70 text-slate-100 hover:bg-slate-700/60 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#34D399]" />
                    Use Webcam
                  </motion.button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileUpload}
              className="hidden"
            />

            {/* Live Visual Feature Telemetry Card */}
            {isExtractingFeatures && (
              <div className="p-3 rounded-xl bg-blue-500/20 border border-blue-400/30 text-xs text-slate-200 flex items-center justify-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-300" />
                <span>Extracting specimen color palette, asymmetry &amp; erythema telemetry...</span>
              </div>
            )}

            {visualMetrics && !isExtractingFeatures && (
              <div className="p-3.5 rounded-2xl border border-white/10 bg-slate-900/50 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">
                    Image Pre-Scan &amp; Quality Gatekeeper
                  </span>
                  <span className="text-slate-300 font-medium capitalize">
                    {visualMetrics.isSkinSpecimen === false
                      ? 'Non-Skin Specimen'
                      : visualMetrics.morphologyCategory.replace(/_/g, ' ')}
                    {visualMetrics.isSkinSpecimen !== false && visualMetrics.fitzpatrickType
                      ? ` · Fitzpatrick ${visualMetrics.fitzpatrickType}`
                      : ''}
                  </span>
                </div>

                {/* Skin Specimen & Lighting Verification Pills */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  <div
                    className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between font-medium ${
                      visualMetrics.isSkinSpecimen === false
                        ? 'bg-red-500/20 border-red-400/30 text-red-300'
                        : 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'
                    }`}
                  >
                    <span>
                      {visualMetrics.isSkinSpecimen === false
                        ? '⚠ Non-Skin / Object'
                        : '✓ Human Skin Verified'}
                    </span>
                    <span className="font-mono font-bold">
                      {visualMetrics.skinPixelRatio ?? 85}% skin
                    </span>
                  </div>

                  <div
                    className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between font-medium ${
                      !visualMetrics.lightingStatus || visualMetrics.lightingStatus === 'Optimal'
                        ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'
                        : 'bg-amber-500/20 border-amber-400/30 text-amber-300'
                    }`}
                  >
                    <span>
                      {!visualMetrics.lightingStatus || visualMetrics.lightingStatus === 'Optimal'
                        ? '✓ Lighting: Optimal'
                        : `⚠ ${visualMetrics.lightingStatus}`}
                    </span>
                    <span className="font-mono font-bold">
                      {visualMetrics.meanLuminance ?? 140}/255
                    </span>
                  </div>
                </div>

                {/* Animated Telemetry Bars (Section 3.5) */}
                <div className="space-y-2 pt-1">
                  <AnimatedBar
                    index={0}
                    tone="pink"
                    value={visualMetrics.erythemaIndex}
                    label="Redness (Erythema)"
                    rightLabel={`${visualMetrics.erythemaIndex}/100`}
                  />
                  <AnimatedBar
                    index={1}
                    tone="amber"
                    value={visualMetrics.pigmentationIndex}
                    label="Pigmentation"
                    rightLabel={`${visualMetrics.pigmentationIndex}/100`}
                  />
                  <AnimatedBar
                    index={2}
                    tone="blue"
                    value={visualMetrics.borderIrregularity}
                    label="Border Irregularity"
                    rightLabel={`${visualMetrics.borderIrregularity}/100`}
                  />
                </div>
              </div>
            )}

            {cameraError && (
              <p className="text-xs text-red-300 bg-red-500/20 p-2.5 rounded-xl border border-red-400/30">
                {cameraError}
              </p>
            )}

            {/* Anatomical Site & Doctor Notes */}
            <div className="space-y-3 pt-1">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Anatomical Site / Location (Optional)
                  </label>
                  <VoiceDictationButton
                    value={anatomicalSite}
                    onChange={setAnatomicalSite}
                    variant="badge"
                    title="Dictate anatomical site with mic"
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Left volar forearm, malar cheek, dorsal foot"
                  value={anatomicalSite}
                  onChange={e => setAnatomicalSite(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-600 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Doctor&apos;s Observation / Query (Optional)
                  </label>
                  <VoiceDictationButton
                    value={clinicalNotes}
                    onChange={setClinicalNotes}
                    variant="button"
                    label="Dictate Observation"
                    title="Dictate clinical observations or query for AI analysis"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="e.g. Erythematous papules appearing 2 weeks ago, itching at night, no response to mild hydrocortisone."
                  value={clinicalNotes}
                  onChange={e => setClinicalNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-600 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 resize-none"
                />
              </div>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/30 text-xs text-red-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Primary Analyze Action Button */}
            <motion.button
              type="button"
              whileHover={!imageSrc || isAnalyzing ? undefined : { scale: 1.01 }}
              whileTap={!imageSrc || isAnalyzing ? undefined : { scale: 0.98 }}
              disabled={!imageSrc || isAnalyzing}
              onClick={handleAnalyze}
              className={`w-full py-3 px-4 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2 transition ${
                !imageSrc || isAnalyzing
                  ? 'bg-slate-700/60 cursor-not-allowed text-slate-400'
                  : 'bg-[#3B82F6] hover:brightness-110 shadow-[0_8px_24px_rgba(59,130,246,0.45)] cursor-pointer'
              }`}
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-slate-200" />
                  <span>Analyzing Clinical Image...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-white" />
                  <span>Analyze Clinical Image with AI</span>
                </>
              )}
            </motion.button>

            {isAnalyzing && analysisStep && (
              <p className="text-center text-xs text-emerald-300 font-medium animate-pulse">
                {analysisStep}
              </p>
            )}
          </GlassCard>
        </div>

        {/* RIGHT COLUMN: Diagnostic Results Card (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {!analysisResult ? (
            <GlassCard className="p-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-blue-500/20 border border-blue-400/30 text-blue-300 mx-auto flex items-center justify-center mb-4">
                <Eye className="w-8 h-8" />
              </div>
              <h3 className="text-base font-semibold text-slate-100">Awaiting Clinical Photograph</h3>
              <p className="text-xs text-slate-300 max-w-md mx-auto mt-1.5 leading-relaxed">
                Upload or capture an image of the patient&apos;s lesion, rash, or anatomical manifestation, then click{' '}
                <strong className="text-slate-100">&quot;Analyze Clinical Image with AI&quot;</strong>.
                The neural vision engine will generate an evidence-based differential diagnosis integrated with the patient&apos;s timeline history.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs">
                <StatusPill tone="green" label="Differential Diagnoses" />
                <StatusPill tone="blue" label="Timeline History Correlation" />
                <StatusPill tone="pink" label="Red Flag Alerts" />
                <StatusPill tone="amber" label="Recommended Workup" />
              </div>
            </GlassCard>
          ) : (
            <GlassCard id="analysis-results-section" noPadding className="overflow-hidden">
              <div className="p-4 pb-0">
                <AiSuggestionNotice />
              </div>
              {/* TOP BANNER: Primary Diagnosis & Action Bar */}
              <div className="p-6 border-b border-white/10 bg-slate-900/40">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium mb-1">
                      <span>Primary Clinical Impression</span>
                      {selectedPatient && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-300">
                            {selectedPatient.fullName} ({selectedPatient.patientCode})
                          </span>
                        </>
                      )}
                      {anatomicalSite && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-300">{anatomicalSite}</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-slate-100">
                      {analysisResult.primaryImpression}
                    </h2>
                    {/* Specimen & Lighting Verification Badges in Report Banner */}
                    <div className="flex flex-wrap items-center gap-2 mt-2.5">
                      <StatusPill
                        tone={
                          analysisResult.isValidSkinSpecimen === false ||
                          analysisResult.visualMetrics?.isSkinSpecimen === false
                            ? 'pink'
                            : 'green'
                        }
                        label={
                          analysisResult.isValidSkinSpecimen === false ||
                          analysisResult.visualMetrics?.isSkinSpecimen === false
                            ? `Non-Skin / Invalid (${
                                analysisResult.visualMetrics?.skinPixelRatio ?? 0
                              }% skin)`
                            : `Cutaneous Specimen Verified (${
                                analysisResult.visualMetrics?.skinPixelRatio ?? 85
                              }% skin)`
                        }
                      />
                      <StatusPill
                        tone={
                          (analysisResult.lightingQuality ||
                            analysisResult.visualMetrics?.lightingStatus ||
                            'Optimal') === 'Optimal'
                            ? 'blue'
                            : 'amber'
                        }
                        label={`Lighting: ${
                          analysisResult.lightingQuality ||
                          analysisResult.visualMetrics?.lightingStatus ||
                          'Optimal'
                        }`}
                      />
                    </div>
                  </div>

                  {selectedPatient && onStartConsultationForPatient && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        onStartConsultationForPatient(selectedPatient, {
                          diagnosis: analysisResult.primaryImpression,
                          notes: `Visual Findings: ${analysisResult.visualFindings.join(
                            '; '
                          )}. Suggested Plan: ${analysisResult.suggestedManagementPlan}`
                        });
                      }}
                      className="px-4 py-2 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shadow-lg transition shrink-0 self-start cursor-pointer"
                    >
                      <Stethoscope className="w-4 h-4" />
                      <span>Use in Consultation</span>
                    </motion.button>
                  )}
                </div>

                {/* Action Toolbar */}
                <div className="flex items-center gap-2 flex-wrap mt-4 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById('ai-report-chatbot-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      setTimeout(() => reportChatInputRef.current?.focus(), 350);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Ask AI About Report</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReportModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 text-xs font-medium flex items-center gap-1.5 transition border border-slate-600 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>Print / PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowWhatsAppModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-300" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDermoscopicModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition border border-slate-600 cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5 text-amber-300" />
                    <span>ABCDE Caliper</span>
                  </button>

                  {selectedPatient && (
                    <button
                      type="button"
                      onClick={() => setShowPinModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition border border-slate-600 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Pin to Body Map</span>
                    </button>
                  )}

                  {selectedPatient && (
                    <button
                      type="button"
                      onClick={handleSaveToGallery}
                      disabled={isSavingToGallery || savedToGallery}
                      className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition border border-slate-600 disabled:opacity-60 cursor-pointer"
                    >
                      {savedToGallery ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5 text-emerald-300" />
                          <span className="text-emerald-300">Saved</span>
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5 text-emerald-300" />
                          <span>{isSavingToGallery ? 'Saving...' : 'Save to Record'}</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="px-3 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition border border-slate-600 ml-auto cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* Optional ABCDE or Body Map notification strip */}
                {abcdeResult && (
                  <div className="mt-3 px-3 py-2 rounded-xl bg-slate-800/80 border border-white/10 text-xs flex items-center justify-between text-slate-200">
                    <span>
                      <strong className="text-emerald-300">
                        ABCDE Score: {abcdeResult.totalScore}/9
                      </strong>{' '}
                      · {abcdeResult.riskLevel} · Diameter:{' '}
                      {abcdeResult.diameterMm > 0
                        ? `${abcdeResult.diameterMm.toFixed(1)} mm`
                        : 'not measured'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDermoscopicModal(true)}
                      className="text-cyan-300 underline hover:text-white cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                )}

                {pinnedSuccess && (
                  <div className="mt-3 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-xs text-emerald-300 flex items-center justify-between">
                    <span>{pinnedSuccess}</span>
                    {selectedPatient && onSelectPatient && (
                      <button
                        type="button"
                        onClick={() => onSelectPatient(selectedPatient.id)}
                        className="underline font-semibold cursor-pointer"
                      >
                        Open Body Map →
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* STRUCTURED REPORT BODY (SECTIONS 01 - 03) */}
              <div className="divide-y divide-white/10">
                {/* SECTION 01: Key Visual Findings & Patient Context */}
                <div className="p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-100">
                    01. Key Visual Findings &amp; Patient History
                  </h3>

                  {/* Compact Metrics Bar */}
                  {analysisResult.visualMetrics && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 rounded-xl bg-slate-900/50 border border-white/10 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Pattern</span>
                        <strong className="text-slate-100 capitalize">
                          {analysisResult.visualMetrics.morphologyCategory.replace(/_/g, ' ')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Skin Phototype</span>
                        <strong className="text-slate-100">
                          Fitzpatrick {analysisResult.visualMetrics.fitzpatrickType || 'Type IV'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Redness (Erythema)</span>
                        <strong className="text-red-300 font-mono">
                          {analysisResult.visualMetrics.erythemaIndex}/100
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Pigmentation</span>
                        <strong className="text-amber-300 font-mono">
                          {analysisResult.visualMetrics.pigmentationIndex}/100
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Asymmetry / Border</span>
                        <strong className="text-slate-100 font-mono">
                          {analysisResult.visualMetrics.asymmetryScore} /{' '}
                          {analysisResult.visualMetrics.borderIrregularity}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                        Visual Observations
                      </h4>
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {analysisResult.visualFindings.map((finding, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0 mt-1.5" />
                            <span>{renderInlineMarkdown(finding, `vf-${idx}`)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                        Patient History &amp; Lab Correlation
                      </h4>
                      <div className="text-xs text-slate-200 leading-relaxed bg-slate-900/50 border border-white/10 rounded-xl p-3.5">
                        <MarkdownView content={analysisResult.timelineCorrelation} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 02: Action Plan (Tests & Treatment) */}
                <div className="p-6">
                  <h3 className="text-sm font-semibold text-slate-100 mb-3">
                    02. Recommended Workup &amp; Treatment Plan
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="p-4 rounded-xl bg-slate-900/50 border border-white/10">
                      <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#34D399]" />
                        <span>Recommended Tests / Workup</span>
                      </h4>
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {analysisResult.recommendedInvestigations.map((inv, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-mono text-slate-400 font-semibold">
                              {idx + 1}.
                            </span>
                            <span>{renderInlineMarkdown(inv, `inv-${idx}`)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-900/50 border border-white/10">
                      <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Stethoscope className="w-3.5 h-3.5 text-cyan-300" />
                        <span>Suggested Treatment Regimen</span>
                      </h4>
                      <div className="text-xs text-slate-200 leading-relaxed">
                        <MarkdownView content={analysisResult.suggestedManagementPlan} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 03: Red Flags & Disclaimer */}
                {analysisResult.redFlags.length > 0 && (
                  <div className="p-6 bg-red-500/15">
                    <h3 className="text-sm font-semibold text-red-300 mb-2 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-red-300" />
                      <span>03. Red Flags to Watch / Rule Out</span>
                    </h3>
                    <ul className="space-y-1 text-xs text-slate-200">
                      {analysisResult.redFlags.map((flag, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F87171] shrink-0 mt-1.5" />
                          <span>{renderInlineMarkdown(flag, `rf-${idx}`)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="px-6 py-3 bg-slate-900/40 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                  <span>
                    <strong className="text-slate-300">Clinical Decision Support:</strong>{' '}
                    {analysisResult.disclaimer}
                  </span>
                </div>
              </div>
            </GlassCard>
          )}

          {/* AI Clinical Report Chatbot */}
          <ImageReportChatbot
            report={analysisResult}
            patient={selectedPatient}
            anatomicalSite={anatomicalSite}
            clinicalNotes={clinicalNotes}
            abcdeScore={abcdeResult}
            externalInputRef={reportChatInputRef}
          />
        </div>
      </div>

      {/* Step 4: Modals */}
      {showReportModal && analysisResult && (
        <ClinicalImageReportModal
          patient={selectedPatient}
          analysis={analysisResult}
          imageSrc={imageSrc}
          anatomicalSite={anatomicalSite}
          doctor={doctor}
          onClose={() => setShowReportModal(false)}
        />
      )}

      {showWhatsAppModal && analysisResult && (
        <WhatsAppShareModal
          isOpen={showWhatsAppModal}
          onClose={() => setShowWhatsAppModal(false)}
          patient={selectedPatient}
          doctor={doctor}
          reportType="clinical_image_report"
          data={{
            analysis: analysisResult,
            anatomicalSite
          }}
        />
      )}

      {showDermoscopicModal && imageSrc && (
        <DermoscopicToolModal
          imageSrc={imageSrc}
          patient={selectedPatient}
          onClose={() => setShowDermoscopicModal(false)}
          onApplyScore={(score: ABCDEScoreResult) => {
            setAbcdeResult(score);
            setShowDermoscopicModal(false);
          }}
        />
      )}

      {showPinModal && selectedPatient && (
        <PinToBodyMapModal
          patient={selectedPatient}
          analysis={analysisResult}
          anatomicalSite={anatomicalSite}
          onClose={() => setShowPinModal(false)}
          onSuccess={(marker: BodyMarker) => {
            setShowPinModal(false);
            setPinnedSuccess(
              `Successfully pinned ${marker.type.toUpperCase()} lesion at (${marker.x}%, ${
                marker.y
              }%) to ${marker.view.toUpperCase()} body map`
            );
            setTimeout(() => setPinnedSuccess(null), 5000);
          }}
        />
      )}

      {/* Compare Stored Past Medical Image vs. Current Uploaded Image Modal */}
      {showComparePrevCurrModal && (
        <LesionProgressionModal
          patient={
            selectedPatient ||
            patients[0] || {
              id: 'unlinked_specimen_patient',
              patientCode: 'WALK-IN',
              fullName: 'Walk-In / Unlinked Presentation',
              age: 34,
              gender: 'Other',
              mobile: '',
              createdAt: new Date().toISOString()
            }
          }
          images={patientImages}
          currentImageOverride={
            imageSrc
              ? {
                  id: 'analyzer_current_image',
                  patientId: selectedPatient?.id || 'unlinked_specimen_patient',
                  url: imageSrc,
                  dataUrl: imageSrc,
                  filename: 'current_specimen.jpg',
                  mimeType: mimeType || 'image/jpeg',
                  caption: anatomicalSite
                    ? `Current Image (${anatomicalSite})`
                    : 'Current Uploaded Image',
                  bodyArea: anatomicalSite || 'Target Clinical Site',
                  modality: 'Clinical Photo',
                  imageRole: 'current',
                  examDate: new Date().toISOString().split('T')[0],
                  extractedFindings: analysisResult
                    ? `${analysisResult.primaryImpression}: ${analysisResult.visualFindings
                        .slice(0, 2)
                        .join('; ')}`
                    : undefined,
                  visualMetrics: visualMetrics || undefined,
                  createdAt: new Date().toISOString()
                }
              : null
          }
          onImagesUpdated={updatedImgs => setPatientImages(updatedImgs)}
          onClose={() => setShowComparePrevCurrModal(false)}
        />
      )}

      {/* Mobile QR Code Scanner Modal for AI Image Analysis */}
      <MobileQrUploadModal
        isOpen={showMobileQrModal}
        onClose={() => setShowMobileQrModal(false)}
        patientId={selectedPatient?.id}
        patientName={selectedPatient?.fullName}
        title="Scan QR to Upload for AI Analysis"
        subtitle="Direct Mobile-to-AI Image Analyzer Sync"
        slotLabel="AI Diagnostic Image Analysis"
        onImageUploaded={handleMobileImageUploaded}
      />
    </motion.div>
  );
};
