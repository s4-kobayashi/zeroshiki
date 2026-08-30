import { PF, C, FONT, font, vtext, htext, rule, rgba, comma } from '../ui/theme.js';
import { TAU, clamp, ease, angleDelta } from '../core/math.js';
import { rng } from '../core/rng.js';
import * as P from './patterns.js';
import * as fx from '../fx/particles.js';
import * as items from './items.js';
import { camera } from '../fx/camera.js';
import { audio } from '../audio/audio.js';

const PLATE = '#141726';
const PLATE_HI = '#39406a';
const ROT = '#b07cff';
const ROT_DIM = '#6b4a8f';
const EYE = '#ff3b2f';

/* ------------------------------------------------------------------ helpers */
function ringTicks(ctx, r, n, len, color, alpha = 1, phase = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + phase;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * (r + len), Math.sin(a) * (r + len));
    ctx.stroke();
  }
  ctx.restore();
}

function pointSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  const qx = ax + dx * t;
  const qy = ay + dy * t;
  return Math.hypot(px - qx, py - qy);
}

/* ================================================================= the class */
export class Boss {
  constructor(def, game, onDefeat) {
    this.def = def;
    this.game = game;
    this.onDefeat = onDefeat;

    this.x = PF.w / 2;
    this.y = -160;
    this.t = 0;
    this.active = true;
    this.state = 'enter';       // enter | fight | shift | dying | done
    this.stateT = 0;
    this.phaseIndex = 0;
    this.spellTimer = 0;
    this.lasers = [];
    this.pat = {};
    this.bannerT = -1;
    this.deathT = 0;
    this.hpShown = 1;

    const scale = game.diff.hpScale;
    this.phases = def.phases.map((ph) => ({ ...ph, hp: Math.round(ph.hp * scale), maxHp: Math.round(ph.hp * scale) }));
    this.totalMax = this.phases.reduce((s, p) => s + p.maxHp, 0);

    this.core = this._part('core', 0, 0, def.coreR, Infinity);
    this.parts = [this.core];
    if (def.arms) {
      this.armL = this._part('armL', -def.armX, def.armY, def.armR, def.armHp * scale);
      this.armR = this._part('armR', def.armX, def.armY, def.armR, def.armHp * scale);
      this.parts.push(this.armL, this.armR);
    }
  }

  _part(key, ox, oy, r, hp) {
    const boss = this;
    return {
      key, ox, oy, r, hp, maxHp: hp, alive: true, flash: 0,
      x: this.x + ox, y: this.y + oy,
      def: { power: 0, point: 0, score: 0 }, score: 0, noDrop: true,
      onHit(dmg, hx, hy, game) { boss._takeDamage(this, dmg, hx, hy, game); },
    };
  }

  get phase() { return this.phases[this.phaseIndex]; }
  get hpFrac() {
    let left = 0;
    for (let i = this.phaseIndex; i < this.phases.length; i++) left += this.phases[i].hp;
    return clamp(left / this.totalMax, 0, 1);
  }

  aimTarget() { return this.core.alive ? this.core : null; }
  eachPart(fn) { for (const p of this.parts) if (p.alive) fn(p); }

