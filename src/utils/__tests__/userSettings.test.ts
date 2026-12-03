import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  readAccountBikeWeight,
  LEGACY_SETTINGS_KEY,
  SETTINGS_KEY,
  SETTINGS_OWNER_KEY,
  clearPersonalSettings,
  loadSettingsFor,
  parseNumberDraft,
  settleNumberDraft,
} from '../userSettings';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
}

const personal = { ftp: 186, riderWeightKg: 68, bikeWeightKg: 7.5, maxHeartRate: 195, restingHeartRate: 56 };

function storedFor(owner: string | null) {
  const s = new MemoryStorage();
  s.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, ...personal, speedSource: 'trainer' }));
  if (owner !== null) s.setItem(SETTINGS_OWNER_KEY, owner);
  return s;
}

describe('loadSettingsFor', () => {
  it('keeps the settings of the same account', () => {
    const s = storedFor('user-a');
    expect(loadSettingsFor('user-a', s)).toMatchObject(personal);
  });

  it('resets the athlete values for another account and keeps device preferences', () => {
    const s = storedFor('user-a');
    const loaded = loadSettingsFor('user-b', s);
    expect(loaded.ftp).toBe(DEFAULT_SETTINGS.ftp);
    expect(loaded.riderWeightKg).toBe(DEFAULT_SETTINGS.riderWeightKg);
    expect(loaded.bikeWeightKg).toBe(DEFAULT_SETTINGS.bikeWeightKg);
    expect(loaded.maxHeartRate).toBe(DEFAULT_SETTINGS.maxHeartRate);
    expect(loaded.restingHeartRate).toBe(DEFAULT_SETTINGS.restingHeartRate);
    expect(loaded.speedSource).toBe('trainer');
    expect(s.getItem(SETTINGS_OWNER_KEY)).toBe('user-b');
    expect(JSON.parse(s.getItem(SETTINGS_KEY)!).ftp).toBe(DEFAULT_SETTINGS.ftp);
  });

  it('resets settings saved before the owner was recorded', () => {
    const s = storedFor(null);
    expect(loadSettingsFor('user-b', s).ftp).toBe(DEFAULT_SETTINGS.ftp);
  });

  it('resets the legacy key too', () => {
    const s = new MemoryStorage();
    s.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, ...personal }));
    expect(loadSettingsFor('user-b', s).ftp).toBe(DEFAULT_SETTINGS.ftp);
    expect(s.getItem(LEGACY_SETTINGS_KEY)).toBeNull();
  });
});

describe('clearPersonalSettings', () => {
  it('removes the athlete values on sign out', () => {
    const s = storedFor('user-a');
    clearPersonalSettings(s);
    const saved = JSON.parse(s.getItem(SETTINGS_KEY)!);
    expect(saved.ftp).toBe(DEFAULT_SETTINGS.ftp);
    expect(saved.maxHeartRate).toBe(DEFAULT_SETTINGS.maxHeartRate);
    expect(saved.speedSource).toBe('trainer');
    expect(s.getItem(SETTINGS_OWNER_KEY)).toBe('');
    // The next account starts from the defaults.
    expect(loadSettingsFor('user-b', s).riderWeightKg).toBe(DEFAULT_SETTINGS.riderWeightKg);
  });
});

describe('numeric drafts', () => {
  const weight = { min: 30, max: 200 };
  const hr = { min: 100, max: 230, integer: true };

  it('lets the field be emptied and partially typed', () => {
    expect(parseNumberDraft('', weight)).toBeNull();
    expect(parseNumberDraft('7', weight)).toBeNull();
    expect(parseNumberDraft('70', weight)).toBe(70);
    expect(parseNumberDraft('70,5', weight)).toBe(70.5);
    expect(parseNumberDraft('19', hr)).toBeNull();
    expect(parseNumberDraft('190', hr)).toBe(190);
  });

  it('settles on blur to the clamped value or the last valid one', () => {
    expect(settleNumberDraft('', 75, weight)).toBe(75);
    expect(settleNumberDraft('7', 75, weight)).toBe(30);
    expect(settleNumberDraft('500', 75, weight)).toBe(200);
    expect(settleNumberDraft('70', 75, weight)).toBe(70);
  });
});

describe('readAccountBikeWeight', () => {
  it('reads the bike weight saved in the account', () => {
    expect(readAccountBikeWeight({ bike_weight_kg: 7.4 })).toBe(7.4);
    expect(readAccountBikeWeight({ bike_weight_kg: 9, other: true })).toBe(9);
  });

  it('is null without a valid weight in range', () => {
    expect(readAccountBikeWeight(null)).toBeNull();
    expect(readAccountBikeWeight({})).toBeNull();
    expect(readAccountBikeWeight({ bike_weight_kg: '8' })).toBeNull();
    expect(readAccountBikeWeight({ bike_weight_kg: Number.NaN })).toBeNull();
    expect(readAccountBikeWeight({ bike_weight_kg: 2 })).toBeNull();
    expect(readAccountBikeWeight({ bike_weight_kg: 40 })).toBeNull();
  });
});
