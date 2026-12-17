import type { ReactNode } from 'react';

/* The admin's small charts, drawn in plain HTML in the site's own colours: black marks on white, lime only for the one
   thing that needs attention (this month, still new), labels in text. No colour stands for a category, so nothing
   depends on telling colours apart. Each chart names its numbers in text or in a table under "Show as a table"; a
   column shows its count on hover or tap. Styles: the `ch-` block in public/site/admin.css. */

/** A chart's card: the title, an optional big figure with a line under it, the chart, and its table. */
export function ChartCard({ title, figure, sub, aside, table, className, children }: {
  title: string; figure?: ReactNode; sub?: ReactNode; aside?: ReactNode; table?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <section className={`ch-card${className ? ` ${className}` : ''}`} aria-label={title}>
      <div className="ch-card__head"><h2>{title}</h2>{aside}</div>
      {figure !== undefined ? <p className="ch-figure"><strong>{figure}</strong>{sub ? <span>{sub}</span> : null}</p> : null}
      {children}
      {table ? <details className="ch-table"><summary>Show as a table</summary>{table}</details> : null}
    </section>
  );
}

export type Col = { short: string; long: string; value: number; lines?: string[] };

/** Columns over time, one per month: black, the last (this month, still running) in lime. The tallest and the last
    carry their number; every column shows its own on hover or tap. */
export function Columns({ cols, label, unit }: { cols: Col[]; label: string; unit: [string, string] }) {
  const max = Math.max(1, ...cols.map((c) => c.value));
  const tallest = cols.map((c) => c.value).lastIndexOf(max);
  const last = cols.length - 1;
  return (
    <div className="ch-cols" role="img" aria-label={label}>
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
    </div>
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

/** A plain table for "Show as a table". */
export function ChartTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="data">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
