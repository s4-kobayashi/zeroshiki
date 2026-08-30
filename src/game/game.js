import { PF, VIEW, C, rgba } from '../ui/theme.js';
import { clamp, TAU, angleDelta } from '../core/math.js';
import { rng } from '../core/rng.js';
import { input } from '../core/input.js';
import { camera } from '../fx/camera.js';
import * as fx from '../fx/particles.js';
import { Background } from '../fx/background.js';
import { audio } from '../audio/audio.js';

import {
  playerBullets, enemyBullets, firePlayer, updateBullets,
  drawPlayerBullets, drawEnemyBullets, defuseEnemyBullets, clearAllBullets,
} from './bullets.js';
import { EnemyField } from './enemies.js';
import * as items from './items.js';
import { Player, HITBOX_R, GRAZE_R } from './player.js';
import { getChar } from './characters.js';
import { Stage1 } from './stage1.js';
import { Cutin } from '../fx/cutin.js';
import { Dialogue } from '../ui/dialogue.js';
import { updateDelayed } from './patterns.js';

/**
 * `bulletScale` slows enemy fire, `hitFactor` decides how much of a bullet's
 * own radius counts toward a collision, `deathbomb` is the window to cancel a
 * hit with a spell. Together they are what actually separates the difficulties —
 * `rank` only thins the patterns a little.
 *
 * The boss group is separate because a boss applies pressure the road never
 * does: sweeping lasers with a fixed telegraph. `laserWarn` lengthens that
 * telegraph, `laserWidth` scales the beam (visual and hit area together, so the
 * drawing never lies), `laserCount` adds or removes simultaneous beams and
 * `bossFireScale` stretches the interval between every boss volley.
 */
export const DIFFICULTY = {
  easy: {
    key: 'easy', label: 'EASY', ja: '簡単', rank: 0,
    lives: 5, hpScale: 0.70, bulletScale: 0.68, hitFactor: 0.45,
    gaugeGain: 1.55, deathbomb: 0.40, startPower: 10,
    bossFireScale: 1.35, laserWarn: 1.7, laserWidth: 0.65, laserCount: -1,
  },
  normal: {
    key: 'normal', label: 'NORMAL', ja: '標準', rank: 1,
    lives: 3, hpScale: 1, bulletScale: 1, hitFactor: 0.72,
    gaugeGain: 1, deathbomb: 0.22, startPower: 0,
    bossFireScale: 1, laserWarn: 1, laserWidth: 1, laserCount: 0,
  },
  hard: {
    key: 'hard', label: 'HARD', ja: '修羅', rank: 2,
    lives: 2, hpScale: 1.22, bulletScale: 1.12, hitFactor: 0.8,
    gaugeGain: 0.85, deathbomb: 0.18, startPower: 0,
    bossFireScale: 0.92, laserWarn: 0.9, laserWidth: 1.05, laserCount: 0,
  },
};

// Tuned so a clean run reaches LV2 in the first wave, LV3 by the mid-boss and
// LV4 during the second road section — full power exactly when the boss arrives.
const POWER_STEPS = [0, 10, 24, 42];
const POWER_MAX = 56;
const CHAIN_TIERS = [0, 4, 10, 18, 28, 40, 55, 75];

export class Game {
  constructor(G, { team, difficulty = 'normal' } = {}) {
    this.G = G;
    this.assets = G.assets;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;

    this.player = new Player(team, G.assets);
    this.field = new EnemyField();
    this.bg = new Background();
    this.cutin = new Cutin(G.assets, G.manifest);
    this.dialogue = new Dialogue(G.assets);
    this.stage = new Stage1(this);

    this.score = 0;
    this.displayScore = 0;
    this.power = this.diff.startPower;
    this.graze = 0;
    this.chain = 0;
    this.chainTimer = 0;
    this.bestChain = 0;
    this.gauge = 0;
    this.lives = this.diff.lives;
    this.misses = 0;
    this.spellsUsed = 0;
    this.time = 0;
    this.boss = null;

    this.pendingDeath = 0;
    this.state = 'play';        // play | gameover | clear
    this.resultAt = 0;
    this.paused = false;
    this.enemyTimeScale = 1;
    this._frameBulletScale = 1;
    this.autopilot = false;
    this.godmode = false;
    this.hitStats = { shots: 0 };

    camera.reset();
    camera.reducedMotion = G.reducedMotion;
    clearAllBullets();
    fx.clear();
    items.clear();

    this.api = this._makeApi();
  }

