import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';

/**
 * Range zoom for the Fitness charts, with the same gestures as the activity charts:
 * - mouse: drag across the chart to zoom, double-click to reset;
 * - touch: double-tap and drag to zoom, double-tap without dragging to reset.
 *
 * Usage:
 *   const zoom = useChartZoom(rows);
 *   <ZoomFrame zoom={zoom} className="w-full h-[240px]">
 *     <ResponsiveContainer> <LineChart data={zoom.rows}> ... </ResponsiveContainer>
 *   </ZoomFrame>
 *
 * The plot area is read from the chart's own clip rectangle, so it works whatever
 * the axis widths and margins. A zoom is a slice of the rows: every series, the
 * readout and the axes follow without further code.
 */

const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_PX = 36;
const MIN_DRAG_PX = 6;

export interface ChartZoom<T> {
  rows: T[];
  /** For a numeric x axis: the domain to give the XAxis (follows the zoom). */
  xDomain: [number, number] | undefined;
  isZoomed: boolean;
  reset: () => void;
  /**
   * The row under the last single tap. Recharts 3 does not activate a point on a
   * tap, so the readout takes it from here (`seq` tells two taps on one row apart).
   */
  tapped: { row: T; seq: number } | null;
  /** Internal: wiring for ZoomFrame. */
  frame: {
    setElement: (el: HTMLDivElement | null) => void;
    band: { left: number; width: number; top: number; height: number } | null;
    tapCursor: { x: number; top: number; height: number } | null;
  };
}

/** A cheap fingerprint, so a new range (14/30/90 days...) drops the zoom but a re-render does not. */
function signatureOf(rows: unknown[]): string {
  const key = (row: unknown) => {
    if (row && typeof row === 'object') {
      const first = Object.values(row as Record<string, unknown>)[0];
      return String(first);
    }
    return String(row);
  };
  return rows.length === 0 ? '0' : `${rows.length}|${key(rows[0])}|${key(rows[rows.length - 1])}`;
}

/**
 * @param band true for bar charts, where each row owns a slot of the width;
 *             false for lines and areas, where rows sit on points from edge to edge.
 */
export interface ChartZoomOptions<T> {
  /** Bar charts: each row owns a slot of the width (category axis). */
  band?: boolean;
  /**
   * Numeric x axis: where each row sits, the full domain when not zoomed and
   * whether the axis is logarithmic. Without it rows are evenly spaced.
   */
  numericX?: { value: (row: T) => number; domain?: [number, number]; log?: boolean };
}

