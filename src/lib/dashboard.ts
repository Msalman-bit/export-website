/* The admin dashboard's period switch, its dot chart and the small words around them: plain functions, so they are
   tested on their own (tests/unit/dashboard.test.ts). Periods run back from now (the last 24 hours, 7 days, 30 days),
   so they need no time zone: the server's clock is UTC, the team's is not. */

const HOUR = 3_600_000;

export const RANGES = {
  '24h': { label: '24 hours', columns: 24, hours: 1, since: 'Last 24 hours', before: 'the 24 hours before' },
  '7d': { label: '7 days', columns: 28, hours: 6, since: 'Last 7 days', before: 'the 7 days before' },
  '30d': { label: '30 days', columns: 30, hours: 24, since: 'Last 30 days', before: 'the 30 days before' },
} as const;
export type RangeKey = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];

/** The period asked for in the address (?range=), or 30 days. */
export const readRange = (v: string | undefined): RangeKey => (v && (RANGE_KEYS as string[]).includes(v) ? (v as RangeKey) : '30d');

/** Where the period starts; the one before it starts the same length earlier. */
export function periodStart(range: RangeKey, now: Date, periodsBack = 1): Date {
  const r = RANGES[range];
  return new Date(now.getTime() - periodsBack * r.columns * r.hours * HOUR);
}

export type Column = { total: number; fresh: number; dots: number; freshDots: number };
export type Chart = { columns: Column[]; perDot: number; inPeriod: number; freshInPeriod: number; before: number };

/** Sorts inquiries into the chart's columns (oldest first, the last one ends now) and counts the period before.
    A column holds at most `rows` dots: past that, one dot stands for several inquiries (perDot). */
export function buildChart(range: RangeKey, now: Date, items: { at: Date; isNew: boolean }[], rows = 6): Chart {
  const r = RANGES[range];
  const span = r.hours * HOUR;
  const start = periodStart(range, now).getTime();
  const columns: Column[] = Array.from({ length: r.columns }, () => ({ total: 0, fresh: 0, dots: 0, freshDots: 0 }));
  let before = 0;
  for (const it of items) {
    const t = it.at.getTime();
    if (t > now.getTime()) continue;
    const i = Math.min(r.columns - 1, Math.floor((t - start) / span));
    if (i >= 0) { columns[i].total++; if (it.isNew) columns[i].fresh++; }
    else if (i >= -r.columns) before++;
  }
  const max = Math.max(0, ...columns.map((c) => c.total));
  const perDot = Math.max(1, Math.ceil(max / rows));
  for (const c of columns) {
    c.dots = Math.ceil(c.total / perDot);
    c.freshDots = Math.min(c.dots, Math.ceil(c.fresh / perDot));
  }
  return {
    columns, perDot, before,
    inPeriod: columns.reduce((n, c) => n + c.total, 0),
    freshInPeriod: columns.reduce((n, c) => n + c.fresh, 0),
  };
}

const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The few words under the chart, each at its column: how long ago, or the date for 30 days; the last is "Now". */
export function axisLabels(range: RangeKey, now: Date): { column: number; text: string }[] {
  const last = RANGES[range].columns - 1;
  if (range === '24h') return [{ column: 0, text: '24 h ago' }, { column: 6, text: '18 h ago' }, { column: 12, text: '12 h ago' }, { column: 18, text: '6 h ago' }, { column: last, text: 'Now' }];
  if (range === '7d') return [{ column: 0, text: '7 days ago' }, { column: 12, text: '4 days ago' }, { column: 20, text: '2 days ago' }, { column: last, text: 'Now' }];
  // 30 days: the date in the middle of the day-long column
  return [0, 7, 14, 21].map((column) => ({ column, text: shortDate(new Date(now.getTime() - (29.5 - column) * 24 * HOUR)) }))
    .concat({ column: last, text: 'Now' });
}

/** How long something has waited: "12 min", "3 h", "2 d". */
export function waited(from: Date, now: Date): string {
  const min = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 60_000));
  if (min < 60) return `${Math.max(1, min)} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / (24 * 60))} d`;
}

/** The change on the period before, for the small lime label: "+5", "−2", or null when it is the same. */
export function change(now: number, before: number): string | null {
  const d = now - before;
  return d === 0 ? null : d > 0 ? `+${d}` : `−${-d}`;
}
