import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const resDir = join(root, 'android', 'app', 'src', 'main', 'res');
const srcIcon = join(root, 'public', 'icons', 'icon-512.png');

const BG_COLOR = '#0b0c0f';

const LAUNCHER_SIZES = [
  { dir: 'mipmap-mdpi', icon: 48, fg: 108 },
  { dir: 'mipmap-hdpi', icon: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', icon: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', icon: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', icon: 192, fg: 432 },
];

const SPLASH_TARGETS = [
  { dir: 'drawable', w: 480, h: 320 },
  { dir: 'drawable-port-mdpi', w: 320, h: 480 },
  { dir: 'drawable-port-hdpi', w: 480, h: 800 },
  { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { dir: 'drawable-land-mdpi', w: 480, h: 320 },
  { dir: 'drawable-land-hdpi', w: 800, h: 480 },
  { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

async function generateLauncherIcons() {
  for (const { dir, icon, fg } of LAUNCHER_SIZES) {
    const out = join(resDir, dir);
    mkdirSync(out, { recursive: true });

    // Standard square icon (rounded corners slightly softened)
    const roundedMask = Buffer.from(
      `<svg width="${icon}" height="${icon}"><rect x="0" y="0" width="${icon}" height="${icon}" rx="${Math.round(icon * 0.2)}" fill="#fff"/></svg>`
    );
    await sharp(srcIcon)
      .resize(icon, icon, { fit: 'cover' })
      .composite([{ input: roundedMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toFile(join(out, 'ic_launcher.png'));

    // Round icon
    const circleMask = Buffer.from(
      `<svg width="${icon}" height="${icon}"><circle cx="${icon / 2}" cy="${icon / 2}" r="${icon / 2}" fill="#fff"/></svg>`
    );
    await sharp(srcIcon)
      .resize(icon, icon, { fit: 'cover' })
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toFile(join(out, 'ic_launcher_round.png'));

    // Adaptive foreground icon (placed inside safe 64% center zone)
    const innerSize = Math.round(fg * 0.64);
    const pad = Math.round((fg - innerSize) / 2);
    const innerBuf = await sharp(srcIcon)
      .resize(innerSize, innerSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer();

    await sharp({
      create: {
        width: fg,
        height: fg,
        channels: 4,
        background: { r: 11, g: 12, b: 15, alpha: 0 },
      },
    })
      .composite([{ input: innerBuf, top: pad, left: pad }])
      .png({ compressionLevel: 9 })
      .toFile(join(out, 'ic_launcher_foreground.png'));
  }
  console.log('✓ Generated Android mipmap launcher icons (square, round, adaptive foreground)');
}

async function generateSplashScreens() {
  for (const { dir, w, h } of SPLASH_TARGETS) {
    const out = join(resDir, dir);
    mkdirSync(out, { recursive: true });

    const emblemSize = Math.round(Math.min(w, h) * 0.34);
    const emblemBuf = await sharp(srcIcon)
      .resize(emblemSize, emblemSize, { fit: 'contain' })
      .toBuffer();

    const bgSvg = Buffer.from(`
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#e2bd6b" stop-opacity="0.16"/>
            <stop offset="55%" stop-color="#171a21" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="${BG_COLOR}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="${BG_COLOR}"/>
        <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * 0.45}" fill="url(#glow)"/>
      </svg>
    `);

    await sharp(bgSvg)
      .composite([
        {
          input: emblemBuf,
          left: Math.round((w - emblemSize) / 2),
          top: Math.round((h - emblemSize) / 2),
        },
      ])
      .png({ compressionLevel: 9 })
      .toFile(join(out, 'splash.png'));
  }
  console.log('✓ Generated Android dark obsidian + gold splash screens (port & land densities)');
}

async function main() {
  await generateLauncherIcons();
  await generateSplashScreens();
}

main().catch((err) => {
  console.error('Android asset generation failed:', err);
  process.exit(1);
});
