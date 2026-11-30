import React from 'react';

interface StatRowProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  color: string;
  /** Colour of the number; white when omitted. */
  valueColor?: string;
  /** Colour of the sub line; grey when omitted. */
  subColor?: string;
  onClick?: () => void;
  /** 'lg' matches the Fitness / Fatigue / Form rows of the phone Today page. */
  size?: 'md' | 'lg';
}

// One metric on a single thin row: label and note on the left, the number on the right.
export const StatRow: React.FC<StatRowProps> = ({
  label,
  value,
  unit,
  sub,
  icon,
  color,
  valueColor,
  subColor,
  onClick,
  size = 'md',
}) => (
  <div
    onClick={onClick}
    className={`pl-3 pr-1 border-l-2 flex items-center justify-between gap-3 ${
      onClick ? 'cursor-pointer group hover:bg-white/[0.03] rounded-r-lg' : ''
    }`}
    style={{ borderLeftColor: `${color}99` }}
  >
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        {icon && (
          <span className="shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5" style={{ color }}>
            {icon}
          </span>
        )}
        <span className="text-[10px] font-bold text-[#989dab] uppercase tracking-[0.12em] truncate group-hover:text-white transition-colors">
          {label}
        </span>
      </div>
      {sub && (
        <span
          className="block text-[11px] leading-tight mt-0.5 truncate"
          style={{ color: subColor ?? '#7c8191' }}
        >
          {sub}
        </span>
      )}
    </div>
    <span
      className={`shrink-0 font-black font-mono tracking-tight leading-none tabular-nums ${
        size === 'lg' ? 'text-3xl' : 'text-2xl'
      }`}
      style={{ color: valueColor ?? '#fff' }}
    >
      {value}
      {unit && <span className="text-xs font-bold text-[#989dab] ml-1 tracking-normal">{unit}</span>}
    </span>
  </div>
);
