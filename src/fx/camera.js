import { clamp, TAU } from '../core/math.js';
import { rng } from '../core/rng.js';

/**
 * Owns everything that bends time or space for feel:
 * trauma-based shake, hit-stop, slow motion and full-screen flashes.
 */
class Camera {
  constructor() {
    this.reset();
    this.reducedMotion = false;
  }

  reset() {
    this.trauma = 0;
    this.x = 0;
    this.y = 0;
    this.rot = 0;
    this.zoom = 1;
    this.zoomTarget = 1;
    this.hitstop = 0;
    this.slowTime = 0;
    this.slowScale = 1;
    this.flashes = [];
    this.t = 0;
  }

  /** trauma is squared on use, so small hits stay subtle and big ones punch. */
  shake(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  freeze(seconds) {
    this.hitstop = Math.max(this.hitstop, seconds);
  }

  slow(scale, seconds) {
    this.slowScale = scale;
    this.slowTime = Math.max(this.slowTime, seconds);
  }

  punchZoom(z, ) {
    this.zoom = z;
  }

  flash(color = '#ffffff', life = 0.22, alpha = 0.85) {
    this.flashes.push({ color, life, max: life, alpha });
  }

  /**
   * Convert a real frame delta into game time.
   * Returns 0 while hit-stopped, which freezes every simulated system at once.
   */
  timeStep(dt) {
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return 0;
    }
    if (this.slowTime > 0) {
      this.slowTime -= dt;
      return dt * this.slowScale;
    }
    this.slowScale = 1;
    return dt;
  }

  /** Runs on real time so shakes decay even during hit-stop. */
  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const s = this.reducedMotion ? 0 : this.trauma * this.trauma;
    const mag = 16 * s;
    this.x = (rng.next() * 2 - 1) * mag;
    this.y = (rng.next() * 2 - 1) * mag;
    this.rot = (rng.next() * 2 - 1) * 0.022 * s;
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 7);

    for (let i = 0; i < this.flashes.length; i++) {
      this.flashes[i].life -= dt;
      if (this.flashes[i].life <= 0) this.flashes.splice(i--, 1);
    }
  }

  /** Apply the shake transform around the centre of the given rect. */
  begin(ctx, rect) {
    ctx.save();
    const cx = rect.w / 2;
    const cy = rect.h / 2;
    ctx.translate(cx + this.x, cy + this.y);
    ctx.rotate(this.rot);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-cx, -cy);
  }

  end(ctx) {
    ctx.restore();
  }

  /** Draw accumulated flashes over the given rect. */
  drawFlash(ctx, rect) {
    if (!this.flashes.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const k = f.life / f.max;
      ctx.globalAlpha = f.alpha * k * k * (this.reducedMotion ? 0.35 : 1);
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, rect.w, rect.h);
    }
    ctx.restore();
  }
}

export const camera = new Camera();
export { TAU };
