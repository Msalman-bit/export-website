import { and, desc, eq, gte, isNotNull, lt, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { hasPasskeyHere } from '@/lib/auth/passkey-request';
import { guides, plural, top as topOf } from '@/lib/charts';
import { change } from '@/lib/dashboard';
import { Flash, type SP } from '../ui';
import { PasskeyConfirm } from '../forms';
import { ConfirmWatch } from '../confirm-motion';
import { resetAnalytics } from '../actions';
import { Bars, ChartCard, ChartTable, Columns, GuideLegend } from '../charts';
import { ChartTabs } from '../chart-tabs';

const DAY = 86_400_000;
const PRODUCTS = 6;    // most viewed products shown
const COUNTRIES = 5;   // countries shown; the rest are counted under the bars
const FIGURES = [['Product views', 'product_view'], ['Quotation requests', 'quote_submitted'], ['Sample requests', 'sample_requested'],
  ['Catalogue downloads', 'catalogue_download'], ['Datasheet downloads', 'datasheet_download'], ['New customer accounts', 'customer_registered'],
  ['Studio designs sent', 'studio_to_inquiry']] as const;
const date = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const region = (code: string) => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code; } catch { return code; }
};

/* First-party, cookieless counts (no IP, no identifier): views, basket, quotes, samples, downloads, registrations,
   countries from the CDN header. Laid out as Inquiries, Orders and Customers (charts.tsx): product views over the period
   on the left (a column a day, a week over 90 days, with the average and the trend over the finished ones), and on the
   right the way from a product view to a request, the most viewed products and the countries. */
