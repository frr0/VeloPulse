import { ChevronDown, ChevronUp } from 'lucide-react';
import React, { useState } from 'react';
import { t } from '../i18n';
import { findLibraryWorkout, workoutToZwo } from '../services/workout/library';
import { parseZwoWorkout } from '../services/workout/zwoParser';
import { ParsedWorkout, WorkoutInterval } from '../types';
import { CalendarEvent } from '../types/intervals';
import { formatDuration } from '../utils/formatters';
import { convertCalendarEventToWorkout } from '../utils/workoutConverter';
import { POWER_ZONES_CONFIG } from '../utils/zones';

const getZoneColor = (powerRatio: number): string => {
  if (powerRatio <= 0.55) return POWER_ZONES_CONFIG[0].color;
  if (powerRatio <= 0.75) return POWER_ZONES_CONFIG[1].color;
  if (powerRatio <= 0.9) return POWER_ZONES_CONFIG[2].color;
  if (powerRatio <= 1.05) return POWER_ZONES_CONFIG[3].color;
  if (powerRatio <= 1.2) return POWER_ZONES_CONFIG[4].color;
  if (powerRatio <= 1.5) return POWER_ZONES_CONFIG[5].color;
  return POWER_ZONES_CONFIG[6].color;
};

/** The steps of a calendar session: from the Veloberg library when it is one of its workouts. */
export function resolveCalendarWorkout(ev: CalendarEvent, ftp: number): ParsedWorkout {
  const fromLibrary = ev.workout_id ? findLibraryWorkout(ev.workout_id) : undefined;
  if (fromLibrary) {
    return parseZwoWorkout(workoutToZwo(fromLibrary), ftp);
  }
  return convertCalendarEventToWorkout(ev, ftp);
}

