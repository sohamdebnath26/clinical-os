import React, { useState, useEffect, useRef } from 'react';
import {
  Patient,
  Consultation,
  PrescriptionItem,
  BodyMarker,
  ClinicalImage,
  Appointment,
  PatientTestReport,
  MedicalImageModality,
  ImageVisualMetrics
} from '../types';
import { api } from '../lib/api';
import { analyzeImageVisualFeatures } from '../utils/visualImageAnalyzer';
import { PrintRxModal } from './PrintRxModal';
import { EditPatientModal } from './EditPatientModal';
import { ScheduleAppointmentModal } from './ScheduleAppointmentModal';
import { MarkdownView } from './MarkdownView';
import { LesionProgressionModal } from './LesionProgressionModal';
import { WhatsAppShareModal, WhatsAppIcon, WhatsAppReportType } from './WhatsAppShareModal';
import { PatientVitalsChart } from './PatientVitalsChart';
import { PatientReportsSection } from './PatientReportsSection';
import { MobileQrUploadModal } from './MobileQrUploadModal';
import { useAuth } from '../context/AuthContext';
import {
  ArrowLeft,
  Calendar,
  Plus,
  Stethoscope,
  Sparkles,
  User,
  Clock,
  Pill,
  ChevronRight,
  ShieldAlert,
  Printer,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Pencil,
  Activity,
  Search,
  ArrowUpDown,
  CheckCircle2,
  FileEdit,
  Upload,
  QrCode,
  Maximize2,
  Trash2
} from 'lucide-react';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  DOCK_ACTIVE_SPRING,
  getPageStaggerVariants,
  getListContainerVariants,
  getListRowVariants,
  getModalVariants,
  GlassCard,
  AnimatedNumber,
  StatusPill,
  ProgressRing,
  AnimatedBar,
  GlassFilterTabs,
  GlassSkeleton
} from '../lib/motion';

interface PatientProfileViewProps {
  patientId: string;
  initialTab?: TabType;
  onBack: () => void;
  onStartConsultation: (patient: Patient) => void;
  onOpenAIWithPrompt?: (prompt: string) => void;
  onNavigateToImageAnalyzer?: (patientId: string) => void;
}

export type TabType =
  | 'overview'
  | 'images'
  | 'vitals'
  | 'appointments'
  | 'timeline'
  | 'visits'
  | 'reports'
  | 'prescriptions';

const normalizeTab = (tab?: TabType): TabType =>
  tab === 'visits' ? 'timeline' : tab || 'overview';

