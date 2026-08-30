import { VIEW, PF, C, FONT, font, htext, vtext, rule, rgba, comma, coverFit, focusFit, containFit } from './theme.js';
import { clamp, ease, TAU } from '../core/math.js';
import { input } from '../core/input.js';
import { Background } from '../fx/background.js';
import { audio } from '../audio/audio.js';
import { fireEnemy, enemyBullets } from '../game/bullets.js';
import { CHARACTERS, ORDER, DEFAULT_TEAM, getChar } from '../game/characters.js';
import { Game, DIFFICULTY } from '../game/game.js';
import * as hud from './hud.js';

const STORE_KEY = 'zeroshiki.v1';

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch { return {}; }
}
function saveStore(s) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

/** Shared living backdrop for the front-end screens. */
function makeBackdrop() {
  const bg = new Background();
  bg.speed = 0.85;
  bg.setMood(1.35, true);
  return bg;
}

export function registerScenes(G) {
  G.store = loadStore();

  /* =============================================================== TITLE */
  const title = {
    bg: makeBackdrop(),
    t: 0,
    sel: 0,
    diffIndex: 1,
    portraitIndex: 0,
    portraitT: 0,

    enter() {
      this.t = 0;
      this.sel = 0;
      const keys = Object.keys(DIFFICULTY);
      this.diffIndex = Math.max(0, keys.indexOf(G.store.difficulty || 'normal'));
      G.difficulty = keys[this.diffIndex];
      audio.stopMusic();
      G.dbg.state = () => ({ scene: 'title', diff: G.difficulty });
    },

    update(dt) {
      this.t += dt;
      this.portraitT += dt;
      this.bg.update(dt);
      if (this.portraitT > 4.2) { this.portraitT = 0; this.portraitIndex = (this.portraitIndex + 1) % ORDER.length; }

      if (input.pressed('up') || input.pressed('down')) {
        this.sel = 1 - this.sel;
        audio.unlock();
        audio.play('ui');
      }
      const keys = Object.keys(DIFFICULTY);
      if (this.sel === 1 && (input.pressed('left') || input.pressed('right'))) {
        this.diffIndex = clamp(this.diffIndex + (input.pressed('right') ? 1 : -1), 0, keys.length - 1);
        G.difficulty = keys[this.diffIndex];
        G.store.difficulty = G.difficulty;
        saveStore(G.store);
        audio.unlock();
        audio.play('ui');
      }
      if (input.pressed('shot') || input.pressed('confirm')) {
        audio.unlock();
        audio.play('confirm');
        if (this.sel === 0) G.setScene('select');
      }
    },

    draw(ctx) {
      const t = this.t;
      ctx.save();
      ctx.save();
      // the backdrop is authored at playfield width; stretch it to fill the screen
      ctx.beginPath();
      ctx.rect(0, 0, VIEW.W, VIEW.H);
      ctx.clip();
      ctx.scale(VIEW.W / PF.w, 1);
      // kept faint: the key art panel paints over its own half, and a stronger
      // backdrop would leave a visible step where the two meet
      ctx.globalAlpha = 0.3;
      this.bg.draw(ctx);
      ctx.restore();

      // rotating key art on the right third
      const key = ORDER[this.portraitIndex];
      const img = G.assets[`cutin_${key}`];
      const meta = G.manifest[key];
      if (img) {
        const k = clamp(this.portraitT / 0.8, 0, 1) * clamp((4.2 - this.portraitT) / 0.8, 0, 1);
        const rw = VIEW.W * 0.52;
        ctx.save();
        ctx.globalAlpha = 0.62 * k;
        ctx.beginPath();
        ctx.rect(VIEW.W - rw, 0, rw, VIEW.H);
        ctx.clip();
        const f = coverFit(img.width, img.height, rw, VIEW.H, meta.cutinFocus[0], meta.cutinFocus[1]);
        ctx.drawImage(img, VIEW.W - rw + f.x - this.portraitT * 8, f.y, f.w, f.h);
        const g = ctx.createLinearGradient(VIEW.W - rw, 0, VIEW.W - rw + 380, 0);
        g.addColorStop(0, C.ink);
        g.addColorStop(1, rgba(C.ink, 0));
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(VIEW.W - rw, 0, 380, VIEW.H);
        ctx.restore();
      }

      // dark wash on the left for type
      // holds its density past the controls column before releasing the art
      const wash = ctx.createLinearGradient(0, 0, VIEW.W * 0.72, 0);
      wash.addColorStop(0, rgba('#04040a', 0.95));
      wash.addColorStop(0.62, rgba('#04040a', 0.86));
      wash.addColorStop(1, rgba('#04040a', 0));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, VIEW.W * 0.72, VIEW.H);

      // ---- type block
      const x = 96;
      const rise = ease.outQuint(clamp(t / 1.1, 0, 1));
      ctx.globalAlpha = rise;
      ctx.fillStyle = C.vermilion;
      ctx.fillRect(x, 118, 3, 156);
      vtext(ctx, '機神巫女戦線', x + 34, 118, { size: 30, weight: 800, color: C.washi, lineGap: 0.2 });

      ctx.font = font(92, 800, FONT.display);
      ctx.fillStyle = C.washi;
      ctx.textAlign = 'left';
      ctx.fillText('ZEROSHIKI', x + 78, 300 - (1 - rise) * 20);
      htext(ctx, '零 式', x + 82, 344, { size: 22, color: C.gold, track: 14, family: FONT.display });
      rule(ctx, x + 78, 372, x + 560, 372, rgba(C.gold, 0.55));
      htext(ctx, '五機の巫女、ひとつの空。', x + 78, 402, { size: 14, color: C.washiDim, track: 4 });

      // ---- menu
      const my = 442;
      const rows = [
        ['出撃する', 'START'],
        ['難易度', DIFFICULTY[G.difficulty].label],
      ];
      rows.forEach((r, i) => {
        const yy = my + i * 46;
        const on = this.sel === i;
        ctx.globalAlpha = rise;
        if (on) {
          ctx.fillStyle = C.vermilion;
          ctx.fillRect(x + 78, yy - 19, 4, 26);
        }
        htext(ctx, r[0], x + 96, yy, {
          size: on ? 25 : 21, weight: on ? 700 : 400,
          color: on ? C.washi : C.washiDim, track: 3, family: FONT.display,
        });
        htext(ctx, r[1], x + 330, yy, {
          size: on ? 18 : 15, weight: 700,
          color: on ? C.gold : C.mute, align: 'right', track: 3,
        });
        if (on && i === 1) {
          htext(ctx, '←  →', x + 372, yy, { size: 13, color: C.mute, track: 2 });
        }
      });

      // best sits beside the menu rather than under it, to free the lower band
      const best = G.store.best?.[G.difficulty];
      if (best) {
        htext(ctx, 'BEST', x + 374, my - 19, { size: 10, color: C.mute, track: 4 });
        htext(ctx, comma(best.score), x + 374, my + 12, { size: 26, weight: 700, color: C.washi, track: 1 });
        htext(ctx, `RANK ${best.rank}  /  ${best.team.map((k) => CHARACTERS[k].label).join('・')}`,
          x + 374, my + 34, { size: 11, color: C.washiDim, track: 1 });
      }

      // ---- controls: the whole scheme, readable before the first launch
      ctx.globalAlpha = rise;
      const cy = 552;
      rule(ctx, x + 78, cy - 22, x + 524, cy - 22, C.line);
      htext(ctx, 'CONTROLS', x + 78, cy - 4, { size: 10, color: C.gold, track: 5 });
      htext(ctx, '操作方法', x + 176, cy - 4, { size: 11, color: C.mute, track: 3 });

      const keyRows = [
        ['移動', '← ↑ → ↓ ・ WASD'],
        ['ショット', 'Z（押しっぱなし）'],
        ['低速移動・サブ武装', 'SHIFT'],
        ['必殺技', 'X（ゲージ100%）'],
        ['機体交代', 'TAB ・ C'],
        ['ポーズ／操作一覧', 'ESC'],
        ['決定', 'Z ・ ENTER'],
        ['ミュート', 'M'],
      ];
      // a single hairline splits the two columns — a table without any boxes
      rule(ctx, x + 308, cy + 6, x + 308, cy + 92, C.lineSoft);
      keyRows.forEach((r, i) => {
        const colB = i >= 4;
        const lx = colB ? x + 324 : x + 78;
        const vx = colB ? x + 500 : x + 292;
        const yy = cy + 22 + (i % 4) * 24;
        htext(ctx, r[0], lx, yy, { size: 12, color: C.washiDim, track: 1 });
        htext(ctx, r[1], vx, yy, { size: 12, color: C.mute, align: 'right', track: 1 });
      });

      htext(ctx, '中央の白い点が当たり判定（半径3px）。破線の円の内側を敵弾が通るとグレイズ。',
        x + 78, cy + 124, { size: 11, color: C.washiDim, track: 1, alpha: 0.85 });

      // kept on the dark half; over the key art this line loses all contrast
      ctx.globalAlpha = rise * (0.6 + Math.sin(t * 3) * 0.25);
      htext(ctx, 'Z / SPACE で決定', x + 500, VIEW.H - 22, {
        size: 12, color: C.gold, align: 'right', track: 4,
      });
      ctx.restore();
    },
  };

  /* ============================================================== SELECT */
  const select = {
    bg: makeBackdrop(),
    t: 0,
    cursor: 0,
    team: [],

    enter() {
      this.t = 0;
      this.cursor = 0;
      this.team = [];
      G.dbg.setTeam = (keys) => { this.team = keys.slice(0, 3); return this.team; };
      G.dbg.state = () => ({ scene: 'select', team: this.team.slice(), cursor: ORDER[this.cursor] });
    },

    update(dt) {
      this.t += dt;
      this.bg.update(dt);
      if (input.pressed('down')) { this.cursor = (this.cursor + 1) % ORDER.length; audio.play('ui'); }
      if (input.pressed('up')) { this.cursor = (this.cursor + ORDER.length - 1) % ORDER.length; audio.play('ui'); }
      if (input.pressed('bomb')) {
        if (this.team.length) { this.team.pop(); audio.play('ui'); }
        else { G.setScene('title'); audio.play('ui'); }
      }
      if (input.pressed('shot') || input.pressed('confirm')) {
        audio.unlock();
        const key = ORDER[this.cursor];
        if (this.team.length >= 3) {
          this._launch();
        } else if (!this.team.includes(key)) {
          this.team.push(key);
          audio.play('confirm');
          if (this.team.length === 3) audio.play('power');
        } else {
          audio.play('ui');
        }
      }
      if (input.pressed('swap') && this.team.length === 3) this._launch();
    },

    _launch() {
      G.store.lastTeam = this.team.slice();
      saveStore(G.store);
      audio.play('confirm');
      G.setScene('stage', { team: this.team.slice(), difficulty: G.difficulty });
    },

    draw(ctx) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, VIEW.W, VIEW.H); ctx.clip();
      ctx.scale(VIEW.W / PF.w, 1);
      this.bg.draw(ctx);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.fillStyle = rgba('#04040a', 0.74);
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);

      const c = getChar(ORDER[this.cursor]);

      // ---- full-body art, hard right so it never collides with the spec column
      const ART_CX = 1078;
      const sp = G.assets[`sprite_${c.key}`];
      if (sp) {
        const fit = containFit(sp.width, sp.height, 356, 596);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(ART_CX, 380, 0, ART_CX, 380, 300);
        g.addColorStop(0, rgba(c.colors.primary, 0.34));
        g.addColorStop(1, rgba(c.colors.primary, 0));
        ctx.fillStyle = g;
        ctx.fillRect(ART_CX - 320, 60, 640, 660);
        ctx.restore();
        ctx.drawImage(sp, ART_CX - fit.w / 2, 396 - fit.h / 2, fit.w, fit.h);
      }

      // ---- header
      htext(ctx, 'SELECT UNIT  ／  3 機を編成', 56, 62, { size: 12, color: C.gold, track: 6 });
      rule(ctx, 56, 76, VIEW.W - 56, 76, C.line);

      // ---- roster list
      ORDER.forEach((key, i) => {
        const ch = CHARACTERS[key];
        const y = 118 + i * 84;
        const on = i === this.cursor;
        const picked = this.team.indexOf(key);
        ctx.save();
        if (on) {
          ctx.fillStyle = rgba(ch.colors.primary, 0.16);
          ctx.fillRect(48, y - 26, 470, 70);
          ctx.fillStyle = ch.colors.primary;
          ctx.fillRect(48, y - 26, 4, 70);
        }
        const pi = G.assets[`portrait_${key}`];
        if (pi) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(64, y - 20, 58, 58);
          ctx.clip();
          const f = focusFit(pi.width, pi.height, 58, 58, 0.5, 0.24);
          ctx.globalAlpha = picked >= 0 ? 1 : on ? 1 : 0.55;
          ctx.drawImage(pi, 64 + f.x, y - 20 + f.y, f.w, f.h);
          ctx.restore();
          ctx.strokeStyle = rgba(on ? ch.colors.primary : C.line, 1);
          ctx.lineWidth = 1;
          ctx.strokeRect(64.5, y - 19.5, 57, 57);
        }
        htext(ctx, ch.label, 138, y + 4, {
          size: on ? 25 : 21, weight: 700, color: on ? C.washi : C.washiDim,
          track: 2, family: FONT.display,
        });
        htext(ctx, ch.epithet, 138, y + 26, { size: 11, color: on ? ch.colors.glow : C.mute, track: 2 });
        htext(ctx, ch.role, 506, y + 4, { size: 12, color: on ? C.gold : C.mute, align: 'right', track: 1 });
        if (picked >= 0) {
          htext(ctx, `編成 ${picked + 1}`, 506, y + 26, {
            size: 11, weight: 700, color: C.vermilion, align: 'right', track: 2,
          });
        }
        ctx.restore();
      });

      // ---- spec panel for the highlighted pilot
      const px = 556;
      const pxEnd = 892;
      let py = 132;
      ctx.save();
      htext(ctx, c.model, px, py, { size: 11, color: C.mute, track: 4 });
      py += 30;
      ctx.font = font(34, 800, FONT.display);
      ctx.fillStyle = C.washi;
      ctx.textAlign = 'left';
      ctx.fillText(c.epithet, px, py);
      py += 26;
      rule(ctx, px, py, pxEnd, py, rgba(C.gold, 0.5));
      py += 30;
      const specs = [
        ['MAIN', c.shotName],
        ['SUB', c.subName],
        ['FOCUS', c.subHint],
        ['SPELL', `《${c.spell.name}》`],
      ];
      for (const [k, v] of specs) {
        htext(ctx, k, px, py, { size: 10, color: C.mute, track: 3 });
        ctx.font = font(13.5, 400, FONT.body);
        ctx.fillStyle = C.washi;
        ctx.textAlign = 'left';
        ctx.fillText(v, px, py + 20);
        py += 44;
      }
      py += 8;
      const bars = [
        ['火力', c.key === 'kongou' ? 0.95 : c.key === 'kagura' ? 0.86 : c.key === 'yamato' ? 0.9 : c.key === 'pino' ? 0.72 : 0.66],
        ['射程', c.key === 'kagura' ? 1 : c.key === 'kakyoin' ? 0.72 : c.key === 'pino' ? 0.8 : c.key === 'kongou' ? 0.62 : 0.32],
        ['機動', c.stats.fast / 430],
        ['防御', c.key === 'kongou' ? 0.9 : c.key === 'yamato' ? 0.86 : c.key === 'kagura' ? 0.6 : c.key === 'kakyoin' ? 0.55 : 0.5],
      ];
      for (const [label, v] of bars) {
        htext(ctx, label, px, py + 4, { size: 11, color: C.washiDim, track: 2 });
        ctx.fillStyle = '#161a2c';
        ctx.fillRect(px + 46, py - 6, 210, 6);
        ctx.fillStyle = c.colors.primary;
        ctx.fillRect(px + 46, py - 6, 210 * clamp(v, 0, 1), 6);
        py += 24;
      }
      ctx.restore();

      // ---- chosen slots
      const sy = VIEW.H - 118;
      rule(ctx, 56, sy - 26, VIEW.W - 56, sy - 26, C.line);
      htext(ctx, 'FORMATION', 56, sy - 6, { size: 10, color: C.mute, track: 4 });
      for (let i = 0; i < 3; i++) {
        const key = this.team[i];
        const bx = 160 + i * 190;
        ctx.save();
        ctx.strokeStyle = key ? rgba(CHARACTERS[key].colors.primary, 0.9) : C.line;
        ctx.lineWidth = key ? 2 : 1;
        ctx.strokeRect(bx + 0.5, sy - 24.5, 168, 62);
        if (key) {
          const ch = CHARACTERS[key];
          const pi = G.assets[`portrait_${key}`];
          if (pi) {
            ctx.save();
            ctx.beginPath(); ctx.rect(bx + 2, sy - 23, 56, 59); ctx.clip();
            const f = focusFit(pi.width, pi.height, 56, 59, 0.5, 0.24);
            ctx.drawImage(pi, bx + 2 + f.x, sy - 23 + f.y, f.w, f.h);
            ctx.restore();
          }
          htext(ctx, ch.label, bx + 68, sy + 2, { size: 19, weight: 700, color: C.washi, track: 2, family: FONT.display });
          htext(ctx, i === 0 ? '先発' : `控え ${i}`, bx + 68, sy + 24, { size: 10, color: C.mute, track: 2 });
        } else {
          htext(ctx, '空', bx + 84, sy + 14, { size: 18, color: C.mute, align: 'center', track: 2, family: FONT.display });
        }
        ctx.restore();
      }

      const ready = this.team.length === 3;
      ctx.globalAlpha = ready ? 0.7 + Math.sin(this.t * 4) * 0.3 : 0.7;
      htext(ctx, ready ? 'Z で出撃　／　X で取消' : 'Z で選択　／　X で戻る',
        VIEW.W - 56, VIEW.H - 40, { size: 13, color: ready ? C.gold : C.washiDim, align: 'right', track: 4 });
      ctx.restore();
    },
  };

  /* =============================================================== STAGE */
  const stage = {
    game: null,

    enter(params) {
      const team = (params.team && params.team.length ? params.team : (G.store.lastTeam || DEFAULT_TEAM)).slice(0, 3);
      audio.unlock();
      this.game = new Game(G, { team, difficulty: params.difficulty || G.difficulty });
      this.game.bestScore = G.store.best?.[this.game.diff.key]?.score || 0;
      G.game = this.game;

      G.dbg.jumpTo = (x) => this.game.stage.jumpTo(x);
      G.dbg.setChar = (k) => {
        const p = this.game.player;
        if (!p.team.includes(k)) p.team[p.index] = k;
        p.index = p.team.indexOf(k);
        p.char = getChar(k);
        return k;
      };
      G.dbg.bomb = (k) => {
        if (k) G.dbg.setChar(k);
        this.game.gauge = 1;
        this.game.player.startSpell(this.game.api);
        return this.game.player.char.spell.name;
      };
      G.dbg.stress = (n = 1200) => {
        let made = 0;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU * 7;
          const sp = 30 + (i % 70);
          if (fireEnemy({
            x: PF.w / 2, y: PF.h / 2,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            r: 6, type: i % 3 === 0 ? 'needle' : 'pellet',
            color: i % 2 ? '#b07cff' : '#ff6a4a', maxLife: 40,
          })) made++;
        }
        this.game.godmode = true;
        return { requested: n, spawned: made, live: enemyBullets.count };
      };
      G.dbg.autopilot = (v = true) => { this.game.autopilot = !!v; this.game.godmode = !!v; return v; };
      G.dbg.invuln = (v = true) => { this.game.godmode = !!v; return v; };
      G.dbg.state = () => ({
        scene: 'stage', phase: this.game.stage.phase, t: +this.game.time.toFixed(1),
        score: this.game.score, chain: this.game.chain, mult: this.game.multiplier,
        graze: this.game.graze, lives: this.game.lives, level: this.game.level,
        gauge: +this.game.gauge.toFixed(2), enemies: this.game.field.list.length,
        bossHp: this.game.boss ? +this.game.boss.hpFrac.toFixed(3) : null,
        char: this.game.player.char.key,
      });
    },

    update(dt) {
      const g = this.game;
      g.update(dt);
      if ((g.state === 'clear' || g.state === 'gameover') && g.resultAt <= 0) {
        G.setScene('result', { game: g });
      }
    },

    draw(ctx) {
      this.game.draw(ctx);
      hud.draw(ctx, this.game);
      this.game.drawTop(ctx);
    },

    exit() { audio.stopMusic(); },
  };

  /* ============================================================== RESULT */
  const result = {
    t: 0,
    rows: [],
    total: 0,
    rank: 'C',
    cleared: false,
    team: [],

    enter({ game }) {
      this.t = 0;
      this.cleared = game.state === 'clear';
      this.team = game.player.team.slice();
      const noMiss = game.misses === 0;
      const noSpell = game.spellsUsed === 0;
      this.rows = [
        ['SCORE', game.score],
        ['GRAZE BONUS', game.graze * 120],
        ['MAX CHAIN', game.bestChain * 800],
        ['NO MISS', noMiss && this.cleared ? 200000 : 0],
        ['NO SPELL', noSpell && this.cleared ? 150000 : 0],
        ['CLEAR BONUS', this.cleared ? 100000 : 0],
      ];
      this.total = this.rows.reduce((s, r) => s + r[1], 0);
      // Calibrated against measured runs: a clean no-miss clear lands on B,
      // and pushing forward for graze and height-bonus points is what buys A/S.
      this.rank = !this.cleared ? 'D'
        : this.total > 1900000 ? 'S'
        : this.total > 1350000 ? 'A'
        : this.total > 900000 ? 'B' : 'C';

      const key = game.diff.key;
      const best = G.store.best || (G.store.best = {});
      if (!best[key] || this.total > best[key].score) {
        best[key] = { score: this.total, rank: this.rank, team: this.team };
        this.newBest = true;
      } else this.newBest = false;
      saveStore(G.store);
      audio.stopMusic();
      G.dbg.state = () => ({ scene: 'result', total: this.total, rank: this.rank, cleared: this.cleared });
    },

    update(dt) {
      this.t += dt;
      if (this.t > 1.2 && (input.pressed('shot') || input.pressed('confirm'))) {
        audio.play('confirm');
        G.setScene('title');
      }
      if (this.t > 1.2 && input.pressed('bomb')) {
        audio.play('confirm');
        G.setScene('select');
      }
    },

    draw(ctx) {
      ctx.save();
      ctx.fillStyle = C.ink;
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);

      // the two pilots the player did NOT bring — the hook for a replay
      const rest = ORDER.filter((k) => !this.team.includes(k));
      rest.forEach((k, i) => {
        const img = G.assets[`cutin_${k}`];
        if (!img) return;
        const rw = 300;
        const x = VIEW.W - rw * (rest.length - i);
        ctx.save();
        ctx.globalAlpha = 0.26;
        ctx.beginPath(); ctx.rect(x, 0, rw, VIEW.H); ctx.clip();
        const meta = G.manifest[k];
        const f = coverFit(img.width, img.height, rw, VIEW.H, meta.cutinFocus[0], meta.cutinFocus[1]);
        ctx.drawImage(img, x + f.x, f.y, f.w, f.h);
        ctx.restore();
      });
      const wash = ctx.createLinearGradient(0, 0, VIEW.W, 0);
      wash.addColorStop(0, rgba('#04040a', 1));
      wash.addColorStop(0.62, rgba('#04040a', 0.86));
      wash.addColorStop(1, rgba('#04040a', 0.45));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, VIEW.W, VIEW.H);

      const x = 96;
      htext(ctx, this.cleared ? 'MISSION COMPLETE' : 'MISSION FAILED', x, 92, {
        size: 13, weight: 700, color: this.cleared ? C.gold : C.vermilion, track: 8,
      });
      ctx.font = font(52, 800, FONT.display);
      ctx.fillStyle = C.washi;
      ctx.textAlign = 'left';
      ctx.fillText(this.cleared ? 'STAGE 1 突破' : '作戦、中断', x, 148);
      rule(ctx, x, 172, VIEW.W - 380, 172, C.line);

      // score rows count up one after another
      let y = 226;
      this.rows.forEach((r, i) => {
        const k = clamp((this.t - 0.4 - i * 0.22) / 0.5, 0, 1);
        if (k <= 0) return;
        ctx.globalAlpha = Math.min(1, k * 2);
        htext(ctx, r[0], x, y, { size: 12, color: r[1] > 0 ? C.washiDim : C.mute, track: 3 });
        ctx.font = font(22, 700, FONT.body);
        ctx.fillStyle = r[1] > 0 ? C.washi : C.mute;
        ctx.textAlign = 'right';
        ctx.fillText(comma(Math.round(r[1] * ease.outCubic(k))), x + 470, y + 2);
        ctx.globalAlpha = 1;
        y += 38;
      });

      const kk = clamp((this.t - 1.9) / 0.7, 0, 1);
      if (kk > 0) {
        ctx.globalAlpha = kk;
        rule(ctx, x, y + 4, x + 470, y + 4, rgba(C.gold, 0.6));
        htext(ctx, 'TOTAL', x, y + 40, { size: 12, color: C.gold, track: 4 });
        ctx.font = font(46, 700, FONT.body);
        ctx.fillStyle = C.washi;
        ctx.textAlign = 'right';
        ctx.fillText(comma(Math.round(this.total * ease.outCubic(kk))), x + 470, y + 46);
        if (this.newBest) {
          htext(ctx, 'NEW BEST', x + 470, y + 70, { size: 11, weight: 700, color: C.gold, align: 'right', track: 4 });
        }

        // rank
        ctx.save();
        ctx.translate(x + 590, y + 6);
        ctx.globalAlpha = kk;
        ctx.strokeStyle = rgba(C.gold, 0.7);
        ctx.lineWidth = 2;
        ctx.strokeRect(-46, -50, 92, 92);
        ctx.font = font(62, 800, FONT.display);
        ctx.fillStyle = C.gold;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.rank, 0, -2);
        ctx.restore();
        htext(ctx, 'RANK', x + 590, y + 66, { size: 10, color: C.mute, align: 'center', track: 4 });
        ctx.globalAlpha = 1;
      }

      // next-stage hook
      const nk = clamp((this.t - 2.8) / 0.8, 0, 1);
      if (nk > 0 && this.cleared) {
        ctx.globalAlpha = nk;
        const ny = VIEW.H - 150;
        ctx.fillStyle = C.vermilion;
        ctx.fillRect(x, ny - 22, 3, 74);
        htext(ctx, 'NEXT', x + 18, ny, { size: 10, color: C.gold, track: 5 });
        htext(ctx, 'STAGE 2 「墜ちてくる母艦」', x + 18, ny + 28, {
          size: 26, weight: 700, color: C.washi, track: 2, family: FONT.display,
        });
        htext(ctx, `未出撃：${rest.map((k) => CHARACTERS[k].label).join('・')} ── 編成を変えれば、空も変わる。`,
          x + 18, ny + 52, { size: 12, color: C.washiDim, track: 1 });
        ctx.globalAlpha = 1;
      }

      if (this.t > 1.4) {
        ctx.globalAlpha = 0.65 + Math.sin(this.t * 3) * 0.25;
        htext(ctx, 'Z タイトルへ　／　X もう一度編成', VIEW.W - 56, VIEW.H - 40, {
          size: 12, color: C.washiDim, align: 'right', track: 3,
        });
      }
      ctx.restore();
    },
  };

  G.scenes = { title, select, stage, result };
}
