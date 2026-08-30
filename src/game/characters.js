/**
 * The five pilots.
 *
 * IMAGE BINDING — fixed by the brief, do not reorder:
 *   pino    <- image/ピノ.png        / image/ピノ（必殺技）.png       紫電の皇嬢 アメリア=ノヴァ
 *   kagura  <- image/神楽.png        / image/神楽（必殺技）.png       遠距離ビーム砲撃型 セレスト・アストライア
 *   yamato  <- image/大和.png        / image/大和（必殺技）.png       最強機巫女 桜華・神月・零式
 *   kakyoin <- image/花京院.png      / image/花京院（必殺技）.png     桜華機神・千代
 *   kongou  <- image/金剛.png        / image/金剛（必殺技）.png       紅蓮之巫女・零式
 * assets/manifest.json carries the derived sprite/portrait/cut-in for each key.
 *
 * Every weapon below is taken from the armament list printed on that pilot's own
 * illustration, so the roster reads as five different machines rather than five palettes.
 */
import { TAU, fan } from '../core/math.js';
import { rng } from '../core/rng.js';

export const ORDER = ['pino', 'kagura', 'yamato', 'kakyoin', 'kongou'];

/* ------------------------------------------------------------------ helpers */
const UP = -Math.PI / 2;

function shotsPerLevel(level, table) {
  return table[Math.min(level, table.length) - 1];
}

/* ================================================================ ピノ */
const pino = {
  key: 'pino',
  label: 'ピノ',
  epithet: '紫電の皇嬢',
  model: 'AMELIA NOVA',
  role: 'バランス／追尾',
  colors: { primary: '#b07cff', glow: '#e5d2ff', bullet: '#c9a6ff', sub: '#7ad6ff', dark: '#2a1a45' },
  stats: { fast: 400, slow: 175, power: 1.0, spriteScale: 0.52 },
  shotName: '紫電光剣《ノヴァブレイド》',
  subName: '多連装追尾ミサイル《ルナティック・スウォーム》',
  subHint: '低速でミサイル倍加',
  spell: {
    name: '紫電滅神',
    reading: 'しでんめっしん',
    duration: 2.6,
    color: '#b07cff',
  },
  lines: {
    start: 'ルルナ・プロジェクト、全機出撃。あたしが先頭ね。',
    midboss: '未来演算完了。──そこ、避けられないでしょ?',
    boss: 'どんな敵も、未来も、あたしが全部塗り替えるよ!',
    swap: '交代! ここからはあたしの計算どおりに動いてもらうよ。',
    bomb: '紫電、滅神ッ!',
    clear: '計算どおり。……でも、次はもっと硬いのが来るよ。',
  },

  fire(p, api) {
    const lvl = api.level;
    if (p.t.main <= 0) {
      p.t.main = 0.055;
      const cols = shotsPerLevel(lvl, [1, 2, 2, 3]);
      for (let i = 0; i < cols; i++) {
        const off = (i - (cols - 1) / 2) * 11;
        api.fire({
          x: p.x + off, y: p.y - 18, vx: 0, vy: -1180,
          r: 5, dmg: 1.15, type: 'beam', color: this.colors.bullet, maxLife: 1.2,
        });
      }
      const wings = shotsPerLevel(lvl, [0, 2, 2, 4]);
      for (const a of fan(wings, UP, 0.30 + lvl * 0.02)) {
        api.fire({
          x: p.x, y: p.y - 10, vx: Math.cos(a) * 980, vy: Math.sin(a) * 980,
          r: 4, dmg: 0.75, type: 'shard', color: this.colors.sub, maxLife: 1.2,
        });
      }
    }
    if (p.t.sub <= 0) {
      p.t.sub = api.slow ? 0.16 : 0.30;
      const n = shotsPerLevel(lvl, [1, 1, 2, 2]) * (api.slow ? 2 : 1);
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const a = UP + side * rng.range(0.5, 1.1);
        api.fire({
          x: p.x + side * 16, y: p.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420,
          r: 6, dmg: 2.6, type: 'pellet', color: '#ff9ae8', maxLife: 2.4,
          homing: 7.5, target: api.nearest(p.x, p.y),
        });
      }
    }
  },

  spellRun(p, api, t) {
    // Phase 1: raining lightning columns. Phase 2 (t>1.0): one giant forward blade.
    if (t < 1.6 && p.t.spell <= 0) {
      p.t.spell = 0.055;
      const x = rng.range(30, api.width - 30);
      api.damageColumn(x, 34, 26 * api.dt * 60);
      api.fx.burst(x, rng.range(0, api.height), { n: 4, color: '#e5d2ff', speed: 320, life: 0.3, r: 2 });
      api.fx.shock(x, rng.range(60, api.height - 60), { color: '#b07cff', r: 4, r2: 70, life: 0.28, width: 2 });
      api.camera.shake(0.06);
    }
    if (t > 1.0 && t < 1.06) {
      api.camera.shake(0.55);
      api.camera.freeze(0.08);
      api.camera.flash('#c9a6ff', 0.3, 0.7);
    }
    if (t > 1.0) {
      api.damageColumn(p.x, 150, 78 * api.dt * 60);
      api.defuse(p.x, p.y, 260);
    }
    api.defuse(p.x, p.y, 150);
  },
};

