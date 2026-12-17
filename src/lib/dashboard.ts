/* The admin dashboard's period switch, its dot chart and the small words around them: plain functions, so they are
   tested on their own (tests/unit/dashboard.test.ts). 24 hours runs back from now, an hour a column; 7 and 30 days are
   whole days (UTC, as every date in the admin), the last column today. */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const RANGES = {
  '24h': { label: '24 hours', columns: 24, unit: 'hour', since: 'Last 24 hours', before: 'the 24 hours before' },
  '7d': { label: '7 days', columns: 7, unit: 'day', since: 'Last 7 days', before: 'the 7 days before' },
  '30d': { label: '30 days', columns: 30, unit: 'day', since: 'Last 30 days', before: 'the 30 days before' },
} as const;
export type RangeKey = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];

/** The period asked for in the address (?range=), or 30 days. */
export const readRange = (v: string | undefined): RangeKey => (v && (RANGE_KEYS as string[]).includes(v) ? (v as RangeKey) : '30d');

const span = (range: RangeKey) => (RANGES[range].unit === 'hour' ? HOUR : DAY);

/** Where the period starts (its first column); with periodsBack 2, where the period before it starts. */
export function periodStart(range: RangeKey, now: Date, periodsBack = 1): Date {
  const r = RANGES[range];
  const first = r.unit === 'hour'
    ? now.getTime() - r.columns * HOUR
    : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (r.columns - 1) * DAY;
  return new Date(first - (periodsBack - 1) * r.columns * span(range));
}

const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** What a column is called in its hover note, the table and the busiest-day note: "2 Dec", "Today"; "3 h ago". */
export function columnLabel(range: RangeKey, now: Date, column: number): string {
  const r = RANGES[range];
  const back = r.columns - 1 - column;
  if (r.unit === 'hour') return back === 0 ? 'This hour' : `${back} h ago`;
  return back === 0 ? 'Today' : shortDate(new Date(periodStart(range, now).getTime() + column * DAY));
}

export type Column = { label: string; total: number; fresh: number; dots: number; freshDots: number };
export type Chart = {
  columns: Column[]; rows: number; perDot: number; inPeriod: number; freshInPeriod: number; before: number;
  /** The busiest column, when one stands out (two or more inquiries). */
  peak: { column: number; text: string } | null;
};

/** Sorts inquiries into the chart's columns and counts the period before. The chart is as tall as its fullest column
    (at least 4 rows, at most `maxRows`): past that, one dot stands for several inquiries (perDot). */
export function buildChart(range: RangeKey, now: Date, items: { at: Date; isNew: boolean }[], maxRows = 6): Chart {
  const r = RANGES[range];
  const step = span(range);
  const start = periodStart(range, now).getTime();
  const columns: Column[] = Array.from({ length: r.columns }, (_, i) => ({ label: columnLabel(range, now, i), total: 0, fresh: 0, dots: 0, freshDots: 0 }));
  let before = 0;
  for (const it of items) {
    const t = it.at.getTime();
    if (t > now.getTime()) continue;
    const i = Math.min(r.columns - 1, Math.floor((t - start) / step));
    if (i >= 0) { columns[i].total++; if (it.isNew) columns[i].fresh++; }
    else if (i >= -r.columns) before++;
  }
  const max = Math.max(0, ...columns.map((c) => c.total));
  const perDot = Math.max(1, Math.ceil(max / maxRows));
  for (const c of columns) {
    c.dots = Math.ceil(c.total / perDot);
    c.freshDots = Math.min(c.dots, Math.ceil(c.fresh / perDot));
  }
  // the latest of the fullest columns, named when it holds two or more
  let peak: Chart['peak'] = null;
  if (max >= 2) {
    const column = columns.map((c) => c.total).lastIndexOf(max);
    peak = { column, text: `Busiest ${r.unit === 'hour' ? 'hour' : 'day'} · ${columns[column].label} · ${max}` };
  }
  return {
    columns, perDot, before, peak,
    rows: Math.max(4, Math.ceil(max / perDot)),
    inPeriod: columns.reduce((n, c) => n + c.total, 0),
    freshInPeriod: columns.reduce((n, c) => n + c.fresh, 0),
  };
}

/** The few words under the chart, each at its column; the last is "Today" (or "Now" over 24 hours). */
export function axisLabels(range: RangeKey, now: Date): { column: number; text: string }[] {
  const at = range === '24h' ? [0, 6, 12, 18] : range === '7d' ? [0, 3] : [0, 7, 14, 21];
  const last = RANGES[range].columns - 1;
  return at.map((column) => ({ column, text: range === '24h' ? `${last + 1 - column} h ago` : columnLabel(range, now, column) }))
    .concat({ column: last, text: range === '24h' ? 'Now' : 'Today' });
}

/** How long something has waited: "12 min", "3 h", "2 d". */
export function waited(from: Date, now: Date): string {
  return duration(now.getTime() - from.getTime());
}

/** A length of time in the same words: "12 min", "3 h", "2 d". */
export function duration(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${Math.max(1, min)} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / (24 * 60))} d`;
}

/** The middle value of a list (the mean of the two middle ones for an even count), or null for none. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** The change on the period before, for the small label: "+5", "−2", or null when it is the same. */
export function change(now: number, before: number): string | null {
  const d = now - before;
  return d === 0 ? null : d > 0 ? `+${d}` : `−${-d}`;
}
