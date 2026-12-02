// Procedural Sector Generator for Rust Market Hub and Cyberpunk Combat Districts

import { TILES, getTileInfo } from './tiles.js';
import { BIOMES } from '../data/world.js';
import { ENEMY_TEMPLATES } from '../data/enemies.js';
import { generateLootDrop, createConsumable } from '../data/items.js';
import { RNG } from '../engine/rng.js';

export const SECTOR_WIDTH = 56;
export const SECTOR_HEIGHT = 38;

export function sectorKey(wx, wy, depth) {
  return `${wx},${wy},${depth}`;
}

export function generateSector({ wx, wy, depth, district, seed }) {
  const rng = new RNG(seed ^ (wx * 73856093) ^ (wy * 19349663) ^ (depth * 83492791));
  const biome = BIOMES[district.biomeId] || BIOMES.slums;
  const width = SECTOR_WIDTH;
  const height = SECTOR_HEIGHT;

  const tiles = new Uint8Array(width * height);
  const explored = new Uint8Array(width * height);
  const visible = new Uint8Array(width * height);
  const fireTurns = new Uint8Array(width * height);
  const items = []; // { x, y, item }
  const enemies = [];
  const props = []; // Labels/markers for Hub NPCs

  const setTile = (x, y, t) => {
    if (x >= 0 && x < width && y >= 0 && y < height) {
      tiles[y * width + x] = t;
    }
  };
  const getTile = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return TILES.WALL_NEON;
    return tiles[y * width + x];
  };

  if (biome.safe) {
    return buildHubSector({ width, height, tiles, explored, visible, fireTurns, items, enemies, props, district, biome, wx, wy, depth, setTile, getTile });
  }

  // Fill with walls
  tiles.fill(TILES.WALL);

  // Outer indestructible neon border
  for (let x = 0; x < width; x++) {
    setTile(x, 0, TILES.WALL_NEON);
    setTile(x, height - 1, TILES.WALL_NEON);
  }
  for (let y = 0; y < height; y++) {
    setTile(0, y, TILES.WALL_NEON);
    setTile(width - 1, y, TILES.WALL_NEON);
  }

  // Carve rooms (urban blocks / cyber-halls)
  const rooms = [];
  const targetRooms = 13 + rng.int(0, 4);
  for (let attempt = 0; attempt < 90 && rooms.length < targetRooms; attempt++) {
    const rw = rng.int(5, 11);
    const rh = rng.int(5, 8);
    const rx = rng.int(2, width - rw - 3);
    const ry = rng.int(2, height - rh - 3);
    const overlaps = rooms.some(
      (r) => rx <= r.x + r.w + 1 && rx + rw + 1 >= r.x && ry <= r.y + r.h + 1 && ry + rh + 1 >= r.y
    );
    if (overlaps) continue;
    rooms.push({ x: rx, y: ry, w: rw, h: rh, cx: Math.floor(rx + rw / 2), cy: Math.floor(ry + rh / 2) });
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        setTile(x, y, TILES.FLOOR);
      }
    }
    // Add corner neon accent walls
    if (rng.chance(0.5)) {
      setTile(rx - 1, ry - 1, TILES.WALL_NEON);
      setTile(rx + rw, ry + rh, TILES.WALL_NEON);
    }
  }

  // Guarantee at least 2 rooms
  if (rooms.length < 2) {
    rooms.push({ x: 4, y: 4, w: 8, h: 6, cx: 8, cy: 7 });
    rooms.push({ x: 30, y: 20, w: 10, h: 7, cx: 35, cy: 23 });
    for (const r of rooms) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) setTile(x, y, TILES.FLOOR);
      }
    }
  }

  // Connect rooms in a spanning chain + extra loop corridors for tactical flanking!
  const carveCorridor = (x1, y1, x2, y2, wide = false) => {
    let x = x1;
    let y = y1;
    const horizFirst = rng.chance(0.5);
    const carvePoint = (cx, cy) => {
      if (cx <= 0 || cx >= width - 1 || cy <= 0 || cy >= height - 1) return;
      if (getTile(cx, cy) === TILES.WALL) setTile(cx, cy, TILES.FLOOR);
      if (wide && cx + 1 < width - 1 && getTile(cx + 1, cy) === TILES.WALL) setTile(cx + 1, cy, TILES.FLOOR);
    };
    if (horizFirst) {
      while (x !== x2) {
        carvePoint(x, y);
        x += x < x2 ? 1 : -1;
      }
      while (y !== y2) {
        carvePoint(x, y);
        y += y < y2 ? 1 : -1;
      }
    } else {
      while (y !== y2) {
        carvePoint(x, y);
        y += y < y2 ? 1 : -1;
      }
      while (x !== x2) {
        carvePoint(x, y);
        x += x < x2 ? 1 : -1;
      }
    }
    carvePoint(x2, y2);
  };

  for (let i = 1; i < rooms.length; i++) {
    carveCorridor(rooms[i - 1].cx, rooms[i - 1].cy, rooms[i].cx, rooms[i].cy, biome.id === 'slums' || biome.id === 'spire');
  }
  // Extra loop corridors
  for (let i = 0; i < Math.floor(rooms.length / 2); i++) {
    const a = rng.pick(rooms);
    const b = rng.pick(rooms);
    if (a !== b) carveCorridor(a.cx, a.cy, b.cx, b.cy, false);
  }

  // Place doors at 1-tile chokepoints between rooms & corridors
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (getTile(x, y) !== TILES.FLOOR) continue;
      const wallLR = !getTileInfo(getTile(x - 1, y)).walkable && !getTileInfo(getTile(x + 1, y)).walkable;
      const openUD = getTile(x, y - 1) === TILES.FLOOR && getTile(x, y + 1) === TILES.FLOOR;
      const wallUD = !getTileInfo(getTile(x, y - 1)).walkable && !getTileInfo(getTile(x, y + 1)).walkable;
      const openLR = getTile(x - 1, y) === TILES.FLOOR && getTile(x + 1, y) === TILES.FLOOR;
      if ((wallLR && openUD) || (wallUD && openLR)) {
        if (rng.chance(0.18)) {
          setTile(x, y, biome.id === 'foundry' || biome.id === 'spire' ? (rng.chance(0.32) ? TILES.LASER_GATE : TILES.DOOR_CLOSED) : TILES.DOOR_CLOSED);
        }
      }
    }
  }

  // Biome-specific environmental hazards (water pools, acid leaks, cargo cover, explosive barrels)
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    // Cover crates
    const crateCount = rng.int(1, 3);
    for (let c = 0; c < crateCount; c++) {
      const cx = rng.int(r.x + 1, r.x + r.w - 2);
      const cy = rng.int(r.y + 1, r.y + r.h - 2);
      if (getTile(cx, cy) === TILES.FLOOR) setTile(cx, cy, TILES.CRATE);
    }

    // Explosive barrels (great for tactical chain reactions!)
    if (rng.chance(0.65)) {
      const bx = rng.int(r.x + 1, r.x + r.w - 2);
      const by = rng.int(r.y + 1, r.y + r.h - 2);
      if (getTile(bx, by) === TILES.FLOOR) {
        setTile(bx, by, rng.chance(0.65) ? TILES.BARREL_FUEL : TILES.BARREL_CRYO);
      }
    }

    // Liquid puddles (Conductive water or Acid in sewers)
    if (biome.id === 'sewers' || rng.chance(0.35)) {
      const liquid = biome.id === 'sewers' && rng.chance(0.55) ? TILES.ACID : TILES.WATER;
      const lx = rng.int(r.x + 1, r.x + r.w - 2);
      const ly = rng.int(r.y + 1, r.y + r.h - 2);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (rng.chance(0.55) && getTile(lx + dx, ly + dy) === TILES.FLOOR) {
            setTile(lx + dx, ly + dy, liquid);
          }
        }
      }
    }
  }

  // Entry room = rooms[0], Boss/Stairs room = farthest room from rooms[0]
  const entryRoom = rooms[0];
  let farRoom = rooms[rooms.length - 1];
  let bestDist = -1;
  for (const r of rooms) {
    const d = Math.hypot(r.cx - entryRoom.cx, r.cy - entryRoom.cy);
    if (d > bestDist) {
      bestDist = d;
      farRoom = r;
    }
  }

  const spawn = { x: entryRoom.cx, y: entryRoom.cy };
  setTile(spawn.x, spawn.y, depth === 1 ? TILES.TRANSIT_PAD : TILES.STAIRS_UP);

  // Place stairs down if not maxDepth
  if (depth < biome.maxDepth) {
    setTile(farRoom.cx, farRoom.cy, TILES.STAIRS_DOWN);
  } else {
    // Deepest floor has a high-value cyber vault chest!
    setTile(farRoom.cx, farRoom.cy, TILES.CHEST);
  }

  // Place Hackable Data Terminals (2-3 per sector)
  const termRooms = rng.shuffle(rooms.slice(1)).slice(0, 3);
  for (const r of termRooms) {
    const tx = r.x + 1;
    const ty = r.y + 1;
    if (getTile(tx, ty) === TILES.FLOOR) setTile(tx, ty, TILES.TERMINAL);
  }

  // Place Loot Chests (2-4 per sector)
  const chestRooms = rng.shuffle(rooms.slice(1)).slice(0, rng.int(2, 4));
  for (const r of chestRooms) {
    const cx = r.x + r.w - 2;
    const cy = r.y + r.h - 2;
    if (getTile(cx, cy) === TILES.FLOOR) setTile(cx, cy, TILES.CHEST);
  }

  // Spawn enemies & floor loot in non-entry rooms
  const effectiveTier = Math.min(5, district.tier + (depth - 1));
  const enemyPool = biome.enemies.length ? biome.enemies : ['scav_punk'];

  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    const count = rng.int(1, 2) + (depth > 1 && rng.chance(0.4) ? 1 : 0);
    for (let e = 0; e < count; e++) {
      const ex = rng.int(r.x + 1, r.x + r.w - 2);
      const ey = rng.int(r.y + 1, r.y + r.h - 2);
      if (getTile(ex, ey) !== TILES.FLOOR) continue;
      if (enemies.some((en) => en.x === ex && en.y === ey)) continue;
      const tplId = rng.pick(enemyPool);
      enemies.push(instantiateEnemy(tplId, ex, ey, depth, rng));
    }

    // Loose floor loot
    if (rng.chance(0.45)) {
      const ix = rng.int(r.x + 1, r.x + r.w - 2);
      const iy = rng.int(r.y + 1, r.y + r.h - 2);
      if (getTile(ix, iy) === TILES.FLOOR) {
        const drops = generateLootDrop(rng, effectiveTier, false);
        for (const it of drops) {
          items.push({ x: ix, y: iy, item: it });
        }
      }
    }
  }

  // Spawn Sector Boss on Depth 2 of Boss Districts (or Depth 2 of Apex Penthouse)
  if (district.hasBoss && district.bossId && depth === 2) {
    const bx = Math.min(width - 2, farRoom.cx + 1);
    const by = farRoom.cy;
    setTile(bx, by, TILES.FLOOR);
    // Remove overlapping regular enemy if any
    const idx = enemies.findIndex((e) => e.x === bx && e.y === by);
    if (idx !== -1) enemies.splice(idx, 1);
    enemies.push(instantiateEnemy(district.bossId, bx, by, depth, rng));
  }

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    name: `${district.name} — Depth ${depth}`,
    tier: effectiveTier,
    safe: false,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    items,
    enemies,
    props,
    spawn,
    stairsDown: depth < biome.maxDepth ? { x: farRoom.cx, y: farRoom.cy } : null,
  };
}