  hitTest(x, y, r) {
    if (this.state === 'enter' || this.state === 'dying' || this.state === 'done') return null;
    for (const p of this.parts) {
      if (!p.alive) continue;
      const rr = p.r + r;
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < rr * rr) return p;
    }
    return null;
  }

  _takeDamage(part, dmg, hx, hy, game) {
    if (this.state !== 'fight') return;
    part.flash = Math.min(1, part.flash + 0.4);
    game.addGauge(dmg * 0.0009);
    // steady payout while the bar drains, so a long fight still feels rewarded
    game.addScore(dmg * 7 * game.multiplier);

    if (part.key === 'core') {
      this.phase.hp -= dmg;
      if (this.phase.hp <= 0) this._advance(game);
    } else {
      part.hp -= dmg;
      // Arms bleed a fraction into the phase pool, so shooting them is never wasted.
      this.phase.hp -= dmg * 0.35;
      if (part.hp <= 0) {
        part.alive = false;
        game.addScore(12000 * game.multiplier);
        game.chain += 4;
        game.chainTimer = 1.25;
        fx.burst(part.x, part.y, { n: 40, color: '#ffd6a0', speed: 470, life: 0.8, r: 4 });
        fx.shock(part.x, part.y, { color: ROT, r: 20, r2: 260, life: 0.6, width: 5 });
        for (let i = 0; i < 6; i++) items.drop('point', part.x, part.y);
        items.drop('bigpower', part.x, part.y);
        camera.shake(0.5);
        camera.freeze(0.07);
        audio.play('bigkill');
        game.dialogue.toast('PART DESTROYED +12000');
      }
      if (this.phase.hp <= 0) this._advance(game);
    }
  }

  _advance(game) {
    this.phase.hp = 0;
    const timeBonus = this.phase.spell && this.spellTimer > 0
      ? Math.round(this.spellTimer * 1200) : 0;
    if (this.phase.spell) {
      game.addScore(30000 + timeBonus);
      game.dialogue.toast(`SPELL BREAK +${comma(30000 + timeBonus)}`);
    }
    this.phaseIndex++;
    this.lasers.length = 0;
    this.pat = {};
    game.defuse(this.x, this.y, 4000);
    fx.shock(this.x, this.y, { color: '#ffffff', r: 30, r2: 900, life: 0.8, width: 8 });
    camera.shake(0.7);
    camera.freeze(0.12);
    camera.flash('#ffffff', 0.4, 0.7);
    audio.play('bigkill');

    if (this.phaseIndex >= this.phases.length) {
      this.state = 'dying';
      this.stateT = 0;
      this.deathT = this.def.deathTime ?? 3.2;
      camera.slow(0.34, 1.2);
      audio.stopMusic();
      if (this.def.onDying) this.def.onDying(this, game);
    } else {
      this.state = 'shift';
      this.stateT = 0;
      this.bannerT = 0;
      this.spellTimer = this.phase.time ?? 0;
      if (this.def.onPhase) this.def.onPhase(this, game, this.phaseIndex);
    }
  }

  /* ------------------------------------------------------------------ update */
  update(dt, game) {
    this.t += dt;
    this.stateT += dt;
    for (const p of this.parts) {
      p.flash = Math.max(0, p.flash - dt * 5);
      p.x = this.x + p.ox;
      p.y = this.y + p.oy;
    }
    this.hpShown += (this.hpFrac - this.hpShown) * Math.min(1, dt * 6);
    if (this.bannerT >= 0) {
      this.bannerT += dt;
      if (this.bannerT > 2.6) this.bannerT = -1;
    }

    if (this.state === 'enter') {
      const k = ease.outCubic(clamp(this.stateT / 1.9, 0, 1));
      this.y = -160 + (this.def.homeY + 160) * k;
      if (k >= 1) {
        this.state = 'fight';
        this.stateT = 0;
        this.bannerT = 0;
        this.spellTimer = this.phase.time ?? 0;
        if (this.def.onPhase) this.def.onPhase(this, game, 0);
      }
      return;
    }

    if (this.state === 'shift') {
      this._drift(dt);
      if (this.stateT > 1.1) { this.state = 'fight'; this.stateT = 0; }
      return;
    }

    if (this.state === 'dying') {
      this.deathT -= dt;
      this._drift(dt * 0.3);
      if (rng.next() < 0.55) {
        const a = rng.range(0, TAU);
        const r = rng.range(0, this.def.coreR * 2.1);
        const ex = this.x + Math.cos(a) * r;
        const ey = this.y + Math.sin(a) * r;
        fx.burst(ex, ey, { n: 12, color: '#ffd6a0', speed: 320, life: 0.7, r: 3.4 });
        fx.shock(ex, ey, { color: '#ffffff', r: 6, r2: 90, life: 0.4, width: 3 });
        camera.shake(0.16);
      }
      if (this.deathT <= 0.9 && !this._finalBoom) {
        this._finalBoom = true;
        camera.flash('#ffffff', 1.1, 0.95);
        camera.shake(1);
        camera.freeze(0.2);
        audio.play('bigkill');
        fx.burst(this.x, this.y, { n: 90, color: '#ffffff', speed: 700, life: 1.3, r: 5 });
        fx.shock(this.x, this.y, { color: ROT, r: 30, r2: 1400, life: 1.2, width: 12 });
      }
      if (this.deathT <= 0) {
        this.state = 'done';
        this.active = false;
        game.addScore(this.def.score);
        if (this.onDefeat) this.onDefeat(game);
      }
      return;
    }

    // ---- fighting
    this._drift(dt);
    if (this.spellTimer > 0) {
      this.spellTimer -= dt;
      if (this.spellTimer <= 0) {
        // Survived the spell: it simply ends, the pilot just earns nothing.
        this.spellTimer = 0;
        this._advance(game);
        return;
      }
    }
    this.phase.attack(this, dt, game);
    this._updateLasers(dt, game);
  }

  _drift(dt) {
    const d = this.def;
    this.x = PF.w / 2 + Math.sin(this.t * (d.driftSpeed ?? 0.42)) * (d.driftX ?? 150);
    this.y = d.homeY + Math.sin(this.t * 0.73) * (d.driftY ?? 16);
  }

  /* ------------------------------------------------------------------ lasers */
  /** Interval between boss volleys, stretched on the easier difficulties. */
  iv(sec) { return sec * this.game.diff.bossFireScale; }

  addLaser(angle, { spin = 0, warn = 0.9, fire = 1.6, width = 16, color = ROT } = {}) {
    const d = this.game.diff;
    this.lasers.push({
      a: angle, spin, t: 0, color,
      warn: warn * d.laserWarn,
      fire,
      // scales the drawn beam and the hit test together — see _drawLasers
      width: width * d.laserWidth,
    });
  }

  _updateLasers(dt, game) {
    for (let i = 0; i < this.lasers.length; i++) {
      const l = this.lasers[i];
      l.t += dt;
      l.a += l.spin * dt;
      if (l.t > l.warn + l.fire) { this.lasers.splice(i--, 1); continue; }
      if (l.t < l.warn) continue;
      const p = game.player;
      if (!p.alive || p.invulnerable || game.godmode) continue;
      const ax = this.x;
      const ay = this.y;
      const bx = this.x + Math.cos(l.a) * 1600;
      const by = this.y + Math.sin(l.a) * 1600;
      if (pointSegDist(p.x, p.y, ax, ay, bx, by) < l.width * 0.42) game.hurtPlayer();
    }
  }

  /* -------------------------------------------------------------------- draw */
  drawBack(ctx) {
    if (!this.active) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, this.def.coreR * 6);
    g.addColorStop(0, rgba(ROT, 0.22));
    g.addColorStop(1, rgba(ROT, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, this.def.coreR * 6, 0, TAU);
    ctx.fill();
    ctx.restore();
    this._drawLasers(ctx);
  }

  _drawLasers(ctx) {
    for (const l of this.lasers) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(l.a);
      ctx.globalCompositeOperation = 'lighter';
      if (l.t < l.warn) {
        const k = l.t / l.warn;
        ctx.globalAlpha = 0.28 + Math.sin(l.t * 30) * 0.12;
        ctx.strokeStyle = EYE;
        ctx.lineWidth = 1.5 + k * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(1600, 0);
        ctx.stroke();
      } else {
        const k = clamp((l.t - l.warn) / 0.12, 0, 1);
        const k2 = clamp((l.warn + l.fire - l.t) / 0.2, 0, 1);
        const w = l.width * k * k2;
        const g = ctx.createLinearGradient(0, -w, 0, w);
        g.addColorStop(0, rgba(l.color, 0));
        g.addColorStop(0.5, l.color);
        g.addColorStop(1, rgba(l.color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, -w, 1600, w * 2);
        ctx.fillStyle = rgba('#ffffff', 0.9 * k2);
        ctx.fillRect(0, -w * 0.28, 1600, w * 0.56);
      }
      ctx.restore();
    }
  }

  draw(ctx) {
    if (!this.active) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.state === 'dying') {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(this.t * 30));
    }
    this.def.draw(ctx, this);
    ctx.restore();
  }

  drawOverlay(ctx) {
    if (!this.active || this.state === 'enter') return;
    this._drawHpBar(ctx);
    if (this.bannerT >= 0) this._drawBanner(ctx);
  }

  _drawHpBar(ctx) {
    const x = 22;
    const w = PF.w - 44;
    const y = 16;
    ctx.save();

    // segmented track: one notch per phase, so progress is legible at a glance
    ctx.fillStyle = rgba('#05060d', 0.7);
    ctx.fillRect(x, y, w, 7);
    ctx.fillStyle = this.phase && this.phase.spell ? C.gold : C.vermilion;
    ctx.fillRect(x, y, w * this.hpShown, 7);
    ctx.fillStyle = rgba('#ffffff', 0.75);
    ctx.fillRect(x + w * this.hpShown - 2, y - 1, 2, 9);

    let acc = 0;
    ctx.fillStyle = rgba('#05060d', 0.95);
    for (let i = 0; i < this.phases.length - 1; i++) {
      acc += this.phases[this.phases.length - 1 - i].maxHp / this.totalMax;
      ctx.fillRect(x + w * acc - 1, y - 1, 2, 9);
    }

    htext(ctx, this.def.name, x, y - 6, { size: 13, weight: 700, color: C.washi, track: 2 });
    const remain = this.phases.length - this.phaseIndex;
    htext(ctx, `${remain}`, x + w, y - 6, { size: 15, weight: 700, color: C.gold, align: 'right' });
    htext(ctx, 'REMAINING', x + w - 16, y - 6, { size: 10, color: C.mute, align: 'right', track: 2 });

    if (this.spellTimer > 0) {
      const s = this.spellTimer;
      ctx.font = font(30, 700, FONT.body);
      ctx.textAlign = 'right';
      ctx.fillStyle = s < 10 ? C.vermilion : C.washi;
      ctx.fillText(s.toFixed(2), PF.w - 22, y + 44);
    }
    ctx.restore();
  }

  _drawBanner(ctx) {
    const ph = this.phase;
    if (!ph) return;
    const t = this.bannerT;
    const inK = ease.outQuint(clamp(t / 0.4, 0, 1));
    const outK = 1 - ease.inCubic(clamp((t - 2.0) / 0.6, 0, 1));
    const a = Math.min(inK, outK);
    if (a <= 0) return;

    const x = PF.w - 66 + (1 - inK) * 90;
    ctx.save();
    ctx.globalAlpha = a;
    if (ph.spell) {
      htext(ctx, 'SPELL', x + 28, 130, { size: 11, color: C.gold, track: 5, align: 'center' });
      ctx.fillStyle = rgba(C.gold, 0.85);
      ctx.fillRect(x + 27, 142, 2, 40);
    }
    ctx.fillStyle = rgba(C.vermilion, 0.9);
    ctx.fillRect(x + 27, 150, 3, ph.name.length * 42 + 20);
    vtext(ctx, ph.name, x, 150, { size: 36, weight: 800, color: C.washi, lineGap: 0.14 });
    ctx.globalAlpha = a * 0.7;
    htext(ctx, ph.reading, x - 26, 150, { size: 11, color: C.washiDim, track: 2 });
    ctx.restore();
  }
}

