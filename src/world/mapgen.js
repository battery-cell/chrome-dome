// Procedural Multi-Layer Megacity Generator:
// Seamless N/S/E/W Street Gates, Rust Market Boulevard, Rust Undercity Night-Market,
// District Safe Outpost Clinics/Shops, Vertical Elevators & Scheduled NPC Spawns

import { TILES, getTileInfo } from './tiles.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT, getLayerName, getBuildingProfile } from '../data/world.js';
import { ENEMY_TEMPLATES } from '../data/enemies.js';
import { getNpcsForSector, getNpcScheduleEntry, getGuardProfile } from '../data/npcs.js';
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
    nonCombatant: npcDef.role === 'ripperdoc',
    hp: npcDef.role === 'ripperdoc' ? 120 : 140,
    maxHp: npcDef.role === 'ripperdoc' ? 120 : 140,
    baseAV: npcDef.role === 'ripperdoc' ? 3 : 4,
    baseDV: 7,
    energy: 0,
    quickness: 85,
    desc: `${npcDef.title} (${npcDef.openHoursText})`,
  };
}

function carveElevatorCab({ cx, cy, doorSide = 'south', role = 'main', id = 'elev_main', setTile, elevators }) {
  // 5x5 outer steel elevator shaft casing (cx-2..cx+2, cy-2..cy+2)
  for (let y = cy - 2; y <= cy + 2; y++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      const isEdge = x === cx - 2 || x === cx + 2 || y === cy - 2 || y === cy + 2;
      setTile(x, y, isEdge ? TILES.ELEVATOR_WALL : TILES.ELEVATOR_FLOOR);
    }
  }
  let doorX = cx;
  let doorY = cy + 2;
  let panelX = cx + 2;
  let panelY = cy;
  if (doorSide === 'south') {
    doorX = cx; doorY = cy + 2;
    panelX = cx + 2; panelY = cy;
  } else if (doorSide === 'north') {
    doorX = cx; doorY = cy - 2;
    panelX = cx + 2; panelY = cy;
  } else if (doorSide === 'east') {
    doorX = cx + 2; doorY = cy;
    panelX = cx; panelY = cy - 2;
  } else if (doorSide === 'west') {
    doorX = cx - 2; doorY = cy;
    panelX = cx; panelY = cy - 2;
  }
  setTile(doorX, doorY, TILES.ELEVATOR_DOOR);
  setTile(panelX, panelY, TILES.ELEVATOR_PANEL);

  const cab = {
    id,
    role,
    cx,
    cy,
    minX: cx - 1,
    maxX: cx + 1,
    minY: cy - 1,
    maxY: cy + 1,
    doorX,
    doorY,
    doorSide,
    panelX,
    panelY,
  };
  if (elevators) elevators.push(cab);
  return cab;
}

function buildRealStorefront({ bx, by, bw, bh, doorSide = 'south', setTile }) {
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      const isTop = y === by;
      const isBot = y === by + bh - 1;
      const isLeft = x === bx;
      const isRight = x === bx + bw - 1;
      const isCorner = (isTop || isBot) && (isLeft || isRight);
      const isFront = (doorSide === 'south' && isBot) || (doorSide === 'north' && isTop);

      if (isCorner) {
        setTile(x, y, TILES.WALL_NEON);
      } else if (isFront) {
        setTile(x, y, TILES.GLASS_WALL);
      } else if (isTop || isBot || isLeft || isRight) {
        setTile(x, y, TILES.BUILDING_WALL);
      } else {
        setTile(x, y, TILES.BUILDING_FLOOR);
      }
    }
  }
  const mx = bx + Math.floor(bw / 2);
  if (doorSide === 'south') {
    setTile(mx - 1, by + bh - 1, TILES.DOOR_OPEN);
    setTile(mx, by + bh - 1, TILES.DOOR_OPEN);
  } else if (doorSide === 'north') {
    setTile(mx - 1, by, TILES.DOOR_OPEN);
    setTile(mx, by, TILES.DOOR_OPEN);
  }
}

