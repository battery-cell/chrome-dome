// Cyberpunk 2077–Style Translucent See-Through Anatomical Human Outline Visualizer
// Renders a clean, crisp holographic human silhouette with see-through internal body-part zones,
// wireframe cybernetic hardware inlays, angled callout leader lines & Scan / X-Ray / Thermal modes.

export const BODY_LOGICAL_W = 160;
export const BODY_LOGICAL_H = 216;

// Normalized (0..1) anatomical anchor points for callout leader lines & slot highlights
export const BODY_ANCHORS = {
  soul:     { x: 0.50, y: 0.10, side: 'left',  portY: 0.12, label: 'SOUL' },
  head:     { x: 0.50, y: 0.16, side: 'right', portY: 0.15, label: 'HEAD' },
  dermal:   { x: 0.37, y: 0.34, side: 'left',  portY: 0.36, label: 'DERMAL' },
  spine:    { x: 0.50, y: 0.31, side: 'right', portY: 0.42, label: 'SPINE' },
  skeletal: { x: 0.50, y: 0.40, side: 'right', portY: 0.72, label: 'SKELETAL' },
  hands:    { x: 0.27, y: 0.48, side: 'left',  portY: 0.60, label: 'HANDS' },
  legs:     { x: 0.42, y: 0.76, side: 'left',  portY: 0.84, label: 'LEGS' },
};

function flattenCyberIds(cybernetics) {
  const out = [];
  for (const val of Object.values(cybernetics || {})) {
    if (Array.isArray(val)) {
      for (const cid of val) if (cid) out.push(cid);
    } else if (typeof val === 'string' && val) {
      out.push(val);
    }
  }
  return out;
}

function isRegionWired(cybernetics, slot) {
  const val = cybernetics?.[slot];
  if (Array.isArray(val)) return val.some(Boolean);
  return !!val;
}

function regionKeyOf(slotRef) {
  if (!slotRef) return null;
  return String(slotRef).split(':')[0];
}

export function computeBodyProfile(cybernetics, playerStats = null) {
  const installed = new Set(flattenCyberIds(cybernetics));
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
    hasInternalCoolant: installed.has('internal_coolant'),
  };
}

