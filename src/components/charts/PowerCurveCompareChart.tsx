import { ChevronDown } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useActivityHistory } from '../../hooks/useActivityHistory';
import { usePowerCurveFor } from '../../hooks/usePowerCurveFor';
import { t } from '../../i18n';
import { isRide } from '../../utils/rideRecords';
import { ChartEmpty, ChartSection } from './ChartSection';
import { TwoCurveChart } from './TwoCurveChart';

const A_COLOR = '#FC5200';
const B_COLOR = '#38BDF8';

const PeriodSelect: React.FC<{
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  color: string;
  label: string;
}> = ({ value, options, onChange, color, label }) => (
  <label className="relative flex items-center">
    <span className="absolute left-3 w-2 h-2 rounded-full pointer-events-none" style={{ backgroundColor: color }} />
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="appearance-none pl-7 pr-8 py-1.5 rounded-full border border-white/10 bg-[#11131b] hover:border-white/25 text-xs font-bold text-white outline-none cursor-pointer"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
    <ChevronDown className="absolute right-2.5 w-4 h-4 text-slate-400 pointer-events-none" />
  </label>
);

/** Fitness: the power curve of two periods on one chart (this year against last year by default). */
export const PowerCurveCompareChart: React.FC = () => {
  const { activities } = useActivityHistory();
  const thisYear = new Date().getFullYear();

  const options = useMemo(() => {
    const years = new Set<number>([thisYear, thisYear - 1]);
    for (const act of activities) {
      if (isRide(act.type) && act.start_date_local) years.add(Number(act.start_date_local.slice(0, 4)));
    }
    return [
      { id: '42d', label: t('Last 42 days') },
      { id: '90d', label: t('Last 90 days') },
      ...[...years]
        .filter((y) => y > 1990)
        .sort((x, y) => y - x)
        .map((y) => ({ id: `r.${y}-01-01.${y}-12-31`, label: String(y) })),
      { id: 'all', label: t('All time') },
    ];
  }, [activities, thisYear]);

  const [aId, setAId] = useState(`r.${thisYear}-01-01.${thisYear}-12-31`);
  const [bId, setBId] = useState(`r.${thisYear - 1}-01-01.${thisYear - 1}-12-31`);
  const a = usePowerCurveFor(aId);
  const b = usePowerCurveFor(bId);
  const label = (id: string) => options.find((o) => o.id === id)?.label ?? id;

  const loading = a.loading || b.loading;
  const ready = a.series && b.series && a.series.samples.length > 1 && b.series.samples.length > 1;

  return (
    <ChartSection
      kicker={t('Power')}
      title={t('Power curve: period against period')}
      description={t('Your best power for every duration in two periods. The difference shows where you gained or lost.')}
      color={A_COLOR}
      controls={
        <>
          <PeriodSelect value={aId} options={options} onChange={setAId} color={A_COLOR} label={t('First period')} />
          <span className="text-[11px] text-slate-500">{t('vs')}</span>
          <PeriodSelect value={bId} options={options} onChange={setBId} color={B_COLOR} label={t('Second period')} />
        </>
      }
    >
      {loading ? (
        <ChartEmpty>{t('Loading the power curves from Intervals.icu...')}</ChartEmpty>
      ) : !ready ? (
        <ChartEmpty>
          {a.failed || b.failed
            ? t('Intervals.icu did not send the power curve. Try again later.')
            : t('No power data in {period}.', { period: !a.series || a.series.samples.length < 2 ? label(aId) : label(bId) })}
        </ChartEmpty>
      ) : (
        <TwoCurveChart
          a={{ label: label(aId), color: A_COLOR, samples: a.series!.samples }}
          b={{ label: label(bId), color: B_COLOR, samples: b.series!.samples, dashed: true }}
        />
      )}
    </ChartSection>
  );
};
