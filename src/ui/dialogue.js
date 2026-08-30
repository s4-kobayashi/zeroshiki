import { PF, C, FONT, font, htext, rule, rgba, focusFit } from './theme.js';
import { clamp, ease } from '../core/math.js';

/**
 * In-mission voice. Three registers:
 *   bark  — one-line reaction, portrait + rule, bottom of the playfield
 *   say   — the scripted pre-boss exchange, same frame but held longer
 *   toast — system feedback (SHOT LEVEL, DEATH BOMB), centre, no portrait
 */
export class Dialogue {
  constructor(assets) {
    this.assets = assets;
    this.line = null;
    this.toastMsg = null;
    this.queue = [];
  }

  bark(char, kind) {
    const text = char.lines[kind];
    if (!text) return;
    this._show(char, text, 2.6, false);
  }

  say(char, text, life = 3.4) {
    this._show(char, text, life, true);
  }

  /** Queue a scripted exchange: [[char, text, life], ...] */
  script(entries) {
    for (const e of entries) this.queue.push(e);
    if (!this.line) this._next();
  }

  _next() {
    const e = this.queue.shift();
    if (e) this._show(e[0], e[1], e[2] ?? 3.2, true);
  }

  _show(char, text, life, major) {
    this.line = { char, text, life, max: life, t: 0, major };
  }

  toast(text, life = 1.6) {
    this.toastMsg = { text, life, max: life };
  }

  clear() { this.line = null; this.queue.length = 0; this.toastMsg = null; }

  update(dt) {
    if (this.line) {
      this.line.t += dt;
      this.line.life -= dt;
      if (this.line.life <= 0) {
        this.line = null;
        this._next();
      }
    }
    if (this.toastMsg) {
      this.toastMsg.life -= dt;
      if (this.toastMsg.life <= 0) this.toastMsg = null;
    }
  }

  draw(ctx) {
    if (this.line) this._drawLine(ctx, this.line);
    if (this.toastMsg) this._drawToast(ctx, this.toastMsg);
  }

  _drawLine(ctx, l) {
    const inK = ease.outCubic(clamp(l.t / 0.22, 0, 1));
    const outK = ease.outCubic(clamp(l.life / 0.3, 0, 1));
    const a = Math.min(inK, outK);
    const h = l.major ? 96 : 72;
    const y = PF.h - h - 18;
    const x = 16 + (1 - inK) * -24;

    ctx.save();
    ctx.globalAlpha = a;

    // ground: a soft wash, not a card
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, rgba('#05060d', 0));
    g.addColorStop(0.35, rgba('#05060d', 0.82));
    g.addColorStop(1, rgba('#05060d', 0.82));
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 10, PF.w, h + 30);

    const img = this.assets[`portrait_${l.char.key}`];
    const pd = h - 12;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + pd / 2, y + h / 2, pd / 2, 0, Math.PI * 2);
      ctx.clip();
      const py = y + (h - pd) / 2;
      const f = focusFit(img.width, img.height, pd, pd, 0.5, 0.24);
      ctx.globalAlpha = a;
      ctx.drawImage(img, x + f.x, py + f.y, f.w, f.h);
      ctx.restore();
      ctx.strokeStyle = rgba(l.char.colors.primary, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + pd / 2, y + h / 2, pd / 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    const tx = x + pd + 20;
    // vermilion spine — the one structural accent
    ctx.fillStyle = C.vermilion;
    ctx.fillRect(tx - 12, y + 14, 3, h - 28);

    htext(ctx, l.char.label, tx, y + 30, {
      size: 14, weight: 700, color: l.char.colors.primary, track: 3, family: FONT.body,
    });

    const reveal = clamp(l.t / 0.55, 0, 1);
    const shown = l.text.slice(0, Math.ceil(l.text.length * reveal));
    ctx.fillStyle = C.washi;
    ctx.font = font(l.major ? 21 : 18, 500, FONT.body);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    this._wrap(ctx, shown, tx, y + 60, PF.w - tx - 24, l.major ? 28 : 25);

    ctx.restore();
  }

  _wrap(ctx, text, x, y, maxW, lh) {
    let line = '';
    let cy = y;
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, cy);
        line = ch;
        cy += lh;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }

  _drawToast(ctx, t) {
    const k = t.life / t.max;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 3);
    const y = PF.h * 0.34 - (1 - k) * 18;
    htext(ctx, t.text, PF.w / 2, y, {
      size: 22, weight: 700, color: C.gold, align: 'center', track: 5, family: FONT.body,
    });
    rule(ctx, PF.w / 2 - 90, y + 10, PF.w / 2 + 90, y + 10, rgba(C.gold, 0.5));
    ctx.restore();
  }
}
