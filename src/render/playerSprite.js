// High-Detail 32x32 Dynamic Pixel-Art In-World Player Character Sprite Renderer
// Renders a crisp, shaded cyberpunk edgerunner (high-collar tech jacket, optic visor, hair,
// shoulder armor, belt, boots, idle breathing) with live visual chrome & gear overlays!

const spriteCache = new Map();

const P = {
  OUT: '#05070d',
  HAIR_0: '#0f172a',
  HAIR_1: '#1e293b',
  HAIR_2: '#334155',
  HAIR_3: '#64748b',

  SKIN_0: '#8a5a44',
  SKIN_1: '#b87d62',
  SKIN_2: '#dda286',

  COAT_0: '#101826',
  COAT_1: '#1b283d',
  COAT_2: '#2b3e5c',
  COAT_3: '#445e85',

  PANT_0: '#0d131d',
  PANT_1: '#182233',
  PANT_2: '#28364f',

  STEEL_0: '#1e293b',
  STEEL_1: '#475569',
  STEEL_2: '#94a3b8',
  STEEL_3: '#cbd5e1',
  WHITE: '#f8fafc',

  CYAN_0: '#0e7490',
  CYAN_1: '#22d3ee',
  CYAN_2: '#a5f3fc',

  PINK_0: '#be185d',
  PINK_1: '#f472b6',
  PINK_2: '#fbcfe8',

  RED_0: '#9f1239',
  RED_1: '#f43f5e',
  RED_2: '#fda4af',

  ORANGE_0: '#c2410c',
  ORANGE_1: '#fb923c',
  GOLD_1: '#fbbf24',
  GOLD_2: '#fde68a',

  GREEN_0: '#047857',
  GREEN_1: '#34d399',
  VIOLET_1: '#c084fc',
};

class CharBuf {
  constructor(w = 32, h = 32) {
    this.w = w;
    this.h = h;
    this.grid = new Array(w * h).fill(null);
  }
  set(x, y, col) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    this.grid[iy * this.w + ix] = col;
  }
  rect(x, y, w, h, col) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, col);
    }
  }
  line(x0, y0, x1, y1, col, t = 1) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    const off = Math.floor(t / 2);
    while (true) {
      this.rect(ix0 - off, iy0 - off, t, t, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
  }
  applyOutline(col = P.OUT) {
    const out = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.grid[y * this.w + x] !== null) continue;
        const n =
          (y > 0 && this.grid[(y - 1) * this.w + x] !== null) ||
          (y < this.h - 1 && this.grid[(y + 1) * this.w + x] !== null) ||
          (x > 0 && this.grid[y * this.w + (x - 1)] !== null) ||
          (x < this.w - 1 && this.grid[y * this.w + (x + 1)] !== null);
        if (n) out.push(y * this.w + x);
      }
    }
    for (const idx of out) this.grid[idx] = col;
  }
  toCanvas() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext('2d');
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const col = this.grid[y * this.w + x];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  }
}

