import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  cacheActivityStreamsLocally,
  isDuplicateActivity,
  loadCachedActivityStreams,
  loadLocalActivities,
  setLocalDataOwner,
} from '../../services/localWorkouts';

describe('isDuplicateActivity', () => {
  it('detects identical activity IDs', () => {
    expect(
      isDuplicateActivity(
        { id: 'i123', start_date_local: '2026-11-26T10:00:00Z', moving_time: 1800 },
        { id: 'i123', start_date_local: '2026-11-26T12:00:00Z', moving_time: 3600 }
      )
    ).toBe(true);
  });

  it('detects cross-provider duplicate within 5 minutes and similar duration', () => {
    expect(
      isDuplicateActivity(
        { id: 'vp-local-1', start_date_local: '2026-11-26T10:00:00Z', moving_time: 2400 },
        { id: 'i999', start_date_local: '2026-11-26T10:02:15Z', moving_time: 2410 }
      )
    ).toBe(true);
  });

  it('does not flag different rides on the same day', () => {
    expect(
      isDuplicateActivity(
        { id: 'vp-local-1', start_date_local: '2026-11-26T08:00:00Z', moving_time: 1800 },
        { id: 'i999', start_date_local: '2026-11-26T18:00:00Z', moving_time: 1800 }
      )
    ).toBe(false);
  });

  it('does not flag rides with very different durations', () => {
    expect(
      isDuplicateActivity(
        { id: 'vp-local-1', start_date_local: '2026-11-26T10:00:00Z', moving_time: 300 },
        { id: 'i999', start_date_local: '2026-11-26T10:01:00Z', moving_time: 3600 }
      )
    ).toBe(false);
  });
});

describe('local data ownership', () => {
  afterEach(() => {
    setLocalDataOwner(null);
    vi.unstubAllGlobals();
  });

  it('never shows one account the rides or streams stored by another', () => {
    const store = new Map<string, string>([['velopulse_local_activities_v1', '[{"id":"legacy"}]']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });

    setLocalDataOwner('alice');
    cacheActivityStreamsLocally('a1', [{ type: 'watts', data: [1] }]);
    store.set('velopulse_local_activities_v1:alice', '[{"id":"vp-local-1"}]');
    expect(loadLocalActivities()).toHaveLength(1);
    expect(loadCachedActivityStreams('a1')).not.toBeNull();

    setLocalDataOwner('bob');
    expect(loadLocalActivities()).toEqual([]);
    expect(loadCachedActivityStreams('a1')).toBeNull();
  });
});