/* ================================================================ 神楽 */
const kagura = {
  key: 'kagura',
  label: '神楽',
  epithet: '星天の狙撃姫',
  model: 'CELESTE ASTRAIA',
  role: '貫通／単体特化',
  colors: { primary: '#3ce0c0', glow: '#c6fff2', bullet: '#7ffff0', sub: '#ffffff', dark: '#0d2b2a' },
  stats: { fast: 420, slow: 150, power: 1.0, spriteScale: 0.5 },
  shotName: '超長距離収束ビーム《アルティメット・ロンギヌス》',
  subName: 'オービタル・キャノン / クァンタム・バリア',
  subHint: '低速で砲台固定＋前方バリア',
  spell: {
    name: '極点狙撃・ロンギヌス',
    reading: 'きょくてんそげき',
    duration: 3.1,
    color: '#3ce0c0',
  },
  lines: {
    start: '射線、確保。あとは引き金を引くだけよ。',
    midboss: '演算完了。この距離なら、外さない。',
    boss: 'この一撃、星の距離すら超えてみせるわ。',
    swap: '交代。……射線は、もう通してあるわ。',
    bomb: '照準固定──貫け。',
    clear: '一撃必中。次の的は、もっと遠いところね。',
  },

  fire(p, api) {
    const lvl = api.level;
    if (p.t.main <= 0) {
      p.t.main = 0.075;
      api.fire({
        x: p.x, y: p.y - 22, vx: 0, vy: -1500,
        r: 6, dmg: 1.5 + lvl * 0.28, type: 'beam', color: this.colors.bullet,
        maxLife: 1.0, hits: 2 + lvl,
      });
    }
    if (p.t.sub <= 0) {
      p.t.sub = 0.12;
      const bits = shotsPerLevel(lvl, [1, 2, 2, 2]);
      for (let i = 0; i < bits; i++) {
        const side = i === 0 ? -1 : 1;
        const bx = p.x + side * (api.slow ? 20 : 44);
        const by = p.y + (api.slow ? -6 : 14);
        const a = api.slow ? UP : UP + side * 0.16;
        api.fire({
          x: bx, y: by, vx: Math.cos(a) * 1250, vy: Math.sin(a) * 1250,
          r: 3.4, dmg: 0.72, type: 'needle', color: '#ffffff', maxLife: 1.0, hits: 2,
        });
      }
    }
    // Quantum barrier: only while focused, and only in a tight forward arc.
    if (api.slow && p.t.barrier <= 0) {
      p.t.barrier = 0.32;
      const n = api.defuseCone(p.x, p.y - 26, 58, UP, 1.5);
      if (n) {
        api.fx.shock(p.x, p.y - 26, { color: '#7ffff0', r: 10, r2: 62, life: 0.3, width: 2 });
        api.score(n * 40);
      }
    }
  },

  spellRun(p, api, t) {
    // One enormous column that follows the pilot, ramping in width.
    const k = Math.min(1, t / 0.35);
    const w = 26 + 150 * k;
    api.damageColumn(p.x, w, (t < 0.35 ? 22 : 62) * api.dt * 60);
    api.defuseColumn(p.x, w + 60);
    if (p.t.spell <= 0) {
      p.t.spell = 0.03;
      api.fx.burst(p.x + rng.range(-w / 2, w / 2), rng.range(0, p.y), {
        n: 3, color: '#c6fff2', speed: 520, life: 0.35, r: 2.4, dir: UP, spread: 0.7,
      });
    }
    if (t < 0.06) {
      api.camera.flash('#7ffff0', 0.4, 0.8);
      api.camera.shake(0.5);
    }
    api.camera.shake(0.05);
  },
};

