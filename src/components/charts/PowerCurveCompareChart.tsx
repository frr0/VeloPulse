import { ChevronDown } from 'lucide-react';
import { formatDateShort } from '../../utils/formatters';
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
}> = ({ value, options, onChange, color, label }) => {
  // A period not in the list is one the user picked day by day: `r.<from>.<to>`.
  const custom = /^r\.(\d{4}-\d{2}-\d{2})\.(\d{4}-\d{2}-\d{2})$/.exec(value);
  const isCustom = Boolean(custom) && !options.some((o) => o.id === value);
  const today = new Date().toISOString().slice(0, 10);
  const pick = (id: string) => {
    if (id !== CUSTOM_PERIOD) return onChange(id);
    const year = new Date().getFullYear();
    onChange(`r.${year}-01-01.${today}`);
  };
  const setDay = (which: 'from' | 'to', day: string) => {
    if (!day || !custom) return;
    const [from, to] = which === 'from' ? [day, custom[2]] : [custom[1], day];
    onChange(`r.${from <= to ? from : to}.${from <= to ? to : from}`);
  };
  const dateInput =
    'bg-white/[0.04] border border-white/10 rounded-lg px-1.5 py-0.5 font-mono text-[11px] text-white focus:outline-none';
  return (
    <div className="flex flex-col items-start gap-1.5">
      <label className="relative flex items-center">
        <span className="absolute left-3 w-2 h-2 rounded-full pointer-events-none" style={{ backgroundColor: color }} />
        <select
          value={isCustom ? CUSTOM_PERIOD : value}
          onChange={(e) => pick(e.target.value)}
          aria-label={label}
          className="appearance-none pl-7 pr-8 py-1.5 rounded-full border border-white/10 bg-v-panel hover:border-white/25 text-xs font-bold text-white outline-none cursor-pointer"
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
          <option value={CUSTOM_PERIOD}>{t('Custom…')}</option>
        </select>
        <ChevronDown className="absolute right-2.5 w-4 h-4 text-slate-400 pointer-events-none" />
      </label>
      {isCustom && custom && (
        <div className="flex items-center gap-1.5 text-[11px] text-v-muted-2">
          <label className="flex items-center gap-1">
            {t('From')}
            <input type="date" value={custom[1]} max={custom[2]} onChange={(e) => setDay('from', e.target.value)} className={dateInput} />
          </label>
          <label className="flex items-center gap-1">
            {t('To')}
            <input type="date" value={custom[2]} min={custom[1]} onChange={(e) => setDay('to', e.target.value)} className={dateInput} />
          </label>
        </div>
      )}
    </div>
  );
};

const CUSTOM_PERIOD = 'custom';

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
  const label = (id: string) => {
    const known = options.find((o) => o.id === id)?.label;
    if (known) return known;
    const custom = /^r\.(\d{4}-\d{2}-\d{2})\.(\d{4}-\d{2}-\d{2})$/.exec(id);
    return custom ? `${formatDateShort(custom[1])} – ${formatDateShort(custom[2])}` : id;
  };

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
