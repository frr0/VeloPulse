import React, { useCallback, useRef, useState } from 'react';

/**
 * Chart values shown in a fixed line above the plot instead of a floating tooltip card.
 *
 * Usage in a Recharts chart:
 *   const { point, chartProps } = useChartReadout<Row>(latestRow);
 *   <ChartReadout label={...} items={[...]} />
 *   <LineChart {...chartProps}> <Tooltip content={NO_TOOLTIP} cursor={READOUT_CURSOR} /> ... </LineChart>
 *
 * The Tooltip element stays (with empty content) because it draws the vertical cursor and makes
 * Recharts report the active point to onMouseMove, for the mouse and for touch.
 */

export interface ReadoutItem {
  label: string;
  value: React.ReactNode;
  color?: string;
}

export const NO_TOOLTIP = () => null;

export const READOUT_CURSOR = { stroke: 'rgba(255, 255, 255, 0.35)', strokeWidth: 1 };

interface ActiveState<T> {
  activePayload?: Array<{ payload?: T }>;
}

/** Tracks the point under the pointer; `point` falls back to `fallback` (usually the latest day). */
export function useChartReadout<T>(fallback?: T | null) {
  const [hovered, setHovered] = useState<T | null>(null);

  const onMouseMove = useCallback((state: unknown) => {
    const row = (state as ActiveState<T> | null)?.activePayload?.[0]?.payload;
    // Events without an active point (e.g. the mouse events a phone emulates after a tap) keep the
    // current day; only leaving the chart clears it.
    if (row) setHovered((prev) => (prev === row ? prev : row));
  }, []);
  // Phones emulate a mouseleave right after a tap; ignore it so the tapped day stays selected.
  const lastTouchRef = useRef(0);
  const onMouseDown = useCallback(
    (state: unknown, event?: unknown) => {
      if (typeof Touch !== 'undefined' && event instanceof Touch) lastTouchRef.current = Date.now();
      onMouseMove(state);
    },
    [onMouseMove]
  );
  const onMouseLeave = useCallback(() => {
    if (Date.now() - lastTouchRef.current < 1000) return;
    setHovered(null);
  }, []);

  return {
    point: hovered ?? fallback ?? null,
    isHovering: hovered !== null,
    // Recharts reports a finger touching down as onMouseDown, so a single tap also selects a day.
    chartProps: { onMouseMove, onMouseLeave, onMouseDown },
  };
}

/** One quiet line: the date (or time) and the values of the active point. */
export const ChartReadout: React.FC<{
  label?: React.ReactNode;
  items: ReadoutItem[];
  className?: string;
}> = ({ label, items, className = '' }) => (
  <div
    className={`flex items-baseline gap-x-4 gap-y-1 flex-wrap min-h-[20px] text-[11px] tabular-nums ${className}`}
    aria-live="off"
  >
    {label !== undefined && label !== null && label !== '' && (
      <span className="font-mono text-[#7d8291]">{label}</span>
    )}
    {items.map((item) => (
      <span key={item.label} className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
        {item.color && (
          <span className="w-2 h-2 rounded-full self-center" style={{ backgroundColor: item.color }} />
        )}
        <span className="text-[#989dab]">{item.label}</span>
        <span className="font-bold text-white">{item.value}</span>
      </span>
    ))}
  </div>
);
