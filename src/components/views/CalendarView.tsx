import {
  BookOpen,
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Hourglass,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ParsedWorkout, WorkoutInterval } from '../../types';
import { CalendarEvent } from '../../types/intervals';
import { findLibraryWorkout, workoutToZwo } from '../../services/workout/library';
import { parseZwoWorkout } from '../../services/workout/zwoParser';
import { convertCalendarEventToWorkout } from '../../utils/workoutConverter';
import { formatDateRelative, formatDuration, getSportDetails } from '../../utils/formatters';
import { POWER_ZONES_CONFIG } from '../../utils/zones';

import { t } from '../../i18n';
import { LibraryTab, WorkoutLibraryModal } from '../WorkoutLibraryModal';
import { MonthCalendar } from '../MonthCalendar';
import type { Activity } from '../../types/intervals';
import { useActivityHistory } from '../../hooks/useActivityHistory';
import { doneEventIds, isoDay, isSession } from '../../utils/calendarMonth';

const getZoneColor = (powerRatio: number): string => {
  if (powerRatio <= 0.55) return POWER_ZONES_CONFIG[0].color;
  if (powerRatio <= 0.75) return POWER_ZONES_CONFIG[1].color;
  if (powerRatio <= 0.9) return POWER_ZONES_CONFIG[2].color;
  if (powerRatio <= 1.05) return POWER_ZONES_CONFIG[3].color;
  if (powerRatio <= 1.2) return POWER_ZONES_CONFIG[4].color;
  if (powerRatio <= 1.5) return POWER_ZONES_CONFIG[5].color;
  return POWER_ZONES_CONFIG[6].color;
};

function resolveCalendarWorkout(ev: CalendarEvent, ftp: number): ParsedWorkout {
  const fromLibrary = ev.workout_id ? findLibraryWorkout(ev.workout_id) : undefined;
  if (fromLibrary) {
    return parseZwoWorkout(workoutToZwo(fromLibrary), ftp);
  }
  return convertCalendarEventToWorkout(ev, ftp);
}