export const PatientProfileView: React.FC<PatientProfileViewProps> = ({
  patientId,
  initialTab,
  onBack,
  onStartConsultation,
  onOpenAIWithPrompt
}) => {
  const { doctor } = useAuth();
  const reduced = useReducedMotion();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [markers, setMarkers] = useState<BodyMarker[]>([]);
  const [images, setImages] = useState<ClinicalImage[]>([]);
  const [testReports, setTestReports] = useState<PatientTestReport[]>([]);

  const [activeTab, setActiveTab] = useState<TabType>(normalizeTab(initialTab));
  const [tabAdvanceToast, setTabAdvanceToast] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isReceptionist = doctor?.role === 'receptionist';

  const PROFILE_TAB_ORDER: TabType[] = isReceptionist
    ? ['overview', 'appointments']
    : ['overview', 'timeline', 'images', 'vitals', 'prescriptions'];

  const PROFILE_TAB_LABELS: Record<TabType, string> = {
    overview: 'Overview',
    timeline: 'Visits & Timeline',
    visits: 'Visits & Timeline',
    images: 'Visual & Lesion Compare',
    vitals: 'Labs & Vitals',
    reports: 'Labs & Vitals',
    prescriptions: 'Prescriptions',
    appointments: 'Appointments'
  };

  useEffect(() => {
    if (initialTab) {
      const normalized = initialTab === 'reports' ? 'vitals' : normalizeTab(initialTab);
      setActiveTab(normalized);
    }
  }, [initialTab]);

  // Print Rx Modal
  const [showPrintRx, setShowPrintRx] = useState(false);

  // Edit Patient Modal
  const [showEditModal, setShowEditModal] = useState(false);

  // Schedule Appointment Modal
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);

  // Unified Visits & Timeline controls
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [timelineSearch, setTimelineSearch] = useState('');
  const [timelineStatusFilter, setTimelineStatusFilter] = useState<'all' | 'signed' | 'draft'>('all');
  const [timelineSortOrder, setTimelineSortOrder] = useState<'desc' | 'asc'>('desc');

  // Lesion Progression / Past vs. Current Medical Image Modal & Archive State
  const [showProgressionModal, setShowProgressionModal] = useState(false);
  const [selectedPrevImageId, setSelectedPrevImageId] = useState<string | undefined>(undefined);
  const [selectedCurrImageOverride, setSelectedCurrImageOverride] = useState<ClinicalImage | null>(null);
  const [isUploadingProfileImage, setIsUploadingProfileImage] = useState(false);
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadImageRole, setUploadImageRole] = useState<'past' | 'current'>('past');
  const [uploadModality, setUploadModality] = useState<MedicalImageModality>('Clinical Photo');
  const [uploadExamDate, setUploadExamDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().split('T')[0];
  });
  const profileImageInputRef = useRef<HTMLInputElement>(null);
  const quickCompareInputRef = useRef<HTMLInputElement>(null);
  const pastImageInputRef = useRef<HTMLInputElement>(null);

  // WhatsApp Medical Report Modal
  const [whatsAppData, setWhatsAppData] = useState<{
    isOpen: boolean;
    reportType: WhatsAppReportType;
    data: any;
  } | null>(null);

  // Mobile QR Code upload modal for comparison
  const [showProfileQrModal, setShowProfileQrModal] = useState(false);

  // Patient Deletion State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeletePatient = async () => {
    if (!patient || deleteConfirmText.trim() !== 'DELETE' || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await api.patients.delete(patient.id);
      setShowDeleteModal(false);
      onBack();
    } catch (err: any) {
      setDeleteError(
        err.message || 'Failed to delete patient. Ensure you have physician permissions.'
      );
      setIsDeleting(false);
    }
  };

  const handleProfileQrImageUploaded = (newImg: ClinicalImage) => {
    setImages(prev => {
      if (prev.some(i => i.id === newImg.id)) return prev;
      return [...prev, newImg];
    });
    setSelectedCurrImageOverride(newImg);
    setShowProgressionModal(true);
  };

  const loadPatientData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (isReceptionist) {
        const [patRes, apptRes] = await Promise.all([
          api.patients.get(patientId),
          api.appointments.list({ patientId })
        ]);
        setPatient(patRes.patient);
        setAppointments(apptRes.appointments);
        setConsultations([]);
        setTimelineEvents([]);
        setPrescriptions([]);
        setMarkers([]);
        setImages([]);
        setTestReports([]);
        return;
      }

      const [patRes, conRes, timeRes, rxRes, markRes, imgRes, apptRes, repRes] = await Promise.all([
        api.patients.get(patientId),
        api.patients.getConsultations(patientId),
        api.patients.getTimeline(patientId),
        api.patients.getPrescriptions(patientId),
        api.patients.getMarkers(patientId),
        api.patients.getImages(patientId),
        api.appointments.list({ patientId }),
        api.patients.getReports(patientId).catch(() => ({ reports: [] }))
      ]);

      setPatient(patRes.patient);
      setConsultations(conRes.consultations);
      setTimelineEvents(timeRes.events);
      setPrescriptions(rxRes.prescriptions);
      setMarkers(markRes.markers);
      setImages(imgRes.images);
      setAppointments(apptRes.appointments);
      setTestReports(repRes.reports || []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error loading patient profile';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPatientData();
  }, [patientId, isReceptionist]);

  // Merge consultations and timelineEvents into a single unified chronological model
  const unifiedChronologicalEntries = React.useMemo(() => {
    const timelineMap = new Map<string, any>();
    timelineEvents.forEach(evt => {
      timelineMap.set(evt.id, evt);
    });

    const mergedMap = new Map<
      string,
      {
        id: string;
        date: string;
        status: 'signed' | 'draft';
        doctorName: string;
        fee: number;
        symptoms: string[];
        diagnoses: string[];
        tests: string[];
        procedures: Consultation['procedures'];
        clinicalNotes: Consultation['clinicalNotes'];
        prescriptions: PrescriptionItem[];
        images: ClinicalImage[];
        bodyMarkersCount: number;
        followUp?: Consultation['followUp'];
        aiSummary: string;
        rawConsultation?: Consultation;
      }
    >();

    consultations.forEach(c => {
      const tEvt = timelineMap.get(c.id);
      mergedMap.set(c.id, {
        id: c.id,
        date: c.consultationDate || tEvt?.date || c.createdAt,
        status: c.status || 'signed',
        doctorName: c.doctorName || tEvt?.doctorName || 'Physician',
        fee: c.fee ?? tEvt?.fee ?? 0,
        symptoms: c.symptoms?.length ? c.symptoms : tEvt?.symptoms || [],
        diagnoses: c.diagnoses?.length ? c.diagnoses : tEvt?.diagnoses || [],
        tests: c.tests?.length ? c.tests : tEvt?.tests || [],
        procedures: c.procedures?.length ? c.procedures : tEvt?.procedures || [],
        clinicalNotes: c.clinicalNotes ||
          tEvt?.clinicalNotes || { examination: '', investigationsAdvised: '', plan: '' },
        prescriptions: c.prescriptions?.length ? c.prescriptions : tEvt?.prescriptions || [],
        images: c.images?.length ? c.images : tEvt?.images || [],
        bodyMarkersCount: c.bodyMarkers?.length ?? tEvt?.bodyMarkersCount ?? 0,
        followUp: c.followUp || tEvt?.followUp,
        aiSummary: c.aiSummary || tEvt?.aiSummary || '',
        rawConsultation: c
      });
    });

    timelineEvents.forEach(tEvt => {
      if (!mergedMap.has(tEvt.id)) {
        mergedMap.set(tEvt.id, {
          id: tEvt.id,
          date: tEvt.date,
          status: 'signed',
          doctorName: tEvt.doctorName || 'Physician',
          fee: tEvt.fee ?? 0,
          symptoms: tEvt.symptoms || [],
          diagnoses: tEvt.diagnoses || [],
          tests: tEvt.tests || [],
          procedures: tEvt.procedures || [],
          clinicalNotes: tEvt.clinicalNotes || {
            examination: '',
            investigationsAdvised: '',
            plan: ''
          },
          prescriptions: tEvt.prescriptions || [],
          images: tEvt.images || [],
          bodyMarkersCount: tEvt.bodyMarkersCount ?? 0,
          followUp: tEvt.followUp,
          aiSummary: tEvt.aiSummary || ''
        });
      }
    });

    const list = Array.from(mergedMap.values());

    const filtered = list.filter(entry => {
      if (timelineStatusFilter !== 'all' && entry.status !== timelineStatusFilter) {
        return false;
      }
      if (timelineSearch.trim()) {
        const q = timelineSearch.toLowerCase();
        const inDiag = entry.diagnoses.some(d => d.toLowerCase().includes(q));
        const inSymp = entry.symptoms.some(s => s.toLowerCase().includes(q));
        const inDoc = entry.doctorName.toLowerCase().includes(q);
        const inProc = entry.procedures?.some(p => p.name.toLowerCase().includes(q));
        const inMed = entry.prescriptions?.some(rx => rx.medicineName.toLowerCase().includes(q));
        const inNotes =
          entry.clinicalNotes?.examination?.toLowerCase().includes(q) ||
          entry.clinicalNotes?.plan?.toLowerCase().includes(q) ||
          entry.aiSummary?.toLowerCase().includes(q);
        return inDiag || inSymp || inDoc || inProc || inMed || inNotes;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const timeA = new Date(a.date).getTime();
      const timeB = new Date(b.date).getTime();
      return timelineSortOrder === 'desc' ? timeB - timeA : timeA - timeB;
    });

    return filtered;
  }, [consultations, timelineEvents, timelineStatusFilter, timelineSearch, timelineSortOrder]);

  const pageVariants = getPageStaggerVariants(reduced);
  const listContainerVariants = getListContainerVariants(reduced);
  const listRowVariants = getListRowVariants(reduced);
  const modalVariants = getModalVariants(reduced);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <GlassSkeleton className="h-28 w-full rounded-2xl" />
        <GlassSkeleton className="h-12 w-full rounded-full" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <GlassSkeleton className="h-64 lg:col-span-2 rounded-2xl" />
          <GlassSkeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !patient) {
    return (
      <GlassCard className="p-8 max-w-md mx-auto text-center space-y-4">
        <p className="text-sm text-red-300 font-semibold">{error || 'Patient not found'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold rounded-xl cursor-pointer"
        >
          Return to Patient Directory
        </button>
      </GlassCard>
    );
  }

  const toggleExpandEvent = (id: string) => {
    setExpandedEvents(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const totalUnifiedCount = Math.max(consultations.length, timelineEvents.length);

  const toggleAllEvents = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    unifiedChronologicalEntries.forEach(e => {
      next[e.id] = expand;
    });
    setExpandedEvents(next);
  };

  const getEffectiveImgDate = (img: ClinicalImage) =>
    img.examDate ||
    (img.createdAt ? img.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]);

  const sortedPatientImages = [...images].sort(
    (a, b) =>
      new Date(getEffectiveImgDate(a)).getTime() - new Date(getEffectiveImgDate(b)).getTime()
  );
  const previousProfileImage =
    sortedPatientImages.find(i => i.imageRole === 'past') ||
    (sortedPatientImages.length >= 2
      ? sortedPatientImages[sortedPatientImages.length - 2]
      : sortedPatientImages[0] || null);
  const currentProfileImage =
    sortedPatientImages.length >= 2
      ? sortedPatientImages[sortedPatientImages.length - 1]
      : null;

  const handleUploadProfileImage = (
    e: React.ChangeEvent<HTMLInputElement>,
    openComparisonAfter: boolean,
    forcedRole?: 'past' | 'current'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !patient) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return;
    }

    const effectiveRole = forcedRole || uploadImageRole;
    const effectiveDate =
      effectiveRole === 'current' && !forcedRole
        ? uploadExamDate || new Date().toISOString().split('T')[0]
        : effectiveRole === 'current'
        ? new Date().toISOString().split('T')[0]
        : uploadExamDate;

    setIsUploadingProfileImage(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64Url = reader.result as string;
      const siteLabel = uploadCaption.trim() || 'Target Clinical Lesion Site';
      const caption =
        uploadCaption.trim() ||
        `${effectiveRole === 'past' ? 'Past' : 'Current'} ${uploadModality} (${effectiveDate})`;

      let extractedMetrics: ImageVisualMetrics | undefined = undefined;
      try {
        extractedMetrics = await analyzeImageVisualFeatures(base64Url);
      } catch {
        // Server will compute fallback visual metrics
      }

      const extractedFindingsText = extractedMetrics
        ? `${effectiveRole === 'past' ? 'Past baseline' : 'Current'} ${uploadModality.toLowerCase()} (${siteLabel}) on ${effectiveDate}: erythema ${extractedMetrics.erythemaIndex}/100, pigmentation ${extractedMetrics.pigmentationIndex}/100, border irregularity ${extractedMetrics.borderIrregularity}/100 (colour estimates from the photo).`
        : `${effectiveRole === 'past' ? 'Past baseline' : 'Current'} ${uploadModality.toLowerCase()} (${siteLabel}) stored on ${effectiveDate}.`;

      try {
        const res = await api.patients.addImage(patient.id, {
          dataUrl: base64Url,
          url: base64Url,
          filename: file.name,
          mimeType: file.type,
          caption,
          bodyArea: siteLabel,
          modality: uploadModality,
          imageRole: effectiveRole,
          examDate: effectiveDate,
          extractedFindings: extractedFindingsText,
          visualMetrics: extractedMetrics
        });
        const newImg = res.image;
        setImages(prev => [newImg, ...prev.filter(i => i.id !== newImg.id)]);
        setUploadCaption('');
        if (openComparisonAfter) {
          if (effectiveRole === 'past') {
            setSelectedPrevImageId(newImg.id);
            setSelectedCurrImageOverride(null);
          } else {
            setSelectedCurrImageOverride(newImg);
          }
          setShowProgressionModal(true);
        }
      } catch {
        const fallbackImg: ClinicalImage = {
          id: `local_${Date.now()}`,
          patientId: patient.id,
          url: base64Url,
          dataUrl: base64Url,
          filename: file.name,
          mimeType: file.type,
          caption,
          bodyArea: siteLabel,
          modality: uploadModality,
          imageRole: effectiveRole,
          examDate: effectiveDate,
          extractedFindings: extractedFindingsText,
          visualMetrics: extractedMetrics,
          createdAt: new Date(effectiveDate).toISOString()
        };
        setImages(prev => [fallbackImg, ...prev]);
        if (openComparisonAfter) {
          if (effectiveRole === 'past') {
            setSelectedPrevImageId(fallbackImg.id);
          } else {
            setSelectedCurrImageOverride(fallbackImg);
          }
          setShowProgressionModal(true);
        }
      } finally {
        setIsUploadingProfileImage(false);
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const currentTabIndex = PROFILE_TAB_ORDER.indexOf(activeTab);
  const nextProfileTab =
    currentTabIndex >= 0 && currentTabIndex < PROFILE_TAB_ORDER.length - 1
      ? PROFILE_TAB_ORDER[currentTabIndex + 1]
      : PROFILE_TAB_ORDER[0];

  const handleAdvanceProfileTab = () => {
    setActiveTab(nextProfileTab);
    setTabAdvanceToast(`Moved to ${PROFILE_TAB_LABELS[nextProfileTab]}`);
    setTimeout(() => setTabAdvanceToast(null), 2000);
  };

  // Compute meaningful clinical ring percentages (Section 3.4 Circular Progress Rings)
  const signedVisitsCount = unifiedChronologicalEntries.filter(e => e.status === 'signed').length;
  const documentationScore =
    totalUnifiedCount > 0 ? Math.round((signedVisitsCount / totalUnifiedCount) * 100) : 92;
  const completedApptsCount = appointments.filter(a => a.status === 'completed').length;
  const followUpAdherence =
    appointments.length > 0
      ? Math.max(60, Math.round(((completedApptsCount + 1) / (appointments.length + 1)) * 100))
      : 85;
  const recordCompleteness = Math.min(
    100,
    45 +
      (patient.allergies ? 15 : 0) +
      (prescriptions.length > 0 ? 15 : 0) +
      (images.length > 0 ? 15 : 0) +
      (totalUnifiedCount > 0 ? 10 : 0)
  );

  return (
    <motion.div
      variants={pageVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="space-y-6 outline-hidden"
      tabIndex={-1}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
        if (
          showEditModal ||
          showScheduleModal ||
          showPrintRx ||
          showProgressionModal ||
          whatsAppData?.isOpen
        ) {
          return;
        }
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'TEXTAREA' ||
            target.tagName === 'BUTTON' ||
            target.tagName === 'SELECT')
        ) {
          return;
        }
        if (target && target.tagName === 'INPUT') {
          const inp = target as HTMLInputElement;
          if (!inp.value.trim()) return;
        }
        e.preventDefault();
        handleAdvanceProfileTab();
      }}
    >
      {/* Hidden File Inputs for Direct Patient Profile Upload (Past or Current Medical Image) */}
      <input
        ref={quickCompareInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={e => handleUploadProfileImage(e, true, 'current')}
      />
      <input
        ref={pastImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={e => handleUploadProfileImage(e, false, 'past')}
      />
      <input
        ref={profileImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={e => handleUploadProfileImage(e, false)}
      />

      {/* Tab Advance Toast */}
      <AnimatePresence>
        {tabAdvanceToast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-6 right-6 z-50 px-3.5 py-2 rounded-full bg-slate-900/95 border border-white/15 text-xs text-slate-100 shadow-xl"
          >
            {tabAdvanceToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Breadcrumb Navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <button
            type="button"
            onClick={onBack}
            className="hover:text-white font-medium transition-colors flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Patients</span>
          </button>
          <span>/</span>
          <span className="text-slate-100 font-semibold">{patient.fullName}</span>
          <span>/</span>
          <span className="capitalize text-slate-300">
            {activeTab === 'timeline'
              ? 'Visits & Timeline'
              : activeTab === 'images'
              ? 'Images & Compare'
              : activeTab === 'reports'
              ? 'Report Results'
              : activeTab}
          </span>
        </div>
      </div>

      {/* Patient Header GlassCard */}
      <GlassCard className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#3B82F6] text-white font-bold text-xl flex items-center justify-center shrink-0 border border-white/25 shadow-[0_8px_24px_rgba(59,130,246,0.45)]">
            {patient.fullName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-100 tracking-tight truncate">
                {patient.fullName}
              </h1>
              <StatusPill tone="blue" label={patient.patientCode} />
              {markers.length > 0 && (
                <StatusPill tone="amber" label={`${markers.length} Body Markers`} />
              )}
            </div>
            <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-300 flex-wrap tabular-nums">
              <span>{patient.age} yrs</span>
              <span aria-hidden="true">·</span>
              <span>{patient.gender}</span>
              {patient.bloodGroup && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-100 font-medium">Blood {patient.bloodGroup}</span>
                </>
              )}
              {patient.mobile && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-200">{patient.mobile}</span>
                </>
              )}
              {patient.allergies && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-300 font-semibold inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>Allergies: {patient.allergies}</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Clean Primary Clinical Actions */}
        <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap shrink-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowEditModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 rounded-xl text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-slate-300" />
            <span>Edit Profile</span>
          </motion.button>
          {!isReceptionist && (
            <>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  setDeleteConfirmText('');
                  setDeleteError(null);
                  setShowDeleteModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900/70 hover:bg-red-500/20 border border-slate-600 hover:border-red-400/40 rounded-xl text-xs font-semibold text-slate-300 hover:text-red-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Delete patient and medical records"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setShowPrintRx(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 rounded-xl text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-300" />
                <span>Print Rx</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() =>
                  setWhatsAppData({
                    isOpen: true,
                    reportType: 'patient_summary',
                    data: {
                      activePrescriptions: prescriptions,
                      consultation:
                        unifiedChronologicalEntries[0]?.rawConsultation || consultations[0] || null,
                      defaultSendAsPdf: true
                    }
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Send WhatsApp Summary & Medical Report PDF to patient"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-300" />
                <span>WhatsApp Summary</span>
              </motion.button>
            </>
          )}
          {isReceptionist ? (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowScheduleModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_6px_20px_rgba(59,130,246,0.45)] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>+ Book Appointment</span>
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => onStartConsultation(patient)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_6px_20px_rgba(59,130,246,0.45)] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>New Consultation</span>
            </motion.button>
          )}
        </div>
      </GlassCard>

      {/* Streamlined 5-Tab Clinical Navigation Bar with Sliding White Pill (Section 3.6) */}
      <div className="p-1.5 rounded-full bg-slate-900/70 border border-slate-600 flex items-center gap-1 overflow-x-auto">
        {PROFILE_TAB_ORDER.map(tab => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`relative py-2 px-4 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer tabular-nums ${
                isActive ? 'text-slate-900 font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="filter-pill-patient-profile"
                  transition={DOCK_ACTIVE_SPRING}
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {tab === 'overview' && <User className="w-3.5 h-3.5" />}
                {tab === 'timeline' && <Clock className="w-3.5 h-3.5" />}
                {tab === 'images' && <ImageIcon className="w-3.5 h-3.5" />}
                {tab === 'vitals' && <Activity className="w-3.5 h-3.5" />}
                {tab === 'prescriptions' && <Pill className="w-3.5 h-3.5" />}
                {tab === 'appointments' && <Calendar className="w-3.5 h-3.5" />}
                <span>
                  {tab === 'overview' && 'Overview'}
                  {tab === 'timeline' && `Visits & Timeline (${totalUnifiedCount})`}
                  {tab === 'images' && `Visual & Lesion Compare (${images.length})`}
                  {tab === 'vitals' && `Labs & Vitals (${testReports.length})`}
                  {tab === 'prescriptions' && `Prescriptions (${prescriptions.length})`}
                  {tab === 'appointments' && `Appointments (${appointments.length})`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Section 3.4: Circular Progress Rings + Count-up Stats Row */}
          {!isReceptionist && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <GlassCard className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">
                    Record Completeness
                  </span>
                  <div className="text-3xl font-semibold text-slate-100">
                    <AnimatedNumber value={totalUnifiedCount} />
                    <span className="text-xs font-normal text-slate-400 ml-1.5">visits logged</span>
                  </div>
                  <StatusPill tone="pink" label="EHR Synced" />
                </div>
                <ProgressRing
                  value={recordCompleteness}
                  tone="violet"
                  sublabel="Profile"
                />
              </GlassCard>

              <GlassCard className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">
                    Signed Consultations
                  </span>
                  <div className="text-3xl font-semibold text-slate-100">
                    <AnimatedNumber value={prescriptions.length} />
                    <span className="text-xs font-normal text-slate-400 ml-1.5">active meds</span>
                  </div>
                  <StatusPill tone="blue" label={`${signedVisitsCount} signed`} />
                </div>
                <ProgressRing
                  value={documentationScore}
                  tone="blue"
                  sublabel="Signed"
                />
              </GlassCard>

              <GlassCard className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">
                    Follow-up &amp; Imaging
                  </span>
                  <div className="text-3xl font-semibold text-slate-100">
                    <AnimatedNumber value={images.length + testReports.length} />
                    <span className="text-xs font-normal text-slate-400 ml-1.5">files archived</span>
                  </div>
                  <StatusPill tone="green" label={`${appointments.length} appts`} />
                </div>
                <ProgressRing
                  value={followUpAdherence}
                  tone="cyan"
                  sublabel="Adherence"
                />
              </GlassCard>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Main Column */}
            <div className="lg:col-span-2 space-y-6">
              {!isReceptionist && (
                <>
                  {/* 1. Clinical Background, Allergies & Active Medications (Doctor Only) */}
                  <GlassCard className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-100">
                        Clinical Background &amp; Allergies
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowEditModal(true)}
                        className="text-xs font-medium text-cyan-300 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-400/25 space-y-1">
                        <span className="font-semibold text-red-300 block">
                          Known Drug Allergies
                        </span>
                        <p className="text-slate-200 leading-relaxed">
                          {patient.allergies ||
                            'No known drug or environmental allergies documented.'}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/25 space-y-1">
                        <span className="font-semibold text-emerald-300 block">
                          Current Medications
                        </span>
                        <p className="text-slate-200 leading-relaxed">
                          {patient.currentMedications ||
                            'No ongoing long-term medications documented.'}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-900/50 border border-white/10 space-y-1">
                        <span className="font-semibold text-slate-100 block">
                          Medical &amp; Surgical History
                        </span>
                        <p className="text-slate-300 leading-relaxed">
                          {patient.medicalHistory ||
                            'No past surgical or chronic medical history reported.'}
                        </p>
                      </div>
                    </div>
                  </GlassCard>

                  {/* 2. Single Unified Previous vs. Current Image Comparison Card (Doctor Only) */}
                  <GlassCard className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-100">
                            Previous vs. Current Image Comparison
                          </h3>
                          <span className="text-xs text-slate-400 tabular-nums">
                            · {images.length} {images.length === 1 ? 'photo' : 'photos'} stored
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5">
                          Compare baseline and current follow-up photos side-by-side with 1x–4x zoom, lesion marking, and AI progression analysis.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setShowProfileQrModal(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
                          title="Scan QR code with phone camera to upload lesion photo"
                        >
                          <QrCode className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>Scan QR</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => quickCompareInputRef.current?.click()}
                          disabled={isUploadingProfileImage}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-xl text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Upload className="w-3.5 h-3.5 text-cyan-300" />
                          <span>{isUploadingProfileImage ? 'Uploading...' : 'Upload Image'}</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => {
                            setSelectedPrevImageId(undefined);
                            setSelectedCurrImageOverride(null);
                            setShowProgressionModal(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_4px_16px_rgba(59,130,246,0.45)] transition cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Compare Images</span>
                        </motion.button>
                      </div>
                    </div>

                    {/* Side-by-Side Previous vs. Current Preview */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Slot 1: Previous Image */}
                      <div
                        onClick={() => {
                          if (previousProfileImage) {
                            setSelectedPrevImageId(previousProfileImage.id);
                            setSelectedCurrImageOverride(null);
                            setShowProgressionModal(true);
                          } else {
                            pastImageInputRef.current?.click();
                          }
                        }}
                        className="group rounded-xl border border-white/10 bg-slate-900/50 p-3 flex items-center gap-3.5 hover:border-cyan-400/30 hover:bg-slate-700/50 transition cursor-pointer"
                      >
                        <div className="w-16 h-16 rounded-lg bg-slate-950/60 overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                          {previousProfileImage ? (
                            <img
                              src={previousProfileImage.url}
                              alt={previousProfileImage.caption || 'Previous visit image'}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="text-[11px] font-medium text-slate-400 block">
                            01. Previous Baseline
                          </span>
                          {previousProfileImage ? (
                            <>
                              <p className="text-xs font-semibold text-slate-100 truncate">
                                {previousProfileImage.caption || 'Clinical Baseline Photo'}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                {new Date(previousProfileImage.createdAt).toLocaleDateString(
                                  'en-IN',
                                  {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric'
                                  }
                                )}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs font-medium text-cyan-300">
                              + Upload baseline photo
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Slot 2: Current Image */}
                      <div
                        onClick={() => {
                          if (currentProfileImage) {
                            setSelectedPrevImageId(previousProfileImage?.id);
                            setSelectedCurrImageOverride(currentProfileImage);
                            setShowProgressionModal(true);
                          } else {
                            quickCompareInputRef.current?.click();
                          }
                        }}
                        className="group rounded-xl border border-white/10 bg-slate-900/50 p-3 flex items-center gap-3.5 hover:border-cyan-400/30 hover:bg-slate-700/50 transition cursor-pointer"
                      >
                        <div className="w-16 h-16 rounded-lg bg-slate-950/60 overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                          {currentProfileImage ? (
                            <img
                              src={currentProfileImage.url}
                              alt={currentProfileImage.caption || 'Current visit image'}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <Upload className="w-5 h-5 text-[#34D399]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="text-[11px] font-medium text-emerald-300 block">
                            02. Current Follow-up
                          </span>
                          {currentProfileImage ? (
                            <>
                              <p className="text-xs font-semibold text-slate-100 truncate">
                                {currentProfileImage.caption || 'Latest Follow-up Photo'}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                {new Date(currentProfileImage.createdAt).toLocaleDateString(
                                  'en-IN',
                                  {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric'
                                  }
                                )}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs font-medium text-emerald-300">
                              + Upload current photo to compare
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                </>
              )}

              {/* 3. Latest Visit Summary */}
              {!isReceptionist && unifiedChronologicalEntries.length > 0 && (
                <GlassCard className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        Most Recent Consultation (
                        {new Date(unifiedChronologicalEntries[0].date).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                        )
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {unifiedChronologicalEntries[0].diagnoses.join(', ') ||
                          'General Consultation'}{' '}
                        · Dr. {unifiedChronologicalEntries[0].doctorName.replace(/^Dr\.\s*/i, '')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('timeline')}
                      className="text-xs font-semibold text-cyan-300 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <span>All {totalUnifiedCount} Visits</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {unifiedChronologicalEntries[0].prescriptions?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {unifiedChronologicalEntries[0].prescriptions.map((rx, i) => (
                        <span
                          key={rx.id || i}
                          className="px-2.5 py-1 rounded-lg bg-slate-900/50 border border-white/10 text-xs text-slate-300"
                        >
                          <strong className="text-slate-100">{rx.medicineName}</strong> · {rx.dosage} (
                          {rx.frequency})
                        </span>
                      ))}
                    </div>
                  )}
                </GlassCard>
              )}

              {/* Additional Contact Details */}
              {(patient.address ||
                patient.emergencyContact ||
                patient.dateOfBirth ||
                isReceptionist) && (
                <GlassCard>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Additional Contact &amp; Registration Info
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowEditModal(true)}
                      className="text-xs font-medium text-cyan-300 hover:text-white cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Date of Birth</span>
                      <span className="font-medium text-slate-100">
                        {patient.dateOfBirth || 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Emergency Contact</span>
                      <span className="font-medium text-slate-100">
                        {patient.emergencyContact || 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Residential Address</span>
                      <span className="font-medium text-slate-100">
                        {patient.address || 'Not recorded'}
                      </span>
                    </div>
                  </div>
                </GlassCard>
              )}
            </div>

            {/* Right Column: Follow-up & AI Co-Pilot */}
            <div className="space-y-6">
              {/* Upcoming Follow-Up & Appointment Card */}
              {(() => {
                const upcomingAppt = appointments.find(
                  a => a.status === 'scheduled' || a.status === 'checked_in'
                );
                const followUpDate = upcomingAppt?.date || consultations[0]?.followUp?.date;
                const followUpInstructions =
                  upcomingAppt?.instructions || consultations[0]?.followUp?.instructions;

                if (!followUpDate) {
                  return (
                    <GlassCard className="text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>Follow-up Status</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAppointment(null);
                            setShowScheduleModal(true);
                          }}
                          className="text-xs font-semibold text-cyan-300 hover:text-white cursor-pointer"
                        >
                          + Schedule
                        </button>
                      </div>
                      <p className="text-xs text-slate-300">
                        No upcoming follow-up appointment scheduled.
                      </p>
                    </GlassCard>
                  );
                }

                return (
                  <GlassCard className="text-xs space-y-3 border-amber-400/25">
                    <div className="flex items-center justify-between text-amber-300 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-amber-400" />
                        <span>Follow-up Scheduled</span>
                      </span>
                      <StatusPill tone="amber" label={upcomingAppt?.time || '10:00 AM'} />
                    </div>
                    <p className="text-slate-100 font-semibold text-base tabular-nums">{followUpDate}</p>
                    {followUpInstructions && (
                      <p className="text-slate-200 text-xs leading-relaxed bg-slate-900/50 p-3 rounded-xl border border-white/10">
                        {followUpInstructions}
                      </p>
                    )}
                    <div className="pt-1 flex items-center gap-2">
                      {!isReceptionist && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => onStartConsultation(patient)}
                          className="flex-1 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          <span>Start Visit</span>
                        </motion.button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAppointment(upcomingAppt || null);
                          setShowScheduleModal(true);
                        }}
                        className="py-2 px-3 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
                      >
                        Reschedule
                      </button>
                    </div>
                  </GlassCard>
                );
              })()}

              {/* Clinical Activity Breakdown Bars (Section 3.5) */}
              {!isReceptionist && (
                <GlassCard className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      Clinical Chart Activity
                    </span>
                    <span className="text-xs text-slate-400">EHR Metrics</span>
                  </div>
                  <div className="space-y-3 pt-1">
                    <AnimatedBar
                      index={0}
                      tone="green"
                      value={Math.min(100, totalUnifiedCount * 20)}
                      label="Consultations"
                      rightLabel={`${totalUnifiedCount}`}
                    />
                    <AnimatedBar
                      index={1}
                      tone="blue"
                      value={Math.min(100, prescriptions.length * 15)}
                      label="Prescriptions"
                      rightLabel={`${prescriptions.length}`}
                    />
                    <AnimatedBar
                      index={2}
                      tone="pink"
                      value={Math.min(100, (images.length + testReports.length) * 20)}
                      label="Imaging & Labs"
                      rightLabel={`${images.length + testReports.length}`}
                    />
                  </div>
                </GlassCard>
              )}

              {/* Compact AI Clinical Assistant Prompts (Doctor Only) */}
              {!isReceptionist && (
                <GlassCard className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Clinical AI Assistant</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAIWithPrompt?.('')}
                      className="text-[11px] font-medium text-cyan-300 hover:text-white cursor-pointer"
                    >
                      Open Chat
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAIWithPrompt?.(`Summarize ${patient.fullName}'s clinical history`)
                      }
                      className="text-left px-3 py-2 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                    >
                      Summarize patient clinical history
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAIWithPrompt?.(
                          `Generate a structured SOAP note for ${patient.fullName}`
                        )
                      }
                      className="text-left px-3 py-2 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                    >
                      Generate structured SOAP note
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAIWithPrompt?.(`Draft a follow-up plan for ${patient.fullName}`)
                      }
                      className="text-left px-3 py-2 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                    >
                      Draft follow-up &amp; medication plan
                    </button>
                  </div>
                </GlassCard>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: CLINICAL IMAGES & PREVIOUS vs. CURRENT COMPARISON */}
      {activeTab === 'images' && (
        <div className="space-y-6">
          {/* Top Comparison & Upload Card */}
          <GlassCard className="space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Clinical Image Archive &amp; Progression Comparison
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Store baseline or follow-up clinical images and compare previous vs. current photos side-by-side.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowProfileQrModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 text-slate-100 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Scan QR from Mobile</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setSelectedPrevImageId(undefined);
                    setSelectedCurrImageOverride(null);
                    setShowProgressionModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_6px_20px_rgba(59,130,246,0.45)] transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Compare Previous vs. Current</span>
                </motion.button>
              </div>
            </div>

            {/* Clean Upload Form */}
            <div className="p-4 bg-slate-900/50 rounded-2xl border border-white/10 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  Add Medical Image to Permanent Archive
                </span>
                <GlassFilterTabs
                  layoutGroupId="profile-img-role"
                  activeTab={uploadImageRole}
                  onChange={role => {
                    setUploadImageRole(role);
                    if (role === 'past') {
                      const d = new Date();
                      d.setDate(d.getDate() - 14);
                      setUploadExamDate(d.toISOString().split('T')[0]);
                    } else {
                      setUploadExamDate(new Date().toISOString().split('T')[0]);
                    }
                  }}
                  tabs={[
                    { id: 'past', label: '1. Past Baseline Image' },
                    { id: 'current', label: '2. Current Visit Image' }
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Exam / Capture Date
                  </label>
                  <input
                    type="date"
                    value={uploadExamDate}
                    onChange={e => setUploadExamDate(e.target.value)}
                    className="w-full text-xs px-3 py-2 bg-slate-900/70 border border-slate-600 text-slate-100 rounded-xl focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Image Modality
                  </label>
                  <select
                    value={uploadModality}
                    onChange={e => setUploadModality(e.target.value as MedicalImageModality)}
                    className="w-full text-xs px-3 py-2 bg-slate-900 border border-slate-600 text-slate-100 rounded-xl focus:outline-none focus:border-cyan-400"
                  >
                    {[
                      'Clinical Photo',
                      'Dermoscopy',
                      "Wood's Lamp",
                      'X-Ray / Radiograph',
                      'CT / MRI Scan',
                      'Ultrasound',
                      'Histopathology / Slide',
                      'Other Medical Image'
                    ].map(mod => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Anatomical Site / Clinical Caption
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={uploadCaption}
                      onChange={e => setUploadCaption(e.target.value)}
                      placeholder="e.g., Left forearm plaque"
                      className="flex-1 text-xs px-3 py-2 bg-slate-900/70 border border-slate-600 text-slate-100 placeholder:text-slate-400 rounded-xl focus:outline-none focus:border-cyan-400"
                    />
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => profileImageInputRef.current?.click()}
                      disabled={isUploadingProfileImage}
                      className="px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingProfileImage ? 'Uploading...' : 'Upload Image'}</span>
                    </motion.button>
                  </div>
                </div>
              </div>
            </div>
          </GlassCard>

          {/* Patient Medical Image Archive Grid */}
          {sortedPatientImages.length === 0 ? (
            <GlassCard className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-900/70 border border-white/10 text-slate-300 flex items-center justify-center mx-auto">
                <ImageIcon className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-100">No Medical Images Stored Yet</p>
              <p className="text-xs text-slate-300 max-w-md mx-auto">
                Upload a baseline or current clinical image above to track visual progression for{' '}
                {patient.fullName}.
              </p>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...sortedPatientImages].reverse().map((img, idx) => {
                const isLatest = idx === 0 && img.imageRole !== 'past';
                const displayDate = img.examDate || img.createdAt;
                return (
                  <GlassCard
                    key={img.id}
                    noPadding
                    className="overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-48 bg-slate-950/60 overflow-hidden">
                        <img
                          src={img.dataUrl || img.url}
                          alt={img.caption || 'Patient medical image'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-3 flex items-end justify-between text-xs text-slate-100">
                          <span className="font-medium">
                            {img.imageRole === 'past'
                              ? 'Past Baseline'
                              : isLatest
                              ? 'Current Image'
                              : 'Follow-up'}
                            {img.modality ? ` · ${img.modality}` : ''}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-slate-300">
                            {new Date(displayDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="p-4 space-y-1.5">
                        <p className="text-xs font-semibold text-slate-100">
                          {img.caption || img.bodyArea || 'Clinical Examination Image'}
                        </p>
                        {img.extractedFindings ? (
                          <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                            {img.extractedFindings}
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-400">
                            {img.modality || 'Clinical Photo'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 border-t border-white/10 flex items-center justify-end">
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => {
                          if (img.imageRole === 'past') {
                            setSelectedPrevImageId(img.id);
                            setSelectedCurrImageOverride(null);
                          } else {
                            setSelectedPrevImageId(
                              previousProfileImage && previousProfileImage.id !== img.id
                                ? previousProfileImage.id
                                : undefined
                            );
                            setSelectedCurrImageOverride(img);
                          }
                          setShowProgressionModal(true);
                        }}
                        className="w-full py-2 px-3 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Compare Image</span>
                      </motion.button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: LABS & VITALS */}
      {(activeTab === 'vitals' || activeTab === 'reports') && (
        <div className="space-y-6">
          <PatientVitalsChart patient={patient} consultations={consultations} />
          <PatientReportsSection
            patient={patient}
            reports={testReports}
            doctorName={doctor?.name}
            onRefresh={loadPatientData}
            onOpenAIWithPrompt={onOpenAIWithPrompt}
          />
        </div>
      )}

      {/* TAB 2: APPOINTMENTS & FOLLOW-UPS */}
      {activeTab === 'appointments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 tracking-tight">
                Appointments &amp; Follow-up History
              </h3>
              <p className="text-xs text-slate-300">
                Scheduled reviews and follow-up dates consistent with clinical consultations
              </p>
            </div>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => {
                setEditingAppointment(null);
                setShowScheduleModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_6px_20px_rgba(59,130,246,0.45)] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule Follow-up</span>
            </motion.button>
          </div>

          {appointments.length === 0 ? (
            <GlassCard className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/30 text-blue-300 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-100">
                No appointments scheduled for this patient
              </p>
              <p className="text-xs text-slate-300 max-w-sm mx-auto">
                Follow-ups set during consultation automatically sync here, or schedule an appointment below.
              </p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  setEditingAppointment(null);
                  setShowScheduleModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#3B82F6] text-white rounded-xl text-xs font-semibold hover:brightness-110 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Schedule Follow-up</span>
              </motion.button>
            </GlassCard>
          ) : (
            <GlassCard noPadding className="overflow-hidden">
              <motion.div
                variants={listContainerVariants}
                initial="hidden"
                animate="visible"
                className="divide-y divide-white/10"
              >
                {appointments.map(appt => (
                  <motion.div
                    key={appt.id}
                    variants={listRowVariants}
                    className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-700/50 transition-colors"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#34D399]" />
                          {appt.date}
                        </span>
                        <span className="text-xs text-slate-300 font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {appt.time || '10:00 AM'}
                        </span>
                        <StatusPill
                          tone={
                            appt.status === 'completed'
                              ? 'green'
                              : appt.status === 'checked_in' || appt.status === 'in_progress'
                              ? 'blue'
                              : appt.status === 'cancelled'
                              ? 'pink'
                              : 'amber'
                          }
                          label={appt.status.replace('_', ' ')}
                        />
                        <span className="text-[10px] font-semibold bg-slate-900/70 text-slate-300 px-2 py-0.5 rounded-full capitalize">
                          {appt.type.replace('_', ' ')}
                        </span>
                      </div>

                      {appt.instructions && (
                        <p className="text-xs text-slate-200 bg-slate-900/50 p-2.5 rounded-xl border border-white/10">
                          <strong className="text-slate-100">Doctor Instructions:</strong>{' '}
                          {appt.instructions}
                        </p>
                      )}
                      {appt.notes && (
                        <p className="text-[11px] text-slate-400 italic">Notes: {appt.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      {appt.status !== 'completed' && appt.status !== 'cancelled' && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => onStartConsultation(patient)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5 text-white" />
                          <span>Start Consultation</span>
                        </motion.button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAppointment(appt);
                          setShowScheduleModal(true);
                        }}
                        className="px-3 py-1.5 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 text-slate-100 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                      >
                        Reschedule
                      </button>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </GlassCard>
          )}
        </div>
      )}

      {/* TAB 3: UNIFIED VISITS & CHRONOLOGICAL TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="space-y-5">
          {/* Unified Header & Controls Bar */}
          <GlassCard className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 tracking-tight flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#34D399]" />
                  <span>Unified Visits &amp; Clinical Timeline</span>
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Complete chronological history of consultations, diagnoses, procedures, billing, and clinical notes
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {unifiedChronologicalEntries.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleAllEvents(true)}
                      className="px-2.5 py-1.5 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAllEvents(false)}
                      className="px-2.5 py-1.5 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-xl text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                    >
                      Collapse All
                    </button>
                  </>
                )}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onStartConsultation(patient)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_4px_16px_rgba(59,130,246,0.45)] transition cursor-pointer"
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>New Visit</span>
                </motion.button>
              </div>
            </div>

            {totalUnifiedCount > 0 && (
              <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-3 border-t border-white/10">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={timelineSearch}
                    onChange={e => setTimelineSearch(e.target.value)}
                    placeholder="Filter visits by diagnosis, symptom, procedure, medicine, or doctor..."
                    className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-900/70 border border-slate-600 text-slate-100 placeholder:text-slate-400 rounded-xl focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {/* Status Filter & Chronological Sort */}
                <div className="flex items-center gap-2 flex-wrap">
                  <GlassFilterTabs
                    layoutGroupId="timeline-status"
                    activeTab={timelineStatusFilter}
                    onChange={setTimelineStatusFilter}
                    tabs={[
                      { id: 'all', label: 'All', count: totalUnifiedCount },
                      { id: 'signed', label: 'Signed' },
                      { id: 'draft', label: 'Draft' }
                    ]}
                  />

                  <button
                    type="button"
                    onClick={() => setTimelineSortOrder(prev => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/50 hover:bg-slate-700/50 border border-white/10 rounded-full text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                    title="Toggle chronological sort order"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>{timelineSortOrder === 'desc' ? 'Newest First' : 'Oldest First'}</span>
                  </button>
                </div>
              </div>
            )}
          </GlassCard>

          {/* Chronological Stream */}
          {unifiedChronologicalEntries.length === 0 ? (
            <GlassCard className="p-12 text-center space-y-2">
              <Clock className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-100">
                {totalUnifiedCount === 0
                  ? 'No Consultations or Timeline Visits Recorded Yet'
                  : 'No Visits Match Your Filter'}
              </p>
              <p className="text-[11px] text-slate-300 max-w-sm mx-auto">
                {totalUnifiedCount === 0
                  ? `When you start or sign a consultation for ${patient.fullName}, each visit and its clinical details will appear here in chronological order.`
                  : 'Try clearing your search query or switching the status filter to view all visits.'}
              </p>
            </GlassCard>
          ) : (
            <div className="space-y-5 relative before:absolute before:inset-0 before:left-5 before:w-0.5 before:bg-white/10">
              {unifiedChronologicalEntries.map((evt, index) => {
                const isExpanded = !!expandedEvents[evt.id];
                const dateObj = new Date(evt.date);
                const dateFormatted = dateObj.toLocaleDateString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric'
                });
                const visitNumber =
                  timelineSortOrder === 'desc'
                    ? unifiedChronologicalEntries.length - index
                    : index + 1;

                // Construct consultation payload for WhatsApp sharing
                const consultationForShare: Consultation = evt.rawConsultation || {
                  id: evt.id,
                  patientId: patient.id,
                  patientCode: patient.patientCode,
                  patientName: patient.fullName,
                  patientAge: patient.age,
                  patientGender: patient.gender,
                  doctorId: doctor?.id || '',
                  doctorName: evt.doctorName,
                  consultationDate: evt.date,
                  status: evt.status,
                  fee: evt.fee,
                  symptoms: evt.symptoms,
                  diagnoses: evt.diagnoses,
                  tests: evt.tests,
                  procedures: evt.procedures || [],
                  clinicalNotes: evt.clinicalNotes || {
                    examination: '',
                    investigationsAdvised: '',
                    plan: ''
                  },
                  bodyMarkers: [],
                  images: evt.images || [],
                  followUp: evt.followUp || {},
                  prescriptions: evt.prescriptions || [],
                  aiSummary: evt.aiSummary || '',
                  createdAt: evt.date,
                  updatedAt: evt.date
                };

                return (
                  <div key={evt.id} className="relative pl-12">
                    {/* Chronological Node Indicator */}
                    <div
                      className={`absolute left-5 top-4 -translate-x-1/2 w-4 h-4 rounded-full border-2 border-[#0B1220] shadow-xs z-10 ${
                        evt.status === 'signed' ? 'bg-[#34D399]' : 'bg-amber-400'
                      }`}
                      title={
                        evt.status === 'signed' ? 'Signed Consultation' : 'Draft Consultation'
                      }
                    />

                    <GlassCard noPadding className="overflow-hidden">
                      {/* Unified Visit & Timeline Header */}
                      <div
                        onClick={() => toggleExpandEvent(evt.id)}
                        className="p-4 bg-slate-900/50 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-mono font-bold text-slate-300 bg-slate-900/70 px-2 py-0.5 rounded-md border border-white/10">
                              Visit #{visitNumber}
                            </span>
                            <span className="text-xs font-bold text-slate-100 tracking-tight">
                              {dateFormatted}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                evt.status === 'signed'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/25'
                              }`}
                            >
                              {evt.status === 'signed' ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                              ) : (
                                <FileEdit className="w-3 h-3 text-amber-300" />
                              )}
                              {evt.status.toUpperCase()}
                            </span>
                            <span className="text-slate-400 hidden sm:inline">•</span>
                            <span className="text-xs font-semibold text-emerald-300">
                              {evt.diagnoses.join(', ') || 'Consultation Encounter'}
                            </span>
                          </div>

                          {/* Visit Metadata Summary Row */}
                          <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-slate-300">
                            <span>
                              Doctor:{' '}
                              <strong className="text-slate-100">
                                Dr. {evt.doctorName.replace(/^Dr\.\s*/i, '')}
                              </strong>
                            </span>
                            <span>•</span>
                            <span>
                              Fee:{' '}
                              <strong className="text-slate-100">
                                ₹{Number(evt.fee || 0).toLocaleString('en-IN')}
                              </strong>
                            </span>
                            <span>•</span>
                            <span>
                              Procedures:{' '}
                              <strong className="text-slate-100">
                                {evt.procedures?.length || 0}
                              </strong>
                            </span>
                            {evt.prescriptions && evt.prescriptions.length > 0 && (
                              <>
                                <span>•</span>
                                <span>
                                  Rx:{' '}
                                  <strong className="text-slate-100">
                                    {evt.prescriptions.length} meds
                                  </strong>
                                </span>
                              </>
                            )}
                            {evt.followUp?.date && (
                              <>
                                <span>•</span>
                                <span className="text-amber-300 font-semibold">
                                  Follow-up: {evt.followUp.date}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Actions & Expand Toggle */}
                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setWhatsAppData({
                                isOpen: true,
                                reportType: 'consultation_summary',
                                data: { consultation: consultationForShare }
                              });
                            }}
                            className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/30 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                            title="Send Consultation Visit Report to Patient's WhatsApp"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 fill-[#34D399]" />
                            <span>WhatsApp</span>
                          </button>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900/50 border border-white/10 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white">
                            <span>{isExpanded ? 'Hide Details' : 'Full Record'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Content Card Body */}
                      <div className="p-5 space-y-4 text-xs">
                        {/* Symptoms */}
                        {evt.symptoms && evt.symptoms.length > 0 && (
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                              SYMPTOMS &amp; COMPLAINTS
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {evt.symptoms.map((s: string) => (
                                <span
                                  key={s}
                                  className="px-2.5 py-0.5 bg-slate-900/70 border border-white/10 text-slate-100 rounded-full font-medium text-[11px]"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* AI Summary Block */}
                        {evt.aiSummary && (
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1 mb-1">
                              <Sparkles className="w-3 h-3 text-emerald-300" />
                              VISIT SUMMARY &amp; CHARGES
                            </span>
                            <div className="p-3.5 bg-slate-900/50 border border-white/10 rounded-xl text-[11px] text-slate-100 leading-relaxed">
                              <MarkdownView content={evt.aiSummary} />
                            </div>
                          </div>
                        )}

                        {/* Expanded details */}
                        {isExpanded && (
                          <div className="pt-3 border-t border-white/10 space-y-3.5">
                            {evt.clinicalNotes?.examination && (
                              <div>
                                <span className="font-bold text-slate-100 block mb-0.5">
                                  Clinical Examination:
                                </span>
                                <p className="text-slate-300 bg-slate-900/50 p-2.5 rounded-lg border border-white/10">
                                  {evt.clinicalNotes.examination}
                                </p>
                              </div>
                            )}

                            {evt.clinicalNotes?.plan && (
                              <div>
                                <span className="font-bold text-slate-100 block mb-0.5">
                                  Treatment Plan:
                                </span>
                                <p className="text-slate-300 bg-slate-900/50 p-2.5 rounded-lg border border-white/10">
                                  {evt.clinicalNotes.plan}
                                </p>
                              </div>
                            )}

                            {evt.procedures && evt.procedures.length > 0 && (
                              <div>
                                <span className="font-bold text-slate-100 block mb-1">
                                  Procedures Performed:
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {evt.procedures.map((proc, idx) => (
                                    <div
                                      key={proc.id || idx}
                                      className="px-3 py-1.5 bg-emerald-500/20 border border-emerald-400/25 rounded-lg text-[11px] text-slate-100 flex items-center gap-2"
                                    >
                                      <span className="font-semibold">{proc.name}</span>
                                      <span className="font-mono font-bold text-emerald-300">
                                        ₹{Number(proc.cost || 0).toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {evt.tests && evt.tests.length > 0 && (
                              <div>
                                <span className="font-bold text-slate-100 block mb-0.5">
                                  Investigations Ordered:
                                </span>
                                <p className="text-slate-300">{evt.tests.join(', ')}</p>
                              </div>
                            )}

                            {evt.prescriptions && evt.prescriptions.length > 0 && (
                              <div>
                                <span className="font-bold text-slate-100 block mb-1">
                                  Medications Prescribed:
                                </span>
                                <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                                  {evt.prescriptions.map((p: any, i: number) => (
                                    <li key={p.id || i}>
                                      <span className="font-semibold text-slate-100">
                                        {p.medicineName}
                                      </span>{' '}
                                      ({p.dosage}, {p.frequency}
                                      {p.duration ? `, ${p.duration}` : ''})
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {evt.images && evt.images.length > 0 && (
                              <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                                  <span className="font-bold text-slate-100 flex items-center gap-1.5">
                                    <ImageIcon className="w-3.5 h-3.5 text-[#34D399]" />
                                    Clinical Photos Documented ({evt.images.length}):
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setShowProgressionModal(true)}
                                    className="px-2.5 py-1 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 text-blue-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <Activity className="w-3 h-3" />
                                    <span>Compare Prev vs. Current Image</span>
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {evt.images.map((img: ClinicalImage) => (
                                    <div
                                      key={img.id}
                                      onClick={() => setShowProgressionModal(true)}
                                      className="group relative w-16 h-16 rounded-xl border border-white/15 overflow-hidden bg-slate-950/60 cursor-pointer hover:border-cyan-400 transition"
                                      title={
                                        img.caption ||
                                        'Click to compare with previous / current image'
                                      }
                                    >
                                      <img
                                        src={img.url}
                                        alt={img.caption || 'Encounter photo'}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                      />
                                      <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[9px] font-bold transition-opacity">
                                        Compare
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </GlassCard>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: PRESCRIPTIONS */}
      {activeTab === 'prescriptions' && (
        <GlassCard noPadding className="overflow-hidden">
          <div className="p-4 bg-slate-900/50 border-b border-white/10 flex items-center justify-between flex-wrap gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Active &amp; Historical Prescriptions ({prescriptions.length})
            </h4>
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() =>
                  setWhatsAppData({
                    isOpen: true,
                    reportType: 'prescription',
                    data: { prescriptions }
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                title="Send all prescriptions to patient's WhatsApp"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 fill-[#34D399]" />
                <span>WhatsApp Rx</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setShowPrintRx(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/50 border border-white/10 hover:bg-slate-700/50 text-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-300" />
                <span>Print Prescription (Rx)</span>
              </motion.button>
            </div>
          </div>

          {prescriptions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-300">
              No prescriptions recorded for this patient.
            </div>
          ) : (
            <motion.div
              variants={listContainerVariants}
              initial="hidden"
              animate="visible"
              className="divide-y divide-white/10"
            >
              {prescriptions.map(rx => (
                <motion.div
                  key={rx.id}
                  variants={listRowVariants}
                  className="p-4 flex items-center justify-between text-xs hover:bg-slate-700/50 transition-colors"
                >
                  <div>
                    <p className="font-semibold text-slate-100 text-sm">{rx.medicineName}</p>
                    <p className="text-slate-300 mt-0.5">
                      {rx.dosage} •{' '}
                      <span className="font-mono text-emerald-300 font-semibold">
                        {rx.frequency}
                      </span>{' '}
                      • {rx.duration}
                    </p>
                    {rx.instructions && (
                      <p className="text-[11px] text-slate-400 mt-0.5 italic">
                        Instructions: {rx.instructions}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(rx.date || rx.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setWhatsAppData({
                          isOpen: true,
                          reportType: 'prescription',
                          data: { prescriptions: [rx] }
                        })
                      }
                      className="p-1.5 text-emerald-300 hover:bg-emerald-500/20 rounded-xl border border-transparent hover:border-emerald-400/30 transition cursor-pointer"
                      title="Send this prescription via WhatsApp"
                    >
                      <WhatsAppIcon className="w-4 h-4 fill-[#34D399]" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </GlassCard>
      )}

      {/* Print Rx Modal */}
      {showPrintRx && doctor && (
        <PrintRxModal
          patient={patient}
          prescriptions={prescriptions}
          doctor={doctor}
          onClose={() => setShowPrintRx(false)}
        />
      )}

      {/* Edit Patient Modal */}
      {showEditModal && (
        <EditPatientModal
          patient={patient}
          onClose={() => setShowEditModal(false)}
          onPatientUpdated={updated => {
            setPatient(updated);
            setActiveTab('overview');
          }}
        />
      )}

      {/* Schedule Appointment / Follow-up Modal */}
      {showScheduleModal && (
        <ScheduleAppointmentModal
          patient={patient}
          initialAppointment={editingAppointment}
          onClose={() => {
            setShowScheduleModal(false);
            setEditingAppointment(null);
          }}
          onSuccess={() => {
            setShowScheduleModal(false);
            setEditingAppointment(null);
            loadPatientData();
            setActiveTab('appointments');
          }}
        />
      )}

      {/* Lesion Progression / Previous vs. Current Image Modal */}
      {showProgressionModal && (
        <LesionProgressionModal
          patient={patient}
          images={images}
          initialPreviousImageId={selectedPrevImageId}
          currentImageOverride={selectedCurrImageOverride}
          onImagesUpdated={updatedImages => setImages(updatedImages)}
          onClose={() => {
            setShowProgressionModal(false);
            setSelectedPrevImageId(undefined);
            setSelectedCurrImageOverride(null);
          }}
        />
      )}

      {/* WhatsApp Medical Report Modal */}
      {whatsAppData?.isOpen && (
        <WhatsAppShareModal
          isOpen={whatsAppData.isOpen}
          onClose={() => setWhatsAppData(null)}
          patient={patient}
          doctor={doctor}
          reportType={whatsAppData.reportType}
          data={whatsAppData.data}
        />
      )}

      {/* Mobile QR Code Scanner Modal for Patient Profile & Comparison */}
      <MobileQrUploadModal
        isOpen={showProfileQrModal}
        onClose={() => setShowProfileQrModal(false)}
        patientId={patient?.id}
        patientName={patient?.fullName}
        title="Scan QR to Upload for Comparison"
        subtitle="Direct Mobile-to-Comparison Sync"
        slotLabel="Comparison Medical Image"
        onImageUploaded={handleProfileQrImageUploaded}
      />

      {/* Delete Patient Confirmation Modal (Section 4) */}
      <AnimatePresence>
        {showDeleteModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="glass-card rounded-2xl bg-slate-900/95 backdrop-blur-2xl max-w-md w-full p-6 shadow-2xl border border-[#F87171]/30 space-y-4 text-slate-100"
            >
              <div className="flex items-center gap-3 text-red-300">
                <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-400/30 flex items-center justify-center">
                  <Trash2 className="w-5 h-5 text-red-300" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-100">Delete Patient Record</h3>
                  <p className="text-xs text-red-300 font-medium">
                    Permanent Clinical Deletion
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <strong className="text-slate-100">{patient.fullName}</strong> (
                <span className="font-mono text-slate-100">{patient.patientCode}</span>)? This action
                will remove all associated consultations, prescriptions, timeline events, and
                medical imaging.
              </p>

              <div className="bg-red-500/15 border border-red-400/25 rounded-xl p-3">
                <label className="block text-[11px] font-semibold text-red-300 mb-1">
                  Type <span className="font-mono font-bold">DELETE</span> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={e => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  autoFocus
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-red-400/40 bg-slate-950/60 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-red-400"
                />
              </div>

              {deleteError && <p className="text-xs text-red-300 font-medium">{deleteError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteModal(false);
                    setDeleteConfirmText('');
                    setDeleteError(null);
                  }}
                  disabled={isDeleting}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeletePatient}
                  disabled={deleteConfirmText.trim() !== 'DELETE' || isDeleting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F87171] hover:brightness-110 disabled:opacity-40 text-white text-xs font-semibold rounded-xl shadow-sm transition cursor-pointer"
                >
                  {isDeleting ? (
                    <span>Deleting...</span>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Permanently Delete</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
