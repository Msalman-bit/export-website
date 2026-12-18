import { and, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import * as s from '@/lib/db/schema';
import { requireStaff } from '@/lib/auth/session';
import { STATUS_LABEL } from '@/lib/status';
import { countryName } from '@/lib/inquiry/countries';
import { byMonth, guides, lastMonths, plural, top } from '@/lib/charts';
import { Flash, Status, day, type SP } from '../ui';
import { LiveSearch } from '../live-search';
import { ChartTabs } from '../chart-tabs';
import { Bars, ChartCard, ChartTable, Columns, GuideLegend } from '../charts';

const ASKED: [s.InquiryType, string][] = [
  ['quote', 'Quotation requests'], ['sample', 'Sample requests'], ['distributor', 'Distributor applications'], ['partnership', 'Partnership inquiries'], ['contact', 'Messages'],
];

export default async function Inquiries({ searchParams }: { searchParams: SP }) {
  await requireStaff('inquiries.read');
  const sp = await searchParams;
  const db = await getDb();
  const where: SQL[] = [];
  if (sp.status && (s.INQUIRY_STATUSES as readonly string[]).includes(sp.status)) where.push(eq(s.inquiries.status, sp.status as s.InquiryStatus));
  if (sp.type) where.push(eq(s.inquiries.type, sp.type as s.InquiryType));
  if (sp.q) { const q = `%${sp.q.slice(0, 60)}%`; where.push(or(ilike(s.inquiries.reference, q), ilike(s.inquiries.companyName, q), ilike(s.inquiries.email, q), ilike(s.inquiries.contactName, q))!); }
  const rows = await db.select({
    i: s.inquiries, items: sql<number>`(select count(*)::int from inquiry_items where inquiry_id = ${s.inquiries.id})`,
  }).from(s.inquiries).where(where.length ? and(...where) : undefined).orderBy(desc(s.inquiries.createdAt)).limit(200);
  const counts = await db.select({ status: s.inquiries.status, n: sql<number>`count(*)::int` }).from(s.inquiries).groupBy(s.inquiries.status);
  const cn = Object.fromEntries(counts.map((c) => [c.status, c.n]));

  // the charts: the last twelve months of inquiries (whatever the filter), and where every inquiry stands now
  const months = lastMonths(new Date());
  const year = await db.select({ at: s.inquiries.createdAt, type: s.inquiries.type, country: s.inquiries.country })
    .from(s.inquiries).where(gte(s.inquiries.createdAt, months[0].start));
  const perMonth = byMonth(months, year, (i) => i.at);
  // the average and the trend count from the month of the first inquiry ever, never this month (still running)
  const [{ first }] = await db.select({ first: sql<Date | null>`min(${s.inquiries.createdAt})`.mapWith(s.inquiries.createdAt) }).from(s.inquiries);
  const trend = guides(perMonth.map((l) => l.length), first ? months.findIndex((m) => m.end > first) : -1);
  const ofType = (list: typeof year, t: string) => list.filter((i) => (t === 'other' ? !['quote', 'sample'].includes(i.type) : i.type === t)).length;
  const mix = (list: typeof year) => ([[ofType(list, 'quote'), 'quotation request', 'quotation requests'], [ofType(list, 'sample'), 'sample request', 'sample requests'], [ofType(list, 'other'), 'other', 'other']] as const)
    .filter(([n]) => n).map(([n, one, many]) => plural(n, one, many));
  const total = counts.reduce((n, c) => n + c.n, 0);
  const done = cn.completed ?? 0;
  const byCountry = year.reduce<Record<string, number>>((m, i) => { const k = i.country ? countryName(i.country) : 'Not given'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const countries = top(Object.entries(byCountry), 5);

  return (
    <>
      <div className="admin-head"><h1>Inquiries</h1><a className="btn btn--secondary" href="/api/admin/export?table=inquiries">Export as CSV</a></div>
      <Flash sp={sp} />
      {/* the charts show from the first day: empty, they say so */}
      <ChartTabs className="ch-row ch-row--inquiries" names={['Per month', 'Status', 'Asked for']}>
        {/* the graph over time on the left, the other cards stacked on the right (as on the dashboard) */}
        <div className="ch-main">
          <ChartCard tab={0} title="Inquiries per month" figure={perMonth[11].length} aside={<GuideLegend guides={trend} per="a month" />}
            sub={<>this month so far · {plural(year.length, 'inquiry', 'inquiries')} in the last 12 months</>}
            table={<ChartTable head={['Month', 'Received', 'Quotation requests', 'Sample requests', 'Other']} rows={months.map((m, i) => [m.long, perMonth[i].length, ofType(perMonth[i], 'quote'), ofType(perMonth[i], 'sample'), ofType(perMonth[i], 'other')])} />}>
            <Columns unit={['inquiry', 'inquiries']} guides={trend} per="a month" label={`Inquiries received per month, ${months[0].long} to ${months[11].long}: ${perMonth.map((l, i) => `${months[i].short} ${l.length}`).join(', ')}.`}
              cols={months.map((m, i) => ({ short: m.short, long: m.long, value: perMonth[i].length, lines: mix(perMonth[i]) }))} />
          </ChartCard>
        </div>
        <div className="ch-side">
          <ChartCard tab={1} title="Where they stand" figure={total - done} sub={<>open · {done} completed</>}>
            <Bars label="Inquiries at each step" rows={s.INQUIRY_STATUSES.map((st) => ({ label: STATUS_LABEL[st], value: cn[st] ?? 0, href: `/admin/inquiries?status=${st}`, accent: st === 'new' }))} />
          </ChartCard>
          <ChartCard tab={2} title="What they ask for" aside={<span className="ch-aside">12 months</span>}>
            <Bars label="Inquiries by kind, last 12 months" rows={ASKED.map(([t, label]) => ({ label, value: year.filter((i) => i.type === t).length, href: `/admin/inquiries?type=${t}` }))} />
            {countries.rows.length ? (
              <>
                <h3 className="ch-sub">Where they come from</h3>
                <Bars label="Inquiries by country, last 12 months" rows={countries.rows.map(([label, value]) => ({ label, value }))} />
                {countries.rest ? <p className="ch-note">{plural(countries.rest, 'more', 'more')} from {plural(countries.others, 'other country', 'other countries')}</p> : null}
              </>
            ) : <p className="ch-note">No inquiries in the last 12 months yet. They arrive from the website’s quotation, sample and contact forms.</p>}
          </ChartCard>
        </div>
      </ChartTabs>
      <LiveSearch>
        <div className="field"><label htmlFor="q">Search</label><input id="q" name="q" defaultValue={sp.q} placeholder="" /></div>
        <div className="field"><label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ''}><option value="">All statuses</option>{s.INQUIRY_STATUSES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]} ({cn[st] ?? 0})</option>)}</select></div>
        <div className="field"><label htmlFor="type">Type</label>
          <select id="type" name="type" defaultValue={sp.type ?? ''}><option value="">All types</option>{['quote', 'sample', 'distributor', 'partnership', 'contact'].map((t) => <option key={t}>{t}</option>)}</select></div>
        <button className="btn btn--primary" type="submit">Filter</button>
      </LiveSearch>
      <div className="table-wrap"><table className="data"><thead><tr><th>Reference</th><th>Type</th><th>Company</th><th>Contact</th><th>Destination</th><th>Lines</th><th>Received</th><th>Status</th></tr></thead><tbody>
        {rows.map(({ i, items }) => (
          <tr key={i.id}><td><a className="link" href={`/admin/inquiries/${i.id}`}>{i.reference}</a></td><td>{i.type}</td><td>{i.companyName}</td><td>{i.contactName}<br /><span className="t-small muted">{i.email}</span></td><td>{countryName(i.country)}</td><td>{items}</td><td>{day(i.createdAt)}</td><td><Status value={i.status} /></td></tr>
        ))}
        {!rows.length ? <tr><td colSpan={8}>No inquiries match.</td></tr> : null}
      </tbody></table></div>
    </>
  );
}
