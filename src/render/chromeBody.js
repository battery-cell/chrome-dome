// Dynamic Pixel-Art Cyber-Body Renderer for the Chrome Surgical Workstation
// Physically edits the runner's anatomy (muscle mass, extra servo-arms, mantis blades,
// exposed cyber-spine, thruster legs, holo-shield, smart optics, drone bays, etc.) based on installed chrome!

export const BODY_LOGICAL_W = 96;
export const BODY_LOGICAL_H = 124;

// Normalized (0..1) anchor points on the body canvas for leader lines & surgical highlights
export const BODY_ANCHORS = {
  head:  { x: 0.50, y: 0.12, side: 'left',  label: 'HEAD' },
  face:  { x: 0.50, y: 0.19, side: 'right', label: 'FACE' },
  torso: { x: 0.50, y: 0.42, side: 'left',  label: 'TORSO' },
  back:  { x: 0.50, y: 0.34, side: 'right', label: 'BACK / SPINE' },
  arms:  { x: 0.25, y: 0.48, side: 'left',  label: 'ARMS' },
  legs:  { x: 0.58, y: 0.78, side: 'right', label: 'LEGS' },
};

// Reusable offscreen buffer for pixel-perfect 96x124 drawing
let offCanvas = null;
let offCtx = null;

function ensureBuffer() {
  if (typeof document === 'undefined') return null;
  if (!offCanvas) {
    offCanvas = document.createElement('canvas');
    offCanvas.width = BODY_LOGICAL_W;
    offCanvas.height = BODY_LOGICAL_H;
    offCtx = offCanvas.getContext('2d');
  }
  return { c: offCanvas, ctx: offCtx };
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function outlinedRect(ctx, x, y, w, h, fill, outline = '#05080f') {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.fillStyle = outline;
  ctx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);
  ctx.fillStyle = fill;
  ctx.fillRect(rx, ry, rw, rh);
}

function symRect(ctx, cx, dx, y, w, h, color) {
  px(ctx, cx - dx - w, y, w, h, color);
  px(ctx, cx + dx, y, w, h, color);
}

function drawPixelLine(ctx, x0, y0, x1, y1, color, thickness = 1) {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  ctx.fillStyle = color;
  const off = Math.floor(thickness / 2);
  while (true) {
    ctx.fillRect(ix0 - off, iy0 - off, thickness, thickness);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; ix0 += sx; }
    if (e2 < dx) { err += dx; iy0 += sy; }
  }
}

export function computeBodyProfile(cybernetics, playerStats = null) {
  const installed = new Set(Object.values(cybernetics || {}).filter(Boolean));
  let muscleScore = 0;

  if (installed.has('grapple_winch')) muscleScore += 2;
  if (installed.has('biomonitor')) muscleScore += 2;
  if (installed.has('reactive_shield')) muscleScore += 1;
  if (installed.has('plasma_vent')) muscleScore += 1;
  if (installed.has('thruster_legs')) muscleScore += 1;

  if (playerStats) {
    const str = playerStats.STR || 14;
    const tou = playerStats.TOU || 14;
    if (str >= 17) muscleScore += 1;
    if (str >= 21) muscleScore += 1;
    if (tou >= 17) muscleScore += 1;
  }

  // 0 = athletic, 1 = augmented/muscular, 2 = heavy cyber-hulk
  const muscleTier = muscleScore >= 3 ? 2 : muscleScore >= 1 ? 1 : 0;

  return {
    installed,
    muscleTier,
    hasSpiderRig: installed.has('spider_rig'),
    hasSandevistan: installed.has('sandevistan'),
    hasDroneBay: installed.has('drone_bay'),
    hasMantisBlades: installed.has('mantis_blades'),
    hasGrappleWinch: installed.has('grapple_winch'),
    hasPlasmaVent: installed.has('plasma_vent'),
    hasReactiveShield: installed.has('reactive_shield'),
    hasOpticalCloak: installed.has('optical_cloak'),
    hasBiomonitor: installed.has('biomonitor'),
    hasCyberdeck: installed.has('cyberdeck'),
    hasAutodoc: installed.has('autodoc_rig'),
    hasChronoTether: installed.has('chrono_tether'),
    hasSmartOptics: installed.has('smart_optics'),
    hasThrusterLegs: installed.has('thruster_legs'),
  };
}

