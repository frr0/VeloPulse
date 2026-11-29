// The app was renamed: moves what this browser stored under the old names to the new ones.
const OLD_PREFIX = /^(velopulse|velotrain)(?=[_:])/;

export function migrateStorage(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  // velopulse_ sorts before velotrain_, so the newer settings win.
  for (const key of keys.sort()) {
    if (!key || !OLD_PREFIX.test(key)) continue;
    const next = key.replace(OLD_PREFIX, 'veloberg');
    const value = storage.getItem(key);
    if (value === null) continue;
    // Removed first, so a nearly full storage has room for the copy.
    storage.removeItem(key);
    if (storage.getItem(next) !== null) continue;
    try {
      storage.setItem(next, value.split('"velopulse_streams"').join('"veloberg_streams"'));
    } catch {
      storage.setItem(key, value);
    }
  }
}

if (typeof localStorage !== 'undefined') {
  try {
    migrateStorage(localStorage);
  } catch (error) {
    console.warn('Could not migrate stored data:', error);
  }
}
