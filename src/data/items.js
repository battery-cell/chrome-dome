// Procedural Cyberpunk Looter Item System:
// Rich Weapons, Armor, Tactical Consumables, Mods, Tinker Bits & Black-Market Contraband Valuables
// Includes spatial grid footprints (gridW x gridH) for Probably-Stolen-style Tetris storage!

import { CYBERNETIC_LIST, createCyberneticItem } from './cybernetics.js';

export const RARITIES = {
  common: { id: 'common', label: 'Scrap', color: '#9fb3c8', pvBonus: 0, avBonus: 0, dmgBonus: 0, priceMult: 1.0, modSlots: 1 },
  uncommon: { id: 'uncommon', label: 'Mil-Spec', color: '#39ff14', pvBonus: 1, avBonus: 1, dmgBonus: 1, priceMult: 1.5, modSlots: 1 },
  rare: { id: 'rare', label: 'Corp-Proto', color: '#00d9ff', pvBonus: 2, avBonus: 2, dmgBonus: 2, priceMult: 2.3, modSlots: 2 },
  epic: { id: 'epic', label: 'Black-ICE', color: '#c45cff', pvBonus: 3, avBonus: 3, dmgBonus: 4, priceMult: 3.5, modSlots: 2 },
  legendary: { id: 'legendary', label: 'Mythic Chrome', color: '#ffb800', pvBonus: 4, avBonus: 4, dmgBonus: 6, priceMult: 5.5, modSlots: 3 },
};

export const MELEE_TEMPLATES = [
  { id: 'vibro_knife', name: 'Vibro-Knife', damage: '1d6', pv: 5, pvCap: 10, finesse: true, damageType: 'vibro', accuracy: 2, bleedChance: 0.25, value: 45, tier: 1, glyph: '/', gridW: 2, gridH: 1 },
  { id: 'knuckle_dusters', name: 'Gorilla Knuckles', damage: '1d7', pv: 5, pvCap: 11, damageType: 'kinetic', knockback: 2, accuracy: 1, value: 60, tier: 1, glyph: ')', gridW: 2, gridH: 1 },
  { id: 'cyber_machete', name: 'Scav Saw-Machete', damage: '1d8', pv: 5, pvCap: 11, damageType: 'monomolecular', bleedChance: 0.4, accuracy: 0, value: 70, tier: 1, glyph: '/', gridW: 3, gridH: 1 },
  { id: 'shock_baton', name: 'Stun Baton', damage: '1d8', pv: 4, pvCap: 9, damageType: 'electric', empStunChance: 0.35, knockback: 1, accuracy: 1, value: 55, tier: 1, glyph: '/', gridW: 3, gridH: 1 },
  { id: 'monokatana', name: 'Monofilament Katana', damage: '2d6', pv: 6, pvCap: 12, finesse: true, damageType: 'monomolecular', shredAV: 1, bleedChance: 0.35, accuracy: 2, value: 130, tier: 2, glyph: '/', gridW: 3, gridH: 1 },
  { id: 'riot_maul', name: 'Riot Shock-Maul', damage: '1d10+1', pv: 6, pvCap: 13, damageType: 'electric', empStunChance: 0.3, knockback: 2, accuracy: 0, value: 140, tier: 2, glyph: 'T', gridW: 2, gridH: 2 },
  { id: 'thermal_axe', name: 'Thermal Cleaver', damage: '2d7', pv: 7, pvCap: 13, damageType: 'thermal', burnChance: 0.45, knockback: 1, accuracy: 0, value: 145, tier: 2, glyph: 'P', gridW: 3, gridH: 2 },
  { id: 'hydraulic_hammer', name: 'Hydraulic Crusher', damage: '2d8', pv: 8, pvCap: 15, damageType: 'kinetic', knockback: 3, destroyWalls: true, accuracy: -1, value: 180, tier: 3, glyph: 'T', gridW: 3, gridH: 2 },
  { id: 'chain_ripper', name: 'Chain-Ripper Blade', damage: '3d5', pv: 7, pvCap: 13, damageType: 'monomolecular', shredAV: 2, bleedChance: 0.55, accuracy: 0, value: 210, tier: 3, glyph: '/', gridW: 3, gridH: 1 },
  { id: 'mono_whip', name: 'Arasaka Monowire Whip', damage: '3d5+2', pv: 8, pvCap: 16, finesse: true, damageType: 'monomolecular', shredAV: 2, bleedChance: 0.6, accuracy: 3, value: 295, tier: 4, glyph: '~', gridW: 2, gridH: 2 },
  { id: 'plasma_glaive', name: 'Arasaka Plasma Glaive', damage: '3d6', pv: 9, pvCap: 16, finesse: true, damageType: 'thermal', shredAV: 2, burnChance: 0.5, knockback: 1, accuracy: 2, value: 320, tier: 4, glyph: '†', gridW: 4, gridH: 1 },
  { id: 'zero_blade', name: 'Zero-Point Vibro-Odachi', damage: '3d7', pv: 10, pvCap: 18, finesse: true, damageType: 'vibro', shredAV: 2, bleedChance: 0.5, accuracy: 3, value: 450, tier: 5, glyph: '†', gridW: 4, gridH: 1 },
];