export function useChartZoom<T>(allRows: T[], options: ChartZoomOptions<T> = {}): ChartZoom<T> {
  const band = Boolean(options.band);
  const numericX = options.numericX;
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [dragBox, setDragBox] = useState<ChartZoom<T>['frame']['band']>(null);
  const [tapCursor, setTapCursor] = useState<ChartZoom<T>['frame']['tapCursor']>(null);
  const [tapped, setTapped] = useState<ChartZoom<T>['tapped']>(null);

  const signature = signatureOf(allRows);
  useEffect(() => setRange(null), [signature]);
  useEffect(() => setTapCursor(null), [range, signature]);

  const rows = useMemo(
    () => (range ? allRows.slice(range.start, range.end + 1) : allRows),
    [allRows, range]
  );
  const reset = useCallback(() => setRange(null), []);

  const xDomain = useMemo<[number, number] | undefined>(() => {
    if (!numericX) return undefined;
    if (!range && numericX.domain) return numericX.domain;
    if (rows.length === 0) return numericX.domain;
    return [numericX.value(rows[0]), numericX.value(rows[rows.length - 1])];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- numericX is usually an inline object
  }, [rows, range, numericX?.domain?.[0], numericX?.domain?.[1]]);

  // Latest values for the listeners, which are attached once per element.
  const live = useRef({ rows, range, band, numericX, xDomain });
  live.current = { rows, range, band, numericX, xDomain };

  useEffect(() => {
    if (!element) return;
    let lastTouch = 0;
    const recentTouch = () => Date.now() - lastTouch < 800;
    let drag: { startX: number; x: number; moved: boolean } | null = null;
    let lastTap: { time: number; x: number; y: number } | null = null;
    let touchStart: { time: number; x: number; y: number } | null = null;

    /** The plot rectangle relative to the frame, from the chart's clip path. */
    const plot = () => {
      const frameRect = element.getBoundingClientRect();
      const svg = element.querySelector('svg.recharts-surface');
      const clip = svg?.querySelector('defs clipPath rect');
      if (!svg || !clip) return { left: 0, top: 0, width: frameRect.width, height: frameRect.height };
      const svgRect = svg.getBoundingClientRect();
      const num = (name: string) => Number(clip.getAttribute(name)) || 0;
      return {
        left: svgRect.left - frameRect.left + num('x'),
        top: svgRect.top - frameRect.top + num('y'),
        width: Math.max(1, num('width')),
        height: Math.max(1, num('height')),
      };
    };
    const localX = (clientX: number) => {
      const p = plot();
      const x = clientX - element.getBoundingClientRect().left;
      return Math.max(p.left, Math.min(p.left + p.width, x));
    };
    const indexAt = (x: number) => {
      const p = plot();
      const { rows: visible, numericX: nx, xDomain: dom } = live.current;
      const n = visible.length;
      const frac = Math.max(0, Math.min(1, (x - p.left) / p.width));
      if (nx && dom) {
        const f = (v: number) => (nx.log ? Math.log(Math.max(v, 1e-9)) : v);
        const target = f(dom[0]) + frac * (f(dom[1]) - f(dom[0]));
        let best = 0;
        for (let k = 1; k < n; k++) {
          if (Math.abs(f(nx.value(visible[k])) - target) < Math.abs(f(nx.value(visible[best])) - target)) best = k;
        }
        return best;
      }
      const i = live.current.band ? Math.floor(frac * n) : Math.round(frac * (n - 1));
      return Math.max(0, Math.min(n - 1, i));
    };
    const xForIndex = (idx: number, p: { left: number; width: number }) => {
      const { rows: visible, numericX: nx, xDomain: dom } = live.current;
      const n = visible.length;
      if (n <= 1) return p.left + p.width / 2;
      if (nx && dom) {
        const f = (v: number) => (nx.log ? Math.log(Math.max(v, 1e-9)) : v);
        const span = f(dom[1]) - f(dom[0]);
        const frac = span !== 0 ? Math.max(0, Math.min(1, (f(nx.value(visible[idx])) - f(dom[0])) / span)) : 0;
        return p.left + frac * p.width;
      }
      return p.left + (idx / (n - 1)) * p.width;
    };
    const showBox = (a: number, b: number) => {
      const p = plot();
      setDragBox({ left: Math.min(a, b), width: Math.abs(b - a), top: p.top, height: p.height });
    };
    const commit = (a: number, b: number) => {
      setDragBox(null);
      const i0 = indexAt(Math.min(a, b));
      const i1 = indexAt(Math.max(a, b));
      if (i1 - i0 < 1) return;
      const offset = live.current.range?.start ?? 0;
      setRange({ start: offset + i0, end: offset + i1 });
    };

    // Mouse
    const onReset = (e: Event) => (e.target as Element | null)?.closest?.('[data-zoom-reset]') != null;
    const onMouseDown = (e: MouseEvent) => {
      if (onReset(e)) return;
      if (e.button !== 0 || recentTouch() || live.current.rows.length < 3) return;
      const x = localX(e.clientX);
      drag = { startX: x, x, moved: false };
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!drag) return;
      drag.x = localX(e.clientX);
      if (Math.abs(drag.x - drag.startX) > MIN_DRAG_PX) drag.moved = true;
      if (drag.moved) showBox(drag.startX, drag.x);
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (drag?.moved) commit(drag.startX, drag.x);
      drag = null;
    };
    const onElementMouseMove = () => {
      if (!recentTouch()) setTapCursor((prev) => (prev === null ? prev : null));
    };
    const onDoubleClick = () => {
      if (!recentTouch()) setRange(null);
    };

    // Touch
    const onTouchStart = (e: TouchEvent) => {
      lastTouch = Date.now();
      if (onReset(e)) return;
      if (e.touches.length !== 1) {
        drag = null;
        setDragBox(null);
        return;
      }
      const touch = e.touches[0];
      const now = Date.now();
      touchStart = { time: now, x: touch.clientX, y: touch.clientY };
      if (
        lastTap &&
        now - lastTap.time < DOUBLE_TAP_MS &&
        Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < DOUBLE_TAP_PX
      ) {
        e.preventDefault();
        lastTap = null;
        const x = localX(touch.clientX);
        drag = { startX: x, x, moved: false };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      lastTouch = Date.now();
      setTapCursor((prev) => (prev === null ? prev : null));
      if (!drag || e.touches.length !== 1) return;
      e.preventDefault();
      drag.x = localX(e.touches[0].clientX);
      if (Math.abs(drag.x - drag.startX) > 4) drag.moved = true;
      if (drag.moved) showBox(drag.startX, drag.x);
    };
    const onTouchEnd = (e: TouchEvent) => {
      lastTouch = Date.now();
      if (drag) {
        e.preventDefault();
        if (drag.moved) commit(drag.startX, drag.x);
        else setRange(null);
        drag = null;
        return;
      }
      const touch = e.changedTouches[0];
      lastTap =
        touchStart &&
        touch &&
        Date.now() - touchStart.time < 250 &&
        Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y) < 10
          ? { time: Date.now(), x: touch.clientX, y: touch.clientY }
          : null;
      touchStart = null;
      // A single tap shows the values of that day in the readout and places the vertical cursor line
      // on line/area charts (Recharts 3 only moves its tooltip cursor on move events, not taps).
      if (lastTap && live.current.rows.length > 0) {
        const idx = indexAt(localX(lastTap.x));
        const row = live.current.rows[idx];
        if (row !== undefined) {
          setTapped({ row, seq: lastTap.time });
          if (!live.current.band) {
            const p = plot();
            setTapCursor({ x: xForIndex(idx, p), top: p.top, height: p.height });
          }
        }
      }
    };
    const onTouchCancel = () => {
      drag = null;
      touchStart = null;
      setDragBox(null);
    };

    element.addEventListener('mousedown', onMouseDown);
    element.addEventListener('mousemove', onElementMouseMove);
    element.addEventListener('dblclick', onDoubleClick);
    element.addEventListener('touchstart', onTouchStart, { passive: false });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd, { passive: false });
    element.addEventListener('touchcancel', onTouchCancel);
    return () => {
      element.removeEventListener('mousedown', onMouseDown);
      element.removeEventListener('mousemove', onElementMouseMove);
      element.removeEventListener('dblclick', onDoubleClick);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [element]);

  return {
    rows,
    xDomain,
    isZoomed: range !== null,
    reset,
    tapped,
    frame: { setElement, band: dragBox, tapCursor },
  };
}

