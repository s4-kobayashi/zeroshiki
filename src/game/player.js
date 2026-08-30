import { PF, C, rgba } from '../ui/theme.js';
import { clamp, TAU, damp } from '../core/math.js';
import { getChar } from './characters.js';
import { camera } from '../fx/camera.js';
import * as fx from '../fx/particles.js';

export const HITBOX_R = 3;
export const GRAZE_R = 24;
const EDGE = 22;

export class Player {
  constructor(team, assets) {
    this.team = team.slice();
    this.assets = assets;
    this.index = 0;
    this.char = getChar(this.team[0]);

    this.x = PF.w / 2;
    this.y = PF.h - 130;
    this.vx = 0;
    this.vy = 0;
    this.tilt = 0;

    this.slow = false;
    this.alive = true;
    this.invuln = 2.2;
    this.switchCd = 0;
    this.switchAnim = 0;
    this.deathTimer = 0;

    this.spellTime = 0;
    this.spellChar = null;

    this.t = { main: 0, sub: 0, barrier: 0, spell: 0 };
    this.drones = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    this.orbit = 0;
    this.bladePhase = 0;
    this.engine = 0;
    this.age = 0;   // drives the hitbox marker, independent of wall-clock time
  }

  get spelling() { return this.spellTime > 0; }
  get invulnerable() { return this.invuln > 0 || this.spellTime > 0 || !this.alive; }

  charAt(i) { return getChar(this.team[i]); }

  /** Cycle to the next pilot. Returns the new character, or null if refused. */
  swap(api) {
    if (this.team.length < 2 || this.switchCd > 0 || !this.alive || this.spelling) return null;
    this.index = (this.index + 1) % this.team.length;
    this.char = getChar(this.team[this.index]);
    this.switchCd = 6;
    this.switchAnim = 1;
    this.invuln = Math.max(this.invuln, 0.7);
    this.t.main = this.t.sub = this.t.barrier = 0;
    api.onSwap(this.char);
    return this.char;
  }

  startSpell(api) {
    if (this.spelling || !this.alive) return false;
    this.spellChar = this.char;
    this.spellTime = this.char.spell.duration;
    this.t.spell = 0;
    this.invuln = Math.max(this.invuln, this.char.spell.duration + 0.8);
    api.onSpell(this.char);
    return true;
  }

  respawn() {
    this.alive = true;
    this.invuln = 2.6;
    this.x = PF.w / 2;
    this.y = PF.h - 130;
    this.vx = this.vy = 0;
    this.switchCd = 0;
  }

  update(dt, input, api) {
    this.age += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.switchCd = Math.max(0, this.switchCd - dt);
    this.switchAnim = Math.max(0, this.switchAnim - dt * 2.4);
    for (const k in this.t) this.t[k] = Math.max(-1, this.t[k] - dt);

    if (!this.alive) {
      this.deathTimer -= dt;
      this.engine = damp(this.engine, 0, 0.1, dt);
      if (this.deathTimer <= 0) api.onRespawnReady();
      return;
    }

    this.slow = input.down('slow');
    const speed = this.slow ? this.char.stats.slow : this.char.stats.fast;
    let ax = input.axisX();
    let ay = input.axisY();
    if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }

    this.vx = ax * speed;
    this.vy = ay * speed;
    this.x = clamp(this.x + this.vx * dt, EDGE, PF.w - EDGE);
    this.y = clamp(this.y + this.vy * dt, EDGE + 12, PF.h - EDGE);
    this.tilt = damp(this.tilt, ax * 0.16, 0.07, dt);
    this.engine = damp(this.engine, this.slow ? 0.45 : 1, 0.08, dt);

    if (input.pressed('swap')) this.swap(api);

    // Spell overrides normal fire for its duration.
    if (this.spelling) {
      const elapsed = this.spellChar.spell.duration - this.spellTime;
      this.spellChar.spellRun(this, api, elapsed);
      this.spellTime -= dt;
      if (this.spellTime <= 0) {
        this.spellTime = 0;
        this.spellChar = null;
        this.invuln = Math.max(this.invuln, 0.6);
      }
      return;
    }

    if (input.down('shot')) this.char.fire(this, api);
    else {
      // Idle taper so releasing fire feels immediate but not abrupt.
      this.t.main = Math.max(this.t.main, 0);
      this.t.sub = Math.max(this.t.sub, 0);
    }

