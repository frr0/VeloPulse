import { describe, expect, it } from 'vitest';
import type { Activity, CalendarEvent } from '../../types/intervals';
import { activityLoad, calendarEntries, doneEventIds, loadColor, LOAD_BANDS, monthWeeks } from '../calendarMonth';

const act = (id: string, date: string, type = 'Ride', load?: number): Activity => ({
  id,
  name: id,
  type,
  start_date_local: date,
  icu_training_load: load,
});
const ev = (id: string, date: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  name: id,
  start_date_local: `${date}T00:00:00`,
  category: 'WORKOUT',
  ...extra,
});

describe('monthWeeks', () => {
  it('covers the month in Monday-first weeks', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const weeks = monthWeeks(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2026-11-30');
    expect(weeks[0][1]).toBe('2026-12-01');
    expect(weeks[4][6]).toBe('2027-01-03');
  });

  it('handles a month starting on Monday', () => {
    // February 2027 starts on a Monday.
    expect(monthWeeks(2027, 1)[0][0]).toBe('2027-02-01');
  });
});

describe('loadColor', () => {
  it('maps the load to the zone colours, grey to purple', () => {
    expect(loadColor(undefined)).toBe(LOAD_BANDS[0].color);
    expect(loadColor(45)).toBe(LOAD_BANDS[1].color);
    expect(loadColor(80)).toBe(LOAD_BANDS[2].color);
    expect(loadColor(110)).toBe(LOAD_BANDS[3].color);
    expect(loadColor(140)).toBe(LOAD_BANDS[4].color);
    expect(loadColor(200)).toBe(LOAD_BANDS[5].color);
    expect(loadColor(300)).toBe(LOAD_BANDS[6].color);
    expect(LOAD_BANDS[6].color).toBe('#c084fc');
  });
});

describe('calendarEntries', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-05'];
  const today = '2026-12-03';

  it('merges a planned workout into the ride done that day', () => {
    const map = calendarEntries(
      [act('ride', '2026-12-01T18:00:00', 'Ride', 80)],
      [ev('plan', '2026-12-01')],
      days,
      today
    );
    expect(map.get('2026-12-01')).toEqual([
      expect.objectContaining({ kind: 'activity', planned: expect.objectContaining({ id: 'plan' }) }),
    ]);
  });

  it('does not count a road ride as a Veloberg library workout done', () => {
    const map = calendarEntries(
      [act('road', '2026-12-03T18:51:59')],
      [ev('lib-1', '2026-12-03', { name: 'Ramp Test', type: 'Ride' })],
      ['2026-12-03'],
      '2026-12-04'
    );
    const entries = map.get('2026-12-03')!;
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.kind === 'activity')).toMatchObject({ planned: undefined });
    expect(entries.find((e) => e.kind === 'planned')).toMatchObject({ missed: true });
  });

  it('counts a library workout done when ridden in Veloberg', () => {
    const session = { ...act('vp-local-1', '2026-12-03T18:00:00', 'VirtualRide'), name: 'Ramp Test • Valle' };
    const other = { ...act('vp-local-2', '2026-12-03T07:00:00', 'VirtualRide'), name: 'Sweet Spot • City' };
    const map = calendarEntries(
      [other, session],
      [ev('lib-1', '2026-12-03', { name: 'Ramp Test', type: 'Ride' })],
      ['2026-12-03'],
      '2026-12-04'
    );
    const entries = map.get('2026-12-03')!;
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.kind === 'activity' && e.activity.id === 'vp-local-1')).toMatchObject({
      planned: { id: 'lib-1' },
    });
    expect(entries.find((e) => e.kind === 'activity' && e.activity.id === 'vp-local-2')).toMatchObject({
      planned: undefined,
    });
  });

  it('does not merge a ride plan into a run', () => {
    const map = calendarEntries([act('run', '2026-12-01T07:00:00', 'Run')], [ev('plan', '2026-12-01')], days, today);
    const entries = map.get('2026-12-01')!;
    expect(entries.map((e) => e.kind)).toEqual(['activity', 'planned']);
    expect(entries[1]).toMatchObject({ kind: 'planned', missed: true });
  });

  it('keeps future plans planned and skips notes', () => {
    const map = calendarEntries(
      [],
      [ev('future', '2026-12-05'), ev('note', '2026-12-05', { category: 'NOTE' })],
      days,
      today
    );
    expect(map.get('2026-12-05')).toEqual([expect.objectContaining({ kind: 'planned', missed: false })]);
    expect(map.has('2026-12-02')).toBe(false);
  });

  it('pairs each plan with a different ride', () => {
    const map = calendarEntries(
      [act('a', '2026-12-02T08:00:00'), act('b', '2026-12-02T17:00:00')],
      [ev('p1', '2026-12-02'), ev('p2', '2026-12-02'), ev('p3', '2026-12-02')],
      days,
      today
    );
    const entries = map.get('2026-12-02')!;
    expect(entries.filter((e) => e.kind === 'activity' && e.planned)).toHaveLength(2);
    expect(entries.filter((e) => e.kind === 'planned')).toHaveLength(1);
  });
});

