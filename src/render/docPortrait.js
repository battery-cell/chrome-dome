// Animated 64x64 Pixel-Art Ripperdoc Portrait Renderer ("Probably Stolen" Industrial Cyberpunk Vibe)
// Renders Doc Vex (Rust Market Clinic), Field Auto-Doc MK.II, or Offline Signal-Loss CRT Monitor

export const PORTRAIT_W = 64;
export const PORTRAIT_H = 64;

let offC = null;
let offCtx = null;

function getBuf() {
  if (typeof document === 'undefined') return null;
  if (!offC) {
    offC = document.createElement('canvas');
    offC.width = PORTRAIT_W;
    offC.height = PORTRAIT_H;
    offCtx = offC.getContext('2d');
  }
  return { c: offC, ctx: offCtx };
}

function px(ctx, x, y, w, h, col) {
  ctx.fillStyle = col;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function line(ctx, x0, y0, x1, y1, col, t = 1) {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  ctx.fillStyle = col;
  const off = Math.floor(t / 2);
  while (true) {
    ctx.fillRect(ix0 - off, iy0 - off, t, t);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; ix0 += sx; }
    if (e2 < dx) { err += dx; iy0 += sy; }
  }
}

export function renderDocPortrait(targetCanvas, mode = 'clinic', timeSec = 0, mood = 'idle') {
  if (!targetCanvas) return;
  const buf = getBuf();
  if (!buf) return;
  const { c, ctx } = buf;

  ctx.clearRect(0, 0, PORTRAIT_W, PORTRAIT_H);

  if (mode === 'offline') {
    // Gritty amber CRT "CLINIC LINK OFFLINE" monitor with static noise & scanlines
    px(ctx, 0, 0, 64, 64, '#110b06');
    for (let y = 0; y < 64; y += 2) {
      px(ctx, 0, y, 64, 1, 'rgba(251, 191, 36, 0.06)');
    }
    // Flickering static bars
    const barY = Math.floor((timeSec * 36) % 64);
    px(ctx, 0, barY, 64, 3, 'rgba(251, 191, 36, 0.16)');
    // Noise specks
    for (let i = 0; i < 42; i++) {
      const nx = Math.floor(((Math.sin(i * 91.7 + Math.floor(timeSec * 12) * 13.3) + 1) * 0.5) * 62);
      const ny = Math.floor(((Math.cos(i * 47.1 + Math.floor(timeSec * 12) * 7.9) + 1) * 0.5) * 62);
      px(ctx, nx, ny, 2, 1, i % 3 === 0 ? '#f59e0b' : '#451a03');
    }
    // Warning triangle icon in center
    line(ctx, 32, 14, 14, 46, '#f59e0b', 2);
    line(ctx, 32, 14, 50, 46, '#f59e0b', 2);
    line(ctx, 14, 46, 50, 46, '#f59e0b', 2);
    px(ctx, 31, 24, 2, 12, '#fde68a');
    px(ctx, 31, 39, 2, 3, '#fde68a');
    // Subtle corner brackets
    px(ctx, 3, 3, 6, 1, '#b45309');
    px(ctx, 3, 3, 1, 6, '#b45309');
    px(ctx, 55, 3, 6, 1, '#b45309');
    px(ctx, 60, 3, 1, 6, '#b45309');
    px(ctx, 3, 60, 6, 1, '#b45309');
    px(ctx, 3, 55, 1, 6, '#b45309');
    px(ctx, 55, 60, 6, 1, '#b45309');
    px(ctx, 60, 55, 1, 6, '#b45309');
  } else if (mode === 'autodoc') {
    // Portable Auto-Doc MK.II active emerald field-surgery monitor
    px(ctx, 0, 0, 64, 64, '#051411');
    for (let g = 8; g < 64; g += 8) {
      px(ctx, g, 0, 1, 64, 'rgba(52, 211, 153, 0.08)');
      px(ctx, 0, g, 64, 1, 'rgba(52, 211, 153, 0.08)');
    }
    const bob = Math.round(Math.sin(timeSec * 3.5) * 1.5);
    // Articulated side micro-arms
    line(ctx, 20, 34 + bob, 9, 24 + bob, '#475569', 3);
    line(ctx, 9, 24 + bob, 14, 15 + bob, '#94a3b8', 2);
    px(ctx, 14, 13 + bob, 2, 2, '#22d3ee');
    line(ctx, 44, 34 + bob, 55, 24 + bob, '#475569', 3);
    line(ctx, 55, 24 + bob, 50, 15 + bob, '#94a3b8', 2);
    px(ctx, 48, 13 + bob, 2, 3, '#34d399');

    // Central Auto-Doc drone chassis
    px(ctx, 18, 18 + bob, 28, 28, '#05070d');
    px(ctx, 19, 19 + bob, 26, 26, '#334155');
    px(ctx, 20, 20 + bob, 24, 24, '#cbd5e1');
    px(ctx, 22, 22 + bob, 20, 16, '#05070d');
    px(ctx, 23, 23 + bob, 18, 14, '#064e3b');
    // Pulsing emerald med cross
    const pulse = Math.sin(timeSec * 6) > 0 ? '#6ee7b7' : '#34d399';
    px(ctx, 30, 25 + bob, 4, 10, pulse);
    px(ctx, 27, 28 + bob, 10, 4, pulse);
    px(ctx, 31, 29 + bob, 2, 2, '#ffffff');
    // Lower nanite chamber
    px(ctx, 23, 40 + bob, 18, 3, '#05070d');
    px(ctx, 24, 41 + bob, 16, 1, '#34d399');
    // Scan bar
    const sy = Math.floor((timeSec * 24) % 64);
    px(ctx, 0, sy, 64, 1, 'rgba(52, 211, 153, 0.28)');
  } else {
    // === DOC VEX // RUST MARKET BACK-ALLEY RIPPERDOC PORTRAIT ===
    // Gritty clinic backroom background (dark tiles, hanging IV/cable, neon tube)
    px(ctx, 0, 0, 64, 64, '#091118');
    // Tile grid backdrop
    for (let y = 0; y < 64; y += 8) px(ctx, 0, y, 64, 1, '#0e1a24');
    for (let x = 0; x < 64; x += 8) px(ctx, x, 0, 1, 64, '#0e1a24');
    // Flickering overhead turquoise clinic tube glow
    const tubeGlow = Math.sin(timeSec * 19) > -0.85 ? 1 : 0.4;
    px(ctx, 6, 3, 52, 2, tubeGlow > 0.5 ? '#0e7490' : '#083344');
    px(ctx, 12, 3, 40, 1, tubeGlow > 0.5 ? '#22d3ee' : '#0e7490');

    // Background hanging diagnostic cable & surgical lamp arm over right shoulder
    line(ctx, 52, 0, 56, 20, '#1e293b', 2);
    line(ctx, 56, 20, 49, 29, '#475569', 3);
    line(ctx, 56, 20, 49, 29, '#94a3b8', 1);
    // Tiny surgical lamp head with cyan beam glow
    px(ctx, 45, 27, 7, 5, '#05070d');
    px(ctx, 46, 28, 5, 3, '#334155');
    px(ctx, 46, 30, 4, 2, '#22d3ee');
    px(ctx, 47, 31, 2, 1, '#ffffff');

    // Subtle breathing / idle motion
    const breathe = Math.sin(timeSec * 2.4) > 0.35 ? 1 : 0;
    const by = breathe;

    // Shoulders & Heavy Dark Industrial Coat + Stained Surgical Apron
    px(ctx, 7, 45 + by, 50, 19, '#05070d');
    px(ctx, 8, 46 + by, 48, 18, '#1e293b');
    // Coat lapels & shoulder pads
    px(ctx, 8, 46 + by, 14, 18, '#283548');
    px(ctx, 42, 46 + by, 14, 18, '#283548');
    px(ctx, 9, 47 + by, 10, 2, '#475569');
    px(ctx, 45, 47 + by, 10, 2, '#475569');
    // Rubberized off-white/slate surgical apron front
    px(ctx, 19, 47 + by, 26, 17, '#475569');
    px(ctx, 20, 48 + by, 24, 16, '#64748b');
    px(ctx, 21, 48 + by, 22, 16, '#94a3b8');
    // Apron neck strap & brass buckles
    px(ctx, 21, 44 + by, 3, 6, '#334155');
    px(ctx, 40, 44 + by, 3, 6, '#334155');
    px(ctx, 21, 48 + by, 3, 2, '#d97706');
    px(ctx, 40, 48 + by, 3, 2, '#d97706');
    // Gritty oil/synth-blood smudges & chest scalpel pocket
    px(ctx, 24, 54 + by, 3, 2, '#7f1d1d');
    px(ctx, 26, 56 + by, 2, 2, '#991b1b');
    px(ctx, 35, 52 + by, 6, 7, '#334155');
    px(ctx, 36, 50 + by, 1, 4, '#cbd5e1'); // scalpel handle peeking
    px(ctx, 38, 49 + by, 2, 5, '#34d399'); // med-pen peeking
    px(ctx, 39, 49 + by, 1, 2, '#ffffff');
    // Chest telemetry badge LEDs
    px(ctx, 23, 50 + by, 5, 3, '#05070d');
    px(ctx, 24, 51 + by, 1, 1, '#34d399');
    px(ctx, 26, 51 + by, 1, 1, Math.sin(timeSec * 5) > 0 ? '#22d3ee' : '#0e7490');

    // Neck & collar cables
    px(ctx, 26, 39 + by, 12, 8, '#05070d');
    px(ctx, 27, 40 + by, 10, 7, '#8c5e48');
    px(ctx, 28, 40 + by, 8, 5, '#a8755c');
    // Cyber neck plug
    px(ctx, 25, 42 + by, 3, 3, '#334155');
    px(ctx, 26, 43 + by, 1, 1, '#22d3ee');

    // Head cranium & weathered face
    px(ctx, 19, 13 + by, 26, 28, '#05070d');
    px(ctx, 20, 14 + by, 24, 26, '#9c6b53'); // skin shade
    px(ctx, 21, 15 + by, 22, 23, '#c48f73'); // skin mid
    px(ctx, 22, 16 + by, 18, 12, '#d9a68b'); // forehead/cheek highlight
    // Ears + cybernetic audio-jack ear implant
    px(ctx, 17, 23 + by, 3, 7, '#05070d');
    px(ctx, 18, 24 + by, 2, 5, '#9c6b53');
    px(ctx, 44, 23 + by, 3, 7, '#05070d');
    px(ctx, 44, 24 + by, 2, 5, '#475569');
    px(ctx, 45, 25 + by, 1, 2, '#f59e0b');

    // Unkempt iron-gray cyberpunk hair / slicked temples
    px(ctx, 18, 10 + by, 28, 9, '#05070d');
    px(ctx, 19, 11 + by, 26, 7, '#334155');
    px(ctx, 21, 11 + by, 20, 4, '#64748b');
    px(ctx, 24, 12 + by, 12, 2, '#94a3b8');
    // Hair tufts & sideburns
    px(ctx, 19, 17 + by, 3, 6, '#334155');
    px(ctx, 42, 17 + by, 3, 6, '#334155');
    px(ctx, 22, 16 + by, 4, 2, '#475569');
    px(ctx, 35, 16 + by, 5, 2, '#475569');

    // Left organic eye (squinting experienced ripperdoc eye with brow wrinkle)
    px(ctx, 23, 21 + by, 6, 1, '#334155'); // eyebrow
    px(ctx, 23, 23 + by, 6, 3, '#4a2e22');
    const blink = Math.sin(timeSec * 0.9) > 0.96;
    if (!blink) {
      px(ctx, 24, 24 + by, 4, 2, '#e2e8f0');
      px(ctx, 26, 24 + by, 2, 2, '#0f172a');
      px(ctx, 26, 24 + by, 1, 1, '#38bdf8');
    } else {
      px(ctx, 24, 25 + by, 4, 1, '#4a2e22');
    }

    // Right Eye: Iconic Multi-Lens Surgical Cyber-Loupe Visor + Headband!
    px(ctx, 19, 20 + by, 26, 2, '#1e293b'); // head strap
    px(ctx, 31, 19 + by, 14, 10, '#05070d');
    px(ctx, 32, 20 + by, 12, 8, '#334155');
    px(ctx, 33, 20 + by, 10, 1, '#94a3b8');
    // Main glowing emerald surgical magnification lens
    const lensGlow = mood === 'warn' ? '#f43f5e' : mood === 'success' ? '#22d3ee' : '#34d399';
    const lensBright = mood === 'warn' ? '#fda4af' : mood === 'success' ? '#a5f3fc' : '#a7f3d0';
    px(ctx, 33, 21 + by, 6, 6, '#05070d');
    px(ctx, 34, 22 + by, 4, 4, lensGlow);
    px(ctx, 35, 23 + by, 2, 2, lensBright);
    px(ctx, 34, 22 + by, 1, 1, '#ffffff');
    // Side micro laser-lens turret
    px(ctx, 40, 22 + by, 3, 3, '#05070d');
    px(ctx, 41, 23 + by, 1, 1, '#fbbf24');
    // Subtle scanning glint across lens
    const glint = Math.floor((timeSec * 4) % 4);
    if (glint === 0) px(ctx, 36, 22 + by, 1, 3, '#ffffff');

    // Industrial Cyberpunk Surgical Respirator Mask over lower face!
    px(ctx, 21, 30 + by, 22, 12, '#05070d');
    px(ctx, 22, 31 + by, 20, 10, '#243145');
    px(ctx, 24, 31 + by, 16, 8, '#394b63');
    // Metallic nose-bridge clamp
    px(ctx, 29, 29 + by, 6, 3, '#64748b');
    px(ctx, 30, 30 + by, 4, 1, '#cbd5e1');
    // Center voice-grille slits (vibrates faintly if speaking/active!)
    const talkPulse = mood === 'active' || Math.sin(timeSec * 7) > 0.3;
    px(ctx, 28, 33 + by, 8, 5, '#0f172a');
    px(ctx, 29, 34 + by, 6, 1, talkPulse ? '#22d3ee' : '#475569');
    px(ctx, 29, 36 + by, 6, 1, talkPulse ? '#34d399' : '#475569');
    // Dual side filter canisters with amber/copper warning rings
    px(ctx, 19, 33 + by, 4, 6, '#05070d');
    px(ctx, 20, 34 + by, 2, 4, '#64748b');
    px(ctx, 20, 35 + by, 2, 1, '#f59e0b');
    px(ctx, 41, 33 + by, 4, 6, '#05070d');
    px(ctx, 42, 34 + by, 2, 4, '#64748b');
    px(ctx, 42, 35 + by, 2, 1, '#f59e0b');

    // Subtle CRT scanline sheen across portrait monitor
    for (let sy = 0; sy < 64; sy += 2) {
      px(ctx, 0, sy, 64, 1, 'rgba(0, 0, 0, 0.14)');
    }
  }

  // Blit crisp pixel-perfect to target canvas
  const tCtx = targetCanvas.getContext('2d');
  tCtx.imageSmoothingEnabled = false;
  tCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  tCtx.drawImage(c, 0, 0, targetCanvas.width, targetCanvas.height);
}