    if (this.engine > 0.1 && Math.random() < 0.55) {
      fx.spawn({
        x: this.x + (Math.random() - 0.5) * 14,
        y: this.y + 26,
        vx: (Math.random() - 0.5) * 30,
        vy: 150 + Math.random() * 120,
        life: 0.26, r: 2.4 + Math.random() * 1.6,
        color: this.char.colors.primary, type: 'orb', drag: 0.9,
      });
    }
  }

  /* ---------------------------------------------------------------- drawing */
  draw(ctx) {
    const img = this.assets[`sprite_${this.char.key}`];
    if (!img) return;
    const scale = this.char.stats.spriteScale;
    const w = img.width * scale;
    const h = img.height * scale;

    ctx.save();
    ctx.translate(this.x, this.y);

    // switch flourish: a hard scale/glow pop on the incoming pilot
    if (this.switchAnim > 0) {
      const k = this.switchAnim;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * 0.9;
      ctx.strokeStyle = this.char.colors.primary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30 + (1 - k) * 150, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // engine bloom under the machine
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(0, h * 0.30, 0, 0, h * 0.30, w * 0.7);
    gl.addColorStop(0, rgba(this.char.colors.primary, 0.55 * this.engine));
    gl.addColorStop(1, rgba(this.char.colors.primary, 0));
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(0, h * 0.30, w * 0.7, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.rotate(this.tilt * 0.7);
    const blink = this.invuln > 0 && !this.spelling ? 0.45 + 0.55 * Math.abs(Math.sin(this.invuln * 22)) : 1;
    ctx.globalAlpha = blink;
    ctx.drawImage(img, -w / 2, -h * 0.56, w, h);
    // additive re-pass: lifts the machine off a dark background without a halo
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = blink * 0.22;
    ctx.drawImage(img, -w / 2, -h * 0.56, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.restore();

    // twin blades (kakyoin only draws them, but the slots always exist)
    if (this.char.key === 'kakyoin') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const d of this.drones) {
        const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, 26);
        g.addColorStop(0, rgba(this.char.colors.bullet, 0.9));
        g.addColorStop(1, rgba(this.char.colors.bullet, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 26, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

  }

  /**
   * The hitbox marker. Drawn last of everything in the playfield, so a bullet
   * passing over the machine can never hide the one spot that actually matters.
   *
   * Honesty rule: the solid white disc is exactly HITBOX_R. Everything larger —
   * halo, ticks, focus ring — is a locator and is drawn as an outline or a
   * gradient so it can never be mistaken for the hit area itself.
   */
  drawHitbox(ctx) {
    if (!this.alive) return;
    const col = this.char.colors;
    const inv = this.invulnerable;
    const focus = this.slow;
    // Reduced motion keeps the marker fully visible but stops it animating.
    const still = camera.reducedMotion;
    const t = still ? 0 : this.age;
    const pulse = still ? 0.6 : 0.5 + 0.5 * Math.sin(this.age * 5.5);
    const tint = inv ? '#9aa0b8' : col.bullet;

    ctx.save();
    ctx.translate(this.x, this.y);

    /**
     * Every locator line is stroked twice: a dark casing first, the bright
     * colour on top. A single-colour line disappears the moment it crosses the
     * pilot's own white-and-gold artwork, which is exactly where it is needed.
     */
    const twoTone = (build, w, color) => {
      ctx.lineWidth = w + 2.4;
      ctx.strokeStyle = 'rgba(4,5,12,0.85)';
      build();
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      build();
      ctx.stroke();
    };

    // 1. graze ring — real information, not decoration: bullets inside this
    //    circle are being grazed. Doubles as a large, always-findable locator.
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -t * 12;
    twoTone(
      () => { ctx.beginPath(); ctx.arc(0, 0, GRAZE_R, 0, TAU); },
      1.4,
      rgba(tint, (focus ? 0.85 : 0.6) * (inv ? 0.5 : 1)),
    );
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    // 2. locator halo
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const R = focus ? 20 : 16;
    const a = (focus ? 0.95 : 0.62) * (inv ? 0.4 : 1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, rgba(tint, a));
    g.addColorStop(0.4, rgba(tint, a * 0.42));
    g.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 3. crosshair ticks — white, so they never lose contrast against a bright
    //    sprite or an explosion the way a character-coloured tick would
    ctx.lineCap = 'round';
    const tickColor = `rgba(255,255,255,${(focus ? 1 : 0.92) * (inv ? 0.45 : 1)})`;
    const r0 = 11;
    const r1 = focus ? 20 : 17;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * TAU + (focus ? t * 0.8 : Math.PI / 4);
      twoTone(() => {
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
        ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      }, focus ? 2.4 : 2, tickColor);
    }

    // 4. dark plate so the core keeps contrast over a bright sky or an explosion
    ctx.fillStyle = 'rgba(5,6,13,0.88)';
    ctx.beginPath();
    ctx.arc(0, 0, HITBOX_R + 4.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.55 * (inv ? 0.5 : 1)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, HITBOX_R + 4.2, 0, TAU);
    ctx.stroke();

    if (inv) {
      // no hitbox right now: hollow grey ring instead of a solid core
      ctx.strokeStyle = 'rgba(154,160,184,0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, HITBOX_R, 0, TAU);
      ctx.stroke();
    } else {
      // 5. the actual hit area, 1:1 with HITBOX_R, ringed in the pilot's colour
      ctx.strokeStyle = rgba(col.primary, 0.95);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, HITBOX_R + 2.1, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, HITBOX_R, 0, TAU);
      ctx.fill();
      // a breathing bloom keeps the eye on it without inflating the hit area
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 + 0.4 * pulse;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, HITBOX_R + 1.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 6. focus ring — the sub-weapon indicator, kept clearly outside the core
    if (focus) {
      ctx.strokeStyle = rgba(col.bullet, 0.5 + 0.35 * pulse);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 34, t * 1.4, t * 1.4 + 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 34, t * 1.4 + Math.PI, t * 1.4 + Math.PI + 2.1);
      ctx.stroke();
    }

    ctx.restore();
  }
}
