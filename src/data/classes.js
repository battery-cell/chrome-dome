// Starting Archetypes (Callings) & Qud-Style Bio-Traits / Defects
// Core Attributes: STR (Melee), AGI (Speed), TOU (Resistance), INT (Hacks)

export const CORE_STATS = [
  { key: 'STR', label: 'Strength', role: 'Melee Damage & PV' },
  { key: 'AGI', label: 'Agility', role: 'Move Speed & Quickness' },
  { key: 'TOU', label: 'Toughness', role: 'Damage Resistance & HP' },
  { key: 'INT', label: 'Intelligence', role: 'Quickhacks, RAM & Drones' },
];

export const ARCHETYPES = [
  {
    id: 'samurai',
    name: 'Street Samurai',
    tagline: 'Razor-fast melee executioner with scaling Mantis Monoblades & Apex Leap resets.',
    color: '#f472b6',
    stats: { STR: 18, AGI: 19, TOU: 17, INT: 14 },
    startCybernetic: 'mantis_blades',
    startWeapons: ['monokatana'],
    startRanged: 'street_pistol',
    startArmor: ['synth_jacket'],
    startConsumables: ['maxdoc', 'maxdoc', 'stim', 'frag_grenade'],
  },
  {
    id: 'netrunner',
    name: 'Console Cowboy',
    tagline: 'Master hacker frying minds with Synapse Burnout and hijacking enemy turrets & cyborgs.',
    color: '#34d399',
    stats: { STR: 13, AGI: 16, TOU: 16, INT: 21 },
    startCybernetic: 'cyberdeck',
    startWeapons: ['vibro_knife'],
    startRanged: 'smart_pistol',
    startArmor: ['kevlar_trench'],
    startConsumables: ['maxdoc', 'coolant', 'coolant', 'emp_grenade'],
  },
  {
    id: 'juggernaut',
    name: 'Chrome Juggernaut',
    tagline: 'Shielded heavy shock-trooper packing a Flechette Shotgun & Capacitor EMP Nova.',
    color: '#38bdf8',
    stats: { STR: 19, AGI: 15, TOU: 21, INT: 14 },
    startCybernetic: 'reactive_shield',
    startWeapons: ['shock_baton'],
    startRanged: 'flechette_shotgun',
    startArmor: ['corp_exovest'],
    startConsumables: ['maxdoc', 'maxdoc', 'frag_grenade', 'emp_grenade'],
  },
  {
    id: 'phantom',
    name: 'Phantom Operative',
    tagline: 'Optical-cloaked ghost who ambushes from stealth with guaranteed Ghost Crit strikes.',
    color: '#c084fc',
    stats: { STR: 15, AGI: 21, TOU: 16, INT: 16 },
    startCybernetic: 'optical_cloak',
    startWeapons: ['vibro_knife'],
    startRanged: 'smart_pistol',
    startArmor: ['stealth_shroud'],
    startConsumables: ['maxdoc', 'maxdoc', 'emp_grenade', 'stim'],
  },
  {
    id: 'gunslinger',
    name: 'Chrome Gunslinger',
    tagline: 'Smart-Optics marksman: curve-shot pistol fire + massive 3-tile melee Breach Kick knockback.',
    color: '#fbbf24',
    stats: { STR: 16, AGI: 20, TOU: 16, INT: 16 },
    startCybernetic: 'smart_optics',
    startWeapons: [],
    startRanged: 'street_pistol',
    startArmor: ['synth_jacket'],
    startConsumables: ['maxdoc', 'maxdoc', 'stim', 'frag_grenade', 'ammo_pack'],
  },
  {
    id: 'rigger',
    name: 'Drone Rigger',
    tagline: 'Battlefield engineer deploying scaling Hover-Turrets & Kamikaze EMP Seekers.',
    color: '#22d3ee',
    stats: { STR: 14, AGI: 16, TOU: 17, INT: 20 },
    startCybernetic: 'drone_bay',
    startWeapons: ['shock_baton'],
    startRanged: 'micro_smg',
    startArmor: ['synth_jacket', 'holo_visor'],
    startConsumables: ['maxdoc', 'coolant', 'emp_grenade', 'ammo_pack'],
  },
];

// Qud-Style Point-Buy Bio-Augments (Traits) & Defects!
export const TRAIT_POINT_BUDGET = 6;
export const MAX_DEFECTS = 2;

