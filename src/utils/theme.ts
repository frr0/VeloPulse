import { useEffect, useSyncExternalStore } from 'react';

/**
 * Colour theme: light, dark, or the system setting. The choice is saved on this
 * device. The applied theme is the `data-theme` attribute on <html>, which the
 * CSS variables in index.css read. public/theme.js applies it before the first
 * paint; this module keeps it current afterwards.
 */
export type ThemeChoice = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'velopulse_theme';
/** Browser bar colour per theme: the page background. */
const THEME_COLOR: Record<Theme, string> = { dark: '#090a0e', light: '#f2f3f6' };

const listeners = new Set<() => void>();
const media =
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

function savedChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // storage unavailable
  }
  return 'system';
}

let choice: ThemeChoice = savedChoice();

export function resolveTheme(value: ThemeChoice, systemLight: boolean): Theme {
  if (value === 'system') return systemLight ? 'light' : 'dark';
  return value;
}

function currentTheme(): Theme {
  return resolveTheme(choice, Boolean(media?.matches));
}

/** Screens that stay dark whatever the theme (sign-in) and are shown now. */
let forcedDark = 0;

function apply(): void {
  if (typeof document === 'undefined') return;
  const theme = currentTheme();
  document.documentElement.setAttribute('data-theme', theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLOR[forcedDark > 0 ? 'dark' : theme]);
}

/**
 * Keeps the browser bar dark while the caller is shown (the sign-in screens,
 * always dark). The screen itself is made dark by the `theme-dark` class.
 */
export function useDarkBrowserBar(): void {
  useEffect(() => {
    forcedDark += 1;
    apply();
    return () => {
      forcedDark -= 1;
      apply();
    };
  }, []);
}

apply();
media?.addEventListener?.('change', () => {
  if (choice !== 'system') return;
  apply();
  listeners.forEach((listener) => listener());
});

export function getThemeChoice(): ThemeChoice {
  return choice;
}

export function setThemeChoice(next: ThemeChoice): void {
  if (next === choice) return;
  choice = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // storage unavailable: the choice lasts for this session
  }
  apply();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The saved choice; re-renders the caller when it changes. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, getThemeChoice, getThemeChoice);
}

/** The applied theme (system resolved); re-renders the caller when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, currentTheme);
}