export const RANGED_TEMPLATES = [
  { id: 'street_pistol', name: 'Kenshin Sidearm', damage: '1d8', pv: 5, range: 8, ammoType: 'cells', ammoCost: 1, fireMode: 'single', isPistol: true, damageType: 'kinetic', accuracy: 2, value: 65, tier: 1, glyph: '¬', gridW: 2, gridH: 1 },
  { id: 'sawed_off', name: 'Street-Sweeper Double', damage: '2d5+1', pv: 5, range: 4, ammoType: 'cells', ammoCost: 2, fireMode: 'cone', knockback: 3, damageType: 'kinetic', accuracy: 1, value: 95, tier: 1, glyph: '=', gridW: 2, gridH: 2 },
  { id: 'micro_smg', name: 'Pulsar Micro-SMG', damage: '1d5', pv: 4, range: 7, ammoType: 'cells', ammoCost: 3, fireMode: 'burst', shots: 3, damageType: 'kinetic', accuracy: 0, value: 105, tier: 1, glyph: '¬', gridW: 2, gridH: 2 },
  { id: 'heavy_revolver', name: 'Malorian .50 Cannon', damage: '2d6+1', pv: 7, range: 8, ammoType: 'cells', ammoCost: 2, fireMode: 'single', isPistol: true, knockback: 1, damageType: 'kinetic', shredAV: 1, accuracy: 2, value: 160, tier: 2, glyph: '¬', gridW: 2, gridH: 1 },
  { id: 'flechette_shotgun', name: 'Crusher Flechette Shotgun', damage: '2d6', pv: 6, range: 5, ammoType: 'cells', ammoCost: 2, fireMode: 'cone', knockback: 2, damageType: 'monomolecular', bleedChance: 0.3, accuracy: 1, value: 150, tier: 2, glyph: '=', gridW: 3, gridH: 2 },
  { id: 'burst_rifle', name: 'Copperhead Tactical Rifle', damage: '1d7', pv: 6, range: 9, ammoType: 'cells', ammoCost: 3, fireMode: 'burst', shots: 3, damageType: 'kinetic', accuracy: 2, value: 185, tier: 2, glyph: '=', gridW: 3, gridH: 2 },
  { id: 'smart_pistol', name: 'Skippy Smart-Pistol', damage: '1d9', pv: 6, range: 9, ammoType: 'cells', ammoCost: 1, fireMode: 'smart', isPistol: true, damageType: 'kinetic', accuracy: 4, smartAuto: true, value: 195, tier: 2, glyph: '¬', gridW: 2, gridH: 1 },
  { id: 'emp_carbine', name: 'Voltaic EMP Carbine', damage: '2d5', pv: 6, range: 9, ammoType: 'cells', ammoCost: 2, fireMode: 'single', damageType: 'electric', empStunChance: 0.45, accuracy: 2, value: 210, tier: 3, glyph: '=', gridW: 3, gridH: 2 },
  { id: 'riot_shotgun', name: 'Carnage Auto-Shotgun', damage: '2d8+1', pv: 8, range: 5, ammoType: 'cells', ammoCost: 3, fireMode: 'cone', knockback: 3, damageType: 'kinetic', shredAV: 1, accuracy: 1, value: 275, tier: 3, glyph: '═', gridW: 4, gridH: 2 },
  { id: 'plasma_rifle', name: 'Helios Plasma Rifle', damage: '2d7', pv: 8, range: 10, ammoType: 'cells', ammoCost: 2, fireMode: 'single', knockback: 1, damageType: 'thermal', burnChance: 0.45, shredAV: 1, accuracy: 2, value: 260, tier: 3, glyph: '=', gridW: 4, gridH: 2 },
  { id: 'sniper_rifle', name: 'Nekomata Tech-Sniper', damage: '3d6+2', pv: 10, range: 13, ammoType: 'cells', ammoCost: 2, fireMode: 'pierce', knockback: 2, damageType: 'kinetic', shredAV: 1, accuracy: 4, value: 330, tier: 3, glyph: '═', gridW: 4, gridH: 2 },
  { id: 'chem_launcher', name: 'Blight Acid Breacher', damage: '2d7+2', pv: 8, range: 6, ammoType: 'cells', ammoCost: 3, fireMode: 'cone', knockback: 1, damageType: 'acid', shredAV: 2, accuracy: 1, value: 355, tier: 4, glyph: '═', gridW: 3, gridH: 2 },
  { id: 'gauss_railgun', name: 'Mantis Gauss Railgun', damage: '3d7', pv: 11, range: 13, ammoType: 'cells', ammoCost: 3, fireMode: 'pierce', knockback: 2, damageType: 'kinetic', shredAV: 2, destroyWalls: true, accuracy: 3, value: 380, tier: 4, glyph: '═', gridW: 4, gridH: 2 },
  { id: 'singularity_lance', name: 'Black-ICE Neural Lance', damage: '3d6', pv: 10, range: 11, ammoType: 'cells', ammoCost: 3, fireMode: 'pierce', knockback: 1, damageType: 'neural', accuracy: 4, value: 460, tier: 5, glyph: '═', gridW: 4, gridH: 2 },
];

