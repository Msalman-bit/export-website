/* The sign-in screens' motion, after the reel the owner chose (2026-12-18, "match the video"), in the admin's lime and
   black. For the client forms (forms.tsx) and the dashboard's opening (sign-in-reveal.tsx).

   Refused (slingshot): the field's own bottom edge comes loose and turns into a red rubber band; the password's dots,
   or the code's digits turned into dots, drop onto it with gravity, roll into the pouch, and the band is pulled and let
   go: they fly high over the card and rain down across the whole screen, the band whips and wobbles, then settles back
   into the field's edge.

   Accepted (playSignedIn): the card stays and empties, its button says "Signed in"; the dots drop onto a lime line that
   lifts into the card, bends into a U and closes into a ring, the dots running round inside it as the next page loads.
   There (SignInReveal) the dots turn into a tick, the tick fades and the ring becomes a window onto the dashboard that
   grows until it fills the screen. The dashboard knows where the ring and the card stood from a note in this tab's
   sessionStorage, written as the page leaves and read once: "k" how (code, passkey or a new password), "r" the card,
   "b" its button ("bs" when it is the white one), "c" the ring's centre and radius, "t" when. A note older than 15 seconds is ignored.

   Both are drawn in a layer over the whole screen (so the dots can fly anywhere). The card in the accepted one is a copy
   of the card as it was sent (snapCard): after the code, the page that comes back is already the dashboard. With
   reduced motion asked for nothing flies: a refusal shows only the red field, an accepted sign-in fades. */

export const SIGNIN_NOTE = 'ms_signin';
type Box = [number, number, number, number];
export type Kind = 'code' | 'passkey' | 'password';
export type SignInNote = { t: number; k: Kind; r?: Box; b?: Box; bs?: 'secondary'; c?: [number, number, number] };
type Pt = { x: number; y: number };
/** A typed character where it stands (r: how big it is drawn there, 0 for a digit, which fades while its dot grows). */
type Spot = Pt & { r?: number };
/** Where the dots start (the password's bullets, the code's digits), the line the accepted sign-in draws them onto,
    and the field whose bottom edge becomes the band of a refused one; R is the dots' size. */
export type Row = { pts: Spot[]; x1: number; x2: number; y: number; field?: HTMLElement; R?: number };

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const box = (r: DOMRect): Box => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];

// ------------------------------------------------------------------ the note for the dashboard
function writeNote(note: SignInNote) {
  try { sessionStorage.setItem(SIGNIN_NOTE, JSON.stringify(note)); } catch { /* private mode: no opening, nothing else lost */ }
}
/** The note as it stands, left in place (null when there is none or it is old). */
export function peekSignIn(): SignInNote | null {
  try {
    const note = JSON.parse(sessionStorage.getItem(SIGNIN_NOTE) ?? 'null') as SignInNote | null;
    return note && Date.now() - note.t < 15_000 ? note : null;
  } catch { return null; }
}
export function takeSignIn(): SignInNote | null {
  const note = peekSignIn();
  try { sessionStorage.removeItem(SIGNIN_NOTE); } catch { /* see above */ }
  return note;
}

// ------------------------------------------------------------------ where the dots are
/** The typed characters of a field. A password: where the browser drew its bullets (their size and height from the
    font's own measures), or, with `spread`, that many dots spaced evenly along it (a passkey: nothing was typed). The
    code: where each digit stands, laid out by the browser in a copy of the field's text (or `text`, when the form has
    already emptied it) out of sight. */
