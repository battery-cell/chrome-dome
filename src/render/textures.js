// Procedural 16x16 Pixel-Art Tile Texture Atlas (Biome-specific floors, 2.5D wall caps, wall facades, doors & liquids)
// Baked once to offscreen canvases and drawn with imageSmoothingEnabled = false for crisp pixel-art fidelity!

const textureCache = new Map();

function makeCanvas(w = 16, h = 16) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash2D(x, y, seed = 0) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const BIOME_PALETTES = {
  hub: {
    floorBase: '#151d1c',
    floorTile: '#1b2624',
    floorSeam: '#0d1312',
    floorHi: '#273835',
    wallTop: '#2c4640',
    wallTopHi: '#3d6159',
    wallTopLo: '#1e322e',
    wallFace: '#1c2b29',
    wallFaceLo: '#111c1a',
    wallAccent: '#22d3ee',
    led: '#34d399',
  },
  slums: {
    floorBase: '#14121d',
    floorTile: '#1b1826',
    floorSeam: '#0c0a12',
    floorHi: '#29243a',
    wallTop: '#453559',
    wallTopHi: '#5a4673',
    wallTopLo: '#312540',
    wallFace: '#271e36',
    wallFaceLo: '#171121',
    wallAccent: '#f472b6',
    led: '#fb7185',
  },
  sewers: {
    floorBase: '#101813',
    floorTile: '#16211a',
    floorSeam: '#0a100c',
    floorHi: '#233429',
    wallTop: '#33513a',
    wallTopHi: '#446b4d',
    wallTopLo: '#243a29',
    wallFace: '#1f3023',
    wallFaceLo: '#121d15',
    wallAccent: '#a3e635',
    led: '#34d399',
  },
  foundry: {
    floorBase: '#181410',
    floorTile: '#211b16',
    floorSeam: '#0e0b09',
    floorHi: '#322921',
    wallTop: '#5c422c',
    wallTopHi: '#75563b',
    wallTopLo: '#422f1f',
    wallFace: '#36261a',
    wallFaceLo: '#20160f',
    wallAccent: '#fb923c',
    led: '#fbbf24',
  },
  spire: {
    floorBase: '#0f1626',
    floorTile: '#152036',
    floorSeam: '#090e1a',
    floorHi: '#223354',
    wallTop: '#334d7d',
    wallTopHi: '#4768a3',
    wallTopLo: '#223557',
    wallFace: '#1d2d4d',
    wallFaceLo: '#111b30',
    wallAccent: '#22d3ee',
    led: '#fbbf24',
  },
};

function getPal(biomeId) {
  return BIOME_PALETTES[biomeId] || BIOME_PALETTES.slums;
}

