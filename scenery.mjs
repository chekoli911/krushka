// Low-resolution painted layers. Scenery is rebuilt on resize / level change only.
const skies = [
  ['#15194d', '#593da0', '#ce6097', '#ff9966', '#ffdf91', '#a95184', '#613d7d', '#352659', '#191737'],
  ['#27489b', '#558cca', '#9edcf1', '#ffdda5', '#fff6cc', '#7897c0', '#44629a', '#283d74', '#14284c'],
  ['#241451', '#9052b9', '#ec6684', '#ffa552', '#ffe8a2', '#a44a74', '#693363', '#41224e', '#211634'],
  ['#131036', '#572465', '#de4369', '#ff763c', '#ffc162', '#a04065', '#5e245b', '#3a1e51', '#211531'],
  ['#0d1239', '#203485', '#575ac3', '#a77cd5', '#ffc4c9', '#5956a0', '#353375', '#252154', '#141335'],
  ['#050c22', '#0a2254', '#104e80', '#14a5b1', '#91eff1', '#24679a', '#263e78', '#172953', '#10152e'],
  ['#34225d', '#824491', '#dc70a8', '#fca998', '#ffdfb2', '#b26696', '#704677', '#4e2a68', '#261b44'],
  ['#0e1231', '#292353', '#56508f', '#8e79b9', '#c1bbff', '#5e528e', '#38356e', '#28244d', '#151630'],
];

export function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function layer(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  return canvas;
}

function disc(c, color, x, y, r) {
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.round(Math.sqrt(r * r - dy * dy));
    rect(c, color, x - dx, y + dy, 2 * dx + 1, 1);
  }
}

function tree(c, x, y, h, color, light, rand) {
  rect(c, color, x - 1, y - h, 2, h);
  for (let i = 1; i < h * 0.89; i++) {
    const r = Math.floor((i * 0.21 + 1) * (0.65 + ((i % Math.ceil(h / 6)) / (h / 6)) * 0.47) + rand() * 1.5);
    rect(c, color, x - r, y - h + i, r * 2 + 1, 1);
    if (rand() < 0.45) rect(c, light, x - r, y - h + i, Math.ceil(r * 0.31), 1);
  }
}

function castle(c, x, y, size, p, rand) {
  const ink = p[7],
    wall = p[6],
    rim = p[5],
    light = '#ffda75';
  const block = (color, a, b, w, h) =>
    rect(c, color, x + a * size, y + b * size, Math.ceil(w * size), Math.ceil(h * size));
  function tower(a, base, w, h, roof, flag) {
    const top = base - h;
    block(ink, a, top, w, h);
    block(wall, a, top, w * 0.42, h);
    block(rim, a, top, 1, h);
    for (let j = 0; j < roof; j++) {
      const r = Math.floor((w / 2 + 2) * (j / roof) ** 1.45);
      block(ink, a + w / 2 - r, top - roof + j, 2 * r + 1, 1);
      block(wall, a + w / 2 - r, top - roof + j, r * 0.75, 1);
      if (j > roof * 0.45) block(rim, a + w / 2 - r, top - roof + j, 1, 1);
    }
    block(ink, a - 2, top, w + 4, 3);
    block(rim, a - 2, top, w + 4, 1);
    for (let row = top + 6; row < base - 4; row += 9) {
      for (let i = a + 2; i < a + w - 1; i += 4) {
        block(rand() > 0.42 ? light : p[8], i, row, 1, 3);
      }
    }
    if (flag) {
      const pole = a + w / 2;
      block(ink, pole, top - roof - 11, 1, 13);
      for (let j = 0; j < 14; j++)
        block(j < 7 ? '#eb405e' : '#be304d', pole - j, top - roof - 10 + Math.sin(j * 0.45), 1, 5 - j * 0.26);
      block(light, pole, top - roof - 12, 1, 2);
    }
  }
  tower(2, 1, 11, 42, 19, true);
  tower(-14, 0, 17, 56, 26, true);
  tower(-25, 2, 9, 35, 17, false);
  block(ink, -28, -18, 55, 22);
  block(wall, -28, -18, 55, 2);
  for (let i = -28; i < 26; i += 5) block(ink, i, -21, 3, 4);
  tower(12, 3, 12, 31, 22, false);
  tower(-36, 6, 12, 24, 17, true);
  tower(-10, 4, 13, 29, 18, false);
  tower(26, 6, 8, 19, 13, false);
  for (let i = -39; i < 40; i += 3) {
    const h = 3 + rand() * 5;
    block(ink, i, -h, 3, h + 11);
    if (rand() > 0.4) block(light, i, -h + 2, 1, 1);
  }
}

