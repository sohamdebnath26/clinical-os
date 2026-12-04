import React from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { motion, useReducedMotion, DOCK_ACTIVE_SPRING } from '../lib/motion';
import type { NavRoute } from './Sidebar';

export interface BottomNavProps {
  currentRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onPrimaryAction: () => void;
  primaryActionLabel?: string;
  isReceptionist?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentRoute,
  onNavigate,
  onPrimaryAction,
  primaryActionLabel = 'Quick Walk-In / New Action',
  isReceptionist: isReceptionistProp
}) => {
  const { doctor } = useAuth();
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const isReceptionist = isReceptionistProp ?? doctor?.role === 'receptionist';

  const tabs: { id: NavRoute; label: string }[] = [
    { id: 'dashboard', label: 'Overview' },
    { id: 'patients', label: t('patients') },
    { id: 'appointments', label: t('appointments') },
    ...(!isReceptionist
      ? [
          { id: 'prescriptions' as NavRoute, label: t('prescriptions') },
          { id: 'revenue' as NavRoute, label: t('revenue') },
          { id: 'messages' as NavRoute, label: t('messages') }
        ]
      : [])
  ];

  return (
    <footer className="shrink-0 px-4 sm:px-8 py-2.5 border-t border-white/10 flex flex-col items-center justify-center gap-1.5 select-none z-20">
      <div className="flex items-center justify-center gap-4 sm:gap-7">
        {/* Bottom-centre text tabs */}
        <nav
          aria-label="Bottom workspace tabs"
          className="flex items-center gap-3 sm:gap-6 overflow-x-auto scrollbar-none"
        >
          {tabs.map(tab => {
            const isActive = currentRoute === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`text-xs font-medium tracking-tight transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#2563EB] dark:text-white font-semibold'
                    : 'text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Round blue "+" FAB to the right: hover scale 1.08, tap scale 0.92, subtle blue glow shadow */}
        <motion.button
          type="button"
          onClick={onPrimaryAction}
          title={primaryActionLabel}
          aria-label={primaryActionLabel}
          whileHover={reduced ? undefined : { scale: 1.08 }}
          whileTap={reduced ? undefined : { scale: 0.92 }}
          className="w-8 h-8 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center shadow-[0_0_20px_var(--accent-primary-glow)] border border-white/20 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
        </motion.button>
      </div>

      {/* Below the tabs, a page-indicator row of small dots; active dot is an elongated pill (w-6) that morphs via layoutId ("page-dot") */}
      <div className="flex items-center justify-center gap-1.5 h-2" aria-hidden="true">
        {tabs.map(tab => {
          const isActive = currentRoute === tab.id;
          return (
            <button
              key={`dot-${tab.id}`}
              type="button"
              tabIndex={-1}
              onClick={() => onNavigate(tab.id)}
              className="relative h-1.5 flex items-center justify-center cursor-pointer"
            >
              {isActive ? (
                <motion.span
                  layoutId="page-dot"
                  transition={reduced ? { duration: 0.15 } : DOCK_ACTIVE_SPRING}
                  className="block w-6 h-1.5 rounded-full bg-[#2563EB] dark:bg-white shadow-[0_0_8px_rgba(37,99,235,0.45)] dark:shadow-[0_0_8px_rgba(255,255,255,0.6)]"
                />
              ) : (
                <span className="block w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-500 hover:bg-slate-400 dark:hover:bg-slate-300 transition-colors" />
              )}
            </button>
          );
        })}
      </div>
    </footer>
  );
};
