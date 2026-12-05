// Rebalanced Starting Archetypes (Callings), Background Perks & Skill Tree

export const ARCHETYPES = [
  {
    id: 'samurai',
    name: 'Street Samurai',
    tagline: 'Razor-fast melee executioner with scaling Mantis Monoblades & Apex Leap resets.',
    color: '#f472b6',
    stats: { STR: 18, AGI: 19, TOU: 17, INT: 14, WIL: 15, EGO: 14 },
    startCybernetic: 'mantis_blades',
    startLicense: 6,
    startWeapons: ['monokatana'],
    startRanged: 'street_pistol',
    startArmor: ['synth_jacket'],
    startConsumables: ['maxdoc', 'maxdoc', 'stim', 'frag_grenade'],
    startSkills: ['blade_mastery'],
  },
  {
    id: 'netrunner',
    name: 'Console Cowboy',
    tagline: 'Master hacker frying minds with Synapse Burnout and hijacking enemy turrets & cyborgs.',
    color: '#34d399',
    stats: { STR: 13, AGI: 16, TOU: 16, INT: 20, WIL: 19, EGO: 16 },
    startCybernetic: 'cyberdeck',
    startLicense: 6,
    startWeapons: ['vibro_knife'],
    startRanged: 'smart_pistol',
    startArmor: ['kevlar_trench'],
    startConsumables: ['maxdoc', 'coolant', 'coolant', 'emp_grenade'],
    startSkills: ['net_breach'],
  },
  {
    id: 'juggernaut',
    name: 'Chrome Juggernaut',
    tagline: 'Shielded heavy shock-trooper packing a Flechette Shotgun & Capacitor EMP Nova.',
    color: '#38bdf8',
    stats: { STR: 19, AGI: 15, TOU: 20, INT: 14, WIL: 16, EGO: 13 },
    startCybernetic: 'reactive_shield',
    startLicense: 7,
    startWeapons: ['shock_baton'],
    startRanged: 'flechette_shotgun',
    startArmor: ['corp_exovest'],
    startConsumables: ['maxdoc', 'maxdoc', 'frag_grenade', 'emp_grenade'],
    startSkills: ['heavy_plating'],
  },
  {
    id: 'phantom',
    name: 'Phantom Operative',
    tagline: 'Optical-cloaked ghost who ambushes from stealth with guaranteed Ghost Crit strikes.',
    color: '#c084fc',
    stats: { STR: 15, AGI: 20, TOU: 16, INT: 16, WIL: 16, EGO: 17 },
    startCybernetic: 'optical_cloak',
    startLicense: 6,
    startWeapons: ['vibro_knife'],
    startRanged: 'smart_pistol',
    startArmor: ['stealth_shroud'],
    startConsumables: ['maxdoc', 'maxdoc', 'emp_grenade', 'stim'],
    startSkills: ['deadeye'],
  },
  {
    id: 'gunslinger',
    name: 'Chrome Gunslinger',
    tagline: 'Gun-Fu tower breacher: Smart-Link pistol fire + massive 3-tile melee Breach Kick knockback.',
    color: '#fbbf24',
    stats: { STR: 16, AGI: 20, TOU: 16, INT: 15, WIL: 16, EGO: 17 },
    startCybernetic: 'smart_optics',
    startLicense: 6,
    startWeapons: [],
    startRanged: 'street_pistol',
    startArmor: ['synth_jacket'],
    startConsumables: ['maxdoc', 'maxdoc', 'stim', 'frag_grenade', 'ammo_pack'],
    startSkills: ['deadeye'],
  },
  {
    id: 'rigger',
    name: 'Drone Rigger',
    tagline: 'Battlefield engineer deploying scaling Hover-Turrets & Kamikaze EMP Seekers.',
    color: '#22d3ee',
    stats: { STR: 14, AGI: 16, TOU: 17, INT: 19, WIL: 17, EGO: 15 },
    startCybernetic: 'drone_bay',
    startLicense: 6,
    startWeapons: ['shock_baton'],
    startRanged: 'micro_smg',
    startArmor: ['synth_jacket', 'holo_visor'],
    startConsumables: ['maxdoc', 'coolant', 'emp_grenade', 'ammo_pack'],
    startSkills: ['gunsmith_master'],
  },
];

// Qud-Style Point-Buy Bio-Augments (Traits) & Defects!
export const TRAIT_POINT_BUDGET = 6;
export const MAX_DEFECTS = 2;

