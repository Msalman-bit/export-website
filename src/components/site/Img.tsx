import { pic } from '@/lib/media';
import { blurStyle } from '@/lib/media-blur';

/* One picture, from a "gen:" concept, an uploaded /media file or a path. Lazy by default; the hero's
   picture passes eager. data-source says where it came from (the checker and the report read it).
   A lazy concept picture lies over its blurred stand-in (media-blur.ts), seen only if it is scrolled to before it
   arrives; eager pictures load first anyway and carry none. A server component only (media-blur.ts).
   defer: for a picture the browser would fetch at once though nobody sees it (in a closed menu panel, which is
   invisible but on screen): it starts as its stand-in over a 1-pixel see-through GIF, the real addresses in data-src and
   data-srcset, which system.js puts in place when the pointer or focus first enters the header. */
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export function Img({
  url, alt, sizes = '(max-width: 639px) 100vw, 50vw', prefer = 960, eager = false, defer = false, className, style, decorative = false,
}: {
  url: string | null | undefined; alt: string; sizes?: string; prefer?: number; eager?: boolean; defer?: boolean;
  className?: string; style?: React.CSSProperties; decorative?: boolean;
}) {
  const p = pic(url, prefer);
  if (!p) return null;
  const blur = eager ? undefined : blurStyle(url);
  return (
    <img
      className={className}
      src={defer ? NOTHING : p.src}
      srcSet={defer ? undefined : p.srcSet}
      data-src={defer ? p.src : undefined}
      data-srcset={defer ? p.srcSet : undefined}
      sizes={p.srcSet ? sizes : undefined}
      width={p.width}
      height={p.height}
      alt={decorative ? '' : alt}
      loading={eager || defer ? 'eager' : 'lazy'}
      decoding={eager ? 'sync' : 'async'}
      fetchPriority={eager ? 'high' : undefined}
      data-source={p.generated ? 'stand-in' : 'client'}
      data-subject={alt.slice(0, 80)}
      style={blur ? { ...blur, ...style } : style}
    />
  );
}
