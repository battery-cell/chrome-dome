// Seedable Mulberry32 PRNG and dice rolling utilities

export class RNG {
  constructor(seed = Date.now()) {
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min, max) {
    if (max <= min) return min;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  float(min, max) {
    return this.next() * (max - min) + min;
  }

  chance(prob) {
    return this.next() < prob;
  }

  pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  weightedPick(entries) {
    // entries: [{ item, weight }] or [{ weight, ... }]
    let total = 0;
    for (const e of entries) total += Math.max(0, e.weight || 1);
    if (total <= 0) return entries[0];
    let r = this.next() * total;
    for (const e of entries) {
      r -= Math.max(0, e.weight || 1);
      if (r <= 0) return e;
    }
    return entries[entries.length - 1];
  }

  shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  rollDice(expr) {
    if (typeof expr === 'number') return expr;
    if (!expr) return 0;
    const match = String(expr).trim().match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!match) return parseInt(expr, 10) || 0;
    const count = parseInt(match[1], 10);
    const sides = parseInt(match[2], 10);
    const bonus = match[3] ? parseInt(match[3], 10) : 0;
    let sum = bonus;
    for (let i = 0; i < count; i++) {
      sum += this.int(1, sides);
    }
    return Math.max(1, sum);
  }
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function distEuclid(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function distChebyshev(x1, y1, x2, y2) {
  return Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
}

export function distManhattan(x1, y1, x2, y2) {
  return Math.abs(x2 - x1) + Math.abs(y2 - y1);
}
