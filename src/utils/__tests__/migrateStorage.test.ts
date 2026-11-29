import { describe, expect, it } from 'vitest';
import { migrateStorage } from '../../services/migrateStorage';

function fakeStorage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

const dump = (s: Storage) =>
  Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)!]));

describe('migrateStorage', () => {
  it('moves old keys, per account too, and the streams field inside them', () => {
    const storage = fakeStorage({
      'velopulse_local_activities_v1:alice': '[{"id":"vp-local-1","velopulse_streams":[]}]',
      'velopulse_local_streams_v1_vp-local-1:alice': '[1]',
      velopulse_lang: 'it',
      'sb-auth-token': 'keep',
    });
    migrateStorage(storage);
    expect(dump(storage)).toEqual({
      'veloberg_local_activities_v1:alice': '[{"id":"vp-local-1","veloberg_streams":[]}]',
      'veloberg_local_streams_v1_vp-local-1:alice': '[1]',
      veloberg_lang: 'it',
      'sb-auth-token': 'keep',
    });
  });

  it('prefers the newer settings and never overwrites what is already there', () => {
    const storage = fakeStorage({
      velotrain_settings: 'oldest',
      velopulse_settings: 'old',
      veloberg_lang: 'en',
      velopulse_lang: 'it',
    });
    migrateStorage(storage);
    expect(dump(storage)).toEqual({ veloberg_settings: 'old', veloberg_lang: 'en' });
  });
});