export const ARMOR_TEMPLATES = [
  { id: 'street_hoodie', name: 'Kevlar Street Hoodie', slot: 'body', av: 1, dv: 2, value: 40, tier: 1, glyph: '[', gridW: 2, gridH: 2 },
  { id: 'synth_jacket', name: 'Synth-Leather Jacket', slot: 'body', av: 2, dv: 1, value: 45, tier: 1, glyph: '[', gridW: 2, gridH: 3 },
  { id: 'kevlar_trench', name: 'Kevlar Netrunner Coat', slot: 'body', av: 3, dv: 1, ramBonus: 2, value: 110, tier: 2, glyph: '[', gridW: 2, gridH: 3 },
  { id: 'corp_exovest', name: 'OmniCorp Ballistic Rig', slot: 'body', av: 5, dv: -1, hpBonus: 12, value: 185, tier: 3, glyph: '[', gridW: 2, gridH: 3 },
  { id: 'trauma_plate', name: 'Trauma-Team Heavy Plate', slot: 'body', av: 6, dv: -1, hpBonus: 18, value: 265, tier: 3, glyph: '[', gridW: 3, gridH: 3 },
  { id: 'carbon_carapace', name: 'Carbon-Weave Exo-Carapace', slot: 'body', av: 7, dv: 0, hpBonus: 20, value: 340, tier: 4, glyph: '[', gridW: 2, gridH: 3 },
  { id: 'holo_visor', name: 'Tactical HUD Visor', slot: 'headgear', av: 1, dv: 1, accuracyBonus: 1, value: 85, tier: 1, glyph: '^', gridW: 2, gridH: 1 },
  { id: 'ballistic_helm', name: 'Mil-Spec Ballistic Helm', slot: 'headgear', av: 2, dv: 0, hpBonus: 8, value: 135, tier: 2, glyph: '^', gridW: 2, gridH: 2 },
  { id: 'optic_shroud', name: 'Kiroshi Recon Mask', slot: 'headgear', av: 2, dv: 2, accuracyBonus: 2, value: 215, tier: 3, glyph: '^', gridW: 2, gridH: 2 },
  { id: 'net_crown', name: 'ICE-Breaker Neural Crown', slot: 'headgear', av: 1, dv: 0, ramBonus: 4, wilBonus: 1, value: 170, tier: 3, glyph: '^', gridW: 2, gridH: 2 },
  { id: 'mag_boots', name: 'Mag-Grip Combat Boots', slot: 'boots', av: 1, dv: 1, moveSpeed: 10, value: 90, tier: 2, glyph: 'b', gridW: 2, gridH: 1 },
  { id: 'sprint_greaves', name: 'Hydraulic Stride Greaves', slot: 'boots', av: 2, dv: 1, moveSpeed: 15, value: 195, tier: 3, glyph: 'b', gridW: 2, gridH: 2 },
  { id: 'stealth_shroud', name: 'Refractive Holo-Cloak', slot: 'cloak', av: 1, dv: 3, value: 165, tier: 3, glyph: '(', gridW: 2, gridH: 2 },
  { id: 'shield_belt', name: 'Aegis Capacitor Belt', slot: 'cloak', av: 1, dv: 0, shieldBonus: 14, value: 195, tier: 3, glyph: '(', gridW: 2, gridH: 1 },
  // Heat-Sinked Street Clothes: weak armor (0-1 AV), dedicated thermal dissipation for heavy chrome builds!
  { id: 'cryo_mesh_hoodie', name: 'Cryo-Weave Mesh Hoodie', slot: 'body', av: 0, dv: 1, heatCoolBonus: 4, maxHeatBonus: 15, value: 90, tier: 1, glyph: '[', gridW: 2, gridH: 2, desc: 'Paper-thin street hoodie woven with micro-radiator copper mesh (0 AV, +4 Heat/s cooling, +15 Max Heat).' },
  { id: 'radiator_trench', name: 'Fin-Radiator Trenchcoat', slot: 'body', av: 1, dv: 0, heatCoolBonus: 6, maxHeatBonus: 25, value: 180, tier: 2, glyph: '[', gridW: 2, gridH: 3, desc: 'Vented heat-sink longcoat with dorsal exhaust fins (1 AV, +6 Heat/s cooling, +25 Max Heat).' },
  { id: 'coolant_cowl', name: 'Heatsink Thermal Cowl', slot: 'headgear', av: 0, dv: 0, heatCoolBonus: 3, maxHeatBonus: 15, value: 95, tier: 1, glyph: '^', gridW: 2, gridH: 1, desc: 'Open-weave cryo-gel balaclava that bleeds cranial heat (0 AV, +3 Heat/s cooling, +15 Max Heat).' },
  { id: 'vented_cloak', name: 'Thermal-Vent Duster Cloak', slot: 'cloak', av: 0, dv: 1, heatCoolBonus: 4, maxHeatBonus: 10, value: 150, tier: 2, glyph: '(', gridW: 2, gridH: 2, desc: 'Lightweight phase-change radiator cape (0 AV, +4 Heat/s cooling, +10 Max Heat).' },
  { id: 'exhaust_boots', name: 'Radiator Exhaust Boots', slot: 'boots', av: 0, dv: 1, heatCoolBonus: 3, moveSpeed: 5, value: 95, tier: 1, glyph: 'b', gridW: 2, gridH: 1, desc: 'Vented alloy street kicks that bleed leg-servo heat (0 AV, +3 Heat/s cooling, +5 Move Speed).' },
];