// Procedural Faction NPC Generators (unique randomized NPCs per megabuilding belonging to its controlling faction!)
const FACTION_NPC_POOLS = {
  free_runners: {
    firstNames: ['Jax', 'Mika', 'Rico', 'Tessa', 'Kade', 'Yuki', 'Dante', 'Sora', 'Bram', 'Nola'],
    callsigns: ['Wire', 'Spark', 'Rust', 'Bolt', 'Patch', 'Drift', 'Relay', 'Kilo', 'Flux', 'Grime'],
    guardTitles: ['Market Watch Officer', 'Free-Runner Sentry', 'Plaza Peacekeeper'],
    ambientRoles: [
      { title: 'Data-Courier', activity: 'Checking transit manifests', bark: 'Keep your iron cool in Rust territory, choom.' },
      { title: 'Street Tinker', activity: 'Soldering salvaged servo-coils', bark: 'Need cooling mesh? Heat melts chrome fast out here.' },
      { title: 'Undercity Scout', activity: 'Scanning lift telemetry', bark: 'Word is the Ripperdocs lock down tight if shooting starts.' },
    ],
    color: '#34d399',
    sprite: 'npc_guard_gang',
    ambientSprite: 'npc_vendor',
    enemyTpl: 'scav_gunner',
  },
  syndicate: {
    firstNames: ['Kenji', 'Aoi', 'Ren', 'Hana', 'Takeshi', 'Suki', 'Ryo', 'Mei', 'Jiro', 'Kira'],
    callsigns: ['Kuro', 'Kaze', 'Viper', 'Hoshi', 'Tora', 'Shiro', 'Oni', 'Kiri', 'Sable', 'Yami'],
    guardTitles: ['Syndicate Oyabun Guard', 'Neon Ronin Doorman', 'Clan Enforcer'],
    ambientRoles: [
      { title: 'Syndicate Bookie', activity: 'Running holo-pit odds', bark: 'Respect the Clan and the tower lifts stay open for you.' },
      { title: 'Chrome Ronin', activity: 'Honing a monomolecular edge', bark: 'Start blood in Syndicate halls and every blade answers.' },
      { title: 'Clan Courier', activity: 'Encrypting syndicate ledgers', bark: 'Our fixers remember friends... and traitors.' },
    ],
    color: '#ff2a85',
    sprite: 'npc_guard_gang',
    ambientSprite: 'npc_fixer',
    enemyTpl: 'street_ronin',
  },
  scavs: {
    firstNames: ['Grit', 'Chopper', 'Ratz', 'Slag', 'Vexx', 'Knuckle', 'Skiv', 'Maggot', 'Brick', 'Rivet'],
    callsigns: ['Saw', 'Jaw', 'Scrap', 'Hook', 'Rust', 'Fang', 'Rip', 'Cinder', 'Nail', 'Grind'],
    guardTitles: ['Scav Block Bruiser', 'Chop-Shop Bouncer', 'Scrap-Gate Thug'],
    ambientRoles: [
      { title: 'Chrome Stripper', activity: 'Sorting bloody cyber-parts', bark: 'Nice implants... hope you plan on keepin\' \'em.' },
      { title: 'Scav Lookout', activity: 'Puffing synth-smoke by the lobby', bark: 'Touch one of ours and the whole block jumps you.' },
      { title: 'Junk Peddler', activity: 'Prying copper out of a drone', bark: 'You neutral with the Scavs? Go on up then.' },
    ],
    color: '#fb7185',
    sprite: 'npc_guard_gang',
    ambientSprite: 'npc_vendor',
    enemyTpl: 'scav_breacher',
  },
  rogue_ai: {
    firstNames: ['Node', 'Proxy', 'Daemon', 'Shell', 'Cipher', 'Pulse', 'Echo', 'Vector', 'Null', 'Trace'],
    callsigns: ['0x4A', '7-Beta', 'K9', 'V0ID', '33-X', 'M4', 'HEX', '99', 'SYN', 'ACK'],
    guardTitles: ['Sub-Deck Proxy Sentry', 'Conduit Firewall Unit', 'Autonomous Gate-Shell'],
    ambientRoles: [
      { title: 'Conduit Drone-Tech', activity: 'Debugging submerged relays', bark: 'SIGNAL VERIFIED. AVOID HOSTILE PACKETS.' },
      { title: 'Net-Link Proxy', activity: 'Syncing with the Abyssal Core', bark: 'COMBAT DETECTED = IMMEDIATE COUNTER-INTRUSION.' },
      { title: 'Cryo-Pump Monitor', activity: 'Balancing coolant pressure', bark: 'THERMAL VARIANCE LOGGED. PROCEED PEACEFULLY.' },
    ],
    color: '#a3e635',
    sprite: 'npc_guard_gang',
    ambientSprite: 'npc_fixer',
    enemyTpl: 'net_witch',
  },
  omnicorp: {
    firstNames: ['Officer Vance', 'Sgt. Krell', 'Agent Mercer', 'Lt. Thorne', 'Spec. Hale', 'Cmdr. Novak', 'Warden Cross', 'Ensign Vale', 'Capt. Rook', 'Agent Solis'],
    callsigns: ['Aegis-1', 'Titan-4', 'Citadel-7', 'Vector-2', 'Spear-9', 'Bastion-3', 'Apex-6', 'Iron-5', 'Vanguard-8', 'Sigma-0'],
    guardTitles: ['OmniCorp Gate-Officer', 'Armored Perimeter Trooper', 'Citadel Security Detail'],
    ambientRoles: [
      { title: 'Corporate Auditor', activity: 'Reviewing compliance biometrics', bark: 'Authorized OmniCorp affiliates may access all floors.' },
      { title: 'Mil-Spec Technician', activity: 'Calibrating ceramic armor plates', bark: 'Discharge a weapon here and Security terminates on sight.' },
      { title: 'Exec Liaison', activity: 'Dictating Spire directives', bark: 'OmniCorp remembers who respects corporate property.' },
    ],
    color: '#33bbff',
    sprite: 'npc_guard_corp',
    ambientSprite: 'npc_vendor',
    enemyTpl: 'corp_enforcer',
  },
};

function createEntranceGuard({ x, y, clearedX = null, clearedY = null, wx, wy, biome, district, building, rng, slotIndex = 0 }) {
  const ownerFaction = building.ownerFaction || district?.ownerFaction || (biome.corpHQ ? 'omnicorp' : biome.id === 'hub' ? 'free_runners' : 'scavs');
  const pool = FACTION_NPC_POOLS[ownerFaction] || FACTION_NPC_POOLS.scavs;
  const prof = getGuardProfile(biome.id);
  const first = rng.pick(pool.firstNames);
  const tag = rng.pick(pool.callsigns);
  const name = ownerFaction === 'omnicorp' || ownerFaction === 'rogue_ai' ? `${first} [${tag}]` : `${first} "${tag}"`;
  const title = rng.pick(pool.guardTitles);
  const tier = district?.tier || biome.tier || 1;
  const bribeCost = prof.bribeBase + Math.max(0, tier - 1) * 10;
  return {
    uid: `npc_guard_${wx}_${wy}_${slotIndex}`,
    npcId: `guard_${biome.id}`,
    isGuard: true,
    guardBiome: biome.id,
    buildingName: building.buildingName,
    buildingType: building.buildingType,
    name,
    title,
    factionLabel: building.guardFaction || prof.factionLabel,
    role: 'guard',
    faction: ownerFaction,
    combatTemplate: pool.enemyTpl,
    sprite: pool.sprite || prof.sprite,
    color: pool.color || prof.color,
    specialty: `${building.buildingName} Entrance Security`,
    openHoursText: '24/7 Watch Duty',
    isNpc: true,
    isAlly: false,
    x,
    y,
    fx: x + 0.5,
    fy: y + 0.5,
    homeX: x,
    homeY: y,
    clearedX: clearedX ?? (slotIndex === 0 ? x - 2 : x + 2),
    clearedY: clearedY ?? y,
    targetX: x,
    targetY: y,
    activity: `Guarding ${building.buildingName} Entrance`,
    openForBusiness: true,
    cleared: false,
    warningLevel: 0,
    barkCooldown: 0,
    speechText: '',
    speechTimer: 0,
    bribeCost,
    intimidateReq: 15 + tier,
    hp: 55 + tier * 20,
    maxHp: 55 + tier * 20,
    baseAV: 3 + tier * 2,
    baseDV: 8,
    energy: 0,
    quickness: 95,
    desc: `${name} — ${title} (${building.guardFaction}) stationed at ${building.buildingName}.`,
  };
}

