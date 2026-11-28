import { Heart } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Wellness } from '../../types/intervals';
import { formatDateShort } from '../../utils/formatters';
import { isAndroid } from '../../utils/platform';

import { t, getLang } from '../../i18n';
interface HrvChartProps {
  data: Wellness[];
}

type RangeOption = '14' | '30' | '90';

export const HrvChart: React.FC<HrvChartProps> = ({ data }) => {
  const [range, setRange] = useState<RangeOption>('30');

  // Process only real recorded HRV values with 7-day rolling average
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return [];

    const sorted = [...data]
      .filter((d) => typeof d.hrv === 'number' && Number.isFinite(d.hrv) && d.hrv > 0)
      .sort((a, b) => new Date(a.id).getTime() - new Date(b.id).getTime());

    const limit = parseInt(range, 10);
    const sliced = sorted.slice(-limit);

    return sliced.map((item, idx) => {
      const windowStart = Math.max(0, idx - 6);
      const windowItems = sliced.slice(windowStart, idx + 1);
      const avg7d =
        windowItems.reduce((acc, curr) => acc + (curr.hrv as number), 0) / windowItems.length;

      return {
        id: item.id,
        hrv: item.hrv as number,
        hrv7d: Math.round(avg7d * 10) / 10,
      };
    });
  }, [data, range]);

  // Baseline computation: mean +/- 0.5 std dev on real recorded values
  const { baselineLow, baselineHigh, todayHrv, avg7d, hrvStatus } = useMemo(() => {
    if (chartData.length === 0) {
      return {
        baselineLow: null as number | null,
        baselineHigh: null as number | null,
        todayHrv: null as number | null,
        avg7d: null as number | null,
        hrvStatus: null as { label: string; color: string; desc: string } | null,
      };
    }

    const allHrv = chartData.map((d) => d.hrv);
    const mean = allHrv.reduce((a, b) => a + b, 0) / allHrv.length;
    const variance =
      allHrv.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / allHrv.length;
    const stdDev = Math.sqrt(variance);
    const halfBand = Math.max(3, Math.round(stdDev * 0.75));
    const low = Math.max(1, Math.round(mean - halfBand));
    const high = Math.round(mean + halfBand);

    const latest = chartData[chartData.length - 1];
    const latestVal = latest.hrv;
    const latest7d = latest.hrv7d;

    let status = {
      label: t('Balanced'),
      color: '#00E5A3',
      desc: t('Autonomic nervous system is recovered and responsive'),
    };

    if (latestVal < low) {
      status = {
        label: t('Suppressed'),
        color: '#F59E0B',
        desc: t('Elevated sympathetic stress or training fatigue detected'),
      };
    } else if (latestVal > high) {
      status = {
        label: t('Elevated'),
        color: '#38BDF8',
        desc: t('High parasympathetic activity above personal baseline'),
      };
    }

    return {
      baselineLow: chartData.length >= 3 ? low : null,
      baselineHigh: chartData.length >= 3 ? high : null,
      todayHrv: latestVal,
      avg7d: latest7d,
      hrvStatus: status,
    };
  }, [chartData, getLang()]);

  const isAndroidApp = isAndroid();

  return (
    <div className={`${isAndroidApp ? 'py-4' : 'py-6'} border-y border-white/10`}>
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] text-[#00E5A3] uppercase">
              {t('Heart Rate Variability (rMSSD)')}
            </span>
            {hrvStatus ? (
              <span
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold"
                style={{
                  backgroundColor: `${hrvStatus.color}18`,
                  color: hrvStatus.color,
                }}
              >
                {hrvStatus.label}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-slate-400">
                {t('No data')}
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-black text-white mt-0.5 tracking-tight">
            {t('Autonomic Recovery & Parasympathetic Tone')}
          </h3>
        </div>

        {/* Range Selector (Desktop / Web only in header) */}
        {!isAndroidApp && (
          <div className="flex items-center gap-1.5">
            {(['14', '30', '90'] as RangeOption[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1 text-xs font-bold rounded-full transition-all ${
                  range === r
                    ? 'bg-[#00E5A3]/15 text-[#00E5A3]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {r}D
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hero Stats (Desktop / Web only in header) */}
      {!isAndroidApp && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 mb-6">
          <div className="pl-3.5 border-l-2 border-[#00E5A3]/70">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
              {t('Latest HRV')}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-2xl font-black text-white tabular-nums">
                {todayHrv !== null ? todayHrv : '--'}
              </span>
              {todayHrv !== null && <span className="text-xs text-slate-400 font-bold">{t('ms')}</span>}
            </div>
            <span
              className="text-[11px] font-semibold"
              style={{ color: hrvStatus?.color ?? '#94A3B8' }}
            >
              {hrvStatus ? hrvStatus.label : t('No data')}
            </span>
          </div>

          <div className="pl-3.5 border-l-2 border-[#38BDF8]/70">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
              {t('7-Day Rolling Avg')}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-2xl font-black text-[#00E5A3] tabular-nums">
                {avg7d !== null ? avg7d : '--'}
              </span>
              {avg7d !== null && <span className="text-xs text-slate-400 font-bold">{t('ms')}</span>}
            </div>
            <span className="text-[11px] text-slate-400 font-medium">{t('Smoothed trend')}</span>
          </div>

          <div className="pl-3.5 border-l-2 border-white/25">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
              {t('Normal Baseline')}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-2xl font-black text-white tabular-nums">
                {baselineLow !== null && baselineHigh !== null
                  ? `${baselineLow}–${baselineHigh}`
                  : '--'}
              </span>
              {baselineLow !== null && (
                <span className="text-xs text-slate-400 font-bold">{t('ms')}</span>
              )}
            </div>
            <span className="text-[11px] text-slate-400 font-medium">{t('Personal range')}</span>
          </div>

          <div className="pl-3.5 border-l-2 border-white/15">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
              {t('Readiness State')}
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-black text-white truncate">
                {hrvStatus ? hrvStatus.label : '--'}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 truncate block mt-0.5">
              {todayHrv === null || baselineLow === null
                ? t('Insufficient HRV data')
                : todayHrv >= baselineLow
                ? t('Within or above baseline')
                : t('Below personal baseline')}
            </span>
          </div>
        </div>
      )}

      {/* Legend (Desktop / Web only in header) */}
      {!isAndroidApp && chartData.length > 0 && (
        <div className="flex items-center gap-5 text-xs mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#00E5A3]/40 border border-[#00E5A3]" />
            <span className="text-slate-300">{t('Daily rMSSD (ms)')}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-1 rounded-full bg-[#00E5A3]" />
            <span className="text-slate-300">{t('7-Day Rolling Avg')}</span>
          </div>
          {baselineLow !== null && baselineHigh !== null && (
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded bg-[#00E5A3]/10 border border-[#00E5A3]/30" />
              <span className="text-slate-300">{t('Baseline (')}{baselineLow}–{baselineHigh} {t('ms)')}</span>
            </div>
          )}
        </div>
      )}

      {/* Chart Canvas */}
      <div className={`w-full ${isAndroidApp ? 'h-[250px]' : 'h-[280px]'}`}>
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#383941" vertical={false} />

              {/* Target Baseline Reference Area */}
              {baselineLow !== null && baselineHigh !== null && (
                <ReferenceArea
                  y1={baselineLow}
                  y2={baselineHigh}
                  fill="rgba(0, 229, 163, 0.08)"
                  strokeOpacity={0}
                />
              )}

              <XAxis
                dataKey="id"
                tickFormatter={(v) => formatDateShort(v)}
                stroke="#64748B"
                fontSize={10}
                tickLine={false}
                axisLine={{ stroke: '#383941' }}
              />
              <YAxis
                domain={['dataMin - 10', 'dataMax + 10']}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10 }}
                fontSize={10}
                width={32}
                tickLine={false}
                axisLine={{ stroke: '#383941' }}
              />

              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload as { id: string; hrv: number; hrv7d: number };
                    const hasBaseline = baselineLow !== null && baselineHigh !== null;
                    const isWithin =
                      hasBaseline && d.hrv >= baselineLow && d.hrv <= baselineHigh;
                    return (
                      <div className="bg-[#2F3037] border border-[#383941] p-3 rounded-xl shadow-2xl text-xs">
                        <div className="font-bold text-white border-b border-white/10 pb-1.5 mb-1.5">
                          {d.id}
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between gap-4 text-[#00E5A3]">
                            <span>{t('Daily HRV:')}</span>
                            <strong className="text-white">{d.hrv} {t('ms')}</strong>
                          </div>
                          <div className="flex justify-between gap-4 text-slate-300">
                            <span>{t('7-Day Average:')}</span>
                            <strong className="text-white">{d.hrv7d} {t('ms')}</strong>
                          </div>
                          {hasBaseline && (
                            <div className="flex justify-between gap-4 text-slate-400">
                              <span>{t('Baseline:')}</span>
                              <span>{baselineLow}–{baselineHigh} {t('ms')}</span>
                            </div>
                          )}
                        </div>
                        {hasBaseline && (
                          <div
                            className="mt-2 pt-1 border-t border-white/10 text-[10px] font-bold"
                            style={{ color: isWithin ? '#00E5A3' : '#F59E0B' }}
                          >
                            {isWithin
                              ? t('Balanced inside baseline')
                              : d.hrv < baselineLow
                              ? t('Suppressed (fatigue)')
                              : t('Elevated')}
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                }}
              />

              <Bar
                dataKey="hrv"
                fill="#00E5A3"
                opacity={0.35}
                radius={[4, 4, 0, 0]}
                name="Daily HRV"
              />

              <Line
                type="monotone"
                dataKey="hrv7d"
                stroke="#00E5A3"
                strokeWidth={3}
                dot={false}
                name="7-Day Avg"
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-center gap-1.5 bg-[#26272D] rounded-xl border border-[#383941] px-6">
            <Heart className="w-5 h-5 text-slate-500" />
            <span className="text-sm font-bold text-white">{t('No HRV data available')}</span>
            <span className="text-xs text-slate-400 max-w-md">
              {t('No recorded HRV (rMSSD) values were found in your synced wellness history.')}
            </span>
          </div>
        )}
      </div>

      {/* Android Controls & Compact Stats Below Chart */}
      {isAndroidApp ? (
        <div className="mt-3 pt-3 border-t border-white/5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t('Range:')}
            </span>
            <div className="flex items-center bg-[#2F3037] p-0.5 rounded-xl border border-[#383941]">
              {(['14', '30', '90'] as RangeOption[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                    range === r
                      ? 'bg-[#3E4049] text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r}D
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="pl-3 border-l-2 border-white/15">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                {t('Latest HRV')}
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-lg font-black text-white">
                  {todayHrv !== null ? todayHrv : '--'}
                </span>
                {todayHrv !== null && <span className="text-[10px] text-slate-400 font-bold">{t('ms')}</span>}
              </div>
              <span
                className="text-[10px] font-semibold block truncate"
                style={{ color: hrvStatus?.color ?? '#94A3B8' }}
              >
                {hrvStatus ? hrvStatus.label : '--'}
              </span>
            </div>

            <div className="pl-3 border-l-2 border-white/15">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                {t('7-Day Avg')}
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-lg font-black text-[#00E5A3]">
                  {avg7d !== null ? avg7d : '--'}
                </span>
                {avg7d !== null && <span className="text-[10px] text-slate-400 font-bold">{t('ms')}</span>}
              </div>
              <span className="text-[10px] text-slate-400 font-medium">{t('Smoothed')}</span>
            </div>

            <div className="pl-3 border-l-2 border-white/15">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                {t('Target Baseline')}
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-lg font-black text-white">
                  {baselineLow !== null && baselineHigh !== null
                    ? `${baselineLow}–${baselineHigh}`
                    : '--'}
                </span>
                {baselineLow !== null && (
                  <span className="text-[10px] text-slate-400 font-bold">{t('ms')}</span>
                )}
              </div>
              <span className="text-[10px] text-slate-400">{t('Personal range')}</span>
            </div>

            <div className="pl-3 border-l-2 border-white/15">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                {t('Readiness')}
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-sm font-black text-white truncate">
                  {hrvStatus ? hrvStatus.label : '--'}
                </span>
              </div>
              <span className="text-[9px] text-slate-400 block truncate">
                {todayHrv === null || baselineLow === null
                  ? t('No data')
                  : todayHrv >= baselineLow
                  ? t('Within baseline')
                  : t('Below baseline')}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Heart className="w-3.5 h-3.5 text-[#00E5A3]" />
            <span>
              {hrvStatus ? (
                <>
                  {t('Current Status:')} <strong className="text-white">{hrvStatus.desc}</strong>
                </>
              ) : (
                t('No HRV data recorded')
              )}
            </span>
          </div>
          <span className="text-slate-500 text-[11px]">
            {t('Recorded rMSSD values from your wellness log')}
          </span>
        </div>
      )}
    </div>
  );
};
