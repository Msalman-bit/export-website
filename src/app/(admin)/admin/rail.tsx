'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/* The admin's menu (owner, 2026-12-17: "more practical, hover over and click for more").

   From 640px: a slim black strip on the left with one icon a line. The daily pages (Dashboard, Inquiries, Orders and
   production, Customers) are links straight on it; Catalogue, Content, System and the account each open a small panel
   beside the strip with their pages. Hovering the strip widens it over the page to show the names (and folds it back
   when the mouse leaves); a panel opens on hover after a moment, or on a click or tap; Escape, a click elsewhere or
   leaving it closes it. With the keyboard the strip widens while focus is in it, and Tab walks into an open panel.
   The page you are on is lime, and so is the group it belongs to.

   Under 640px (a phone): a bar at the bottom with the daily pages and More, which slides up the rest as a sheet. While
   the sheet is open the keyboard stays in it and the page behind does not scroll; a link, the close button, a tap
   beside it or Escape closes it.

   Each role gets only what it may open (the layout filters the links); a group with one page left is a plain link.
   Styles: the `rail` and `tabbar` blocks at the top of public/site/admin.css. */

export type Icon = 'dashboard' | 'inquiries' | 'orders' | 'customers' | 'catalogue' | 'content' | 'system' | 'more';
export type RailLink = { path: string; label: string; short: string; icon: Icon; count: number; here: boolean };
export type RailGroup = { key: string; label: string; icon: Icon; links: RailLink[]; here: boolean };

const GLYPHS: Record<Icon, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="6" height="6" rx="1.2" /><rect x="11" y="3" width="6" height="6" rx="1.2" /><rect x="3" y="11" width="6" height="6" rx="1.2" /><rect x="11" y="11" width="6" height="6" rx="1.2" /></>,
  inquiries: <><path d="M3 11.2 5.4 4h9.2l2.4 7.2V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M3 11.2h4.2l1 2h3.6l1-2H17" /></>,
  orders: <><path d="M3 6.4 10 3l7 3.4v7.2L10 17l-7-3.4z" /><path d="m3 6.4 7 3.4 7-3.4M10 9.8V17" /></>,
  customers: <><circle cx="7.5" cy="7" r="2.6" /><path d="M2.6 16.5c0-2.9 2.2-4.6 4.9-4.6s4.9 1.7 4.9 4.6" /><circle cx="14" cy="7.6" r="2.1" /><path d="M13.6 11.9c2.4.1 3.8 1.7 3.8 4.6" /></>,
  catalogue: <><path d="M3 3.5h6.6l7.4 7.4-6.1 6.1L3.5 9.6z" /><circle cx="7" cy="7.5" r="1.3" /></>,
  content: <><path d="M5 2.8h6.8L15.5 6.5V17H5z" /><path d="M11.5 2.8v4h4M7.6 10.2h5M7.6 13.2h5" /></>,
  system: <><path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" /><circle cx="7.5" cy="5.5" r="1.9" fill="currentColor" /><circle cx="12.8" cy="10" r="1.9" fill="currentColor" /><circle cx="6.5" cy="14.5" r="1.9" fill="currentColor" /></>,
  more: <><circle cx="4.5" cy="10" r="1.4" fill="currentColor" /><circle cx="10" cy="10" r="1.4" fill="currentColor" /><circle cx="15.5" cy="10" r="1.4" fill="currentColor" /></>,
};

function Glyph({ name }: { name: Icon }) {
  return (
    <svg className="rail__icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{GLYPHS[name]}</svg>
  );
}

/** The lime count of new inquiries (the end-to-end tests look for this markup). */
function Count({ n }: { n: number }) {
  return n ? <span className="nav-count"><span className="sr-only">, new: </span>{n}</span> : null;
}

const ME = 'me';

