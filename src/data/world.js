// Overworld Map Districts (7x5 Sprawl Grid), Biomes, and Procedural Fixer Contracts

export const WORLD_WIDTH = 7;
export const WORLD_HEIGHT = 5;

export const BIOMES = {
  hub: {
    id: 'hub',
    name: 'Rust Market District',
    short: 'MKT',
    tier: 1,
    recLevel: 'Civic',
    safe: true,
    color: '#34d399',
    bgColor: '#0a1210',
    wallColor: '#36584b',
    floorColor: '#111816',
    accent: '#22d3ee',
    desc: 'Bustling free-runner street boulevard with Doc Vex, Kestrel Arms, Neon Noodle Bar, and an elevator down to the Undercity Night-Market.',
    enemies: ['scav_punk', 'junk_drone', 'acid_slime_bot', 'net_witch'],
    maxDepth: 3,
  },
  slums: {
    id: 'slums',
    name: 'Neon Slums',
    short: 'SLM',
    tier: 1,
    recLevel: 'Lvl 1–2',
    color: '#fb7185',
    bgColor: '#0e0b14',
    wallColor: '#4e3b63',
    floorColor: '#12101a',
    accent: '#f472b6',
    desc: 'Rain-slicked street blocks with underground vendors, leading into gang-infested megablock towers.',
    enemies: ['scav_punk', 'scav_gunner', 'scav_breacher', 'junk_drone', 'street_ronin', 'gang_enforcer'],
    boss: 'slum_boss',
    maxDepth: 4,
  },
  sewers: {
    id: 'sewers',
    name: 'Acid Data-Catacombs',
    short: 'CAT',
    tier: 2,
    recLevel: 'Lvl 2–4',
    color: '#a3e635',
    bgColor: '#0a110d',
    wallColor: '#3c5c43',
    floorColor: '#0f1612',
    accent: '#34d399',
    desc: 'Upper conduit street markets above flooded server vaults haunted by Rogue AIs and Net-Witches.',
    enemies: ['cyber_hound', 'acid_slime_bot', 'net_witch', 'auto_turret', 'junk_drone'],
    boss: 'slum_boss',
    maxDepth: 4,
  },
  foundry: {
    id: 'foundry',
    name: 'OmniCorp Foundry HQ',
    short: 'HQ-3',
    tier: 3,
    recLevel: 'HQ Lvl 5–7',
    corpHQ: true,
    color: '#fbbf24',
    bgColor: '#120e0a',
    wallColor: '#694a32',
    floorColor: '#15120f',
    accent: '#fb923c',
    desc: 'HEAVILY ARMORED CORPORATE HQ (AV 9–12). Requires high-PV modded weapons, AP Sabot cores, or Acid/EMP gear.',
    enemies: ['corp_enforcer', 'corp_grenadier', 'plasma_welder', 'syndicate_assassin', 'auto_turret'],
    boss: 'foundry_boss',
    maxDepth: 4,
  },
  spire: {
    id: 'spire',
    name: 'THE SPIRE (Corp HQ Citadel)',
    short: 'HQ-5',
    tier: 4,
    recLevel: 'HQ Lvl 8+',
    corpHQ: true,
    color: '#22d3ee',
    bgColor: '#090e1a',
    wallColor: '#3b578c',
    floorColor: '#0e1422',
    accent: '#fbbf24',
    desc: 'ULTRA-ARMORED OMNICORP CITADEL (AV 10–14). Demands a maxed late-game loadout to survive and face the APEX ARCHON.',
    enemies: ['spire_sniper', 'corp_grenadier', 'black_ice_daemon', 'chrome_samurai', 'corp_enforcer'],
    boss: 'apex_archon',
    maxDepth: 4,
  },
};

// Fixed evocative 7x5 Overworld layout (Hub near West-Center, Spire in far East)
const LAYOUT_CODES = [
  ['slums',   'slums',   'sewers',  'sewers',  'foundry', 'foundry', 'spire'],
  ['slums',   'hub',     'slums',   'sewers',  'foundry', 'foundry', 'spire'],
  ['slums',   'slums',   'sewers',  'foundry', 'foundry', 'spire',   'spire'],
  ['slums',   'sewers',  'sewers',  'foundry', 'foundry', 'foundry', 'spire'],
  ['sewers',  'sewers',  'foundry', 'foundry', 'spire',   'spire',   'spire'],
];

