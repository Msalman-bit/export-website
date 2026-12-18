'use client';
import { useLayoutEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { noteSignIn, peekSignIn, reducedMotion, takeSignIn, type SignInNote } from './auth-motion';
import { SignedInTick } from './auth-ui';

/* The dashboard opening after a sign-in (owner, 2026-12-18, after a reel he liked): the frosted admin of the sign-in
   page stays behind, the card dissolves into a lime tick in the middle of the screen, and a circle grows out of the
   tick and uncovers the real dashboard, under one second in all (html.si-on, the si- block in admin.css). It plays once,
   when this tab has just signed in (the note auth-motion.ts keeps). data-si says whether the tick still has to come
   ("fresh": the card fades and the tick pops first) or already showed on the sign-in page ("shown": only the circle).
   On a new page load the head script in layout.tsx sets html.si-on before the first paint. With reduced motion asked
   for, the dashboard fades in instead. In the layout, outside the admin's shell, on every signed-in page; it shows
   nothing otherwise. */

let held: SignInNote | null = null;   // the note read on the first run, for React's second run in development
const VARS = ['--si-x', '--si-y', '--si-w', '--si-h'];
const HANDOVER = 'ms_handover';

export function SignInReveal({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const d = document.documentElement;
    d.classList.remove('si-done', 'si-swap');
    try { sessionStorage.removeItem(HANDOVER); } catch { /* nothing to clear */ }
    const note = takeSignIn() ?? (held && Date.now() - held.t < 15_000 ? held : null);
    held = note;
    if (note) {
      d.classList.add('si-on');
      d.dataset.si = note.s ? 'shown' : 'fresh';
      note.r?.forEach((v, i) => d.style.setProperty(VARS[i], `${v}px`));
    }
    if (!d.classList.contains('si-on')) return;
    const finish = () => { d.classList.remove('si-on'); delete d.dataset.si; VARS.forEach((v) => d.style.removeProperty(v)); };
    const end = setTimeout(() => { held = null; finish(); }, reducedMotion() ? 900 : 1100);
    return () => { clearTimeout(end); finish(); };
  }, []);
  return (
    <>
      <div className="si-reveal" aria-hidden="true">{children}</div>
      <SignedInTick />
    </>
  );
}

/* In the sign-in card's layout. A form there that is accepted (the code, a new staff member's own password) sends on to
   the dashboard without a page load, and Next.js keeps the layout it already has on such a navigation: the dashboard
   would come inside the card, without the admin's menu. Every admin page but the sign-in pages asks for a signed-in
   staff member (requireStaff), so any other page arriving here is in the wrong layout: the card empties and dissolves
   into the tick (html.si-swap), and the page loads afresh, opening from the tick (SignInReveal, "shown").
   Two guards: a page on its way elsewhere (the dashboard sends a new staff member on to choose a password) arrives
   with nothing in it yet, so the card must hold some text first, and a change of address before the page loads puts
   everything back; and at most one fresh load in a row for one address (HANDOVER), so it can never loop. */
const SIGN_IN_PAGES = ['/admin/login', '/admin/mfa', '/admin/mfa/setup', '/admin/password'];

export function SignInHandover() {
  const path = usePathname();
  useLayoutEffect(() => {
    if (SIGN_IN_PAGES.includes(path)) return;
    const card = document.querySelector('.auth-card');
    if (!card?.textContent?.trim()) return;
    try { if (sessionStorage.getItem(HANDOVER) === path) { sessionStorage.removeItem(HANDOVER); return; } } catch { /* see below */ }
    const note = peekSignIn();
    const d = document.documentElement;
    // where the card stood: the note's, or the card as it is now (it holds the new page, so no taller than the window)
    const b = card.getBoundingClientRect();
    const r = note?.r ?? [b.left, b.top, b.width, Math.min(b.height, window.innerHeight - b.top - 24)];
    r.forEach((v, i) => d.style.setProperty(VARS[i], `${v}px`));
    d.classList.add('si-done', 'si-swap');
    const t = setTimeout(() => {
      noteSignIn(note?.k ?? 'code', null, true);
      try { sessionStorage.setItem(HANDOVER, path); } catch { /* without sessionStorage: load afresh all the same */ }
      window.location.reload();
    }, reducedMotion() ? 220 : 420);
    return () => { clearTimeout(t); d.classList.remove('si-done', 'si-swap'); VARS.forEach((v) => d.style.removeProperty(v)); };
  }, [path]);
  return null;
}
