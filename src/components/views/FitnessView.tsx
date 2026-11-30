import {
  Activity,
  Award,
  ChevronDown,
  Flame,
  Footprints,
  Heart,
  Info,
  Layers,
  Moon,
  TrendingUp,
  Zap,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatDateShort, formatDuration, getFormStatus } from '../../utils/formatters';
import { FitnessChart } from '../FitnessChart';
import { SavedSectionsPanel } from '../SavedSections';
import { MetricCard } from '../MetricCard';
import { HrvChart } from '../charts/HrvChart';
import { BodyTrends, EftpTrendChart, hasBodyTrends } from '../charts/HealthTrends';
import { PowerCurveChart } from '../charts/PowerCurveChart';
import { RestingHrChart } from '../charts/RestingHrChart';
import { SleepChart } from '../charts/SleepChart';
import { Vo2MaxChart } from '../charts/Vo2MaxChart';
import { isAndroid, isMobile } from '../../utils/platform';

import { t } from '../../i18n';
export type AnalyticsTab =
  | 'all'
  | 'fitness'
  | 'power'
  | 'hrv'
  | 'resting_hr'
  | 'sleep'
  | 'vo2max'
  | 'body';

interface FitnessViewProps {
  initialTab?: AnalyticsTab;
}

export const FitnessView: React.FC<FitnessViewProps> = ({ initialTab = 'fitness' }) => {
  const { wellness, athlete, powerCurve, isPowerCurveLoading } = useApp();
  const [activeTab, setActiveTab] = useState<AnalyticsTab>(initialTab);
  const [isWellnessHistoryOpen, setIsWellnessHistoryOpen] = useState(false);
  const [isFormZonesOpen, setIsFormZonesOpen] = useState(false);
  const [isPowerGuideOpen, setIsPowerGuideOpen] = useState(false);
  const [isHrvGuideOpen, setIsHrvGuideOpen] = useState(false);
  const [isRestingHrGuideOpen, setIsRestingHrGuideOpen] = useState(false);
  const [isSleepGuideOpen, setIsSleepGuideOpen] = useState(false);
  const [isVo2MaxGuideOpen, setIsVo2MaxGuideOpen] = useState(false);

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

  const tabOptions = [
    { id: 'fitness' as const, label: t('Fitness & Form'), icon: TrendingUp, color: '#38BDF8' },
    { id: 'power' as const, label: t('Power Curve'), icon: Zap, color: '#FC5200' },
    { id: 'hrv' as const, label: t('HRV Recovery'), icon: Heart, color: '#00E5A3' },
    { id: 'resting_hr' as const, label: t('Resting HR'), icon: Activity, color: '#00B4D8' },
    { id: 'sleep' as const, label: t('Sleep & Debt'), icon: Moon, color: '#818CF8' },
    { id: 'vo2max' as const, label: t('VO2 Max'), icon: Award, color: '#A855F7' },
    ...(showBody
      ? [{ id: 'body' as const, label: t('Activity & Body'), icon: Footprints, color: '#00E5A3' }]
      : []),
    { id: 'all' as const, label: t('All Graphs'), icon: Layers, color: '#FFFFFF' },
  ];

  const isAndroidApp = isAndroid();

  if (isAndroidApp) {
    return (
      <div className="space-y-4 animate-fadeIn">
        <p className="text-[11px] text-slate-500">{t('Double-tap and drag on any chart to zoom a segment')}</p>
        <FitnessChart data={wellness} />
        <PowerCurveChart data={powerCurve} ftp={ftp} isLoading={isPowerCurveLoading} />
        <Vo2MaxChart data={wellness} currentVo2Max={vo2max} />
        <HrvChart data={wellness} />
        <RestingHrChart data={wellness} defaultRHR={athlete?.restingHR ?? null} />
        <SleepChart data={wellness} />
        <EftpTrendChart wellness={wellness} />
        <BodyTrends wellness={wellness} />
        <SavedSectionsPanel />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      <p className="-mb-6 text-[11px] text-slate-500 text-right">
        {isMobile()
          ? t('Double-tap and drag on any chart to zoom a segment')
          : t('Click & drag on any chart to zoom a segment')}
      </p>
      {/* Category Navigation Tabs (Pill strip matching editorial style) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-4 scrollbar-none border-b border-white/10">
        {tabOptions.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-[#00E5A3]/15 text-[#00E5A3]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Icon
                className="w-3.5 h-3.5"
                style={{ color: isActive ? tab.color : '#94A3B8' }}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* RENDER VIEW: ALL GRAPHS */}
      {activeTab === 'all' && (
        <div className="space-y-8">
          <FitnessChart data={wellness} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <PowerCurveChart data={powerCurve} ftp={ftp} isLoading={isPowerCurveLoading} />
            <Vo2MaxChart data={wellness} currentVo2Max={vo2max} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <HrvChart data={wellness} />
            <RestingHrChart data={wellness} defaultRHR={athlete?.restingHR ?? null} />
          </div>

          <SleepChart data={wellness} />
          <EftpTrendChart wellness={wellness} />
          <BodyTrends wellness={wellness} />
        </div>
      )}

      {/* RENDER VIEW: ACTIVITY & BODY */}
      {activeTab === 'body' && showBody && (
        <div className="space-y-8">
          <BodyTrends wellness={wellness} />
        </div>
      )}

      {/* RENDER VIEW: FITNESS & FORM */}
      {activeTab === 'fitness' && (
        <div className="space-y-8">
          <FitnessChart data={wellness} />

          {/* Fitness Modeling Metrics (Card-Free Left-Accent Strip) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
            <MetricCard
              label={t('Fitness (CTL)')}
              value={ctl !== null ? Math.round(ctl) : '--'}
              subValue={t('42-day rolling base')}
              icon={<TrendingUp className="w-4 h-4" />}
              accentColor="#38BDF8"
            />

            <MetricCard
              label={t('Fatigue (ATL)')}
              value={atl !== null ? Math.round(atl) : '--'}
              subValue={t('7-day acute stress')}
              icon={<Flame className="w-4 h-4" />}
              accentColor="#A855F7"
            />

            <MetricCard
              label={t('Form (TSB)')}
              value={tsb === null ? '--' : tsb > 0 ? `+${tsb.toFixed(1)}` : tsb.toFixed(1)}
              subValue={formStatus?.label ?? t('No data')}
              icon={<Zap className="w-4 h-4" />}
              accentColor={formStatus?.color ?? '#94A3B8'}
            />

            <MetricCard
              label={t('eFTP')}
              value={athlete?.ftp ? `${athlete.ftp} W` : '--'}
              subValue={t('Profile threshold')}
              icon={<Activity className="w-4 h-4" />}
              accentColor="#FC5200"
            />
          </div>

          {/* Form Zones Guide (Card-Free Collapsible Band) */}
          <div className="py-4 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsFormZonesOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isFormZonesOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#00B4D8]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Form Zones Reference (TSB = CTL − ATL)')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#00B4D8] transition-colors">
                <span className="hidden sm:inline">{isFormZonesOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isFormZonesOpen ? 'rotate-180 text-[#00B4D8]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isFormZonesOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* RENDER VIEW: POWER CURVE */}
      {activeTab === 'power' && (
        <div className="space-y-8">
          <PowerCurveChart data={powerCurve} ftp={ftp} isLoading={isPowerCurveLoading} />
          <EftpTrendChart wellness={wellness} />

          <div className="py-4">
            <button
              type="button"
              onClick={() => setIsPowerGuideOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isPowerGuideOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#FC5200]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Power Profiling & Energy Systems Guide')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#FC5200] transition-colors">
                <span className="hidden sm:inline">{isPowerGuideOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isPowerGuideOpen ? 'rotate-180 text-[#FC5200]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isPowerGuideOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* RENDER VIEW: HRV */}
      {activeTab === 'hrv' && (
        <div className="space-y-8">
          <HrvChart data={wellness} />

          <div className="py-4">
            <button
              type="button"
              onClick={() => setIsHrvGuideOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isHrvGuideOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#00E5A3]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Interpreting Heart Rate Variability (rMSSD)')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#00E5A3] transition-colors">
                <span className="hidden sm:inline">{isHrvGuideOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isHrvGuideOpen ? 'rotate-180 text-[#00E5A3]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isHrvGuideOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* RENDER VIEW: RESTING HR */}
      {activeTab === 'resting_hr' && (
        <div className="space-y-8">
          <RestingHrChart data={wellness} defaultRHR={athlete?.restingHR ?? null} />

          <div className="py-4">
            <button
              type="button"
              onClick={() => setIsRestingHrGuideOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isRestingHrGuideOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#00B4D8]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Resting Pulse as a Biomarker')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#00B4D8] transition-colors">
                <span className="hidden sm:inline">{isRestingHrGuideOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isRestingHrGuideOpen ? 'rotate-180 text-[#00B4D8]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isRestingHrGuideOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
                <p className="text-xs text-slate-400 leading-relaxed pl-3.5 border-l-2 border-[#00B4D8]/60 max-w-3xl">
                  {t('Your resting heart rate reflects cardiac chamber volume and stroke efficiency. A steady or downward trend confirms positive cardiovascular adaptations from training volume, whereas an acute spike of +4 bpm or more is the earliest indicator of systemic fatigue or impending illness.')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RENDER VIEW: SLEEP */}
      {activeTab === 'sleep' && (
        <div className="space-y-8">
          <SleepChart data={wellness} />

          <div className="py-4">
            <button
              type="button"
              onClick={() => setIsSleepGuideOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isSleepGuideOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#818CF8]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Sleep Debt & Athletic Restoration')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#818CF8] transition-colors">
                <span className="hidden sm:inline">{isSleepGuideOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isSleepGuideOpen ? 'rotate-180 text-[#818CF8]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isSleepGuideOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* RENDER VIEW: VO2 MAX */}
      {activeTab === 'vo2max' && (
        <div className="space-y-8">
          <Vo2MaxChart data={wellness} currentVo2Max={vo2max} />

          <div className="py-4">
            <button
              type="button"
              onClick={() => setIsVo2MaxGuideOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-left group transition-colors"
              aria-expanded={isVo2MaxGuideOpen}
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#A855F7]" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 group-hover:text-white transition-colors">
                  {t('Aerobic Capacity Classification (ml/kg/min)')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 group-hover:text-[#A855F7] transition-colors">
                <span className="hidden sm:inline">{isVo2MaxGuideOpen ? t('Collapse') : t('Expand')}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isVo2MaxGuideOpen ? 'rotate-180 text-[#A855F7]' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {isVo2MaxGuideOpen && (
              <div className="mt-4 pt-4 border-t border-white/10 animate-fadeIn">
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wellness History Table (Card-Free Band) */}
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

      <SavedSectionsPanel />
    </div>
  );
};