const DISTRICT_NAMES = [
  ['Kowloon Block 4', 'Neon Alley', 'Sunken Conduit', 'Coolant Cistern', 'Smelter Sector 7', 'Drone Assembly', 'Spire Outer Plaza'],
  ['Scrapheap Row', 'RUST MARKET', 'Chrome Bazaar Ruins', 'Data-Crypt Alpha', 'Alloy Press 3', 'Plasma Forge', 'Spire Security Deck'],
  ['Viper Tenements', 'Holo-Strip', 'Acidic Underpass', 'Mech Hangar B', 'OmniCorp Logistics', 'Spire Lower Atrium', 'APEX PENTHOUSE'],
  ['Rain Docks', 'Grey-Goo Basin', 'Sub-Server Vault', 'Munitions Wing', 'Reactor Core West', 'High-Voltage Grid', 'Spire Orbital Lift'],
  ['Toxic Outflow', 'Dead-Drop Tunnels', 'Foundry Scrapyard', 'Turbine Hall', 'Spire Garrison', 'Black-ICE Nexus', 'Spire Crown'],
];

// Controlling faction per city district (Neo-Syndicate controls key neon/bazaar blocks, Chrome Scavs hold outer slums, etc.)
const DISTRICT_FACTIONS = [
  ['scavs',    'syndicate',   'rogue_ai', 'rogue_ai', 'omnicorp', 'omnicorp', 'omnicorp'],
  ['scavs',    'free_runners','syndicate','rogue_ai', 'omnicorp', 'omnicorp', 'omnicorp'],
  ['scavs',    'syndicate',   'rogue_ai', 'omnicorp', 'omnicorp', 'omnicorp', 'omnicorp'],
  ['syndicate','rogue_ai',    'rogue_ai', 'omnicorp', 'omnicorp', 'omnicorp', 'omnicorp'],
  ['rogue_ai', 'rogue_ai',    'scavs',    'omnicorp', 'omnicorp', 'omnicorp', 'omnicorp'],
];

// Organic megacity 2D map coordinates (0..1000 x 0..560) curving naturally around the Neon Canal & Spire Peninsula!
const ORGANIC_CITY_COORDS = [
  // Row 0 (North Rim & Elevated Docks)
  [[78, 72],  [215, 58],  [362, 74],  [512, 62],  [654, 86],  [794, 70],  [922, 92]],
  // Row 1 (Rust Market & Mid-Sprawl Spine)
  [[62, 184], [202, 168], [344, 188], [488, 174], [634, 198], [774, 176], [916, 194]],
  // Row 2 (Central Neon Strip & Spire Approach)
  [[92, 294], [238, 282], [386, 304], [528, 286], [668, 308], [802, 284], [932, 296]],
  // Row 3 (Canal Basin & Industrial Foundry)
  [[70, 412], [206, 404], [356, 424], [504, 398], [648, 422], [786, 404], [918, 416]],
  // Row 4 (South Outflow & Spire Garrison)
  [[112, 514],[264, 520], [414, 512], [556, 522], [696, 512], [826, 520], [936, 508]],
];

export function getDistrictFaction(wx, wy, biomeId = 'slums') {
  const f = DISTRICT_FACTIONS[wy]?.[wx];
  if (f) return f;
  if (biomeId === 'hub') return 'free_runners';
  if (biomeId === 'sewers') return 'rogue_ai';
  if (biomeId === 'foundry' || biomeId === 'spire') return 'omnicorp';
  return 'scavs';
}

export function getLayerName(biomeId, depth) {
  if (biomeId === 'hub') {
    if (depth === 1) return 'FL-01 // Street Boulevard';
    if (depth === 2) return 'B1 // Undercity Night-Market';
    return `B${depth - 1} // Deep Undercity Tunnels`;
  }
  if (depth === 1) return 'FL-01 // Street Plaza & Lobby';
  if (biomeId === 'spire') {
    if (depth === 2) return 'FL-02 // Spire Security Deck';
    if (depth === 3) return 'FL-03 // Executive Atrium';
    return `FL-0${depth} // Apex Crown Penthouse`;
  }
  if (biomeId === 'foundry') {
    if (depth === 2) return 'FL-02 // Assembly & Security Floor';
    if (depth === 3) return 'FL-03 // Munitions & R&D Wing';
    return `FL-0${depth} // Overseer Penthouse`;
  }
  if (biomeId === 'sewers') {
    if (depth === 2) return 'B1 // Coolant Conduit Vaults';
    if (depth === 3) return 'B2 // Flooded Server Core';
    return `B${depth - 1} // Abyssal Data-Crypt`;
  }
  // Neon Slums Megablock Towers
  if (depth === 2) return 'FL-02 // Security Mezzanine';
  if (depth === 3) return 'FL-03 // Hab-Block Gang Deck';
  return `FL-0${depth} // Gang Penthouse`;
}

