'use client';
import { useEffect, useRef } from 'react';

/* The dashboard's status tabs. On a phone they are one row that scrolls sideways: when the page opens on a chosen tab
   further along, the row is scrolled so that tab shows (centred where it can be). The tabs themselves are plain links
   rendered by the page. */
export function DashTabs({ children }: { children: React.ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && current && row.scrollWidth > row.clientWidth) row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, []);
  return <nav ref={nav} className="dash-tabs" aria-label="Inquiries by status">{children}</nav>;
}
