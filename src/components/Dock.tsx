import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Calendar,
  FileText,
  IndianRupee,
  Settings,
  LogOut,
  ScanEye,
  MessageSquare,
  UserPlus
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  DOCK_ACTIVE_SPRING
} from '../lib/motion';
import type { NavRoute } from './Sidebar';

export interface DockProps {
  currentRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenWalkIn?: () => void;
  onOpenAIAssistant?: () => void;
  badges?: Partial<Record<NavRoute, number>>;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  queueCount?: number;
  unreadMessagesCount?: number;
  mode?: 'desktop-vertical' | 'mobile-bottom' | 'both';
}

export const Dock: React.FC<DockProps> = ({
  currentRoute,
  onNavigate,
  onOpenWalkIn,
  badges = {},
  queueCount,
  unreadMessagesCount,
  mode = 'both'
}) => {
  const { doctor, logout } = useAuth();
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const mergedBadges: Partial<Record<NavRoute, number>> = {
    ...(queueCount ? { appointments: queueCount } : {}),
    ...(unreadMessagesCount ? { messages: unreadMessagesCount } : {}),
    ...badges
  };

  const isReceptionist = doctor?.role === 'receptionist';

  const navItems: {
    id: NavRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'dashboard', label: t('dashboard'), icon: LayoutDashboard },
    { id: 'appointments', label: t('appointments'), icon: Calendar },
    { id: 'patients', label: t('patients'), icon: Users },
    ...(!isReceptionist
      ? [
          { id: 'prescriptions' as NavRoute, label: t('prescriptions'), icon: FileText },
          { id: 'image-analyzer' as NavRoute, label: t('aiImageAnalyzer'), icon: ScanEye },
          { id: 'messages' as NavRoute, label: t('messages'), icon: MessageSquare },
          { id: 'revenue' as NavRoute, label: t('revenue'), icon: IndianRupee },
          { id: 'settings' as NavRoute, label: t('settings'), icon: Settings }
        ]
      : [])
  ];

  const renderDockButton = (
    item: {
      id: NavRoute;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    },
    isMobileBar: boolean
  ) => {
    const Icon = item.icon;
    const isActive = currentRoute === item.id;
    const badgeCount = mergedBadges[item.id] ?? 0;
    const tooltipKey = `${isMobileBar ? 'm' : 'd'}-${item.id}`;

    return (
      <div
        key={item.id}
        className="relative flex items-center justify-center"
        onMouseEnter={() => setHoveredId(tooltipKey)}
        onMouseLeave={() => setHoveredId(prev => (prev === tooltipKey ? null : prev))}
      >
        <motion.button
          type="button"
          onClick={() => onNavigate(item.id)}
          aria-label={item.label}
          title={item.label}
          whileHover={reduced ? undefined : { scale: 1.1 }}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            isActive
              ? 'text-white'
              : 'text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
          }`}
        >
          {isActive && (
            <motion.span
              layoutId={isMobileBar ? 'dock-active-mobile' : 'dock-active'}
              transition={reduced ? { duration: 0.15 } : DOCK_ACTIVE_SPRING}
              className="absolute inset-0 rounded-full bg-[var(--accent-primary)] shadow-[0_0_18px_var(--accent-primary-glow)]"
            />
          )}
          <Icon className="relative z-10 w-[18px] h-[18px]" />
          <span className="sr-only">{item.label}</span>

          {/* Notification badge with scale pop (0 -> 1.2 -> 1) */}
          <AnimatePresence>
            {badgeCount > 0 && (
              <motion.span
                key={`badge-${item.id}-${badgeCount}`}
                initial={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                animate={
                  reduced
                    ? { opacity: 1 }
                    : {
                        scale: [0, 1.2, 1],
                        opacity: 1
                      }
                }
                exit={{ scale: 0, opacity: 0 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="absolute -top-0.5 -right-0.5 z-20 min-w-[16px] h-4 px-1 rounded-full bg-[#F87171] text-slate-950 text-[9px] font-bold flex items-center justify-center border border-[#0B1220] tabular-nums"
              >
                {badgeCount > 9 ? '9+' : badgeCount}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>

        {/* Desktop right-side dark tooltip: opacity 0->1 and x -4->0 in 120ms */}
        {!isMobileBar && (
          <AnimatePresence>
            {hoveredId === tooltipKey && (
              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
                className="theme-tooltip pointer-events-none absolute left-full ml-3 z-50 bg-slate-900 text-white text-xs font-medium rounded-md px-2 py-1 whitespace-nowrap shadow-lg border border-white/10"
              >
                {item.label}
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Vertical Floating Pill Dock (~16px left of the glass window) */}
      {(mode === 'both' || mode === 'desktop-vertical') && (
        <aside
          aria-label="Primary clinic navigation dock"
          className="hidden md:flex flex-col items-center justify-between py-3.5 px-2 rounded-full glass-dock select-none shrink-0 z-40"
        >
          {/* Stacked icons with 14px gap */}
          <div className="flex flex-col items-center gap-[14px]">
            {navItems.map(item => renderDockButton(item, false))}
          </div>

          {/* Lower special white circular button (profile / quick walk-in action) + sign out */}
          <div className="flex flex-col items-center gap-[14px] pt-4 mt-3 border-t border-white/10">
            {onOpenWalkIn && (
              <div
                className="relative flex items-center justify-center"
                onMouseEnter={() => setHoveredId('d-walkin-special')}
                onMouseLeave={() =>
                  setHoveredId(prev => (prev === 'd-walkin-special' ? null : prev))
                }
              >
                <motion.button
                  type="button"
                  onClick={onOpenWalkIn}
                  aria-label={t('walkIn')}
                  title={t('walkIn')}
                  whileHover={reduced ? undefined : { scale: 1.1 }}
                  whileTap={reduced ? undefined : { scale: 0.92 }}
                  className="w-10 h-10 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
                >
                  <UserPlus className="w-[18px] h-[18px]" />
                  <span className="sr-only">{t('walkIn')}</span>
                </motion.button>
                <AnimatePresence>
                  {hoveredId === 'd-walkin-special' && (
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                      animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                      transition={{ duration: 0.12, ease: 'easeOut' }}
                      className="theme-tooltip pointer-events-none absolute left-full ml-3 z-50 bg-slate-900 text-white text-xs font-medium rounded-md px-2 py-1 whitespace-nowrap shadow-lg border border-white/10"
                    >
                      {t('walkIn')}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <div
              className="relative flex items-center justify-center"
              onMouseEnter={() => setHoveredId('d-logout')}
              onMouseLeave={() => setHoveredId(prev => (prev === 'd-logout' ? null : prev))}
            >
              <motion.button
                type="button"
                onClick={() => logout()}
                aria-label={t('signOut')}
                title={t('signOut')}
                whileHover={reduced ? undefined : { scale: 1.1 }}
                whileTap={reduced ? undefined : { scale: 0.92 }}
                className="w-9 h-9 rounded-full text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700/50 flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-[17px] h-[17px]" />
                <span className="sr-only">{t('signOut')}</span>
              </motion.button>
              <AnimatePresence>
                {hoveredId === 'd-logout' && (
                  <motion.div
                    initial={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                    animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: -4 }}
                    transition={{ duration: 0.12, ease: 'easeOut' }}
                    className="theme-tooltip pointer-events-none absolute left-full ml-3 z-50 bg-slate-900 text-white text-xs font-medium rounded-md px-2 py-1 whitespace-nowrap shadow-lg border border-white/10"
                  >
                    {t('signOut')}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile Floating Bottom Pill Dock */}
      {(mode === 'both' || mode === 'mobile-bottom') && (
        <nav
          aria-label="Mobile clinic navigation dock"
          className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-2 rounded-full glass-dock max-w-[94vw] overflow-x-auto scrollbar-none"
        >
          {navItems.map(item => renderDockButton(item, true))}
          {onOpenWalkIn && (
            <motion.button
              type="button"
              onClick={onOpenWalkIn}
              aria-label={t('walkIn')}
              title={t('walkIn')}
              whileTap={reduced ? undefined : { scale: 0.92 }}
              className="w-9 h-9 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shrink-0 shadow-md cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span className="sr-only">{t('walkIn')}</span>
            </motion.button>
          )}
        </nav>
      )}
    </>
  );
};
