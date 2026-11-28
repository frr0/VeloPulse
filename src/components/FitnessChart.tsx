import React, { useMemo, useState } from 'react';
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Wellness } from '../types/intervals';
import { formatDateShort, getFormStatus } from '../utils/formatters';
import { isAndroid } from '../utils/platform';

import { t } from '../i18n';
interface FitnessChartProps {
  data: Wellness[];
}

type RangeOption = '14' | '30' | '90' | '180' | 'ALL';

export const FitnessChart: React.FC<FitnessChartProps> = ({ data }) => {
  const [range, setRange] = useState<RangeOption>('180');
  const [showCtl, setShowCtl] = useState(true);
  const [showAtl, setShowAtl] = useState(true);
  const [showTsb, setShowTsb] = useState(true);

  const chartData = useMemo(() => {
    if (!data || data.length === 0) return [];

    const sorted = [...data].sort(
      (a, b) => new Date(a.id).getTime() - new Date(b.id).getTime()
    );

    if (range === 'ALL') return sorted;
    const limit = parseInt(range, 10);
    return sorted.slice(-limit);
  }, [data, range]);

  const latest = chartData[chartData.length - 1];
  const latestTsb =
    typeof latest?.tsb === 'number'
      ? latest.tsb
      : typeof latest?.ctl === 'number' && typeof latest?.atl === 'number'
      ? latest.ctl - latest.atl
      : null;
  const formStatus = latestTsb !== null ? getFormStatus(latestTsb) : null;
  const isAndroidApp = isAndroid();

  return (
    <div className={`border-y border-white/10 ${isAndroidApp ? 'py-4' : 'py-6'}`}>
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] text-[#00E5A3] uppercase">
              {t('Fitness & Form')}
            </span>
            {formStatus ? (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ backgroundColor: formStatus.badgeBg, color: formStatus.color }}
              >
                {formStatus.label}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-slate-400">
                {t('No data')}
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1">
            {t('Chronic Training Load (CTL) vs Acute Fatigue (ATL)')}
          </h3>
        </div>

        {/* Range Selector (hidden on Android header, placed below) */}
        {!isAndroidApp && (
          <div className="flex items-center gap-1 self-start sm:self-auto font-mono">
            {(['14', '30', '90', '180', 'ALL'] as RangeOption[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1 text-xs font-bold rounded-full transition-all ${
                  range === r
                    ? 'bg-[#00E5A3]/15 text-[#00E5A3]'
                    : 'text-[#989dab] hover:text-white'
                }`}
              >
                {r === 'ALL' ? 'ALL' : `${r}D`}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Legend & Toggle Controls (hidden on Android header, placed below) */}
      {!isAndroidApp && (
        <div className="flex items-center gap-4 sm:gap-6 text-xs mb-3 flex-wrap">
          <button
            onClick={() => setShowCtl(!showCtl)}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border transition-all ${
              showCtl
                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-white'
                : 'border-transparent text-slate-500 opacity-60'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]" />
            <span className="font-semibold">{t('Fitness (CTL)')}</span>
            {latest?.ctl !== undefined && (
              <span className="text-slate-400 font-bold ml-1">{Math.round(latest.ctl)}</span>
            )}
          </button>

          <button
            onClick={() => setShowAtl(!showAtl)}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border transition-all ${
              showAtl
                ? 'border-[#A855F7]/40 bg-[#A855F7]/10 text-white'
                : 'border-transparent text-slate-500 opacity-60'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#A855F7]" />
            <span className="font-semibold">{t('Fatigue (ATL)')}</span>
            {latest?.atl !== undefined && (
              <span className="text-slate-400 font-bold ml-1">{Math.round(latest.atl)}</span>
            )}
          </button>

          <button
            onClick={() => setShowTsb(!showTsb)}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border transition-all ${
              showTsb
                ? 'border-[#00E5A3]/40 bg-[#00E5A3]/10 text-white'
                : 'border-transparent text-slate-500 opacity-60'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#00E5A3]" />
            <span className="font-semibold">{t('Form (TSB)')}</span>
            {latestTsb !== null && formStatus && (
              <span className="font-bold ml-1" style={{ color: formStatus.color }}>
                {latestTsb > 0 ? `+${Math.round(latestTsb)}` : Math.round(latestTsb)}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Chart Canvas */}
      <div className={`w-full ${isAndroidApp ? 'h-[250px]' : 'h-[280px]'}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            {/* Zero Form baseline */}
            <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.25)" strokeDasharray="3 3" />

            {/* Optimal training zone shading (-30 to -10) */}
            <ReferenceArea
              y1={-30}
              y2={-10}
              fill="rgba(56, 189, 248, 0.05)"
              strokeOpacity={0}
            />

            <XAxis
              dataKey="id"
              tickFormatter={(v) => formatDateShort(v)}
              stroke="#64748B"
              fontSize={10}
              tickLine={false}
              axisLine={{ stroke: '#383941' }}
            />
            <YAxis
              stroke="#64748B"
              tick={{ fill: '#94A3B8', fontSize: 10 }}
              width={32}
              tickLine={false}
              axisLine={{ stroke: '#383941' }}
            />

            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const d = payload[0].payload as Wellness;
                  const itemTsb = d.tsb ?? (d.ctl && d.atl ? d.ctl - d.atl : 0);
                  const st = getFormStatus(itemTsb);
                  return (
                    <div className="bg-[#2F3037] border border-[#383941] p-3 rounded-xl shadow-2xl text-xs">
                      <div className="font-bold text-white border-b border-white/10 pb-1.5 mb-1.5">
                        {d.id}
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between gap-4 text-[#38BDF8]">
                          <span>{t('Fitness (CTL):')}</span>
                          <strong className="text-white">
                            {d.ctl !== undefined && d.ctl !== null ? Math.round(d.ctl) : '--'}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-4 text-[#A855F7]">
                          <span>{t('Fatigue (ATL):')}</span>
                          <strong className="text-white">
                            {d.atl !== undefined && d.atl !== null ? Math.round(d.atl) : '--'}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-4 text-[#00E5A3]">
                          <span>{t('Form (TSB):')}</span>
                          <strong style={{ color: st.color }}>
                            {itemTsb > 0 ? `+${itemTsb}` : itemTsb}
                          </strong>
                        </div>
                        {d.hrv ? (
                          <div className="flex justify-between gap-4 text-slate-400">
                            <span>{t('HRV:')}</span>
                            <strong className="text-white">{d.hrv} {t('ms')}</strong>
                          </div>
                        ) : null}
                      </div>
                      <div className="mt-2 pt-1 border-t border-white/10 text-[10px]" style={{ color: st.color }}>
                        {st.label} — {st.description}
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />

            {showCtl && (
              <Line
                type="monotone"
                dataKey="ctl"
                stroke="#38BDF8"
                strokeWidth={2.5}
                dot={false}
                name="Fitness (CTL)"
              />
            )}

            {showAtl && (
              <Line
                type="monotone"
                dataKey="atl"
                stroke="#A855F7"
                strokeWidth={2}
                dot={false}
                name="Fatigue (ATL)"
              />
            )}

            {showTsb && (
              <Line
                type="monotone"
                dataKey="tsb"
                stroke="#00E5A3"
                strokeWidth={2}
                dot={false}
                name="Form (TSB)"
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Form Interpretation Guide Footer & Android Controls Below Chart */}
      {isAndroidApp ? (
        <div className="mt-3 pt-3 border-t border-white/5 space-y-3">
          {/* Android Controls Row: Range Selector & Line Toggles */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('Range:')}
              </span>
              <div className="flex items-center bg-[#2F3037] p-0.5 rounded-xl border border-[#383941]">
                {(['14', '30', '90', '180', 'ALL'] as RangeOption[]).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                      range === r
                        ? 'bg-[#3E4049] text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {r === 'ALL' ? 'ALL' : `${r}D`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1 text-[11px]">
              <button
                onClick={() => setShowCtl(!showCtl)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl border transition-all ${
                  showCtl
                    ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-white'
                    : 'border-transparent text-slate-500 opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                <span className="font-bold">{t('CTL')}</span>
                {latest?.ctl !== undefined && (
                  <span className="text-slate-300 ml-0.5">{Math.round(latest.ctl)}</span>
                )}
              </button>

              <button
                onClick={() => setShowAtl(!showAtl)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl border transition-all ${
                  showAtl
                    ? 'border-[#A855F7]/40 bg-[#A855F7]/10 text-white'
                    : 'border-transparent text-slate-500 opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#A855F7]" />
                <span className="font-bold">{t('ATL')}</span>
                {latest?.atl !== undefined && (
                  <span className="text-slate-300 ml-0.5">{Math.round(latest.atl)}</span>
                )}
              </button>

              <button
                onClick={() => setShowTsb(!showTsb)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl border transition-all ${
                  showTsb
                    ? 'border-[#00E5A3]/40 bg-[#00E5A3]/10 text-white'
                    : 'border-transparent text-slate-500 opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#00E5A3]" />
                <span className="font-bold">{t('TSB')}</span>
                {latestTsb !== null && formStatus && (
                  <span className="ml-0.5" style={{ color: formStatus.color }}>
                    {latestTsb > 0 ? `+${Math.round(latestTsb)}` : Math.round(latestTsb)}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Android Compact Value Cards Below Chart */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="pl-3 border-l-2 border-[#38BDF8]/60">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                {t('Fitness (CTL)')}
              </span>
              <span className="text-lg font-black text-[#38BDF8] block">
                {typeof latest?.ctl === 'number' ? Math.round(latest.ctl) : '--'}
              </span>
              <span className="text-[9px] text-slate-400">{t('42d Rolling')}</span>
            </div>

            <div className="pl-3 border-l-2 border-[#A855F7]/60">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                {t('Fatigue (ATL)')}
              </span>
              <span className="text-lg font-black text-[#A855F7] block">
                {typeof latest?.atl === 'number' ? Math.round(latest.atl) : '--'}
              </span>
              <span className="text-[9px] text-slate-400">{t('7d Acute')}</span>
            </div>

            <div
              className="pl-3 border-l-2"
              style={{ borderColor: `${formStatus?.color ?? '#64748B'}30` }}
            >
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                {t('Form (TSB)')}
              </span>
              <span className="text-lg font-black block" style={{ color: formStatus?.color ?? '#94A3B8' }}>
                {latestTsb === null ? '--' : latestTsb > 0 ? `+${Math.round(latestTsb)}` : Math.round(latestTsb)}
              </span>
              <span className="text-[9px] capitalize" style={{ color: formStatus?.color ?? '#94A3B8' }}>
                {formStatus?.label ?? t('No data')}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: formStatus?.color ?? '#64748B' }} />
            <span>
              {formStatus ? (
                <>
                  {t('Current Zone:')} <strong className="text-white">{formStatus.label}</strong> (
                  {formStatus.description})
                </>
              ) : (
                t('No CTL/ATL/TSB data available')
              )}
            </span>
          </div>
          <span className="text-slate-500 text-[11px]">{t('Hover or tap on points for daily breakdown')}</span>
        </div>
      )}
    </div>
  );
};
