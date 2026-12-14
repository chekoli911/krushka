#!/usr/bin/env node
/** Build og-cover + favicons from the in-game knight pixel art (no secrets). */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'assets');
mkdirSync(outDir, { recursive: true });

const colors = {
  '.': null,
  '#': [0x13, 0x0f, 0x2c, 255],
  x: [0x29, 0x26, 0x46, 255],
  b: [0x44, 0x47, 0x77, 255],
  a: [0x69, 0x7b, 0xb0, 255],
  s: [0x9b, 0xbc, 0xe1, 255],
  w: [0xe5, 0xf7, 0xff, 255],
  W: [0xff, 0xfc, 0xed, 255],
  g: [0xff, 0xb2, 0x28, 255],
  G: [0xff, 0xf1, 0x6d, 255],
  r: [0xb0, 0x16, 0x45, 255],
  R: [0xfa, 0x33, 0x42, 255],
  t: [0xff, 0x79, 0x52, 255],
  c: [0x2e, 0xeb, 0xff, 255],
  C: [0xd3, 0xff, 0xff, 255],
  d: [0x67, 0x19, 0x42, 255],
};

const helm = [
  '......##########....',
  '....##aassswwwww##..',
  '...#baswwwwWWWWwws#.',
  '..#baswwwsssssswwWs#',
  '..#baswssaaaaasssww#',
  '.#xbaassaaaaaaassws#',
  '.#xbbbaaaaassssssss#',
  '.#xxbbaaswwwwwwwwww#',
  '.#bb################',
  '.#b#xx###########x#.',
  '.#b#xxx##ccC###ccC#.',
  '.#b#xxx##ccC###ccC#.',
  '.#xb#xxx###########.',
  '..#bb##bbbasssswww#.',
  '..#xbba##abbs#s#sw#.',
  '...#xxbaa#bas#s#ss#.',
  '....##xxbb#assssw#..',
  '......###########...',
];
const body = [
  '...#############...',
  '..#drrRRtttttRRr#..',
  '..#rrRRRRRRRrrrd#..',
  '..##ddrrrrdddgGg#..',
  '.#sa##dddd##gGWGg#.',
  '.#baab####as#gGg##.',
  '..#xbaasswwww###b#.',
  '...#xbbbaasssa#xs#.',
  '...#xxbbbaaba#####.',
  '...#ggggggGGgg#....',
  '...#bxxx#ggG#b#....',
  '...############....',
];
const hand = [
  '..####..',
  '.#swww#.',
  '#aswwss#',
  '#basabb#',
  '.######.',
  '.#xass#.',
  '.#gbaag#',
  '.#xswws#',
  '.#bbass#',
  '..#####.',
];
const boot = ['.#####..', '.#bba#..', '.#xaa##.', '#xasssw#', '#bbaaaa#', '########'];
const plume = [
  '.....#########.....',
  '...##tttttRRRR##...',
  '..#tRRRRRRRRrrrR#..',
  '.#RRRrrrdddrRRrR#..',
  '.#Rrd#######rRRr#..',
  '#Rr##.......#rrr#..',
  '#r#.........#dd#...',
  '##..........####...',
];

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeCanvas(w, h, fill) {
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = fill[0];
    rgba[i * 4 + 1] = fill[1];
    rgba[i * 4 + 2] = fill[2];
    rgba[i * 4 + 3] = fill[3];
  }
  return { w, h, rgba };
}

function setPixel(img, x, y, rgba) {
  if (!rgba || x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.rgba[i] = rgba[0];
  img.rgba[i + 1] = rgba[1];
  img.rgba[i + 2] = rgba[2];
  img.rgba[i + 3] = rgba[3];
}

function fillRect(img, x, y, w, h, rgba) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setPixel(img, x + i, y + j, rgba);
}

function blitSprite(img, rows, ox, oy, scale) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = colors[row[i]];
      if (!c) continue;
      fillRect(img, ox + i * scale, oy + j * scale, scale, scale, c);
    }
  });
}

function nearestScale(src, tw, th) {
  const dst = makeCanvas(tw, th, [0, 0, 0, 0]);
  for (let y = 0; y < th; y++) {
    const sy = Math.floor((y * src.h) / th);
    for (let x = 0; x < tw; x++) {
      const sx = Math.floor((x * src.w) / tw);
      const si = (sy * src.w + sx) * 4;
      const di = (y * tw + x) * 4;
      dst.rgba[di] = src.rgba[si];
      dst.rgba[di + 1] = src.rgba[si + 1];
      dst.rgba[di + 2] = src.rgba[si + 2];
      dst.rgba[di + 3] = src.rgba[si + 3];
    }
  }
  return dst;
}

function drawKnight(scale = 1) {
  const img = makeCanvas(44 * scale, 44 * scale, [0, 0, 0, 0]);
  const s = scale;
  // scarf tails
  for (let i = 0; i < 21; i++) {
    const top = (-16 + Math.round((i / 20) * 4)) * s;
    const len = Math.round((1 - i / 20) * 5 + 3) * s;
    fillRect(img, (22 - 5 - i) * s, (44 + top / s) * s, s, len, colors['#']);
    fillRect(img, (22 - 5 - i) * s, (44 + top / s) * s + s, s, Math.max(s, len - 2 * s), colors.r);
  }
  blitSprite(img, boot, (22 - 8) * s, (44 - 6) * s, s);
  blitSprite(img, boot, (22 + 1) * s, (44 - 6) * s, s);
  blitSprite(img, hand, (22 + 5) * s, (44 - 15) * s, s);
  blitSprite(img, body, (22 - 10) * s, (44 - 17) * s, s);
  blitSprite(img, hand, (22 - 10) * s, (44 - 15) * s, s);
  blitSprite(img, plume, (22 - 15) * s, (44 - 39) * s, s);
  blitSprite(img, ['.####.', '#gGGg#', '#gGGg#'], (22 - 4) * s, (44 - 34) * s, s);
  blitSprite(img, helm, (22 - 10) * s, (44 - 33) * s, s);
  return img;
}

