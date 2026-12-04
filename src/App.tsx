import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthView } from './components/AuthView';
import { Sidebar, NavRoute } from './components/Sidebar';
import { Dock } from './components/Dock';
import { Navbar } from './components/Navbar';
import { BottomNav } from './components/BottomNav';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getGlassWindowVariants,
  getPageStaggerVariants,
  GlassSkeleton
} from './lib/motion';
import type { TabType } from './components/PatientProfileView';
import { Patient, Consultation } from './types';
import { api, fastCache, subscribeToClinicRealtimeEvents } from './lib/api';
import { CheckCircle2, X, Lock, ShieldCheck, LogOut } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';

// Lazy-loaded heavy clinical views & modals (reduces initial bundle weight by >60%)
// Dashboard and patient list load after sign-in, so the login page stays small
const DashboardView = lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const PatientsListView = lazy(() =>
  import('./components/PatientsListView').then(m => ({ default: m.PatientsListView }))
);
const PatientProfileView = lazy(() =>
  import('./components/PatientProfileView').then(m => ({ default: m.PatientProfileView }))
);
const PrescriptionsView = lazy(() =>
  import('./components/PrescriptionsView').then(m => ({ default: m.PrescriptionsView }))
);
const RevenueView = lazy(() =>
  import('./components/RevenueView').then(m => ({ default: m.RevenueView }))
);
const AppointmentsView = lazy(() =>
  import('./components/AppointmentsView').then(m => ({ default: m.AppointmentsView }))
);
const MessagesView = lazy(() =>
  import('./components/MessagesView').then(m => ({ default: m.MessagesView }))
);
const ImageAnalyzerView = lazy(() =>
  import('./components/ImageAnalyzerView').then(m => ({ default: m.ImageAnalyzerView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then(m => ({ default: m.SettingsView }))
);
const WalkInModal = lazy(() =>
  import('./components/WalkInModal').then(m => ({ default: m.WalkInModal }))
);
const ConsultationModal = lazy(() =>
  import('./components/ConsultationModal').then(m => ({ default: m.ConsultationModal }))
);
const AIModal = lazy(() =>
  import('./components/AIModal').then(m => ({ default: m.AIModal }))
);
const MobileImageUploadView = lazy(() =>
  import('./components/MobileImageUploadView').then(m => ({ default: m.MobileImageUploadView }))
);
const MobileWalkInView = lazy(() =>
  import('./components/MobileWalkInView').then(m => ({ default: m.MobileWalkInView }))
);
const PrescriptionVerifyView = lazy(() =>
  import('./components/PrescriptionVerifyView').then(m => ({ default: m.PrescriptionVerifyView }))
);
const PatientReplyPortalView = lazy(() =>
  import('./components/PatientReplyPortalView').then(m => ({ default: m.PatientReplyPortalView }))
);

function ClinicalWorkspaceFallback({ label = 'Loading clinical module...' }: { label?: string }) {
  return (
    <div className="space-y-4 py-6" aria-label={label}>
      <GlassSkeleton className="h-16 w-full rounded-2xl" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassSkeleton className="h-40 w-full rounded-2xl" />
        <GlassSkeleton className="h-40 w-full rounded-2xl" />
        <GlassSkeleton className="h-40 w-full rounded-2xl" />
      </div>
      <GlassSkeleton className="h-56 w-full rounded-2xl" />
    </div>
  );
}

const APP_ROUTES: NavRoute[] = [
  'dashboard',
  'patients',
  'appointments',
  'prescriptions',
  'messages',
  'revenue',
  'image-analyzer',
  'ai-assistant',
  'settings'
];

// "/patients/pat-123" → patients page with that patient open; unknown paths → dashboard
function parseAppPath(pathname: string): { route: NavRoute; patientId: string | null } {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'patients' && parts[1]) {
    let id = parts[1];
    try {
      id = decodeURIComponent(id);
    } catch {
      // keep raw
    }
    return { route: 'patients', patientId: id };
  }
  const route = APP_ROUTES.find(r => r === parts[0]);
  return { route: route || 'dashboard', patientId: null };
}

function MainApp() {
  const { doctor, switchRoleSession, logout } = useAuth();
  const reducedMotion = useReducedMotion();
  const isReceptionist = doctor?.role === 'receptionist';

  // Workstation Auto-Lock (15-minute inactivity guard for clinical privacy compliance)
  const [isWorkstationLocked, setIsWorkstationLocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isUnlockingWorkstation, setIsUnlockingWorkstation] = useState(false);

  // While the login page is open, fetch the dashboard code in the background so it shows instantly after sign-in
  useEffect(() => {
    if (doctor) return;
    const t = setTimeout(() => {
      import('./components/DashboardView').catch(() => {});
      import('./components/PatientsListView').catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [doctor]);

  const isPresetDemoUser =
    doctor?.email === 'demo@clinicalos.med' ||
    doctor?.email === 'receptionist@clinicalos.med' ||
    doctor?.id?.startsWith('doc-default') ||
    doctor?.id?.startsWith('rec-default');

  useEffect(() => {
    if (!doctor) return;
    const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
    let timer: any;

    const resetTimer = () => {
      if (isWorkstationLocked) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        setUnlockPassword('');
        setUnlockError(null);
        setIsWorkstationLocked(true);
      }, INACTIVITY_TIMEOUT_MS);
    };

    const activityEvents = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach(evt => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timer);
      activityEvents.forEach(evt => window.removeEventListener(evt, resetTimer));
    };
  }, [doctor?.id, isWorkstationLocked]);

  // Global Real-Time SSE Synchronization across Receptionist & Doctor Workstations
  useEffect(() => {
    if (!doctor) return;
    const unsubscribe = subscribeToClinicRealtimeEvents(evt => {
      if (
        evt.type === 'patient:created' ||
        evt.type === 'patient:updated' ||
        evt.type === 'patient:deleted' ||
        evt.type === 'appointment:created' ||
        evt.type === 'appointment:updated' ||
        evt.type === 'appointment:deleted' ||
        evt.type === 'walkin:patient_registered' ||
        evt.type === 'consultation:signed'
      ) {
        fastCache.invalidate('appointments');
        fastCache.invalidate('dashboard_stats');
        fastCache.invalidate('patients_list_all');
        window.dispatchEvent(new Event('clinical_os_patients_updated'));
      }
    });
    return () => unsubscribe();
  }, [doctor?.id, doctor?.role]);

  // Navigation & Active views (kept in sync with the address bar: /patients, /patients/<id>, /revenue ...)
  const [currentRoute, setCurrentRoute] = useState<NavRoute>(() => parseAppPath(window.location.pathname).route);
  // Bumped after signing a visit so the patient page re-mounts and reloads its timeline
  const [profileReloadKey, setProfileReloadKey] = useState(0);
  const [activePatientId, setActivePatientId] = useState<string | null>(
    () => parseAppPath(window.location.pathname).patientId
  );

  // State → URL: each page gets its own address, so refresh, Back/Forward and bookmarks work
  const isFirstUrlSync = React.useRef(true);
  useEffect(() => {
    const path = activePatientId
      ? `/patients/${encodeURIComponent(activePatientId)}`
      : `/${currentRoute}`;
    if (window.location.pathname !== path) {
      const url = path + window.location.search + window.location.hash;
      if (isFirstUrlSync.current) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    isFirstUrlSync.current = false;
  }, [currentRoute, activePatientId]);

  // URL → state: browser Back/Forward
  useEffect(() => {
    const onPopState = () => {
      const { route, patientId } = parseAppPath(window.location.pathname);
      setCurrentRoute(route);
      setActivePatientId(patientId);
      setPatientProfileInitialTab(undefined);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [patientProfileInitialTab, setPatientProfileInitialTab] = useState<TabType | undefined>(undefined);

  // Collapsible sidebar state (defaults to sleek compact rail mode; persisted in localStorage)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('clinical_os_sidebar_rail_v2');
      return saved ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const toggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('clinical_os_sidebar_rail_v2', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Global keyboard shortcuts:
  // Ctrl+B / Cmd+B -> toggle sidebar
  // Alt+1..5 -> navigate routes, Alt+N -> Walk-In modal, Alt+L -> Lock workstation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b' && !isTyping) {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      if (e.altKey && !isTyping) {
        const key = e.key.toLowerCase();
        if (key === '1') {
          e.preventDefault();
          setCurrentRoute('dashboard');
          setActivePatientId(null);
        } else if (key === '2') {
          e.preventDefault();
          setCurrentRoute('appointments');
          setActivePatientId(null);
        } else if (key === '3') {
          e.preventDefault();
          setCurrentRoute('patients');
          setActivePatientId(null);
        } else if (key === '4' && !isReceptionist) {
          e.preventDefault();
          setCurrentRoute('messages');
          setActivePatientId(null);
        } else if (key === '5' && !isReceptionist) {
          e.preventDefault();
          setCurrentRoute('image-analyzer');
          setActivePatientId(null);
        } else if (key === 'n') {
          e.preventDefault();
          setShowWalkInModal(true);
        } else if (key === 'l') {
          e.preventDefault();
          setIsWorkstationLocked(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isReceptionist]);

  // Redirect receptionists away from doctor-only routes (receptionists can only access dashboard, patients, and appointments)
  useEffect(() => {
    if (
      isReceptionist &&
      (currentRoute === 'prescriptions' ||
        currentRoute === 'messages' ||
        currentRoute === 'revenue' ||
        currentRoute === 'image-analyzer' ||
        currentRoute === 'ai-assistant' ||
        currentRoute === 'settings')
    ) {
      setCurrentRoute('dashboard');
    }
  }, [isReceptionist, currentRoute]);

  // Modals state
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiPrompt, setAiPrompt] = useState<string | undefined>(undefined);
  const [activePatientForAI, setActivePatientForAI] = useState<Patient | null>(null);

  // Active Consultation Modal
  const [activeConsultation, setActiveConsultation] = useState<{
    consultation: Consultation;
    patient: Patient;
  } | null>(null);

  // Mobile sidebar drawer
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Toast banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);
  const [showDoctorElevationPrompt, setShowDoctorElevationPrompt] = useState(false);
  const [elevationPassword, setElevationPassword] = useState('');
  const [roleSwitchError, setRoleSwitchError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  if (!doctor) {
    return <AuthView />;
  }

  // Navigation helper
  const handleNavigate = (route: NavRoute) => {
    if (
      isReceptionist &&
      (route === 'prescriptions' ||
        route === 'messages' ||
        route === 'revenue' ||
        route === 'image-analyzer' ||
        route === 'ai-assistant' ||
        route === 'settings')
    ) {
      setCurrentRoute('dashboard');
      setActivePatientId(null);
      setPatientProfileInitialTab(undefined);
      setMobileMenuOpen(false);
      return;
    }
    setCurrentRoute(route);
    setActivePatientId(null);
    setPatientProfileInitialTab(undefined);
    setMobileMenuOpen(false);
  };

  const handleSelectPatient = (patientId: string, initialTab?: TabType) => {
    setActivePatientId(patientId);
    setPatientProfileInitialTab(initialTab);
    setMobileMenuOpen(false);
  };

  // Start new consultation for a patient directly (Receptionists are routed to the patient's chart)
  const handleStartConsultationForPatient = async (patient: Patient) => {
    if (isReceptionist) {
      handleSelectPatient(patient.id, 'appointments');
      return;
    }
    try {
      const res = await api.consultations.create({
        patientId: patient.id
      });
      setActiveConsultation({
        consultation: res.consultation,
        patient
      });
    } catch (err: unknown) {
      console.warn('Failed to start consultation:', err);
    }
  };

  // Handle consultation signed & finished
  const handleConsultationSuccess = (signedConsultation: Consultation) => {
    setActiveConsultation(null);
    // Re-mount the patient page so the timeline includes the visit just signed
    setProfileReloadKey(k => k + 1);
    showToast('Consultation signed and saved to timeline');
    // Open the patient profile directly on the timeline tab to show updated timeline
    setActivePatientId(signedConsultation.patientId);
    setPatientProfileInitialTab('timeline');
  };

  // Helper to open AI Assistant, seamlessly preserving active patient context
  const handleOpenAIAssistant = (patientOverride?: Patient | null, prompt?: string) => {
    if (isReceptionist) return;
    if (patientOverride) {
      setActivePatientForAI(patientOverride);
      setAiPrompt(prompt);
      setShowAIModal(true);
      return;
    }

    if (activePatientId) {
      api.patients.get(activePatientId)
        .then(res => {
          setActivePatientForAI(res.patient);
          setAiPrompt(prompt);
          setShowAIModal(true);
        })
        .catch(() => {
          setActivePatientForAI(null);
          setAiPrompt(prompt);
          setShowAIModal(true);
        });
    } else {
      setActivePatientForAI(null);
      setAiPrompt(prompt);
      setShowAIModal(true);
    }
  };

  const activeRouteKey = activePatientId ? `patient-${activePatientId}` : `route-${currentRoute}`;
  const glassWindowVariants = getGlassWindowVariants(reducedMotion);
  const pageStaggerVariants = getPageStaggerVariants(reducedMotion);

  return (
    <div className="glass-app-bg relative h-screen w-full overflow-hidden flex items-center justify-center p-2 sm:p-4 md:p-5 text-slate-100 antialiased selection:bg-[#3B82F6] selection:text-white">
      {/* Fixed dark overlay above the background so glass sits on a dark, even surface */}
      <div className="fixed inset-0 bg-[#0B1220]/60 pointer-events-none z-0" aria-hidden="true" />

      <div className="relative z-10 w-full h-full max-w-[1600px] flex items-center gap-4 min-h-0">
        {/* A) LEFT FLOATING DOCK (detached ~16px left of the glass window on desktop; floating bottom pill on mobile) */}
        <Dock
          currentRoute={activePatientId ? 'patients' : currentRoute}
          onNavigate={handleNavigate}
          onOpenWalkIn={() => setShowWalkInModal(true)}
          onOpenAIAssistant={() => handleOpenAIAssistant()}
        />

        {/* Mobile Drawer Fallback if explicitly toggled */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex md:hidden items-center justify-center"
          >
            <div onClick={e => e.stopPropagation()} className="p-4">
              <Sidebar
                currentRoute={activePatientId ? 'patients' : currentRoute}
                onNavigate={route => {
                  setMobileMenuOpen(false);
                  handleNavigate(route);
                }}
                onOpenWalkIn={() => {
                  setMobileMenuOpen(false);
                  setShowWalkInModal(true);
                }}
                onOpenAIAssistant={() => {
                  setMobileMenuOpen(false);
                  handleOpenAIAssistant();
                }}
              />
            </div>
          </div>
        )}

        {/* MAIN FLOATING GLASS WINDOW (Section 1 & 3.1 First Load) */}
        <motion.div
          variants={glassWindowVariants}
          initial="hidden"
          animate="visible"
          className={`glass-window bg-slate-900/60 border border-white/10 flex-1 flex flex-col min-w-0 h-full overflow-hidden ${
            reducedMotion ? '' : 'backdrop-blur-2xl'
          }`}
        >
          {/* Front-Desk Receptionist Mode Banner with Return to Doctor View support */}
          {isReceptionist && (
            <div className="shrink-0 bg-emerald-950/70 text-slate-100 border-b border-white/10 px-4 sm:px-7 py-2 flex flex-wrap items-center justify-between gap-2 text-xs z-20">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 font-bold uppercase tracking-wider text-[10px] shrink-0">
                  Receptionist Workspace
                </span>
                <span className="truncate text-slate-300">
                  Signed in as <strong className="text-slate-100">{doctor.name}</strong> ({doctor.email}) · Front-desk patient registration &amp; appointment booking only.
                </span>
              </div>
              <div className="flex items-center gap-2">
                {showDoctorElevationPrompt ? (
                  <form
                    onSubmit={async e => {
                      e.preventDefault();
                      if (isSwitchingRole) return;
                      setIsSwitchingRole(true);
                      setRoleSwitchError(null);
                      try {
                        await switchRoleSession({
                          targetRole: 'doctor',
                          password: elevationPassword
                        });
                        setShowDoctorElevationPrompt(false);
                        setElevationPassword('');
                        showToast('Switched to Doctor Workspace.');
                      } catch (err: any) {
                        setRoleSwitchError(err?.message || 'Invalid doctor password.');
                      } finally {
                        setIsSwitchingRole(false);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="password"
                      value={elevationPassword}
                      onChange={e => setElevationPassword(e.target.value)}
                      placeholder="Doctor password..."
                      className="px-2.5 py-1 rounded-lg bg-slate-900/70 border border-slate-600 text-slate-100 placeholder-slate-400 text-[11px] focus:outline-hidden focus:ring-1 focus:ring-cyan-400 focus:border-cyan-400"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={isSwitchingRole || !elevationPassword}
                      className="px-2.5 py-1 rounded-lg bg-[#34D399] hover:brightness-110 text-slate-950 font-bold text-[11px] transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {isSwitchingRole ? 'Verifying...' : 'Unlock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDoctorElevationPrompt(false);
                        setElevationPassword('');
                        setRoleSwitchError(null);
                      }}
                      className="p-1 text-slate-300 hover:text-white cursor-pointer"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    {roleSwitchError && (
                      <span className="text-amber-300 font-semibold text-[11px]">{roleSwitchError}</span>
                    )}
                  </form>
                ) : (
                  <button
                    type="button"
                    disabled={isSwitchingRole}
                    onClick={async () => {
                      setIsSwitchingRole(true);
                      setRoleSwitchError(null);
                      try {
                        await switchRoleSession({ targetRole: 'doctor' });
                        showToast('Returned to Doctor Workspace.');
                      } catch {
                        setShowDoctorElevationPrompt(true);
                      } finally {
                        setIsSwitchingRole(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-300 font-semibold text-[11px] transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isSwitchingRole ? 'Switching...' : 'Switch to Doctor View'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* B) TOP BAR (inside glass window — static across route changes) */}
          <div className="shrink-0 z-20">
            <Navbar
              onOpenWalkIn={() => setShowWalkInModal(true)}
              onOpenAIAssistant={() => handleOpenAIAssistant()}
              onSelectPatient={handleSelectPatient}
              onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
              onToggleSidebar={toggleSidebar}
              isSidebarCollapsed={isSidebarCollapsed}
              onNavigateSettings={() => handleNavigate('settings')}
            />
          </div>

          {/* 3.2 PAGE TRANSITIONS: Content area wrapped in <AnimatePresence mode="wait"> keyed by route */}
          <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 pb-16 md:pb-6">
            <div className="max-w-7xl mx-auto">
              <ErrorBoundary
                key={activeRouteKey}
                fallbackTitle="Clinical View Encountered an Issue"
                onReset={() => {
                  setActivePatientId(null);
                  setPatientProfileInitialTab(undefined);
                  setCurrentRoute('dashboard');
                }}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeRouteKey}
                    variants={pageStaggerVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                  >
                    <Suspense fallback={<ClinicalWorkspaceFallback />}>
                      {activePatientId ? (
                        <PatientProfileView
                          key={`${activePatientId}-${profileReloadKey}`}
                          patientId={activePatientId}
                          initialTab={patientProfileInitialTab}
                          onBack={() => {
                            setActivePatientId(null);
                            setPatientProfileInitialTab(undefined);
                          }}
                          onStartConsultation={handleStartConsultationForPatient}
                          onOpenAIWithPrompt={
                            isReceptionist
                              ? undefined
                              : prompt => {
                                  api.patients
                                    .get(activePatientId)
                                    .then(res => {
                                      handleOpenAIAssistant(res.patient, prompt);
                                    })
                                    .catch(() => {
                                      handleOpenAIAssistant(null, prompt);
                                    });
                                }
                          }
                          onNavigateToImageAnalyzer={
                            isReceptionist
                              ? undefined
                              : () => {
                                  setCurrentRoute('image-analyzer');
                                }
                          }
                        />
                      ) : currentRoute === 'dashboard' ? (
                        <DashboardView
                          onOpenWalkIn={() => setShowWalkInModal(true)}
                          onOpenAIAssistant={() => handleOpenAIAssistant()}
                          onSelectPatient={handleSelectPatient}
                          onStartConsultationForPatient={handleStartConsultationForPatient}
                          onNavigateToAppointments={() => handleNavigate('appointments')}
                          onNavigateToPatients={() => handleNavigate('patients')}
                          onNavigateToPrescriptions={() => handleNavigate('prescriptions')}
                          onNavigateToImageAnalyzer={() => handleNavigate('image-analyzer')}
                          onNavigateToMessages={() => handleNavigate('messages')}
                          onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
                        />
                      ) : currentRoute === 'appointments' ? (
                        <AppointmentsView
                          onSelectPatient={handleSelectPatient}
                          onStartConsultationForPatient={
                            isReceptionist ? undefined : handleStartConsultationForPatient
                          }
                        />
                      ) : currentRoute === 'patients' ? (
                        <PatientsListView
                          onSelectPatient={handleSelectPatient}
                          onOpenWalkIn={() => setShowWalkInModal(true)}
                          onStartConsultationForPatient={handleStartConsultationForPatient}
                        />
                      ) : currentRoute === 'prescriptions' && !isReceptionist ? (
                        <PrescriptionsView onSelectPatient={handleSelectPatient} />
                      ) : currentRoute === 'messages' && !isReceptionist ? (
                        <MessagesView />
                      ) : currentRoute === 'revenue' && !isReceptionist ? (
                        <RevenueView onSelectPatient={handleSelectPatient} />
                      ) : currentRoute === 'image-analyzer' && !isReceptionist ? (
                        <ImageAnalyzerView
                          initialPatientId={activePatientId}
                          onSelectPatient={handleSelectPatient}
                          onStartConsultationForPatient={handleStartConsultationForPatient}
                        />
                      ) : currentRoute === 'settings' && !isReceptionist ? (
                        <SettingsView />
                      ) : null}
                    </Suspense>
                  </motion.div>
                </AnimatePresence>
              </ErrorBoundary>
            </div>
          </main>

          {/* C) BOTTOM NAV BAR (inside glass window — static across route changes) */}
          <BottomNav
            currentRoute={activePatientId ? 'patients' : currentRoute}
            onNavigate={handleNavigate}
            onPrimaryAction={() => setShowWalkInModal(true)}
          />
        </motion.div>
      </div>

      {/* MODALS */}
      <Suspense fallback={null}>
        {/* 1. Walk-in Modal */}
        {showWalkInModal && (
          <WalkInModal
            onClose={() => setShowWalkInModal(false)}
            onPatientCreated={(patient) => {
              setShowWalkInModal(false);
              showToast(`Patient ${patient.fullName} checked in and saved to clinic queue`);
              handleSelectPatient(patient.id);
            }}
            onStartConsultation={
              isReceptionist
                ? undefined
                : (consultation, patient) => {
                    setShowWalkInModal(false);
                    showToast('Patient added to walk-in queue');
                    setActiveConsultation({ consultation, patient });
                  }
            }
          />
        )}

        {/* 2. Consultation Workspace Modal */}
        {activeConsultation && !isReceptionist && (
          <ConsultationModal
            consultation={activeConsultation.consultation}
            patient={activeConsultation.patient}
            initialTab="diagnosis"
            onClose={() => setActiveConsultation(null)}
            onSuccess={handleConsultationSuccess}
          />
        )}

        {/* 4. AI Clinical Assistant Modal */}
        {showAIModal && !isReceptionist && (
          <AIModal
            onClose={() => {
              setShowAIModal(false);
              setActivePatientForAI(null);
              setAiPrompt(undefined);
            }}
            activePatient={activePatientForAI}
            initialPrompt={aiPrompt}
          />
        )}
      </Suspense>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-clinical-teal text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-clinical-teal-hover animate-in slide-in-from-bottom-5 duration-200">
          <CheckCircle2 className="w-5 h-5 text-teal-200 shrink-0" />
          <span className="text-xs font-semibold">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-teal-200 hover:text-white p-0.5 ml-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 15-Minute Inactivity Workstation Auto-Lock Modal */}
      {isWorkstationLocked && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-clinical-surface border border-clinical-border rounded-2xl p-6 sm:p-8 max-w-md w-full shadow-2xl text-center space-y-5 animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-clinical-teal-soft border border-teal-200 flex items-center justify-center mx-auto text-clinical-teal">
              <Lock className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-clinical-text">
                Clinic Workstation Locked
              </h2>
              <p className="text-xs text-clinical-text-muted mt-1">
                Paused due to 15 minutes of inactivity to protect patient privacy (HIPAA / DPDP). Your active clinical notes and patient timelines are safely preserved.
              </p>
            </div>
            <div className="p-3 bg-clinical-bg rounded-xl border border-clinical-border text-left flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-clinical-teal text-white font-bold flex items-center justify-center text-xs shrink-0">
                {doctor?.name ? doctor.name.charAt(0) : 'D'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-xs text-clinical-text truncate">
                  {doctor?.name}
                </div>
                <div className="text-[11px] text-clinical-text-muted truncate">
                  {doctor?.clinicName || 'MiuHealth Practice'} · {doctor?.email}
                </div>
              </div>
            </div>

            <form
              onSubmit={async e => {
                e.preventDefault();
                if (!doctor?.email) return;
                if (!unlockPassword.trim() && !isPresetDemoUser) {
                  setUnlockError('Please enter your account password to unlock the workstation.');
                  return;
                }
                if (!unlockPassword.trim() && isPresetDemoUser) {
                  setIsWorkstationLocked(false);
                  return;
                }
                setIsUnlockingWorkstation(true);
                setUnlockError(null);
                try {
                  await api.auth.login({
                    email: doctor.email,
                    password: unlockPassword
                  });
                  setUnlockPassword('');
                  setIsWorkstationLocked(false);
                } catch (err: unknown) {
                  setUnlockError(
                    err instanceof Error ? err.message : 'Invalid password. Unable to unlock workstation.'
                  );
                } finally {
                  setIsUnlockingWorkstation(false);
                }
              }}
              className="space-y-3 text-left"
            >
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Account Password {isPresetDemoUser ? '(Optional for Demo Account)' : '*'}
                </label>
                <input
                  type="password"
                  autoFocus
                  value={unlockPassword}
                  onChange={e => {
                    setUnlockPassword(e.target.value);
                    if (unlockError) setUnlockError(null);
                  }}
                  placeholder="Enter password to unlock session..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-teal-800 bg-white dark:bg-[#0d1817] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {unlockError && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  {unlockError}
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isUnlockingWorkstation}
                  className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {isUnlockingWorkstation ? 'Verifying Credentials...' : 'Resume Clinical Session'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsWorkstationLocked(false);
                    setUnlockPassword('');
                    setUnlockError(null);
                    logout();
                  }}
                  className="w-full py-2 px-4 text-slate-500 dark:text-slate-400 hover:text-red-600 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out from Workstation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const replyToken = searchParams
    ? searchParams.get('replyToken') || searchParams.get('reply')
    : null;
  const mobileUploadToken = searchParams
    ? searchParams.get('mobileUploadToken') || searchParams.get('mobToken')
    : null;
  const walkInToken = searchParams ? searchParams.get('walkInToken') : null;
  const verifyRxToken = searchParams
    ? searchParams.get('verifyRxToken') || searchParams.get('verifyRx')
    : null;

  if (replyToken) {
    return (
      <ErrorBoundary fallbackTitle="Patient Secure Reply Portal Error">
        <LanguageProvider>
          <Suspense fallback={<ClinicalWorkspaceFallback label="Connecting to clinic..." />}>
            <PatientReplyPortalView token={replyToken} />
          </Suspense>
        </LanguageProvider>
      </ErrorBoundary>
    );
  }

  if (verifyRxToken) {
    return (
      <ErrorBoundary fallbackTitle="Prescription Verification Error">
        <Suspense fallback={<ClinicalWorkspaceFallback label="Verifying digital prescription..." />}>
          <PrescriptionVerifyView token={verifyRxToken} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (mobileUploadToken) {
    return (
      <ErrorBoundary fallbackTitle="Mobile Image Upload Error">
        <LanguageProvider>
          <Suspense fallback={<ClinicalWorkspaceFallback label="Opening mobile clinical camera..." />}>
            <MobileImageUploadView token={mobileUploadToken} />
          </Suspense>
        </LanguageProvider>
      </ErrorBoundary>
    );
  }

  if (walkInToken) {
    return (
      <ErrorBoundary fallbackTitle="Mobile Patient Check-In Error">
        <LanguageProvider>
          <Suspense fallback={<ClinicalWorkspaceFallback label="Opening patient check-in form..." />}>
            <MobileWalkInView token={walkInToken} />
          </Suspense>
        </LanguageProvider>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary fallbackTitle="MiuHealth Application Error">
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <MainApp />
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
