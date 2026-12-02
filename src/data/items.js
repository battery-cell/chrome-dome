// Procedural Cyberpunk Looter Item System: Weapons, Armor, Consumables, Mods, Tinker Bits

import { CYBERNETIC_LIST, createCyberneticItem } from './cybernetics.js';

export const RARITIES = {
  common: { id: 'common', label: 'Scrap', color: '#9fb3c8', pvBonus: 0, avBonus: 0, dmgBonus: 0, priceMult: 1.0, modSlots: 1 },
  uncommon: { id: 'uncommon', label: 'Mil-Spec', color: '#39ff14', pvBonus: 1, avBonus: 1, dmgBonus: 1, priceMult: 1.5, modSlots: 1 },
  rare: { id: 'rare', label: 'Corp-Proto', color: '#00d9ff', pvBonus: 2, avBonus: 2, dmgBonus: 2, priceMult: 2.3, modSlots: 2 },
  epic: { id: 'epic', label: 'Black-ICE', color: '#c45cff', pvBonus: 3, avBonus: 3, dmgBonus: 4, priceMult: 3.5, modSlots: 2 },
  legendary: { id: 'legendary', label: 'Mythic Chrome', color: '#ffb800', pvBonus: 4, avBonus: 4, dmgBonus: 6, priceMult: 5.5, modSlots: 3 },
};

export const MELEE_TEMPLATES = [
  { id: 'vibro_knife', name: 'Vibro-Knife', damage: '1d6', pv: 5, pvCap: 10, finesse: true, damageType: 'vibro', accuracy: 2, bleedChance: 0.25, value: 45, tier: 1, glyph: '/' },
  { id: 'shock_baton', name: 'Stun Baton', damage: '1d8', pv: 4, pvCap: 9, damageType: 'electric', empStunChance: 0.35, accuracy: 1, value: 55, tier: 1, glyph: '/' },
  { id: 'monokatana', name: 'Monofilament Katana', damage: '2d6', pv: 6, pvCap: 12, finesse: true, damageType: 'monomolecular', shredAV: 1, bleedChance: 0.35, accuracy: 2, value: 130, tier: 2, glyph: '/' },
  { id: 'thermal_axe', name: 'Thermal Cleaver', damage: '2d7', pv: 7, pvCap: 13, damageType: 'thermal', burnChance: 0.45, accuracy: 0, value: 145, tier: 2, glyph: 'P' },
  { id: 'hydraulic_hammer', name: 'Hydraulic Crusher', damage: '2d8', pv: 8, pvCap: 15, damageType: 'kinetic', knockback: 1, destroyWalls: true, accuracy: -1, value: 180, tier: 3, glyph: 'T' },
  { id: 'chain_ripper', name: 'Chain-Ripper Blade', damage: '3d5', pv: 7, pvCap: 13, damageType: 'monomolecular', shredAV: 2, bleedChance: 0.55, accuracy: 0, value: 210, tier: 3, glyph: '/' },
  { id: 'plasma_glaive', name: 'Arasaka Plasma Glaive', damage: '3d6', pv: 9, pvCap: 16, finesse: true, damageType: 'thermal', shredAV: 2, burnChance: 0.5, accuracy: 2, value: 320, tier: 4, glyph: '†' },
  { id: 'zero_blade', name: 'Zero-Point Vibro-Odachi', damage: '3d7', pv: 10, pvCap: 18, finesse: true, damageType: 'vibro', shredAV: 2, bleedChance: 0.5, accuracy: 3, value: 450, tier: 5, glyph: '†' },
];

