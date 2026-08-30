import { PF, rgba } from '../ui/theme.js';
import { TAU } from '../core/math.js';
import { rng } from '../core/rng.js';
import * as P from './patterns.js';

/**
 * The corruption («カラミティ») shares one shape language across every unit:
 * flat dark plate, one cold edge highlight, a rot-violet core, a single red eye.
 * Nothing is drawn from an image, so the field never competes with the pilots.
 */
const PLATE = '#151828';
const PLATE_HI = '#333a5c';
const CORE = '#b07cff';
const CORE_DIM = '#6b4a8f';
const EYE = '#ff3b2f';

function poly(ctx, pts, fill, stroke, lw = 1.5) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function core(ctx, r, color = CORE, pulse = 0) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * (1.6 + pulse * 0.5));
  g.addColorStop(0, rgba(color, 0.95));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.6 + pulse * 0.5), 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
}

/* ------------------------------------------------------------------- types */
export const TYPES = {
  /** Fast diving scout. Dies to a sneeze; exists to build chain. */
  dart: {
    r: 15, hp: 5, score: 120, power: 0.25, point: 1,
    update(e, dt, api) {
      e.t += dt;
      if (e.path === 'dive') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else {
        e.x += Math.sin(e.t * 2.6 + e.seed) * 90 * dt;
        e.y += e.vy * dt;
      }
      if (e.shoots && e.t > e.delay && !e.fired) {
        e.fired = true;
        P.aimed(e.x, e.y, api.player, { n: 1, speed: 250 + api.rank * 40, r: 6 });
      }
    },
    draw(ctx, e) {
      ctx.rotate(Math.atan2(e.vy, e.vx) - Math.PI / 2 + Math.PI);
      poly(ctx, [[0, -16], [12, 10], [0, 4], [-12, 10]], PLATE, PLATE_HI);
      ctx.save(); ctx.translate(0, -2); core(ctx, 3.4, CORE); ctx.restore();
    },
  },

  /** Stops on entry, fires a readable aimed fan, then withdraws. */
  gunner: {
    r: 22, hp: 20, score: 380, power: 1.0, point: 3,
    update(e, dt, api) {
      e.t += dt;
      if (e.t < e.holdAt) {
        e.y += e.vy * dt;
        e.x += e.vx * dt;
      } else if (e.t < e.holdAt + e.hold) {
        e.x += Math.sin(e.t * 1.7 + e.seed) * 30 * dt;
        if (e.fireT <= 0) {
          e.fireT = 0.62 - api.rank * 0.08;
          P.aimed(e.x, e.y + 12, api.player, {
            n: 3 + (api.rank > 1 ? 2 : 0), spread: 0.42,
            speed: 235 + api.rank * 30, r: 6,
          });
        }
      } else {
        e.y -= 130 * dt;
        e.x += e.vx * 1.6 * dt;
      }
      e.fireT -= dt;
      e.ang += dt * 1.4;
    },
    draw(ctx, e) {
      poly(ctx, [[0, -22], [19, -6], [14, 17], [-14, 17], [-19, -6]], PLATE, PLATE_HI);
      poly(ctx, [[-19, 2], [-11, 2], [-11, 22], [-19, 22]], '#0f1220', PLATE_HI, 1);
      poly(ctx, [[19, 2], [11, 2], [11, 22], [19, 22]], '#0f1220', PLATE_HI, 1);
      ctx.save(); ctx.translate(0, -1); core(ctx, 5, CORE); ctx.restore();
      ctx.fillStyle = EYE;
      ctx.fillRect(-6, -14, 12, 2.4);
    },
  },

  /** Crosses the field on a sine, throwing fixed-geometry rings. */
  weaver: {
    r: 20, hp: 16, score: 300, power: 0.9, point: 2,
    update(e, dt, api) {
      e.t += dt;
      e.x += e.vx * dt;
      e.y = e.home + Math.sin(e.t * 1.9 + e.seed) * 62;
      if (e.fireT <= 0) {
        e.fireT = 1.15 - api.rank * 0.14;
        P.ring(e.x, e.y, {
          n: 6 + api.rank * 2, speed: 155 + api.rank * 22,
          offset: e.t * 1.3, r: 6, color: P.FIXED, type: 'pellet',
        });
      }
      e.fireT -= dt;
      e.ang += dt * 2.2;
    },
    draw(ctx, e) {
      ctx.rotate(e.ang);
      poly(ctx, [[0, -20], [17, 0], [0, 20], [-17, 0]], PLATE, PLATE_HI);
      poly(ctx, [[0, -11], [9, 0], [0, 11], [-9, 0]], '#0f1220', CORE_DIM, 1);
      core(ctx, 4.2, CORE);
    },
  },

  /** Slow descending emplacement running a spiral. Punishes standing still. */
  turret: {
    r: 30, hp: 58, score: 900, power: 2.4, point: 6,
    update(e, dt, api) {
      e.t += dt;
      e.y += (e.t < 2 ? e.vy : e.vy * 0.18) * dt;
      if (e.fireT <= 0) {
        e.fireT = 0.1;
        P.spiral(e.x, e.y, e.state, {
          arms: 3, speed: 190 + api.rank * 26, spin: e.dir * (2.1 + api.rank * 0.25),
          r: 6, color: P.FIXED, dt: 0.1,
        });
      }
      e.fireT -= dt;
      e.ang += dt * e.dir * 1.6;
    },
    draw(ctx, e) {
      ctx.save();
      ctx.rotate(e.ang);
      poly(ctx, [[0, -30], [26, -15], [26, 15], [0, 30], [-26, 15], [-26, -15]], PLATE, PLATE_HI, 2);
      ctx.restore();
      ctx.save();
      ctx.rotate(-e.ang * 1.6);
      ctx.strokeStyle = CORE_DIM;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0.4, 2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0.4 + Math.PI, 2.4 + Math.PI);
      ctx.stroke();
      ctx.restore();
      core(ctx, 7, CORE, Math.sin(e.t * 6) * 0.4);
    },
  },

  /** Armoured hauler. Big chain payout, spits walls and launches darts. */
  carrier: {
    r: 46, hp: 190, score: 3200, power: 5.0, point: 14,
    update(e, dt, api) {
      e.t += dt;
      e.y += (e.t < 2.4 ? e.vy : 14) * dt;
      e.x += Math.sin(e.t * 0.8 + e.seed) * 46 * dt;
      if (e.fireT <= 0) {
        e.fireT = 1.5 - api.rank * 0.2;
        e.volley = (e.volley || 0) + 1;
        if (e.volley % 2 === 1) {
          P.arc(e.x, e.y + 24, Math.PI / 2, {
            n: 11 + api.rank * 2, spread: 1.7, speed: 175 + api.rank * 20,
            r: 6, color: P.FIXED2,
          });
        } else {
          P.aimed(e.x, e.y + 24, api.player, { n: 5, spread: 0.5, speed: 275, r: 6 });
          api.spawn('dart', e.x - 30, e.y, { path: 'dive', vx: -40, vy: 240 });
          api.spawn('dart', e.x + 30, e.y, { path: 'dive', vx: 40, vy: 240 });
        }
      }
      e.fireT -= dt;
    },
    draw(ctx, e) {
      poly(ctx, [[-44, -18], [-26, -34], [26, -34], [44, -18], [44, 16], [22, 34], [-22, 34], [-44, 16]], PLATE, PLATE_HI, 2.5);
      poly(ctx, [[-30, -18], [30, -18], [24, 14], [-24, 14]], '#0d101c', CORE_DIM, 1.5);
      ctx.fillStyle = EYE;
      ctx.fillRect(-20, -27, 40, 3);
      for (const sx of [-34, 34]) {
        ctx.save();
        ctx.translate(sx, 6);
        core(ctx, 5, CORE, Math.sin(e.t * 5 + sx) * 0.3);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(0, -2);
      core(ctx, 9, CORE, Math.sin(e.t * 4) * 0.35);
      ctx.restore();
    },
  },

  /** Pure speed. No bullets — it just tries to occupy the space you want. */
  razor: {
    r: 17, hp: 9, score: 260, power: 0.4, point: 2,
    update(e, dt) {
      e.t += dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.ang += dt * 13;
    },
    draw(ctx, e) {
      ctx.rotate(e.ang);
      poly(ctx, [[0, -18], [5, -5], [18, 0], [5, 5], [0, 18], [-5, 5], [-18, 0], [-5, -5]], '#1b1020', '#ff6a8a', 1.6);
      core(ctx, 3.6, '#ff6a8a');
    },
  },
};

