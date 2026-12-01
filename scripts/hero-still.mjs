// Renders the still images that stand in for the 3D hero watch until WebGL is ready.
//   npm run dev   (in another terminal)
//   node scripts/hero-still.mjs --url http://localhost:5173/
// Writes public/assets/hero-watch-wide.webp and public/assets/hero-watch-tall.webp.
// Re-run it whenever the watch model or the hero pose (src/three/heroStill.ts) changes.
import { chromium } from 'playwright';
import fs from 'node:fs';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : null))
    .filter(Boolean),
);
const base = (args.url ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const TAN = Math.tan((15 * Math.PI) / 180);

// keep in sync with keyPoses() in src/three/heroStill.ts (hero pose H)
const camTall = 24; // any value: the portrait hero keeps the same angles at every aspect ratio
const poses = {
  wide: { px: -2.55, py: 0.05, z: 13.4, rx: -0.3, ry: 0.5, rz: 0.05 },
  tall: { px: 0, py: 0.4 * TAN * camTall, z: camTall, rx: -0.3, ry: 0.42, rz: 0.04 },
};

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 1500 }, deviceScaleFactor: 1 });
for (const [name, p] of Object.entries(poses)) {
  const q = new URLSearchParams({ lab: '', still: '', env: '0.1', ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });
  await page.goto(`${base}?${q}`);
  await page.waitForFunction(() => window.__still, null, { timeout: 60000 });
  const url = await page.evaluate(() => window.__still);
  const file = `public/assets/hero-watch-${name}.webp`;
  fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}
await browser.close();
