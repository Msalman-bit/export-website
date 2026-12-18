import { desc, ilike, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { countryName } from '@/lib/inquiry/countries';
import { byCurrency, byMonth, guides, lastMonths, plural, top, wholeMoney } from '@/lib/charts';
import { Flash, day, type SP } from '../ui';
import { LiveSearch } from '../live-search';
import { ChartTabs } from '../chart-tabs';
import { Bars, ChartCard, ChartTable, Columns, GuideLegend } from '../charts';

const TOP = 6;   // customers listed under Top customers

export default async function Customers({ searchParams }: { searchParams: SP }) {
  await requireStaff('customers.read');
  const sp = await searchParams;
  const db = await getDb();
  const rows = await db.select({
    c: s.companies,
    users: sql<number>`(select count(*)::int from users where company_id = ${s.companies.id})`,
    inquiries: sql<number>`(select count(*)::int from inquiries where company_id = ${s.companies.id})`,
    orders: sql<number>`(select count(*)::int from orders where company_id = ${s.companies.id})`,
  }).from(s.companies).where(sp.q ? ilike(s.companies.name, `%${sp.q.slice(0, 60)}%`) : undefined).orderBy(desc(s.companies.createdAt)).limit(300);

  // the charts: every company (whatever the search), when it joined, how far it has come, and what it has ordered
  const months = lastMonths(new Date());
  const [companies, asked, ordered, accounts] = await Promise.all([
    db.select({ id: s.companies.id, name: s.companies.name, country: s.companies.country, at: s.companies.createdAt }).from(s.companies),
    db.select({ id: s.inquiries.companyId }).from(s.inquiries).where(isNotNull(s.inquiries.companyId)).groupBy(s.inquiries.companyId),
    db.select({ id: s.orders.companyId, currency: s.orders.currency, n: sql<number>`count(*)::int`, total: sql<string>`sum(${s.orders.total})` })
      .from(s.orders).where(isNotNull(s.orders.companyId)).groupBy(s.orders.companyId, s.orders.currency),
    db.select({ id: s.users.companyId }).from(s.users).where(isNotNull(s.users.companyId)).groupBy(s.users.companyId),
  ]);
  const perMonth = byMonth(months, companies, (c) => c.at);
  const joined = perMonth.reduce((n, l) => n + l.length, 0);
  // the average and the trend count from the month of the first customer company, never this month (still running)
  const first = companies.length ? new Date(Math.min(...companies.map((c) => c.at.getTime()))) : null;
  const trend = guides(perMonth.map((l) => l.length), first ? months.findIndex((m) => m.end > first) : -1);
  // per company: its orders and their value in each currency
  const buys = new Map<string, { n: number; value: { currency: string; total: string }[] }>();
  for (const o of ordered) {
    const b = buys.get(o.id!) ?? { n: 0, value: [] };
    b.n += o.n; b.value.push({ currency: o.currency, total: o.total });
    buys.set(o.id!, b);
  }
  const name = new Map(companies.map((c) => [c.id, c.name]));
  const best = [...buys].map(([id, b]) => ({ id, ...b })).sort((a, b) => b.n - a.n || (name.get(a.id) ?? '').localeCompare(name.get(b.id) ?? ''));
  const steps = [
    { label: 'Customer companies', value: companies.length },
    { label: 'Sent an inquiry', value: asked.length },
    { label: 'Placed an order', value: buys.size },
    { label: 'Ordered again', value: best.filter((b) => b.n > 1).length },
  ];
  const byCountry = companies.reduce<Record<string, number>>((m, c) => { const k = c.country ? countryName(c.country) : 'Not given'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const countries = top(Object.entries(byCountry), 4);

  return (
    <>
      <div className="admin-head"><h1>Customers</h1><a className="btn btn--secondary" href="/api/admin/export?table=customers">Export as CSV</a></div>
      <Flash sp={sp} />
      {/* the charts show from the first day: empty, they say so */}
      <ChartTabs className="ch-row ch-row--customers" names={['Per month', 'To order', 'Top customers']}>
        {/* the graph over time on the left, the other cards stacked on the right (as on the dashboard) */}
        <div className="ch-main">
          <ChartCard tab={0} title="New customers per month" figure={companies.length} aside={<GuideLegend guides={trend} per="a month" />}
            sub={<>customer {companies.length === 1 ? 'company' : 'companies'} · {joined} new in the last 12 months</>}
            table={<ChartTable head={['Month', 'New customer companies']} rows={months.map((m, i) => [m.long, perMonth[i].length])} />}>
            <Columns unit={['new company', 'new companies']} guides={trend} per="a month" label={`New customer companies per month, ${months[0].long} to ${months[11].long}: ${perMonth.map((l, i) => `${months[i].short} ${l.length}`).join(', ')}.`}
              cols={months.map((m, i) => ({ short: m.short, long: m.long, value: perMonth[i].length, lines: perMonth[i].slice(0, 3).map((c) => c.name).concat(perMonth[i].length > 3 ? [`and ${perMonth[i].length - 3} more`] : []) }))} />
          </ChartCard>
        </div>
        <div className="ch-side">
          <ChartCard tab={1} title="From inquiry to order" figure={`${companies.length ? Math.round((buys.size / companies.length) * 100) : 0}%`} sub={<>of customers have ordered · {plural(accounts.length, 'has', 'have')} an account</>}>
            <Bars label="Customer companies at each step, from first inquiry to a repeat order" rows={steps.map((st, i) => ({ ...st, accent: i === steps.length - 1 && st.value > 0 }))} />
            {countries.rows.length ? (
              <>
                <h3 className="ch-sub">Where they are</h3>
                <Bars label="Customer companies by country" rows={countries.rows.map(([label, value]) => ({ label, value }))} />
                {countries.rest ? <p className="ch-note">{plural(countries.rest, 'more', 'more')} in {plural(countries.others, 'other country', 'other countries')}</p> : null}
              </>
            ) : null}
          </ChartCard>
          <ChartCard tab={2} title="Top customers" aside={<span className="ch-aside">By orders</span>}>
            {best.length ? (
              <>
                <Bars label="Customers with the most orders" rows={best.slice(0, TOP).map((b) => ({
                  label: name.get(b.id) ?? 'Customer', value: b.n, href: `/admin/customers/${b.id}`,
                  note: byCurrency(b.value).map((v) => wholeMoney(v.total, v.currency)).join(' · '),
                }))} />
                {best.length > TOP ? <p className="ch-note">{plural(best.length - TOP, 'more customer', 'more customers')} with orders</p> : null}
              </>
            ) : <p className="ch-note">No orders yet. Customers appear here once they order.</p>}
          </ChartCard>
        </div>
      </ChartTabs>
      <LiveSearch><div className="field"><label htmlFor="q">Company name</label><input id="q" name="q" defaultValue={sp.q} /></div><button className="btn btn--primary" type="submit">Search</button></LiveSearch>
      <div className="table-wrap"><table className="data"><thead><tr><th>Company</th><th>Country</th><th>Accounts</th><th>Inquiries</th><th>Orders</th><th>Since</th></tr></thead><tbody>
        {rows.map(({ c, users, inquiries, orders }) => <tr key={c.id}><td><a className="link" href={`/admin/customers/${c.id}`}>{c.name}</a></td><td>{countryName(c.country)}</td><td>{users}</td><td>{inquiries}</td><td>{orders}</td><td>{day(c.createdAt)}</td></tr>)}
        {!rows.length ? <tr><td colSpan={6}>{sp.q ? `No company name contains “${sp.q.slice(0, 60)}”.` : 'No customer companies yet.'}</td></tr> : null}
      </tbody></table></div>
    </>
  );
}