function drawOg() {
  const W = 1200,
    H = 630;
  const img = makeCanvas(W, H, [0x14, 0x11, 0x2b, 255]);
  // sky gradient bands
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const r = Math.round(0x19 + t * 40);
    const g = Math.round(0x16 + t * 20);
    const b = Math.round(0x33 + t * 30);
    fillRect(img, 0, y, W, 1, [r, g, b, 255]);
  }
  // stars
  for (let i = 0; i < 80; i++) {
    const x = (i * 97 + 13) % W;
    const y = (i * 53 + 7) % Math.floor(H * 0.45);
    fillRect(img, x, y, 2 + (i % 2), 2, [255, 255, 240, 180]);
  }
  // ground strip
  fillRect(img, 0, H - 110, W, 110, [0x1a, 0x14, 0x32, 255]);
  fillRect(img, 0, H - 118, W, 8, [0x3a, 0x8a, 0x4a, 255]);
  fillRect(img, 0, H - 122, W, 4, [0x6a, 0xc4, 0x5a, 255]);
  // title blocks KRUSHKA-ish gold bar
  fillRect(img, 70, 70, 620, 90, [0x20, 0x11, 0x37, 255]);
  fillRect(img, 78, 78, 604, 74, [0xff, 0xd4, 0x54, 255]);
  fillRect(img, 86, 86, 588, 28, [0xff, 0xfb, 0xd2, 255]);
  // subtitle plate
  fillRect(img, 70, 180, 380, 44, [0x28, 0x25, 0x4c, 255]);
  // knight
  const knight = drawKnight(8);
  const kx = 720,
    ky = H - 118 - knight.h + 16;
  for (let y = 0; y < knight.h; y++) {
    for (let x = 0; x < knight.w; x++) {
      const i = (y * knight.w + x) * 4;
      if (knight.rgba[i + 3] === 0) continue;
      setPixel(img, kx + x, ky + y, [
        knight.rgba[i],
        knight.rgba[i + 1],
        knight.rgba[i + 2],
        knight.rgba[i + 3],
      ]);
    }
  }
  // pixel text "KRUSHKA" via simple 5x7 blocks using gold
  const glyphs = {
    K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  };
  let tx = 100;
  const ty = 98;
  for (const ch of 'KRUSHKA') {
    const g = glyphs[ch];
    g.forEach((row, j) => {
      [...row].forEach((bit, i) => {
        if (bit === '#') fillRect(img, tx + i * 10, ty + j * 8, 9, 7, [0x91, 0x30, 0x4a, 255]);
      });
    });
    g.forEach((row, j) => {
      [...row].forEach((bit, i) => {
        if (bit === '#') fillRect(img, tx + i * 10, ty + j * 8 - 2, 9, 7, [0xff, 0xe8, 0x7d, 255]);
      });
    });
    tx += 70;
  }
  // "KNIGHT RIDER"
  tx = 92;
  for (const ch of 'KNIGHT RIDER') {
    if (ch === ' ') {
      tx += 18;
      continue;
    }
    fillRect(img, tx, 192, 12, 18, [0xff, 0xf3, 0xd7, 255]);
    tx += 16;
  }
  return img;
}

function drawIcon(size) {
  const base = drawKnight(1);
  // crop transparent margins roughly around the knight
  const padded = makeCanvas(48, 48, [0x19, 0x16, 0x33, 255]);
  for (let y = 0; y < base.h; y++) {
    for (let x = 0; x < base.w; x++) {
      const i = (y * base.w + x) * 4;
      if (base.rgba[i + 3] === 0) continue;
      setPixel(padded, 2 + x, 2 + y, [
        base.rgba[i],
        base.rgba[i + 1],
        base.rgba[i + 2],
        base.rgba[i + 3],
      ]);
    }
  }
  return nearestScale(padded, size, size);
}

const og = drawOg();
writeFileSync(join(outDir, 'og-cover.png'), encodePng(og.w, og.h, og.rgba));

for (const size of [16, 32, 180]) {
  const icon = drawIcon(size);
  const name = size === 180 ? 'apple-touch-icon.png' : `favicon-${size}.png`;
  writeFileSync(join(outDir, name), encodePng(icon.w, icon.h, icon.rgba));
}

// Minimal ICO: embed 32x32 PNG (vista+ browsers accept PNG-in-ICO)
const png32 = encodePng(32, 32, drawIcon(32).rgba);
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2); // icon
icoHeader.writeUInt16LE(1, 4); // count
const entry = Buffer.alloc(16);
entry[0] = 32;
entry[1] = 32;
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(png32.length, 8);
entry.writeUInt32LE(22, 12);
writeFileSync(join(outDir, 'favicon.ico'), Buffer.concat([icoHeader, entry, png32]));

console.log('Wrote og-cover + favicons to assets/');