export function inputRow(input: HTMLInputElement, count: number, spread = false, text?: string): Row {
  const r = input.getBoundingClientRect();
  const cs = getComputedStyle(input);
  const px = (v: string) => parseFloat(v) || 0;
  const left = r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft);
  const room = Math.max(40, r.right - px(cs.borderRightWidth) - px(cs.paddingRight) - left);
  const ctx = document.createElement('canvas').getContext('2d');
  if (ctx) ctx.font = cs.font;
  // the text's centre line: the line box sits in the middle of the content box, the baseline by the font's measures
  const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop);
  const high = r.height - px(cs.borderTopWidth) - px(cs.borderBottomWidth) - px(cs.paddingTop) - px(cs.paddingBottom);
  const sample = ctx?.measureText(input.type === 'password' ? '\u2022' : '0');
  const base = sample ? top + (high - (sample.fontBoundingBoxAscent + sample.fontBoundingBoxDescent)) / 2 + sample.fontBoundingBoxAscent : r.top + r.height / 2;
  const y = sample ? base - (sample.actualBoundingBoxAscent - sample.actualBoundingBoxDescent) / 2 : r.top + r.height / 2;
  const line = { x1: r.left + 6, x2: r.right - 6, y: r.bottom - 1, field: input };
  if (spread) {
    const n = Math.max(1, count);
    return { ...line, R: 3.8, pts: Array.from({ length: n }, (_, i) => ({ x: left + (room * (i + 0.5)) / n, y, r: 3 })) };
  }
  if (input.type === 'password') {
    const m = sample;
    const step = (ctx ? ctx.measureText('\u2022'.repeat(8)).width / 8 : 9) + px(cs.letterSpacing) || 9;
    const ink = m ? (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2 : step / 2;
    const rad = m ? (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / 2 : 3;
    const n = Math.max(1, Math.min(count, 24, Math.floor(room / step)));
    return { ...line, R: 3.8, pts: Array.from({ length: n }, (_, i) => ({ x: left + step * i + ink, y, r: rad })) };
  }
  const typed = (text ?? input.value).slice(0, Math.max(1, count));
  const copy = document.createElement('span');
  Object.assign(copy.style, { position: 'fixed', left: '-9999px', top: '0', whiteSpace: 'pre', font: cs.font, letterSpacing: cs.letterSpacing,
    fontVariantNumeric: cs.fontVariantNumeric, fontFeatureSettings: cs.fontFeatureSettings, visibility: 'hidden' });
  for (const ch of typed) copy.append(Object.assign(document.createElement('span'), { textContent: ch }));
  document.body.append(copy);
  const o = copy.getBoundingClientRect().left, ls = px(cs.letterSpacing);
  const pts = [...copy.children].map((c) => { const b = c.getBoundingClientRect(); return { x: left + b.left - o + (b.width - ls) / 2, y, r: 0 }; });
  copy.remove();
  return { ...line, R: 4.5, pts };
}

// ------------------------------------------------------------------ layers
function layer(cls: string) {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);   // body carries .admin, so the card's copy keeps its styles
  const svg = document.createElementNS(NS, 'svg');
  el.append(svg);
  return { el, svg };
}
const make = <K extends keyof SVGElementTagNameMap>(svg: SVGSVGElement, tag: K, cls: string) => {
  const e = document.createElementNS(NS, tag);
  e.setAttribute('class', cls);
  svg.append(e);
  return e;
};
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const smooth = (k: number) => { const q = clamp01(k); return q * q * (3 - 2 * q); };

// ------------------------------------------------------------------ refused: the slingshot
/* The band (owner, 2026-12-19, chose the "rubber band" of three in a film; the others were a bungee cord and a
   bowstring): the field's own bottom edge comes loose and is the band, pinned at its two bottom corners. It is a taut
   string of points that move up and down (the wave equation), with damping that rounds sharp bends, as rubber does, so
   it whips and wobbles into a new shape every time. c: how fast a wave runs along it (px/s); visc: how much a sharp bend
   rounds; damp: how fast it calms; sag: how far one dot weighs it down (px); imp: how much of a landing dot's speed it
   takes; D: how deep the pouch is pulled (px); then when the pull starts, how long it takes, how long it is held; w: the
   band's width (it is thinner where stretched, by `thin`); and when it may count as settled. */
const BAND = { c: 3000, visc: 1400, damp: 10, sag: 0.6, imp: 0.3, D: 42, pullAt: 430, pull: 300, hold: 50, w: 2.4, thin: 0.8, minSettle: 320, maxSettle: 650 };
const G = 3400;   // px/s², for everything that falls
const STEP = 1;   // ms of simulation per step (measured: within a pixel of 0.5 ms and of 0.25 ms, at half the work of 0.5)
const SHOW = 110;   // ms: the characters turn into dots
const RED = '#b3261e';

// a dot for the band: a circle of radius r drawn r across, placed and sized by transform only
function dotEl(parent: HTMLElement, r: number) {
  const e = document.createElement('i');
  e.className = 'sl-dot';
  e.style.width = e.style.height = `${2 * r}px`;
  e.style.transform = 'scale(0)';
  parent.append(e);
  return e;
}
// two decimals, as text (cheaper than toFixed, which the band's drawing called some 700 times a frame)
const f2 = (n: number) => String(Math.round(n * 100) / 100);
const f1 = (n: number) => String(Math.round(n * 10) / 10);
// the outline of a line of points X, Y with widths W, as an svg path (one side out, the other back)
function ribbon(X: Float64Array, Y: Float64Array, W: Float64Array) {
  let a = '', b = '';
  const M = X.length;
  for (let i = 0; i < M; i++) {
    const i0 = i > 0 ? i - 1 : 0, i1 = i < M - 1 ? i + 1 : M - 1;
    let tx = X[i1] - X[i0], ty = Y[i1] - Y[i0]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const hw = W[i] / 2;
    a += (i ? 'L' : 'M') + f2(X[i] - ty * hw) + ' ' + f2(Y[i] + tx * hw);
    b = 'L' + f2(X[i] + ty * hw) + ' ' + f2(Y[i] - tx * hw) + b;
  }
  return a + b + 'Z';
}

