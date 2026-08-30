/**
 * Action-level input. Keyboard state is captured immediately on the DOM events,
 * then sampled once per fixed update so `justPressed` edges are never missed
 * and never fire twice.
 */
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'shot', KeyJ: 'shot', Space: 'shot',
  ShiftLeft: 'slow', ShiftRight: 'slow',
  KeyX: 'bomb', KeyK: 'bomb',
  Tab: 'swap', KeyC: 'swap',
  Escape: 'pause', KeyP: 'pause',
  Enter: 'confirm',
  KeyM: 'mute',
  F1: 'help',
};

const ACTIONS = ['up', 'down', 'left', 'right', 'shot', 'slow', 'bomb', 'swap', 'pause', 'confirm', 'mute', 'help'];
const SWALLOW = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'F1']);

// Gamepad (standard mapping) -> action
const PAD_BUTTONS = {
  0: 'shot', 1: 'bomb', 2: 'slow', 3: 'swap',
  4: 'swap', 5: 'slow', 6: 'slow', 7: 'shot',
  9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right',
};

class Input {
  constructor() {
    this.raw = new Set();
    this.held = new Set();
    this.prev = new Set();
    this.anyKeyEver = false;
    this.padIndex = null;
    this._bind();
  }

  _bind() {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const a = KEYMAP[e.code];
      if (SWALLOW.has(e.code)) e.preventDefault();
      if (!a) return;
      this.raw.add(a);
      this.anyKeyEver = true;
    });
    addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (a) this.raw.delete(a);
    });
    // Releasing focus must not leave a key stuck down.
    addEventListener('blur', () => this.raw.clear());
    addEventListener('gamepadconnected', (e) => { this.padIndex = e.gamepad.index; });
    addEventListener('gamepaddisconnected', () => { this.padIndex = null; });
  }

  /** Call exactly once per fixed update, before reading any action. */
  poll() {
    this.prev = this.held;
    const next = new Set(this.raw);
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      pad.buttons.forEach((b, i) => {
        if (b.pressed && PAD_BUTTONS[i]) next.add(PAD_BUTTONS[i]);
      });
      const [ax, ay] = [pad.axes[0] || 0, pad.axes[1] || 0];
      if (ax < -0.35) next.add('left');
      if (ax > 0.35) next.add('right');
      if (ay < -0.35) next.add('up');
      if (ay > 0.35) next.add('down');
      if (next.size) this.anyKeyEver = true;
    }
    if (next.has('shot')) next.add('confirm');
    this.held = next;
  }

  down(a) { return this.held.has(a); }
  pressed(a) { return this.held.has(a) && !this.prev.has(a); }
  released(a) { return !this.held.has(a) && this.prev.has(a); }

  /** -1 / 0 / +1 on each axis. */
  axisX() { return (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0); }
  axisY() { return (this.down('down') ? 1 : 0) - (this.down('up') ? 1 : 0); }

  reset() { this.raw.clear(); this.held.clear(); this.prev.clear(); }
}

export const input = new Input();
export { ACTIONS };
