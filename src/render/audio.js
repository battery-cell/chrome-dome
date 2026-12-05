// Grounded Gritty Cyberpunk Web Audio Engine
// Built around a master dynamics compressor, soft-clip saturator, and concrete-alley convolution reverb
// for heavy, punchy firearms and tactile mechanical SFX (zero 8-bit arcade bleeps).

function makeSaturationCurve(drive = 2.4) {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.punchBus = null;
    this.reverbSend = null;
    this.noiseBuffer = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.setupBuses(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setupBuses(ctx) {
    // Shared 2-second white noise buffer (reused across all shots/impacts)
    const nLen = Math.floor(ctx.sampleRate * 2.0);
    const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      nData[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = nBuf;

    // Master dynamics compressor: keeps punchy transients thick & loud without harsh digital clipping
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -13;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.14;

    const outGain = ctx.createGain();
    outGain.gain.value = 0.88;
    comp.connect(outGain);
    outGain.connect(ctx.destination);
    this.master = comp;

    // Saturated punch bus for firearms, explosions & heavy impacts
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeSaturationCurve(2.6);
    shaper.oversample = '2x';
    shaper.connect(comp);
    this.punchBus = shaper;

    // Synthetic concrete-corridor room tail (short dark impulse response for gunshot realism)
    const revLen = Math.floor(ctx.sampleRate * 0.48);
    const irBuf = ctx.createBuffer(2, revLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const chData = irBuf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < revLen; i++) {
        const t = i / revLen;
        const env = Math.pow(1 - t, 3.4);
        const raw = (Math.random() * 2 - 1) * env;
        // Progressive lowpass darkening of room reflections
        lp = lp * 0.72 + raw * 0.28;
        chData[i] = lp;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = irBuf;
    const revFilter = ctx.createBiquadFilter();
    revFilter.type = 'lowpass';
    revFilter.frequency.value = 2100;
    const revGain = ctx.createGain();
    revGain.gain.value = 0.34;
    convolver.connect(revFilter);
    revFilter.connect(revGain);
    revGain.connect(comp);
    this.reverbSend = convolver;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  // Slight organic variation so repeated gunfire never sounds robotic
  jitter(spread = 0.06) {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  play(name, baseDelay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime + Math.max(0, baseDelay || 0);

    // Filtered noise burst helper (supports dry/punch/reverb routing & frequency sweeps)
    const noiseBurst = ({
      delay = 0,
      dur = 0.12,
      vol = 0.3,
      filterType = 'bandpass',
      freqStart = 1200,
      freqEnd = null,
      q = 1.0,
      attack = 0.002,
      punch = false,
      reverb = 0,
    }) => {
      const t0 = now + delay;
      const atk = Math.min(attack, dur * 0.45);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const offset = Math.random() * Math.max(0.05, 1.8 - dur);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, t0);
      filter.frequency.setValueAtTime(Math.max(25, freqStart), t0);
      if (freqEnd !== null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + dur);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + atk);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(punch ? this.punchBus : this.master);

      if (reverb > 0 && this.reverbSend) {
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(reverb, t0);
        gain.connect(rg);
        rg.connect(this.reverbSend);
      }

      src.start(t0, offset, dur + 0.02);
    };

    // Sub-bass / resonant body tone helper
    const bodyTone = ({
      delay = 0,
      dur = 0.1,
      vol = 0.3,
      type = 'sine',
      fStart = 180,
      fEnd = 42,
      attack = 0.002,
      punch = false,
      reverb = 0,
    }) => {
      const t0 = now + delay;
      const atk = Math.min(attack, dur * 0.45);
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, fStart), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + atk);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);

      osc.connect(gain);
      gain.connect(punch ? this.punchBus : this.master);

      if (reverb > 0 && this.reverbSend) {
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(reverb, t0);
        gain.connect(rg);
        rg.connect(this.reverbSend);
      }

      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
    };

    // Mechanical metallic click / bolt rack helper
    const mechClick = (delay = 0, freq = 3200, vol = 0.12, dur = 0.028) => {
      noiseBurst({
        delay,
        dur,
        vol,
        filterType: 'bandpass',
        freqStart: freq * this.jitter(0.07),
        q: 5.5,
        attack: 0.001,
      });
    };

    // Core ballistic shot builder (crack + chest sub-thump + propellant boom + slide clack)
    const fireBallisticShot = (delay = 0, cfg = {}) => {
      const j = this.jitter(0.055);
      const {
        crackVol = 0.65,
        crackFreq = 2600,
        crackDur = 0.032,
        thumpVol = 0.58,
        thumpStart = 185,
        thumpEnd = 42,
        thumpDur = 0.095,
        boomVol = 0.42,
        boomStart = 950,
        boomEnd = 190,
        boomDur = 0.145,
        tailReverb = 0.45,
        boltDelay = 0.048,
        boltFreq = 3600,
        boltVol = 0.1,
      } = cfg;

      // 1. Supersonic muzzle crack (sharp transient snap)
      noiseBurst({
        delay,
        dur: crackDur,
        vol: crackVol,
        filterType: 'highpass',
        freqStart: crackFreq * j,
        q: 0.9,
        attack: 0.001,
        punch: true,
        reverb: tailReverb * 0.5,
      });

      // 2. Chest-punch sub-bass thump
      bodyTone({
        delay,
        dur: thumpDur,
        vol: thumpVol,
        type: 'sine',
        fStart: thumpStart * j,
        fEnd: thumpEnd,
        attack: 0.0015,
        punch: true,
      });
      bodyTone({
        delay,
        dur: thumpDur * 0.55,
        vol: thumpVol * 0.32,
        type: 'triangle',
        fStart: thumpStart * 1.45 * j,
        fEnd: thumpEnd * 1.2,
        attack: 0.001,
        punch: true,
      });

      // 3. Low-mid propellant blast & concrete alley reverb tail
      noiseBurst({
        delay: delay + 0.004,
        dur: boomDur,
        vol: boomVol,
        filterType: 'lowpass',
        freqStart: boomStart * j,
        freqEnd: boomEnd,
        q: 0.8,
        attack: 0.003,
        punch: true,
        reverb: tailReverb,
      });

      // 4. Mechanical slide / bolt cycling clack
      if (boltVol > 0) {
        mechClick(delay + boltDelay, boltFreq, boltVol, 0.025);
      }
    };

    switch (name) {
      // ================================================================
      // PUNCHY FIREARMS & HEAVY ORDNANCE
      // ================================================================

      case 'pistol': {
        // Heavy .45 / 10mm tactical sidearm — sharp crack, solid punch, clean slide snap
        fireBallisticShot(0, {
          crackVol: 0.7,
          crackFreq: 2500,
          crackDur: 0.032,
          thumpVol: 0.62,
          thumpStart: 195,
          thumpEnd: 44,
          thumpDur: 0.095,
          boomVol: 0.44,
          boomStart: 1150,
          boomEnd: 210,
          boomDur: 0.14,
          tailReverb: 0.48,
          boltDelay: 0.052,
          boltFreq: 3800,
          boltVol: 0.11,
        });
        break;
      }

      case 'smart_pistol': {
        // Micro-gyro lock click (20ms) -> tight compensated high-velocity handgun bark
        mechClick(0, 4400, 0.07, 0.014);
        fireBallisticShot(0.022, {
          crackVol: 0.62,
          crackFreq: 3100,
          crackDur: 0.028,
          thumpVol: 0.56,
          thumpStart: 210,
          thumpEnd: 50,
          thumpDur: 0.085,
          boomVol: 0.38,
          boomStart: 1350,
          boomEnd: 260,
          boomDur: 0.125,
          tailReverb: 0.4,
          boltDelay: 0.045,
          boltFreq: 4200,
          boltVol: 0.09,
        });
        break;
      }

      case 'smg': {
        // 3-round rapid tactical burst with chattering bolt & concrete room snap
        const offsets = [0, 0.068, 0.136];
        offsets.forEach((off, idx) => {
          fireBallisticShot(off, {
            crackVol: idx === 0 ? 0.56 : 0.5,
            crackFreq: 2800,
            crackDur: 0.024,
            thumpVol: 0.48,
            thumpStart: 215,
            thumpEnd: 52,
            thumpDur: 0.068,
            boomVol: 0.34,
            boomStart: 1250,
            boomEnd: 240,
            boomDur: 0.09,
            tailReverb: idx === 2 ? 0.48 : 0.25,
            boltDelay: 0.032,
            boltFreq: 4100,
            boltVol: 0.08,
          });
        });
        break;
      }

      case 'shotgun': {
        // Massive 12-gauge flechette cannon + metallic shell rack
        fireBallisticShot(0, {
          crackVol: 0.82,
          crackFreq: 1800,
          crackDur: 0.055,
          thumpVol: 0.85,
          thumpStart: 155,
          thumpEnd: 29,
          thumpDur: 0.19,
          boomVol: 0.72,
          boomStart: 920,
          boomEnd: 130,
          boomDur: 0.28,
          tailReverb: 0.72,
          boltVol: 0,
        });
        // Flechette shredder air-tear
        noiseBurst({
          delay: 0.012,
          dur: 0.11,
          vol: 0.24,
          filterType: 'bandpass',
          freqStart: 4200,
          freqEnd: 1900,
          q: 1.8,
          punch: true,
        });
        // Heavy pump-action rack ("chk-CHK")
        mechClick(0.21, 2100, 0.13, 0.035);
        mechClick(0.27, 2900, 0.15, 0.032);
        break;
      }

      case 'autocannon': {
        // Heavy industrial 20mm twin turret thud-thud
        [0, 0.095].forEach((off) => {
          fireBallisticShot(off, {
            crackVol: 0.62,
            crackFreq: 1700,
            crackDur: 0.04,
            thumpVol: 0.74,
            thumpStart: 140,
            thumpEnd: 34,
            thumpDur: 0.13,
            boomVol: 0.56,
            boomStart: 760,
            boomEnd: 140,
            boomDur: 0.17,
            tailReverb: 0.55,
            boltDelay: 0.055,
            boltFreq: 1850,
            boltVol: 0.13,
          });
        });
        break;
      }

      case 'emp_gun': {
        // Heavy electromagnetic pulse rifle — punchy discharge slam + high-voltage crackle (no laser pew)
        fireBallisticShot(0, {
          crackVol: 0.6,
          crackFreq: 3200,
          crackDur: 0.035,
          thumpVol: 0.68,
          thumpStart: 175,
          thumpEnd: 36,
          thumpDur: 0.13,
          boomVol: 0.36,
          boomStart: 1400,
          boomEnd: 220,
          boomDur: 0.15,
          tailReverb: 0.42,
          boltDelay: 0.04,
          boltFreq: 4800,
          boltVol: 0.08,
        });
        // Crackling arc discharge buzz
        noiseBurst({
          delay: 0.008,
          dur: 0.14,
          vol: 0.24,
          filterType: 'bandpass',
          freqStart: 3800,
          freqEnd: 950,
          q: 3.5,
          punch: true,
        });
        bodyTone({
          delay: 0.01,
          dur: 0.13,
          vol: 0.14,
          type: 'sawtooth',
          fStart: 120,
          fEnd: 48,
          punch: true,
        });
        break;
      }

      case 'plasma': {
        // Pressurized thermal plasma rifle — deep ignition KRA-WHOOM + molten vent hiss
        fireBallisticShot(0, {
          crackVol: 0.58,
          crackFreq: 2100,
          crackDur: 0.042,
          thumpVol: 0.78,
          thumpStart: 165,
          thumpEnd: 32,
          thumpDur: 0.16,
          boomVol: 0.62,
          boomStart: 880,
          boomEnd: 160,
          boomDur: 0.22,
          tailReverb: 0.56,
          boltVol: 0,
        });
        // Pressurized plasma sizzle / heat-vent hiss
        noiseBurst({
          delay: 0.02,
          dur: 0.2,
          vol: 0.24,
          filterType: 'bandpass',
          freqStart: 3200,
          freqEnd: 900,
          q: 1.4,
          attack: 0.015,
          reverb: 0.25,
        });
        break;
      }

      case 'railgun': {
        // Hypersonic Gauss Railgun — brief coil snap -> DEAFENING whip-crack + monstrous sub-drop + steel ring
        // Tiny 22ms electromagnetic capacitor snap
        bodyTone({ delay: 0, dur: 0.025, vol: 0.12, type: 'triangle', fStart: 380, fEnd: 920 });
        // Massive hypersonic detonation crack
        fireBallisticShot(0.02, {
          crackVol: 0.92,
          crackFreq: 2400,
          crackDur: 0.055,
          thumpVol: 0.92,
          thumpStart: 210,
          thumpEnd: 25,
          thumpDur: 0.24,
          boomVol: 0.76,
          boomStart: 1450,
          boomEnd: 120,
          boomDur: 0.34,
          tailReverb: 0.85,
          boltVol: 0,
        });
        // Resonant rail barrel metallic ring
        bodyTone({
          delay: 0.022,
          dur: 0.26,
          vol: 0.14,
          type: 'sine',
          fStart: 1180 * this.jitter(0.03),
          fEnd: 960,
          reverb: 0.5,
        });
        mechClick(0.24, 2400, 0.12, 0.04);
        break;
      }

      case 'neural_lance': {
        // Black-ICE Neural Lance — visceral sub-pressure collapse + glass-like phase shear
        bodyTone({
          delay: 0,
          dur: 0.24,
          vol: 0.72,
          type: 'sine',
          fStart: 150,
          fEnd: 28,
          punch: true,
          reverb: 0.5,
        });
        noiseBurst({
          delay: 0.005,
          dur: 0.14,
          vol: 0.48,
          filterType: 'bandpass',
          freqStart: 4600,
          freqEnd: 780,
          q: 2.2,
          punch: true,
          reverb: 0.6,
        });
        bodyTone({
          delay: 0.01,
          dur: 0.2,
          vol: 0.11,
          type: 'triangle',
          fStart: 840,
          fEnd: 220,
          reverb: 0.45,
        });
        break;
      }

      case 'laser': {
        // Industrial arc-cutter / drone blaster — gritty thermal pop + plasma sizzle (NOT arcade pew!)
        fireBallisticShot(0, {
          crackVol: 0.52,
          crackFreq: 3000,
          crackDur: 0.028,
          thumpVol: 0.45,
          thumpStart: 170,
          thumpEnd: 46,
          thumpDur: 0.08,
          boomVol: 0.32,
          boomStart: 1400,
          boomEnd: 320,
          boomDur: 0.11,
          tailReverb: 0.34,
          boltVol: 0,
        });
        noiseBurst({
          delay: 0.01,
          dur: 0.09,
          vol: 0.18,
          filterType: 'bandpass',
          freqStart: 3600,
          freqEnd: 1500,
          q: 2.0,
        });
        break;
      }

      // ================================================================
      // MELEE, IMPACTS & EXPLOSIONS
      // ================================================================

      case 'slash': {
        // Sharp monofilament / steel blade slice through air + faint edge ring
        const j = this.jitter(0.08);
        noiseBurst({
          delay: 0,
          dur: 0.1,
          vol: 0.32,
          filterType: 'bandpass',
          freqStart: 3600 * j,
          freqEnd: 900 * j,
          q: 1.9,
          attack: 0.006,
          reverb: 0.22,
        });
        bodyTone({
          delay: 0.008,
          dur: 0.075,
          vol: 0.08,
          type: 'sine',
          fStart: 2200 * j,
          fEnd: 1450 * j,
        });
        break;
      }

      case 'melee_heavy': {
        // Hydraulic crusher / heavy cleaver air-whoosh + low slam
        noiseBurst({
          delay: 0,
          dur: 0.14,
          vol: 0.38,
          filterType: 'lowpass',
          freqStart: 1200,
          freqEnd: 260,
          attack: 0.008,
          punch: true,
        });
        bodyTone({
          delay: 0.01,
          dur: 0.12,
          vol: 0.44,
          type: 'sine',
          fStart: 125,
          fEnd: 36,
          punch: true,
        });
        break;
      }

      case 'hit': {
        // Visceral ballistic/kinetic body & kevlar impact thud
        const j = this.jitter(0.08);
        bodyTone({
          delay: 0,
          dur: 0.075,
          vol: 0.42,
          type: 'sine',
          fStart: 140 * j,
          fEnd: 38,
          punch: true,
        });
        noiseBurst({
          delay: 0,
          dur: 0.055,
          vol: 0.28,
          filterType: 'lowpass',
          freqStart: 1100 * j,
          freqEnd: 240,
          punch: true,
        });
        break;
      }

      case 'crit': {
        // Armor-shattering heavy impact crack + deep chest slam
        const j = this.jitter(0.06);
        bodyTone({
          delay: 0,
          dur: 0.14,
          vol: 0.65,
          type: 'sine',
          fStart: 175 * j,
          fEnd: 30,
          punch: true,
          reverb: 0.35,
        });
        noiseBurst({
          delay: 0,
          dur: 0.065,
          vol: 0.55,
          filterType: 'bandpass',
          freqStart: 2200 * j,
          freqEnd: 420,
          q: 1.1,
          punch: true,
          reverb: 0.3,
        });
        // Crisp bone/steel armor puncture snap
        mechClick(0.012, 3400, 0.18, 0.032);
        break;
      }

      case 'glance': {
        // Metallic bullet ricochet / deflected steel ping
        const j = this.jitter(0.1);
        bodyTone({
          delay: 0,
          dur: 0.09,
          vol: 0.14,
          type: 'sine',
          fStart: 2800 * j,
          fEnd: 1750 * j,
          reverb: 0.3,
        });
        mechClick(0, 4400 * j, 0.16, 0.025);
        break;
      }

      case 'kill': {
        // Heavy tactical takedown thump + low finality drop
        bodyTone({
          delay: 0.02,
          dur: 0.18,
          vol: 0.48,
          type: 'sine',
          fStart: 110,
          fEnd: 28,
          punch: true,
          reverb: 0.32,
        });
        noiseBurst({
          delay: 0.02,
          dur: 0.09,
          vol: 0.22,
          filterType: 'lowpass',
          freqStart: 620,
          freqEnd: 140,
        });
        break;
      }

      case 'wall_slam': {
        // Heavy concrete wall impact / domino collision bone-crunch
        bodyTone({
          delay: 0,
          dur: 0.18,
          vol: 0.72,
          type: 'sine',
          fStart: 125,
          fEnd: 24,
          punch: true,
          reverb: 0.48,
        });
        noiseBurst({
          delay: 0,
          dur: 0.13,
          vol: 0.56,
          filterType: 'lowpass',
          freqStart: 920,
          freqEnd: 140,
          punch: true,
          reverb: 0.45,
        });
        mechClick(0.01, 1800, 0.16, 0.035);
        break;
      }

      case 'shatter': {
        // Plate-glass / wooden cover crate exploding into shards
        noiseBurst({
          delay: 0,
          dur: 0.16,
          vol: 0.42,
          filterType: 'highpass',
          freqStart: 2400,
          freqEnd: 5200,
          punch: true,
          reverb: 0.42,
        });
        [0, 0.025, 0.055, 0.09].forEach((off, idx) => {
          bodyTone({
            delay: off,
            dur: 0.055,
            vol: 0.11 - idx * 0.015,
            type: 'sine',
            fStart: (3100 + idx * 540) * this.jitter(0.12),
            fEnd: (1900 + idx * 300) * this.jitter(0.12),
            reverb: 0.35,
          });
        });
        bodyTone({ delay: 0, dur: 0.08, vol: 0.34, type: 'sine', fStart: 140, fEnd: 42, punch: true });
        break;
      }

      case 'explosion': {
        // Massive industrial/thermite detonation — blinding crack + rolling low-end shockwave
        noiseBurst({
          delay: 0,
          dur: 0.06,
          vol: 0.85,
          filterType: 'highpass',
          freqStart: 1400,
          punch: true,
          reverb: 0.5,
        });
        bodyTone({
          delay: 0,
          dur: 0.42,
          vol: 0.9,
          type: 'sine',
          fStart: 118,
          fEnd: 22,
          punch: true,
          reverb: 0.65,
        });
        noiseBurst({
          delay: 0.01,
          dur: 0.56,
          vol: 0.78,
          filterType: 'lowpass',
          freqStart: 780,
          freqEnd: 95,
          attack: 0.005,
          punch: true,
          reverb: 0.85,
        });
        break;
      }

      // ================================================================
      // CYBERWARE, HACKING & TACTICAL WORLD SFX (Grounded, Zero Chiptune)
      // ================================================================

      case 'emp': {
        // Heavy capacitor shockwave + transformer power-down hum
        bodyTone({ delay: 0, dur: 0.3, vol: 0.62, type: 'sine', fStart: 165, fEnd: 28, punch: true, reverb: 0.45 });
        noiseBurst({ delay: 0, dur: 0.22, vol: 0.36, filterType: 'bandpass', freqStart: 3200, freqEnd: 420, q: 2.2, punch: true });
        bodyTone({ delay: 0.04, dur: 0.26, vol: 0.14, type: 'sawtooth', fStart: 220, fEnd: 52, reverb: 0.3 });
        break;
      }

      case 'hack': {
        // Cold cyber-thriller data breach burst (relay click + static burst + low lock tone)
        mechClick(0, 3800, 0.09, 0.018);
        noiseBurst({ delay: 0.02, dur: 0.075, vol: 0.14, filterType: 'bandpass', freqStart: 2600, freqEnd: 1400, q: 4.0 });
        bodyTone({ delay: 0.07, dur: 0.12, vol: 0.12, type: 'sine', fStart: 310, fEnd: 310, reverb: 0.2 });
        break;
      }

      case 'sandevistan': {
        // Deep Cyberpunk 2077-style time-dilation bass dive + pressurized air rush
        bodyTone({ delay: 0, dur: 0.48, vol: 0.62, type: 'sine', fStart: 190, fEnd: 26, punch: true, reverb: 0.5 });
        noiseBurst({ delay: 0, dur: 0.34, vol: 0.24, filterType: 'bandpass', freqStart: 2400, freqEnd: 260, q: 1.5, attack: 0.02, reverb: 0.45 });
        bodyTone({ delay: 0.04, dur: 0.38, vol: 0.09, type: 'triangle', fStart: 620, fEnd: 110, reverb: 0.4 });
        break;
      }

      case 'cloak': {
        // Soft optical-refraction air shimmer
        noiseBurst({ delay: 0, dur: 0.22, vol: 0.14, filterType: 'bandpass', freqStart: 1200, freqEnd: 4200, q: 3.0, attack: 0.03, reverb: 0.35 });
        bodyTone({ delay: 0, dur: 0.2, vol: 0.08, type: 'sine', fStart: 260, fEnd: 440 });
        break;
      }

      case 'grapple': {
        // Pneumatic launcher thunk + steel cable zip
        bodyTone({ delay: 0, dur: 0.09, vol: 0.42, type: 'sine', fStart: 150, fEnd: 48, punch: true });
        noiseBurst({ delay: 0.01, dur: 0.14, vol: 0.22, filterType: 'bandpass', freqStart: 1800, freqEnd: 4600, q: 2.8 });
        mechClick(0.11, 3400, 0.14, 0.025);
        break;
      }

      case 'door': {
        // Heavy pneumatic bulkhead slide + latch thud
        noiseBurst({ delay: 0, dur: 0.14, vol: 0.14, filterType: 'bandpass', freqStart: 900, freqEnd: 480, q: 1.2, attack: 0.01 });
        bodyTone({ delay: 0.02, dur: 0.08, vol: 0.18, type: 'sine', fStart: 95, fEnd: 42 });
        break;
      }

      case 'equip': {
        // Tactile gear / weapon bolt clack
        mechClick(0, 2200, 0.12, 0.024);
        mechClick(0.045, 3400, 0.14, 0.022);
        break;
      }

      case 'loot':
      case 'pickup': {
        // Subtle tactile metallic gear pick-up (no arcade coin ding)
        noiseBurst({ delay: 0, dur: 0.055, vol: 0.1, filterType: 'bandpass', freqStart: 1400, freqEnd: 900, q: 1.4 });
        mechClick(0.022, 2900, 0.1, 0.024);
        break;
      }

      case 'heal': {
        // Pneumatic MaxDoc auto-injector air hiss + click
        mechClick(0, 3200, 0.11, 0.018);
        noiseBurst({ delay: 0.02, dur: 0.18, vol: 0.18, filterType: 'highpass', freqStart: 2800, freqEnd: 4800, attack: 0.01 });
        bodyTone({ delay: 0.04, dur: 0.18, vol: 0.1, type: 'sine', fStart: 220, fEnd: 330, reverb: 0.2 });
        break;
      }

      case 'surgery': {
        // Ripperdoc pneumatic surgical clamp + heavy chrome socket lock-in
        noiseBurst({ delay: 0, dur: 0.16, vol: 0.18, filterType: 'bandpass', freqStart: 3400, freqEnd: 1600, q: 2.2 });
        mechClick(0.11, 1900, 0.18, 0.035);
        bodyTone({ delay: 0.12, dur: 0.14, vol: 0.34, type: 'sine', fStart: 130, fEnd: 46, punch: true });
        bodyTone({ delay: 0.18, dur: 0.22, vol: 0.1, type: 'sine', fStart: 440, fEnd: 440, reverb: 0.3 });
        break;
      }

      case 'extract': {
        // Pneumatic pressure release + metallic unlatch
        noiseBurst({ delay: 0, dur: 0.18, vol: 0.18, filterType: 'bandpass', freqStart: 2600, freqEnd: 900, q: 1.6 });
        mechClick(0.05, 1600, 0.16, 0.03);
        bodyTone({ delay: 0.06, dur: 0.14, vol: 0.2, type: 'sine', fStart: 160, fEnd: 55 });
        break;
      }

      case 'scan': {
        // Subtle clinical optic tick
        mechClick(0, 4200, 0.045, 0.012);
        break;
      }

      case 'levelup': {
        // Atmospheric dark cyberpunk synth swell (grounded fifth chord, zero 8-bit arpeggio)
        bodyTone({ delay: 0, dur: 0.55, vol: 0.24, type: 'sine', fStart: 110, fEnd: 110, attack: 0.03, reverb: 0.55 });
        bodyTone({ delay: 0.03, dur: 0.52, vol: 0.14, type: 'triangle', fStart: 220, fEnd: 220, attack: 0.04, reverb: 0.55 });
        bodyTone({ delay: 0.07, dur: 0.5, vol: 0.11, type: 'sine', fStart: 329.6, fEnd: 329.6, attack: 0.05, reverb: 0.6 });
        break;
      }

      case 'transit': {
        // Heavy industrial mag-lift rumble + pneumatic seal
        bodyTone({ delay: 0, dur: 0.32, vol: 0.26, type: 'sine', fStart: 68, fEnd: 110, attack: 0.04, reverb: 0.35 });
        noiseBurst({ delay: 0.04, dur: 0.24, vol: 0.14, filterType: 'lowpass', freqStart: 640, freqEnd: 260, attack: 0.03 });
        break;
      }

      case 'elevator_door': {
        // Pneumatic steel elevator doors sliding + mechanical latch
        noiseBurst({ delay: 0, dur: 0.36, vol: 0.2, filterType: 'bandpass', freqStart: 950, freqEnd: 420, q: 2.2, reverb: 0.28 });
        bodyTone({ delay: 0.02, dur: 0.28, vol: 0.14, type: 'triangle', fStart: 160, fEnd: 92 });
        mechClick(0.32, 2200, 0.14, 0.035);
        break;
      }

      case 'elevator_hum': {
        // Deep industrial traction motor & cable hum while waiting inside the moving cab
        bodyTone({ delay: 0, dur: 1.15, vol: 0.15, type: 'sine', fStart: 64, fEnd: 88, attack: 0.18 });
        bodyTone({ delay: 0.05, dur: 1.05, vol: 0.08, type: 'triangle', fStart: 128, fEnd: 174, attack: 0.2 });
        noiseBurst({ delay: 0, dur: 1.1, vol: 0.06, filterType: 'lowpass', freqStart: 380, freqEnd: 520, q: 1.0, attack: 0.15, reverb: 0.2 });
        break;
      }

      case 'elevator_ding': {
        // Crisp resonant metallic arrival bell (classic double harmonic chime!)
        bodyTone({ delay: 0, dur: 0.55, vol: 0.22, type: 'sine', fStart: 1175, fEnd: 1172, attack: 0.004, reverb: 0.45 });
        bodyTone({ delay: 0.005, dur: 0.42, vol: 0.1, type: 'triangle', fStart: 2350, fEnd: 2345, attack: 0.004, reverb: 0.35 });
        bodyTone({ delay: 0.14, dur: 0.52, vol: 0.17, type: 'sine', fStart: 1568, fEnd: 1565, attack: 0.004, reverb: 0.45 });
        break;
      }

      case 'guard_bark': {
        // Gritty comm-squelch + stern low alert bark cue
        noiseBurst({ delay: 0, dur: 0.045, vol: 0.16, filterType: 'bandpass', freqStart: 1900, freqEnd: 1400, q: 3.5 });
        bodyTone({ delay: 0.03, dur: 0.11, vol: 0.16, type: 'sawtooth', fStart: 195, fEnd: 120, attack: 0.006 });
        break;
      }

      case 'overheat': {
        // Pressurized thermal steam hiss + harsh industrial heat-sink warning buzz
        noiseBurst({ delay: 0, dur: 0.34, vol: 0.28, filterType: 'bandpass', freqStart: 3200, freqEnd: 1100, q: 1.6, punch: true, reverb: 0.32 });
        bodyTone({ delay: 0.02, dur: 0.22, vol: 0.22, type: 'sawtooth', fStart: 220, fEnd: 145, attack: 0.008 });
        mechClick(0.06, 1750, 0.16, 0.032);
        break;
      }

      case 'torpor': {
        // Heavy sluggish neural down-sweep + muffled sub-bass heartbeat drop
        bodyTone({ delay: 0, dur: 0.52, vol: 0.38, type: 'sine', fStart: 120, fEnd: 34, attack: 0.02, punch: true, reverb: 0.55 });
        bodyTone({ delay: 0.22, dur: 0.36, vol: 0.24, type: 'triangle', fStart: 78, fEnd: 38, attack: 0.03, reverb: 0.45 });
        noiseBurst({ delay: 0.04, dur: 0.32, vol: 0.14, filterType: 'lowpass', freqStart: 360, freqEnd: 110, q: 1.8 });
        break;
      }

      case 'gore': {
        // Wet meaty arterial splatter + subtle bone/tissue crunch
        noiseBurst({ delay: 0, dur: 0.13, vol: 0.26, filterType: 'bandpass', freqStart: 920 * this.jitter(0.14), freqEnd: 320, q: 1.9, punch: true, reverb: 0.2 });
        noiseBurst({ delay: 0.03, dur: 0.09, vol: 0.19, filterType: 'bandpass', freqStart: 2100 * this.jitter(0.16), freqEnd: 680, q: 2.6 });
        bodyTone({ delay: 0, dur: 0.09, vol: 0.24, type: 'sine', fStart: 135 * this.jitter(0.1), fEnd: 42, punch: true });
        break;
      }

      case 'head_explode': {
        // Catastrophic cranial thermal-pop: pressurized rupture + wet gore fountain + chrome shrapnel + flatline ring
        bodyTone({ delay: 0, dur: 0.26, vol: 0.58, type: 'sine', fStart: 260, fEnd: 28, attack: 0.002, punch: true, reverb: 0.65 });
        noiseBurst({ delay: 0, dur: 0.24, vol: 0.46, filterType: 'bandpass', freqStart: 1400, freqEnd: 260, q: 1.3, punch: true, reverb: 0.55 });
        noiseBurst({ delay: 0.04, dur: 0.34, vol: 0.32, filterType: 'bandpass', freqStart: 2600, freqEnd: 520, q: 2.1, reverb: 0.45 });
        mechClick(0.08, 3600, 0.22, 0.035);
        mechClick(0.16, 2400, 0.16, 0.028);
        bodyTone({ delay: 0.22, dur: 1.05, vol: 0.14, type: 'sine', fStart: 1680, fEnd: 1640, attack: 0.04, reverb: 0.5 });
        break;
      }

      case 'death': {
        // Heavy muffled collapse thud + cold flatline tone
        bodyTone({ delay: 0, dur: 0.45, vol: 0.5, type: 'sine', fStart: 95, fEnd: 24, punch: true, reverb: 0.6 });
        bodyTone({ delay: 0.18, dur: 0.7, vol: 0.12, type: 'sine', fStart: 660, fEnd: 652, attack: 0.02, reverb: 0.4 });
        break;
      }
    }
  }
}
