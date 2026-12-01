import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCachedStreams,
  MAX_CACHED_STREAM_ENTRIES,
  readCachedStream,
  setStreamCacheStore,
  StreamCacheStore,
  writeCachedStream,
} from '../../services/streamCache';

function memoryStore(): StreamCacheStore & { data: Map<string, { key: string; savedAt: number; streams: any[] }> } {
  const data = new Map<string, { key: string; savedAt: number; streams: any[] }>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, entry) => {
      data.set(key, entry);
    },
    getAllKeysAndTimes: async () => [...data.values()].map(({ key, savedAt }) => ({ key, savedAt })),
    delete: async (key) => {
      data.delete(key);
    },
    clear: async () => {
      data.clear();
    },
  };
}

describe('streamCache', () => {
  let store: ReturnType<typeof memoryStore>;

  beforeEach(() => {
    store = memoryStore();
    setStreamCacheStore(store);
  });

  it('stores and reads cached streams', async () => {
    await writeCachedStream('a1:u1', [{ type: 'watts', data: [200, 210] }]);
    expect(await readCachedStream('a1:u1')).toEqual([{ type: 'watts', data: [200, 210] }]);
  });

  it('evicts the oldest entries once MAX_CACHED_STREAM_ENTRIES is exceeded', async () => {
    let now = 1000;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now++);
    try {
      for (let i = 0; i < MAX_CACHED_STREAM_ENTRIES + 3; i++) {
        await writeCachedStream(`a${i}:u1`, [{ type: 'watts', data: [i] }]);
      }
      expect(store.data.size).toBe(MAX_CACHED_STREAM_ENTRIES);
      expect(await readCachedStream('a0:u1')).toBeNull();
      expect(await readCachedStream('a1:u1')).toBeNull();
      expect(await readCachedStream('a2:u1')).toBeNull();
      expect(await readCachedStream(`a${MAX_CACHED_STREAM_ENTRIES + 2}:u1`)).not.toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('clears all entries on clearCachedStreams', async () => {
    await writeCachedStream('a1:u1', [{ type: 'watts', data: [100] }]);
    await clearCachedStreams();
    expect(await readCachedStream('a1:u1')).toBeNull();
  });

  it('treats storage failures as an empty cache', async () => {
    setStreamCacheStore({
      get: () => Promise.reject(new Error('blocked')),
      set: () => Promise.reject(new Error('quota')),
      getAllKeysAndTimes: () => Promise.reject(new Error('blocked')),
      delete: () => Promise.reject(new Error('blocked')),
      clear: () => Promise.reject(new Error('blocked')),
    });
    await expect(writeCachedStream('a1:u1', [{ type: 'watts', data: [1] }])).resolves.toBeUndefined();
    await expect(readCachedStream('a1:u1')).resolves.toBeNull();
    await expect(clearCachedStreams()).resolves.toBeUndefined();
  });
});