function createFactionAmbientNpc({ x, y, wx, wy, district, building, rng, slotIndex = 0 }) {
  const ownerFaction = building.ownerFaction || district?.ownerFaction || 'scavs';
  const pool = FACTION_NPC_POOLS[ownerFaction] || FACTION_NPC_POOLS.scavs;
  const roleInfo = rng.pick(pool.ambientRoles);
  const first = rng.pick(pool.firstNames);
  const tag = rng.pick(pool.callsigns);
  const name = ownerFaction === 'omnicorp' || ownerFaction === 'rogue_ai' ? `${first} (${tag})` : `${first} "${tag}"`;
  const tier = district?.tier || 1;
  return {
    uid: `npc_faction_${wx}_${wy}_${slotIndex}`,
    npcId: `faction_ambient_${ownerFaction}`,
    isFactionNpc: true,
    name,
    title: `${building.guardFaction} ${roleInfo.title}`,
    role: 'ambient',
    faction: ownerFaction,
    combatTemplate: pool.enemyTpl,
    sprite: pool.ambientSprite || 'npc_vendor',
    color: pool.color,
    specialty: `${building.guardFaction} Local Personnel`,
    openHoursText: 'On Duty',
    isNpc: true,
    isAlly: false,
    x,
    y,
    fx: x + 0.5,
    fy: y + 0.5,
    homeX: x,
    homeY: y,
    targetX: x,
    targetY: y,
    activity: roleInfo.activity,
    openForBusiness: true,
    ambientBark: roleInfo.bark,
    speechText: '',
    speechTimer: 0,
    hp: 40 + tier * 15,
    maxHp: 40 + tier * 15,
    baseAV: 2 + tier,
    baseDV: 7,
    energy: 0,
    quickness: 90,
    desc: `${name} — ${building.guardFaction} ${roleInfo.title} stationed around ${building.buildingName}.`,
  };
}

