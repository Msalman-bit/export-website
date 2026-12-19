import { headers } from 'next/headers';
import Script from 'next/script';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { inquiries } from '@/lib/db/schema';
import { KIT_VERSION } from '@/lib/kit-version';
import { readSession } from '@/lib/auth/session';
import { can, ROLE_LABELS, type Permission } from '@/lib/auth/rbac';
import type { StaffRole } from '@/lib/db/schema';
import { staffLogout } from './actions';
import { AdminRail, type Icon, type RailGroup, type RailLink } from './rail';
import { AuthGhost, BackIcon } from './auth-ui';
import { SignInHandover, SignInReveal, SignOutForm } from './sign-in-reveal';
import { ConfirmDone } from './confirm-motion';
import { companyName } from '@/lib/data';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  return { title: `${await companyName()} admin`, robots: { index: false, follow: false } };
}

const ROOT = `:root{--p-bg:#ffffff;--p-surface:#eef0f2;--p-ink:#080808;--p-muted:#6a6a6a;--p-accent:#c5f900;--p-accent-ink:#080808;--p-action:#080808;--p-action-ink:#ffffff;--p-inv-bg:#080808;--p-inv-surface:#151515;--p-inv-ink:#ffffff;--p-inv-muted:#959595;--p-inv-accent:#c5f900;--p-inv-accent-ink:#080808;--p-inv-action:#c5f900;--p-inv-action-ink:#080808;--font-display:"Archivo",system-ui,sans-serif;--font-text:"Archivo",system-ui,sans-serif;--display-weight:400;--display-tracking:-0.025em;--display-tracking-xl:-0.035em;--display-stretch:82%;--ly-scale:0.9}`;

// the menu (rail.tsx): the Sales pages stand straight on the strip (and in the phone's bottom bar, under their short
// name and icon); every other group opens beside the strip under its own icon
const NAV: { path: string; label: string; perm?: Permission; group: string; short?: string; icon?: Icon }[] = [
  { path: '/admin', label: 'Dashboard', group: 'Sales', short: 'Dashboard', icon: 'dashboard' },
  { path: '/admin/inquiries', label: 'Inquiries', perm: 'inquiries.read', group: 'Sales', short: 'Inquiries', icon: 'inquiries' },
  { path: '/admin/orders', label: 'Orders and production', perm: 'orders.read', group: 'Sales', short: 'Orders', icon: 'orders' },
  { path: '/admin/customers', label: 'Customers', perm: 'customers.read', group: 'Sales', short: 'Customers', icon: 'customers' },
  { path: '/admin/products', label: 'Products', perm: 'catalogue.write', group: 'Catalogue' },
  { path: '/admin/categories', label: 'Categories', perm: 'catalogue.write', group: 'Catalogue' },
  { path: '/admin/media', label: 'Media library', perm: 'media.write', group: 'Catalogue' },
  { path: '/admin/pages', label: 'Pages and SEO', perm: 'content.write', group: 'Content' },
  { path: '/admin/articles', label: 'Articles', perm: 'content.write', group: 'Content' },
  { path: '/admin/proof', label: 'Testimonials and certificates', perm: 'testimonials.write', group: 'Content' },
  { path: '/admin/facts', label: 'Business facts', perm: 'facts.write', group: 'Content' },
  { path: '/admin/markets', label: 'Export markets', perm: 'markets.write', group: 'Content' },
  { path: '/admin/translations', label: 'Translations', perm: 'translations.write', group: 'Content' },
  { path: '/admin/documents', label: 'Documents', perm: 'customers.write', group: 'Content' },
  { path: '/admin/analytics', label: 'Analytics', perm: 'analytics.read', group: 'System' },
  { path: '/admin/export', label: 'Export data', perm: 'export.data', group: 'System' },
  { path: '/admin/outbox', label: 'Email outbox', perm: 'outbox.read', group: 'System' },
  { path: '/admin/users', label: 'Staff and roles', perm: 'users.manage', group: 'System' },
  { path: '/admin/settings', label: 'Settings', perm: 'settings.write', group: 'System' },
  { path: '/admin/audit', label: 'Audit log', perm: 'audit.read', group: 'System' },
];
const GROUP_ICON: Record<string, Icon> = { Catalogue: 'catalogue', Content: 'content', System: 'system' };

