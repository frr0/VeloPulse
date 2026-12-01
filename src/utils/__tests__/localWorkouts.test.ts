import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  cacheActivityStreamsLocally,
  isDuplicateActivity,
  LEGACY_CACHED_STREAMS_PREFIX,
  loadCachedActivityStreams,
  loadLocalActivities,
  purgeLegacyStreamCache,
  setLocalDataOwner,
} from '../../services/localWorkouts';
import { setStreamCacheStore, StreamCacheStore } from '../../services/streamCache';

function memoryStreamStore(): StreamCacheStore {
  const data = new Map<string, { key: string; savedAt: number; streams: any[] }>();
  return {
    get: async (key) => data.get(key),
    set: async (key, entry) => void data.set(key, entry),
    getAllKeysAndTimes: async () => [...data.values()].map(({ key, savedAt }) => ({ key, savedAt })),
    delete: async (key) => void data.delete(key),
    clear: async () => void data.clear(),
  };
}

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

  it('never shows one account the rides or streams stored by another', async () => {
    const store = new Map<string, string>([['velopulse_local_activities_v1', '[{"id":"legacy"}]']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    setStreamCacheStore(memoryStreamStore());

    setLocalDataOwner('alice');
    await cacheActivityStreamsLocally('a1', [{ type: 'watts', data: [1] }]);
    store.set('velopulse_local_activities_v1:alice', '[{"id":"vp-local-1"}]');
    expect(loadLocalActivities()).toHaveLength(1);
    expect(await loadCachedActivityStreams('a1')).not.toBeNull();
    // Cached streams must never be written into localStorage.
    expect([...store.keys()].some((k) => k.startsWith(LEGACY_CACHED_STREAMS_PREFIX))).toBe(false);

    setLocalDataOwner('bob');
    expect(loadLocalActivities()).toEqual([]);
    expect(await loadCachedActivityStreams('a1')).toBeNull();
  });

  it('purges legacy cached streams from localStorage without touching auth or local rides', () => {
    const store = new Map<string, string>([
      [`${LEGACY_CACHED_STREAMS_PREFIX}i1:alice`, '[1,2,3]'],
      [`${LEGACY_CACHED_STREAMS_PREFIX}i2`, '[4,5,6]'],
      ['sb-proj-auth-token', '{"access_token":"ok"}'],
      ['velopulse_local_activities_v1:alice', '[{"id":"vp-local-1"}]'],
    ]);
    vi.stubGlobal('localStorage', {
      get length() {
        return store.size;
      },
      key: (i: number) => [...store.keys()][i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });

    purgeLegacyStreamCache();

    expect(store.has(`${LEGACY_CACHED_STREAMS_PREFIX}i1:alice`)).toBe(false);
    expect(store.has(`${LEGACY_CACHED_STREAMS_PREFIX}i2`)).toBe(false);
    expect(store.get('sb-proj-auth-token')).toBe('{"access_token":"ok"}');
    expect(store.get('velopulse_local_activities_v1:alice')).toBe('[{"id":"vp-local-1"}]');
  });
});