export function AdminRail({ company, direct, groups, initial, account }: { company: string; direct: RailLink[]; groups: RailGroup[]; initial: string; account: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);   // the group whose panel is open beside the strip
  const [sheet, setSheet] = useState(false);               // the phone's More sheet
  const rail = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);
  const pointer = useRef('mouse');

  // hover intent: a panel opens after the mouse rests on its line a moment, closes a little after it leaves
  const later = (fn: () => void, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms); };
  const enter = (key: string) => (e: React.PointerEvent) => { if (e.pointerType === 'mouse') later(() => setOpen(key), open && open !== key ? 180 : 110); };
  const leave = (e: React.PointerEvent) => { if (e.pointerType === 'mouse') later(() => setOpen(null), 280); };
  // a click with the mouse opens (the hover may have opened it already); a tap or Enter opens and closes
  const toggle = (key: string) => (e: React.MouseEvent) => {
    window.clearTimeout(timer.current);
    const mouse = e.detail > 0 && pointer.current === 'mouse';
    setOpen((o) => (mouse ? key : o === key ? null : key));
  };
  const button = (key: string) => document.getElementById(`rail-btn-${key}`);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // an open panel: a click or tap anywhere else closes it
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!rail.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  // an open panel stays on the screen: one that would run off the bottom moves up
  useLayoutEffect(() => {
    if (!open || open === ME) return;
    const panel = document.getElementById(`rail-panel-${open}`);
    if (!panel) return;
    panel.style.top = '';
    const over = panel.getBoundingClientRect().bottom - (window.innerHeight - 8);
    if (over > 0) panel.style.top = `${-over}px`;
  }, [open]);

  // the phone's sheet: the page behind holds still, focus goes to its close button
  useEffect(() => {
    if (!sheet) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closer.current?.focus();
    const wide = matchMedia('(min-width: 640px)');
    const grown = () => { if (wide.matches) setSheet(false); };
    wide.addEventListener('change', grown);
    return () => { document.body.style.overflow = before; wide.removeEventListener('change', grown); };
  }, [sheet]);

  const closeSheet = (refocus = true) => { setSheet(false); if (refocus) moreBtn.current?.focus(); };

  const onRailKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    const key = open;
    setOpen(null);
    button(key)?.focus();
  };

  // Escape closes the sheet; Tab and Shift+Tab go round its own links and buttons
  const onSheetKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab' || !sheetRef.current) return;
    const f = [...sheetRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  // a group (or the account) on the strip: its button, and its panel beside the strip
  const group = (key: string, label: string, head: ReactNode, body: ReactNode, here: boolean, up = false) => (
    <div key={key} className={`rail__group${up ? ' rail__group--me' : ''}`} onPointerEnter={enter(key)} onPointerLeave={leave}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen((o) => (o === key ? null : o)); }}>
      <button id={`rail-btn-${key}`} type="button" className={`rail__item${here ? ' is-here' : ''}`} aria-expanded={open === key}
        aria-controls={`rail-panel-${key}`} onClick={toggle(key)}>
        {head}<span className="rail__text">{label}</span>
        <svg className="rail__chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div id={`rail-panel-${key}`} className={`rail__fly${up ? ' rail__fly--up' : ''}`} hidden={open !== key}
        onClick={(e) => { if ((e.target as HTMLElement).closest('a[href]')) setOpen(null); }}>
        {body}
      </div>
    </div>
  );

  const link = (l: RailLink, className: string, inner: ReactNode) => (
    <a key={l.path} className={className} href={l.path} aria-current={l.here ? 'page' : undefined}>{inner}</a>
  );
  const elsewhere = groups.some((g) => g.here);

  return (
    <>
      <aside ref={rail} className={`rail${open ? ' is-open' : ''}`} aria-label="Admin menu" onKeyDown={onRailKey}
        onPointerDown={(e) => { pointer.current = e.pointerType; }}>
        <div className="rail__body">
          <a className="rail__logo" href="/admin"><span className="mark" data-mark="dots" aria-hidden="true" /><span className="rail__text">{company} admin</span></a>
          <nav aria-label="Admin" className="rail__nav">
            {direct.map((l) => link(l, 'rail__item', <><Glyph name={l.icon} /><span className="rail__text">{l.label}</span><Count n={l.count} /></>))}
            {groups.length ? <span className="rail__rule" aria-hidden="true" /> : null}
            {groups.map((g) => group(g.key, g.label, <Glyph name={g.icon} />,
              <><p className="t-label">{g.label}</p>{g.links.map((l) => link(l, 'rail__link', <>{l.label}<Count n={l.count} /></>))}</>, g.here))}
          </nav>
          {group(ME, 'Your account', <span className="rail__initial" aria-hidden="true">{initial}</span>, account, false, true)}
        </div>
      </aside>

      <nav className="tabbar" aria-label="Admin, the main pages">
        {direct.map((l) => link(l, 'tabbar__tab', <><span className="tabbar__icon"><Glyph name={l.icon} /><Count n={l.count} /></span>{l.short}</>))}
        <button ref={moreBtn} type="button" className={`tabbar__tab${elsewhere ? ' is-here' : ''}`} aria-expanded={sheet} aria-controls="admin-more"
          onClick={() => setSheet(true)}>
          <span className="tabbar__icon"><Glyph name="more" /></span>More
        </button>
      </nav>
      <div className={`sheet-scrim${sheet ? ' is-open' : ''}`} aria-hidden="true" onClick={() => closeSheet()} />
      <div ref={sheetRef} id="admin-more" className="sheet" role="dialog" aria-modal="true" aria-label="More pages" hidden={!sheet} onKeyDown={onSheetKey}
        onClick={(e) => { if ((e.target as HTMLElement).closest('a[href]')) closeSheet(false); }}>
        <div className="sheet__head">
          <span><span className="mark" data-mark="dots" aria-hidden="true" />{company} admin</span>
          <button ref={closer} type="button" className="sheet__close" aria-label="Close" onClick={() => closeSheet()}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        {groups.map((g) => (
          <section key={g.key} className="sheet__group" aria-label={g.label}>
            <p className="t-label">{g.label}</p>
            {g.links.map((l) => link(l, 'rail__link', <>{l.label}<Count n={l.count} /></>))}
          </section>
        ))}
        <section className="sheet__group" aria-label="Your account">{account}</section>
      </div>
    </>
  );
}