/* ================================================================ 大和 */
const yamato = {
  key: 'yamato',
  label: '大和',
  epithet: '桜華の機巫女',
  model: 'OHKA-SHINGETSU-REISHIKI',
  role: '近接／反射',
  colors: { primary: '#a06cff', glow: '#ffd6f2', bullet: '#ff9ad5', sub: '#c9a6ff', dark: '#1e1140' },
  stats: { fast: 380, slow: 145, power: 1.0, spriteScale: 0.54 },
  shotName: '神月刀・零式',
  subName: '八咫鏡シールド（反射）',
  subHint: '低速で正面の弾を跳ね返す',
  spell: {
    name: '桜華終焉・神月斬',
    reading: 'おうかしゅうえん・しんげつざん',
    duration: 2.5,
    color: '#a06cff',
  },
  lines: {
    start: 'この力は……皆を守るために。斬り開きます。',
    midboss: '間合いに入りました。──御免。',
    boss: '結界、展開。ここから先は、通しません。',
    swap: '前へ出ます。──皆さん、下がって。',
    bomb: '桜華終焉──神月斬ッ!',
    clear: '斬り抜けました。けれど、まだ奥がいます。',
  },

  fire(p, api) {
    const lvl = api.level;
    // Blade sweep: enormous damage but only right in front of the machine.
    if (p.t.main <= 0) {
      p.t.main = 0.13;
      p.bladePhase = (p.bladePhase || 0) + 1;
      const side = p.bladePhase % 2 === 0 ? -1 : 1;
      api.damageArc(p.x, p.y - 34, 74, UP, 1.5, (5.4 + lvl * 1.5));
      api.defuseCone(p.x, p.y - 30, 66, UP, 1.4);
      api.fx.slash(p.x, p.y - 34, side, this.colors.bullet);
      api.camera.shake(0.035);
    }
    if (p.t.sub <= 0) {
      p.t.sub = 0.09;
      // Her ranged option has to stay viable: the blade is a reward for closing,
      // not a tax on anyone who cannot reach a boss parked at the top of the screen.
      const n = shotsPerLevel(lvl, [4, 5, 6, 7]);
      for (const a of fan(n, UP, 0.85)) {
        api.fire({
          x: p.x, y: p.y - 12, vx: Math.cos(a) * 760, vy: Math.sin(a) * 760,
          r: 7, dmg: 0.82, type: 'petal', color: this.colors.bullet, maxLife: 1.4, spin: 4,
        });
      }
    }
    // Yata mirror: focused fire turns incoming shots into your own.
    if (api.slow && p.t.barrier <= 0) {
      p.t.barrier = 0.1;
      const n = api.reflect(p.x, p.y - 24, 62, UP, 1.7, this.colors.sub);
      if (n) api.score(n * 60);
    }
  },

  spellRun(p, api, t) {
    // Two crossing slashes, then a sakura barrier that keeps eating bullets.
    if (t < 0.05 || (t > 0.42 && t < 0.47)) {
      api.camera.shake(0.5);
      api.camera.freeze(0.07);
      api.camera.flash('#ffd6f2', 0.26, 0.65);
      api.fx.crossSlash(p.x, p.y, t < 0.2 ? 1 : -1, this.colors.bullet);
      api.damageAll(46);
    }
    if (p.t.spell <= 0) {
      p.t.spell = 0.06;
      api.damageArea(p.x, p.y, 190 + t * 90, 6 * api.dt * 60);
      api.defuse(p.x, p.y, 200 + t * 100);
      for (let i = 0; i < 3; i++) api.fx.petal(rng.range(0, api.width), rng.range(0, api.height));
    }
  },
};

