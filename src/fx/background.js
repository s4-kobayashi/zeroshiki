import { PF, rgba } from '../ui/theme.js';
import { TAU, clamp, lerp } from '../core/math.js';
import { makeRng } from '../core/rng.js';

/**
 * Three-layer parallax, all generated at boot — no image assets.
 * `mood` drives one continuous journey: dawn haze -> dusk city -> corrupted sky.
 */
const MOODS = [
  { top: '#0b1330', mid: '#2a3d6b', low: '#c2794f', haze: '#ffb27a', city: '#0a0e1c', star: 0.15 },
  { top: '#0a0f24', mid: '#2c2350', low: '#7a3560', haze: '#ff7a9a', city: '#080b16', star: 0.4 },
  { top: '#0a0714', mid: '#2b1440', low: '#5c1836', haze: '#b07cff', city: '#06060e', star: 0.9 },
];

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(lerp((pa >> 16) & 255, (pb >> 16) & 255, t));
  const g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
  const bl = Math.round(lerp(pa & 255, pb & 255, t));
  // hex out, because rgba() in theme.js parses hex
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function makeCloudTile(seed, scale, alpha) {
  const rng = makeRng(seed);
  // Tile height equals the playfield so each layer costs exactly two blits.
  const c = document.createElement('canvas');
  c.width = PF.w;
  c.height = PF.h;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) {
    const x = rng.range(-60, PF.w + 60);
    const y = rng.range(0, PF.h);
    const r = rng.range(40, 150) * scale;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const a = alpha * rng.range(0.35, 1);
    grd.addColorStop(0, `rgba(255,255,255,${a})`);
    grd.addColorStop(0.5, `rgba(255,255,255,${a * 0.34})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  return c;
}

/** Baked dark silhouette with warm window lights — drawn as-is, never re-tinted. */
function makeCityTile(seed, body, lit) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = PF.w;
  c.height = 300;
  const g = c.getContext('2d');
  let x = -30;
  while (x < PF.w + 30) {
    const w = rng.range(24, 62);
    const h = rng.range(44, 168);
    const top = 300 - h;
    g.fillStyle = body;
    g.fillRect(x, top, w, h);
    if (rng.next() < 0.3) {
      g.fillRect(x + w * 0.4, top - rng.range(14, 46), 5, 46);
      g.fillStyle = '#ff5a4a';
      g.fillRect(x + w * 0.4 - 1, top - rng.range(16, 46), 7, 3);
    }
    // a sliver of roof, so the block reads as seen slightly from above
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(x, top, w, 3);
    g.fillStyle = lit;
    for (let wy = top + 10; wy < 292; wy += 12) {
      for (let wx = x + 5; wx < x + w - 5; wx += 9) {
        if (rng.next() < 0.16) g.fillRect(wx, wy, 3, 4);
      }
    }
    x += w + rng.range(6, 22);
  }
  // street grid glow — the cue that this is a city and not a bar chart
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,170,90,0.10)';
  for (let i = 0; i < 3; i++) g.fillRect(0, 96 + i * 78, PF.w, 2);
  for (let i = 0; i < 5; i++) g.fillRect(40 + i * 150, 0, 2, 300);
  return c;
}

function makeStarTile(seed) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = PF.w;
  c.height = PF.h;
  const g = c.getContext('2d');
  for (let i = 0; i < 220; i++) {
    const a = rng.range(0.2, 1);
    g.fillStyle = `rgba(255,255,255,${a})`;
    const r = rng.range(0.5, 1.7);
    g.fillRect(rng.range(0, PF.w), rng.range(0, PF.h), r, r);
  }
  return c;
}

export class Background {
  constructor() {
    this.far = makeCloudTile(11, 1.5, 0.13);
    this.near = makeCloudTile(53, 0.75, 0.11);
    this.cityFar = makeCityTile(97, '#0c1020', 'rgba(255,190,120,0.30)');
    this.cityNear = makeCityTile(41, '#05070f', 'rgba(255,170,110,0.45)');
    this.stars = makeStarTile(131);
    this.reset();
  }

  reset() {
    this.t = 0;
    this.mood = 0;         // continuous 0..2
    this.moodTarget = 0;
    this.speed = 1;
    this.scroll = [0, 0, 0, 0];
    this.landmarks = [];
    this.nextLandmark = 6;
    this.shockRings = [];
  }

  setMood(v, instant = false) {
    this.moodTarget = clamp(v, 0, MOODS.length - 1);
    if (instant) this.mood = this.moodTarget;
  }

  /** A torii silhouette rushing past — the stage's sense of place and speed. */
  addLandmark(kind = 'torii') {
    this.landmarks.push({ kind, x: 60 + Math.random() * (PF.w - 120), y: -320, s: 0.7 + Math.random() * 0.8 });
  }

  update(dt) {
    this.t += dt;
    this.mood += (this.moodTarget - this.mood) * Math.min(1, dt * 0.55);
    const s = this.speed;
    this.scroll[0] = (this.scroll[0] + 14 * s * dt) % PF.h;
    this.scroll[1] = (this.scroll[1] + 26 * s * dt) % PF.h;
    this.scroll[2] = (this.scroll[2] + 76 * s * dt) % PF.h;
    this.scroll[3] = (this.scroll[3] + 120 * s * dt) % 300;

    this.nextLandmark -= dt;
    if (this.nextLandmark <= 0) {
      this.nextLandmark = 11 + Math.random() * 7;
      this.addLandmark();
    }
    for (let i = 0; i < this.landmarks.length; i++) {
      const l = this.landmarks[i];
      l.y += (150 + l.s * 130) * s * dt;
      if (l.y > PF.h + 340) this.landmarks.splice(i--, 1);
    }
  }

  _palette() {
    const i = Math.floor(this.mood);
    const f = this.mood - i;
    const a = MOODS[i];
    const b = MOODS[Math.min(i + 1, MOODS.length - 1)];
    return {
      top: mixHex(a.top, b.top, f),
      mid: mixHex(a.mid, b.mid, f),
      low: mixHex(a.low, b.low, f),
      haze: mixHex(a.haze, b.haze, f),
      city: mixHex(a.city, b.city, f),
      star: lerp(a.star, b.star, f),
    };
  }

  draw(ctx) {
    const p = this._palette();

    const sky = ctx.createLinearGradient(0, 0, 0, PF.h);
    sky.addColorStop(0, p.top);
    sky.addColorStop(0.52, p.mid);
    sky.addColorStop(1, p.low);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, PF.w, PF.h);

    if (p.star > 0.02) {
      ctx.save();
      ctx.globalAlpha = p.star * 0.7;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.stars, 0, (this.scroll[0] * 0.4) % PF.h - PF.h);
      ctx.drawImage(this.stars, 0, (this.scroll[0] * 0.4) % PF.h);
      ctx.restore();
    }

    this._tile(ctx, this.far, this.scroll[0], PF.h, 0.9);

    // horizon haze band
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hz = ctx.createLinearGradient(0, PF.h * 0.42, 0, PF.h * 0.78);
    hz.addColorStop(0, rgba('#ffffff', 0));
    hz.addColorStop(0.55, rgba(p.haze, 0.20));
    hz.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = hz;
    ctx.fillRect(0, PF.h * 0.42, PF.w, PF.h * 0.36);
    ctx.restore();

    this._landmarks(ctx);
    this._city(ctx, p);
    this._tile(ctx, this.near, this.scroll[2], PF.h, 1);
    this._streaks(ctx);
  }

  _tile(ctx, img, off, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'lighter';
    for (let y = (off % h) - h; y < PF.h; y += h) ctx.drawImage(img, 0, y);
    ctx.restore();
  }

  /**
   * The city is a distant band in the lower screen only, then buried in haze.
   * Letting it fill the playfield would win the contrast fight against the
   * enemies and the bullets, which must always read first.
   */
  _city(ctx, p) {
    const top = PF.h * 0.38;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, PF.w, PF.h - top);
    ctx.clip();

    const layers = [
      { img: this.cityFar, rate: 0.5, alpha: 0.42, dy: 40 },
      { img: this.cityNear, rate: 1.0, alpha: 0.62, dy: 150 },
    ];
    for (const l of layers) {
      ctx.globalAlpha = l.alpha;
      const off = (this.scroll[3] * l.rate) % 300;
      const y0 = top + l.dy + off - 300;
      for (let y = y0; y < PF.h; y += 300) ctx.drawImage(l.img, 0, y);
    }

    // haze the upper edge so the band has no hard cut
    ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(0, top - 30, 0, top + 300);
    g.addColorStop(0, rgba(p.mid, 0.95));
    g.addColorStop(0.28, rgba(p.mid, 0.55));
    g.addColorStop(0.62, rgba(p.haze, 0.12));
    g.addColorStop(1, rgba(p.haze, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, top - 30, PF.w, 330);
    ctx.restore();
  }

  _landmarks(ctx) {
    for (const l of this.landmarks) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.scale(l.s * 0.62, l.s * 0.62);
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = rgba('#e23c2e', 0.6);
      // torii: two pillars, two crossbeams
      ctx.fillRect(-96, -6, 192, 16);
      ctx.fillRect(-110, -34, 220, 14);
      ctx.beginPath();
      ctx.moveTo(-118, -34);
      ctx.lineTo(118, -34);
      ctx.lineTo(104, -46);
      ctx.lineTo(-104, -46);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-74, 10, 18, 210);
      ctx.fillRect(56, 10, 18, 210);
      ctx.restore();
    }
  }

  _streaks(ctx) {
    if (this.speed < 1.4) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba('#ffffff', 0.10 * (this.speed - 1.2));
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 22; i++) {
      const x = ((i * 97 + this.t * 40) % PF.w);
      const y = ((i * 211 + this.t * 1500 * this.speed) % (PF.h + 200)) - 100;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 70 * this.speed);
      ctx.stroke();
    }
    ctx.restore();
  }
}
