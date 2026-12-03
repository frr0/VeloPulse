import { getLocale, t as tr } from '../i18n';
import { Wellness } from '../types/intervals';
import { wallClockDate } from './activityTime';

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs > 0 ? `${secs}s` : ''}`;
  return `${secs}s`;
}

export function formatDistance(meters?: number, useImperial = false): string {
  if (!meters || meters <= 0) return '0.0 km';
  if (useImperial) {
    const miles = meters / 1609.344;
    return `${miles.toFixed(1)} mi`;
  }
  const km = meters / 1000;
  return `${km.toFixed(1)} km`;
}

export function formatSpeed(speedMps?: number, useImperial = false): string {
  if (!speedMps || speedMps <= 0) return '0.0 km/h';
  if (useImperial) {
    const mph = speedMps * 2.23694;
    return `${mph.toFixed(1)} mph`;
  }
  const kmh = speedMps * 3.6;
  return `${kmh.toFixed(1)} km/h`;
}

export function formatPace(speedMps?: number, useImperial = false): string {
  if (!speedMps || speedMps <= 0) return '--:--';
  const factor = useImperial ? 1609.344 : 1000;
  const secPerUnit = factor / speedMps;
  const mins = Math.floor(secPerUnit / 60);
  const secs = Math.floor(secPerUnit % 60);
  const suffix = useImperial ? '/mi' : '/km';
  return `${mins}:${secs < 10 ? '0' : ''}${secs} ${suffix}`;
}

export function formatElevation(meters?: number, useImperial = false): string {
  if (!meters) return '0 m';
  if (useImperial) {
    const feet = Math.round(meters * 3.28084);
    return `${feet.toLocaleString(getLocale())} ft`;
  }
  return `${Math.round(meters).toLocaleString(getLocale())} m`;
}

export function formatWatts(watts?: number): string {
  if (!watts || watts <= 0) return '-- W';
  return `${Math.round(watts)} W`;
}

export function formatHeartRate(hr?: number): string {
  if (!hr || hr <= 0) return '-- bpm';
  return `${Math.round(hr)} bpm`;
}

/**
 * Intl formatters, built once per locale and options. toLocaleDateString builds a new
 * one on every call, which is slow: the Fitness charts format thousands of ticks and
 * calendar cells, and building them each time froze the page for seconds.
 */
const formatterCache = new Map<string, Intl.DateTimeFormat>();
export function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = getLocale();
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, formatter);
  }
  return formatter;
}

export function formatDateRelative(dateStr: string): string {
  if (!dateStr) return '';
  const date = wallClockDate(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();

  const isToday =
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear();

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  const timeString = dateFormatter({ hour: '2-digit', minute: '2-digit' }).format(date);

  if (isToday) return tr('Today, {time}', { time: timeString });
  if (isYesterday) return tr('Yesterday, {time}', { time: timeString });

  return dateFormatter({ weekday: 'short', month: 'short', day: 'numeric' }).format(date);
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const date = wallClockDate(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter({ month: 'short', day: 'numeric' }).format(date);
}

/** Day, short month and two-digit year, e.g. "3 dic 25". */
export function formatDateShortYear(dateStr: string): string {
  if (!dateStr) return '';
  const date = wallClockDate(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter({ day: 'numeric', month: 'short', year: '2-digit' }).format(date);
}

export interface FormStatus {
  label: string;
  color: string;
  badgeBg: string;
  description: string;
}

export function getFormStatus(tsb: number): FormStatus {
  if (tsb > 15) {
    return {
      label: tr('Very Fresh'),
      color: '#00E5A3',
      badgeBg: 'rgba(0, 229, 163, 0.15)',
      description: tr('Well rested. High freshness.'),
    };
  }
  if (tsb >= 5) {
    return {
      label: tr('Fresh & Race Ready'),
      color: '#00E5A3',
      badgeBg: 'rgba(0, 229, 163, 0.15)',
      description: tr('Supercompensation reached. Peak form for competition.'),
    };
  }
  if (tsb >= -10) {
    return {
      label: tr('Neutral'),
      color: '#94A3B8',
      badgeBg: 'rgba(148, 163, 184, 0.15)',
      description: tr('Maintenance zone. Stable fitness.'),
    };
  }
  if (tsb >= -30) {
    return {
      label: tr('Optimal Training'),
      color: '#38BDF8',
      badgeBg: 'rgba(56, 189, 248, 0.15)',
      description: tr('Productive training stimulus building durable fitness.'),
    };
  }
  if (tsb >= -40) {
    return {
      label: tr('High Fatigue'),
      color: '#F59E0B',
      badgeBg: 'rgba(245, 158, 11, 0.15)',
      description: tr('Heavy training load. Prioritize recovery soon.'),
    };
  }
  return {
    label: tr('Overreaching Risk'),
    color: '#EF4444',
    badgeBg: 'rgba(239, 68, 68, 0.15)',
    description: tr('High injury and illness danger. Rest recommended.'),
  };
}

export function computeRecoveryScore(wellness?: Wellness): number | null {
  if (!wellness) return null;
  if (typeof wellness.readiness === 'number' && wellness.readiness > 0) {
    return Math.min(100, Math.max(0, Math.round(wellness.readiness)));
  }

  const hasHrv = typeof wellness.hrv === 'number' && wellness.hrv > 0;
  const hasSleepScore = typeof wellness.sleepScore === 'number' && wellness.sleepScore > 0;
  const hasSleepSecs = typeof wellness.sleepSecs === 'number' && wellness.sleepSecs > 0;
  const hasRhr = typeof wellness.restingHR === 'number' && wellness.restingHR > 0;

  // Do not invent a recovery score when no biometric metrics exist
  if (!hasHrv && !hasSleepScore && !hasSleepSecs && !hasRhr) {
    return null;
  }

  let score = 70;

  if (hasHrv) {
    if (wellness.hrv! > 75) score += 14;
    else if (wellness.hrv! > 60) score += 8;
    else if (wellness.hrv! < 40) score -= 16;
    else if (wellness.hrv! < 50) score -= 8;
  }

  if (hasSleepScore) {
    score = score * 0.4 + wellness.sleepScore! * 0.6;
  } else if (hasSleepSecs) {
    const hours = wellness.sleepSecs! / 3600;
    if (hours >= 7.5) score += 10;
    else if (hours < 6) score -= 14;
    else if (hours < 7) score -= 6;
  }

  if (hasRhr) {
    if (wellness.restingHR! < 50) score += 6;
    else if (wellness.restingHR! > 65) score -= 8;
  }

  return Math.min(99, Math.max(15, Math.round(score)));
}

export function getSportDetails(type: string): { icon: string; color: string; label: string } {
  const t = (type || '').toLowerCase();
  if (t.includes('ride') || t.includes('cycl')) {
    return { icon: 'bike', color: '#FC5200', label: tr('Cycling') };
  }
  if (t.includes('run')) {
    return { icon: 'footprints', color: '#00E5A3', label: tr('Running') };
  }
  if (t.includes('swim')) {
    return { icon: 'waves', color: '#00B4D8', label: tr('Swimming') };
  }
  if (t.includes('weight') || t.includes('gym') || t.includes('strength')) {
    return { icon: 'dumbbell', color: '#8B5CF6', label: tr('Strength') };
  }
  return { icon: 'activity', color: '#FC5200', label: type || tr('Workout') };
}
