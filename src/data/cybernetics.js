// 14 Rebalanced Game-Changing Cybernetics (Accessible pricing, snappy cooldowns, strong scaling)

// Ergonomic Left-Hand Cyberware Ability Hotkeys (Zero 1-0 Number Keys!)
export const ABILITY_KEYS = ['Q', 'R', 'F', 'T', 'Z', 'X', 'B', 'Y'];

export const CYBER_SLOTS = [
  { id: 'soul',     label: 'Soul / Brain',    slots: 2 },
  { id: 'head',     label: 'Head / Optics',   slots: 2 },
  { id: 'spine',    label: 'Spine / Reflex',  slots: 1 },
  { id: 'dermal',   label: 'Dermal / Skin',   slots: 2 },
  { id: 'skeletal', label: 'Skeletal / Core', slots: 3 },
  { id: 'hands',    label: 'Hands / Arms',    slots: 3 },
  { id: 'legs',     label: 'Legs / Drive',    slots: 2 },
];

export const CYBER_SLOT_COUNTS = Object.fromEntries(CYBER_SLOTS.map((s) => [s.id, s.slots]));
export const TOTAL_CYBER_SLOTS = CYBER_SLOTS.reduce((sum, s) => sum + s.slots, 0);

export function createEmptyCybernetics() {
  const out = {};
  for (const s of CYBER_SLOTS) {
    out[s.id] = new Array(s.slots).fill(null);
  }
  return out;
}

export function normalizeCybernetics(raw) {
  const out = createEmptyCybernetics();
  if (!raw || typeof raw !== 'object') return out;
  // First copy any implants already stored under valid current categories
  const seenNonStack = new Set();
  const placeImplant = (cid, preferredRegion = null, preferredIdx = null) => {
    if (typeof cid !== 'string' || !cid) return;
    const def = CYBERNETICS[cid];
    if (!def) return;
    if (!def.stackable && seenNonStack.has(cid)) return;
    const targetRegion = def.slot;
    const arr = out[targetRegion];
    if (!arr) return;
    let idx = preferredRegion === targetRegion && Number.isInteger(preferredIdx) && preferredIdx >= 0 && preferredIdx < arr.length && !arr[preferredIdx]
      ? preferredIdx
      : arr.findIndex((x) => !x);
    if (idx === -1) return;
    arr[idx] = cid;
    if (!def.stackable) seenNonStack.add(cid);
  };

  for (const [region, val] of Object.entries(raw)) {
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        placeImplant(val[i], region, i);
      }
    } else if (typeof val === 'string' && val) {
      placeImplant(val, region, 0);
    }
  }
  return out;
}

export function getInstalledCyberIds(cybernetics) {
  if (!cybernetics || typeof cybernetics !== 'object') return [];
  const ids = [];
  for (const val of Object.values(cybernetics)) {
    if (Array.isArray(val)) {
      for (const cid of val) {
        if (cid) ids.push(cid);
      }
    } else if (typeof val === 'string' && val) {
      ids.push(val);
    }
  }
  return ids;
}

export function parseCyberSlotRef(slotRef) {
  if (!slotRef) return null;
  if (typeof slotRef === 'object' && slotRef.region) {
    const idx = Number.isInteger(slotRef.index) ? slotRef.index : null;
    return { region: slotRef.region, index: idx };
  }
  const str = String(slotRef);
  if (str.includes(':')) {
    const [region, idxStr] = str.split(':');
    const idx = parseInt(idxStr, 10);
    if (CYBER_SLOT_COUNTS[region]) {
      return { region, index: Number.isInteger(idx) ? idx : null };
    }
  }
  if (CYBER_SLOT_COUNTS[str]) {
    return { region: str, index: null };
  }
  return null;
}

