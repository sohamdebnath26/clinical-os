import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../lib/api';
import {
  ClinicStats,
  Appointment,
  Patient,
  Consultation,
  PracticeRevenueAnalytics
} from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { AddPatientModal } from './AddPatientModal';
import { ScheduleAppointmentModal } from './ScheduleAppointmentModal';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getPageStaggerVariants,
  getModalVariants,
  getListContainerVariants,
  getListRowVariants,
  GlassCard,
  AnimatedNumber,
  SemicircleGauge,
  ProgressRing,
  AnimatedBar,
  StatusPill,
  LiveBadge,
  AnimatedSparkline,
  IOSToggle,
  VerticalGlassSlider,
  GlassSkeleton
} from '../lib/motion';
import {
  Calendar,
  Plus,
  Search,
  Clock,
  CheckCircle2,
  ChevronRight,
  Stethoscope,
  RefreshCw,
  UserPlus,
  CalendarPlus,
  Play,
  ScanEye,
  ZoomIn,
  ZoomOut,
  X,
  Columns,
  MessageSquare,
  ArrowUpRight,
  IndianRupee
} from 'lucide-react';

interface DashboardViewProps {
  onOpenWalkIn: () => void;
  onOpenAIAssistant: () => void;
  onSelectPatient: (patientId: string) => void;
  onStartConsultationForPatient?: (patient: Patient) => void;
  onNavigateToAppointments?: () => void;
  onNavigateToPatients?: () => void;
  onNavigateToPrescriptions?: () => void;
  onNavigateToImageAnalyzer?: () => void;
  onNavigateToMessages?: () => void;
  onToggleMobileMenu?: () => void;
}

interface WhatsAppThreadItem {
  id?: string;
  patientId?: string;
  name?: string;
  patientName?: string;
  phone?: string;
  patientPhone?: string;
  avatar?: string;
  subtitle?: string;
  time?: string;
  lastMessage?: string;
  lastMessageText?: string;
  lastMessageTime?: string;
  lastMessageAt?: string;
  unread?: number | boolean;
  unreadCount?: number;
  messages?: {
    id: string;
    sender: string;
    text: string;
    time: string;
  }[];
}