function buildMainStreetBuilding({ wx, wy, district, biome, building, setTile, props, elevators, npcs, rng }) {
  // Real Multi-Story Building Footprint on Street Level: x = 21..33 (13w), y = 4..14 (11h)
  const bx = 21;
  const by = 4;
  const bw = 13;
  const bh = 11;

  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      const isTop = y === by;
      const isBot = y === by + bh - 1;
      const isLeft = x === bx;
      const isRight = x === bx + bw - 1;
      const isCorner = (isTop || isBot) && (isLeft || isRight);
      if (isCorner) {
        setTile(x, y, TILES.WALL_NEON);
      } else if (isTop || isLeft || isRight) {
        setTile(x, y, TILES.BUILDING_WALL);
      } else if (isBot) {
        // Street-facing building facade: armored glass lobby windows + 2-tile central entrance guarded directly by Security!
        if (x === 26 || x === 27) setTile(x, y, TILES.DOOR_OPEN);
        else if (x === 23 || x === 24 || x === 30 || x === 31) setTile(x, y, TILES.GLASS_WALL);
        else setTile(x, y, TILES.BUILDING_WALL);
      } else {
        setTile(x, y, TILES.BUILDING_FLOOR);
      }
    }
  }

  // Interior Ground-Floor Lobby furnishings (Security / Reception Desk + architectural pillars)
  setTile(23, 11, TILES.SECURITY_DESK);
  setTile(24, 11, TILES.SECURITY_DESK);
  setTile(31, 11, TILES.WALL_NEON);
  setTile(23, 8, TILES.WALL_NEON);
  setTile(31, 8, TILES.WALL_NEON);

  // Enclosed 3x3 Main Building Elevator Cab at rear of lobby (interior x=26..28, y=6..8; door at 27,9!)
  const cab = carveElevatorCab({
    cx: 27,
    cy: 7,
    doorSide: 'south',
    role: 'main',
    id: 'elev_lobby',
    setTile,
    elevators,
  });

  // Exterior neon awning/marquee label & interior elevator directory label
  const layerRange = building.goesDown
    ? `FL-01 ↔ B${building.maxDepth - 1}`
    : `FL-01 ↔ FL-0${building.maxDepth}`;
  const headerTag = building.corpHQ
    ? `${building.buildingName.toUpperCase()} (${layerRange} • AV 9–14)`
    : `${building.buildingName.toUpperCase()} (${layerRange}${district?.hasBoss ? ' • BOSS' : ''})`;
  props.push({ x: 27, y: 13, label: headerTag, color: building.color });
  props.push({ x: 27, y: 5, label: `ELEVATOR CAB [E]`, color: '#22d3ee' });

  // Station 2 randomized Faction Entrance Guards directly in front of the megabuilding door
  npcs.push(createEntranceGuard({ x: 26, y: 15, clearedX: 24, clearedY: 15, wx, wy, biome, district, building, rng, slotIndex: 0 }));
  npcs.push(createEntranceGuard({ x: 27, y: 15, clearedX: 29, clearedY: 15, wx, wy, biome, district, building, rng, slotIndex: 1 }));

  // Plus 2 randomized ambient faction personnel hanging around the megabuilding plaza/lobby!
  const ambientSpots = [
    { x: 22, y: 16 },
    { x: 32, y: 16 },
    { x: 25, y: 12 },
    { x: 30, y: 10 },
  ];
  const s0 = rng.pick(ambientSpots.slice(0, 2));
  const s1 = rng.pick(ambientSpots.slice(2, 4));
  npcs.push(createFactionAmbientNpc({ x: s0.x, y: s0.y, wx, wy, district, building, rng, slotIndex: 0 }));
  npcs.push(createFactionAmbientNpc({ x: s1.x, y: s1.y, wx, wy, district, building, rng, slotIndex: 1 }));

  return {
    bounds: { x: bx, y: by, w: bw, h: bh, doorY: by + bh - 1, doorXMin: 26, doorXMax: 27 },
    cab,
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
  const building = getBuildingProfile(district, biome);
  const width = SECTOR_WIDTH;
  const height = SECTOR_HEIGHT;

  const tiles = new Uint8Array(width * height);
  const explored = new Uint8Array(width * height);
  const visible = new Uint8Array(width * height);
  const fireTurns = new Uint8Array(width * height);
  const gore = [];
  const items = [];
  const enemies = [];
  const npcs = [];
  const props = [];
  const elevators = [];

  const setTile = (x, y, t) => {
    if (x >= 0 && x < width && y >= 0 && y < height) {
      tiles[y * width + x] = t;
    }
  };
  const getTile = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return TILES.WALL_NEON;
    return tiles[y * width + x];
  };
  const isOpenFloor = (t) => t === TILES.FLOOR || t === TILES.BUILDING_FLOOR;

  // Spawn scheduled NPCs belonging to this exact (wx, wy, depth) layer!
  const sectorNpcDefs = getNpcsForSector(wx, wy, depth);
  for (const nd of sectorNpcDefs) {
    npcs.push(instantiateNpc(nd, currentHour));
  }

  // Crafted Civic Layer 1: Rust Market Street Boulevard (1,1,1)
  if (biome.id === 'hub' && depth === 1) {
    return buildRustMarketStreet({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile, getTile, rng });
  }

  // Crafted Civic Layer 2: Rust Undercity Night-Market (1,1,2)
  if (biome.id === 'hub' && depth === 2) {
    return buildUndercityMarket({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile });
  }

  // EVERY District's Floor 1 (depth === 1) is a Living Street Floor with Real Buildings, Guards & Elevators!
  if (depth === 1) {
    return buildDistrictStreetFloor({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile, getTile, rng });
  }

  // === MULTI-LAYER ARCHITECTURAL BUILDING FLOOR GENERATOR (FL-02, FL-03, FL-04 / B1..B3) ===
  tiles.fill(TILES.BUILDING_WALL);

  const isTopLayer = depth >= biome.maxDepth;
  const isConduitSubdeck = biome.id === 'sewers' || biome.id === 'hub';

  // Outer armored building perimeter (with panoramic skyline glass on top Penthouse layers!)
  for (let x = 0; x < width; x++) {
    const isWindow = isTopLayer && !isConduitSubdeck && x >= 8 && x <= width - 9 && x % 4 !== 0;
    setTile(x, 0, isWindow ? TILES.GLASS_WALL : TILES.BUILDING_WALL);
    setTile(x, height - 1, isWindow ? TILES.GLASS_WALL : TILES.BUILDING_WALL);
  }
  for (let y = 0; y < height; y++) {
    setTile(0, y, TILES.BUILDING_WALL);
    setTile(width - 1, y, TILES.BUILDING_WALL);
  }

  const rooms = [];
  const hasVendorOutpost = sectorNpcDefs.length > 0;

  // 1. GRAND CENTRAL BUILDING CORRIDOR SPINE (5 tiles wide: y = 16..20, x = 5..50)
  for (let y = 16; y <= 20; y++) {
    for (let x = 5; x <= width - 6; x++) {
      setTile(x, y, TILES.BUILDING_FLOOR);
    }
  }

  // Central North-South Cross-Hallway (3 tiles wide: x = 26..28, y = 2..35)
  for (let y = 2; y <= height - 3; y++) {
    for (let x = GATE_MID_X - 1; x <= GATE_MID_X + 1; x++) {
      setTile(x, y, TILES.BUILDING_FLOOR);
    }
  }

  // West Main Elevator Foyer / Floor Lobby (x = 5..12, y = 14..22)
  const entryRoom = { x: 5, y: 14, w: 8, h: 9, cx: 8, cy: 18, kind: 'lobby' };
  for (let y = entryRoom.y; y < entryRoom.y + entryRoom.h; y++) {
    for (let x = entryRoom.x; x < entryRoom.x + entryRoom.w; x++) {
      setTile(x, y, TILES.BUILDING_FLOOR);
    }
  }
  // Layer 2 Security Mezzanine gets a lobby reception / security desk flanking the arrival foyer!
  if (depth === 2) {
    setTile(8, 15, TILES.SECURITY_DESK);
    setTile(9, 15, TILES.SECURITY_DESK);
  }
  rooms.push(entryRoom);

  // East Express Elevator Foyer / Penthouse Vault (x = 43..50, y = 14..22)
  const farRoom = { x: 43, y: 14, w: 8, h: 9, cx: 47, cy: 18, kind: 'lift_bank' };
  for (let y = farRoom.y; y < farRoom.y + farRoom.h; y++) {
    for (let x = farRoom.x; x < farRoom.x + farRoom.w; x++) {
      setTile(x, y, TILES.BUILDING_FLOOR);
    }
  }
  // Glass security partition flanking the east foyer entrance (smashable!)
  setTile(43, 15, TILES.GLASS_WALL);
  setTile(43, 16, TILES.GLASS_WALL);
  setTile(43, 20, TILES.GLASS_WALL);
  setTile(43, 21, TILES.GLASS_WALL);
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
        setTile(x, y, edge ? TILES.GLASS_WALL : TILES.BUILDING_FLOOR);
      }
    }
    setTile(11, safeZoneBox.y + safeZoneBox.h - 1, TILES.DOOR_OPEN);
    setTile(12, safeZoneBox.y + safeZoneBox.h - 1, TILES.DOOR_OPEN);
    setTile(11, safeZoneBox.y + safeZoneBox.h, TILES.BUILDING_FLOOR);
    setTile(12, safeZoneBox.y + safeZoneBox.h, TILES.BUILDING_FLOOR);
    setTile(11, safeZoneBox.y + safeZoneBox.h + 1, TILES.BUILDING_FLOOR);
    setTile(12, safeZoneBox.y + safeZoneBox.h + 1, TILES.BUILDING_FLOOR);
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

  // 3. LAYER-SPECIFIC ARCHITECTURAL WING SUITES (North Wing y=3..14, South Wing y=22..34)
  const suiteLabels = isConduitSubdeck
    ? depth >= 4
      ? ['CRYPT CORE', 'AI NEXUS', 'VAULT NODE', 'DEEP RELAY', 'SEALED ARCHIVE']
      : ['COOLANT BAY', 'SERVER VAULT', 'PUMP STATION', 'DATA NODE', 'SUB-CONDUIT', 'RELAY DECK']
    : biome.id === 'foundry'
    ? depth === 2
      ? ['SECURITY CHECK', 'BADGE OFFICE', 'ASSEMBLY BAY', 'DRONE DOCK', 'GUARD ROOM']
      : depth === 3
      ? ['MUNITIONS LAB', 'R&D TESTING', 'SMELTER FLOOR', 'ALLOY PRESS', 'FORGE OFFICE']
      : ['OVERSEER SUITE', 'BOARDROOM', 'EXEC VAULT', 'COMMAND DECK', 'ARMORY']
    : biome.id === 'spire'
    ? depth === 2
      ? ['SECURITY HUB', 'SCANNER DECK', 'ARMORY BAY', 'DISPATCH', 'CHECKPOINT']
      : depth === 3
      ? ['EXEC SUITE', 'VIP LOUNGE', 'SERVER CORE', 'ATRIUM OFFICE', 'BLACK-ICE LAB']
      : ['APEX THRONE', 'SKYLINE SUITE', 'CROWN VAULT', 'COMMAND DECK', 'PENTHOUSE']
    : depth === 2
    ? ['SECURITY LOBBY', 'GUARD ROOM', 'STASH ROOM', 'CHECKPOINT', 'MAILROOM']
    : depth === 3
    ? ['HAB-SUITE', 'GANG DEN', 'DRUG LAB', 'CHOP SHOP', 'NEON LOUNGE', 'APARTMENT']
    : ['BOSS SUITE', 'SKYLINE LOUNGE', 'PENTHOUSE DEN', 'ARMORY VAULT', 'VIP ROOM'];

  const buildArchitecturalWing = (wingTop, wingBot, atriumEdgeY, startX, endX) => {
    const wingRooms = [];
    let curX = startX;
    let guard = 0;
    while (curX < endX - 6 && guard < 16) {
      guard++;
      const rem = endX - curX;
      // Layer 3 Hab-Blocks have slightly tighter modular apartments; Top Penthouse has wider suites!
      const minW = depth === 3 ? 7 : depth >= 4 ? 10 : 8;
      const maxW = depth === 3 ? 10 : depth >= 4 ? 14 : 12;
      const rw = rem <= maxW + 2 ? rem : rng.int(minW, Math.min(maxW, rem - 7));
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

      // Carve clean suite interior with polished building floor
      for (let y = room.y; y < room.y + room.h; y++) {
        for (let x = room.x; x < room.x + room.w; x++) {
          setTile(x, y, TILES.BUILDING_FLOOR);
        }
      }

      // Atrium-facing storefront / observation wall: mix of breakable GLASS_WALL windows & doorway!
      const wallY = atriumEdgeY > wingBot ? wingBot : wingTop;
      const corridorGapY = atriumEdgeY > wingBot ? wingBot + 1 : wingTop - 1;
      const doorX = room.cx;
      for (let x = room.x; x < room.x + room.w; x++) {
        if (x === doorX || x === doorX - 1) {
          const doorTile =
            x === doorX && rng.chance(0.32)
              ? biome.id === 'foundry' || biome.id === 'spire' || depth === 2
                ? rng.chance(0.35)
                  ? TILES.LASER_GATE
                  : TILES.DOOR_CLOSED
                : TILES.DOOR_CLOSED
              : TILES.BUILDING_FLOOR;
          setTile(x, wallY, doorTile);
          setTile(x, corridorGapY, TILES.BUILDING_FLOOR);
        } else if (x > room.x && x < room.x + room.w - 1) {
          setTile(x, wallY, TILES.GLASS_WALL);
          setTile(x, corridorGapY, TILES.BUILDING_FLOOR);
        } else {
          setTile(x, wallY, TILES.WALL_NEON);
          setTile(x, corridorGapY, TILES.BUILDING_FLOOR);
        }
      }

      if (wingRooms.length > 0 && rng.chance(depth === 3 ? 0.85 : 0.72)) {
        const doorY = room.cy;
        setTile(rx, doorY, rng.chance(0.45) ? TILES.DOOR_CLOSED : TILES.BUILDING_FLOOR);
        setTile(rx, doorY + 1, TILES.BUILDING_FLOOR);
      }

      wingRooms.push(room);
      rooms.push(room);
      curX += rw - 1;
    }
    return wingRooms;
  };

  if (!hasVendorOutpost) {
    buildArchitecturalWing(3, 14, 16, 6, GATE_MID_X - 2);
  } else {
    for (let x = safeZoneBox.x + safeZoneBox.w; x <= GATE_MID_X - 1; x++) {
      setTile(x, 8, TILES.BUILDING_FLOOR);
      setTile(x, 9, TILES.BUILDING_FLOOR);
    }
  }
  buildArchitecturalWing(3, 14, 16, GATE_MID_X + 2, width - 7);
  buildArchitecturalWing(22, 34, 20, 6, GATE_MID_X - 2);
  buildArchitecturalWing(22, 34, 20, GATE_MID_X + 2, width - 7);

  for (const cy of [8, 9, 28, 29]) {
    if (!isInsideSafeOutpost(GATE_MID_X - 3, cy)) {
      setTile(GATE_MID_X - 3, cy, TILES.BUILDING_FLOOR);
      setTile(GATE_MID_X - 2, cy, TILES.BUILDING_FLOOR);
    }
    setTile(GATE_MID_X + 2, cy, TILES.BUILDING_FLOOR);
    setTile(GATE_MID_X + 3, cy, TILES.BUILDING_FLOOR);
  }

  // 5. ARCHITECTURAL COVER, PILLARS, EXPLOSIVE CANISTERS & BIOME HAZARDS
  for (const px of [15, 22, 32, 39]) {
    setTile(px, 16, TILES.WALL_NEON);
    setTile(px, 20, TILES.WALL_NEON);
    if (rng.chance(0.65)) setTile(px + 1, 17, TILES.CRATE);
    if (rng.chance(0.65)) setTile(px - 1, 19, rng.chance(0.68) ? TILES.BARREL_FUEL : TILES.BARREL_CRYO);
  }

  const suiteRooms = rooms.filter((r) => r !== safeZoneBox && r !== entryRoom && r !== farRoom);
  for (const r of suiteRooms) {
    if (rng.chance(0.55)) {
      props.push({ x: r.cx, y: r.y, label: r.label, color: biome.accent || '#22d3ee' });
    }
    const crateCount = rng.int(1, depth === 3 ? 4 : 3);
    for (let c = 0; c < crateCount; c++) {
      const cx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const cy = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (isOpenFloor(getTile(cx, cy))) setTile(cx, cy, TILES.CRATE);
    }
    if (rng.chance(0.72)) {
      const bx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const by = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (isOpenFloor(getTile(bx, by))) {
        setTile(bx, by, rng.chance(0.68) ? TILES.BARREL_FUEL : TILES.BARREL_CRYO);
      }
    }
    if (isConduitSubdeck || rng.chance(0.25)) {
      const liquid = isConduitSubdeck && rng.chance(0.55) ? TILES.ACID : TILES.WATER;
      const lx = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const ly = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (rng.chance(0.5) && isOpenFloor(getTile(lx + dx, ly + dy))) {
            setTile(lx + dx, ly + dy, liquid);
          }
        }
      }
    }
  }

  // 6. PHYSICAL 3x3 ENCLOSED ELEVATOR CABS (West Main Elevator & East Express Ascent Elevator!)
  const mainCab = carveElevatorCab({
    cx: 3,
    cy: 18,
    doorSide: 'east',
    role: 'main',
    id: 'elev_main',
    setTile,
    elevators,
  });
  // Ensure approach tile outside West elevator door is open floor
  setTile(6, 18, TILES.BUILDING_FLOOR);
  const spawn = { x: mainCab.cx, y: mainCab.cy };
  const curLayerInfo = building.layers.find((l) => l.depth === depth);
  props.push({
    x: 4,
    y: 15,
    label: `MAIN LIFT (${curLayerInfo?.code || `FL-0${depth}`}) [E]`,
    color: '#34d399',
  });

  let ascentCab = null;
  if (depth < biome.maxDepth) {
    ascentCab = carveElevatorCab({
      cx: 52,
      cy: 18,
      doorSide: 'west',
      role: 'ascent',
      id: 'elev_ascent',
      setTile,
      elevators,
    });
    setTile(49, 18, TILES.BUILDING_FLOOR);
    const nextLayerInfo = building.layers.find((l) => l.depth === depth + 1);
    props.push({
      x: 50,
      y: 15,
      label: `EXPRESS LIFT ${building.goesDown ? '↓' : '↑'} ${nextLayerInfo?.code || `FL-0${depth + 1}`} [E]`,
      color: '#22d3ee',
    });
  } else {
    // Top Layer Penthouse / Abyssal Vault Cache (scarce prized stash!)
    setTile(50, 18, TILES.CHEST);
    setTile(49, 15, TILES.SECURITY_DESK);
    props.push({
      x: 48,
      y: 15,
      label: isConduitSubdeck ? 'ABYSSAL DATA VAULT' : 'PENTHOUSE VAULT',
      color: '#fbbf24',
    });
  }

  // Hackable Security Terminals & Scarce Loot Crates in suites
  const termRooms = rng.shuffle(suiteRooms.slice()).slice(0, 3);
  for (const r of termRooms) {
    const tx = r.x + 1;
    const ty = r.y + 1;
    if (isOpenFloor(getTile(tx, ty))) setTile(tx, ty, TILES.TERMINAL);
  }

  const chestRooms = rng.chance(0.55) ? rng.shuffle(suiteRooms.slice()).slice(0, 1) : [];
  for (const r of chestRooms) {
    const cx = Math.max(r.x + 1, r.x + r.w - 2);
    const cy = Math.max(r.y + 1, r.y + r.h - 2);
    if (isOpenFloor(getTile(cx, cy))) setTile(cx, cy, TILES.CHEST);
  }

  // 7. POPULATE TOWER LAYER WITH FACTION-OWNED SQUADS!
  const ownerFaction = building.ownerFaction || district?.ownerFaction || 'scavs';
  const effectiveTier = Math.min(5, district.tier + (depth - 1));
  const enemyPool =
    ownerFaction === 'syndicate'
      ? ['street_ronin', 'gang_enforcer', 'syndicate_assassin', 'street_ronin', 'gang_enforcer']
      : biome.enemies.length
      ? biome.enemies
      : ['scav_punk'];

  const trySpawnEnemy = (ex, ey, forceTplId = null) => {
    if (!isOpenFloor(getTile(ex, ey)) || isInsideSafeOutpost(ex, ey)) return false;
    if (Math.hypot(ex - spawn.x, ey - spawn.y) < 8) return false;
    if (enemies.some((en) => en.x === ex && en.y === ey)) return false;
    if (npcs.some((n) => n.x === ex && n.y === ey)) return false;
    const tplId = forceTplId || rng.pick(enemyPool);
    enemies.push(instantiateEnemy(tplId, ex, ey, depth, rng));
    return true;
  };

  for (const r of suiteRooms) {
    const count = rng.int(1, 2) + (rng.chance(0.45 + depth * 0.1) ? 1 : 0);
    for (let e = 0; e < count; e++) {
      const ex = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const ey = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      trySpawnEnemy(ex, ey);
    }

    if (rng.chance(0.1)) {
      const ix = rng.int(r.x + 1, Math.max(r.x + 1, r.x + r.w - 2));
      const iy = rng.int(r.y + 1, Math.max(r.y + 1, r.y + r.h - 2));
      if (isOpenFloor(getTile(ix, iy))) {
        const drops = generateLootDrop(rng, effectiveTier, false);
        for (const it of drops) items.push({ x: ix, y: iy, item: it });
      }
    }
  }

  // Patrol squads holding the central atrium corridor & East Express Lift foyer!
  for (const [ax, ay] of [
    [19, 18], [26, 17], [34, 19], [41, 18], [46, 16], [46, 20],
  ]) {
    if (biome.corpHQ && (ax === 26 || ax === 46)) {
      trySpawnEnemy(ax, ay, 'auto_turret');
    } else if (rng.chance(0.65)) {
      trySpawnEnemy(ax, ay);
    }
  }

  if (biome.corpHQ) {
    for (const en of enemies) {
      if (en.faction === 'omnicorp' || en.tier >= 3) {
        en.baseAV = (en.baseAV || 6) + Math.min(3, Math.max(1, depth - 1));
        en.maxShield = (en.maxShield || 0) + 15 * Math.max(1, depth - 1);
        en.shield = en.maxShield;
      }
    }
  }

  // Boss spawn on Floor 2 of Boss Districts (guarding the Express Elevator Foyer!)
  if (district.hasBoss && district.bossId && depth === 2) {
    const bx = 47;
    const by = 18;
    setTile(bx, by, TILES.BUILDING_FLOOR);
    const idx = enemies.findIndex((e) => e.x === bx && e.y === by);
    if (idx !== -1) enemies.splice(idx, 1);
    enemies.push(instantiateEnemy(district.bossId, bx, by, depth, rng));
  }

  const outpostRipperDoors =
    safeZoneBox && sectorNpcDefs.some((nd) => nd.role === 'ripperdoc')
      ? [
          { x: 11, y: safeZoneBox.y + safeZoneBox.h - 1 },
          { x: 12, y: safeZoneBox.y + safeZoneBox.h - 1 },
          { x: safeZoneBox.x + safeZoneBox.w - 1, y: 8 },
          { x: safeZoneBox.x + safeZoneBox.w - 1, y: 9 },
        ]
      : [];

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    controllingFaction: ownerFaction,
    ripperClinicDoors: outpostRipperDoors,
    clinicLocked: false,
    building,
    elevators,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: effectiveTier,
    safe: false,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    gore,
    items,
    enemies,
    npcs,
    props,
    spawn,
    stairsDown: ascentCab ? { x: ascentCab.cx, y: ascentCab.cy } : null,
  };
}

