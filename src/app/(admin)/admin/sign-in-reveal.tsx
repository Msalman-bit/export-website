'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { playSignedIn, reducedMotion, takeSignIn, takeSnap, type SignInNote } from './auth-motion';
import { SignedInTick } from './auth-ui';

/* The dashboard's opening after a sign-in (owner, 2026-12-18, after a reel he chose; auth-motion.ts tells the whole
   story). The sign-in page left with its card empty but for the "Signed in" button and a lime ring with dots running
   round inside it. Here the same card, button and ring stand where they stood, over the frosted admin: the dots turn
   into a tick, the tick fades, and the ring becomes a window onto the dashboard that grows until it fills the screen
   (html.si-on, the si- block in admin.css; the shell is clipped to the circle). It plays once, when this tab has just
   signed in (the note auth-motion.ts writes). On a new page load the head script in layout.tsx sets html.si-on and the
   places before the first paint; this sets them on a page that came without one, and ends it. With reduced motion
   asked for, the dashboard fades in instead. In the layout, outside the admin's shell, on every signed-in page. */

let held: SignInNote | null = null;   // the note read on the first run, for React's second run in development
const HANDOVER = 'ms_handover';
const PLACES: [keyof SignInNote, string[]][] = [['r', ['x', 'y', 'w', 'h']], ['b', ['bx', 'by', 'bw', 'bh']], ['c', ['cx', 'cy', 'cr']]];
const ALL = PLACES.flatMap(([, names]) => names.map((n) => `--si-${n}`));

export function SignInReveal({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const d = document.documentElement;
    d.classList.remove('si-swap', 'so-out');
    try { sessionStorage.removeItem(HANDOVER); } catch { /* nothing to clear */ }
    const note = takeSignIn() ?? (held && Date.now() - held.t < 15_000 ? held : null);
    held = note;
    if (note && !d.classList.contains('si-on')) {
      for (const [key, names] of PLACES) {
        const v = note[key] as number[] | undefined;
        v?.forEach((n, i) => d.style.setProperty(`--si-${names[i]}`, `${n}px`));
      }
      if (note.b) d.dataset.siBtn = note.bs ?? '';
      d.classList.add('si-on');
    }
    if (!d.classList.contains('si-on')) return;
    const finish = () => { d.classList.remove('si-on'); delete d.dataset.siBtn; ALL.forEach((v) => d.style.removeProperty(v)); };
    const end = setTimeout(() => { held = null; finish(); }, reducedMotion() ? 900 : 1300);
    return () => { clearTimeout(end); finish(); };
  }, []);
  return (
    <>
      <div className="si-reveal" aria-hidden="true">{children}<span className="si-card" /><span className="si-btn">Signed in</span><span className="si-rim" /></div>
      <SignedInTick />
    </>
  );
}

/* In the sign-in card's layout. A form there that is accepted (the code, a new staff member's own password) sends on to
   the dashboard without a page load, and Next.js keeps the layout it already has on such a navigation: the dashboard
   would come inside the card, without the admin's menu. Every admin page but the sign-in pages asks for a signed-in
   staff member (requireStaff), so any other page arriving here is in the wrong layout: the card's copy taken as the
   form was sent plays the accepted sign-in (playSignedIn) and the page loads afresh, opening from the ring.
   Two guards: a page on its way elsewhere (the dashboard sends a new staff member on to choose a password) arrives
   with nothing in it yet, so the card must hold some text first, and a change of address before the page loads puts
   everything back; and at most one fresh load in a row for one address (HANDOVER), so it can never loop. */
const SIGN_IN_PAGES = ['/admin/login', '/admin/mfa', '/admin/mfa/setup', '/admin/password'];

export function SignInHandover() {
  const path = usePathname();
  useLayoutEffect(() => {
    document.documentElement.classList.remove('so-out');   // signed out: the admin blurred away (SignOutForm), the card is here
    if (SIGN_IN_PAGES.includes(path)) return;
    const card = document.querySelector('.auth-card');
    if (!card?.textContent?.trim()) return;
    try { if (sessionStorage.getItem(HANDOVER) === path) { sessionStorage.removeItem(HANDOVER); return; } } catch { /* see below */ }
    // where the card stood when no copy was kept: as it is now (it holds the new page, so no taller than the window)
    const b = card.getBoundingClientRect();
    const fallback = new DOMRect(b.left, b.top, b.width, Math.min(b.height, window.innerHeight - b.top - 24));
    const snap = takeSnap();
    return playSignedIn(snap, snap?.k ?? 'code', () => {
      try { sessionStorage.setItem(HANDOVER, path); } catch { /* without sessionStorage: load afresh all the same */ }
      window.location.reload();
    }, fallback);
  }, [path]);
  return null;
}

/* Sign out from the admin: the dashboard blurs and pales into the frosted admin the sign-in card stands on (as in the
   reel), then the form goes and the card rises over it. With reduced motion asked for it simply goes. */
export function SignOutForm({ action, children }: { action: (fd: FormData) => void | Promise<void>; children: ReactNode }) {
  const going = useRef(false);
  return (
    <form action={action} onSubmit={(e) => {
      if (going.current || reducedMotion()) return;
      e.preventDefault();
      going.current = true;
      const form = e.currentTarget;
      document.documentElement.classList.add('so-out');
      setTimeout(() => form.requestSubmit(), 300);
    }}>{children}</form>
  );
}
