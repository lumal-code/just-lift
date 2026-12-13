import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
await mkdir('public/icons', { recursive: true });
// Original notebook mark; all strokes sit inside the maskable icon's safe area.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="0" fill="#edc452"/><rect x="148" y="118" width="216" height="276" rx="22" fill="#24241f"/><path d="M189 193h134M189 246h134M189 299h91" stroke="#edc452" stroke-width="17" stroke-linecap="round"/><path d="M137 174h23m-23 55h23m-23 55h23m-23 55h23" stroke="#24241f" stroke-width="14" stroke-linecap="round"/></svg>`;
for (const [name, size] of [
  ['icon-192', 192],
  ['icon-512', 512],
  ['maskable-512', 512],
  ['apple-touch-icon', 180],
]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/icons/${name}.png`);
}