export const PERKS = [
  // === POSITIVE TRAITS (Cost 1–3 Trait Points) ===
  {
    id: 'cryo_veins',
    name: 'Cryo-Vascular Shunt',
    kind: 'trait',
    category: 'Thermal',
    cost: 2,
    conflicts: ['faulty_heatsink'],
    desc: '+15 Max Heat and +1/s passive heat dissipation.',
    effect: { maxHeat: 15, heatCool: 1 },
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
    desc: '+20 Max Heat, +1 TOU, and 10% shorter Cyberware ability cooldowns (min 1t).',
    effect: { maxHeat: 20, stats: { TOU: 1 }, cdReduction: 0.1 },
  },
  {
    id: 'adrenal_glands',
    name: 'Hyper-Adrenal Glands',
    kind: 'trait',
    category: 'Combat',
    cost: 3,
    desc: '+20 Base Quickness and +10 Move Speed — strike, shoot, and weave faster.',
    effect: { quickness: 20, moveSpeed: 10 },
  },
  {
    id: 'thick_dermal',
    name: 'Subdermal Carapace',
    kind: 'trait',
    category: 'Combat',
    cost: 2,
    conflicts: ['brittle_chrome'],
    desc: '+2 Base AV and +18 Max HP, at the cost of -1 DV.',
    effect: { av: 2, maxHp: 18, dv: -1 },
  },
  {
    id: 'vampiric_nanites',
    name: 'Sanguine Nanophages',
    kind: 'trait',
    category: 'Combat',
    cost: 3,
    desc: 'Killing organic foes siphons 8% Max HP (min 4) and vents 8 Heat.',
    effect: { vampiricKill: true },
  },
  {
    id: 'night_optics',
    name: 'Nocturnal Tapetum',
    kind: 'trait',
    category: 'Neural',
    cost: 1,
    conflicts: ['myopic_optics'],
    desc: '+4 Vision Radius and +2 Ranged Accuracy.',
    effect: { fovBonus: 4, rangedAcc: 2 },
  },
  {
    id: 'neural_esper',
    name: 'Black-ICE Esper',
    kind: 'trait',
    category: 'Neural',
    cost: 3,
    desc: '+3 INT, +3 WIL, +6 Max RAM, and +1 RAM regen/turn.',
    effect: { stats: { INT: 3, WIL: 3 }, maxRam: 6, ramRegen: 1 },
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
    name: 'Faulty Heatsink',
    kind: 'defect',
    category: 'Defect',
    cost: -3,
    conflicts: ['cryo_veins'],
    desc: 'DEFECT (+3 pts): -1/s passive Heat cooling and -15 Max Heat. Your chrome runs dangerously hot.',
    effect: { heatCool: -1, maxHeat: -15 },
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
    desc: 'DEFECT (+2 pts): -3 Vision Radius and -1 Ranged Accuracy.',
    effect: { fovBonus: -3, rangedAcc: -1 },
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

export const SKILLS = [
  {
    id: 'blade_mastery',
    name: 'Cyber-Kenjutsu',
    category: 'Melee',
    cost: 1,
    desc: '+2 Melee Accuracy, +1 Melee PV, and +10% melee crit chance.',
    passive: { meleeAcc: 2, meleePV: 1, meleeCrit: 10 },
  },
  {
    id: 'dual_wield',
    name: 'Ambidextrous Wiring',
    category: 'Melee',
    cost: 1,
    desc: '+30% Offhand and Extra-Arm strike chance when multi-wielding.',
    passive: { offhandBonus: 0.3 },
  },
  {
    id: 'deadeye',
    name: 'Ballistic Deadeye',
    category: 'Ranged',
    cost: 1,
    desc: '+2 Ranged Accuracy, +1 Ranged PV, +15% ranged crit chance & 3-tile Gun-Fu melee knockback with pistols.',
    passive: { rangedAcc: 2, rangedPV: 1, rangedCrit: 15 },
  },
  {
    id: 'gun_fu',
    name: 'Zero-Recoil Gun-Fu',
    category: 'Ranged',
    cost: 2,
    desc: 'Ranged attacks cost 25% less turn energy & melee Breach Kicks with pistols send gangoons flying 3 tiles!',
    passive: { rangedEnergyMult: 0.75 },
  },
  {
    id: 'heavy_plating',
    name: 'Subdermal Reinforcement',
    category: 'Defense',
    cost: 1,
    desc: '+2 AV and +24 Max HP.',
    passive: { av: 2, maxHp: 24 },
  },
  {
    id: 'reflex_dodge',
    name: 'Predictive Evasion',
    category: 'Defense',
    cost: 1,
    desc: '+3 DV and +12 Move Speed.',
    passive: { dv: 3, moveSpeed: 12 },
  },
  {
    id: 'net_breach',
    name: 'Zero-Day Optimization',
    category: 'Netrunning',
    cost: 1,
    desc: '+8 Max RAM, +2 RAM regen/turn, and +30% Quickhack damage.',
    passive: { maxRam: 8, ramRegen: 2, hackPower: 0.3 },
  },
  {
    id: 'thermal_sink',
    name: 'Liquid-Nitrogen Veins',
    category: 'Cybernetics',
    cost: 1,
    desc: '+25 Max Heat and +3/s passive Heat dissipation.',
    passive: { maxHeat: 25, heatCool: 3 },
  },
  {
    id: 'gunsmith_master',
    name: 'Master Gunsmith',
    category: 'Utility',
    cost: 1,
    desc: '+1 Extra Weapon/Armor Mod Socket on all gear & +15% vendor sell/fence payouts.',
    passive: { extraModSlot: 1, sellBonus: 0.15 },
  },
  {
    id: 'chrome_tolerance',
    name: 'Cyber-Psychosis Immunity',
    category: 'Cybernetics',
    cost: 2,
    desc: 'Permanently +20 Max Heat, +2/s passive Heat dissipation, and +12 Quickness.',
    passive: { maxHeat: 20, heatCool: 2, quickness: 12 },
  },
];
