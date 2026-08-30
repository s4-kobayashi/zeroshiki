import { Pool } from '../core/pool.js';
import { PF } from '../ui/theme.js';
import { TAU } from '../core/math.js';

export const PLAYER_CAP = 640;
export const ENEMY_CAP = 2400;

const blank = () => ({
  x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0,
  r: 4, dmg: 1, life: 0, maxLife: 0,
  type: 'pellet', color: '#fff', angle: 0, spin: 0,
  hits: 1, homing: 0, target: null,
  w: 0, h: 0, grazed: false, harmless: false,
  delay: 0, scale: 1, fade: 0, owner: null,
});

export const playerBullets = new Pool(PLAYER_CAP, blank);
export const enemyBullets = new Pool(ENEMY_CAP, blank);

const MARGIN = 64;

/* ------------------------------------------------------------------ sprites */
const spriteCache = new Map();

/** Pre-rendered bullet art. Danmaku legibility = bright core + saturated ring. */
export function bulletSprite(type, color, r) {
  const key = `${type}|${color}|${r}`;
  let c = spriteCache.get(key);
  if (c) return c;

  const pad = 6;
  const S = 2; // supersample
  c = document.createElement('canvas');

  if (type === 'needle' || type === 'shard' || type === 'beam') {
    const len = r * (type === 'beam' ? 7 : 4.2);
    c.width = (r * 2 + pad) * S;
    c.height = (len + pad) * S;
    const g = c.getContext('2d');
    g.scale(S, S);
    g.translate(c.width / (2 * S), c.height / (2 * S));
    const grad = g.createLinearGradient(0, -len / 2, 0, len / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.35, color);
    grad.addColorStop(0.62, '#ffffff');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, r * 0.62, len / 2, 0, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = color;
    g.globalAlpha = 0.55;
    g.beginPath();
    g.ellipse(0, 0, r, len / 2.1, 0, 0, TAU);
    g.fill();
  } else if (type === 'ring') {
    const R = r + pad;
    c.width = c.height = R * 2 * S;
    const g = c.getContext('2d');
    g.scale(S, S);
    g.translate(R, R);
    g.lineWidth = Math.max(2, r * 0.5);
    g.strokeStyle = color;
    g.beginPath();
    g.arc(0, 0, r * 0.78, 0, TAU);
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = Math.max(1, r * 0.18);
    g.beginPath();
    g.arc(0, 0, r * 0.78, 0, TAU);
    g.stroke();
  } else if (type === 'petal') {
    const R = r + pad;
    c.width = c.height = R * 2 * S;
    const g = c.getContext('2d');
    g.scale(S, S);
    g.translate(R, R);
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      g.ellipse(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, r * 0.46, r * 0.7, a + Math.PI / 2, 0, TAU);
    }
    g.fill();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(0, 0, r * 0.34, 0, TAU);
    g.fill();
  } else {
    // 'pellet' and everything else: glowing orb
    const R = r + pad;
    c.width = c.height = R * 2 * S;
    const g = c.getContext('2d');
    g.scale(S, S);
    g.translate(R, R);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, R);
    glow.addColorStop(0, color);
    glow.addColorStop(0.42, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.75;
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, r * 0.92, 0, TAU);
    g.fill();
    const core = g.createRadialGradient(-r * 0.2, -r * 0.25, 0, 0, 0, r * 0.8);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, r * 0.8, 0, TAU);
    g.fill();
  }

  c.__s = S;
  spriteCache.set(key, c);
  return c;
}

/* ------------------------------------------------------------------- spawn */
function init(b, o) {
  b.x = o.x; b.y = o.y;
  b.vx = o.vx || 0; b.vy = o.vy || 0;
  b.ax = o.ax || 0; b.ay = o.ay || 0;
  b.r = o.r ?? 4;
  b.dmg = o.dmg ?? 1;
  b.life = 0;
  b.maxLife = o.maxLife ?? 8;
  b.type = o.type || 'pellet';
  b.color = o.color || '#ffffff';
  b.angle = o.angle ?? Math.atan2(b.vy, b.vx) + Math.PI / 2;
  b.spin = o.spin || 0;
  b.hits = o.hits ?? 1;
  b.homing = o.homing || 0;
  b.target = o.target || null;
  b.grazed = false;
  b.harmless = false;
  b.delay = o.delay || 0;
  b.scale = o.scale ?? 1;
  b.fade = 0;
  b.owner = o.owner || null;
  return b;
}

