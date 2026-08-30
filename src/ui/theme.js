/**
 * Single source of truth for palette, screen geometry and text drawing.
 * Mirrors the tokens declared in style.css.
 */
export const VIEW = { W: 1280, H: 720 };

// Asymmetric 140 / 720 / 420 split. Never centre the playfield.
export const RAIL = { x: 0, y: 0, w: 140, h: 720 };
export const PF = { x: 140, y: 0, w: 720, h: 720 };
export const HUD = { x: 860, y: 0, w: 420, h: 720 };

export const C = {
  ink: '#07070c',
  inkSoft: '#0b0c15',
  void: '#0e1120',
  line: '#242840',
  lineSoft: '#191c2e',
  vermilion: '#e23c2e',
  vermilionDim: '#7d2018',
  gold: '#d9a441',
  goldDim: '#7a5c22',
  washi: '#f2ece1',
  washiDim: '#9a94a6',
  mute: '#6c6f82',
  cyan: '#4de3ff',
  cyanDim: '#1b6a80',
  rot: '#6b4a8f',
  rotBright: '#b07cff',
  danger: '#ff5a4a',
};

export const FONT = {
  display: '"Yu Mincho","YuMincho","Hiragino Mincho ProN","MS PMincho",serif',
  body: '"Yu Gothic UI","Yu Gothic","Meiryo","Hiragino Sans",sans-serif',
  // canvas has no font-variant-numeric, so figures that must not jitter use a
  // monospaced face instead — score, chain, timers, graze
  data: '"Consolas","SF Mono","Menlo","DejaVu Sans Mono",monospace',
};

export const font = (size, weight = 400, family = FONT.body) =>
  `${weight} ${size}px ${family}`;

/** Characters that must be rotated 90° when set vertically. */
const ROTATE_VERTICAL = new Set(['ー', '−', '—', '―', '〜', '~', '(', ')', '（', '）', '「', '」', '『', '』', '《', '》', '〈', '〉', '[', ']', '/', '-']);
const SHIFT_SMALL = new Set(['、', '。', '，', '．']);

/**
 * Draw Japanese text top-to-bottom. `x` is the centre of the column.
 * Returns the height consumed.
 */
export function vtext(ctx, text, x, y, { size = 24, weight = 600, family = FONT.display, lineGap = 0.12, color = C.washi, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.font = font(size, weight, family);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const step = size * (1 + lineGap);
  let cy = y + step / 2;
  for (const ch of text) {
    if (ch === '\n') { cy += step * 0.4; continue; }
    if (ch === ' ' || ch === '　') { cy += step * 0.6; continue; }
    if (ROTATE_VERTICAL.has(ch)) {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    } else if (SHIFT_SMALL.has(ch)) {
      ctx.fillText(ch, x + size * 0.3, cy - size * 0.3);
    } else {
      ctx.fillText(ch, x, cy);
    }
    cy += step;
  }
  ctx.restore();
  return cy - y;
}

/** Horizontal text with optional letter spacing (canvas has no tracking). */
export function htext(ctx, text, x, y, { size = 16, weight = 400, family = FONT.body, color = C.washi, align = 'left', track = 0, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.font = font(size, weight, family);
  ctx.textBaseline = 'alphabetic';
  if (!track) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.restore();
    return ctx.measureText(text).width;
  }
  ctx.textAlign = 'left';
  const chars = [...text];
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width + track;
  total -= track;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (const ch of chars) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + track;
  }
  ctx.restore();
  return total;
}

/** Hairline rule. The primary structural device — used instead of card borders. */
export function rule(ctx, x0, y0, x1, y1, color = C.line, width = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, y0 + 0.5);
  ctx.lineTo(x1 + 0.5, y1 + 0.5);
  ctx.stroke();
  ctx.restore();
}

/** Tabular figures for every score-like number. */
export function num(v, digits = 0) {
  const s = Math.max(0, Math.floor(v)).toString();
  return digits ? s.padStart(digits, '0') : s;
}

export function comma(v) {
  return Math.max(0, Math.floor(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Cover-fit an image into a rect, biased toward a focal point (0..1). */
export function coverFit(iw, ih, rw, rh, fx = 0.5, fy = 0.5) {
  const scale = Math.max(rw / iw, rh / ih);
  const w = iw * scale;
  const h = ih * scale;
  const x = (rw - w) * fx;
  const y = (rh - h) * fy;
  return { x, y, w, h };
}

/**
 * Cover-fit that puts a chosen point OF THE IMAGE at the centre of the rect,
 * then clamps so no gap shows. Portrait crops differ in aspect per pilot, so
 * anchoring on the face (~30% down) is the only way all five frame alike.
 */
export function focusFit(iw, ih, rw, rh, fx = 0.5, fy = 0.3) {
  const scale = Math.max(rw / iw, rh / ih);
  const w = iw * scale;
  const h = ih * scale;
  let x = rw / 2 - fx * w;
  let y = rh / 2 - fy * h;
  x = Math.min(0, Math.max(rw - w, x));
  y = Math.min(0, Math.max(rh - h, y));
  return { x, y, w, h };
}

/** Contain-fit an image into a rect. */
export function containFit(iw, ih, rw, rh) {
  const scale = Math.min(rw / iw, rh / ih);
  return { w: iw * scale, h: ih * scale };
}

export function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
