import { PF, C, FONT, font, htext, vtext, rule, rgba } from '../ui/theme.js';
import { clamp, ease, TAU } from '../core/math.js';
import { rng } from '../core/rng.js';
import { Boss, GUARDIAN, ARAGAMI } from './boss.js';
import { audio } from '../audio/audio.js';
import { camera } from '../fx/camera.js';
import * as fx from '../fx/particles.js';
import * as items from './items.js';

/**
 * STAGE 1 「黎明、蒼穹を裂く」
 *
 * Phase machine rather than one absolute clock, because the mid-boss and boss
 * take as long as the player takes. Each phase owns its own cue list.
 */
export class Stage1 {
  constructor(game) {
    this.g = game;
    this.phase = '';
    this.t = 0;
    this.fired = new Set();
    this.warn = -1;
    this.warnText = '';
    this.chapter = { title: 'STAGE 1', sub: '黎明、蒼穹を裂く', t: 0 };
    this.clearT = -1;
    this.silhouette = -1;
    this.setPhase('intro');
  }

  setPhase(name) {
    this.phase = name;
    this.t = 0;
    this.fired.clear();
    const g = this.g;
    switch (name) {
      case 'intro':
        g.bg.setMood(0, true);
        g.bg.speed = 2.4;
        audio.setTrack('stage');
        this.chapter.t = 0;
        break;
      case 'roadA':
        g.bg.speed = 1.35;
        break;
      case 'midboss':
        g.bg.speed = 1.0;
        g.boss = new Boss(GUARDIAN, g, () => this.setPhase('roadC'));
        break;
      case 'roadC':
        g.boss = null;
        g.bg.setMood(1);
        g.bg.speed = 1.6;
        g.dialogue.script([[g.player.char, '防衛線、突破。……でも空の色が変わった。', 3.0]]);
        break;
      case 'calm':
        g.bg.setMood(1.6);
        g.bg.speed = 0.55;
        audio.setTrack('quiet');
        this.silhouette = 0;
        break;
      case 'boss':
        g.bg.setMood(2);
        g.bg.speed = 1.15;
        audio.setTrack('boss');
        this.silhouette = -1;
        g.boss = new Boss(ARAGAMI, g, () => this.setPhase('clear'));
        break;
      case 'clear':
        g.boss = null;
        g.bg.speed = 2.6;
        this.clearT = 0;
        audio.play('clear');
        g.state = 'clear';
        g.resultAt = 11.5;
        break;
      default:
        break;
    }
  }

  /** Fire a one-shot cue when the phase clock passes `at`. */
  at(t, id, fn) {
    if (this.t >= t && !this.fired.has(id)) {
      this.fired.add(id);
      fn();
    }
  }

  spawn(kind, x, y, opts) {
    return this.g.field.spawn(kind, x, y, { ...opts, hpScale: this.g.diff.hpScale });
  }

