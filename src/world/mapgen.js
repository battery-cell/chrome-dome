// Procedural Multi-Layer Megacity Generator:
// Seamless N/S/E/W Street Gates, Rust Market Boulevard, Rust Undercity Night-Market,
// District Safe Outpost Clinics/Shops, Vertical Elevators & Scheduled NPC Spawns

import { TILES, getTileInfo } from './tiles.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT, getLayerName } from '../data/world.js';
import { ENEMY_TEMPLATES } from '../data/enemies.js';
import { getNpcsForSector, getNpcScheduleEntry } from '../data/npcs.js';
import { generateLootDrop, createConsumable } from '../data/items.js';
import { RNG } from '../engine/rng.js';

export const SECTOR_WIDTH = 56;
export const SECTOR_HEIGHT = 38;

export const GATE_MID_X = 27;
export const GATE_MID_Y = 18;

export function sectorKey(wx, wy, depth) {
  return `${wx},${wy},${depth}`;
}

export function instantiateNpc(npcDef, currentHour = 9) {
  const sched = getNpcScheduleEntry(npcDef, currentHour);
  return {
    uid: `npc_${npcDef.id}`,
    npcId: npcDef.id,
    name: npcDef.name,
    title: npcDef.title,
    role: npcDef.role,
    faction: npcDef.faction || 'free_runners',
    sprite: npcDef.sprite || 'npc_citizen',
    color: npcDef.color || '#22d3ee',
    specialty: npcDef.specialty || '',
    openHoursText: npcDef.openHoursText || '',
    isNpc: true,
    isAlly: true,
    x: sched.x,
    y: sched.y,
    fx: sched.x + 0.5,
    fy: sched.y + 0.5,
    targetX: sched.x,
    targetY: sched.y,
    activity: sched.activity,
    openForBusiness: !!sched.open,
    hp: 999,
    maxHp: 999,
    energy: 0,
    quickness: 85,
    desc: `${npcDef.title} (${npcDef.openHoursText})`,
  };
}

function carveBorderStreetGates({ wx, wy, width, height, setTile, getTile, props }) {
  const gateAnchors = [];
  // North gate -> (wx, wy - 1)
  if (wy > 0) {
    for (let dx = -1; dx <= 1; dx++) {
      setTile(GATE_MID_X + dx, 0, TILES.STREET_GATE);
      setTile(GATE_MID_X + dx, 1, TILES.FLOOR);
      setTile(GATE_MID_X + dx, 2, TILES.FLOOR);
    }
    gateAnchors.push({ x: GATE_MID_X, y: 2, dir: 'N' });
  }
  // South gate -> (wx, wy + 1)
  if (wy < WORLD_HEIGHT - 1) {
    for (let dx = -1; dx <= 1; dx++) {
      setTile(GATE_MID_X + dx, height - 1, TILES.STREET_GATE);
      setTile(GATE_MID_X + dx, height - 2, TILES.FLOOR);
      setTile(GATE_MID_X + dx, height - 3, TILES.FLOOR);
    }
    gateAnchors.push({ x: GATE_MID_X, y: height - 3, dir: 'S' });
  }
  // West gate -> (wx - 1, wy)
  if (wx > 0) {
    for (let dy = -1; dy <= 1; dy++) {
      setTile(0, GATE_MID_Y + dy, TILES.STREET_GATE);
      setTile(1, GATE_MID_Y + dy, TILES.FLOOR);
      setTile(2, GATE_MID_Y + dy, TILES.FLOOR);
    }
    gateAnchors.push({ x: 2, y: GATE_MID_Y, dir: 'W' });
  }
  // East gate -> (wx + 1, wy)
  if (wx < WORLD_WIDTH - 1) {
    for (let dy = -1; dy <= 1; dy++) {
      setTile(width - 1, GATE_MID_Y + dy, TILES.STREET_GATE);
      setTile(width - 2, GATE_MID_Y + dy, TILES.FLOOR);
      setTile(width - 3, GATE_MID_Y + dy, TILES.FLOOR);
    }
    gateAnchors.push({ x: width - 3, y: GATE_MID_Y, dir: 'E' });
  }
  return gateAnchors;
}

