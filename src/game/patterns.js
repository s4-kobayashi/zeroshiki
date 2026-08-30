import { fireEnemy } from './bullets.js';
import { TAU, fan } from '../core/math.js';
import { rng } from '../core/rng.js';

/**
 * Danmaku vocabulary.
 *
 * Colour carries meaning and never varies by mood:
 *   warm (vermilion / amber) = aimed at you, must be dodged by moving
 *   cool (violet / cyan)     = fixed geometry, can be read in advance
 * This is the single rule that makes a dense screen legible.
 */
export const AIMED = '#ff6a4a';
export const AIMED2 = '#ffb347';
export const FIXED = '#b07cff';
export const FIXED2 = '#6fd8ff';

export function aimed(x, y, target, { n = 1, spread = 0.3, speed = 260, r = 6, color = AIMED, type = 'pellet', delay = 0, jitter = 0 } = {}) {
  const base = Math.atan2(target.y - y, target.x - x) + (jitter ? rng.range(-jitter, jitter) : 0);
  for (const a of fan(n, base, spread)) {
    fireEnemy({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, color, type, delay, maxLife: 12 });
  }
}

export function ring(x, y, { n = 16, speed = 200, offset = 0, r = 6, color = FIXED, type = 'pellet', delay = 0, accel = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + offset;
    fireEnemy({
      x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      ax: Math.cos(a) * accel, ay: Math.sin(a) * accel,
      r, color, type, delay, maxLife: 12,
    });
  }
}

export function arc(x, y, center, { n = 9, spread = 1.2, speed = 240, r = 6, color = FIXED, type = 'pellet', delay = 0 } = {}) {
  for (const a of fan(n, center, spread)) {
    fireEnemy({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, color, type, delay, maxLife: 12 });
  }
}

/** Nested rings at different speeds — reads as a blooming flower. */
export function bloom(x, y, { petals = 12, layers = 3, speed = 150, step = 70, offset = 0, r = 7, color = FIXED, type = 'petal' } = {}) {
  for (let l = 0; l < layers; l++) {
    ring(x, y, {
      n: petals, speed: speed + step * l, offset: offset + l * (TAU / petals / layers),
      r, color, type, delay: l * 0.05,
    });
  }
}

/** A wall of bullets with a single gap the player must find and cross. */
export function wall(y, width, { n = 26, gap = 2, gapAt = null, speed = 190, r = 7, color = FIXED2, type = 'pellet', vx = 0 } = {}) {
  const hole = gapAt ?? rng.int(1, n - gap - 1);
  for (let i = 0; i < n; i++) {
    if (i >= hole && i < hole + gap) continue;
    fireEnemy({
      x: (width / (n - 1)) * i, y,
      vx, vy: speed, r, color, type, maxLife: 12,
    });
  }
  return hole;
}

/** Rotating spoke emitter. Keep `state` on the enemy and pass it back in. */
export function spiral(x, y, state, { arms = 4, speed = 230, spin = 2.4, r = 6, color = FIXED, type = 'pellet', dt = 1 / 60 } = {}) {
  state.a = (state.a || 0) + spin * dt;
  for (let i = 0; i < arms; i++) {
    const a = state.a + (i / arms) * TAU;
    fireEnemy({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, color, type, maxLife: 12 });
  }
}

/** Bullets that stop, hang, then accelerate along a fresh aim. */
export function delayedAim(x, y, target, { n = 8, speed = 420, hold = 0.75, r = 6, color = AIMED2 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(0, 0.4);
    const b = fireEnemy({
      x, y, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210,
      r, color, type: 'pellet', maxLife: 12,
    });
    if (!b) continue;
    b.__hold = hold;
    b.__speed = speed;
    b.__target = target;
  }
}

/** Drive the delayedAim second stage. Call once per frame from the stage. */
export function updateDelayed(pool, dt, target) {
  for (let i = 0; i < pool.count; i++) {
    const b = pool.items[i];
    if (b.__hold === undefined) continue;
    b.__hold -= dt;
    if (b.__hold > 0) {
      b.vx *= 0.90;
      b.vy *= 0.90;
    } else {
      const a = Math.atan2(target.y - b.y, target.x - b.x);
      b.vx = Math.cos(a) * b.__speed;
      b.vy = Math.sin(a) * b.__speed;
      b.color = AIMED;
      delete b.__hold;
    }
  }
}
