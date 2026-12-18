'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProductImage } from '@/lib/db/schema';
import { pic } from '@/lib/media';
import { shortLine } from '@/lib/text';
import { clientTx } from '@/lib/i18n/fill';

type Opt = { value: string; label: string };
/* name, summary and typeName come in the page's language; lang is "en" when they had no translation */
type Item = { id: string; name: string; sku: string; summary: string; type: string; typeName: string; lang?: string; constructions: string[]; studio: boolean; href: string; image: ProductImage | null;
  /** the picture's blurred stand-in, from the server (media-blur.ts), under the lazy picture */
  blur?: React.CSSProperties };

/* The family's filters: type and construction (checkboxes), "configurable in the studio" and the count.
   The state is kept in the URL, so a filtered list can be shared and the back button works. */
export function CatalogueFilter({ locale, labels, text, types, constructions, products, initial }: {
  locale: string;
  labels: { type: string; construction: string; studio: string; result: string; results: string; all: string };
  text?: Record<string, string>;
  types: Opt[]; constructions: Opt[]; products: Item[];
  initial: { type: string[]; construction: string[]; studio: boolean };
}) {
  const x = clientTx(text);
  const [type, setType] = useState<string[]>(initial.type);
  const [construction, setConstruction] = useState<string[]>(initial.construction);
  const [studio, setStudio] = useState(initial.studio);
  // a tablet folds the filters into one row ("Filter", with the number switched on); a computer always shows them
  const [open, setOpen] = useState(false);
  const active = type.length + construction.length + (studio ? 1 : 0);
  // a phone (under 640px; owner, 2026-12-18) has the types as one row of named buttons over the products instead, and
  // folds only the other filters into "More filters" (none when the family has nothing else to filter by)
  const typeRow = useRef<HTMLDivElement>(null);
  const shownTypes = types.filter((o) => products.some((p) => p.type === o.value));
  const more = constructions.length > 1 || products.some((p) => p.studio);
  const moreOn = construction.length + (studio ? 1 : 0);
  // one tap shows one type; the type already shown alone, or All, shows them all again
  const pickType = (v: string | null) => {
    const n = v === null || (type.length === 1 && type[0] === v) ? [] : [v];
    setType(n); sync(n, construction, studio);
  };
  // the row opens on the type chosen (a shared link can name one further along), centred where it can be
  useEffect(() => {
    const row = typeRow.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, []);

  const shown = useMemo(() => products.filter((p) =>
    (!type.length || type.includes(p.type)) && (!construction.length || p.constructions.some((c) => construction.includes(c))) && (!studio || p.studio)), [products, type, construction, studio]);

  const sync = (t: string[], c: string[], s: boolean) => {
    const q = new URLSearchParams();
    t.forEach((v) => q.append('type', v)); c.forEach((v) => q.append('construction', v)); if (s) q.set('studio', '1');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`);
  };
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="cat-layout">
      {shownTypes.length > 1 ? (
        <div ref={typeRow} className="cat-types" role="group" aria-label={labels.type}>
          <button type="button" aria-pressed={type.length === 0} onClick={() => pickType(null)}>{labels.all}</button>
          {shownTypes.map((o) => <button key={o.value} type="button" aria-pressed={type.includes(o.value)} onClick={() => pickType(o.value)}>{o.label}</button>)}
        </div>
      ) : null}
      <form className={`filters${open ? ' is-open' : ''}${more ? '' : ' filters--types-only'}`} method="get" aria-label={x('Filter products')} onSubmit={(e) => e.preventDefault()}>
        <button type="button" className="filters__toggle" aria-expanded={open} aria-controls="filters-panel" onClick={() => setOpen(!open)}>
          <span className="filters__label">{active ? x('Filter ({n} selected)', { n: active }) : x('Filter')}</span>
          <span className="filters__label filters__label--more">{moreOn ? x('More filters ({n} selected)', { n: moreOn }) : x('More filters')}</span>
        </button>
        <div className="filters__panel" id="filters-panel"><div className="filters__inner">
        <fieldset className={shownTypes.length > 1 ? 'filters__types' : undefined}>
          <legend>{labels.type}</legend>
          {types.map((o) => (
            <label key={o.value} className="chk"><input type="checkbox" className="m-check" name="type" value={o.value} checked={type.includes(o.value)}
              onChange={() => { const n = toggle(type, o.value); setType(n); sync(n, construction, studio); }} />{o.label}</label>
          ))}
        </fieldset>
        {constructions.length > 1 ? (
          <fieldset>
            <legend>{labels.construction}</legend>
            {constructions.map((o) => (
              <label key={o.value} className="chk"><input type="checkbox" className="m-check" name="construction" value={o.value} checked={construction.includes(o.value)}
                onChange={() => { const n = toggle(construction, o.value); setConstruction(n); sync(type, n, studio); }} />{o.label}</label>
            ))}
          </fieldset>
        ) : null}
        {products.some((p) => p.studio) ? (
          <label className="chk"><input type="checkbox" className="m-check" name="studio" value="1" checked={studio}
            onChange={() => { setStudio(!studio); sync(type, construction, !studio); }} />{labels.studio}</label>
        ) : null}
        <noscript><button className="btn btn--secondary" type="submit">{x('Apply filters')}</button></noscript>
        {type.length || construction.length || studio ? (
          <button type="button" className="btn-text" onClick={() => { setType([]); setConstruction([]); setStudio(false); sync([], [], false); }}>{x('Clear filters')}</button>
        ) : null}
        </div></div>
      </form>
      <div className="block">
        <p className="result-count" role="status">{shown.length} {shown.length === 1 ? labels.result : labels.results}</p>
        {shown.length ? (
          <div className="prod-grid">
            {shown.map((p) => {
              const im = pic(p.image?.url, 640);
              return (
                <a key={p.id} className="card tile" href={p.href} lang={p.lang}>
                  <div className="tile__media">{im ? <img src={im.src} srcSet={im.srcSet} sizes="(max-width: 639px) 50vw, 300px" width={im.width} height={im.height} alt={p.image?.alt ?? p.name} loading="lazy" decoding="async" style={p.blur} data-source={im.generated ? 'stand-in' : 'client'} /> : null}</div>
                  <div className="tile__head"><h2 className="t-card">{p.name}</h2></div>
                  <p>{shortLine(p.summary)}</p>
                  <p className="sku">{p.typeName}, {p.sku}</p>
                </a>
              );
            })}
          </div>
        ) : (
          <div className="empty"><p>{x('No product matches these filters.')}</p><a className="btn btn--secondary" href={`/${locale}/inquiry`}>{x('Describe your requirements')}</a></div>
        )}
      </div>
    </div>
  );
}
