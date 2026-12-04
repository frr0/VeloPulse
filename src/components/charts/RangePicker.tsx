import { Calendar, ChevronDown } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getLang, getLocale, t } from '../../i18n';
import { isoDay, rangeBounds, sameRange, type ChartRange } from '../../utils/chartRange';

export interface RangePreset {
  range: ChartRange;
  label: string;
}

const dayLabel = (day: string, withYear: boolean) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(getLocale(), {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });

/** "8 giu – 4 dic 2026", or with both years when they differ. */
const customLabel = (from: string, to: string) =>
  `${dayLabel(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dayLabel(to, true)}`;

/**
 * Period of a chart: the chart's own presets (last days or weeks, all), one
 * calendar year among the ones with data, or two days the user picks. Years and
 * days sit in a panel opened from the last pill.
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
  const [open, setOpen] = useState(false);
  const today = isoDay(new Date());
  const bounds = rangeBounds(value, today);
  // The days in the panel start from the period on screen.
  const [from, setFrom] = useState(bounds.from ?? `${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(bounds.to && bounds.to < today ? bounds.to : today);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const b = rangeBounds(value, today);
    setFrom(b.from ?? `${new Date().getFullYear()}-01-01`);
    setTo(b.to && b.to < today ? b.to : today);
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pick = (range: ChartRange) => {
    onChange(range);
    setOpen(false);
  };
  const pill = (active: boolean) =>
    `px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors whitespace-nowrap ${
      active ? 'bg-white/10 text-white' : 'text-v-muted-2 hover:text-white'
    }`;
  const panelActive = value.kind === 'year' || value.kind === 'custom';
  const panelLabel =
    value.kind === 'year' ? String(value.year) : value.kind === 'custom' ? customLabel(bounds.from!, bounds.to!) : t('Period');
  const dateInput =
    'w-full bg-white/[0.04] border border-white/10 rounded-lg px-2 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-v-mint/60';

  return (
    <div className="flex items-center gap-0.5 flex-wrap justify-end font-mono">
      {presets.map((p) => (
        <button key={p.label} type="button" onClick={() => onChange(p.range)} className={pill(sameRange(p.range, value))}>
          {p.label}
        </button>
      ))}
      <div className="relative" ref={boxRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`${pill(panelActive)} flex items-center gap-1 font-sans`}
        >
          <Calendar className="w-3 h-3" />
          {panelLabel}
          <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div
            role="dialog"
            aria-label={t('Period')}
            className="absolute right-0 mt-2 w-64 bg-v-panel/95 backdrop-blur-md border border-white/15 rounded-2xl shadow-2xl z-30 p-3 space-y-3 font-sans animate-fadeIn"
          >
            {years.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">{t('Year')}</div>
                <div className="grid grid-cols-3 gap-1">
                  {years.map((y) => {
                    const active = value.kind === 'year' && value.year === y;
                    return (
                      <button
                        key={y}
                        type="button"
                        onClick={() => pick({ kind: 'year', year: y })}
                        className={`py-1.5 rounded-xl text-xs font-bold font-mono transition-colors ${
                          active ? 'bg-v-mint/15 text-v-mint' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {y}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className={years.length > 0 ? 'pt-3 border-t border-white/10' : ''}>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">{t('Custom period')}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] text-slate-400 space-y-1">
                  <span className="block">{t('From')}</span>
                  <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className={dateInput} />
                </label>
                <label className="text-[10px] text-slate-400 space-y-1">
                  <span className="block">{t('To')}</span>
                  <input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className={dateInput} />
                </label>
              </div>
              <button
                type="button"
                onClick={() => pick({ kind: 'custom', from, to })}
                className="mt-2 w-full py-1.5 rounded-xl bg-v-mint/15 hover:bg-v-mint/25 text-v-mint text-xs font-bold transition-colors"
              >
                {t('Show')}
              </button>
            </div>
          </div>
        )}
      </div>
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
