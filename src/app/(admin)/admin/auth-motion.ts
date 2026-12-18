/* The sign-in screens' motion, for the client forms (forms.tsx) and the dashboard's opening (sign-in-reveal.tsx).

   A wrong password: the line under the field sags, the password's dots roll into it and are thrown out, in red
   (throwDots). A wrong code: its digits drop out of their boxes (throwDigits). A finished sign-in: the card dissolves
   into a lime tick in the middle of the screen, and on the dashboard the tick opens into a circle that uncovers it
   (SignInReveal). The dashboard knows to open that way from a note in this tab's sessionStorage, written as the code is
   sent or the passkey is accepted and read once: "k" is how (code or passkey), "r" where the card stood, "s" that the
   tick already showed on the sign-in page (so the dashboard only opens), "t" when. A note older than 15 seconds is
   ignored. With reduced motion asked for, the same steps are short fades and nothing moves. */

export const SIGNIN_NOTE = 'ms_signin';
export type SignInNote = { t: number; k: 'code' | 'passkey'; r?: [number, number, number, number]; s?: boolean };

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const RED = '#b3261e';

export function noteSignIn(k: SignInNote['k'], card?: Element | null, shown = false) {
  const b = card?.getBoundingClientRect();
  const note: SignInNote = { t: Date.now(), k, ...(b ? { r: [b.left, b.top, b.width, b.height] } : {}), ...(shown ? { s: true } : {}) };
  try { sessionStorage.setItem(SIGNIN_NOTE, JSON.stringify(note)); } catch { /* private mode: no opening, nothing else lost */ }
}
/** The note as it stands, left in place (null when there is none or it is old). */
export function peekSignIn(): SignInNote | null {
  try {
    const note = JSON.parse(sessionStorage.getItem(SIGNIN_NOTE) ?? 'null') as SignInNote | null;
    return note && Date.now() - note.t < 15_000 ? note : null;
  } catch { return null; }
}
export function forgetSignIn() { try { sessionStorage.removeItem(SIGNIN_NOTE); } catch { /* see above */ } }
export function takeSignIn(): SignInNote | null {
  try {
    const raw = sessionStorage.getItem(SIGNIN_NOTE);
    sessionStorage.removeItem(SIGNIN_NOTE);
    const note = raw ? (JSON.parse(raw) as SignInNote) : null;
    return note && Date.now() - note.t < 15_000 ? note : null;
  } catch { return null; }
}

/** The passkey was accepted: the card dissolves into the tick (html.si-done, admin.css), then the caller leaves. */
export function showTick(): Promise<void> {
  document.documentElement.classList.add('si-done');
  return new Promise((done) => setTimeout(done, reducedMotion() ? 220 : 380));
}

/** The password was refused. `field` is the box the input sits in (position: relative); `count` how many characters
    were sent. The input's own dots are hidden while drawn ones roll into the sagging line and are flung out. */
