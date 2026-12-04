import React, { useMemo, useState } from 'react';
import { ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useActivityHistory } from '../../hooks/useActivityHistory';
import { getLocale, t } from '../../i18n';
import type { Activity } from '../../types/intervals';
import { formatDateShort } from '../../utils/formatters';
import { efficiencyPoints, rollingAverage } from '../../utils/trainingStats';
import { inBounds, rangeBounds, yearsOf, type ChartRange } from '../../utils/chartRange';
import { RangePicker } from './RangePicker';
import { StatStrip } from '../StatStrip';
import { ChartReadout, NO_TOOLTIP, READOUT_CURSOR, useChartReadout } from './ChartReadout';
import { ChartEmpty, ChartSection, Segmented } from './ChartSection';
import { useChartZoom, ZoomFrame } from './ChartZoom';

type Metric = 'ef' | 'decoupling';

interface Row {
  day: string;
  activity: Activity;
  value: number;
  trend: number;
  ef: number;
  decoupling: number | null;
}

const COLOR = { ef: '#00E5A3', decoupling: '#FDD663' };

/**
 * Fitness: aerobic efficiency ride by ride. Efficiency factor = normalized
 * power / average heart rate (higher is fitter); aerobic decoupling = how much
 * heart rate drifts against power in the second half (under 5% is a solid base).
 */