// === DISTRICT STREET FLOOR (FLOOR 1 OF EVERY MAP — REAL BUILDINGS, ENTRANCE GUARDS & LOBBY ELEVATORS!) ===
function buildDistrictStreetFloor({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile, getTile, rng }) {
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

  // Open Neon Street Plaza & Sidewalks (x=3..52, y=2..34)
  for (let y = 2; y <= 34; y++) {
    for (let x = 3; x <= 52; x++) {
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

  // Pick biome-appropriate fallback vendor templates for local street shops
  const fallbackRipperId = biome.id === 'spire' ? 'doc_architect' : biome.id === 'foundry' ? 'doc_butcher9' : biome.id === 'sewers' ? 'doc_kora' : 'doc_vex';
  const fallbackGunId = biome.id === 'spire' ? 'null_pointer' : biome.id === 'foundry' ? 'garrick_foundry' : biome.id === 'sewers' ? 'sable_ballistics' : 'kestrel_arms';

  const namedRipper = npcs.find((n) => n.role === 'ripperdoc');
  const namedGun = npcs.find((n) => n.role === 'gunrunner');
  const namedFixer = npcs.find((n) => n.role === 'fixer');

  // NW Building: Street Ripperdoc Clinic (x=5..18, y=5..13 -> keeps named NPC coords 7..16, 8..11 safely inside!)
  buildRealStorefront({ bx: 5, by: 5, bw: 14, bh: 9, doorSide: 'south', setTile });
  setTile(12, 8, TILES.RIPPER_CHAIR);
  const ripperLabel = namedRipper ? `${namedRipper.name.toUpperCase()} // RIPPERDOC` : 'STREET RIPPERDOC CLINIC';
  props.push({ x: 12, y: 6, label: ripperLabel, color: namedRipper?.color || '#22d3ee' });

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
      nonCombatant: true,
      hp: 120,
      maxHp: 120,
      baseAV: 3,
      baseDV: 6,
      energy: 0,
      quickness: 85,
      desc: `${dName} — Venerated Street Ripperdoc in ${district.name}. Locks their office during combat.`,
    });
  }

  // NE Building: Street Arms Dealer & Contraband Fence (x=37..50, y=5..13)
  buildRealStorefront({ bx: 37, by: 5, bw: 14, bh: 9, doorSide: 'south', setTile });
  setTile(44, 8, TILES.SHOP_KIOSK);
  const gunLabel = namedGun ? `${namedGun.name.toUpperCase()} // ARMS & FENCE` : 'ARMS DEALER // CONTRABAND FENCE';
  props.push({ x: 44, y: 6, label: gunLabel, color: namedGun?.color || '#fbbf24' });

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
      x: 42,
      y: 9,
      fx: 42.5,
      fy: 9.5,
      targetX: 42,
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

  // SW Building: District Mission Fixer & Bounty Board (x=5..18, y=23..31)
  buildRealStorefront({ bx: 5, by: 23, bw: 14, bh: 9, doorSide: 'north', setTile });
  setTile(12, 26, TILES.FIXER_TERM);
  props.push({ x: 12, y: 31, label: 'MISSIONS & BOUNTY FIXER', color: '#f472b6' });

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

  // SE Building: Gunsmith & Weapon Mod Bay (x=37..50, y=23..31)
  buildRealStorefront({ bx: 37, by: 23, bw: 14, bh: 9, doorSide: 'north', setTile });
  setTile(44, 26, TILES.TINKER_BENCH);
  props.push({ x: 44, y: 31, label: 'GUNSMITH // WEAPON MODS', color: '#34d399' });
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
    x: 42,
    y: 26,
    fx: 42.5,
    fy: 26.5,
    targetX: 42,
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

  // Centerpiece ACTUAL MULTI-LAYER BUILDING with Ground Lobby, Enclosed 3x3 Elevator Cab & 2 Entrance Guards!
  const mainBldg = buildMainStreetBuilding({ wx, wy, district, biome, building, setTile, props, elevators, npcs, rng });

  // Atmospheric plaza neon streetlamps & wet puddles
  for (const [px, py] of [[21, 21], [33, 21]]) {
    setTile(px, py, TILES.WALL_NEON);
  }
  if (biome.id === 'sewers' || biome.id === 'slums') {
    for (const [wxp, wyp] of [[20, 16], [20, 17], [34, 16], [34, 17]]) {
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
    controllingFaction: building.ownerFaction || district?.ownerFaction || 'scavs',
    ripperClinicDoors: [{ x: 11, y: 13 }, { x: 12, y: 13 }],
    clinicLocked: false,
    building,
    buildingBounds: mainBldg.bounds,
    elevators,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: district.tier,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    gore,
    items,
    enemies,
    npcs,
    props,
    spawn: { x: 27, y: 18 },
    stairsDown: { x: mainBldg.cab.cx, y: mainBldg.cab.cy },
  };
}