/** Throws the typed characters out of a refused field: its bottom edge becomes a rubber band, they drop onto it, roll
    into the pouch, and it is pulled and let go. Resolves once the band has settled back into the field's edge (the
    form can take the next try); the layer clears itself once the last dot has fallen out of the screen. */
export function slingshot(row: Row | null): Promise<void> {
  const field = row?.field;
  if (!row || !field || !row.pts.length || reducedMotion() || typeof requestAnimationFrame !== 'function') return Promise.resolve();
  const T = BAND;
  const fr = field.getBoundingClientRect(), cs = getComputedStyle(field);
  const bw = parseFloat(cs.borderBottomWidth) || 1;
  const rad = Math.min(parseFloat(cs.borderBottomLeftRadius) || 0, fr.height / 2), rc = Math.max(0, rad - bw / 2);
  const yb = fr.bottom - bw / 2, X1 = fr.left + rad, X2 = fr.right - rad, L = X2 - X1;
  // the corners' lower halves (from where the side ends, at 45°), part of the band's line, still
  const arc = (cx: number, cy: number, a0: number, a1: number): Pt[] => Array.from({ length: 9 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / 8) * Math.PI) / 180;
    return { x: cx + rc * Math.cos(a), y: cy + rc * Math.sin(a) };
  });
  const arcL = arc(fr.left + rad, fr.bottom - rad, 135, 90).slice(0, -1), arcR = arc(fr.right - rad, fr.bottom - rad, 90, 45).slice(1);
  const N = Math.max(24, Math.min(72, Math.round(L / 6))), h = L / (N - 1);
  const y = new Float64Array(N), v = new Float64Array(N), acc = new Float64Array(N), load = new Float64Array(N);
  const kc = (T.c * T.c) / (h * h), kv = T.visc / (h * h);   // the wave's and the rubber's terms, worked out once
  const aDot = ((T.sag * 4 * T.c ** 2) / (L * h)) * Math.min(1, 12 / (T.sag * row.pts.length));
  const cardTop = field.closest('.auth-card, .panel-box, form')?.getBoundingClientRect().top ?? yb - 300;
  const rise = Math.max(180, yb - (cardTop - 70));
  const R = row.R ?? 3.8, tRel = T.pullAt + T.pull + T.hold;
  // the band's height under x; leaves the node to its left in aj and the next one's share in aw (no object per call:
  // this runs some 200 times a frame)
  let aj = 0, aw = 0;
  const at = (x: number) => {
    const q = (x - X1) / h, j = Math.max(0, Math.min(N - 2, Math.floor(q))), w = clamp01(q - j);
    aj = j; aw = w;
    return yb + y[j] * (1 - w) + y[j + 1] * w;
  };
  const H = innerHeight;   // read once: reading it after the drawing changed made the browser lay the page out each frame

  // the field gives its bottom edge (and its glow) to the band; they come back as it settles
  const kept = { edge: field.style.borderBottomColor, glow: field.style.boxShadow };
  const c0 = cs.borderBottomColor;
  field.style.borderBottomColor = 'transparent';
  field.style.boxShadow = 'none';
  /* Drawn for a light frame (measured at a phone's speed): the band is an svg path in a box only as big as the band can
     move in, and each dot is a small round element moved by transform alone, which the graphics chip slides without
     repainting (the first version drew everything in one svg over the whole screen, repainted as the dots flew). */
  const { el, svg } = layer('sl-stage');
  const bx = Math.floor(fr.left - 12), by = Math.floor(yb - 60), bwid = Math.ceil(fr.width + 24), bht = 160;
  Object.assign(svg.style, { left: `${bx}px`, top: `${by}px`, width: `${bwid}px`, height: `${bht}px` });
  svg.setAttribute('viewBox', `${bx} ${by} ${bwid} ${bht}`);
  const bandA = make(svg, 'path', 'sl-band'), bandB = make(svg, 'path', 'sl-band');
  bandA.style.fill = c0; bandB.style.fill = RED;
  const RM = (row.R ?? 3.8) + 4;   // the largest a dot gets (flying towards the viewer); drawn at that size, scaled down
  type Dot = { e: HTMLElement; tf: string; x: number; y: number; r0: number; r: number; st: 'show' | 'fall' | 'ride' | 'fly'; vx: number; vy: number; delay: number; hop: boolean; slot?: number };
  const dots: Dot[] = row.pts.map((p) => ({ e: dotEl(el, RM), tf: '', x: p.x, y: p.y, r0: p.r ?? 0, r: p.r ?? 0, st: 'show', vx: 0, vy: 0, delay: Math.random() * 30, hop: false }));
  let pouch: { pw: number; x0: number; x1: number; xp: number; lag: number; side: number } | null = null;
  let W = bw, tFly = 0, settleAt = 0, over = 0, t = 0;
  const riding: Dot[] = [];   // the dots on the band, left to right, rebuilt each step in place
  const depthAt = (q: number) => T.D * ease(clamp01((q - T.pullAt) / T.pull));

  let released: () => void = () => undefined;
  const free = new Promise<void>((done) => { released = done; });

  const step = (dt: number) => {
    const s = dt / 1000;
    t += dt;
    const let_go = t >= tRel;
    // the band: the dots' weight, then the waves (or, settling, a quick calm back to straight)
    load.fill(0);
    for (const d of dots) if (d.st === 'ride') { at(d.x); load[aj] += aDot * (1 - aw); load[aj + 1] += aDot * aw; }
    if (settleAt) {
      const k = Math.exp(-s / 0.03);
      for (let i = 1; i < N - 1; i++) { y[i] *= k; v[i] *= k; }
    } else {
      for (let i = 1; i < N - 1; i++) acc[i] = kc * (y[i - 1] - 2 * y[i] + y[i + 1]) + kv * (v[i - 1] - 2 * v[i] + v[i + 1]) - T.damp * v[i] + load[i];
      for (let i = 1; i < N - 1; i++) { v[i] += acc[i] * s; y[i] += v[i] * s; }
    }
    // the hand: takes the pouch where the dots lie, draws it to the middle and down, and lets go (one side a moment
    // later than the other, so no two throws look alike)
    if (t >= T.pullAt && !pouch) {
      const xs = dots.filter((d) => d.st === 'ride' || d.st === 'fall').map((d) => d.x);
      const mid = (X1 + X2) / 2, n = Math.max(1, xs.length);
      const pw = Math.max(14, Math.min(72, (n * (2 * R + 1.5)) / 2 + 4));
      const x0 = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : mid;
      pouch = { pw, x0, xp: x0, x1: Math.max(X1 + pw + 40, Math.min(X2 - pw - 40, mid + (Math.random() - 0.5) * 40)), lag: 4 + Math.random() * 14, side: Math.random() < 0.5 ? -1 : 1 };
    }
    if (pouch) pouch.xp = pouch.x0 + (pouch.x1 - pouch.x0) * ease(clamp01(((t - T.pullAt) / T.pull) * 1.3));
    if (pouch && (!let_go || t < tRel + pouch.lag)) {
      const depth = depthAt(t), dD = (depth - depthAt(t - dt)) / s;
      for (let i = 1; i < N - 1; i++) {
        const off = X1 + i * h - pouch.xp, dx = Math.abs(off);
        if (let_go && Math.sign(off) !== pouch.side) continue;
        const prof = dx <= pouch.pw ? 1 : dx >= pouch.pw + 16 ? 0 : smooth(1 - (dx - pouch.pw) / 16);
        if (prof > 0 && y[i] < depth * prof) { y[i] = depth * prof; v[i] = Math.max(v[i], dD * prof); }
      }
    }
    W = settleAt ? bw + (T.w - bw) * (1 - ease((t - settleAt) / 140)) : bw + (T.w - bw) * ease(t / 130);
    // the dots: appear where the characters were, fall, land (one small hop), roll; in the pouch each has its place
    for (const d of dots) {
      if (d.st === 'show') {
        d.r = d.r0 + (R - d.r0) * ease(t / SHOW);
        if (t >= SHOW + d.delay) d.st = 'fall';
      } else if (d.st === 'fall') {
        d.vy += G * s; d.y += d.vy * s;
        const surf = at(d.x) - W / 2 - d.r;
        if (d.y >= surf) {
          d.y = surf; v[aj] += d.vy * T.imp * (1 - aw); v[aj + 1] += d.vy * T.imp * aw;
          if (d.vy > 260 && !d.hop) { d.vy = -d.vy * 0.22; d.hop = true; } else { d.st = 'ride'; d.vx = 0; d.vy = 0; }
        }
      } else if (d.st === 'ride') {
        if (pouch && d.slot !== undefined) d.vx += (1600 * (pouch.xp + d.slot * (2 * R + 1.5) - d.x) - 80 * d.vx) * s;
        else { const sl = (at(d.x + 1) - at(d.x - 1)) / 2; d.vx += ((G * sl) / (1 + sl * sl) * 0.9 - 7 * d.vx) * s; }
        d.x = Math.max(X1 + d.r + 2, Math.min(X2 - d.r - 2, d.x + d.vx * s));
        d.y = at(d.x) - W / 2 - d.r;
      } else {
        d.vy += G * s; d.x += d.vx * s; d.y += d.vy * s; d.r = R + 4 * clamp01((t - tFly) / 420);   // coming towards the viewer
      }
    }
    riding.length = 0;   // in order of x (an insertion sort: as stable as the sort it replaces, with no new arrays)
    for (const d of dots) if (d.st === 'ride') { let i = riding.length; riding.push(d); while (i > 0 && riding[i - 1].x > d.x) { riding[i] = riding[i - 1]; i--; } riding[i] = d; }
    if (pouch && !let_go) for (let i = 0; i < riding.length; i++) riding[i].slot = i - (riding.length - 1) / 2;
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < riding.length; i++) {
      const room = riding[i].r + riding[i - 1].r + 1.5, gap = riding[i].x - riding[i - 1].x;
      if (gap < room) { riding[i].x += (room - gap) / 2; riding[i - 1].x -= (room - gap) / 2; }
    }
    // let go: the dots fly, high over the card, fanning out
    if (let_go && !tFly && t >= tRel + 15) {
      tFly = t;
      const mid = (X1 + X2) / 2, half = L / 2;
      for (const d of dots) {
        if (d.st === 'fly') continue;
        const k = Math.max(-1, Math.min(1, (d.x - mid) / half)), deep = clamp01((at(d.x) - yb) / T.D);
        d.vy = -Math.sqrt(2 * G * rise * (0.8 + Math.random() * 0.45)) * (0.82 + 0.18 * deep);
        d.vx = k * (240 + Math.random() * 260) + (Math.random() - 0.5) * 180;
        d.st = 'fly';
      }
    }
    // settles, and is the field's bottom edge again
    if (let_go && !settleAt) {
      let my = 0, mv = 0;
      for (let i = 0; i < N; i++) { my = Math.max(my, Math.abs(y[i])); mv = Math.max(mv, Math.abs(v[i])); }
      if ((t - tRel > T.minSettle && my < 0.4 && mv < 30) || t - tRel > T.maxSettle) settleAt = t;
    }
    if (settleAt && !over && t - settleAt >= 150) {
      over = t;
      field.style.borderBottomColor = kept.edge; field.style.boxShadow = kept.glow;
      released();
    }
  };

  // the drawn line: the left corner's arc, the band's nodes, the right corner's arc (the arcs never move)
  const nL = arcL.length, M = nL + N + arcR.length;
  const PX = new Float64Array(M), PY = new Float64Array(M), PW = new Float64Array(M), nw = new Float64Array(N);
  arcL.forEach((p, i) => { PX[i] = p.x; PY[i] = p.y; });
  arcR.forEach((p, i) => { PX[nL + N + i] = p.x; PY[nL + N + i] = p.y; });
  for (let i = 0; i < N; i++) PX[nL + i] = X1 + i * h;
  let shownA = '', shownB = '', opA = '', opB = '';   // what the band last showed: unchanged, it is not written again
  const draw = () => {
    for (let i = 0; i < N; i++) {
      const dy = (y[i < N - 1 ? i + 1 : N - 1] - y[i > 0 ? i - 1 : 0]) / 2;
      nw[i] = W * (h / Math.hypot(h, dy)) ** T.thin;
    }
    for (let i = 0; i < nL; i++) PW[i] = bw + (nw[0] - bw) * smooth(i / nL);
    for (let i = 0; i < N; i++) { PY[nL + i] = yb + y[i]; PW[nL + i] = nw[i]; }
    for (let i = 0, nR = M - nL - N; i < nR; i++) PW[nL + N + i] = bw + (nw[N - 1] - bw) * smooth(1 - (i + 1) / nR);
    const red = ease(t / 150), fade = over ? 1 - clamp01((t - over - 90) / 120) : 1;   // after the field's edge is back
    const a = ((1 - red) * fade).toFixed(3), b = (red * fade).toFixed(3);   // the band in the field's colour, turning red
    if (a !== opA) bandA.setAttribute('opacity', (opA = a));
    if (b !== opB) bandB.setAttribute('opacity', (opB = b));
    const d = ribbon(PX, PY, PW);
    if (a !== '0.000' && d !== shownA) bandA.setAttribute('d', (shownA = d));   // the edge-coloured copy is unseen once red
    if (b !== '0.000' && d !== shownB) bandB.setAttribute('d', (shownB = d));
    for (const o of dots) {
      const tf = o.y - o.r > H + 4 ? 'scale(0)' : `translate(${f2(o.x - RM)}px,${f2(o.y - RM)}px) scale(${f2(o.r / RM)})`;
      if (tf !== o.tf) o.e.style.transform = o.tf = tf;
    }
  };

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(34, now - last); last = now;
    for (let done = 0; done < dt; done += STEP) step(Math.min(STEP, dt - done));
    draw();
    const gone = tFly > 0 && dots.every((d) => d.y - d.r > H + 4);
    if ((over && t - over > 230 && gone) || t > 4000) {
      el.remove();
      if (!over) { field.style.borderBottomColor = kept.edge; field.style.boxShadow = kept.glow; released(); }
      return;
    }
    requestAnimationFrame(frame);
  };
  draw();
  requestAnimationFrame(frame);
  return free;
}

