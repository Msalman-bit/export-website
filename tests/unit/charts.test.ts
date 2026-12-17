import { describe, expect, it } from 'vitest';
import { byCurrency, byMonth, days, lastMonths, plural, top, wholeMoney } from '@/lib/charts';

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
