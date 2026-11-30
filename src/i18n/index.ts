import { useSyncExternalStore } from 'react';
import { it } from './it';
import { withoutParam } from '../utils/urlParams';

/**
 * Minimal i18n. English is the source language: every UI string is written in
 * English and wrapped in `t()`. In Italian, `t()` looks the English text up in
 * `it.ts` and falls back to English when a translation is missing.
 *
 * `t()` is a plain function (usable outside components). The root component
 * calls `useLang()`, so switching language re-renders the whole tree.
 */
export type Lang = 'en' | 'it';

const STORAGE_KEY = 'velopulse_lang';
const listeners = new Set<() => void>();

function initialLang(): Lang {
  try {
    // The landing page passes its language (?lang=it) when it links to the app.
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    // Read once, then gone from the address bar: the choice is kept in storage.
    const clean = withoutParam(window.location.href, 'lang');
    if (clean !== null) window.history.replaceState(window.history.state, '', clean);
    if (fromUrl === 'en' || fromUrl === 'it') {
      localStorage.setItem(STORAGE_KEY, fromUrl);
      return fromUrl;
    }
  } catch {
    // no window or storage
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'it') return saved;
  } catch {
    // storage unavailable
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('it')) return 'it';
  return 'en';
}

let current: Lang = initialLang();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export function getLang(): Lang {
  return current;
}

/** BCP 47 locale for dates and numbers in the current language. */
export function getLocale(): string {
  return current === 'it' ? 'it-IT' : 'en-US';
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // storage unavailable: the choice lasts for this session
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Current language; re-renders the caller when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/**
 * Translates an English UI string. `{name}` placeholders are filled from `vars`
 * in both languages, e.g. `t('Synced {n} activities', { n: 3 })`.
 */
export function t(text: string, vars?: Record<string, string | number>): string {
  let out = current === 'it' ? it[text] ?? text : text;
  if (vars) {
    for (const [key, value] of Object.entries(vars)) out = out.split(`{${key}}`).join(String(value));
  }
  return out;
}