// ------------------------------------------------------------------ accepted: the card, the line, the ring
type Snap = { t: number; k: Kind; card: HTMLElement; rect: DOMRect; btn: number; row: Row | null };
let snap: Snap | null = null;

/** Keeps a copy of the card as the form is sent, for the accepted sign-in to play on (forms.tsx). `btn` is the button
    that stays and says "Signed in"; `row` where the dots start. */
export function snapCard(card: Element | null, k: Kind, btn: Element | null, row: Row | null) {
  if (!card) return;
  snap = { t: Date.now(), k, card: card.cloneNode(true) as HTMLElement, rect: card.getBoundingClientRect(), btn: btn ? [...card.querySelectorAll('button')].indexOf(btn as HTMLButtonElement) : -1, row };
}
export function forgetSnap() { snap = null; }
/** The copy kept by the last send, when it is recent (left in place until the page leaves). */
export function takeSnap(): Snap | null { return snap && Date.now() - snap.t < 15_000 ? snap : null; }

/** Plays the accepted sign-in over the sign-in page and calls `leave` (to load the dashboard) once the ring has
    closed; the dots keep running round it until the page goes. `fallback` is where the card stands when no copy was
    kept. Returns a stop, for an effect's clean-up. */
export function playSignedIn(s: Snap | null, k: Kind, leave: () => void, fallback?: DOMRect): () => void {
  const html = document.documentElement;
  html.classList.add('si-swap');   // the live card hides; its copy plays in the layer
  const { el, svg } = layer('si-stage');
  const rect = s?.rect ?? fallback ?? new DOMRect(innerWidth / 2 - 210, innerHeight / 2 - 250, 420, 500);
  const card = s?.card ?? Object.assign(document.createElement('div'), { className: 'auth-card' });
  card.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  card.querySelectorAll('[name]').forEach((e) => e.removeAttribute('name'));
  card.querySelectorAll('label[for]').forEach((e) => e.removeAttribute('for'));
  card.setAttribute('inert', '');
  card.classList.add('si-clone');
  Object.assign(card.style, { position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: '0' });
  el.prepend(card);
  // everything in the card fades but the button, which says it is done
  const btn = s && s.btn >= 0 ? card.querySelectorAll('button')[s.btn] ?? null : null;
  const fades: Element[] = [];
  if (btn) {
    btn.replaceChildren('Signed in');
    btn.removeAttribute('disabled');
    for (let e: Element = btn; e !== card && e.parentElement; e = e.parentElement) for (const sib of e.parentElement.children) if (sib !== e) fades.push(sib);
  } else fades.push(...card.children);
  const quick = reducedMotion();
  for (const f of fades) (f as HTMLElement).animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: quick ? 200 : 180, easing: 'ease-out', fill: 'forwards' });
  // the ring: in the middle of the card, above the button, as long as the line it is made of
  const b = btn?.getBoundingClientRect() ?? null;
  const row = s?.row ?? null;
  const R = Math.max(42, Math.min(62, (row ? row.x2 - row.x1 : 300) / (2 * Math.PI)));
  const L = 2 * Math.PI * R;
  const cx = rect.left + rect.width / 2;
  const floor = b ? b.top - 16 : rect.bottom - 24;
  const cy = Math.max(rect.top + R + 28, Math.min((rect.top + floor) / 2, floor - R - 12));
  const ring = make(svg, 'path', 'si-line');
  let stopped = false, timer = 0;
  const go = () => {
    if (stopped) return;
    writeNote({ t: Date.now(), k, r: box(rect), ...(b ? { b: box(b) } : {}), ...(btn?.classList.contains('btn--secondary') ? { bs: 'secondary' as const } : {}),
      c: [Math.round(cx), Math.round(cy), Math.round(R)] });
    snap = null;
    leave();
    timer = window.setTimeout(() => window.location.reload(), 12_000);   // a page that never came: ask again
  };
  if (quick || typeof requestAnimationFrame !== 'function') {
    ring.setAttribute('d', `M${cx} ${cy + R} a${R} ${R} 0 1 1 0.01 0`);
    ring.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'both' });
    timer = window.setTimeout(go, 260);
    return () => { stopped = true; clearTimeout(timer); el.remove(); html.classList.remove('si-swap'); };
  }
  // the line's lowest point starts under the dots and ends at the ring's foot; theta is how far it is bent (0 straight,
  // 2π a closed ring); s is the distance along it from that lowest point
  const P0 = { x: row ? (row.x1 + row.x2) / 2 : cx, y: row ? row.y : cy + R };
  const P1 = { x: cx, y: cy + R };
  const RD = 4, IN = RD + 2.5;
  const at = (P: Pt, theta: number, s: number, off: number): Pt => {
    if (theta < 1e-3) return { x: P.x + s, y: P.y - off };
    const rho = L / theta, phi = s / rho;
    return { x: P.x + Math.sin(phi) * (rho - off), y: P.y - rho + Math.cos(phi) * (rho - off) };
  };
  const src = row?.pts.length ? row.pts : Array.from({ length: 6 }, (_, i) => ({ x: P0.x + (i - 2.5) * 22, y: P0.y - 30 }));
  const pick = src.length > 14 ? Array.from({ length: 14 }, (_, i) => src[Math.round((i * (src.length - 1)) / 13)]) : src;
  const gap = RD * 2 + 3;
  const dots = pick.map((p, i) => {
    const c = make(svg, 'circle', 'si-dot');
    c.setAttribute('r', String(RD));
    return { c, p, s0: Math.max(-L / 2 + 10, Math.min(L / 2 - 10, p.x - P0.x)), s1: (i - (pick.length - 1) / 2) * gap };
  });
  const t0 = performance.now();
  let left = false, raf = 0;
  const frame = (now: number) => {
    if (stopped) return;
    const t = now - t0;
    // 0-260: the dots drop onto the line, which draws out from its middle; 260-500: it lifts and bends into a U, the
    // dots sliding to its foot; 500-700: it closes into the ring; then the dots run round inside it
    const grow = ease(clamp01((t - 40) / 200));
    const lift = ease(clamp01((t - 260) / 240));
    const close = ease(clamp01((t - 500) / 200));
    const theta = lift * Math.PI * 1.1 + close * Math.PI * 0.9;
    const P = { x: P0.x + (P1.x - P0.x) * lift, y: P0.y + (P1.y - P0.y) * lift };
    let path = '';
    for (let i = 0; i <= 64; i++) { const q = at(P, theta, ((i / 64) - 0.5) * L * grow, 0); path += (i ? 'L' : 'M') + f1(q.x) + ' ' + f1(q.y); }
    ring.setAttribute('d', path);
    const spin = t > 700 ? ((t - 700) / 680) * L : 0;
    for (const o of dots) {
      let q: Pt;
      if (t < 260) {
        const k = clamp01((t - 60) / 200) ** 2;
        const land = at(P0, 0, o.s0, IN);
        q = { x: o.p.x + (land.x - o.p.x) * k, y: o.p.y + (land.y - o.p.y) * k };
      } else {
        const s = o.s0 + (o.s1 - o.s0) * lift + spin;
        q = at(P, theta, ((s + L / 2) % L + L) % L - L / 2, IN);
      }
      o.c.setAttribute('cx', f1(q.x)); o.c.setAttribute('cy', f1(q.y));
      o.c.style.opacity = String(clamp01(t / 90));
    }
    if (!left && t >= 720) { left = true; go(); }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); clearTimeout(timer); el.remove(); html.classList.remove('si-swap'); };
}