export function firePlayer(o) {
  const b = playerBullets.spawn();
  return b ? init(b, o) : null;
}

export function fireEnemy(o) {
  const b = enemyBullets.spawn();
  return b ? init(b, o) : null;
}

/* ------------------------------------------------------------------ update */
function step(b, dt) {
  if (b.delay > 0) {
    b.delay -= dt;
    return true;
  }
  b.vx += b.ax * dt;
  b.vy += b.ay * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.life += dt;
  if (b.spin) b.angle += b.spin * dt;
  else if (b.vx || b.vy) b.angle = Math.atan2(b.vy, b.vx) + Math.PI / 2;
  if (b.life > b.maxLife) return false;
  if (b.x < -MARGIN || b.x > PF.w + MARGIN || b.y < -MARGIN || b.y > PF.h + MARGIN) return false;
  return true;
}

/** `enemyScale` lets a spell bend time for enemy fire only (金剛's 神楽舞). */
export function updateBullets(dt, enemyScale = 1) {
  for (let i = 0; i < playerBullets.count; i++) {
    const b = playerBullets.items[i];
    if (b.homing && b.target && b.target.alive) {
      const a = Math.atan2(b.target.y - b.y, b.target.x - b.x);
      const cur = Math.atan2(b.vy, b.vx);
      let d = a - cur;
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      const na = cur + Math.max(-b.homing * dt, Math.min(b.homing * dt, d));
      const sp = Math.hypot(b.vx, b.vy);
      b.vx = Math.cos(na) * sp;
      b.vy = Math.sin(na) * sp;
    }
    if (!step(b, dt)) { playerBullets.removeAt(i); i--; }
  }
  const edt = dt * enemyScale;
  for (let i = 0; i < enemyBullets.count; i++) {
    const b = enemyBullets.items[i];
    if (b.harmless) {
      b.fade += dt * 3;
      if (b.fade >= 1) { enemyBullets.removeAt(i); i--; continue; }
    }
    if (!step(b, edt)) { enemyBullets.removeAt(i); i--; }
  }
}

/* -------------------------------------------------------------------- draw */
function drawPool(ctx, pool, additive) {
  ctx.save();
  if (additive) ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < pool.count; i++) {
    const b = pool.items[i];
    if (b.delay > 0) continue;
    const spr = bulletSprite(b.type, b.color, b.r);
    const S = spr.__s;
    const w = (spr.width / S) * b.scale;
    const h = (spr.height / S) * b.scale;
    const a = b.harmless ? 1 - b.fade : 1;
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    if (b.type === 'pellet' || b.type === 'ring') {
      ctx.drawImage(spr, b.x - w / 2, b.y - h / 2, w, h);
    } else {
      // save/restore keeps this correct under camera shake and any parent transform
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.drawImage(spr, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Player shots are additive (they read as light); enemy shots are opaque (readable). */
export function drawPlayerBullets(ctx) { drawPool(ctx, playerBullets, true); }
export function drawEnemyBullets(ctx) { drawPool(ctx, enemyBullets, false); }

/* ------------------------------------------------------------------ helpers */
/** Neutralise every live enemy bullet. Returns how many were converted. */
export function defuseEnemyBullets(onEach) {
  let n = 0;
  for (let i = 0; i < enemyBullets.count; i++) {
    const b = enemyBullets.items[i];
    if (b.harmless) continue;
    b.harmless = true;
    b.vx *= 0.25;
    b.vy *= 0.25;
    if (onEach) onEach(b);
    n++;
  }
  return n;
}

export function clearAllBullets() {
  playerBullets.clear();
  enemyBullets.clear();
}
