'use client';
import { useEffect, useRef, useState } from 'react';
import map from '@/lib/world-map.json';
import { clientTx } from '@/lib/i18n/fill';

/* name and regionName in the page's language (the page sets them); region stays the English key the order uses */
type Market = { code: string; name: string; region: string; regionName?: string; status: 'established' | 'target' };
type Box = { x: number; y: number; w: number; h: number };

const [VX, VY, VW, VH] = map.viewBox.split(/\s+/).map(Number);
const ALL = '';

/* The export map of Europe: target markets in ink, markets already shipped to in lime (shown only once the owner
   marks one established in Admin > Markets), the rest in silver. From 640px the list beside it is the accessible
   version: hovering or focusing a name lights its country, and the reverse.
   On a phone the map is the control: a row of region buttons over it (it scrolls sideways) zooms the map to that
   region and lists its countries under it as buttons; a sideways swipe on the map moves to the next region or the
   one before; tapping a country, on the map or in the list, lights it in lime with its line under the map. A tap
   on a country while all of Europe shows zooms to its region first. */
export function ExportMap({ markets, text }: { markets: Market[]; text?: Record<string, string> }) {
  const x = clientTx(text);
  const [on, setOn] = useState<string | null>(null);
  const [region, setRegion] = useState(ALL);
  // a phone shows the region buttons and the country buttons instead of the list (and no hover there)
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia('(max-width: 639px)');
    const f = () => setPhone(mq.matches);
    f(); mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  // the zoom is the phone's: a wider screen always shows all of Europe
  const view = phone ? region : ALL;

  const byCode = new Map(markets.map((m) => [m.code, m]));
  const established = markets.filter((m) => m.status === 'established');
  const ORDER = ['Ireland and the UK', 'Western Europe', 'Southern Europe', 'Scandinavia and the Nordics', 'Central Europe'];
  const regions = [...new Set(markets.map((m) => m.region))].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
  const focus = on ? byCode.get(on) : null;
  const regionName = (r: string) => markets.find((m) => m.region === r)?.regionName ?? r;
  const named = (m: Market) => (m.status === 'established' ? x('{name} (shipped)', { name: m.name }) : m.name);
  const stops = [ALL, ...regions];

  // the frame of each region, measured once from its countries' outlines (each kept inside the map: a far island
  // must not widen it)
  const svgRef = useRef<SVGSVGElement>(null);
  const boxes = useRef<Map<string, Box> | null>(null);
  const boxOf = (r: string): Box | null => {
    if (!boxes.current && svgRef.current) {
      const all = new Map<string, Box>();
      svgRef.current.querySelectorAll<SVGPathElement>('path[data-code]').forEach((p) => {
        const m = byCode.get(p.dataset.code!);
        if (!m) return;
        const b = p.getBBox();
        const x0 = Math.max(VX, b.x), y0 = Math.max(VY, b.y), x1 = Math.min(VX + VW, b.x + b.width), y1 = Math.min(VY + VH, b.y + b.height);
        if (x1 <= x0 || y1 <= y0) return;
        const had = all.get(m.region);
        all.set(m.region, had
          ? { x: Math.min(had.x, x0), y: Math.min(had.y, y0), w: Math.max(had.x + had.w, x1) - Math.min(had.x, x0), h: Math.max(had.y + had.h, y1) - Math.min(had.y, y0) }
          : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      });
      boxes.current = all;
    }
    return boxes.current?.get(r) ?? null;
  };
  // the region fills the map with a margin, never closer than 4.5 times (a small region would turn to blocks)
  const zoom = (() => {
    const b = view ? boxOf(view) : null;
    if (!b) return undefined;
    const pad = 0.12;
    const w = b.w * (1 + 2 * pad), h = b.h * (1 + 2 * pad);
    const s = Math.min(VW / w, VH / h, 4.5);
    const tx = VX + (VW - b.w * s) / 2 - b.x * s, ty = VY + (VH - b.h * s) / 2 - b.y * s;
    return `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${s.toFixed(4)})`;
  })();

  const goTo = (r: string) => { setRegion(r); setOn((o) => (o && byCode.get(o)?.region === r ? o : null)); };
  const pick = (code: string) => {
    const m = byCode.get(code);
    if (!m) return;
    setRegion(m.region);
    setOn((o) => (o === code ? null : code));
  };

  // the chosen region button stays in view in its row (sideways only: the page itself does not move)
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = barRef.current, b = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !b || bar.scrollWidth <= bar.clientWidth) return;
    const left = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
    bar.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [region]);

  // a sideways swipe on the map: the next region or the one before (as the admin's chart cards)
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { start.current = e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || !phone) return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const i = stops.indexOf(region) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < stops.length) goTo(stops[i]);
  };

  const shown = view ? markets.filter((m) => m.region === view) : [];

  return (
    <div className="grid grid--top export">
      <div className="span-5 export__list">
        <ul className="export__legend" aria-label={x('Map key')}>
          <li><span className="export__key export__key--target" aria-hidden="true" />{x('Target market')}</li>
          {established.length ? <li><span className="export__key export__key--done" aria-hidden="true" />{x('Shipped to')}</li> : null}
        </ul>
        {/* from 640px the list beside the map, every name lighting its country */}
        <div className="export__all">
          <dl className="export__regions">
            {regions.map((r) => (
              <div key={r}>
                <dt className="t-label">{regionName(r)}</dt>
                <dd>
                  {markets.filter((m) => m.region === r).map((m, i, arr) => (
                    <span key={m.code}>
                      {phone ? <span>{named(m)}</span> : <button type="button" className={`export__name${on === m.code ? ' is-on' : ''}`} aria-pressed={on === m.code}
                        onMouseEnter={() => setOn(m.code)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(m.code)} onBlur={() => setOn(null)}
                        onClick={() => setOn(on === m.code ? null : m.code)}>
                        {named(m)}
                      </button>}{i < arr.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {/* a phone: the regions as buttons over the map */}
        <div className="export__regionbar" role="group" aria-label={x('Choose a region')} ref={barRef}>
          {stops.map((r) => (
            <button key={r || 'all'} type="button" className="tab" aria-pressed={region === r} onClick={() => goTo(r)}>
              {r ? regionName(r) : x('All markets')}
            </button>
          ))}
        </div>
      </div>
      <figure className={`span-7 start-6 export__map${view ? ' is-zoomed' : ''}`}>
        <div className="export__frame" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <svg ref={svgRef} viewBox={map.viewBox} role="img" aria-label={x('Map of Europe marking {n} target markets', { n: markets.length })}>
            <g className="export__zoom" style={zoom ? { transform: zoom } : undefined}>
              {map.countries.map((c) => {
                const m = byCode.get(c.id);
                const cls = m ? (m.status === 'established' ? 'is-done' : 'is-target') : '';
                return (
                  <path key={c.id + c.name} d={c.d} data-code={m ? c.id : undefined} className={`${cls}${on === c.id ? ' is-on' : ''}`}
                    onMouseEnter={m && !phone ? () => setOn(c.id) : undefined} onMouseLeave={m && !phone ? () => setOn(null) : undefined}
                    onClick={m && phone ? () => pick(c.id) : undefined} />
                );
              })}
            </g>
          </svg>
        </div>
        <p className="export__readout t-small" aria-live="polite">
          {focus ? x(focus.status === 'established' ? '{name}: shipped to' : '{name}: target market', { name: focus.name })
            : <span className="export__hint">{x('Tap a country or a region')}</span>}
        </p>
        {/* a phone: the chosen region's countries */}
        {shown.length ? (
          <div className="export__chips" role="group" aria-label={regionName(view)}>
            {shown.map((m) => (
              <button key={m.code} type="button" className={`export__chip${on === m.code ? ' is-on' : ''}`} aria-pressed={on === m.code} onClick={() => pick(m.code)}>
                {named(m)}
              </button>
            ))}
          </div>
        ) : null}
      </figure>
    </div>
  );
}
