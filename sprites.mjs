import { rect } from './scenery.mjs';

const alphabet = {
  K: ['1100011', '1100111', '1101110', '1111100', '1111000', '1111100', '1101110', '1100111', '1100011'],
  R: ['1111110', '1111111', '1100011', '1100011', '1111110', '1111100', '1101110', '1100111', '1100011'],
  U: ['1100011', '1100011', '1100011', '1100011', '1100011', '1100011', '1100011', '1111111', '0111110'],
  S: ['0111111', '1111111', '1100000', '1110000', '0111110', '0000111', '0000011', '1111111', '1111110'],
  H: ['1100011', '1100011', '1100011', '1111111', '1111111', '1100011', '1100011', '1100011', '1100011'],
  A: ['0011100', '0111110', '1110111', '1100011', '1100011', '1111111', '1111111', '1100011', '1100011'],
};

export function logo(canvas) {
  const c = canvas.getContext('2d');
  const gold = c.createLinearGradient(0, 4, 0, 48);
  for (const [y, color] of [
    [0, '#fffbd2'],
    [0.38, '#ffe87d'],
    [0.49, '#ffd454'],
    [0.5, '#ffb127'],
    [1, '#ff8120'],
  ])
    gold.addColorStop(y, color);
  const blocks = [];
  [...'KRUSHKA'].forEach((letter, i) =>
    alphabet[letter].forEach((line, y) => {
      [...line].forEach((bit, x) => {
        if (bit === '1')
          blocks.push([
            6 + i * 49 + x * 6,
            y * 5 + 5,
            alphabet[letter][y - 1]?.[x] !== '1',
            line[x - 1] !== '1',
          ]);
      });
    }),
  );
  for (const [color, offset, pad] of [
    ['#160d30', 6, 5],
    ['#201137', 0, 5],
    ['#91304a', 5, 2],
    ['#451736', 0, 2],
    [gold, 0, 0],
  ]) {
    for (const [x, y] of blocks) rect(c, color, x - pad, y + offset - pad, 6 + pad * 2, 5 + pad * 2);
  }
  for (const [x, y, top, left] of blocks) {
    if (top) rect(c, '#fffdda', x, y, 6, 2);
    if (left) rect(c, '#fff9a89c', x, y, 1, 5);
  }
}

const colors = {
  '#': '#130f2c',
  x: '#292646',
  b: '#444777',
  a: '#697bb0',
  s: '#9bbce1',
  w: '#e5f7ff',
  W: '#fffced',
  g: '#ffb228',
  G: '#fff16d',
  r: '#b01645',
  R: '#fa3342',
  t: '#ff7952',
  c: '#2eebff',
  C: '#d3ffff',
  d: '#671942',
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

function pixelSprite(c, rows, x, y, wave = () => 0) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const color = colors[row[i]];
      if (color) rect(c, color, x + i, y + j + wave(i), 1, 1);
    }
  });
}

