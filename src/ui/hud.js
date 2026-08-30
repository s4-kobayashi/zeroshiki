import { VIEW, RAIL, PF, HUD, C, FONT, font, htext, vtext, rule, rgba, comma, coverFit, focusFit } from './theme.js';
import { clamp, ease, TAU } from '../core/math.js';

/**
 * HUD layout: 140 rail / 720 playfield / 420 panel — deliberately asymmetric.
 * Structure comes from hairlines and spacing; the only framed object on screen
 * is the active pilot's portrait, which is the signature element.
 */
const ROW_ACTIVE = 168;
const ROW_BENCH = 84;
const BAND_Y = 118;

export function draw(ctx, game) {
  drawRail(ctx, game);
  drawPanel(ctx, game);
  drawFrame(ctx);
  if (game.paused) drawPause(ctx);
  if (game.state === 'gameover') drawGameOver(ctx, game);
}

/* -------------------------------------------------------------------- rail */
function drawRail(ctx, game) {
  ctx.save();
  ctx.fillStyle = C.ink;
  ctx.fillRect(RAIL.x, RAIL.y, RAIL.w, RAIL.h);

  // vermilion spine: the only saturated element on the left
  ctx.fillStyle = C.vermilion;
  ctx.fillRect(RAIL.w - 4, 0, 2, VIEW.H);

  vtext(ctx, '機神巫女戦線', RAIL.w / 2 - 16, 44, {
    size: 26, weight: 800, color: C.washi, lineGap: 0.2, alpha: 0.92,
  });
  vtext(ctx, game.stage.chapter.sub, RAIL.w / 2 + 22, 60, {
    size: 15, weight: 600, color: C.washiDim, lineGap: 0.35, alpha: 0.75,
  });

  const y = VIEW.H - 150;
  rule(ctx, 24, y - 18, RAIL.w - 26, y - 18, C.line);
  htext(ctx, 'DIFFICULTY', 24, y, { size: 9, color: C.mute, track: 2 });
  htext(ctx, game.diff.label, 24, y + 22, { size: 17, weight: 700, color: C.gold, track: 1 });
  htext(ctx, game.diff.ja, 24, y + 44, { size: 12, color: C.washiDim, track: 2 });

  htext(ctx, 'GRAZE', 24, y + 82, { size: 9, color: C.mute, track: 2 });
  ctx.font = font(22, 700, FONT.data);
  ctx.fillStyle = C.cyan;
  ctx.textAlign = 'left';
  ctx.fillText(String(game.graze).padStart(4, '0'), 24, y + 106);
  ctx.restore();
}

/* ------------------------------------------------------------------- panel */
function drawPanel(ctx, game) {
  const X = HUD.x;
  ctx.save();
  ctx.fillStyle = C.ink;
  ctx.fillRect(X, 0, HUD.w, VIEW.H);

  const pad = 34;
  const left = X + pad;
  const right = X + HUD.w - pad;

  /* ---- score */
  htext(ctx, 'SCORE', left, 38, { size: 10, color: C.mute, track: 4 });
  ctx.font = font(38, 700, FONT.data);
  ctx.fillStyle = C.washi;
  ctx.textAlign = 'right';
  ctx.fillText(comma(game.displayScore), right, 46);

  const best = game.bestScore || 0;
  htext(ctx, `BEST ${comma(best)}`, right, 68, {
    size: 11, color: C.washiDim, align: 'right', family: FONT.data,
  });
  rule(ctx, left, 82, right, 82, C.line);

  /* ---- team band (signature) */
  drawTeam(ctx, game, left, BAND_Y, right - left);

  /* ---- gauge + chain */
  const gy = BAND_Y + ROW_ACTIVE + ROW_BENCH * 2 + 40;   // 118 + 336 + 40 = 494
  drawGauge(ctx, game, left, gy, right - left);
  drawChain(ctx, game, left, gy + 78, right - left);

  /* ---- one compact stat row, no boxes */
  const sy = VIEW.H - 34;
  rule(ctx, left, sy - 30, right, sy - 30, C.line);
  htext(ctx, 'LIFE', left, sy - 12, { size: 10, color: C.mute, track: 3 });
  htext(ctx, lifePips(game), left, sy + 10, { size: 15, color: C.vermilion, track: 2 });
  htext(ctx, 'SHOT LV', left + 150, sy - 12, { size: 10, color: C.mute, track: 3 });
  htext(ctx, `${game.level}/4`, left + 150, sy + 10, {
    size: 15, weight: 700, color: C.washi, family: FONT.data,
  });
  htext(ctx, 'SPELL', right, sy - 12, { size: 10, color: C.mute, align: 'right', track: 3 });
  htext(ctx, String(game.spellsUsed), right, sy + 10, {
    size: 15, weight: 700, color: C.washi, align: 'right', family: FONT.data,
  });

  ctx.restore();
}

function lifePips(game) {
  const n = Math.max(0, game.lives);
  return '◆'.repeat(Math.min(n, 6)) + (n > 6 ? ` +${n - 6}` : '');
}

