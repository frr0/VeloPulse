import React from 'react';

/** The frame of a Fitness chart: kicker, title, description and controls on the right. */
export const ChartSection: React.FC<{
  kicker: string;
  title: string;
  description?: React.ReactNode;
  color: string;
  controls?: React.ReactNode;
  children: React.ReactNode;
}> = ({ kicker, title, description, color, controls, children }) => (
  <div className="border-y border-white/10 py-5 sm:py-6">
    <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
      <div className="min-w-0">
        <span className="text-[11px] font-bold tracking-[0.14em] uppercase" style={{ color }}>
          {kicker}
        </span>
        <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1">{title}</h3>
        {description && <p className="text-xs text-[#7d8291] mt-1 max-w-2xl">{description}</p>}
      </div>
      {controls && <div className="flex items-center gap-2 flex-wrap">{controls}</div>}
    </div>
    {children}
  </div>
);

/** A row of small toggle buttons. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  mono = false,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  mono?: boolean;
}) {
  return (
    <div className={`flex items-center gap-0.5 ${mono ? 'font-mono' : ''}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors whitespace-nowrap ${
            value === o.id ? 'bg-white/10 text-white' : 'text-[#7d8291] hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A small empty-state line inside a chart frame. */
export const ChartEmpty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="py-8 text-center text-xs text-slate-500">{children}</p>
);
