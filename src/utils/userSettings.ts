import type { UserSettings } from '../types';
import { getDefaultHrZones } from './zones';

/** Local storage keys of the rider settings (the legacy key is read once and dropped). */
export const SETTINGS_KEY = 'velopulse_settings';
export const LEGACY_SETTINGS_KEY = 'velotrain_settings';
/** Account the stored settings belong to: '' means nobody signed in. */
export const SETTINGS_OWNER_KEY = 'velopulse_settings_owner';

export const DEFAULT_SETTINGS: UserSettings = {
  ftp: 250,
  riderWeightKg: 75,
  bikeWeightKg: 9,
  cda: 0.32,
  crr: 0.004,
  gradientPercent: 0,
  maxHeartRate: 190,
  restingHeartRate: 55,
  soundAlerts: true,
  speedSource: 'physics',
  wheelCircumferenceMm: 2105,
  hrZones: getDefaultHrZones(190, 55),
};

/**
 * Values that describe the athlete (FTP, weights, heart rates, HR zones).
 * They must never be shown to another account on the same device.
 * The rest (sound, speed source, map key...) are device preferences and stay.
 */
export const PERSONAL_SETTING_KEYS = [
  'ftp',
  'riderWeightKg',
  'bikeWeightKg',
  'maxHeartRate',
  'restingHeartRate',
  'hrZones',
] as const satisfies readonly (keyof UserSettings)[];

/** Settings with the athlete values back to the defaults, device preferences kept. */
export function withoutPersonalSettings(settings: UserSettings): UserSettings {
  const next: UserSettings = { ...settings };
  for (const key of PERSONAL_SETTING_KEYS) {
    (next as unknown as Record<string, unknown>)[key] = DEFAULT_SETTINGS[key];
  }
  next.hrZones = getDefaultHrZones(DEFAULT_SETTINGS.maxHeartRate, DEFAULT_SETTINGS.restingHeartRate);
  return next;
}

export function readStoredSettings(storage: Storage = localStorage): UserSettings {
  const saved = storage.getItem(SETTINGS_KEY) || storage.getItem(LEGACY_SETTINGS_KEY);
  if (!saved) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings, storage: Storage = localStorage): void {
  storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  storage.removeItem(LEGACY_SETTINGS_KEY);
}

/**
 * Settings for `ownerId` (null when nobody is signed in). When the stored
 * settings belong to another account, or to no known account (data saved
 * before the owner was recorded), the athlete values are reset first, so one
 * account never sees the FTP, weight or heart rate of another.
 */
export function loadSettingsFor(ownerId: string | null, storage: Storage = localStorage): UserSettings {
  const stored = readStoredSettings(storage);
  const owner = ownerId ?? '';
  if (storage.getItem(SETTINGS_OWNER_KEY) === owner) return stored;
  const cleaned = withoutPersonalSettings(stored);
  saveSettings(cleaned, storage);
  storage.setItem(SETTINGS_OWNER_KEY, owner);
  return cleaned;
}

/** Range of the bike + gear weight, in kg (the settings field uses the same). */
export const BIKE_WEIGHT_LIMITS = { min: 3, max: 35 } as const;

/**
 * Bike + gear weight saved in the account (`profiles.rider_settings.bike_weight_kg`),
 * or null when the account has none or the value is not a weight in range.
 */
export function readAccountBikeWeight(riderSettings: unknown): number | null {
  if (!riderSettings || typeof riderSettings !== 'object') return null;
  const value = (riderSettings as Record<string, unknown>).bike_weight_kg;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < BIKE_WEIGHT_LIMITS.min || value > BIKE_WEIGHT_LIMITS.max) return null;
  return value;
}

/** Drops the athlete values from the device (sign out). */
export function clearPersonalSettings(storage: Storage = localStorage): void {
  saveSettings(withoutPersonalSettings(readStoredSettings(storage)), storage);
  storage.setItem(SETTINGS_OWNER_KEY, '');
}

/**
 * Parses what the user is typing in a numeric field. Returns null while the
 * text is not a complete value in range yet (empty, "7" for a 30-200 field),
 * so the field can stay editable without forcing a value back in.
 */
export function parseNumberDraft(
  raw: string,
  { min, max, integer = false }: { min: number; max: number; integer?: boolean }
): number | null {
  const text = raw.trim().replace(',', '.');
  if (text === '') return null;
  const n = integer ? Number.parseInt(text, 10) : Number.parseFloat(text);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/** Value to keep when the field loses focus: the typed one clamped, or the last valid one. */
export function settleNumberDraft(
  raw: string,
  fallback: number,
  { min, max, integer = false }: { min: number; max: number; integer?: boolean }
): number {
  const text = raw.trim().replace(',', '.');
  const n = integer ? Number.parseInt(text, 10) : Number.parseFloat(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