export const CYBERNETICS = {
  sandevistan: {
    id: 'sandevistan',
    name: 'Sandevistan Mk.IV Spine',
    slot: 'spine',
    licenseCost: 3,
    tier: 3,
    value: 850,
    color: '#22d3ee',
    icon: '⚡',
    archetype: 'Time-Dilation Assassin',
    shortDesc: 'Overclock Quickness to 260 (2–3 actions per enemy turn) with cyan afterimages.',
    mechanics: [
      'ACTIVE [Sandevistan]: For 5 personal turns, Quickness becomes 260, +3 PV, and +25% weapon damage.',
      'THERMAL DRAW: +10 Heat on engage and +20 Heat/second while active (Cooldown: 10 turns).',
      'PASSIVE: +15 base Quickness.',
    ],
    passive: { quickness: 15 },
    abilities: [
      {
        id: 'sandevistan_surge',
        name: 'Sandevistan',
        keyHint: 'SDV',
        targetMode: 'self',
        cooldown: 10,
        heatCost: 10,
        heatPerSec: 20,
        ramCost: 0,
        energyCost: 0,
        desc: 'Bullet Time: 260 Quickness, +3 PV, +25% weapon dmg for 5s (+20 Heat/s while active).',
      },
    ],
  },

  mantis_blades: {
    id: 'mantis_blades',
    name: 'Mantis Monoblades',
    slot: 'hands',
    licenseCost: 2,
    tier: 2,
    value: 380,
    color: '#f472b6',
    icon: '⚔',
    archetype: 'Lunge & Dismember',
    shortDesc: 'Level-scaling monofilament arm-blades + Apex Leap execution dash.',
    mechanics: [
      'PASSIVE: Built-in Mantis Blades scaling with AGI/STR (shreds AV + Bleed). THERMAL DRAW: +5 Heat per hit.',
      'ACTIVE [Apex Leap]: Leap up to 4 tiles onto a target for a guaranteed-crit double slash (+20 Heat + 5/hit). Kills reset cooldown!',
    ],
    passive: {
      naturalWeapon: {
        name: 'Mantis Monoblades',
        damage: '2d7+2',
        pv: 8,
        pvCap: 17,
        finesse: true,
        damageType: 'monomolecular',
        shredAV: 1,
        bleedChance: 0.45,
        isMantis: true,
        heatOnHit: 5,
      },
    },
    abilities: [
      {
        id: 'apex_leap',
        name: 'Apex Leap',
        keyHint: 'LEAP',
        targetMode: 'enemy',
        range: 4,
        cooldown: 5,
        heatCost: 20,
        ramCost: 0,
        energyCost: 750,
        desc: 'Lunge up to 4 tiles for a guaranteed-crit Mantis double slash (+20 Heat, +5 Heat per blade hit).',
      },
    ],
  },

  cyberdeck: {
    id: 'cyberdeck',
    name: 'Kiroshi Raven Cyberdeck',
    slot: 'soul',
    licenseCost: 2,
    tier: 2,
    value: 560,
    color: '#34d399',
    icon: '◈',
    archetype: 'Netrunner / Hacker',
    shortDesc: 'Unlocks Neural RAM and high-heat Breach quickhacks (Burnout, Daemon Hijack, Sector Ping).',
    mechanics: [
      'PASSIVE: +14 Max RAM, +3 RAM regen/turn, +2 INT. Hack terminals remotely from range 6.',
      'ACTIVE [Synapse Burnout]: Scaling Neural damage bypassing physical AV; explodes on kill (+36 Heat).',
      'ACTIVE [Daemon Hijack]: Turn enemy turrets, drones, or cyborgs into permanent/timed allies (+48 Heat)!',
      'ACTIVE [Sector Ping]: Reveal all enemies, loot, and vaults across the entire sector (+28 Heat).',
    ],
    passive: { maxRam: 14, ramRegen: 3, stats: { INT: 2 } },
    abilities: [
      {
        id: 'hack_burnout',
        name: 'Synapse Burn',
        keyHint: 'BURN',
        targetMode: 'enemy',
        range: 8,
        cooldown: 2,
        heatCost: 36,
        ramCost: 4,
        energyCost: 600,
        desc: 'Fry target neural link (bypasses physical AV, scales with INT & Level). Explodes on kill (+36 Heat).',
      },
      {
        id: 'hack_hijack',
        name: 'Daemon Hijack',
        keyHint: 'HACK',
        targetMode: 'enemy',
        range: 7,
        cooldown: 8,
        heatCost: 48,
        ramCost: 6,
        energyCost: 650,
        desc: 'Subvert target drone, turret, or cyborg to fight for you (permanent on bots; +48 Heat).',
      },
      {
        id: 'hack_ping',
        name: 'Sector Ping',
        keyHint: 'PING',
        targetMode: 'self',
        cooldown: 10,
        heatCost: 28,
        ramCost: 3,
        energyCost: 350,
        desc: 'Pulse local subnet: reveals all enemies, terminals, and loot through walls for 14 turns (+28 Heat).',
      },
    ],
  },

  spider_rig: {
    id: 'spider_rig',
    name: 'Arasaka Spider-Rig (Extra Arms)',
    slot: 'spine',
    licenseCost: 3,
    tier: 3,
    value: 780,
    color: '#fb923c',
    icon: '✶',
    archetype: 'Quad-Wielder / Gun-Fu',
    shortDesc: 'Bolts 2 extra servo-arms onto your spine, adding 2 extra weapon slots + multi-strike!',
    mechanics: [
      'PASSIVE: Unlocks 2 Extra Weapon Slots (Servo-Hand L & Servo-Hand R) in Inventory!',
      'PASSIVE: Every melee attack triggers cascading extra-arm strikes (+35% proc, +5 Heat per extra-arm hit).',
      'ACTIVE [Quad Flurry]: Strike ALL adjacent enemies with every equipped melee weapon (+30 Heat).',
    ],
    passive: { extraHands: 2, offhandChanceBonus: 0.35 },
    abilities: [
      {
        id: 'spider_flurry',
        name: 'Quad Flurry',
        keyHint: 'FLRY',
        targetMode: 'self',
        cooldown: 5,
        heatCost: 30,
        ramCost: 0,
        energyCost: 850,
        desc: 'Unleash every equipped melee arm in a 360-degree cyclone hitting all adjacent foes.',
      },
    ],
  },

  optical_cloak: {
    id: 'optical_cloak',
    name: 'Phase-Shift Optical Cloak',
    slot: 'dermal',
    licenseCost: 2,
    tier: 2,
    value: 440,
    color: '#c084fc',
    icon: '◌',
    archetype: 'Ghost Infiltrator',
    shortDesc: 'Active optical camouflage. Strikes from stealth deal devastating Ghost Ambush crits.',
    mechanics: [
      'ACTIVE [Phase Cloak]: Become Invisible for 8 turns (+10 Heat on engage, +10 Heat/second while cloaked).',
      'PASSIVE: Attacking from Cloak triggers Ghost Ambush (+6 PV, guaranteed Crit, Bleed) and passes lasers safely.',
      'PASSIVE: +15 Move Speed.',
    ],
    passive: { moveSpeed: 15, stealthAmbush: true },
    abilities: [
      {
        id: 'phase_cloak',
        name: 'Phase Cloak',
        keyHint: 'CLK',
        targetMode: 'self',
        cooldown: 9,
        heatCost: 10,
        heatPerSec: 10,
        ramCost: 2,
        energyCost: 350,
        desc: 'Vanish from optics for 8s (+10 Heat/s while active). Next attack deals a Ghost Ambush crit.',
      },
    ],
  },

  drone_bay: {
    id: 'drone_bay',
    name: 'Micro-Drone Fabrication Bay',
    slot: 'spine',
    licenseCost: 2,
    tier: 2,
    value: 540,
    color: '#22d3ee',
    icon: '❖',
    archetype: 'Swarm Rigger / Summoner',
    shortDesc: 'Fabricate level-scaling Hover-Turret Drones and EMP-Beetles directly onto the map (drone damage feeds back as Heat!).',
    mechanics: [
      'PASSIVE [Neural Tether]: Command up to 3 autonomous allied drones (scale with INT & Level). +6 Max RAM.',
      'THERMAL FEEDBACK: Any damage dealt to your allied drones is transmitted straight into your Heat gauge!',
      'ACTIVE [Gun-Drone]: Spawn an allied laser hover-turret (+32 Heat). ACTIVE [EMP Beetle]: Seeker EMP bot (+28 Heat).',
    ],
    passive: { maxDrones: 3, maxRam: 6, ramRegen: 1 },
    abilities: [
      {
        id: 'deploy_gun_drone',
        name: 'Gun-Drone',
        keyHint: 'DRN',
        targetMode: 'tile',
        range: 4,
        cooldown: 6,
        heatCost: 32,
        ramCost: 2,
        energyCost: 700,
        desc: 'Fabricate an allied Hover-Turret Drone (+32 Heat; damage dealt to drone feeds back as Heat!).',
      },
      {
        id: 'deploy_emp_beetle',
        name: 'EMP Beetle',
        keyHint: 'BTL',
        targetMode: 'tile',
        range: 4,
        cooldown: 5,
        heatCost: 28,
        ramCost: 2,
        energyCost: 650,
        desc: 'Deploy a Kamikaze EMP Beetle (+28 Heat; damage dealt to drone feeds back as Heat!).',
      },
    ],
  },

  grapple_winch: {
    id: 'grapple_winch',
    name: 'Grapple Winch & Mag-Pulser',
    slot: 'hands',
    licenseCost: 2,
    tier: 2,
    value: 240,
    color: '#fbbf24',
    icon: '⇶',
    archetype: 'Tactical Displacer',
    shortDesc: 'Yank enemies into melee/stun OR zip yourself across walls, acid, and enemies.',
    mechanics: [
      'ACTIVE [Mag-Grapple]: Target an ENEMY (range 7) to yank them adjacent + Stun 2 turns + impact dmg. Target a TILE/WALL to zip yourself across hazards!',
      'PASSIVE: +2 STR.',
    ],
    passive: { stats: { STR: 2 } },
    abilities: [
      {
        id: 'mag_grapple',
        name: 'Mag-Grapple',
        keyHint: 'GRPL',
        targetMode: 'any',
        range: 7,
        cooldown: 3,
        heatCost: 22,
        ramCost: 0,
        energyCost: 550,
        desc: 'Target enemy: yank to you + stun 2t. Target tile/wall: zip yourself across hazards!',
      },
    ],
  },

  thruster_legs: {
    id: 'thruster_legs',
    name: 'Thrust-Vector Ankles & Jump-Jets',
    slot: 'legs',
    tier: 2,
    value: 290,
    color: '#fb923c',
    icon: '⇪',
    archetype: 'Rocket-Dash Striker',
    shortDesc: 'Thrust-vector Dodge-Dash (+55% distance, +8 Heat/dash) + Rocket Slam shockwave.',
    mechanics: [
      'PASSIVE [Thrust-Vector Dash]: Dodge-Dash [SPACE] surges +55% farther & faster with shorter cooldown (+8 Heat per dash).',
      'PASSIVE: +15 Move Speed and immunity to floor Acid corrosion.',
      'ACTIVE [Rocket Slam]: Jump up to 5 tiles ignoring obstacles (+22 Heat); landing knocks adjacent foes back 2 tiles.',
    ],
    passive: { moveSpeed: 15, thrustDash: true },
    abilities: [
      {
        id: 'rocket_slam',
        name: 'Rocket Slam',
        keyHint: 'JUMP',
        targetMode: 'tile',
        range: 5,
        aoeRadius: 1,
        cooldown: 5,
        heatCost: 22,
        ramCost: 0,
        energyCost: 650,
        desc: 'Boost-jump up to 5 tiles (+22 Heat). Landing triggers a knockback shockwave.',
      },
    ],
  },

  reactive_shield: {
    id: 'reactive_shield',
    name: 'Subdermal Shield & EMP Core',
    slot: 'dermal',
    licenseCost: 2,
    tier: 2,
    value: 460,
    color: '#38bdf8',
    icon: '⬡',
    archetype: 'Kinetic Juggernaut',
    shortDesc: 'Projects a regenerating Holo-Shield that stores absorbed damage for an EMP Nova.',
    mechanics: [
      'PASSIVE: +36 Max Holo-Shield (+2 AV). Absorbing hits builds Capacitor Charge (+4 Heat per absorbed hit).',
      'ACTIVE [EMP Nova]: Discharge Capacitor in a radius-3 Electric blast + 3-turn EMP Stun (+34 Heat).',
    ],
    passive: { maxShield: 36, av: 2, empCapacitor: true },
    abilities: [
      {
        id: 'emp_nova',
        name: 'EMP Nova',
        keyHint: 'NOVA',
        targetMode: 'self',
        aoeRadius: 3,
        cooldown: 6,
        heatCost: 34,
        ramCost: 0,
        energyCost: 650,
        desc: 'Blast all foes within 3 tiles with Electric damage (scaled by Capacitor Charge) + 3-turn EMP Stun.',
      },
    ],
  },

  smart_optics: {
    id: 'smart_optics',
    name: 'Smart-Link Targeting Optics',
    slot: 'head',
    licenseCost: 2,
    tier: 2,
    value: 480,
    color: '#fb7185',
    icon: '◎',
    archetype: 'Curve-Shot Marksman',
    shortDesc: 'Smart bullets curve past cover, +3 Ranged PV, +25% crit, and unlock Multi-Lock Salvo.',
    mechanics: [
      'PASSIVE: Ranged shots curve around cover, +3 Ranged PV, +25% Crit, +3 Vision (+4 Heat per smart-curved shot).',
      'ACTIVE [Multi-Lock Salvo]: Fire your equipped ranged weapon at up to 3 visible enemies (+32 Heat)!',
    ],
    passive: { smartLink: true, rangedPV: 3, rangedCritBonus: 25, fovBonus: 3 },
    abilities: [
      {
        id: 'multi_lock_salvo',
        name: 'Multi-Salvo',
        keyHint: 'LOCK',
        targetMode: 'self',
        cooldown: 5,
        heatCost: 32,
        ramCost: 2,
        energyCost: 850,
        desc: 'Smart-lock up to 3 visible hostiles and fire a curved salvo at all of them at once.',
      },
    ],
  },

  biomonitor: {
    id: 'biomonitor',
    name: 'Adrenal Biomonitor & Defib',
    slot: 'skeletal',
    licenseCost: 2,
    tier: 3,
    value: 680,
    color: '#fb7185',
    icon: '♥',
    archetype: 'Undying Berserker',
    shortDesc: 'Auto-revives you on lethal damage + triggers Adrenal Blood Rage below 50% HP.',
    mechanics: [
      'PASSIVE [Second Heart]: Once per sector, lethal damage triggers Emergency Defib (45% HP + shockwave; cannot save a blown head!).',
      'PASSIVE [Blood Rage]: Below 50% HP, +40 QN, +3 Melee PV, 20% melee lifesteal (+6 Heat/s while enraged). +2 TOU.',
    ],
    passive: { secondHeart: true, adrenalRage: true, stats: { TOU: 2 } },
    abilities: [],
  },

  plasma_vent: {
    id: 'plasma_vent',
    name: 'Thermoptic Plasma Vent',
    slot: 'hands',
    licenseCost: 2,
    tier: 3,
    value: 520,
    color: '#fb923c',
    icon: '♨',
    archetype: 'Pyro-Tech Area Denial',
    shortDesc: 'Exhaust up to 50 Cyber-Heat as a cone of molten plasma that ignites the ground and melts armor.',
    mechanics: [
      'PASSIVE: +25 Max Heat capacity and full Fire immunity.',
      'ACTIVE [Plasma Vent]: Vent up to 50 Heat into a 4-tile plasma cone — bonus dmg per Heat vented, melts 2 AV, ignites tiles!',
    ],
    passive: { maxHeat: 25, fireImmune: true },
    abilities: [
      {
        id: 'thermal_purge',
        name: 'Plasma Vent',
        keyHint: 'VENT',
        targetMode: 'cone',
        coneHalfAngle: 0.65,
        range: 4,
        cooldown: 6,
        heatCost: 0,
        ramCost: 0,
        energyCost: 750,
        desc: 'Vent up to 50 Heat in a plasma cone toward cursor: melts 2 AV, ignites tiles, bonus dmg per Heat.',
      },
    ],
  },

  autodoc_rig: {
    id: 'autodoc_rig',
    name: 'Portable Auto-Doc Med-Rig',
    slot: 'soul',
    licenseCost: 1,
    tier: 2,
    value: 200,
    color: '#34d399',
    icon: '✚',
    archetype: 'Field Medic / Chrome Swapper',
    shortDesc: 'Swap cybernetics anywhere without a Ripperdoc + emergency Nanite Surge heal & small 20H vent.',
    mechanics: [
      'PASSIVE: Install or swap cybernetics anywhere (no Ripperdoc needed!). +2 INT.',
      'ACTIVE [Nanite Surge]: Emergency field heal (35% HP), purges Bleed/Burn, vents 20 Heat.',
    ],
    passive: { fieldSurgery: true, stats: { INT: 2 } },
    abilities: [
      {
        id: 'nanite_surge',
        name: 'Nanite Surge',
        keyHint: 'HEAL',
        targetMode: 'self',
        cooldown: 10,
        heatCost: 0,
        ramCost: 3,
        energyCost: 600,
        desc: 'Spend 3 RAM: heal 35% HP, purge Bleed/Burn/Corrosion, and vent 20 Heat.',
      },
    ],
  },

  chrono_tether: {
    id: 'chrono_tether',
    name: 'Chrono-Tether Anchor (Precog)',
    slot: 'soul',
    licenseCost: 3,
    tier: 4,
    value: 980,
    color: '#c084fc',
    icon: '⧗',
    archetype: 'Quantum Time-Looper',
    shortDesc: 'Qud Precognition! Anchor your timeline and rewind bad fights or lethal hits.',
    mechanics: [
      'ACTIVE [Chrono-Loop]: Drop a 12-turn timeline anchor saving HP, Shield, position, and ammo.',
      'Trigger again (or take lethal damage!) while anchored to REWIND back to your anchor — keeping map intel!',
      'PASSIVE: +2 INT, +4 Max RAM.',
    ],
    passive: { stats: { INT: 2 }, maxRam: 4 },
    abilities: [
      {
        id: 'chrono_anchor',
        name: 'Chrono-Loop',
        keyHint: 'TIME',
        targetMode: 'self',
        cooldown: 14,
        heatCost: 36,
        ramCost: 4,
        energyCost: 200,
        desc: 'Set a 12-turn timeline anchor. Trigger again (or cheat death!) to rewind position, HP, and ammo.',
      },
    ],
  },

  internal_coolant: {
    id: 'internal_coolant',
    name: 'Internal Coolant Loop',
    slot: 'skeletal',
    stackable: true,
    tier: 2,
    value: 420,
    color: '#38bdf8',
    icon: '❄',
    archetype: 'Cryo Thermal Governor',
    shortDesc: 'Uses a Skeletal core slot to pump cryo-coolant (-2.5 Heat/s) — one of the ONLY ways to upgrade Heat cooling.',
    mechanics: [
      'PASSIVE [Cryo-Circulation]: Continuously dissipates +2.5 Heat/second (never halved by Overheat!) and grants +15 Max Heat.',
      'PASSIVE [Thermal Governor]: Completely blocks Critical-tier HP burn and cuts Overheat meltdown damage by 75%.',
      'STACKABLE: Can be wired into multiple Skeletal sockets if you sacrifice other core/organ chrome.',
    ],
    passive: { heatCool: 2.5, maxHeat: 15, thermalGovernor: true },
    abilities: [],
  },

  cryo_dermal: {
    id: 'cryo_dermal',
    name: 'Subdermal Cryo-Radiator Mesh',
    slot: 'dermal',
    tier: 2,
    value: 320,
    color: '#38bdf8',
    icon: '❄',
    archetype: 'Thermal Dissipation Weave',
    shortDesc: 'Dermal micro-radiator fins that passively bleed +2 Heat/s and grant +10 Max Heat (occupies a Dermal slot).',
    mechanics: [
      'PASSIVE [Dermal Radiators]: Continuously dissipates +2 Heat/second and grants +10 Max Heat.',
      'PASSIVE: +1 AV and reduces Burning damage by 50%.',
    ],
    passive: { heatCool: 2, maxHeat: 10, av: 1 },
    abilities: [],
  },

  // === EXPANDED CYBERWARE VARIETY ACROSS ALL 7 CATEGORIES ===

  cyberdeck_pyro: {
    id: 'cyberdeck_pyro',
    name: 'Militech "Hellfire" Thermal Deck',
    slot: 'soul',
    tier: 2,
    value: 500,
    color: '#f97316',
    icon: '🔥',
    archetype: 'Pyro-Netrunner',
    shortDesc: 'High-heat combat thermal deck that overheats enemy chrome, igniting targets & nearby tiles in searing flames.',
    mechanics: [
      'PASSIVE: +10 Max RAM, +2 RAM regen/turn, +1 INT. Remote terminal hacking (range 6).',
      'ACTIVE [Thermal Overwrite]: Ignites target for heavy Thermal dmg + 5-turn Burn DoT and sets adjacent tiles ablaze (+40 Heat, 4 RAM).',
    ],
    passive: { maxRam: 10, ramRegen: 2, stats: { INT: 1 }, isCyberdeck: true },
    abilities: [
      {
        id: 'hack_pyro_burn',
        name: 'Thermal Overwrite',
        keyHint: 'PYRO',
        targetMode: 'enemy',
        range: 8,
        cooldown: 3,
        heatCost: 40,
        ramCost: 4,
        energyCost: 600,
        desc: 'Cook enemy implants from inside: heavy Thermal dmg, 5-turn Burn DoT, & ignites tiles (+40 Heat).',
      },
    ],
  },

  cyberdeck_emp: {
    id: 'cyberdeck_emp',
    name: 'Zetatech "Static-Blind" Jammer Deck',
    slot: 'soul',
    tier: 2,
    value: 510,
    color: '#38bdf8',
    icon: '⚡',
    archetype: 'Disruptor / Jammer',
    shortDesc: 'High-heat EW deck that electrocutes targets while scrambling their optics (-3 PV / -30% dmg) and arcing through water.',
    mechanics: [
      'PASSIVE: +12 Max RAM, +2 RAM regen/turn, +1 INT. Remote terminal hacking (range 6).',
      'ACTIVE [Optic-Arc Scramble]: Electrocutes target (+bonus vs shields/bots), inflicts 5t Optic Scramble (-30% outgoing damage & -3 PV), & arcs through water (+38 Heat, 4 RAM).',
    ],
    passive: { maxRam: 12, ramRegen: 2, stats: { INT: 1 }, isCyberdeck: true },
    abilities: [
      {
        id: 'hack_static_blind',
        name: 'Optic-Arc',
        keyHint: 'ARC',
        targetMode: 'enemy',
        range: 8,
        cooldown: 3,
        heatCost: 38,
        ramCost: 4,
        energyCost: 600,
        desc: 'Electrocute target (arcs in water) and scramble their optics for 5 turns (-3 PV & -30% damage; +38 Heat).',
      },
    ],
  },

  cyberdeck_cascade: {
    id: 'cyberdeck_cascade',
    name: 'Arasaka "Cranial Cascade" Blackwall Deck',
    slot: 'soul',
    tier: 4,
    value: 920,
    color: '#ff1f44',
    icon: '☠',
    archetype: 'Forbidden Blackwall Demon',
    shortDesc: 'Detonates victims\' skulls and CHAINS to nearby hostiles — extreme thermal load (+42 base +22/jump, risking self-detonation!).',
    mechanics: [
      'PASSIVE: +14 Max RAM, +3 RAM regen/turn, +3 INT. Remote terminal hacking (range 6).',
      'ACTIVE [Synapse Detonation]: Massive neural strike that BLOWS VICTIMS\' HEADS UP and chains to nearby foes within 4 tiles (+42 base Heat, 5 RAM).',
      'BLACKWALL RISK: Every chain jump slams +22 feedback Heat directly into YOUR skull — chaining too far overheats YOU and can BLOW YOUR OWN HEAD UP!',
    ],
    passive: { maxRam: 14, ramRegen: 3, stats: { INT: 3 }, isCyberdeck: true },
    abilities: [
      {
        id: 'hack_cranial_cascade',
        name: 'Cranial Cascade',
        keyHint: 'POP!',
        targetMode: 'enemy',
        range: 8,
        cooldown: 6,
        heatCost: 42,
        ramCost: 5,
        energyCost: 650,
        desc: 'Detonate enemy cranium & CHAIN to foes within 4 tiles! DANGER: +42 base +22 Heat per jump!',
      },
    ],
  },

  kestrel_recon_eye: {
    id: 'kestrel_recon_eye',
    name: 'Kiroshi "Predator" Thermal Optics',
    slot: 'head',
    tier: 2,
    value: 310,
    color: '#f59e0b',
    icon: '◉',
    archetype: 'Hunter / Weakpoint Marksman',
    shortDesc: 'Wide-spectrum thermal optics (+5 Vision, +2 Weapon PV) that paint enemy armor weakpoints.',
    mechanics: [
      'PASSIVE: +5 Vision Radius, +2 Ranged & Melee PV.',
      'ACTIVE [Target Weakpoint]: Paint a hostile for 6 turns (+5 PV and +40% Crit chance against marked targets; +22 Heat).',
    ],
    passive: { fovBonus: 5, pvBonus: 2 },
    abilities: [
      {
        id: 'mark_weakpoint',
        name: 'Mark Target',
        keyHint: 'MARK',
        targetMode: 'enemy',
        range: 10,
        cooldown: 4,
        heatCost: 22,
        ramCost: 1,
        energyCost: 300,
        desc: 'Lock thermal weakpoints on target for 6t (+5 PV and +40% Crit chance on all hits against them).',
      },
    ],
  },

  berserk_spine: {
    id: 'berserk_spine',
    name: 'Militech "Berserk" Mk.V Spine',
    slot: 'spine',
    tier: 3,
    value: 740,
    color: '#ef4444',
    icon: '💢',
    archetype: 'Unstoppable Melee Juggernaut',
    shortDesc: 'Single-slot Spine combat stimulator: +60% melee damage, +5 AV, & melee kill lifesteal while active (+16 Heat/s).',
    mechanics: [
      'ACTIVE [Berserk Overdrive]: For 6s, gain +60% Melee Damage, +5 AV, +3 Melee PV, and melee kills heal 15% Max HP.',
      'THERMAL DRAW: +14 Heat on engage and +16 Heat/second while active (Cooldown: 10 turns).',
      'PASSIVE: +2 STR, +15 Max HP.',
    ],
    passive: { stats: { STR: 2 }, maxHp: 15 },
    abilities: [
      {
        id: 'berserk_overdrive',
        name: 'Berserk',
        keyHint: 'RAGE',
        targetMode: 'self',
        cooldown: 10,
        heatCost: 14,
        heatPerSec: 16,
        ramCost: 0,
        energyCost: 0,
        desc: 'For 6s: +60% Melee dmg, +5 AV, +3 Melee PV, kills heal 15% HP (+16 Heat/s while active).',
      },
    ],
  },

  subdermal_carapace: {
    id: 'subdermal_carapace',
    name: 'Arasaka Titanium Dermal Mesh',
    slot: 'dermal',
    tier: 3,
    value: 470,
    color: '#94a3b8',
    icon: '⛨',
    archetype: 'Armored Tank',
    shortDesc: 'Subdermal titanium plating (+4 AV, +25 Max HP) with an active Ballistic Lock hardening surge.',
    mechanics: [
      'PASSIVE: +4 Base AV and +25 Max HP.',
      'ACTIVE [Ballistic Lock]: Lock dermal plates rigid for 4 turns (+6 extra AV; +24 Heat).',
    ],
    passive: { av: 4, maxHp: 25 },
    abilities: [
      {
        id: 'ballistic_lock',
        name: 'Ballistic Lock',
        keyHint: 'LOCK',
        targetMode: 'self',
        cooldown: 7,
        heatCost: 24,
        ramCost: 0,
        energyCost: 300,
        desc: 'Harden dermal plates for 4 turns: +6 AV against all physical and thermal fire (+24 Heat).',
      },
    ],
  },

  titanium_bones: {
    id: 'titanium_bones',
    name: 'Dense-Alloy Skeletal Frame',
    slot: 'skeletal',
    tier: 3,
    value: 490,
    color: '#cbd5e1',
    icon: '🦴',
    archetype: 'Heavy Bruiser',
    shortDesc: 'Reinforced tungsten-titanium skeleton (+3 STR, +2 TOU, +30 Max HP) with a Seismic Stomp shockwave.',
    mechanics: [
      'PASSIVE: +3 STR, +2 TOU, +30 Max HP.',
      'ACTIVE [Seismic Stomp]: Slam the deck, dealing heavy kinetic dmg + 2-tile knockback + 2t stun to all adjacent foes (+24 Heat).',
    ],
    passive: { stats: { STR: 3, TOU: 2 }, maxHp: 30 },
    abilities: [
      {
        id: 'seismic_stomp',
        name: 'Seismic Stomp',
        keyHint: 'STMP',
        targetMode: 'self',
        aoeRadius: 2,
        cooldown: 5,
        heatCost: 24,
        ramCost: 0,
        energyCost: 650,
        desc: 'Crush the floor around you (radius 2): kinetic impact, 2-tile knockback, and 2t stagger (+24 Heat).',
      },
    ],
  },

  gorilla_arms: {
    id: 'gorilla_arms',
    name: 'Kendachi Gorilla Knuckles',
    slot: 'hands',
    tier: 2,
    value: 390,
    color: '#fb923c',
    icon: '✊',
    archetype: 'Wall-Slam Brawler',
    shortDesc: 'Hydraulic smash-fists (2d8+3 kinetic, +2 knockback, +6 Heat/hit) with Shockwave Uppercut.',
    mechanics: [
      'PASSIVE: Built-in Gorilla Knuckles (2d8+3 kinetic, +2 knockback, shreds 2 AV; +6 Heat/hit). +2 STR.',
      'ACTIVE [Shockwave Uppercut]: Launch an adjacent enemy 4 tiles backward into walls/foes (+24 Heat).',
    ],
    passive: {
      stats: { STR: 2 },
      naturalWeapon: {
        name: 'Gorilla Knuckles',
        damage: '2d8+3',
        pv: 8,
        pvCap: 16,
        finesse: false,
        damageType: 'kinetic',
        shredAV: 2,
        knockback: 2,
        accuracy: 1,
        heatOnHit: 6,
      },
    },
    abilities: [
      {
        id: 'gorilla_uppercut',
        name: 'Uppercut',
        keyHint: 'SMASH',
        targetMode: 'enemy',
        range: 2,
        cooldown: 4,
        heatCost: 24,
        ramCost: 0,
        energyCost: 700,
        desc: 'Hydraulic uppercut sending a target flying 4 tiles into walls/enemies (+24 Heat).',
      },
    ],
  },

  monowire_whip: {
    id: 'monowire_whip',
    name: 'Zetatech Thermal Monowire',
    slot: 'hands',
    tier: 3,
    value: 450,
    color: '#f43f5e',
    icon: '〰',
    archetype: 'Mid-Range Cleave Assassin',
    shortDesc: 'Superheated filament wrist-whip (Burn + Bleed, +4 Heat/hit) with a 3-tile Thermal Garrote sweep.',
    mechanics: [
      'PASSIVE: Built-in Thermal Monowire (2d5+2 monomolecular, 40% Burn & 40% Bleed; +4 Heat/hit). +1 AGI.',
      'ACTIVE [Thermal Garrote]: Sweep a 3-tile fiery monowire arc slicing & igniting every foe in range (+26 Heat).',
    ],
    passive: {
      stats: { AGI: 1 },
      naturalWeapon: {
        name: 'Thermal Monowire',
        damage: '2d5+2',
        pv: 7,
        pvCap: 15,
        finesse: true,
        damageType: 'monomolecular',
        burnChance: 0.4,
        bleedChance: 0.4,
        accuracy: 2,
        heatOnHit: 4,
      },
    },
    abilities: [
      {
        id: 'monowire_sweep',
        name: 'Thermal Garrote',
        keyHint: 'WHIP',
        targetMode: 'cone',
        coneHalfAngle: 0.95,
        range: 3,
        cooldown: 4,
        heatCost: 26,
        ramCost: 0,
        energyCost: 700,
        desc: 'Lash a 3-tile molten monowire arc hitting, bleeding, and igniting all foes in the cone (+26 Heat).',
      },
    ],
  },

  lynx_paws: {
    id: 'lynx_paws',
    name: 'Zetatech Lynx-Paw Tendons',
    slot: 'legs',
    tier: 2,
    value: 260,
    color: '#a78bfa',
    icon: '🐾',
    archetype: 'Silent Stalker',
    shortDesc: 'Noise-dampening carbon tendons (+25 Move Speed, +10 Quickness, quieter footsteps) + low-heat Phantom Vault.',
    mechanics: [
      'PASSIVE: +25 Move Speed, +10 Quickness, and muffled footsteps (enemies detect you 35% closer).',
      'ACTIVE [Phantom Vault]: Silent 4-tile blink-step over hazards & bullets for minimal thermal signature (+12 Heat).',
    ],
    passive: { moveSpeed: 25, quickness: 10, silentStep: true },
    abilities: [
      {
        id: 'phantom_vault',
        name: 'Phantom Vault',
        keyHint: 'VAULT',
        targetMode: 'tile',
        range: 4,
        cooldown: 4,
        heatCost: 12,
        ramCost: 0,
        energyCost: 350,
        desc: 'Silently vault up to 4 tiles over cover and traps with low heat draw (+12 Heat).',
      },
    ],
  },
};

