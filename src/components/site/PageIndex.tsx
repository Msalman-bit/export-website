'use client';
import { useEffect, useState } from 'react';

/* "On this page" on a computer (owner, 2026-12-18): a text page's headings as links in the right column, pinned while
   reading, the part being read marked in lime. Under 1024px the CSS hides it and the page stays as it was. */
/* lang: the list's own language where it sits in a text of another (an English article on a German page) */
export function PageIndex({ label, items, lang }: { label: string; items: { id: string; text: string; lang?: string }[]; lang?: string }) {
  const [on, setOn] = useState(items[0]?.id);
  useEffect(() => {
    const heads = items.map((i) => document.getElementById(i.id)).filter((h): h is HTMLElement => !!h);
    if (!heads.length) return;
    let frame = 0;
    // the part being read: the last heading that has passed a third of the window
    const pick = () => {
      frame = 0;
      const line = window.innerHeight / 3;
      let current = heads[0].id;
      for (const h of heads) { if (h.getBoundingClientRect().top <= line) current = h.id; else break; }
      setOn(current);
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(pick); };
    pick();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => { window.removeEventListener('scroll', later); window.removeEventListener('resize', later); cancelAnimationFrame(frame); };
  }, [items]);
  return (
    <nav className="toc" aria-label={label} lang={lang}>
      <p className="toc__title">{label}</p>
      <ol>
        {items.map((i) => (
          <li key={i.id}><a href={`#${i.id}`} lang={i.lang ?? (lang ? 'en' : undefined)} aria-current={on === i.id ? 'location' : undefined}>{i.text}</a></li>
        ))}
      </ol>
    </nav>
  );
}