// Smooth symmetric anatomical human outline path (in normalized 320x432 space, scaled cleanly to canvas)
function traceHumanOutline(ctx, cx, s, bulk = 0) {
  const b = bulk * 3.5; // subtle shoulder/arm frame broadening for heavy builds
  const X = (dx) => cx + dx * s;
  const Y = (y) => y * s;

  ctx.beginPath();
  // Top of cranium -> right side down -> right arm -> right leg -> inner crotch -> left leg -> left arm -> top
  ctx.moveTo(X(0), Y(26));
  // Right cranium & jawline
  ctx.bezierCurveTo(X(15), Y(26), X(22), Y(36), X(21), Y(54));
  ctx.bezierCurveTo(X(20), Y(68), X(14), Y(78), X(9), Y(82));
  // Right neck -> trapezius -> shoulder
  ctx.lineTo(X(10), Y(94));
  ctx.bezierCurveTo(X(22 + b), Y(98), X(40 + b), Y(102), X(48 + b), Y(112));
  // Right outer arm -> elbow -> forearm -> hand
  ctx.bezierCurveTo(X(56 + b), Y(126), X(60 + b), Y(152), X(64 + b), Y(178));
  ctx.bezierCurveTo(X(67 + b), Y(196), X(70 + b), Y(214), X(69 + b), Y(226));
  ctx.bezierCurveTo(X(68 + b), Y(236), X(60 + b), Y(238), X(56 + b), Y(230));
  // Right inner arm -> armpit
  ctx.bezierCurveTo(X(52 + b), Y(214), X(48 + b), Y(190), X(44 + b), Y(168));
  ctx.lineTo(X(36 + b * 0.5), Y(136));
  // Right ribcage -> waist -> hip
  ctx.bezierCurveTo(X(34 + b * 0.4), Y(158), X(29 + b * 0.3), Y(178), X(30 + b * 0.3), Y(198));
  ctx.bezierCurveTo(X(34 + b * 0.4), Y(212), X(36 + b * 0.4), Y(226), X(35 + b * 0.4), Y(246));
  // Right outer thigh -> knee -> calf -> ankle -> foot
  ctx.bezierCurveTo(X(34 + b * 0.3), Y(274), X(30), Y(302), X(31), Y(328));
  ctx.bezierCurveTo(X(32), Y(348), X(28), Y(368), X(28), Y(384));
  ctx.lineTo(X(33), Y(394));
  ctx.lineTo(X(16), Y(394));
  // Right inner leg -> groin
  ctx.lineTo(X(14), Y(380));
  ctx.bezierCurveTo(X(12), Y(348), X(11), Y(312), X(10), Y(282));
  ctx.bezierCurveTo(X(9), Y(258), X(6), Y(236), X(0), Y(232));

  // Mirror Left Side (groin -> left inner leg -> left foot -> left outer leg -> hip -> waist -> arm -> head)
  ctx.bezierCurveTo(X(-6), Y(236), X(-9), Y(258), X(-10), Y(282));
  ctx.bezierCurveTo(X(-11), Y(312), X(-12), Y(348), X(-14), Y(380));
  ctx.lineTo(X(-16), Y(394));
  ctx.lineTo(X(-33), Y(394));
  ctx.lineTo(X(-28), Y(384));
  ctx.bezierCurveTo(X(-28), Y(368), X(-32), Y(348), X(-31), Y(328));
  ctx.bezierCurveTo(X(-30), Y(302), X(-34 - b * 0.3), Y(274), X(-35 - b * 0.4), Y(246));
  ctx.bezierCurveTo(X(-36 - b * 0.4), Y(226), X(-34 - b * 0.4), Y(212), X(-30 - b * 0.3), Y(198));
  ctx.bezierCurveTo(X(-29 - b * 0.3), Y(178), X(-34 - b * 0.4), Y(158), X(-36 - b * 0.5), Y(136));
  ctx.lineTo(X(-44 - b), Y(168));
  ctx.bezierCurveTo(X(-48 - b), Y(190), X(-52 - b), Y(214), X(-56 - b), Y(230));
  ctx.bezierCurveTo(X(-60 - b), Y(238), X(-68 - b), Y(236), X(-69 - b), Y(226));
  ctx.bezierCurveTo(X(-70 - b), Y(214), X(-67 - b), Y(196), X(-64 - b), Y(178));
  ctx.bezierCurveTo(X(-60 - b), Y(152), X(-56 - b), Y(126), X(-48 - b), Y(112));
  ctx.bezierCurveTo(X(-40 - b), Y(102), X(-22 - b), Y(98), X(-10), Y(94));
  ctx.lineTo(X(-9), Y(82));
  ctx.bezierCurveTo(X(-14), Y(78), X(-20), Y(68), X(-21), Y(54));
  ctx.bezierCurveTo(X(-22), Y(36), X(-15), Y(26), X(0), Y(26));
  ctx.closePath();
}