export const CYBERNETIC_SPECS = {
  sandevistan: {
    mfr: 'MILITECH BLACK-OPS',
    serial: 'SDV-04 // 992-X',
    material: 'Ti-6Al-4V / Carbon Spine',
    iface: 'Direct Reflex Bus (C1–T12)',
    grade: 'MIL-SPEC',
    docNote: '"Bolts straight onto your vertebrae. Don\'t blink while it\'s hot or you\'ll fry your own optic nerve."',
  },
  mantis_blades: {
    mfr: 'ARASAKA ARMS',
    serial: 'MNT-2B // 410-K',
    material: 'Monomolecular Ceramic Edge',
    iface: 'Dual-Forearm Hinge Actuator',
    grade: 'BLACK-OPS',
    docNote: '"Cleanest split-forearm hinges in the Sprawl. Keep oil in the knuckles and they\'ll shear steel."',
  },
  cyberdeck: {
    mfr: 'KIROSHI NET-SYS',
    serial: 'RVN-77 // ICE-0',
    material: 'Shielded Matte Alloy / PCB',
    iface: 'Twin Temporal Neural Jacks',
    grade: 'CORP-PROTO',
    docNote: '"Fell off a Spire courier truck. Still has military breach daemons burned into the ROM."',
  },
  spider_rig: {
    mfr: 'ARASAKA HEAVY',
    serial: 'SPD-4X // 808-R',
    material: 'Reinforced Servo-Titanium',
    iface: 'Dorsal Motor-Cortex Split',
    grade: 'PROTOTYPE',
    docNote: '"Four arms mean four blades. Takes two hours of spine-drilling to wire the extra nerve clusters."',
  },
  optical_cloak: {
    mfr: 'ZETATECH STEALTH',
    serial: 'PHS-09 // VLT-3',
    material: 'Metamaterial Prism Array',
    iface: 'Subdermal Photonic Mesh',
    grade: 'BLACK-OPS',
    docNote: '"Bends light right around your chrome. Security lasers won\'t even see you cross the threshold."',
  },
  drone_bay: {
    mfr: 'OMNICORP ROBOTICS',
    serial: 'DRN-3M // FAB-9',
    material: 'Composite Hangar / Copper',
    iface: 'Sub-Vocal Swarm Telemetry',
    grade: 'CORP-PROTO',
    docNote: '"Prints killer micro-drones out of dorsal alloy slugs. Watch your shoulders in tight corridors."',
  },
  grapple_winch: {
    mfr: 'KENDACHI INDUSTRIAL',
    serial: 'GRP-6V // MAG-2',
    material: 'Braided Tungsten Cable',
    iface: 'Forearm Hydraulic Spool',
    grade: 'INDUSTRIAL',
    docNote: '"Salvaged from orbital dockworkers. Yanks riot troopers right off their boots."',
  },
  thruster_legs: {
    mfr: 'MILITECH AEROSPACE',
    serial: 'JJP-05 // VEC-8',
    material: 'Carbon-Steel Reverse Joint',
    iface: 'Ankle Gyro & Thrust Bus',
    grade: 'MIL-SPEC',
    docNote: '"Acid-proof alloy shins with twin vector thrusters. Try not to crater my clinic floor on the test hop."',
  },
  reactive_shield: {
    mfr: 'OMNICORP DEFENSE',
    serial: 'SHD-11 // CAP-4',
    material: 'Hex-Plate / Arc Capacitor',
    iface: 'Sternum Subdermal Bus',
    grade: 'MIL-SPEC',
    docNote: '"Soaks bullets, stores the kinetic kick in copper coils, then dumps it back as an EMP blast."',
  },
  smart_optics: {
    mfr: 'KIROSHI OPTICS',
    serial: 'SMR-3K // OC-77',
    material: 'Multi-Focal Ruby Quartz',
    iface: 'Direct Optic-Nerve Tap',
    grade: 'CORP-PROTO',
    docNote: '"Three lenses, zero blind spots. Pairs with smart-gyro rounds to curve shots right past cover."',
  },
  biomonitor: {
    mfr: 'BIOTECHNICA MED',
    serial: 'BIO-99 // DFB-2',
    material: 'Synth-Myofiber / Glass Vials',
    iface: 'Aortic Adrenal Pump',
    grade: 'BLACK-OPS',
    docNote: '"If your ticker stops, this thing kicks 400 volts straight into your chest and floods you with rage."',
  },
  plasma_vent: {
    mfr: 'FOUNDRY PYRO-TECH',
    serial: 'PLV-08 // THM-6',
    material: 'Ceramic Heat-Shield Alloy',
    iface: 'Bilateral Thermal Exhaust',
    grade: 'INDUSTRIAL',
    docNote: '"Turns dangerous cyberware overheat into a wall of molten plasma. Best heatsink money can buy."',
  },
  autodoc_rig: {
    mfr: 'TRAUMA-TEAM SURPLUS',
    serial: 'DOC-02 // NAN-5',
    material: 'Sterile Polymer / Laser Tip',
    iface: 'Cranial Autonomous Micro-Arm',
    grade: 'MED-SPEC',
    docNote: '"Cuts me out of the installation fee, you cheapskate—lets you swap chrome right in the field."',
  },
  chrono_tether: {
    mfr: 'CLASSIFIED // BLACK-ICE',
    serial: 'CHR-00 // QTM-∞',
    material: 'Brass-Titanium Gimbal Core',
    iface: 'Quantum Hippocampal Loop',
    grade: 'QUANTUM',
    docNote: '"Don\'t ask where I got this. Drop an anchor before a bad fight—if you flatline, time snaps back."',
  },
  internal_coolant: {
    mfr: 'ZETATECH CRYO-MED',
    serial: 'CRL-18 // N2-LOOP',
    material: 'Titanium Micro-Chiller / Cryo-Gel',
    iface: 'Thoracic Vascular Heat-Exchanger',
    grade: 'MIL-SPEC',
    docNote: '"Eats a prime skeletal bay—but if you\'re running hot chrome, this is what keeps your skull from popping."',
  },
  cryo_dermal: {
    mfr: 'ZETATECH CRYO-MED',
    serial: 'CDR-09 // FIN-4',
    material: 'Micro-Copper Dermal Radiator Scales',
    iface: 'Sub-Cutaneous Thermal Bus',
    grade: 'MIL-SPEC',
    docNote: '"Bleeds 2 Heat a second right off your skin. Cheaper than a skeletal cryo-loop, and leaves your core open for titanium bones."',
  },
  cyberdeck_pyro: {
    mfr: 'MILITECH THERMAL-NET',
    serial: 'HLF-66 // PYR-9',
    material: 'Ceramic-Sheathed Copper Deck',
    iface: 'Dual Cranial Thermal Bus',
    grade: 'MIL-SPEC',
    docNote: '"Overrides enemy implant regulators until their own cyberware bursts into flames."',
  },
  cyberdeck_emp: {
    mfr: 'ZETATECH EW-CORP',
    serial: 'STC-42 // ARC-7',
    material: 'Faraday-Shielded Carbon Deck',
    iface: 'Optic-Disruption Neural Tap',
    grade: 'CORP-PROTO',
    docNote: '"Fries their Kiroshis with static snow while pumping high-voltage arcs right down their spine."',
  },
  cyberdeck_cascade: {
    mfr: 'ARASAKA // BLACKWALL',
    serial: 'BLK-00 // POP-X',
    material: 'Obsidian-Gold Forbidden ROM',
    iface: 'Unbuffered Limbic Bridge',
    grade: 'BLACKWALL',
    docNote: '"Illegal in twelve sectors. Pops skulls like grapes and jumps down local subnet links—just pray the feedback loop doesn\'t pop yours too."',
  },
  kestrel_recon_eye: {
    mfr: 'KIROSHI RECON',
    serial: 'PRD-88 // THM-2',
    material: 'Germanium Infrared Optics',
    iface: 'Bilateral Optic Nerve Splice',
    grade: 'MIL-SPEC',
    docNote: '"Highlights every hairline crack in OmniCorp armor in bright amber."',
  },
  berserk_spine: {
    mfr: 'MILITECH ASSAULT',
    serial: 'BRK-05 // RGE-1',
    material: 'Reinforced Titanium Piston Spine',
    iface: 'Full-Length Adrenal Spinal Bus',
    grade: 'MIL-SPEC',
    docNote: '"Takes your whole spine bay, so no Sandevistan—just pure, unkillable close-quarters carnage."',
  },
  subdermal_carapace: {
    mfr: 'ARASAKA ARMOR',
    serial: 'DRM-90 // TI-4',
    material: 'Interlocking Micro-Titanium Scales',
    iface: 'Sub-Cutaneous Polymer Anchor',
    grade: 'MIL-SPEC',
    docNote: '"Feels cold under your jacket, stops flechettes dead in their tracks."',
  },
  titanium_bones: {
    mfr: 'KENDACHI HEAVY',
    serial: 'SKL-77 // W-TI',
    material: 'Sintered Tungsten-Titanium Alloy',
    iface: 'Full-Frame Medullary Graft',
    grade: 'INDUSTRIAL',
    docNote: '"Adds forty pounds to your frame. You won\'t float, but your stomp cracks concrete."',
  },
  gorilla_arms: {
    mfr: 'KENDACHI ARMS',
    serial: 'GRL-3X // HYD-9',
    material: 'Hydraulic Carbon-Polymer Knuckles',
    iface: 'Humeral Power-Piston Mount',
    grade: 'MIL-SPEC',
    docNote: '"Rips bulkhead doors off their hinges and folds corporate troopers in half."',
  },
  monowire_whip: {
    mfr: 'ZETATECH COVERT',
    serial: 'MNW-14 // THM-W',
    material: 'Superheated Monofilament Spool',
    iface: 'Sub-Wrist Retractable Reel',
    grade: 'BLACK-OPS',
    docNote: '"One flick of the wrist turns a hallway into cauterized ribbons."',
  },
  lynx_paws: {
    mfr: 'ZETATECH STEALTH',
    serial: 'LNX-22 // Q-TND',
    material: 'Acoustic-Damped Elastomer Tendons',
    iface: 'Achilles & Metatarsal Graft',
    grade: 'BLACK-OPS',
    docNote: '"Zero footstep echo. Guards won\'t hear you till your blade is already between their ribs."',
  },
};

export const CYBERNETIC_LIST = Object.values(CYBERNETICS);

export function createCyberneticItem(cyberId) {
  const def = CYBERNETICS[cyberId];
  if (!def) return null;
  return {
    uid: `cyb_${cyberId}_${Math.random().toString(36).slice(2, 8)}`,
    kind: 'cybernetic',
    cyberId: def.id,
    name: `${def.name} [Implant]`,
    slot: def.slot,
    tier: def.tier,
    rarity: def.tier >= 4 ? 'legendary' : def.tier === 3 ? 'epic' : 'rare',
    value: def.value,
    weight: 1,
    color: def.color,
    icon: def.icon,
    desc: def.shortDesc,
  };
}
