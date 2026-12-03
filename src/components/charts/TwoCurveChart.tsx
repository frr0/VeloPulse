import React, { useMemo } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { t } from '../../i18n';
import { ChartReadout, NO_TOOLTIP, READOUT_CURSOR, useChartReadout } from './ChartReadout';
import { useChartZoom, ZoomFrame } from './ChartZoom';
import { AXIS_TICKS, formatDurationLabel } from './PowerCurveChart';

export interface CurveInput {
  label: string;
  color: string;
  samples: { secs: number; watts: number }[];
  dashed?: boolean;
}

interface Row {
  secs: number;
  a: number | null;
  b: number | null;
}

/** Value of a curve at a duration, interpolated on the log of the duration. */
function valueAt(samples: { secs: number; watts: number }[], secs: number): number | null {
  if (samples.length === 0 || secs < samples[0].secs || secs > samples[samples.length - 1].secs) return null;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].secs === secs) return samples[i].watts;
    if (samples[i].secs > secs) {
      const p = samples[i - 1];
      const q = samples[i];
      const f = (Math.log(secs) - Math.log(p.secs)) / (Math.log(q.secs) - Math.log(p.secs));
      return p.watts + f * (q.watts - p.watts);
    }
  }
  return null;
}

/**
 * Two power curves on a log duration axis, with a readout of both values and
 * the difference at the duration under the pointer. Same gestures as the other charts.
 */
export const TwoCurveChart: React.FC<{
  a: CurveInput;
  b: CurveInput;
  height?: string;
  /** Initial duration of the readout, in seconds. */
  focusSecs?: number;
}> = ({ a, b, height = 'h-[220px] sm:h-[250px]', focusSecs = 300 }) => {
  const rows = useMemo<Row[]>(() => {
    const secs = [...new Set([...a.samples, ...b.samples].map((s) => s.secs))].sort((x, y) => x - y);
    return secs.map((s) => ({ secs: s, a: valueAt(a.samples, s), b: valueAt(b.samples, s) }));
  }, [a.samples, b.samples]);

  const domain = useMemo<[number, number]>(
    () => (rows.length ? [rows[0].secs, rows[rows.length - 1].secs] : [1, 3600]),
    [rows]
  );
  const zoom = useChartZoom(rows, { numericX: { value: (r) => r.secs, domain, log: true } });
  const ticks = useMemo(() => {
    const [lo, hi] = zoom.xDomain ?? domain;
    return AXIS_TICKS.filter((tick) => tick >= lo && tick <= hi);
  }, [zoom.xDomain, domain]);
  const fallback = rows.reduce<Row | null>(
    (best, r) => (!best || Math.abs(Math.log(r.secs / focusSecs)) < Math.abs(Math.log(best.secs / focusSecs)) ? r : best),
    null
  );
  const { point, chartProps } = useChartReadout<Row>(zoom.rows, fallback, zoom.tapped);

  const diff =
    point && point.a !== null && point.b !== null && point.b > 0 ? ((point.a - point.b) / point.b) * 100 : null;

  const chartElement = useMemo(
    () => (
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={zoom.rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} {...chartProps}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-grid))" vertical={false} />
          <XAxis
            dataKey="secs"
            type="number"
            scale="log"
            domain={zoom.xDomain ?? domain}
            ticks={ticks}
            tickFormatter={formatDurationLabel}
            allowDataOverflow
            stroke="#64748B"
            fontSize={10}
            tickLine={false}
            axisLine={{ stroke: 'rgb(var(--c-grid))' }}
          />
          <YAxis stroke="#64748B" tick={{ fill: 'rgb(var(--c-muted-2))', fontSize: 10 }} width={36} tickLine={false} axisLine={false} />
          <Tooltip content={NO_TOOLTIP} cursor={READOUT_CURSOR} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="b"
            stroke={b.color}
            strokeWidth={2}
            strokeDasharray={b.dashed ? '5 4' : undefined}
            dot={false}
            activeDot={{ r: 3.5, strokeWidth: 0, fill: b.color }}
            connectNulls
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="a"
            stroke={a.color}
            strokeWidth={2.5}
            strokeDasharray={a.dashed ? '5 4' : undefined}
            dot={false}
            activeDot={{ r: 3.5, strokeWidth: 0, fill: a.color }}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    ),
    [zoom.rows, zoom.xDomain, domain, ticks, chartProps, a.color, a.dashed, b.color, b.dashed]
  );

  return (
    <>
      <ChartReadout
        className="mb-2"
        label={point ? formatDurationLabel(point.secs) : undefined}
        items={
          point
            ? [
                { label: a.label, value: point.a !== null ? `${Math.round(point.a)} W` : '--', color: a.color },
                { label: b.label, value: point.b !== null ? `${Math.round(point.b)} W` : '--', color: b.color },
                ...(diff !== null
                  ? [
                      {
                        label: t('Difference'),
                        value: (
                          <span style={{ color: diff >= 0 ? '#00E5A3' : '#FC5200' }}>
                            {diff >= 0 ? '+' : '-'}
                            {Math.abs(diff).toFixed(1)}%
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
      <div className={`w-full ${height}`}>
        <ZoomFrame zoom={zoom} className="w-full h-full">
          {chartElement}
        </ZoomFrame>
      </div>
      <div className="mt-2 flex items-center gap-4 flex-wrap text-[10px] text-slate-400">
        {[a, b].map((c) => (
          <span key={c.label} className="flex items-center gap-1.5">
            <span className="w-4 border-t-2" style={{ borderColor: c.color, borderStyle: c.dashed ? 'dashed' : 'solid' }} />
            {c.label}
          </span>
        ))}
      </div>
    </>
  );
};