describe('activityLoad', () => {
  const base = { id: 'a', name: 'a', type: 'Ride', start_date_local: '2026-12-01T08:00:00', moving_time: 3600 };

  it('keeps the load of the service', () => {
    expect(activityLoad({ ...base, icu_training_load: 88 })).toEqual({ value: 88, source: 'given' });
  });

  it('uses power when there is no load', () => {
    expect(activityLoad({ ...base, weighted_average_watts: 200 }, { ftp: 250 })).toEqual({ value: 64, source: 'power' });
  });

  it('falls back to heart rate without watts', () => {
    expect(activityLoad({ ...base, average_heartrate: 144 }, { lthr: 160 })).toEqual({ value: 81, source: 'hr' });
    // No threshold heart rate: 90% of the max one.
    expect(activityLoad({ ...base, average_heartrate: 153 }, { maxHR: 190 }).value).toBe(Math.round((153 / 171) ** 2 * 100));
  });

  it('is zero with nothing to go on', () => {
    expect(activityLoad(base)).toEqual({ value: 0, source: 'none' });
  });
});

describe('doneEventIds', () => {
  it('lists the planned sessions carried out by an activity', () => {
    const done = doneEventIds(
      [act('ride', '2026-12-01T18:00:00')],
      [ev('done', '2026-12-01'), ev('missed', '2026-12-02'), ev('future', '2026-12-05')],
      '2026-12-03'
    );
    expect([...done]).toEqual(['done']);
  });
});

describe('sessions and markers', () => {
  const days = ['2026-12-01'];

  it('leaves out sick days, holidays and the other markers', () => {
    const sick = ev('sick', '2026-12-01', { category: 'SICK' as CalendarEvent['category'] });
    const map = calendarEntries([act('ride', '2026-12-01T08:00:00')], [sick], days, '2026-12-03');
    expect(map.get('2026-12-01')).toEqual([expect.objectContaining({ kind: 'activity', planned: undefined })]);
  });

  it('counts races', () => {
    const race = ev('race', '2026-12-01', { category: 'RACE_A' as CalendarEvent['category'] });
    const map = calendarEntries([act('ride', '2026-12-01T08:00:00')], [race], days, '2026-12-03');
    expect(map.get('2026-12-01')![0]).toMatchObject({ planned: { id: 'race' } });
  });

  it('pairs a session marked completed with an activity of another sport', () => {
    const done = ev('plan', '2026-12-01', { completed: true });
    const map = calendarEntries([act('w', '2026-12-01T08:00:00', 'Workout')], [done], days, '2026-12-03');
    expect(map.get('2026-12-01')![0]).toMatchObject({ kind: 'activity', planned: { id: 'plan' } });
  });

  it('does not call a completed session missed', () => {
    const map = calendarEntries([], [ev('plan', '2026-12-01', { completed: true })], days, '2026-12-03');
    expect(map.get('2026-12-01')![0]).toMatchObject({ kind: 'planned', missed: false });
  });
});
