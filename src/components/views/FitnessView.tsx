import {
  Activity,
  Award,
  Bookmark,
  Check,
  ChevronDown,
  Flame,
  Footprints,
  Heart,
  Info,
  Layers,
  ListOrdered,
  Moon,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { Activity as ActivityItem } from '../../types/intervals';
import { formatDateShort, formatDuration, getFormStatus } from '../../utils/formatters';
import { FitnessChart } from '../FitnessChart';
import { SavedSectionsPanel, SectionFocus } from '../SavedSections';
import { StatStrip } from '../StatStrip';
import { RecordsPanel } from '../RecordsPanel';
import { HrvChart } from '../charts/HrvChart';
import { BodyTrends, EftpTrendChart, hasBodyTrends } from '../charts/HealthTrends';
import { PowerCurveChart } from '../charts/PowerCurveChart';
import { RestingHrChart } from '../charts/RestingHrChart';
import { SleepChart } from '../charts/SleepChart';
import { Vo2MaxChart } from '../charts/Vo2MaxChart';
import { isMobile } from '../../utils/platform';

import { t } from '../../i18n';

/** One block of the Fitness page. 'all' means no filter. */
export type AnalyticsTab =
  | 'all'
  | 'fitness'
  | 'power'
  | 'hrv'
  | 'resting_hr'
  | 'sleep'
  | 'vo2max'
  | 'body'
  | 'log'
  | 'records'
  | 'stretches';

type SectionId = Exclude<AnalyticsTab, 'all'>;

const FILTER_KEY = 'velopulse_fitness_filter';

function loadFilter(): SectionId[] | null {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as SectionId[]) : null;
  } catch {
    return null;
  }
}

function saveFilter(filter: SectionId[] | null) {
  try {
    if (filter) localStorage.setItem(FILTER_KEY, JSON.stringify(filter));
    else localStorage.removeItem(FILTER_KEY);
  } catch {
    // storage unavailable: the filter just lasts for this visit
  }
}

