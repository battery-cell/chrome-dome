// Procedural Cyberpunk Web Audio API Synthesizer (zero external asset files needed)

export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  play(name) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (type, fStart, fEnd, dur, vol = 0.12, delay = 0) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), now + delay + dur);
      gain.gain.setValueAtTime(vol, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.01);
    };

    const noise = (dur, vol = 0.14, freq = 800) => {
      const bufferSize = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    };

    switch (name) {
      case 'hit':
        tone('sawtooth', 220, 70, 0.09, 0.11);
        noise(0.06, 0.08, 1200);
        break;
      case 'crit':
        tone('sawtooth', 580, 140, 0.14, 0.14);
        tone('square', 880, 1240, 0.09, 0.08, 0.03);
        break;
      case 'glance':
        tone('triangle', 950, 620, 0.06, 0.08);
        break;
      case 'slash':
        noise(0.09, 0.11, 2800);
        tone('sawtooth', 700, 180, 0.08, 0.08);
        break;
      case 'laser':
        tone('sawtooth', 1200, 260, 0.11, 0.1);
        break;
      case 'shotgun':
        noise(0.16, 0.18, 900);
        tone('sine', 160, 45, 0.15, 0.15);
        break;
      case 'railgun':
        tone('sawtooth', 1800, 90, 0.22, 0.15);
        noise(0.14, 0.14, 2400);
        break;
      case 'explosion':
        noise(0.32, 0.22, 520);
        tone('sine', 120, 28, 0.34, 0.2);
        break;
      case 'emp':
        tone('square', 920, 140, 0.22, 0.11);
        tone('sine', 420, 1600, 0.16, 0.09, 0.04);
        break;
      case 'hack':
        tone('square', 660, 990, 0.06, 0.08, 0);
        tone('square', 990, 1320, 0.07, 0.08, 0.06);
        tone('triangle', 1320, 1760, 0.09, 0.07, 0.12);
        break;
      case 'sandevistan':
        tone('sine', 460, 55, 0.36, 0.18);
        tone('sawtooth', 920, 220, 0.28, 0.08, 0.05);
        break;
      case 'cloak':
        tone('sine', 300, 900, 0.18, 0.08);
        break;
      case 'grapple':
        tone('triangle', 400, 1100, 0.12, 0.1);
        break;
      case 'loot':
        tone('triangle', 520, 780, 0.07, 0.09, 0);
        tone('triangle', 780, 1040, 0.09, 0.09, 0.06);
        break;
      case 'heal':
        tone('sine', 440, 660, 0.12, 0.09, 0);
        tone('sine', 660, 880, 0.14, 0.09, 0.08);
        break;
      case 'levelup':
        tone('square', 440, 440, 0.08, 0.09, 0);
        tone('square', 554, 554, 0.08, 0.09, 0.09);
        tone('square', 659, 659, 0.08, 0.09, 0.18);
        tone('square', 880, 880, 0.2, 0.11, 0.27);
        break;
      case 'kill':
        tone('sawtooth', 320, 80, 0.14, 0.11);
        break;
      case 'door':
        tone('triangle', 220, 340, 0.07, 0.06);
        break;
      case 'equip':
        tone('triangle', 500, 680, 0.06, 0.07);
        break;
      case 'transit':
        tone('sine', 240, 720, 0.24, 0.09);
        break;
      case 'death':
        tone('sawtooth', 260, 42, 0.55, 0.18);
        break;
    }
  }
}
