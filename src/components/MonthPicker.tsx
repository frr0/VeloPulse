import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getLocale, t } from '../i18n';

export interface MonthCursor {
  year: number;
  month: number;
}

/**
 * Title of the month calendar that opens a panel to jump to any month and year:
 * the year with arrows, then the twelve months. A dot marks the months with
 * activities (`activeMonths` holds "YYYY-MM").
 */
export function MonthPicker({
  value,
  onChange,
  minYear,
  maxYear,
  activeMonths,
}: {
  value: MonthCursor;
  onChange: (next: MonthCursor) => void;
  minYear: number;
  maxYear: number;
  activeMonths: Set<string>;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(value.year);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setYear(value.year);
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

  const title = new Date(value.year, value.month, 1).toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' });
  const lo = Math.min(minYear, value.year);
  const hi = Math.max(maxYear, value.year);
  const now = new Date();
  const arrow = 'p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t('Choose month and year')}
        className="flex items-center justify-center gap-1 min-w-[10rem] px-2 py-0.5 rounded-lg text-lg font-bold text-white capitalize hover:bg-white/5"
      >
        {title}
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('Choose month and year')}
          className="absolute left-1/2 -translate-x-1/2 mt-2 w-64 bg-v-panel/95 backdrop-blur-md border border-white/15 rounded-2xl shadow-2xl z-30 p-3 animate-fadeIn"
        >
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setYear((y) => y - 1)} disabled={year <= lo} aria-label={t('Previous year')} className={arrow}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-sm font-bold text-white">{year}</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={year >= hi} aria-label={t('Next year')} className={arrow}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, m) => {
              const active = year === value.year && m === value.month;
              const current = year === now.getFullYear() && m === now.getMonth();
              const hasData = activeMonths.has(`${year}-${String(m + 1).padStart(2, '0')}`);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onChange({ year, month: m });
                    setOpen(false);
                  }}
                  className={`relative py-2 rounded-xl text-xs font-bold capitalize transition-colors ${
                    active
                      ? 'bg-v-mint/15 text-v-mint'
                      : hasData
                        ? 'text-slate-200 hover:bg-white/5 hover:text-white'
                        : 'text-slate-500 hover:bg-white/5 hover:text-white'
                  } ${current && !active ? 'ring-1 ring-white/20' : ''}`}
                >
                  {new Date(2024, m, 1).toLocaleDateString(getLocale(), { month: 'short' }).replace('.', '')}
                  {hasData && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-v-mint/70" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
