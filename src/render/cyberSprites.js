// High-Detail 32x32 Procedural Pixel-Art Hardware Sprites for All 14 Cybernetics
// Industrial cyberpunk aesthetic inspired by "Probably Stolen": beveled metal plates, rivets,
// exposed copper/fiber wiring, glass optics with specular glints, bio-tubes, hazard stripes & crisp 1px silhouettes.

const cyberCanvasCache = new Map();

// Industrial Cyberpunk Shading Palette
const C = {
  OUTLINE: '#05070d',
  STEEL_0: '#161f2c', // deepest chassis shadow
  STEEL_1: '#243145', // dark steel
  STEEL_2: '#394b63', // mid gunmetal
  STEEL_3: '#5a708c', // brushed alloy
  STEEL_4: '#8da3bd', // bright steel highlight
  STEEL_5: '#cbd9e8', // chrome specular
  WHITE: '#f8fafc',

  COPPER_0: '#5c2c16',
  COPPER_1: '#9a4a23',
  COPPER_2: '#d97736',
  COPPER_3: '#f5b067',

  GOLD_0: '#78480a',
  GOLD_1: '#b87614',
  GOLD_2: '#f0b429',
  GOLD_3: '#fde68a',

  CYAN_0: '#0a3d4f',
  CYAN_1: '#0891b2',
  CYAN_2: '#22d3ee',
  CYAN_3: '#a5f3fc',

  SKY_0: '#0c3559',
  SKY_1: '#0284c7',
  SKY_2: '#38bdf8',
  SKY_3: '#bae6fd',

  PINK_0: '#6b123e',
  PINK_1: '#be185d',
  PINK_2: '#f472b6',
  PINK_3: '#fbcfe8',

  RED_0: '#5c0c1c',
  RED_1: '#b91c1c',
  RED_2: '#f43f5e',
  RED_3: '#fda4af',

  ORANGE_0: '#6b230a',
  ORANGE_1: '#c2410c',
  ORANGE_2: '#fb923c',
  ORANGE_3: '#fed7aa',

  GREEN_0: '#063d28',
  GREEN_1: '#059669',
  GREEN_2: '#34d399',
  GREEN_3: '#a7f3d0',

  LIME_1: '#65a30d',
  LIME_2: '#a3e635',

  VIOLET_0: '#3b1263',
  VIOLET_1: '#7e22ce',
  VIOLET_2: '#c084fc',
  VIOLET_3: '#e9d5ff',

  PCB_0: '#0d261c',
  PCB_1: '#154030',
  PCB_2: '#22634a',

  SKIN_0: '#6e4532',
  SKIN_1: '#9e6950',
  SKIN_2: '#c99377',
};

// Lightweight 32x32 pixel buffer with crisp drawing primitives + automatic 1px dark silhouette outline pass
class PixelBuf {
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

  get(x, y) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return null;
    return this.grid[iy * this.w + ix];
  }

  rect(x, y, w, h, col) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.set(x + dx, y + dy, col);
      }
    }
  }

  bevel(x, y, w, h, fill, hi, lo) {
    this.rect(x, y, w, h, fill);
    if (hi) {
      this.rect(x, y, w, 1, hi);
      this.rect(x, y, 1, h, hi);
    }
    if (lo) {
      this.rect(x, y + h - 1, w, 1, lo);
      this.rect(x + w - 1, y, 1, h, lo);
    }
  }

  line(x0, y0, x1, y1, col, thickness = 1) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    const off = Math.floor(thickness / 2);
    while (true) {
      this.rect(ix0 - off, iy0 - off, thickness, thickness, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
  }

  circle(cx, cy, r, col) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2 + 0.25) {
          this.set(x, y, col);
        }
      }
    }
  }

  ring(cx, cy, rOuter, rInner, col) {
    const ro2 = rOuter * rOuter;
    const ri2 = rInner * rInner;
    for (let y = Math.floor(cy - rOuter); y <= Math.ceil(cy + rOuter); y++) {
      for (let x = Math.floor(cx - rOuter); x <= Math.ceil(cx + rOuter); x++) {
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 <= ro2 + 0.3 && d2 >= ri2 - 0.2) {
          this.set(x, y, col);
        }
      }
    }
  }

  // Draws a 1px dark silhouette around all opaque pixels without overwriting interior detail
  applyOutline(outlineCol = C.OUTLINE) {
    const toOutline = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.grid[y * this.w + x] !== null) continue;
        const n =
          (y > 0 && this.grid[(y - 1) * this.w + x] !== null) ||
          (y < this.h - 1 && this.grid[(y + 1) * this.w + x] !== null) ||
          (x > 0 && this.grid[y * this.w + (x - 1)] !== null) ||
          (x < this.w - 1 && this.grid[y * this.w + (x + 1)] !== null);
        if (n) toOutline.push(y * this.w + x);
      }
    }
    for (const idx of toOutline) {
      this.grid[idx] = outlineCol;
    }
  }

  toCanvas() {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const col = this.grid[y * this.w + x];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return canvas;
  }
}