export function getBuildingProfile(district, biome) {
  const b = biome || BIOMES[district?.biomeId] || BIOMES.slums;
  const dName = district?.name || b.name;
  const maxDepth = b.maxDepth || 4;
  const goesDown = b.id === 'hub' || b.id === 'sewers';

  const ownerFaction = district?.ownerFaction || getDistrictFaction(district?.wx ?? 0, district?.wy ?? 0, b.id);
  let buildingName = `${dName} Megablock`;
  let buildingType = 'MEGABLOCK HAB-TOWER';
  let guardFaction = ownerFaction === 'syndicate' ? 'Neo-Syndicate' : 'Chrome Scavs';
  if (b.id === 'hub') {
    buildingName = 'Rust Undercity Lift House';
    buildingType = 'CIVIC SUB-LEVEL TRANSIT';
    guardFaction = 'Rust Market Guild';
  } else if (ownerFaction === 'syndicate') {
    buildingName = `${dName} Syndicate Tower`;
    buildingType = 'NEO-SYNDICATE MEGABLOCK';
    guardFaction = 'Neo-Syndicate';
  } else if (b.id === 'sewers') {
    buildingName = `${dName} Conduit Station`;
    buildingType = 'SUB-SURFACE DATA FACILITY';
    guardFaction = 'Rogue AI Proxy';
  } else if (b.id === 'foundry') {
    buildingName = `${dName} Foundry Tower`;
    buildingType = 'OMNICORP ARMORED HQ';
    guardFaction = 'OmniCorp Security';
  } else if (b.id === 'spire') {
    buildingName = `${dName} Spire Tower`;
    buildingType = 'OMNICORP CITADEL HQ';
    guardFaction = 'Spire Praetorian Guard';
  }

  const layers = [];
  for (let d = 1; d <= maxDepth; d++) {
    const code = d === 1 ? 'FL-01' : goesDown ? `B${d - 1}` : `FL-0${d}`;
    const fullName = getLayerName(b.id, d);
    const shortTitle = fullName.includes('//') ? fullName.split('//')[1].trim() : fullName;
    const isSafe = d === 1 || (b.id === 'hub' && d === 2);
    const hasBossHere = !!(district?.hasBoss && d === 2);
    layers.push({
      depth: d,
      code,
      name: fullName,
      shortTitle,
      safe: isSafe,
      tier: d === 1 ? (district?.tier || b.tier) : Math.min(5, (district?.tier || b.tier) + (d - 1)),
      hasBoss: hasBossHere,
      isTop: d === maxDepth,
    });
  }

  return {
    buildingName,
    buildingType,
    guardFaction,
    ownerFaction,
    goesDown,
    maxDepth,
    corpHQ: !!b.corpHQ,
    color: b.corpHQ ? '#ff3b5c' : ownerFaction === 'syndicate' ? '#ff2a85' : b.color || '#22d3ee',
    layers,
  };
}

export function createWorldMap() {
  const grid = [];
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const row = [];
    for (let x = 0; x < WORLD_WIDTH; x++) {
      const biomeId = LAYOUT_CODES[y][x];
      const biome = BIOMES[biomeId];
      const isFinalSpire = x === 6 && y === 2;
      const [mapX, mapY] = ORGANIC_CITY_COORDS[y]?.[x] || [80 + x * 135, 70 + y * 110];
      const ownerFaction = getDistrictFaction(x, y, biomeId);
      const links = [];
      if (x > 0) links.push({ wx: x - 1, wy: y });
      if (x < WORLD_WIDTH - 1) links.push({ wx: x + 1, wy: y });
      if (y > 0) links.push({ wx: x, wy: y - 1 });
      if (y < WORLD_HEIGHT - 1) links.push({ wx: x, wy: y + 1 });
      // Add organic diagonal expressway links for a natural city road network!
      if ((x === 1 && y === 1) || (x === 3 && y === 2) || (x === 4 && y === 1)) {
        if (x + 1 < WORLD_WIDTH && y + 1 < WORLD_HEIGHT) links.push({ wx: x + 1, wy: y + 1, express: true });
      }
      if ((x === 2 && y === 2) || (x === 5 && y === 2)) {
        if (x + 1 < WORLD_WIDTH && y - 1 >= 0) links.push({ wx: x + 1, wy: y - 1, express: true });
      }
      row.push({
        wx: x,
        wy: y,
        mapX,
        mapY,
        links,
        biomeId,
        ownerFaction,
        name: DISTRICT_NAMES[y][x],
        tier: isFinalSpire ? 5 : biome.tier,
        visited: biomeId === 'hub',
        cleared: false,
        hasBoss: isFinalSpire || (x === 2 && y === 1) || (x === 4 && y === 2),
        bossId: isFinalSpire ? 'apex_archon' : x === 4 && y === 2 ? 'foundry_boss' : x === 2 && y === 1 ? 'slum_boss' : null,
      });
    }
    grid.push(row);
  }
  return grid;
}

