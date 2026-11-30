import { Loader2, Mountain, Route, Trophy } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { t } from '../i18n';
import { DistanceRecord, loadActivityHistory, searchDistanceRecords } from '../services/records';
import type { Activity } from '../types/intervals';
import { formatDateShort, formatDistance, formatElevation } from '../utils/formatters';
import { RECORD_DISTANCES_KM, rideTotals } from '../utils/rideRecords';
import { formatLap, useSectionStore } from './SavedSections';
import { StatStrip } from './StatStrip';

const ACCENT = '#F59E0B';

const speedText = (metres: number, secs: number, useImperial: boolean) => {
  const kmh = (metres / secs) * 3.6;
  return useImperial ? `${(kmh * 0.621371).toFixed(1)} mph` : `${kmh.toFixed(1)} km/h`;
};

/** "Morning ride · 12 Mar 2025": what the record row says about its activity. */
const whereFrom = (activity: Activity) => {
  const date = activity.start_date_local ? formatDateShort(activity.start_date_local) : '';
  const year = activity.start_date_local ? new Date(activity.start_date_local).getFullYear() : null;
  const thisYear = new Date().getFullYear();
  return [activity.name, year && year !== thisYear ? `${date} ${year}` : date].filter(Boolean).join(' · ');
};

const Heading: React.FC<{ children: React.ReactNode; note?: React.ReactNode }> = ({ children, note }) => (
  <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
    <h5 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{children}</h5>
    {note}
  </div>
);

/** Fitness page: best times over set distances, the longest ride, the most climbing and the km of every year. */
export const RecordsPanel: React.FC<{ onSelectActivity?: (activity: Activity) => void }> = ({ onSelectActivity }) => {
  const { activities, useImperial } = useApp();
  const { search } = useSectionStore();
  const [history, setHistory] = useState<Activity[] | null>(null);
  const [records, setRecords] = useState<DistanceRecord[]>([]);
  const [progress, setProgress] = useState<{ checked: number; total: number } | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    loadActivityHistory(activities, search).then((list) => !cancelled && setHistory(list));
    return () => {
      cancelled = true;
    };
  }, [activities, search]);

  useEffect(() => {
    if (!history) return;
    const controller = new AbortController();
    setDone(false);
    searchDistanceRecords(
      history,
      search,
      (found, checked, total) => {
        setRecords(found);
        setProgress({ checked, total });
      },
      controller.signal
    )
      .catch((err) => console.warn('Could not compute the speed records:', err))
      .finally(() => {
        if (!controller.signal.aborted) setDone(true);
      });
    return () => controller.abort();
  }, [history, search]);

  const totals = useMemo(() => rideTotals(history ?? activities), [history, activities]);
  const open = (activity: Activity) => (onSelectActivity ? () => onSelectActivity(activity) : undefined);
  const thisYear = new Date().getFullYear();
  const yearKm = totals.years.find((y) => y.year === thisYear)?.km ?? 0;
  const byKm = new Map(records.map((r) => [r.km, r]));

  const kmText = (km: number) =>
    useImperial ? `${Math.round(km * 0.621371).toLocaleString()}` : `${Math.round(km).toLocaleString()}`;
  const kmUnit = useImperial ? 'mi' : 'km';

  return (
    <div className="py-5 border-t border-white/10 space-y-7">
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] mb-1" style={{ color: ACCENT }}>
          {t('Records')}
        </h4>
        <p className="text-xs text-[#989dab]">
          {t('Your best rides of all time. Click a record to open its activity.')}
        </p>
      </div>

      <StatStrip
        wide
        items={[
          {
            label: t('Longest ride'),
            value: totals.longest ? formatDistance(totals.longest.distance, useImperial) : '--',
            sub: totals.longest ? whereFrom(totals.longest) : t('No data'),
            icon: <Route className="w-4 h-4" />,
            color: '#38BDF8',
            onClick: totals.longest ? open(totals.longest) : undefined,
          },
          {
            label: t('Most climbing'),
            value: totals.mostClimbing ? formatElevation(totals.mostClimbing.total_elevation_gain, useImperial) : '--',
            valueColor: '#6DD58C',
            sub: totals.mostClimbing ? whereFrom(totals.mostClimbing) : t('No data'),
            icon: <Mountain className="w-4 h-4" />,
            color: '#6DD58C',
            onClick: totals.mostClimbing ? open(totals.mostClimbing) : undefined,
          },
          {
            label: t('This year'),
            value: kmText(yearKm),
            unit: kmUnit,
            sub: t('{n} rides', { n: totals.years.find((y) => y.year === thisYear)?.rides ?? 0 }),
            icon: <Trophy className="w-4 h-4" />,
            color: ACCENT,
          },
        ]}
      />

      <div>
        <Heading
          note={
            !done && progress && progress.total > 0 ? (
              <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {t('Reading your rides')} {progress.checked}/{progress.total}
              </span>
            ) : undefined
          }
        >
          {t('Best times by distance')}
        </Heading>
        {done && records.length === 0 ? (
          <p className="text-xs text-slate-500">
            {t('No records yet. Only outdoor rides with a recorded GPS track count.')}
          </p>
        ) : (
          <StatStrip
            wide
            items={RECORD_DISTANCES_KM.filter((km) => byKm.has(km) || !done).map((km) => {
              const record = byKm.get(km);
              return {
                key: `d${km}`,
                label: useImperial ? `${(km * 0.621371).toFixed(1)} mi` : `${km} km`,
                value: record ? formatLap(record.secs) : '--',
                sub: record
                  ? `${speedText(km * 1000, record.secs, useImperial)} · ${whereFrom(record.activity)}`
                  : t('Searching...'),
                color: ACCENT,
                onClick: record ? open(record.activity) : undefined,
              };
            })}
          />
        )}
      </div>

      {totals.years.length > 0 && (
        <div>
          <Heading>{t('Distance per year')}</Heading>
          <StatStrip
            items={totals.years.map((y) => ({
              key: `y${y.year}`,
              label: String(y.year),
              value: kmText(y.km),
              unit: kmUnit,
              sub: t('{n} rides', { n: y.rides }),
              color: y.year === thisYear ? ACCENT : '#64748B',
            }))}
          />
        </div>
      )}
    </div>
  );
};
