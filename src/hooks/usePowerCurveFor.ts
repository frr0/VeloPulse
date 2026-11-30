import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPowerCurveFor } from '../services/intervals/api';
import { SIMULATED_DEMO_POWER_CURVE } from '../services/intervals/mockData';
import type { PowerCurveSeries } from '../types/intervals';

export interface PowerCurveState {
  series: PowerCurveSeries | null;
  loading: boolean;
  failed: boolean;
}

/** The demo has two simulated curves: recent periods and this year get the recent one, the rest the season one. */
function demoCurve(curveId: string): PowerCurveSeries | null {
  const demo = SIMULATED_DEMO_POWER_CURVE;
  if (curveId === 'all') return demo.season;
  const year = new Date().getFullYear();
  if (/^\d+d$/.test(curveId) || curveId.startsWith(`r.${year}-`)) return demo.recent;
  return demo.season;
}

/**
 * One Intervals.icu power curve for a period (`all`, `42d`, `r.2025-01-01.2025-12-31`),
 * with the ride behind every point. null curveId: nothing is loaded.
 */
export function usePowerCurveFor(curveId: string | null): PowerCurveState {
  const { credentials, athlete } = useApp();
  const [state, setState] = useState<PowerCurveState>({ series: null, loading: curveId !== null, failed: false });

  useEffect(() => {
    let cancelled = false;
    if (curveId === null) {
      setState({ series: null, loading: false, failed: false });
      return;
    }
    setState({ series: null, loading: true, failed: false });
    if (credentials?.isDemo) {
      setState({ series: demoCurve(curveId), loading: false, failed: false });
      return;
    }
    if (!credentials?.apiKey) {
      setState({ series: null, loading: false, failed: false });
      return;
    }
    getPowerCurveFor(credentials.apiKey, credentials.athleteId, curveId, athlete?.weight ?? null)
      .then((series) => !cancelled && setState({ series, loading: false, failed: false }))
      .catch((err) => {
        console.warn('Could not load the power curve', curveId, err);
        if (!cancelled) setState({ series: null, loading: false, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [credentials, athlete?.weight, curveId]);

  return state;
}
