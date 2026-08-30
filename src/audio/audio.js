/**
 * Hand-written WebAudio synth. No sample files, no network.
 * Everything is scheduled a bar ahead so the loop never stutters under load.
 */
const A4 = 440;
const NOTE = { C: -9, 'C#': -8, D: -7, 'D#': -6, E: -5, F: -4, 'F#': -3, G: -2, 'G#': -1, A: 0, 'A#': 1, B: 2 };

function hz(name, octave) {
  return A4 * Math.pow(2, (NOTE[name] + (octave - 4) * 12) / 12);
}

// Minor-key riffs; the boss track is the stage track a fifth down and faster.
const SCALE_A = ['A', 'C', 'D', 'E', 'G'];

class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.track = null;
    this.nextBar = 0;
    this.bar = 0;
    this.bpm = 148;
    this.intensity = 0;
    this.noise = null;
    this.lastSfx = new Map();
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.42;
    this.musicBus.connect(this.master);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    // one shared noise buffer for drums / explosions
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    this.ready = true;
    this.nextBar = this.ctx.currentTime + 0.08;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
  }

  /* ----------------------------------------------------------------- voices */
  _env(node, t, a, d, s, r, peak = 1) {
    const g = node.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + a);
    g.exponentialRampToValueAtTime(Math.max(0.0001, peak * s), t + a + d);
    g.exponentialRampToValueAtTime(0.0001, t + a + d + r);
  }

  _tone(t, freq, { type = 'square', dur = 0.2, gain = 0.2, bus = 'sfx', detune = 0, slideTo = 0, filter = 0, q = 1 } = {}) {
    if (!this.ready) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    o.detune.value = detune;
    let node = o;
    if (filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filter, t);
      f.Q.value = q;
      o.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    this._env(g, t, 0.008, dur * 0.35, 0.35, dur * 0.6, gain);
    o.start(t);
    o.stop(t + dur + 0.15);
  }

  _noise(t, { dur = 0.2, gain = 0.3, bus = 'sfx', hp = 400, lp = 6000, sweep = 0 } = {}) {
    if (!this.ready) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(hp, t);
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(lp, t);
    if (sweep) lpf.frequency.exponentialRampToValueAtTime(Math.max(120, sweep), t + dur);
    const g = this.ctx.createGain();
    s.connect(hpf); hpf.connect(lpf); lpf.connect(g);
    g.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    this._env(g, t, 0.004, dur * 0.3, 0.2, dur * 0.7, gain);
    s.start(t);
    s.stop(t + dur + 0.1);
  }

  /* -------------------------------------------------------------------- sfx */
  play(name, opt = {}) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime;
    // rate-limit the machine-gun sounds so they never pile into clipping
    const gate = { shot: 0.055, graze: 0.045, hit: 0.03, item: 0.03 }[name];
    if (gate) {
      const last = this.lastSfx.get(name) || 0;
      if (now - last < gate) return;
      this.lastSfx.set(name, now);
    }
    switch (name) {
      case 'shot':
        this._tone(now, 880, { type: 'square', dur: 0.06, gain: 0.045, slideTo: 1500, filter: 4200 });
        break;
      case 'hit':
        this._noise(now, { dur: 0.05, gain: 0.07, hp: 1800, lp: 9000 });
        break;
      case 'kill':
        this._noise(now, { dur: 0.3, gain: 0.28, hp: 180, lp: 5200, sweep: 300 });
        this._tone(now, 220, { type: 'triangle', dur: 0.25, gain: 0.16, slideTo: 60 });
        break;
      case 'bigkill':
        this._noise(now, { dur: 0.9, gain: 0.42, hp: 60, lp: 6000, sweep: 120 });
        this._tone(now, 150, { type: 'sawtooth', dur: 0.7, gain: 0.24, slideTo: 40, filter: 900 });
        break;
      case 'graze':
        this._tone(now, 2400, { type: 'sine', dur: 0.05, gain: 0.05, slideTo: 3600 });
        break;
      case 'item':
        this._tone(now, 1200, { type: 'triangle', dur: 0.07, gain: 0.06, slideTo: 1900 });
        break;
      case 'power':
        this._tone(now, 700, { type: 'square', dur: 0.1, gain: 0.09, slideTo: 1400, filter: 3000 });
        break;
      case 'swap':
        this._tone(now, 300, { type: 'sawtooth', dur: 0.28, gain: 0.16, slideTo: 1500, filter: 2600 });
        this._noise(now, { dur: 0.24, gain: 0.16, hp: 900, lp: 9000, sweep: 500 });
        break;
      case 'bomb':
        this._tone(now, 120, { type: 'sawtooth', dur: 1.1, gain: 0.3, slideTo: 800, filter: 1800 });
        this._noise(now, { dur: 1.0, gain: 0.32, hp: 90, lp: 8000, sweep: 300 });
        this._tone(now + 0.08, 660, { type: 'square', dur: 0.5, gain: 0.14, slideTo: 220 });
        break;
      case 'miss':
        this._noise(now, { dur: 0.8, gain: 0.36, hp: 60, lp: 3000, sweep: 90 });
        this._tone(now, 400, { type: 'sawtooth', dur: 0.9, gain: 0.2, slideTo: 45, filter: 1200 });
        break;
      case 'spell':
        this._tone(now, 440, { type: 'sine', dur: 0.9, gain: 0.16, slideTo: 110 });
        this._noise(now, { dur: 0.7, gain: 0.14, hp: 300, lp: 3000, sweep: 200 });
        break;
      case 'warn':
        this._tone(now, 660, { type: 'square', dur: 0.16, gain: 0.14 });
        this._tone(now + 0.2, 660, { type: 'square', dur: 0.16, gain: 0.14 });
        break;
      case 'ui':
        this._tone(now, 900, { type: 'triangle', dur: 0.05, gain: 0.08 });
        break;
      case 'confirm':
        this._tone(now, 660, { type: 'triangle', dur: 0.09, gain: 0.11 });
        this._tone(now + 0.07, 990, { type: 'triangle', dur: 0.14, gain: 0.11 });
        break;
      case 'clear':
        [0, 0.13, 0.26, 0.44].forEach((d, i) => {
          this._tone(now + d, hz(['A', 'C', 'E', 'A'][i], i === 3 ? 5 : 4), {
            type: 'triangle', dur: 0.5, gain: 0.16,
          });
        });
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ music */
  setTrack(name) {
    if (this.track === name) return;
    this.track = name;
    this.bar = 0;
    if (this.ready) this.nextBar = Math.max(this.nextBar, this.ctx.currentTime + 0.05);
  }

  /** 0..1 — pushes the boss track faster and brighter as the fight escalates. */
  setIntensity(v) { this.intensity = v; }

  /** Call once per frame; schedules whole bars slightly ahead of the clock. */
  tick() {
    if (!this.ready || !this.track || this.muted) return;
    const now = this.ctx.currentTime;
    while (this.nextBar < now + 0.35) {
      this._scheduleBar(this.nextBar);
      const bpm = this.bpm * (this.track === 'boss' ? 1.06 + this.intensity * 0.14 : 1);
      this.nextBar += (60 / bpm) * 4;
      this.bar++;
    }
  }

  _scheduleBar(t) {
    const bpm = this.bpm * (this.track === 'boss' ? 1.06 + this.intensity * 0.14 : 1);
    const beat = 60 / bpm;
    const step = beat / 4; // 16ths
    const bar = this.bar;

    if (this.track === 'quiet') {
      // one held pad, nothing else — the calm before the boss
      this._tone(t, hz('A', 2), { type: 'sine', dur: beat * 4, gain: 0.10, bus: 'music', filter: 500 });
      this._tone(t, hz('E', 3), { type: 'sine', dur: beat * 4, gain: 0.07, bus: 'music', filter: 500 });
      return;
    }

    const boss = this.track === 'boss';
    const root = boss ? 'D' : 'A';
    const oct = boss ? 2 : 2;

    // --- drums
    for (let s = 0; s < 16; s++) {
      const tt = t + s * step;
      if (s % 4 === 0) this._noise(tt, { dur: 0.09, gain: 0.30, hp: 40, lp: 260, sweep: 50, bus: 'music' });
      if (s % 8 === 4) this._noise(tt, { dur: 0.16, gain: 0.20, hp: 900, lp: 7000, bus: 'music' });
      if (s % 2 === 1) this._noise(tt, { dur: 0.035, gain: 0.055, hp: 6000, lp: 14000, bus: 'music' });
    }

    // --- bass: driving eighths on the root, with a lift every 4th bar
    const bassNotes = boss
      ? ['D', 'D', 'F', 'D', 'A#', 'A#', 'A', 'A']
      : ['A', 'A', 'A', 'C', 'G', 'G', 'F', 'F'];
    for (let s = 0; s < 8; s++) {
      const n = bassNotes[(s + (bar % 2 ? 4 : 0)) % bassNotes.length];
      this._tone(t + s * beat * 0.5, hz(n, oct), {
        type: 'sawtooth', dur: beat * 0.44, gain: 0.16, bus: 'music',
        filter: 380 + this.intensity * 700, q: 6,
      });
    }

    // --- lead arpeggio: sparse in the stage, insistent in the boss
    const density = boss ? 16 : 8;
    for (let s = 0; s < density; s++) {
      if (!boss && s % 2 === 1) continue;
      const idx = (s + bar * 3) % SCALE_A.length;
      const note = SCALE_A[idx];
      const o = 4 + ((s + bar) % 3 === 0 ? 1 : 0);
      this._tone(t + s * (beat * 4 / density), hz(note, o), {
        type: 'square', dur: beat * 0.3, gain: boss ? 0.075 : 0.055, bus: 'music',
        filter: 2600 + this.intensity * 2600,
      });
    }

    // --- pad every other bar for air
    if (bar % 2 === 0) {
      this._tone(t, hz(root, 3), { type: 'sine', dur: beat * 3.6, gain: 0.075, bus: 'music', filter: 900 });
      this._tone(t, hz(boss ? 'A' : 'E', 3), { type: 'sine', dur: beat * 3.6, gain: 0.055, bus: 'music', filter: 900 });
    }
  }

  stopMusic() { this.track = null; }

  probe() {
    return {
      state: this.ctx ? this.ctx.state : 'none',
      ready: this.ready,
      muted: this.muted,
      track: this.track,
      bar: this.bar,
      intensity: +this.intensity.toFixed(2),
      buses: this.ready ? { music: this.musicBus.gain.value, sfx: this.sfxBus.gain.value } : null,
    };
  }
}

export const audio = new Audio();
