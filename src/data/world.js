// Overworld Map Districts (7x5 Sprawl Grid), Biomes, and Procedural Fixer Contracts

export const WORLD_WIDTH = 7;
export const WORLD_HEIGHT = 5;

export const BIOMES = {
  hub: {
    id: 'hub',
    name: 'Rust Market (Safe Hub)',
    short: 'HUB',
    tier: 1,
    recLevel: 'Safe',
    safe: true,
    color: '#34d399',
    bgColor: '#0a1210',
    wallColor: '#36584b',
    floorColor: '#111816',
    accent: '#22d3ee',
    desc: 'Underground free-runner bazaar. Home to Doc Vex (Ripperdoc), Kestrel Arms, and Fixer Nyx.',
    enemies: [],
    maxDepth: 1,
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
    desc: 'Rain-slicked hab-blocks ruled by Chrome Scavs and Neo-Syndicate ronin.',
    enemies: ['scav_punk', 'scav_gunner', 'junk_drone', 'street_ronin'],
    boss: 'slum_boss',
    maxDepth: 3,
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
    desc: 'Flooded server vaults leaking corrosive coolant, haunted by Rogue AIs and Net-Witches.',
    enemies: ['cyber_hound', 'acid_slime_bot', 'net_witch', 'auto_turret', 'junk_drone'],
    boss: 'slum_boss',
    maxDepth: 3,
  },
  foundry: {
    id: 'foundry',
    name: 'OmniCorp Foundry',
    short: 'FND',
    tier: 3,
    recLevel: 'Lvl 4–6',
    color: '#fbbf24',
    bgColor: '#120e0a',
    wallColor: '#694a32',
    floorColor: '#15120f',
    accent: '#fb923c',
    desc: 'Heavy megacorp cyber-weapons factory patrolled by Riot Enforcers, Pyro-Mechs, and Turrets.',
    enemies: ['corp_enforcer', 'plasma_welder', 'syndicate_assassin', 'auto_turret'],
    boss: 'foundry_boss',
    maxDepth: 4,
  },
  spire: {
    id: 'spire',
    name: 'THE SPIRE (Megatower)',
    short: 'SPR',
    tier: 4,
    recLevel: 'Lvl 6+',
    color: '#22d3ee',
    bgColor: '#090e1a',
    wallColor: '#3b578c',
    floorColor: '#0e1422',
    accent: '#fbbf24',
    desc: 'OmniCorp citadel piercing the smog. Ascend to the Penthouse to confront the APEX ARCHON.',
    enemies: ['spire_sniper', 'black_ice_daemon', 'chrome_samurai', 'corp_enforcer'],
    boss: 'apex_archon',
    maxDepth: 3,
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

export function createWorldMap() {
  const grid = [];
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const row = [];
    for (let x = 0; x < WORLD_WIDTH; x++) {
      const biomeId = LAYOUT_CODES[y][x];
      const biome = BIOMES[biomeId];
      const isFinalSpire = x === 6 && y === 2;
      row.push({
        wx: x,
        wy: y,
        biomeId,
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
      desc: 'Eliminate 6 hostiles in Neon Slums sectors to keep Rust Market supply lines open.',
      type: 'kill_biome',
      targetBiome: 'slums',
      required: 6,
      progress: 0,
      rewardEddies: 180,
      rewardXp: 140,
      rewardBits: 6,
      rewardRep: { syndicate: 80, free_runners: 50 },
      completed: false,
      claimed: false,
    },
    {
      id: `c_hack_terms_${rng.int(100, 999)}`,
      title: 'Data-Vault Extraction',
      giver: 'Fixer Nyx',
      desc: 'Hack 3 Corporate/Data Terminals across any combat sectors to siphon encrypted schematics.',
      type: 'hack_terminal',
      required: 3,
      progress: 0,
      rewardEddies: 240,
      rewardXp: 180,
      rewardBits: 10,
      rewardLicense: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_slum_boss_${rng.int(100, 999)}`,
      title: 'Bounty: Krom-Jaw the Ripper King',
      giver: 'Fixer Nyx',
      desc: 'Hunt down KROM-JAW in Chrome Bazaar Ruins (East of Rust Market, Depth 2) and claim his chrome.',
      type: 'kill_enemy',
      targetEnemyId: 'slum_boss',
      required: 1,
      progress: 0,
      rewardEddies: 350,
      rewardXp: 280,
      rewardBits: 12,
      rewardCybernetic: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_foundry_boss_${rng.int(100, 999)}`,
      title: 'Sabotage: Titan-09 Warden',
      giver: 'Fixer Nyx',
      desc: 'Destroy TITAN-09 in OmniCorp Logistics (Foundry Depth 2) to weaken the Spire defenses.',
      type: 'kill_enemy',
      targetEnemyId: 'foundry_boss',
      required: 1,
      progress: 0,
      rewardEddies: 550,
      rewardXp: 450,
      rewardBits: 16,
      rewardLicense: true,
      completed: false,
      claimed: false,
    },
    {
      id: `c_apex_${rng.int(100, 999)}`,
      title: 'FINAL RUN: Break the Apex Archon',
      giver: 'Fixer Nyx',
      desc: 'Infiltrate APEX PENTHOUSE (Far East Spire, Depth 2) and terminate the APEX ARCHON.',
      type: 'kill_enemy',
      targetEnemyId: 'apex_archon',
      required: 1,
      progress: 0,
      rewardEddies: 1500,
      rewardXp: 1000,
      rewardBits: 30,
      completed: false,
      claimed: false,
    },
  ];
  return pool;
}
