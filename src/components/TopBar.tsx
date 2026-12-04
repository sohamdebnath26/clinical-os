import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  SlidersHorizontal,
  ChevronDown,
  X,
  ArrowRight,
  Plus,
  Download,
  LogOut,
  Users
} from 'lucide-react';
import { Patient } from '../types';
import { api } from '../lib/api';
import { PREDEFINED_DIAGNOSES } from '../data/clinicalCatalogues';
import { useLanguage } from '../context/LanguageContext';
import { LanguageSelector } from './LanguageSelector';
import { useAuth } from '../context/AuthContext';
import { ThemeToggleButton } from '../context/ThemeContext';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  DOCK_ACTIVE_SPRING
} from '../lib/motion';

import type { NavRoute } from './Sidebar';

export interface TopBarProps {
  onOpenWalkIn: () => void;
  onOpenAIAssistant: () => void;
  onSelectPatient: (patientId: string) => void;
  onNavigateSettings?: () => void;
  onNavigate?: (route: NavRoute) => void;
  onToggleMobileMenu?: () => void;
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenWalkIn,
  onOpenAIAssistant,
  onSelectPatient,
  onNavigateSettings,
  onNavigate
}) => {
  const { t } = useLanguage();
  const { doctor, logout } = useAuth();
  const reduced = useReducedMotion();
  const isReceptionist = doctor?.role === 'receptionist';
  const handleSettingsClick =
    onNavigateSettings || (onNavigate ? () => onNavigate('settings') : undefined);

  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [matchingDiagnoses, setMatchingDiagnoses] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // PWA In-App Install Prompt
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsInstalled(isStandalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      setIsInstalled(true);
      setInstallPrompt(null);
    }
  };

  // Global keyboard shortcut: Cmd+K / Ctrl+K to focus search, Esc to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        if (query.trim()) {
          setIsOpen(true);
        }
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        setShowProfileMenu(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [query]);

  useEffect(() => {
    if (!query.trim()) {
      setPatients([]);
      setMatchingDiagnoses([]);
      setIsOpen(false);
      return;
    }

    setIsOpen(true);
    const diags = PREDEFINED_DIAGNOSES.filter(d =>
      d.toLowerCase().includes(query.toLowerCase().trim())
    ).slice(0, 5);
    setMatchingDiagnoses(diags);

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await api.patients.list(query.trim());
        setPatients(res.patients.slice(0, 6));
      } catch {
        // ignore
      } finally {
        setIsSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const doctorFirstName = doctor?.name
    ? doctor.name.replace(/^Dr\.\s*/i, '').replace(/,\s*MD$/i, '').split(' ')[0]
    : 'Doctor';

  const doctorInitial = doctorFirstName.charAt(0).toUpperCase() || 'D';
  const clinicName = doctor?.clinicName || t('appName');
  const clinicSubtext = doctor?.speciality || (isReceptionist ? 'Front-Desk Reception' : 'Clinical Workspace');

  return (
    <header className="h-16 px-4 sm:px-7 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 select-none z-30">
      {/* Left: clinic logo thumbnail + clinic name + small location/specialty sub-text */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <div className="w-9 h-9 rounded-xl bg-slate-800/80 border border-white/15 flex items-center justify-center text-slate-100 shadow-inner shrink-0">
          <Plus className="w-4 h-4 text-[#34D399] stroke-[2.5]" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-100 tracking-tight truncate leading-tight">
            {clinicName}
          </div>
          <div className="text-[11px] text-slate-400 truncate leading-tight">
            {clinicSubtext}
          </div>
        </div>
      </div>

      {/* Centre: pill search "Ask MiuHealth AI…" with animated conic gradient orb & mic icon */}
      <div
        ref={searchRef}
        className="relative flex-1 max-w-md flex items-center justify-center"
      >
        <motion.div
          animate={
            reduced
              ? undefined
              : {
                  scaleX: isFocused ? 1.08 : 1
                }
          }
          transition={DOCK_ACTIVE_SPRING}
          className={`w-full flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-white dark:bg-slate-900/70 backdrop-blur-xl border transition-all ${
            isFocused
              ? 'border-blue-500 dark:border-cyan-400 ring-2 ring-blue-500/30 dark:ring-cyan-400/30 shadow-[0_0_20px_rgba(37,99,235,0.16)] dark:shadow-[0_0_24px_rgba(34,211,238,0.2)]'
              : 'border-slate-300 dark:border-slate-600 hover:border-blue-400 dark:hover:border-cyan-400/40'
          }`}
        >
          {/* Conic gradient orb rotating slowly (6s linear infinite) */}
          <button
            type="button"
            onClick={onOpenAIAssistant}
            title={t('aiAssistant')}
            aria-label={t('aiAssistant')}
            className="w-4 h-4 rounded-full glass-conic-orb shrink-0 shadow-[0_0_10px_rgba(34,211,238,0.45)] cursor-pointer"
          />

          <input
            ref={inputRef}
            type="text"
            placeholder="Ask MiuHealth AI or search patients…"
            value={query}
            onChange={e => {
              let val = e.target.value;
              if (/^\d+$/.test(val)) {
                val = val.slice(0, 10);
              }
              setQuery(val);
            }}
            onFocus={() => {
              setIsFocused(true);
              if (query.trim()) setIsOpen(true);
            }}
            onBlur={() => setIsFocused(false)}
            className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none"
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setIsOpen(false);
              }}
              aria-label="Clear search"
              className="text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAIAssistant}
              title={t('aiAssistant')}
              aria-label="Voice / AI Assistant"
              className="text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}
        </motion.div>

        {/* Instant Search Results Dropdown */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="absolute left-0 right-0 top-full mt-2 rounded-2xl bg-slate-900/95 backdrop-blur-2xl border border-white/15 shadow-2xl divide-y divide-white/10 overflow-hidden max-h-80 overflow-y-auto z-50"
            >
              {patients.length > 0 && (
                <div className="p-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-3 py-1 block">
                    Patients ({patients.length})
                  </span>
                  {patients.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSelectPatient(p.id);
                        setIsOpen(false);
                        setQuery('');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-700/50 flex items-center justify-between text-xs group transition-colors cursor-pointer"
                    >
                      <div>
                        <span className="font-semibold text-slate-100 group-hover:text-cyan-300">
                          {p.fullName}
                        </span>
                        <span className="text-[11px] text-slate-400 ml-2 tabular-nums">
                          {p.patientCode} · {p.mobile}
                        </span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white" />
                    </button>
                  ))}
                </div>
              )}

              {matchingDiagnoses.length > 0 && (
                <div className="p-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-3 py-1 block">
                    Catalogue Diagnoses
                  </span>
                  {matchingDiagnoses.map(d => (
                    <div
                      key={d}
                      className="px-3 py-1.5 text-xs text-slate-300 flex items-center gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                      <span>{d}</span>
                    </div>
                  ))}
                </div>
              )}

              {patients.length === 0 && matchingDiagnoses.length === 0 && !isSearching && (
                <div className="p-6 text-center text-xs text-slate-400">
                  No records matching &quot;{query}&quot;.
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right: settings/filter round button + avatar with "Hi, <Doctor name>" and chevron */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {installPrompt && !isInstalled && (
          <button
            type="button"
            onClick={handleInstallApp}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium hover:bg-emerald-500/30 transition-colors cursor-pointer"
            title="Install MiuHealth on this device"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenWalkIn}
          title={t('walkIn')}
          aria-label={t('walkIn')}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800/70 hover:bg-slate-700/70 border border-white/10 hover:border-cyan-400/30 text-xs font-medium text-slate-100 transition-colors cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-slate-300" />
          <span>{t('walkIn')}</span>
        </button>

        <div className="hidden sm:block">
          <LanguageSelector variant="compact" />
        </div>

        {/* Sun / Moon theme toggle right next to the Settings button */}
        <ThemeToggleButton variant="topbar" />

        {!isReceptionist && handleSettingsClick && (
          <motion.button
            type="button"
            onClick={handleSettingsClick}
            title={t('settings')}
            aria-label={t('settings')}
            whileHover={reduced ? undefined : { scale: 1.06 }}
            whileTap={reduced ? undefined : { scale: 0.94 }}
            className="w-9 h-9 rounded-full bg-white/80 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-cyan-400/30 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs dark:shadow-none transition-colors duration-300 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </motion.button>
        )}

        {/* Avatar pill with "Hi, <Doctor name>" and chevron */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => setShowProfileMenu(prev => !prev)}
            className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-slate-800/70 hover:bg-slate-700/70 border border-white/10 hover:border-cyan-400/30 text-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#3B82F6] to-[#22D3EE] text-white text-xs font-bold flex items-center justify-center shrink-0">
              {doctorInitial}
            </div>
            <span className="hidden sm:inline text-xs font-medium text-slate-100 whitespace-nowrap">
              Hi, {doctorFirstName}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
          </button>

          <AnimatePresence>
            {showProfileMenu && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.96 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 top-full mt-2 w-52 rounded-2xl bg-slate-900/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-2 z-50 text-xs text-slate-100"
              >
                <div className="px-3 py-2 border-b border-white/10">
                  <div className="font-semibold truncate text-slate-100">{doctor?.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">{doctor?.email}</div>
                </div>
                {!isReceptionist && handleSettingsClick && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      handleSettingsClick();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-700/50 flex items-center gap-2 text-slate-300 hover:text-white transition-colors cursor-pointer mt-1"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{t('settings')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    logout();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-red-500/20 flex items-center gap-2 text-red-300 transition-colors cursor-pointer mt-0.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('signOut')}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};
