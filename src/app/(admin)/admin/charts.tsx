import type { ReactNode } from 'react';
import { averageText, ringDash, trendRuns, type Guides } from '@/lib/charts';

/* The admin's small charts, drawn in plain HTML in the site's own colours: black marks on white, lime only for the one
   thing that needs attention (this month, still new), labels in text. No colour stands for a category, so nothing
   depends on telling colours apart. Each chart names its numbers in text or in a table under "Show as a table"; a
   column shows its count on hover or tap. Styles: the `ch-` block in public/site/admin.css. */

/** A chart's card: the title, an optional big figure with a line under it, the chart, and its table. `tab` is its place
    among the page's cards: on a phone they show one at a time (chart-tabs.tsx). */
export function ChartCard({ title, figure, sub, aside, table, className, tab, children }: {
  title: string; figure?: ReactNode; sub?: ReactNode; aside?: ReactNode; table?: ReactNode; className?: string; tab?: number; children: ReactNode;
}) {
  return (
    <section className={`ch-card${className ? ` ${className}` : ''}`} aria-label={title} data-tab={tab}>
      <div className="ch-card__head"><h2>{title}</h2>{aside}</div>
      {figure !== undefined ? <p className="ch-figure"><strong>{figure}</strong>{sub ? <span>{sub}</span> : null}</p> : null}
      {children}
      {table ? <details className="ch-table"><summary>Show as a table</summary>{table}</details> : null}
    </section>
  );
}

export type Col = { short: string; long: string; value: number; lines?: string[] };

/** Columns over time, one per month: black, the last (this month, still running) in lime. The tallest and the last
    carry their number; every column shows its own on hover or tap. Over them, the guides (lib/charts.ts): the average
    of the finished months as a dashed line, and the trend through them as lime dots with a black edge. The scale takes
    in the guides too, so a curve that rises past the tallest month stays inside the chart. The marks are plain: lime
    and black, no outlines (owner, 2026-12-18: minimal). */
