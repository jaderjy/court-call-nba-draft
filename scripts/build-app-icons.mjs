// Regenerates public/icons/*.png from the HoopBrandMark artwork (public/favicon.svg).
// Run after changing the logo: node scripts/build-app-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const root = new URL('../', import.meta.url);
const mark = readFileSync(new URL('public/favicon.svg', root), 'utf8');
const ball = mark.replace(/<\/?svg[^>]*>/g, '').replace(/<rect[^>]*\/>/, '');
const orange = mark.match(/<rect[^>]*fill="([^"]+)"/)[1];

// Full-bleed square: iOS and Android cut their own corners.
// Maskable icons must keep the ball inside the centre 80% circle.
const square = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" fill="none"><rect width="36" height="36" fill="${orange}"/>` +
  `<g transform="translate(18 18) scale(${scale}) translate(-18 -18)">${ball}</g></svg>`;

const out = new URL('public/icons/', root);
mkdirSync(out, { recursive: true });
for (const [name, svg, size] of [
  ['apple-touch-icon.png', square(1.1), 180],
  ['icon-192.png', mark, 192],
  ['icon-512.png', mark, 512],
  ['icon-maskable-512.png', square(1), 512],
]) {
  writeFileSync(new URL(name, out), new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
  console.log(`${name} ${size}x${size}`);
}
