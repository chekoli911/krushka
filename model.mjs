// Krushka v54 — mobile physics. Positions use a fixed 400-unit course at 60 Hz.
export const CONFIG = {
  CANVAS_WIDTH: 400,
  GROUND_Y: 700,
  GRAVITY: 0.8,
  JUMP_STRENGTH_MIN: -15,
  JUMP_STRENGTH_MAX: -28,
  JUMP_CHARGE_RATE: 0.02, // How fast jump power charges per frame (at 60fps, takes ~0.8 seconds to max)
  PLAYER_WIDTH: 35,
  PLAYER_HEIGHT: 45,
  BASE_SPEED: 3.3, // Increased by 10% (3 * 1.1 = 3.3)
  OBSTACLE_WIDTH: 35,
  OBSTACLE_HEIGHT: 35,
  PIT_WIDTH: 70,
  PIT_HEIGHT: 90,
};

export const LEVELS = [
  {
    name: 'Morning',
    speed: CONFIG.BASE_SPEED,
    spawnRate: 0.008,
  },
  {
    name: 'Day',
    speed: CONFIG.BASE_SPEED * 1.2,
    spawnRate: 0.01,
  },
  {
    name: 'Sunrise',
    speed: CONFIG.BASE_SPEED * 1.4,
    spawnRate: 0.012,
  },
  {
    name: 'Sunset',
    speed: CONFIG.BASE_SPEED * 1.6,
    spawnRate: 0.015,
  },
  {
    name: 'Night',
    speed: CONFIG.BASE_SPEED * 1.8,
    spawnRate: 0.018,
  },
  {
    name: 'Midnight',
    speed: CONFIG.BASE_SPEED * 1.98, // +10% from Night
    spawnRate: 0.0216, // +20% from Night (0.018 * 1.2)
  },
  {
    name: 'Dawn',
    speed: CONFIG.BASE_SPEED * 2.178, // +10% from Midnight
    spawnRate: 0.02592, // +20% from Midnight (0.0216 * 1.2)
  },
  {
    name: 'Storm',
    speed: CONFIG.BASE_SPEED * 2.3958, // +10% from Dawn
    spawnRate: 0.031104, // +20% from Dawn (0.02592 * 1.2)
  },
];

export class Player {
  constructor() {
    this.x = 42;
    this.y = CONFIG.GROUND_Y;
    this.width = CONFIG.PLAYER_WIDTH;
    this.height = CONFIG.PLAYER_HEIGHT;
    this.velocityY = 0;
    this.isJumping = false;
    this.onGround = true;
    this.jumpCharging = false;
    this.jumpChargePower = 0; // 0 to 1, where 1 is max jump
    this.jumpChargeDirection = 1; // 1 for increasing, -1 for decreasing
    this.doubleJumpUsed = false; // Whether double jump was used in current jump
    this.doubleJumpCharging = false; // Whether double jump is being charged
    this.doubleJumpChargePower = 0; // Charge power for double jump
  }
  startJumpCharge() {
    if (this.onGround && !this.isJumping) {
      this.jumpCharging = true;
      this.jumpChargePower = 0;
      this.jumpChargeDirection = 1; // Start increasing
    }
  }

  updateJumpCharge() {
    if (this.jumpCharging && this.onGround && !this.isJumping) {
      this.jumpChargePower += CONFIG.JUMP_CHARGE_RATE * this.jumpChargeDirection;

      if (this.jumpChargePower >= 1) {
        this.jumpChargePower = 1;
        this.jumpChargeDirection = -1; // Start decreasing
      } else if (this.jumpChargePower <= 0) {
        this.jumpChargePower = 0;
        this.jumpChargeDirection = 1; // Start increasing
      }
    } else if (!this.jumpCharging) {
      this.jumpChargePower = 0;
      this.jumpChargeDirection = 1;
    }
  }

