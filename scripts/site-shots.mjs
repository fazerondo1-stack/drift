/**
 * Builds the marketing screenshots used on the landing page.
 * Takes the raw transparent app captures and composes them onto a
 * desktop scene so the figure reads as "this is your screen".
 */
import sharp from 'sharp';
import { mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const assets = path.join(root, 'site', 'assets');
const temp = path.join(process.env.TEMP || '', 'opencode');

const sources = {
  'shot-home.png': 'drift-home.png',
  'shot-perf.png': 'drift-perf.png',
  'shot-onboard.png': 'drift-onboard.png',
  'shot-files.png': 'drift-files.png',
  'shot-focus.png': 'drift-focus.png'
};

const W = 1600;
const H = 880;
const ISLAND_Y = 54;

const backdrop = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#101728"/>
      <stop offset="0.55" stop-color="#0a0c14"/>
      <stop offset="1" stop-color="#07080c"/>
    </linearGradient>
    <radialGradient id="orbA" cx="0.2" cy="0.15" r="0.55">
      <stop offset="0" stop-color="#3f5bff" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#3f5bff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbB" cx="0.85" cy="0.1" r="0.5">
      <stop offset="0" stop-color="#2ec5e6" stop-opacity="0.2"/>
      <stop offset="1" stop-color="#2ec5e6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.45" r="0.75">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </radialGradient>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.045"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.012"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#20232f" stop-opacity="0.92"/>
      <stop offset="1" stop-color="#14161f" stop-opacity="0.94"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <rect width="${W}" height="${H}" fill="url(#orbA)"/>
  <rect width="${W}" height="${H}" fill="url(#orbB)"/>

  <g opacity="0.55">
    <rect x="90" y="330" width="420" height="300" rx="14" fill="url(#win)" stroke="#ffffff" stroke-opacity="0.07"/>
    <rect x="140" y="384" width="160" height="9" rx="4" fill="#ffffff" fill-opacity="0.1"/>
    <rect x="140" y="408" width="260" height="7" rx="3" fill="#ffffff" fill-opacity="0.055"/>
    <rect x="140" y="426" width="220" height="7" rx="3" fill="#ffffff" fill-opacity="0.04"/>
    <rect x="140" y="462" width="318" height="120" rx="8" fill="#ffffff" fill-opacity="0.03"/>
  </g>

  <g opacity="0.32">
    <rect x="1150" y="420" width="330" height="250" rx="14" fill="url(#win)" stroke="#ffffff" stroke-opacity="0.06"/>
    <rect x="1186" y="466" width="120" height="8" rx="4" fill="#ffffff" fill-opacity="0.09"/>
    <rect x="1186" y="490" width="240" height="6" rx="3" fill="#ffffff" fill-opacity="0.045"/>
    <rect x="1186" y="520" width="258" height="104" rx="8" fill="#ffffff" fill-opacity="0.026"/>
  </g>

  <rect width="${W}" height="${H}" fill="url(#vignette)"/>

  <g>
    <rect x="${W / 2 - 268}" y="${H - 74}" width="536" height="48" rx="13" fill="url(#bar)" stroke="#ffffff" stroke-opacity="0.1"/>
    <rect x="${W / 2 - 238}" y="${H - 61}" width="23" height="23" rx="6" fill="#ffffff" fill-opacity="0.13"/>
    <rect x="${W / 2 - 198}" y="${H - 61}" width="23" height="23" rx="6" fill="#ffffff" fill-opacity="0.09"/>
    <rect x="${W / 2 - 158}" y="${H - 61}" width="23" height="23" rx="6" fill="#a6adff" fill-opacity="0.55"/>
    <rect x="${W / 2 - 118}" y="${H - 61}" width="23" height="23" rx="6" fill="#ffffff" fill-opacity="0.11"/>
    <rect x="${W / 2 + 30}" y="${H - 68}" width="1" height="37" fill="#ffffff" fill-opacity="0.11"/>
    <rect x="${W / 2 + 56}" y="${H - 61}" width="70" height="9" rx="4" fill="#ffffff" fill-opacity="0.3"/>
    <rect x="${W / 2 + 56}" y="${H - 47}" width="44" height="7" rx="3" fill="#ffffff" fill-opacity="0.13"/>
    <rect x="${W / 2 + 186}" y="${H - 57}" width="19" height="12" rx="3" fill="#ffffff" fill-opacity="0.16"/>
  </g>
</svg>`;

const backdropPng = await sharp(Buffer.from(backdrop)).png().toBuffer();

await mkdir(assets, { recursive: true });

const CROP = { left: 8, top: 0, width: 764, height: 320 };

for (const [out, src] of Object.entries(sources)) {
  const file = path.join(temp, src);
  if (!existsSync(file)) {
    console.log(`skip ${out} (missing ${file})`);
    continue;
  }

  const island = await sharp(file).extract(CROP).resize({ width: CROP.width * 2, kernel: 'lanczos3' }).png().toBuffer();

  const meta = await sharp(island).metadata();

  await sharp(backdropPng)
    .composite([{ input: island, left: Math.round((W - meta.width) / 2), top: ISLAND_Y }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(assets, out));

  const s = await stat(path.join(assets, out));
  console.log(`${out}  ${meta.width}x${meta.height}  ${Math.round(s.size / 1024)} KB`);
}

/* installer is uploaded to R2 separately — Pages rejects files over 25 MiB */
const installer = path.join(root, 'release', 'Drift-Setup-1.0.0.exe');
if (!existsSync(installer)) {
  console.log('installer missing — run npm run dist first');
}