export function Columns({ cols, label, unit, guides, per, sparse }: { cols: Col[]; label: string; unit: [string, string]; guides?: Guides; per?: string; sparse?: boolean }) {
  const top = Math.max(1, ...cols.map((c) => c.value));
  const max = Math.max(top, guides?.average ?? 0, ...(guides?.trend.map((p) => p.y) ?? []));
  const tallest = cols.map((c) => c.value).lastIndexOf(top);
  const last = cols.length - 1;
  const at = (v: number) => `${((v / max) * 100).toFixed(2)}%`;
  const runs = trendRuns(guides?.trend ?? []);
  const said = guides?.average ? ` Average ${averageText(guides.average)} ${per ?? ''}${runs.length ? `, with the trend through the finished ${per === 'a day' ? 'days' : per === 'a week' ? 'weeks' : 'months'}, ${runs[runs.length - 1].down ? 'falling' : 'rising'} at the end` : ''}.` : '';
  return (
    // sparse: the page names only every few columns (days), and a phone keeps every name it gives
    <div className={`ch-cols${sparse ? ' ch-cols--sparse' : ''}`} role="img" aria-label={label + said}>
      {cols.map((c, i) => {
        const h = `${((c.value / max) * 100).toFixed(1)}%`;
        return (
        <span key={c.long} className={`ch-col${i === last ? ' is-now' : ''}${i < 2 ? ' is-start' : i > last - 2 ? ' is-end' : ''}`}>
          <span className="ch-col__plot">
            <i style={{ height: h }} className={c.value ? undefined : 'is-zero'} />
            {(i === tallest || i === last) && c.value ? <span className="ch-col__n" style={{ bottom: h }}>{c.value}</span> : null}
          </span>
          <span className="ch-col__label">{c.short}</span>
          <span className="ch-tip"><strong>{c.value} {c.value === 1 ? unit[0] : unit[1]}</strong>{c.long}{c.lines?.map((l) => <span key={l}>{l}</span>)}</span>
        </span>
        );
      })}
      {guides?.average ? (
        <span className="ch-guides" aria-hidden="true">
          <i className="ch-avg" style={{ bottom: at(guides.average) }} />
          {/* the trend: one thin line through the column middles, lime where it rises, red where it falls, its width kept while the chart stretches */}
          {runs.length ? (
            <svg className="ch-trend" viewBox="0 0 100 100" preserveAspectRatio="none">
              {runs.map((run, k) => (
                <path key={k} className={run.down ? 'is-down' : undefined} vectorEffect="non-scaling-stroke"
                  d={run.points.map((p, m) => `${m ? 'L' : 'M'}${(((p.x + 0.5) / cols.length) * 100).toFixed(2)} ${(100 - (p.y / max) * 100).toFixed(2)}`).join(' ')} />
              ))}
            </svg>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** The key to the guides, for the card's head: the average (with its value) and, once there is one, the trend. */
export function GuideLegend({ guides, per }: { guides: Guides; per: string }) {
  if (!guides.average) return null;
  const runs = trendRuns(guides.trend);
  const up = runs.some((r) => !r.down), down = runs.some((r) => r.down);
  return (
    <ul className="ch-legend" aria-hidden="true">
      <li><i className="is-avg" />Average {averageText(guides.average)} {per}</li>
      {/* the trend in lime where it rises, red where it falls: named apart only when the line has both */}
      {up && down ? <><li><i className="is-trend" />Trend up</li><li><i className="is-trend is-down" />Trend down</li></>
        : up || down ? <li><i className={`is-trend${down ? ' is-down' : ''}`} />Trend</li> : null}
    </ul>
  );
}

export type Bar = { label: string; value: number; href?: string; accent?: boolean; note?: string };

/** Named bars side by side, longest = the largest value; a row may link somewhere (a filtered list). */
export function Bars({ rows, label }: { rows: Bar[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="ch-bars" aria-label={label}>
      {rows.map((r) => {
        const inner = (
          <>
            <span className="ch-bar__label">{r.label}</span>
            <span className="ch-bar__track" aria-hidden="true"><i className={r.accent ? 'is-accent' : undefined} style={{ width: `${r.value ? Math.max(2, (r.value / max) * 100).toFixed(1) : 0}%` }} /></span>
            <span className="ch-bar__n">{r.value}{r.note ? <small>{r.note}</small> : null}</span>
          </>
        );
        return <li key={r.label} className={r.value ? undefined : 'is-zero'}>{r.href ? <a href={r.href}>{inner}</a> : <div>{inner}</div>}</li>;
      })}
    </ul>
  );
}

export type Age = { label: string; sub: string; href: string; total: number; inStage: number; stage: string };

/** How long each open order has run: the whole bar is the days since it was confirmed, its black end the days in the
    stage it is in now, the lighter start the stages before. The longest bar is the longest-running order. */
export function AgeBars({ rows, label }: { rows: Age[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ul className="ch-ages" aria-label={label}>
      {rows.map((r) => (
        <li key={r.href}>
          <a href={r.href}>
            <span className="ch-age__label"><span className="mono">{r.label}</span>{r.sub}</span>
            <span className="ch-age__track" aria-hidden="true">
              <span style={{ width: `${Math.max(3, (r.total / max) * 100).toFixed(1)}%` }}>
                <i style={{ width: `${r.total ? ((Math.min(r.inStage, r.total) / r.total) * 100).toFixed(1) : 100}%` }} />
              </span>
            </span>
            <span className="ch-age__n">{r.total} d<small>{r.stage} · {r.inStage} d</small></span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A progress ring, like a watch's activity ring: from the top, clockwise, the orders shipped or completed in the
    site's lime, then those in production in black, and the rest of the ring, the pale grey track, the orders not started yet. Each part ends
    round; an arrow on the first one shows the way round. The share done is written in the middle. */
const R = 48, W = 20, AROUND = 2 * Math.PI * R;
export function Ring({ done, busy, waiting, label, parts }: {
  done: number; busy: number; waiting: number; label: string; parts: [string, string, string];
}) {
  const total = done + busy + waiting;
  const at = (n: number) => (total ? (n / total) * AROUND : 0);
  // a part of the ring
  const draw = (extent: number, className: string, title: string, width = W) => {
    const d = ringDash(extent, AROUND, W);
    if (!d) return null;
    return d.full
      ? <circle className={className} cx="60" cy="60" r={R} strokeWidth={width}><title>{title}</title></circle>
      : <circle className={className} cx="60" cy="60" r={R} strokeWidth={width} strokeLinecap="round" strokeDasharray={`${d.dash.toFixed(2)} ${AROUND.toFixed(2)}`} strokeDashoffset={d.offset.toFixed(2)}
          transform="rotate(-90 60 60)"><title>{title}</title></circle>;
  };
  // the arrow sits in the round start of the first part drawn (lime, or black when nothing is shipped yet)
  const lead = done || busy;
  const first = lead ? ringDash(at(done ? done : busy), AROUND, W) : null;
  const angle = first && !first.full ? first.start / R : W / 2 / R;
  const of = (n: number) => `${n} of ${total}`;
  return (
    <div className="ch-ring">
      <div className="ch-ring__dial">
        <svg viewBox="0 0 120 120" role="img" aria-label={label}>
          <circle className="ch-ring__wait" cx="60" cy="60" r={R} strokeWidth={W}><title>{`${parts[2]}: ${of(waiting)}`}</title></circle>
          {draw(at(done + busy), 'ch-ring__busy', `${parts[1]}: ${of(busy)}`)}
          {draw(at(done), 'ch-ring__done', `${parts[0]}: ${of(done)}`)}
          {lead ? (
            <path className={`ch-ring__arrow${done ? '' : ' is-light'}`} d="M-5 0h10M1-4.5 5.5 0 1 4.5" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
              transform={`translate(${(60 + R * Math.sin(angle)).toFixed(2)} ${(60 - R * Math.cos(angle)).toFixed(2)}) rotate(${((angle * 180) / Math.PI).toFixed(1)})`} />
          ) : null}
        </svg>
        <p className="ch-ring__centre" aria-hidden="true">
          <strong>{total ? `${Math.round((done / total) * 100)}%` : '–'}</strong>
          <span>{total ? 'shipped or completed' : 'no orders yet'}</span>
        </p>
      </div>
      <ul className="ch-ring__key">
        {([[done, 'is-done'], [busy, 'is-busy'], [waiting, 'is-wait']] as const).map(([n, tone], i) => {
          const [name, note] = parts[i].split(' · ');
          return <li key={tone}><i className={tone} aria-hidden="true" /><span>{name}{note ? <small>{note}</small> : null}</span><strong>{n}</strong></li>;
        })}
      </ul>
    </div>
  );
}

/** A plain table for "Show as a table". */
export function ChartTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="data">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