const CYBER_DRAWERS = {
  // 1. SANDEVISTAN MK.IV SPINE — Articulated titanium vertebral neural accelerator with coolant rails & plasma core
  sandevistan(b) {
    // Twin lateral hydraulic coolant rails
    b.rect(8, 5, 2, 22, C.STEEL_1);
    b.rect(8, 5, 1, 22, C.STEEL_3);
    b.rect(22, 5, 2, 22, C.STEEL_1);
    b.rect(23, 5, 1, 22, C.STEEL_3);

    // Top cervical neural plug with brass pins
    b.bevel(12, 2, 8, 4, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    b.set(13, 1, C.GOLD_2);
    b.set(15, 1, C.GOLD_3);
    b.set(17, 1, C.GOLD_2);
    b.set(19, 1, C.GOLD_2);
    b.rect(14, 3, 4, 2, C.CYAN_2);
    b.set(15, 3, C.WHITE);

    // Central spine conduit core
    b.rect(13, 5, 6, 22, C.STEEL_0);
    b.rect(14, 6, 4, 20, C.CYAN_1);
    b.rect(15, 6, 2, 20, C.CYAN_2);

    // 5 Articulated Armored Vertebrae Segments + side cooling fins
    const segYs = [6, 10, 14, 18, 22];
    segYs.forEach((sy, idx) => {
      const halfW = idx === 2 ? 7 : idx === 1 || idx === 3 ? 6 : 5;
      // Side micro-fins
      b.rect(16 - halfW - 3, sy + 1, 3, 2, C.STEEL_2);
      b.set(16 - halfW - 3, sy + 1, C.STEEL_4);
      b.rect(16 + halfW, sy + 1, 3, 2, C.STEEL_2);
      b.set(16 + halfW + 2, sy + 1, C.STEEL_4);

      // Main armored vertebra plate
      b.bevel(16 - halfW, sy, halfW * 2, 3, C.STEEL_3, C.STEEL_5, C.STEEL_1);
      // Recessed glowing cyan synaptic slit
      b.rect(13, sy + 1, 6, 1, C.CYAN_2);
      b.rect(15, sy + 1, 2, 1, C.WHITE);
      // Corner copper micro-bolts
      b.set(16 - halfW + 1, sy + 1, C.COPPER_2);
      b.set(16 + halfW - 2, sy + 1, C.COPPER_2);
    });

    // Lower lumbar stabilizer block & trailing data leads
    b.bevel(11, 26, 10, 3, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    b.rect(14, 27, 4, 1, C.RED_2);
    b.set(12, 27, C.CYAN_3);
    b.set(19, 27, C.CYAN_3);
    b.line(12, 29, 10, 30, C.COPPER_2);
    b.line(19, 29, 21, 30, C.COPPER_2);
    b.set(15, 29, C.GOLD_2);
    b.set(16, 29, C.GOLD_2);
  },

  // 2. MANTIS MONOBLADES — Split-forearm cyber-prosthetic housing with hinged twin monomolecular razor blades
  mantis_blades(b) {
    // Upper hinged monoblade (sweeping up-left)
    b.line(15, 14, 4, 4, C.STEEL_2, 4);
    b.line(14, 13, 3, 3, C.STEEL_4, 2);
    b.line(13, 12, 2, 2, C.WHITE, 1);
    b.line(15, 15, 5, 5, C.PINK_1, 2);
    b.line(14, 14, 4, 4, C.PINK_2, 1);

    // Secondary mirrored monoblade (sweeping up-right)
    b.line(17, 14, 27, 4, C.STEEL_2, 4);
    b.line(18, 13, 28, 3, C.STEEL_4, 2);
    b.line(19, 12, 29, 2, C.WHITE, 1);
    b.line(17, 15, 26, 5, C.PINK_1, 2);
    b.line(18, 14, 27, 4, C.PINK_2, 1);

    // Split forearm articulated hinge knuckles
    b.circle(12, 15, 3, C.STEEL_2);
    b.circle(12, 15, 1.5, C.GOLD_2);
    b.set(12, 15, C.WHITE);
    b.circle(20, 15, 3, C.STEEL_2);
    b.circle(20, 15, 1.5, C.GOLD_2);
    b.set(20, 15, C.WHITE);

    // Central armored forearm housing
    b.bevel(10, 15, 12, 12, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    // Split armor plates with recessed glowing magenta blade channel
    b.bevel(10, 16, 4, 10, C.STEEL_3, C.STEEL_5, C.STEEL_1);
    b.bevel(18, 16, 4, 10, C.STEEL_3, C.STEEL_5, C.STEEL_1);
    b.rect(14, 16, 4, 10, C.STEEL_0);
    b.rect(15, 17, 2, 8, C.PINK_2);
    b.rect(15, 18, 1, 6, C.PINK_3);

    // Hydraulic actuator pistons & hazard cuff at wrist
    b.line(11, 22, 8, 26, C.COPPER_2, 1);
    b.line(21, 22, 24, 26, C.COPPER_2, 1);
    b.bevel(11, 26, 10, 4, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    // Hazard yellow/dark chevron band
    for (let x = 12; x <= 19; x += 2) {
      b.set(x, 27, C.GOLD_2);
      b.set(x + 1, 28, C.GOLD_2);
    }
  },

  // 3. KIROSHI RAVEN CYBERDECK — Gritty modular neural deck slab with phosphor CRT, RAM sticks & dangling jack cable
  cyberdeck(b) {
    // Dangling braided neural jack cable on bottom-left
    b.line(6, 23, 3, 27, C.STEEL_2, 2);
    b.line(3, 27, 7, 29, C.COPPER_2, 1);
    b.rect(8, 28, 3, 2, C.GOLD_2);
    b.set(11, 28, C.WHITE);

    // Main heavy beveled cyberdeck chassis (angled industrial slab)
    b.bevel(4, 6, 24, 18, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(5, 7, 22, 16, C.STEEL_2, C.STEEL_4, C.STEEL_0);

    // Corner titanium screws
    for (const [rx, ry] of [[6, 8], [25, 8], [6, 21], [25, 21]]) {
      b.set(rx, ry, C.STEEL_5);
    }

    // Recessed phosphor CRT tactical screen (left half)
    b.bevel(7, 9, 12, 9, C.PCB_0, C.STEEL_0, C.STEEL_3);
    b.rect(8, 10, 10, 7, C.GREEN_0);
    // Crisp glowing matrix/code readout lines
    b.rect(9, 11, 6, 1, C.GREEN_2);
    b.rect(9, 13, 8, 1, C.GREEN_3);
    b.rect(9, 15, 4, 1, C.GREEN_2);
    b.rect(14, 15, 3, 1, C.CYAN_2);
    b.set(16, 11, C.WHITE);

    // Right-side 3 modular RAM cartridge bays with glowing status pips
    for (let i = 0; i < 3; i++) {
      const ry = 9 + i * 3;
      b.bevel(20, ry, 5, 2, C.PCB_1, C.PCB_2, C.PCB_0);
      b.set(21, ry, C.GOLD_2);
      b.set(22, ry, C.GOLD_3);
      b.set(24, ry, i === 0 ? C.CYAN_2 : C.GREEN_2);
    }

    // Bottom tactile mechanical keypad + heat vent slats
    for (let kx = 7; kx <= 17; kx += 2) {
      b.set(kx, 19, C.STEEL_4);
      b.set(kx, 21, C.STEEL_3);
    }
    b.rect(20, 19, 5, 1, C.STEEL_0);
    b.rect(20, 21, 5, 1, C.STEEL_0);
    b.set(20, 20, C.RED_2);
    b.set(22, 20, C.GOLD_2);
    b.set(24, 20, C.GREEN_2);

    // Top antenna / short-range ICE transmitter fin
    b.rect(22, 3, 2, 4, C.STEEL_3);
    b.set(22, 2, C.GREEN_2);
    b.set(23, 2, C.WHITE);
    // Gold neural-port pins along top left edge
    for (let px = 8; px <= 16; px += 2) {
      b.rect(px, 4, 1, 2, C.GOLD_2);
    }
  },

  // 4. ARASAKA SPIDER-RIG — Dorsal mechanical harness with 4 articulated hydraulic arachnid servo-arms & claws
  spider_rig(b) {
    // 4 Articulated Hydraulic Servo Arms radiating to corners
    const arms = [
      { sx: 12, sy: 13, ex: 6, ey: 7, wx: 3, wy: 3 },
      { sx: 19, sy: 13, ex: 25, ey: 7, wx: 28, wy: 3 },
      { sx: 12, sy: 19, ex: 6, ey: 24, wx: 3, wy: 28 },
      { sx: 19, sy: 19, ex: 25, ey: 24, wx: 28, wy: 28 },
    ];
    for (const a of arms) {
      // Upper arm hydraulic strut
      b.line(a.sx, a.sy, a.ex, a.ey, C.STEEL_2, 3);
      b.line(a.sx, a.sy, a.ex, a.ey, C.ORANGE_2, 1);
      // Forearm strut
      b.line(a.ex, a.ey, a.wx, a.wy, C.STEEL_3, 2);
      b.line(a.ex, a.ey, a.wx, a.wy, C.STEEL_5, 1);
      // Glowing rotary elbow joint
      b.circle(a.ex, a.ey, 2, C.STEEL_1);
      b.set(a.ex, a.ey, C.GOLD_2);
      b.set(a.ex - 1, a.ey - 1, C.ORANGE_2);
      // Articulated 2-prong pincer claw at wrist
      const dx = Math.sign(a.wx - a.ex);
      const dy = Math.sign(a.wy - a.ey);
      b.set(a.wx + dx, a.wy, C.WHITE);
      b.set(a.wx, a.wy + dy, C.STEEL_5);
      b.set(a.wx, a.wy, C.ORANGE_2);
    }

    // Central armored Arasaka dorsal core housing
    b.circle(15.5, 15.5, 6.2, C.STEEL_1);
    b.circle(15.5, 15.5, 5.0, C.STEEL_2);
    b.ring(15.5, 15.5, 4.6, 3.4, C.ORANGE_1);
    b.circle(15.5, 15.5, 3.0, C.STEEL_0);
    // Glowing core reactor & rotor cross
    b.circle(15.5, 15.5, 2.0, C.ORANGE_2);
    b.set(15, 15, C.GOLD_3);
    b.set(16, 15, C.WHITE);
    b.set(15, 16, C.GOLD_2);
    b.set(16, 16, C.GOLD_2);

    // Top/bottom spine clamp bolts
    b.bevel(13, 8, 6, 2, C.STEEL_3, C.STEEL_5, C.STEEL_0);
    b.bevel(13, 22, 6, 2, C.STEEL_3, C.STEEL_5, C.STEEL_0);
    b.set(14, 9, C.GOLD_2);
    b.set(17, 9, C.GOLD_2);
  },

  // 5. PHASE-SHIFT OPTICAL CLOAK — Faceted octagonal stealth-prism emitter with refraction lenses & phase cables
  optical_cloak(b) {
    // Subdermal mounting tabs & fiber-optic leads
    b.rect(13, 3, 6, 3, C.STEEL_2);
    b.rect(13, 26, 6, 3, C.STEEL_2);
    b.rect(3, 13, 3, 6, C.STEEL_2);
    b.rect(26, 13, 3, 6, C.STEEL_2);
    b.set(15, 4, C.CYAN_2);
    b.set(16, 4, C.CYAN_2);
    b.set(15, 27, C.VIOLET_2);
    b.set(16, 27, C.VIOLET_2);

    // Armored octagonal alloy bezel
    b.circle(15.5, 15.5, 10.5, C.STEEL_1);
    b.ring(15.5, 15.5, 10.5, 8.6, C.STEEL_3);
    // Specular edge ticks
    b.set(9, 7, C.STEEL_5);
    b.set(22, 7, C.STEEL_5);
    b.set(9, 24, C.STEEL_4);
    b.set(22, 24, C.STEEL_4);

    // Multi-layered refractive metamaterial crystal core
    b.circle(15.5, 15.5, 8.2, C.VIOLET_0);
    b.circle(15.5, 15.5, 6.8, C.VIOLET_1);
    b.circle(15.5, 15.5, 5.2, C.VIOLET_2);
    // Inner prismatic cyan/white interference rings
    b.ring(15.5, 15.5, 5.8, 4.6, C.CYAN_2);
    b.circle(15.5, 15.5, 3.2, C.CYAN_1);
    b.circle(15.5, 15.5, 2.0, C.CYAN_3);

    // Diagonal glass facet reflection gleam
    b.line(11, 11, 16, 16, C.WHITE, 1);
    b.line(12, 10, 15, 13, C.VIOLET_3, 1);
    b.set(19, 19, C.CYAN_3);

    // 4 Perimeter optical refraction emitter diodes
    for (const [ex, ey] of [[8, 15], [23, 15], [15, 8], [15, 23]]) {
      b.rect(ex, ey, 2, 2, C.STEEL_0);
      b.set(ex, ey, C.WHITE);
      b.set(ex + 1, ey + 1, C.CYAN_2);
    }
  },

  // 6. MICRO-DRONE FABRICATION BAY — Armored launch hangar pod with visible docked micro-drone & rotor coils
  drone_bay(b) {
    // Top twin hover-rotor blades extending above bay
    b.rect(3, 5, 10, 2, C.CYAN_1);
    b.rect(4, 5, 8, 1, C.CYAN_3);
    b.rect(19, 5, 10, 2, C.CYAN_1);
    b.rect(20, 5, 8, 1, C.CYAN_3);
    // Rotor masts
    b.rect(7, 7, 2, 4, C.STEEL_3);
    b.rect(23, 7, 2, 4, C.STEEL_3);

    // Main hexagonal drone hangar chassis
    b.bevel(5, 10, 22, 16, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(6, 11, 20, 14, C.STEEL_2, C.STEEL_4, C.STEEL_0);

    // Recessed dark launch bay window showing mini-drone inside
    b.bevel(9, 13, 14, 9, C.STEEL_0, C.STEEL_0, C.STEEL_3);
    // Copper induction charging coils flanking bay
    for (let y = 14; y <= 20; y += 2) {
      b.rect(10, y, 2, 1, C.COPPER_2);
      b.rect(20, y, 2, 1, C.COPPER_2);
    }
    // Docked central hover-turret optic eye
    b.circle(15.5, 17, 3.2, C.STEEL_3);
    b.circle(15.5, 17, 2.0, C.CYAN_2);
    b.set(15, 16, C.WHITE);
    b.set(16, 18, C.GREEN_2);

    // Bottom hazard-striped drop-chute doors & telemetry LEDs
    b.bevel(8, 23, 16, 4, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    for (let x = 9; x <= 21; x += 3) {
      b.rect(x, 24, 2, 2, C.GOLD_2);
    }
    b.set(7, 12, C.GREEN_2);
    b.set(24, 12, C.CYAN_2);
    b.set(7, 23, C.RED_2);
    b.set(24, 23, C.GREEN_2);
  },

  // 7. GRAPPLE WINCH & MAG-PULSER — Forearm motorized spool, braided steel cable & 3-prong magnetic grapple claw
  grapple_winch(b) {
    // 3-prong barbed magnetic grapple hook at upper-right
    b.line(18, 13, 26, 5, C.STEEL_4, 3);
    b.line(19, 12, 27, 4, C.WHITE, 1);
    // Upper barb prong
    b.line(23, 7, 18, 3, C.GOLD_2, 2);
    b.set(17, 3, C.WHITE);
    // Lower barb prong
    b.line(24, 8, 28, 13, C.GOLD_2, 2);
    b.set(28, 14, C.WHITE);
    // Central magnetic tip
    b.rect(25, 4, 3, 3, C.GOLD_2);
    b.set(27, 4, C.WHITE);

    // Braided steel tether cable connecting winch drum to hook
    b.line(13, 18, 20, 11, C.STEEL_3, 2);
    b.set(15, 16, C.STEEL_5);
    b.set(17, 14, C.STEEL_5);
    b.set(19, 12, C.CYAN_2);

    // Heavy forearm motorized winch chassis (bottom-left)
    b.bevel(4, 15, 15, 12, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(5, 16, 13, 10, C.STEEL_2, C.STEEL_4, C.STEEL_0);

    // Wound cable spool drum inside recessed housing
    b.bevel(7, 18, 7, 6, C.STEEL_0, C.STEEL_0, C.STEEL_3);
    for (let x = 8; x <= 12; x += 2) {
      b.rect(x, 19, 1, 4, C.STEEL_4);
      b.rect(x + 1, 19, 1, 4, C.COPPER_2);
    }

    // Yellow/black industrial accelerator collar + mag-coil LEDs
    b.bevel(14, 16, 4, 10, C.GOLD_1, C.GOLD_3, C.GOLD_0);
    b.rect(15, 18, 2, 1, C.STEEL_0);
    b.rect(15, 21, 2, 1, C.STEEL_0);
    b.rect(15, 24, 2, 1, C.STEEL_0);
    b.set(6, 25, C.GREEN_2);
    b.set(8, 25, C.CYAN_2);
  },

  // 8. KINETIC JUMP-JET LEGS — Twin armored reverse-joint cyber-legs with rocket thruster pods & exhaust flames
  thruster_legs(b) {
    const drawLeg = (ox, flip) => {
      // Upper thigh armor cuff
      b.bevel(ox + 2, 3, 6, 6, C.STEEL_2, C.STEEL_4, C.STEEL_0);
      b.rect(ox + 3, 5, 4, 1, C.ORANGE_2);
      // Hydraulic knee joint & damper piston
      b.bevel(ox + 1, 9, 8, 4, C.STEEL_3, C.STEEL_5, C.STEEL_1);
      b.rect(ox + 3, 10, 4, 2, C.GOLD_2);
      // Armored shin strut
      b.bevel(ox + 2, 13, 6, 9, C.STEEL_1, C.STEEL_3, C.STEEL_0);
      b.rect(ox + 4, 14, 2, 7, C.STEEL_4);

      // External rocket thruster pod mounted to outside of calf
      const podX = flip ? ox + 8 : ox - 2;
      b.bevel(podX, 11, 4, 10, C.STEEL_2, C.STEEL_4, C.STEEL_0);
      b.rect(podX + 1, 12, 2, 4, C.ORANGE_2);
      b.rect(podX + 1, 19, 2, 2, C.COPPER_2);
      // Glowing jet exhaust plume!
      b.rect(podX + 1, 21, 2, 4, C.ORANGE_1);
      b.rect(podX + 1, 21, 2, 3, C.ORANGE_2);
      b.rect(podX + 1, 21, 1, 2, C.GOLD_3);
      b.set(podX + 1, 25, C.ORANGE_2);

      // Heavy mag-grip boot
      b.bevel(ox + 1, 22, 8, 5, C.STEEL_2, C.STEEL_4, C.STEEL_0);
      b.rect(ox + 2, 25, 6, 2, C.STEEL_0);
      b.rect(ox + 2, 24, 6, 1, C.ORANGE_2);
    };

    drawLeg(5, false);
    drawLeg(17, true);
  },

  // 9. SUBDERMAL SHIELD & EMP CORE — Heavy hexagonal chest capacitor with copper coils & glowing arc reactor
  reactive_shield(b) {
    // Hexagonal armored housing
    b.bevel(7, 4, 18, 24, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(4, 9, 24, 14, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(8, 5, 16, 22, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    b.bevel(5, 10, 22, 12, C.STEEL_2, C.STEEL_4, C.STEEL_0);

    // Side dual capacitor battery cells with charge LED pips
    for (const sx of [6, 24]) {
      b.bevel(sx, 11, 2, 10, C.STEEL_0, C.STEEL_0, C.STEEL_3);
      b.set(sx, 12, C.SKY_2);
      b.set(sx, 14, C.SKY_2);
      b.set(sx, 16, C.CYAN_2);
      b.set(sx, 18, C.CYAN_3);
    }

    // Recessed circular induction bay + copper coils
    b.circle(15.5, 15.5, 7.2, C.STEEL_0);
    b.ring(15.5, 15.5, 6.8, 5.4, C.COPPER_2);
    b.set(12, 10, C.COPPER_3);
    b.set(19, 10, C.COPPER_3);
    b.set(12, 21, C.COPPER_3);
    b.set(19, 21, C.COPPER_3);

    // Glowing sky-blue arc core
    b.circle(15.5, 15.5, 5.0, C.SKY_1);
    b.circle(15.5, 15.5, 3.6, C.SKY_2);
    b.circle(15.5, 15.5, 2.1, C.SKY_3);
    b.rect(15, 15, 2, 2, C.WHITE);

    // Protective steel rib clamps over core
    b.rect(15, 8, 2, 3, C.STEEL_4);
    b.rect(15, 21, 2, 3, C.STEEL_4);
    b.rect(8, 15, 3, 2, C.STEEL_4);
    b.rect(21, 15, 3, 2, C.STEEL_4);

    // Corner rivets
    for (const [rx, ry] of [[9, 6], [22, 6], [9, 25], [22, 25]]) {
      b.set(rx, ry, C.STEEL_5);
    }
  },

  // 10. SMART-LINK TARGETING OPTICS — Kiroshi multi-lens crimson cyber-ocular visor + optic-nerve gold ribbon cable
  smart_optics(b) {
    // Trailing gold/copper optic-nerve ribbon cables behind temple
    b.line(11, 20, 7, 26, C.COPPER_1, 2);
    b.line(12, 20, 8, 26, C.GOLD_2, 1);
    b.line(21, 20, 25, 26, C.COPPER_1, 2);
    b.line(20, 20, 24, 26, C.GOLD_2, 1);
    b.rect(6, 26, 3, 2, C.GOLD_3);
    b.rect(23, 26, 3, 2, C.GOLD_3);

    // Curved titanium visor bridge chassis
    b.bevel(3, 10, 26, 10, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(4, 11, 24, 8, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    // Brow telemetry strip
    b.rect(12, 10, 8, 2, C.STEEL_3);
    b.rect(14, 10, 4, 1, C.RED_2);

    // Left main telephoto ocular lens (large crimson glass dome)
    b.circle(9.5, 15, 4.6, C.STEEL_0);
    b.ring(9.5, 15, 4.5, 3.6, C.STEEL_4);
    b.circle(9.5, 15, 3.4, C.RED_0);
    b.circle(9.5, 15, 2.4, C.RED_2);
    b.set(8, 13, C.WHITE);
    b.set(9, 13, C.RED_3);
    b.set(10, 15, C.RED_3);

    // Right dual-array precision optics (medium lens + micro laser diode)
    b.circle(20.5, 15, 3.8, C.STEEL_0);
    b.ring(20.5, 15, 3.7, 2.9, C.STEEL_4);
    b.circle(20.5, 15, 2.6, C.RED_1);
    b.circle(20.5, 15, 1.5, C.RED_2);
    b.set(19, 14, C.WHITE);
    // Micro rangefinder diode & dial
    b.circle(26, 14, 1.6, C.STEEL_0);
    b.set(26, 14, C.CYAN_2);
    b.set(26, 17, C.GOLD_2);

    // Center nasal bridge micro-sensor
    b.rect(14, 13, 4, 4, C.STEEL_0);
    b.rect(15, 14, 2, 2, C.RED_2);
    b.set(15, 14, C.WHITE);
  },

  // 11. ADRENAL BIOMONITOR & DEFIB — Biomechanical synthetic cyber-heart with titanium clamps, bio-tubes & EKG screen
  biomonitor(b) {
    // Upper aortic titanium manifold pipes
    b.bevel(11, 3, 4, 5, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    b.bevel(17, 4, 4, 4, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    b.rect(12, 4, 2, 3, C.RED_2);
    b.rect(18, 5, 2, 2, C.ORANGE_2);

    // Main synthetic heart musculature silhouette
    b.circle(11.5, 13, 5.5, C.RED_0);
    b.circle(20.5, 13, 5.5, C.RED_0);
    b.circle(12, 13, 4.5, C.RED_1);
    b.circle(20, 13, 4.5, C.RED_1);
    // Lower apex taper
    for (let y = 16; y <= 26; y++) {
      const half = Math.max(1, Math.round(9 - (y - 16) * 0.85));
      b.rect(16 - half, y, half * 2, 1, y < 22 ? C.RED_1 : C.RED_0);
    }
    // Muscular highlights
    b.rect(9, 10, 4, 3, C.RED_2);
    b.rect(19, 10, 4, 3, C.RED_2);
    b.set(10, 10, C.RED_3);
    b.set(20, 10, C.RED_3);

    // Titanium rib-cage clamps bolting over the synthetic heart
    b.bevel(7, 13, 18, 8, C.STEEL_2, C.STEEL_4, C.STEEL_0);
    // Recessed dark EKG monitor screen on chest plate!
    b.rect(9, 14, 14, 6, C.STEEL_0);
    b.rect(10, 15, 12, 4, C.PCB_0);
    // Crisp glowing EKG heartbeat spike waveform!
    b.line(10, 17, 13, 17, C.GREEN_2);
    b.line(13, 17, 15, 15, C.GREEN_3);
    b.line(15, 15, 16, 18, C.WHITE);
    b.line(16, 18, 18, 16, C.GREEN_3);
    b.line(18, 16, 21, 17, C.GREEN_2);

    // Side transparent glass adrenal vials
    b.rect(5, 14, 2, 6, C.ORANGE_2);
    b.set(5, 15, C.WHITE);
    b.rect(25, 14, 2, 6, C.RED_2);
    b.set(25, 15, C.WHITE);
    // Bottom copper defib contacts
    b.rect(14, 26, 4, 2, C.GOLD_2);
  },

  // 12. THERMOPTIC PLASMA VENT — Heavy forearm thermal exhaust gauntlet with glowing plasma louvers & fuel canister
  plasma_vent(b) {
    // Top pressurized dorsal fuel/plasma tube
    b.bevel(8, 5, 16, 5, C.COPPER_1, C.COPPER_3, C.COPPER_0);
    b.rect(11, 6, 10, 3, C.ORANGE_2);
    b.rect(13, 7, 6, 1, C.GOLD_3);
    // Clamping rings
    b.rect(10, 5, 2, 5, C.STEEL_3);
    b.rect(20, 5, 2, 5, C.STEEL_3);

    // Heavy forearm thermal shroud body
    b.bevel(5, 10, 21, 15, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.bevel(6, 11, 19, 13, C.STEEL_2, C.STEEL_4, C.STEEL_0);

    // 3 Recessed molten-orange plasma vent louvers!
    for (let i = 0; i < 3; i++) {
      const vy = 12 + i * 4;
      b.rect(8, vy, 12, 3, C.STEEL_0);
      b.rect(9, vy + 1, 10, 2, C.ORANGE_1);
      b.rect(10, vy + 1, 8, 1, C.ORANGE_2);
      b.rect(12, vy + 1, 4, 1, C.GOLD_3);
      b.set(14, vy + 1, C.WHITE);
    }

    // Right-side nozzle muzzle & escaping plasma sparks
    b.bevel(21, 12, 5, 11, C.STEEL_3, C.STEEL_5, C.STEEL_0);
    b.rect(25, 14, 2, 7, C.ORANGE_2);
    b.set(27, 15, C.GOLD_3);
    b.set(28, 17, C.WHITE);
    b.set(27, 19, C.ORANGE_2);
    b.set(29, 14, C.ORANGE_2);
    b.set(29, 20, C.GOLD_2);

    // Bottom hazard warning stripe plate
    for (let x = 7; x <= 19; x += 3) {
      b.rect(x, 23, 2, 1, C.GOLD_2);
    }
  },

  // 13. PORTABLE AUTO-DOC & SALVAGER — Mil-spec medical chassis with emerald med-cross, nanite vial & surgical micro-arms
  autodoc_rig(b) {
    // Articulated left surgical laser-scalpel arm
    b.line(9, 16, 4, 11, C.STEEL_3, 2);
    b.line(4, 11, 6, 6, C.STEEL_4, 2);
    b.set(7, 5, C.CYAN_2);
    b.set(8, 4, C.WHITE);

    // Articulated right micro-injector syringe arm
    b.line(23, 16, 28, 11, C.STEEL_3, 2);
    b.line(28, 11, 26, 6, C.STEEL_4, 2);
    b.rect(24, 5, 2, 3, C.GREEN_2);
    b.set(23, 4, C.WHITE);

    // Main mil-spec medical white/slate chassis
    b.bevel(8, 8, 16, 17, C.STEEL_3, C.STEEL_5, C.STEEL_1);
    b.bevel(9, 9, 14, 15, C.STEEL_4, C.WHITE, C.STEEL_2);

    // Recessed diagnostic screen with glowing emerald med-cross
    b.bevel(11, 11, 10, 9, C.STEEL_0, C.STEEL_1, C.STEEL_5);
    b.rect(12, 12, 8, 7, C.GREEN_0);
    b.rect(15, 13, 2, 5, C.GREEN_2);
    b.rect(13, 15, 6, 2, C.GREEN_2);
    b.set(15, 15, C.WHITE);
    b.set(16, 15, C.GREEN_3);

    // Bottom pressurized green nanite glass cylinder
    b.bevel(11, 21, 10, 3, C.STEEL_1, C.STEEL_2, C.STEEL_0);
    b.rect(12, 22, 8, 1, C.GREEN_2);
    b.rect(13, 22, 3, 1, C.GREEN_3);

    // Lower neural clamp prongs
    b.rect(11, 25, 3, 3, C.STEEL_2);
    b.rect(18, 25, 3, 3, C.STEEL_2);
    b.set(12, 27, C.GOLD_2);
    b.set(19, 27, C.GOLD_2);
  },

  // 14. CHRONO-TETHER ANCHOR (PRECOG) — Quantum gimbal rings, brass capacitors & suspended violet-cyan singularity core
  chrono_tether(b) {
    // Outer brass & titanium quantum gimbal ring
    b.ring(15.5, 15.5, 12.2, 10.2, C.STEEL_2);
    b.ring(15.5, 15.5, 11.4, 10.6, C.GOLD_2);

    // Inner counter-tilted violet phase ring
    b.ring(15.5, 15.5, 8.6, 7.2, C.VIOLET_1);
    b.ring(15.5, 15.5, 8.2, 7.5, C.VIOLET_2);

    // 4 Cardinal brass quantum vacuum-tube stabilizers
    const nodes = [[15, 3], [15, 27], [3, 15], [27, 15]];
    for (const [nx, ny] of nodes) {
      b.bevel(nx - 1, ny - 1, 4, 4, C.STEEL_2, C.GOLD_2, C.STEEL_0);
      b.set(nx, ny, C.CYAN_2);
      b.set(nx + 1, ny, C.WHITE);
    }

    // Suspended temporal hourglass / quantum singularity core
    b.circle(15.5, 15.5, 5.4, C.VIOLET_0);
    b.circle(15.5, 15.5, 4.0, C.VIOLET_2);
    b.circle(15.5, 15.5, 2.6, C.CYAN_2);
    b.rect(15, 15, 2, 2, C.WHITE);

    // Diagonal quantum energy arcs & orbiting phase beads
    b.line(9, 9, 13, 13, C.CYAN_3, 1);
    b.line(18, 18, 22, 22, C.CYAN_3, 1);
    b.line(22, 9, 18, 13, C.VIOLET_3, 1);
    b.line(13, 18, 9, 22, C.VIOLET_3, 1);
    b.set(9, 8, C.WHITE);
    b.set(23, 23, C.CYAN_2);
  },

  // 15. INTERNAL COOLANT LOOP — Twin frosted cryo-gel reservoirs, copper radiator fins & central micro-chiller pump
  internal_coolant(b) {
    // Central thoracic micro-chiller manifold
    b.bevel(11, 5, 10, 22, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    // Horizontal copper-steel radiator fins across core
    for (let y = 7; y <= 23; y += 3) {
      b.rect(12, y, 8, 2, C.STEEL_0);
      b.rect(13, y, 6, 1, C.COPPER_2);
    }
    // Left & right translucent frosted cryo-gel cylinders
    b.bevel(4, 7, 6, 18, C.SKY_0, C.SKY_2, C.STEEL_0);
    b.rect(5, 9, 4, 14, C.CYAN_1);
    b.rect(6, 10, 2, 12, C.CYAN_2);
    b.rect(6, 11, 1, 8, C.WHITE);

    b.bevel(22, 7, 6, 18, C.SKY_0, C.SKY_2, C.STEEL_0);
    b.rect(23, 9, 4, 14, C.CYAN_1);
    b.rect(24, 10, 2, 12, C.CYAN_2);
    b.rect(24, 11, 1, 8, C.WHITE);

    // Top & bottom curved vascular coolant manifolds connecting tanks to chiller
    b.line(7, 6, 12, 4, C.STEEL_3, 2);
    b.line(24, 6, 19, 4, C.STEEL_3, 2);
    b.line(7, 25, 12, 27, C.STEEL_3, 2);
    b.line(24, 25, 19, 27, C.STEEL_3, 2);
    b.rect(12, 3, 8, 2, C.CYAN_2);
    b.rect(12, 27, 8, 2, C.CYAN_2);

    // Glowing frost core snowflake/pump indicator
    b.circle(15.5, 15.5, 3.6, C.SKY_0);
    b.circle(15.5, 15.5, 2.5, C.CYAN_2);
    b.rect(15, 13, 2, 6, C.WHITE);
    b.rect(13, 15, 6, 2, C.WHITE);
  },

  cyberdeck_pyro(b) {
    CYBER_DRAWERS.cyberdeck(b);
    b.rect(8, 10, 16, 8, C.ORANGE_1 || '#ea580c');
    b.rect(10, 12, 12, 4, '#facc15');
    b.rect(13, 13, 6, 2, C.WHITE);
  },

  cyberdeck_emp(b) {
    CYBER_DRAWERS.cyberdeck(b);
    b.rect(8, 10, 16, 8, C.SKY_0);
    b.rect(10, 12, 12, 4, C.CYAN_2);
    b.line(9, 14, 15, 11, C.WHITE, 1);
    b.line(15, 11, 17, 16, C.WHITE, 1);
    b.line(17, 16, 23, 13, C.WHITE, 1);
  },

  cyberdeck_cascade(b) {
    CYBER_DRAWERS.cyberdeck(b);
    b.rect(8, 10, 16, 9, '#7f1d1d');
    b.circle(16, 14, 3.5, '#ff1f44');
    b.rect(14, 13, 1, 2, C.WHITE);
    b.rect(17, 13, 1, 2, C.WHITE);
  },

  kestrel_recon_eye(b) {
    CYBER_DRAWERS.smart_optics(b);
    b.circle(16, 15, 4.2, '#f59e0b');
    b.circle(16, 15, 2.0, C.WHITE);
  },

  berserk_spine(b) {
    CYBER_DRAWERS.sandevistan(b);
    for (let y = 7; y <= 24; y += 4) {
      b.rect(13, y, 6, 2, '#ef4444');
    }
    b.rect(15, 6, 2, 20, '#fca5a5');
  },

  subdermal_carapace(b) {
    b.bevel(6, 5, 20, 22, C.STEEL_2, C.STEEL_3, C.STEEL_0);
    b.bevel(9, 8, 14, 16, C.STEEL_1, C.STEEL_2, C.STEEL_0);
    b.rect(11, 10, 10, 2, C.WHITE);
    b.rect(11, 15, 10, 2, C.STEEL_3);
    b.rect(11, 20, 10, 2, C.STEEL_3);
  },

  titanium_bones(b) {
    b.rect(13, 5, 6, 22, C.STEEL_2);
    b.circle(12, 7, 3.5, C.STEEL_3);
    b.circle(20, 7, 3.5, C.STEEL_3);
    b.circle(12, 25, 3.5, C.STEEL_3);
    b.circle(20, 25, 3.5, C.STEEL_3);
    b.rect(15, 8, 2, 16, C.WHITE);
  },

  gorilla_arms(b) {
    b.bevel(6, 7, 20, 16, C.STEEL_1, C.STEEL_3, C.STEEL_0);
    b.rect(8, 9, 4, 5, '#fb923c');
    b.rect(14, 9, 4, 5, '#fb923c');
    b.rect(20, 9, 4, 5, '#fb923c');
    b.rect(9, 17, 14, 4, C.STEEL_0);
    b.rect(11, 18, 10, 2, '#facc15');
  },

  monowire_whip(b) {
    b.circle(12, 20, 6, C.STEEL_1);
    b.circle(12, 20, 3, '#f43f5e');
    b.line(15, 16, 24, 7, '#f43f5e', 2);
    b.line(24, 7, 18, 5, '#fb923c', 2);
    b.line(18, 5, 26, 13, C.WHITE, 1);
  },

  lynx_paws(b) {
    CYBER_DRAWERS.thruster_legs(b);
    b.rect(9, 12, 4, 11, '#a78bfa');
    b.rect(19, 12, 4, 11, '#a78bfa');
    b.rect(10, 22, 2, 3, C.WHITE);
    b.rect(20, 22, 2, 3, C.WHITE);
  },
};

export function hasCyberSprite32(key) {
  return Object.prototype.hasOwnProperty.call(CYBER_DRAWERS, key);
}

export function getCyberSprite32Canvas(key) {
  if (!hasCyberSprite32(key)) return null;
  if (cyberCanvasCache.has(key)) return cyberCanvasCache.get(key);
  if (typeof document === 'undefined') return null;

  const buf = new PixelBuf(32, 32);
  CYBER_DRAWERS[key](buf);
  buf.applyOutline(C.OUTLINE);
  const canvas = buf.toCanvas();
  cyberCanvasCache.set(key, canvas);
  return canvas;
}
