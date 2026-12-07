// Generates the PWA icons (PNG) without any image libraries: a warm dark
// background, a golden centre and two soft sage "sound" rings.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [29, 25, 22];
const GOLD = [230, 196, 126];
const SAGE = [159, 191, 152];

function png(size) {
  const c = size / 2;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const smooth = (edge, x, w) => Math.min(1, Math.max(0, (edge - x) / w + 0.5));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c) / size; // 0 … ~0.7
      const aa = 1 / size;
      let col = [...BG];
      const mix = (rgb, a) => (col = col.map((v, i) => v + (rgb[i] - v) * a));
      for (const r of [0.30, 0.40]) mix(SAGE, (r === 0.30 ? 0.9 : 0.45) * smooth(0.018, Math.abs(d - r), aa));
      mix(GOLD, smooth(0.13, d, aa));
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = col[0]; raw[o + 1] = col[1]; raw[o + 2] = col[2]; raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(`public/icons/${name}`, png(size));
}
writeFileSync('public/icons/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="22" fill="#1d1916"/>
<circle cx="50" cy="50" r="40" fill="none" stroke="#9fbf98" stroke-opacity=".45" stroke-width="3.6"/>
<circle cx="50" cy="50" r="30" fill="none" stroke="#9fbf98" stroke-opacity=".9" stroke-width="3.6"/>
<circle cx="50" cy="50" r="13" fill="#e6c47e"/>
</svg>
`);
console.log('icons written');
