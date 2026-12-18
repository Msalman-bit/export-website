'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readBasket } from '@/lib/basket';
import { clientTx } from '@/lib/i18n/fill';

/* The phone's bar (under 640px; owner, 2026-12-18, as the admin's): a black pill floating at the foot of the screen with
   Home and the four places a buyer goes back to, each an icon over its name. The page they are on is lime; Quotation
   carries the number of products on this browser's inquiry list (lib/basket.ts), kept current as products are added or
   removed, here or in another tab. Over a dark part of the page (the homepage film, the quality band) it turns white, and
   back to black once the page under it is light, in one soft fade (owner, 2026-12-18). The menu stays at the top. The bar
   steps aside while the menu sheet is open or a field has the keyboard. It is on every page, the studio too (owner,
   2026-12-18), where the pinned ball is a little shorter to leave the tools their room. Styles: the `pbar` blocks in
   public/site/site.css. */

type Place = 'home' | 'products' | 'studio' | 'search' | 'inquiry';

const GLYPHS: Record<Place, ReactNode> = {
  home: <><path d="M3 9.4 10 3.2l7 6.2" /><path d="M5.2 8v8.6h3.6v-4.8h2.4v4.8h3.6V8" /></>,
  products: <><rect x="3" y="3" width="6" height="6" rx="1.2" /><rect x="11" y="3" width="6" height="6" rx="1.2" /><rect x="3" y="11" width="6" height="6" rx="1.2" /><rect x="11" y="11" width="6" height="6" rx="1.2" /></>,
  studio: <><circle cx="10" cy="10" r="7" /><path d="m10 7 2.4 1.7-.9 2.8H8.5l-.9-2.8z" /><path d="M10 3v4M12.4 8.7l4.2-1.4M11.5 11.5l2.6 3.6M8.5 11.5l-2.6 3.6M7.6 8.7 3.4 7.3" /></>,
  search: <><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.6 12.6 17 17" /></>,
  inquiry: <><path d="M5 2.8h6.8L15.5 6.5V17H5z" /><path d="M11.5 2.8v4h4M7.6 10.2h5M7.6 13.2h5" /></>,
};

export function PhoneBar({ locale, here, labels, text }: {
  locale: string;
  /* the part of the site the page belongs to (the path's first part after the language; empty on the home page) */
  here: string;
  labels: { products: string; search: string };
  /* the bar's own words in the page's language (English -> translation) */
  text?: Record<string, string>;
}) {
  const x = clientTx(text);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(readBasket().length);
    sync();
    window.addEventListener('ms-basket', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('ms-basket', sync); window.removeEventListener('storage', sync); };
  }, []);

  /* white over a dark ground, black over a light one: the ground under the bar's middle decides, checked once a frame
     while the page scrolls. The homepage opens on its black film, so the bar starts white there. A change fades the
     ground across while the icons and names fade out, take their new colour unseen and fade back in (data-swap, a and
     b in turn so each change starts its own fade); nothing fades on load, before the first check has placed the bar */
  const bar = useRef<HTMLElement>(null);
  const [light, setLight] = useState(here === '');
  const [ready, setReady] = useState(false);
  const [swap, setSwap] = useState<'a' | 'b' | null>(null);
  useEffect(() => {
    const grounds = [...document.querySelectorAll<HTMLElement>('main > .hero--film, main > .ground-inverse')];
    let frame = 0, placed = false, last = here === '';
    const check = () => {
      frame = 0;
      const b = bar.current?.getBoundingClientRect();
      if (!b) return;
      const y = b.top + b.height / 2;
      const next = grounds.some((g) => { const r = g.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
      if (next === last) return;
      last = next;
      setLight(next);
      if (placed) setSwap((s) => (s === 'a' ? 'b' : 'a'));
    };
    const ask = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    const on = requestAnimationFrame(() => { placed = true; setReady(true); });
    if (!grounds.length) return () => cancelAnimationFrame(on);
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => { cancelAnimationFrame(on); cancelAnimationFrame(frame); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const places: { key: Place; label: string }[] = [
    { key: 'home', label: x('Home') },
    { key: 'products', label: labels.products },
    { key: 'studio', label: x('Studio') },
    { key: 'search', label: labels.search },
    { key: 'inquiry', label: x('Quotation') },
  ];

  return (
    <nav ref={bar} className={`pbar${light ? ' is-light' : ''}`} data-ready={ready || undefined} data-swap={swap ?? undefined} aria-label={x('Main pages')}>
      {places.map((p) => (
        <a key={p.key} className="pbar__tab" href={p.key === 'home' ? `/${locale}` : `/${locale}/${p.key}`} aria-current={(p.key === 'home' ? '' : p.key) === here ? 'page' : undefined}>
          <span className="pbar__icon">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{GLYPHS[p.key]}</svg>
            {p.key === 'inquiry' && count ? <span className="pbar__count" aria-hidden="true">{count}</span> : null}
          </span>
          <span className="pbar__name">{p.label}</span>
          {p.key === 'inquiry' && count ? <span className="sr-only">, {x('Products on your list: {n}', { n: count })}</span> : null}
        </a>
      ))}
    </nav>
  );
}
