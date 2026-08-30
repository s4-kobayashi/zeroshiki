import { Pool } from '../core/pool.js';
import { TAU } from '../core/math.js';
import { rng } from '../core/rng.js';

const CAP = 1600;

const blank = () => ({
  x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1,
  r: 3, color: '#fff', type: 'orb', drag: 0.92, grav: 0,
  angle: 0, spin: 0, len: 0, r2: 0, fadeIn: 0,
});

const pool = new Pool(CAP, blank);

export function spawn(o) {
  const p = pool.spawn();
  if (!p) return null;
  p.x = o.x; p.y = o.y;
  p.vx = o.vx || 0; p.vy = o.vy || 0;
  p.life = 0;
  p.max = o.life ?? 0.5;
  p.r = o.r ?? 3;
  p.r2 = o.r2 ?? p.r * 4;
  p.color = o.color || '#fff';
  p.type = o.type || 'orb';
  p.drag = o.drag ?? 0.9;
  p.grav = o.grav ?? 0;
  p.angle = o.angle ?? rng.range(0, TAU);
  p.spin = o.spin ?? 0;
  p.len = o.len ?? 10;
  p.fadeIn = o.fadeIn ?? 0;
  return p;
}

/** Radial burst of sparks — the default "something died" effect. */
export function burst(x, y, { n = 14, color = '#ffd6a0', speed = 220, life = 0.5, r = 3, type = 'spark', spread = TAU, dir = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = dir + (spread === TAU ? rng.range(0, TAU) : rng.range(-spread / 2, spread / 2));
    const s = speed * rng.range(0.35, 1);
    spawn({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: life * rng.range(0.6, 1.25),
      r: r * rng.range(0.6, 1.35),
      color, type, angle: a, drag: 0.88,
    });
  }
}

/** Expanding shock ring. Reads as impact even when the burst is off-screen. */
export function shock(x, y, { color = '#ffffff', r = 8, r2 = 120, life = 0.35, width = 3 } = {}) {
  const p = spawn({ x, y, life, r, color, type: 'shock' });
  if (p) { p.r2 = r2; p.len = width; }
  return p;
}

export function petal(x, y, color = '#ffb7c8') {
  spawn({
    x, y,
    vx: rng.range(-40, 40), vy: rng.range(30, 110),
    life: rng.range(1.4, 2.6), r: rng.range(3, 6),
    color, type: 'petal', drag: 0.995, spin: rng.range(-3, 3),
  });
}

/** Short melee swipe in front of the machine. */
export function slash(x, y, dir = 1, color = '#ffffff') {
  const p = spawn({ x, y, life: 0.2, r: 70, color, type: 'slash', drag: 1 });
  if (p) { p.angle = dir > 0 ? -0.5 : 0.5; p.spin = dir * 5.5; p.len = dir; }
}

/** Screen-crossing cross slash used by spell attacks. */
export function crossSlash(x, y, dir = 1, color = '#ffffff') {
  for (const a of [-0.72 * dir, 0.72 * dir]) {
    const p = spawn({ x, y, life: 0.45, r: 26, color, type: 'cross', drag: 1 });
    if (p) p.angle = a;
  }
}

export function update(dt) {
  for (let i = 0; i < pool.count; i++) {
    const p = pool.items[i];
    p.life += dt;
    if (p.life >= p.max) { pool.removeAt(i); i--; continue; }
    const d = Math.pow(p.drag, dt * 60);
    p.vx *= d;
    p.vy = p.vy * d + p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
  }
}

export function draw(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < pool.count; i++) {
    const p = pool.items[i];
    const k = p.life / p.max;
    let a = 1 - k;
    if (p.fadeIn && k < p.fadeIn) a = k / p.fadeIn;
    ctx.globalAlpha = a;

    if (p.type === 'spark') {
      const sp = Math.hypot(p.vx, p.vy);
      const len = Math.min(p.len + sp * 0.035, 26);
      const ang = Math.atan2(p.vy, p.vx);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.r * (1 - k * 0.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
      ctx.stroke();
    } else if (p.type === 'shock') {
      const rr = p.r + (p.r2 - p.r) * (1 - Math.pow(1 - k, 2.4));
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(0.5, p.len * (1 - k));
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, TAU);
      ctx.stroke();
    } else if (p.type === 'petal') {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a * 0.9;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 0.55, p.r, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (p.type === 'slash') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.strokeStyle = p.color;
      ctx.lineCap = 'round';
      ctx.lineWidth = 14 * (1 - k);
      ctx.beginPath();
      ctx.arc(0, 0, p.r, -1.15, 1.15);
      ctx.stroke();
      ctx.globalAlpha = a * 0.8;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * (1 - k);
      ctx.beginPath();
      ctx.arc(0, 0, p.r, -1.0, 1.0);
      ctx.stroke();
      ctx.restore();
    } else if (p.type === 'cross') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      const grow = Math.min(1, k * 3.2);
      const L = 1400 * grow;
      const w = p.r * (1 - k) ;
      const g = ctx.createLinearGradient(-L, 0, L, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, p.color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-L, -w / 2, L * 2, w);
      ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.9) + ')';
      ctx.fillRect(-L, -w / 6, L * 2, w / 3);
      ctx.restore();
    } else if (p.type === 'smoke') {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a * 0.35;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + k * 2.2), 0, TAU);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function clear() { pool.clear(); }
export const count = () => pool.count;