function buildPlayerCanvas(flags, frame = 0) {
  const b = new CharBuf(32, 32);
  // frame: 0 = idle, 1 = idle breath, 2 = walk stride A (left boot forward), 3 = walk stride B (right boot forward)
  const isWalkA = frame === 2;
  const isWalkB = frame === 3;
  const isWalking = isWalkA || isWalkB;
  const by = frame === 1 ? 1 : isWalking ? -1 : 0; // energetic 1px lift while striding
  const lLegDy = isWalkA ? -2 : isWalkB ? 1 : 0;
  const rLegDy = isWalkB ? -2 : isWalkA ? 1 : 0;
  const lLegDx = isWalkA ? -1 : isWalkB ? 1 : 0;
  const rLegDx = isWalkB ? 1 : isWalkA ? -1 : 0;
  const lArmDy = isWalkA ? 1 : isWalkB ? -1 : 0;
  const rArmDy = isWalkB ? 1 : isWalkA ? -1 : 0;

  // === 1. BACK-MOUNTED CHROME (Behind character) ===
  if (flags.spider) {
    // 4-Arm Arasaka Spider-Rig servo-limbs extending cleanly behind shoulders
    b.line(11, 13 + by, 5, 7 + by, P.STEEL_1, 2);
    b.line(5, 7 + by, 2, 11 + by, P.ORANGE_1, 2);
    b.set(2, 12 + by, P.WHITE);

    b.line(20, 13 + by, 26, 7 + by, P.STEEL_1, 2);
    b.line(26, 7 + by, 29, 11 + by, P.ORANGE_1, 2);
    b.set(29, 12 + by, P.WHITE);

    b.line(11, 17 + by, 4, 21 + by, P.STEEL_1, 2);
    b.line(4, 21 + by, 2, 24 + by, P.ORANGE_1, 1);

    b.line(20, 17 + by, 27, 21 + by, P.STEEL_1, 2);
    b.line(27, 21 + by, 29, 24 + by, P.ORANGE_1, 1);
  }

  if (flags.drone) {
    // Twin shoulder micro-drone bay pods peeking above shoulders
    b.rect(7, 9 + by, 3, 4, P.STEEL_1);
    b.set(8, 10 + by, P.CYAN_1);
    b.rect(22, 9 + by, 3, 4, P.STEEL_1);
    b.set(23, 10 + by, P.CYAN_1);
  }

  if (flags.sandevistan) {
    // Glowing cyan Sandevistan dorsal collar fins
    b.rect(12, 9 + by, 8, 2, P.CYAN_0);
    b.rect(13, 9 + by, 6, 1, P.CYAN_1);
    b.rect(15, 8 + by, 2, 2, P.WHITE);
  }

  // Equipped Katana / Blade slung diagonally behind shoulder (when melee weapon equipped & not Mantis)
  if (flags.hasBlade && !flags.mantis) {
    b.line(21, 11 + by, 26, 4 + by, P.STEEL_3, 2);
    b.line(22, 10 + by, 27, 3 + by, P.CYAN_1, 1);
    b.set(27, 3 + by, P.WHITE);
  }

  // === 2. LEGS & CYBER-BOOTS (Animated Left/Right Stride!) ===
  if (flags.thruster) {
    // Heavy Jump-Jet armored legs with orange thruster pods & exhaust glow
    b.rect(11 + lLegDx, 22 + lLegDy, 4, 5, P.STEEL_0);
    b.rect(12 + lLegDx, 22 + lLegDy, 2, 5, P.STEEL_2);
    b.rect(17 + rLegDx, 22 + rLegDy, 4, 5, P.STEEL_0);
    b.rect(18 + rLegDx, 22 + rLegDy, 2, 5, P.STEEL_2);
    // Side rocket pods
    b.rect(9 + lLegDx, 24 + lLegDy, 2, 4, P.ORANGE_1);
    b.rect(21 + rLegDx, 24 + rLegDy, 2, 4, P.ORANGE_1);
    b.set(9 + lLegDx, 28 + lLegDy, (frame & 1) ? P.GOLD_2 : P.ORANGE_0);
    b.set(22 + rLegDx, 28 + rLegDy, (frame & 1) ? P.GOLD_2 : P.ORANGE_0);
    // Heavy mag-boots
    b.rect(10 + lLegDx, 27 + lLegDy, 5, 3, P.STEEL_1);
    b.rect(11 + lLegDx, 29 + lLegDy, 4, 1, P.ORANGE_1);
    b.rect(17 + rLegDx, 27 + rLegDy, 5, 3, P.STEEL_1);
    b.rect(17 + rLegDx, 29 + rLegDy, 4, 1, P.ORANGE_1);
  } else {
    // Shaded tactical runner pants + knee guards + cyber-boots
    b.rect(11 + lLegDx, 22 + lLegDy, 4, 5, P.PANT_1);
    b.rect(12 + lLegDx, 22 + lLegDy, 2, 4, P.PANT_2);
    b.rect(11 + lLegDx, 24 + lLegDy, 4, 2, P.STEEL_1); // knee pad L
    b.rect(17 + rLegDx, 22 + rLegDy, 4, 5, P.PANT_1);
    b.rect(18 + rLegDx, 22 + rLegDy, 2, 4, P.PANT_2);
    b.rect(17 + rLegDx, 24 + rLegDy, 4, 2, P.STEEL_1); // knee pad R
    // Cyber-boots with subtle cyan sole rim
    b.rect(10 + lLegDx, 27 + lLegDy, 5, 3, P.STEEL_0);
    b.rect(11 + lLegDx, 27 + lLegDy, 3, 2, P.STEEL_1);
    b.rect(10 + lLegDx, 29 + lLegDy, 5, 1, P.CYAN_0);
    b.rect(17 + rLegDx, 27 + rLegDy, 5, 3, P.STEEL_0);
    b.rect(18 + rLegDx, 27 + rLegDy, 3, 2, P.STEEL_1);
    b.rect(17 + rLegDx, 29 + rLegDy, 5, 1, P.CYAN_0);
  }

  // === 3. HIGH-COLLAR CYBERPUNK EDGERUNNER JACKET & TORSO ===
  // Coat lower tail flaps (slight sway while moving!)
  const coatSway = isWalkA ? -1 : isWalkB ? 1 : 0;
  b.rect(10 + coatSway, 19 + by, 12, 4, P.COAT_0);
  b.rect(11 + coatSway, 19 + by, 4, 4, P.COAT_1);
  b.rect(17 + coatSway, 19 + by, 4, 4, P.COAT_1);
  b.rect(15, 20 + by, 2, 2, P.PANT_0); // coat split

  // Main jacket chest & shoulders
  b.rect(10, 12 + by, 12, 8, P.COAT_1);
  b.rect(11, 13 + by, 10, 6, P.COAT_2);
  // Armored shoulder pauldrons
  b.rect(8, 12 + by, 4, 4, P.COAT_2);
  b.rect(9, 12 + by, 3, 2, P.COAT_3);
  b.rect(20, 12 + by, 4, 4, P.COAT_2);
  b.rect(20, 12 + by, 3, 2, P.COAT_3);

  // Iconic High Popped LED Tech-Collar!
  const collarCol = flags.headless
    ? P.RED_1
    : flags.overheated
    ? (frame & 1 ? P.RED_1 : P.ORANGE_1)
    : flags.sandevistan
    ? P.CYAN_2
    : flags.cloak
    ? P.VIOLET_1
    : P.CYAN_1;
  b.rect(10, 10 + by, 12, 3, P.COAT_0);
  b.rect(11, 10 + by, 10, 2, P.COAT_2);
  b.rect(11, 11 + by, 10, 1, collarCol);

  // Chest tactical rig / torso chrome centerpiece
  b.rect(13, 13 + by, 6, 5, P.STEEL_0);
  if (flags.shield) {
    // Glowing blue arc-shield reactor on chest
    b.rect(14, 14 + by, 4, 3, P.CYAN_0);
    b.rect(15, 15 + by, 2, 1, P.WHITE);
  } else if (flags.biomonitor) {
    // Pulsing crimson adrenal biomonitor core
    b.rect(14, 14 + by, 4, 3, P.RED_1);
    b.rect(15, 15 + by, 2, 1, frame ? P.WHITE : P.RED_2);
  } else {
    // Layered dark tactical vest plates + straps
    b.rect(14, 14 + by, 4, 1, P.STEEL_2);
    b.rect(14, 16 + by, 4, 1, P.STEEL_1);
  }

  // Utility belt & glowing buckle
  b.rect(10, 19 + by, 12, 2, P.STEEL_0);
  b.rect(14, 19 + by, 4, 2, P.STEEL_2);
  b.rect(15, 19 + by, 2, 1, P.CYAN_1);

  // === 4. ARMS & ARM CYBERNETICS (Opposite-Phase Stride Swing) ===
  // Left & right jacket sleeves
  b.rect(7, 14 + by + lArmDy, 3, 6, P.COAT_1);
  b.rect(8, 14 + by + lArmDy, 2, 5, P.COAT_2);
  b.rect(22, 14 + by + rArmDy, 3, 6, P.COAT_1);
  b.rect(22, 14 + by + rArmDy, 2, 5, P.COAT_2);

  if (flags.mantis) {
    // Glowing twin split-forearm Mantis Monoblades!
    b.rect(6, 17 + by + lArmDy, 3, 4, P.STEEL_2);
    b.rect(23, 17 + by + rArmDy, 3, 4, P.STEEL_2);
    b.line(6, 18 + by + lArmDy, 2, 13 + by + lArmDy, P.PINK_1, 2);
    b.line(6, 18 + by + lArmDy, 2, 12 + by + lArmDy, P.WHITE, 1);
    b.line(25, 18 + by + rArmDy, 29, 13 + by + rArmDy, P.PINK_1, 2);
    b.line(25, 18 + by + rArmDy, 29, 12 + by + rArmDy, P.WHITE, 1);
  } else if (flags.plasma) {
    // Vented molten orange Plasma Gauntlets
    b.rect(6, 17 + by + lArmDy, 4, 4, P.STEEL_1);
    b.rect(7, 18 + by + lArmDy, 2, 2, P.ORANGE_1);
    b.set(7, 18 + by + lArmDy, P.GOLD_2);
    b.rect(22, 17 + by + rArmDy, 4, 4, P.STEEL_1);
    b.rect(23, 18 + by + rArmDy, 2, 2, P.ORANGE_1);
    b.set(24, 18 + by + rArmDy, P.GOLD_2);
  } else if (flags.grapple) {
    // Heavy gold-trimmed Mag-Grapple gauntlet on right hand
    b.rect(7, 19 + by + lArmDy, 3, 2, P.STEEL_2);
    b.rect(22, 17 + by + rArmDy, 4, 4, P.STEEL_2);
    b.rect(24, 18 + by + rArmDy, 3, 2, P.GOLD_1);
    b.set(26, 17 + by + rArmDy, P.WHITE);
  } else {
    // Gloved runner hands (+ sleek sidearm silhouette in right hand if ranged equipped)
    b.rect(7, 19 + by + lArmDy, 3, 2, P.STEEL_1);
    b.rect(22, 19 + by + rArmDy, 3, 2, P.STEEL_1);
    if (flags.hasRanged) {
      b.rect(24, 18 + by + rArmDy, 4, 2, P.STEEL_2);
      b.set(27, 18 + by + rArmDy, P.GOLD_1);
    }
  }

  // === 5. HEAD, HAIR & OPTICS (OR GORY HEADLESS NECK STUMP IF CRANIUM DETONATED!) ===
  if (flags.headless) {
    // Blown-off head: ragged crimson blood-soaked collar & exposed cervical spine stump + sparks
    b.rect(12, 9 + by, 8, 3, P.RED_0);
    b.rect(13, 8 + by, 6, 3, P.RED_1);
    b.rect(15, 7 + by, 2, 3, P.WHITE); // exposed cervical bone / neural spine stub
    b.set(14, 9 + by, P.RED_2);
    b.set(17, 9 + by, P.RED_2);
    // Arterial splatter staining the shoulders & chest
    b.set(10, 12 + by, P.RED_0);
    b.set(11, 13 + by, P.RED_1);
    b.set(20, 12 + by, P.RED_0);
    b.set(19, 14 + by, P.RED_1);
    // Sizzling neural sparks above stump
    b.set(frame & 1 ? 12 : 19, 5 + by, P.GOLD_2);
    b.set(frame & 1 ? 18 : 13, 6 + by, P.ORANGE_1);
  } else {
    // Cranium & sculpted jaw
    b.rect(12, 4 + by, 8, 7, P.SKIN_1);
    b.rect(13, 5 + by, 6, 5, P.SKIN_2);
    b.rect(13, 10 + by, 6, 1, P.SKIN_0); // chin shade

    // Styled Cyberpunk Undercut Hair
    b.rect(11, 2 + by, 10, 4, P.HAIR_1);
    b.rect(12, 2 + by, 8, 2, P.HAIR_2);
    b.rect(14, 2 + by, 4, 1, P.HAIR_3);
    b.rect(11, 5 + by, 2, 3, P.HAIR_0); // left sideburn
    b.rect(19, 5 + by, 2, 3, P.HAIR_0); // right sideburn
    b.set(12, 4 + by, P.HAIR_1);
    b.set(18, 4 + by, P.HAIR_1);

    // Cyber-Visor / Smart-Link Optics
    if (flags.overheated) {
      // Overheating warning flicker across optics
      b.rect(12, 6 + by, 8, 2, P.STEEL_0);
      b.rect(13, 6 + by, 6, 2, P.RED_0);
      b.rect(13, 6 + by, 6, 1, frame & 1 ? P.ORANGE_1 : P.RED_1);
      b.set(15, 6 + by, P.GOLD_2);
    } else if (flags.smartOptics) {
      b.rect(12, 6 + by, 8, 3, P.STEEL_0);
      b.rect(13, 7 + by, 2, 1, P.RED_1);
      b.rect(17, 7 + by, 2, 1, P.RED_1);
      b.set(13, 7 + by, P.WHITE);
      b.set(17, 7 + by, P.WHITE);
    } else {
      // Sleek glowing cyan Kiroshi street visor
      b.rect(12, 6 + by, 8, 2, P.STEEL_0);
      b.rect(13, 6 + by, 6, 2, P.CYAN_0);
      b.rect(13, 6 + by, 6, 1, P.CYAN_1);
      b.rect(14, 6 + by, 2, 1, P.WHITE);
    }

    // Head Chrome Overlays
    if (flags.cyberdeck) {
      // Emerald temple neural jacks
      b.rect(10, 6 + by, 2, 3, P.GREEN_1);
      b.rect(20, 6 + by, 2, 3, P.GREEN_1);
    }
    if (flags.chrono) {
      // Subtle violet quantum crown node
      b.rect(13, 1 + by, 6, 1, P.VIOLET_1);
      b.set(15, 1 + by, P.CYAN_2);
    }
  }

  b.applyOutline(P.OUT);
  return b.toCanvas();
}