  releaseJump() {
    if (this.onGround && !this.isJumping) {
      const jumpPower = Math.max(0, Math.min(1, this.jumpChargePower));

      const jumpStrength =
        CONFIG.JUMP_STRENGTH_MIN + (CONFIG.JUMP_STRENGTH_MAX - CONFIG.JUMP_STRENGTH_MIN) * jumpPower;

      this.velocityY = jumpStrength;
      this.isJumping = true;
      this.onGround = false;
      this.jumpCharging = false;
      this.jumpChargePower = 0;
      this.jumpChargeDirection = 1;
      this.doubleJumpUsed = false; // Reset double jump for new jump
      this.doubleJumpCharging = false;
      this.doubleJumpChargePower = 0;
    } else if (this.jumpCharging) {
      this.jumpCharging = false;
      this.jumpChargePower = 0;
      this.jumpChargeDirection = 1;
    }
  }

  startDoubleJumpCharge() {
    if (this.isJumping && !this.onGround && !this.doubleJumpUsed) {
      this.doubleJumpCharging = true;
      this.doubleJumpChargePower = 0;
    }
  }

  updateDoubleJumpCharge() {
    if (this.doubleJumpCharging && this.isJumping && !this.onGround && !this.doubleJumpUsed) {
      this.doubleJumpChargePower += CONFIG.JUMP_CHARGE_RATE;
      if (this.doubleJumpChargePower >= 1) {
        this.doubleJumpChargePower = 1;
      }
    }
  }

  releaseDoubleJump() {
    if (this.isJumping && !this.onGround && !this.doubleJumpUsed) {
      const jumpPower = Math.max(0, Math.min(1, this.doubleJumpChargePower));
      const jumpStrength =
        CONFIG.JUMP_STRENGTH_MIN + (CONFIG.JUMP_STRENGTH_MAX - CONFIG.JUMP_STRENGTH_MIN) * jumpPower;

      this.velocityY = jumpStrength; // Jump upward
      this.doubleJumpUsed = true; // Mark as used
      this.doubleJumpCharging = false;
      this.doubleJumpChargePower = 0;
      return true; // Return true to indicate double jump was used
    }
    return false;
  }

  update() {
    this.updateJumpCharge();

    this.updateDoubleJumpCharge();

    this.velocityY += CONFIG.GRAVITY;
    this.y += this.velocityY;

    if (this.y >= CONFIG.GROUND_Y) {
      this.y = CONFIG.GROUND_Y;
      this.velocityY = 0;
      this.isJumping = false;
      this.onGround = true;
      this.doubleJumpUsed = false;
      this.doubleJumpCharging = false;
      this.doubleJumpChargePower = 0;
      if (!this.jumpCharging) {
        this.jumpChargePower = 0;
        this.jumpChargeDirection = 1;
      }
    }
  }

  getBounds() {
    return {
      x: this.x,
      y: this.y - this.height,
      width: this.width,
      height: this.height,
    };
  }
}

class Obstacle {
  constructor(x, type, level) {
    this.x = x;
    this.type = type; // 'pit' or 'fire'
    this.level = level;

    if (type === 'pit') {
      this.width = CONFIG.PIT_WIDTH;
      this.height = CONFIG.PIT_HEIGHT;
      this.y = CONFIG.GROUND_Y;
    } else {
      this.width = CONFIG.OBSTACLE_WIDTH;
      this.height = CONFIG.OBSTACLE_HEIGHT;
      this.y = CONFIG.GROUND_Y - this.height;
    }
  }
  update(speed) {
    this.x -= speed;
  }

  getBounds() {
    if (this.type === 'pit') {
      return {
        x: this.x,
        y: this.y, // Start at ground level
        width: this.width,
        height: this.height, // Goes down from ground
      };
    } else {
      return {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
      };
    }
  }

  isOffScreen() {
    return this.x + this.width < 0;
  }
}