  /** n enemies across a horizontal span. */
  line(kind, n, x0, x1, y, opts = {}) {
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
      this.spawn(kind, x, y - i * (opts.stagger ?? 0), opts);
    }
  }

  update(dt) {
    this.t += dt;
    this.chapter.t += dt;
    if (this.warn >= 0) {
      this.warn += dt;
      if (this.warn > 3.0) this.warn = -1;
    }
    if (this.silhouette >= 0) this.silhouette += dt;
    if (this.clearT >= 0) this.clearT += dt;
    if (this.g.boss && this.g.boss.active) {
      audio.setIntensity(1 - this.g.boss.hpFrac);
    }
    const fn = this[`_${this.phase}`];
    if (fn) fn.call(this, dt);
  }

  /* ------------------------------------------------------------------ phases */
  _intro() {
    const g = this.g;
    this.at(0.4, 'line', () => {
      g.dialogue.script([[g.player.char, g.player.char.lines.start, 3.2]]);
    });
    this.at(2.2, 'slow', () => { g.bg.speed = 1.35; });
    this.at(4.0, 'go', () => this.setPhase('roadA'));
  }

  _roadA() {
    const W = PF.w;

    // --- opening popcorn: teaches the chain, costs nothing to learn
    this.at(0.5, 'a1', () => {
      for (let i = 0; i < 7; i++) {
        this.spawn('dart', 90 + i * 90, -30 - i * 26, { path: 'dive', vx: 0, vy: 300 });
      }
    });
    this.at(3.0, 'a2', () => {
      this.line('dart', 5, 60, 300, -30, { vy: 260, path: 'sine', stagger: 34 });
      this.line('dart', 5, W - 300, W - 60, -30, { vy: 260, path: 'sine', stagger: 34 });
    });
    this.at(6.2, 'a3', () => {
      this.spawn('weaver', -40, 150, { vx: 130, home: 150 });
      this.spawn('weaver', W + 40, 250, { vx: -130, home: 250 });
    });
    this.at(9.6, 'a4', () => {
      this.line('gunner', 3, 180, W - 180, -40, { vy: 190, holdAt: 1.0, hold: 2.6 });
    });
    this.at(13.4, 'a5', () => {
      for (let i = 0; i < 10; i++) {
        this.spawn('dart', 100 + (i % 5) * 130, -30 - i * 40, { path: 'dive', vy: 330, shoots: true, delay: 0.5 + i * 0.05 });
      }
    });
    this.at(17.6, 'a6', () => {
      for (let i = 0; i < 5; i++) {
        this.spawn('razor', -40, 120 + i * 40, { vx: 470, vy: 70 });
        this.spawn('razor', W + 40, 300 + i * 40, { vx: -470, vy: 70 });
      }
    });
    this.at(21.0, 'a7', () => {
      this.spawn('turret', W * 0.5, -50, { vy: 130 });
      this.line('dart', 4, 120, W - 120, -30, { vy: 280, path: 'dive' });
    });

    // --- escalation: two threats at once, and the first thing worth a bomb
    this.at(26.0, 'b1', () => {
      this.line('gunner', 4, 120, W - 120, -40, { vy: 200, holdAt: 0.9, hold: 3.0 });
    });
    this.at(30.4, 'b2', () => {
      this.spawn('weaver', -40, 130, { vx: 155, home: 130 });
      this.spawn('weaver', W + 40, 210, { vx: -155, home: 210 });
      this.line('dart', 6, 90, W - 90, -30, { vy: 300, path: 'dive' });
    });
    this.at(35.0, 'b3', () => {
      this.spawn('turret', W * 0.26, -50, { vy: 120, dir: 1 });
      this.spawn('turret', W * 0.74, -50, { vy: 120, dir: -1 });
    });
    this.at(41.0, 'b4', () => {
      this.spawn('carrier', W * 0.5, -70, { vy: 110 });
      for (let i = 0; i < 4; i++) this.spawn('razor', -40, 150 + i * 60, { vx: 440, vy: 40 });
    });
    this.at(48.0, 'warn', () => {
      this.warn = 0;
      this.warnText = '守護機 接近';
      audio.play('warn');
    });
    this.at(51.5, 'mid', () => this.setPhase('midboss'));
  }

  _midboss() {
    // the Boss object drives itself; it calls back into setPhase('roadC')
  }

  _roadC() {
    const W = PF.w;
    this.at(1.2, 'c1', () => {
      this.line('gunner', 5, 90, W - 90, -40, { vy: 210, holdAt: 0.8, hold: 2.4 });
    });
    this.at(5.4, 'c2', () => {
      this.spawn('weaver', -40, 120, { vx: 175, home: 120 });
      this.spawn('weaver', W + 40, 190, { vx: -175, home: 190 });
      this.spawn('weaver', -40, 260, { vx: 175, home: 260 });
      for (let i = 0; i < 8; i++) this.spawn('dart', 70 + i * 82, -30 - i * 22, { path: 'dive', vy: 340, shoots: true });
    });
    this.at(10.6, 'c3', () => {
      this.spawn('turret', W * 0.5, -50, { vy: 140, dir: 1 });
      for (let i = 0; i < 6; i++) this.spawn('razor', i % 2 ? -40 : W + 40, 140 + i * 46, { vx: i % 2 ? 480 : -480, vy: 60 });
    });
    this.at(15.4, 'c4', () => {
      this.spawn('carrier', W * 0.32, -70, { vy: 120 });
      this.spawn('carrier', W * 0.68, -140, { vy: 120 });
    });
    this.at(23.0, 'c5', () => {
      this.line('gunner', 6, 70, W - 70, -40, { vy: 230, holdAt: 0.7, hold: 2.0 });
      this.spawn('turret', W * 0.18, -50, { vy: 130, dir: -1 });
      this.spawn('turret', W * 0.82, -50, { vy: 130, dir: 1 });
    });
    this.at(30.0, 'calm', () => this.setPhase('calm'));
  }

  _calm() {
    const g = this.g;
    this.at(0.2, 'talk', () => {
      const t = g.player.team.map((k) => g.player.charAt(g.player.team.indexOf(k)));
      const a = g.player.char;
      const others = t.filter((c) => c.key !== a.key);
      const script = [[a, '……敵影が消えた。空が、静かすぎる。', 2.8]];
      if (others[0]) script.push([others[0], '違う。“これ”が近づいてるから、みんな逃げたんだ。', 3.0]);
      script.push([a, a.lines.boss, 3.4]);
      g.dialogue.script(script);
    });
    this.at(1.6, 'drop', () => {
      // one last refill before the wall
      for (let i = 0; i < 6; i++) items.drop('power', PF.w / 2 + (i - 2.5) * 40, PF.h * 0.4);
      items.drop('gauge', PF.w / 2, PF.h * 0.4);
    });
    this.at(9.0, 'warn', () => {
      this.warn = 0;
      this.warnText = '阿羅神・零  出現';
      audio.play('warn');
    });
    this.at(12.4, 'boss', () => this.setPhase('boss'));
  }

  _boss() {
    // driven by the Boss object
  }

  _clear() {
    const g = this.g;
    this.at(0.1, 'sky', () => { g.bg.setMood(0.9); });
    this.at(2.2, 'talk', () => {
      g.dialogue.script([[g.player.char, g.player.char.lines.clear, 3.4]]);
    });
    this.at(3.0, 'mothership', () => {
      this.silhouette = 0;
      audio.play('warn');
    });
    this.at(6.0, 'talk2', () => {
      const others = g.player.team
        .map((k, i) => g.player.charAt(i))
        .filter((c) => c.key !== g.player.char.key);
      if (others[0]) g.dialogue.script([[others[0], '……嘘でしょ。あれ、まだ“門”じゃない。', 3.2]]);
    });
  }

  /* ----------------------------------------------------------------- overlay */
  drawOverlay(ctx) {
    if (this.chapter.t < 5) this._drawChapter(ctx);
    if (this.warn >= 0) this._drawWarning(ctx);
    if (this.silhouette >= 0) this._drawSilhouette(ctx);
    if (this.clearT >= 0) this._drawClear(ctx);
  }

  _drawChapter(ctx) {
    const t = this.chapter.t;
    const a = Math.min(ease.outCubic(clamp(t / 0.7, 0, 1)), 1 - ease.inCubic(clamp((t - 3.6) / 1.4, 0, 1)));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const x = 46;
    const y = 96 + (1 - ease.outCubic(clamp(t / 0.9, 0, 1))) * 26;
    htext(ctx, this.chapter.title, x, y, { size: 13, weight: 700, color: C.gold, track: 7 });
    rule(ctx, x, y + 12, x + 168, y + 12, rgba(C.gold, 0.55));
    ctx.font = font(44, 800, FONT.display);
    ctx.fillStyle = C.washi;
    ctx.textAlign = 'left';
    ctx.fillText(this.chapter.sub, x, y + 66);
    ctx.restore();
  }

  _drawWarning(ctx) {
    const t = this.warn;
    const k = Math.min(ease.outQuint(clamp(t / 0.35, 0, 1)), 1 - ease.inCubic(clamp((t - 2.3) / 0.7, 0, 1)));
    if (k <= 0) return;
    const h = 96 * k;
    const cy = PF.h * 0.44;
    ctx.save();
    ctx.globalAlpha = 1;

    // hazard band with moving diagonal stripes
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, cy - h / 2, PF.w, h);
    ctx.clip();
    ctx.fillStyle = rgba('#0a0208', 0.9);
    ctx.fillRect(0, cy - h / 2, PF.w, h);
    ctx.fillStyle = rgba(C.vermilion, 0.16);
    const off = (t * 260) % 60;
    for (let x = -120; x < PF.w + 120; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x + off, cy - h / 2);
      ctx.lineTo(x + off + 28, cy - h / 2);
      ctx.lineTo(x + off - 12, cy + h / 2);
      ctx.lineTo(x + off - 40, cy + h / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = C.vermilion;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cy - h / 2); ctx.lineTo(PF.w, cy - h / 2);
    ctx.moveTo(0, cy + h / 2); ctx.lineTo(PF.w, cy + h / 2);
    ctx.stroke();

    const blink = 0.55 + 0.45 * Math.abs(Math.sin(t * 9));
    htext(ctx, 'WARNING', PF.w / 2, cy - 6, {
      size: 15, weight: 700, color: rgba(C.vermilion, blink), align: 'center', track: 10,
    });
    htext(ctx, this.warnText, PF.w / 2, cy + 28, {
      size: 27, weight: 700, color: C.washi, align: 'center', track: 6, family: FONT.display,
    });
    ctx.restore();
  }

  /** The thing STAGE 2 is about, seen once and never fought. */
  _drawSilhouette(ctx) {
    const t = this.silhouette;
    const k = ease.outCubic(clamp(t / 2.6, 0, 1));
    const a = clamp(t / 1.2, 0, 1) * 0.9;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(PF.w / 2, -260 + k * 300);
    ctx.fillStyle = '#05060c';
    ctx.strokeStyle = rgba('#6b4a8f', 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-460, 0);
    ctx.lineTo(-190, -84);
    ctx.lineTo(190, -84);
    ctx.lineTo(460, 0);
    ctx.lineTo(300, 96);
    ctx.lineTo(-300, 96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba('#ff3b2f', 0.55 + Math.sin(t * 3) * 0.2);
    for (let i = -5; i <= 5; i++) ctx.fillRect(i * 62 - 12, 40, 24, 5);
    ctx.restore();
  }

  _drawClear(ctx) {
    const t = this.clearT;
    const a = ease.outCubic(clamp((t - 0.6) / 0.9, 0, 1));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const cy = PF.h * 0.36;
    htext(ctx, 'STAGE 1 CLEAR', PF.w / 2, cy, {
      size: 40, weight: 800, color: C.washi, align: 'center', track: 6, family: FONT.display,
    });
    rule(ctx, PF.w / 2 - 190, cy + 18, PF.w / 2 + 190, cy + 18, rgba(C.gold, 0.7));
    if (t > 5.2) {
      ctx.globalAlpha = a * ease.outCubic(clamp((t - 5.2) / 0.8, 0, 1));
      htext(ctx, '── 次なる標的、確認。', PF.w / 2, cy + 58, {
        size: 18, color: C.gold, align: 'center', track: 4,
      });
      htext(ctx, 'STAGE 2 「墜ちてくる母艦」', PF.w / 2, cy + 92, {
        size: 24, weight: 700, color: C.washi, align: 'center', track: 3, family: FONT.display,
      });
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------- debug */
  jumpTo(target) {
    const names = ['intro', 'roadA', 'midboss', 'roadC', 'calm', 'boss', 'clear'];
    if (typeof target === 'string') {
      if (!names.includes(target)) return `unknown: ${target}`;
      this.setPhase(target);
      return target;
    }
    // numeric seconds along the stage-1 script
    if (target < 4) { this.setPhase('intro'); this.t = target; return 'intro'; }
    if (target < 52) { this.setPhase('roadA'); this.t = target - 4; return 'roadA'; }
    if (target < 90) { this.setPhase('midboss'); return 'midboss'; }
    if (target < 125) { this.setPhase('roadC'); this.t = target - 90; return 'roadC'; }
    if (target < 140) { this.setPhase('calm'); this.t = target - 125; return 'calm'; }
    if (target < 230) { this.setPhase('boss'); return 'boss'; }
    this.setPhase('clear');
    return 'clear';
  }
}
