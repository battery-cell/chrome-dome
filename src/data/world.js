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

export const MISSION_TYPE_META = {
  rescue: { id: 'rescue', label: 'RESCUE', color: '#34d399', icon: '✚', verb: 'Rescue & Extract' },
  steal:  { id: 'steal',  label: 'STEAL',  color: '#fbbf24', icon: '◈', verb: 'Steal Target Asset' },
  kill:   { id: 'kill',   label: 'KILL',   color: '#ff3b5c', icon: '☠', verb: 'Eliminate Target' },
  kidnap: { id: 'kidnap', label: 'KIDNAP', color: '#c084fc', icon: '⛓', verb: 'Subdue & Bag Alive' },
};

function floorCodeForBiome(biomeId, depth) {
  if (depth <= 1) return 'FL-01';
  if (biomeId === 'hub' || biomeId === 'sewers') return `B${depth - 1}`;
  return `FL-0${depth}`;
}

export function generateContracts(rng, playerLevel = 1) {
  const pool = [
    {
      id: `m_rescue_holo_${rng.int(100, 999)}`,
      missionType: 'rescue',
      title: 'EXFIL: Courier Sora Takahashi',
      giver: 'Fixer Nyx',
      targetName: 'Sora Takahashi (Captive Courier)',
      desc: 'Infiltrate Holo-Strip (1,2) FL-02, locate captive courier Sora Takahashi, and press [E] adjacent to trigger emergency extraction.',
      location: { wx: 1, wy: 2, depth: 2, districtName: 'Holo-Strip', biomeId: 'slums', floorCode: 'FL-02' },
      tier: 1,
      rewardEddies: 190,
      rewardXp: 135,
      rewardRep: { syndicate: 80, free_runners: 60 },
      tracked: true,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
    {
      id: `m_steal_viper_${rng.int(100, 999)}`,
      missionType: 'steal',
      title: 'HEIST: Arasaka Biometric Ledger',
      giver: 'Fixer Nyx',
      targetName: 'Arasaka Biometric Ledger',
      desc: 'Breach Viper Tenements (0,2) FL-02, seize the stolen Arasaka Biometric Ledger from the gang vault, and haul it out.',
      location: { wx: 0, wy: 2, depth: 2, districtName: 'Viper Tenements', biomeId: 'slums', floorCode: 'FL-02' },
      tier: 1,
      rewardEddies: 220,
      rewardXp: 150,
      rewardMod: true,
      tracked: false,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
    {
      id: `m_kill_kromjaw_${rng.int(100, 999)}`,
      missionType: 'kill',
      title: 'HIT: Krom-Jaw the Ripper King',
      giver: 'Fixer Nyx',
      targetName: 'KROM-JAW THE RIPPER KING',
      targetTemplateId: 'slum_boss',
      isBossTarget: true,
      desc: 'Hunt down warlord KROM-JAW in Chrome Bazaar Ruins (2,1) FL-02 and terminate him.',
      location: { wx: 2, wy: 1, depth: 2, districtName: 'Chrome Bazaar Ruins', biomeId: 'slums', floorCode: 'FL-02' },
      tier: 2,
      rewardEddies: 320,
      rewardXp: 245,
      rewardCybernetic: true,
      tracked: false,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
    {
      id: `m_kidnap_crypt_${rng.int(100, 999)}`,
      missionType: 'kidnap',
      title: 'SNATCH: Dr. Silas Vane',
      giver: 'Fixer Nyx',
      targetName: 'Dr. Silas Vane (Net-Architect)',
      targetTemplateId: 'net_witch',
      desc: 'Drop into Data-Crypt Alpha (3,1) B1, subdue Dr. Silas Vane (weaken to ≤35% HP or EMP-stun), and press [E] adjacent to bag him ALIVE!',
      location: { wx: 3, wy: 1, depth: 2, districtName: 'Data-Crypt Alpha', biomeId: 'sewers', floorCode: 'B1' },
      tier: 2,
      rewardEddies: 295,
      rewardXp: 215,
      rewardCybernetic: true,
      tracked: false,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
    {
      id: `m_kill_titan09_${rng.int(100, 999)}`,
      missionType: 'kill',
      title: 'HQ RAID: Destroy Titan-09 Warden',
      giver: 'Fixer Nyx',
      targetName: 'TITAN-09 FOUNDRY WARDEN',
      targetTemplateId: 'foundry_boss',
      isBossTarget: true,
      desc: 'Breach OmniCorp Logistics HQ (4,2) FL-02 and destroy the heavily armored TITAN-09 dreadnought.',
      location: { wx: 4, wy: 2, depth: 2, districtName: 'OmniCorp Logistics', biomeId: 'foundry', floorCode: 'FL-02' },
      tier: 3,
      rewardEddies: 500,
      rewardXp: 380,
      rewardMod: true,
      rewardCybernetic: true,
      tracked: false,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
    {
      id: `m_kill_apex_${rng.int(100, 999)}`,
      missionType: 'kill',
      title: 'FINAL RAID: Break the Apex Archon',
      giver: 'Fixer Nyx',
      targetName: 'APEX ARCHON // SINGULARITY CORE',
      targetTemplateId: 'apex_archon',
      isBossTarget: true,
      desc: 'Infiltrate APEX PENTHOUSE HQ (6,2) FL-02 with an endgame chrome loadout and terminate the APEX ARCHON.',
      location: { wx: 6, wy: 2, depth: 2, districtName: 'APEX PENTHOUSE', biomeId: 'spire', floorCode: 'FL-02' },
      tier: 5,
      rewardEddies: 1200,
      rewardXp: 800,
      tracked: false,
      spawned: false,
      completed: false,
      failed: false,
      claimed: false,
    },
  ];
  return pool;
}

const PROCEDURAL_TARGETS = {
  rescue: [
    'Mina Cho (Netrunner)',
    'Kaito Sato (Ripperdoc Apprentice)',
    'Juno Vance (Data-Courier)',
    'Dr. Lena Park (Trauma-Med)',
    'Rico Mendez (Fixer Informant)',
    'Tessa Krell (Whistleblower)',
  ],
  steal: [
    'Militech Prototype Neural Core',
    'Encrypted Blackwall Shard',
    'OmniCorp Biometric Vault-Case',
    'Stolen Sandevistan Blueprints',
    'Syndicate Offshore Ledger',
    'Zero-Day ICE-Breaker Module',
  ],
  kill: {
    slums: [
      { name: 'Razor-Vex the Butcher', tpl: 'gang_enforcer' },
      { name: 'Chrome-Fist Brick', tpl: 'scav_breacher' },
      { name: 'Kuro "Sawblade" Ren', tpl: 'street_ronin' },
    ],
    sewers: [
      { name: 'Hex-Witch Morrigan', tpl: 'net_witch' },
      { name: 'Sub-Deck Alpha Hound', tpl: 'cyber_hound' },
      { name: 'Rogue Sentinel MK-IV', tpl: 'auto_turret' },
    ],
    foundry: [
      { name: 'Commander Kaelen', tpl: 'corp_grenadier' },
      { name: 'Warden Unit-07', tpl: 'plasma_welder' },
      { name: 'Ghost Blade Akari', tpl: 'syndicate_assassin' },
    ],
    spire: [
      { name: 'Praetorian Captain Vale', tpl: 'chrome_samurai' },
      { name: 'Aegis Deadshot Zero', tpl: 'spire_sniper' },
      { name: 'Black-ICE Sovereign', tpl: 'black_ice_daemon' },
    ],
  },
  kidnap: {
    slums: [
      { name: 'Syndicate Accountant Wu', tpl: 'scav_gunner' },
      { name: 'Ripper-Broker Dax', tpl: 'scav_punk' },
    ],
    sewers: [
      { name: 'Rogue Coder Nyx-04', tpl: 'net_witch' },
      { name: 'Conduit Engineer Moss', tpl: 'scav_gunner' },
    ],
    foundry: [
      { name: 'OmniCorp Exec Julian Vance', tpl: 'corp_enforcer' },
      { name: 'Chief Munitions Lead Solis', tpl: 'corp_enforcer' },
    ],
    spire: [
      { name: 'Spire Director Sterling', tpl: 'corp_enforcer' },
      { name: 'VP Cyber-Ops Helena Cross', tpl: 'spire_sniper' },
    ],
  },
};

export function generateRepeatableContract(rng, playerLevel = 1, existingContracts = []) {
  // Pick a mission type with preference for types not currently active
  const allTypes = ['rescue', 'steal', 'kill', 'kidnap'];
  const activeTypes = new Set(existingContracts.filter((c) => !c.claimed && !c.failed).map((c) => c.missionType));
  const missingTypes = allTypes.filter((t) => !activeTypes.has(t));
  const missionType = rng.pick(missingTypes.length ? missingTypes : allTypes);

  // Pick a real non-hub district appropriate to player level
  const maxBiomeTier = playerLevel >= 6 ? 4 : playerLevel >= 4 ? 3 : playerLevel >= 2 ? 2 : 1;
  const minBiomeTier = playerLevel >= 5 ? 2 : 1;
  const candidateDistricts = [];
  for (let wy = 0; wy < WORLD_HEIGHT; wy++) {
    for (let wx = 0; wx < WORLD_WIDTH; wx++) {
      const biomeId = LAYOUT_CODES[wy][wx];
      if (biomeId === 'hub') continue;
      if (wx === 6 && wy === 2) continue; // reserve Apex Penthouse for final raid
      const bTier = BIOMES[biomeId].tier;
      if (bTier >= minBiomeTier && bTier <= maxBiomeTier) {
        candidateDistricts.push({ wx, wy, biomeId, districtName: DISTRICT_NAMES[wy][wx], tier: bTier });
      }
    }
  }
  const loc = rng.pick(candidateDistricts.length ? candidateDistricts : [{ wx: 2, wy: 1, biomeId: 'slums', districtName: 'Chrome Bazaar Ruins', tier: 1 }]);
  const depth = loc.tier >= 2 && rng.chance(0.4) ? 3 : 2;
  const floorCode = floorCodeForBiome(loc.biomeId, depth);
  const tier = Math.min(5, loc.tier + (depth - 2));

  let title = '';
  let targetName = '';
  let targetTemplateId = null;
  let desc = '';

  if (missionType === 'rescue') {
    targetName = rng.pick(PROCEDURAL_TARGETS.rescue);
    title = `EXFIL: ${targetName.split(' (')[0]}`;
    desc = `Locate captive ${targetName} in ${loc.districtName} (${loc.wx},${loc.wy}) ${floorCode} and press [E] adjacent to extract them.`;
  } else if (missionType === 'steal') {
    targetName = rng.pick(PROCEDURAL_TARGETS.steal);
    title = `HEIST: ${targetName}`;
    desc = `Infiltrate ${loc.districtName} (${loc.wx},${loc.wy}) ${floorCode}, seize the ${targetName} from the guarded vault, and get out.`;
  } else if (missionType === 'kill') {
    const pool = PROCEDURAL_TARGETS.kill[loc.biomeId] || PROCEDURAL_TARGETS.kill.slums;
    const pick = rng.pick(pool);
    targetName = pick.name;
    targetTemplateId = pick.tpl;
    title = `HIT: ${targetName}`;
    desc = `Breach ${loc.districtName} (${loc.wx},${loc.wy}) ${floorCode} and eliminate high-value target ${targetName}.`;
  } else {
    const pool = PROCEDURAL_TARGETS.kidnap[loc.biomeId] || PROCEDURAL_TARGETS.kidnap.slums;
    const pick = rng.pick(pool);
    targetName = pick.name;
    targetTemplateId = pick.tpl;
    title = `SNATCH: ${targetName}`;
    desc = `Infiltrate ${loc.districtName} (${loc.wx},${loc.wy}) ${floorCode}, subdue ${targetName} (≤35% HP or EMP-stun), and press [E] adjacent to capture them ALIVE!`;
  }

  const rewardEddies = Math.round((150 + tier * 75 + playerLevel * 14) * (missionType === 'kidnap' ? 1.15 : 1.0));
  const rewardXp = Math.round(115 + tier * 55 + playerLevel * 18);
  const rewardMod = tier >= 2 && rng.chance(0.45);
  const rewardCybernetic = tier >= 3 && rng.chance(0.4);

  return {
    id: `m_${missionType}_${rng.int(1000, 9999)}`,
    missionType,
    title,
    giver: 'Fixer Nyx',
    targetName,
    targetTemplateId,
    desc,
    location: {
      wx: loc.wx,
      wy: loc.wy,
      depth,
      districtName: loc.districtName,
      biomeId: loc.biomeId,
      floorCode,
    },
    tier,
    rewardEddies,
    rewardXp,
    rewardMod,
    rewardCybernetic,
    rewardRep: { free_runners: 40 + tier * 15 },
    tracked: false,
    spawned: false,
    completed: false,
    failed: false,
    claimed: false,
  };
}