/* ============================================================== definitions */

/** 守護機 ガーディアン — shaped like a torii gate: the stage's first real wall. */
export const GUARDIAN = {
  name: '守護機 ガーディアン',
  coreR: 40,
  homeY: 190,
  driftX: 170,
  driftSpeed: 0.55,
  score: 40000,
  deathTime: 1.9,
  arms: false,

  draw(ctx, b) {
    const pulse = 1 + Math.sin(b.t * 4) * 0.06;
    ctx.save();
    // torii frame
    ctx.fillStyle = PLATE;
    ctx.strokeStyle = PLATE_HI;
    ctx.lineWidth = 2;
    ctx.fillRect(-130, -76, 260, 20);
    ctx.strokeRect(-130, -76, 260, 20);
    ctx.beginPath();
    ctx.moveTo(-150, -84);
    ctx.lineTo(150, -84);
    ctx.lineTo(132, -100);
    ctx.lineTo(-132, -100);
    ctx.closePath();
    ctx.fillStyle = '#7d2018';
    ctx.fill();
    ctx.fillStyle = PLATE;
    ctx.fillRect(-96, -56, 26, 120);
    ctx.fillRect(70, -56, 26, 120);
    ctx.strokeRect(-96, -56, 26, 120);
    ctx.strokeRect(70, -56, 26, 120);

    for (const sx of [-83, 83]) {
      ctx.save();
      ctx.translate(sx, 58);
      ctx.rotate(Math.sin(b.t * 1.6 + sx) * 0.2);
      ctx.fillStyle = '#0f1220';
      ctx.strokeStyle = PLATE_HI;
      ctx.beginPath();
      ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.lineTo(8, 30); ctx.lineTo(-8, 30);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // core
    ctx.save();
    ctx.rotate(b.t * 0.5);
    ringTicks(ctx, 46, 12, 12, ROT_DIM, 0.9);
    ctx.restore();
    ctx.save();
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#0d101c';
    ctx.strokeStyle = PLATE_HI;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 40, Math.sin(a) * 40);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34);
    g.addColorStop(0, rgba(EYE, 0.95));
    g.addColorStop(1, rgba(EYE, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (b.core.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = b.core.flash * 0.6;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, 0, 60, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  },

  phases: [
    {
      name: '結界・二門',
      reading: 'けっかい・にもん',
      hp: 1000,
      attack(b, dt, game) {
        b.pat.t = (b.pat.t || 0) - dt;
        if (b.pat.t > 0) return;
        b.pat.n = (b.pat.n || 0) + 1;
        if (b.pat.n % 3 === 0) {
          b.pat.t = b.iv(1.5);
          P.aimed(b.x, b.y + 40, game.player, { n: 5 + game.diff.rank, spread: 0.6, speed: 250, r: 6 });
        } else {
          b.pat.t = b.iv(0.85);
          P.bloom(b.x, b.y, {
            petals: 9 + game.diff.rank, layers: 2, speed: 130,
            step: 60, offset: b.t * 0.9, color: P.FIXED, type: 'petal', r: 8,
          });
        }
      },
    },
    {
      name: '狛狼・双牙',
      reading: 'こまろう・そうが',
      hp: 1250,
      spell: true,
      time: 32,
      attack(b, dt, game) {
        b.pat.t = (b.pat.t || 0) - dt;
        b.pat.laser = (b.pat.laser || 0) - dt;
        if (b.pat.laser <= 0) {
          b.pat.laser = b.iv(3.4);
          const base = Math.atan2(game.player.y - b.y, game.player.x - b.x);
          // one sweeping fang instead of two on the easiest setting
          const beams = Math.max(1, 2 + game.diff.laserCount);
          for (let i = 0; i < beams; i++) {
            const side = beams === 1 ? 0 : (i === 0 ? -0.5 : 0.5);
            b.addLaser(base + side, {
              spin: (i === 0 ? 0.42 : -0.42), warn: 0.85, fire: 1.5, width: 22,
            });
          }
        }
        if (b.pat.t > 0) return;
        b.pat.t = b.iv(0.5);
        P.wall(b.y + 40, PF.w, {
          n: 20 + game.diff.rank * 3, gap: 3, speed: 165 + game.diff.rank * 18,
          color: P.FIXED2, r: 7,
        });
      },
    },
  ],
};

/** 阿羅神・零 — the gate keeper of the corruption. Three phases, two arms. */
export const ARAGAMI = {
  name: '阿羅神・零  ARAGAMI-ZERO',
  coreR: 66,
  homeY: 210,
  driftX: 158,
  driftSpeed: 0.38,
  driftY: 22,
  score: 200000,
  deathTime: 4.4,
  arms: true,
  armX: 152,
  armY: 22,
  armR: 48,
  armHp: 700,

  draw(ctx, b) {
    const rot = b.t * 0.32;

    // ---- halo: a defiled shrine ring, with paper streamers (紙垂)
    ctx.save();
    ctx.rotate(-rot * 0.55);
    ctx.strokeStyle = rgba(ROT_DIM, 0.55);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 168, 0, TAU);
    ctx.stroke();
    ringTicks(ctx, 150, 32, 14, ROT_DIM, 0.45);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -152);
      ctx.fillStyle = rgba('#e6dccb', 0.30);
      // folded paper strip
      ctx.beginPath();
      ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.lineTo(6, 22);
      ctx.lineTo(-2, 22); ctx.lineTo(-2, 40); ctx.lineTo(-11, 40);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(rot);
    ringTicks(ctx, 112, 12, 30, ROT, 0.75);
    ctx.strokeStyle = rgba(ROT, 0.42);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // ---- arms: long blade wings with a hot edge
    for (const [key, sx] of [['armL', -1], ['armR', 1]]) {
      const part = b[key];
      if (!part || !part.alive) {
        ctx.save();
        ctx.translate(sx * 108, ARAGAMI.armY);
        ctx.fillStyle = '#0b0d17';
        ctx.strokeStyle = rgba('#ff6a8a', 0.35);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -26); ctx.lineTo(22 * sx, -8);
        ctx.lineTo(16 * sx, 20); ctx.lineTo(-4, 26);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
        continue;
      }
      const hpk = clamp(part.hp / part.maxHp, 0, 1);
      // strut, so the wing reads as attached rather than floating
      ctx.save();
      ctx.fillStyle = '#101324';
      ctx.strokeStyle = PLATE_HI;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(sx > 0 ? 70 : -ARAGAMI.armX, ARAGAMI.armY - 9, ARAGAMI.armX - 70, 18);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(sx * ARAGAMI.armX, ARAGAMI.armY);
      ctx.rotate(sx * Math.sin(b.t * 0.9) * 0.14);

      // three stacked plates give the wing depth without any texture
      const plates = [
        { pts: [[-52, -66], [46, -34], [58, 30], [10, 74], [-44, 28]], fill: PLATE },
        { pts: [[-34, -46], [34, -22], [42, 22], [4, 54], [-30, 18]], fill: '#1c2038' },
        { pts: [[-18, -26], [20, -12], [24, 14], [0, 32], [-16, 10]], fill: '#0d101c' },
      ];
      for (const pl of plates) {
        ctx.beginPath();
        ctx.moveTo(pl.pts[0][0] * sx, pl.pts[0][1]);
        for (let i = 1; i < pl.pts.length; i++) ctx.lineTo(pl.pts[i][0] * sx, pl.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = pl.fill;
        ctx.fill();
        ctx.strokeStyle = PLATE_HI;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.strokeStyle = rgba('#ff6a8a', 0.35 + 0.55 * hpk);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(46 * sx, -34);
      ctx.lineTo(58 * sx, 30);
      ctx.stroke();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34);
      g.addColorStop(0, rgba(ROT, 0.7 * hpk + 0.12));
      g.addColorStop(1, rgba(ROT, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, TAU);
      ctx.fill();
      ctx.restore();

      if (part.flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = part.flash * 0.55;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(0, 0, 48, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---- shimenawa: braided bar slung under the body
    ctx.save();
    ctx.translate(0, 84);
    ctx.fillStyle = '#171a28';
    ctx.strokeStyle = PLATE_HI;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-124, -12); ctx.lineTo(124, -12);
    ctx.lineTo(104, 14); ctx.lineTo(-104, 14);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = rgba(ROT_DIM, 0.8);
    ctx.lineWidth = 2;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 22 - 8, -12);
      ctx.lineTo(i * 22 + 8, 14);
      ctx.stroke();
    }
    ctx.fillStyle = rgba('#e6dccb', 0.4);
    for (let i = -3; i <= 3; i++) {
      const sway = Math.sin(b.t * 1.6 + i) * 4;
      ctx.fillRect(i * 34 - 5 + sway, 14, 10, 28);
    }
    ctx.restore();

    // ---- shell: three concentric plate rings, rim-lit from above
    ctx.save();
    const shells = [
      { r0: 96, r1: 78, fill: PLATE, lw: 3 },
      { r0: 76, r1: 60, fill: '#1b1f36', lw: 2 },
      { r0: 58, r1: 46, fill: '#0e1120', lw: 2 },
    ];
    for (const s of shells) {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        const r = i % 2 === 0 ? s.r0 : s.r1;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = s.fill;
      ctx.fill();
      ctx.strokeStyle = PLATE_HI;
      ctx.lineWidth = s.lw;
      ctx.stroke();
    }
    // rim light along the upper edge only
    ctx.strokeStyle = rgba('#8fa0d8', 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 88, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // iris: opens one notch per phase
    const open = 0.34 + b.phaseIndex * 0.3;
    ctx.save();
    ctx.rotate(rot * 2.1);
    ctx.strokeStyle = ROT_DIM;
    ctx.lineWidth = 9;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.arc(0, 0, 40, a + open, a + TAU / 6 - open);
      ctx.stroke();
    }
    ctx.restore();

    // The eye must glow without erasing the silhouette it sits in.
    ctx.globalCompositeOperation = 'lighter';
    const eyeR = 22 + Math.sin(b.t * 5) * 2 + b.phaseIndex * 4;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, eyeR * 1.7);
    g.addColorStop(0, rgba('#ffd9c8', 0.85));
    g.addColorStop(0.3, rgba(EYE, 0.62));
    g.addColorStop(1, rgba(EYE, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, eyeR * 1.7, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, eyeR * 0.26, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (b.core.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = b.core.flash * 0.45;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  },

  onPhase(b, game, index) {
    if (index === 2) game.bg.setMood(2);
  },

  phases: [
    {
      name: '拡散・八門',
      reading: 'かくさん・はちもん',
      hp: 2100,
      attack(b, dt, game) {
        b.pat.t = (b.pat.t || 0) - dt;
        if (b.pat.t > 0) return;
        b.pat.n = (b.pat.n || 0) + 1;
        const r = game.diff.rank;
        if (b.pat.n % 4 === 0) {
          b.pat.t = b.iv(1.6);
          P.aimed(b.x, b.y + 50, game.player, { n: 3 + r, spread: 0.3, speed: 300 + r * 30, r: 7 });
        } else {
          b.pat.t = b.iv(0.62);
          P.bloom(b.x, b.y, {
            petals: 10 + r, layers: 3, speed: 120 + r * 15, step: 55,
            offset: b.pat.n * 0.38, color: P.FIXED, type: 'petal', r: 8,
          });
          for (const part of [b.armL, b.armR]) {
            if (part && part.alive) {
              P.aimed(part.x, part.y, game.player, { n: 1, speed: 260, r: 6, jitter: 0.16 });
            }
          }
        }
      },
    },
    {
      name: '刃翼・千裂斬',
      reading: 'じんよく・せんれつざん',
      hp: 2350,
      spell: true,
      time: 42,
      attack(b, dt, game) {
        const r = game.diff.rank;
        b.pat.laser = (b.pat.laser || 0) - dt;
        b.pat.t = (b.pat.t || 0) - dt;
        if (b.pat.laser <= 0) {
          b.pat.laser = b.iv(3.1 - r * 0.25);
          const base = rng.range(0, TAU);
          const arms = Math.max(2, 3 + r + game.diff.laserCount);
          for (let i = 0; i < arms; i++) {
            b.addLaser(base + (i / arms) * TAU, {
              spin: (i % 2 ? 1 : -1) * (0.34 + r * 0.05),
              warn: 0.9, fire: 1.9, width: 20, color: '#ff6a8a',
            });
          }
        }
        if (b.pat.t <= 0) {
          b.pat.t = b.iv(0.34);
          P.arc(b.x, b.y + 40, Math.PI / 2, {
            n: 7 + r * 2, spread: 1.5, speed: 200 + r * 20, r: 6, color: P.FIXED2,
          });
        }
      },
    },
    {
      name: '終焉・虚無崩落',
      reading: 'しゅうえん・きょむほうらく',
      hp: 2650,
      spell: true,
      time: 48,
      attack(b, dt, game) {
        const r = game.diff.rank;
        b.pat.t = (b.pat.t || 0) - dt;
        b.pat.slow = (b.pat.slow || 0) - dt;
        if (b.pat.t <= 0) {
          b.pat.t = b.iv(0.9 - r * 0.06);
          b.pat.n = (b.pat.n || 0) + 1;
          P.ring(b.x, b.y, {
            n: 22 + r * 4, speed: 90, offset: b.pat.n * 0.21,
            r: 7, color: P.FIXED, accel: 150,
          });
          P.ring(b.x, b.y, {
            n: 14 + r * 2, speed: 250, offset: -b.pat.n * 0.31,
            r: 6, color: P.FIXED2, delay: 0.2,
          });
        }
        if (b.pat.slow <= 0) {
          b.pat.slow = b.iv(2.6);
          P.delayedAim(b.x, b.y, game.player, { n: 10 + r * 3, speed: 430 + r * 40, hold: 0.9 });
        }
      },
    },
  ],
};
