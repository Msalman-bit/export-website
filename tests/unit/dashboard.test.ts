import { describe, expect, it } from 'vitest';
import { axisLabels, buildChart, change, columnLabel, duration, median, periodStart, readRange, waited } from '@/lib/dashboard';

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

  it('runs 24 hours back from now, and 7 and 30 days as whole days ending today', () => {
    expect(periodStart('24h', NOW).toISOString()).toBe('2026-12-16T12:00:00.000Z');
    expect(periodStart('24h', NOW, 2).toISOString()).toBe('2026-12-15T12:00:00.000Z');
    expect(periodStart('7d', NOW).toISOString()).toBe('2026-12-11T00:00:00.000Z');
    expect(periodStart('30d', NOW).toISOString()).toBe('2026-11-18T00:00:00.000Z');
    expect(periodStart('30d', NOW, 2).toISOString()).toBe('2026-10-19T00:00:00.000Z');
  });

  it('names the columns', () => {
    expect(columnLabel('30d', NOW, 29)).toBe('Today');
    expect(columnLabel('30d', NOW, 0)).toBe('18 Nov');
    expect(columnLabel('7d', NOW, 5)).toBe('16 Dec');
    expect(columnLabel('24h', NOW, 23)).toBe('This hour');
    expect(columnLabel('24h', NOW, 20)).toBe('3 h ago');
  });
});

describe('dashboard chart', () => {
  it('puts each inquiry in its day and counts the period before apart', () => {
    const c = buildChart('30d', NOW, [
      { at: hoursAgo(1), isNew: true },             // today
      { at: hoursAgo(13), isNew: false },           // yesterday (16 Dec, 23:00)
      { at: new Date('2026-11-18T00:30:00Z'), isNew: false }, // the first day
      { at: new Date('2026-11-17T23:30:00Z'), isNew: false }, // the 30 days before
      { at: hoursAgo(24 * 70), isNew: false },      // older still: not counted
      { at: new Date(NOW.getTime() + 60_000), isNew: true }, // a clock ahead: ignored
    ]);
    expect(c.columns).toHaveLength(30);
    expect(c.columns[29]).toEqual({ label: 'Today', total: 1, fresh: 1, dots: 1, freshDots: 1 });
    expect(c.columns[28].total).toBe(1);
    expect(c.columns[0].total).toBe(1);
    expect(c).toMatchObject({ inPeriod: 3, freshInPeriod: 1, before: 1, perDot: 1, rows: 4, peak: null });
  });

  it('names the busiest day, the latest when two are level', () => {
    const c = buildChart('7d', NOW, [
      { at: new Date('2026-12-12T09:00:00Z'), isNew: false }, { at: new Date('2026-12-12T15:00:00Z'), isNew: false },
      { at: new Date('2026-12-15T09:00:00Z'), isNew: true }, { at: new Date('2026-12-15T10:00:00Z'), isNew: false },
    ]);
    expect(c.columns).toHaveLength(7);
    expect(c.peak).toEqual({ column: 4, text: 'Busiest day · 15 Dec · 2' });
  });

  it('averages the finished days from the first inquiry ever, leaving out today', () => {
    const at = (d: string) => ({ at: new Date(d), isNew: false });
    const items = [at('2026-12-13T09:00:00Z'), at('2026-12-13T10:00:00Z'), at('2026-12-14T09:00:00Z'),
      at('2026-12-16T09:00:00Z'), at('2026-12-16T10:00:00Z'), at('2026-12-16T11:00:00Z'), ...Array.from({ length: 5 }, () => at('2026-12-17T09:00:00Z'))];
    // days 13 to 16 count (2, 1, 0, 3); 11 and 12 came before the first inquiry; today is still running
    expect(buildChart('7d', NOW, items, 6, new Date('2026-12-13T08:00:00Z')).average).toBe(1.5);
    // a first inquiry long ago: every finished day counts
    expect(buildChart('7d', NOW, items, 6, new Date('2025-01-01T00:00:00Z')).average).toBe(1);
    expect(buildChart('7d', NOW, [], 6, null).average).toBeNull();
  });

  it('lets one dot stand for several inquiries when a column would overflow', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ at: hoursAgo(0.5), isNew: i < 4 }));
    const c = buildChart('24h', NOW, many, 6);
    expect(c.perDot).toBe(3);
    expect(c.rows).toBe(5);
    expect(c.columns[23]).toMatchObject({ total: 13, fresh: 4, dots: 5, freshDots: 2 });
    expect(c.peak?.text).toBe('Busiest hour · This hour · 13');
  });

  it('labels the axis at its start, middle and end, ending today (or now)', () => {
    expect(axisLabels('24h', NOW)).toEqual(['24 h ago', '12 h ago', 'Now']);
    expect(axisLabels('7d', NOW)).toEqual(['11 Dec', '14 Dec', 'Today']);
    expect(axisLabels('30d', NOW)).toEqual(['18 Nov', '2 Dec', 'Today']);
  });
});

describe('dashboard words', () => {
  it('says how long something has waited', () => {
    expect(waited(new Date(NOW.getTime() - 20_000), NOW)).toBe('1 min');
    expect(waited(hoursAgo(0.5), NOW)).toBe('30 min');
    expect(waited(hoursAgo(3), NOW)).toBe('3 h');
    expect(waited(hoursAgo(49), NOW)).toBe('2 d');
    expect(duration(90 * 60_000)).toBe('1 h');
  });

  it('finds the middle value', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('shows the change on the period before', () => {
    expect(change(17, 12)).toBe('+5');
    expect(change(3, 5)).toBe('−2');
    expect(change(4, 4)).toBeNull();
  });
});