export const RANGED_TEMPLATES = [
  { id: 'street_pistol', name: 'Kenshin Sidearm', damage: '1d8', pv: 5, range: 8, ammoType: 'cells', ammoCost: 1, fireMode: 'single', damageType: 'kinetic', accuracy: 2, value: 65, tier: 1, glyph: '¬' },
  { id: 'micro_smg', name: 'Pulsar Micro-SMG', damage: '1d5', pv: 4, range: 7, ammoType: 'cells', ammoCost: 3, fireMode: 'burst', shots: 3, damageType: 'kinetic', accuracy: 0, value: 105, tier: 1, glyph: '¬' },
  { id: 'flechette_shotgun', name: 'Crusher Flechette Shotgun', damage: '2d6', pv: 6, range: 5, ammoType: 'cells', ammoCost: 2, fireMode: 'cone', damageType: 'monomolecular', bleedChance: 0.3, accuracy: 1, value: 150, tier: 2, glyph: '=' },
  { id: 'smart_pistol', name: 'Skippy Smart-Pistol', damage: '1d9', pv: 6, range: 9, ammoType: 'cells', ammoCost: 1, fireMode: 'smart', damageType: 'kinetic', accuracy: 4, smartAuto: true, value: 195, tier: 2, glyph: '¬' },
  { id: 'emp_carbine', name: 'Voltaic EMP Carbine', damage: '2d5', pv: 6, range: 9, ammoType: 'cells', ammoCost: 2, fireMode: 'single', damageType: 'electric', empStunChance: 0.45, accuracy: 2, value: 210, tier: 3, glyph: '=' },
  { id: 'plasma_rifle', name: 'Helios Plasma Rifle', damage: '2d7', pv: 8, range: 10, ammoType: 'cells', ammoCost: 2, fireMode: 'single', damageType: 'thermal', burnChance: 0.45, shredAV: 1, accuracy: 2, value: 260, tier: 3, glyph: '=' },
  { id: 'gauss_railgun', name: 'Mantis Gauss Railgun', damage: '3d7', pv: 11, range: 13, ammoType: 'cells', ammoCost: 3, fireMode: 'pierce', damageType: 'kinetic', shredAV: 2, destroyWalls: true, accuracy: 3, value: 380, tier: 4, glyph: '═' },
  { id: 'singularity_lance', name: 'Black-ICE Neural Lance', damage: '3d6', pv: 10, range: 11, ammoType: 'cells', ammoCost: 3, fireMode: 'pierce', damageType: 'neural', accuracy: 4, value: 460, tier: 5, glyph: '═' },
];

export const ARMOR_TEMPLATES = [
  { id: 'synth_jacket', name: 'Synth-Leather Jacket', slot: 'body', av: 2, dv: 1, value: 45, tier: 1, glyph: '[' },
  { id: 'kevlar_trench', name: 'Kevlar Netrunner Coat', slot: 'body', av: 3, dv: 1, ramBonus: 2, value: 110, tier: 2, glyph: '[' },
  { id: 'corp_exovest', name: 'OmniCorp Ballistic Rig', slot: 'body', av: 5, dv: -1, hpBonus: 12, value: 185, tier: 3, glyph: '[' },
  { id: 'carbon_carapace', name: 'Carbon-Weave Exo-Carapace', slot: 'body', av: 7, dv: 0, hpBonus: 20, value: 340, tier: 4, glyph: '[' },
  { id: 'holo_visor', name: 'Tactical HUD Visor', slot: 'headgear', av: 1, dv: 1, accuracyBonus: 1, value: 85, tier: 1, glyph: '^' },
  { id: 'net_crown', name: 'ICE-Breaker Neural Crown', slot: 'headgear', av: 1, dv: 0, ramBonus: 4, wilBonus: 1, value: 170, tier: 3, glyph: '^' },
  { id: 'mag_boots', name: 'Mag-Grip Combat Boots', slot: 'boots', av: 1, dv: 1, moveSpeed: 10, value: 90, tier: 2, glyph: 'b' },
  { id: 'stealth_shroud', name: 'Refractive Holo-Cloak', slot: 'cloak', av: 1, dv: 3, value: 165, tier: 3, glyph: '(' },
  { id: 'shield_belt', name: 'Aegis Capacitor Belt', slot: 'cloak', av: 1, dv: 0, shieldBonus: 14, value: 195, tier: 3, glyph: '(' },
];