// === FLOOR TEXTURE VARIANTS (4 per biome for natural architectural variety) ===
export function getFloorTexture(biomeId, variant = 0) {
  const key = `floor_${biomeId}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  ctx.fillStyle = p.floorBase;
  ctx.fillRect(0, 0, 16, 16);

  if (biomeId === 'spire') {
    // Sleek megacorp alloy marble tiles with subtle inlaid circuit bevels
    ctx.fillStyle = p.floorTile;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = p.floorSeam;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillStyle = p.floorHi;
    ctx.fillRect(1, 1, 14, 1);
    ctx.fillRect(1, 1, 1, 14);
    if (variant === 1) {
      // Faint recessed circuit trace
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.fillRect(3, 8, 10, 1);
      ctx.fillRect(8, 3, 1, 10);
    } else if (variant === 2) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
      ctx.fillRect(12, 12, 2, 2);
      ctx.fillRect(2, 2, 2, 2);
    }
  } else if (biomeId === 'foundry') {
    // Diamond-tread industrial steel deck plating
    ctx.fillStyle = p.floorTile;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = p.floorSeam;
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(15, 0, 1, 16);
    // Corner bolts
    ctx.fillStyle = p.floorHi;
    ctx.fillRect(2, 2, 1, 1);
    ctx.fillRect(13, 2, 1, 1);
    ctx.fillRect(2, 13, 1, 1);
    ctx.fillRect(13, 13, 1, 1);
    // Tread bumps
    if (variant % 2 === 0) {
      ctx.fillStyle = p.floorHi;
      ctx.fillRect(5, 5, 2, 1);
      ctx.fillRect(9, 10, 2, 1);
    } else {
      ctx.fillStyle = p.floorSeam;
      ctx.fillRect(4, 7, 8, 1);
      ctx.fillRect(4, 9, 8, 1);
    }
  } else if (biomeId === 'sewers') {
    // Damp sewer iron grates & stone channels
    ctx.fillStyle = p.floorTile;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = p.floorSeam;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 8, 16, 1);
    if (variant === 1) {
      // Drainage vent grate
      ctx.fillStyle = p.floorSeam;
      for (let gx = 3; gx <= 12; gx += 3) ctx.fillRect(gx, 3, 1, 10);
      ctx.fillStyle = p.floorHi;
      ctx.fillRect(2, 2, 12, 1);
    } else if (variant === 2) {
      // Tiny damp reflection pixel
      ctx.fillStyle = 'rgba(163, 230, 53, 0.16)';
      ctx.fillRect(5, 5, 2, 1);
      ctx.fillRect(10, 11, 2, 1);
    }
  } else if (biomeId === 'hub') {
    // Rust Market braced deck plates
    ctx.fillStyle = p.floorTile;
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = p.floorSeam;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillStyle = p.floorHi;
    ctx.fillRect(2, 2, 1, 1);
    ctx.fillRect(13, 13, 1, 1);
    if (variant === 1) {
      ctx.fillStyle = p.floorSeam;
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = p.floorTile;
      ctx.fillRect(5, 5, 6, 6);
    }
  } else {
    // Neon Slums: Wet concrete street pavers with micro-cracks & rain sheen
    ctx.fillStyle = p.floorTile;
    ctx.fillRect(1, 1, 6, 6);
    ctx.fillRect(9, 1, 6, 6);
    ctx.fillRect(1, 9, 6, 6);
    ctx.fillRect(9, 9, 6, 6);
    ctx.fillStyle = p.floorHi;
    ctx.fillRect(1, 1, 5, 1);
    ctx.fillRect(9, 9, 5, 1);
    if (variant === 1) {
      // Subtle crack
      ctx.fillStyle = p.floorSeam;
      ctx.fillRect(4, 3, 1, 2);
      ctx.fillRect(5, 5, 2, 1);
    } else if (variant === 2) {
      // Faint neon puddle glint
      ctx.fillStyle = 'rgba(244, 114, 182, 0.15)';
      ctx.fillRect(10, 4, 3, 1);
    }
  }

  // Subtle surface pixel grain so nothing looks flat plastic
  for (let py = 1; py < 15; py += 2) {
    for (let px = 1; px < 15; px += 3) {
      const h = hash2D(px, py, variant * 17 + biomeId.length);
      if (h > 0.86) {
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.fillRect(px, py, 1, 1);
      } else if (h < 0.12) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }

  textureCache.set(key, c);
  return c;
}

// === 2.5D WALL TOP-CAP TEXTURE ===
export function getWallTopTexture(biomeId, isNeon = false, variant = 0) {
  const key = `wtop_${biomeId}_${isNeon ? 'n' : 's'}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  ctx.fillStyle = isNeon ? '#1e2c44' : p.wallTop;
  ctx.fillRect(0, 0, 16, 16);

  // Armored bulkhead panel lines & rivets
  ctx.fillStyle = isNeon ? '#141e30' : p.wallTopLo;
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillRect(15, 0, 1, 16);
  ctx.fillRect(2, 7, 12, 1);

  ctx.fillStyle = isNeon ? '#2d4366' : p.wallTopHi;
  ctx.fillRect(1, 1, 14, 1);
  ctx.fillRect(1, 1, 1, 14);
  // Panel rivets
  ctx.fillRect(2, 2, 1, 1);
  ctx.fillRect(13, 2, 1, 1);
  ctx.fillRect(2, 13, 1, 1);
  ctx.fillRect(13, 13, 1, 1);

  if (isNeon) {
    // Glowing recessed neon conduit circuit on top cap
    ctx.fillStyle = p.wallAccent;
    ctx.fillRect(4, 4, 8, 1);
    ctx.fillRect(4, 11, 8, 1);
    ctx.fillRect(4, 4, 1, 8);
    ctx.fillRect(11, 4, 1, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, 4, 2, 1);
    ctx.fillRect(7, 11, 2, 1);
  } else if (variant === 1) {
    // Vent louvers on wall top
    ctx.fillStyle = p.wallTopLo;
    ctx.fillRect(4, 4, 8, 1);
    ctx.fillRect(4, 6, 8, 1);
    ctx.fillRect(4, 10, 8, 1);
  } else if (variant === 2) {
    // Diagonal seam weld
    ctx.fillStyle = p.wallTopHi;
    ctx.fillRect(4, 9, 8, 1);
    ctx.fillStyle = p.wallTopLo;
    ctx.fillRect(7, 2, 2, 12);
  }

  textureCache.set(key, c);
  return c;
}