  /* ------------------------------------------------------------- accessors */
  get level() {
    let lv = 1;
    for (let i = 0; i < POWER_STEPS.length; i++) if (this.power >= POWER_STEPS[i]) lv = i + 1;
    return lv;
  }

  get multiplier() {
    let m = 1;
    for (let i = 0; i < CHAIN_TIERS.length; i++) if (this.chain >= CHAIN_TIERS[i]) m = i + 1;
    return m;
  }

  addScore(n) { this.score += Math.round(n); }

  addGauge(v) {
    if (this.player.spelling) return;
    this.gauge = clamp(this.gauge + v * this.diff.gaugeGain, 0, 1);
  }

  /* -------------------------------------------------------------- weapon API */
  _makeApi() {
    const g = this;
    const p = this.player;
    return {
      dt: 1 / 60,
      width: PF.w,
      height: PF.h,
      camera,
      get level() { return g.level; },
      get slow() { return g.player.slow; },
      get rank() { return g.diff.rank; },

      fire(o) { g.hitStats.shots++; return firePlayer(o); },
      nearest(x, y) { return g.boss && g.boss.active ? g.boss.aimTarget() : g.field.nearest(x, y); },
      score(n) { g.addScore(n * g.multiplier); },
      refundGauge(f) { g.gauge = clamp(g.gauge + f, 0, 1); },

      damageArea(x, y, r, dmg) { g.damageArea(x, y, r, dmg); },
      damageColumn(x, w, dmg) { g.damageColumn(x, w, dmg); },
      damageArc(x, y, r, center, spread, dmg) { g.damageArc(x, y, r, center, spread, dmg); },
      damageAll(dmg) { g.damageArea(PF.w / 2, PF.h / 2, 2000, dmg); },

      defuse(x, y, r) { return g.defuse(x, y, r); },
      defuseCone(x, y, r, center, spread) { return g.defuse(x, y, r, center, spread); },
      defuseColumn(x, w) { return g.defuseColumn(x, w); },
      reflect(x, y, r, center, spread, color) { return g.reflect(x, y, r, center, spread, color); },
      dragBullets(x, y, r, scale) { g.dragBullets(x, y, r, scale); },
      globalBulletScale(s) { g._frameBulletScale = Math.min(g._frameBulletScale, s); },

      fx: {
        burst: fx.burst, shock: fx.shock, petal: fx.petal,
        slash: fx.slash, crossSlash: fx.crossSlash, spawn: fx.spawn,
      },

      onSwap(char) { g.onSwap(char); },
      onSpell(char) { g.onSpell(char); },
      onDeath() { g.onDeath(); },
      onRespawnReady() { g.onRespawnReady(); },
    };
  }

  /* --------------------------------------------------------------- field ops */
  eachEnemy(fn) {
    for (const e of this.field.list) if (e.alive) fn(e);
    if (this.boss && this.boss.active) this.boss.eachPart(fn);
  }