export function generateSector({ wx, wy, depth, district, seed, currentHour = 9 }) {
  const rng = new RNG(seed ^ (wx * 73856093) ^ (wy * 19349663) ^ (depth * 83492791));
  const biome = BIOMES[district.biomeId] || BIOMES.slums;
  const width = SECTOR_WIDTH;
  const height = SECTOR_HEIGHT;

  const tiles = new Uint8Array(width * height);
  const explored = new Uint8Array(width * height);
  const visible = new Uint8Array(width * height);
  const fireTurns = new Uint8Array(width * height);
  const items = [];
  const enemies = [];
  const npcs = [];
  const props = [];

  const setTile = (x, y, t) => {
    if (x >= 0 && x < width && y >= 0 && y < height) {
      tiles[y * width + x] = t;
    }
  };
  const getTile = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return TILES.WALL_NEON;
    return tiles[y * width + x];
  };

  // Spawn scheduled NPCs belonging to this exact (wx, wy, depth) layer!
  const sectorNpcDefs = getNpcsForSector(wx, wy, depth);
  for (const nd of sectorNpcDefs) {
    npcs.push(instantiateNpc(nd, currentHour));
  }

  // Crafted Civic Layer 1: Rust Market Street Boulevard (1,1,1)
  if (biome.id === 'hub' && depth === 1) {
    return buildRustMarketStreet({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile, getTile });
  }

  // Crafted Civic Layer 2: Rust Undercity Night-Market (1,1,2)
  if (biome.id === 'hub' && depth === 2) {
    return buildUndercityMarket({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile, getTile });
  }

  // EVERY District's Floor 1 (depth === 1) is a Living Street Floor with Vendors, Missions & Tower Breach Lift!
  if (depth === 1) {
    return buildDistrictStreetFloor({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile, getTile, rng });
  }

  // === ARCHITECTURAL MEGABLOCK TOWER FLOOR GENERATOR ===
  // Structured open central atrium spine, glass-walled gang suites & hab-apartments,
  // tactical breach doorways, cover crates, fuel/cryo canisters & Ascent Elevator Bank!
  tiles.fill(TILES.WALL);

  // Outer reinforced megablock exterior
  for (let x = 0; x < width; x++) {
    setTile(x, 0, TILES.WALL_NEON);
    setTile(x, height - 1, TILES.WALL_NEON);
  }
  for (let y = 0; y < height; y++) {
    setTile(0, y, TILES.WALL_NEON);
    setTile(width - 1, y, TILES.WALL_NEON);
  }

  const rooms = [];
  const hasVendorOutpost = sectorNpcDefs.length > 0;
  const isConduitSubdeck = biome.id === 'sewers';

  // 1. GRAND CENTRAL TOWER ATRIUM / CORRIDOR SPINE (5 tiles wide: y = 16..20, x = 2..53)
  for (let y = 16; y <= 20; y++) {
    for (let x = 2; x <= width - 3; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // Central North-South Cross-Hallway (3 tiles wide: x = 26..28, y = 2..35)
  for (let y = 2; y <= height - 3; y++) {
    for (let x = GATE_MID_X - 1; x <= GATE_MID_X + 1; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // West Breach Lobby (x = 3..10, y = 14..22)
  const entryRoom = { x: 3, y: 14, w: 8, h: 9, cx: 7, cy: 18, kind: 'lobby' };
  for (let y = entryRoom.y; y < entryRoom.y + entryRoom.h; y++) {
    for (let x = entryRoom.x; x < entryRoom.x + entryRoom.w; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }
  rooms.push(entryRoom);

  // East Ascent Elevator Foyer / Penthouse Vault (x = 45..52, y = 14..22)
  const farRoom = { x: 45, y: 14, w: 8, h: 9, cx: 49, cy: 18, kind: 'lift_bank' };
  for (let y = farRoom.y; y < farRoom.y + farRoom.h; y++) {
    for (let x = farRoom.x; x < farRoom.x + farRoom.w; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }
  // Glass security partition flanking the elevator bank entrance (smashable!)
  setTile(44, 15, TILES.GLASS_WALL);
  setTile(44, 16, TILES.GLASS_WALL);
  setTile(44, 20, TILES.GLASS_WALL);
  setTile(44, 21, TILES.GLASS_WALL);
  rooms.push(farRoom);

  // 2. SAFE VENDOR OUTPOST (NW Suite when district hosts named Ripperdoc / Gunrunner)
  let safeZoneBox = null;
  if (hasVendorOutpost) {
    safeZoneBox = { x: 4, y: 4, w: 16, h: 10, cx: 12, cy: 9, kind: 'outpost' };
    rooms.push(safeZoneBox);
    for (let y = safeZoneBox.y; y < safeZoneBox.y + safeZoneBox.h; y++) {
      for (let x = safeZoneBox.x; x < safeZoneBox.x + safeZoneBox.w; x++) {
        const edge =
          x === safeZoneBox.x ||
          x === safeZoneBox.x + safeZoneBox.w - 1 ||
          y === safeZoneBox.y ||
          y === safeZoneBox.y + safeZoneBox.h - 1;
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.FLOOR);
      }
    }
    // Wide open doorways facing South onto the main atrium & East onto cross-hall
    setTile(11, safeZoneBox.y + safeZoneBox.h - 1, TILES.DOOR_OPEN);
    setTile(12, safeZoneBox.y + safeZoneBox.h - 1, TILES.DOOR_OPEN);
    setTile(11, safeZoneBox.y + safeZoneBox.h, TILES.FLOOR);
    setTile(12, safeZoneBox.y + safeZoneBox.h, TILES.FLOOR);
    setTile(11, safeZoneBox.y + safeZoneBox.h + 1, TILES.FLOOR);
    setTile(12, safeZoneBox.y + safeZoneBox.h + 1, TILES.FLOOR);
    setTile(safeZoneBox.x + safeZoneBox.w - 1, 8, TILES.DOOR_OPEN);
    setTile(safeZoneBox.x + safeZoneBox.w - 1, 9, TILES.DOOR_OPEN);

    const names = sectorNpcDefs.map((n) => n.name.toUpperCase()).join(' & ');
    props.push({
      x: 12,
      y: 5,
      label: `${names} // SAFE OUTPOST`,
      color: sectorNpcDefs[0].color || '#22d3ee',
    });

    for (const nd of sectorNpcDefs) {
      if (nd.role === 'ripperdoc') setTile(9, 7, TILES.RIPPER_CHAIR);
      else if (nd.role === 'gunrunner') setTile(16, 7, TILES.SHOP_KIOSK);
    }
  }

  const isInsideSafeOutpost = (x, y) =>
    safeZoneBox &&
    x >= safeZoneBox.x &&
    x < safeZoneBox.x + safeZoneBox.w &&
    y >= safeZoneBox.y &&
    y < safeZoneBox.y + safeZoneBox.h;

  // 3. ARCHITECTURAL WING SUITES (North Wing y=3..13, South Wing y=23..34)
  // Partitioned into crisp apartments, gang dens, security suites, server bays & lounges!
  const suiteLabels = isConduitSubdeck
    ? ['COOLANT BAY', 'SERVER VAULT', 'PUMP STATION', 'DATA NODE', 'SUB-CONDUIT', 'RELAY DECK']
    : biome.id === 'foundry'
    ? ['ASSEMBLY BAY', 'MUNITIONS', 'SECURITY WING', 'SMELTER FLOOR', 'DRONE DOCK', 'FORGE OFFICE']
    : biome.id === 'spire'
    ? ['EXEC SUITE', 'SECURITY HUB', 'VIP LOUNGE', 'SERVER CORE', 'COMMAND DECK', 'VAULT FOYER']
    : ['GANG DEN', 'HAB-SUITE', 'DRUG LAB', 'STASH ROOM', 'NEON LOUNGE', 'CHOP SHOP'];

  const buildArchitecturalWing = (wingTop, wingBot, atriumEdgeY, startX, endX) => {
    const wingRooms = [];
    let curX = startX;
    let guard = 0;
    while (curX < endX - 6 && guard < 16) {
      guard++;
      const rem = endX - curX;
      const rw = rem <= 14 ? rem : rng.int(8, Math.min(12, rem - 7));
      const rx = curX;
      const ry = wingTop;
      const rh = wingBot - wingTop + 1;
      const room = {
        x: rx + 1,
        y: ry + 1,
        w: rw - 2,
        h: rh - 2,
        cx: rx + Math.floor(rw / 2),
        cy: ry + Math.floor(rh / 2),
        wing: atriumEdgeY > wingBot ? 'north' : 'south',
        label: rng.pick(suiteLabels),
      };

      // Carve clean suite interior
      for (let y = room.y; y < room.y + room.h; y++) {
        for (let x = room.x; x < room.x + room.w; x++) {
          setTile(x, y, TILES.FLOOR);
        }
      }

      // Atrium-facing storefront / observation wall: mix of breakable GLASS_WALL windows & doorway!
      const wallY = atriumEdgeY > wingBot ? wingBot : wingTop;
      const corridorGapY = atriumEdgeY > wingBot ? wingBot + 1 : wingTop - 1;
      const doorX = room.cx;
      for (let x = room.x; x < room.x + room.w; x++) {
        if (x === doorX || x === doorX - 1) {
          // Wide 2-tile breach doorway (occasional closed door or laser gate on 1st tile)
          const doorTile =
            x === doorX && rng.chance(0.32)
              ? biome.id === 'foundry' || biome.id === 'spire'
                ? rng.chance(0.35)
                  ? TILES.LASER_GATE
                  : TILES.DOOR_CLOSED
                : TILES.DOOR_CLOSED
              : TILES.FLOOR;
          setTile(x, wallY, doorTile);
          setTile(x, corridorGapY, TILES.FLOOR);
        } else if (x > room.x && x < room.x + room.w - 1) {
          // Smashable observation glass panes facing the central hallway!
          setTile(x, wallY, TILES.GLASS_WALL);
          setTile(x, corridorGapY, TILES.FLOOR);
        } else {
          // Structural neon corner pillar
          setTile(x, wallY, TILES.WALL_NEON);
          setTile(x, corridorGapY, TILES.FLOOR);
        }
      }

      // Interconnecting side doorway between adjacent suites for Hotline-Miami room-to-room flanking!
      if (wingRooms.length > 0 && rng.chance(0.75)) {
        const doorY = room.cy;
        setTile(rx, doorY, rng.chance(0.45) ? TILES.DOOR_CLOSED : TILES.FLOOR);
        setTile(rx, doorY + 1, TILES.FLOOR);
      }

      wingRooms.push(room);
      rooms.push(room);
      curX += rw - 1; // share clean 1-tile architectural partition wall!
    }
    return wingRooms;
  };

  // North-West Wing (skip if occupied by Safe Vendor Outpost)
  if (!hasVendorOutpost) {
    buildArchitecturalWing(3, 14, 16, 4, GATE_MID_X - 2);
  } else {
    // Open walkway connecting Safe Outpost East doors (x=19, y=8..9) straight to central cross-hall (x=26)
    for (let x = safeZoneBox.x + safeZoneBox.w; x <= GATE_MID_X - 1; x++) {
      setTile(x, 8, TILES.FLOOR);
      setTile(x, 9, TILES.FLOOR);
    }
  }
  // North-East Wing
  buildArchitecturalWing(3, 14, 16, GATE_MID_X + 2, width - 5);
  // South-West Wing
  buildArchitecturalWing(22, 34, 20, 4, GATE_MID_X - 2);
  // South-East Wing
  buildArchitecturalWing(22, 34, 20, GATE_MID_X + 2, width - 5);

  // Connect side cross-hall doors so East/West wings open cleanly into the central N-S cross-avenue
  for (const cy of [8, 9, 28, 29]) {
    if (!isInsideSafeOutpost(GATE_MID_X - 3, cy)) {
      setTile(GATE_MID_X - 3, cy, TILES.FLOOR);
      setTile(GATE_MID_X - 2, cy, TILES.FLOOR);
    }
    setTile(GATE_MID_X + 2, cy, TILES.FLOOR);
    setTile(GATE_MID_X + 3, cy, TILES.FLOOR);
  }

  // 4. SEAMLESS N/S/E/W STREET GATES ON FLOOR 1
  if (depth === 1) {
    carveBorderStreetGates({ wx, wy, width, height, setTile, getTile, props });
  }

  // 5. ARCHITECTURAL COVER, PILLARS, EXPLOSIVE CANISTERS & BIOME HAZARDS
  // Rhythmic neon atrium pillars + cover crates + fuel/cryo barrels along the central battle corridor!
  for (const px of [15, 22, 32, 39]) {
    setTile(px, 16, TILES.WALL_NEON);
    setTile(px, 20, TILES.WALL_NEON);
    if (rng.chance(0.65)) setTile(px + 1, 17, TILES.CRATE);
    if (rng.chance(0.65)) setTile(px - 1, 19, rng.chance(0.68) ? TILES.BARREL_FUEL : TILES.BARREL_CRYO);
  }

  const suiteRooms = rooms.filter((r) => r !== safeZoneBox && r !== entryRoom && r !== farRoom);
  for (const r of suiteRooms) {
    // Label a subset of suites cleanly so the tower reads like a real building!
    if (rng.chance(0.55)) {
      props.push({ x: r.cx, y: r.y, label: r.label, color: biome.accent || '#22d3ee' });
    }
    // Interior cover crates & explosive barrels placed for knockback bowling!
    const crateCount = rng.int(1, 3);
    for (let c = 0; c < crateCount; c++) {
      const cx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const cy = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (getTile(cx, cy) === TILES.FLOOR) setTile(cx, cy, TILES.CRATE);
    }
    if (rng.chance(0.72)) {
      const bx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const by = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (getTile(bx, by) === TILES.FLOOR) {
        setTile(bx, by, rng.chance(0.68) ? TILES.BARREL_FUEL : TILES.BARREL_CRYO);
      }
    }
    if (isConduitSubdeck || rng.chance(0.25)) {
      const liquid = isConduitSubdeck && rng.chance(0.55) ? TILES.ACID : TILES.WATER;
      const lx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const ly = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (rng.chance(0.5) && getTile(lx + dx, ly + dy) === TILES.FLOOR) {
            setTile(lx + dx, ly + dy, liquid);
          }
        }
      }
    }
  }

  // 6. ENTRY BREACH POINT & ASCENT ELEVATOR BANK
  const spawn = hasVendorOutpost ? { x: 12, y: 17 } : { x: entryRoom.cx, y: entryRoom.cy };
  setTile(spawn.x, spawn.y, depth === 1 ? TILES.FLOOR : TILES.STAIRS_UP);
  props.push({
    x: spawn.x,
    y: Math.max(2, spawn.y - 2),
    label: depth === 1 ? 'FL-01 // BREACH LOBBY' : `LIFT ↓ FL-0${depth - 1}`,
    color: '#34d399',
  });

  if (depth < biome.maxDepth) {
    setTile(farRoom.cx, farRoom.cy, TILES.STAIRS_DOWN);
    props.push({
      x: farRoom.cx,
      y: farRoom.y + 1,
      label: isConduitSubdeck ? `LIFT ↓ SUB-0${depth + 1}` : `TOWER LIFT ↑ FL-0${depth + 1}`,
      color: '#22d3ee',
    });
  } else {
    setTile(farRoom.cx, farRoom.cy, TILES.CHEST);
    props.push({
      x: farRoom.cx,
      y: farRoom.y + 1,
      label: 'PENTHOUSE VAULT',
      color: '#fbbf24',
    });
  }

  // Hackable Security Terminals & Loot Crates in suites
  const termRooms = rng.shuffle(suiteRooms.slice()).slice(0, 3);
  for (const r of termRooms) {
    const tx = r.x + 1;
    const ty = r.y + 1;
    if (getTile(tx, ty) === TILES.FLOOR) setTile(tx, ty, TILES.TERMINAL);
  }

  const chestRooms = rng.shuffle(suiteRooms.slice()).slice(0, rng.int(2, 4));
  for (const r of chestRooms) {
    const cx = Math.max(r.x + 1, r.x + r.w - 2);
    const cy = Math.max(r.y + 1, r.y + r.h - 2);
    if (getTile(cx, cy) === TILES.FLOOR) setTile(cx, cy, TILES.CHEST);
  }

  // 7. POPULATE TOWER WITH GANGOON SQUADS!
  const effectiveTier = Math.min(5, district.tier + (depth - 1));
  const enemyPool = biome.enemies.length ? biome.enemies : ['scav_punk'];

  const trySpawnEnemy = (ex, ey, forceTplId = null) => {
    if (getTile(ex, ey) !== TILES.FLOOR || isInsideSafeOutpost(ex, ey)) return false;
    if (Math.hypot(ex - spawn.x, ey - spawn.y) < 7) return false;
    if (enemies.some((en) => en.x === ex && en.y === ey)) return false;
    if (npcs.some((n) => n.x === ex && n.y === ey)) return false;
    const tplId = forceTplId || rng.pick(enemyPool);
    enemies.push(instantiateEnemy(tplId, ex, ey, depth, rng));
    return true;
  };

  // Squads holding each tower suite (1-3 gangoons per room)
  for (const r of suiteRooms) {
    const count = rng.int(1, 2) + (rng.chance(0.45 + depth * 0.1) ? 1 : 0);
    for (let e = 0; e < count; e++) {
      const ex = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const ey = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      trySpawnEnemy(ex, ey);
    }

    if (rng.chance(0.45)) {
      const ix = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const iy = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (getTile(ix, iy) === TILES.FLOOR) {
        const drops = generateLootDrop(rng, effectiveTier, false);
        for (const it of drops) items.push({ x: ix, y: iy, item: it });
      }
    }
  }

  // Patrol gangoons holding the central atrium corridor & Elevator Bank security detail!
  for (const [ax, ay] of [
    [19, 18], [26, 17], [34, 19], [41, 18], [47, 16], [47, 20],
  ]) {
    if (biome.corpHQ && (ax === 26 || ax === 47)) {
      // Corporate HQ heavily armored perimeter auto-turrets & reinforced plating!
      trySpawnEnemy(ax, ay, 'auto_turret');
    } else if (rng.chance(0.65)) {
      trySpawnEnemy(ax, ay);
    }
  }

  // Corporate HQ Fortress Reinforcement: heavier armor & shields scaling by floor depth
  if (biome.corpHQ) {
    for (const en of enemies) {
      if (en.faction === 'omnicorp' || en.tier >= 3) {
        en.baseAV = (en.baseAV || 6) + Math.min(3, Math.max(1, depth - 1));
        en.maxShield = (en.maxShield || 0) + 15 * Math.max(1, depth - 1);
        en.shield = en.maxShield;
      }
    }
  }

  // Boss spawn on Floor 2 of Boss Districts (guarding the Executive/Gang Penthouse Lift!)
  if (district.hasBoss && district.bossId && depth === 2) {
    const bx = Math.min(width - 2, farRoom.cx - 1);
    const by = farRoom.cy;
    setTile(bx, by, TILES.FLOOR);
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
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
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
    npcs,
    props,
    spawn,
    stairsDown: depth < biome.maxDepth ? { x: farRoom.cx, y: farRoom.cy } : null,
  };
}

// === DISTRICT STREET FLOOR (FLOOR 1 OF EVERY MAP — VENDORS, MISSIONS & TOWER BREACH LIFT!) ===
function buildDistrictStreetFloor({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile, getTile, rng }) {
  tiles.fill(TILES.WALL);

  // Outer neon street perimeter
  for (let x = 0; x < width; x++) {
    setTile(x, 0, TILES.WALL_NEON);
    setTile(x, height - 1, TILES.WALL_NEON);
  }
  for (let y = 0; y < height; y++) {
    setTile(0, y, TILES.WALL_NEON);
    setTile(width - 1, y, TILES.WALL_NEON);
  }

  // Open Neon Street Plaza & Sidewalks (x=4..51, y=4..33)
  for (let y = 4; y <= 33; y++) {
    for (let x = 4; x <= 51; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // Wide 5-tile Crossroad Boulevards reaching all N/S/E/W Street Gates!
  for (let y = 1; y < height - 1; y++) {
    for (let x = GATE_MID_X - 2; x <= GATE_MID_X + 2; x++) setTile(x, y, TILES.FLOOR);
  }
  for (let x = 1; x < width - 1; x++) {
    for (let y = GATE_MID_Y - 2; y <= GATE_MID_Y + 2; y++) setTile(x, y, TILES.FLOOR);
  }

  // Seamless N/S/E/W Street Gates
  carveBorderStreetGates({ wx, wy, width, height, setTile, getTile, props });

  const buildStorefront = (bx, by, bw, bh, doorSide) => {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const edge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.FLOOR);
      }
    }
    const mx = bx + Math.floor(bw / 2);
    if (doorSide === 'south') {
      setTile(mx - 1, by + bh - 1, TILES.DOOR_OPEN);
      setTile(mx, by + bh - 1, TILES.DOOR_OPEN);
    }
    if (doorSide === 'north') {
      setTile(mx - 1, by, TILES.DOOR_OPEN);
      setTile(mx, by, TILES.DOOR_OPEN);
    }
  };

  // Pick biome-appropriate fallback vendor templates for local street shops
  const fallbackRipperId = biome.id === 'spire' ? 'doc_architect' : biome.id === 'foundry' ? 'doc_butcher9' : biome.id === 'sewers' ? 'doc_kora' : 'doc_vex';
  const fallbackGunId = biome.id === 'spire' ? 'null_pointer' : biome.id === 'foundry' ? 'garrick_foundry' : biome.id === 'sewers' ? 'sable_ballistics' : 'kestrel_arms';

  const namedRipper = npcs.find((n) => n.role === 'ripperdoc');
  const namedGun = npcs.find((n) => n.role === 'gunrunner');
  const namedFixer = npcs.find((n) => n.role === 'fixer');

  // NW Storefront: Street Ripperdoc Clinic (sized 6..19 x 5..13 so named NPC coords 7..16, 8..11 fit inside!)
  buildStorefront(6, 5, 14, 9, 'south');
  setTile(12, 8, TILES.RIPPER_CHAIR);
  const ripperLabel = namedRipper ? `${namedRipper.name.toUpperCase()} // RIPPERDOC` : 'STREET RIPPERDOC CLINIC';
  props.push({ x: 13, y: 6, label: ripperLabel, color: namedRipper?.color || '#22d3ee' });

  if (!namedRipper) {
    const docNames = ['Doc Jin', 'Chrome-Saw', 'Med-Tech V', 'Dr. Soren', 'Doc Kazuo'];
    const dName = rng.pick(docNames);
    npcs.push({
      uid: `npc_local_ripper_${wx}_${wy}`,
      npcId: fallbackRipperId,
      localVendor: true,
      name: dName,
      title: `${district.name} Street Ripperdoc`,
      role: 'ripperdoc',
      faction: 'free_runners',
      sprite: 'npc_doc',
      color: '#22d3ee',
      specialty: 'District Cyberware Installation & Chrome Stock',
      openHoursText: '24/7 Street Clinic',
      isNpc: true,
      isAlly: true,
      x: 10,
      y: 9,
      fx: 10.5,
      fy: 9.5,
      targetX: 10,
      targetY: 9,
      activity: 'Running Street Surgical Chair',
      openForBusiness: true,
      hp: 999,
      maxHp: 999,
      energy: 0,
      quickness: 85,
      desc: `${dName} — Street Ripperdoc in ${district.name}.`,
    });
  }

  // NE Storefront: Street Arms Dealer & Contraband Fence
  buildStorefront(36, 5, 14, 9, 'south');
  setTile(43, 8, TILES.SHOP_KIOSK);
  const gunLabel = namedGun ? `${namedGun.name.toUpperCase()} // ARMS & FENCE` : 'ARMS DEALER // CONTRABAND FENCE';
  props.push({ x: 43, y: 6, label: gunLabel, color: namedGun?.color || '#fbbf24' });

  if (!namedGun) {
    const gunNames = ['Viktor Arms', 'Rico Surplus', 'Tasha Iron', 'Goro Ballistics', 'Mags Dealer'];
    const gName = rng.pick(gunNames);
    npcs.push({
      uid: `npc_local_gun_${wx}_${wy}`,
      npcId: fallbackGunId,
      localVendor: true,
      name: gName,
      title: `${district.name} Arms & Fence`,
      role: 'gunrunner',
      faction: 'free_runners',
      sprite: 'npc_vendor',
      color: '#fbbf24',
      specialty: 'Firearms, Shotguns, Ammo & Contraband Fencing',
      openHoursText: '24/7 Street Counter',
      isNpc: true,
      isAlly: true,
      x: 41,
      y: 9,
      fx: 41.5,
      fy: 9.5,
      targetX: 41,
      targetY: 9,
      activity: 'Dealing Firearms & Fencing Contraband',
      openForBusiness: true,
      hp: 999,
      maxHp: 999,
      energy: 0,
      quickness: 85,
      desc: `${gName} — Sells guns & buys stolen tower loot.`,
    });
  }

  // SW Storefront: District Mission Fixer & Bounty Board
  buildStorefront(6, 23, 14, 9, 'north');
  setTile(12, 26, TILES.FIXER_TERM);
  props.push({ x: 13, y: 31, label: 'MISSIONS & BOUNTY FIXER', color: '#f472b6' });

  if (!namedFixer) {
    const fixNames = ['Fixer Dex', 'Broker Vera', 'Handler Zero', 'Fixer Kael', 'Info-Broker Lin'];
    const fName = rng.pick(fixNames);
    npcs.push({
      uid: `npc_local_fixer_${wx}_${wy}`,
      npcId: 'fixer_nyx',
      localVendor: true,
      name: fName,
      title: `${district.name} Mission Fixer`,
      role: 'fixer',
      faction: 'free_runners',
      sprite: 'npc_fixer',
      color: '#f472b6',
      specialty: 'Tower Assault Missions, Bounties & Payouts',
      openHoursText: '24/7 Street Desk',
      isNpc: true,
      isAlly: true,
      x: 10,
      y: 26,
      fx: 10.5,
      fy: 26.5,
      targetX: 10,
      targetY: 26,
      activity: 'Posting Tower Contracts & Bounties',
      openForBusiness: true,
      hp: 999,
      maxHp: 999,
      energy: 0,
      quickness: 85,
      desc: `${fName} — Hands out tower contracts & bounty payouts.`,
    });
  }

  // SE Storefront: Gunsmith & Weapon Mod Bay
  buildStorefront(36, 23, 14, 9, 'north');
  setTile(43, 26, TILES.TINKER_BENCH);
  props.push({ x: 43, y: 31, label: 'GUNSMITH // WEAPON MODS', color: '#34d399' });
  npcs.push({
    uid: `npc_local_gunsmith_${wx}_${wy}`,
    npcId: 'mina_gunsmith',
    localVendor: true,
    name: 'Street Gunsmith',
    title: `${district.name} Weapon Mod Dealer`,
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_tinker',
    color: '#34d399',
    specialty: 'Weapon Mods, AP Sabot Cores & Armor Plates',
    openHoursText: '24/7 Mod Counter',
    isNpc: true,
    isAlly: true,
    x: 41,
    y: 26,
    fx: 41.5,
    fy: 26.5,
    targetX: 41,
    targetY: 26,
    activity: 'Selling Weapon & Armor Mods',
    openForBusiness: true,
    hp: 999,
    maxHp: 999,
    energy: 0,
    quickness: 85,
    desc: 'Stocks physical Weapon & Armor Mods (drag onto gear in [I] to attach).',
  });

  // Center-South Street Noodle Stand
  for (let x = 25; x <= 29; x++) setTile(x, 25, TILES.NOODLE_BAR);
  props.push({ x: 27, y: 24, label: 'STREET SYNTH-RAMEN (25€$)', color: '#fb923c' });
  npcs.push({
    uid: `npc_local_chef_${wx}_${wy}`,
    npcId: 'chef_riku',
    localVendor: true,
    name: 'Street Chef',
    title: 'Neon Noodle Stall',
    role: 'bartender',
    faction: 'free_runners',
    sprite: 'npc_chef',
    color: '#fb923c',
    specialty: 'Hot Synth-Ramen (Full Heal & Heat Flush)',
    openHoursText: '24/7 Noodle Stall',
    isNpc: true,
    isAlly: true,
    x: 27,
    y: 26,
    fx: 27.5,
    fy: 26.5,
    targetX: 27,
    targetY: 26,
    activity: 'Serving steaming synth-ramen',
    openForBusiness: true,
    hp: 999,
    maxHp: 999,
    energy: 0,
    quickness: 85,
    desc: 'Hot Synth-Ramen patches HP and flushes Heat before you breach the tower.',
  });

  // Prominent Center-North MEGABLOCK TOWER BREACH ELEVATOR!
  setTile(27, 14, TILES.STAIRS_DOWN);
  props.push({
    x: 27,
    y: 12,
    label: biome.corpHQ
      ? `ARMORED CORP HQ ↑ FL-02 [E] (AV 9–14 • ENDGAME)`
      : `TOWER BREACH ↑ FL-02 [E] (${district.hasBoss ? 'BOSS TOWER' : `TIER ${district.tier}`})`,
    color: biome.corpHQ ? '#ff3b5c' : biome.color || '#ff3b5c',
  });

  // Biome atmospheric street details (neon pillars, wet puddles / coolant channels)
  for (const [px, py] of [[22, 13], [32, 13], [22, 21], [32, 21]]) {
    setTile(px, py, TILES.WALL_NEON);
  }
  if (biome.id === 'sewers' || biome.id === 'slums') {
    for (const [wxp, wyp] of [[22, 15], [22, 16], [32, 15], [32, 16]]) {
      setTile(wxp, wyp, TILES.WATER);
    }
  }

  explored.fill(1);

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: district.tier,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    items,
    enemies,
    npcs,
    props,
    spawn: { x: 27, y: 18 },
    stairsDown: { x: 27, y: 14 },
  };
}