// === 2.5D SOUTH-FACING VERTICAL WALL FACADE (16x8 crisp architectural front wall) ===
export function getWallFaceTexture(biomeId, isNeon = false, variant = 0) {
  const key = `wface_${biomeId}_${isNeon ? 'n' : 's'}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 8);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  // Dark vertical facade body
  ctx.fillStyle = isNeon ? '#121b2d' : p.wallFace;
  ctx.fillRect(0, 0, 16, 8);

  // Crisp top roof overhang edge
  ctx.fillStyle = isNeon ? p.wallAccent : p.wallTopHi;
  ctx.fillRect(0, 0, 16, 1);

  // Vertical architectural ribbing / concrete columns
  ctx.fillStyle = isNeon ? '#0a101c' : p.wallFaceLo;
  ctx.fillRect(0, 1, 1, 7);
  ctx.fillRect(5, 1, 1, 6);
  ctx.fillRect(11, 1, 1, 6);
  // Base dark trim
  ctx.fillRect(0, 7, 16, 1);

  // Subtle horizontal pipe or blinking indicator LED on variant tiles
  if (isNeon) {
    ctx.fillStyle = p.wallAccent;
    ctx.fillRect(2, 3, 12, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, 3, 2, 1);
  } else if (variant === 1) {
    // Recessed conduit pipe
    ctx.fillStyle = p.wallTop;
    ctx.fillRect(1, 3, 14, 1);
    ctx.fillStyle = p.led;
    ctx.fillRect(8, 2, 1, 1);
  } else if (variant === 2) {
    // Small vent grille on wall face
    ctx.fillStyle = '#070a11';
    ctx.fillRect(6, 2, 5, 3);
    ctx.fillStyle = p.wallTop;
    ctx.fillRect(7, 3, 3, 1);
  }

  textureCache.set(key, c);
  return c;
}

// === BLAST DOOR TEXTURE ===
export function getDoorTexture(open = false) {
  const key = open ? 'door_open' : 'door_closed';
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');

  if (!open) {
    // Heavy hydraulic bulkhead with yellow/black hazard frame
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 1, 16, 14);
    ctx.fillStyle = '#334155';
    ctx.fillRect(1, 2, 14, 12);
    ctx.fillStyle = '#475569';
    ctx.fillRect(2, 3, 5, 10);
    ctx.fillRect(9, 3, 5, 10);
    // Center seam
    ctx.fillStyle = '#090d14';
    ctx.fillRect(7, 2, 2, 12);
    // Glowing amber lock panel
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(6, 6, 4, 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(7, 7, 2, 2);
    // Top/bottom hazard stripes
    for (let x = 2; x < 14; x += 4) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(x, 2, 2, 1);
      ctx.fillRect(x, 13, 2, 1);
    }
  } else {
    // Retracted door jambs
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 1, 3, 14);
    ctx.fillRect(13, 1, 3, 14);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 2, 2, 12);
    ctx.fillRect(14, 2, 2, 12);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(2, 6, 1, 4);
    ctx.fillRect(13, 6, 1, 4);
  }

  textureCache.set(key, c);
  return c;
}

// === ANIMATED LIQUID & FIRE TEXTURES (2 frames each) ===
export function getLiquidTexture(kind, frame = 0) {
  const key = `liq_${kind}_${frame}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');

  if (kind === 'water') {
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = '#38bdf8';
    const shift = frame * 3;
    ctx.fillRect((2 + shift) % 12, 3, 5, 1);
    ctx.fillRect((7 + shift) % 11, 8, 6, 1);
    ctx.fillRect((3 + shift) % 12, 12, 4, 1);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect((4 + shift) % 13, 3, 2, 1);
    ctx.fillRect((9 + shift) % 13, 8, 2, 1);
  } else if (kind === 'acid') {
    ctx.fillStyle = '#365314';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#65a30d';
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = '#a3e635';
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#ecfccb';
    if (frame === 0) {
      ctx.fillRect(4, 4, 2, 2);
      ctx.fillRect(10, 9, 3, 2);
      ctx.fillRect(6, 12, 2, 1);
    } else {
      ctx.fillRect(5, 3, 2, 2);
      ctx.fillRect(9, 10, 2, 2);
      ctx.fillRect(11, 5, 2, 2);
    }
  } else if (kind === 'fire') {
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(1, 4, 14, 11);
    ctx.fillStyle = '#f97316';
    const ox = frame === 0 ? 0 : 1;
    ctx.fillRect(3 + ox, 2, 4, 11);
    ctx.fillRect(9 - ox, 3, 4, 10);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(4 + ox, 5, 3, 7);
    ctx.fillRect(9 - ox, 6, 3, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(5 + ox, 9, 2, 3);
    ctx.fillRect(10 - ox, 9, 1, 3);
  }

  textureCache.set(key, c);
  return c;
}

export function getTileVariant(x, y) {
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & 3;
}

// === ARCHITECTURAL BUILDING INTERIOR FLOOR TEXTURE (distinct polished lobby / suite tiling) ===
export function getBuildingFloorTexture(biomeId, variant = 0) {
  const key = `bfloor_${biomeId}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  // Polished darker interior terrazzo/slate with subtle accent trim so indoors clearly contrasts outdoors!
  const base = biomeId === 'spire' ? '#162138' : biomeId === 'foundry' ? '#201b16' : biomeId === 'sewers' ? '#142019' : biomeId === 'hub' ? '#1a2524' : '#1b1729';
  const tile = biomeId === 'spire' ? '#1d2d4a' : biomeId === 'foundry' ? '#29221c' : biomeId === 'sewers' ? '#1b2b22' : biomeId === 'hub' ? '#21302e' : '#231e36';
  const seam = '#0a0d14';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = tile;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillRect(0, 0, 1, 16);

  // Subtle diagonal terrazzo sheen
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fillRect(2, 2, 12, 1);
  ctx.fillRect(2, 2, 1, 12);
  if (variant === 1) {
    ctx.fillStyle = p.wallAccent;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(13, 13, 2, 2);
    ctx.globalAlpha = 1;
  } else if (variant === 2) {
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(5, 5, 6, 6);
  }

  textureCache.set(key, c);
  return c;
}

// === ARCHITECTURAL BUILDING EXTERIOR ROOF/WALL CAP ===
export function getBuildingWallTopTexture(biomeId, variant = 0) {
  const key = `bwtop_${biomeId}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 16);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  // Heavy dark architectural steel/concrete roof parapet with structural beams
  ctx.fillStyle = '#182030';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = p.wallTopLo;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = p.wallTop;
  ctx.fillRect(2, 2, 12, 12);

  // Structural steel cross-ribbing & corner bolts
  ctx.fillStyle = '#0c111b';
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillRect(15, 0, 1, 16);
  ctx.fillRect(2, 8, 12, 1);
  ctx.fillStyle = p.wallTopHi;
  ctx.fillRect(1, 1, 14, 1);
  ctx.fillRect(2, 2, 1, 1);
  ctx.fillRect(13, 2, 1, 1);

  if (variant === 1) {
    // Rooftop HVAC vent louver
    ctx.fillStyle = '#090d14';
    ctx.fillRect(4, 4, 8, 3);
    ctx.fillStyle = p.wallTopHi;
    ctx.fillRect(5, 5, 6, 1);
  } else if (variant === 2) {
    // Subtle neon architectural trim strip
    ctx.fillStyle = p.wallAccent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(3, 12, 10, 1);
    ctx.globalAlpha = 1;
  }

  textureCache.set(key, c);
  return c;
}

// === ARCHITECTURAL BUILDING SOUTH-FACING FACADE (multi-story cladding + lit slit windows!) ===
export function getBuildingWallFaceTexture(biomeId, variant = 0) {
  const key = `bwface_${biomeId}_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = makeCanvas(16, 8);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const p = getPal(biomeId);

  ctx.fillStyle = '#101724';
  ctx.fillRect(0, 0, 16, 8);
  // Crisp roof cornice overhang highlight
  ctx.fillStyle = p.wallTopHi;
  ctx.fillRect(0, 0, 16, 1);
  // Architectural vertical facade pilasters
  ctx.fillStyle = p.wallFace;
  ctx.fillRect(1, 1, 14, 6);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 1, 1, 7);
  ctx.fillRect(7, 1, 2, 6);
  ctx.fillRect(15, 1, 1, 7);
  ctx.fillRect(0, 7, 16, 1);

  // Recessed glowing facade window slits!
  ctx.fillStyle = variant === 2 ? p.led : p.wallAccent;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(2, 3, 4, 2);
  ctx.fillRect(10, 3, 4, 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(3, 3, 2, 1);
  ctx.fillRect(11, 3, 2, 1);

  textureCache.set(key, c);
  return c;
}
