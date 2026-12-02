import React from 'react';
import { useIsMobile } from '../hooks/useIsMobile';
import { StatRow } from './StatRow';

export interface StatItem {
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  /** Colour of the left bar. */
  color: string;
  /** Colour of the number; white when omitted. */
  valueColor?: string;
  /** Colour of the sub line; grey when omitted. */
  subColor?: string;
  icon?: React.ReactNode;
  /** Makes the row a link, e.g. to the activity behind a record. */
  onClick?: () => void;
  /** Stable key when two rows share a label. */
  key?: string;
}

/**
 * The numbers above a Fitness chart, as thin rows like the ones on Today:
 * label and note on the left, the number on the right.
 */
export const StatStrip: React.FC<{
  items: StatItem[];
  className?: string;
  /** Rows with long notes (an activity name): one column on the phone, at most three on the web. */
  wide?: boolean;
}> = ({ items, className = '', wide = false }) => {
  const phone = useIsMobile();
  const cols =
    items.length >= 4 && !wide ? 'lg:grid-cols-4' : items.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2';
  return (
    <div
      className={`grid ${
        phone ? (wide ? 'grid-cols-1 gap-y-3' : 'grid-cols-2 gap-x-4 gap-y-3') : `grid-cols-1 sm:grid-cols-2 ${cols} gap-x-8 gap-y-3`
      } ${className}`}
    >
      {items.map((item) => (
        <StatRow
          key={item.key ?? item.label}
          label={item.label}
          value={
            // A word (a state, a tier) reads as a label, not as a big number.
            typeof item.value === 'string' && /[A-Za-zÀ-ÿ]{3,}/.test(item.value) ? (
              <span className="font-sans text-sm sm:text-base font-extrabold tracking-normal">{item.value}</span>
            ) : (
              item.value
            )
          }
          unit={item.unit}
          sub={item.sub}
          icon={item.icon}
          color={item.color}
          valueColor={item.valueColor}
          subColor={item.subColor}
          layout={phone ? 'stacked' : 'row'}
          onClick={item.onClick}
        />
      ))}
    </div>
  );
};
