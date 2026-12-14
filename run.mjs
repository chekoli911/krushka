import { CONFIG, Course, LEVELS, Player } from './model.mjs';

export const STEP = 1000 / 60;
export const LEVEL_GOALS = LEVELS.map((_, index) => 500 + index * 100);
const DISTANCE_PER_POINT = 10;
const FALL_TICKS = 36;
const SHATTER_TICKS = 42;
const BURN_TICKS = 90;
export const DOUBLE_JUMP_MS = 20_000;

/** Live HUD tip under the playfield. Jump hold/release coaching only on level 1. */
export function controlHint(run) {
  if (!run) return '';
  if (run.damage?.type === 'pit') return run.damage.fall < 1 ? 'Падение! −1 жизнь' : 'Удар! −1 жизнь';
  if (run.showcase) return 'Коснись экрана для выхода';
  if (run.damage) return 'В огне! −1 жизнь';
  const teach = run.currentLevel === 0;
  if (run.player?.jumpCharging || run.player?.doubleJumpCharging) {
    return teach ? 'Отпусти для прыжка' : '';
  }
  return teach ? 'Нажми или удерживай для прыжка' : '';
}

// One simulation clock drives the sprite, heart mask and delayed game-over.
class Damage {
  constructor(obstacle) {
    this.type = obstacle.type;
    this.center = obstacle.x + obstacle.width / 2;
    this.ticks = 0;
    this.duration = this.type === 'pit' ? FALL_TICKS + SHATTER_TICKS : BURN_TICKS;
  }
  get progress() {
    return this.ticks / this.duration;
  }
  get fall() {
    return Math.min(1, this.ticks / FALL_TICKS);
  }
  get shatter() {
    return Math.max(0, (this.ticks - FALL_TICKS) / SHATTER_TICKS);
  }
}

export class Clock {
  advance(elapsed, tick) {
    // Cap catch-up after a stalled WebView; never simulate a whole hidden tab.
    this.rest = (this.rest || 0) + Math.min(100, Math.max(0, elapsed));
    while (this.rest >= STEP - 1e-7) {
      this.rest -= STEP;
      tick();
    }
  }
}

export class Run extends Course {
  constructor(demo = false, showcase = false) {
    super();
    this.demo = demo || showcase;
    this.showcase = showcase;
    this.lives = 3;
    this.cooldown = 0;
    this.level(0);
  }
  level(index) {
    this.currentLevel = index;
    this.goal = LEVEL_GOALS[index];
    this.previousScore = LEVEL_GOALS.slice(0, index).reduce((sum, goal) => sum + goal, 0);
    this.player = new Player();
    this.distance = 0;
    this.obstacles = [];
    this.lastObstacleX = -1000;
    this.done = false;
    this.damage = null;
    this.land = 0;
  }
  get score() {
    return Math.min(this.goal, Math.floor(this.distance / DISTANCE_PER_POINT));
  }
  get totalScore() {
    return this.previousScore + this.score;
  }
  get progress() {
    return Math.min(1, this.distance / (this.goal * DISTANCE_PER_POINT));
  }
  get charge() {
    return this.player.jumpChargePower || this.player.doubleJumpChargePower;
  }
  get canControl() {
    return !this.done && this.lives > 0 && this.damage?.type !== 'pit';
  }
  doubleJumpRemaining(now) {
    return Math.max(0, this.cooldown - now);
  }
  heartSpent(index) {
    if (index < this.lives) return 0;
    if (index === this.lives && this.damage) return this.damage.progress;
    return 1;
  }
  press(now) {
    if (!this.canControl) return;
    if (this.player.onGround) this.player.startJumpCharge();
    else if (this.doubleJumpRemaining(now) === 0) this.player.startDoubleJumpCharge();
  }
  cancel() {
    const p = this.player;
    p.jumpCharging = p.doubleJumpCharging = false;
    p.jumpChargePower = p.doubleJumpChargePower = 0;
  }
  release(now) {
    if (!this.canControl) return;
    const p = this.player;
    if (p.jumpCharging) {
      p.releaseJump();
      return 'jump';
    }
    if (p.doubleJumpCharging && p.releaseDoubleJump()) {
      this.cooldown = now + DOUBLE_JUMP_MS;
      return 'double';
    }
  }
  step() {
    if (this.done) return;
    // Only a fall stops the course and needs a fresh player on recovery.
    if (this.damage?.type === 'pit') {
      const damage = this.damage;
      damage.ticks++;
      if (damage.ticks === FALL_TICKS) return 'shatter';
      if (damage.ticks < damage.duration) return;
      this.damage = null;
      this.done = this.lives === 0 || this.score >= this.goal;
      if (this.lives > 0) {
        this.player = new Player();
        this.land = 1;
      }
      return;
    }
    const level = LEVELS[this.currentLevel];
    const p = this.player,
      wasAir = !p.onGround;
    const speed = level.speed * (this.showcase ? 0.9 : 1);
    if (this.showcase && p.onGround) {
      const ahead = this.obstacles.find((o) => o.x > p.x + p.width);
      if (ahead && ahead.x - p.x - p.width < speed * 13) {
        p.startJumpCharge();
        p.jumpChargePower = 0.65;
        p.releaseJump();
      }
    }
    p.update();
    this.distance += speed;
    this.land = Math.max(0, this.land - 0.1);
    if (wasAir && p.onGround) this.land = 1;
    if (Math.random() < level.spawnRate * 2.5) this.spawnObstacle();
    for (const obstacle of this.obstacles) obstacle.update(speed);
    this.obstacles = this.obstacles.filter((o) => !o.isOffScreen());
    if (!this.obstacles.length) this.lastObstacleX = -1000;
    const hit =
      !this.damage &&
      !this.showcase &&
      this.obstacles.find(
        (o) =>
          p.x < o.x + o.width &&
          p.x + p.width > o.x &&
          (o.type === 'pit' ? p.y >= CONFIG.GROUND_Y : p.y > o.y && p.y - p.height < o.y + o.height),
      );
    if (hit) {
      this.obstacles.splice(this.obstacles.indexOf(hit), 1);
      this.damage = new Damage(hit);
      this.lives--;
      if (!this.canControl) this.cancel();
      return 'hit';
    }
    // Fire overlays the normal run. Keep the current jump and wait for the
    // heart to drain before allowing another hit, a level change or game over.
    if (this.damage && ++this.damage.ticks >= this.damage.duration) this.damage = null;
    this.done = !this.damage && (this.lives === 0 || this.score >= this.goal);
    return this.land === 1 ? 'land' : null;
  }
}