/** The chart's box: catches the gestures, draws the orange band and the reset button. */
export const ZoomFrame: React.FC<{
  zoom: ChartZoom<unknown>;
  className?: string;
  children: React.ReactNode;
}> = ({ zoom, className = '', children }) => (
  <div
    ref={zoom.frame.setElement}
    className={`relative select-none ${zoom.frame.tapCursor ? '[&_.recharts-tooltip-cursor]:opacity-0' : ''} ${className}`}
  >
    {children}
    {zoom.frame.tapCursor && !zoom.frame.band && (
      <div
        className="pointer-events-none absolute w-px bg-white/35 z-10"
        style={{
          left: `${zoom.frame.tapCursor.x}px`,
          top: `${zoom.frame.tapCursor.top}px`,
          height: `${zoom.frame.tapCursor.height}px`,
        }}
      />
    )}
    {zoom.frame.band && (
      <div
        className="absolute pointer-events-none bg-[#FC5200]/15 border-x border-[#FC5200]/70"
        style={zoom.frame.band}
      />
    )}
    {zoom.isZoomed && (
      <button
        type="button"
        onClick={zoom.reset}
        data-zoom-reset
        className="absolute top-0 right-1 z-10 px-2.5 py-0.5 rounded-full bg-[#FC5200]/15 hover:bg-[#FC5200]/25 text-[#FC5200] font-bold text-[10px] transition-colors"
      >
        {t('Reset Zoom')}
      </button>
    )}
  </div>
);