// === RUST MARKET BOULEVARD (1,1 — LAYER 1 STREET LEVEL) ===
function buildRustMarketStreet({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile, getTile }) {
  tiles.fill(TILES.WALL);

  // Outer perimeter neon walls
  for (let x = 0; x < width; x++) {
    setTile(x, 0, TILES.WALL_NEON);
    setTile(x, height - 1, TILES.WALL_NEON);
  }
  for (let y = 0; y < height; y++) {
    setTile(0, y, TILES.WALL_NEON);
    setTile(width - 1, y, TILES.WALL_NEON);
  }

  // Open sprawling city plaza + street blocks (x=4..51, y=4..33)
  for (let y = 4; y <= 33; y++) {
    for (let x = 4; x <= 51; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // Wide 5-tile Crossroad Boulevards reaching all 4 city edges!
  for (let y = 1; y < height - 1; y++) {
    for (let x = GATE_MID_X - 2; x <= GATE_MID_X + 2; x++) setTile(x, y, TILES.FLOOR);
  }
  for (let x = 1; x < width - 1; x++) {
    for (let y = GATE_MID_Y - 2; y <= GATE_MID_Y + 2; y++) setTile(x, y, TILES.FLOOR);
  }

  // Carve seamless N/S/E/W Street Gates!
  carveBorderStreetGates({ wx, wy, width, height, setTile, getTile, props });
  props.push({ x: GATE_MID_X, y: 2, label: '↑ NEON ALLEY (DR. KORA)', color: '#34d399' });
  props.push({ x: GATE_MID_X, y: height - 3, label: '↓ HOLO-STRIP (SABLE)', color: '#f472b6' });
  props.push({ x: 8, y: GATE_MID_Y - 3, label: '← SCRAPHEAP ROW', color: '#fb7185' });
  props.push({ x: width - 9, y: GATE_MID_Y - 3, label: 'CHROME BAZAAR →', color: '#fb7185' });

  const buildStorefront = (bx, by, bw, bh, doorSide) => {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const edge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.FLOOR);
      }
    }
    const mx = bx + Math.floor(bw / 2);
    if (doorSide === 'south') {
      setTile(mx - 1, by + bh - 1, TILES.DOOR_OPEN);
      setTile(mx, by + bh - 1, TILES.DOOR_OPEN);
    }
    if (doorSide === 'north') {
      setTile(mx - 1, by, TILES.DOOR_OPEN);
      setTile(mx, by, TILES.DOOR_OPEN);
    }
  };

  // NW: Doc Vex Street Ripperdoc Clinic
  buildStorefront(8, 6, 12, 9, 'south');
  setTile(12, 9, TILES.RIPPER_CHAIR);
  props.push({ x: 14, y: 7, label: 'DOC VEX // RIPPERDOC', color: '#22d3ee' });

  // NE: Kestrel Arms & Surplus
  buildStorefront(36, 6, 12, 9, 'south');
  setTile(43, 9, TILES.SHOP_KIOSK);
  props.push({ x: 42, y: 7, label: 'KESTREL // STREET ARMS', color: '#fbbf24' });

  // SW: Fixer Nyx Booth + Backroom Hab-Bunks
  buildStorefront(8, 22, 12, 9, 'north');
  setTile(12, 24, TILES.FIXER_TERM);
  props.push({ x: 14, y: 30, label: 'FIXER NYX // LOUNGE', color: '#f472b6' });

  // SE: Mina Chen Gunsmith & Weapon Mod Bay
  buildStorefront(36, 22, 12, 9, 'north');
  setTile(43, 24, TILES.TINKER_BENCH);
  props.push({ x: 42, y: 30, label: 'MINA // WEAPON MODS', color: '#34d399' });

  // Center-South: Open-Air NEON NOODLE BAR (where NPCs walk for meals!)
  for (let x = 25; x <= 29; x++) setTile(x, 23, TILES.NOODLE_BAR);
  props.push({ x: 27, y: 22, label: 'RIKU // NEON NOODLES', color: '#fb923c' });

  // Central Street Elevator Down -> Layer 2: Rust Undercity Night-Market!
  setTile(27, 15, TILES.STAIRS_DOWN);
  props.push({ x: 27, y: 13, label: 'LIFT ↓ UNDERCITY (L2)', color: '#c084fc' });

  // Decorative neon streetlamps/pillars along central square
  for (const [px, py] of [[22, 14], [32, 14], [22, 20], [32, 20]]) {
    setTile(px, py, TILES.WALL_NEON);
  }

  // Starter plaza drops
  items.push({ x: 25, y: 17, item: createConsumable('maxdoc') });
  items.push({ x: 29, y: 17, item: createConsumable('ammo_pack') });

  explored.fill(1);

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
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
    npcs,
    props,
    spawn: { x: 27, y: 18 },
    stairsDown: { x: 27, y: 15 },
  };
}

