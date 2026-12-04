import React, { useState, useEffect } from 'react';
import { Appointment, AppointmentStatus, Patient } from '../types';
import { api, subscribeToClinicRealtimeEvents } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import { ScheduleAppointmentModal } from './ScheduleAppointmentModal';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getPageStaggerVariants,
  getListContainerVariants,
  getListRowVariants,
  getDetailPanelVariants,
  getModalVariants,
  GlassCard,
  AnimatedNumber,
  GlassFilterTabs,
  StatusPill,
  GlassSkeleton
} from '../lib/motion';
import {
  Calendar,
  Clock,
  Search,
  CheckCircle2,
  XCircle,
  FileText,
  Eye,
  Trash2,
  X,
  ArrowRight,
  Phone,
  Plus,
  Stethoscope,
  Bell,
  Loader2
} from 'lucide-react';

interface AppointmentsViewProps {
  onSelectPatient: (patientId: string) => void;
  onStartConsultationForPatient?: (patient: Patient) => void;
}

type FilterTab = 'all' | 'today' | 'upcoming' | 'follow_ups' | 'completed';

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  onSelectPatient,
  onStartConsultationForPatient
}) => {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const cachedAppts = api.appointments.getCachedList();
  const [appointments, setAppointments] = useState<Appointment[]>(() => cachedAppts);
  const [isLoading, setIsLoading] = useState(() => cachedAppts.length === 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null);
  const [selectedPreviewId, setSelectedPreviewId] = useState<string | null>(
    () => cachedAppts[0]?.id ?? null
  );

  // Modals
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [reschedulingAppointment, setReschedulingAppointment] = useState<Appointment | null>(null);
  const [viewingAppointment, setViewingAppointment] = useState<Appointment | null>(null);
  const [deleteConfirmAppt, setDeleteConfirmAppt] = useState<Appointment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSendingReminders, setIsSendingReminders] = useState(false);

  const loadAppointments = () => {
    setIsLoading(true);
    api.appointments
      .list()
      .then(res => {
        setAppointments(res.appointments);
        setSelectedPreviewId(prev => {
          if (prev && res.appointments.some(a => a.id === prev)) return prev;
          return res.appointments[0]?.id ?? null;
        });
      })
      .catch(err => console.warn('Failed to load appointments:', err))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadAppointments();
    const unsubscribe = subscribeToClinicRealtimeEvents(evt => {
      if (evt.type === 'appointment:created' && evt.appointment) {
        const created = evt.appointment as Appointment;
        setAppointments(prev =>
          prev.some(a => a.id === created.id) ? prev : [created, ...prev]
        );
      } else if (
        (evt.type === 'appointment:updated' || evt.type === 'appointment:status_updated') &&
        evt.appointment
      ) {
        const updated = evt.appointment as Appointment;
        setAppointments(prev => prev.map(a => (a.id === updated.id ? updated : a)));
        if (evt.type === 'appointment:status_updated') {
          setNotificationMessage(
            `Patient ${updated.patientName} ${evt.patientAction || 'updated'} their appointment via WhatsApp.`
          );
          setTimeout(() => setNotificationMessage(null), 5000);
        }
      } else if (evt.type === 'appointment:deleted' && evt.appointmentId) {
        setAppointments(prev => prev.filter(a => a.id !== evt.appointmentId));
      } else if (evt.type === 'walkin:patient_registered' && evt.appointment) {
        const created = evt.appointment as Appointment;
        setAppointments(prev =>
          prev.some(a => a.id === created.id) ? prev : [created, ...prev]
        );
      }
    });
    return () => unsubscribe();
  }, []);

  const handleSendReminders = async () => {
    setIsSendingReminders(true);
    try {
      const res = await api.appointments.sendReminders({
        date: selectedDate || undefined
      });
      setNotificationMessage(res.message);
      setTimeout(() => setNotificationMessage(null), 4500);
    } catch (err: unknown) {
      setNotificationMessage(
        err instanceof Error ? err.message : 'Failed to dispatch appointment reminders'
      );
      setTimeout(() => setNotificationMessage(null), 4500);
    } finally {
      setIsSendingReminders(false);
    }
  };

  const todayStr = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().split('T')[0]; // IST day

  const handleDelete = async (apptId: string) => {
    setIsDeleting(true);
    try {
      await api.appointments.delete(apptId);
      setAppointments(prev => prev.filter(a => a.id !== apptId));
      if (viewingAppointment?.id === apptId) {
        setViewingAppointment(null);
      }
      setDeleteConfirmAppt(null);
    } catch (err) {
      console.error('Failed to delete appointment:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleScheduleSuccess = (savedAppt: Appointment) => {
    const wasReschedule = Boolean(reschedulingAppointment);
    setShowScheduleModal(false);
    setReschedulingAppointment(null);
    setAppointments(prev =>
      prev.some(a => a.id === savedAppt.id)
        ? prev.map(a => (a.id === savedAppt.id ? savedAppt : a))
        : [savedAppt, ...prev]
    );
    if (viewingAppointment?.id === savedAppt.id) {
      setViewingAppointment(savedAppt);
    }
    setSelectedPreviewId(savedAppt.id);
    loadAppointments();
    if (savedAppt.date === todayStr) {
      setActiveTab('today');
    } else if (savedAppt.type === 'follow_up') {
      setActiveTab('follow_ups');
    } else {
      setActiveTab('upcoming');
    }
    setNotificationMessage(
      wasReschedule
        ? `Appointment rescheduled for ${savedAppt.patientName} to ${savedAppt.date} at ${savedAppt.time}.`
        : `Appointment scheduled for ${savedAppt.patientName} on ${savedAppt.date} at ${savedAppt.time}.`
    );
    setTimeout(() => setNotificationMessage(null), 4000);
  };

  const handleUpdateStatus = async (apptId: string, nextStatus: AppointmentStatus) => {
    try {
      const res = await api.appointments.update(apptId, { status: nextStatus });
      if (res.appointment) {
        setAppointments(prev => prev.map(a => (a.id === apptId ? res.appointment : a)));
        if (viewingAppointment?.id === apptId) {
          setViewingAppointment(res.appointment);
        }
        if (nextStatus === 'completed') {
          setActiveTab('completed');
          setNotificationMessage(`Appointment marked as completed. View advanced to Completed.`);
          setTimeout(() => setNotificationMessage(null), 4000);
        } else if (nextStatus === 'checked_in') {
          setNotificationMessage(`Patient checked in.`);
          setTimeout(() => setNotificationMessage(null), 3000);
        } else if (nextStatus === 'cancelled') {
          setNotificationMessage(`Appointment cancelled.`);
          setTimeout(() => setNotificationMessage(null), 3000);
        }
      }
    } catch (err) {
      console.error('Failed to update appointment status:', err);
      setNotificationMessage(
        err instanceof Error ? err.message : 'Failed to update appointment status'
      );
      setTimeout(() => setNotificationMessage(null), 4000);
    }
  };

  const handleStartVisit = async (appt: Appointment) => {
    try {
      await handleUpdateStatus(appt.id, 'in_progress');
      if (onStartConsultationForPatient) {
        const pRes = await api.patients.get(appt.patientId);
        if (pRes.patient) {
          if (viewingAppointment) setViewingAppointment(null);
          onStartConsultationForPatient(pRes.patient);
        }
      } else {
        onSelectPatient(appt.patientId);
      }
    } catch (err) {
      console.error('Failed to start visit:', err);
    }
  };

  // Filtered list
  const filteredAppointments = appointments.filter(a => {
    const matchesSearch =
      a.patientName.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
      a.patientCode.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
      (a.patientMobile && a.patientMobile.includes(searchQuery.trim())) ||
      (a.instructions && a.instructions.toLowerCase().includes(searchQuery.toLowerCase().trim()));

    if (!matchesSearch) return false;
    if (selectedDate && a.date !== selectedDate) return false;

    if (activeTab === 'today') {
      return a.date === todayStr && a.status !== 'cancelled';
    }
    if (activeTab === 'upcoming') {
      return a.date >= todayStr && a.status !== 'completed' && a.status !== 'cancelled';
    }
    if (activeTab === 'follow_ups') {
      return a.type === 'follow_up';
    }
    if (activeTab === 'completed') {
      return a.status === 'completed';
    }

    return true;
  });

  const activePreviewAppt =
    filteredAppointments.find(a => a.id === selectedPreviewId) ||
    filteredAppointments[0] ||
    null;

  // Metrics
  const todayCount = appointments.filter(a => a.date === todayStr && a.status !== 'cancelled').length;
  const upcomingCount = appointments.filter(
    a => a.date > todayStr && a.status !== 'completed' && a.status !== 'cancelled'
  ).length;
  const followUpsCount = appointments.filter(
    a => a.type === 'follow_up' && a.status !== 'cancelled'
  ).length;
  const completedCount = appointments.filter(a => a.status === 'completed').length;

  const getStatusBadge = (status: AppointmentStatus) => {
    switch (status) {
      case 'scheduled':
        return <StatusPill tone="amber" label="Scheduled" />;
      case 'checked_in':
        return <StatusPill tone="blue" label="Checked In" />;
      case 'in_progress':
        return <StatusPill tone="green" pulseDot label="In Consultation" />;
      case 'completed':
        return <StatusPill tone="green" label="Completed" />;
      case 'cancelled':
        return <StatusPill tone="pink" label="Cancelled" />;
      default:
        return null;
    }
  };

  const fmtDate = (d: string) => {
    const x = new Date(`${d}T00:00:00`);
    return isNaN(x.getTime())
      ? d
      : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const getRelativeDateBadge = (dateStr: string, status?: string) => {
    if (status === 'completed' || status === 'cancelled' || status === 'no_show') return null;
    if (dateStr === todayStr) {
      return <StatusPill tone="green" label="Today" />;
    }
    const today = new Date(todayStr);
    const target = new Date(dateStr);
    const diffTime = target.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      return <StatusPill tone="blue" label="Tomorrow" />;
    }
    if (diffDays > 1 && diffDays <= 7) {
      return <StatusPill tone="neutral" label={`In ${diffDays} days`} />;
    }
    if (diffDays < 0) {
      return <StatusPill tone="pink" label={`Overdue (${Math.abs(diffDays)}d)`} />;
    }
    return <span className="text-[10px] font-medium text-slate-400 font-mono">{dateStr}</span>;
  };

  const staggerVariants = getPageStaggerVariants(reduced);
  const listContainerVariants = getListContainerVariants(reduced);
  const listRowVariants = getListRowVariants(reduced);
  const detailPanelVariants = getDetailPanelVariants(reduced);
  const modalVariants = getModalVariants(reduced);

  return (
    <motion.div
      variants={staggerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 text-slate-100"
    >
      {/* Top Header Card */}
      <GlassCard className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
              {t('appointments')}
            </h1>
            <StatusPill tone="blue" label="Follow-up & Visits" />
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Appointments and follow-up dates synchronized from clinical consultations
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <motion.button
            type="button"
            onClick={handleSendReminders}
            disabled={isSendingReminders}
            whileHover={reduced ? undefined : { scale: 1.03 }}
            whileTap={reduced ? undefined : { scale: 0.95 }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 disabled:opacity-60"
            title="Dispatch automated WhatsApp reminders for scheduled appointments"
          >
            {isSendingReminders ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#34D399]" />
            ) : (
              <Bell className="w-3.5 h-3.5 text-[#34D399]" />
            )}
            <span>Send WhatsApp Reminders</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={() => setShowScheduleModal(true)}
            whileHover={reduced ? undefined : { scale: 1.03 }}
            whileTap={reduced ? undefined : { scale: 0.95 }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_8px_20px_rgba(59,130,246,0.45)] transition cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Appointment</span>
          </motion.button>
        </div>
      </GlassCard>

      <AnimatePresence>
        {notificationMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-3.5 bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-xs rounded-2xl flex items-center justify-between"
          >
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {notificationMessage}
            </span>
            <button
              type="button"
              onClick={() => setNotificationMessage(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Metrics Row (Count-up KPIs) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-5">
          <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
            Today
          </span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-4xl font-semibold text-slate-100">
              <AnimatedNumber value={todayCount} />
            </span>
            <StatusPill tone="green" label="Active" />
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
            Upcoming
          </span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-4xl font-semibold text-slate-100">
              <AnimatedNumber value={upcomingCount} />
            </span>
            <StatusPill tone="blue" label="Next 30d" />
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
            Follow-ups
          </span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-4xl font-semibold text-slate-100">
              <AnimatedNumber value={followUpsCount} />
            </span>
            <StatusPill tone="amber" label="From visits" />
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
            Completed
          </span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-4xl font-semibold text-slate-100">
              <AnimatedNumber value={completedCount} />
            </span>
            <StatusPill tone="green" label="Fulfilled" />
          </div>
        </GlassCard>
      </div>

      {/* Filter Tabs & Search Bar */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="overflow-x-auto scrollbar-none">
            <GlassFilterTabs<FilterTab>
              layoutGroupId="appointments-tabs"
              activeTab={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: 'all', label: 'All', count: appointments.length },
                { id: 'today', label: 'Today', count: todayCount },
                { id: 'upcoming', label: 'Upcoming', count: upcomingCount },
                { id: 'follow_ups', label: 'Follow-ups', count: followUpsCount },
                { id: 'completed', label: 'Completed', count: completedCount }
              ]}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="text-xs px-3 py-1.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
            />
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
                title="Clear date filter"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by patient name, patient code, 10-digit mobile number, or clinical instruction..."
            value={searchQuery}
            onChange={e => {
              let val = e.target.value;
              if (/^\d+$/.test(val)) {
                val = val.slice(0, 10);
              }
              setSearchQuery(val);
            }}
            className="w-full text-xs pl-9 pr-12 py-2.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition"
          />
          {/^\d+$/.test(searchQuery) && searchQuery.length > 0 && (
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
              {searchQuery.length}/10
            </span>
          )}
        </div>
      </GlassCard>

      {/* Main Split: Appointments List (Left) + Solid White Preview Panel (Right, Section 3.7) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <GlassCard
          noPadding
          className={`${
            activePreviewAppt ? 'lg:col-span-8' : 'lg:col-span-12'
          } overflow-hidden`}
        >
          {isLoading ? (
            <div className="p-6 space-y-3">
              <GlassSkeleton className="h-16 w-full rounded-xl" />
              <GlassSkeleton className="h-16 w-full rounded-xl" />
              <GlassSkeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="p-12 text-center text-slate-300 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-900/70 border border-white/10 text-slate-300 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-100">{t('noAppointments')}</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Appointments and follow-ups scheduled during clinical consultations automatically appear here.
              </p>
            </div>
          ) : (
            <AnimatePresence mode="popLayout">
              <motion.div
                key={`appts-list-${activeTab}-${selectedDate}`}
                variants={listContainerVariants}
                initial="hidden"
                animate="visible"
                className="divide-y divide-white/10"
              >
                {filteredAppointments.map(appt => {
                  const isSelected = activePreviewAppt?.id === appt.id;
                  return (
                    <motion.div
                      key={appt.id}
                      variants={listRowVariants}
                      layout
                      onMouseEnter={() => setSelectedPreviewId(appt.id)}
                      className={`p-4 sm:p-5 transition-colors duration-120 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-slate-700/60'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      {/* Left Patient & Date Details */}
                      <div className="flex items-start gap-3.5 flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectPatient(appt.patientId)}
                          title="Click to view patient details"
                          className="w-11 h-11 rounded-2xl bg-blue-500/20 border border-blue-400/40 text-blue-300 font-semibold text-sm flex items-center justify-center shrink-0 hover:bg-[#3B82F6] hover:text-white transition-all cursor-pointer"
                        >
                          <span>{appt.patientName.charAt(0).toUpperCase()}</span>
                        </button>

                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onSelectPatient(appt.patientId)}
                              title="Click to view patient details"
                              className="text-sm font-semibold text-slate-100 hover:text-cyan-300 transition-colors tracking-tight text-left cursor-pointer flex items-center gap-1 group"
                            >
                              <span>{appt.patientName}</span>
                              <ArrowRight className="w-3.5 h-3.5 text-cyan-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectPatient(appt.patientId)}
                              title="Click to view patient details"
                              className="font-mono text-[10px] text-emerald-300 bg-emerald-500/20 px-1.5 py-0.5 rounded font-semibold border border-emerald-400/30 transition-colors cursor-pointer"
                            >
                              {appt.patientCode}
                            </button>

                            {getStatusBadge(appt.status)}

                            <span className="text-[10px] font-medium bg-slate-700/60 text-slate-300 px-2 py-0.5 rounded-full capitalize">
                              {appt.type.replace('_', ' ')}
                            </span>

                            {appt.status === 'scheduled' && appt.patientResponse === 'confirmed' && (
                              <StatusPill tone="green" label="Confirmed on WhatsApp" />
                            )}
                            {appt.status === 'scheduled' &&
                              appt.patientResponse === 'reschedule_requested' && (
                                <StatusPill tone="amber" label="Wants to reschedule" />
                              )}
                            {appt.status === 'scheduled' &&
                              !appt.patientResponse &&
                              appt.reminderSentAt && (
                                <StatusPill tone="neutral" label="Reminder sent" />
                              )}
                          </div>

                          <div className="flex items-center gap-2.5 text-xs text-slate-300 font-medium flex-wrap">
                            <span className="flex items-center gap-1 text-slate-100 font-semibold">
                              <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                              {fmtDate(appt.date)}
                            </span>
                            <span>·</span>
                            <span className="flex items-center gap-1 tabular-nums">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {appt.time || '10:00 AM'}
                            </span>
                            {!['completed', 'cancelled', 'no_show'].includes(appt.status) && (
                              <span>·</span>
                            )}
                            {getRelativeDateBadge(appt.date, appt.status)}
                            {appt.patientMobile && (
                              <>
                                <span>·</span>
                                <span className="flex items-center gap-1 tabular-nums">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  {appt.patientMobile}
                                </span>
                              </>
                            )}
                          </div>

                          {appt.instructions && (
                            <div className="mt-1.5 p-2.5 bg-slate-900/60 border border-white/10 rounded-xl text-xs text-slate-200 flex items-start gap-2">
                              <FileText className="w-3.5 h-3.5 text-[#34D399] shrink-0 mt-0.5" />
                              <span className="text-[11px] leading-relaxed">
                                <strong className="text-slate-100">Instructions:</strong>{' '}
                                {appt.instructions}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Actions Bar */}
                      <div className="flex items-center gap-1.5 self-end md:self-center shrink-0 flex-wrap">
                        {appt.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'checked_in')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-500/20 hover:bg-[#3B82F6] border border-blue-400/40 text-blue-200 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            title="Advance patient to checked-in status"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Check In</span>
                          </button>
                        )}
                        {appt.status === 'checked_in' && (
                          <button
                            type="button"
                            onClick={() => handleStartVisit(appt)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                            title={
                              onStartConsultationForPatient
                                ? 'Advance to active consultation'
                                : 'Open patient chart'
                            }
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                            <span>
                              {onStartConsultationForPatient ? 'Start Visit' : 'Open Chart'}
                            </span>
                          </button>
                        )}
                        {appt.status === 'in_progress' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'completed')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            title="Mark appointment fulfilled and advance view to Completed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Complete</span>
                          </button>
                        )}

                        {appt.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => setReschedulingAppointment(appt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            title="Reschedule appointment date or time"
                          >
                            <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                            <span>Reschedule</span>
                          </button>
                        )}

                        {(appt.status === 'scheduled' || appt.status === 'checked_in') && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'cancelled')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            title="Cancel appointment"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setViewingAppointment(appt)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                          title="View appointment details"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#34D399]" />
                          <span>View</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteConfirmAppt(appt)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 text-red-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                          title="Delete appointment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          )}
        </GlassCard>

        {/* Right Solid White Detail Panel (Section 3.7: bg-white text-slate-900) */}
        <AnimatePresence mode="wait">
          {activePreviewAppt && (
            <motion.aside
              key={activePreviewAppt.id}
              variants={detailPanelVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="lg:col-span-4 space-y-3"
            >
              <div className="detail-panel-card bg-white text-slate-900 rounded-2xl p-6 shadow-lg dark:shadow-2xl border border-slate-200 space-y-4">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                      APPT #{activePreviewAppt.id.slice(0, 8)} · {activePreviewAppt.patientCode}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                      {activePreviewAppt.patientName}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 capitalize">
                      {activePreviewAppt.type.replace('_', ' ')} visit
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${
                      activePreviewAppt.status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : activePreviewAppt.status === 'cancelled'
                        ? 'bg-rose-500/15 text-rose-700'
                        : 'bg-blue-500/15 text-blue-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        activePreviewAppt.status === 'completed'
                          ? 'bg-emerald-500'
                          : activePreviewAppt.status === 'cancelled'
                          ? 'bg-rose-500'
                          : 'bg-blue-500'
                      }`}
                    />
                    {activePreviewAppt.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600">Scheduled Date</span>
                    <span className="font-semibold text-slate-900">
                      {fmtDate(activePreviewAppt.date)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600">Time Slot</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {activePreviewAppt.time || '10:00 AM'}
                    </span>
                  </div>
                  {activePreviewAppt.patientMobile && (
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-600">Mobile</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {activePreviewAppt.patientMobile}
                      </span>
                    </div>
                  )}
                  {activePreviewAppt.instructions && (
                    <div className="pt-1">
                      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                        Instructions
                      </span>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-800">
                        {activePreviewAppt.instructions}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.22 }}
                className="grid grid-cols-3 gap-2"
              >
                {activePreviewAppt.status === 'scheduled' ? (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(activePreviewAppt.id, 'checked_in')}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Check In</span>
                  </button>
                ) : activePreviewAppt.status === 'checked_in' ? (
                  <button
                    type="button"
                    onClick={() => handleStartVisit(activePreviewAppt)}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>Start</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(activePreviewAppt.id, 'completed')}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Complete</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setReschedulingAppointment(activePreviewAppt)}
                  className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Reschedule</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectPatient(activePreviewAppt.patientId)}
                  className="py-2.5 px-3 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <span>Profile</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* 1. View Appointment Modal */}
      <AnimatePresence>
        {viewingAppointment && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setViewingAppointment(null)}
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={e => e.stopPropagation()}
              className="glass-window max-w-lg w-full overflow-hidden text-slate-100"
            >
              <div className="p-6 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-300 flex items-center justify-center">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-100 text-base">Appointment Details</h3>
                    <p className="text-xs text-slate-400">ID: {viewingAppointment.id}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingAppointment(null)}
                  className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-700/60 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <div className="p-4 bg-slate-800/70 border border-white/10 rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#3B82F6] text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {viewingAppointment.patientName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-slate-100 text-sm truncate">
                        {viewingAppointment.patientName}
                      </h4>
                      <div className="flex items-center gap-2 text-slate-300 font-mono text-[11px]">
                        <span>{viewingAppointment.patientCode}</span>
                        {viewingAppointment.patientMobile && (
                          <span>· {viewingAppointment.patientMobile}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const pid = viewingAppointment.patientId;
                      setViewingAppointment(null);
                      onSelectPatient(pid);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    <span>Patient Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 bg-slate-800/70 border border-white/10 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block tracking-wider">
                      Date
                    </span>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-100 text-sm">
                      <Calendar className="w-4 h-4 text-cyan-300" />
                      <span>{fmtDate(viewingAppointment.date)}</span>
                    </div>
                    <div className="pt-0.5">
                      {getRelativeDateBadge(viewingAppointment.date, viewingAppointment.status)}
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-800/70 border border-white/10 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block tracking-wider">
                      Time
                    </span>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-100 text-sm">
                      <Clock className="w-4 h-4 text-[#34D399]" />
                      <span>{viewingAppointment.time || '10:00 AM'}</span>
                    </div>
                    <div className="pt-0.5">
                      <span className="text-[10px] font-medium text-slate-300 capitalize">
                        Type: {viewingAppointment.type.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-800/70 border border-white/10 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block tracking-wider mb-1">
                      Status
                    </span>
                    {getStatusBadge(viewingAppointment.status)}
                  </div>
                  {viewingAppointment.createdAt && (
                    <div className="text-right text-[11px] text-slate-400">
                      <span className="block font-medium">Created</span>
                      <span>
                        {new Date(viewingAppointment.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                  )}
                </div>

                {viewingAppointment.instructions && (
                  <div className="p-3.5 bg-slate-800/70 border border-white/10 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block tracking-wider">
                      Doctor&apos;s Instructions
                    </span>
                    <p className="text-slate-100 text-xs leading-relaxed whitespace-pre-wrap">
                      {viewingAppointment.instructions}
                    </p>
                  </div>
                )}

                {viewingAppointment.notes && (
                  <div className="p-3.5 bg-slate-800/70 border border-white/10 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block tracking-wider">
                      Additional Notes
                    </span>
                    <p className="text-slate-300 text-xs italic">{viewingAppointment.notes}</p>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingAppointment;
                      setViewingAppointment(null);
                      setDeleteConfirmAppt(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-red-300 hover:bg-red-500/20 rounded-xl font-semibold border border-red-400/30 transition-colors text-xs cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>

                  {(viewingAppointment.status === 'scheduled' ||
                    viewingAppointment.status === 'checked_in') && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(viewingAppointment.id, 'cancelled')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-amber-300 hover:bg-amber-500/20 rounded-xl font-semibold border border-amber-400/30 transition-colors text-xs cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Cancel Appointment</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {viewingAppointment.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingAppointment;
                        setViewingAppointment(null);
                        setReschedulingAppointment(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800/80 hover:bg-slate-700/80 text-slate-100 border border-slate-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Reschedule</span>
                    </button>
                  )}
                  {viewingAppointment.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(viewingAppointment.id, 'checked_in')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Advance to Checked In</span>
                    </button>
                  )}
                  {viewingAppointment.status === 'checked_in' && (
                    <button
                      type="button"
                      onClick={() => handleStartVisit(viewingAppointment)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>Start Consultation</span>
                    </button>
                  )}
                  {viewingAppointment.status === 'in_progress' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(viewingAppointment.id, 'completed')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#34D399] hover:brightness-110 text-slate-950 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Completed</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setViewingAppointment(null)}
                    className="px-4 py-2 bg-slate-800/80 hover:bg-slate-700/80 text-slate-100 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmAppt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setDeleteConfirmAppt(null)}
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={e => e.stopPropagation()}
              className="glass-window max-w-sm w-full p-6 space-y-4 text-slate-100"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 border border-red-400/30 text-red-300 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>

              <div className="text-center space-y-1">
                <h3 className="font-semibold text-slate-100 text-base">Delete Appointment?</h3>
                <p className="text-xs text-slate-300">
                  Are you sure you want to delete the appointment for{' '}
                  <strong className="text-slate-100">{deleteConfirmAppt.patientName}</strong> on{' '}
                  <strong className="text-slate-100">{deleteConfirmAppt.date}</strong>? This action
                  cannot be undone.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteConfirmAppt(null)}
                  className="py-2.5 px-4 bg-slate-800/80 hover:bg-slate-700/80 text-slate-100 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleDelete(deleteConfirmAppt.id)}
                  className="py-2.5 px-4 bg-[#F87171] hover:brightness-110 text-slate-950 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDeleting ? 'Deleting...' : 'Yes, Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Schedule / Reschedule Appointment Modal */}
      {(showScheduleModal || reschedulingAppointment) && (
        <ScheduleAppointmentModal
          initialAppointment={reschedulingAppointment}
          onClose={() => {
            setShowScheduleModal(false);
            setReschedulingAppointment(null);
          }}
          onSuccess={handleScheduleSuccess}
        />
      )}
    </motion.div>
  );
};
