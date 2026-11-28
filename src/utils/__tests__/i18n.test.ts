import { afterEach, describe, expect, it } from 'vitest';
import { getLang, getLocale, setLang, t } from '../../i18n';
import { it as italian } from '../../i18n/it';
import { getFormStatus } from '../formatters';

afterEach(() => setLang('en'));

describe('i18n', () => {
  it('returns the English source text in English', () => {
    setLang('en');
    expect(t('Settings')).toBe('Settings');
    expect(getLocale()).toBe('en-US');
  });

  it('translates to Italian and falls back to English for missing keys', () => {
    setLang('it');
    expect(getLang()).toBe('it');
    expect(t('Settings')).toBe('Impostazioni');
    expect(t('Not a known key')).toBe('Not a known key');
    expect(getLocale()).toBe('it-IT');
  });

  it('fills placeholders in both languages', () => {
    setLang('en');
    expect(t('Zone {n}', { n: 3 })).toBe('Zone 3');
    setLang('it');
    expect(t('Zone {n}', { n: 3 })).toBe('Zona 3');
  });

  it('keeps every placeholder of the English key in the Italian text', () => {
    for (const [key, value] of Object.entries(italian)) {
      const placeholders = key.match(/\{\w+\}/g) ?? [];
      for (const placeholder of placeholders) expect(value, key).toContain(placeholder);
    }
  });

  it('translates computed labels', () => {
    setLang('it');
    expect(getFormStatus(20).label).toBe('Molto fresco');
  });
});