export const WEAPON_MODS = [
  { id: 'mod_mono', name: 'Monomolecular Edge', target: 'melee', bitCost: 3, pvBonus: 2, shredAV: 1, desc: '+2 PV and shreds 1 AV on hit.' },
  { id: 'mod_overcharge', name: 'Voltaic Capacitor', target: 'weapon', bitCost: 3, bonusDamage: '1d4', damageType: 'electric', empStunChance: 0.25, desc: '+1d4 Electric dmg & 25% EMP stun.' },
  { id: 'mod_thermal', name: 'Thermal Coils', target: 'weapon', bitCost: 3, bonusDamage: '1d4', damageType: 'thermal', burnChance: 0.35, desc: '+1d4 Thermal dmg & ignites foes.' },
  { id: 'mod_smart', name: 'Smart-Gyro Chip', target: 'ranged', bitCost: 4, accuracyBonus: 3, smartAuto: true, desc: '+3 Accuracy and smart-curved tracking.' },
  { id: 'mod_serrated', name: 'Serrated Nanoteeth', target: 'melee', bitCost: 2, bleedChance: 0.4, dmgFlat: 2, desc: '+2 flat dmg & 40% Bleed chance.' },
  { id: 'mod_ablative', name: 'Ablative Ceramic Plate', target: 'armor', bitCost: 3, avBonus: 2, desc: '+2 AV to armor.' },
  { id: 'mod_reflex', name: 'Reflex Micro-Weave', target: 'armor', bitCost: 3, dvBonus: 2, desc: '+2 DV to armor.' },
  { id: 'mod_cooling', name: 'Cryo-Heatsink Mesh', target: 'armor', bitCost: 4, heatCoolBonus: 5, hpBonus: 10, desc: '+10 Max HP & cools 5 extra Heat/turn.' },
];

export const CONSUMABLE_TEMPLATES = {
  maxdoc: {
    id: 'maxdoc',
    name: 'MaxDoc Mk.II Injector',
    kind: 'consumable',
    subtype: 'heal',
    healPct: 0.45,
    healFlat: 15,
    value: 45,
    color: '#ff4466',
    glyph: '!',
    desc: 'Restores 45% + 15 HP and stops Bleeding.',
  },
  coolant: {
    id: 'coolant',
    name: 'Cryo-Coolant Cell',
    kind: 'consumable',
    subtype: 'coolant',
    value: 35,
    color: '#00f5ff',
    glyph: '!',
    desc: 'Instantly vents 60 Heat and restores +8 RAM.',
  },
  stim: {
    id: 'stim',
    name: 'Kereznikov Combat Stim',
    kind: 'consumable',
    subtype: 'stim',
    value: 65,
    color: '#ffd000',
    glyph: '!',
    desc: '+45 Quickness and +2 PV for 10 turns.',
  },
  frag_grenade: {
    id: 'frag_grenade',
    name: 'Thermite Frag Grenade',
    kind: 'consumable',
    subtype: 'grenade',
    grenadeType: 'frag',
    range: 7,
    radius: 2,
    damage: '4d6+6',
    value: 55,
    color: '#ff6600',
    glyph: '*',
    desc: 'Throw (range 7, radius 2): heavy blast + destroys walls & ignites area.',
  },
  emp_grenade: {
    id: 'emp_grenade',
    name: 'Blackout EMP Grenade',
    kind: 'consumable',
    subtype: 'grenade',
    grenadeType: 'emp',
    range: 7,
    radius: 3,
    damage: '3d6+4',
    value: 65,
    color: '#33bbff',
    glyph: '*',
    desc: 'Throw (range 7, radius 3): fries shields, stuns bots/turrets/cyborgs for 4 turns.',
  },
  acid_vial: {
    id: 'acid_vial',
    name: 'Corrosive Nanite Canister',
    kind: 'consumable',
    subtype: 'grenade',
    grenadeType: 'acid',
    range: 6,
    radius: 2,
    damage: '2d6+4',
    value: 50,
    color: '#88ff00',
    glyph: '*',
    desc: 'Throw (range 6, radius 2): melts 3 AV and creates corrosive acid pools.',
  },
  ammo_pack: {
    id: 'ammo_pack',
    name: 'Energy Cell Pack (x25)',
    kind: 'consumable',
    subtype: 'ammo',
    amount: 25,
    value: 30,
    color: '#fbbf24',
    glyph: '≡',
    desc: 'Replenishes +25 Energy Cells for ranged weapons.',
  },
  license_wedge: {
    id: 'license_wedge',
    name: 'Cyber-License Credit Wedge',
    kind: 'consumable',
    subtype: 'license',
    value: 180,
    color: '#fbbf24',
    glyph: '◆',
    rarity: 'epic',
    desc: 'Permanently increases your Cybernetic License Capacity by +1!',
  },
};

