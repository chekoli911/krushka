import { CONFIG } from './model.mjs';
import { Scenery, rect } from './scenery.mjs';
import { knight, fire } from './sprites.mjs?v=58';

function pit(c, x, width, floor, height, depth, time) {
  rect(c, '#100a21', x, floor, width, height - floor);
  for (let i = 0; i < width; i += 3) {
    const y = floor + depth + Math.sin(time * 5 + i) * 2;
    rect(c, '#782044', x + i, y, 3, 12);
    rect(c, '#ff5129', x + i, y, 3, 5);
    rect(c, '#ffca42', x + i, y, 3, 2);
  }
}

export class View {
  constructor(canvas, safe, actions, hud) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d', { alpha: false });
    this.safe = safe;
    this.actions = actions;
    this.hud = hud;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.time = 0;
    this.particles = [];
    this.dirty = true;
    const resize = new ResizeObserver(() => {
      this.dirty = true;
    });
    for (const el of [canvas, safe, actions, hud].filter(Boolean)) resize.observe(el);
  }
  resize(run) {
    const canvas = this.canvas,
      safe = this.safe.getBoundingClientRect();
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height || !safe.height) return;
    this.dirty = false;
    this.index = run?.currentLevel ?? -1;
    const wide = safe.width > safe.height;
    const density = Math.max(width / 840, height / 790, Math.min(width / 320, height / 340));
    const w = (canvas.width = Math.round(width / density));
    const h = (canvas.height = Math.round(height / density));
    this.c.imageSmoothingEnabled = false;
    // Keep the knight clear of the live HUD chrome (header + bottom meters).
    const hudHeader = this.hud?.querySelector?.('header');
    const control = this.hud?.querySelector?.('#control');
    const topChrome = hudHeader && !this.hud.hidden ? hudHeader.getBoundingClientRect().bottom - safe.top + 10 : 78;
    const bottomChrome =
      control && !this.hud.hidden
        ? Math.max(40, safe.bottom - control.getBoundingClientRect().top + 8)
        : Math.max(48, safe.height * 0.12);
    const floor = run
      ? safe.bottom - bottomChrome
      : wide
        ? safe.bottom - safe.height * 0.19
        : Math.min(safe.top + safe.height * 0.683, this.actions.getBoundingClientRect().top - 24);
    const g = Math.max(80, Math.min(h - 12, Math.round(floor / density)));
    this.scene = new Scenery(w, h, g, run?.currentLevel || 0, wide);
    this.wide = wide;
    // Keep the same 400 gameplay units ahead of the character after rotation.
    this.unit = Math.min(w / 400, h / 370);
    this.origin = w - 400 * this.unit;
    this.space = Math.max(45, g - (safe.top + Math.max(56, topChrome)) / density - 55 * this.unit);
    this.particles.length = 0;
  }
  burst(event) {
    if (!this.hero || this.motion.matches || !event) return;
    const color = { shatter: '#ffcf71', land: '#ffd392', jump: '#fff7c3', double: '#5ff9ff' }[event];
    if (!color) return;
    for (let i = 0; i < (event === 'shatter' ? 20 : 10); i++) {
      this.particles.push({
        x: this.hero.x,
        y: this.hero.y - 3,
        dx: (Math.random() - 0.65) * 115,
        dy: -Math.random() * 74,
        ttl: Math.random() * 0.24 + 0.18,
        color,
      });
    }
  }
  draw(run, dt) {
    if (this.dirty || this.index !== (run?.currentLevel ?? -1)) this.resize(run);
    if (!this.scene) return;
    const { c, unit: u, scene, origin } = this;
    const { g, w, h } = scene;
    this.time += dt;
    const time = this.motion.matches ? 0 : this.time;
    const scroll = run ? run.distance * u : 0;
    c.save();
    const damage = run?.damage;
    const falling = damage?.type === 'pit';
    const burning = damage?.type === 'fire';
    const shake = falling ? damage.fall === 1 && damage.shatter < 0.18 : burning && damage.progress < 0.1;
    if (shake && !this.motion.matches) c.translate(Math.round(Math.sin(time * 92) * 2), 0);
    scene.draw(c, time, scroll);
    if (!run) {
      const size = Math.min(w / 94, g / (this.wide ? 117 : 105));
      const x = w * (this.wide ? 0.27 : 0.33);
      rect(c, '#1127379c', x - size * 13, g, size * 25, 3);
      knight(c, x, g, size, time);
      this.flowers(w, g, time);
    } else {
      const depth = Math.min(66 * u, (h - g) * 0.65);
      for (const obstacle of run.obstacles) {
        const x = origin + obstacle.x * u,
          width = obstacle.width * u;
        if (obstacle.type === 'fire') fire(c, x, g, width, time);
        else pit(c, x, width, g, h, depth, time);
      }
      const p = run.player;
      let x = origin + (p.x + p.width / 2) * u;
      // Preserve 1:1 near collisions. Compress only high arcs above the hazards.
      const altitude = (CONFIG.GROUND_Y - p.y) * u;
      const knee = Math.min(65 * u, this.space * 0.42),
        range = this.space - knee;
      const lift = altitude <= knee ? altitude : knee + range * (1 - Math.exp(-(altitude - knee) / range));
      let y = g - lift;
      if (falling) {
        const center = origin + damage.center * u;
        const width = CONFIG.PIT_WIDTH * u;
        pit(c, center - width / 2, width, g, h, depth, time);
        // Cross the lip first, then accelerate down to the bottom of the pit.
        x += (center - x) * (1 - (1 - damage.fall) ** 5);
        y += depth * damage.fall ** 2;
      }
      this.hero = { x, y };
      if (!falling && run.lives && !run.obstacles.some((o) => o.type === 'pit' && o.x < p.x + p.width && o.x + o.width > p.x))
        rect(c, '#13142fa6', x - 17 * u, g, 34 * u, 2);
      if (run.lives || damage) knight(c, x, y, 1.4 * u, time, {
        running: !falling && p.onGround,
        air: falling || !p.onGround,
        velocityY: p.velocityY,
        groundGap: lift,
        charge: run.charge,
        landing: falling ? 0 : run.land,
        tilt: falling && !this.motion.matches ? damage.fall * 0.72 : 0,
        shatter: falling ? damage.shatter : 0,
        burn: burning ? damage.progress : null,
      });
      for (const f of this.particles) {
        f.x += dt * f.dx;
        f.y += f.dy * dt;
        f.dy += 200 * dt;
        f.ttl -= dt;
        rect(c, f.color, f.x, f.y, 2, 2);
      }
      this.particles = this.particles.filter((f) => f.ttl > 0);
    }
    c.restore();
  }
  flowers(w, g, time) {
    for (let i = 0; i < 36; i++) {
      const x = (i * 157 + 5) % w;
      if (x > w * 0.18 && x < w * 0.45) continue;
      const y = g - 3 - (i % 6);
      rect(this.c, '#54ac54', x, y, 1, g - y);
      rect(this.c, '#aede62', x + 1, y + 2, 2, 1);
      if (i % 3) continue;
      const dx = x + Math.round(Math.sin(time * 3 + i));
      rect(this.c, i % 2 ? '#ff9cac' : '#ffdd5b', dx - 1, y - 2, 3, 3);
      rect(this.c, '#fffbc8', dx, y - 1, 1, 1);
    }
  }
}
