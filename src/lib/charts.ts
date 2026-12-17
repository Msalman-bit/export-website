/* The admin's small charts (Inquiries, Orders and production): months, counts and money sorted the same way everywhere,
   as plain functions tested on their own (tests/unit/charts.test.ts). Months are calendar months in UTC, like every
   date in the admin. */

const DAY = 86_400_000;

export type Month = { key: string; short: string; long: string; start: Date; end: Date };

/** The last `n` calendar months up to and including this one, oldest first. */
export function lastMonths(now: Date, n = 12): Month[] {
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  return Array.from({ length: n }, (_, i) => {
    const start = new Date(Date.UTC(y, m - (n - 1) + i, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    return {
      key: start.toISOString().slice(0, 7), start, end,
      short: start.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
      long: start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    };
  });
}

/** Sorts items into the months they fall in; items outside the months are left out. */
export function byMonth<T>(months: Month[], items: T[], at: (item: T) => Date): T[][] {
  const out = months.map(() => [] as T[]);
  for (const it of items) {
    const t = at(it).getTime();
    const i = months.findIndex((mo) => t >= mo.start.getTime() && t < mo.end.getTime());
    if (i >= 0) out[i].push(it);
  }
  return out;
}

/** Whole days from one moment to another (never below 0). */
export const days = (from: Date, to: Date) => Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY));

/** The `n` largest entries, largest first, and what the others add up to (`rest`, over `others` entries). */
export function top(entries: [string, number][], n: number): { rows: [string, number][]; rest: number; others: number } {
  const sorted = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const left = sorted.slice(n);
  return { rows: sorted.slice(0, n), rest: left.reduce((s, [, v]) => s + v, 0), others: left.length };
}

/** Money added up per currency (never across currencies), the largest first. */
export function byCurrency(rows: { currency: string; total: string | number }[]): { currency: string; total: number }[] {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + Number(r.total));
  return [...sums].map(([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
}

/** An amount without its cents, for a chart: "EUR 24,300". */
export const wholeMoney = (total: number, currency: string) => `${currency} ${Math.round(total).toLocaleString('en-GB')}`;

/** "1 inquiry", "3 inquiries". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