function buildHubSector({ width, height, tiles, explored, visible, fireTurns, items, enemies, props, district, biome, wx, wy, depth, setTile }) {
  tiles.fill(TILES.WALL_NEON);

  // Carve spacious Rust Market underground plaza
  const x0 = 10;
  const y0 = 6;
  const x1 = 45;
  const y1 = 31;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // Build 4 distinctive neon booths around the central plaza
  const buildBooth = (bx, by, bw, bh, doorSide) => {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const edge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.FLOOR);
      }
    }
    if (doorSide === 'south') setTile(bx + Math.floor(bw / 2), by + bh - 1, TILES.DOOR_OPEN);
    if (doorSide === 'north') setTile(bx + Math.floor(bw / 2), by, TILES.DOOR_OPEN);
  };

  // NW: Doc Vex Ripperdoc Clinic
  buildBooth(13, 8, 9, 7, 'south');
  setTile(17, 11, TILES.RIPPER_CHAIR);
  props.push({ x: 17, y: 9, label: 'DOC VEX // RIPPERDOC', color: '#00f5ff' });

  // NE: Kestrel Black Market Arms
  buildBooth(33, 8, 9, 7, 'south');
  setTile(37, 11, TILES.SHOP_KIOSK);
  props.push({ x: 37, y: 9, label: 'KESTREL // ARMS & LOOT', color: '#ffb800' });

  // SW: Fixer Nyx Contract Board
  buildBooth(13, 22, 9, 7, 'north');
  setTile(17, 25, TILES.FIXER_TERM);
  props.push({ x: 17, y: 27, label: 'FIXER NYX // CONTRACTS', color: '#ff2a85' });

  // SE: Tinker Workbench
  buildBooth(33, 22, 9, 7, 'north');
  setTile(37, 25, TILES.TINKER_BENCH);
  props.push({ x: 37, y: 27, label: 'TINKER BENCH // MODS', color: '#39ff14' });

  // Decorative neon pillars & water fountain
  for (const [px, py] of [[24, 15], [30, 15], [24, 21], [30, 21]]) {
    setTile(px, py, TILES.WALL_NEON);
  }
  setTile(27, 18, TILES.TRANSIT_PAD);
  props.push({ x: 27, y: 16, label: 'MAG-TRANSIT PAD [M]', color: '#00f5ff' });

  // Starter freebies on the plaza
  items.push({ x: 25, y: 18, item: createConsumable('maxdoc') });
  items.push({ x: 29, y: 18, item: createConsumable('ammo_pack') });

  // Hub is pre-explored for clean navigation!
  explored.fill(1);

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    name: `${district.name} — Safe Hub`,
    tier: 1,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    items,
    enemies,
    props,
    spawn: { x: 27, y: 19 },
    stairsDown: null,
  };
}

