/**
 * Local cache of 1 Hz activity streams, kept in IndexedDB (never localStorage).
 *
 * Activity streams can reach several megabytes each; storing them in
 * localStorage can exhaust the browser's 5-10 MB quota and break Supabase Auth
 * (session storage and Google OAuth PKCE verifiers). IndexedDB has a separate,
 * much larger quota and reads asynchronously.
 */
import type { ActivityStream } from './intervals/api';

export const MAX_CACHED_STREAM_ENTRIES = 40;

interface StreamCacheEntry {
  key: string;
  savedAt: number;
  streams: ActivityStream[];
}

/** The storage under the cache; IndexedDB in the app, a Map in the tests. */
export interface StreamCacheStore {
  get(key: string): Promise<StreamCacheEntry | undefined>;
  set(key: string, entry: StreamCacheEntry): Promise<void>;
  getAllKeysAndTimes(): Promise<Array<{ key: string; savedAt: number }>>;
  delete(key: string): Promise<void>;
  deleteMany?(keys: string[]): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'veloberg-stream-cache';
const STORE_NAME = 'streams';
const SAVED_AT_INDEX = 'by_savedAt';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(STORE_NAME)
        ? request.transaction!.objectStore(STORE_NAME)
        : db.createObjectStore(STORE_NAME);
      if (!store.indexNames.contains(SAVED_AT_INDEX)) {
        store.createIndex(SAVED_AT_INDEX, 'savedAt', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function idbRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const request = run(tx.objectStore(STORE_NAME));
        tx.oncomplete = () => resolve(request.result as T);
        tx.onerror = tx.onabort = () => reject(tx.error ?? request.error);
      })
  );
}

/** Reads only (primaryKey, savedAt) via key cursor so multi-MB stream arrays are never deserialized. */
function idbKeysAndTimes(): Promise<Array<{ key: string; savedAt: number }>> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const entries: Array<{ key: string; savedAt: number }> = [];
        const req = store.index(SAVED_AT_INDEX).openKeyCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            entries.push({ key: String(cursor.primaryKey), savedAt: Number(cursor.key) || 0 });
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve(entries);
        tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
      })
  );
}

function idbDeleteMany(keys: string[]): Promise<void> {
  if (keys.length === 0) return Promise.resolve();
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const os = tx.objectStore(STORE_NAME);
        for (const key of keys) os.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error);
      })
  );
}

const indexedDbStore: StreamCacheStore = {
  get: (key) => idbRequest('readonly', (store) => store.get(key)),
  set: (key, entry) => idbRequest('readwrite', (store) => store.put(entry, key)),
  getAllKeysAndTimes: idbKeysAndTimes,
  delete: (key) => idbRequest('readwrite', (store) => store.delete(key)),
  deleteMany: idbDeleteMany,
  clear: () => idbRequest('readwrite', (store) => store.clear()),
};

/** No IndexedDB (private window, old WebView): the cache is simply off. */
const noStore: StreamCacheStore = {
  get: async () => undefined,
  set: async () => undefined,
  getAllKeysAndTimes: async () => [],
  delete: async () => undefined,
  clear: async () => undefined,
};

let store: StreamCacheStore = typeof indexedDB !== 'undefined' ? indexedDbStore : noStore;

/** Replaces the storage (tests). */
export function setStreamCacheStore(next: StreamCacheStore): void {
  store = next;
}

export async function readCachedStream(scopedKey: string): Promise<ActivityStream[] | null> {
  try {
    const entry = await store.get(scopedKey);
    if (!entry || !Array.isArray(entry.streams)) return null;
    return entry.streams;
  } catch {
    return null;
  }
}

export async function writeCachedStream(scopedKey: string, streams: ActivityStream[]): Promise<void> {
  if (!scopedKey || !streams || streams.length === 0) return;
  try {
    await store.set(scopedKey, { key: scopedKey, savedAt: Date.now(), streams });
    const entries = await store.getAllKeysAndTimes();
    if (entries.length > MAX_CACHED_STREAM_ENTRIES) {
      entries.sort((a, b) => a.savedAt - b.savedAt);
      const toEvict = entries.slice(0, entries.length - MAX_CACHED_STREAM_ENTRIES);
      if (store.deleteMany) {
        await store.deleteMany(toEvict.map((item) => item.key));
      } else {
        for (const item of toEvict) {
          await store.delete(item.key);
        }
      }
    }
  } catch {
    // The cache is an optimisation: the app works without it.
  }
}

export async function clearCachedStreams(): Promise<void> {
  try {
    await store.clear();
  } catch {
    // Nothing more to do.
  }
}