export const VALUABLE_TEMPLATES = [
  { id: 'corp_keycard', name: 'Encrypted Corp Datashard', kind: 'valuable', rarity: 'uncommon', color: '#38bdf8', value: 85, tier: 1, glyph: '$', gridW: 1, gridH: 1, desc: 'Stolen corporate access ledger. Fence at any Arms Dealer for Eddies.' },
  { id: 'stolen_watch', name: 'Vintage Arasaka Chrono', kind: 'valuable', rarity: 'uncommon', color: '#fbbf24', value: 115, tier: 1, glyph: '$', gridW: 1, gridH: 1, desc: 'Gold-plated mechanical luxury watch lifted off an executive. Compact 1x1 haul.' },
  { id: 'neuro_chip', name: 'Uncut Black-ICE Chip', kind: 'valuable', rarity: 'rare', color: '#c084fc', value: 185, tier: 2, glyph: '$', gridW: 2, gridH: 1, desc: 'Military-grade neural encryption wafer sought by Undercity fences.' },
  { id: 'gold_bullion', name: 'Syndicate Gold Bullion', kind: 'valuable', rarity: 'rare', color: '#fbbf24', value: 245, tier: 2, glyph: '$', gridW: 2, gridH: 1, desc: 'Stamped Neo-Syndicate offshore bullion bar. Clean untraceable street value.' },
  { id: 'synth_organs', name: 'Cryo-Sealed Cyber-Heart', kind: 'valuable', rarity: 'epic', color: '#fb7185', value: 340, tier: 3, glyph: '$', gridW: 2, gridH: 2, desc: 'High-grade mil-spec synthetic organ in a pressurized cryo canister.' },
  { id: 'proto_core', name: 'Stolen Fusion Micro-Core', kind: 'valuable', rarity: 'epic', color: '#22d3ee', value: 460, tier: 4, glyph: '$', gridW: 2, gridH: 2, desc: 'Prototype OmniCorp micro-reactor core. Worth a fortune if you haul it back to street level.' },
  { id: 'relic_case', name: 'Militech Relic Briefcase', kind: 'valuable', rarity: 'legendary', color: '#ffb800', value: 680, tier: 5, glyph: '$', gridW: 3, gridH: 2, desc: 'Biometric titanium briefcase containing top-secret neural engrams. Massive 3x2 contraband prize!' },
];