export class Scenery {
  constructor(w, h, g, level, wide) {
    this.g = g;
    this.level = level;
    this.w = w;
    this.h = h;
    const p = skies[level],
      rand = random(137);
    this.p = p;
    const scale = Math.min(w / 300, g / 382);
    this.sky = layer(w, h, (c) => {
      const grad = c.createLinearGradient(0, 0, 0, g * 0.87);
      [0, 0.33, 0.62, 0.83, 1].forEach((v, i) => grad.addColorStop(v, p[i]));
      rect(c, grad, 0, 0, w, h);
      for (let i = 0; i < (w * g) / 780; i++) {
        rect(c, rand() > 0.5 ? '#fff6dfad' : '#e7e3ff66', rand() * w, rand() * g * 0.58, 1, 1);
      }
      const sx = w * (wide ? 0.4 : 0.51),
        sy = g * 0.687,
        r = Math.max(12, Math.round(41 * scale));
      const halo = c.createRadialGradient(sx, sy, r * 0.8, sx, sy, r * 2.5);
      const moon = [4, 5, 7].includes(level);
      halo.addColorStop(0, moon ? '#bdfaff88' : '#ffef8877');
      halo.addColorStop(1, '#ffddaa00');
      rect(c, halo, 0, 0, w, g);
      disc(c, moon ? '#e1faff' : '#fff5ad', sx, sy, r);
      if (!moon) {
        for (let i = 0; i < 5; i++)
          rect(c, '#ff9c66', sx - r, sy + (0.19 + 0.16 * i) * r, r * 2, 1 + i * 0.45);
      } else {
        for (let i = 0; i < 8; i++)
          disc(c, '#bde5f5', sx + (rand() - 0.5) * r, sy + (rand() - 0.5) * r, Math.ceil(rand() * r * 0.18));
      }
    });
    this.clouds = layer(w, g, (c) => {
      for (let i = 0; i < 30; i++) {
        const x = rand() * w,
          y = g * (0.34 + 0.42 * rand());
        const span = (0.15 + rand() * 0.3) * w;
        for (let j = 0; j < 8; j++) {
          const start = x + rand() * span,
            b = y + Math.round(rand() * 10 * scale);
          const width = span * (0.08 + rand() * 0.42);
          for (const dx of [0, -w]) {
            rect(c, '#ffb0af33', start + dx, b, width, Math.ceil(rand() * 4 * scale));
            rect(c, '#ffe8b465', start + dx, b, width * 0.82, 1);
          }
        }
      }
    });
    this.ridges = [0, 1, 2].map((n) =>
      layer(w, g, (c) => {
        const base = g * (0.79 + 0.095 * n),
          col = p[n + 5];
        let noise = 0;
        for (let x = 0; x < w; x++) {
          const a = (x / w) * Math.PI * 2;
          noise = noise * 0.89 + (rand() - 0.5) * 4;
          const y =
            base +
            g * (0.048 * Math.sin(3 * a + n) + 0.027 * Math.cos(7 * a - n) + 0.013 * Math.sin(17 * a)) +
            noise;
          rect(c, col, x, y, 1, g);
          if (n === 0 || n === 1) rect(c, '#ffdcad30', x, y, 1, rand() * 4 + 1);
          if (n > 0 && rand() < 0.23) tree(c, x, y + 7, (9 + rand() * 19) * scale, col, col, rand);
        }
      }),
    );
    this.keep = layer(w, g, (c) => {
      const x = w * (wide ? 0.535 : 0.8),
        y = g * 0.748;
      const sz = scale * 1.12;
      castle(c, x, y, sz, p, rand);
      for (let i = -54; i < 60; i++) {
        const top = y + Math.max(0, Math.abs(i) - 29) * sz * 1.6 + rand() * 5;
        rect(c, p[7], x + i * sz, top, Math.ceil(sz), g);
        rect(c, p[6], x + i * sz, top, Math.ceil(sz), rand() * 29);
        if (i % 3 === 0) tree(c, x + i * sz, top + 3, (7 + rand() * 14) * sz, p[7], p[6], rand);
      }
    });
    this.forest = layer(w, g, (c) => {
      for (let i = 0; i < w; i += 3) {
        const t = i / w;
        const size = 0.05 + 0.31 * Math.pow(Math.abs(t - 0.5) * 2, 3);
        tree(c, i, g + 6, g * size * (0.22 + rand() * 0.9), p[8], p[7], rand);
      }
    });
    this.tile = layer(240, h - g, (c) => {
      rect(c, '#130f27', 0, 0, 240, h - g);
      for (let y = 6; y < h - g; y += 13) {
        for (let x = (y % 2) * -12; x < 240; x += 24) {
          rect(c, rand() > 0.54 ? '#433059' : '#302548', x, y, 23, 12);
          rect(c, '#674273', x + 1, y, 20, 1);
          for (let j = 0; j < 6; j++) rect(c, '#251936', x + rand() * 19, y + rand() * 10, rand() * 4, 2);
        }
      }
      const fade = c.createLinearGradient(0, 8, 0, Math.min(h - g, 92));
      fade.addColorStop(0, '#15112a22');
      fade.addColorStop(1, '#130f27fa');
      rect(c, fade, 0, 8, 240, h - g);
      for (let x = 0; x < 240; x += 2) {
        const length = rand() ** 3 * 13;
        rect(c, '#192238', x, 0, 2, 9 + length);
        rect(c, '#146254', x, 0, 2, 6 + length);
        rect(c, '#53b956', x, 0, 2, 3 + rand() * 4);
        rect(c, rand() > 0.5 ? '#e0ea69' : '#a6e35e', x, 0, 2, 1 + rand() * 2);
      }
    });
  }

