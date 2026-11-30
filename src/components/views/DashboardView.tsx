import {
  Activity as PulseIcon,
  Calendar,
  ChevronRight,
  Droplet,
  Footprints,
  Gauge,
  Heart,
  HeartPulse,
  Moon,
  Percent,
  Scale,
  TrendingUp,
  Wind,
  Zap,
} from 'lucide-react';
import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { Activity, Wellness } from '../../types/intervals';
import {
  formatDistance,
  formatDuration,
  formatDateShort,
  formatElevation,
  getFormStatus,
} from '../../utils/formatters';
import { ActivityCard } from '../ActivityCard';
import { MetricCard } from '../MetricCard';
import { RecoveryRing } from '../RecoveryRing';
import { WeeklyLoadBar } from '../WeeklyLoadBar';
import { AnalyticsTab } from './FitnessView';
import { isAndroid } from '../../utils/platform';
import { powerAtSecs } from '../../services/intervals/api';

import { LOAD_COLORS } from '../../utils/loadColors';
import { t, getLang } from '../../i18n';
interface DashboardViewProps {
  onSelectActivity?: (activity: Activity) => void;
  onNavigateTab: (tab: any) => void;
  onNavigateAnalytics?: (tab: AnalyticsTab) => void;
  onOpenBluetooth?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onSelectActivity,
  onNavigateTab,
  onNavigateAnalytics,
}) => {
  const {
    isSupabaseMode,
    providerConnections,
    athlete,
    latestWellness,
    activities,
    wellness,
    events,
    recoveryScore,
    powerCurve,
    useImperial,
  } = useApp();

  const ctl = typeof latestWellness?.ctl === 'number' ? latestWellness.ctl : null;
  const atl = typeof latestWellness?.atl === 'number' ? latestWellness.atl : null;
  const tsb =
    typeof latestWellness?.tsb === 'number'
      ? latestWellness.tsb
      : ctl !== null && atl !== null
      ? ctl - atl
      : null;
  const formStatus = tsb !== null ? getFormStatus(tsb) : null;

  const rhrValue = latestWellness?.restingHR ?? athlete?.restingHR ?? null;
  const vo2Value = latestWellness?.vo2max ?? athlete?.vo2max ?? null;

  const todayStr = new Date().toISOString().split('T')[0];
  const todayEvent = events.find((e) =>
    e.start_date_local && e.start_date_local.startsWith(todayStr)
  );

  // Last 30 days volume & training summary
  const summary30d = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let count = 0;
    let distance = 0;
    let duration = 0;
    let elevation = 0;
    let load = 0;

    for (const act of activities) {
      const ts = new Date(act.start_date_local).getTime();
      if (!Number.isFinite(ts) || ts < cutoff) continue;
      count++;
      distance += act.distance || 0;
      duration += act.moving_time || act.elapsed_time || 0;
      elevation += act.total_elevation_gain || 0;
      load += act.icu_training_load || 0;
    }

    return {
      count,
      distance,
      duration,
      elevation,
      load: Math.round(load),
      avgWeeklySecs: Math.round(duration / 4.285),
    };
  }, [activities]);

  // Power bests strip (5s, 1m, 5m, 20m, 60m) from Intervals.icu power curve
  const powerBests = useMemo(() => {
    const series = powerCurve.recent ?? powerCurve.season;
    if (!series || series.samples.length === 0) return null;
    const benchmarks = [
      { label: t('5s Sprint'), secs: 5, color: '#FC5200' },
      { label: t('1m Anaerobic'), secs: 60, color: '#F59E0B' },
      { label: t('5m VO2 Max'), secs: 300, color: '#A855F7' },
      { label: t('20m Threshold'), secs: 1200, color: '#00E5A3' },
      { label: t('60m Endurance'), secs: 3600, color: '#38BDF8' },
    ];
    const items = benchmarks.map((b) => ({
      ...b,
      reading: powerAtSecs(series.samples, b.secs),
    }));
    return items.some((i) => i.reading !== null) ? { label: series.label, items } : null;
  }, [powerCurve, getLang()]);

  // Further daily biometrics: each one is the latest value recorded in the last
  // two weeks, since devices sync them on different days. Missing ones are left out.
  const extraBiometrics = useMemo(() => {
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const days = [...wellness]
      .filter((w) => {
        const ts = new Date(w.id).getTime();
        return Number.isFinite(ts) && ts >= cutoff;
      })
      .sort((a, b) => (a.id < b.id ? 1 : -1));
    const latest = <T,>(pick: (w: Wellness) => T | null | undefined) => {
      for (const day of days) {
        const value = pick(day);
        if (value !== null && value !== undefined && (typeof value !== 'number' || value > 0)) {
          return { value, day: day.id };
        }
      }
      return null;
    };
    const when = (day: string) => (day === todayStr ? t('Today') : formatDateShort(day));

    const items: {
      key: string;
      label: string;
      value: string;
      unit?: string;
      sub: string;
      icon: React.ReactNode;
      color: string;
    }[] = [];

    const weight = latest((w) => w.weight);
    if (weight) {
      items.push({ key: 'weight', label: t('Weight'), value: weight.value.toFixed(1), unit: 'kg', sub: when(weight.day), icon: <Scale className="w-4 h-4" />, color: '#F59E0B' });
    }
    const bodyFat = latest((w) => w.bodyFat);
    if (bodyFat) {
      items.push({ key: 'bodyFat', label: t('Body fat'), value: bodyFat.value.toFixed(1), unit: '%', sub: when(bodyFat.day), icon: <Percent className="w-4 h-4" />, color: '#FB923C' });
    }
    const spO2 = latest((w) => w.spO2);
    if (spO2) {
      items.push({ key: 'spO2', label: t('SpO2'), value: `${Math.round(spO2.value)}`, unit: '%', sub: when(spO2.day), icon: <Droplet className="w-4 h-4" />, color: '#F43F5E' });
    }
    const respiration = latest((w) => w.respiration);
    if (respiration) {
      items.push({ key: 'respiration', label: t('Respiration'), value: respiration.value.toFixed(1), unit: t('br/min'), sub: when(respiration.day), icon: <Wind className="w-4 h-4" />, color: '#2DD4BF' });
    }
    const pressure = latest((w) => (w.systolic && w.diastolic ? `${w.systolic}/${w.diastolic}` : null));
    if (pressure) {
      items.push({ key: 'pressure', label: t('Blood pressure'), value: pressure.value, unit: 'mmHg', sub: when(pressure.day), icon: <Gauge className="w-4 h-4" />, color: '#E879F9' });
    }
    const sleepingHr = latest((w) => w.avgSleepingHR);
    if (sleepingHr) {
      items.push({ key: 'sleepingHr', label: t('Sleeping HR'), value: `${Math.round(sleepingHr.value)}`, unit: 'bpm', sub: when(sleepingHr.day), icon: <HeartPulse className="w-4 h-4" />, color: '#60A5FA' });
    }
    const steps = latest((w) => w.steps);
    if (steps) {
      items.push({ key: 'steps', label: t('Steps'), value: Math.round(steps.value).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US'), sub: when(steps.day), icon: <Footprints className="w-4 h-4" />, color: '#00E5A3' });
    }
    const eftp = latest((w) => w.sportInfo?.find((info) => info.type === 'Ride')?.eftp);
    if (eftp) {
      items.push({ key: 'eftp', label: t('eFTP'), value: `${Math.round(eftp.value)}`, unit: 'W', sub: when(eftp.day), icon: <Zap className="w-4 h-4" />, color: '#FC5200' });
    }
    return items;
  }, [wellness, todayStr, getLang()]);

  const isAndroidApp = isAndroid();

  // Fitness, fatigue and form, shared by the phone column and the web row.
  const fitnessTriplet = [
    {
      key: 'ctl',
      label: t('Fitness'),
      value: ctl !== null ? `${Math.round(ctl)}` : '--',
      caption: t('CTL (42d)'),
      captionMono: true,
      color: LOAD_COLORS.ctl,
      border: `${LOAD_COLORS.ctl}99`,
    },
    {
      key: 'atl',
      label: t('Fatigue'),
      value: atl !== null ? `${Math.round(atl)}` : '--',
      caption: t('ATL (7d)'),
      captionMono: true,
      color: LOAD_COLORS.atl,
      border: `${LOAD_COLORS.atl}99`,
    },
    {
      key: 'tsb',
      label: t('Form'),
      value: tsb === null ? '--' : tsb > 0 ? `+${Math.round(tsb)}` : `${Math.round(tsb)}`,
      caption: formStatus?.label ?? t('No data'),
      captionMono: false,
      color: formStatus?.color ?? '#94A3B8',
      border: `${formStatus?.color ?? '#64748B'}85`,
    },
  ];
  // The phone app shows a shorter Today page: volume and power bests live in Fitness.
  const recentActivities = useMemo(
    () => activities.slice(0, isAndroidApp ? 3 : 5),
    [activities, isAndroidApp]
  );
  const ftpWkg =
    athlete?.ftp && athlete?.weight && athlete.weight > 0
      ? (athlete.ftp / athlete.weight).toFixed(2)
      : null;


  // Sleep, HRV, resting HR and VO2 max: on the phone they sit above the 7-day load.
  const wellnessSection = (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
          {t('Daily Wellness & Biometrics')}
        </h4>
        <button
          onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('all') : onNavigateTab('fitness'))}
          className="text-xs font-semibold text-[#989dab] hover:text-[#00E5A3] transition-colors flex items-center gap-1"
        >
          <span>{t('All Biometrics & Graphs')}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8">
        <MetricCard
          label={t('Sleep')}
          value={
            latestWellness?.sleepSecs
              ? formatDuration(latestWellness.sleepSecs)
              : '--'
          }
          subValue={
            latestWellness?.sleepScore
              ? t('{n}% Sleep Score', { n: latestWellness.sleepScore })
              : latestWellness?.sleepSecs
              ? t('Recorded')
              : t('No data')
          }
          icon={<Moon className="w-4 h-4" />}
          accentColor="#818CF8"
          onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('sleep') : onNavigateTab('fitness'))}
        />

        <MetricCard
          label={t('HRV (rMSSD)')}
          value={latestWellness?.hrv ? `${latestWellness.hrv}` : '--'}
          unit={latestWellness?.hrv ? 'ms' : undefined}
          subValue={latestWellness?.hrv ? t('Recorded rMSSD') : t('No data')}
          icon={<Heart className="w-4 h-4" />}
          accentColor="#00E5A3"
          onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('hrv') : onNavigateTab('fitness'))}
        />

        <MetricCard
          label={t('Resting HR')}
          value={rhrValue !== null ? rhrValue : '--'}
          unit={rhrValue !== null ? 'bpm' : undefined}
          subValue={rhrValue !== null ? t('Resting pulse') : t('No data')}
          icon={<PulseIcon className="w-4 h-4" />}
          accentColor="#00B4D8"
          onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('resting_hr') : onNavigateTab('fitness'))}
        />

        <MetricCard
          label={t('VO2 Max')}
          value={vo2Value !== null ? `${vo2Value}` : '--'}
          unit={vo2Value !== null ? 'ml/kg' : undefined}
          subValue={vo2Value !== null ? t('Recorded VO2 Max') : t('No data')}
          icon={<TrendingUp className="w-4 h-4" />}
          accentColor="#A855F7"
          onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('vo2max') : onNavigateTab('fitness'))}
        />

      </div>
    </div>
  );

  return (
    <div className={`${isAndroidApp ? 'space-y-8' : 'space-y-10'} animate-fadeIn`}>
      {isSupabaseMode && providerConnections.length === 0 && (
        <div className="pl-4 border-l-2 border-[#00E5A3] py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3] block mb-1">
              {t('Welcome to Veloberg')}
            </span>
            <p className="text-base font-bold text-white">
              {t('Connect a data source to start syncing your activities')}
            </p>
            <p className="text-xs text-[#989dab] mt-0.5">
              {t('Choose Intervals.icu, Strava, or import Garmin .FIT files directly into your database.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            className="shrink-0 text-xs font-bold text-[#00E5A3] hover:underline flex items-center gap-1"
          >
            <span>{t('Connect Data Sources')}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Editorial Band: Recovery Ring + Fitness Triplet & 7-Day Load */}
      {isAndroidApp ? (
        <div className="pb-8 border-b border-white/10 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
              {t('Daily Recovery & Readiness')}
            </span>
            <button
              onClick={() => onNavigateTab('fitness')}
              className="text-xs font-semibold text-[#989dab] hover:text-[#00E5A3] transition-colors flex items-center gap-1"
            >
              <span>{t('Trends')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Phone: a smaller ring on the left, the three load numbers stacked on the right. */}
          <div className="flex items-center gap-5">
            <div className="shrink-0 pl-2">
              <RecoveryRing score={recoveryScore} size={156} strokeWidth={11} />
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-3.5">
              {fitnessTriplet.map((item) => (
                <div
                  key={item.key}
                  className="pl-4 pr-3 border-l-2 flex items-baseline justify-between gap-2"
                  style={{ borderLeftColor: item.border }}
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] block">
                      {item.label}
                    </span>
                    <span
                      className={`text-[10px] block truncate ${item.captionMono ? 'font-mono text-[#989dab]' : 'font-semibold capitalize'}`}
                      style={item.captionMono ? undefined : { color: item.color }}
                    >
                      {item.caption}
                    </span>
                  </div>
                  <span
                    className="text-3xl font-black font-mono tracking-tight leading-none tabular-nums"
                    style={{ color: item.color }}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-[#989dab] leading-relaxed">
            {recoveryScore === null
              ? t('No biometric recovery data (HRV, sleep, resting HR, or readiness) available yet.')
              : recoveryScore >= 67
              ? t('Your central nervous system is primed for high-strain training and intensity.')
              : recoveryScore >= 34
              ? t('Moderate readiness. Stick to aerobic baseline workouts or sweetspot.')
              : t('Elevated physiological fatigue. Prioritize sleep, nutrition, and active recovery.')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pb-10 border-b border-white/10">
          {/* Recovery Hero (5 cols on lg, frameless) */}
          <div className="lg:col-span-5 flex flex-col items-center justify-between lg:pr-8 lg:border-r lg:border-white/10">
            <div className="w-full flex items-center justify-between mb-5">
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
                {t('Daily Recovery & Readiness')}
              </span>
              <button
                onClick={() => onNavigateTab('fitness')}
                className="text-xs font-semibold text-[#989dab] hover:text-[#00E5A3] transition-colors flex items-center gap-1"
              >
                <span>{t('Trends')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <RecoveryRing
              score={recoveryScore}
              size={210}
              strokeWidth={15}
              restingHR={latestWellness?.restingHR}
              hrv={latestWellness?.hrv}
            />

            <p className="text-xs text-[#989dab] text-center mt-5 max-w-xs leading-relaxed">
              {recoveryScore === null
                ? t('No biometric recovery data (HRV, sleep, resting HR, or readiness) available yet.')
                : recoveryScore >= 67
                ? t('Your central nervous system is primed for high-strain training and intensity.')
                : recoveryScore >= 34
                ? t('Moderate readiness. Stick to aerobic baseline workouts or sweetspot.')
                : t('Elevated physiological fatigue. Prioritize sleep, nutrition, and active recovery.')}
            </p>
          </div>

          {/* Fitness Triplet & Training Load (7 cols on lg, card-free editorial) */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-7">
            {/* Triplet Editorial Columns with thin left accent bars */}
            <div className="grid grid-cols-3 gap-6 sm:gap-8">
              <div className="pl-4 border-l-2" style={{ borderLeftColor: `${LOAD_COLORS.ctl}99` }}>
                <span className="text-[11px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
                  {t('Fitness')}
                </span>
                <span className="text-4xl sm:text-5xl font-black font-mono block tracking-tight leading-none" style={{ color: LOAD_COLORS.ctl }}>
                  {ctl !== null ? Math.round(ctl) : '--'}
                </span>
                <span className="text-xs font-mono text-[#989dab] mt-1.5 block">{t('CTL (42d)')}</span>
              </div>

              <div className="pl-4 border-l-2" style={{ borderLeftColor: `${LOAD_COLORS.atl}99` }}>
                <span className="text-[11px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
                  {t('Fatigue')}
                </span>
                <span className="text-4xl sm:text-5xl font-black font-mono block tracking-tight leading-none" style={{ color: LOAD_COLORS.atl }}>
                  {atl !== null ? Math.round(atl) : '--'}
                </span>
                <span className="text-xs font-mono text-[#989dab] mt-1.5 block">{t('ATL (7d)')}</span>
              </div>

              <div
                className="pl-4 border-l-2"
                style={{ borderLeftColor: `${formStatus?.color ?? '#64748B'}85` }}
              >
                <span className="text-[11px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
                  {t('Form')}
                </span>
                <span
                  className="text-4xl sm:text-5xl font-black font-mono block tracking-tight leading-none"
                  style={{ color: formStatus?.color ?? '#94A3B8' }}
                >
                  {tsb === null ? '--' : tsb > 0 ? `+${Math.round(tsb)}` : Math.round(tsb)}
                </span>
                <span
                  className="text-xs font-semibold mt-1.5 block capitalize"
                  style={{ color: formStatus?.color ?? '#94A3B8' }}
                >
                  {formStatus?.label ?? t('No data')}
                </span>
              </div>
            </div>

            {/* Weekly Training Load */}
            <WeeklyLoadBar activities={activities} />
          </div>
        </div>
      )}

      {isAndroidApp && (
        <>
          {wellnessSection}
          <WeeklyLoadBar activities={activities} />
        </>
      )}

      {/* Today's Planned Workout Strip (editorial hairline style) */}
      {todayEvent && (
        <div className="pl-4 border-l-2 border-[#00E5A3] py-2 pb-8 border-b border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#00E5A3]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
                {t('Today\'s Planned Workout')}
              </span>
              {todayEvent.load && (
                <span className="text-xs font-mono font-bold text-[#FC5200] ml-2">
                  ~{todayEvent.load} {t('TSS')}
                </span>
              )}
            </div>
            <h3 className="text-lg font-extrabold text-white">{todayEvent.name}</h3>
            {todayEvent.description && (
              <p className="text-xs text-[#989dab] mt-1 leading-relaxed max-w-xl">
                {todayEvent.description}
              </p>
            )}
            {todayEvent.moving_time && (
              <span className="text-xs text-[#989dab] font-mono block mt-1.5">
                {t('Target duration:')} {formatDuration(todayEvent.moving_time)}
              </span>
            )}
          </div>

          <button
            onClick={() => onNavigateTab('ride')}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#00E5A3]/10 hover:bg-[#00E5A3]/20 text-xs font-bold text-[#00E5A3] shrink-0 transition-all"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>{t('Ride in 3D Studio')}</span>
          </button>
        </div>
      )}

      {!isAndroidApp && wellnessSection}

      {/* Last 30 Days Volume & Threshold Band (web only) */}
      {!isAndroidApp && (
      <section className="pt-8 border-t border-white/10">
        <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
              {t('Last 30 Days Volume')}
            </h4>
            {athlete?.ftp && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FC5200]/15 text-[#FC5200] font-mono">
                {t('FTP')} {athlete.ftp} W{ftpWkg ? ` · ${ftpWkg} W/kg` : ''}
              </span>
            )}
          </div>
          <span className="text-xs text-[#989dab] font-mono">
            {summary30d.count} {summary30d.count === 1 ? t('session') : t('sessions')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8">
          <div className="pl-4 border-l-2 border-[#00E5A3]/70">
            <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
              {t('Distance')}
            </span>
            <span className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums block leading-none">
              {formatDistance(summary30d.distance, useImperial)}
            </span>
            <span className="text-xs text-[#989dab] mt-1.5 block">{t('30-day total')}</span>
          </div>

          <div className="pl-4 border-l-2 border-[#38BDF8]/70">
            <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
              {t('Moving Time')}
            </span>
            <span className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums block leading-none">
              {formatDuration(summary30d.duration)}
            </span>
            <span className="text-xs text-[#989dab] mt-1.5 block">
              ~{formatDuration(summary30d.avgWeeklySecs)} {t('/ week')}
            </span>
          </div>

          <div className="pl-4 border-l-2 border-[#6DD58C]/70">
            <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
              {t('Elevation Gain')}
            </span>
            <span className="text-2xl sm:text-3xl font-black font-mono text-[#6DD58C] tabular-nums block leading-none">
              {formatElevation(summary30d.elevation, useImperial)}
            </span>
            <span className="text-xs text-[#989dab] mt-1.5 block">{t('Climbed in 30d')}</span>
          </div>

          <div className="pl-4 border-l-2 border-[#FC5200]/70">
            <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] block mb-1">
              {t('Training Load')}
            </span>
            <span className="text-2xl sm:text-3xl font-black font-mono text-[#FC5200] tabular-nums block leading-none">
              {summary30d.load}
            </span>
            <span className="text-xs text-[#989dab] mt-1.5 block">{t('Total TSS')}</span>
          </div>
        </div>
      </section>
      )}

      {/* Power Bests Strip (web only, when power curve data is available) */}
      {!isAndroidApp && powerBests && (
        <section className="pt-8 border-t border-white/10">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FC5200]">
                {t('Power Bests')}
              </h4>
              <span className="text-[11px] text-[#989dab]">{t(powerBests.label)}</span>
            </div>
            <button
              onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('power') : onNavigateTab('fitness'))}
              className="text-xs font-semibold text-[#989dab] hover:text-[#FC5200] transition-colors flex items-center gap-1"
            >
              <span>{t('Power Curve')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-6">
            {powerBests.items.map((item, idx) => (
              <div
                key={item.secs}
                onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('power') : onNavigateTab('fitness'))}
                className={`pl-3.5 border-l-2 cursor-pointer group transition-colors ${
                  idx === powerBests.items.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                }`}
                style={{ borderColor: `${item.color}99` }}
              >
                <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-widest block">
                  {item.label}
                </span>
                <span className="text-2xl font-black font-mono text-white group-hover:text-[#00E5A3] transition-colors tabular-nums block mt-0.5">
                  {item.reading ? (
                    <>
                      {item.reading.interpolated ? '~' : ''}
                      {item.reading.watts}
                      <span className="text-xs font-semibold text-slate-400 ml-1">W</span>
                    </>
                  ) : (
                    '--'
                  )}
                </span>
                <span className="text-[11px] font-semibold" style={{ color: item.color }}>
                  {item.reading && item.reading.wkg !== null
                    ? `${item.reading.interpolated ? '~' : ''}${item.reading.wkg.toFixed(1)} W/kg`
                    : '--'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Further biometrics, only the ones recorded in the last two weeks */}
      {extraBiometrics.length > 0 && (
        <section className="pt-8 border-t border-white/10">
          <div className="flex items-center justify-between mb-6">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
              {t('More Biometrics')}
            </h4>
            <button
              onClick={() => (onNavigateAnalytics ? onNavigateAnalytics('body') : onNavigateTab('fitness'))}
              className="text-xs font-semibold text-[#989dab] hover:text-[#00E5A3] transition-colors flex items-center gap-1"
            >
              <span>{t('Trends')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8">
            {extraBiometrics.map((item) => (
              <MetricCard
                key={item.key}
                label={item.label}
                value={item.value}
                unit={item.unit}
                subValue={item.sub}
                icon={item.icon}
                accentColor={item.color}
                onClick={() =>
                  onNavigateAnalytics
                    ? onNavigateAnalytics(item.key === 'eftp' ? 'fitness' : item.key === 'sleepingHr' ? 'sleep' : 'body')
                    : onNavigateTab('fitness')
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Recent Activities (Latest 5 Hairline Rows) */}
      {recentActivities.length > 0 && (
        <section className="pt-8 border-t border-white/10">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3]">
              {t('Recent Activities')}
            </h4>
            <button
              onClick={() => onNavigateTab('activities')}
              className="text-xs font-semibold text-[#989dab] hover:text-[#00E5A3] transition-colors flex items-center gap-1"
            >
              <span>{t('All Activities (')}{activities.length})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="border-t border-white/10">
            {recentActivities.map((act) => (
              <ActivityCard
                key={act.id}
                activity={act}
                useImperial={useImperial}
                onSelect={(selected) => {
                  if (onSelectActivity) {
                    onSelectActivity(selected);
                  } else {
                    onNavigateTab('activities');
                  }
                }}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