/** Profile chart and step list of a planned workout. */
export const WorkoutDetailPanel: React.FC<{ workout: ParsedWorkout; ftp: number }> = ({ workout, ftp }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  // Pointer over the chart, as a fraction of its width: a thin line, as in the activity charts.
  const [cursor, setCursor] = useState<number | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const total = Math.max(1, workout.totalDurationSeconds);
  const pointAt = (el: HTMLElement, clientX: number) => {
    const box = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - box.left) / Math.max(1, box.width)));
    const sec = frac * total;
    const idx = workout.intervals.findIndex((inv) => sec >= inv.startSecond && sec < inv.endSecond);
    setCursor(frac);
    // The very end belongs to the last step; a gap between steps to none.
    setHoveredIdx(idx >= 0 ? idx : frac === 1 ? workout.intervals.length - 1 : null);
  };
  const leaveChart = () => {
    setCursor(null);
    setHoveredIdx(null);
  };
  const maxP = Math.max(
    1.2,
    ...workout.intervals.map((i) => Math.max(i.powerLow, i.powerHigh, i.power))
  );
  const w = 640;
  const h = 110;
  const padTop = 10;
  const ftpY = h - (1.0 / maxP) * (h - padTop);
  const hovered = hoveredIdx !== null ? workout.intervals[hoveredIdx] : null;

  const formatPowerRange = (inv: WorkoutInterval) => {
    const lowPct = Math.round(inv.powerLow * 100);
    const highPct = Math.round(inv.powerHigh * 100);
    const lowW = Math.round(inv.powerLow * ftp);
    const highW = Math.round(inv.powerHigh * ftp);
    if (Math.abs(lowPct - highPct) <= 1) {
      return { pct: `${lowPct}% FTP`, watts: `${lowW} W` };
    }
    return { pct: `${lowPct}–${highPct}% FTP`, watts: `${lowW}–${highW} W` };
  };

  return (
    <div
      className="mt-4 pt-4 border-t border-white/10 space-y-4 animate-fadeIn"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Power Profile Chart */}
      <div className="rounded-xl bg-[#0d1018] border border-white/10 p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2 text-[11px]">
          <span className="font-bold uppercase tracking-wider text-slate-400">
            {t('Workout Profile')}
          </span>
          {hovered ? (
            <span className="font-mono text-white font-semibold">
              {cursor !== null && (
                <span className="text-slate-400 font-normal">{formatDuration(Math.round(cursor * total))} · </span>
              )}
              {t(hovered.type)} · {formatDuration(hovered.durationSeconds)} ·{' '}
              <span className="text-[#00E5A3]">{formatPowerRange(hovered).watts}</span>{' '}
              <span className="text-slate-400">({formatPowerRange(hovered).pct})</span>
            </span>
          ) : (
            <span className="font-mono text-slate-400">
              FTP {ftp}W · IF {workout.intensityFactor.toFixed(2)} · ~{workout.estimatedTss} TSS
            </span>
          )}
        </div>

        <div
          className="relative cursor-crosshair select-none"
          onMouseMove={(e) => pointAt(e.currentTarget, e.clientX)}
          onMouseLeave={leaveChart}
          onTouchStart={(e) => pointAt(e.currentTarget, e.touches[0].clientX)}
          onTouchMove={(e) => pointAt(e.currentTarget, e.touches[0].clientX)}
          onTouchEnd={leaveChart}
          onTouchCancel={leaveChart}
        >
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28 block" preserveAspectRatio="none">
            {/* 100% FTP reference line */}
            <line
              x1="0"
              y1={ftpY}
              x2={w}
              y2={ftpY}
              stroke="#facc15"
              strokeDasharray="4 4"
              strokeWidth="1"
              opacity="0.5"
            />
            {workout.intervals.map((inv: WorkoutInterval) => {
              const x1 = (inv.startSecond / total) * w;
              const x2 = (inv.endSecond / total) * w;
              const y1 = h - Math.min(1, inv.powerLow / maxP) * (h - padTop);
              const y2 = h - Math.min(1, inv.powerHigh / maxP) * (h - padTop);
              const col = getZoneColor((inv.powerLow + inv.powerHigh) / 2);
              return (
                <polygon
                  key={inv.id}
                  points={`${x1},${h} ${x1},${y1} ${x2},${y2} ${x2},${h}`}
                  fill={col}
                  fillOpacity={0.85}
                  stroke="rgba(9,10,14,0.45)"
                  strokeWidth={0.6}
                />
              );
            })}
          </svg>
          {cursor !== null && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/35"
              style={{ left: `${cursor * 100}%` }}
            />
          )}
        </div>
      </div>

      {/* Step-by-step Intervals List: full height, folds away. */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => setShowSteps((v) => !v)}
          className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-300 mb-1"
        >
          {t('Intervals')} ({workout.intervals.length})
          {showSteps ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        {showSteps &&
          workout.intervals.map((inv, idx) => {
            const col = getZoneColor((inv.powerLow + inv.powerHigh) / 2);
            const { pct, watts } = formatPowerRange(inv);
            const active = hoveredIdx === idx;
            return (
              <div
                key={inv.id}
                onMouseEnter={() => {
                  setHoveredIdx(idx);
                  setCursor((inv.startSecond + inv.endSecond) / 2 / total);
                }}
                onMouseLeave={leaveChart}
                className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  active ? 'bg-white/10' : 'bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2 h-5 rounded-full shrink-0" style={{ backgroundColor: col }} />
                  <span className="font-bold text-slate-200 truncate">{t(inv.type)}</span>
                  <span className="text-slate-400 font-mono shrink-0">{formatDuration(inv.durationSeconds)}</span>
                </div>
                <div className="flex items-center gap-3 font-mono shrink-0">
                  {inv.cadence ? <span className="hidden sm:inline text-slate-400">{inv.cadence} rpm</span> : null}
                  <span className="text-slate-400 text-xs">{pct}</span>
                  <span className="font-bold text-white text-right">{watts}</span>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
};