  draw(c, time, distance) {
    const { w, g } = this;
    const tile = (img, offset, y = 0) => {
      const dx = -Math.floor(offset % img.width);
      for (let x = dx; x < w; x += img.width) c.drawImage(img, x, y);
    };
    c.drawImage(this.sky, 0, 0);
    for (let i = 0; i < 19; i++) {
      const x = (i * 137 + 37) % w,
        y = (i * 73 + 12) % Math.floor(g * 0.51);
      c.globalAlpha = 0.6 + 0.4 * Math.sin(time * 2.5 + i);
      rect(c, '#fffbd1', x - 1, y, 3, 1);
      rect(c, '#fffbd1', x, y - 2, 1, 5);
    }
    c.globalAlpha = 1;
    tile(this.clouds, time * 2 + distance * 0.03);
    if (this.level < 4 || this.level === 6) {
      for (let i = 0; i < 4; i++) {
        const x = (w * 0.47 + i * 10 + time * 9) % w,
          y = g * 0.55 + Math.sin(time + i) * 4 + i * 2;
        const dy = Math.round(Math.sin(time * 7 + i) * 1.5);
        rect(c, this.p[6], x, y, 3, 1);
        rect(c, this.p[6], x - 2, y + dy, 2, 1);
        rect(c, this.p[6], x + 3, y + dy, 2, 1);
      }
    } else if (this.level === 7) {
      for (let i = 0; i < 85; i++) {
        const x = (i * 97 + w - ((time * 65) % w)) % w;
        const y = (i * 53 + time * 315) % g;
        rect(c, '#d4e4ff85', x, y, 1, 4);
        rect(c, '#d4e4ff65', x - 1, y + 4, 1, 4);
      }
    } else {
      const phase = time % 4;
      if (phase < 1) {
        c.globalAlpha = Math.sin(phase * Math.PI);
        for (let i = 0; i < 18; i++)
          rect(c, '#f4ffffaa', w * 0.7 - phase * 95 + i * 2, g * 0.19 + phase * 48 - i, 2, 1);
        c.globalAlpha = 1;
      }
    }
    tile(this.ridges[0], distance * 0.075);
    tile(this.ridges[1], distance * 0.14);
    tile(this.keep, distance * 0.16);
    tile(this.ridges[2], distance * 0.23);
    tile(this.forest, distance * 0.48);
    tile(this.tile, distance, g);
    for (let i = 0; i < 23; i++) {
      const x = (i * 177 + Math.sin(i + time) * 6 + w * 4 - ((time * 6 + distance * 0.68) % w)) % w;
      const y = g - ((i * 31 + time * 10) % (g * 0.29));
      c.globalAlpha = 0.55 + 0.44 * Math.sin(i + time * 3);
      rect(c, '#ffdb60', x, y, 2, 2);
    }
    c.globalAlpha = 1;
  }
}
