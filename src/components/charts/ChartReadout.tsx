import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseHandlerDataParam } from 'recharts';

/**
 * Chart values shown in a fixed line above the plot instead of a floating tooltip card.
 *
 * Usage in a Recharts chart:
 *   const { point, chartProps } = useChartReadout<Row>(rows, latestRow);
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
  /** Keeps the item's place without showing it, so the line does not change shape. */
  hidden?: boolean;
}

export const NO_TOOLTIP = () => null;

export const READOUT_CURSOR = { stroke: 'rgba(255, 255, 255, 0.35)', strokeWidth: 1 };

/** The row under the pointer: Recharts reports its index in the array given to the chart. */
export function activeRow<T>(state: Partial<MouseHandlerDataParam> | null | undefined, rows: readonly T[]): T | null {
  const index = state?.activeTooltipIndex;
  if (index === null || index === undefined || index === '') return null;
  return rows[Number(index)] ?? null;
}

/**
 * Tracks the point under the pointer; `point` falls back to `fallback` (usually the latest day).
 * `rows` must be the same array passed to the chart as `data`.
 */
export function useChartReadout<T>(
  rows: readonly T[],
  fallback?: T | null,
  /** The row of the last tap, from the chart's ZoomFrame (Recharts 3 has no active point on a tap). */
  tapped?: { row: T; seq: number } | null
) {
  const [hovered, setHovered] = useState<T | null>(null);
  useEffect(() => {
    if (tapped) setHovered(tapped.row);
  }, [tapped]);

  const onMove = useCallback(
    (state: MouseHandlerDataParam) => {
      const row = activeRow(state, rows);
      // Events without an active point (e.g. the mouse events a phone emulates after a tap) keep the
      // current day; only leaving the chart clears it.
      if (row) setHovered((prev) => (prev === row ? prev : row));
    },
    [rows]
  );
  // Phones emulate a mouseleave right after a tap; ignore it so the tapped day stays selected.
  const lastTouchRef = useRef(0);
  const onTouch = useCallback(() => {
    lastTouchRef.current = Date.now();
  }, []);
  const onMouseLeave = useCallback(() => {
    if (Date.now() - lastTouchRef.current < 1000) return;
    setHovered(null);
  }, []);

  const chartProps = useMemo(
    () => ({
      onMouseMove: onMove,
      onMouseDown: onMove,
      onMouseLeave,
      onTouchStart: onTouch,
      onTouchMove: onMove,
      onTouchEnd: onTouch,
    }),
    [onMove, onMouseLeave, onTouch]
  );

  return {
    point: hovered ?? fallback ?? null,
    isHovering: hovered !== null,
    // A tap selects a day through the mouse events the phone emulates; dragging a finger through
    // onTouchMove.
    chartProps,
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
      <span
        key={item.label}
        className={`inline-flex items-baseline gap-1.5 whitespace-nowrap ${item.hidden ? 'invisible' : ''}`}
        aria-hidden={item.hidden || undefined}
      >
        {item.color && (
          <span className="w-2 h-2 rounded-full self-center" style={{ backgroundColor: item.color }} />
        )}
        <span className="text-[#989dab]">{item.label}</span>
        <span className="font-bold text-white">{item.value}</span>
      </span>
    ))}
  </div>
);
