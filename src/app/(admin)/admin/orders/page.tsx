import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { STATUS_LABEL } from '@/lib/status';
import { byCurrency, byMonth, days, guides, lastMonths, plural, wholeMoney } from '@/lib/charts';
import { Flash, Status, day, money, type SP } from '../ui';
import { ChartTabs } from '../chart-tabs';
import { AgeBars, ChartCard, ChartTable, Columns, GuideLegend, Ring } from '../charts';

const AGES = 6;   // open orders shown by age; the rest are counted under the bars

export default async function Orders({ searchParams }: { searchParams: SP }) {
  await requireStaff('orders.read');
  const sp = await searchParams;
  const db = await getDb();
  const stage = sp.stage && (s.ORDER_STATUSES as readonly string[]).includes(sp.stage) ? (sp.stage as s.OrderStatus) : null;
  const rows = await db.select({ o: s.orders, company: s.companies.name }).from(s.orders).leftJoin(s.companies, eq(s.companies.id, s.orders.companyId))
    .where(stage ? eq(s.orders.status, stage) : undefined).orderBy(desc(s.orders.createdAt)).limit(300);

  // the charts: every order (whatever the stage chosen), when it came, and since when it has been in its stage
  const now = new Date();
  const months = lastMonths(now);
  const all = await db.select({ id: s.orders.id, number: s.orders.number, status: s.orders.status, currency: s.orders.currency, total: s.orders.total, at: s.orders.createdAt, inquiryId: s.orders.inquiryId, company: s.companies.name })
    .from(s.orders).leftJoin(s.companies, eq(s.companies.id, s.orders.companyId));
  const open = all.filter((o) => o.status !== 'completed');
  // an order's stage changes are written on its inquiry's history: the latest change into the stage it is in now
  const linked = open.flatMap((o) => (o.inquiryId ? [o.inquiryId] : []));
  const moves = linked.length
    ? await db.select({ inquiryId: s.inquiryEvents.inquiryId, to: s.inquiryEvents.toStatus, at: sql<Date>`max(${s.inquiryEvents.createdAt})`.mapWith(s.inquiryEvents.createdAt) })
      .from(s.inquiryEvents).where(and(eq(s.inquiryEvents.kind, 'status'), inArray(s.inquiryEvents.inquiryId, linked))).groupBy(s.inquiryEvents.inquiryId, s.inquiryEvents.toStatus)
    : [];
  const since = (o: (typeof open)[number]) => moves.find((m) => m.inquiryId === o.inquiryId && m.to === o.status)?.at ?? o.at;
  const ages = open.map((o) => ({ o, total: days(o.at, now), inStage: days(since(o), now) })).sort((a, b) => b.total - a.total || b.inStage - a.inStage);
  const perStage = s.ORDER_STATUSES.map((st) => {
    const here = ages.filter((a) => a.o.status === st);
    return { st, n: all.filter((o) => o.status === st).length, longest: here.length ? Math.max(...here.map((a) => a.inStage)) : null };
  });
  const most = Math.max(1, ...perStage.map((p) => p.n));
  const openValue = byCurrency(open);
  const perMonth = byMonth(months, all, (o) => o.at);
  // the average and the trend count from the month of the first order ever, never this month (still running)
  const first = all.length ? new Date(Math.min(...all.map((o) => o.at.getTime()))) : null;
  const trend = guides(perMonth.map((l) => l.length), first ? months.findIndex((m) => m.end > first) : -1);
  const value = (list: typeof all) => byCurrency(list).map((v) => wholeMoney(v.total, v.currency));
  // the progress ring: the orders of the last 12 months, and older ones still open (so it never fills up with old ones)
  const ringed = all.filter((o) => o.status !== 'completed' || o.at >= months[0].start);
  const RING = [
    { stages: ['shipped', 'completed'], part: 'Shipped or completed', colour: 'Lime' },
    { stages: ['in_production', 'quality_inspection'], part: 'In production · and quality inspection', colour: 'Black' },
    { stages: ['order_confirmed'], part: 'Order confirmed · not started yet', colour: 'Grey' },
  ] as const;
  const [done, busy, waiting] = RING.map((g) => ringed.filter((o) => (g.stages as readonly string[]).includes(o.status)).length);

  return (
    <>
      <div className="admin-head"><h1>Orders and production</h1><a className="btn btn--secondary" href="/api/admin/export?table=orders">Export as CSV</a></div>
      <Flash sp={sp} />
      {/* the charts show from the first day: empty, they say so */}
      <ChartTabs className="ch-row ch-row--orders" names={['Per month', 'Progress', 'Production', 'By age']}>
        {/* the graph over time on the left, the other cards stacked on the right (as on the dashboard) */}
        <div className="ch-main">
          <ChartCard tab={0} title="Orders per month" figure={perMonth[11].length} aside={<GuideLegend guides={trend} per="a month" />}
            sub={<>this month so far · {plural(perMonth.reduce((n, l) => n + l.length, 0), 'order', 'orders')} in the last 12 months</>}
            table={<ChartTable head={['Month', 'Orders', 'Value']} rows={months.map((m, i) => [m.long, perMonth[i].length, value(perMonth[i]).join(' · ') || '–'])} />}>
            <Columns unit={['order', 'orders']} guides={trend} per="a month" label={`Orders per month, ${months[0].long} to ${months[11].long}: ${perMonth.map((l, i) => `${months[i].short} ${l.length}`).join(', ')}.`}
              cols={months.map((m, i) => ({ short: m.short, long: m.long, value: perMonth[i].length, lines: value(perMonth[i]) }))} />
          </ChartCard>
        </div>
        <div className="ch-side">
          <ChartCard tab={1} title="Order progress" aside={<span className="ch-aside">12 months</span>}
            table={<ChartTable head={['Colour', 'Stages', 'Orders']} rows={RING.map((g, i) => [g.colour, g.stages.map((st) => STATUS_LABEL[st]).join(', '), [done, busy, waiting][i]])} />}>
            <Ring done={done} busy={busy} waiting={waiting} parts={[RING[0].part, RING[1].part, RING[2].part]}
              label={`Order progress, ${plural(done + busy + waiting, 'order', 'orders')}: ${done} shipped or completed, ${busy} in production or quality inspection, ${waiting} confirmed and not started yet.`} />
            <p className="ch-note">Orders of the last 12 months, and older ones still open.</p>
          </ChartCard>
          <ChartCard tab={2} title="Production line" figure={open.length}
            sub={<>{open.length === 1 ? 'order' : 'orders'} open{openValue.length ? ` · ${openValue.map((v) => wholeMoney(v.total, v.currency)).join(' · ')}` : ''}</>}>
            <ol className="ch-stages" aria-label="Orders at each stage">
              {perStage.map((p) => (
                <li key={p.st}>
                  <a href={`/admin/orders?stage=${p.st}`} aria-current={stage === p.st ? 'true' : undefined}>
                    <span className="ch-stage__label">{STATUS_LABEL[p.st]}</span>
                    <strong className="ch-stage__n">{p.n}</strong>
                    <span className="ch-stage__bar" aria-hidden="true"><i style={{ width: `${((p.n / most) * 100).toFixed(1)}%` }} /></span>
                    <span className="ch-stage__note">{p.st === 'completed' ? 'delivered and closed' : p.longest !== null ? `longest here ${p.longest} d` : 'none waiting'}</span>
                  </a>
                </li>
              ))}
            </ol>
          </ChartCard>
          <ChartCard tab={3} title="Open orders by age" aside={<ul className="ch-legend" aria-hidden="true"><li><i />In this stage</li><li><i className="is-before" />Earlier stages</li></ul>}>
            {ages.length ? (
              <>
                <AgeBars label="Open orders, the longest-running first: days since confirmed, and days in the stage they are in now"
                  rows={ages.slice(0, AGES).map(({ o, total, inStage }) => ({ label: o.number, sub: o.company ?? 'No customer company', href: `/admin/orders/${o.id}`, total, inStage, stage: STATUS_LABEL[o.status] }))} />
                {ages.length > AGES ? <p className="ch-note">{plural(ages.length - AGES, 'more open order', 'more open orders')}, newer than these.</p> : null}
              </>
            ) : <p className="ch-note">{all.length ? 'No open orders. Every order is completed.' : 'No orders yet. An order is created from an accepted quotation on its inquiry.'}</p>}
          </ChartCard>
        </div>
      </ChartTabs>
      <p className="t-small">Orders are created from an accepted quotation on its inquiry.</p>
      {stage ? <p className="t-small">Showing orders at the stage “{STATUS_LABEL[stage]}”. <a className="link" href="/admin/orders">Show all orders</a></p> : null}
      <div className="table-wrap"><table className="data"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Created</th><th>Stage</th></tr></thead><tbody>
        {rows.map(({ o, company }) => <tr key={o.id}><td><a className="link" href={`/admin/orders/${o.id}`}>{o.number}</a></td><td>{company}</td><td>{money(o.total, o.currency)}</td><td>{day(o.createdAt)}</td><td><Status value={o.status} /></td></tr>)}
        {!rows.length ? <tr><td colSpan={5}>{stage ? 'No orders at this stage.' : 'No orders yet.'}</td></tr> : null}
      </tbody></table></div>
    </>
  );
}
