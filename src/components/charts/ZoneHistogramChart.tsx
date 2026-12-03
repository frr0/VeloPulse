import React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ZoneBucket, ZoneHistogram, formatElapsed } from '../../utils/activityAnalysis';
import { formatDuration } from '../../utils/formatters';

import { t } from '../../i18n';
interface ZoneHistogramChartProps {
  title: string;
  histogram: ZoneHistogram;
  icon?: React.ReactNode;
  /** Short line under the chart, for example where the zones come from. */
  footnote?: string;
}

interface HistogramRow extends ZoneBucket {
  /** Short name on the axis, for example `Z3`. */
  short: string;
}

/**
 * Zone distribution chart showing time and percentage spent in each zone.
 */
const ZoneHistogramChartView: React.FC<ZoneHistogramChartProps> = ({
  title,
  histogram,
  icon,
  footnote,
}) => {
  const rows: HistogramRow[] = histogram.buckets.map((bucket) => ({
    ...bucket,
    short: `Z${bucket.zone}`,
  }));

  return (
    <div className="py-5 border-t border-white/10 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-200 truncate">
            {title}
          </h3>
        </div>
        <span className="text-[10px] font-bold text-slate-400 shrink-0">
          {t('Recorded')} {formatDuration(Math.round(histogram.totalSeconds))}
        </span>
      </div>

      <div className="w-full h-[180px] sm:h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
            <XAxis
              dataKey="short"
              stroke="#64748B"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: 'rgb(var(--c-line))' }}
            />
            <YAxis
              stroke="#64748B"
              fontSize={10}
              width={52}
              tickLine={false}
              axisLine={{ stroke: 'rgb(var(--c-line))' }}
              tickFormatter={(value: number) => formatElapsed(value)}
            />
            {/* Zone values are listed below the chart, so no floating card. */}
            <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)', stroke: 'none' }} content={() => null} isAnimationActive={false} />
            <Bar dataKey="seconds" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {rows.map((row) => (
                <Cell key={row.zone} fill={row.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-1.5 text-xs">
        {rows.map((row) => (
          <div
            key={row.zone}
            className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.04] last:border-0"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-3 h-3 rounded-full shrink-0 shadow-sm"
                style={{ backgroundColor: row.color }}
              />
              <span className="text-slate-200 font-semibold truncate">{t(row.label)}</span>
              <span className="text-[10px] text-slate-400 font-mono shrink-0 hidden sm:inline">
                ({row.range})
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-slate-400 font-mono">
                {formatDuration(Math.round(row.seconds))}
              </span>
              <span className="font-bold text-white w-12 text-right font-mono">
                {row.percent.toFixed(1)}%
              </span>
            </div>
          </div>
        ))}
      </div>

      {footnote && <p className="text-[11px] text-slate-400">{footnote}</p>}
    </div>
  );
};

export const ZoneHistogramChart = React.memo(
  ZoneHistogramChartView,
  (a, b) => a.histogram === b.histogram && a.title === b.title && a.footnote === b.footnote
);
