import type { CSSProperties, ReactNode } from 'react';

/* The signed-out screens' pieces (sign-in, the authenticator code, setting it up, a new staff member's own password):
   the card's heading and the icons, and the admin seen through frosted glass behind the card. Plain components, so the
   server pages and the client forms (forms.tsx, sign-in-reveal.tsx) share them. Styles: the auth- and ghost- blocks at
   the top of public/site/admin.css. */

/** The dashboard behind frosted glass: plain shapes in the places of the menu strip, the greeting, the status tabs,
    the dot chart, the latest inquiries, Needs you and Before launch, blurred. Drawn here, never read from the database:
    nothing in it is real, so a signed-out visitor sees no data even with the blur taken away. */
const COLS = [3, 5, 2, 4, 6, 3, 7, 4, 2, 5, 8, 6, 3, 4, 9, 5, 4, 6, 3, 7, 5, 8, 4, 6, 10, 7, 5, 8, 6, 4];
const ROWS = [7, 3, 9, 5, 2, 6];
const v = (name: string, n: number) => ({ [name]: n }) as CSSProperties;
export function AuthGhost() {
  return (
    <div className="ghost" aria-hidden="true">
      <div className="ghost__rail"><i className="is-logo" /><i className="is-on" /><i /><i /><i /><i /><i /><i /></div>
      <div className="ghost__main">
        <div className="ghost__hello"><b /><s /></div>
        <div className="ghost__tabs"><i /><i /><i /><i /></div>
        <div className="ghost__grid">
          <div className="ghost__col">
            <div className="ghost__box ghost__chart"><b /><span>{COLS.map((n, i) => <i key={i} style={v('--n', n)} />)}</span></div>
            <div className="ghost__box"><s />{ROWS.map((d, i) => <p key={i} style={v('--d', d)}><s /><i /></p>)}</div>
          </div>
          <div className="ghost__col">
            <div className="ghost__box"><s />{[0, 1, 2, 3].map((i) => <p key={i} className="is-need"><i /><s /></p>)}</div>
            <div className="ghost__box"><s />{[0, 1, 2, 3].map((i) => <p key={i}><s /><s /></p>)}</div>
          </div>
        </div>
      </div>
      <div className="ghost__bar"><i className="is-on" /><i /><i /><i /><i /></div>
    </div>
  );
}

/** The card's heading: the lime mark, the title and "<company> admin" under it. */
export function AuthHead({ title, company, children }: { title: string; company: string; children?: ReactNode }) {
  return (
    <header className="auth-head">
      <span className="auth-tile" aria-hidden="true"><MarkIcon /></span>
      <div><h1>{title}</h1><p>{company} admin</p></div>
      {children}
    </header>
  );
}

/** Over the dashboard as it opens after a sign-in (sign-in-reveal.tsx): the lime ring the sign-in page left, the dots
    running round inside it, the tick they turn into. Placed by the --si- values the note gives (admin.css). */
export function SignedInTick() {
  return (
    <div className="si-top" aria-hidden="true">
      <span className="si-ring" />
      <span className="si-dots">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}</span>
      <span className="si-tick"><svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.6 3.6 7.4-8" pathLength={1} /></svg></span>
    </div>
  );
}

// the site's mark (the kit's "dots" mark), in ink on the lime tile
export const MarkIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6.5" cy="6.5" r="4.5" /><circle cx="17.5" cy="6.5" r="4.5" /><circle cx="6.5" cy="17.5" r="4.5" /><rect x="13" y="13" width="9" height="9" rx="1.5" /></svg>
);
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
/** A face in a scanning frame: a passkey opens with the face, a fingerprint or the device's PIN. */
export const FaceIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M3.5 8V6a2.5 2.5 0 0 1 2.5-2.5h2M16 3.5h2A2.5 2.5 0 0 1 20.5 6v2M20.5 16v2a2.5 2.5 0 0 1-2.5 2.5h-2M8 20.5H6A2.5 2.5 0 0 1 3.5 18v-2" /><path d="M9 9v1.5M15 9v1.5M12.2 9v3.6h-1M9.3 15.3c1.5 1.3 3.9 1.3 5.4 0" /></svg>
);
/** A phone showing a code: the authenticator app. */
export const AuthAppIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}><rect x="5.5" y="2.5" width="13" height="19" rx="2.8" /><path d="M10.5 18.5h3" /><path d="M9 11h.01M12 11h.01M15 11h.01" strokeWidth={2.4} /></svg>
);
export const EyeIcon = ({ off = false }: { off?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" />{off ? <path d="M4 20 20 4" /> : null}</svg>
);
export const BackIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
