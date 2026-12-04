import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Moon, Sun } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from '../lib/motion';
import {
  ThemeMode,
  THEME_STORAGE_KEY,
  resolveInitialTheme,
  getNextTheme
} from '../lib/themeUtils';

export type { ThemeMode };

interface ThemeContextType {
  theme: ThemeMode;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  isDark: true,
  toggleTheme: () => {},
  setTheme: () => {}
});

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const existingAttr = document.documentElement.getAttribute('data-theme');
  if (existingAttr === 'dark' || existingAttr === 'light') {
    return existingAttr;
  }
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return resolveInitialTheme(saved, prefersDark);
}

function applyThemeToDocument(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', mode);
  root.style.colorScheme = mode;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [hasExplicitChoice, setHasExplicitChoice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' || saved === 'light';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  // Follow system preference changes if the user hasn't manually overridden it
  useEffect(() => {
    if (hasExplicitChoice || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      setThemeState(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [hasExplicitChoice]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setHasExplicitChoice(true);
    setThemeState(mode);
    applyThemeToDocument(mode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setHasExplicitChoice(true);
    setThemeState(prev => {
      const next = getNextTheme(prev);
      applyThemeToDocument(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        toggleTheme,
        setTheme
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

interface ThemeToggleButtonProps {
  variant?: 'topbar' | 'navbar' | 'dashboard' | 'sidebar-rail' | 'sidebar-expanded';
}

const THEME_ICON_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 22
};

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  variant = 'topbar'
}) => {
  const { isDark, toggleTheme } = useTheme();
  const reduced = useReducedMotion();

  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  if (variant === 'topbar') {
    return (
      <motion.button
        type="button"
        onClick={toggleTheme}
        title={label}
        aria-label={label}
        whileHover={reduced ? undefined : { scale: 1.06 }}
        whileTap={reduced ? undefined : { scale: 0.94 }}
        className="relative w-9 h-9 rounded-full bg-white/80 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-cyan-400/30 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs dark:shadow-none transition-colors duration-300 cursor-pointer overflow-hidden"
      >
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="sun"
              initial={reduced ? { opacity: 0 } : { opacity: 0, rotate: -180, scale: 0.65 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, rotate: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, rotate: 180, scale: 0.65 }}
              transition={reduced ? { duration: 0.15 } : THEME_ICON_SPRING}
              className="flex items-center justify-center"
            >
              <Sun className="w-4 h-4 text-[#FBBF24]" />
            </motion.span>
          ) : (
            <motion.span
              key="moon"
              initial={reduced ? { opacity: 0 } : { opacity: 0, rotate: -180, scale: 0.65 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, rotate: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, rotate: 180, scale: 0.65 }}
              transition={reduced ? { duration: 0.15 } : THEME_ICON_SPRING}
              className="flex items-center justify-center"
            >
              <Moon className="w-4 h-4 text-[#2563EB]" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    );
  }

  if (variant === 'sidebar-rail') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={label}
        aria-label={label}
        className="w-full rounded-xl transition-all cursor-pointer flex flex-col items-center justify-center py-2 px-1 gap-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white font-medium"
      >
        {isDark ? (
          <Sun className="w-[18px] h-[18px] text-[#FBBF24] shrink-0" />
        ) : (
          <Moon className="w-[18px] h-[18px] text-[#2563EB] shrink-0" />
        )}
        <span className="text-[10px] leading-tight text-center">
          {isDark ? 'Light' : 'Dark'}
        </span>
      </button>
    );
  }

  if (variant === 'sidebar-expanded') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={label}
        aria-label={label}
        className="w-full rounded-xl transition-all cursor-pointer flex items-center gap-2.5 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white font-medium"
      >
        {isDark ? (
          <Sun className="w-[18px] h-[18px] text-[#FBBF24] shrink-0" />
        ) : (
          <Moon className="w-[18px] h-[18px] text-[#2563EB] shrink-0" />
        )}
        <span className="truncate">{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs transition-colors duration-300 cursor-pointer"
    >
      {isDark ? (
        <>
          <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="w-3.5 h-3.5 text-[#2563EB]" />
          <span className="hidden sm:inline">Dark</span>
        </>
      )}
    </button>
  );
};
