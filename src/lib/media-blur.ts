import type { CSSProperties } from 'react';
import placeholders from './media.placeholders.json';

/* A generated picture's stand-in: the picture in a few pixels (scripts/build-placeholders.mjs), stretched to its shape
   and blurred inside an SVG (the way Next.js and Medium draw theirs), laid as a CSS background under a lazy picture.
   It shows only while the picture is on its way, which a normal scroll never sees (the kit fetches pictures a screen
   and a half ahead) but a fast one may, for a moment, instead of an empty frame. A data URL: no request. Server only,
   so the stand-ins are never part of the browser's code; a client component gets its pictures' styles as props.
   Uploaded pictures have none (they show the frame's own ground). */

const PH = placeholders as Record<string, { w: number; h: number; b64: string }>;
const made = new Map<string, CSSProperties | null>();

export function blurStyle(url: string | null | undefined): CSSProperties | undefined {
  if (!url?.startsWith('gen:')) return undefined;
  const id = url.slice(4);
  let style = made.get(id);
  if (style === undefined) {
    const t = PH[id];
    if (t) {
      // the alpha step keeps the blurred edges solid instead of fading into the page
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${t.w} ${t.h}' preserveAspectRatio='none'><filter id='b' color-interpolation-filters='sRGB'><feGaussianBlur stdDeviation='.8'/><feComponentTransfer><feFuncA type='discrete' tableValues='1 1'/></feComponentTransfer></filter><image width='${t.w}' height='${t.h}' preserveAspectRatio='none' filter='url(#b)' href='data:image/webp;base64,${t.b64}'/></svg>`;
      const url = `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')}")`;
      style = { backgroundImage: url, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' };
    } else style = null;
    made.set(id, style);
  }
  return style ?? undefined;
}