export const WEAPON_MODS = [
  { id: 'mod_ap_sabot', name: 'AP Sabot Core', target: 'ranged', rarity: 'rare', color: '#fbbf24', value: 210, tier: 2, pvBonus: 3, shredAV: 2, desc: 'Ranged Mod: +3 PV and shreds 2 AV per hit. Built to crack OmniCorp HQ armor!' },
  { id: 'mod_mono', name: 'Monomolecular Edge', target: 'melee', rarity: 'rare', color: '#22d3ee', value: 180, tier: 2, pvBonus: 3, shredAV: 1, desc: 'Melee Mod: +3 PV and shreds 1 AV on hit.' },
  { id: 'mod_compensator', name: 'Heavy Recoil Brake', target: 'ranged', rarity: 'uncommon', color: '#fb923c', value: 145, tier: 1, dmgFlat: 2, knockback: 1, desc: 'Ranged Mod: +2 flat damage & +1 Knockback tile.' },
  { id: 'mod_overcharge', name: 'Voltaic Capacitor', target: 'weapon', rarity: 'rare', color: '#38bdf8', value: 195, tier: 2, bonusDamage: '1d4', damageType: 'electric', empStunChance: 0.25, desc: 'Weapon Mod: +1d4 Electric dmg & 25% EMP stun vs Corp shields/bots.' },
  { id: 'mod_thermal', name: 'Thermal Coils', target: 'weapon', rarity: 'uncommon', color: '#f97316', value: 165, tier: 2, bonusDamage: '1d4', damageType: 'thermal', burnChance: 0.35, desc: 'Weapon Mod: +1d4 Thermal dmg & ignites targets.' },
  { id: 'mod_smart', name: 'Smart-Gyro Chip', target: 'ranged', rarity: 'epic', color: '#f472b6', value: 245, tier: 3, accuracyBonus: 3, smartAuto: true, desc: 'Ranged Mod: +3 Accuracy and homing smart-bullet guidance.' },
  { id: 'mod_serrated', name: 'Serrated Nanoteeth', target: 'melee', rarity: 'uncommon', color: '#fb7185', value: 135, tier: 1, bleedChance: 0.4, dmgFlat: 2, desc: 'Melee Mod: +2 flat dmg & 40% Bleed chance.' },
  { id: 'mod_ablative', name: 'Ablative Ceramic Plate', target: 'armor', rarity: 'rare', color: '#94a3b8', value: 190, tier: 2, avBonus: 2, desc: 'Armor Mod: +2 AV plating.' },
  { id: 'mod_reflex', name: 'Reflex Micro-Weave', target: 'armor', rarity: 'rare', color: '#c084fc', value: 185, tier: 2, dvBonus: 2, desc: 'Armor Mod: +2 DV evasion weave.' },
  { id: 'mod_cooling', name: 'Cryo-Heatsink Mesh', target: 'armor', rarity: 'epic', color: '#34d399', value: 225, tier: 3, heatCoolBonus: 2, hpBonus: 12, desc: 'Armor Mod: +12 Max HP & cools +2 extra Heat/s.' },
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
    gridW: 1,
    gridH: 1,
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
    gridW: 1,
    gridH: 1,
    desc: 'Safely vents 75 Heat, clears Overheat & Torpor, and restores +8 RAM (no cranial pop risk).',
  },
  stim: {
    id: 'stim',
    name: 'Kereznikov Combat Stim',
    kind: 'consumable',
    subtype: 'stim',
    value: 65,
    color: '#ffd000',
    glyph: '!',
    gridW: 1,
    gridH: 1,
    desc: '+45 Quickness and +2 PV for 10 turns.',
  },
  adrenaline_shot: {
    id: 'adrenaline_shot',
    name: 'Black-Lace Adrenaline',
    kind: 'consumable',
    subtype: 'adrenaline',
    value: 85,
    color: '#f472b6',
    glyph: '!',
    rarity: 'rare',
    gridW: 1,
    gridH: 1,
    desc: 'Restores 30% HP, adds +20 Shield, and grants 6 turns of Combat Stim!',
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
    gridW: 1,
    gridH: 1,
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
    gridW: 1,
    gridH: 1,
    desc: 'Throw (range 7, radius 3): fries shields, stuns bots/turrets/cyborgs for 4 turns.',
  },
  flashbang: {
    id: 'flashbang',
    name: 'Concussion Flashbang',
    kind: 'consumable',
    subtype: 'grenade',
    grenadeType: 'flash',
    range: 7,
    radius: 3,
    damage: '1d6+2',
    value: 55,
    color: '#f8fafc',
    glyph: '*',
    gridW: 1,
    gridH: 1,
    desc: 'Throw (range 7, radius 3): blinds & stuns ALL gangoons in blast radius for 3 turns!',
  },
  breach_charge: {
    id: 'breach_charge',
    name: 'C4 Breach Charge',
    kind: 'consumable',
    subtype: 'grenade',
    grenadeType: 'breach',
    range: 5,
    radius: 2,
    damage: '5d6+10',
    value: 90,
    color: '#fb923c',
    glyph: '*',
    rarity: 'rare',
    gridW: 2,
    gridH: 1,
    desc: 'Throw (range 5, radius 2): massive 5d6+10 demolition blast that blows open concrete walls!',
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
    gridW: 1,
    gridH: 1,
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
    gridW: 1,
    gridH: 1,
    desc: 'Replenishes +25 Energy Cells for ranged weapons.',
  },
  license_wedge: {
    id: 'license_wedge',
    name: 'Thermal Sink Microchip',
    kind: 'consumable',
    subtype: 'license',
    value: 180,
    color: '#38bdf8',
    glyph: '◆',
    rarity: 'epic',
    gridW: 1,
    gridH: 1,
    desc: 'Permanently increases Max Heat by +10 and passive Heat cooling by +1/s!',
  },
};

