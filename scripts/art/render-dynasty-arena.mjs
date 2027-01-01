// Renders scripts/art/dynasty-arena.html to a PNG. Only needed when the arena model changes.
// Usage: node scripts/art/render-dynasty-arena.mjs <three.module.js> <barlow-condensed-800.woff2> <out.png> [noboard]
// Needs three@0.170 and Playwright, neither of which the site itself uses. Then run finish-dynasty-arena.py for the light glow and the two .webp files.
import http from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [three, font, out, variant] = process.argv.slice(2);
const files = { '/': [new URL('./dynasty-arena.html', import.meta.url), 'text/html'], '/three.module.js': [three, 'text/javascript'], '/font.woff2': [font, 'font/woff2'] };
const server = http.createServer((q, a) => { const f = files[q.url.split('?')[0]]; if (!f) return a.writeHead(404).end(); a.writeHead(200, { 'content-type': f[1] }).end(readFileSync(f[0])); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message)); page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/?${variant || ''}`);
await page.waitForFunction(() => window.done, null, { timeout: 90000 });
const url = await page.evaluate(() => document.getElementById('c').toDataURL('image/png'));
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
console.log('seats filled', await page.evaluate(() => window.done));
await browser.close(); server.close();
