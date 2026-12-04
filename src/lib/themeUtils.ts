export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'clinical_os_theme';

/**
 * Resolves the initial theme preference:
 * 1. Explicit saved user preference in localStorage ('light' | 'dark')
 * 2. Otherwise falls back to system prefers-color-scheme
 */
export function resolveInitialTheme(
  savedValue: string | null | undefined,
  prefersDark: boolean
): ThemeMode {
  if (savedValue === 'dark' || savedValue === 'light') {
    return savedValue;
  }
  return prefersDark ? 'dark' : 'light';
}

/**
 * Returns the opposite theme mode for toggling.
 */
export function getNextTheme(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}
