import React, { useMemo, useState } from 'react';
import { useActivityHistory } from '../../hooks/useActivityHistory';
import { getLocale, t } from '../../i18n';
import type { Activity } from '../../types/intervals';
import { formatDateShort } from '../../utils/formatters';
import { isAndroid } from '../../utils/platform';
import { dailyLoad, lastWeeks } from '../../utils/trainingStats';
import { StatStrip } from '../StatStrip';
import { ChartSection, Segmented } from './ChartSection';

const LEVELS = [
  { max: 0, color: '#1b1d25' },
  { max: 40, color: '#0f4d3c' },
  { max: 80, color: '#0b7a5b' },
  { max: 130, color: '#04ad7f' },
  { max: Infinity, color: '#00E5A3' },
];

const levelColor = (load: number, hours: number) => {
  // A day with activities but no load (e.g. a walk) still shows as active.
  if (load <= 0) return hours > 0 ? LEVELS[1].color : LEVELS[0].color;
  return (LEVELS.find((l) => load <= l.max) ?? LEVELS[LEVELS.length - 1]).color;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Fitness: one square per day, coloured by training load, over the last 6 or 12 months. */
export const TrainingCalendar: React.FC<{ onSelectActivity?: (activity: Activity) => void }> = ({ onSelectActivity }) => {
  const { activities } = useActivityHistory();
  const [weeksOpt, setWeeksOpt] = useState<'26' | '52'>(isAndroid() ? '26' : '52');
  const [selected, setSelected] = useState<string | null>(null);

  const byDay = useMemo(() => dailyLoad(activities), [activities]);
  const today = iso(new Date());
  const weeks = useMemo(() => lastWeeks(Number(weeksOpt)), [weeksOpt]);
  const columns = useMemo(
    () =>
      weeks.map((monday) => {
        const [y, m, d] = monday.split('-').map(Number);
        return Array.from({ length: 7 }, (_, k) => iso(new Date(y, m - 1, d + k)));
      }),
    [weeks]
  );

  const days = columns.flat().filter((d) => d <= today);
  const active = days.filter((d) => (byDay.get(d)?.hours ?? 0) > 0);
  let streak = 0;
  let longest = 0;
  for (const d of days) {
    streak = (byDay.get(d)?.hours ?? 0) > 0 ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  const totalLoad = days.reduce((a, d) => a + (byDay.get(d)?.load ?? 0), 0);
  const picked = selected ? byDay.get(selected) : null;
  const monthLabel = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString(getLocale(), { month: 'short' });
  // A month's name sits over the week holding its 1st day. The first week also
  // gets the name of its month when there is room before the next one.
  const monthStarts = columns.map((col) => col.find((d) => d.endsWith('-01')) ?? null);
  const firstStart = monthStarts.findIndex((d) => d !== null);
  const columnMonth = (i: number): string | null => {
    if (monthStarts[i]) return monthLabel(monthStarts[i]!);
    if (i === 0 && (firstStart === -1 || firstStart >= 3)) return monthLabel(columns[0][6]);
    return null;
  };

  return (
    <ChartSection
      kicker={t('Consistency')}
      title={t('Training calendar')}
      description={t('Every day of the period, coloured by training load. Tap a day to see its activities.')}
      color="#00E5A3"
      controls={
        <Segmented
          options={[
            { id: '26', label: t('6 months') },
            { id: '52', label: t('12 months') },
          ]}
          value={weeksOpt}
          onChange={setWeeksOpt}
        />
      }
    >
      <StatStrip
        wide
        className="mb-4"
        items={[
          {
            key: 'days',
            label: t('Active days'),
            value: active.length,
            sub: days.length ? t('{p}% of the days', { p: Math.round((active.length / days.length) * 100) }) : undefined,
            color: '#00E5A3',
            valueColor: '#00E5A3',
          },
          { key: 'streak', label: t('Longest streak'), value: t('{n} days', { n: longest }), color: '#38BDF8' },
          { key: 'load', label: t('Total load'), value: Math.round(totalLoad).toLocaleString(getLocale()), color: '#FC5200' },
        ]}
      />

      <div className="flex gap-1.5">
        <div className="grid grid-rows-7 gap-[3px] text-[9px] text-slate-500 pt-4 shrink-0">
          {[0, 1, 2, 3, 4, 5, 6].map((k) => (
            <span key={k} className="leading-none flex items-center h-full">
              {k % 2 === 0 ? new Date(2024, 0, 1 + k).toLocaleDateString(getLocale(), { weekday: 'narrow' }) : ''}
            </span>
          ))}
        </div>
        {/* Month names and days share one width, so each name stays over its weeks. */}
        <div className="flex-1 min-w-0 max-w-[60rem]">
          <div className="grid gap-[3px] h-4" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
            {columns.map((col, i) => (
              <span key={col[0]} className="text-[9px] text-slate-500 whitespace-nowrap overflow-visible leading-none">
                {i < columns.length - 1 ? columnMonth(i) ?? '' : ''}
              </span>
            ))}
          </div>
          <div
            className="grid grid-flow-col grid-rows-7 gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
          >
            {columns.flat().map((day) => {
              const info = byDay.get(day);
              const future = day > today;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={future}
                  onClick={() => setSelected((s) => (s === day ? null : day))}
                  aria-label={`${formatDateShort(day)}: ${Math.round(info?.load ?? 0)}`}
                  title={`${formatDateShort(day)} · ${t('Load')} ${Math.round(info?.load ?? 0)}`}
                  className={`aspect-square rounded-[3px] ${future ? 'opacity-0' : ''} ${
                    selected === day ? 'ring-2 ring-white' : day === today ? 'ring-1 ring-white/50' : ''
                  }`}
                  style={{ backgroundColor: levelColor(info?.load ?? 0, info?.hours ?? 0) }}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 flex-wrap text-[10px] text-slate-400">
        <span>{t('Load per day')}</span>
        <span className="flex items-center gap-1">
          {t('Less')}
          {LEVELS.map((l) => (
            <span key={l.color} className="w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: l.color }} />
          ))}
          {t('More')}
        </span>
      </div>

      {selected && (
        <div className="mt-3 pl-3 border-l-2 border-[#00E5A3] text-xs space-y-1.5 animate-fadeIn">
          <div className="font-bold text-white">
            {new Date(`${selected}T00:00:00`).toLocaleDateString(getLocale(), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            {picked && (
              <span className="ml-2 font-mono text-slate-400">
                {t('Load')} {Math.round(picked.load)}
              </span>
            )}
          </div>
          {picked ? (
            picked.activities.map((act) => (
              <button
                key={act.id}
                type="button"
                disabled={!onSelectActivity}
                onClick={() => onSelectActivity?.(act)}
                className="block text-left text-[#38BDF8] hover:underline disabled:text-slate-300 disabled:no-underline"
              >
                {act.name || act.type}
                <span className="text-slate-500">
                  {' · '}
                  {Math.round((act.moving_time ?? 0) / 60)} min
                  {act.icu_training_load ? ` · ${Math.round(act.icu_training_load)}` : ''}
                </span>
              </button>
            ))
          ) : (
            <p className="text-slate-500">{t('Rest day')}</p>
          )}
        </div>
      )}
    </ChartSection>
  );
};
