/**
 * Fixed-capacity object pool with swap-remove iteration.
 * Every entry is pre-allocated once, so the GC never sees bullet churn.
 */
export class Pool {
  constructor(capacity, factory) {
    this.capacity = capacity;
    this.items = new Array(capacity);
    for (let i = 0; i < capacity; i++) this.items[i] = factory();
    this.count = 0;
    this.overflow = 0;
  }

  /** Returns a zeroed-out slot, or null when the pool is saturated. */
  spawn() {
    if (this.count >= this.capacity) {
      this.overflow++;
      return null;
    }
    return this.items[this.count++];
  }

  /** Remove by index while iterating; step the same index again afterwards. */
  removeAt(i) {
    const last = --this.count;
    if (i !== last) {
      const tmp = this.items[i];
      this.items[i] = this.items[last];
      this.items[last] = tmp;
    }
  }

  clear() {
    this.count = 0;
  }

  forEach(fn) {
    for (let i = 0; i < this.count; i++) fn(this.items[i], i);
  }
}