export class Course {
  spawnObstacle() {
    const levelConfig = LEVELS[this.currentLevel];
    const x = CONFIG.CANVAS_WIDTH;

    const minDistance = 280; // Minimum distance between obstacles
    const safeDistance = 320; // Safe distance for comfortable gameplay
    const fireSequenceDistance = 200; // Distance for fire sequences (jumpable)
    const doubleObstacleDistance = 150; // Distance for double obstacles (levels 4-5)
    const tripleObstacleDistance = 120; // Distance for triple obstacles (levels 4-5)

    const distanceFromLast = x - this.lastObstacleX;
    if (distanceFromLast < minDistance) {
      return; // Don't spawn if too close
    }

    const isLevel4Or5 = this.currentLevel >= 3; // Level 4 (index 3) or Level 5 (index 4)
    let spawnMultiple = false;
    let obstacleCount = 1;

    if (isLevel4Or5) {
      const rand = Math.random();
      if (rand < 0.07) {
        // 7% chance for triple
        obstacleCount = 3;
        spawnMultiple = true;
      } else if (rand < 0.25) {
        // 18% chance for double (0.07 + 0.18 = 0.25)
        obstacleCount = 2;
        spawnMultiple = true;
      }
    }

    let type;
    const lastObstacle = this.obstacles.length > 0 ? this.obstacles[this.obstacles.length - 1] : null;
    const secondLastObstacle = this.obstacles.length > 1 ? this.obstacles[this.obstacles.length - 2] : null;
    const thirdLastObstacle = this.obstacles.length > 2 ? this.obstacles[this.obstacles.length - 3] : null;

    const inFireSequence =
      lastObstacle &&
      secondLastObstacle &&
      lastObstacle.type === 'fire' &&
      secondLastObstacle.type === 'fire';

    if (spawnMultiple) {
      let currentX = x;
      let lastType = lastObstacle ? lastObstacle.type : null;

      for (let i = 0; i < obstacleCount; i++) {
        const obstacleDistance = i === 0 ? 0 : i === 1 ? doubleObstacleDistance : tripleObstacleDistance;

        if (lastType === null) {
          type = Math.random() < 0.5 ? 'fire' : 'pit';
        } else {
          type = lastType === 'pit' ? 'fire' : 'pit';
        }

        const obstacle = new Obstacle(currentX, type, this.currentLevel);
        this.obstacles.push(obstacle);
        const obstacleWidth = type === 'pit' ? CONFIG.PIT_WIDTH : CONFIG.OBSTACLE_WIDTH;
        this.lastObstacleX = currentX + obstacleWidth;
        lastType = type;
        currentX = this.lastObstacleX + obstacleDistance;
      }
      return; // Done spawning multiple obstacles
    }

    if (!inFireSequence && Math.random() < 0.4 && distanceFromLast >= fireSequenceDistance) {
      type = 'fire';
    } else if (!inFireSequence && Math.random() < 0.3 && distanceFromLast >= minDistance) {
      type = 'pit';
    } else if (inFireSequence && distanceFromLast >= fireSequenceDistance) {
      type = 'fire'; // Continue sequence
    } else if (lastObstacle && secondLastObstacle && thirdLastObstacle) {
      if (
        lastObstacle.type === 'pit' &&
        secondLastObstacle.type === 'pit' &&
        thirdLastObstacle.type === 'pit'
      ) {
        type = 'fire'; // Force fire after 3 pits
      } else if (
        lastObstacle.type === 'fire' &&
        secondLastObstacle.type === 'fire' &&
        thirdLastObstacle.type === 'fire'
      ) {
        type = 'pit'; // Force pit after 3 fires (end sequence)
      } else if (lastObstacle.type === 'pit' && secondLastObstacle.type === 'pit') {
        type = 'fire'; // Avoid 3rd pit
      } else {
        type = lastObstacle.type === 'pit' ? 'fire' : 'pit';
      }
    } else if (lastObstacle && secondLastObstacle) {
      if (lastObstacle.type === 'pit' && secondLastObstacle.type === 'pit') {
        type = 'fire';
      } else if (
        lastObstacle.type === 'fire' &&
        secondLastObstacle.type === 'fire' &&
        distanceFromLast < fireSequenceDistance
      ) {
        type = 'pit';
      } else {
        type = lastObstacle.type === 'pit' ? 'fire' : 'pit';
      }
    } else if (lastObstacle) {
      type = lastObstacle.type === 'pit' ? 'fire' : 'pit';
    } else {
      type = Math.random() < 0.5 ? 'pit' : 'fire';
    }

    if (distanceFromLast < safeDistance && lastObstacle && !inFireSequence) {
      return;
    }

    const obstacle = new Obstacle(x, type, this.currentLevel);
    this.obstacles.push(obstacle);
    this.lastObstacleX = x + (type === 'pit' ? CONFIG.PIT_WIDTH : CONFIG.OBSTACLE_WIDTH);
  }
}