// === RUST UNDERCITY NIGHT-MARKET (1,1 — LAYER 2 BENEATH RUST MARKET!) ===
function buildUndercityMarket({ width, height, tiles, explored, visible, fireTurns, items, enemies, npcs, props, district, biome, wx, wy, depth, setTile }) {
  tiles.fill(TILES.WALL_NEON);

  // Carve subterranean neon-lit market cavern
  for (let y = 6; y <= 32; y++) {
    for (let x = 8; x <= 47; x++) {
      setTile(x, y, TILES.FLOOR);
    }
  }

  // Decorative subterranean coolant channels flanking the central walkway
  for (let y = 10; y <= 28; y++) {
    if (y !== 18 && y !== 19) {
      setTile(24, y, TILES.WATER);
      setTile(30, y, TILES.WATER);
    }
  }

  const buildAlcove = (bx, by, bw, bh, doorSide) => {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const edge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.FLOOR);
      }
    }
    const mx = bx + Math.floor(bw / 2);
    if (doorSide === 'south') {
      setTile(mx - 1, by + bh - 1, TILES.DOOR_OPEN);
      setTile(mx, by + bh - 1, TILES.DOOR_OPEN);
    }
    if (doorSide === 'east') {
      setTile(bx + bw - 1, by + Math.floor(bh / 2), TILES.DOOR_OPEN);
    }
    if (doorSide === 'west') {
      setTile(bx, by + Math.floor(bh / 2), TILES.DOOR_OPEN);
    }
  };

  // West Bay: The Architect (Black-ICE Quantum Ripperdoc)
  buildAlcove(10, 10, 11, 9, 'east');
  setTile(14, 13, TILES.RIPPER_CHAIR);
  props.push({ x: 15, y: 9, label: 'THE ARCHITECT // APEX CHROME', color: '#c084fc' });

  // East Bay: Null-Pointer (Midnight Black-Ops Gunrunner)
  buildAlcove(34, 10, 11, 9, 'west');
  setTile(41, 13, TILES.SHOP_KIOSK);
  props.push({ x: 39, y: 9, label: 'NULL-POINTER // BLACK-OPS ARMS', color: '#22d3ee' });

  // Elevators: UP to Rust Market Street (L1), DOWN to Deep Undercity Combat Tunnels (L3)!
  setTile(27, 15, TILES.STAIRS_UP);
  props.push({ x: 27, y: 13, label: 'LIFT ↑ RUST MARKET STREET', color: '#34d399' });

  setTile(27, 30, TILES.STAIRS_DOWN);
  props.push({ x: 27, y: 28, label: 'LIFT ↓ DEEP TUNNELS (L3)', color: '#fb7185' });

  explored.fill(1);

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: 2,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    items,
    enemies,
    npcs,
    props,
    spawn: { x: 27, y: 16 },
    stairsDown: { x: 27, y: 30 },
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
    fx: x + 0.5,
    fy: y + 0.5,
    vx: 0,
    vy: 0,
    rtAttackCd: 0.4 + rng.next() * 0.5,
    rtTelegraph: 0,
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
    statuses: {},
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
