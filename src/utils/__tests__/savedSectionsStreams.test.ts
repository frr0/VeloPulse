import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity } from '../../types/intervals';

const mockLoadCached = vi.fn();
const mockLoadStored = vi.fn();
const mockSaveStored = vi.fn();
const mockGetStreams = vi.fn();

vi.mock('../../services/streamCache', () => ({
  readCachedStream: (...args: unknown[]) => mockLoadCached(...args),
  writeCachedStream: vi.fn(),
  deleteCachedStream: vi.fn(),
}));

vi.mock('../../services/supabase/database', () => ({
  loadActivityStreams: (...args: unknown[]) => mockLoadStored(...args),
  saveActivityStreams: (...args: unknown[]) => mockSaveStored(...args),
  saveSavedSections: vi.fn(),
  saveSectionEfforts: vi.fn(),
}));

vi.mock('../../services/intervals/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/intervals/api')>();
  return {
    ...actual,
    getActivityStreams: (...args: unknown[]) => mockGetStreams(...args),
  };
});

import { clearStreamsSessionCache, streamsFor, type SearchContext } from '../../services/savedSections';

const activity = (id: string): Activity => ({
  id,
  name: 'Ride',
  start_date_local: '2026-04-01T08:00:00',
  type: 'Ride',
  moving_time: 3600,
  distance: 30000,
  source: 'intervals',
});

const ctx: SearchContext = {
  credentials: { apiKey: 'test-key', athleteId: '0' },
  withAccount: true,
};

describe('streamsFor', () => {
  beforeEach(() => {
    clearStreamsSessionCache();
    mockLoadCached.mockReset().mockResolvedValue(null);
    mockLoadStored.mockReset().mockResolvedValue(null);
    mockSaveStored.mockReset().mockResolvedValue(undefined);
    mockGetStreams.mockReset();
  });

  afterEach(() => {
    clearStreamsSessionCache();
  });

  it('treats HTTP 422 from Intervals.icu as permanently empty and skips R2 + Intervals on subsequent calls', async () => {
    mockGetStreams.mockResolvedValue({
      status: 'failed',
      statusCode: 422,
      reason: 'Unprocessable Content',
    });

    const act = activity('20650342735');
    expect(await streamsFor(act, ctx)).toEqual([]);
    expect(mockLoadStored).toHaveBeenCalledTimes(1);
    expect(mockGetStreams).toHaveBeenCalledTimes(1);

    // Second call in the same session should short-circuit before hitting R2 or Intervals.icu.
    expect(await streamsFor(act, ctx)).toEqual([]);
    expect(mockLoadStored).toHaveBeenCalledTimes(1);
    expect(mockGetStreams).toHaveBeenCalledTimes(1);
  });

  it('treats HTTP 404 from Intervals.icu as permanently empty', async () => {
    mockGetStreams.mockResolvedValue({
      status: 'failed',
      statusCode: 404,
      reason: 'Not found',
    });

    const act = activity('20740649764');
    expect(await streamsFor(act, ctx)).toEqual([]);
    expect(await streamsFor(act, ctx)).toEqual([]);
    expect(mockLoadStored).toHaveBeenCalledTimes(1);
    expect(mockGetStreams).toHaveBeenCalledTimes(1);
  });

  it('returns null on transient errors (e.g. 500 or 429) so callers can retry later', async () => {
    mockGetStreams.mockResolvedValue({
      status: 'failed',
      statusCode: 500,
      reason: 'Server error',
    });

    const act = activity('i999999');
    expect(await streamsFor(act, ctx)).toBeNull();
    expect(await streamsFor(act, ctx)).toBeNull();
    expect(mockGetStreams).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent in-flight requests for the same activity', async () => {
    let resolveStreams!: (v: unknown) => void;
    const called = new Promise<void>((resolve) => {
      mockGetStreams.mockImplementation(
        () =>
          new Promise((res) => {
            resolveStreams = res;
            resolve();
          })
      );
    });

    const act = activity('21055355292');
    const p1 = streamsFor(act, ctx);
    const p2 = streamsFor(act, ctx);
    await called;
    resolveStreams({ status: 'failed', statusCode: 422, reason: 'Unprocessable' });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual([]);
    expect(r2).toEqual([]);
    expect(mockLoadStored).toHaveBeenCalledTimes(1);
    expect(mockGetStreams).toHaveBeenCalledTimes(1);
  });
});