export const PERKS = [
  // === POSITIVE TRAITS (Cost 1–3 Trait Points) ===
  {
    id: 'cryo_veins',
    name: 'Overclocked Synapse Bus',
    kind: 'trait',
    category: 'Chrome',
    cost: 2,
    conflicts: ['faulty_heatsink'],
    desc: '+20% Cyberware ability damage & +10% shorter Cyberware cooldowns (does NOT boost heat cooling).',
    effect: { cyberDmgMult: 1.2, cdReduction: 0.1 },
  },
  {
    id: 'thermal_overclock',
    name: 'Thermal Overclocking',
    kind: 'trait',
    category: 'Thermal',
    cost: 3,
    desc: 'While WARM (40%+) or CRITICAL (70%+): +25% weapon damage, +2 extra PV, and no Move Speed penalty.',
    effect: { thermalOverclock: true },
  },
  {
    id: 'chrome_affinity',
    name: 'Subdermal Nerve Graft',
    kind: 'trait',
    category: 'Chrome',
    cost: 2,
    desc: '+2 TOU and 15% shorter Cyberware ability cooldowns (min 1t).',
    effect: { stats: { TOU: 2 }, cdReduction: 0.15 },
  },
  {
    id: 'adrenal_glands',
    name: 'Hyper-Adrenal Glands',
    kind: 'trait',
    category: 'Combat',
    cost: 3,
    desc: '+20 Base Quickness and +12 Move Speed — strike, shoot, and weave faster.',
    effect: { quickness: 20, moveSpeed: 12 },
  },
  {
    id: 'thick_dermal',
    name: 'Subdermal Carapace',
    kind: 'trait',
    category: 'Combat',
    cost: 2,
    conflicts: ['brittle_chrome'],
    desc: '+2 Base AV and +18 Max HP, at the cost of -8 Move Speed.',
    effect: { av: 2, maxHp: 18, moveSpeed: -8 },
  },
  {
    id: 'vampiric_nanites',
    name: 'Sanguine Nanophages',
    kind: 'trait',
    category: 'Combat',
    cost: 3,
    desc: 'Killing organic foes siphons 10% Max HP (min 5).',
    effect: { vampiricKill: true },
  },
  {
    id: 'night_optics',
    name: 'Nocturnal Tapetum',
    kind: 'trait',
    category: 'Neural',
    cost: 1,
    conflicts: ['myopic_optics'],
    desc: '+4 Vision Radius and +12% Ranged Crit chance.',
    effect: { fovBonus: 4, rangedCrit: 12 },
  },
  {
    id: 'neural_esper',
    name: 'Black-ICE Esper',
    kind: 'trait',
    category: 'Neural',
    cost: 3,
    desc: '+4 INT, +6 Max RAM, and +1 RAM regen/turn.',
    effect: { stats: { INT: 4 }, maxRam: 6, ramRegen: 1 },
  },
  {
    id: 'emp_insulated',
    name: 'Faraday Bone-Lacing',
    kind: 'trait',
    category: 'Chrome',
    cost: 2,
    conflicts: ['emp_vulnerability'],
    desc: 'Immune to EMP Stun and take 50% reduced Electric damage.',
    effect: { empImmune: true, electricDmgMult: 0.5 },
  },
  {
    id: 'gunsmith_savant',
    name: 'Black-Market Gunsmith',
    kind: 'trait',
    category: 'Street',
    cost: 2,
    desc: 'Start with a free AP Sabot Core Weapon Mod (+3 PV, -2 AV Shred) and +2 INT.',
    effect: { startMod: 'mod_ap_sabot', stats: { INT: 2 } },
  },
  {
    id: 'street_hustler',
    name: 'Sprawl Fixer Ties',
    kind: 'trait',
    category: 'Street',
    cost: 1,
    conflicts: ['corp_bounty'],
    desc: '+110 starting Eddies, Neutral Neo-Syndicate Rep, and 15% better vendor prices.',
    effect: { eddies: 110, rep: { syndicate: 200 }, vendorDiscount: 0.15 },
  },
  {
    id: 'scavenger_eye',
    name: "Scrapper's Instinct",
    kind: 'trait',
    category: 'Street',
    cost: 1,
    desc: 'Start with +24 Energy Cells and +12% higher enemy loot drop chance.',
    effect: { ammo: 24, lootBonus: 0.12 },
  },

  // === DEFECTS / FLAWS (Negative cost = GRANT extra Trait Points, max 2!) ===
  {
    id: 'faulty_heatsink',
    name: 'Faulty Thermal Bus',
    kind: 'defect',
    category: 'Defect',
    cost: -3,
    conflicts: ['cryo_veins'],
    desc: 'DEFECT (+3 pts): -20 Max Heat and +25% Heat generated by all cyberware. Runs dangerously hot.',
    effect: { maxHeat: -20, heatGainMult: 1.25 },
  },
  {
    id: 'brittle_chrome',
    name: 'Brittle Frame',
    kind: 'defect',
    category: 'Defect',
    cost: -3,
    conflicts: ['thick_dermal'],
    desc: 'DEFECT (+3 pts): -20% Max HP and -1 Base AV. Shatters fast under heavy fire.',
    effect: { maxHpMult: 0.8, av: -1 },
  },
  {
    id: 'emp_vulnerability',
    name: 'Unshielded Bus',
    kind: 'defect',
    category: 'Defect',
    cost: -2,
    conflicts: ['emp_insulated'],
    desc: 'DEFECT (+2 pts): +50% Electric damage taken; Electric hits have 35% chance to spike +15 Heat & EMP-stun 2t.',
    effect: { electricDmgMult: 1.5, empFragile: true },
  },
  {
    id: 'tonic_allergy',
    name: 'Med-Gel Allergy',
    kind: 'defect',
    category: 'Defect',
    cost: -2,
    desc: 'DEFECT (+2 pts): MaxDoc & Adrenaline injectors heal 35% less HP and spike +12 Heat on use.',
    effect: { tonicAllergy: true },
  },
  {
    id: 'myopic_optics',
    name: 'Burned-Out Retinas',
    kind: 'defect',
    category: 'Defect',
    cost: -2,
    conflicts: ['night_optics'],
    desc: 'DEFECT (+2 pts): -3 Vision Radius and -1 Ranged PV.',
    effect: { fovBonus: -3, rangedPV: -1 },
  },
  {
    id: 'corp_bounty',
    name: 'OmniCorp Kill-Warrant',
    kind: 'defect',
    category: 'Defect',
    cost: -2,
    conflicts: ['street_hustler'],
    desc: 'DEFECT (+2 pts): -400 OmniCorp Rep, -200 Syndicate Rep, and +20% worse vendor prices.',
    effect: { rep: { omnicorp: -400, syndicate: -200 }, vendorPenalty: 0.2 },
  },
];

