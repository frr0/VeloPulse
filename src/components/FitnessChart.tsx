import React, { useMemo, useState } from 'react';
import {
  Area,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getLang, t } from '../i18n';
import { Wellness } from '../types/intervals';
import { formatDateShort, getFormStatus } from '../utils/formatters';
import { LOAD_COLORS } from '../utils/loadColors';
import { ChartReadout, NO_TOOLTIP, READOUT_CURSOR, ReadoutItem, useChartReadout } from './charts/ChartReadout';
import { useChartZoom, ZoomFrame } from './charts/ChartZoom';

interface FitnessChartProps {
  data: Wellness[];
}

type RangeOption = '14' | '30' | '90' | '180' | 'ALL';
const RANGES: RangeOption[] = ['14', '30', '90', '180', 'ALL'];

interface Row {
  id: string;
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

const signed = (v: number) => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);

export const FitnessChart: React.FC<FitnessChartProps> = ({ data }) => {
  const [range, setRange] = useState<RangeOption>('180');
  const [show, setShow] = useState({ ctl: true, atl: true, tsb: true });

  const rows = useMemo<Row[]>(() => {
    const sorted = [...(data ?? [])].sort((a, b) => a.id.localeCompare(b.id));
    const sliced = range === 'ALL' ? sorted : sorted.slice(-parseInt(range, 10));
    return sliced.map((w) => ({
      id: w.id,
      ctl: typeof w.ctl === 'number' ? w.ctl : null,
      atl: typeof w.atl === 'number' ? w.atl : null,
      tsb:
        typeof w.tsb === 'number'
          ? w.tsb
          : typeof w.ctl === 'number' && typeof w.atl === 'number'
          ? w.ctl - w.atl
          : null,
    }));
  }, [data, range]);

  const latest = rows[rows.length - 1] ?? null;
  const zoom = useChartZoom(rows);
  const { point, chartProps } = useChartReadout<Row>(zoom.rows, latest, zoom.tapped);
  const formStatus = latest?.tsb != null ? getFormStatus(latest.tsb) : null;
  const pointStatus = point?.tsb != null ? getFormStatus(point.tsb) : null;

  const series = [
    { key: 'ctl' as const, label: t('Fitness (CTL)'), short: t('CTL'), color: LOAD_COLORS.ctl },
    { key: 'atl' as const, label: t('Fatigue (ATL)'), short: t('ATL'), color: LOAD_COLORS.atl },
    { key: 'tsb' as const, label: t('Form (TSB)'), short: t('TSB'), color: LOAD_COLORS.tsb },
  ];

  const readoutItems: ReadoutItem[] = series
    .filter((s) => show[s.key])
    .map((s) => {
      const v = point?.[s.key];
      return {
        label: s.short,
        color: s.color,
        value: v == null ? '--' : s.key === 'tsb' ? signed(v) : Math.round(v),
      };
    });
  if (pointStatus && show.tsb) {
    readoutItems.push({
      label: '',
      value: <span style={{ color: pointStatus.color }}>{pointStatus.label}</span>,
    });
  }

  const chartElement = useMemo(
    () => (
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={zoom.rows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} {...chartProps}>
          <defs>
            <linearGradient id="ctlFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={LOAD_COLORS.ctl} stopOpacity={0.22} />
              <stop offset="100%" stopColor={LOAD_COLORS.ctl} stopOpacity={0} />
            </linearGradient>
          </defs>

          {/* Optimal training band for form (-30 to -10) */}
          {show.tsb && (
            <ReferenceArea y1={-30} y2={-10} fill={LOAD_COLORS.tsb} fillOpacity={0.05} strokeOpacity={0} />
          )}
          <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.2)" strokeDasharray="3 3" />

          <XAxis
            dataKey="id"
            tickFormatter={(v) => formatDateShort(v)}
            stroke="#64748B"
            fontSize={10}
            tickLine={false}
            axisLine={{ stroke: 'rgb(var(--c-grid))' }}
            minTickGap={24}
          />
          <YAxis
            stroke="#64748B"
            tick={{ fill: 'rgb(var(--c-muted-2))', fontSize: 10 }}
            width={32}
            tickLine={false}
            axisLine={false}
          />

          <Tooltip content={NO_TOOLTIP} cursor={READOUT_CURSOR} isAnimationActive={false} />

          {show.ctl && (
            <Area
              type="monotone"
              dataKey="ctl"
              stroke={LOAD_COLORS.ctl}
              strokeWidth={2.5}
              fill="url(#ctlFill)"
              baseValue={0}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: LOAD_COLORS.ctl }}
              isAnimationActive={false}
            />
          )}
          {show.atl && (
            <Line
              type="monotone"
              dataKey="atl"
              stroke={LOAD_COLORS.atl}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: LOAD_COLORS.atl }}
              isAnimationActive={false}
            />
          )}
          {show.tsb && (
            <Line
              type="monotone"
              dataKey="tsb"
              stroke={LOAD_COLORS.tsb}
              strokeWidth={1.75}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: LOAD_COLORS.tsb }}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    ),
    [zoom.rows, chartProps, show.ctl, show.atl, show.tsb]
  );

  return (
    <div className="border-y border-white/10 py-5 sm:py-6">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] text-v-mint uppercase">
              {t('Fitness & Form')}
            </span>
            {formStatus && (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ backgroundColor: formStatus.badgeBg, color: formStatus.color }}
              >
                {formStatus.label}
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1">
            {t('Chronic Training Load (CTL) vs Acute Fatigue (ATL)')}
          </h3>
        </div>

        <div className="flex items-center gap-0.5 font-mono">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors ${
                range === r ? 'bg-white/10 text-white' : 'text-v-muted-2 hover:text-white'
              }`}
            >
              {r === 'ALL' ? t('ALL') : `${r}${getLang() === 'it' ? 'G' : 'D'}`}
            </button>
          ))}
        </div>
      </div>

      {/* Legend: each entry toggles its line */}
      <div className="flex items-center gap-1 mb-3 flex-wrap text-xs">
        {series.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setShow((prev) => ({ ...prev, [s.key]: !prev[s.key] }))}
            aria-pressed={show[s.key]}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-full transition-opacity ${
              show[s.key] ? 'text-white' : 'text-v-muted-2 opacity-50'
            }`}
          >
            <span className="w-3 h-[3px] rounded-full" style={{ backgroundColor: s.color }} />
            <span className="font-semibold">{s.label}</span>
          </button>
        ))}
      </div>

      <ChartReadout
        className="mb-2"
        label={point ? formatDateShort(point.id) : undefined}
        items={readoutItems}
      />

      <div className="w-full h-[240px] sm:h-[280px]">
        <ZoomFrame zoom={zoom} className="w-full h-full">
          {chartElement}
        </ZoomFrame>
      </div>

      <p className="mt-3 text-xs text-v-muted-2">
        {formStatus ? (
          <>
            {t('Current Zone:')} <strong style={{ color: formStatus.color }}>{formStatus.label}</strong>{' '}
            · {formStatus.description}
          </>
        ) : (
          t('No CTL/ATL/TSB data available')
        )}
      </p>
    </div>
  );
};