const WorkoutDetailPanel: React.FC<{ workout: ParsedWorkout; ftp: number }> = ({ workout, ftp }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  // Pointer over the chart, as a fraction of its width: a thin line, as in the activity charts.
  const [cursor, setCursor] = useState<number | null>(null);
  const [showSteps, setShowSteps] = useState(true);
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

/** Month or list, kept while an activity opened from here is shown. */
let rememberedMode: 'month' | 'list' = 'month';

interface CalendarViewProps {
  onRideWorkout?: (event: CalendarEvent) => void;
  onSelectActivity?: (activity: Activity) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({ onRideWorkout, onSelectActivity }) => {
  const { events, athlete, removePlannedWorkouts } = useApp();
  const { activities } = useActivityHistory();
  const localToday = isoDay(new Date());
  // Planned sessions an activity carried out (same day, same sport).
  const doneIds = useMemo(() => doneEventIds(activities, events, localToday), [activities, events, localToday]);
  const [mode, setModeState] = useState<'month' | 'list'>(() => rememberedMode);
  const setMode = (next: 'month' | 'list') => {
    rememberedMode = next;
    setModeState(next);
  };
  const ftp = athlete?.ftp && athlete.ftp > 0 ? Math.round(athlete.ftp) : 250;
  const [filterUpcoming, setFilterUpcoming] = useState(true);
  const [library, setLibrary] = useState<LibraryTab | null>(null);
  // Library workout whose delete choice is open.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const remove = async (ids: string[]) => {
    setConfirmId(null);
    try {
      await removePlannedWorkouts(ids);
    } catch (err) {
      console.warn('Could not remove the workout:', err);
    }
  };
  /** Sessions of the plan still to come (past ones stay as a record). */
  const upcomingOfPlan = (planId: string) =>
    events
      .filter((ev) => ev.plan_id === planId && (ev.start_date_local || '').split('T')[0] >= localToday)
      .map((ev) => String(ev.id));


  const sortedEvents = useMemo(() => {
    return [...events].sort(
      (a, b) => new Date(a.start_date_local).getTime() - new Date(b.start_date_local).getTime()
    );
  }, [events]);

  const displayedEvents = useMemo(() => {
    if (filterUpcoming) {
      return sortedEvents.filter((ev) => {
        const evDate = (ev.start_date_local || '').split('T')[0];
        return evDate >= localToday;
      });
    }
    return sortedEvents;
  }, [sortedEvents, filterUpcoming, localToday]);

  /** One calendar session, as in the list: tap to open its steps. */
  const renderEvent = (ev: CalendarEvent) => {
    const sport = getSportDetails(ev.type || 'Workout');
    const isToday = (ev.start_date_local || '').startsWith(localToday);
    const isBikeWorkout =
      !ev.type ||
      ev.type.toLowerCase().includes('ride') ||
      ev.type.toLowerCase().includes('cycle') ||
      ev.type.toLowerCase().includes('virtual') ||
      ev.category === 'WORKOUT';

    const isExpanded = expandedId === String(ev.id);
    const parsedWorkout = isExpanded && isBikeWorkout ? resolveCalendarWorkout(ev, ftp) : null;

    return (
      <div
        key={ev.id}
        onClick={isBikeWorkout ? () => setExpandedId(isExpanded ? null : String(ev.id)) : undefined}
        className={`py-6 ${isBikeWorkout ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider"
              style={{ backgroundColor: `${sport.color}18`, color: sport.color }}
            >
              {sport.label}
            </span>
            <span className="text-xs text-slate-400 font-semibold">
              {/* Day-only sessions (library, most calendars) carry midnight: no time to show. */}
              {(ev.start_date_local || '').endsWith('T00:00:00')
                ? formatDateRelative(ev.start_date_local).replace(/,?\s*\d{1,2}[:.]\d{2}(\s?[AP]M)?$/i, '')
                : formatDateRelative(ev.start_date_local)}
            </span>
            {ev.plan_name && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-slate-300">
                {ev.plan_name}
              </span>
            )}
            {ev.moving_time ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock className="w-3 h-3" />
                {formatDuration(ev.moving_time)}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {ev.load ? (
              <div className="flex items-center gap-1 text-xs font-black text-[#FC5200]">
                <Zap className="w-3.5 h-3.5" />
                <span>~{ev.load} {t('Load')}</span>
              </div>
            ) : null}
            {isBikeWorkout && (
              <span className="text-slate-400">
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            )}
          </div>
        </div>

        <h4 className="text-lg font-bold text-white mb-2">{ev.name}</h4>

        {ev.description && (
          <p className="text-xs text-slate-400 leading-relaxed max-w-3xl mb-4 whitespace-pre-line">
            {ev.description}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 text-xs">
          <div>
            {ev.completed || doneIds.has(String(ev.id)) ? (
              <span className="inline-flex items-center gap-1.5 text-[#00E5A3] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('Done as planned')}
              </span>
            ) : isSession(ev) && (ev.start_date_local || '').split('T')[0] < localToday ? (
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-bold">
                <XCircle className="w-3.5 h-3.5" />
                {t('Planned, not done')}
              </span>
            ) : isToday ? (
              <span className="inline-flex items-center gap-1.5 text-amber-400 font-bold">
                <Zap className="w-3.5 h-3.5" />
                {t('Scheduled Today')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                <Hourglass className="w-3.5 h-3.5" />
                {t('Upcoming Target')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {ev.workout_id &&
            (confirmId === String(ev.id) ? (
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={() => void remove([String(ev.id)])}
                  className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-400 text-[11px] font-bold"
                >
                  {t('Remove this one')}
                </button>
                {ev.plan_id && (
                  <button
                    type="button"
                    onClick={() => void remove(upcomingOfPlan(ev.plan_id!))}
                    className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-400 text-[11px] font-bold"
                  >
                    {t('Remove the whole plan')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmId(null)}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-400"
                >
                  {t('Cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmId(String(ev.id))}
                title={t('Remove')}
                className="p-1.5 rounded-lg text-slate-500 hover:text-red-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ))}
          {confirmId !== String(ev.id) && onRideWorkout && isBikeWorkout && (
            <button
              onClick={() => onRideWorkout(ev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#00E5A3]/15 hover:bg-[#00E5A3]/25 text-xs font-bold text-[#00E5A3] transition-all"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>{t('Ride in Studio')}</span>
            </button>
          )}
          </div>
        </div>

        {parsedWorkout && <WorkoutDetailPanel workout={parsedWorkout} ftp={ftp} />}
      </div>
    );
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header filter tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/10">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00E5A3] block mb-1">
            {t('Schedule')}
          </span>
          <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">{t('Training Plan & Workouts')}</h3>
          <p className="text-xs text-slate-400 mt-1">{t('Scheduled sessions from your Intervals.icu calendar')}</p>
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <button
              type="button"
              onClick={() => setLibrary('workouts')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#00E5A3] hover:bg-[#2df0b9] text-slate-950 text-xs font-bold transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{t('Add workout')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLibrary('plans')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#00E5A3]/40 text-[#00E5A3] hover:bg-[#00E5A3]/10 text-xs font-bold transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t('Add training plan')}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center rounded-full bg-white/5 p-0.5">
            {(['month', 'list'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-all ${
                  mode === m ? 'bg-[#00E5A3]/15 text-[#00E5A3]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m === 'month' ? t('Month') : t('List')}
              </button>
            ))}
          </div>
          {mode === 'list' && (
          <>
          <button
            onClick={() => setFilterUpcoming(true)}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-all ${
              filterUpcoming
                ? 'bg-[#00E5A3]/15 text-[#00E5A3]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t('Upcoming')}
          </button>
          <button
            onClick={() => setFilterUpcoming(false)}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-full transition-all ${
              !filterUpcoming
                ? 'bg-[#00E5A3]/15 text-[#00E5A3]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t('All (')}{events.length})
          </button>
          </>
          )}
        </div>
      </div>

      {mode === 'month' ? (
        <MonthCalendar onSelectActivity={onSelectActivity} renderPlanned={renderEvent} />
      ) : (
      /* Events Hairline List */
      <div className="divide-y divide-white/10">
        {displayedEvents.length === 0 ? (
          <div className="py-16 text-center">
            <CalendarIcon className="w-9 h-9 text-slate-500 mx-auto mb-3" />
            <h3 className="text-base font-bold text-white">{t('No workouts scheduled')}</h3>
            <p className="text-xs text-slate-400 mt-1">{t('Add a workout or a plan from the library, or plan sessions in your Intervals.icu calendar.')}</p>
          </div>
        ) : (
          displayedEvents.map(renderEvent)
        )}
      </div>
      )}

      {library && <WorkoutLibraryModal initialTab={library} onClose={() => setLibrary(null)} />}
    </div>
  );
};