export const TRAITS = PERKS;

const LEGACY_PERK_MAP = {
  chrome_junkie: 'chrome_affinity',
  gunsmith_kit: 'gunsmith_savant',
  black_ops: 'adrenal_glands',
};

export function getTraitById(id) {
  const mapped = LEGACY_PERK_MAP[id] || id;
  return PERKS.find((t) => t.id === mapped) || null;
}

export function resolveTraitIds(rawIds) {
  const list = Array.isArray(rawIds) ? rawIds : rawIds ? [rawIds] : [];
  const out = [];
  for (const raw of list) {
    const t = getTraitById(raw);
    if (!t || out.includes(t.id)) continue;
    // Skip conflicting pairs cleanly
    if (out.some((existingId) => areTraitsConflicting(existingId, t.id))) continue;
    out.push(t.id);
  }
  return out;
}

export function areTraitsConflicting(idA, idB) {
  const a = getTraitById(idA);
  const b = getTraitById(idB);
  if (!a || !b) return false;
  return !!(a.conflicts?.includes(b.id) || b.conflicts?.includes(a.id));
}

export function getTraitBuildSummary(traitIds) {
  const resolved = resolveTraitIds(traitIds);
  const traits = resolved.map((id) => getTraitById(id)).filter(Boolean);
  const spent = traits.reduce((sum, t) => sum + t.cost, 0);
  const remaining = TRAIT_POINT_BUDGET - spent;
  const defectCount = traits.filter((t) => t.kind === 'defect').length;
  return {
    traitIds: resolved,
    traits,
    spent,
    remaining,
    defectCount,
    valid: remaining >= 0 && defectCount <= MAX_DEFECTS,
  };
}
