import { afterEach, describe, expect, it, vi } from 'vitest';

/** Fake query builder: records what was selected and written, answers with `rows`. */
const db = vi.hoisted(() => ({
  rows: {} as Record<string, any>,
  selects: [] as Array<[string, string]>,
  writes: [] as Array<[string, any]>,
}));

vi.mock('../../services/supabase/client', () => {
  const from = (table: string) => {
    const builder: any = new Proxy(
      {},
      {
        get: (_target, name: string) => {
          if (name === 'then') {
            return (resolve: (v: unknown) => void) => resolve({ data: db.rows[table] ?? null, error: null });
          }
          return (...args: any[]) => {
            if (name === 'select') db.selects.push([table, args[0]]);
            if (name === 'upsert') db.writes.push([table, args[0]]);
            return builder;
          };
        },
      }
    );
    return builder;
  };
  return { supabase: { from }, isSupabaseConfigured: true };
});
vi.mock('../../services/auth', () => ({ getAccessToken: async () => 'jwt' }));

import { loadUserBundle, saveVelobergActivityToDatabase } from '../../services/supabase/database';
import { dedupeActivities, streamRefs } from '../../services/localWorkouts';
import { decodePolyline, encodePolyline } from '../polyline';
import { estimateCriticalPower } from '../criticalPower';

afterEach(() => {
  db.rows = {};
  db.selects = [];
  db.writes = [];
  vi.unstubAllGlobals();
});

describe('loadUserBundle', () => {
  it('never selects every column or the whole activity raw_data', async () => {
    await loadUserBundle('u1');
    for (const [table, columns] of db.selects) {
      if (table !== 'profiles') expect(columns, table).not.toBe('*');
    }
    const activities = db.selects.find(([table]) => table === 'activities')![1].split(',');
    expect(activities).not.toContain('raw_data');
    expect(activities.join()).not.toContain('velopulse_streams');
    expect(activities).toContain('icu_zone_times:raw_data->icu_zone_times');
  });

  it('keeps zone times, CTL/ATL and the power curve', async () => {
    const samples = [
      { secs: 180, watts: 330, wkg: null },
      { secs: 600, watts: 285, wkg: null },
      { secs: 1200, watts: 270, wkg: null },
    ];
    db.rows = {
      activities: [
        {
          external_id: 'i1',
          provider: 'intervals',
          name: 'Ride',
          type: 'Ride',
          start_date_local: '2026-11-01T08:00:00',
          training_load: '80',
          icu_zone_times: [1, 2, 3],
          icu_latlng: null,
          velopulse_streams: [{ type: 'watts' }],
        },
      ],
      wellness: [{ date: '2026-11-01', ctl: '55.5', atl: '61', raw_data: { sportInfo: [{ type: 'Ride' }] } }],
      power_curves: { recent: { id: '42d', label: 'Recent 42D', samples }, season: null, weight_kg: '70' },
    };
    const bundle = await loadUserBundle('u1');
    expect(bundle.activityRows).toBe(1);
    expect(bundle.activities[0]).toMatchObject({ id: 'i1', icu_training_load: 80, icu_zone_times: [1, 2, 3] });
    expect(bundle.activities[0]).not.toHaveProperty('velopulse_streams');
    expect(bundle.activities[0]).not.toHaveProperty('icu_latlng');
    expect(bundle.wellness[0]).toMatchObject({ ctl: 55.5, atl: 61, sportInfo: [{ type: 'Ride' }] });
    expect(estimateCriticalPower(bundle.powerCurve.recent!.samples, 'x').status).toBe('ok');
    expect(bundle.powerCurve.weightKg).toBe(70);
  });
});

describe('saving a recorded session', () => {
  it('writes the row without series and uploads them to the Worker', async () => {
    const requests: Array<[string, string, string]> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push([init.method!, String(url), String(init.body)]);
      return Response.json({ saved: true });
    });
    const streams = [{ type: 'watts', data: [1, 2] }];
    await saveVelobergActivityToDatabase(
      'u1',
      {
        id: 'vp-local-1',
        name: 'Ride',
        type: 'VirtualRide',
        start_date_local: '2026-11-01T08:00:00',
        icu_latlng: [
          [46.1, 11.1],
          [46.2, 11.2],
        ],
        velopulse_streams: streams,
      },
      streams
    );
    const row = db.writes.find(([table]) => table === 'activities')![1];
    expect(row.raw_data).not.toHaveProperty('velopulse_streams');
    expect(row.raw_data).not.toHaveProperty('icu_latlng');
    expect(decodePolyline(row.summary_polyline)).toEqual([
      [46.1, 11.1],
      [46.2, 11.2],
    ]);
    expect(requests).toEqual([['PUT', '/api/streams/manual/vp-local-1', JSON.stringify(streams)]]);
  });
});

describe('streams of merged rides', () => {
  it('remembers every record, so streams stored under the other id are found', () => {
    const at = '2026-11-01T08:00:00';
    const [merged] = dedupeActivities([
      { id: 'vp-local-1', source: 'manual', name: 'A', type: 'Ride', start_date_local: at },
      { id: '777', source: 'strava', name: 'B', type: 'Ride', start_date_local: at },
    ]);
    expect(streamRefs(merged)).toEqual([
      { provider: 'strava', id: '777' },
      { provider: 'manual', id: 'vp-local-1' },
    ]);
  });
});

describe('encodePolyline', () => {
  it('matches the reference encoding', () => {
    const points: [number, number][] = [
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ];
    expect(encodePolyline(points)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decodePolyline(encodePolyline(points))).toEqual(points);
  });
});