export function throwDots(field: HTMLElement, input: HTMLInputElement, count: number): Promise<void> {
  if (reducedMotion() || count < 1 || typeof requestAnimationFrame !== 'function') return Promise.resolve();
  const box = field.getBoundingClientRect();
  const w = box.width, h = box.height;
  // where the browser drew the dots: its bullet in the field's font, from the left padding
  const cs = getComputedStyle(input);
  const ctx = document.createElement('canvas').getContext('2d');
  let step = 9;
  if (ctx) { ctx.font = cs.font; step = Math.max(6, ctx.measureText('\u2022\u2022\u2022\u2022').width / 4 + (parseFloat(cs.letterSpacing) || 0)) || 9; }
  const left = parseFloat(cs.paddingLeft) || 14;
  const n = Math.min(count, Math.max(1, Math.floor((w - left - 48) / step)));
  const layer = document.createElement('div');
  layer.className = 'auth-throw';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} 40`); svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.cssText = `position:absolute;left:0;top:${h - 20}px;width:${w}px;height:40px;overflow:visible`;
  const rope = document.createElementNS(NS, 'path');
  rope.setAttribute('stroke', RED); rope.setAttribute('stroke-width', '2.5'); rope.setAttribute('fill', 'none'); rope.setAttribute('stroke-linecap', 'round');
  svg.append(rope); layer.append(svg);
  const dots = Array.from({ length: n }, (_, i) => {
    const d = document.createElement('i');
    layer.append(d);
    const x0 = left + step * i + step / 2;
    const out = (x0 - w / 2) / (w / 2);   // -1 at the left end, 1 at the right
    return { el: d, x0, y0: h / 2, x: x0, y: h / 2, vx: out * 0.18 + (Math.random() - 0.5) * 0.22 + 0.12, vy: -(0.5 + Math.random() * 0.32), spin: Math.random() };
  });
  field.append(layer);
  input.classList.add('is-thrown');
  const SAG = Math.min(18, 8 + n), FALL = 230, SNAP = 90, END = 820;
  const ropeY = (x: number, s: number) => { const u = x / w; return 20 + 4 * s * u * (1 - u); };   // in the svg, whose top is 20px above the field's foot
  return new Promise((done) => {
    const t0 = performance.now(); let last = t0;
    const frame = (now: number) => {
      const t = now - t0, dt = Math.min(32, now - last); last = now;
      // the line: sags while the dots roll in, snaps up past straight as it throws them, settles, fades
      let s: number;
      if (t < FALL) s = SAG * (1 - (1 - t / FALL) ** 2);
      else if (t < FALL + SNAP) s = SAG - (SAG * 1.6) * ((t - FALL) / SNAP);
      else s = -SAG * 0.6 * Math.exp(-(t - FALL - SNAP) / 90) * Math.cos((t - FALL - SNAP) / 40);
      rope.setAttribute('d', `M0 20 Q${w / 2} ${20 + 2 * s} ${w} 20`);
      rope.style.opacity = String(t < 480 ? 1 : Math.max(0, 1 - (t - 480) / 240));
      for (const d of dots) {
        if (t < FALL) {
          // roll from where the dot was typed into the dip, falling as they go
          const k = t / FALL, e = k * k;
          d.x = d.x0 + (w / 2 - d.x0) * 0.55 * e;
          d.y = d.y0 + (h - 20 + ropeY(d.x, s) - d.y0) * e;
        } else {
          // thrown: up and outwards, then gravity
          d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 0.0024 * dt;
        }
        const fade = t < FALL + SNAP ? 1 : Math.max(0, 1 - (t - FALL - SNAP) / (END - FALL - SNAP));
        d.el.style.transform = `translate(${d.x - 3.5}px, ${d.y - 3.5}px) scale(${0.7 + 0.3 * fade})`;
        d.el.style.opacity = String(fade);
      }
      if (t < END) requestAnimationFrame(frame);
      else { layer.remove(); input.classList.remove('is-thrown'); done(); }
    };
    requestAnimationFrame(frame);
  });
}

/** The code was refused: each digit drops out of its box, one after the other, in red. */
export function throwDigits(digits: HTMLElement[]): Promise<void> {
  if (reducedMotion() || !digits.length || typeof digits[0].animate !== 'function') return Promise.resolve();
  const runs = digits.map((el, i) => el.animate(
    [
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1, color: RED },
      { transform: `translate(${(i - 2.5) * 3}px, -8px) rotate(${(i - 2.5) * 4}deg)`, opacity: 1, color: RED, offset: 0.3 },
      { transform: `translate(${(i - 2.5) * 8}px, 46px) rotate(${(i - 2.5) * 22}deg)`, opacity: 0, color: RED },
    ],
    { duration: 520, delay: i * 35, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'both' },
  ).finished.catch(() => undefined));
  return Promise.all(runs).then(() => undefined);
}