/* ------------------------------------------------------------------ runtime */
export class EnemyField {
  constructor() {
    this.list = [];
  }

  clear() { this.list.length = 0; }

  spawn(typeKey, x, y, opts = {}) {
    const def = TYPES[typeKey];
    if (!def) throw new Error(`unknown enemy: ${typeKey}`);
    const hp = (opts.hp ?? def.hp) * (opts.hpScale ?? 1);
    const e = {
      key: typeKey, def, x, y,
      vx: opts.vx ?? 0, vy: opts.vy ?? 90,
      hp, maxHp: hp, r: def.r,
      t: 0, seed: rng.range(0, TAU), ang: 0, dir: opts.dir ?? (rng.next() < 0.5 ? -1 : 1),
      fireT: opts.fireDelay ?? 0.4, flash: 0, alive: true,
      path: opts.path || 'sine', home: opts.home ?? y,
      holdAt: opts.holdAt ?? 1.1, hold: opts.hold ?? 2.4,
      shoots: opts.shoots ?? false, delay: opts.delay ?? 0.6, fired: false,
      state: {}, score: def.score, chainTag: opts.chainTag ?? null,
      onDeath: opts.onDeath || null, noDrop: opts.noDrop ?? false,
    };
    this.list.push(e);
    return e;
  }

  update(dt, api) {
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      e.flash = Math.max(0, e.flash - dt * 6);
      e.def.update(e, dt, api);
      const m = e.r + 90;
      if (e.y > PF.h + m || e.y < -m * 2.4 || e.x < -m || e.x > PF.w + m) {
        this.list.splice(i--, 1);
        continue;
      }
      if (!e.alive) { this.list.splice(i--, 1); }
    }
  }

  draw(ctx) {
    for (const e of this.list) {
      ctx.save();
      ctx.translate(e.x, e.y);
      e.def.draw(ctx, e);
      if (e.flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = e.flash * 0.75;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.95, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  nearest(x, y) {
    let best = null;
    let bd = Infinity;
    for (const e of this.list) {
      if (!e.alive) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
}
