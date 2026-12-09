import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFile(resolve(root, p), 'utf8');
const out = (p) => resolve(root, p);

await mkdir(out('build'), { recursive: true });
await mkdir(out('site/assets'), { recursive: true });

const mark = await read('assets/logo.svg');

// --- transparent mark -------------------------------------------------------
const markPng = await sharp(Buffer.from(mark)).resize(1024, 1024).png().toBuffer();
await writeFile(out('assets/logo.png'), markPng);
await sharp(Buffer.from(mark)).resize(512, 512).png().toFile(out('site/assets/logo.png'));

// --- app icon: mark on a black squircle ------------------------------------
const plate = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#17181d"/>
      <stop offset="1" stop-color="#000000"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="232" fill="url(#g)"/>
  <rect x="1.5" y="1.5" width="1021" height="1021" rx="230.5" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="3"/>
</svg>`;

const inner = await sharp(Buffer.from(mark)).resize(690, 690).png().toBuffer();
const icon = await sharp(Buffer.from(plate))
  .composite([{ input: inner, left: 167, top: 167 }])
  .png()
  .toBuffer();

await writeFile(out('build/icon.png'), icon);
await writeFile(out('assets/icon.png'), icon);

const sizes = [16, 24, 32, 48, 64, 128, 256];
const buffers = await Promise.all(
  sizes.map((s) => sharp(icon).resize(s, s).png().toBuffer()),
);
const { default: pngToIco } = await import('png-to-ico');
await writeFile(out('build/icon.ico'), await pngToIco(buffers));

// --- tray -------------------------------------------------------------------
await sharp(icon).resize(32, 32).png().toFile(out('assets/tray.png'));
await sharp(icon).resize(64, 64).png().toFile(out('assets/tray@2x.png'));

// --- site copy --------------------------------------------------------------
await copyFile(out('assets/logo.svg'), out('site/assets/logo.svg'));
await sharp(icon).resize(512, 512).png().toFile(out('site/assets/icon.png'));
await sharp(icon).resize(180, 180).png().toFile(out('site/assets/apple-touch-icon.png'));

console.log('logo: rendered 1024 + ico (' + sizes.join('/') + ') + tray + site assets');