// ------------------------------------------------------------------ confirmed: the tick
/** A confirmed change in the admin (a deletion, a new company name, a passkey added, a password changed): a small white
    card in the middle of the screen where a lime ring draws round, six dots spin inside it and gather into a tick, as
    at sign-in, with the page's message under it; then the card glides into the page's own green message and is gone.
    It never blocks the page (no pointer events), and the page's message stays what screen readers hear. */
export function playDone(message: string) {
  document.querySelector('.ok-stage')?.remove();
  const el = document.createElement('div');
  el.className = 'ok-stage';
  el.setAttribute('aria-hidden', 'true');
  const card = document.createElement('div');
  card.className = 'ok-card';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 76 76');
  const ring = make(svg, 'circle', 'ok-ring');
  for (const [k, v] of [['cx', '38'], ['cy', '38'], ['r', '30'], ['transform', 'rotate(90 38 38)']]) ring.setAttribute(k, v);
  const tick = make(svg, 'path', 'ok-tick');
  tick.setAttribute('d', 'M25.5 39.5L34 48L51 30');
  // the drawing: the svg (ring and tick) with six round dots over it, in the svg's own units (76px across)
  const art = document.createElement('span');
  art.className = 'ok-art';
  const dots = Array.from({ length: 6 }, () => art.appendChild(Object.assign(document.createElement('i'), { className: 'ok-dot' })));
  art.prepend(svg);
  const words = document.createElement('p');
  // codes such as MS-SW-ACT-001 or IQ-2026-0012 stay on one line
  for (const part of message.split(/(\S*-\S*)/)) {
    if (!part) continue;
    if (part.includes('-') && !/\s/.test(part)) words.append(Object.assign(document.createElement('span'), { textContent: part }));
    else words.append(part);
  }
  card.append(art, words);
  el.append(card);
  document.body.append(el);
  const C = 2 * Math.PI * 30, A = Math.hypot(8.5, 8.5), TL = A + Math.hypot(17, 18);
  const along = (s: number): Pt => (s <= A ? { x: 25.5 + (8.5 * s) / A, y: 39.5 + (8.5 * s) / A } : { x: 34 + (17 * (s - A)) / (TL - A), y: 48 - (18 * (s - A)) / (TL - A) });
  ring.style.strokeDasharray = `${C}`;
  tick.style.strokeDasharray = `${TL}`;
  const leave = (glide: boolean) => {
    const flash = document.querySelector<HTMLElement>('.admin__main .flash:not(.flash--error)');
    const f = flash?.getBoundingClientRect(), c = card.getBoundingClientRect();
    let anim: Animation | undefined;
    if (glide && flash && f && f.height > 0 && f.bottom > 0 && f.top < innerHeight) {
      const dx = f.left + f.width / 2 - (c.left + c.width / 2), dy = f.top + f.height / 2 - (c.top + c.height / 2);
      const k = Math.max(0.2, Math.min(1, f.height / c.height));
      anim = card.animate?.([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(${k})` }], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      flash.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.015)' }, { transform: 'scale(1)' }], { duration: 360, delay: 260, easing: 'ease-out' });
    } else anim = card.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    if (anim) anim.finished.then(() => el.remove(), () => el.remove()); else el.remove();
  };
  if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
    ring.style.strokeDashoffset = '0';
    tick.style.strokeDashoffset = '0';
    for (const d of dots) d.remove();
    card.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'both' });
    window.setTimeout(() => leave(false), 1500);
    return;
  }
  card.animate?.([{ opacity: 0, transform: 'translateY(8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  // 60-480 the ring draws round from its foot; 200 on the dots come in and spin; 560-760 they gather onto the tick's
  // line; 700-960 the tick draws through them, each dot gone as the line reaches it. All handed to the browser as
  // animations, so no script runs while it plays: the ring and tick by their stroke, the dots by transform alone (their
  // path worked out here every 1/60 s, which the browser plays off the page's main thread, smooth even as the page
  // under it is busy).
  ring.animate?.([{ strokeDashoffset: C }, { strokeDashoffset: 0 }], { duration: 420, delay: 60, easing: 'cubic-bezier(.33, 1, .68, 1)', fill: 'both' });
  tick.animate?.([{ strokeDashoffset: TL }, { strokeDashoffset: 0 }], { duration: 260, delay: 700, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'both' });
  const RD = 3.2, END = 1000, frames = Math.ceil(END / (1000 / 60));
  dots.forEach((d, i) => {
    const keys: Keyframe[] = [];
    for (let f = 0; f <= frames; f++) {
      const t = (f / frames) * END;
      const drawn = ease((t - 700) / 260) * TL;
      const spin = ((t - 200) / 650) * Math.PI * 2, gather = ease((t - 560) / 200);
      const a = spin + (i * Math.PI) / 3, s = (TL * (i + 0.5)) / 6, p = along(s);
      const o = { x: 38 + 15 * Math.cos(a), y: 38 + 15 * Math.sin(a) };
      const r = RD * smooth((t - 200 - i * 35) / 160) * clamp01((s - drawn) / 3);
      const x = o.x + (p.x - o.x) * gather, y = o.y + (p.y - o.y) * gather;
      keys.push({ transform: `translate(${f2(x - RD)}px, ${f2(y - RD)}px) scale(${f2(r / RD)})` });
    }
    d.animate?.(keys, { duration: END, easing: 'linear', fill: 'both' });
  });
  window.setTimeout(() => leave(true), 1650);
}