export function getPlayerSprite32(game, timeSec = 0) {
  if (typeof document === 'undefined') return null;
  const p = game.player;
  const flags = {
    spider: game.hasCyber('spider_rig'),
    drone: game.hasCyber('drone_bay'),
    sandevistan: game.hasCyber('sandevistan') || (p.statuses?.sandevistan || 0) > 0,
    mantis: game.hasCyber('mantis_blades'),
    plasma: game.hasCyber('plasma_vent'),
    grapple: game.hasCyber('grapple_winch'),
    thruster: game.hasCyber('thruster_legs'),
    shield: game.hasCyber('reactive_shield'),
    biomonitor: game.hasCyber('biomonitor'),
    cloak: game.hasCyber('optical_cloak'),
    smartOptics: game.hasCyber('smart_optics'),
    cyberdeck: game.hasCyber('cyberdeck'),
    chrono: game.hasCyber('chrono_tether'),
    hasBlade: !!p.equipment?.mainHand,
    hasRanged: !!p.equipment?.ranged,
    overheated: !!(game.isPlayerOverheated && game.isPlayerOverheated()),
    headless: !!p.headBlown,
  };
  const frame = p.isMoving
    ? (Math.sin(p.walkCycle || 0) >= 0 ? 2 : 3)
    : (Math.floor(timeSec * 2.2) & 1);
  const key = Object.values(flags).map((v) => (v ? '1' : '0')).join('') + '_' + frame;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const c = buildPlayerCanvas(flags, frame);
  if (spriteCache.size > 96) spriteCache.clear();
  spriteCache.set(key, c);
  return c;
}
