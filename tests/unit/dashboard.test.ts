import { describe, expect, it } from 'vitest';
import { axisLabels, buildChart, change, periodStart, readRange, waited } from '@/lib/dashboard';

const NOW = new Date('2026-12-17T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

describe('dashboard period', () => {
  it('reads the period from the address, 30 days otherwise', () => {
    expect(readRange('24h')).toBe('24h');
    expect(readRange('7d')).toBe('7d');
    expect(readRange(undefined)).toBe('30d');
    expect(readRange('365d')).toBe('30d');
    expect(readRange('constructor')).toBe('30d');
  });

  it('starts the period and the one before it the right length back', () => {
    expect(periodStart('24h', NOW).toISOString()).toBe('2026-12-16T12:00:00.000Z');
    expect(periodStart('7d', NOW).toISOString()).toBe('2026-12-10T12:00:00.000Z');
    expect(periodStart('30d', NOW, 2).toISOString()).toBe('2026-10-18T12:00:00.000Z');
  });
});

describe('dashboard chart', () => {
  it('puts each inquiry in its column and counts the period before apart', () => {
    const c = buildChart('30d', NOW, [
      { at: hoursAgo(1), isNew: true },        // today: the last column
      { at: hoursAgo(30), isNew: false },      // yesterday
      { at: hoursAgo(24 * 29 + 1), isNew: false }, // the first column
      { at: hoursAgo(24 * 31), isNew: false },     // the 30 days before
      { at: hoursAgo(24 * 61), isNew: false },     // older still: not counted
      { at: new Date(NOW.getTime() + 60_000), isNew: true }, // a clock ahead: ignored
    ]);
    expect(c.columns).toHaveLength(30);
    expect(c.columns[29]).toEqual({ total: 1, fresh: 1, dots: 1, freshDots: 1 });
    expect(c.columns[28].total).toBe(1);
    expect(c.columns[0].total).toBe(1);
    expect(c.inPeriod).toBe(3);
    expect(c.freshInPeriod).toBe(1);
    expect(c.before).toBe(1);
    expect(c.perDot).toBe(1);
  });

  it('lets one dot stand for several inquiries when a column would overflow', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ at: hoursAgo(0.5), isNew: i < 4 }));
    const c = buildChart('24h', NOW, many, 6);
    expect(c.perDot).toBe(3);
    expect(c.columns[23]).toEqual({ total: 13, fresh: 4, dots: 5, freshDots: 2 });
  });

  it('uses six-hour columns over 7 days', () => {
    const c = buildChart('7d', NOW, [{ at: hoursAgo(5), isNew: false }, { at: hoursAgo(7), isNew: false }]);
    expect(c.columns).toHaveLength(28);
    expect(c.columns[27].total).toBe(1);
    expect(c.columns[26].total).toBe(1);
  });

  it('labels the axis, ending at now', () => {
    expect(axisLabels('30d', NOW)).toEqual([
      { column: 0, text: '18 Nov' }, { column: 7, text: '25 Nov' }, { column: 14, text: '2 Dec' }, { column: 21, text: '9 Dec' }, { column: 29, text: 'Now' },
    ]);
    expect(axisLabels('7d', NOW).at(-1)).toEqual({ column: 27, text: 'Now' });
    expect(axisLabels('24h', NOW)[0]).toEqual({ column: 0, text: '24 h ago' });
  });
});

describe('dashboard words', () => {
  it('says how long something has waited', () => {
    expect(waited(new Date(NOW.getTime() - 20_000), NOW)).toBe('1 min');
    expect(waited(hoursAgo(0.5), NOW)).toBe('30 min');
    expect(waited(hoursAgo(3), NOW)).toBe('3 h');
    expect(waited(hoursAgo(49), NOW)).toBe('2 d');
  });

  it('shows the change on the period before', () => {
    expect(change(17, 12)).toBe('+5');
    expect(change(3, 5)).toBe('−2');
    expect(change(4, 4)).toBeNull();
  });
});