export default async function Analytics({ searchParams }: { searchParams: SP }) {
  const u = await requireStaff('analytics.read');
  const sp = await searchParams;
  const days = Math.max(1, Math.min(365, Number(sp.days) || 30));
  // every count on the page covers the same whole UTC days, today included (so the figures and the graph agree), and
  // each change compares with the same number of days before them. The graph has a column a day, or over 90 days a
  // column a week of seven from the first day on, the last one shorter when the days do not divide into weeks
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const since = new Date(today.getTime() - (days - 1) * DAY);
  const before = new Date(since.getTime() - days * DAY);
  const weekly = days > 31;
  const span = weekly ? 7 : 1;
  const n = Math.ceil(days / span);
  const db = await getDb();
  const [byName, byNameBefore, topProducts, [{ viewed }], countries, byDay, [{ first }]] = await Promise.all([
    db.select({ name: s.events.name, n: sql<number>`count(*)::int` }).from(s.events).where(gte(s.events.createdAt, since)).groupBy(s.events.name),
    // the same counts over the period before, of the same length, for each figure's change
    db.select({ name: s.events.name, n: sql<number>`count(*)::int` }).from(s.events).where(and(gte(s.events.createdAt, before), lt(s.events.createdAt, since))).groupBy(s.events.name),
    db.select({ name: s.products.name, n: sql<number>`count(*)::int` }).from(s.events).innerJoin(s.products, eq(s.products.id, s.events.productId))
      .where(and(gte(s.events.createdAt, since), eq(s.events.name, 'product_view'), isNotNull(s.events.productId))).groupBy(s.products.name).orderBy(desc(sql`count(*)`)).limit(PRODUCTS),
    db.select({ viewed: sql<number>`count(distinct ${s.events.productId})::int` }).from(s.events).where(and(gte(s.events.createdAt, since), eq(s.events.name, 'product_view'))),
    db.select({ c: s.events.country, n: sql<number>`count(*)::int` }).from(s.events).where(and(gte(s.events.createdAt, since), sql`${s.events.country} <> ''`)).groupBy(s.events.country).orderBy(desc(sql`count(*)`)),
    db.select({ d: sql<string>`to_char(${s.events.createdAt}, 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` }).from(s.events).where(and(gte(s.events.createdAt, since), eq(s.events.name, 'product_view'))).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ first: sql<Date | null>`min(${s.events.createdAt})`.mapWith(s.events.createdAt) }).from(s.events).where(eq(s.events.name, 'product_view')),
  ]);
  const ev = Object.fromEntries(byName.map((e) => [e.name, e.n]));
  const evBefore = Object.fromEntries(byNameBefore.map((e) => [e.name, e.n]));
  const reset = can(u.role, 'analytics.reset');
  const [{ all }] = reset ? await db.select({ all: sql<number>`count(*)::int` }).from(s.events) : [{ all: 0 }];

  // product views a column; a name only every few columns, counting back from today, so the names never crowd
  const perDay = new Map(byDay.map((d) => [d.d, d.n]));
  const every = weekly ? 3 : n <= 7 ? 1 : 7;
  const cols = Array.from({ length: n }, (_, i) => {
    const from = new Date(since.getTime() + i * span * DAY);
    const to = new Date(Math.min(from.getTime() + (span - 1) * DAY, today.getTime()));
    let value = 0;
    for (let t = from.getTime(); t <= to.getTime(); t += DAY) value += perDay.get(new Date(t).toISOString().slice(0, 10)) ?? 0;
    const back = n - 1 - i;
    const short = back === 0 ? (weekly ? 'This week' : 'Today')
      : back % every || (n > 7 && i < 2) ? ''
      : n <= 7 ? date(from, { weekday: 'short' }) : date(from, { day: 'numeric', month: 'short' });
    const long = weekly ? `${date(from, { day: 'numeric', month: 'short' })} to ${date(to, { day: 'numeric', month: 'short' })}` : date(from, { weekday: 'long', day: 'numeric', month: 'long' });
    return { short, long, value };
  });
  const views = cols.reduce((t, c) => t + c.value, 0);   // the same as the Product views figure
  const per = weekly ? 'a week' : 'a day';
  // the average and the trend count from the column of the first product view ever, never the running one
  const trend = guides(cols.map((c) => c.value), first ? Math.max(0, Math.floor((first.getTime() - since.getTime()) / (span * DAY))) : -1);

  // from a product view to a request: each step with its share of the views
  const steps: [string, number][] = [['Product views', ev.product_view ?? 0], ['Added to an inquiry', ev.basket_add ?? 0], ['Quotation requests', ev.quote_submitted ?? 0], ['Sample requests', ev.sample_requested ?? 0]];
  const seen = steps[0][1];
  const share = (k: number) => (seen ? `${Math.round((k / seen) * 100)}% of views` : undefined);
  const places = topOf(countries.map((c) => [region(c.c), c.n] as [string, number]), COUNTRIES);

  return (
    <>
      <div className="admin-head"><h1>Analytics</h1>
        <nav className="dash-range" aria-label="Period">{[7, 30, 90].map((d) => <a key={d} href={`/admin/analytics?days=${d}`} aria-current={d === days ? 'true' : undefined}>{d} days</a>)}</nav></div>
      <Flash sp={sp} />
      {/* the period's figures in one card, each with its change on the period before (lime up, grey down; one caption under it) */}
      <dl className="an-figures" aria-label={`The last ${days} days`}>
        {FIGURES.map(([label, key]) => {
          const d = change(ev[key] ?? 0, evBefore[key] ?? 0);
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd><strong>{(ev[key] ?? 0).toLocaleString('en-GB')}</strong></dd>
              <dd className="an-change">
                {d ? <span className={`dash-chip${d.startsWith('+') ? '' : ' is-down'}`}>{d}<span className="sr-only"> on the {days} days before</span></span> : 'No change'}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="an-caption">Changes compare with the {days} days before.</p>
      <ChartTabs className="ch-row ch-row--analytics" names={['Views', 'Requests', 'Products', 'Countries']}>
        {/* the graph over time on the left, the other cards stacked on the right (as on the dashboard) */}
        <div className="ch-main">
          <ChartCard tab={0} title={`Product views per ${weekly ? 'week' : 'day'}`} figure={views} aside={<GuideLegend guides={trend} per={per} />}
            sub={<>in the last {days} days · {cols[n - 1].value} {weekly ? 'this week' : 'today'} so far</>}
            table={<ChartTable head={[weekly ? 'Week' : 'Day', 'Product views']} rows={cols.map((c) => [c.long, c.value])} />}>
            <Columns sparse unit={['view', 'views']} guides={trend} per={per} cols={cols}
              label={`Product views per ${weekly ? 'week' : 'day'}, the last ${days} days: ${views} in all, ${cols[n - 1].value} ${weekly ? 'this week' : 'today'}.`} />
          </ChartCard>
        </div>
        <div className="ch-side">
          <ChartCard tab={1} title="From view to request" figure={seen ? `${Math.round(((ev.quote_submitted ?? 0) / seen) * 100)}%` : '–'}
            sub={<>of product views led to a quotation request</>}>
            <Bars label={`From a product view to a request, the last ${days} days`} rows={steps.map(([label, value], i) => ({ label, value, note: i ? share(value) : undefined }))} />
          </ChartCard>
          <ChartCard tab={2} title="Most viewed products" figure={viewed} sub={<>{viewed === 1 ? 'product' : 'products'} viewed in the last {days} days</>}>
            {topProducts.length
              ? <Bars label={`Most viewed products, the last ${days} days`} rows={topProducts.map((p) => ({ label: p.name, value: p.n }))} />
              : <p className="ch-note">No product views yet. They are counted when a visitor opens a product page.</p>}
          </ChartCard>
          <ChartCard tab={3} title="Where visitors are" aside={<span className="ch-aside">{days} days</span>}>
            {places.rows.length ? (
              <>
                <Bars label={`Visits by country, the last ${days} days`} rows={places.rows.map(([label, value]) => ({ label, value }))} />
                {places.others ? <p className="ch-note">{plural(places.rest, 'more visit', 'more visits')} from {plural(places.others, 'other country', 'other countries')}.</p> : null}
              </>
            ) : <p className="ch-note">No country data yet. Countries come from the CDN’s country header (Cloudflare or Vercel), so they appear once the site runs behind one.</p>}
          </ChartCard>
        </div>
      </ChartTabs>
      <p className="t-small">For traffic sources and sessions, connect Google Analytics 4 in Settings; it loads only for visitors who accept analytics cookies.</p>
      {reset ? <ResetAnalytics total={all} passkey={await hasPasskeyHere(u.id)} /> : null}
    </>
  );
}

/* Resetting the analytics (administrators only): "Reset…" opens the warning, and its button resets only with the
   six-digit code the administrator's authenticator app shows now (resetAnalytics in ../actions). Typically used
   once, before launch, to clear the counts left by testing. */
function ResetAnalytics({ total, passkey }: { total: number; passkey: boolean }) {
  return (
    <section className="panel-box" id="reset"><h2>Reset the analytics</h2>
      {!total ? <p className="t-small">Nothing to reset: every count is at zero.</p> : (
        <details className="danger-zone">
          <summary className="btn btn--quiet-danger">Reset…</summary>
          <div className="danger-zone__body" role="group" aria-label="Reset the analytics">
            <p><strong>Reset all analytics counts? This can’t be undone.</strong></p>
            <p className="t-small">
              It removes every count recorded so far ({total.toLocaleString('en-GB')}): product views, list additions, quote and
              sample requests, downloads, new accounts and studio use, here and on the dashboard. Counting starts again
              from now. Inquiries, customers, orders and emails are not touched. The audit log keeps a record of who reset
              it and when, with the totals removed.
            </p>
            <form action={resetAnalytics} className="block">
              <input type="hidden" name="confirm" value="reset-analytics" />
              <div className="field">
                <label htmlFor="reset-code">Code from your authenticator app</label>
                <input id="reset-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
              </div>
              <ConfirmWatch />
              <div className="btn-row"><button className="btn btn--danger" type="submit">Reset the analytics</button></div>
              {passkey ? <PasskeyConfirm label="Reset with a passkey" /> : null}
            </form>
          </div>
        </details>
      )}
    </section>
  );
}