/* ================================================================ 花京院 */
const kakyoin = {
  key: 'kakyoin',
  label: '花京院',
  epithet: '桜華機神・千代',
  model: 'SAKURAMIKO ULTIMATE',
  role: '広範囲／自律支援',
  colors: { primary: '#ff5a6e', glow: '#ffd7dd', bullet: '#ff8fa3', sub: '#ffffff', dark: '#3a0f18' },
  stats: { fast: 392, slow: 160, power: 1.0, spriteScale: 0.53 },
  shotName: '桜華双剣『千華・万華』',
  subName: '全方位支援AI『巫桜』',
  subHint: '低速で双剣が正面ロック',
  spell: {
    name: '桜神降臨・零式',
    reading: 'さくらしんこうりん・れいしき',
    duration: 2.3,
    color: '#ff5a6e',
  },
  lines: {
    start: 'この力は、皆を守るために──全てを祈りに変えて。',
    midboss: '巫桜、支援をお願い。……いきます!',
    boss: '桜よ、世界を浄化し、未来を咲かせて!',
    swap: '交代しますっ! ……ここは、わたしが受け持ちます!',
    bomb: '桜神降臨──零式ッ!',
    clear: 'みんな、無事……よかった。まだ終わりじゃないけど。',
  },

  fire(p, api) {
    const lvl = api.level;
    if (p.t.main <= 0) {
      p.t.main = 0.07;
      const n = shotsPerLevel(lvl, [3, 5, 5, 7]);
      const spread = api.slow ? 0.32 : 0.78;
      for (const a of fan(n, UP, spread)) {
        api.fire({
          x: p.x, y: p.y - 16, vx: Math.cos(a) * 1020, vy: Math.sin(a) * 1020,
          r: 4.6, dmg: 0.86, type: 'shard', color: this.colors.bullet, maxLife: 1.1,
        });
      }
    }
    // Twin blades: orbit while moving, lock forward while focused. Contact damage.
    p.orbit = (p.orbit || 0) + api.dt * (api.slow ? 1.5 : 5.2);
    const R = api.slow ? 34 : 56;
    for (let i = 0; i < 2; i++) {
      const a = api.slow ? UP + (i ? 0.26 : -0.26) : p.orbit + i * Math.PI;
      const bx = p.x + Math.cos(a) * R;
      const by = p.y + Math.sin(a) * R;
      p.drones[i].x = bx;
      p.drones[i].y = by;
      api.damageArea(bx, by, 22, (1.6 + lvl * 0.5) * api.dt * 60);
    }
    if (p.t.sub <= 0) {
      p.t.sub = 0.22;
      const tgt = api.nearest(p.x, p.y);
      for (let i = 0; i < 2; i++) {
        const d = p.drones[i];
        const a = tgt ? Math.atan2(tgt.y - d.y, tgt.x - d.x) : UP;
        api.fire({
          x: d.x, y: d.y, vx: Math.cos(a) * 900, vy: Math.sin(a) * 900,
          r: 3.6, dmg: 0.7, type: 'needle', color: '#ffffff', maxLife: 1.1,
        });
      }
    }
  },

  spellRun(p, api, t) {
    // Rings of petals blooming outward from the pilot.
    if (p.t.spell <= 0) {
      p.t.spell = 0.075;
      const n = 22;
      const off = t * 3.1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + off;
        api.fire({
          x: p.x, y: p.y, vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
          r: 9, dmg: 3.4, type: 'petal', color: this.colors.bullet, maxLife: 1.6, spin: 5, hits: 3,
        });
      }
      api.defuse(p.x, p.y, 150 + t * 130);
      api.camera.shake(0.09);
    }
    if (t < 0.06) {
      api.camera.flash('#ffd7dd', 0.34, 0.7);
      api.fx.shock(p.x, p.y, { color: '#ff8fa3', r: 20, r2: 420, life: 0.55, width: 6 });
    }
    // 巫桜's blessing: the only spell that pays part of itself back.
    if (t > 2.2) api.refundGauge(0.25);
  },
};