/* ------------------------------------------------------ signature: the band */
function drawTeam(ctx, game, x, y, w) {
  const p = game.player;
  const anim = ease.outCubic(1 - clamp(p.switchAnim, 0, 1));
  const order = [];
  for (let i = 0; i < p.team.length; i++) order.push(p.charAt((p.index + i) % p.team.length));

  htext(ctx, 'UNIT', x, y - 14, { size: 10, color: C.mute, track: 4 });
  htext(ctx, `${p.team.length}`, x + w, y - 14, { size: 10, color: C.mute, align: 'right', track: 2 });

  let cy = y;
  for (let i = 0; i < order.length; i++) {
    const c = order[i];
    const active = i === 0;
    const h = active ? ROW_ACTIVE : ROW_BENCH;
    // during a swap the whole stack slides up by one bench row
    const slide = (1 - anim) * (active ? -ROW_BENCH * 0.5 : ROW_BENCH * 0.35);
    drawUnit(ctx, game, c, x, cy + slide, w, h, active, anim);

    // switch cooldown lives on the active row's own edge, not as a separate widget
    if (active) {
      const cd = clamp(1 - p.switchCd / 6, 0, 1);
      const by = cy + slide + h;
      ctx.save();
      ctx.fillStyle = C.lineSoft;
      ctx.fillRect(x, by, w, 3);
      ctx.fillStyle = cd >= 1 ? C.cyan : rgba(C.cyan, 0.5);
      ctx.fillRect(x, by, w * cd, 3);
      if (cd >= 1) {
        htext(ctx, 'TAB 交代可', x + w, by - 8, {
          size: 9, color: C.cyan, align: 'right', track: 3,
        });
      }
      ctx.restore();
    }
    cy += h + 8;
  }
}

function drawUnit(ctx, game, c, x, y, w, h, active, anim) {
  const img = game.assets[`portrait_${c.key}`];
  ctx.save();

  if (active) {
    // the one framed object on screen
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = c.colors.dark || '#12101f';
    ctx.fillRect(x, y, w, h);
    if (img) {
      const f = focusFit(img.width, img.height, w, h, 0.5, 0.30);
      ctx.globalAlpha = 0.98;
      ctx.drawImage(img, x + f.x, y + f.y, f.w, f.h);
    }
    // scrim so the name stays legible over any art
    const g = ctx.createLinearGradient(0, y + h - 74, 0, y + h);
    g.addColorStop(0, rgba('#05060d', 0));
    g.addColorStop(1, rgba('#05060d', 0.92));
    ctx.fillStyle = g;
    ctx.fillRect(x, y + h - 74, w, 74);
    ctx.restore();

    ctx.strokeStyle = rgba(c.colors.primary, 0.95);
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    // corner ticks — reads as a targeting frame, costs no extra chrome
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    const t = 14;
    ctx.beginPath();
    ctx.moveTo(x, y + t); ctx.lineTo(x, y); ctx.lineTo(x + t, y);
    ctx.moveTo(x + w - t, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - t);
    ctx.stroke();

    htext(ctx, c.epithet, x + 14, y + h - 40, { size: 11, color: c.colors.glow, track: 2 });
    ctx.font = font(30, 800, FONT.display);
    ctx.fillStyle = C.washi;
    ctx.textAlign = 'left';
    ctx.fillText(c.label, x + 13, y + h - 14);
    htext(ctx, c.role, x + w - 13, y + h - 16, { size: 11, color: C.washiDim, align: 'right', track: 1 });

    // glow pulse right after a swap
    if (anim < 1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - anim) * 0.5;
      ctx.fillStyle = c.colors.primary;
      ctx.fillRect(x, y, w, h);
    }
  } else {
    ctx.globalAlpha = 0.62;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#0a0c16';
    ctx.fillRect(x, y, w, h);
    if (img) {
      const f = focusFit(img.width, img.height, w, h, 0.5, 0.32);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(img, x + f.x, y + f.y, f.w, f.h);
    }
    ctx.restore();
    ctx.fillStyle = rgba(c.colors.primary, 0.8);
    ctx.fillRect(x, y, 3, h);
    ctx.globalAlpha = 1;
    htext(ctx, c.label, x + 14, y + 32, { size: 17, weight: 700, color: C.washiDim, track: 2, family: FONT.display });
    htext(ctx, c.role, x + w - 12, y + 32, { size: 10, color: C.mute, align: 'right', track: 1 });
    htext(ctx, 'STANDBY', x + 14, y + 56, { size: 9, color: C.mute, track: 3 });
    rule(ctx, x, y + h, x + w, y + h, C.lineSoft);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------- gauge */
function drawGauge(ctx, game, x, y, w) {
  const g = clamp(game.gauge, 0, 1);
  const ready = g >= 1;
  const c = game.player.char;
  ctx.save();
  htext(ctx, 'SPELL GAUGE', x, y, { size: 10, color: C.mute, track: 4 });
  htext(ctx, ready ? 'READY  ✕' : `${Math.floor(g * 100)}%`, x + w, y, {
    size: ready ? 13 : 12, weight: ready ? 700 : 400,
    color: ready ? C.gold : C.washiDim, align: 'right', track: 2,
  });

  const by = y + 12;
  ctx.fillStyle = '#131625';
  ctx.fillRect(x, by, w, 10);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, rgba(c.colors.primary, 0.9));
  grad.addColorStop(1, ready ? C.gold : rgba(c.colors.glow, 0.95));
  ctx.fillStyle = grad;
  ctx.fillRect(x, by, w * g, 10);
  if (ready) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35 + Math.sin(game.time * 7) * 0.25;
    ctx.fillStyle = C.gold;
    ctx.fillRect(x, by - 2, w, 14);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  // notch at 100%
  ctx.fillStyle = rgba('#ffffff', 0.5);
  ctx.fillRect(x + w - 1, by - 3, 1, 16);

  htext(ctx, ready ? c.spell.name : c.spell.name, x, by + 32, {
    size: 15, weight: 700, color: ready ? C.washi : C.mute, track: 2, family: FONT.display,
  });
  ctx.restore();
}