// === RUST MARKET BOULEVARD (1,1 — LAYER 1 STREET LEVEL) ===
function buildRustMarketStreet({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile, getTile, rng }) {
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

  // Open sprawling city plaza + street blocks (x=3..52, y=2..34)
  for (let y = 2; y <= 34; y++) {
    for (let x = 3; x <= 52; x++) {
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

  // NW Building: Doc Vex Street Ripperdoc Clinic (x=6..18, y=6..14 -> doc_vex at 14,10 fits cleanly inside!)
  buildRealStorefront({ bx: 6, by: 6, bw: 13, bh: 9, doorSide: 'south', setTile });
  setTile(12, 9, TILES.RIPPER_CHAIR);
  props.push({ x: 12, y: 7, label: 'DOC VEX // RIPPERDOC', color: '#22d3ee' });

  // NE Building: Kestrel Arms & Surplus (x=37..49, y=6..14 -> kestrel_arms at 41,10 fits cleanly inside!)
  buildRealStorefront({ bx: 37, by: 6, bw: 13, bh: 9, doorSide: 'south', setTile });
  setTile(43, 9, TILES.SHOP_KIOSK);
  props.push({ x: 43, y: 7, label: 'KESTREL // STREET ARMS', color: '#fbbf24' });

  // SW Building: Fixer Nyx Booth + Backroom Hab-Bunks (x=6..18, y=22..30)
  buildRealStorefront({ bx: 6, by: 22, bw: 13, bh: 9, doorSide: 'north', setTile });
  setTile(12, 24, TILES.FIXER_TERM);
  props.push({ x: 12, y: 30, label: 'FIXER NYX // LOUNGE', color: '#f472b6' });

  // SE Building: Mina Chen Gunsmith & Weapon Mod Bay (x=37..49, y=22..30)
  buildRealStorefront({ bx: 37, by: 22, bw: 13, bh: 9, doorSide: 'north', setTile });
  setTile(43, 24, TILES.TINKER_BENCH);
  props.push({ x: 43, y: 30, label: 'MINA // WEAPON MODS', color: '#34d399' });

  // Center-South: Open-Air NEON NOODLE BAR (where NPCs walk for meals!)
  for (let x = 25; x <= 29; x++) setTile(x, 23, TILES.NOODLE_BAR);
  props.push({ x: 27, y: 22, label: 'RIKU // NEON NOODLES', color: '#fb923c' });

  // Center-North: ACTUAL RUST UNDERCITY LIFT HOUSE Building + Enclosed Elevator Cab + Entrance Guards!
  const mainBldg = buildMainStreetBuilding({ wx, wy, district, biome, building, setTile, props, elevators, npcs, rng });

  // Decorative neon streetlamps along central square
  for (const [px, py] of [[21, 20], [33, 20]]) {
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
    controllingFaction: 'free_runners',
    ripperClinicDoors: [{ x: 11, y: 14 }, { x: 12, y: 14 }],
    clinicLocked: false,
    building,
    buildingBounds: mainBldg.bounds,
    elevators,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: 1,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    gore,
    items,
    enemies,
    npcs,
    props,
    spawn: { x: 27, y: 18 },
    stairsDown: { x: mainBldg.cab.cx, y: mainBldg.cab.cy },
  };
}

// === RUST UNDERCITY NIGHT-MARKET (1,1 — B1 BENEATH RUST MARKET!) ===
function buildUndercityMarket({ width, height, tiles, explored, visible, fireTurns, gore, items, enemies, npcs, props, elevators, building, district, biome, wx, wy, depth, setTile }) {
  tiles.fill(TILES.BUILDING_WALL);

  // Carve subterranean neon-lit market cavern
  for (let y = 6; y <= 33; y++) {
    for (let x = 8; x <= 47; x++) {
      setTile(x, y, TILES.BUILDING_FLOOR);
    }
  }

  // Decorative subterranean coolant channels flanking the central walkway
  for (let y = 10; y <= 28; y++) {
    if (y !== 19 && y !== 20 && y !== 21) {
      setTile(23, y, TILES.WATER);
      setTile(31, y, TILES.WATER);
    }
  }

  const buildAlcove = (bx, by, bw, bh, doorSide) => {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const isTop = y === by;
        const isBot = y === by + bh - 1;
        const isLeft = x === bx;
        const isRight = x === bx + bw - 1;
        const isFront = (doorSide === 'east' && isRight) || (doorSide === 'west' && isLeft) || (doorSide === 'south' && isBot);
        if (isTop || isBot || isLeft || isRight) {
          setTile(x, y, isFront ? TILES.GLASS_WALL : TILES.BUILDING_WALL);
        } else {
          setTile(x, y, TILES.BUILDING_FLOOR);
        }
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

  // North Enclosed 3x3 Elevator Cab (centered at 27, 15 -> connects to Street FL-01 & B2!)
  const mainCab = carveElevatorCab({
    cx: 27,
    cy: 15,
    doorSide: 'south',
    role: 'main',
    id: 'elev_undercity_main',
    setTile,
    elevators,
  });
  props.push({ x: 27, y: 12, label: 'MAIN LIFT ↑ STREET / ↓ B2 [E]', color: '#34d399' });

  // South Enclosed 3x3 Deep-Tunnel Express Elevator Cab (centered at 27, 30 -> connects to B2!)
  const deepCab = carveElevatorCab({
    cx: 27,
    cy: 30,
    doorSide: 'north',
    role: 'ascent',
    id: 'elev_undercity_deep',
    setTile,
    elevators,
  });
  props.push({ x: 27, y: 27, label: 'EXPRESS LIFT ↓ DEEP TUNNELS (B2) [E]', color: '#fb7185' });

  explored.fill(1);

  return {
    key: sectorKey(wx, wy, depth),
    wx,
    wy,
    depth,
    biomeId: biome.id,
    controllingFaction: 'free_runners',
    ripperClinicDoors: [{ x: 20, y: 14 }, { x: 20, y: 15 }],
    clinicLocked: false,
    building,
    elevators,
    name: `${district.name} — ${getLayerName(biome.id, depth)}`,
    tier: 2,
    safe: true,
    width,
    height,
    tiles,
    explored,
    visible,
    fireTurns,
    gore,
    items,
    enemies,
    npcs,
    props,
    spawn: { x: mainCab.cx, y: mainCab.cy },
    stairsDown: { x: deepCab.cx, y: deepCab.cy },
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
