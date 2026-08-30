/**
 * Fixed-timestep game loop at 60 Hz with a render pass every animation frame.
 * A frame that falls far behind drops updates rather than spiralling.
 */
export const STEP = 1 / 60;
const MAX_STEPS = 5;

export class Loop {
  constructor(update, render) {
    this.update = update;
    this.render = render;
    this.acc = 0;
    this.last = 0;
    this.running = false;
    this.frame = 0;
    // rolling fps window for __dbg.fpsStats()
    this.samples = new Float32Array(240);
    this.sampleAt = 0;
    this.sampleCount = 0;
    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._tick);
  }

  stop() { this.running = false; }

  _tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this._tick);

    const dtMs = now - this.last;
    this.last = now;
    const dt = Math.min(dtMs / 1000, 0.25);

    this.samples[this.sampleAt] = dtMs > 0 ? 1000 / dtMs : 0;
    this.sampleAt = (this.sampleAt + 1) % this.samples.length;
    this.sampleCount = Math.min(this.sampleCount + 1, this.samples.length);

    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS) {
      this.update(STEP);
      this.acc -= STEP;
      steps++;
      this.frame++;
    }
    if (steps === MAX_STEPS) this.acc = 0; // give up on the backlog

    this.render(this.acc / STEP);
  }

  /** Average / minimum fps over the rolling window. */
  stats() {
    if (!this.sampleCount) return { avg: 0, min: 0, samples: 0 };
    let sum = 0;
    let min = Infinity;
    for (let i = 0; i < this.sampleCount; i++) {
      const v = this.samples[i];
      sum += v;
      if (v < min) min = v;
    }
    return {
      avg: +(sum / this.sampleCount).toFixed(1),
      min: +min.toFixed(1),
      samples: this.sampleCount,
    };
  }

  resetStats() { this.sampleCount = 0; this.sampleAt = 0; }
}
