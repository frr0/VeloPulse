import React from 'react';
import { getLang, t } from '../../i18n';
import { isoDay, rangeBounds, sameRange, type ChartRange } from '../../utils/chartRange';

export interface RangePreset {
  range: ChartRange;
  label: string;
}

const CUSTOM = 'custom';

/**
 * Period of a chart: the chart's own presets (last days or weeks, all), one
 * calendar year among the ones with data, or two days the user picks.
 */
export function RangePicker({
  presets,
  years,
  value,
  onChange,
}: {
  presets: RangePreset[];
  years: number[];
  value: ChartRange;
  onChange: (range: ChartRange) => void;
}) {
  const selectValue = value.kind === 'year' ? String(value.year) : value.kind === 'custom' ? CUSTOM : '';
  const pickFromSelect = (picked: string) => {
    if (picked === CUSTOM) {
      // Start from the period on screen, so the dates only need a nudge.
      const today = isoDay(new Date());
      const bounds = rangeBounds(value, today);
      const from = bounds.from ?? `${new Date().getFullYear()}-01-01`;
      onChange({ kind: 'custom', from, to: bounds.to && bounds.to < today ? bounds.to : today });
    } else if (picked) {
      onChange({ kind: 'year', year: Number(picked) });
    }
  };
  const pill = (active: boolean) =>
    `px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors whitespace-nowrap ${
      active ? 'bg-white/10 text-white' : 'text-v-muted-2 hover:text-white'
    }`;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-0.5 flex-wrap justify-end font-mono">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.range)}
            className={pill(sameRange(p.range, value))}
          >
            {p.label}
          </button>
        ))}
        <select
          value={selectValue}
          onChange={(e) => pickFromSelect(e.target.value)}
          aria-label={t('Period')}
          className={`${pill(selectValue !== '')} bg-transparent cursor-pointer appearance-none focus:outline-none`}
        >
          <option value="" disabled className="bg-v-card text-white">
            {t('Year')}
          </option>
          {years.map((y) => (
            <option key={y} value={String(y)} className="bg-v-card text-white">
              {y}
            </option>
          ))}
          <option value={CUSTOM} className="bg-v-card text-white">
            {t('Custom…')}
          </option>
        </select>
      </div>
      {value.kind === 'custom' && (
        <div className="flex items-center gap-1.5 text-[11px] text-v-muted-2">
          <label className="flex items-center gap-1">
            {t('From')}
            <input
              type="date"
              value={value.from}
              max={value.to}
              onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
              className="bg-white/[0.04] border border-white/10 rounded-lg px-1.5 py-0.5 font-mono text-white focus:outline-none focus:border-v-mint/60"
            />
          </label>
          <label className="flex items-center gap-1">
            {t('To')}
            <input
              type="date"
              value={value.to}
              min={value.from}
              onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
              className="bg-white/[0.04] border border-white/10 rounded-lg px-1.5 py-0.5 font-mono text-white focus:outline-none focus:border-v-mint/60"
            />
          </label>
        </div>
      )}
    </div>
  );
}

/** Presets of the daily charts: the last 14, 30, 90, 180 days, and optionally all. */
export function dayPresets(days: number[], withAll = false): RangePreset[] {
  const unit = getLang() === 'it' ? 'G' : 'D';
  const presets: RangePreset[] = days.map((d) => ({ range: { kind: 'last', days: d }, label: `${d}${unit}` }));
  if (withAll) presets.push({ range: { kind: 'all' }, label: t('ALL') });
  return presets;
}

/**
 * Presets of the weekly charts: the last N weeks, this one included. The range
 * starts in the week N-1 weeks ago, so `weeksOfRange` gives exactly N Mondays.
 */
export function weekPresets(weeks: number[]): RangePreset[] {
  return weeks.map((w) => ({ range: { kind: 'last', days: 7 * (w - 1) + 1 }, label: t(`${w}W`) }));
}