/** A collapsible explanation under a chart. */
const Guide: React.FC<{ title: string; color: string; bordered?: boolean; children: React.ReactNode }> = ({
  title,
  color,
  bordered = false,
  children,
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`py-4 ${bordered ? 'border-t border-white/10' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between text-left group transition-colors"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4" style={{ color }} />
          <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
            {title}
          </h4>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-white transition-colors">
          <span className="hidden sm:inline">{open ? t('Collapse') : t('Expand')}</span>
          <ChevronDown
            className="w-4 h-4 transition-transform duration-200"
            style={{ color: open ? color : '#94A3B8', transform: open ? 'rotate(180deg)' : undefined }}
          />
        </div>
      </button>
      {open && <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">{children}</div>}
    </div>
  );
};

interface FitnessViewProps {
  /** Show only this block, e.g. when coming from a number on the dashboard. */
  focus?: AnalyticsTab | null;
  onSelectActivity?: (activity: ActivityItem, focus?: SectionFocus) => void;
}

export const FitnessView: React.FC<FitnessViewProps> = ({ focus = null, onSelectActivity }) => {
  const { wellness, athlete, powerCurve, isPowerCurveLoading } = useApp();
  // null: every block is shown.
  const [filter, setFilter] = useState<SectionId[] | null>(() =>
    focus && focus !== 'all' ? [focus] : focus === 'all' ? null : loadFilter()
  );
  const [isWellnessHistoryOpen, setIsWellnessHistoryOpen] = useState(false);

  useEffect(() => {
    saveFilter(filter);
  }, [filter]);

  useEffect(() => {
    if (focus) window.scrollTo({ top: 0 });
  }, [focus]);

  const sortedWellness = useMemo(() => {
    return [...wellness].sort(
      (a, b) => new Date(b.id).getTime() - new Date(a.id).getTime()
    );
  }, [wellness]);

  const latest = sortedWellness[0];
  const ctl = typeof latest?.ctl === 'number' ? latest.ctl : null;
  const atl = typeof latest?.atl === 'number' ? latest.atl : null;
  const tsb =
    typeof latest?.tsb === 'number'
      ? latest.tsb
      : ctl !== null && atl !== null
      ? ctl - atl
      : null;
  const formStatus = tsb !== null ? getFormStatus(tsb) : null;
  // FTP of the Intervals.icu profile: no fallback value, the chart shows `--`
  // when the profile has no FTP.
  const ftp = athlete?.ftp ?? null;
  const vo2max = latest?.vo2max ?? athlete?.vo2max ?? null;

  const showBody = useMemo(() => hasBodyTrends(wellness), [wellness]);

  const sections: { id: SectionId; label: string; icon: React.ElementType; color: string }[] = [
    { id: 'fitness', label: t('Fitness & Form'), icon: TrendingUp, color: '#38BDF8' },
    { id: 'power', label: t('Power Curve'), icon: Zap, color: '#FC5200' },
    { id: 'hrv', label: t('HRV Recovery'), icon: Heart, color: '#00E5A3' },
    { id: 'resting_hr', label: t('Resting HR'), icon: Activity, color: '#00B4D8' },
    { id: 'sleep', label: t('Sleep & Debt'), icon: Moon, color: '#818CF8' },
    { id: 'vo2max', label: t('VO2 Max'), icon: Award, color: '#A855F7' },
    ...(showBody
      ? [{ id: 'body' as const, label: t('Activity & Body'), icon: Footprints, color: '#00E5A3' }]
      : []),
    { id: 'log', label: t('Wellness log'), icon: ListOrdered, color: '#94A3B8' },
    { id: 'records', label: t('Records'), icon: Trophy, color: '#F59E0B' },
    { id: 'stretches', label: t('Saved stretches'), icon: Bookmark, color: '#FC5200' },
  ];

  // A remembered filter may name a block that is not there any more (no body data).
  const available = sections.map((s) => s.id);
  const activeFilter = filter ? filter.filter((id) => available.includes(id)) : null;
  const isAll = !activeFilter || activeFilter.length === 0;
  const shows = (id: SectionId) => isAll || activeFilter!.includes(id);

  // Ticking a box adds or removes a block; "Only" keeps just that one.
  const toggle = (id: SectionId) => {
    setFilter(() => {
      const current = isAll ? available : activeFilter!;
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      return next.length === 0 || next.length === available.length ? null : next;
    });
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const shown = sections.filter((s) => shows(s.id));
  const filterLabel = isAll
    ? t('All charts')
    : shown.length === 1
    ? shown[0].label
    : t('{n} of {total} shown', { n: shown.length, total: sections.length });
  const FilterIcon = !isAll && shown.length === 1 ? shown[0].icon : Layers;
  const filterColor = !isAll && shown.length === 1 ? shown[0].color : '#00E5A3';

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Filter: every block is on the page; the menu narrows it down. */}
      <div className="sticky top-16 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2.5 bg-[#090a0e]/90 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center justify-between gap-3">
          <div ref={menuRef} className="relative min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="true"
              aria-expanded={menuOpen}
              className="flex items-center gap-2 max-w-full pl-3 pr-2.5 py-1.5 rounded-full border border-white/10 bg-[#11131b] hover:border-white/25 text-xs font-bold text-white transition-colors"
            >
              <FilterIcon className="w-3.5 h-3.5 shrink-0" style={{ color: filterColor }} />
              <span className="truncate">{filterLabel}</span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {!isAll && (
              <button
                type="button"
                onClick={() => setFilter(null)}
                className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2 py-1 text-[11px] font-bold text-slate-400 hover:text-white whitespace-nowrap"
              >
                {t('Show all')}
              </button>
            )}

            {menuOpen && (
              <div className="absolute left-0 top-full mt-2 w-[min(20rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#11131b] shadow-2xl shadow-black/60 p-1.5 animate-fadeIn">
                <button
                  type="button"
                  onClick={() => setFilter(null)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-bold hover:bg-white/[0.05]"
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border ${
                      isAll ? 'bg-[#00E5A3] border-[#00E5A3]' : 'border-white/25'
                    }`}
                  >
                    {isAll && <Check className="w-3 h-3 text-black" strokeWidth={3} />}
                  </span>
                  <Layers className="w-3.5 h-3.5 text-white" />
                  <span className="text-white">{t('All charts')}</span>
                </button>
                <div className="my-1 border-t border-white/10" />
                {sections.map((section) => {
                  const Icon = section.icon;
                  const on = shows(section.id);
                  return (
                    <div key={section.id} className="flex items-center rounded-xl hover:bg-white/[0.05] group">
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={on}
                        onClick={() => toggle(section.id)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 text-left text-xs font-semibold"
                      >
                        <span
                          className={`w-4 h-4 shrink-0 rounded flex items-center justify-center border ${
                            on ? 'border-transparent' : 'border-white/25'
                          }`}
                          style={on ? { backgroundColor: section.color } : undefined}
                        >
                          {on && <Check className="w-3 h-3 text-black" strokeWidth={3} />}
                        </span>
                        <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: section.color }} />
                        <span className={`truncate ${on ? 'text-white' : 'text-slate-400'}`}>{section.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFilter([section.id]);
                          setMenuOpen(false);
                        }}
                        className="shrink-0 px-2.5 py-2 text-[11px] font-bold text-slate-500 hover:text-[#00E5A3]"
                      >
                        {t('Only')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <p className="hidden sm:block text-[11px] text-slate-500 text-right">
            {isMobile()
              ? t('Double-tap and drag on any chart to zoom a segment')
              : t('Click & drag on any chart to zoom a segment')}
          </p>
        </div>
      </div>

      {shows('fitness') && (
        <section className="space-y-8">
          <FitnessChart data={wellness} />

          <StatStrip
            items={[
              {
                label: t('Fitness (CTL)'),
                value: ctl !== null ? Math.round(ctl) : '--',
                sub: t('42-day rolling base'),
                icon: <TrendingUp className="w-4 h-4" />,
                valueColor: '#38BDF8',
                color: '#38BDF8',
              },
              {
                label: t('Fatigue (ATL)'),
                value: atl !== null ? Math.round(atl) : '--',
                sub: t('7-day acute stress'),
                icon: <Flame className="w-4 h-4" />,
                valueColor: '#A855F7',
                color: '#A855F7',
              },
              {
                label: t('Form (TSB)'),
                value: tsb === null ? '--' : tsb > 0 ? `+${tsb.toFixed(1)}` : tsb.toFixed(1),
                sub: formStatus?.label ?? t('No data'),
                icon: <Zap className="w-4 h-4" />,
                valueColor: formStatus?.color ?? '#94A3B8',
                color: formStatus?.color ?? '#94A3B8',
              },
              {
                label: t('eFTP'),
                value: athlete?.ftp ?? '--',
                unit: athlete?.ftp ? 'W' : undefined,
                sub: t('Profile threshold'),
                icon: <Activity className="w-4 h-4" />,
                valueColor: '#FC5200',
                color: '#FC5200',
              },
            ]}
          />

          <Guide title={t('Form Zones Reference (TSB = CTL − ATL)')} color="#00B4D8" bordered>
          <p className="text-xs text-slate-400 mb-5 leading-relaxed max-w-3xl">
            {t('Form measures the balance between chronic fitness and acute fatigue. It guides training volume and peaking for races:')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
            <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
              <span className="inline-block text-[10px] font-black text-[#00E5A3] uppercase tracking-wider mb-1">
                {t('+5 to +25 TSB')}
              </span>
              <strong className="text-white block font-bold">{t('Fresh & Race Ready')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Supercompensation peak. Ideal for target events and races.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
              <span className="inline-block text-[10px] font-black text-[#38BDF8] uppercase tracking-wider mb-1">
                {t('-10 to -30 TSB')}
              </span>
              <strong className="text-white block font-bold">{t('Optimal Training')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Productive training stimulus building durable fitness base.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#F59E0B]/70">
              <span className="inline-block text-[10px] font-black text-[#F59E0B] uppercase tracking-wider mb-1">
                {t('-30 to -40 TSB')}
              </span>
              <strong className="text-white block font-bold">{t('High Fatigue')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Heavy stress on capacity. Plan recovery days and nutrition.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#EF4444]/70">
              <span className="inline-block text-[10px] font-black text-[#EF4444] uppercase tracking-wider mb-1">
                {t('< -40 TSB')}
              </span>
              <strong className="text-white block font-bold">{t('Overreaching Risk')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Danger of illness or burnout. Rest days strongly advised.')}
              </span>
            </div>
          </div>
          </Guide>
        </section>
      )}

      {shows('power') && (
        <section className="space-y-8">
          <PowerCurveChart
            data={powerCurve}
            ftp={ftp}
            isLoading={isPowerCurveLoading}
            onSelectActivity={onSelectActivity}
          />
          <EftpTrendChart wellness={wellness} />
          <Guide title={t('Power Profiling & Energy Systems Guide')} color="#FC5200">
          <p className="text-xs text-slate-400 mb-5 leading-relaxed max-w-3xl">
            {t('Your Mean Maximal Power (MMP) curve reveals physiological strengths and opportunities across metabolic systems:')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
            <div className="pl-3.5 border-l-2 border-[#FC5200]/70">
              <strong className="text-[#FC5200] block font-bold">{t('5s - 15s Neuromuscular')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Phosphocreatine system for maximum sprinting, attacks, and town-sign sprints.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
              <strong className="text-[#38BDF8] block font-bold">{t('30s - 2m Anaerobic Capacity')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Glycolytic capacity for punching up short steep bergs and closing race gaps.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#A855F7]/70">
              <strong className="text-[#A855F7] block font-bold">{t('3m - 8m Maximal Aerobic (VO2)')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Cardiac stroke volume and oxygen uptake limit. Prime benchmark of pure aerobic engine.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
              <strong className="text-[#00E5A3] block font-bold">{t('20m - 60m Functional Threshold')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Maximal lactate steady state (MLSS). The critical benchmark for TT and long climbs.')}
              </span>
            </div>
          </div>
          </Guide>
        </section>
      )}

      {shows('hrv') && (
        <section className="space-y-8">
          <HrvChart data={wellness} />
          <Guide title={t('Interpreting Heart Rate Variability (rMSSD)')} color="#00E5A3">
          <p className="text-xs text-slate-400 mb-5 leading-relaxed max-w-3xl">
            {t('HRV measures time micro-variations between heartbeats. Higher variability reflects healthy parasympathetic (rest & digest) dominance, while lower values reflect sympathetic (fight or flight) stress:')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
            <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
              <strong className="text-[#00E5A3] block font-bold">{t('Balanced Inside Baseline')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Nervous system is responsive and recovered. Full capacity for hard intervals or heavy volume.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#F59E0B]/70">
              <strong className="text-[#F59E0B] block font-bold">{t('Suppressed Below Baseline')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Accumulated fatigue, poor sleep, travel, or immune defense. Scale back intensity to Zone 1/2.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
              <strong className="text-[#38BDF8] block font-bold">{t('Atypically Elevated')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Hyper-recovery response often following extreme strain or taper. Pair with subjective feel.')}
              </span>
            </div>
          </div>
          </Guide>
        </section>
      )}

      {shows('resting_hr') && (
        <section className="space-y-8">
          <RestingHrChart data={wellness} defaultRHR={athlete?.restingHR ?? null} />
          <Guide title={t('Resting Pulse as a Biomarker')} color="#00B4D8">
          <p className="text-xs text-slate-400 leading-relaxed pl-3.5 border-l-2 border-[#00B4D8]/60 max-w-3xl">
            {t('Your resting heart rate reflects cardiac chamber volume and stroke efficiency. A steady or downward trend confirms positive cardiovascular adaptations from training volume, whereas an acute spike of +4 bpm or more is the earliest indicator of systemic fatigue or impending illness.')}
          </p>
          </Guide>
        </section>
      )}

      {shows('sleep') && (
        <section className="space-y-8">
          <SleepChart data={wellness} />
          <Guide title={t('Sleep Debt & Athletic Restoration')} color="#818CF8">
          <p className="text-xs text-slate-400 mb-5 leading-relaxed max-w-3xl">
            {t('During deep slow-wave sleep, human growth hormone (HGH) releases to rebuild muscle fibers and clear neural metabolic waste:')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
            <div className="pl-3.5 border-l-2 border-[#818CF8]/70">
              <strong className="text-white block font-bold">7h 30m - 9h 00m</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Target duration for endurance athletes maintaining high training loads.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
              <strong className="text-white block font-bold">{t('Consistent Bedtimes')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Regular circadian rhythm improves sleep efficiency by up to 18%.')}
              </span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
              <strong className="text-white block font-bold">{t('Sleep Debt Elimination')}</strong>
              <span className="text-slate-400 text-[11px] block mt-1">
                {t('Keep weekly deficit under 60 minutes to maintain peak cognitive and physical reaction time.')}
              </span>
            </div>
          </div>
          </Guide>
        </section>
      )}

      {shows('vo2max') && (
        <section className="space-y-8">
          <Vo2MaxChart data={wellness} currentVo2Max={vo2max} />
          <Guide title={t('Aerobic Capacity Classification (ml/kg/min)')} color="#A855F7">
          <p className="text-xs text-slate-400 mb-5 leading-relaxed max-w-3xl">
            {t('VO2 Max measures the maximum milliliters of oxygen your body can utilize per kilogram of body weight per minute:')}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-xs">
            <div className="pl-3.5 border-l-2 border-[#A855F7]/70">
              <span className="text-[#A855F7] font-black block">{t('56+ ml/kg/min')}</span>
              <strong className="text-white block font-bold mt-1">{t('Superior')}</strong>
              <span className="text-slate-400 text-[10px] block mt-0.5">{t('Top 5% competitive tier')}</span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
              <span className="text-[#00E5A3] font-black block">{t('50 - 55 ml/kg/min')}</span>
              <strong className="text-white block font-bold mt-1">{t('Excellent')}</strong>
              <span className="text-slate-400 text-[10px] block mt-0.5">{t('High amateur endurance')}</span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
              <span className="text-[#38BDF8] font-black block">{t('44 - 49 ml/kg/min')}</span>
              <strong className="text-white block font-bold mt-1">{t('Good')}</strong>
              <span className="text-slate-400 text-[10px] block mt-0.5">{t('Above average athlete')}</span>
            </div>

            <div className="pl-3.5 border-l-2 border-[#F59E0B]/70">
              <span className="text-[#F59E0B] font-black block">{t('< 44 ml/kg/min')}</span>
              <strong className="text-white block font-bold mt-1">{t('Fair')}</strong>
              <span className="text-slate-400 text-[10px] block mt-0.5">{t('Baseline aerobic fitness')}</span>
            </div>
          </div>
          </Guide>
        </section>
      )}

      {showBody && shows('body') && (
        <section className="space-y-8">
          <BodyTrends wellness={wellness} />
        </section>
      )}

      {shows('log') && (
        <div className="py-5 border-t border-white/10">
          <button
            type="button"
            onClick={() => setIsWellnessHistoryOpen((prev) => !prev)}
            className="w-full flex items-center justify-between text-left group transition-colors"
            aria-expanded={isWellnessHistoryOpen}
          >
            <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
              {t('Daily Wellness & Biometrics Log History (')}{sortedWellness.length} {t('records)')}
            </h4>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#00E5A3] transition-colors">
              <span className="hidden sm:inline">{isWellnessHistoryOpen ? t('Collapse') : t('Expand')}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isWellnessHistoryOpen ? 'rotate-180 text-[#00E5A3]' : 'text-slate-400'
                }`}
              />
            </div>
          </button>

          {isWellnessHistoryOpen && (
            <div className="mt-4 pt-3 border-t border-white/10 overflow-x-auto animate-fadeIn">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 uppercase text-[10px] font-bold border-b border-white/10">
                  <tr>
                    <th className="py-2.5 px-3">{t('Date')}</th>
                    <th className="py-2.5 px-3">{t('Fitness (CTL)')}</th>
                    <th className="py-2.5 px-3">{t('Fatigue (ATL)')}</th>
                    <th className="py-2.5 px-3">{t('Form (TSB)')}</th>
                    <th className="py-2.5 px-3">{t('HRV')}</th>
                    <th className="py-2.5 px-3">{t('Sleep')}</th>
                    <th className="py-2.5 px-3">{t('Sleep Score')}</th>
                    <th className="py-2.5 px-3">{t('Rest HR')}</th>
                    <th className="py-2.5 px-3">{t('VO2 Max')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {sortedWellness.slice(0, 15).map((w) => {
                    const itemTsb = w.tsb ?? (w.ctl && w.atl ? w.ctl - w.atl : 0);
                    const st = getFormStatus(itemTsb);
                    return (
                      <tr key={w.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-2.5 px-3 font-bold text-white">{formatDateShort(w.id)}</td>
                        <td className="py-2.5 px-3 text-[#38BDF8] font-bold tabular-nums">
                          {w.ctl !== undefined && w.ctl !== null ? Math.round(Number(w.ctl)) : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-[#A855F7] font-bold tabular-nums">
                          {w.atl !== undefined && w.atl !== null ? Math.round(Number(w.atl)) : '--'}
                        </td>
                        <td className="py-2.5 px-3 font-bold tabular-nums" style={{ color: st.color }}>
                          {itemTsb > 0 ? `+${Math.round(itemTsb)}` : Math.round(itemTsb)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 tabular-nums">{w.hrv ? `${w.hrv} ms` : '--'}</td>
                        <td className="py-2.5 px-3 text-slate-300 tabular-nums">
                          {w.sleepSecs ? formatDuration(w.sleepSecs) : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 tabular-nums">
                          {w.sleepScore ? `${w.sleepScore}%` : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 tabular-nums">
                          {w.restingHR ? `${w.restingHR} bpm` : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-[#A855F7] font-bold tabular-nums">
                          {w.vo2max ? `${w.vo2max}` : '--'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {shows('records') && <RecordsPanel onSelectActivity={onSelectActivity} />}

      {shows('stretches') && <SavedSectionsPanel onSelectActivity={onSelectActivity} />}
    </div>
  );
};
