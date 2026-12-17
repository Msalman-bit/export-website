import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { STATUS_LABEL } from '@/lib/status';
import { RANGES, RANGE_KEYS, axisLabels, buildChart, change, duration, median, periodStart, readRange, waited, type RangeKey } from '@/lib/dashboard';
import { averageText } from '@/lib/charts';
import { startInquiryReview } from './actions';
import { DashTabs } from './dash-tabs';
import { Flash, fmt, money, type SP } from './ui';

/* The dashboard: the latest inquiries under status tabs, what is waiting on the team (Needs you), the inquiries of the
   chosen period as one big number beside a small dot chart (one dot per inquiry; lime while still new) with the
   figures that matter under it, and the pages still to review before launch. Each part shows only to a role that may
   open what it lists. */

const TYPE_LABEL: Record<string, string> = {
  quote: 'Quotation request', sample: 'Sample request', distributor: 'Distributor application', partnership: 'Partnership inquiry', contact: 'Message',
};
const QUEUE = 5;        // cards in Needs you; the rest behind "more"
const TODO = 5;         // pages listed under Before launch
const MAX_ROWS = 6;     // dots a chart column holds before one dot stands for several inquiries
const DAY_MS = 86_400_000;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const count = sql<number>`count(*)::int`;
const when = <T,>(ok: boolean, q: () => Promise<T>, otherwise: T): Promise<T> => (ok ? q() : Promise.resolve(otherwise));
const dayMonth = (d: Date, now: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getUTCFullYear() !== now.getUTCFullYear() ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const longDate = (d: Date) => `${d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
const pct = (i: number, n: number) => `${(((i + 0.5) / n) * 100).toFixed(2)}%`;   // the middle of column i of n

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const u = await requireStaff();
  const sp = await searchParams;
  const db = await getDb();
  const range = readRange(sp.range);
  const r = RANGES[range];
  const now = new Date();
  const since = periodStart(range, now);
  const see = {
    inquiries: can(u.role, 'inquiries.read'), review: can(u.role, 'inquiries.write'), quotations: can(u.role, 'quotations.write'),
    analytics: can(u.role, 'analytics.read'), content: can(u.role, 'content.write'), facts: can(u.role, 'facts.write'), catalogue: can(u.role, 'catalogue.write'),
  };

  // the status tabs over the inquiry list (?status=), and the address of any tab or period with the other kept
  const tab = sp.status && (s.INQUIRY_STATUSES as readonly string[]).includes(sp.status) ? (sp.status as s.InquiryStatus) : null;
  const link = (to: { range?: RangeKey; status?: string | null }, hash = '') => {
    const q = new URLSearchParams();
    const rr = to.range ?? range; const st = to.status === undefined ? tab : to.status;
    if (rr !== '30d') q.set('range', rr);
    if (st) q.set('status', st);
    return `/admin${q.size ? `?${q}` : ''}${hash}`;
  };

  const [[{ first }], recent, byStatus, newAt, newest, [drafts], draftList, firstLooks, [ordered], events, latest, review] = await Promise.all([
    // when the first inquiry ever came: the chart's average counts from there
    when<{ first: Date | null }[]>(see.inquiries, () => db.select({ first: sql<Date | null>`min(${s.inquiries.createdAt})`.mapWith(s.inquiries.createdAt) }).from(s.inquiries), [{ first: null }]),
    // this period's inquiries and the period before's, for the number, its change, the chart and the figures
    when(see.inquiries, () => db.select({ at: s.inquiries.createdAt, status: s.inquiries.status, type: s.inquiries.type }).from(s.inquiries).where(gte(s.inquiries.createdAt, periodStart(range, now, 2))), []),
    when(see.inquiries, () => db.select({ status: s.inquiries.status, n: count }).from(s.inquiries).groupBy(s.inquiries.status), []),
    when(see.inquiries, () => db.select({ at: s.inquiries.createdAt }).from(s.inquiries).where(eq(s.inquiries.status, 'new')), []),
    when(see.inquiries, () => db.select({ id: s.inquiries.id, reference: s.inquiries.reference, type: s.inquiries.type, company: s.inquiries.companyName, country: s.inquiries.country, at: s.inquiries.createdAt })
      .from(s.inquiries).where(eq(s.inquiries.status, 'new')).orderBy(asc(s.inquiries.createdAt)).limit(QUEUE), []),
    when(see.quotations, () => db.select({ n: count }).from(s.quotations).where(eq(s.quotations.status, 'draft')), [{ n: 0 }]),
    when(see.quotations, () => db.select({ id: s.quotations.id, number: s.quotations.number, total: s.quotations.total, currency: s.quotations.currency, at: s.quotations.createdAt, inquiryId: s.quotations.inquiryId, company: s.inquiries.companyName })
      .from(s.quotations).innerJoin(s.inquiries, eq(s.inquiries.id, s.quotations.inquiryId)).where(eq(s.quotations.status, 'draft')).orderBy(asc(s.quotations.createdAt)).limit(QUEUE), []),
    // when each of this period's inquiries was first moved on from New inquiry (its first status change)
    when(see.inquiries, () => db.select({ at: s.inquiries.createdAt, first: sql<Date>`min(${s.inquiryEvents.createdAt})`.mapWith(s.inquiryEvents.createdAt) }).from(s.inquiryEvents)
      .innerJoin(s.inquiries, eq(s.inquiries.id, s.inquiryEvents.inquiryId))
      .where(and(eq(s.inquiryEvents.kind, 'status'), gte(s.inquiries.createdAt, since))).groupBy(s.inquiries.id, s.inquiries.createdAt), []),
    when(see.inquiries, () => db.select({ n: sql<number>`count(distinct ${s.orders.inquiryId})::int` }).from(s.orders)
      .innerJoin(s.inquiries, eq(s.inquiries.id, s.orders.inquiryId)).where(gte(s.inquiries.createdAt, since)), [{ n: 0 }]),
    when(see.analytics, () => db.select({ name: s.events.name, n: count }).from(s.events).where(gte(s.events.createdAt, since)).groupBy(s.events.name), []),
    when(see.inquiries, () => db.select().from(s.inquiries).where(tab ? eq(s.inquiries.status, tab) : undefined).orderBy(desc(s.inquiries.createdAt)).limit(7), []),
    when(see.content, () => db.select({ title: s.pages.title, id: s.pages.id, note: s.pages.reviewNote, status: s.pages.status }).from(s.pages).where(eq(s.pages.needsReview, true)), []),
  ]);
  const items = newest.length
    ? await db.select({ id: s.inquiryItems.inquiryId, n: count }).from(s.inquiryItems).where(inArray(s.inquiryItems.inquiryId, newest.map((i) => i.id))).groupBy(s.inquiryItems.inquiryId)
    : [];
  const itemCount = Object.fromEntries(items.map((i) => [i.id, i.n]));
  const ev = Object.fromEntries(events.map((e) => [e.name, e.n]));
  const perStatus: Record<string, number> = Object.fromEntries(byStatus.map((b) => [b.status, b.n]));
  const all = { n: byStatus.reduce((n, b) => n + b.n, 0) };
  const fresh = { n: perStatus.new ?? 0 };
  // a tab for each status that has inquiries (and the one chosen), in the order they move through
  const tabs = s.INQUIRY_STATUSES.filter((st) => perStatus[st] || st === tab);

  // Needs you: new inquiries and quotations not sent yet, the longest waiting first; how long new ones wait
  const queue = [
    ...newest.map((i) => ({
      key: i.id, at: i.at, ref: i.reference, href: `/admin/inquiries/${i.id}`, inquiryId: i.id, quiet: false,
      title: `${TYPE_LABEL[i.type] ?? 'Inquiry'} from ${i.company}`,
      sub: [i.country, itemCount[i.id] ? plural(itemCount[i.id], 'product', 'products') : ''].filter(Boolean).join(' · '),
    })),
    ...draftList.map((q) => ({
      key: q.id, at: q.at, ref: q.number, href: `/admin/inquiries/${q.inquiryId}`, inquiryId: null, quiet: true,
      title: `Quotation to send to ${q.company}`, sub: `${money(q.total, q.currency)} · written, not sent yet`,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, QUEUE);
  const waiting = fresh.n + drafts.n;
  const ages = newAt.map((i) => now.getTime() - i.at.getTime());
  const stale = ages.filter((a) => a > DAY_MS).length;

  // the period: its number, the change on the period before, the chart, and its figures
  const inPeriod = recent.filter((i) => i.at >= since);
  const chart = buildChart(range, now, recent.map((i) => ({ at: i.at, isNew: i.status === 'new' })), MAX_ROWS, first);
  const delta = change(chart.inPeriod, chart.before);
  const n = chart.columns.length;
  const ofType = (...types: string[]) => inPeriod.filter((i) => types.includes(i.type)).length;
  const toReview = median(firstLooks.map((f) => f.first.getTime() - f.at.getTime()));
  const stats: [string, string | number][] = [];
  if (see.inquiries) {
    stats.push(['Quotation requests', ofType('quote')], ['Sample requests', ofType('sample')]);
    const other = ofType('distributor', 'partnership', 'contact');
    if (other) stats.push(['Other messages', other]);
    stats.push(['Typical time to review', toReview === null ? '–' : duration(toReview)], ['Became orders', ordered.n]);
  }
  if (see.analytics) stats.push(['Product views', ev.product_view ?? 0]);

  return (
    <div className="dash">
      <div className="dash-head">
        <div><h1>Good to see you, {u.name || 'team'}</h1><p className="dash-head__date t-small">{longDate(now)}</p></div>
        <div className="dash-head__tools">
          {see.inquiries || see.analytics ? (
            <nav className="dash-range" aria-label="Period">
              {RANGE_KEYS.map((k) => <a key={k} href={link({ range: k })} aria-current={k === range ? 'true' : undefined}>{RANGES[k].label}</a>)}
            </nav>
          ) : null}
          {see.inquiries ? <a className="btn btn--primary btn--sm" href="/admin/inquiries?status=new">Open new inquiries</a> : null}
        </div>
      </div>
      <Flash sp={sp} />
      {/* two columns side by side, each stacking its own cards: the inquiries (the graph, then the latest) on the left, what
          is waiting (Needs you, then Before launch) on the right. Narrower, one column; a phone puts the latest first */}
      <div className="dash-grid">
        {stats.length || see.inquiries ? (
          <div className="dash-main">
            {stats.length ? (
              <section className="dash-card dash-pulse" aria-labelledby="pulse-title">
                <div className="dash-card__head">
                  <h2 id="pulse-title">{see.inquiries ? 'Inquiries' : 'Figures'}</h2>
                  {see.inquiries ? (
                    <ul className="dash-legend" aria-hidden="true">
                      <li><i />Received</li><li><i className="is-new" />Still new</li>
                      {chart.average ? <li><i className="is-avg" />Average {averageText(chart.average)} {r.unit === 'hour' ? 'an hour' : 'a day'}</li> : null}
                      {chart.perDot > 1 ? <li>1 dot = {chart.perDot}</li> : null}
                    </ul>
                  ) : <span className="dash-note">{r.since}</span>}
                </div>
                {see.inquiries ? (
                  <div className="dash-pulse__body">
                    <div className="dash-big">
                      <span className="dash-big__label">Received · {r.since.toLowerCase()}</span>
                      <strong className="dash-big__n">{chart.inPeriod}</strong>
                      <span className="dash-big__delta">{delta ? <><span className={`dash-chip${delta.startsWith('+') ? '' : ' is-down'}`}>{delta}</span>on {r.before}</> : <>Same as {r.before}</>}</span>
                      {chart.freshInPeriod ? <span className="dash-big__sub">{chart.freshInPeriod} of them still new</span> : null}
                    </div>
                    {/* one column a day (an hour over 24 hours), one dot an inquiry from the bottom; hover or tap a column for its count */}
                    <div className="dash-chart">
                      <div className="dash-plot" style={{ '--rows': chart.rows } as React.CSSProperties} role="img"
                        aria-label={`Inquiries received, ${r.since.toLowerCase()}: ${chart.inPeriod}, of which ${chart.freshInPeriod} still new${chart.peak ? `. ${chart.peak.text}` : ''}${chart.average ? `. Average ${averageText(chart.average)} ${r.unit === 'hour' ? 'an hour' : 'a day'}` : ''}.`}>
                        {chart.peak ? (
                          <span className={`dash-peak${chart.peak.column < n * 0.25 ? ' is-start' : chart.peak.column > n * 0.75 ? ' is-end' : ''}`} style={{ left: pct(chart.peak.column, n) }}>{chart.peak.text}</span>
                        ) : null}
                        {chart.columns.map((c, i) => (
                          <span key={i} className={`dash-col${i === n - 1 ? ' is-now' : ''}${i < 3 ? ' is-start' : i > n - 4 ? ' is-end' : ''}`}>
                            {c.dots ? Array.from({ length: c.dots }, (_, d) => <i key={d} className={d < c.freshDots ? 'is-new' : undefined} />) : <i className="is-empty" />}
                            <span className="dash-tip"><strong>{plural(c.total, 'inquiry', 'inquiries')}</strong>{c.label}{c.fresh ? ` · ${c.fresh} still new` : ''}</span>
                          </span>
                        ))}
                        {/* the average of the finished days (hours), a dashed line at its height in dots */}
                        {chart.average ? <i className="dash-avg" aria-hidden="true" style={{ '--avg': chart.average / chart.perDot } as React.CSSProperties} /> : null}
                      </div>
                      <div className="dash-axis" aria-hidden="true">
                        {axisLabels(range, now).map((text) => <span key={text}>{text}</span>)}
                      </div>
                    </div>
                  </div>
                ) : null}
                <dl className="dash-stats">{stats.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>
                {see.inquiries && stale ? (
                  <div className="dash-alert"><p><span><strong>{plural(stale, 'new inquiry', 'new inquiries')}</strong> {stale === 1 ? 'has' : 'have'} waited more than a day.</span></p><a className="btn btn--primary btn--sm" href="/admin/inquiries?status=new">{stale === 1 ? 'Open it' : 'Open them'} →</a></div>
                ) : null}
                <div className="dash-foot">
                  {see.inquiries && chart.inPeriod ? (
                    <details className="dash-days">
                      <summary>Show as a table</summary>
                      <table className="data">
                        <thead><tr><th>{r.unit === 'hour' ? 'Hour' : 'Day'}</th><th>Received</th><th>Still new</th></tr></thead>
                        <tbody>{chart.columns.map((c, i) => (c.total ? <tr key={i}><td>{c.label}</td><td>{c.total}</td><td>{c.fresh}</td></tr> : null))}</tbody>
                      </table>
                    </details>
                  ) : null}
                  {can(u.role, 'analytics.reset') ? <span>Product views come from Analytics. <a className="link" href="/admin/analytics#reset">Reset the counts</a> (for example after testing, before launch).</span> : null}
                </div>
              </section>
            ) : null}

            {see.inquiries ? (
              <section className="dash-card dash-latest" id="inquiries" aria-labelledby="latest-title">
                <div className="dash-card__head"><h2 id="latest-title">Latest inquiries</h2><a className="dash-more" href={tab ? `/admin/inquiries?status=${tab}` : '/admin/inquiries'}>All {tab ? (perStatus[tab] ?? 0) : all.n} →</a></div>
                {/* the status tabs: on a phone this box is the first thing under the greeting, the tabs at its top */}
                {all.n ? (
                  <DashTabs>
                    <a href={link({ status: null }, '#inquiries')} aria-current={!tab ? 'true' : undefined}>All<span className="dash-tabs__n"><span className="sr-only">: </span>{all.n}</span></a>
                    {tabs.map((st) => (
                      <a key={st} href={link({ status: st }, '#inquiries')} aria-current={st === tab ? 'true' : undefined} className={st === 'new' ? 'is-new' : undefined}>
                        {STATUS_LABEL[st]}<span className="dash-tabs__n"><span className="sr-only">: </span>{perStatus[st] ?? 0}</span>
                      </a>
                    ))}
                  </DashTabs>
                ) : null}
                {latest.length ? (
                  <div className="table-wrap"><table className="dash-list"><thead><tr><th>Inquiry</th><th>Progress</th><th>Status</th></tr></thead><tbody>
                    {latest.map((i) => {
                      const stepNo = s.INQUIRY_STATUSES.indexOf(i.status) + 1;
                      return (
                        <tr key={i.id}>
                          {/* the company (the link to the inquiry), and under it the reference, the country and the day it came */}
                          <td><a className="dash-row" href={`/admin/inquiries/${i.id}`}>{i.companyName}</a>
                            <span className="dash-row__sub"><span className="mono">{i.reference}</span>{i.country ? ` · ${i.country}` : ''} · {dayMonth(i.createdAt, now)}</span></td>
                          {/* how far it has come: one mark per step from New inquiry to Completed */}
                          <td><span className={`dash-steps${i.status === 'new' ? ' is-new' : ''}`} role="img" aria-label={`Step ${stepNo} of ${s.INQUIRY_STATUSES.length}`}>
                            {s.INQUIRY_STATUSES.map((st, k) => <i key={st} className={k < stepNo ? 'is-done' : undefined} />)}
                          </span></td>
                          <td><span className={`dash-pill${i.status === 'new' ? ' is-new' : ''}`}>{STATUS_LABEL[i.status] ?? i.status}</span></td>
                        </tr>
                      );
                    })}
                  </tbody></table></div>
                ) : <p className="dash-empty">{tab ? `No inquiries with the status “${STATUS_LABEL[tab]}” at the moment.` : 'No inquiries yet. They arrive here from the website’s quotation, sample and contact forms.'}</p>}
              </section>
            ) : null}
          </div>
        ) : null}
        {see.inquiries || see.quotations || (see.content && review.length) ? (
          <div className="dash-side">
            {see.inquiries || see.quotations ? (
              <section className="dash-card dash-needs" aria-labelledby="needs-title">
                <div className="dash-card__head">
                  <h2 id="needs-title">Needs you{waiting ? <span className="dash-count"><span className="sr-only">: </span>{waiting}</span> : null}</h2>
                  {see.inquiries ? <a className="dash-more" href="/admin/inquiries">All inquiries →</a> : null}
                </div>
                {queue.length ? (
                  <ul className="dash-queue">
                    {queue.map((t) => (
                      <li key={t.key} className={`dash-task${t.quiet ? ' dash-task--quiet' : ''}`}>
                        <div className="dash-task__top"><span className="dash-ref">{t.ref}</span><span className="dash-age" title={fmt(t.at)}><span className="sr-only">Waiting </span>{waited(t.at, now)}</span></div>
                        <p className="dash-task__title">{t.title}</p>
                        {t.sub ? <p className="dash-task__sub">{t.sub}</p> : null}
                        <div className="dash-task__actions">
                          <a className="btn btn--primary" href={t.href}>Open</a>
                          {t.inquiryId && see.review ? (
                            <form action={startInquiryReview}><input type="hidden" name="id" value={t.inquiryId} /><button className="btn btn--secondary" type="submit">Start review</button></form>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="dash-empty">Nothing is waiting. New inquiries appear here first.</p>}
                {waiting > queue.length ? <a className="link t-small" href="/admin/inquiries?status=new">{plural(waiting - queue.length, 'more', 'more')} waiting</a> : null}
                {ages.length ? <p className="dash-foot">New inquiries wait {duration(ages.reduce((a, b) => a + b, 0) / ages.length)} on average · the longest {duration(Math.max(...ages))}</p> : null}
              </section>
            ) : null}

            {see.content && review.length ? (
              <section className="dash-card dash-launch" aria-labelledby="launch-title">
                <div className="dash-card__head"><h2 id="launch-title">Before launch</h2></div>
                <p className="dash-note">Pages marked for review. Legal pages need a qualified adviser.</p>
                <ul className="dash-todo">
                  {review.slice(0, TODO).map((p) => <li key={p.id}><div><a href={`/admin/pages/${p.id}`}>{p.title}</a><span>{p.status === 'draft' ? 'Draft · ' : ''}{p.note}</span></div></li>)}
                </ul>
                {review.length > TODO ? <a className="link t-small" href="/admin/pages">{plural(review.length - TODO, 'more page', 'more pages')} to review in Pages and SEO</a> : null}
                {see.facts || see.catalogue ? (
                  <div className="dash-launch__links">
                    {see.facts ? <a className="link" href="/admin/facts">Enter and verify business facts</a> : null}
                    {see.catalogue ? <a className="link" href="/admin/categories">Publish only the categories you supply</a> : null}
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
