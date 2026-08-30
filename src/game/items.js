import { Pool } from '../core/pool.js';
import { PF, C, rgba } from '../ui/theme.js';
import { TAU, clamp } from '../core/math.js';
import { rng } from '../core/rng.js';

export const COLLECT_LINE = PF.h * 0.16;
const CAP = 420;

const blank = () => ({ x: 0, y: 0, vx: 0, vy: 0, kind: 'point', t: 0, mag: 0, value: 1 });
const pool = new Pool(CAP, blank);

const STYLE = {
  power: { color: '#ff8a3c', label: 'P', r: 9 },
  bigpower: { color: '#ffd15c', label: 'P', r: 13 },
  point: { color: '#6fd8ff', label: '点', r: 8 },
  gauge: { color: '#c9a6ff', label: '', r: 7 },
  life: { color: '#ff5a6e', label: '残', r: 12 },
};

export function drop(kind, x, y, value = 1) {
  const it = pool.spawn();
  if (!it) return null;
  it.kind = kind;
  it.x = x;
  it.y = y;
  it.vx = rng.range(-70, 70);
  it.vy = rng.range(-190, -110);
  it.t = 0;
  it.mag = 0;
  it.value = value;
  return it;
}

/** Scatter a payout for a killed enemy. */
export function payout(e, x, y, powerScale = 1) {
  const p = (e.def.power ?? 0) * powerScale;
  let whole = Math.floor(p);
  if (rng.next() < p - whole) whole++;
  for (let i = 0; i < whole; i++) drop('power', x, y);
  for (let i = 0; i < (e.def.point ?? 0); i++) drop('point', x, y);
}

export function update(dt, player, onCollect) {
  const autoCollect = player.alive && player.y < COLLECT_LINE;
  for (let i = 0; i < pool.count; i++) {
    const it = pool.items[i];
    it.t += dt;
    const d2 = (it.x - player.x) ** 2 + (it.y - player.y) ** 2;
    if (player.alive && (autoCollect || d2 < 108 * 108)) it.mag = 1;

    if (it.mag > 0 && player.alive) {
      const a = Math.atan2(player.y - it.y, player.x - it.x);
      const sp = 280 + it.t * 240;
      it.vx = Math.cos(a) * sp;
      it.vy = Math.sin(a) * sp;
    } else {
      it.vy = Math.min(it.vy + 620 * dt, 150);
      it.vx *= Math.pow(0.9, dt * 60);
      // Once an item is past the midline it leans toward the pilot, so power
      // keeps arriving without forcing the player to abandon a dodge.
      if (player.alive && it.y > PF.h * 0.34) {
        const dx = player.x - it.x;
        it.vx += Math.sign(dx) * Math.min(Math.abs(dx), 90) * 1.9 * dt;
      }
    }
    it.x += it.vx * dt;
    it.y += it.vy * dt;

    if (player.alive && d2 < 26 * 26) {
      onCollect(it);
      pool.removeAt(i--);
      continue;
    }
    if (it.y > PF.h + 40) pool.removeAt(i--);
  }
}

export function draw(ctx) {
  for (let i = 0; i < pool.count; i++) {
    const it = pool.items[i];
    const s = STYLE[it.kind];
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s.r * 2.3);
    g.addColorStop(0, rgba(s.color, 0.8));
    g.addColorStop(1, rgba(s.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, s.r * 2.3, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Square token, not a circle — reads apart from bullets at a glance.
    ctx.fillStyle = '#0b0d18';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-s.r, -s.r, s.r * 2, s.r * 2);
    ctx.fill();
    ctx.stroke();
    if (s.label) {
      ctx.fillStyle = s.color;
      ctx.font = `700 ${Math.round(s.r * 1.35)}px "Yu Gothic UI",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.label, 0, 0.5);
    }
    ctx.restore();
  }
}

/** The auto-collect band at the top of the playfield. */
export function drawCollectLine(ctx, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const a = 0.10 + Math.sin(t * 2) * 0.03;
  const g = ctx.createLinearGradient(0, COLLECT_LINE - 26, 0, COLLECT_LINE + 4);
  g.addColorStop(0, rgba(C.cyan, 0));
  g.addColorStop(1, rgba(C.cyan, a));
  ctx.fillStyle = g;
  ctx.fillRect(0, COLLECT_LINE - 26, PF.w, 30);
  ctx.strokeStyle = rgba(C.cyan, 0.28);
  ctx.setLineDash([6, 10]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, COLLECT_LINE + 0.5);
  ctx.lineTo(PF.w, COLLECT_LINE + 0.5);
  ctx.stroke();
  ctx.restore();
}

export function clear() { pool.clear(); }
export const count = () => pool.count;
export { pool as itemPool };
