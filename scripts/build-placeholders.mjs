// Tiny stand-ins for the generated pictures: a few pixels of each, shown blurred while the real picture is on its way
// (src/lib/media.ts turns one into a CSS background; src/components/site/Img.tsx puts it under a lazy picture).
// Reads src/lib/media.generated.json (process-media.py), writes src/lib/media.placeholders.json. Run it again after
// process-media.py adds or changes pictures:  node scripts/build-placeholders.mjs
// A picture with see-through parts gets none: its stand-in would show through it.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'src/lib/media.generated.json'), 'utf8'));
const LONG = 12; // pixels on the long side: enough for the colours and the main shapes, a few hundred bytes

const out = {};
let bytes = 0, skipped = [];
for (const [id, e] of Object.entries(index)) {
  const file = path.join(root, 'public/assets/img/gen', `${id}-${e.widths[0]}.webp`);
  if (!fs.existsSync(file)) { skipped.push(`${id} (no file)`); continue; }
  const { isOpaque } = await sharp(file).stats();
  if (!isOpaque) { skipped.push(`${id} (see-through)`); continue; }
  const [w, h] = e.w >= e.h ? [LONG, Math.max(1, Math.round((LONG * e.h) / e.w))] : [Math.max(1, Math.round((LONG * e.w) / e.h)), LONG];
  const buf = await sharp(file).resize(w, h, { fit: 'fill' }).webp({ quality: 50, smartSubsample: true }).toBuffer();
  out[id] = { w, h, b64: buf.toString('base64') };
  bytes += buf.length;
}
fs.writeFileSync(path.join(root, 'src/lib/media.placeholders.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${Object.keys(out).length} stand-ins, ${bytes} bytes in all, ${Math.round(bytes / Math.max(1, Object.keys(out).length))} each`);
if (skipped.length) console.log(`none for: ${skipped.join(', ')}`);