export const EfficiencyChart: React.FC<{ onSelectActivity?: (activity: Activity) => void }> = ({ onSelectActivity }) => {
  const { activities } = useActivityHistory();
  const [metric, setMetric] = useState<Metric>('ef');
  const [period, setPeriod] = useState<ChartRange>({ kind: 'last', days: 180 });

  const all = useMemo(() => efficiencyPoints(activities), [activities]);
  const hasDecoupling = all.some((p) => p.decoupling !== null);
  const activeMetric: Metric = metric === 'decoupling' && !hasDecoupling ? 'ef' : metric;

  const years = useMemo(() => yearsOf(all.map((p) => p.day)), [all]);

  const rows = useMemo<Row[]>(() => {
    const bounds = rangeBounds(period);
    const kept = all.filter((p) => inBounds(p.day, bounds) && (activeMetric === 'ef' || p.decoupling !== null));
    const values = kept.map((p) => (activeMetric === 'ef' ? p.ef : (p.decoupling as number)));
    const trend = rollingAverage(values, 5);
    return kept.map((p, i) => ({ ...p, value: values[i], trend: trend[i] }));
  }, [all, period, activeMetric]);

  const zoom = useChartZoom(rows);
  const latest = rows[rows.length - 1] ?? null;
  const { point, chartProps } = useChartReadout<Row>(zoom.rows, latest, zoom.tapped);
  const color = COLOR[activeMetric];
  const fmt = (v: number) =>
    activeMetric === 'ef'
      ? v.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : `${v.toLocaleString(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  // Change of the trend from the first rides of the period to the last ones.
  const first = rows.slice(0, 5);
  const last = rows.slice(-5);
  const mean = (list: Row[]) => (list.length ? list.reduce((a, r) => a + r.value, 0) / list.length : null);
  const firstMean = mean(first);
  const lastMean = mean(last);
  const change = firstMean !== null && lastMean !== null && rows.length >= 6 ? lastMean - firstMean : null;
  const better = change === null ? null : activeMetric === 'ef' ? change > 0 : change < 0;

  return (
    <ChartSection
      kicker={t('Aerobic fitness')}
      title={t('Efficiency and decoupling')}
      description={
        activeMetric === 'ef'
          ? t('Efficiency factor of every ride of 45 minutes or more: normalized power divided by average heart rate. Rising at the same effort means a fitter aerobic engine.')
          : t('Aerobic decoupling of every ride of 45 minutes or more, as Intervals.icu computes it: under 5% means heart rate held steady against power.')
      }
      color={color}
      controls={
        <>
          <Segmented
            options={[
              { id: 'ef', label: t('Efficiency') },
              ...(hasDecoupling ? [{ id: 'decoupling' as const, label: t('Decoupling') }] : []),
            ]}
            value={activeMetric}
            onChange={setMetric}
          />
          <RangePicker
            presets={[
              { range: { kind: 'last', days: 90 }, label: t('90D') },
              { range: { kind: 'last', days: 180 }, label: t('180D') },
              { range: { kind: 'last', days: 365 }, label: t('1Y') },
              { range: { kind: 'all' }, label: t('ALL') },
            ]}
            years={years}
            value={period}
            onChange={setPeriod}
          />
        </>
      }
    >
      {rows.length === 0 ? (
        <ChartEmpty>{t('No rides of 45 minutes or more with power and heart rate in this period.')}</ChartEmpty>
      ) : (
        <>
          <StatStrip
            wide
            className="mb-3"
            items={[
              {
                key: 'last',
                label: t('Last 5 rides'),
                value: lastMean !== null ? fmt(lastMean) : '--',
                color,
                valueColor: color,
              },
              {
                key: 'change',
                label: t('Change in the period'),
                value: change !== null ? `${change >= 0 ? '+' : '-'}${fmt(Math.abs(change))}` : '--',
                sub: better === null ? t('Needs at least 6 rides') : better ? t('Improving') : t('Worsening'),
                color: better === null ? '#94A3B8' : better ? '#00E5A3' : '#FC5200',
                valueColor: better === null ? undefined : better ? '#00E5A3' : '#FC5200',
              },
              { key: 'n', label: t('Rides'), value: rows.length, color: '#94A3B8' },
            ]}
          />
          <ChartReadout
            className="mb-2"
            label={point ? formatDateShort(point.day) : undefined}
            items={
              point
                ? [
                    { label: activeMetric === 'ef' ? t('Efficiency') : t('Decoupling'), value: fmt(point.value), color },
                    { label: t('Trend (5 rides)'), value: fmt(point.trend), color: '#94A3B8' },
                    {
                      label: '',
                      value: onSelectActivity ? (
                        <button
                          type="button"
                          onClick={() => onSelectActivity(point.activity)}
                          className="font-sans font-semibold text-v-sky hover:underline truncate max-w-[16rem]"
                        >
                          {point.activity.name}
                        </button>
                      ) : (
                        point.activity.name
                      ),
                    },
                  ]
                : []
            }
          />
          <div className="w-full h-[200px] sm:h-[230px]">
            <ZoomFrame zoom={zoom} className="w-full h-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={zoom.rows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} {...chartProps}>
                  <XAxis
                    dataKey="day"
                    tickFormatter={(v) => formatDateShort(v)}
                    stroke="#64748B"
                    fontSize={10}
                    tickLine={false}
                    axisLine={{ stroke: 'rgb(var(--c-grid))' }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    stroke="#64748B"
                    tick={{ fill: 'rgb(var(--c-muted-2))', fontSize: 10 }}
                    width={40}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => (activeMetric === 'ef' ? v.toFixed(2) : `${v.toFixed(0)}%`)}
                  />
                  {activeMetric === 'decoupling' && (
                    <ReferenceLine y={5} stroke="#FC5200" strokeDasharray="4 4" label={{ value: '5%', fill: '#FC5200', fontSize: 10, position: 'right' }} />
                  )}
                  <Tooltip content={NO_TOOLTIP} cursor={READOUT_CURSOR} isAnimationActive={false} />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="transparent"
                    dot={{ r: 3, strokeWidth: 0, fill: color, fillOpacity: 0.75 }}
                    activeDot={{ r: 5, strokeWidth: 0, fill: color }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="trend"
                    stroke="rgb(var(--c-slate-200))"
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                    dot={false}
                    activeDot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </ZoomFrame>
          </div>
        </>
      )}
    </ChartSection>
  );
};