  damageArea(x, y, r, dmg) {
    const r2 = r * r;
    this.eachEnemy((e) => {
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < r2 + e.r * e.r) this.hitEnemy(e, dmg, e.x, e.y);
    });
  }

  damageColumn(x, w, dmg) {
    const half = w / 2;
    this.eachEnemy((e) => {
      if (Math.abs(e.x - x) < half + e.r) this.hitEnemy(e, dmg, e.x, e.y);
    });
  }

  damageArc(x, y, r, center, spread, dmg) {
    const r2 = (r) ** 2;
    this.eachEnemy((e) => {
      const dx = e.x - x;
      const dy = e.y - y;
      if (dx * dx + dy * dy > r2 + e.r * e.r) return;
      const a = Math.atan2(dy, dx);
      if (Math.abs(angleDelta(center, a)) < spread) this.hitEnemy(e, dmg, e.x, e.y);
    });
  }

  defuse(x, y, r, center = null, spread = 0) {
    const r2 = r * r;
    let n = 0;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      if (b.harmless) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      if (dx * dx + dy * dy > r2) continue;
      if (center !== null) {
        const a = Math.atan2(dy, dx);
        if (Math.abs(angleDelta(center, a)) > spread) continue;
      }
      this._convert(b);
      n++;
    }
    return n;
  }

  defuseColumn(x, w) {
    const half = w / 2;
    let n = 0;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      if (b.harmless || Math.abs(b.x - x) > half) continue;
      this._convert(b);
      n++;
    }
    return n;
  }

  _convert(b) {
    b.harmless = true;
    b.vx *= 0.2;
    b.vy *= 0.2;
    this.addScore(12 * this.multiplier);
    if (rng.next() < 0.16) items.drop('point', b.x, b.y);
    fx.spawn({ x: b.x, y: b.y, life: 0.32, r: 5, color: '#d9a441', type: 'orb', drag: 0.9 });
  }

  reflect(x, y, r, center, spread, color) {
    const r2 = r * r;
    let n = 0;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      if (b.harmless) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      if (dx * dx + dy * dy > r2) continue;
      const a = Math.atan2(dy, dx);
      if (Math.abs(angleDelta(center, a)) > spread) continue;
      const tgt = this.api.nearest(b.x, b.y);
      const ta = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : -Math.PI / 2;
      firePlayer({
        x: b.x, y: b.y, vx: Math.cos(ta) * 780, vy: Math.sin(ta) * 780,
        r: b.r + 1, dmg: 3.2, type: 'pellet', color, maxLife: 1.6, hits: 2,
      });
      fx.shock(b.x, b.y, { color, r: 3, r2: 26, life: 0.2, width: 2 });
      enemyBullets.removeAt(i--);
      n++;
    }
    return n;
  }

  dragBullets(x, y, r, scale) {
    const r2 = r * r;
    const k = Math.pow(scale, this.api.dt * 8);
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      if (b.harmless) continue;
      if ((b.x - x) ** 2 + (b.y - y) ** 2 > r2) continue;
      b.vx *= k;
      b.vy *= k;
    }
  }

  /* ------------------------------------------------------------------ damage */
  hitEnemy(e, dmg, x, y) {
    if (!e.alive) return;
    // Boss parts own their own damage rules (phase pools, part destruction).
    if (e.onHit) { e.onHit(dmg, x, y, this); return; }
    e.hp -= dmg;
    e.flash = Math.min(1, e.flash + 0.5);
    this.addGauge(dmg * 0.00085);
    if (e.hp <= 0) this.killEnemy(e, x, y);
  }

  killEnemy(e, x, y) {
    if (!e.alive) return;
    e.alive = false;
    this.chain++;
    this.chainTimer = 1.25;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.addScore(e.score * this.multiplier);
    this.addGauge(0.010);

    const big = e.r > 34;
    fx.burst(e.x, e.y, {
      n: big ? 34 : 16, color: big ? '#ffd6a0' : '#ffe6c0',
      speed: big ? 460 : 300, life: big ? 0.75 : 0.5, r: big ? 4 : 2.6,
    });
    fx.shock(e.x, e.y, { color: '#ffffff', r: e.r * 0.5, r2: e.r * (big ? 7 : 4), life: big ? 0.5 : 0.32, width: big ? 5 : 3 });
    for (let i = 0; i < (big ? 10 : 3); i++) {
      fx.spawn({
        x: e.x, y: e.y, vx: rng.range(-160, 160), vy: rng.range(-160, 160),
        life: rng.range(0.5, 1.1), r: rng.range(8, 22), color: '#2a1c3a', type: 'smoke', drag: 0.9,
      });
    }
    camera.shake(big ? 0.42 : 0.11);
    if (big) camera.freeze(0.05);
    audio.play(big ? 'bigkill' : 'kill');
    if (!e.noDrop) items.payout(e, e.x, e.y, this.diff.rank === 0 ? 1.2 : 1);
    if (e.onDeath) e.onDeath(e, this);
  }

  /** Non-bullet hazards (boss lasers, contact) route here. */
  hurtPlayer() {
    const p = this.player;
    if (!p.alive || p.invulnerable || this.godmode || this.pendingDeath > 0) return;
    this.pendingDeath = this.diff.deathbomb;
    p.invuln = Math.max(p.invuln, this.diff.deathbomb);
    camera.freeze(0.09);
    camera.slow(0.25, this.diff.deathbomb);
  }

  /* ------------------------------------------------------------------ events */
  onSwap(char) {
    audio.play('swap');
    camera.shake(0.24);
    camera.flash(char.colors.primary, 0.2, 0.35);
    const n = defuseEnemyBullets((b) => {
      if (rng.next() < 0.3) items.drop('point', b.x, b.y);
    });
    this.addScore(n * 30 * this.multiplier);
    fx.shock(this.player.x, this.player.y, { color: char.colors.primary, r: 20, r2: 520, life: 0.5, width: 5 });
    this.dialogue.bark(char, 'swap');
  }

  onSpell(char) {
    this.gauge = 0;
    this.spellsUsed++;
    audio.play('bomb');
    this.cutin.play(char);
    camera.freeze(0.14);
    camera.slow(0.35, 0.5);
    camera.flash('#ffffff', 0.24, 0.7);
    defuseEnemyBullets();
    this.dialogue.bark(char, 'bomb');
  }

  onDeath() {
    this.misses++;
    this.lives--;
    this.chain = 0;
    this.power = Math.max(0, this.power - 18);
    audio.play('miss');
    camera.shake(0.9);
    camera.freeze(0.16);
    camera.slow(0.3, 0.7);
    camera.flash('#ff5a4a', 0.5, 0.6);
    fx.burst(this.player.x, this.player.y, { n: 48, color: '#ffd6a0', speed: 520, life: 0.9, r: 4 });
    fx.shock(this.player.x, this.player.y, { color: '#ff5a4a', r: 10, r2: 420, life: 0.7, width: 6 });
    defuseEnemyBullets();
    for (let i = 0; i < 5; i++) items.drop('power', this.player.x, this.player.y);
  }

  onRespawnReady() {
    if (this.lives < 0) {
      if (this.state === 'play') {
        this.state = 'gameover';
        this.resultAt = 2.2;
        audio.stopMusic();
      }
      return;
    }
    this.player.respawn();
  }

  /* ------------------------------------------------------------------ update */
  update(rawDt) {
    camera.reducedMotion = this.G.reducedMotion;
    camera.update(rawDt);
    this.cutin.update(rawDt);

    if (input.pressed('pause') && this.state === 'play') {
      this.paused = !this.paused;
      audio.play('ui');
    }
    if (this.paused) return;

    const dt = camera.timeStep(rawDt) || 0;
    if (dt <= 0) { this.displayScore += (this.score - this.displayScore) * 0.2; return; }

    this.time += dt;
    this.api.dt = dt;
    this._frameBulletScale = 1;

    this.bg.update(dt);
    this.dialogue.update(dt);

    if (this.state === 'play') {
      if (this.autopilot) this._autopilot(dt);
      this._handleBomb();
      this.player.update(dt, input, this.api);
      this.stage.update(dt);
      if (this.boss) this.boss.update(dt, this);
      this.field.update(dt, {
        player: this.player, rank: this.diff.rank, dt,
        spawn: (k, x, y, o) => this.field.spawn(k, x, y, { ...o, hpScale: this.diff.hpScale }),
      });
    } else {
      this.player.update(dt, { down: () => false, pressed: () => false, axisX: () => 0, axisY: () => 0 }, this.api);
      // the clear sequence is stage script too: silhouette, banter, STAGE 2 tease
      if (this.state === 'clear') this.stage.update(dt);
      if (this.boss) this.boss.update(dt, this);
      this.field.update(dt, { player: this.player, rank: this.diff.rank, dt, spawn: () => {} });
      this.resultAt -= dt;
    }

    // Difficulty slows enemy fire here rather than at every spawn site, so one
    // number covers every pattern in the stage and the boss alike.
    const eScale = this._frameBulletScale * this.diff.bulletScale * (this.state === 'play' ? 1 : 0.4);
    updateBullets(dt, eScale);
    updateDelayed(enemyBullets, dt * eScale, this.player);
    fx.update(dt);
    items.update(dt, this.player, (it) => this.collect(it));

    this._collide(dt);

    if (this.chainTimer > 0) {
      this.chainTimer -= dt;
      if (this.chainTimer <= 0) this.chain = 0;
    }
    this.displayScore += (this.score - this.displayScore) * Math.min(1, dt * 9);

    audio.tick();
  }

  /**
   * A hit does not kill immediately: for diff.deathbomb seconds the pilot can
   * still spend a full gauge to cancel it. That window is what makes dying feel
   * like a decision rather than an accident.
   */
  _handleBomb() {
    const p = this.player;
    if (this.pendingDeath > 0) {
      this.pendingDeath -= this.api.dt;
      if (input.pressed('bomb') && this.gauge >= 1) {
        this.pendingDeath = 0;
        p.startSpell(this.api);
        this.addScore(3000);
        this.dialogue.toast('DEATH BOMB +3000');
        return;
      }
      if (this.pendingDeath <= 0) {
        p.alive = false;
        p.deathTimer = 1.15;
        p.invuln = 0;
        this.onDeath();
      }
      return;
    }
    if (input.pressed('bomb') && this.gauge >= 1 && !p.spelling && p.alive) p.startSpell(this.api);
  }

  /* -------------------------------------------------------------- collisions */
  _collide(dt) {
    const p = this.player;

    // player shots -> enemies
    for (let i = 0; i < playerBullets.count; i++) {
      const b = playerBullets.items[i];
      let consumed = false;
      for (const e of this.field.list) {
        if (!e.alive) continue;
        const rr = e.r + b.r;
        if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > rr * rr) continue;
        this.hitEnemy(e, b.dmg, b.x, b.y);
        fx.spawn({ x: b.x, y: b.y, vx: rng.range(-60, 60), vy: rng.range(-90, 30), life: 0.16, r: 3, color: b.color, type: 'orb' });
        audio.play('hit');
        if (--b.hits <= 0) { consumed = true; break; }
      }
      if (!consumed && this.boss && this.boss.active) {
        const part = this.boss.hitTest(b.x, b.y, b.r);
        if (part) {
          this.hitEnemy(part, b.dmg, b.x, b.y);
          fx.spawn({ x: b.x, y: b.y, vx: rng.range(-60, 60), vy: rng.range(-40, 60), life: 0.16, r: 3, color: b.color, type: 'orb' });
          audio.play('hit');
          if (--b.hits <= 0) consumed = true;
        }
      }
      if (consumed) { playerBullets.removeAt(i); i--; }
    }

    if (!p.alive || this.state !== 'play') return;

    // enemy shots -> player (+ graze)
    const gr2 = (GRAZE_R + 6) ** 2;
    for (let i = 0; i < enemyBullets.count; i++) {
      const b = enemyBullets.items[i];
      if (b.harmless || b.delay > 0) continue;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d2 = dx * dx + dy * dy;
      const hr = HITBOX_R + b.r * this.diff.hitFactor;
      if (d2 < hr * hr) {
        if (!p.invulnerable && !this.godmode) {
          this.pendingDeath = this.diff.deathbomb;
          p.invuln = Math.max(p.invuln, this.diff.deathbomb);
          camera.freeze(0.09);
          camera.slow(0.25, this.diff.deathbomb);
        }
        continue;
      }
      if (!b.grazed && d2 < gr2 + b.r * b.r) {
        b.grazed = true;
        this.graze++;
        this.addScore(50 * this.multiplier);
        this.addGauge(0.0045);
        audio.play('graze');
        fx.spawn({
          x: b.x, y: b.y, vx: -dx * 2, vy: -dy * 2, life: 0.28,
          r: 2.2, color: '#ffffff', type: 'spark', drag: 0.85,
        });
      }
    }

    // contact damage from bodies
    for (const e of this.field.list) {
      if (!e.alive) continue;
      const rr = e.r * 0.62 + HITBOX_R;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < rr * rr) {
        if (!p.invulnerable && !this.godmode) {
          this.pendingDeath = this.diff.deathbomb;
          p.invuln = Math.max(p.invuln, this.diff.deathbomb);
          camera.freeze(0.09);
        }
      }
    }
  }

  collect(it) {
    if (it.kind === 'power' || it.kind === 'bigpower') {
      const before = this.level;
      this.power = Math.min(POWER_MAX, this.power + (it.kind === 'bigpower' ? 8 : 1));
      if (this.level > before) {
        audio.play('power');
        camera.flash(this.player.char.colors.primary, 0.2, 0.3);
        this.dialogue.toast(`SHOT LEVEL ${this.level}`);
      } else {
        audio.play('item');
      }
      if (this.power >= POWER_MAX) this.addScore(120 * this.multiplier);
    } else if (it.kind === 'point') {
      // Collecting high up is worth much more — the reason to push forward.
      const height = 1 - clamp(this.player.y / PF.h, 0, 1);
      this.addScore(Math.round((160 + 640 * height) * this.multiplier));
      audio.play('item');
    } else if (it.kind === 'life') {
      this.lives++;
      audio.play('confirm');
      this.dialogue.toast('EXTEND');
    } else if (it.kind === 'gauge') {
      this.addGauge(0.34);
      audio.play('item');
    }
    fx.spawn({ x: it.x, y: it.y, life: 0.25, r: 4, color: '#ffffff', type: 'orb' });
  }

  /* ----------------------------------------------------------------- helpers */
  _autopilot(dt) {
    // Not a cheat mode: used by the verification pass to reach late stage states.
    const p = this.player;
    const tgt = this.api.nearest(p.x, p.y);
    const aimX = tgt ? tgt.x : PF.w / 2;
    let bestX = p.x;
    let danger = Infinity;
    for (let x = 40; x < PF.w - 40; x += 20) {
      let d = Math.abs(x - aimX) * 1e-5;   // stay under the target, all else equal
      for (let i = 0; i < enemyBullets.count; i++) {
        const b = enemyBullets.items[i];
        if (b.harmless || b.y > p.y + 60 || b.y < p.y - 320) continue;
        const dx = b.x + b.vx * 0.4 - x;
        const dy = b.y + b.vy * 0.4 - p.y;
        d += 1 / (dx * dx + dy * dy + 400);
      }
      if (d < danger) { danger = d; bestX = x; }
    }
    p.x += clamp(bestX - p.x, -260 * dt, 260 * dt);
    p.y += clamp(PF.h - 140 - p.y, -200 * dt, 200 * dt);
    this.player.char.fire(p, this.api);
    if (this.gauge >= 1 && (this.field.list.length > 6 || (this.boss && this.boss.active))) p.startSpell(this.api);
    if (p.switchCd <= 0 && this.boss && this.boss.active) p.swap(this.api);
  }

  /* -------------------------------------------------------------------- draw */
  draw(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(PF.x, PF.y, PF.w, PF.h);
    ctx.clip();
    ctx.translate(PF.x, PF.y);

    camera.begin(ctx, PF);
    this.bg.draw(ctx);
    if (this.boss) this.boss.drawBack(ctx);

    items.drawCollectLine(ctx, this.time);
    this.field.draw(ctx);
    if (this.boss) this.boss.draw(ctx);

    drawPlayerBullets(ctx);
    this.player.draw(ctx);
    fx.draw(ctx);
    drawEnemyBullets(ctx);
    items.draw(ctx);
    // topmost in the playfield: nothing is allowed to cover the hitbox marker
    this.player.drawHitbox(ctx);
    camera.end(ctx);

    camera.drawFlash(ctx, PF);
    this.stage.drawOverlay(ctx);
    if (this.boss) this.boss.drawOverlay(ctx);
    this.dialogue.draw(ctx);
    ctx.restore();
  }

  /** Drawn after the HUD: a spell cut-in owns the whole screen, panel included. */
  drawTop(ctx) {
    this.cutin.draw(ctx);
  }
}