// Draw clean see-through internal anatomical zones (skull, ribs, spine, arm/leg bones)
function drawSeeThroughAnatomy(ctx, cx, s, bulk, options) {
  const { activeSlot, viewMode, installed, timeSec } = options;
  const X = (dx) => cx + dx * s;
  const Y = (y) => y * s;
  const b = bulk * 3.5;

  const isXray = viewMode === 'xray';
  const baseLine = isXray ? 'rgba(125, 211, 252, 0.42)' : 'rgba(46, 230, 255, 0.24)';
  const faintFill = isXray ? 'rgba(56, 189, 248, 0.08)' : 'rgba(46, 230, 255, 0.05)';
  const pulse = 0.65 + 0.35 * Math.sin(timeSec * 6);

  const zoneStyle = (slot, accent = '#2ee6ff') => {
    const hi = regionKeyOf(activeSlot) === slot;
    const wired = isRegionWired(installed, slot);
    return {
      stroke: hi ? accent : wired ? accent : baseLine,
      fill: hi ? 'rgba(46, 230, 255, 0.18)' : wired ? 'rgba(46, 230, 255, 0.09)' : faintFill,
      alpha: hi ? pulse : wired ? 0.85 : 0.65,
      width: hi ? 1.8 : wired ? 1.25 : 0.9,
    };
  };

  // 1. SOUL / BRAIN CORTEX DOME ZONE
  {
    const st = zoneStyle('soul', '#34d399');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    ctx.beginPath();
    ctx.ellipse(X(0), Y(48), 16 * s, 18 * s, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Subtle neural cortex arc
    ctx.beginPath();
    ctx.arc(X(0), Y(48), 10 * s, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.restore();
  }

  // 2. HEAD / OCULAR VISOR ZONE
  {
    const st = zoneStyle('head', '#ff3b5c');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    // Sleek ocular band across eyes
    ctx.beginPath();
    ctx.rect(X(-15), Y(52), 30 * s, 10 * s);
    ctx.fill();
    ctx.stroke();
    // Eye sockets
    ctx.beginPath();
    ctx.ellipse(X(-7), Y(57), 4.2 * s, 2.5 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(X(7), Y(57), 4.2 * s, 2.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. SPINE / VERTEBRAL REFLEX COLUMN (Single-slot high-impact bus!)
  {
    const st = zoneStyle('spine', '#fb923c');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    // Central spinal axis
    ctx.beginPath();
    ctx.moveTo(X(0), Y(84));
    ctx.lineTo(X(0), Y(212));
    ctx.stroke();
    // Segmented see-through vertebrae nodes
    for (let vy = 90; vy <= 204; vy += 11) {
      ctx.beginPath();
      ctx.rect(X(-4.5), Y(vy), 9 * s, 6 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. SKELETAL / THORACIC RIBCAGE, CLAVICLES & CORE FRAME
  {
    const st = zoneStyle('skeletal', '#38bdf8');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    // Clavicles
    ctx.beginPath();
    ctx.moveTo(X(-38 - b * 0.6), Y(108));
    ctx.quadraticCurveTo(X(-16), Y(102), X(0), Y(108));
    ctx.quadraticCurveTo(X(16), Y(102), X(38 + b * 0.6), Y(108));
    ctx.stroke();
    // See-through rib arcs
    for (let i = 0; i < 5; i++) {
      const ry = 120 + i * 12;
      const rw = (28 + b * 0.35) - i * 2.2;
      ctx.beginPath();
      ctx.moveTo(X(-6), Y(ry));
      ctx.quadraticCurveTo(X(-rw), Y(ry + 2), X(-rw * 0.78), Y(ry + 8));
      ctx.moveTo(X(6), Y(ry));
      ctx.quadraticCurveTo(X(rw), Y(ry + 2), X(rw * 0.78), Y(ry + 8));
      ctx.stroke();
    }
    // Sternum / chest core hex outline
    ctx.beginPath();
    ctx.moveTo(X(0), Y(116));
    ctx.lineTo(X(11), Y(124));
    ctx.lineTo(X(11), Y(146));
    ctx.lineTo(X(0), Y(154));
    ctx.lineTo(X(-11), Y(146));
    ctx.lineTo(X(-11), Y(124));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Pelvis contour
    ctx.beginPath();
    ctx.ellipse(X(0), Y(214), (24 + b * 0.25) * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4b. DERMAL / SUBDERMAL WEAVE & PHOTONIC SKIN MESH
  {
    const st = zoneStyle('dermal', '#c084fc');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(X(0), Y(150), (31 + b * 0.45) * s, 44 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 5. HANDS / BRACHIAL & FOREARM CHANNELS
  {
    const st = zoneStyle('hands', '#f472b6');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    for (const dir of [-1, 1]) {
      const sx = dir * (40 + b * 0.8);
      const ex = dir * (51 + b);
      const wx = dir * (61 + b);
      // Shoulder joint circle
      ctx.beginPath();
      ctx.arc(X(sx), Y(118), 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Humerus & forearm dual bone/channel lines
      ctx.beginPath();
      ctx.moveTo(X(sx), Y(124));
      ctx.lineTo(X(ex), Y(168));
      ctx.lineTo(X(wx), Y(218));
      ctx.stroke();
      // Elbow ring
      ctx.beginPath();
      ctx.arc(X(ex), Y(168), 4.5 * s, 0, Math.PI * 2);
      ctx.stroke();
      // Forearm implant bay rectangle
      ctx.save();
      ctx.translate(X((ex + wx) * 0.5), Y(193));
      ctx.rotate(dir * -0.18);
      ctx.beginPath();
      ctx.rect(-4.5 * s, -18 * s, 9 * s, 36 * s);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // 6. LEGS / FEMUR, KNEE & SHIN DRIVE CHANNELS
  {
    const st = zoneStyle('legs', '#f5b82e');
    ctx.save();
    ctx.globalAlpha = st.alpha;
    ctx.strokeStyle = st.stroke;
    ctx.fillStyle = st.fill;
    ctx.lineWidth = st.width;
    for (const dir of [-1, 1]) {
      const hx = dir * 18;
      const kx = dir * 21;
      const ax = dir * 21;
      // Hip joint
      ctx.beginPath();
      ctx.arc(X(hx), Y(222), 5.5 * s, 0, Math.PI * 2);
      ctx.stroke();
      // Femur
      ctx.beginPath();
      ctx.moveTo(X(hx), Y(228));
      ctx.lineTo(X(kx), Y(300));
      ctx.stroke();
      // Patella / knee joint ring
      ctx.beginPath();
      ctx.arc(X(kx), Y(305), 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tibia / shin drive housing
      ctx.beginPath();
      ctx.rect(X(ax - 5.5), Y(315), 11 * s, 60 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Draw sleek glowing wireframe/holographic inlays ONLY for installed or previewed chrome!
function drawInstalledChromeSchematics(ctx, cx, s, bulk, profile, timeSec) {
  const X = (dx) => cx + dx * s;
  const Y = (y) => y * s;
  const b = bulk * 3.5;
  const pulse = 0.72 + 0.28 * Math.sin(timeSec * 5.5);

  ctx.save();

  // SANDEVISTAN: Glowing cyan articulated dorsal spine + subtle speed-echo silhouette
  if (profile.hasSandevistan) {
    const shift = (10 + Math.sin(timeSec * 5) * 3) * s;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = '#2ee6ff';
    ctx.lineWidth = 1;
    ctx.translate(-shift, 0);
    traceHumanOutline(ctx, cx, s, bulk);
    ctx.stroke();
    ctx.translate(shift * 2, 0);
    traceHumanOutline(ctx, cx, s, bulk);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#2ee6ff';
    ctx.fillStyle = 'rgba(46, 230, 255, 0.35)';
    ctx.lineWidth = 1.6;
    for (let vy = 88; vy <= 202; vy += 13) {
      ctx.beginPath();
      ctx.rect(X(-7), Y(vy), 14 * s, 7 * s);
      ctx.fill();
      ctx.stroke();
    }
  }

  // SPIDER-RIG: 2 sleek articulated wireframe servo-arms unfolding behind shoulders
  if (profile.hasSpiderRig) {
    const sway = Math.sin(timeSec * 3) * 4;
    ctx.strokeStyle = '#fb923c';
    ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
    ctx.lineWidth = 2;
    for (const dir of [-1, 1]) {
      const sx = X(dir * 26);
      const sy = Y(116);
      const ex = X(dir * (76 + b));
      const ey = Y(82 + sway);
      const wx = X(dir * (96 + b));
      const wy = Y(134 + sway);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, ey, 5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Articulated pincer claw lines
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + dir * 7 * s, wy + 12 * s);
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx - dir * 5 * s, wy + 13 * s);
      ctx.stroke();
    }
  }

  // DRONE BAY: Twin wireframe shoulder pods + 2 orbiting micro-drones
  if (profile.hasDroneBay) {
    const bob = Math.sin(timeSec * 4) * 5;
    ctx.strokeStyle = '#2ee6ff';
    ctx.fillStyle = 'rgba(46, 230, 255, 0.2)';
    ctx.lineWidth = 1.4;
    for (const dir of [-1, 1]) {
      const dx = X(dir * 66);
      const dy = Y(54 + (dir < 0 ? bob : -bob));
      ctx.beginPath();
      ctx.rect(dx - 11 * s, dy - 6 * s, 22 * s, 12 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(dx - 16 * s, dy - 9 * s);
      ctx.lineTo(dx - 4 * s, dy - 9 * s);
      ctx.moveTo(dx + 4 * s, dy - 9 * s);
      ctx.lineTo(dx + 16 * s, dy - 9 * s);
      ctx.stroke();
    }
  }

  // MANTIS BLADES: Sleek glowing magenta razor-blade outlines unfolding from both forearms!
  if (profile.hasMantisBlades) {
    ctx.strokeStyle = '#f472b6';
    ctx.fillStyle = 'rgba(244, 114, 182, 0.24)';
    ctx.lineWidth = 1.8;
    for (const dir of [-1, 1]) {
      const bx = X(dir * (57 + b));
      const by = Y(182);
      const tipX = X(dir * (92 + b));
      const tipY = Y(244);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(bx + dir * 7 * s, by + 26 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // PLASMA VENT: Glowing molten louvers on both forearms
  if (profile.hasPlasmaVent) {
    ctx.strokeStyle = '#fb923c';
    ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
    ctx.lineWidth = 1.5;
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.rect(X(dir * (57 + b) - 5), Y(176 + i * 11), 10 * s, 5 * s);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // GRAPPLE WINCH: Amber spool + claw prongs on right arm
  if (profile.hasGrappleWinch) {
    ctx.strokeStyle = '#f5b82e';
    ctx.fillStyle = 'rgba(245, 184, 46, 0.26)';
    ctx.lineWidth = 1.6;
    const gx = X(61 + b);
    const gy = Y(190);
    ctx.beginPath();
    ctx.arc(gx, gy, 8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx + 6 * s, gy);
    ctx.lineTo(gx + 18 * s, gy - 8 * s);
    ctx.moveTo(gx + 6 * s, gy);
    ctx.lineTo(gx + 18 * s, gy + 8 * s);
    ctx.stroke();
  }

  // REACTIVE SHIELD: Glowing chest hex core + clean dashed translucent field ellipse
  if (profile.hasReactiveShield) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(X(0), Y(135), 11 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha = 0.25 + 0.14 * Math.sin(timeSec * 4);
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(X(0), Y(210), (88 + b) * s, 188 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // BIOMONITOR: Pulsing crimson synthetic heart & arterial traces inside ribcage
  if (profile.hasBiomonitor) {
    ctx.strokeStyle = '#ff3b5c';
    ctx.fillStyle = `rgba(255, 59, 92, ${(0.25 + 0.25 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(X(5), Y(136), 9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(X(5), Y(136));
    ctx.lineTo(X(-22), Y(120));
    ctx.moveTo(X(5), Y(136));
    ctx.lineTo(X(24), Y(120));
    ctx.moveTo(X(5), Y(145));
    ctx.lineTo(X(0), Y(190));
    ctx.stroke();
  }

  // OPTICAL CLOAK: Violet horizontal refraction interference bands across torso
  if (profile.hasOpticalCloak) {
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const ly = 112 + ((i * 18 + timeSec * 28) % 98);
      ctx.beginPath();
      ctx.moveTo(X(-30), Y(ly));
      ctx.lineTo(X(30), Y(ly));
      ctx.stroke();
    }
  }

  // SMART OPTICS: Crimson targeting visor + laser reticle beam
  if (profile.hasSmartOptics) {
    ctx.strokeStyle = '#ff3b5c';
    ctx.fillStyle = 'rgba(255, 59, 92, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(X(-14), Y(53), 28 * s, 8 * s);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(X(14), Y(57));
    ctx.lineTo(X(48), Y(48));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(X(50), Y(48), 5 * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  // CYBERDECK: Glowing emerald neural temple jacks & cranial bus
  if (profile.hasCyberdeck) {
    ctx.strokeStyle = '#4ade80';
    ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(X(-24), Y(45), 5 * s, 14 * s);
    ctx.rect(X(19), Y(45), 5 * s, 14 * s);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(X(0), Y(46), 14 * s, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }

  // AUTODOC: Emerald surgical cross schematic at cranium
  if (profile.hasAutodoc) {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(X(-34), Y(44));
    ctx.lineTo(X(-22), Y(44));
    ctx.moveTo(X(-28), Y(38));
    ctx.lineTo(X(-28), Y(50));
    ctx.stroke();
  }

  // CHRONO-TETHER: Rotating violet concentric quantum rings around head
  if (profile.hasChronoTether) {
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(X(0), Y(32), 28 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ang = timeSec * 2.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(X(Math.cos(ang) * 28), Y(32 + Math.sin(ang) * 8), 2.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // JUMP-JET LEGS: Glowing amber-orange vector thrusters on both shins
  if (profile.hasThrusterLegs) {
    ctx.strokeStyle = '#fb923c';
    ctx.fillStyle = 'rgba(251, 146, 60, 0.3)';
    ctx.lineWidth = 1.6;
    for (const dir of [-1, 1]) {
      const tx = X(dir * 34);
      ctx.beginPath();
      ctx.rect(tx - 5 * s, Y(326), 10 * s, 38 * s);
      ctx.fill();
      ctx.stroke();
      const fh = (10 + Math.sin(timeSec * 18 + dir) * 4) * s;
      ctx.beginPath();
      ctx.moveTo(tx - 3 * s, Y(366));
      ctx.lineTo(tx, Y(366) + fh);
      ctx.lineTo(tx + 3 * s, Y(366));
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawCalloutLines(ctx, W, H, effectiveCybs, highlightSlot, previewSlot, timeSec) {
  const slotColors = {
    soul: '#4ade80',
    head: '#ff3b5c',
    spine: '#fb923c',
    dermal: '#c084fc',
    skeletal: '#38bdf8',
    hands: '#f472b6',
    legs: '#f5b82e',
  };

  for (const [slot, anc] of Object.entries(BODY_ANCHORS)) {
    const installed = isRegionWired(effectiveCybs, slot);
    const isHi = regionKeyOf(highlightSlot) === slot;
    const isPrev = regionKeyOf(previewSlot) === slot;
    const ax = anc.x * W;
    const ay = anc.y * (H - 22);
    const edgeX = anc.side === 'left' ? 0 : W;
    const portY = anc.portY * (H - 22);
    const elbowX = anc.side === 'left' ? W * 0.14 : W * 0.86;

    const col = isPrev
      ? '#4ade80'
      : isHi
      ? '#2ee6ff'
      : installed
      ? slotColors[slot]
      : 'rgba(108, 122, 142, 0.25)';

    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = isHi || isPrev ? 1.6 : 1;
    ctx.globalAlpha = isHi || isPrev ? 0.95 : installed ? 0.62 : 0.45;
    ctx.beginPath();
    ctx.moveTo(edgeX, portY);
    ctx.lineTo(elbowX, portY);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    // Crisp square node at body part anchor
    ctx.fillStyle = isHi || isPrev ? '#ffffff' : col;
    ctx.fillRect(ax - 2.5, ay - 2.5, 5, 5);

    if (isHi || isPrev) {
      const r = 14 + Math.sin(timeSec * 8) * 2;
      ctx.strokeStyle = col;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
}

export function renderChromeBody(targetCanvas, cybernetics, options = {}) {
  if (!targetCanvas) return;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const {
    timeSec = 0,
    playerStats = null,
    highlightSlot = null,
    previewCyberId = null,
    previewSlot = null,
    viewMode = 'anatomy',
  } = options;

  const effectiveCybs = {};
  for (const [k, v] of Object.entries(cybernetics || {})) {
    effectiveCybs[k] = Array.isArray(v) ? v.slice() : v;
  }
  const hiRegion = regionKeyOf(highlightSlot);
  const prevRegion = regionKeyOf(previewSlot);
  if (previewCyberId && prevRegion) {
    if (Array.isArray(effectiveCybs[prevRegion])) {
      effectiveCybs[prevRegion] = [...effectiveCybs[prevRegion], previewCyberId];
    } else {
      effectiveCybs[prevRegion] = previewCyberId;
    }
  }

  const profile = computeBodyProfile(effectiveCybs, playerStats);
  const W = targetCanvas.width;
  const H = targetCanvas.height;
  const cx = W / 2;
  const s = Math.min(W / 320, (H - 22) / 410);

  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, W, H);

  // 1. Minimalist Cyberpunk 2077 Dark Clinical Backdrop
  ctx.fillStyle = viewMode === 'thermal' ? '#0a0612' : '#070a0f';
  ctx.fillRect(0, 0, W, H);

  // Faint hairline coordinate grid & vertical symmetry axis
  ctx.strokeStyle = viewMode === 'xray' ? 'rgba(56, 189, 248, 0.06)' : 'rgba(255, 59, 92, 0.045)';
  ctx.lineWidth = 1;
  const step = 28;
  ctx.beginPath();
  for (let gx = step; gx < W; gx += step) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H - 22);
  }
  for (let gy = step; gy < H - 22; gy += step) {
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
  }
  ctx.stroke();

  // Subtle horizontal scan sweep line
  const scanY = (timeSec * 42) % (H - 22);
  ctx.fillStyle = viewMode === 'xray' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(46, 230, 255, 0.12)';
  ctx.fillRect(0, scanY, W, 1.5);

  // 2. Angled Callout Leader Lines
  drawCalloutLines(ctx, W, H, effectiveCybs, highlightSlot, previewSlot, timeSec);

  // 3. Translucent See-Through Human Silhouette Outline!
  const outlineCol =
    viewMode === 'xray'
      ? 'rgba(125, 211, 252, 0.85)'
      : viewMode === 'thermal'
      ? 'rgba(251, 146, 60, 0.8)'
      : 'rgba(255, 59, 92, 0.78)';
  const fillCol =
    viewMode === 'xray'
      ? 'rgba(56, 189, 248, 0.06)'
      : viewMode === 'thermal'
      ? 'rgba(192, 38, 211, 0.12)'
      : 'rgba(46, 230, 255, 0.045)';

  ctx.save();
  if (profile.hasOpticalCloak) {
    ctx.globalAlpha = 0.65 + 0.18 * Math.sin(timeSec * 5);
  }

  traceHumanOutline(ctx, cx, s, profile.muscleTier);
  ctx.fillStyle = fillCol;
  ctx.fill();

  // Thermal mode: soft radial heat blooms clipped cleanly inside the see-through human outline!
  if (viewMode === 'thermal') {
    ctx.save();
    ctx.clip();
    const bloom = (bx, by, r, hot = true) => {
      const grad = ctx.createRadialGradient(cx + bx * s, by * s, 2, cx + bx * s, by * s, r * s);
      if (hot) {
        grad.addColorStop(0, 'rgba(255, 250, 210, 0.78)');
        grad.addColorStop(0.35, 'rgba(251, 146, 60, 0.5)');
        grad.addColorStop(1, 'rgba(192, 38, 211, 0)');
      } else {
        grad.addColorStop(0, 'rgba(46, 230, 255, 0.6)');
        grad.addColorStop(1, 'rgba(30, 58, 138, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    };
    bloom(0, 140, 55, true);
    if (profile.hasSandevistan) bloom(0, 150, 75, true);
    if (profile.hasPlasmaVent) { bloom(-58, 190, 40, true); bloom(58, 190, 40, true); }
    if (profile.hasThrusterLegs) { bloom(-24, 340, 42, true); bloom(24, 340, 42, true); }
    if (profile.hasReactiveShield) bloom(0, 138, 46, false);
    if (profile.hasOpticalCloak) bloom(0, 160, 62, false);
    if (profile.hasInternalCoolant) bloom(0, 145, 72, false);
    ctx.restore();
  }

  // Crisp outer contour stroke
  traceHumanOutline(ctx, cx, s, profile.muscleTier);
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 4. See-Through Internal Body Part Zones
  drawSeeThroughAnatomy(ctx, cx, s, profile.muscleTier, {
    activeSlot: previewSlot || highlightSlot,
    viewMode,
    installed: effectiveCybs,
    timeSec,
  });

  // 5. Wireframe Installed Chrome Schematics
  drawInstalledChromeSchematics(ctx, cx, s, profile.muscleTier, profile, timeSec);
  ctx.restore();

  // 6. Clean Minimalist EKG Baseline Hairline at Bottom
  const stripY = H - 22;
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, stripY, W, 22);
  ctx.fillStyle = '#1b2636';
  ctx.fillRect(0, stripY, W, 1);

  const speed = profile.hasSandevistan ? 3.2 : profile.hasBiomonitor ? 2.1 : 1.35;
  const bpm = profile.hasSandevistan ? 164 : profile.hasBiomonitor ? 118 : 74;
  const waveCol = profile.hasBiomonitor ? '#ff3b5c' : profile.hasSandevistan ? '#2ee6ff' : '#4ade80';
  const waveW = W - 76;
  const baseLine = stripY + 12;

  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let i = 0; i < waveW; i += 2) {
    const phase = ((i / 52) - timeSec * speed) % 1;
    const p = phase < 0 ? phase + 1 : phase;
    let dy = 0;
    if (p > 0.1 && p < 0.18) dy = -2;
    else if (p >= 0.22 && p < 0.26) dy = 2.5;
    else if (p >= 0.26 && p < 0.31) dy = -7.5;
    else if (p >= 0.31 && p < 0.36) dy = 4;
    else if (p >= 0.42 && p < 0.52) dy = -2;
    const x = 8 + i;
    const y = baseLine + dy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.font = '700 11px monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = waveCol;
  ctx.fillText(`${bpm} BPM`, W - 8, stripY + 15);
}
