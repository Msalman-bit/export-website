import { describe, expect, it } from 'vitest';
import { averageText, byCurrency, byMonth, days, guides, lastMonths, plural, ringDash, top, trendRuns, wholeMoney } from '@/lib/charts';

const NOW = new Date('2026-12-17T12:00:00Z');

describe('chart months', () => {
  it('lists the last twelve calendar months, this one last', () => {
    const m = lastMonths(NOW);
    expect(m).toHaveLength(12);
    expect(m[0]).toMatchObject({ key: '2026-01', short: 'Jan', long: 'January 2026' });
    expect(m[11]).toMatchObject({ key: '2026-12', short: 'Dec', long: 'December 2026' });
    expect(m[11].end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('crosses the year', () => {
    const m = lastMonths(new Date('2027-02-03T00:00:00Z'), 4);
    expect(m.map((x) => x.key)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('sorts items into their months and leaves the rest out', () => {
    const m = lastMonths(NOW, 2);
    const items = ['2026-11-01T00:00:00Z', '2026-11-30T23:59:59Z', '2026-12-17T11:00:00Z', '2026-10-31T23:59:59Z', '2027-01-01T00:00:00Z'].map((d) => new Date(d));
    expect(byMonth(m, items, (d) => d).map((b) => b.length)).toEqual([2, 1]);
  });
});

describe('chart figures', () => {
  it('counts whole days', () => {
    expect(days(new Date('2026-12-10T13:00:00Z'), NOW)).toBe(6);
    expect(days(new Date('2026-12-18T00:00:00Z'), NOW)).toBe(0);
  });

  it('keeps the largest and sums the rest', () => {
    expect(top([['NL', 2], ['DE', 5], ['FR', 2], ['IT', 1], ['ES', 0]], 2)).toEqual({ rows: [['DE', 5], ['FR', 2]], rest: 3, others: 2 });
    expect(top([['DE', 5], ['FR', 2]], 3)).toEqual({ rows: [['DE', 5], ['FR', 2]], rest: 0, others: 0 });
  });

  it('adds money per currency, never across them', () => {
    expect(byCurrency([{ currency: 'EUR', total: '100.50' }, { currency: 'USD', total: 900 }, { currency: 'EUR', total: '1000' }]))
      .toEqual([{ currency: 'EUR', total: 1100.5 }, { currency: 'USD', total: 900 }]);
    expect(wholeMoney(24300.4, 'EUR')).toBe('EUR 24,300');
    expect(plural(1, 'order', 'orders')).toBe('1 order');
    expect(plural(3, 'order', 'orders')).toBe('3 orders');
  });
});

describe('chart guides', () => {
  it('averages the finished columns from the first one with anything, leaving out the running one', () => {
    // two empty months before the start, then 4, 6, 8; this month (2 so far) is left out
    const g = guides([0, 0, 4, 6, 8, 2], 2);
    expect(g.average).toBe(6);
    expect(g.trend).toEqual([]);   // three finished months: too few for a curve
  });

  it('has nothing to show before the first record, or with no finished column', () => {
    expect(guides([0, 0, 0], -1)).toEqual({ average: null, trend: [] });
    expect(guides([5], 0)).toEqual({ average: null, trend: [] });
  });

  it('fits a curve that bends up when growth speeds up', () => {
    // y = x² over finished months 0..5, then a running month
    const g = guides([0, 1, 4, 9, 16, 25, 3], 0);
    const at = (x: number) => g.trend.find((p) => p.x === x)!.y;
    expect(g.trend).toHaveLength(21);   // 0 to 5, every quarter
    expect(at(0)).toBeCloseTo(0);
    expect(at(3)).toBeCloseTo(9);
    expect(at(5)).toBeCloseTo(25);
    expect(at(2.5)).toBeCloseTo(6.25);
  });

  it('runs straight when growth is steady, and never below 0', () => {
    const steady = guides([2, 4, 6, 8, 10, 1], 0);
    expect(steady.trend.find((p) => p.x === 1.5)!.y).toBeCloseTo(5);
    const falling = guides([9, 4, 1, 0, 0, 0, 0], 0);
    expect(Math.min(...falling.trend.map((p) => p.y))).toBeGreaterThanOrEqual(0);
  });

  it('draws no trend when most finished columns are empty (one spike says nothing about a trend)', () => {
    const g = guides([0, 474, 0, 0, 3, 0, 0, 1, 0, 0, 0], 0);
    expect(g.average).toBeCloseTo(47.8);
    expect(g.trend).toEqual([]);
  });

  it('cuts the trend into rising and falling runs that meet', () => {
    const p = (ys: number[]) => ys.map((y, x) => ({ x, y }));
    expect(trendRuns(p([1, 2, 3]))).toEqual([{ down: false, points: p([1, 2, 3]) }]);
    expect(trendRuns(p([4, 1, 0, 1, 4]))).toEqual([
      { down: true, points: p([4, 1, 0]) },
      { down: false, points: [{ x: 2, y: 0 }, { x: 3, y: 1 }, { x: 4, y: 4 }] },
    ]);
    expect(trendRuns(p([2, 2]))).toEqual([{ down: false, points: p([2, 2]) }]);
    expect(trendRuns([])).toEqual([]);
  });

  it('writes an average short', () => {
    expect(averageText(6.25)).toBe('6.3');
    expect(averageText(0.47)).toBe('0.5');
    expect(averageText(2)).toBe('2');
    expect(averageText(12.4)).toBe('12');
  });
});

describe('progress ring', () => {
  it('shortens a part by its round ends, so it looks exactly as long as its share', () => {
    expect(ringDash(100, 300, 20)).toEqual({ full: false, dash: 80, offset: -10, start: 10 });
  });

  it('draws a short part as a dot, a whole ring without ends, and nothing for none', () => {
    expect(ringDash(8, 300, 20)).toEqual({ full: false, dash: 0.01, offset: -4, start: 4 });
    expect(ringDash(300, 300, 20)).toEqual({ full: true });
    expect(ringDash(0, 300, 20)).toBeNull();
  });
});
