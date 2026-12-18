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

export type Guides = { average: number | null; trend: { x: number; y: number }[] };

/** The guides drawn over a chart of columns (months, or the dashboard's days and hours). Only finished columns count:
    from \`from\`, the first column the business had anything in (the empty ones before it would pull everything down),
    to the one before the last (the last is still running, so it always looks low). \`average\` is their mean; with four
    or more of them \`trend\` is the curve that fits them best, a parabola, so it bends upwards when growth speeds up,
    runs straight when it is steady and bends down when it slows. It is sampled every quarter column, never below 0;
    x is the column's place (0 = the first column's middle). \`from\` below 0 means nothing yet: no guides. */
export function guides(values: number[], from: number): Guides {
  const to = values.length - 2;
  if (from < 0 || from > to) return { average: null, trend: [] };
  const xs = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const ys = xs.map((x) => values[x]);
  const average = ys.reduce((a, b) => a + b, 0) / ys.length;
  // a trend needs four finished columns, and something in at least half of them: a few spikes in an empty period
  // would bend the curve into a shape that says nothing
  if (xs.length < 4 || ys.filter((y) => y > 0).length * 2 < ys.length) return { average, trend: [] };
  const at = parabola(xs, ys);
  const trend = Array.from({ length: (to - from) * 4 + 1 }, (_, k) => {
    const x = from + k / 4;
    return { x, y: Math.max(0, at(x)) };
  });
  return { average, trend };
}

/** The parabola y = a + b·u + c·u² (u = x less the mean x, for steady sums) nearest to the points, by least squares. */
function parabola(xs: number[], ys: number[]): (x: number) => number {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const s = [0, 0, 0, 0, 0], t = [0, 0, 0];   // sums of u^0..u^4, and of y·u^0..y·u^2
  xs.forEach((x, i) => {
    const u = x - m;
    for (let p = 0; p <= 4; p++) s[p] += u ** p;
    for (let p = 0; p <= 2; p++) t[p] += ys[i] * u ** p;
  });
  const [a, b, c] = solve([[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]], t);
  return (x) => a + b * (x - m) + c * (x - m) ** 2;
}

/** Solves three equations in three unknowns (Gaussian elimination with the largest pivot first). */
function solve(A: number[][], y: number[]): number[] {
  const M = A.map((row, i) => [...row, y[i]]);
  for (let col = 0; col < 3; col++) {
    const pivot = [col, col + 1, col + 2].filter((r) => r < 3).reduce((best, r) => (Math.abs(M[r][col]) > Math.abs(M[best][col]) ? r : best), col);
    [M[col], M[pivot]] = [M[pivot], M[col]];
    if (Math.abs(M[col][col]) < 1e-12) return [y[0] / (A[0][0] || 1), 0, 0];   // cannot happen with four distinct x
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= 3; k++) M[r][k] -= f * M[col][k];
    }
  }
  return [0, 1, 2].map((i) => M[i][3] / M[i][i]);
}

/** An average for a legend: whole above 10, else one decimal without a trailing ".0": "12", "6.3", "0.5", "2". */
/** The trend line cut into runs that go the same way: falling (drawn red) or rising and level (lime). Neighbouring runs
    share the point where they meet, so the line stays whole. */
export function trendRuns(trend: { x: number; y: number }[]): { down: boolean; points: { x: number; y: number }[] }[] {
  const runs: { down: boolean; points: { x: number; y: number }[] }[] = [];
  for (let k = 1; k < trend.length; k++) {
    const down = trend[k].y < trend[k - 1].y;
    const last = runs[runs.length - 1];
    if (last && last.down === down) last.points.push(trend[k]);
    else runs.push({ down, points: [trend[k - 1], trend[k]] });
  }
  return runs;
}

export const averageText = (n: number) => (n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));

/** One part of a progress ring with round ends (charts.tsx, Ring): how to draw a stroke that looks as long as \`extent\`
    along a circle \`around\` long, starting at its top. A round end sticks out half the stroke's \`width\` past each end
    of a dash, so the dash is shortened by that much at both; a part shorter than the stroke is a round dot in its middle.
    \`full\` is a whole ring (drawn without a dash, so no ends show); null is nothing to draw. */
export function ringDash(extent: number, around: number, width: number): { full: true } | { full: false; dash: number; offset: number; start: number } | null {
  if (extent <= 0) return null;
  if (extent >= around - 0.01) return { full: true };
  let a = width / 2, b = extent - width / 2;
  if (b < a) a = b = extent / 2;
  return { full: false, dash: Math.max(0.01, b - a), offset: -a, start: a };
}
