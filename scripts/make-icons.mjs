import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

function buildIconSvg({ size, maskable = false }) {
  const padding = maskable ? 64 : 18;
  const rx = maskable ? 0 : 108;
  const scale = maskable ? 0.72 : 0.88;
  const center = 256;

  return `
<svg width="${size}" height="${size}" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="bgGlow" cx="50%" cy="38%" r="65%">
      <stop offset="0%" stop-color="#222633" />
      <stop offset="100%" stop-color="#0b0c0f" />
    </radialGradient>
    <linearGradient id="goldMain" x1="120" y1="70" x2="400" y2="450" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fae8b4" />
      <stop offset="48%" stop-color="#e2bd6b" />
      <stop offset="100%" stop-color="#a17b2c" />
    </linearGradient>
    <linearGradient id="goldBorder" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#f5dc99" stop-opacity="0.7" />
      <stop offset="100%" stop-color="#8b6822" stop-opacity="0.25" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bgGlow)" />
  ${
    maskable
      ? ''
      : `<rect x="${padding}" y="${padding}" width="${512 - padding * 2}" height="${512 - padding * 2}" rx="92" fill="none" stroke="url(#goldBorder)" stroke-width="6" />`
  }
  <g transform="translate(${center}, ${center}) scale(${scale}) translate(${-center}, ${-center})">
    <circle cx="256" cy="256" r="180" fill="none" stroke="#e2bd6b" stroke-opacity="0.16" stroke-width="4" />
    <!-- Crown -->
    <path d="M214 82l18 32 24-44 24 44 18-32 10 52H204l10-52z" fill="url(#goldMain)" />
    <!-- Base -->
    <path d="M164 388h184c7 0 12 6 12 13v18c0 7-5 12-12 12H164c-7 0-12-5-12-12v-18c0-7 5-13 12-13z" fill="url(#goldMain)" />
    <!-- Knight body -->
    <path d="M182 370h148l-14-84c8-29 6-63-12-91-16-26-41-41-71-44l-20-21c-4-4-10-1-10 4v24c-27 7-49 24-66 50-11 16-19 34-22 51-1 6 3 12 9 12l39 4c5 1 10-3 12-8l8-20c2-6 9-8 14-5 7 4 7 13 1 17l-34 29c-24 20-32 40-28 82z" fill="url(#goldMain)" />
    <circle cx="214" cy="204" r="10" fill="#111318" />
    <path d="M266 182c20 18 32 43 34 72" stroke="#111318" stroke-opacity="0.34" stroke-width="9" stroke-linecap="round" />
  </g>
</svg>
`;
}

async function main() {
  const targets = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-512-maskable.png', size: 512, maskable: true },
  ];

  for (const target of targets) {
    const svgBuffer = Buffer.from(buildIconSvg(target));
    const dest = join(outDir, target.file);
    await sharp(svgBuffer).png({ compressionLevel: 9 }).toFile(dest);
    console.log(`Generated ${dest}`);
  }
}

main().catch((err) => {
  console.error('Icon generation failed:', err);
  process.exit(1);
});
