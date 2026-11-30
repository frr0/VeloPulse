import React, { useMemo, useState } from 'react';
import {
  Bar,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getLang, getLocale, t } from '../../i18n';
import { formatDateShort } from '../../utils/formatters';
import { ChartReadout, NO_TOOLTIP, READOUT_CURSOR, ReadoutItem, useChartReadout } from './ChartReadout';
import { useChartZoom, ZoomFrame } from './ChartZoom';

/** One day of a daily series. `value` is null on days without a recording. */
export interface TrendRow {
  id: string;
  value: number | null;
  [extra: string]: unknown;
}

interface PlotRow extends TrendRow {
  avg7: number | null;
}

type RangeOption = '30' | '90' | '180' | 'ALL';
const RANGES: RangeOption[] = ['30', '90', '180', 'ALL'];

export interface TrendChartProps {
  kicker: string;
  title: string;
  description?: string;
  color: string;
  unit: string;
  kind: 'line' | 'bar';
  rows: TrendRow[];
  decimals?: number;
  /** Adds a 7-day rolling average line. */
  showAverage?: boolean;
  /** Colors bars by sign (e.g. ramp rate). */
  signColors?: { positive: string; negative: string };
  reference?: { y: number; label: string };
  /** More values for the readout line of the active day. */
  extraItems?: (row: TrendRow) => ReadoutItem[];
  defaultRange?: RangeOption;
}

export const TrendChart: React.FC<TrendChartProps> = ({
  kicker,
  title,
  description,
  color,
  unit,
  kind,
  rows,
  decimals = 0,
  showAverage = false,
  signColors,
  reference,
  extraItems,
  defaultRange = '90',
}) => {
  const [range, setRange] = useState<RangeOption>(defaultRange);

  const format = (v: number) =>
    v.toLocaleString(getLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  const plotRows = useMemo<PlotRow[]>(() => {
    const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
    const sliced = range === 'ALL' ? sorted : sorted.slice(-parseInt(range, 10));
    // Lines skip days without a value; bars keep every day so gaps stay visible.
    const kept = kind === 'line' ? sliced.filter((r) => r.value !== null) : sliced;
    return kept.map((row, i) => {
      if (!showAverage) return { ...row, avg7: null };
      const window = kept.slice(Math.max(0, i - 6), i + 1).map((r) => r.value).filter((v): v is number => v !== null);
      return { ...row, avg7: window.length ? window.reduce((a, b) => a + b, 0) / window.length : null };
    });
  }, [rows, range, kind, showAverage]);

  const values = plotRows.map((r) => r.value).filter((v): v is number => v !== null);
  const latestRow = [...plotRows].reverse().find((r) => r.value !== null) ?? null;
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const zoom = useChartZoom(plotRows, { band: kind === 'bar' });
  const { point, chartProps } = useChartReadout<PlotRow>(latestRow);

  const barColor = (v: number | null) =>
    signColors && v !== null ? (v >= 0 ? signColors.positive : signColors.negative) : color;

  const readoutItems: ReadoutItem[] = point
    ? [
        {
          label: title,
          color: barColor(point.value),
          value: point.value === null ? '--' : `${format(point.value)} ${unit}`.trim(),
        },
        ...(showAverage && point.avg7 !== null
          ? [{ label: t('7-Day Avg'), color: '#94A3B8', value: `${format(point.avg7)} ${unit}`.trim() }]
          : []),
        ...(extraItems ? extraItems(point) : []),
      ]
    : [];

  return (
    <div className="border-y border-white/10 py-5 sm:py-6">
      <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
        <div className="min-w-0">
          <span className="text-[11px] font-bold tracking-[0.14em] uppercase" style={{ color }}>
            {kicker}
          </span>
          <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1">{title}</h3>
          {description && <p className="text-xs text-[#7d8291] mt-1 max-w-2xl">{description}</p>}
        </div>
        <div className="flex items-center gap-0.5 font-mono">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors ${
                range === r ? 'bg-white/10 text-white' : 'text-[#7d8291] hover:text-white'
              }`}
            >
              {r === 'ALL' ? t('ALL') : `${r}${getLang() === 'it' ? 'G' : 'D'}`}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-baseline gap-8 mb-3">
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#7d8291]">{t('Latest')}</span>
          <span className="text-2xl font-black font-mono" style={{ color }}>
            {latestRow?.value != null ? format(latestRow.value) : '--'}
          </span>
          <span className="text-xs text-[#7d8291] ml-1">{unit}</span>
        </div>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#7d8291]">{t('Period Average')}</span>
          <span className="text-2xl font-black font-mono text-white">{average !== null ? format(average) : '--'}</span>
          <span className="text-xs text-[#7d8291] ml-1">{unit}</span>
        </div>
      </div>

      <ChartReadout className="mb-2" label={point ? formatDateShort(point.id) : undefined} items={readoutItems} />

      <div className="w-full h-[200px] sm:h-[230px]">
        <ZoomFrame zoom={zoom} className="w-full h-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={zoom.rows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} {...chartProps}>
            <XAxis
              dataKey="id"
              tickFormatter={(v) => formatDateShort(v)}
              stroke="#64748B"
              fontSize={10}
              tickLine={false}
              axisLine={{ stroke: '#2a2c33' }}
              minTickGap={24}
            />
            <YAxis
              domain={kind === 'line' ? ['auto', 'auto'] : [0, 'auto']}
              stroke="#64748B"
              tick={{ fill: '#7d8291', fontSize: 10 }}
              width={40}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) =>
                Math.abs(v) >= 1000
                  ? `${(v / 1000).toLocaleString(getLocale(), { maximumFractionDigits: 1 })}k`
                  : v.toLocaleString(getLocale(), { maximumFractionDigits: decimals })
              }
            />
            {(signColors || reference) && (
              <ReferenceLine y={reference?.y ?? 0} stroke="rgba(255, 255, 255, 0.2)" strokeDasharray="3 3" />
            )}
            <Tooltip
              content={NO_TOOLTIP}
              cursor={kind === 'bar' ? { fill: 'rgba(255, 255, 255, 0.05)' } : READOUT_CURSOR}
              isAnimationActive={false}
            />
            {kind === 'bar' ? (
              <Bar dataKey="value" radius={[2, 2, 0, 0]} isAnimationActive={false} maxBarSize={14}>
                {plotRows.map((row) => (
                  <Cell key={row.id} fill={barColor(row.value)} fillOpacity={0.85} />
                ))}
              </Bar>
            ) : (
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2}
                dot={plotRows.length <= 12 ? { r: 2.5, strokeWidth: 0, fill: color } : false}
                activeDot={{ r: 3.5, strokeWidth: 0, fill: color }}
                isAnimationActive={false}
              />
            )}
            {showAverage && (
              <Line
                type="monotone"
                dataKey="avg7"
                stroke="#94A3B8"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
        </ZoomFrame>
      </div>
      {reference && <p className="mt-2 text-[11px] text-[#7d8291]">{reference.label}</p>}
    </div>
  );
};