export function getItemGridDims(item) {
  if (!item) return { w: 1, h: 1 };
  let baseW = item.gridW;
  let baseH = item.gridH;
  if (!baseW || !baseH) {
    if (item.kind === 'cybernetic') { baseW = 2; baseH = 2; }
    else if (item.kind === 'consumable') { baseW = 1; baseH = 1; }
    else if (item.kind === 'valuable') { baseW = 1; baseH = 1; }
    else if (item.kind === 'armor') {
      if (item.slot === 'body') { baseW = 2; baseH = 3; }
      else if (item.slot === 'headgear' || item.slot === 'cloak') { baseW = 2; baseH = 2; }
      else { baseW = 2; baseH = 1; }
    } else if (item.kind === 'ranged') {
      if (item.isPistol) { baseW = 2; baseH = 1; }
      else if (item.fireMode === 'pierce') { baseW = 4; baseH = 2; }
      else if (item.fireMode === 'cone') { baseW = 3; baseH = 2; }
      else { baseW = 3; baseH = 2; }
    } else if (item.kind === 'melee') {
      if (item.finesse && (item.id || '').includes('knife')) { baseW = 2; baseH = 1; }
      else if (item.knockback >= 3) { baseW = 3; baseH = 2; }
      else { baseW = 3; baseH = 1; }
    } else {
      baseW = 1; baseH = 1;
    }
  }
  return item.rotated ? { w: baseH, h: baseW } : { w: baseW, h: baseH };
}

