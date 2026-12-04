import React, { useState, useEffect } from 'react';
import { Patient } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { EditPatientModal } from './EditPatientModal';
import { AddPatientModal } from './AddPatientModal';
import { api } from '../lib/api';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getPageStaggerVariants,
  getListContainerVariants,
  getListRowVariants,
  getDetailPanelVariants,
  GlassCard,
  AnimatedNumber,
  GlassFilterTabs,
  StatusPill,
  GlassSkeleton
} from '../lib/motion';
import {
  Search,
  Users,
  UserPlus,
  Stethoscope,
  ChevronRight,
  UserCheck,
  Phone,
  Pencil,
  Calendar,
  FileText,
  ArrowUpRight
} from 'lucide-react';

interface PatientsListViewProps {
  onSelectPatient: (patientId: string) => void;
  onOpenWalkIn: () => void;
  onStartConsultationForPatient: (patient: Patient) => void;
}

type GenderTab = 'all' | 'Male' | 'Female' | 'Other';

export const PatientsListView: React.FC<PatientsListViewProps> = ({
  onSelectPatient,
  onOpenWalkIn,
  onStartConsultationForPatient
}) => {
  const { t } = useLanguage();
  const { doctor } = useAuth();
  const reduced = useReducedMotion();
  const isReceptionist = doctor?.role === 'receptionist';
  const cachedPatients = api.patients.getCachedList();
  const [patients, setPatients] = useState<Patient[]>(() => cachedPatients);
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<GenderTab>('all');
  const [isLoading, setIsLoading] = useState(() => cachedPatients.length === 0);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedPreviewId, setSelectedPreviewId] = useState<string | null>(
    () => cachedPatients[0]?.id ?? null
  );

  const fetchPatients = async (query?: string) => {
    setIsLoading(true);
    try {
      const res = await api.patients.list(query);
      setPatients(res.patients);
      setSelectedPreviewId(prev => {
        if (prev && res.patients.some(p => p.id === prev)) return prev;
        return res.patients[0]?.id ?? null;
      });
    } catch (err) {
      console.warn('Failed to fetch patients:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPatients(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handlePatientsUpdated = () => {
      fetchPatients(searchQuery);
    };
    window.addEventListener('clinical_os_patients_updated', handlePatientsUpdated);
    return () => window.removeEventListener('clinical_os_patients_updated', handlePatientsUpdated);
  }, [searchQuery]);

  const filteredPatients = patients.filter(p => {
    if (genderFilter !== 'all' && p.gender !== genderFilter) return false;
    return true;
  });

  const activePreviewPatient =
    filteredPatients.find(p => p.id === selectedPreviewId) || filteredPatients[0] || null;

  const maleCount = patients.filter(p => p.gender === 'Male').length;
  const femaleCount = patients.filter(p => p.gender === 'Female').length;
  const otherCount = patients.filter(p => p.gender === 'Other').length;
  const withVisitsCount = patients.filter(p => Boolean(p.lastVisitAt)).length;

  const staggerVariants = getPageStaggerVariants(reduced);
  const listContainerVariants = getListContainerVariants(reduced);
  const listRowVariants = getListRowVariants(reduced);
  const detailPanelVariants = getDetailPanelVariants(reduced);

  return (
    <motion.div
      variants={staggerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 text-slate-100"
    >
      {/* Top Header & KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassCard className="p-5 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
              {t('patients')}
            </span>
            <div className="text-4xl font-semibold text-slate-100 mt-1">
              <AnimatedNumber value={patients.length} />
            </div>
            <span className="text-xs text-slate-400 mt-1 block">
              Registered clinic records
            </span>
          </div>
          <StatusPill tone="blue" label={`${filteredPatients.length} shown`} />
        </GlassCard>

        <GlassCard className="p-5 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
              Consulted Patients
            </span>
            <div className="text-4xl font-semibold text-slate-100 mt-1">
              <AnimatedNumber value={withVisitsCount} />
            </div>
            <span className="text-xs text-slate-400 mt-1 block">
              Active clinical history
            </span>
          </div>
          <StatusPill tone="green" label="EMR Active" />
        </GlassCard>

        <GlassCard className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
              Quick Registration
            </span>
            <StatusPill tone="amber" label="Front Desk" />
          </div>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              onClick={() => setShowAddModal(true)}
              whileHover={reduced ? undefined : { scale: 1.03 }}
              whileTap={reduced ? undefined : { scale: 0.95 }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#34D399]" />
              <span>Add Patient</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={onOpenWalkIn}
              whileHover={reduced ? undefined : { scale: 1.03 }}
              whileTap={reduced ? undefined : { scale: 0.95 }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_8px_20px_rgba(59,130,246,0.45)] transition cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t('walkIn')}</span>
            </motion.button>
          </div>
        </GlassCard>
      </div>

      {/* Search & Sliding Pill Filter Bar */}
      <GlassCard className="p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={t('searchPlaceholder')}
            value={searchQuery}
            onChange={e => {
              let val = e.target.value;
              if (/^\d+$/.test(val)) {
                val = val.slice(0, 10);
              }
              setSearchQuery(val);
            }}
            className="w-full text-xs pl-9 pr-12 py-2 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition"
          />
          {/^\d+$/.test(searchQuery) && searchQuery.length > 0 && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
              {searchQuery.length}/10
            </span>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 overflow-x-auto scrollbar-none">
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">
            {t('gender')}:
          </span>
          <GlassFilterTabs<GenderTab>
            layoutGroupId="patients-gender"
            activeTab={genderFilter}
            onChange={setGenderFilter}
            tabs={[
              { id: 'all', label: 'All', count: patients.length },
              { id: 'Male', label: t('male'), count: maleCount },
              { id: 'Female', label: t('female'), count: femaleCount },
              { id: 'Other', label: t('other'), count: otherCount }
            ]}
          />
        </div>
      </GlassCard>

      {/* Main Content Split: Glass Table (Left) + Solid White Detail Panel (Right, Section 3.7) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Table / List Card */}
        <GlassCard
          noPadding
          className={`${
            activePreviewPatient ? 'lg:col-span-8' : 'lg:col-span-12'
          } overflow-hidden`}
        >
          {isLoading ? (
            <div className="p-6 space-y-3">
              <GlassSkeleton className="h-12 w-full rounded-xl" />
              <GlassSkeleton className="h-12 w-full rounded-xl" />
              <GlassSkeleton className="h-12 w-full rounded-xl" />
              <GlassSkeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              {t('noPatientsYet')}
            </div>
          ) : (
            <>
              {/* Mobile List */}
              <motion.ul
                variants={listContainerVariants}
                initial="hidden"
                animate="visible"
                className="md:hidden divide-y divide-white/10"
              >
                {filteredPatients.map(p => {
                  const isSelected = activePreviewPatient?.id === p.id;
                  return (
                    <motion.li
                      key={p.id}
                      variants={listRowVariants}
                      layout
                      onClick={() => onSelectPatient(p.id)}
                      className={`px-4 py-3.5 flex items-center gap-3 cursor-pointer transition-colors duration-120 ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-slate-700/60'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                        {p.fullName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-100 truncate">
                            {p.fullName}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-emerald-300 shrink-0">
                            {p.patientCode}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-slate-300 truncate tabular-nums">
                          {[`${p.age}y`, p.gender, p.mobile].filter(Boolean).join(' · ')}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.lastVisitAt
                            ? `Last visit ${new Date(p.lastVisitAt).toLocaleDateString('en-IN', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              })}`
                            : 'No visits yet'}
                          {!isReceptionist && p.primaryDiagnosis ? ` · ${p.primaryDiagnosis}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          if (isReceptionist) onSelectPatient(p.id);
                          else onStartConsultationForPatient(p);
                        }}
                        className="px-2.5 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                        aria-label={
                          isReceptionist
                            ? `Book or view ${p.fullName}`
                            : `Start consultation for ${p.fullName}`
                        }
                      >
                        {isReceptionist ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Stethoscope className="w-3.5 h-3.5" />
                        )}
                        {isReceptionist ? 'Book' : 'Consult'}
                      </button>
                    </motion.li>
                  );
                })}
              </motion.ul>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/60 border-b border-white/10 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-3.5 px-4">{t('patientName')}</th>
                      <th className="py-3.5 px-4">{t('patientId')}</th>
                      <th className="py-3.5 px-4">
                        {t('age')} / {t('gender')}
                      </th>
                      <th className="py-3.5 px-4">{t('mobile')}</th>
                      <th className="py-3.5 px-4">{t('consultation')}</th>
                      {!isReceptionist && <th className="py-3.5 px-4">{t('diagnosis')}</th>}
                      <th className="py-3.5 px-4 text-right">{t('actions')}</th>
                    </tr>
                  </thead>
                  <AnimatePresence mode="popLayout">
                    <motion.tbody
                      key={`patients-tbody-${genderFilter}`}
                      variants={listContainerVariants}
                      initial="hidden"
                      animate="visible"
                      className="divide-y divide-white/10"
                    >
                      {filteredPatients.map(p => {
                        const isSelected = activePreviewPatient?.id === p.id;
                        return (
                          <motion.tr
                            key={p.id}
                            variants={listRowVariants}
                            layout
                            onMouseEnter={() => setSelectedPreviewId(p.id)}
                            onClick={() => onSelectPatient(p.id)}
                            className={`transition-colors duration-120 cursor-pointer group ${
                              isSelected
                                ? 'bg-blue-50 dark:bg-slate-700/60'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
                            }`}
                          >
                            <td className="py-3.5 px-4 font-semibold text-slate-100 group-hover:text-cyan-300">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                                  {p.fullName.charAt(0).toUpperCase()}
                                </div>
                                <span>{p.fullName}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-semibold text-emerald-300 whitespace-nowrap">
                              {p.patientCode}
                            </td>
                            <td className="py-3.5 px-4 text-slate-300 tabular-nums">
                              {p.age}y · {p.gender}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-300 tabular-nums">
                              {p.mobile}
                            </td>
                            <td className="py-3.5 px-4 text-slate-300">
                              {p.lastVisitAt
                                ? new Date(p.lastVisitAt).toLocaleDateString('en-IN', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric'
                                  })
                                : 'Never'}
                            </td>
                            {!isReceptionist && (
                              <td className="py-3.5 px-4 text-slate-100">
                                {p.primaryDiagnosis || (
                                  <span className="text-slate-400 italic">None recorded</span>
                                )}
                              </td>
                            )}
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setEditingPatient(p);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700/60 rounded-lg transition-colors cursor-pointer"
                                  title="Edit patient details"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {isReceptionist ? (
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      onSelectPatient(p.id);
                                    }}
                                    className="px-2.5 py-1 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5 text-[#34D399]" />
                                    Book / View
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      onStartConsultationForPatient(p);
                                    }}
                                    className="px-2.5 py-1 bg-blue-500/20 hover:bg-[#3B82F6] border border-blue-400/40 text-blue-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Stethoscope className="w-3.5 h-3.5" />
                                    Consult
                                  </button>
                                )}
                                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white" />
                              </div>
                            </td>
                          </motion.tr>
                        );
                      })}
                    </motion.tbody>
                  </AnimatePresence>
                </table>
              </div>
            </>
          )}
        </GlassCard>

        {/* Right Solid White Detail Panel (Section 3.7: bg-white, text-slate-900, rounded-2xl, slides in from right) */}
        <AnimatePresence mode="wait">
          {activePreviewPatient && (
            <motion.aside
              key={activePreviewPatient.id}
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
                      PATIENT RECORD · {activePreviewPatient.patientCode}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                      {activePreviewPatient.fullName}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {activePreviewPatient.age} yrs · {activePreviewPatient.gender}
                      {activePreviewPatient.bloodGroup
                        ? ` · Blood ${activePreviewPatient.bloodGroup}`
                        : ''}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      Mobile
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {activePreviewPatient.mobile || 'Not provided'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      Last Visit
                    </span>
                    <span className="font-semibold text-slate-900">
                      {activePreviewPatient.lastVisitAt
                        ? new Date(activePreviewPatient.lastVisitAt).toLocaleDateString(
                            'en-IN',
                            { month: 'short', day: 'numeric', year: 'numeric' }
                          )
                        : 'First visit pending'}
                    </span>
                  </div>

                  {!isReceptionist && (
                    <div className="pt-1">
                      <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1 mb-1">
                        <FileText className="w-3 h-3" />
                        Primary Diagnosis
                      </span>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-800 font-medium">
                        {activePreviewPatient.primaryDiagnosis || 'No primary diagnosis logged yet'}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Clinical images: {activePreviewPatient.clinicalImages?.length ?? 0}</span>
                  <span>ID: {activePreviewPatient.id.slice(0, 8)}</span>
                </div>
              </div>

              {/* Action buttons below the white card fade up after the panel (3.7) */}
              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.22 }}
                className="grid grid-cols-3 gap-2"
              >
                {!isReceptionist ? (
                  <button
                    type="button"
                    onClick={() => onStartConsultationForPatient(activePreviewPatient)}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-lg transition cursor-pointer"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>Consult</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectPatient(activePreviewPatient.id)}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-lg transition cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Book</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditingPatient(activePreviewPatient)}
                  className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectPatient(activePreviewPatient.id)}
                  className="py-2.5 px-3 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <span>Chart</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Edit Patient Modal */}
      {editingPatient && (
        <EditPatientModal
          patient={editingPatient}
          onClose={() => setEditingPatient(null)}
          onPatientUpdated={updated => {
            setPatients(prev => prev.map(p => (p.id === updated.id ? updated : p)));
            setEditingPatient(null);
            onSelectPatient(updated.id);
          }}
        />
      )}

      {/* Add Patient Modal */}
      {showAddModal && (
        <AddPatientModal
          onClose={() => setShowAddModal(false)}
          onPatientCreated={newPatient => {
            setPatients(prev => [newPatient, ...prev]);
            setShowAddModal(false);
            onSelectPatient(newPatient.id);
          }}
        />
      )}
    </motion.div>
  );
};
