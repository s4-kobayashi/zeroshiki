import { VIEW, C } from './ui/theme.js';
import { Loop, STEP } from './core/loop.js';
import { input } from './core/input.js';
import { loadAssets } from './assets/loader.js';
import { registerScenes } from './ui/scenes.js';
import { audio } from './audio/audio.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
ctx.imageSmoothingQuality = 'high';

const bootEl = document.getElementById('boot');
const bootFill = document.getElementById('boot-fill');
const bootNote = document.getElementById('boot-note');

/** Shared game context handed to every scene. */
export const G = {
  ctx,
  canvas,
  assets: null,
  manifest: null,
  scenes: {},
  scene: null,
  sceneName: '',
  loop: null,
  input,
  time: 0,
  difficulty: 'normal',
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  muted: false,
  /** Scenes push debug entry points here; __dbg proxies to them. */
  dbg: {},

  setScene(name, params) {
    const next = this.scenes[name];
    if (!next) throw new Error(`unknown scene: ${name}`);
    if (this.scene && this.scene.exit) this.scene.exit();
    this.dbg = {};
    this.scene = next;
    this.sceneName = name;
    if (next.enter) next.enter(params || {});
  },
};

function update(dt) {
  input.poll();
  G.time += dt;
  if (input.pressed('mute')) {
    G.muted = !G.muted;
    if (G.audio) G.audio.setMuted(G.muted);
  }
  if (G.scene && G.scene.update) G.scene.update(dt);
}

function renderFrame(alpha) {
  ctx.save();
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  if (G.scene && G.scene.draw) G.scene.draw(ctx, alpha);
  ctx.restore();
}

function fail(err) {
  console.error(err);
  bootNote.textContent = `起動に失敗しました: ${err.message}`;
  bootNote.style.color = C.vermilion;
}

async function boot() {
  try {
    bootNote.textContent = '機体データを展開しています';
    const { manifest, images } = await loadAssets((done, total) => {
      const pct = total ? Math.round((done / total) * 100) : 0;
      bootFill.style.width = `${pct}%`;
      bootNote.textContent = `機体データを展開しています ${String(pct).padStart(3, ' ')}%`;
    });
    G.manifest = manifest;
    G.assets = images;

    registerScenes(G);

    G.loop = new Loop(update, renderFrame);
    G.setScene('title');
    G.loop.start();

    bootEl.classList.add('done');
    setTimeout(() => bootEl.remove(), 600);
    canvas.focus();
  } catch (err) {
    fail(err);
  }
}

G.audio = audio;

// Keep keyboard focus on the canvas, and unlock audio on the first real gesture.
addEventListener('pointerdown', () => { canvas.focus(); audio.unlock(); });
addEventListener('keydown', () => audio.unlock(), { once: false });

window.__dbg = {
  fpsStats: () => G.loop.stats(),
  resetFps: () => G.loop.resetStats(),
  /**
   * Advance the simulation without requestAnimationFrame.
   * A hidden tab never fires rAF, so verification runs drive the loop directly.
   * Returns the wall-clock cost, which doubles as a headless perf measurement.
   */
  step: (seconds = 1, render = true) => {
    const n = Math.round(seconds * 60);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      update(STEP);
      if (render) renderFrame(0);
    }
    const ms = performance.now() - t0;
    return { frames: n, totalMs: +ms.toFixed(1), msPerFrame: +(ms / n).toFixed(2), fpsEquivalent: +(1000 / (ms / n)).toFixed(1) };
  },
  scene: (name, params) => { G.setScene(name, params); return G.sceneName; },
  sceneName: () => G.sceneName,
  setReducedMotion: (v) => { G.reducedMotion = !!v; return G.reducedMotion; },
  setDifficulty: (d) => { G.difficulty = d; return G.difficulty; },
  get: () => G,
  // proxied to whatever the active scene registered
  jumpTo: (...a) => G.dbg.jumpTo?.(...a),
  setChar: (...a) => G.dbg.setChar?.(...a),
  setTeam: (...a) => G.dbg.setTeam?.(...a),
  stress: (...a) => G.dbg.stress?.(...a),
  bomb: (...a) => G.dbg.bomb?.(...a),
  autopilot: (...a) => G.dbg.autopilot?.(...a),
  invuln: (...a) => G.dbg.invuln?.(...a),
  state: (...a) => G.dbg.state?.(...a),
  audioProbe: () => G.audio?.probe?.() ?? null,
};

boot();