const PREFIXES = {
  melee: [
    { name: 'Razor', pv: 1, bleedChance: 0.15 },
    { name: 'Overclocked', dmgFlat: 2 },
    { name: 'Corporate', accuracy: 2, pv: 1 },
    { name: 'High-Freq', shredAV: 1, pv: 1 },
    { name: 'Cryo-Edge', bonusDamage: '1d3' },
    { name: 'Impact', knockback: 1, dmgFlat: 1 },
  ],
  ranged: [
    { name: 'Precision', accuracy: 2, pv: 1 },
    { name: 'Tuned', dmgFlat: 2 },
    { name: 'Armor-Piercing', pv: 2, shredAV: 1 },
    { name: 'Militech', pv: 1, range: 1 },
    { name: 'High-Amp', bonusDamage: '1d3' },
    { name: 'Concussive', knockback: 1, pv: 1 },
  ],
  armor: [
    { name: 'Reinforced', av: 1 },
    { name: 'Phase-Weave', dv: 1 },
    { name: 'Ballistic', av: 1, hpBonus: 8 },
    { name: 'Neural-Lined', ramBonus: 2 },
    { name: 'Lightweight', dv: 1, moveSpeed: 5 },
    { name: 'Reactive', shieldBonus: 6, av: 1 },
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

export function createValuable(templateId) {
  const t = VALUABLE_TEMPLATES.find((v) => v.id === templateId);
  if (!t) return null;
  return { ...t, uid: uid('val') };
}

export function createWeaponModItem(modId) {
  const m = WEAPON_MODS.find((w) => w.id === modId);
  if (!m) return null;
  return {
    id: m.id,
    modId: m.id,
    uid: uid('mod'),
    name: `${m.name} [Mod]`,
    modName: m.name,
    kind: 'mod',
    target: m.target,
    rarity: m.rarity || 'rare',
    color: m.color || '#34d399',
    value: m.value || 160,
    tier: m.tier || 2,
    glyph: '◈',
    gridW: 1,
    gridH: 1,
    desc: m.desc,
  };
}

export function rollRarity(rng, tier = 1, luckBonus = 0) {
  const r = rng.next() + Math.max(0, tier - 1) * 0.04 + luckBonus;
  if (r > 1.09) return 'legendary';
  if (r > 0.98) return 'epic';
  if (r > 0.86) return 'rare';
  if (r > 0.64) return 'uncommon';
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
    if (pref.knockback) item.knockback = (item.knockback || 0) + pref.knockback;
    if (pref.dmgFlat && item.damage) item.damage = addFlatToDice(item.damage, pref.dmgFlat);
    if (pref.bonusDamage) item.bonusDamage = pref.bonusDamage;
    if (pref.hpBonus) item.hpBonus = (item.hpBonus || 0) + pref.hpBonus;
    if (pref.shieldBonus) item.shieldBonus = (item.shieldBonus || 0) + pref.shieldBonus;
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
    // Bosses drop prized loot (2-3 rare items instead of flooding inventory)
    const drops = [];
    const bossRar = rng.chance(0.18) ? 'legendary' : rng.chance(0.55) ? 'epic' : 'rare';
    drops.push(generateEquipment(rng, Math.min(5, tier + 1), null, bossRar));
    if (rng.chance(0.55)) {
      const cybPool = CYBERNETIC_LIST.filter((c) => c.tier <= tier + 1);
      const chosenCyb = rng.pick(cybPool.length ? cybPool : CYBERNETIC_LIST);
      drops.push(createCyberneticItem(chosenCyb.id));
    } else {
      const modPool = WEAPON_MODS.filter((m) => (m.tier || 1) <= tier + 1);
      drops.push(createWeaponModItem(rng.pick(modPool.length ? modPool : WEAPON_MODS).id));
    }
    if (rng.chance(0.5)) {
      drops.push(createConsumable('license_wedge'));
    } else {
      const valPool = VALUABLE_TEMPLATES.filter((v) => v.tier >= Math.min(3, tier));
      drops.push(createValuable(rng.pick(valPool.length ? valPool : VALUABLE_TEMPLATES).id));
    }
    return drops;
  }

  const roll = rng.next();
  if (roll < 0.025) {
    // Rare cybernetic implant drop!
    const cybPool = CYBERNETIC_LIST.filter((c) => c.tier <= tier + 1);
    const chosen = rng.pick(cybPool.length ? cybPool : CYBERNETIC_LIST);
    return [createCyberneticItem(chosen.id)];
  }
  if (roll < 0.04) {
    return [createConsumable('license_wedge')];
  }
  if (roll < 0.08) {
    // Rare attachable Weapon / Armor Mod item!
    const modPool = WEAPON_MODS.filter((m) => (m.tier || 1) <= tier + 1);
    const chosen = rng.pick(modPool.length ? modPool : WEAPON_MODS);
    return [createWeaponModItem(chosen.id)];
  }
  if (roll < 0.2) {
    // Black-market contraband valuable (sell/fence for Eddies!)
    const valPool = VALUABLE_TEMPLATES.filter((v) => v.tier <= tier + 1);
    const chosen = rng.pick(valPool.length ? valPool : VALUABLE_TEMPLATES);
    return [createValuable(chosen.id)];
  }
  if (roll < 0.42) {
    return [generateEquipment(rng, tier)];
  }
  const cId = rng.pick([
    'maxdoc', 'coolant', 'stim', 'adrenaline_shot',
    'frag_grenade', 'emp_grenade', 'flashbang', 'breach_charge', 'acid_vial', 'ammo_pack',
  ]);
  return [createConsumable(cId)];
}

export function applyModToItem(item, mod) {
  if (!item || !mod) return false;
  if (!item.mods) item.mods = [];
  if (item.mods.includes(mod.id)) return false;
  item.mods.push(mod.id);
  if (mod.pvBonus) item.pv = (item.pv || 0) + mod.pvBonus;
  if (mod.shredAV) item.shredAV = (item.shredAV || 0) + mod.shredAV;
  if (mod.bonusDamage) item.bonusDamage = mod.bonusDamage;
  if (mod.damageType && (item.kind === 'melee' || item.kind === 'ranged')) item.damageType = mod.damageType;
  if (mod.empStunChance) item.empStunChance = (item.empStunChance || 0) + mod.empStunChance;
  if (mod.burnChance) item.burnChance = (item.burnChance || 0) + mod.burnChance;
  if (mod.accuracyBonus) item.accuracy = (item.accuracy || 0) + mod.accuracyBonus;
  if (mod.smartAuto) item.smartAuto = true;
  if (mod.bleedChance) item.bleedChance = (item.bleedChance || 0) + mod.bleedChance;
  if (mod.knockback) item.knockback = (item.knockback || 0) + mod.knockback;
  if (mod.dmgFlat && item.damage) item.damage = addFlatToDice(item.damage, mod.dmgFlat);
  if (mod.avBonus) item.av = (item.av || 0) + mod.avBonus;
  if (mod.dvBonus) item.dv = (item.dv || 0) + mod.dvBonus;
  if (mod.heatCoolBonus) item.heatCoolBonus = (item.heatCoolBonus || 0) + mod.heatCoolBonus;
  if (mod.hpBonus) item.hpBonus = (item.hpBonus || 0) + mod.hpBonus;
  item.value = Math.round((item.value || 40) * 1.25);
  return true;
}
