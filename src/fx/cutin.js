import { VIEW, C, FONT, font, vtext, htext, rgba, coverFit } from '../ui/theme.js';
import { clamp, ease, TAU } from '../core/math.js';

const IN = 0.16;
const HOLD = 0.86;
const OUT = 0.34;
const TOTAL = IN + HOLD + OUT;
const TILT = -0.115;      // radians; the whole composition leans

/**
 * The special-attack cut-in: a slanted band slams across the screen carrying the
 * pilot's own key art, with the technique name set vertically in 明朝.
 * Aspect ratios differ per pilot, so the art is cover-fitted around a focal point.
 */
export class Cutin {
  constructor(assets, manifest) {
    this.assets = assets;
    this.manifest = manifest;
    this.t = -1;
    this.char = null;
  }

  get active() { return this.t >= 0; }

  play(char) {
    this.char = char;
    this.t = 0;
  }

  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t > TOTAL) { this.t = -1; this.char = null; }
  }

  draw(ctx) {
    if (this.t < 0 || !this.char) return;
    const t = this.t;
    const img = this.assets[`cutin_${this.char.key}`];
    const meta = this.manifest[this.char.key];
    if (!img || !meta) return;

    // ---- timeline -----------------------------------------------------------
    let slide;      // 0 = centred, negative = off left, positive = off right
    let open;       // band height factor
    if (t < IN) {
      const k = ease.outQuint(t / IN);
      slide = (1 - k) * 1.15;
      open = ease.outCubic(clamp(t / (IN * 0.7), 0, 1));
    } else if (t < IN + HOLD) {
      const k = (t - IN) / HOLD;
      slide = -0.035 * k;
      open = 1;
    } else {
      const k = ease.inCubic((t - IN - HOLD) / OUT);
      slide = -k * 1.25;
      open = 1 - k * 0.55;
    }

    const col = this.char.colors;
    const bandH = VIEW.H * 0.62 * open;
    const cy = VIEW.H * 0.5;

    ctx.save();

    // dim the game behind the band
    ctx.globalAlpha = 0.55 * open;
    ctx.fillStyle = '#04040a';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.globalAlpha = 1;

    ctx.translate(VIEW.W / 2 + slide * VIEW.W, cy);
    ctx.rotate(TILT);

    const BW = VIEW.W * 1.5;

    // ---- art band -----------------------------------------------------------
    ctx.save();
    ctx.beginPath();
    ctx.rect(-BW / 2, -bandH / 2, BW, bandH);
    ctx.clip();

    ctx.fillStyle = col.dark || '#100a1c';
    ctx.fillRect(-BW / 2, -bandH / 2, BW, bandH);

    const [fx, fy] = meta.cutinFocus;
    const drift = t * 26;
    const fit = coverFit(img.width, img.height, BW, bandH, fx, fy);
    ctx.globalAlpha = 1;
    ctx.drawImage(img, -BW / 2 + fit.x - drift, -bandH / 2 + fit.y - drift * 0.25, fit.w * 1.06, fit.h * 1.06);

    // colour wash so five different artworks still read as one game
    ctx.globalCompositeOperation = 'overlay';
    const wash = ctx.createLinearGradient(-BW / 2, 0, BW / 2, 0);
    wash.addColorStop(0, rgba(col.primary, 0.55));
    wash.addColorStop(0.45, rgba(col.primary, 0));
    wash.addColorStop(1, rgba(col.primary, 0.5));
    ctx.fillStyle = wash;
    ctx.fillRect(-BW / 2, -bandH / 2, BW, bandH);

    // scrim under the type column — five different artworks, one legibility rule
    ctx.globalCompositeOperation = 'source-over';
    const scrim = ctx.createLinearGradient(VIEW.W * 0.30 - 320, 0, BW / 2, 0);
    scrim.addColorStop(0, rgba('#04040a', 0));
    scrim.addColorStop(0.55, rgba('#04040a', 0.62));
    scrim.addColorStop(1, rgba('#04040a', 0.86));
    ctx.fillStyle = scrim;
    ctx.fillRect(VIEW.W * 0.30 - 320, -bandH / 2, BW / 2 - (VIEW.W * 0.30 - 320), bandH);

    // speed lines rushing toward the pilot
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba('#ffffff', 0.10);
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const y = -bandH / 2 + (i / 26) * bandH + ((t * 240) % 30);
      const len = 90 + (i % 5) * 120;
      ctx.beginPath();
      ctx.moveTo(-BW / 2 + ((i * 137 + t * 900) % BW), y);
      ctx.lineTo(-BW / 2 + ((i * 137 + t * 900) % BW) + len, y);
      ctx.stroke();
    }
    ctx.restore();

    // ---- band edges ---------------------------------------------------------
    ctx.strokeStyle = col.primary;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.moveTo(-BW / 2, -bandH / 2);
    ctx.lineTo(BW / 2, -bandH / 2);
    ctx.moveTo(-BW / 2, bandH / 2);
    ctx.lineTo(BW / 2, bandH / 2);
    ctx.stroke();

    ctx.strokeStyle = C.washi;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(-BW / 2, -bandH / 2 - 7);
    ctx.lineTo(BW / 2, -bandH / 2 - 7);
    ctx.moveTo(-BW / 2, bandH / 2 + 7);
    ctx.lineTo(BW / 2, bandH / 2 + 7);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // ---- technique name -----------------------------------------------------
    if (open > 0.9) {
      const reveal = clamp((t - IN * 0.6) / 0.34, 0, 1);
      const name = this.char.spell.name;
      const shown = name.slice(0, Math.ceil(name.length * reveal));
      const nx = VIEW.W * 0.30;
      // long technique names shrink so the column and the pilot credit stay inside the band
      const size = Math.min(54, (bandH - 128) / (name.length * 1.12));
      const top = -bandH / 2 + 30;
      const colH = size * name.length * 1.12;
      ctx.save();
      ctx.globalAlpha = clamp(reveal * 1.6, 0, 1);
      // vermilion spine behind the column
      ctx.fillStyle = rgba(C.vermilion, 0.9);
      ctx.fillRect(nx + size * 0.62, top, 4, colH + 12);
      ctx.shadowColor = 'rgba(4,4,10,0.95)';
      ctx.shadowBlur = 22;
      vtext(ctx, shown, nx, top, { size, weight: 800, color: C.washi, lineGap: 0.12 });
      ctx.shadowBlur = 0;
      // reading runs vertically alongside, the way a ruby gloss would
      ctx.globalAlpha *= 0.8;
      vtext(ctx, this.char.spell.reading, nx - size * 0.72, top + 6, {
        size: 15, weight: 400, color: col.glow, lineGap: -0.02, family: FONT.body,
      });
      htext(ctx, this.char.label, nx, top + colH + 48, {
        size: 19, weight: 700, color: C.gold, family: FONT.body, track: 8, align: 'center',
      });
      ctx.restore();
    }

    ctx.restore();

    // ---- impact flash -------------------------------------------------------
    if (t < 0.14) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - t / 0.14) * 0.85;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);
      ctx.restore();
    }
  }
}