function drawSilhouetteGhost(ctx, cx, profile, dxOffset, color, alpha) {
  const m = profile.muscleTier;
  const shoulderHalf = 14 + m * 3;
  const armW = 5 + m * 2;
  const torsoHalf = 9 + m * 2;
  const legW = 6 + m;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  // Head
  px(ctx, cx + dxOffset - 6, 13, 12, 13, color);
  // Torso
  px(ctx, cx + dxOffset - torsoHalf, 30, torsoHalf * 2, 30, color);
  // Shoulders & arms
  px(ctx, cx + dxOffset - shoulderHalf - armW + 2, 31, armW, 30, color);
  px(ctx, cx + dxOffset + shoulderHalf - 2, 31, armW, 30, color);
  // Legs
  px(ctx, cx + dxOffset - legW - 2, 61, legW, 42, color);
  px(ctx, cx + dxOffset + 2, 61, legW, 42, color);
  ctx.restore();
}

export function renderChromeBody(targetCanvas, cybernetics, options = {}) {
  if (!targetCanvas) return;
  const buf = ensureBuffer();
  if (!buf) return;

  const {
    timeSec = 0,
    playerStats = null,
    highlightSlot = null,
    previewCyberId = null,
    previewSlot = null,
  } = options;

  // Apply hover/drag preview chrome onto a shallow copy so dragging over a socket shows a live preview!
  const effectiveCybs = { ...(cybernetics || {}) };
  if (previewCyberId && previewSlot) {
    effectiveCybs[previewSlot] = previewCyberId;
  }

  const profile = computeBodyProfile(effectiveCybs, playerStats);
  const { c: bCanvas, ctx } = buf;
  const W = BODY_LOGICAL_W;
  const H = BODY_LOGICAL_H;
  const cx = Math.floor(W / 2); // 48

  ctx.clearRect(0, 0, W, H);

  // === 0. SURGICAL HOLOGRAPHIC CHAMBER BACKDROP ===
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#07111e');
  bgGrad.addColorStop(0.5, '#0b1829');
  bgGrad.addColorStop(1, '#060c16');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagnostic grid lines
  ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
  for (let gx = 8; gx < W; gx += 8) px(ctx, gx, 0, 1, H, 'rgba(34, 211, 238, 0.07)');
  for (let gy = 8; gy < H; gy += 8) px(ctx, 0, gy, W, 1, 'rgba(34, 211, 238, 0.07)');

  // Standing holographic platform ellipse at feet
  ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
  ctx.beginPath();
  ctx.ellipse(cx, 111, 28, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, 111, 26, 5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Animated vertical surgical scan bar
  const scanY = Math.floor((timeSec * 22) % H);
  px(ctx, 0, scanY, W, 1, 'rgba(34, 211, 238, 0.22)');

  const m = profile.muscleTier;
  // Anatomical dimensions that literally scale with muscles!
  const torsoHalf = 9 + m * 2;          // 9, 11, 13
  const waistHalf = 7 + Math.min(m, 1) * 1 + (m === 2 ? 1 : 0); // 7, 8, 9
  const shoulderHalf = 13 + m * 3;      // 13, 16, 19
  const armW = 5 + m * 2;               // 5, 7, 9
  const forearmW = 4 + m * 2;           // 4, 6, 8
  const thighW = 6 + m;                 // 6, 7, 8
  const calfW = 5 + (m >= 2 ? 1 : 0);   // 5, 5, 6

  // === 1. BACK-LAYER CYBERNETICS (Behind Body!) ===

  // 1a. Sandevistan Speed-Afterimage Ghosts + Dorsal Spine Crest
  if (profile.hasSandevistan) {
    const shift = 7 + Math.round(Math.sin(timeSec * 6) * 2);
    drawSilhouetteGhost(ctx, cx, profile, -shift, '#22d3ee', 0.24);
    drawSilhouetteGhost(ctx, cx, profile, shift, '#38bdf8', 0.18);
    drawSilhouetteGhost(ctx, cx, profile, -shift - 5, '#0891b2', 0.11);

    // Dorsal cyan spine crest peeking above neck & traps
    outlinedRect(ctx, cx - 3, 25, 6, 6, '#334155');
    px(ctx, cx - 2, 26, 4, 2, '#22d3ee');
    px(ctx, cx - 1, 24, 2, 2, '#f8fafc');
    // Collar neural fins
    symRect(ctx, cx, 6, 27, 4, 3, '#05080f');
    symRect(ctx, cx, 7, 28, 2, 1, '#22d3ee');
  }

  // 1b. Chrono-Tether Temporal Echo Silhouette
  if (profile.hasChronoTether) {
    const cShift = Math.round(Math.cos(timeSec * 3.5) * 4);
    drawSilhouetteGhost(ctx, cx, profile, cShift, '#c084fc', 0.18);
  }

  // 1c. Micro-Drone Fabrication Bay (Shoulder Hangar + 2 Orbiting Drones!)
  if (profile.hasDroneBay) {
    // Twin back pods peeking behind shoulders
    outlinedRect(ctx, cx - shoulderHalf - 4, 26, 8, 12, '#334155');
    outlinedRect(ctx, cx + shoulderHalf - 4, 26, 8, 12, '#334155');
    px(ctx, cx - shoulderHalf - 3, 28, 6, 3, '#22d3ee');
    px(ctx, cx + shoulderHalf - 3, 28, 6, 3, '#22d3ee');
    px(ctx, cx - shoulderHalf - 2, 33, 4, 2, '#34d399');
    px(ctx, cx + shoulderHalf - 2, 33, 4, 2, '#34d399');

    // Orbiting hover-drone (Left upper)
    const d1y = Math.round(16 + Math.sin(timeSec * 4) * 2.2);
    const d1x = 12;
    outlinedRect(ctx, d1x, d1y, 9, 6, '#475569');
    px(ctx, d1x - 2, d1y - 1, 4, 1, '#22d3ee');
    px(ctx, d1x + 7, d1y - 1, 4, 1, '#22d3ee');
    px(ctx, d1x + 3, d1y + 2, 3, 2, '#34d399');
    px(ctx, d1x + 4, d1y + 2, 1, 1, '#f8fafc');

    // Orbiting EMP beetle drone (Right upper)
    const d2y = Math.round(18 + Math.cos(timeSec * 4.5) * 2.2);
    const d2x = W - 21;
    outlinedRect(ctx, d2x, d2y, 9, 6, '#334155');
    px(ctx, d2x + 1, d2y + 1, 7, 2, '#38bdf8');
    px(ctx, d2x + 3, d2y + 3, 3, 2, '#a3e635');
    px(ctx, d2x + 1, d2y + 6, 2, 1, '#fbbf24');
    px(ctx, d2x + 6, d2y + 6, 2, 1, '#fbbf24');
  }

  // 1d. Arasaka Spider-Rig — 2 FULL EXTRA MECHANICAL SERVO-ARMS! (4 Arms Total!)
  if (profile.hasSpiderRig) {
    const sway = Math.round(Math.sin(timeSec * 3.2) * 1.4);
    const drawServoArm = (dir) => {
      // Shoulder mount bolted behind scapula
      const sx = cx + dir * (torsoHalf + 1);
      const sy = 34;
      // Upper servo elbow out & slightly up
      const ex = cx + dir * (shoulderHalf + armW + 7);
      const ey = 25 + sway;
      // Forearm wrist extending outward & forward
      const wx = cx + dir * (shoulderHalf + armW + 13);
      const wy = 41 + sway;

      // Dark outline bones
      drawPixelLine(ctx, sx, sy, ex, ey, '#05080f', 5);
      drawPixelLine(ctx, ex, ey, wx, wy, '#05080f', 5);
      // Gunmetal hydraulic segments
      drawPixelLine(ctx, sx, sy, ex, ey, '#475569', 3);
      drawPixelLine(ctx, ex, ey, wx, wy, '#64748b', 3);
      // Orange servo armor stripes
      drawPixelLine(ctx, sx, sy, ex, ey, '#fb923c', 1);
      drawPixelLine(ctx, ex, ey, wx, wy, '#fb923c', 1);

      // Glowing elbow joint
      outlinedRect(ctx, ex - 2, ey - 2, 4, 4, '#fb923c');
      px(ctx, ex - 1, ey - 1, 2, 2, '#fef08a');

      // Articulated 3-prong mechanical claw hand at wrist!
      outlinedRect(ctx, wx - 2, wy - 2, 5, 5, '#cbd5e1');
      px(ctx, wx - 1, wy - 1, 3, 2, '#fb923c');
      // Claw fingers
      px(ctx, wx + dir * 2, wy + 2, 2, 4, '#05080f');
      px(ctx, wx + dir * 2, wy + 2, 1, 3, '#f8fafc');
      px(ctx, wx - dir * 1, wy + 3, 2, 4, '#05080f');
      px(ctx, wx - dir * 1, wy + 3, 1, 3, '#cbd5e1');
    };

    drawServoArm(-1);
    drawServoArm(1);

    // Lower stabilizer pistons poking from spine
    symRect(ctx, cx, torsoHalf + 1, 44, 5, 3, '#05080f');
    symRect(ctx, cx, torsoHalf + 2, 45, 3, 1, '#fb923c');
  }

  // === 2. MAIN HUMAN / AUGMENTED CYBER-BODY ===
  ctx.save();
  if (profile.hasOpticalCloak) {
    ctx.globalAlpha = 0.62 + 0.14 * Math.sin(timeSec * 5);
  }

  const skinBase = '#c99779';
  const skinLight = '#e5b89b';
  const skinShade = '#9b6b50';
  const suitDark = '#1c2738';
  const suitMid = '#2b3b54';
  const suitHi = '#3f5475';

  // --- LEGS (Normal OR Kinetic Jump-Jet Cyber-Legs) ---
  const hipY = 60;
  if (profile.hasThrusterLegs) {
    // Heavy cybernetic augmented thighs + reverse-joint piston calves + glowing jump-jets!
    for (const dir of [-1, 1]) {
      const lx = dir < 0 ? cx - 2 - (thighW + 1) : cx + 2;
      // Armored cyber-thigh
      outlinedRect(ctx, lx, hipY, thighW + 1, 20, '#334155');
      px(ctx, lx + 1, hipY + 2, thighW - 2, 15, '#475569');
      px(ctx, lx + (dir < 0 ? 1 : thighW - 2), hipY + 4, 2, 10, '#fb923c');
      // Mechanical hydraulic knee guard
      outlinedRect(ctx, lx - 1, hipY + 19, thighW + 3, 6, '#64748b');
      px(ctx, lx + 1, hipY + 21, thighW - 1, 2, '#fbbf24');
      // Cyber calf + jet housing
      const cxLeg = dir < 0 ? cx - 2 - (calfW + 2) : cx + 2;
      outlinedRect(ctx, cxLeg, hipY + 25, calfW + 2, 17, '#1e293b');
      px(ctx, cxLeg + 1, hipY + 26, calfW, 14, '#475569');
      // External Side Rocket Thruster Pod!
      const podX = dir < 0 ? cxLeg - 4 : cxLeg + calfW + 2;
      outlinedRect(ctx, podX, hipY + 27, 4, 11, '#334155');
      px(ctx, podX + 1, hipY + 28, 2, 5, '#fb923c');
      // Animated jet exhaust flame!
      const flameH = 3 + Math.floor((Math.sin(timeSec * 18 + dir) + 1) * 2.5);
      px(ctx, podX + 1, hipY + 39, 2, flameH, '#fb923c');
      px(ctx, podX + 1, hipY + 39, 2, Math.max(1, flameH - 2), '#fef08a');
      // Heavy mag-claw boot
      outlinedRect(ctx, cxLeg - 1, hipY + 42, calfW + 4, 6, '#334155');
      px(ctx, cxLeg, hipY + 45, calfW + 2, 2, '#fb923c');
    }
  } else {
    // Organic / muscle-scaled legs + tactical runner boots
    for (const dir of [-1, 1]) {
      const lx = dir < 0 ? cx - 2 - thighW : cx + 2;
      // Thigh
      outlinedRect(ctx, lx, hipY, thighW, 21, suitDark);
      px(ctx, lx + 1, hipY + 2, thighW - 2, 17, suitMid);
      if (m >= 1) {
        // Muscle quad highlight
        px(ctx, lx + (dir < 0 ? 1 : 2), hipY + 4, Math.max(2, thighW - 3), 10, suitHi);
      }
      // Knee & calf
      const calfX = dir < 0 ? cx - 2 - calfW : cx + 2;
      outlinedRect(ctx, calfX, hipY + 21, calfW, 18, suitDark);
      px(ctx, calfX + 1, hipY + 22, calfW - 2, 15, suitMid);
      // Boot
      outlinedRect(ctx, calfX - (dir < 0 ? 1 : 0), hipY + 39, calfW + 1, 9, '#1e293b');
      px(ctx, calfX, hipY + 41, calfW - 1, 2, '#64748b');
      px(ctx, calfX, hipY + 45, calfW, 2, '#22d3ee');
    }
  }

  // --- PELVIS / WAIST ---
  outlinedRect(ctx, cx - waistHalf - 1, 55, (waistHalf + 1) * 2, 8, suitDark);
  px(ctx, cx - waistHalf, 56, waistHalf * 2, 2, '#475569');
  px(ctx, cx - 2, 56, 4, 3, '#22d3ee');

  // --- TORSO / CHEST / MUSCULATURE ---
  // Tapered upper chest -> waist
  const chestTop = 29;
  const chestH = 16;
  const absH = 12;

  // Traps (grow visibly taller & wider with muscle tier!)
  if (m >= 1) {
    outlinedRect(ctx, cx - 9 - m * 2, 26 - (m === 2 ? 1 : 0), (9 + m * 2) * 2, 5 + (m === 2 ? 1 : 0), skinShade);
    px(ctx, cx - 8 - m * 2, 27 - (m === 2 ? 1 : 0), (8 + m * 2) * 2, 3, skinBase);
  }

  // Upper chest silhouette
  outlinedRect(ctx, cx - torsoHalf, chestTop, torsoHalf * 2, chestH, skinBase);
  // Lower torso / abs
  outlinedRect(ctx, cx - waistHalf, chestTop + chestH - 1, waistHalf * 2, absH, skinShade);
  px(ctx, cx - waistHalf + 1, chestTop + chestH, waistHalf * 2 - 2, absH - 2, skinBase);

  // Sculpted Pec & Ab muscle shading (gets dramatically more defined & thicker at higher muscle tiers!)
  const pecW = torsoHalf - 3;
  const pecH = 6 + m;
  px(ctx, cx - torsoHalf + 2, chestTop + 2, pecW, pecH, skinLight);
  px(ctx, cx + 1, chestTop + 2, pecW, pecH, skinLight);
  px(ctx, cx - torsoHalf + 2, chestTop + 2 + pecH, pecW, 1, skinShade);
  px(ctx, cx + 1, chestTop + 2 + pecH, pecW, 1, skinShade);
  // Center sternum crease
  px(ctx, cx, chestTop + 2, 1, chestH + absH - 4, skinShade);

  // 6-pack / muscular abs definition
  const abW = Math.max(2, waistHalf - 3);
  for (let row = 0; row < 3; row++) {
    const ay = chestTop + chestH + 1 + row * 3;
    px(ctx, cx - abW - 1, ay, abW, 2, m >= 1 ? skinLight : skinBase);
    px(ctx, cx + 2, ay, abW, 2, m >= 1 ? skinLight : skinBase);
  }

  // Subtle cyber-seam lines on base body so runner feels authentically cyberpunk
  px(ctx, cx - torsoHalf + 1, chestTop + 1, 1, 10, '#334155');
  px(ctx, cx + torsoHalf - 2, chestTop + 1, 1, 10, '#334155');

  // --- TORSO CYBERNETICS ---
  if (profile.hasReactiveShield) {
    // Subdermal Hex-Plate Armor + Glowing Sky-Blue Capacitor Core!
    outlinedRect(ctx, cx - torsoHalf - 1, chestTop + 1, (torsoHalf + 1) * 2, 13, '#334155');
    px(ctx, cx - torsoHalf + 1, chestTop + 2, torsoHalf * 2 - 2, 10, '#475569');
    // Armored abdominal plates
    outlinedRect(ctx, cx - waistHalf + 1, chestTop + 15, (waistHalf - 1) * 2, 9, '#334155');
    px(ctx, cx - waistHalf + 2, chestTop + 17, (waistHalf - 2) * 2, 2, '#64748b');
    px(ctx, cx - waistHalf + 2, chestTop + 21, (waistHalf - 2) * 2, 2, '#64748b');
    // Glowing blue arc-reactor chest core
    outlinedRect(ctx, cx - 3, chestTop + 4, 6, 6, '#0284c7');
    px(ctx, cx - 2, chestTop + 5, 4, 4, '#38bdf8');
    px(ctx, cx - 1, chestTop + 6, 2, 2, '#f8fafc');
  }

  if (profile.hasBiomonitor) {
    // Pulsing Crimson Adrenal Heart & Vascular Bio-Veins!
    const beat = Math.sin(timeSec * 7.5) > 0.45 ? 1 : 0;
    // Crimson bio-veins branching across thick chest muscles
    drawPixelLine(ctx, cx - 3, chestTop + 7, cx - torsoHalf + 1, chestTop + 3, '#f43f5e', 1);
    drawPixelLine(ctx, cx + 3, chestTop + 7, cx + torsoHalf - 2, chestTop + 3, '#f43f5e', 1);
    drawPixelLine(ctx, cx - 2, chestTop + 10, cx - waistHalf + 2, chestTop + 21, '#e11d48', 1);
    drawPixelLine(ctx, cx + 2, chestTop + 10, cx + waistHalf - 2, chestTop + 21, '#e11d48', 1);
    // Exposed Biomonitor Defib Core in sternum
    outlinedRect(ctx, cx - 4, chestTop + 4, 8, 8, '#1e293b');
    px(ctx, cx - 3, chestTop + 5, 6, 6, beat ? '#fb7185' : '#f43f5e');
    px(ctx, cx - 2, chestTop + 6, 4, 4, beat ? '#ffffff' : '#fda4af');
    // EKG line across sternum
    px(ctx, cx - 3, chestTop + 8, 2, 1, '#05080f');
    px(ctx, cx - 1, chestTop + 6, 1, 3, '#05080f');
    px(ctx, cx, chestTop + 8, 3, 1, '#05080f');
  }

  if (profile.hasOpticalCloak) {
    // Violet Collarbone Prism Emitter + Phase Glitch Lines!
    outlinedRect(ctx, cx - 4, chestTop + 2, 8, 5, '#581c87');
    px(ctx, cx - 3, chestTop + 3, 6, 3, '#c084fc');
    px(ctx, cx - 1, chestTop + 4, 2, 1, '#f8fafc');
    // Shimmering optical refraction horizontal scanlines across torso
    for (let i = 0; i < 6; i++) {
      const gy = chestTop + 6 + ((i * 5 + Math.floor(timeSec * 12)) % 26);
      px(ctx, cx - torsoHalf, gy, torsoHalf * 2, 1, i % 2 === 0 ? 'rgba(192,132,252,0.55)' : 'rgba(34,211,238,0.45)');
    }
  }

  // --- NATURAL / AUGMENTED ARMS (Deltoids, Biceps, Forearms, Hands) ---
  for (const dir of [-1, 1]) {
    // Bulging deltoid shoulder cap (scales dramatically with muscleTier!)
    const shX = dir < 0 ? cx - shoulderHalf - 2 : cx + shoulderHalf - (armW + 1) + 2;
    const shW = armW + 2;
    const shH = 7 + m * 2;
    outlinedRect(ctx, shX, 29, shW, shH, profile.hasGrappleWinch ? '#475569' : skinBase);
    px(ctx, shX + 1, 30, shW - 2, Math.max(2, shH - 3), profile.hasGrappleWinch ? '#94a3b8' : skinLight);

    // Upper arm / Bicep
    const upX = dir < 0 ? cx - shoulderHalf - 1 : cx + shoulderHalf - armW + 1;
    const upY = 30 + shH - 2;
    const upH = 12 + m;
    outlinedRect(ctx, upX, upY, armW, upH, skinBase);
    // Bicep muscle highlight bulge
    px(ctx, upX + (dir < 0 ? 1 : armW - 3), upY + 2, Math.max(2, armW - 3), upH - 4, skinLight);
    if (profile.hasGrappleWinch) {
      // Heavy hydraulic muscle-fiber pistons along the enlarged bicep!
      px(ctx, upX + Math.floor(armW / 2), upY + 1, 2, upH - 2, '#cbd5e1');
      px(ctx, upX + 1, upY + 4, armW - 2, 2, '#fbbf24');
    }

    // Forearm (heavily modified by Mantis Blades / Grapple Winch / Plasma Vent!)
    const faX = dir < 0 ? upX - 1 : upX + (armW - forearmW) + 1;
    const faY = upY + upH - 1;
    const faH = 13;

    if (profile.hasMantisBlades) {
      // Split cyber-chrome forearm housing + LONG GLOWING MANTIS MONOBLADES!
      outlinedRect(ctx, faX, faY, forearmW + 1, faH, '#334155');
      px(ctx, faX + 1, faY + 2, forearmW - 1, faH - 4, '#cbd5e1');
      px(ctx, faX + 1, faY + 4, forearmW - 1, 3, '#f472b6');

      // Extending razor monofilament blade bursting out from elbow/forearm!
      const bStartX = dir < 0 ? faX : faX + forearmW;
      const bStartY = faY + 4;
      const bTipX = bStartX + dir * 13;
      const bTipY = faY + 21;
      drawPixelLine(ctx, bStartX, bStartY, bTipX, bTipY, '#05080f', 4);
      drawPixelLine(ctx, bStartX, bStartY, bTipX, bTipY, '#f472b6', 2);
      drawPixelLine(ctx, bStartX + dir, bStartY, bTipX, bTipY - 1, '#ffffff', 1);
    } else if (profile.hasPlasmaVent) {
      // Bulky orange-hot vented thermal plasma gauntlets!
      const gw = forearmW + 3;
      const gx = dir < 0 ? faX - 2 : faX;
      outlinedRect(ctx, gx, faY - 1, gw, faH + 2, '#334155');
      px(ctx, gx + 1, faY + 1, gw - 2, 3, '#fb923c');
      px(ctx, gx + 1, faY + 5, gw - 2, 3, '#f43f5e');
      px(ctx, gx + 2, faY + 6, gw - 4, 1, '#fef08a');
      px(ctx, gx + 1, faY + 9, gw - 2, 3, '#fb923c');
      // Animated plasma vent embers drifting out!
      const emberY = faY + 2 - Math.floor((timeSec * 14 + (dir > 0 ? 3 : 0)) % 7);
      px(ctx, gx + (dir < 0 ? -2 : gw + 1), emberY, 2, 2, '#fb923c');
      px(ctx, gx + (dir < 0 ? -1 : gw + 1), emberY - 3, 1, 1, '#fef08a');
    } else if (profile.hasGrappleWinch) {
      // Oversized Hydraulic Mag-Pulser Gauntlets + Coiled Hook!
      const gw = forearmW + 3;
      const gx = dir < 0 ? faX - 2 : faX;
      outlinedRect(ctx, gx, faY - 1, gw, faH + 2, '#475569');
      px(ctx, gx + 1, faY + 1, gw - 2, 4, '#fbbf24');
      px(ctx, gx + 1, faY + 6, gw - 2, 5, '#64748b');
      px(ctx, gx + 2, faY + 7, gw - 4, 2, '#f8fafc');
      // Mounted Grapple Hook prongs on right arm
      if (dir > 0) {
        outlinedRect(ctx, gx + gw, faY + 2, 4, 7, '#fbbf24');
        px(ctx, gx + gw + 2, faY, 3, 2, '#f8fafc');
        px(ctx, gx + gw + 2, faY + 9, 3, 2, '#f8fafc');
      }
    } else {
      // Standard cyber-seamed forearm + fist
      outlinedRect(ctx, faX, faY, forearmW, faH, skinBase);
      px(ctx, faX + 1, faY + 1, Math.max(1, forearmW - 2), faH - 3, skinLight);
      // Wrist cyber-band
      px(ctx, faX, faY + faH - 4, forearmW, 2, '#334155');
      // Hand / fist
      outlinedRect(ctx, faX, faY + faH, Math.max(4, forearmW), 5, skinShade);
      px(ctx, faX + 1, faY + faH + 1, Math.max(2, forearmW - 2), 3, skinBase);
    }
  }

  // --- NECK & HEAD ---
  outlinedRect(ctx, cx - 3, 25, 6, 5, skinShade);
  px(ctx, cx - 2, 26, 4, 3, skinBase);

  // Head / Cranium
  outlinedRect(ctx, cx - 6, 11, 12, 14, skinBase);
  px(ctx, cx - 5, 12, 10, 11, skinLight);
  // Hair / cyberpunk undercut silhouette
  px(ctx, cx - 6, 10, 12, 4, '#1e293b');
  px(ctx, cx - 5, 10, 8, 2, '#334155');
  px(ctx, cx - 6, 13, 2, 3, '#1e293b');
  px(ctx, cx + 4, 13, 2, 3, '#1e293b');

  // --- FACE / OPTICS ---
  if (profile.hasSmartOptics) {
    // Kiroshi Multi-Lens Crimson Targeting Visor Array!
    outlinedRect(ctx, cx - 6, 15, 12, 5, '#1e293b');
    px(ctx, cx - 5, 16, 4, 3, '#f43f5e');
    px(ctx, cx + 1, 16, 4, 3, '#f43f5e');
    px(ctx, cx - 4, 17, 2, 1, '#ffffff');
    px(ctx, cx + 2, 17, 2, 1, '#ffffff');
    px(ctx, cx - 1, 16, 2, 3, '#fb7185');
    // Animated crimson smart-target reticle lines projecting out
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 6);
    ctx.save();
    ctx.globalAlpha = pulse;
    drawPixelLine(ctx, cx + 6, 17, cx + 18, 14, '#fb7185', 1);
    px(ctx, cx + 17, 12, 3, 1, '#fb7185');
    px(ctx, cx + 17, 16, 3, 1, '#fb7185');
    px(ctx, cx + 18, 13, 1, 3, '#ffffff');
    ctx.restore();
  } else {
    // Standard glowing cyan runner eyes
    px(ctx, cx - 4, 17, 3, 2, '#05080f');
    px(ctx, cx + 1, 17, 3, 2, '#05080f');
    px(ctx, cx - 3, 17, 2, 1, '#22d3ee');
    px(ctx, cx + 2, 17, 2, 1, '#22d3ee');
  }
  // Mouth / jawline detail
  px(ctx, cx - 2, 22, 4, 1, skinShade);

  // --- HEAD CYBERNETICS ---
  if (profile.hasCyberdeck) {
    // Exposed Emerald Neural Temple Jacks + Data Cables + Orbiting Code Glyphs!
    outlinedRect(ctx, cx - 8, 13, 3, 7, '#1e293b');
    outlinedRect(ctx, cx + 5, 13, 3, 7, '#1e293b');
    px(ctx, cx - 7, 14, 1, 5, '#34d399');
    px(ctx, cx + 6, 14, 1, 5, '#34d399');
    // Cranial circuit band
    px(ctx, cx - 5, 12, 10, 1, '#34d399');
    px(ctx, cx - 2, 11, 4, 1, '#a7f3d0');
    // Data cables curving into neck
    drawPixelLine(ctx, cx - 7, 20, cx - 5, 28, '#047857', 1);
    drawPixelLine(ctx, cx + 7, 20, cx + 5, 28, '#047857', 1);
    // Floating emerald holo-data bits around head
    const floatOff = Math.round(Math.sin(timeSec * 5) * 1.5);
    px(ctx, cx - 14, 10 + floatOff, 4, 2, '#34d399');
    px(ctx, cx - 13, 14 - floatOff, 3, 1, '#6ee7b7');
    px(ctx, cx + 10, 9 - floatOff, 4, 2, '#34d399');
    px(ctx, cx + 11, 13 + floatOff, 3, 1, '#6ee7b7');
  }

  if (profile.hasAutodoc) {
    // Articulated Surgical Micro-Arm & Emerald Diagnostic Scanner arching over shoulder/head!
    const ax = cx - 14;
    const ay = 13 + Math.round(Math.sin(timeSec * 3.5));
    drawPixelLine(ctx, cx - 6, 26, ax - 1, ay + 6, '#05080f', 3);
    drawPixelLine(ctx, cx - 6, 26, ax - 1, ay + 6, '#cbd5e1', 1);
    outlinedRect(ctx, ax - 3, ay, 7, 6, '#1e293b');
    // Glowing emerald med-cross
    px(ctx, ax, ay + 1, 1, 4, '#34d399');
    px(ctx, ax - 1, ay + 2, 3, 2, '#34d399');
    // Diagnostic laser scan cone toward head
    ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
    ctx.beginPath();
    ctx.moveTo(ax + 4, ay + 3);
    ctx.lineTo(cx - 5, 13);
    ctx.lineTo(cx - 5, 20);
    ctx.closePath();
    ctx.fill();
  }

  if (profile.hasChronoTether) {
    // Glowing Violet Quantum Temporal Halo Crown!
    const rot = timeSec * 2.5;
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, 10, 12, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Orbiting quantum beads
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI * 2) / 3;
      const bx = cx + Math.cos(a) * 12;
      const by = 10 + Math.sin(a) * 4;
      px(ctx, bx - 1, by - 1, 2, 2, i === 0 ? '#ffffff' : '#22d3ee');
    }
  }

  ctx.restore(); // end optical cloak alpha

  // === 3. FOREGROUND ENERGY FIELD (Reactive Shield Bubble) ===
  if (profile.hasReactiveShield) {
    const shAlpha = 0.25 + 0.15 * Math.sin(timeSec * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${shAlpha + 0.35})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, 60, 34 + m * 2, 54, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(56, 189, 248, ${shAlpha * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(cx, 60, 34 + m * 2, 54, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // === 4. SURGICAL TARGET HIGHLIGHT WHEN DRAGGING / HOVERING A SLOT ===
  if (highlightSlot && BODY_ANCHORS[highlightSlot]) {
    const anc = BODY_ANCHORS[highlightSlot];
    const hx = Math.round(anc.x * W);
    const hy = Math.round(anc.y * H);
    const r = highlightSlot === 'arms' ? 16 : highlightSlot === 'legs' ? 18 : highlightSlot === 'torso' ? 15 : 11;
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 9);
    ctx.save();
    ctx.strokeStyle = `rgba(52, 211, 153, ${pulse})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // === 5. BLIT CRISP PIXEL-PERFECT TO TARGET CANVAS ===
  const tCtx = targetCanvas.getContext('2d');
  tCtx.imageSmoothingEnabled = false;
  tCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  tCtx.drawImage(bCanvas, 0, 0, targetCanvas.width, targetCanvas.height);
}