/* ================================================================ 金剛 */
const kongou = {
  key: 'kongou',
  label: '金剛',
  epithet: '紅蓮之巫女・零式',
  model: 'GUREN-NO-MIKO',
  role: '高火力／制圧',
  colors: { primary: '#ff6a2a', glow: '#ffe0a8', bullet: '#ffb347', sub: '#ff3b2f', dark: '#3d1206' },
  stats: { fast: 366, slow: 138, power: 1.0, spriteScale: 0.55 },
  shotName: '天照剣『アマテラス』',
  subName: '神器砲『八咫鏡砲』／八咫結界陣',
  subHint: '低速で周囲の敵弾を減速',
  spell: {
    name: '神楽舞・零',
    reading: 'かぐらまい・ぜろ',
    duration: 3.0,
    color: '#ff6a2a',
  },
  lines: {
    start: '我が剣は裁きの光。我が舞は世界の理。',
    midboss: '脆い。……その程度で、私の前に立つな。',
    boss: '因果の律、ここに書き換える。',
    swap: '退がれ。……ここから先は、私の間合いだ。',
    bomb: '神楽舞──零ォッ!',
    clear: '掃討完了。だが、天はまだ濁ったままだ。',
  },

  fire(p, api) {
    const lvl = api.level;
    if (p.t.main <= 0) {
      p.t.main = 0.085;
      const cols = shotsPerLevel(lvl, [1, 1, 2, 2]);
      for (let i = 0; i < cols; i++) {
        const off = (i - (cols - 1) / 2) * 17;
        api.fire({
          x: p.x + off, y: p.y - 20, vx: 0, vy: -1080,
          r: 9, dmg: 2.15 + lvl * 0.3, type: 'beam', color: this.colors.bullet, maxLife: 1.1, hits: 2,
        });
      }
    }
    // Yata cannon charges on its own and punches straight through a formation.
    if (p.t.sub <= 0) {
      p.t.sub = api.slow ? 1.15 : 1.6;
      api.fire({
        x: p.x, y: p.y - 26, vx: 0, vy: -740,
        r: 20, dmg: 9, type: 'pellet', color: '#ffe0a8', maxLife: 1.6, hits: 8, scale: 1.1,
      });
      api.fx.shock(p.x, p.y - 26, { color: '#ffb347', r: 12, r2: 74, life: 0.3, width: 3 });
      api.camera.shake(0.05);
    }
    // Yata ward: focused fire drags nearby bullets down to a crawl.
    if (api.slow) api.dragBullets(p.x, p.y, 96, 0.42);
  },

  spellRun(p, api, t) {
    // Causality interference: the whole field slows while Amaterasu sweeps.
    api.globalBulletScale(0.2);
    if (p.t.spell <= 0) {
      p.t.spell = 0.16;
      const n = 12;
      const off = t * 2.3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + off;
        api.fire({
          x: p.x, y: p.y, vx: Math.cos(a) * 900, vy: Math.sin(a) * 900,
          r: 11, dmg: 5.2, type: 'beam', color: this.colors.bullet, maxLife: 1.2, hits: 6,
        });
      }
      api.damageAll(16);
      api.camera.shake(0.14);
    }
    if (t < 0.06) {
      api.camera.flash('#ffe0a8', 0.42, 0.8);
      api.camera.freeze(0.1);
    }
    api.defuse(p.x, p.y, 170);
  },
};

export const CHARACTERS = { pino, kagura, yamato, kakyoin, kongou };

export const DEFAULT_TEAM = ['kongou', 'pino', 'kagura'];

export function getChar(key) {
  const c = CHARACTERS[key];
  if (!c) throw new Error(`unknown character: ${key}`);
  return c;
}