// Compose at native pixel resolution first, then scale once without seams.
let sprite;
export function knight(
  target,
  x,
  y,
  size,
  time,
  {
    running = false, air = false, charge = 0, landing = 0, tilt = 0, shatter = 0,
    burn = null, velocityY = 0, groundGap = Infinity,
  } = {},
) {
  if (!sprite) {
    sprite = document.createElement('canvas');
    sprite.width = 44;
    sprite.height = 44;
  }
  const c = sprite.getContext('2d');
  c.clearRect(0, 0, 44, 44);
  const stride = running ? Math.sin(time * 19) : 0;
  const bob = air ? 0 : running ? Math.round(Math.abs(stride) * 1.7) : Math.round(Math.sin(time * 3) * 0.65);
  c.save();
  c.translate(27, 44);
  const squash = charge * 0.12 + landing * 0.14;
  // Scarf: different frequencies on the two tails.
  for (let i = 0; i < 21; i++) {
    const t = i / 20,
      top = -16 - bob + Math.round(t * (3 + Math.sin(time * 6 - i * 0.31) * 3));
    const len = Math.round((1 - t) * 5 + 3);
    rect(c, colors['#'], -5 - i, top, 1, len);
    rect(c, colors.r, -5 - i, top + 1, 1, len - 2);
    rect(c, colors.R, -5 - i, top + 1, 1, Math.ceil(len * 0.33));
    if (i > 7 && i < 18) rect(c, colors.d, -5 - i, top + len, 1, 2);
  }
  pixelSprite(c, boot, -8 - Math.round(stride * 4), -6 - (air ? 4 : Math.round(Math.max(0, stride * 3))));
  pixelSprite(c, boot, 1 + Math.round(stride * 4), -6 - (air ? 1 : Math.round(Math.max(0, -stride * 3))));
  pixelSprite(c, hand, 5 + Math.round(stride * 3), -15 - bob);
  pixelSprite(c, body, -10, -17 - bob);
  pixelSprite(c, hand, -10 - Math.round(stride * 4), -15 - bob - (air ? 3 : 0));
  pixelSprite(c, plume, -15, -39 - bob, (i) =>
    Math.round(Math.sin(i * 0.36 + time * 6) * Math.max(0, 13 - i) * 0.13),
  );
  pixelSprite(c, ['.####.', '#gGGg#', '#gGGg#'], -4, -34 - bob);
  pixelSprite(c, helm, -10, -33 - bob);
  if (time % 3.6 < 0.1) rect(c, colors['#'], -1, -23 - bob, 9, 2);
  if (time % 4 > 3.7) {
    rect(c, 'white', 4, -32 - bob, 1, 5);
    rect(c, 'white', 2, -30 - bob, 5, 1);
  }
  c.restore();
  const width = Math.round(44 * size * (1 + squash * 0.35)),
    height = Math.round(44 * size * (1 - squash));
  target.save();
  target.translate(Math.round(x), Math.round(y - height / 2));
  if (burn !== null) {
    const glow = target.createRadialGradient(0, 0, 0, 0, 0, size * 38);
    glow.addColorStop(0, '#fff069de');
    glow.addColorStop(0.52, '#ff580890');
    glow.addColorStop(1, '#ff300000');
    rect(target, glow, -size * 38, -size * 38, size * 76, size * 76);
    fire(target, -size * 24, size * 16, size * 46, time);
    if (air) {
      // Join the underside to the main flame behind the boots. The trail
      // stretches on takeoff and draws back towards the feet on descent.
      const stretch = 0.6 - Math.max(-25, Math.min(25, velocityY)) * 0.012;
      const reach = Math.min(stretch * (1 - 0.3 * burn ** 4), (groundGap / size + 6) / 54);
      target.save();
      target.translate(0, Math.floor(height / 2) - size * 7);
      target.transform(1, 0, 0.25 * reach, -reach, 0, 0);
      fire(target, -size * 22, 0, size * 37, time + 0.35);
      target.restore();
    }
  }
  if (tilt) target.rotate(tilt);
  if (shatter > 0) {
    fragments(target, size, shatter);
  } else {
    target.drawImage(sprite, -Math.round((width * 27) / 44), -Math.floor(height / 2), width, height);
  }
  if (burn !== null) {
    // Foreground tongues lick the boots, scarf and shoulders without covering the eyes.
    const intensity = 1 - 0.4 * burn ** 4;
    for (const [dx, dy, span] of [[-16, 6, 13], [9, 8, 11], [-9, 17, 16], [-1, 19, 13]]) {
      const w = size * span * intensity;
      fire(target, dx * size - w / 2, dy * size, w, time + dx);
    }
    for (let i = 0; i < 12; i++) {
      const rise = (time * 1.8 + i * 0.31) % 1;
      const drift = ((i * 13) % 36) - 18 - rise * 12;
      rect(target, i % 2 ? '#ff9c18' : '#ffea74', drift * size, (-6 - rise * 49) * size, 2, 2);
    }
  }
  target.restore();
}

// Split the current pose, so the flying pieces keep the helmet, scarf and armour colours.
function fragments(c, size, progress) {
  c.globalAlpha *= 1 - progress ** 2;
  const spread = 1 - (1 - progress) ** 3;
  const side = Math.max(1, Math.round(4 * size * (1 - progress * 0.6)));
  for (let row = 0; row < 44; row += 4) {
    for (let col = 0; col < 44; col += 4) {
      // Independent, deterministic velocities avoid both stripes and per-frame jitter.
      const seed = (row * 11 + col + 1) * 12.9898;
      const vx = Math.sin(seed) * 19;
      const vy = Math.cos(seed * 4.371) * 16 - 17;
      const dx = col - 27, dy = row - 22;
      const x = dx + spread * (dx * 1.6 + vx);
      const y = dy + spread * (dy * 0.8 + vy) + progress ** 2 * 68;
      c.drawImage(sprite, col, row, 4, 4, Math.round(x * size), Math.round(y * size), side, side);
    }
  }
}

export function fire(c, x, y, w, time) {
  const flicker = Math.floor(time * 12);
  for (let i = 0; i < 16; i++) {
    const height =
      (1 - Math.abs(i - 8) / 10) *
      (0.73 + 0.23 * Math.sin(i * 6.9 + flicker) + 0.18 * Math.cos(i * 2 + flicker));
    for (const [col, scale] of [
      ['#a51f53', 1.1],
      ['#ff441c', 1],
      ['#ffb016', 0.72],
      ['#fff979', 0.43],
    ]) {
      const h = Math.ceil(w * height * scale);
      rect(c, col, x + (w * i) / 16, y - h, Math.ceil(w / 16), h);
    }
  }
  for (let i = 0; i < 6; i++)
    rect(c, '#ffcc44', x + (w * ((i * 7) % 11)) / 11, y - w * (((time * 1.3 + i * 0.37) % 1) + 0.45), 2, 2);
}
