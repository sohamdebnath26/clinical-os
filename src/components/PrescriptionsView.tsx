import React, { useState, useEffect } from 'react';
import { PrescriptionItem, Patient, DoctorFormularyItem } from '../types';
import { api } from '../lib/api';
import {
  Pill,
  Search,
  Printer,
  FileText,
  ArrowRight,
  Upload,
  Plus,
  Trash2,
  CheckCircle2
} from 'lucide-react';
import { PrintRxModal } from './PrintRxModal';
import { WhatsAppShareModal, WhatsAppIcon } from './WhatsAppShareModal';
import { FormularyUploadModal } from './FormularyUploadModal';
import { useAuth } from '../context/AuthContext';
import { COMMON_MEDICATIONS } from '../data/clinicalCatalogues';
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

interface PrescriptionsViewProps {
  onSelectPatient: (patientId: string) => void;
}

type SubTab = 'formulary' | 'registry';
type LibraryFilter = 'all' | 'personal' | 'standard';

export const PrescriptionsView: React.FC<PrescriptionsViewProps> = ({ onSelectPatient }) => {
  const { doctor } = useAuth();
  const reduced = useReducedMotion();
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [doctorFormulary, setDoctorFormulary] = useState<DoctorFormularyItem[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('formulary');
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [selectedPreviewRxId, setSelectedPreviewRxId] = useState<string | null>(null);

  // Upload / Add to Personal Library modal state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadModalMode, setUploadModalMode] = useState<'upload' | 'paste' | 'single'>('upload');
  const [libraryFeedback, setLibraryFeedback] = useState<string | null>(null);

  // Print modal state
  const [selectedPatientForPrint, setSelectedPatientForPrint] = useState<Patient | null>(null);
  const [patientPrescriptionsForPrint, setPatientPrescriptionsForPrint] = useState<
    PrescriptionItem[]
  >([]);

  // WhatsApp modal state
  const [selectedPatientForWhatsApp, setSelectedPatientForWhatsApp] = useState<Patient | null>(
    null
  );
  const [patientPrescriptionsForWhatsApp, setPatientPrescriptionsForWhatsApp] = useState<
    PrescriptionItem[]
  >([]);

  useEffect(() => {
    Promise.all([
      api.prescriptions.list().catch(() => ({ prescriptions: [] })),
      api.formulary.list().catch(() => ({ items: [] }))
    ])
      .then(([rxRes, formRes]) => {
        const list = rxRes.prescriptions || [];
        setPrescriptions(list);
        setSelectedPreviewRxId(list[0]?.id ?? null);
        setDoctorFormulary(formRes.items || []);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const handleDeletePersonalMed = async (id: string, name: string) => {
    try {
      await api.formulary.delete(id);
      setDoctorFormulary(prev => prev.filter(item => item.id !== id));
      setLibraryFeedback(`Removed "${name}" from your personal library.`);
      setTimeout(() => setLibraryFeedback(null), 3500);
    } catch {
      // ignore
    }
  };

  const handlePrintPatientRx = async (patientId: string) => {
    try {
      const patRes = await api.patients.get(patientId);
      const patRxs = prescriptions.filter(p => p.patientId === patientId);
      setSelectedPatientForPrint(patRes.patient);
      setPatientPrescriptionsForPrint(patRxs);
    } catch {
      // ignore
    }
  };

  const handleWhatsAppPatientRx = async (patientId: string) => {
    try {
      const patRes = await api.patients.get(patientId);
      const patRxs = prescriptions.filter(p => p.patientId === patientId);
      setSelectedPatientForWhatsApp(patRes.patient);
      setPatientPrescriptionsForWhatsApp(patRxs);
    } catch {
      // ignore
    }
  };

  const filtered = prescriptions.filter(
    p =>
      p.medicineName.toLowerCase().includes(search.toLowerCase()) ||
      p.dosage.toLowerCase().includes(search.toLowerCase()) ||
      p.instructions.toLowerCase().includes(search.toLowerCase())
  );

  const activePreviewRx =
    filtered.find(r => r.id === selectedPreviewRxId) || filtered[0] || null;

  // Merge doctor's personalized library first, then standard catalogue (deduplicated by name)
  const personalNamesSet = new Set(doctorFormulary.map(m => m.name.toLowerCase()));
  const mergedFormulary = [
    ...doctorFormulary.map(m => ({
      id: m.id,
      name: m.name,
      dosage: m.dosage,
      route: m.route || 'Oral',
      frequency: m.frequency,
      duration: m.duration,
      instructions: m.instructions,
      isPersonal: true,
      source: m.source
    })),
    ...COMMON_MEDICATIONS.filter(m => !personalNamesSet.has(m.name.toLowerCase())).map(
      (m, idx) => ({
        id: `std-${idx}`,
        no: 'no' in m && typeof m.no === 'number' ? m.no : idx + 1,
        name: m.name,
        dosage: m.dosage,
        route: /cream|gel|ointment|lotion|shampoo|solution|spf|sunscreen|topical/i.test(
          `${m.name} ${m.dosage}`
        )
          ? 'Topical'
          : /\b(iv|im|iv\/im|infusion)\b/i.test(`${m.name} ${m.dosage}`)
          ? 'IV / IM'
          : 'Oral',
        frequency: m.frequency,
        duration: m.duration,
        instructions: m.instructions,
        isPersonal: false,
        source: 'standard' as const
      })
    )
  ];

  const filteredFormulary = mergedFormulary.filter(m => {
    if (libraryFilter === 'personal' && !m.isPersonal) return false;
    if (libraryFilter === 'standard' && m.isPersonal) return false;
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.dosage.toLowerCase().includes(q) ||
      m.frequency.toLowerCase().includes(q) ||
      m.instructions.toLowerCase().includes(q)
    );
  });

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
      {/* Top Summary & Mode Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassCard className="p-5 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
              Medical Formulary
            </span>
            <div className="text-4xl font-semibold text-slate-100 mt-1">
              <AnimatedNumber value={mergedFormulary.length} />
            </div>
            <span className="text-xs text-slate-300 mt-1 block">
              {doctorFormulary.length} custom + {COMMON_MEDICATIONS.length} standard
            </span>
          </div>
          <StatusPill tone="blue" label="Auto-lookup" />
        </GlassCard>

        <GlassCard className="p-5 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium block">
              Prescriptions Issued
            </span>
            <div className="text-4xl font-semibold text-slate-100 mt-1">
              <AnimatedNumber value={prescriptions.length} />
            </div>
            <span className="text-xs text-slate-300 mt-1 block">
              Active clinic prescription registry
            </span>
          </div>
          <StatusPill tone="green" label="Verified Rx" />
        </GlassCard>

        <GlassCard className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
              Personal Formulary
            </span>
            <StatusPill tone="amber" label={doctor?.name || 'Doctor'} />
          </div>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              onClick={() => {
                setUploadModalMode('upload');
                setIsUploadModalOpen(true);
              }}
              whileHover={reduced ? undefined : { scale: 1.03 }}
              whileTap={reduced ? undefined : { scale: 0.95 }}
              className="flex-1 px-3 py-2.5 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(59,130,246,0.45)] transition cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload CSV / PDF</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={() => {
                setUploadModalMode('single');
                setIsUploadModalOpen(true);
              }}
              whileHover={reduced ? undefined : { scale: 1.03 }}
              whileTap={reduced ? undefined : { scale: 0.95 }}
              className="px-3 py-2.5 rounded-xl bg-slate-900/70 hover:bg-slate-700/60 text-slate-100 border border-slate-600 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#34D399]" />
              <span>Add Medicine</span>
            </motion.button>
          </div>
        </GlassCard>
      </div>

      {/* Feedback Banner */}
      <AnimatePresence>
        {libraryFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="px-4 py-3 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-300 flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{libraryFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setLibraryFeedback(null)}
              className="text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search & Sliding Filter Tabs */}
      <GlassCard className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search medicine name, required dosage, frequency, instructions..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full text-xs pl-9 pr-4 py-2.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          {activeSubTab === 'formulary' && (
            <GlassFilterTabs<LibraryFilter>
              layoutGroupId="formulary-source-filter"
              activeTab={libraryFilter}
              onChange={setLibraryFilter}
              tabs={[
                { id: 'all', label: 'All', count: mergedFormulary.length },
                { id: 'personal', label: 'My Library', count: doctorFormulary.length },
                { id: 'standard', label: 'Standard', count: COMMON_MEDICATIONS.length }
              ]}
            />
          )}

          <GlassFilterTabs<SubTab>
            layoutGroupId="prescriptions-subtab"
            activeTab={activeSubTab}
            onChange={setActiveSubTab}
            tabs={[
              { id: 'formulary', label: 'Medical Library', count: mergedFormulary.length },
              { id: 'registry', label: 'Patient Prescriptions', count: prescriptions.length }
            ]}
          />
        </div>
      </GlassCard>

      {/* Main Content Area */}
      {activeSubTab === 'formulary' ? (
        <GlassCard noPadding className="overflow-hidden">
          {filteredFormulary.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-xs text-slate-300">
                {libraryFilter === 'personal'
                  ? 'You have not added any custom medications to your personal library yet. Upload a PDF/CSV or add a medicine above, or type a new medicine during a consultation!'
                  : `No medicines matching "${search}".`}
              </p>
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setUploadModalMode('single');
                    setIsUploadModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add &quot;{search.trim()}&quot; to My Personal Library</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/50 border-b border-white/10 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-3.5 px-4 w-14">#</th>
                    <th className="py-3.5 px-4">Medicine Name</th>
                    <th className="py-3.5 px-4">Required Dosage</th>
                    <th className="py-3.5 px-4">Frequency &amp; Duration</th>
                    <th className="py-3.5 px-4">Clinical Instructions</th>
                    <th className="py-3.5 px-4 text-right">Library Source</th>
                  </tr>
                </thead>
                <AnimatePresence mode="popLayout">
                  <motion.tbody
                    key={`formulary-${libraryFilter}`}
                    variants={listContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="divide-y divide-white/10"
                  >
                    {filteredFormulary.map((med, idx) => (
                      <motion.tr
                        key={med.id}
                        variants={listRowVariants}
                        layout
                        className="hover:bg-slate-700/50 transition-colors duration-120"
                      >
                        <td className="py-3 px-4 font-mono text-slate-400 text-[11px] tabular-nums">
                          {'no' in med && typeof med.no === 'number' ? med.no : idx + 1}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                med.isPersonal
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                                  : 'bg-blue-500/20 text-blue-300 border border-blue-400/30'
                              }`}
                            >
                              <Pill className="w-3.5 h-3.5" />
                            </div>
                            <span>{med.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusPill tone="blue" label={med.dosage} />
                        </td>
                        <td className="py-3 px-4 font-mono text-emerald-300 font-semibold">
                          {med.frequency} ·{' '}
                          <span className="font-sans text-slate-300 font-normal">
                            {med.duration}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{med.instructions || '—'}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {med.isPersonal ? (
                              <>
                                <StatusPill
                                  tone="amber"
                                  label={
                                    med.source === 'csv_upload'
                                      ? 'CSV Upload'
                                      : med.source === 'pdf_upload'
                                      ? 'PDF Upload'
                                      : 'My Library'
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() => handleDeletePersonalMed(med.id, med.name)}
                                  className="p-1.5 text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                                  title="Remove from my personal library"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <StatusPill tone="neutral" label="Standard Formulary" />
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </motion.tbody>
                </AnimatePresence>
              </table>
            </div>
          )}
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <GlassCard
            noPadding
            className={`${
              activePreviewRx ? 'lg:col-span-8' : 'lg:col-span-12'
            } overflow-hidden`}
          >
            {isLoading ? (
              <div className="p-6 space-y-3">
                <GlassSkeleton className="h-12 w-full rounded-xl" />
                <GlassSkeleton className="h-12 w-full rounded-xl" />
                <GlassSkeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">
                No prescriptions recorded yet. Prescriptions are created and attached during consultations.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/50 border-b border-white/10 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-3.5 px-4">Medicine Name</th>
                      <th className="py-3.5 px-4">Dosage</th>
                      <th className="py-3.5 px-4">Frequency</th>
                      <th className="py-3.5 px-4">Duration</th>
                      <th className="py-3.5 px-4">Date</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <motion.tbody
                    variants={listContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="divide-y divide-white/10"
                  >
                    {filtered.map(rx => {
                      const isSelected = activePreviewRx?.id === rx.id;
                      return (
                        <motion.tr
                          key={rx.id}
                          variants={listRowVariants}
                          layout
                          onMouseEnter={() => setSelectedPreviewRxId(rx.id)}
                          className={`transition-colors duration-120 ${
                            isSelected
                              ? 'bg-blue-50 dark:bg-slate-700/60'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
                          }`}
                        >
                          <td className="py-3.5 px-4 font-semibold text-slate-100 flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                              <Pill className="w-3.5 h-3.5" />
                            </div>
                            <span>{rx.medicineName}</span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300 font-medium">{rx.dosage}</td>
                          <td className="py-3.5 px-4 font-mono text-emerald-300 font-semibold">
                            {rx.frequency}
                          </td>
                          <td className="py-3.5 px-4 text-slate-300">{rx.duration}</td>
                          <td className="py-3.5 px-4 text-slate-400 tabular-nums">
                            {new Date(rx.date || rx.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleWhatsAppPatientRx(rx.patientId)}
                                className="group px-2.5 py-1 bg-emerald-100 hover:bg-[#25D366] border border-emerald-300 text-emerald-700 hover:text-white dark:bg-[#25D366]/20 dark:border-[#25D366]/40 dark:text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                title="Send Prescription to patient's WhatsApp"
                              >
                                <WhatsAppIcon className="w-3 h-3 fill-emerald-700 group-hover:fill-white dark:fill-white" />
                                <span>WhatsApp</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePrintPatientRx(rx.patientId)}
                                className="px-2.5 py-1 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Printer className="w-3 h-3 text-cyan-300" />
                                Print Rx
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectPatient(rx.patientId)}
                                className="px-2 py-1 text-cyan-300 hover:text-white text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
                              >
                                Patient <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </motion.tr>
                      );
                    })}
                  </motion.tbody>
                </table>
              </div>
            )}
          </GlassCard>

          {/* Right Solid White Prescription Preview Card (Section 3.7) */}
          <AnimatePresence mode="wait">
            {activePreviewRx && (
              <motion.aside
                key={activePreviewRx.id}
                variants={detailPanelVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="lg:col-span-4 space-y-3"
              >
                <div className="detail-panel-card bg-white text-slate-900 rounded-2xl p-6 shadow-lg dark:shadow-2xl border border-slate-200 space-y-4">
                  <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block">
                        RX-{activePreviewRx.id.slice(0, 8)}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                        {activePreviewRx.medicineName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Dosage: {activePreviewRx.dosage}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Active Rx
                    </span>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Frequency</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {activePreviewRx.frequency}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Duration</span>
                      <span className="font-semibold text-slate-900">
                        {activePreviewRx.duration}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Date Prescribed</span>
                      <span className="font-semibold text-slate-900">
                        {new Date(
                          activePreviewRx.date || activePreviewRx.createdAt
                        ).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                    <div className="pt-1">
                      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                        Instructions
                      </span>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-800">
                        {activePreviewRx.instructions || 'Take as directed by clinician'}
                      </div>
                    </div>
                  </div>
                </div>

                <motion.div
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  transition={{ delay: 0.08, duration: 0.22 }}
                  className="grid grid-cols-3 gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleWhatsAppPatientRx(activePreviewRx.patientId)}
                    className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 fill-slate-950" />
                    <span>Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrintPatientRx(activePreviewRx.patientId)}
                    className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/70 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectPatient(activePreviewRx.patientId)}
                    className="py-2.5 px-3 rounded-xl bg-[#3B82F6] hover:brightness-110 text-white font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Chart</span>
                  </button>
                </motion.div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      )}

      <FormularyUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        doctorName={doctor?.name || 'Doctor'}
        initialMode={uploadModalMode}
        initialMedName={search.trim()}
        onUpdated={(items, msg) => {
          setDoctorFormulary(items);
          setActiveSubTab('formulary');
          setLibraryFilter('personal');
          if (msg) {
            setLibraryFeedback(msg);
            setTimeout(() => setLibraryFeedback(null), 6000);
          }
        }}
      />

      {selectedPatientForPrint && doctor && (
        <PrintRxModal
          patient={selectedPatientForPrint}
          prescriptions={patientPrescriptionsForPrint}
          doctor={doctor}
          onClose={() => setSelectedPatientForPrint(null)}
        />
      )}

      {selectedPatientForWhatsApp && doctor && (
        <WhatsAppShareModal
          isOpen={!!selectedPatientForWhatsApp}
          onClose={() => setSelectedPatientForWhatsApp(null)}
          patient={selectedPatientForWhatsApp}
          doctor={doctor}
          reportType="prescription"
          data={{
            prescriptions: patientPrescriptionsForWhatsApp
          }}
        />
      )}
    </motion.div>
  );
};