// a new page load of the dashboard just after a sign-in opens from the ring: html.si-on and the places of the card, its
// button and the ring before the first paint
// (sign-in-reveal.tsx; the note is the one auth-motion.ts writes, read there once)
const REVEAL = "try{var n=JSON.parse(sessionStorage.getItem('ms_signin')||'null');if(n&&Date.now()-n.t<15e3&&location.pathname==='/admin'){var d=document.documentElement,p=function(v,k){if(v)for(var i=0;i<k.length;i++)d.style.setProperty('--si-'+k[i],v[i]+'px')};p(n.r,['x','y','w','h']);p(n.b,['bx','by','bw','bh']);p(n.c,['cx','cy','cr']);if(n.b)d.setAttribute('data-si-btn',n.bs||'');d.classList.add('si-on')}}catch(e){}";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await readSession('staff');
  const h = await headers();
  const company = await companyName();
  const path = h.get('x-pathname') ?? '/admin';
  const nonce = h.get('x-nonce') ?? undefined;
  const signedIn = !!user?.session.mfaVerified;
  // the signed-out screens' card, and a new staff member's own password before the admin opens (requireStaff sends
  // them nowhere else until it is set)
  const card = !signedIn || !!user?.mustChangePassword;
  const items = NAV.filter((n) => !n.perm || (user && can(user.role, n.perm)));
  const isHere = (p: string) => (p === '/admin' ? path === '/admin' : path.startsWith(p));
  // the lime count beside Inquiries: how many new ones are waiting (for the roles that may open them)
  const fresh = signedIn && can(user.role, 'inquiries.read')
    ? (await (await getDb()).select({ n: sql<number>`count(*)::int` }).from(inquiries).where(eq(inquiries.status, 'new')))[0]?.n ?? 0
    : 0;
  const counts: Record<string, number> = { '/admin/inquiries': fresh };
  const link = (i: (typeof items)[number]): RailLink => ({ path: i.path, label: i.label, short: i.short ?? i.label, icon: i.icon ?? GROUP_ICON[i.group] ?? 'more', count: counts[i.path] ?? 0, here: isHere(i.path) });
  // the Sales pages straight on the strip; a group with one page left for this role is a plain link under its icon
  const direct: RailLink[] = items.filter((i) => i.group === 'Sales').map(link);
  const groups: RailGroup[] = [];
  for (const g of [...new Set(items.filter((i) => i.group !== 'Sales').map((i) => i.group))]) {
    const links = items.filter((i) => i.group === g).map(link);
    if (links.length === 1) direct.push({ ...links[0], icon: GROUP_ICON[g] ?? 'more' });
    else groups.push({ key: g.toLowerCase(), label: g, icon: GROUP_ICON[g] ?? 'more', links, here: links.some((l) => l.here) });
  }
  return (
    <html lang="en" data-type="product" data-radius="sharp" data-buttons="block" data-motion={card ? '' : undefined} suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {/* the typeface is served from this site (@font-face at the top of site.css) */}
        <link rel="preload" href="/site/fonts/archivo-v25-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="stylesheet" href={`/assets/system.css?v=${KIT_VERSION}`} />
        <style>{ROOT}</style>
        <link rel="stylesheet" href="/site/site.css" />
        <link rel="stylesheet" href="/site/admin.css" />
        {/* The inline scripts are always there, only their text changes (the opening's is empty on the sign-in card):
            some browser extensions swap or remove inline scripts before React starts (one turned the touchstart one into
            a blob: script, 2026-12-19). React then cannot add or remove anything beside them, so nothing is added or
            removed before them, and suppressHydrationWarning keeps the swap from being reported as the page's fault.
            iOS Safari shows :active (the press) only once a touchstart listener exists. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: card ? '' : REVEAL }} />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "document.addEventListener('touchstart',function(){},{passive:true})" }} />
        {/* the signed-out screens (sign-in, two-factor) carry the kit's motion layer: the hover and press. Last in the
            head, so signing in or out adds or removes it at the end */}
        {card ? <link rel="stylesheet" href="/assets/motion/motion.css" /> : null}
      </head>
      <body className="admin">
        {!card && user ? (
          <>
          <SignInReveal><AuthGhost /></SignInReveal>
          <div className="admin__shell">
            <AdminRail company={company} direct={direct} groups={groups} initial={(user.name || user.email).trim().charAt(0).toUpperCase()}
              account={
                <>
                  <p className="rail__who">{user.name || user.email}<span>{ROLE_LABELS[user.role as StaffRole]}</span></p>
                  <a className="rail__link" href="/admin/account" aria-current={path.startsWith('/admin/account') ? 'page' : undefined}>Your account and passkeys</a>
                  <a className="rail__link" href="/en" target="_blank" rel="noopener">Open the website</a>
                  <SignOutForm action={staffLogout}><button className="rail__link" type="submit">Sign out</button></SignOutForm>
                </>
              } />
            <main className="admin__main" id="top">{children}</main>
            <ConfirmDone />
          </div>
          </>
        ) : (
          <main className="admin__auth" id="top">
            {/* the sign-in screens: one card over the admin seen through frosted glass (auth-ui.tsx). The card stays
                from the password to the code (the pages fill it), so only what is inside it changes */}
            <AuthGhost />
            <div className="auth-stage">
              <div className="auth-card">{children}</div>
              <a className="auth-back" href="/en"><BackIcon />{company} website</a>
            </div>
            <SignInHandover />
            <Script src="/assets/motion/motion.js" type="module" strategy="afterInteractive" nonce={nonce} />
          </main>
        )}
      </body>
    </html>
  );
}