export function instantiateEnemy(templateId, x, y, depth = 1, rng = new RNG(1)) {
  const tpl = ENEMY_TEMPLATES[templateId] || ENEMY_TEMPLATES.scav_punk;
  const depthScale = 1 + (depth - 1) * 0.18;
  const maxHp = Math.round(tpl.hp * depthScale);
  const maxShield = tpl.shield ? Math.round(tpl.shield * depthScale) : 0;

  return {
    uid: `en_${templateId}_${Math.random().toString(36).slice(2, 8)}`,
    templateId: tpl.id,
    name: tpl.name,
    faction: tpl.faction,
    tier: tpl.tier,
    isBoss: !!tpl.isBoss,
    isFinalBoss: !!tpl.isFinalBoss,
    isAlly: !!tpl.isAlly,
    isRobotic: !!tpl.isRobotic,
    hasCyberware: !!tpl.hasCyberware,
    immobile: !!tpl.immobile,
    glyph: tpl.glyph,
    sprite: tpl.sprite,
    color: tpl.color,
    x,
    y,
    hp: maxHp,
    maxHp,
    shield: maxShield,
    maxShield,
    shieldDelay: 0,
    baseAV: tpl.av,
    baseDV: tpl.dv,
    armorShredded: 0,
    quickness: tpl.qn || 100,
    energy: rng.int(0, 400),
    xp: tpl.xp || 30,
    eddies: tpl.eddies ? rng.int(tpl.eddies[0], tpl.eddies[1]) : 15,
    ai: tpl.ai || 'melee',
    range: tpl.range || 1,
    weapon: { ...tpl.weapon },
    stats: { STR: 16 + tpl.tier, AGI: 16 + tpl.tier, WIL: 14 + tpl.tier * 2 },
    statuses: {}, // { bleed, burn, empStun, hacked, blind }
    lastKnownTarget: null,
    alerted: false,
    desc: tpl.desc,
    getAV() {
      return Math.max(0, this.baseAV - (this.armorShredded || 0));
    },
    getDV() {
      if (this.statuses.empStun > 0) return Math.max(2, this.baseDV - 5);
      return this.baseDV;
    },
  };
}