function drawChain(ctx, game, x, y, w) {
  const m = game.multiplier;
  const k = clamp(game.chainTimer / 1.25, 0, 1);
  ctx.save();
  htext(ctx, 'CHAIN', x, y, { size: 10, color: C.mute, track: 4 });

  ctx.font = font(44, 700, FONT.data);
  ctx.textAlign = 'left';
  ctx.fillStyle = m > 1 ? C.gold : C.washiDim;
  ctx.fillText(`x${m}`, x, y + 42);

  ctx.font = font(15, 700, FONT.data);
  ctx.fillStyle = C.washiDim;
  ctx.textAlign = 'right';
  ctx.fillText(`${game.chain} HIT`, x + w, y + 42);

  // the timer that makes chain feel urgent
  ctx.fillStyle = '#131625';
  ctx.fillRect(x, y + 54, w, 3);
  ctx.fillStyle = k > 0.35 ? C.gold : C.vermilion;
  ctx.fillRect(x, y + 54, w * k, 3);
  ctx.restore();
}

/* ------------------------------------------------------------------- frame */
function drawFrame(ctx) {
  ctx.save();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PF.x + 0.5, 0);
  ctx.lineTo(PF.x + 0.5, VIEW.H);
  ctx.moveTo(PF.x + PF.w + 0.5, 0);
  ctx.lineTo(PF.x + PF.w + 0.5, VIEW.H);
  ctx.stroke();
  ctx.restore();
}

function drawPause(ctx) {
  ctx.save();
  ctx.fillStyle = rgba('#05060d', 0.78);
  ctx.fillRect(PF.x, 0, PF.w, VIEW.H);
  htext(ctx, 'PAUSED', PF.x + PF.w / 2, VIEW.H / 2 - 6, {
    size: 34, weight: 800, color: C.washi, align: 'center', track: 10, family: FONT.display,
  });
  htext(ctx, 'ESC で再開', PF.x + PF.w / 2, VIEW.H / 2 + 30, {
    size: 13, color: C.washiDim, align: 'center', track: 4,
  });
  const hints = [
    ['移動', '← ↑ → ↓  /  W A S D'],
    ['ショット', 'Z  (押しっぱなし)'],
    ['低速移動・サブ武装', 'SHIFT'],
    ['当たり判定', '常時表示（中央の白い点）'],
    ['必殺技', 'X  (ゲージ100%)'],
    ['機体交代', 'TAB  (無敵＋弾消し)'],
    ['ミュート', 'M'],
  ];
  const hx = PF.x + 96;
  hints.forEach((h, i) => {
    const yy = VIEW.H / 2 + 88 + i * 26;
    htext(ctx, h[0], hx, yy, { size: 12, color: C.washiDim, track: 1 });
    htext(ctx, h[1], hx + PF.w - 192, yy, { size: 12, color: C.mute, align: 'right', track: 1 });
    rule(ctx, hx, yy + 7, hx + PF.w - 192, yy + 7, C.lineSoft);
  });
  ctx.restore();
}

function drawGameOver(ctx, game) {
  ctx.save();
  const a = clamp(1 - game.resultAt / 2.2, 0, 1);
  ctx.globalAlpha = a;
  ctx.fillStyle = rgba('#05060d', 0.82);
  ctx.fillRect(PF.x, 0, PF.w, VIEW.H);
  htext(ctx, 'MACHINE DOWN', PF.x + PF.w / 2, VIEW.H / 2 - 4, {
    size: 38, weight: 800, color: C.vermilion, align: 'center', track: 6, family: FONT.display,
  });
  htext(ctx, '全機、応答なし。', PF.x + PF.w / 2, VIEW.H / 2 + 34, {
    size: 15, color: C.washiDim, align: 'center', track: 4,
  });
  ctx.restore();
}