export function generateContracts(rng, playerLevel = 1) {
  const pool = [
    {
      id: `c_kill_scavs_${rng.int(100, 999)}`,
      title: 'Sweep the Neon Slums',
      giver: 'Fixer Nyx',
      desc: 'Eliminate 8 hostiles in Neon Slums towers to keep Rust Market supply lines open.',
      type: 'kill_biome',
      targetBiome: 'slums',
      required: 8,
      progress: 0,
      rewardEddies: 145,
      rewardXp: 110,
      rewardRep: { syndicate: 80, free_runners: 50 },
      completed: false,
      claimed: false,
    },
    {
      id: `c_hack_terms_${rng.int(100, 999)}`,
      title: 'Data-Vault Extraction',
      giver: 'Fixer Nyx',
      desc: 'Hack 4 Corporate/Data Terminals across any hostile tower floors to siphon encrypted schematics.',
      type: 'hack_terminal',
      required: 4,
      progress: 0,
      rewardEddies: 185,
      rewardXp: 140,
      rewardLicense: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_catacomb_sweep_${rng.int(100, 999)}`,
      title: 'Purge Acid Data-Catacombs',
      giver: 'Fixer Nyx',
      desc: 'Eliminate 8 rogue bots or net-witches in Acid Data-Catacombs towers.',
      type: 'kill_biome',
      targetBiome: 'sewers',
      required: 8,
      progress: 0,
      rewardEddies: 240,
      rewardXp: 190,
      rewardMod: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_slum_boss_${rng.int(100, 999)}`,
      title: 'Bounty: Krom-Jaw the Ripper King',
      giver: 'Fixer Nyx',
      desc: 'Hunt down KROM-JAW in Chrome Bazaar Ruins (East of Rust Market, Floor 2) and claim his chrome.',
      type: 'kill_enemy',
      targetEnemyId: 'slum_boss',
      required: 1,
      progress: 0,
      rewardEddies: 290,
      rewardXp: 240,
      rewardCybernetic: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_foundry_boss_${rng.int(100, 999)}`,
      title: 'HQ Raid: Titan-09 Warden',
      giver: 'Fixer Nyx',
      desc: 'Breach OmniCorp Logistics HQ (4,2 — Floor 2) and destroy the heavily armored TITAN-09.',
      type: 'kill_enemy',
      targetEnemyId: 'foundry_boss',
      required: 1,
      progress: 0,
      rewardEddies: 460,
      rewardXp: 360,
      rewardLicense: true,
      rewardMod: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_apex_${rng.int(100, 999)}`,
      title: 'FINAL RAID: Break the Apex Archon',
      giver: 'Fixer Nyx',
      desc: 'Infiltrate APEX PENTHOUSE HQ (Far East Spire, Floor 2) with a late-game loadout and terminate the APEX ARCHON.',
      type: 'kill_enemy',
      targetEnemyId: 'apex_archon',
      required: 1,
      progress: 0,
      rewardEddies: 1200,
      rewardXp: 800,
      completed: false,
      claimed: false,
    },
  ];
  return pool;
}

export function generateRepeatableContract(rng, playerLevel = 1) {
  const templates = [
    {
      title: 'Slums Tower Clear-Out',
      desc: 'Eliminate 7 hostiles in any Neon Slums tower floor.',
      type: 'kill_biome',
      targetBiome: 'slums',
      required: 7,
      rewardEddies: 130 + Math.min(60, playerLevel * 10),
      rewardXp: 95 + playerLevel * 15,
    },
    {
      title: 'Catacomb Signal Sweep',
      desc: 'Eliminate 7 hostiles in Acid Data-Catacombs towers.',
      type: 'kill_biome',
      targetBiome: 'sewers',
      required: 7,
      rewardEddies: 195 + Math.min(80, playerLevel * 12),
      rewardXp: 145 + playerLevel * 18,
    },
    {
      title: 'Corporate Dataterm Heist',
      desc: 'Breach 3 encrypted Data Terminals in hostile towers.',
      type: 'hack_terminal',
      required: 3,
      rewardEddies: 165 + Math.min(75, playerLevel * 12),
      rewardXp: 120 + playerLevel * 15,
    },
    {
      title: 'OmniCorp Foundry Strike',
      desc: 'Eliminate 6 heavily armored hostiles inside OmniCorp Foundry HQ towers.',
      type: 'kill_biome',
      targetBiome: 'foundry',
      required: 6,
      rewardEddies: 320 + Math.min(120, playerLevel * 15),
      rewardXp: 240 + playerLevel * 22,
      rewardMod: true,
    },
  ];
  const tpl = rng.pick(templates);
  return {
    ...tpl,
    id: `c_rep_${rng.int(1000, 9999)}`,
    giver: 'Fixer Nyx',
    progress: 0,
    completed: false,
    claimed: false,
  };
}