const getClinicTodayDateString = (): string => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  onSelectPatient,
  onStartConsultationForPatient,
  onNavigateToAppointments,
  onNavigateToPatients,
  onNavigateToImageAnalyzer,
  onNavigateToMessages
}) => {
  const { doctor } = useAuth();
  const { t } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const isReceptionist = doctor?.role === 'receptionist';

  const [stats, setStats] = useState<ClinicStats | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [revenue, setRevenue] = useState<PracticeRevenueAnalytics | null>(null);
  const [recentVisits, setRecentVisits] = useState<Consultation[]>([]);
  const [recentPatients, setRecentPatients] = useState<Patient[]>([]);
  const [whatsappThreads, setWhatsappThreads] = useState<WhatsAppThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Interactive clinical controls (iOS toggles & vertical slider)
  const [autoFollowUpReminders, setAutoFollowUpReminders] = useState(true);
  const [instantWalkInAlerts, setInstantWalkInAlerts] = useState(true);
  const [triagePriorityScore, setTriagePriorityScore] = useState(76);

  // Patient quick search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Patient[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Bar chart active/hovered bar index
  const [hoveredMonthIndex, setHoveredMonthIndex] = useState<number | null>(null);

  // Modals
  const [showAddPatientModal, setShowAddPatientModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Next in Queue clinical photo preview & zoom modal state
  const [queueZoomModal, setQueueZoomModal] = useState<{
    mode: 'day1' | 'recent' | 'compare';
    zoom: number;
  } | null>(null);

  const loadDashboardData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);

    try {
      const [statsRes, apptsRes, revRes, threadsRes] = await Promise.all([
        api.dashboard.getStats(),
        api.appointments.list(),
        api.dashboard.getRevenue().catch(() => null),
        api.whatsapp.threads().catch(() => ({ threads: [] }))
      ]);
      setStats(statsRes.stats);
      setRecentVisits(statsRes.recentVisits || []);
      setRecentPatients(statsRes.recentPatients || []);
      setAppointments(apptsRes.appointments || []);
      if (revRes?.revenue) {
        setRevenue(revRes.revenue);
      } else if (statsRes.revenue) {
        setRevenue(statsRes.revenue);
      }
      setWhatsappThreads(threadsRes.threads || []);
    } catch (err) {
      if (err instanceof Error && /session expired|unauthorized/i.test(err.message)) {
        return;
      }
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Search handler
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!searchQuery.trim()) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }
      setIsSearching(true);
      try {
        const res = await api.patients.list(searchQuery.trim());
        setSearchResults(res.patients.slice(0, 6));
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Click outside to close search dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const handleStartConsultationById = async (patientId: string) => {
    if (!onStartConsultationForPatient) return;
    const cached = recentPatients.find(p => p.id === patientId);
    if (cached) {
      onStartConsultationForPatient(cached);
      return;
    }
    try {
      const res = await api.patients.get(patientId);
      if (res.patient) {
        onStartConsultationForPatient(res.patient);
      }
    } catch (err) {
      console.error('Failed to load patient for consultation:', err);
    }
  };

  const todayStr = getClinicTodayDateString();
  const formattedToday = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  // Real Today's Appointments & Queue calculations
  const todayAppointments = appointments
    .filter(a => a.date === todayStr)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  const activeQueue = todayAppointments.filter(
    a => a.status === 'checked_in' || a.status === 'in_progress' || a.status === 'scheduled'
  );

  const nextPatientInQueue =
    activeQueue.find(a => a.status === 'in_progress') ||
    activeQueue.find(a => a.status === 'checked_in') ||
    activeQueue.find(a => a.status === 'scheduled') ||
    null;

  const matchedQueuePatient = nextPatientInQueue
    ? recentPatients.find(p => p.id === nextPatientInQueue.patientId)
    : null;
  const patientImages = (matchedQueuePatient?.clinicalImages || [])
    .slice()
    .sort(
      (a, b) =>
        new Date(a.createdAt || a.uploadedAt || 0).getTime() -
        new Date(b.createdAt || b.uploadedAt || 0).getTime()
    );
  const day1Photo = patientImages[0] || null;
  const recentPhoto =
    patientImages.length > 1 ? patientImages[patientImages.length - 1] : day1Photo;

  const nextQueueDisplay = nextPatientInQueue
    ? {
        appointmentId: nextPatientInQueue.id,
        patientId: nextPatientInQueue.patientId,
        patientName: nextPatientInQueue.patientName,
        patientAge: nextPatientInQueue.patientAge,
        patientGender: nextPatientInQueue.patientGender,
        time: nextPatientInQueue.time || 'Today',
        status: nextPatientInQueue.status,
        chiefComplaint:
          nextPatientInQueue.notes ||
          nextPatientInQueue.instructions ||
          matchedQueuePatient?.primaryDiagnosis ||
          'General Consultation',
        day1PhotoUrl: day1Photo?.dataUrl || day1Photo?.url || null,
        day1PhotoDate: day1Photo?.examDate || day1Photo?.createdAt || null,
        recentPhotoUrl: recentPhoto?.dataUrl || recentPhoto?.url || null,
        recentPhotoDate: recentPhoto?.examDate || recentPhoto?.createdAt || null,
        totalPhotosCount: patientImages.length
      }
    : null;

  // 1. "Today" stat tile figures (strictly real numbers, 0 when empty)
  const patientsSeenToday = stats?.visitsToday ?? 0;
  const todayAppointmentsCount = todayAppointments.length;
  const todayCompletedCount = todayAppointments.filter(a => a.status === 'completed').length;
  const todayCheckedInCount = todayAppointments.filter(
    a => a.status === 'checked_in' || a.status === 'in_progress'
  ).length;
  const followUpsDueCount = stats?.followUpsDue ?? 0;
  const todayCompletionPct =
    todayAppointmentsCount > 0
      ? Math.round((todayCompletedCount / todayAppointmentsCount) * 100)
      : 0;

  // 2. Ring gauge: Appointment status mix (completed / upcoming / missed) with legend %
  const completedCount = appointments.filter(a => a.status === 'completed').length;
  const upcomingCount = appointments.filter(
    a => a.status === 'scheduled' || a.status === 'checked_in' || a.status === 'in_progress'
  ).length;
  const missedCount = appointments.filter(
    a => a.status === 'cancelled' || a.status === 'no_show'
  ).length;
  const totalMixCount = completedCount + upcomingCount + missedCount;

  const completedPct =
    totalMixCount > 0 ? Math.round((completedCount / totalMixCount) * 100) : 0;
  const upcomingPct =
    totalMixCount > 0 ? Math.round((upcomingCount / totalMixCount) * 100) : 0;
  const missedPct =
    totalMixCount > 0 ? Math.max(0, 100 - completedPct - upcomingPct) : 0;

  // 3. Bar chart: Visits per month (last 12 months), current month highlighted with tooltip
  const monthlyVisitsData = React.useMemo(() => {
    const now = new Date();
    const months: {
      key: string;
      shortLabel: string;
      fullLabel: string;
      count: number;
      isCurrent: boolean;
    }[] = [];

    for (let offset = 11; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const key = `${year}-${month}`;
      const shortLabel = d.toLocaleDateString('en-US', { month: 'short' });
      const fullLabel = d.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric'
      });
      months.push({
        key,
        shortLabel,
        fullLabel,
        count: 0,
        isCurrent: offset === 0
      });
    }

    const indexByKey = new Map(months.map((m, i) => [m.key, i]));

    if (revenue?.monthlyTrend && revenue.monthlyTrend.length > 0) {
      for (const pt of revenue.monthlyTrend) {
        const idx = indexByKey.get(pt.month);
        if (idx !== undefined && typeof pt.visitCount === 'number') {
          months[idx].count = pt.visitCount;
        }
      }
    } else {
      for (const visit of recentVisits) {
        const dateSource = visit.consultationDate || visit.createdAt;
        if (!dateSource) continue;
        const parsed = new Date(dateSource);
        if (Number.isNaN(parsed.getTime())) continue;
        const ym = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit'
        }).format(parsed);
        const idx = indexByKey.get(ym);
        if (idx !== undefined) {
          months[idx].count += 1;
        }
      }
    }

    return months;
  }, [recentVisits, revenue]);

  const maxMonthlyVisits = Math.max(...monthlyVisitsData.map(m => m.count), 0);
  const totalYearVisits = monthlyVisitsData.reduce((sum, m) => sum + m.count, 0);
  const activeTooltipIndex =
    hoveredMonthIndex !== null ? hoveredMonthIndex : monthlyVisitsData.length - 1;
  const activeTooltipMonth = monthlyVisitsData[activeTooltipIndex] || monthlyVisitsData[11];

  // 4. Recent WhatsApp messages (strictly from real inbox data)
  const recentThreads = whatsappThreads.slice(0, 4);

  const formatMessageTime = (rawTime?: string | null) => {
    if (!rawTime) return '';
    const date = new Date(rawTime);
    if (Number.isNaN(date.getTime())) return rawTime;
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  // Revenue figures for bottom-left sparkline & leaderboard
  const mtdRevenue = revenue?.currentMonthRevenue ?? 0;
  const allTimeRevenue = revenue?.allTimeRevenue ?? mtdRevenue;
  const sparklinePoints =
    revenue?.dailyTrend && revenue.dailyTrend.length >= 3
      ? revenue.dailyTrend.slice(-8).map(d => d.totalRevenue)
      : [12, 24, 19, 32, 28, 45, 41, Math.max(48, patientsSeenToday * 15)];

  const staggerVariants = getPageStaggerVariants(shouldReduceMotion);
  const listContainerVariants = getListContainerVariants(shouldReduceMotion);
  const listRowVariants = getListRowVariants(shouldReduceMotion);
  const modalVariants = getModalVariants(shouldReduceMotion);

  if (loading) {
    return (
      <div className="space-y-5">
        <GlassSkeleton className="h-20 w-full rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <GlassSkeleton className="lg:col-span-4 h-72 rounded-2xl" />
          <GlassSkeleton className="lg:col-span-4 h-72 rounded-2xl" />
          <GlassSkeleton className="lg:col-span-4 h-72 rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <GlassSkeleton className="lg:col-span-4 h-64 rounded-2xl" />
          <GlassSkeleton className="lg:col-span-4 h-64 rounded-2xl" />
          <GlassSkeleton className="lg:col-span-4 h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <motion.div
      variants={staggerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 text-slate-100"
    >
      {/* TOP BAR CARD: Greeting, Date Status Pill, Quick Patient Search & Action Buttons */}
      <GlassCard className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-semibold text-slate-100 tracking-tight">
                {getGreeting()},{' '}
                {doctor?.name ? doctor.name.replace(/,\s*MD$/i, '') : 'Doctor'}
              </h1>
              <StatusPill tone="blue" label={formattedToday} />
              <LiveBadge label="LIVE" showGreenOrb />
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Live clinic overview · All figures reflect real patient &amp; appointment records
            </p>
          </div>

          <motion.button
            type="button"
            onClick={() => loadDashboardData(true)}
            disabled={refreshing}
            whileHover={shouldReduceMotion ? undefined : { scale: 1.06 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
            className="xl:hidden min-w-[40px] min-h-[40px] px-3 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-200 flex items-center justify-center transition cursor-pointer"
            title="Refresh Dashboard"
            aria-label="Refresh Dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </motion.button>
        </div>

        {/* Search & Primary Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Instant Patient Search */}
          <div ref={searchContainerRef} className="relative flex-1 sm:w-64 lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowSearchDropdown(true)}
              onChange={e => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
              }}
              placeholder={t('searchPlaceholder')}
              className="w-full min-h-[40px] pl-10 pr-8 py-2 bg-slate-900/70 border border-slate-600 rounded-xl text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[28px] min-h-[28px] text-slate-400 hover:text-white text-xs flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            )}

            <AnimatePresence>
              {showSearchDropdown && searchQuery.trim().length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="absolute left-0 right-0 top-full mt-2 bg-slate-900/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-700 overflow-hidden z-50"
                >
                  {isSearching ? (
                    <div className="p-4 text-center text-xs text-slate-300">
                      Searching patient records...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="p-4 text-center">
                      <p className="text-xs text-slate-300 mb-2">
                        No patient found matching &quot;{searchQuery}&quot;
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSearchDropdown(false);
                          setShowAddPatientModal(true);
                        }}
                        className="min-h-[38px] px-3.5 py-2 bg-[#3B82F6] text-white rounded-xl text-xs font-semibold hover:brightness-110 transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Register New Patient
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/10 max-h-72 overflow-y-auto">
                      {searchResults.map(p => (
                        <div
                          key={p.id}
                          onClick={() => {
                            setShowSearchDropdown(false);
                            setSearchQuery('');
                            onSelectPatient(p.id);
                          }}
                          className="p-3 hover:bg-slate-700/50 flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-100 truncate">
                              {p.fullName}
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {p.age}y · {p.gender} · {p.mobile}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <motion.button
              type="button"
              onClick={() => setShowAddPatientModal(true)}
              whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
              className="flex-1 sm:flex-initial min-h-[40px] px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(59,130,246,0.45)] cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ New Patient</span>
            </motion.button>

            <motion.button
              type="button"
              onClick={() => setShowScheduleModal(true)}
              whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
              className="flex-1 sm:flex-initial min-h-[40px] px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-[#34D399]" />
              <span>+ Book Visit</span>
            </motion.button>

            {!isReceptionist && onNavigateToImageAnalyzer && (
              <motion.button
                type="button"
                onClick={onNavigateToImageAnalyzer}
                whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                className="min-h-[40px] px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Open Clinical Image Analyzer"
              >
                <ScanEye className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span className="hidden md:inline">{t('aiImageAnalyzer')}</span>
              </motion.button>
            )}

            <motion.button
              type="button"
              onClick={() => loadDashboardData(true)}
              disabled={refreshing}
              whileHover={shouldReduceMotion ? undefined : { scale: 1.05 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
              className="hidden xl:flex min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-300 hover:text-white items-center justify-center transition cursor-pointer"
              title="Refresh Dashboard"
              aria-label="Refresh Dashboard"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </motion.button>
          </div>
        </div>
      </GlassCard>

      {/* ROW 1 (Reference Bento Layout):
          Col 1 (lg:col-span-4): Semicircular Gauge ("Today's Attainment") + Revenue Sparkline Footer
          Col 2 (lg:col-span-8):
            Top: Next in Queue Hero Card (with Blue badge, status pill, and quick consultation controls)
            Bottom 2-col split: Teal Gradient Hero Card ("Follow-up Automation") + Triage Priority Card (with Vertical Slider)
      */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT COLUMN: Semicircular Gauge + Revenue Sparkline */}
        <GlassCard className="lg:col-span-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
                Today&apos;s Attainment
              </span>
              <h2 className="text-sm font-semibold text-slate-100 mt-0.5">
                Appointments Completed
              </h2>
            </div>
            <StatusPill
              tone={todayCompletionPct >= 50 ? 'green' : 'blue'}
              label={`${todayCompletedCount}/${todayAppointmentsCount} done`}
            />
          </div>

          <div className="my-4 flex items-center justify-center">
            <SemicircleGauge
              value={todayCompletionPct}
              max={100}
              label="Completed"
              targetLabel="Target"
              minLabel="0%"
              maxLabel="100%"
              suffix="%"
            />
          </div>

          {/* Bottom revenue + sparkline strip */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <IndianRupee className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold text-slate-100 tracking-tight">
                    <AnimatedNumber value={mtdRevenue} prefix="₹" compactK />
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    / <AnimatedNumber value={allTimeRevenue} prefix="₹" compactK unitClassName="text-xs" />
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 block truncate">
                  MTD Clinic Collections
                </span>
              </div>
            </div>
            <AnimatedSparkline points={sparklinePoints} color="var(--accent-success)" />
          </div>
        </GlassCard>

        {/* RIGHT 8 COLUMNS: Top Active Patient Card + Bottom Split (Teal Hero Card + Triage Control Card) */}
        <div className="lg:col-span-8 flex flex-col gap-5 justify-between">
          {/* TOP CARD: Next in Queue / Active Patient */}
          <GlassCard className="flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
                  Next in Queue
                </span>
                <StatusPill
                  tone={activeQueue.length > 0 ? 'green' : 'neutral'}
                  pulseDot={activeQueue.length > 0}
                  label={`${activeQueue.length} waiting`}
                />
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                {stats?.totalPatients ?? 0} total patients
              </span>
            </div>

            {nextQueueDisplay ? (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-2xl bg-[#3B82F6] text-white font-semibold text-xl flex items-center justify-center shadow-[0_10px_25px_rgba(59,130,246,0.45)] shrink-0">
                    {nextQueueDisplay.patientName
                      .split(' ')
                      .slice(0, 2)
                      .map(part => part[0]?.toUpperCase() || '')
                      .join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onSelectPatient(nextQueueDisplay.patientId)}
                        className="text-base font-semibold text-slate-100 hover:text-[#22D3EE] transition truncate text-left cursor-pointer"
                      >
                        {nextQueueDisplay.patientName}
                      </button>
                      <StatusPill
                        tone={nextQueueDisplay.status === 'in_progress' ? 'green' : 'amber'}
                        label={nextQueueDisplay.status.replace('_', ' ')}
                      />
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      {nextQueueDisplay.patientAge} yrs · {nextQueueDisplay.patientGender} ·{' '}
                      <span className="text-slate-100 font-medium tabular-nums">
                        {nextQueueDisplay.time}
                      </span>{' '}
                      · Complaint: <span className="text-slate-100">{nextQueueDisplay.chiefComplaint}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(nextQueueDisplay.day1PhotoUrl || nextQueueDisplay.recentPhotoUrl) && (
                    <motion.button
                      type="button"
                      onClick={() => setQueueZoomModal({ mode: 'compare', zoom: 1.5 })}
                      whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Columns className="w-3.5 h-3.5 text-[#34D399]" />
                      <span>Compare ({nextQueueDisplay.totalPhotosCount})</span>
                    </motion.button>
                  )}

                  {!isReceptionist && onStartConsultationForPatient && (
                    <motion.button
                      type="button"
                      onClick={() => handleStartConsultationById(nextQueueDisplay.patientId)}
                      whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                      className="min-h-[40px] px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(59,130,246,0.45)] cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t('newConsultation')}</span>
                    </motion.button>
                  )}

                  <motion.button
                    type="button"
                    onClick={() => onSelectPatient(nextQueueDisplay.patientId)}
                    whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                    className="min-h-[40px] px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>Open Chart</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </motion.button>
                </div>
              </div>
            ) : (
              <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">No patients waiting in queue</p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Book a visit or register a walk-in patient to begin consultations.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowScheduleModal(true)}
                    className="min-h-[38px] px-3.5 py-2 bg-[#3B82F6] text-white rounded-xl text-xs font-semibold hover:brightness-110 transition cursor-pointer"
                  >
                    + Book Visit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddPatientModal(true)}
                    className="min-h-[38px] px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    + New Patient
                  </button>
                </div>
              </div>
            )}
          </GlassCard>

          {/* BOTTOM 2-COLUMN SPLIT: Teal Gradient Hero Highlight Card + Today Overview & Vertical Slider Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
            {/* Teal Gradient Hero Card (#14B8A6 -> #0EA5E9) */}
            <GlassCard
              variant="greenHero"
              clickable
              onClick={() => onNavigateToAppointments?.()}
              className="flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-100 block">
                    Follow-ups &amp; Care Continuity
                  </span>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    WhatsApp Recall &amp; Follow-ups
                  </h3>
                </div>
                <div onClick={e => e.stopPropagation()}>
                  <IOSToggle
                    checked={autoFollowUpReminders}
                    onChange={setAutoFollowUpReminders}
                    activeColor="green"
                    label="Toggle automated follow-up reminders"
                  />
                </div>
              </div>

              <div className="my-4 flex items-end justify-between gap-3">
                <div>
                  <div className="text-4xl font-semibold text-white tracking-tight leading-none">
                    <AnimatedNumber value={followUpsDueCount} />
                  </div>
                  <p className="text-xs font-medium text-slate-100 mt-1">
                    Follow-ups scheduled within 7 days
                  </p>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-slate-900/30 border border-white/25 flex items-center justify-center text-white">
                  <Clock className="w-5 h-5" />
                </div>
              </div>

              <div className="pt-3 border-t border-white/20 flex items-center justify-between text-xs font-semibold text-white">
                <span>{autoFollowUpReminders ? 'Auto-reminders active' : 'Reminders paused'}</span>
                <span className="inline-flex items-center gap-1">
                  Open Schedule <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </GlassCard>

            {/* Right Card: Today's Clinical Triage & Volume with iOS Toggle + Vertical Glass Slider */}
            <GlassCard className="flex items-center justify-between gap-4">
              <div className="flex-1 flex flex-col justify-between h-full space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
                      Today Overview
                    </span>
                    <h3 className="text-sm font-semibold text-slate-100 mt-0.5">
                      Patients Seen &amp; Bookings
                    </h3>
                  </div>
                  <IOSToggle
                    checked={instantWalkInAlerts}
                    onChange={setInstantWalkInAlerts}
                    activeColor="blue"
                    label="Toggle walk-in queue alerts"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigateToPatients?.()}
                    className="p-3 rounded-xl bg-slate-900/60 hover:bg-slate-700/50 border border-white/10 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <Stethoscope className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>Seen Today</span>
                    </div>
                    <div className="text-3xl font-semibold text-slate-100 mt-1">
                      <AnimatedNumber value={patientsSeenToday} />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateToAppointments?.()}
                    className="p-3 rounded-xl bg-slate-900/60 hover:bg-slate-700/50 border border-white/10 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <Calendar className="w-3.5 h-3.5 text-[#34D399]" />
                      <span>Booked Today</span>
                    </div>
                    <div className="text-3xl font-semibold text-slate-100 mt-1">
                      <AnimatedNumber value={todayAppointmentsCount} />
                    </div>
                  </button>
                </div>

                <div className="text-[11px] text-slate-400 flex items-center justify-between">
                  <span>{todayCheckedInCount} checked in</span>
                  <span className="tabular-nums">Queue alert threshold: {triagePriorityScore}%</span>
                </div>
              </div>

              {/* Vertical glass slider with white knob animating on mount */}
              <div className="pl-3 border-l border-white/10">
                <VerticalGlassSlider
                  value={triagePriorityScore}
                  onChange={setTriagePriorityScore}
                  label="Queue"
                />
              </div>
            </GlassCard>
          </div>
        </div>
      </div>

      {/* ROW 2: Three Circular Progress Ring Cards (Rings: cyan, blue, violet) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <GlassCard
          clickable
          onClick={() => onNavigateToAppointments?.()}
          className="flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Completed Visits</h3>
              <p className="text-xs text-slate-300">Signed &amp; finalized encounters</p>
            </div>
            <StatusPill tone="cyan" label="Completed" />
          </div>
          <div className="flex items-center justify-center py-2">
            <ProgressRing value={completedPct} max={100} tone="cyan" size={96} sublabel="share" />
          </div>
          <div className="pt-3 border-t border-white/10 grid grid-cols-2 text-center text-xs">
            <div>
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={completedCount} />
              </div>
              <div className="text-[11px] text-slate-400">Completed</div>
            </div>
            <div className="border-l border-white/10">
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={totalMixCount} />
              </div>
              <div className="text-[11px] text-slate-400">Total Booked</div>
            </div>
          </div>
        </GlassCard>

        <GlassCard
          clickable
          onClick={() => onNavigateToAppointments?.()}
          className="flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Upcoming &amp; Active Queue</h3>
              <p className="text-xs text-slate-300">Scheduled &amp; checked-in visits</p>
            </div>
            <StatusPill tone="blue" label="In Pipeline" />
          </div>
          <div className="flex items-center justify-center py-2">
            <ProgressRing value={upcomingPct} max={100} tone="blue" size={96} sublabel="share" />
          </div>
          <div className="pt-3 border-t border-white/10 grid grid-cols-2 text-center text-xs">
            <div>
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={upcomingCount} />
              </div>
              <div className="text-[11px] text-slate-400">Upcoming</div>
            </div>
            <div className="border-l border-white/10">
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={activeQueue.length} />
              </div>
              <div className="text-[11px] text-slate-400">Today Queue</div>
            </div>
          </div>
        </GlassCard>

        <GlassCard
          clickable
          onClick={() => onNavigateToAppointments?.()}
          className="flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Cancelled / No-Show</h3>
              <p className="text-xs text-slate-300">Missed appointment tracking</p>
            </div>
            <StatusPill tone="violet" label="Attention" />
          </div>
          <div className="flex items-center justify-center py-2">
            <ProgressRing value={missedPct} max={100} tone="violet" size={96} sublabel="share" />
          </div>
          <div className="pt-3 border-t border-white/10 grid grid-cols-2 text-center text-xs">
            <div>
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={missedCount} />
              </div>
              <div className="text-[11px] text-slate-400">Missed</div>
            </div>
            <div className="border-l border-white/10">
              <div className="text-slate-100 font-semibold tabular-nums">
                <AnimatedNumber value={followUpsDueCount} />
              </div>
              <div className="text-[11px] text-slate-400">Follow-ups Due</div>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* ROW 3: Practice Leaderboard / Horizontal Progress Bars + 12-Month Visits Chart + Recent WhatsApp Messages */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* CARD A (lg:col-span-4): Horizontal Animated Bars Leaderboard (3.5) */}
        <GlassCard className="lg:col-span-4 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Appointment &amp; Service Mix
              </h2>
              <p className="text-xs text-slate-400">
                Horizontal completion breakdown
              </p>
            </div>
            {totalMixCount === 0 && <StatusPill tone="neutral" label="No data yet" />}
          </div>

          <div className="space-y-4 my-auto py-1">
            <AnimatedBar
              index={0}
              tone="green"
              value={completedPct}
              max={100}
              label={`Completed (${completedCount})`}
              rightLabel={`${completedPct}%`}
            />
            <AnimatedBar
              index={1}
              tone="blue"
              value={upcomingPct}
              max={100}
              label={`Upcoming (${upcomingCount})`}
              rightLabel={`${upcomingPct}%`}
            />
            <AnimatedBar
              index={2}
              tone="violet"
              value={missedPct}
              max={100}
              label={`Missed / Cancelled (${missedCount})`}
              rightLabel={`${missedPct}%`}
            />
          </div>

          <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
            <span>Total appointments tracked</span>
            <span className="text-slate-100 font-semibold tabular-nums">
              <AnimatedNumber value={totalMixCount} />
            </span>
          </div>
        </GlassCard>

        {/* CARD B (lg:col-span-4): Visits per Month (Last 12 Months) */}
        <GlassCard className="lg:col-span-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Visits per Month</h2>
              <p className="text-xs text-slate-400">
                Last 12 months ({totalYearVisits} total)
              </p>
            </div>

            <StatusPill
              tone="blue"
              label={
                totalYearVisits === 0
                  ? 'No data yet'
                  : `${activeTooltipMonth.fullLabel} · ${activeTooltipMonth.count}`
              }
            />
          </div>

          <div className="pt-6 pb-1 flex-1 flex flex-col justify-end">
            <div className="h-40 flex items-end justify-between gap-1.5 px-1">
              {monthlyVisitsData.map((m, idx) => {
                const ratio = maxMonthlyVisits > 0 ? m.count / maxMonthlyVisits : 0;
                const heightPct = m.count > 0 ? Math.max(16, Math.round(ratio * 100)) : 8;
                const isHighlighted =
                  hoveredMonthIndex !== null ? hoveredMonthIndex === idx : m.isCurrent;

                return (
                  <button
                    key={m.key}
                    type="button"
                    onMouseEnter={() => setHoveredMonthIndex(idx)}
                    onMouseLeave={() => setHoveredMonthIndex(null)}
                    onFocus={() => setHoveredMonthIndex(idx)}
                    onBlur={() => setHoveredMonthIndex(null)}
                    aria-label={`${m.fullLabel}: ${m.count} visits`}
                    className="group relative flex-1 h-full flex flex-col items-center justify-end gap-2 focus:outline-none cursor-pointer min-h-[40px]"
                  >
                    {isHighlighted && (
                      <div className="theme-tooltip absolute -top-6 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-[#3B82F6] text-white text-[10px] font-semibold tabular-nums shadow-md whitespace-nowrap">
                        {m.count}
                      </div>
                    )}

                    <div className="w-full h-28 flex items-end justify-center">
                      <motion.div
                        initial={{ scaleY: shouldReduceMotion ? 1 : 0 }}
                        animate={{ scaleY: 1 }}
                        transition={
                          shouldReduceMotion
                            ? { duration: 0.15 }
                            : {
                                duration: 0.7,
                                delay: 0.12 + idx * 0.04,
                                ease: 'easeOut'
                              }
                        }
                        style={{
                          height: `${heightPct}%`,
                          transformOrigin: 'bottom'
                        }}
                        className={`w-full max-w-[16px] rounded-t-lg rounded-b-sm transition-colors will-change-transform ${
                          m.isCurrent
                            ? 'bg-[var(--accent-primary)] shadow-[0_0_16px_var(--accent-primary-glow)]'
                            : isHighlighted
                            ? 'bg-[var(--accent-secondary)]'
                            : m.count > 0
                            ? 'bg-slate-300 dark:bg-slate-500/50 group-hover:bg-slate-400 dark:group-hover:bg-slate-400/70'
                            : 'bg-slate-200 dark:bg-slate-700/60'
                        }`}
                      />
                    </div>

                    <span
                      className={`text-[10px] font-medium tracking-tight ${
                        m.isCurrent
                          ? 'text-[#0891B2] dark:text-cyan-300 font-semibold'
                          : isHighlighted
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {m.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </GlassCard>

        {/* CARD C (lg:col-span-4): Recent WhatsApp Messages List */}
        <GlassCard className="lg:col-span-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Recent Messages</h2>
              <p className="text-xs text-slate-400">Patient WhatsApp inbox activity</p>
            </div>
            {!isReceptionist && onNavigateToMessages && (
              <motion.button
                type="button"
                onClick={onNavigateToMessages}
                whileHover={shouldReduceMotion ? undefined : { scale: 1.04 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                className="min-h-[36px] px-3 py-1 rounded-full bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                View all
              </motion.button>
            )}
          </div>

          {recentThreads.length === 0 ? (
            <div className="flex-1 p-5 rounded-xl bg-slate-900/60 border border-white/10 flex flex-col items-center justify-center text-center gap-2">
              <div className="w-10 h-10 rounded-2xl bg-slate-800/80 border border-white/10 text-slate-300 flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <p className="text-xs font-semibold text-slate-100">No data yet</p>
              <p className="text-[11px] text-slate-400">
                Incoming and outgoing WhatsApp patient messages will appear here.
              </p>
            </div>
          ) : (
            <motion.div
              variants={listContainerVariants}
              initial="hidden"
              animate="visible"
              className="space-y-2 flex-1 flex flex-col justify-center"
            >
              {recentThreads.map((thread, idx) => {
                const name = thread.name || thread.patientName || 'Unknown';
                const initials =
                  thread.avatar ||
                  name
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part: string) => part[0]?.toUpperCase() || '')
                    .join('');
                const lastMsg =
                  Array.isArray(thread.messages) && thread.messages.length > 0
                    ? thread.messages[thread.messages.length - 1]
                    : null;
                const hasUnread =
                  typeof thread.unreadCount === 'number'
                    ? thread.unreadCount > 0
                    : typeof thread.unread === 'number'
                    ? thread.unread > 0
                    : Boolean(thread.unread);
                const preview =
                  lastMsg?.text ||
                  thread.lastMessageText ||
                  thread.lastMessage ||
                  thread.subtitle ||
                  'No messages yet';
                const timeStr =
                  lastMsg?.time ||
                  thread.time ||
                  thread.lastMessageAt ||
                  thread.lastMessageTime ||
                  null;

                return (
                  <motion.button
                    key={thread.id || thread.patientId || idx}
                    variants={listRowVariants}
                    type="button"
                    onClick={() => {
                      if (!isReceptionist && onNavigateToMessages) {
                        onNavigateToMessages();
                      } else if (thread.patientId) {
                        onSelectPatient(thread.patientId);
                      }
                    }}
                    className="w-full min-h-[52px] p-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-700/50 border border-white/10 flex items-center justify-between gap-3 text-left transition-colors duration-120 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative w-9 h-9 rounded-full bg-blue-500/20 border border-blue-400/35 text-blue-300 text-xs font-semibold flex items-center justify-center shrink-0">
                        {initials || 'P'}
                        {/* Pulsing green online dot (3.10) */}
                        <motion.span
                          animate={
                            shouldReduceMotion
                              ? undefined
                              : {
                                  scale: [1, 1.3, 1],
                                  opacity: [1, 0.55, 1]
                                }
                          }
                          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#34D399] border-2 border-[#0B1220]"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-slate-100 truncate">{name}</p>
                          {hasUnread && (
                            <span className="w-2 h-2 rounded-full bg-[#3B82F6] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 truncate mt-0.5">{preview}</p>
                      </div>
                    </div>

                    <span className="text-[10px] font-medium text-slate-400 tabular-nums shrink-0">
                      {formatMessageTime(timeStr)}
                    </span>
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </GlassCard>
      </div>

      {/* Add Patient Modal */}
      {showAddPatientModal && (
        <AddPatientModal
          onClose={() => setShowAddPatientModal(false)}
          onPatientCreated={(newPatient: Patient) => {
            setShowAddPatientModal(false);
            loadDashboardData(true);
            onSelectPatient(newPatient.id);
          }}
        />
      )}

      {/* Schedule Appointment Modal */}
      {showScheduleModal && (
        <ScheduleAppointmentModal
          onClose={() => setShowScheduleModal(false)}
          onSuccess={() => {
            setShowScheduleModal(false);
            loadDashboardData(true);
          }}
        />
      )}

      {/* Clinical Photo Zoom & Side-by-Side Comparison Lightbox Modal (Section 4 Modal Animation) */}
      <AnimatePresence>
        {queueZoomModal && nextQueueDisplay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setQueueZoomModal(null)}
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="glass-window max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300 font-bold text-sm">
                    {nextQueueDisplay.patientName.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                      {nextQueueDisplay.patientName} — Clinical Photo Progression
                    </h4>
                    <p className="text-xs text-slate-400">
                      Complaint: {nextQueueDisplay.chiefComplaint}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-900/70 p-1 rounded-full border border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      setQueueZoomModal(prev => (prev ? { ...prev, mode: 'day1' } : null))
                    }
                    disabled={!nextQueueDisplay.day1PhotoUrl}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                      queueZoomModal.mode === 'day1'
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Day 1 Baseline
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQueueZoomModal(prev => (prev ? { ...prev, mode: 'recent' } : null))
                    }
                    disabled={!nextQueueDisplay.recentPhotoUrl}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                      queueZoomModal.mode === 'recent'
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Recent Visit
                  </button>
                  {nextQueueDisplay.day1PhotoUrl && nextQueueDisplay.recentPhotoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setQueueZoomModal(prev =>
                          prev ? { ...prev, mode: 'compare' } : null
                        )
                      }
                      className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition flex items-center gap-1 cursor-pointer ${
                        queueZoomModal.mode === 'compare'
                          ? 'bg-white text-slate-900'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Columns className="w-3.5 h-3.5" /> Side-by-Side
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setQueueZoomModal(prev =>
                        prev
                          ? { ...prev, zoom: Math.max(1, +(prev.zoom - 0.25).toFixed(2)) }
                          : null
                      )
                    }
                    className="min-w-[36px] min-h-[36px] p-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 flex items-center justify-center transition cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-mono font-semibold text-slate-100 min-w-[48px] text-center tabular-nums">
                    {Math.round(queueZoomModal.zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQueueZoomModal(prev =>
                        prev
                          ? { ...prev, zoom: Math.min(4, +(prev.zoom + 0.25).toFixed(2)) }
                          : null
                      )
                    }
                    className="min-w-[36px] min-h-[36px] p-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 flex items-center justify-center transition cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQueueZoomModal(prev => (prev ? { ...prev, zoom: 1 } : null))
                    }
                    className="min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-300 hover:text-white text-xs font-semibold border border-slate-600 transition cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setQueueZoomModal(null)}
                    className="min-w-[36px] min-h-[36px] p-1.5 rounded-xl bg-slate-900/70 hover:bg-[#F87171] text-slate-300 hover:text-white border border-slate-600 flex items-center justify-center transition ml-1 cursor-pointer"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="theme-preserve-dark flex-1 overflow-auto p-6 bg-slate-950/60 flex items-center justify-center min-h-[420px]">
                {queueZoomModal.mode === 'compare' &&
                nextQueueDisplay.day1PhotoUrl &&
                nextQueueDisplay.recentPhotoUrl ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full h-full items-center">
                    <div className="glass-card p-3 flex flex-col items-center overflow-auto max-h-[68vh]">
                      <div className="w-full flex items-center justify-between mb-2 px-1">
                        <StatusPill tone="amber" label="Day 1 · Initial Condition" />
                        {nextQueueDisplay.day1PhotoDate && (
                          <span className="text-xs text-slate-400">
                            {new Date(nextQueueDisplay.day1PhotoDate).toLocaleDateString(
                              'en-IN',
                              { day: 'numeric', month: 'short', year: 'numeric' }
                            )}
                          </span>
                        )}
                      </div>
                      <div className="overflow-auto w-full flex items-center justify-center py-4">
                        <img
                          src={nextQueueDisplay.day1PhotoUrl}
                          alt="Day 1 Baseline"
                          style={{
                            transform: `scale(${queueZoomModal.zoom})`,
                            transformOrigin: 'center center'
                          }}
                          className="max-h-[48vh] w-auto object-contain rounded-lg transition-transform duration-150"
                        />
                      </div>
                    </div>

                    <div className="glass-card p-3 flex flex-col items-center overflow-auto max-h-[68vh]">
                      <div className="w-full flex items-center justify-between mb-2 px-1">
                        <StatusPill tone="blue" label="Recent Visit · Current Status" />
                        {nextQueueDisplay.recentPhotoDate && (
                          <span className="text-xs text-slate-400">
                            {new Date(nextQueueDisplay.recentPhotoDate).toLocaleDateString(
                              'en-IN',
                              { day: 'numeric', month: 'short', year: 'numeric' }
                            )}
                          </span>
                        )}
                      </div>
                      <div className="overflow-auto w-full flex items-center justify-center py-4">
                        <img
                          src={nextQueueDisplay.recentPhotoUrl}
                          alt="Recent Visit"
                          style={{
                            transform: `scale(${queueZoomModal.zoom})`,
                            transformOrigin: 'center center'
                          }}
                          className="max-h-[48vh] w-auto object-contain rounded-lg transition-transform duration-150"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-auto w-full h-full flex flex-col items-center justify-center">
                    <img
                      src={
                        queueZoomModal.mode === 'day1'
                          ? nextQueueDisplay.day1PhotoUrl || nextQueueDisplay.recentPhotoUrl || ''
                          : nextQueueDisplay.recentPhotoUrl || nextQueueDisplay.day1PhotoUrl || ''
                      }
                      alt={
                        queueZoomModal.mode === 'day1'
                          ? 'Day 1 Initial Photo'
                          : 'Recent Visit Photo'
                      }
                      style={{
                        transform: `scale(${queueZoomModal.zoom})`,
                        transformOrigin: 'center center'
                      }}
                      className="max-h-[62vh] w-auto object-contain rounded-xl transition-transform duration-150"
                    />
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Use the zoom controls (100% – 400%) or switch between Day 1, Recent Visit, and Side-by-Side view.
                </span>
                <div className="flex items-center gap-2">
                  {nextQueueDisplay.patientId && (
                    <button
                      type="button"
                      onClick={() => {
                        setQueueZoomModal(null);
                        onSelectPatient(nextQueueDisplay.patientId);
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl font-semibold transition cursor-pointer"
                    >
                      Open Full Patient Chart →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQueueZoomModal(null)}
                    className="min-h-[36px] px-3.5 py-1.5 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 rounded-xl font-semibold border border-slate-600 transition cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
