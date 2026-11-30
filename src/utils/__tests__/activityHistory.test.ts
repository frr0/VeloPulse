import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/intervals/api', () => ({
  SERVER_HELD_KEY: 'server-held',
  setIntervalsProxy: vi.fn(),
  getActivities: vi.fn(async () => [
    { id: 'i3', name: 'Old ride', type: 'Ride', start_date_local: '2019-05-01T08:00:00', moving_time: 3600, distance: 30000 },
    { id: 'i2', name: 'Same ride', type: 'Ride', start_date_local: '2026-11-20T09:00:00', moving_time: 5400, distance: 50000 },
    { id: 'i1', name: 'Loaded', type: 'Ride', start_date_local: '2026-11-25T09:00:00', moving_time: 3600, distance: 30000 },
  ]),
}));

import { loadActivityHistory } from '../../services/records';
import type { Activity } from '../../types/intervals';

describe('loadActivityHistory', () => {
  it('adds the older activities once, newest first', async () => {
    const loaded = [
      { id: 'i1', name: 'Loaded rich', type: 'Ride', start_date_local: '2026-11-25T09:00:00', moving_time: 3600, distance: 30000 },
      // The same ride as i2, stored by Strava under its own id.
      { id: 's9', name: 'Same ride', type: 'Ride', start_date_local: '2026-11-20T09:00:00', moving_time: 5400, distance: 50000 },
    ] as Activity[];
    const list = await loadActivityHistory(loaded, { credentials: { apiKey: 'k', athleteId: '0' } } as never);
    expect(list.map((a) => a.id)).toEqual(['i1', 's9', 'i3']);
    expect(list[0].name).toBe('Loaded rich');
  });
});