const PREFIXES = {
  melee: [
    { name: 'Razor', pv: 1, bleedChance: 0.15 },
    { name: 'Overclocked', dmgFlat: 2 },
    { name: 'Corporate', accuracy: 2, pv: 1 },
    { name: 'High-Freq', shredAV: 1, pv: 1 },
    { name: 'Cryo-Edge', bonusDamage: '1d3' },
  ],
  ranged: [
    { name: 'Precision', accuracy: 2, pv: 1 },
    { name: 'Tuned', dmgFlat: 2 },
    { name: 'Armor-Piercing', pv: 2, shredAV: 1 },
    { name: 'Militech', pv: 1, range: 1 },
    { name: 'High-Amp', bonusDamage: '1d3' },
  ],
  armor: [
    { name: 'Reinforced', av: 1 },
    { name: 'Phase-Weave', dv: 1 },
    { name: 'Ballistic', av: 1, hpBonus: 8 },
    { name: 'Neural-Lined', ramBonus: 2 },
    { name: 'Lightweight', dv: 1, moveSpeed: 5 },
  ],
};

function uid(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createConsumable(templateId) {
  const t = CONSUMABLE_TEMPLATES[templateId];
  if (!t) return null;
  return { ...t, uid: uid('itm'), rarity: t.rarity || 'common', stackable: true, count: 1 };
}

export function rollRarity(rng, tier = 1, luckBonus = 0) {
  const r = rng.next() + tier * 0.08 + luckBonus;
  if (r > 1.08) return 'legendary';
  if (r > 0.90) return 'epic';
  if (r > 0.68) return 'rare';
  if (r > 0.38) return 'uncommon';
  return 'common';
}

export function generateEquipment(rng, tier = 1, forceKind = null, forceRarity = null) {
  const kind = forceKind || rng.pick(['melee', 'ranged', 'armor']);
  const rarityId = forceRarity || rollRarity(rng, tier);
  const rar = RARITIES[rarityId];

  const pool =
    kind === 'melee'
      ? MELEE_TEMPLATES.filter((t) => t.tier <= tier + 1)
      : kind === 'ranged'
      ? RANGED_TEMPLATES.filter((t) => t.tier <= tier + 1)
      : ARMOR_TEMPLATES.filter((t) => t.tier <= tier + 1);

  const template = rng.pick(pool.length ? pool : kind === 'melee' ? MELEE_TEMPLATES : kind === 'ranged' ? RANGED_TEMPLATES : ARMOR_TEMPLATES);
  const item = {
    ...template,
    uid: uid(kind),
    kind,
    rarity: rarityId,
    color: rar.color,
    mods: [],
    maxMods: rar.modSlots,
    value: Math.round(template.value * rar.priceMult),
  };

  if (kind === 'melee' || kind === 'ranged') {
    item.pv = (item.pv || 4) + rar.pvBonus;
    if (item.pvCap) item.pvCap += rar.pvBonus + 1;
    if (rar.dmgBonus > 0) {
      item.damage = addFlatToDice(item.damage, rar.dmgBonus);
    }
  } else if (kind === 'armor') {
    item.av = (item.av || 0) + rar.avBonus;
    if (rar.id === 'epic' || rar.id === 'legendary') {
      item.dv = (item.dv || 0) + 1;
    }
  }

  // Apply prefix for uncommon+
  if (rarityId !== 'common') {
    const pref = rng.pick(PREFIXES[kind]);
    item.name = `${pref.name} ${item.name}`;
    if (pref.pv) item.pv = (item.pv || 0) + pref.pv;
    if (pref.av) item.av = (item.av || 0) + pref.av;
    if (pref.dv) item.dv = (item.dv || 0) + pref.dv;
    if (pref.accuracy) item.accuracy = (item.accuracy || 0) + pref.accuracy;
    if (pref.shredAV) item.shredAV = (item.shredAV || 0) + pref.shredAV;
    if (pref.bleedChance) item.bleedChance = (item.bleedChance || 0) + pref.bleedChance;
    if (pref.dmgFlat && item.damage) item.damage = addFlatToDice(item.damage, pref.dmgFlat);
    if (pref.bonusDamage) item.bonusDamage = pref.bonusDamage;
    if (pref.hpBonus) item.hpBonus = (item.hpBonus || 0) + pref.hpBonus;
    if (pref.ramBonus) item.ramBonus = (item.ramBonus || 0) + pref.ramBonus;
    if (pref.moveSpeed) item.moveSpeed = (item.moveSpeed || 0) + pref.moveSpeed;
    if (pref.range) item.range = (item.range || 7) + pref.range;
  }

  return item;
}

export function addFlatToDice(expr, flat) {
  if (!flat) return expr;
  const m = String(expr).match(/^(\d+d\d+)([+-]\d+)?$/i);
  if (!m) return expr;
  const cur = m[2] ? parseInt(m[2], 10) : 0;
  const next = cur + flat;
  if (next === 0) return m[1];
  return `${m[1]}${next > 0 ? '+' : ''}${next}`;
}

export function generateLootDrop(rng, tier = 1, isBoss = false) {
  if (isBoss) {
    // Bosses guarantee high-tier cybernetics or mythic gear + license wedge
    const drops = [];
    const cybPool = CYBERNETIC_LIST.filter((c) => c.tier <= tier + 1);
    const chosenCyb = rng.pick(cybPool.length ? cybPool : CYBERNETIC_LIST);
    drops.push(createCyberneticItem(chosenCyb.id));
    drops.push(generateEquipment(rng, Math.min(5, tier + 1), null, rng.chance(0.45) ? 'legendary' : 'epic'));
    drops.push(createConsumable('license_wedge'));
    return drops;
  }

  const roll = rng.next();
  if (roll < 0.14) {
    // Cybernetic implant drop!
    const cybPool = CYBERNETIC_LIST.filter((c) => c.tier <= tier + 1);
    const chosen = rng.pick(cybPool.length ? cybPool : CYBERNETIC_LIST);
    return [createCyberneticItem(chosen.id)];
  }
  if (roll < 0.21) {
    return [createConsumable('license_wedge')];
  }
  if (roll < 0.62) {
    return [generateEquipment(rng, tier)];
  }
  const cId = rng.pick(['maxdoc', 'coolant', 'stim', 'frag_grenade', 'emp_grenade', 'acid_vial', 'ammo_pack']);
  return [createConsumable(cId)];
}

export function getSalvageYield(item) {
  const tierMap = { common: 1, uncommon: 2, rare: 4, epic: 7, legendary: 12 };
  return tierMap[item.rarity] || 1;
}

export function applyModToItem(item, mod) {
  if (!item.mods) item.mods = [];
  if (item.mods.length >= (item.maxMods || 1)) return false;
  if (item.mods.includes(mod.id)) return false;

  item.mods.push(mod.id);
  item.name = `[${mod.name.split(' ')[0]}] ${item.name}`;
  if (mod.pvBonus) item.pv = (item.pv || 0) + mod.pvBonus;
  if (mod.shredAV) item.shredAV = (item.shredAV || 0) + mod.shredAV;
  if (mod.bonusDamage) item.bonusDamage = mod.bonusDamage;
  if (mod.damageType && !item.damageType) item.damageType = mod.damageType;
  else if (mod.damageType) item.damageType = mod.damageType;
  if (mod.empStunChance) item.empStunChance = Math.max(item.empStunChance || 0, mod.empStunChance);
  if (mod.burnChance) item.burnChance = Math.max(item.burnChance || 0, mod.burnChance);
  if (mod.bleedChance) item.bleedChance = Math.max(item.bleedChance || 0, mod.bleedChance);
  if (mod.accuracyBonus) item.accuracy = (item.accuracy || 0) + mod.accuracyBonus;
  if (mod.smartAuto) item.smartAuto = true;
  if (mod.dmgFlat && item.damage) item.damage = addFlatToDice(item.damage, mod.dmgFlat);
  if (mod.avBonus) item.av = (item.av || 0) + mod.avBonus;
  if (mod.dvBonus) item.dv = (item.dv || 0) + mod.dvBonus;
  if (mod.hpBonus) item.hpBonus = (item.hpBonus || 0) + mod.hpBonus;
  if (mod.heatCoolBonus) item.heatCoolBonus = (item.heatCoolBonus || 0) + mod.heatCoolBonus;
  item.value = Math.round((item.value || 50) * 1.35);
  return true;
}
