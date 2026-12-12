import { CONFIG, Course, LEVELS, Player } from './model.mjs';

export const STEP = 1000 / 60;
export const LEVEL_GOALS = LEVELS.map((_, index) => 500 + index * 100);
const DISTANCE_PER_POINT = 10;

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
    this.hit = 0;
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
  press(now) {
    if (this.done) return;
    if (this.player.onGround) this.player.startJumpCharge();
    else if (now >= this.cooldown) this.player.startDoubleJumpCharge();
  }
  cancel() {
    const p = this.player;
    p.jumpCharging = p.doubleJumpCharging = false;
    p.jumpChargePower = p.doubleJumpChargePower = 0;
  }
  release(now) {
    const p = this.player;
    if (p.jumpCharging) {
      p.releaseJump();
      return 'jump';
    }
    if (p.doubleJumpCharging && p.releaseDoubleJump()) {
      this.cooldown = now + 45000;
      return 'double';
    }
  }
  step() {
    if (this.done) return;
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
    this.hit = Math.max(0, this.hit - 1 / 60);
    this.land = Math.max(0, this.land - 0.1);
    if (wasAir && p.onGround) this.land = 1;
    if (Math.random() < level.spawnRate * 2.5) this.spawnObstacle();
    for (const obstacle of this.obstacles) obstacle.update(speed);
    this.obstacles = this.obstacles.filter((o) => !o.isOffScreen());
    if (!this.obstacles.length) this.lastObstacleX = -1000;
    const hit =
      !this.showcase &&
      this.obstacles.find(
        (o) =>
          p.x < o.x + o.width &&
          p.x + p.width > o.x &&
          (o.type === 'pit' ? p.y >= CONFIG.GROUND_Y : p.y > o.y && p.y - p.height < o.y + o.height),
      );
    if (hit) {
      this.obstacles.splice(this.obstacles.indexOf(hit), 1);
      this.hit = 0.45;
      this.lives--;
    }
    this.done = this.lives <= 0 || this.score >= this.goal;
    return hit ? 'hit' : this.land === 1 ? 'land' : null;
  }
}
