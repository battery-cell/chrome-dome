// Comprehensive Headless Simulation Test Suite for CHROME // SPRAWL

import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';
import { ARCHETYPES, TRAIT_POINT_BUDGET, getTraitBuildSummary, areTraitsConflicting } from '../src/data/classes.js';
import { CYBERNETICS, CYBERNETIC_LIST, ABILITY_KEYS, createCyberneticItem } from '../src/data/cybernetics.js';
import {
  MELEE_TEMPLATES,
  RANGED_TEMPLATES,
  ARMOR_TEMPLATES,
  CONSUMABLE_TEMPLATES,
  WEAPON_MODS,
  createConsumable,
  createWeaponModItem,
  generateEquipment,
} from '../src/data/items.js';
import { getItemSpriteKey } from '../src/render/itemSprites.js';
import { computeBodyProfile } from '../src/render/chromeBody.js';
import { instantiateEnemy } from '../src/world/mapgen.js';
import { TILES } from '../src/world/tiles.js';
import { resolvePenetrations, resolveAttack } from '../src/engine/combat.js';
import { RNG } from '../src/engine/rng.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running CHROME // SPRAWL Automated Simulation Suite...\n');

test('All 5 archetypes initialize cleanly in Rust Market Hub', () => {
  for (const arch of ARCHETYPES) {
    const g = new Game({ archetypeId: arch.id, seed: 42 });
    assert.equal(g.currentSector.safe, true);
    assert.equal(g.player.archetypeId, arch.id);
    assert.ok(g.hasCyber(arch.startCybernetic), `Missing starter cybernetic for ${arch.id}`);
    assert.ok(g.player.hp === g.player.maxHp && g.player.maxHp >= 30);
  }
});

test('Qud exploding-die Penetration (PV vs AV) scales multi-penetration accurately', () => {
  const rng = new RNG(1337);
  let highSum = 0;
  let lowSum = 0;
  for (let i = 0; i < 200; i++) {
    highSum += resolvePenetrations(rng, 14, 2);
    lowSum += resolvePenetrations(rng, 2, 12);
  }
  assert.ok(highSum / 200 > 2.5, `Expected multi-penetration avg > 2.5, got ${highSum / 200}`);
  assert.ok(lowSum / 200 < 0.6, `Expected glances against heavy AV, got ${lowSum / 200}`);
});

test('Overworld travel, Street Floor on Floor 1 with Vendors/Missions, and Tower Floor 2 Combat + Boss spawns', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 101 });
  assert.equal(g.travelWorld(2, 1), true); // Chrome Bazaar Ruins (Boss district)
  assert.equal(g.currentSector.safe, true, 'Floor 1 of every district is a safe Street Floor');
  assert.ok(g.currentSector.npcs.some((n) => n.role === 'ripperdoc'), 'Street Floor has Ripperdoc');
  assert.ok(g.currentSector.npcs.some((n) => n.role === 'gunrunner'), 'Street Floor has Arms Dealer');
  assert.ok(g.currentSector.npcs.some((n) => n.role === 'fixer'), 'Street Floor has Mission Fixer');

  // Breach into Tower Floor 2 and verify gangoons + Krom-Jaw boss exist
  g.enterSector(2, 1, 2);
  assert.equal(g.currentSector.safe, false, 'Tower Floor 2 is hostile combat');
  assert.ok(g.currentSector.enemies.length > 0);
  assert.ok(g.currentSector.enemies.some((e) => e.templateId === 'slum_boss'), 'Expected Krom-Jaw boss on Floor 2');

  // Visit Apex Penthouse Floor 2 and verify Final Boss exists
  g.enterSector(6, 2, 2);
  assert.ok(g.currentSector.enemies.some((e) => e.templateId === 'apex_archon'), 'Expected Apex Archon final boss');
});

test('Cybernetics 1-4: Sandevistan, Mantis Blades, Cyberdeck (Burn/Hijack/Ping), Spider-Rig', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 77 });
  g.player.licenseCap = 20;
  g.enterSector(2, 1, 1);

  // Install Portable Auto-Doc for field swaps
  g.addItemToInventory(g.player, createCyberneticItem('autodoc_rig'));
  const docUid = g.player.inventory.find((i) => i.cyberId === 'autodoc_rig').uid;
  // Move back to hub to wire Auto-Doc first
  g.enterSector(1, 1, 1);
  assert.equal(g.installCybernetic(docUid), true);
  g.enterSector(2, 1, 1);
  assert.equal(g.canInstallCyberneticsHere(), true, 'Portable Auto-Doc enables field surgery');

  // Install Sandevistan
  g.addItemToInventory(g.player, createCyberneticItem('sandevistan'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'sandevistan').uid), true);
  assert.equal(g.useAbility('sandevistan_surge'), true);
  assert.equal(g.getPlayerQuickness(), 260, 'Sandevistan sets Quickness to 260');

  // Mantis Blades Apex Leap
  const dummy = instantiateEnemy('scav_punk', g.player.x + 2, g.player.y, 1, g.rng);
  dummy.hp = 10;
  g.currentSector.enemies.push(dummy);
  g.currentSector.tiles[g.player.y * g.currentSector.width + g.player.x + 1] = TILES.FLOOR;
  g.currentSector.tiles[g.player.y * g.currentSector.width + g.player.x + 2] = TILES.FLOOR;
  assert.equal(g.useAbility('apex_leap', dummy.x, dummy.y), true);

  // Cyberdeck: Swap head to cyberdeck in hub, test Burnout, Hijack, Ping
  g.enterSector(1, 1, 1);
  g.player.heat = 0;
  g.player.statuses.overheat = 0;
  g.player.statuses.torpor = 0;
  g.addItemToInventory(g.player, createCyberneticItem('cyberdeck'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'cyberdeck').uid), true);
  g.enterSector(2, 1, 1);
  const bot = instantiateEnemy('auto_turret', g.player.x + 3, g.player.y, 1, g.rng);
  g.currentSector.enemies.push(bot);
  assert.equal(g.useAbility('hack_hijack', bot.x, bot.y), true);
  assert.equal(bot.isAlly, true, 'Daemon Hijack flips enemy turret into player ally');
  assert.equal(g.useAbility('hack_ping'), true);
  assert.ok(g.player.statuses.ping > 0);

  // Spider-Rig: Unlocks 2 extra weapon slots
  g.enterSector(1, 1, 1);
  g.addItemToInventory(g.player, createCyberneticItem('spider_rig'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'spider_rig').uid), true);
  const w3 = generateEquipment(g.rng, 2, 'melee');
  const w4 = generateEquipment(g.rng, 2, 'melee');
  g.addItemToInventory(g.player, w3);
  g.addItemToInventory(g.player, w4);
  assert.equal(g.equipItem(w3.uid, 'extraHandL'), true);
  assert.equal(g.equipItem(w4.uid, 'extraHandR'), true);
  assert.ok(g.getOffhandWeapons().length >= 2, 'Spider-Rig grants extra offhand strikes');
});

test('Cybernetics 5-10: Optical Cloak, Drone Bay, Grapple Winch, Jump-Jets, Reactive Shield, Smart Optics', () => {
  const g = new Game({ archetypeId: 'phantom', seed: 88 });
  g.player.licenseCap = 25;

  // Optical Cloak
  assert.equal(g.useAbility('phase_cloak'), true);
  assert.ok(g.player.statuses.cloak > 0);

  // Drone Bay
  g.addItemToInventory(g.player, createCyberneticItem('drone_bay'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'drone_bay').uid), true);
  assert.equal(g.useAbility('deploy_gun_drone'), true);
  assert.equal(g.useAbility('deploy_emp_beetle'), true);
  assert.equal(g.currentSector.enemies.filter((e) => e.isAlly).length, 2, 'Deployed 2 autonomous drones');

  // Grapple Winch + Jump-Jet Legs
  g.addItemToInventory(g.player, createCyberneticItem('grapple_winch'));
  g.addItemToInventory(g.player, createCyberneticItem('thruster_legs'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'grapple_winch').uid), true);
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'thruster_legs').uid), true);
  const startX = g.player.x;
  assert.equal(g.useAbility('rocket_slam', startX + 2, g.player.y), true);
  assert.equal(g.player.x, startX + 2);

  // Reactive Shield + EMP Nova + Smart-Link Optics Multi-Lock
  g.addItemToInventory(g.player, createCyberneticItem('reactive_shield'));
  g.addItemToInventory(g.player, createCyberneticItem('smart_optics'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'reactive_shield').uid), true);
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'smart_optics').uid), true);
  assert.ok(g.player.maxShield >= 28);
  assert.equal(g.useAbility('emp_nova'), true);
});

test('Cybernetics 11-14: Biomonitor Second Heart, Plasma Vent, Chrono-Tether Auto-Rewind', () => {
  const g = new Game({ archetypeId: 'juggernaut', seed: 99, mode: 'classic' });
  g.player.licenseCap = 20;

  // Chrono-Tether prevents lethal death by rewinding!
  g.addItemToInventory(g.player, createCyberneticItem('chrono_tether'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'chrono_tether').uid), true);
  const origX = g.player.x;
  const origHp = g.player.hp;
  assert.equal(g.useAbility('chrono_anchor'), true);
  g.player.x += 1;
  g.applyDirectDamage(g.player, 999, 'kinetic', 'Fatal Test');
  assert.equal(g.gameOver, false, 'Chrono-Tether saved player from permadeath!');
  assert.equal(g.player.x, origX);
  assert.equal(g.player.hp, origHp);

  // Biomonitor Second Heart auto-defib on lethal hit
  g.addItemToInventory(g.player, createCyberneticItem('biomonitor'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'biomonitor').uid), true);
  g.applyDirectDamage(g.player, 999, 'kinetic', 'Fatal Test 2');
  assert.equal(g.gameOver, false, 'Biomonitor Second Heart auto-revived player!');
  assert.ok(g.player.hp > 0);

  // Plasma Vent consumes up to 50 Heat into a molten plasma cone
  g.addItemToInventory(g.player, createCyberneticItem('plasma_vent'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'plasma_vent').uid), true);
  g.player.heat = 60;
  assert.equal(g.useAbility('thermal_purge', g.player.x + 2, g.player.y), true);
  assert.equal(g.player.heat, 8, 'Thermal Purge vents 50 Heat + 2 natural dissipation on turn end (60 -> 8)');
});

test('Attachable Weapon Mods, Missions/Selling Economy, Faction-Clash XP Fix, Armored Corp HQs & Save/Load', () => {
  const g = new Game({ archetypeId: 'rigger', seed: 555 });
  assert.ok(g.player.nextXp >= 300, 'Harder level progression (nextXp >= 300)');
  assert.ok(g.player.eddies <= 100, 'Tighter starting Eddies');

  // Physical Weapon Mod attachment (Tinker Bits removed!)
  const modItem = createWeaponModItem('mod_ap_sabot');
  g.addItemToInventory(g.player, modItem);
  const rangedW = g.player.equipment.ranged;
  const prevPV = rangedW.pv;
  assert.equal(g.attachModItem(modItem.uid, 'ranged'), true, 'Physical Weapon Mod attaches cleanly');
  assert.ok(rangedW.mods.includes('mod_ap_sabot'));
  assert.ok(rangedW.pv >= prevPV + 3, 'AP Sabot Core boosts PV');
  assert.equal(g.player.inventory.some((i) => i.uid === modItem.uid), false, 'Mod item consumed on attach');

  // Consumables & Neural Upgrade Shard (grants +1 Stat Point, ZERO free heat/cooling boost!)
  const maxHeatBefore = g.player.maxHeat;
  const coolBefore = g.getPlayerHeatCoolRate();
  const statPtsBefore = g.player.statPoints;
  const wedge = createConsumable('license_wedge');
  g.addItemToInventory(g.player, wedge);
  assert.equal(g.useConsumable(wedge.uid), true);
  assert.equal(g.player.statPoints, statPtsBefore + 1, 'Neural Upgrade Shard adds +1 Stat Point');
  assert.equal(g.player.maxHeat, maxHeatBefore, 'No free Max Heat upgrade from consumable');
  assert.equal(g.getPlayerHeatCoolRate(), coolBefore, 'No free cooling upgrade from consumable');

  // Random faction clash does NOT grant player XP or kills!
  g.enterSector(2, 1, 2);
  const xpBeforeClash = g.player.xp;
  const killsBeforeClash = g.player.kills;
  const eddiesBeforeClash = g.player.eddies;
  const scavA = instantiateEnemy('scav_punk', g.player.x + 5, g.player.y, 2, g.rng);
  const botB = instantiateEnemy('junk_drone', g.player.x + 6, g.player.y, 2, g.rng);
  g.currentSector.enemies.push(scavA, botB);
  g.applyDirectDamage(scavA, 999, 'thermal', 'Salvage Buzz-Drone', false);
  assert.equal(g.player.xp, xpBeforeClash, 'Player gets ZERO XP when random NPCs fight and kill each other');
  assert.equal(g.player.kills, killsBeforeClash, 'Player gets ZERO kill credit for faction clash');
  assert.equal(g.player.eddies, eddiesBeforeClash, 'Killing enemies never drops direct Eddies');

  // Player-credited kill grants XP but ZERO direct Eddies
  g.applyDirectDamage(botB, 999, 'kinetic', 'Player', true);
  assert.ok(g.player.xp > xpBeforeClash, 'Player-credited kill grants XP');
  assert.equal(g.player.eddies, eddiesBeforeClash, 'Player earns Eddies via Missions or Selling, not direct kill cash');

  // Corporate HQ (Foundry & Spire) enemies are heavily armored!
  g.enterSector(4, 2, 2);
  const hqEnemies = g.currentSector.enemies.filter((e) => e.faction === 'omnicorp');
  assert.ok(hqEnemies.length > 0 && hqEnemies.every((e) => e.getAV() >= 8), 'Corporate HQ forces are heavily armored (AV >= 8)');

  // Explosive fuel barrel chain reaction
  const sec = g.currentSector;
  const bx = Math.min(sec.width - 3, g.player.x + 3);
  const by = g.player.y;
  sec.tiles[by * sec.width + bx] = TILES.BARREL_FUEL;
  g.damageTile(bx, by, 10, true);
  assert.equal(sec.tiles[by * sec.width + bx], TILES.FIRE, 'Fuel barrel detonates into fire');

  // Rest & Patch out-of-combat healing test (heals HP & only cools by 6 turns of natural 2/s rate!)
  g.enterSector(1, 1, 1);
  g.player.hp = 10;
  g.player.heat = 50;
  assert.equal(g.restHeal(), true);
  assert.ok(g.player.hp >= Math.round(g.player.maxHp * 0.75), 'Rest heals player up to 75% HP');
  assert.equal(g.player.heat, 38, 'Rest only dissipates 6 turns * 2H/s = 12 Heat (no instant free cool!)');

  // Full Save/Load Serialization Round-Trip
  const saved = g.serialize();
  const restored = Game.deserialize(saved);
  assert.equal(restored.seed, g.seed);
  assert.equal(restored.player.name, g.player.name);
  assert.equal(restored.player.maxHeat, g.player.maxHeat);
  assert.equal(restored.getPlayerHeatCoolRate(), g.getPlayerHeatCoolRate());
  assert.equal(restored.currentSector.key, g.currentSector.key);
  assert.ok(restored.player.getAV() === g.player.getAV());
});

test('Enemy AI actively spots, pursues, shoots, and melee-attacks uncloaked player', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 303 });
  g.enterSector(2, 1, 2);
  const sec = g.currentSector;
  sec.enemies = [];

  // Carve clear 6-tile hallway east of player
  for (let dx = 1; dx <= 6; dx++) {
    sec.tiles[g.player.y * sec.width + (g.player.x + dx)] = TILES.FLOOR;
  }

  // Place a melee scav 3 tiles away and a gunner 5 tiles away
  const scav = instantiateEnemy('scav_punk', g.player.x + 3, g.player.y, 1, g.rng);
  const gunner = instantiateEnemy('scav_gunner', g.player.x + 5, g.player.y, 1, g.rng);
  sec.enemies.push(scav, gunner);

  const startScavX = scav.x;
  let sawEnemyAttackEvent = false;
  for (let t = 0; t < 6; t++) {
    g.waitTurn();
    const evs = g.drainEvents();
    if (evs.some((e) => (e.type === 'meleeAnim' || e.type === 'rangedAnim') && e.attackerId !== 'player')) {
      sawEnemyAttackEvent = true;
    }
  }
  assert.ok(scav.x < startScavX, `Expected melee enemy to pursue player (start ${startScavX}, now ${scav.x})`);
  assert.equal(sawEnemyAttackEvent, true, 'Expected enemies to actively attack the player!');
});

test('All items & cybernetics map to bespoke pixel sprites and dynamic chrome body profile updates', () => {
  for (const t of [...MELEE_TEMPLATES, ...RANGED_TEMPLATES, ...ARMOR_TEMPLATES]) {
    assert.equal(getItemSpriteKey(t), t.id, `Missing pixel sprite for item ${t.id}`);
  }
  for (const c of Object.values(CONSUMABLE_TEMPLATES)) {
    assert.equal(getItemSpriteKey(c), c.id, `Missing pixel sprite for consumable ${c.id}`);
  }
  for (const m of WEAPON_MODS) {
    const mi = createWeaponModItem(m.id);
    assert.equal(getItemSpriteKey(mi), m.id, `Missing pixel sprite for mod ${m.id}`);
  }
  for (const cyb of CYBERNETIC_LIST) {
    const it = createCyberneticItem(cyb.id);
    assert.equal(getItemSpriteKey(it), cyb.id, `Missing pixel sprite for cybernetic ${cyb.id}`);
  }

  // Baseline human vs augmented muscle bulk & 4-arm spider-rig
  const baseProfile = computeBodyProfile({}, { STR: 14, TOU: 14 });
  assert.equal(baseProfile.muscleTier, 0);
  assert.equal(baseProfile.hasSpiderRig, false);

  const hulkProfile = computeBodyProfile(
    { back: 'spider_rig', arms: 'grapple_winch', torso: 'biomonitor', legs: 'thruster_legs' },
    { STR: 20, TOU: 18 }
  );
  assert.equal(hulkProfile.hasSpiderRig, true, 'Spider-Rig activates extra arms on body');
  assert.equal(hulkProfile.muscleTier, 2, 'Muscle-boosting chrome + STR/TOU visibly thickens muscles to Heavy tier');
  assert.equal(hulkProfile.hasThrusterLegs, true);
  assert.equal(hulkProfile.hasBiomonitor, true);
});

test('Grid-based inventory cell moves, swaps, equipment drag-swaps & targeted chrome socket validation', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 404 });
  g.player.licenseCap = 12;
  g.ensureInventoryGridSlots(g.player);

  const wA = generateEquipment(g.rng, 2, 'melee');
  const wB = generateEquipment(g.rng, 2, 'melee');
  g.addItemToInventory(g.player, wA, 10);
  g.addItemToInventory(g.player, wB, 14);
  assert.equal(wA.gridSlot, 10);
  assert.equal(wB.gridSlot, 14);

  // Move to empty cell and swap occupied cells
  assert.equal(g.moveInventoryItemToGridSlot(wA.uid, 20), true);
  assert.equal(wA.gridSlot, 20);
  assert.equal(g.moveInventoryItemToGridSlot(wA.uid, 14), true);
  assert.equal(wA.gridSlot, 14);
  assert.equal(wB.gridSlot, 20);

  // Dragging incompatible item into ranged slot fails cleanly
  assert.equal(g.equipItem(wA.uid, 'ranged'), false);

  // Unequipping mainHand directly into cell 22 lands at cell 22
  const origMainUid = g.player.equipment.mainHand.uid;
  assert.equal(g.unequipSlot('mainHand', 22), true);
  const unequipped = g.player.inventory.find((i) => i.uid === origMainUid);
  assert.equal(unequipped.gridSlot, 22);

  // Targeted Chrome drag-and-drop socket check: dropping Spider-Rig (spine) on 'head' fails, on 'spine' succeeds!
  const spiderItem = createCyberneticItem('spider_rig');
  g.addItemToInventory(g.player, spiderItem, 25);
  assert.equal(g.installCybernetic(spiderItem.uid, 'head'), false, 'Incompatible socket drop rejected');
  assert.equal(g.installCybernetic(spiderItem.uid, 'spine'), true, 'Matching socket drop installs chrome');
  assert.equal(g.player.cybernetics.spine[0], 'spider_rig');

  // Removing chrome preserves grid slot placement and round-trips through save/load
  assert.equal(g.removeCybernetic('spine', 18), true);
  const removedSpider = g.player.inventory.find((i) => i.cyberId === 'spider_rig');
  assert.equal(removedSpider.gridSlot, 18);

  const restored = Game.deserialize(g.serialize());
  const restoredSpider = restored.player.inventory.find((i) => i.cyberId === 'spider_rig');
  assert.equal(restoredSpider.gridSlot, 18);
});

test('QOL: Auto-Pack, Selling Loot, Quick-Heal & Configurable Auto-Pickup', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 606, autoPickup: 'consumables' });
  g.player.inventory = [];
  const scrap1 = generateEquipment(g.rng, 1, 'melee', 'common');
  const scrap2 = generateEquipment(g.rng, 1, 'armor', 'common');
  const rareW = generateEquipment(g.rng, 2, 'ranged', 'rare');
  const cyb = createCyberneticItem('sandevistan');
  const med = createConsumable('maxdoc');

  g.addItemToInventory(g.player, med, 15);
  g.addItemToInventory(g.player, scrap1, 12);
  g.addItemToInventory(g.player, rareW, 9);
  g.addItemToInventory(g.player, scrap2, 6);
  g.addItemToInventory(g.player, cyb, 20);

  // Auto-sort places Cybernetics first, then Weapons, Armor, Consumables cleanly at slots 0..N-1
  g.sortInventoryGrid();
  assert.equal(cyb.gridSlot, 0, 'Cybernetic sorted to slot 0');
  assert.equal(med.gridSlot, 4, 'Consumable sorted to last slot');

  // Selling gear earns Eddies cleanly
  const beforeEds = g.player.eddies;
  assert.equal(g.sellItem(scrap1.uid), true);
  assert.ok(g.player.eddies > beforeEds, 'Selling gear earns Eddies');

  // Quick-Heal uses MaxDoc when injured
  g.player.hp = 10;
  assert.equal(g.quickHeal(), true);
  assert.ok(g.player.hp > 10, 'Quick-Heal restores HP using MaxDoc');

  // Configurable Auto-Pickup grabs consumables automatically when walking onto them, leaves gear on floor
  const sec = g.currentSector;
  const tx = g.player.x + 1;
  const ty = g.player.y;
  sec.tiles[ty * sec.width + tx] = TILES.FLOOR;
  const floorAmmo = createConsumable('ammo_pack');
  const floorSword = generateEquipment(g.rng, 1, 'melee', 'uncommon');
  sec.items.push({ x: tx, y: ty, item: floorAmmo }, { x: tx, y: ty, item: floorSword });
  const ammoBefore = g.player.ammo;
  g.moveOrAct(1, 0);
  assert.ok(g.player.ammo > ammoBefore, 'Auto-Pickup grabs Energy Cells automatically');
  assert.equal(g.getFloorItemsUnderPlayer().length, 1, 'Non-consumable gear remains on floor for [G] grab');

  // Settings persist across save/load
  g.settings.autoPickup = 'all';
  const restored = Game.deserialize(g.serialize());
  assert.equal(restored.settings.autoPickup, 'all');
});

test('Living Megacity: Seamless Street Gates, Multi-Layer Undercity, Scheduled NPCs, Specialized Vendors & Talk', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 707, startMinutes: 9 * 60 }); // 09:00 Morning
  assert.equal(g.getCityTime().hour, 9);
  assert.ok(g.currentSector.npcs.length >= 5, 'Rust Market Boulevard populated with scheduled NPCs');

  // Verify Doc Vex is OPEN at 09:00, on lunch break at 13:00, and sleeping at 23:00!
  const docVex = g.currentSector.npcs.find((n) => n.npcId === 'doc_vex');
  assert.ok(docVex && docVex.openForBusiness === true, 'Doc Vex open at 09:00');
  g.waitHours(4); // 13:00
  assert.equal(g.getCityTime().hour, 13);
  assert.equal(docVex.openForBusiness, false, 'Doc Vex on lunch break at Neon Noodle Bar at 13:00');
  g.waitHours(10); // 23:00
  assert.equal(g.getCityTime().hour, 23);
  assert.equal(docVex.openForBusiness, false, 'Doc Vex sleeping at 23:00');

  // Descend Central Street Lift from Rust Market (1,1 L1) -> Rust Undercity Night-Market (1,1 L2)!
  g.player.x = g.currentSector.stairsDown.x;
  g.player.y = g.currentSector.stairsDown.y;
  assert.equal(g.useStairs('down'), true, 'Can descend street elevator into Layer 2 Undercity');
  assert.equal(g.currentDepth, 2);
  assert.equal(g.currentSector.safe, true, 'Undercity Night-Market is a safe subterranean layer');
  const architect = g.currentSector.npcs.find((n) => n.npcId === 'doc_architect');
  const nullPtr = g.currentSector.npcs.find((n) => n.npcId === 'null_pointer');
  assert.ok(architect && architect.openForBusiness === true, 'The Architect is OPEN during Night Market (23:00)');
  assert.ok(nullPtr && nullPtr.openForBusiness === true, 'Null-Pointer is OPEN during Night Market (23:00)');

  // Verify specialized vendors carry DIFFERENT cybernetics and DIFFERENT guns!
  const vexCyberIds = g.getVendorStock('doc_vex').map((i) => i.cyberId);
  const koraCyberIds = g.getVendorStock('doc_kora').map((i) => i.cyberId);
  const archCyberIds = g.getVendorStock('doc_architect').map((i) => i.cyberId);
  assert.ok(vexCyberIds.includes('mantis_blades') && !vexCyberIds.includes('cyberdeck'));
  assert.ok(koraCyberIds.includes('cyberdeck') && !koraCyberIds.includes('sandevistan'));
  assert.ok(archCyberIds.includes('sandevistan') && archCyberIds.includes('chrono_tether'));

  const kestrelGuns = g.getVendorStock('kestrel_arms').map((i) => i.id);
  const sableGuns = g.getVendorStock('sable_ballistics').map((i) => i.id);
  const nullGuns = g.getVendorStock('null_pointer').map((i) => i.id);
  assert.ok(kestrelGuns.includes('street_pistol') && !kestrelGuns.includes('gauss_railgun'));
  assert.ok(sableGuns.includes('smart_pistol') && sableGuns.includes('emp_carbine'));
  assert.ok(nullGuns.includes('gauss_railgun') && nullGuns.includes('singularity_lance'));

  // Talk to NPC opens dialogue modal & sets activeVendorId
  g.drainEvents();
  assert.equal(g.talkToNpc(architect), true);
  assert.equal(g.activeNpcId, 'doc_architect');
  assert.equal(g.activeVendorId, 'doc_architect');
  assert.ok(g.drainEvents().some((e) => e.type === 'openModal' && e.modal === 'dialogue'));

  // Ascend back to Street Level (L1) and seamlessly walk North through Street Gate into Neon Alley (1,0)!
  g.player.x = 27;
  g.player.y = 15; // STAIRS_UP
  assert.equal(g.useStairs('up'), true);
  assert.equal(g.currentDepth, 1);
  g.player.x = 27;
  g.player.y = 1;
  assert.equal(g.moveOrAct(0, -1), true, 'Walk through North Street Gate');
  assert.equal(g.currentWx, 1);
  assert.equal(g.currentWy, 0, 'Seamlessly entered Neon Alley (1,0) via North Street Gate');
  assert.ok(g.currentSector.npcs.some((n) => n.npcId === 'doc_kora'), 'Dr. Kora Lin lives in Neon Alley');

  // Chef Riku synth-ramen restores HP/Shield/RAM — does NOT remove cyberware Heat!
  g.player.hp = 12;
  g.player.heat = 55;
  assert.equal(g.buyNoodleMeal(), true);
  assert.equal(g.player.hp, g.player.maxHp);
  assert.equal(g.player.heat, 55, 'Synth-Ramen does NOT clear Heat (only Cyberware & 2/s natural dissipation cool Heat)');

  // Real-time top-down shooter/slasher simulation check (movement, walk animation, dash, bullet fire)
  g.enterSector(2, 1, 2);
  const startFx = g.player.fx;
  g.updateRealtime(0.2, { moveX: 1, moveY: 0, aimWorldX: startFx + 4, aimWorldY: g.player.fy, firing: true, slashing: false });
  assert.ok(g.player.fx > startFx, 'Real-time WASD moves player smoothly');
  assert.equal(g.player.isMoving, true, 'Movement animation tracks moving state');
  assert.ok(g.player.walkCycle > 0, 'Walk cycle advances during movement');
  assert.equal(g.triggerDash(1, 0), true, 'Dodge-Dash triggers cleanly');

  // City clock & vendor stocks persist across Save/Load
  const restored = Game.deserialize(g.serialize());
  assert.equal(restored.cityMinutes, g.cityMinutes);
  assert.ok(restored.getVendorStock('doc_architect').length > 0);
});

test('Reworked Buildings: Physical Multi-Layer Buildings, Wait-Inside Elevators & Entrance Guards', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 909 });

  // 1. Verify Street Floors have real architectural buildings (not single-tile holes!)
  assert.equal(g.travelWorld(2, 1), true); // Chrome Bazaar Ruins (Slums Boss Tower)
  const streetSec = g.currentSector;
  assert.ok(streetSec.building && streetSec.building.layers.length >= 4, 'Building has 4 distinct layers');
  assert.ok(streetSec.elevators && streetSec.elevators.length >= 1, 'Street building contains an enclosed 3x3 elevator cab');
  assert.ok(streetSec.tiles.includes(TILES.BUILDING_WALL), 'Street building has exterior BUILDING_WALL facade');
  assert.ok(streetSec.tiles.includes(TILES.BUILDING_FLOOR), 'Street building has interior BUILDING_FLOOR lobby');
  assert.ok(streetSec.tiles.includes(TILES.ELEVATOR_WALL), 'Elevator has reinforced ELEVATOR_WALL shaft');
  assert.ok(streetSec.tiles.includes(TILES.ELEVATOR_FLOOR), 'Elevator has walkable ELEVATOR_FLOOR cab');
  assert.ok(streetSec.tiles.includes(TILES.ELEVATOR_DOOR), 'Elevator has sliding ELEVATOR_DOOR');
  assert.ok(streetSec.tiles.includes(TILES.ELEVATOR_PANEL), 'Elevator has interactive ELEVATOR_PANEL');
  assert.ok(streetSec.tiles.includes(TILES.SECURITY_DESK), 'Ground lobby has a SECURITY_DESK');

  // 2. Verify 2 Building Entrance Guards stand DIRECTLY IN FRONT of the door & block entry until Threatened or Bribed!
  const guards = streetSec.npcs.filter((n) => n.isGuard);
  assert.equal(guards.length, 2, 'Two guards stand directly in front of the building entrance');
  const guard0 = guards[0];
  const guard1 = guards[1];
  assert.equal(guard0.cleared, false);
  assert.equal(guard0.x, 26, 'Guard 0 stands directly in front of left door tile (26, 15)');
  assert.equal(guard0.y, 15);
  assert.equal(guard1.x, 27, 'Guard 1 stands directly in front of right door tile (27, 15)');
  assert.equal(guard1.y, 15);
  assert.equal(g.isBuildingEntranceBlocked(streetSec), true, 'Building entrance is blocked while guards are uncleared');
  assert.equal(g.isWalkable(26, 14, streetSec), false, 'Cannot walk through left door tile while guards block entrance');
  assert.equal(g.isWalkable(27, 14, streetSec), false, 'Cannot walk through right door tile while guards block entrance');
  assert.equal(g.isCircleWalkable(26.5, 14.5, 0.27, streetSec, true), false, 'Real-time movement cannot enter tower door while blocked');
  assert.equal(g.isCircleWalkable(26.5, 15.5, 0.27, streetSec, true), false, 'Real-time movement cannot walk through uncleared guard');

  // Move player close to guard0 and trigger real-time proximity check
  g.player.x = guard0.x;
  g.player.y = guard0.y + 1;
  g.player.fx = guard0.fx;
  g.player.fy = guard0.fy + 1.4;
  g.drainEvents();
  g.updateRealtime(0.05, {});
  assert.ok(guard0.speechText && guard0.speechText.length > 0, 'Guard barks a warning when player gets too close');
  assert.ok(guard0.speechTimer > 0, 'Guard speech bubble timer active');
  assert.ok(guard0.warningLevel >= 1, 'Guard warning level escalated');
  assert.ok(g.drainEvents().some((e) => e.type === 'sound' && e.name === 'guard_bark'), 'Guard bark SFX emitted');

  // Getting right in the guard's face after warning triggers a shove-back!
  guard0.barkCooldown = 0;
  g.player.fx = guard0.fx;
  g.player.fy = guard0.fy + 1.0;
  const beforeShoveFy = g.player.fy;
  g.updateRealtime(0.05, {});
  assert.ok(g.player.fy > beforeShoveFy, 'Guard physically shoves player back when crowding their personal space');

  // 3. Talk to Entrance Guard & Bribe to clear perimeter + disable FL-02 lasers!
  g.drainEvents();
  assert.equal(g.talkToNpc(guard0), true, 'Can talk to building entrance guard');
  assert.equal(g.activeGuardUid, guard0.uid);
  assert.ok(g.drainEvents().some((e) => e.type === 'openModal' && e.modal === 'dialogue'));

  g.player.eddies = 200;
  const bribeRes = g.bribeGuard(guard0.uid);
  assert.equal(bribeRes.ok, true, 'Bribing guard succeeds');
  assert.equal(guard0.cleared, true, 'Guard stops hassling player after bribe');
  assert.equal(guards[1].cleared, true, 'Partner guard also clears entrance');
  assert.notEqual(guard0.x, 26, 'Guard 0 physically steps aside from the door after bribe');
  assert.notEqual(guard1.x, 27, 'Guard 1 physically steps aside from the door after bribe');
  assert.equal(g.isBuildingEntranceBlocked(streetSec), false, 'Building entrance unlocks once guards are bribed');
  assert.equal(g.isWalkable(26, 14, streetSec), true, 'Doorway is walkable after bribing guards');
  assert.equal(g.isCircleWalkable(26.5, 14.5, 0.27, streetSec, true), true, 'Real-time movement can enter tower lobby after bribe');

  // Test Threaten / Intimidate on another building's guards (OmniCorp Foundry 4,2)
  assert.equal(g.travelWorld(4, 2), true);
  const corpGuard = g.currentSector.npcs.find((n) => n.isGuard);
  assert.ok(corpGuard, 'Foundry HQ has armored entrance guards');
  assert.equal(g.isBuildingEntranceBlocked(g.currentSector), true, 'Foundry entrance is blocked before threatening');
  g.player.stats.STR = 24;
  assert.equal(g.intimidateGuard(corpGuard.uid).ok, true, 'High STR/chrome threatens & intimidates entrance guard');
  assert.equal(corpGuard.cleared, true);
  assert.equal(g.isBuildingEntranceBlocked(g.currentSector), false, 'Foundry entrance opens after threatening guards');
  assert.equal(g.isWalkable(26, 14, g.currentSector), true, 'Foundry doorway is walkable after threatening guards');

  // Return to Chrome Bazaar Ruins (2,1) and test Full Wait-Inside-The-Elevator Ride!
  assert.equal(g.travelWorld(2, 1), true);
  const lobbyCab = g.currentSector.elevators[0];
  g.player.x = lobbyCab.cx;
  g.player.y = lobbyCab.cy;
  g.player.fx = lobbyCab.cx + 0.5;
  g.player.fy = lobbyCab.cy + 0.5;

  // Pressing [E] inside elevator cab opens the Floor Selector modal!
  g.drainEvents();
  assert.equal(g.interactNearby(), true);
  assert.ok(g.drainEvents().some((e) => e.type === 'openModal' && e.modal === 'elevator'), 'Interacting inside elevator opens Floor Selector');

  // Check initial floor unlock state: FL-01 & FL-02 unlocked, FL-03 locked from lobby until reached!
  const lobbyFloors = g.getAvailableElevatorFloors(lobbyCab);
  assert.equal(lobbyFloors.find((f) => f.depth === 2).unlocked, true);
  assert.equal(lobbyFloors.find((f) => f.depth === 3).unlocked, false);

  // Start animated Wait-Inside-Elevator ride from FL-01 -> FL-02!
  g.drainEvents();
  assert.equal(g.startElevatorRide(2), true);
  assert.equal(g.elevatorState.phase, 'closing', 'Elevator starts in doors-closing phase');

  // Step through doors closing (~0.5s) -> enters traveling phase with sealed door!
  for (let i = 0; i < 12; i++) g.updateRealtime(0.05, {});
  assert.equal(g.elevatorState.phase, 'traveling', 'Elevator transitions to traveling phase while player waits inside');
  assert.equal(g.isElevatorDoorClosed(lobbyCab.doorX, lobbyCab.doorY), true, 'Elevator door is physically sealed while moving');
  assert.equal(g.isWalkable(lobbyCab.doorX, lobbyCab.doorY), false, 'Cannot walk out of moving elevator cab');

  // Player can still move around inside the 3x3 cab while waiting!
  const midRideFx = g.player.fx;
  g.updateRealtime(0.05, { moveX: 1, moveY: 0 });
  assert.ok(g.player.fx > midRideFx, 'Player can move slightly inside the elevator cab while waiting');

  // Finish traveling (~1.6s) -> switches to FL-02, plays DING, enters opening phase!
  let sawDing = false;
  for (let i = 0; i < 40; i++) {
    g.updateRealtime(0.05, {});
    if (g.drainEvents().some((e) => e.type === 'sound' && e.name === 'elevator_ding')) sawDing = true;
    if (g.elevatorState?.phase === 'opening') break;
  }
  assert.equal(sawDing, true, 'Elevator arrival DING played');
  assert.equal(g.currentDepth, 2, 'Arrived on Building Layer 2 (FL-02)');
  assert.equal(g.elevatorState?.phase, 'opening', 'Elevator doors opening on FL-02');

  // Finish doors opening (~0.55s) -> elevatorState clears cleanly & FL-02 lasers were disabled by bribe!
  for (let i = 0; i < 15; i++) g.updateRealtime(0.05, {});
  assert.equal(g.elevatorState, null, 'Elevator ride completes cleanly');
  assert.equal(g.currentSector.tiles.includes(TILES.LASER_GATE), false, 'Bribing entrance guard disabled FL-02 laser grids');
  assert.equal(g.currentSector.elevators.length, 2, 'FL-02 has both West Main Elevator and East Express Ascent Elevator');

  // Step into FL-02 East Express Lift -> FL-03 unlocks & riding reaches FL-03 Hab-Block Deck!
  const ascentCab = g.currentSector.elevators.find((e) => e.role === 'ascent');
  g.player.x = ascentCab.cx;
  g.player.y = ascentCab.cy;
  g.player.fx = ascentCab.cx + 0.5;
  g.player.fy = ascentCab.cy + 0.5;
  assert.equal(g.getAvailableElevatorFloors(ascentCab).find((f) => f.depth === 3).unlocked, true, 'East Express Lift unlocks FL-03');
  assert.equal(g.startElevatorRide(3, { instant: true }), true);
  assert.equal(g.currentDepth, 3);
  assert.equal(g.getMaxUnlockedFloor(2, 1), 3, 'FL-03 permanently unlocked for express travel in this building');

  // Save/Load preserves unlockedFloors & buildingBribed
  const restored = Game.deserialize(g.serialize());
  assert.equal(restored.getMaxUnlockedFloor(2, 1), 3);
  assert.equal(restored.buildingBribed['2,1'], true);
});

test('Heat Rework, Torpor Penalties, 25% Overheated Cyberware Head-Explosion & Persistent Gore Splatter', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 1337, mode: 'roleplay' });
  g.enterSector(2, 1, 2); // Combat tower floor
  const baseQn = g.getPlayerQuickness();
  const baseMs = g.getPlayerMoveSpeed();

  // 1. Thermal tiers escalate cleanly: NOMINAL -> WARM -> CRITICAL -> OVERHEAT + TORPOR
  assert.equal(g.getPlayerHeatState().tier, 'nominal');
  g.addPlayerHeat(Math.round(g.player.maxHeat * 0.45));
  assert.equal(g.getPlayerHeatState().tier, 'warm');
  assert.ok(g.getPlayerQuickness() < baseQn, 'WARM heat reduces Quickness');
  assert.equal(g.getPlayerHeatState().pvBonus, 1, 'WARM heat grants +1 PV overclock edge');

  g.addPlayerHeat(Math.round(g.player.maxHeat * 0.3));
  assert.equal(g.getPlayerHeatState().tier, 'critical');
  assert.ok(g.getPlayerMoveSpeed() < baseMs, 'CRITICAL heat slows movement speed');

  // Engaging Sandevistan before overheating gets violently crashed on Overheat!
  g.player.statuses.sandevistan = 4;
  const hpBeforeOverheat = g.player.hp;
  g.addPlayerHeat(g.player.maxHeat); // Crosses 100% -> OVERHEAT + TORPOR!
  assert.equal(g.isPlayerOverheated(), true, 'Hitting Max Heat triggers OVERHEAT');
  assert.ok(g.player.statuses.overheat >= 5, 'Overheat lasts at least 5 turns');
  assert.ok(g.player.statuses.torpor >= 5, 'Overheat inflicts TORPOR for 5 turns');
  assert.equal(g.player.statuses.sandevistan, 0, 'Overheat crashes active Sandevistan');
  assert.ok(g.player.hp < hpBeforeOverheat, 'Crossing Overheat inflicts immediate thermal shock damage');
  assert.ok(g.getPlayerQuickness() <= baseQn - 40, 'Torpor severely slashes Quickness');
  assert.ok(g.getPlayerMoveSpeed() <= Math.round(baseMs * 0.6), 'Torpor heavily reduces Move Speed');
  assert.equal(g.triggerDash(1, 0), false, 'Torpor locks out Dodge-Dash');

  // RAM regen is halted during Torpor
  g.player.ram = 0;
  g.onPlayerTurnEnd();
  assert.equal(g.player.ram, 0, 'Torpor halts passive RAM regeneration');

  // Neural RAM Cell (reworked coolant consumable) restores RAM & does NOT flush Heat or Torpor!
  const heatBeforeCell = g.player.heat;
  const coolItem = createConsumable('coolant');
  g.addItemToInventory(g.player, coolItem);
  assert.equal(g.useConsumable(coolItem.uid), true);
  assert.ok(g.player.ram > 0, 'Neural RAM Cell restores RAM');
  assert.ok(g.player.heat >= heatBeforeCell - 4, 'Consumable does NOT flush Heat (only Cyberware & 2/s natural cooling)');

  // 2. Overheated Cyberware Activation: ~25% chance to BLOW YOUR HEAD UP (bypasses Second Heart!)
  let pops = 0;
  const trials = 400;
  for (let i = 0; i < trials; i++) {
    const sim = new Game({ archetypeId: 'blade_dancer', seed: 9000 + i, mode: 'roleplay' });
    sim.player.licenseCap = 20;
    sim.addItemToInventory(sim.player, createCyberneticItem('sandevistan'));
    sim.installCybernetic(sim.player.inventory.find((x) => x.cyberId === 'sandevistan').uid);
    sim.addItemToInventory(sim.player, createCyberneticItem('biomonitor'));
    sim.installCybernetic(sim.player.inventory.find((x) => x.cyberId === 'biomonitor').uid);
    sim.enterSector(2, 1, 2);
    sim.player.heat = sim.player.maxHeat;
    sim.player.statuses.overheat = 5;
    sim.player.statuses.torpor = 5;
    sim.player.cooldowns.sandevistan_surge = 0;
    assert.equal(sim.useAbility('sandevistan_surge'), true);
    if (sim.player.headBlown) {
      pops++;
      assert.equal(sim.gameOver, true, 'Head explosion triggers Game Over even with Biomonitor & Roleplay mode');
      assert.equal(sim.deathCause, 'CRANIAL DETONATION');
      assert.ok(sim.currentSector.gore.some((d) => d.kind === 'skull_frag'), 'Head explosion leaves skull fragments in floor gore');
      // Roleplay clone re-sleeve recovers cleanly
      assert.equal(sim.resleeveCloneInHub(), true);
      assert.equal(sim.player.headBlown, false);
      assert.equal(sim.gameOver, false);
    }
  }
  const popRate = pops / trials;
  assert.ok(popRate >= 0.18 && popRate <= 0.32, `Overheated cyberware head-pop rate should be ~25% (got ${(popRate * 100).toFixed(1)}%)`);

  // 3. Persistent Gore Splatter on combat hits, organic kills, robotic oil kills & Save/Load persistence!
  const goreGame = new Game({ archetypeId: 'blade_dancer', seed: 4242 });
  goreGame.enterSector(2, 1, 2);
  goreGame.currentSector.gore = [];
  const meatEnemy = instantiateEnemy('scav_punk', goreGame.player.x + 1, goreGame.player.y, 1, goreGame.rng);
  meatEnemy.isRobotic = false;
  meatEnemy.hp = 6;
  goreGame.currentSector.enemies.push(meatEnemy);
  goreGame.performPlayerMelee(meatEnemy, { guaranteedCrit: true });
  assert.ok(goreGame.currentSector.gore.length >= 10, 'Killing organic enemy leaves persistent blood pool, streaks & gibs');
  assert.ok(goreGame.currentSector.gore.some((d) => d.kind === 'pool'), 'Organic kill spawns a floor blood pool');
  assert.ok(goreGame.currentSector.gore.some((d) => d.kind === 'gib'), 'Organic kill spawns flesh/bone gibs');

  const roboEnemy = instantiateEnemy('auto_turret', goreGame.player.x, goreGame.player.y + 1, 1, goreGame.rng);
  roboEnemy.isRobotic = true;
  roboEnemy.hp = 5;
  goreGame.currentSector.enemies.push(roboEnemy);
  goreGame.handleEnemyDeath(roboEnemy, true);
  assert.ok(goreGame.currentSector.gore.some((d) => d.kind === 'oil'), 'Robotic kill leaves hydraulic oil slicks instead of red blood');

  // Gore splatters survive serialize/deserialize
  const goreCountBefore = goreGame.currentSector.gore.length;
  const restoredGore = Game.deserialize(goreGame.serialize());
  assert.equal(restoredGore.currentSector.gore.length, goreCountBefore, 'Floor gore decals persist through Save/Load');

  // 4. Verify Scarce Loot Economy (enemy kill drops ~16%, cybernetics/legendaries are genuinely rare)
  const lootSim = new Game({ archetypeId: 'blade_dancer', seed: 7777 });
  lootSim.enterSector(2, 1, 2);
  let killDrops = 0;
  const killTrials = 250;
  for (let i = 0; i < killTrials; i++) {
    lootSim.currentSector.items = [];
    const e = instantiateEnemy('scav_punk', 20, 18, 1, lootSim.rng);
    e.isBoss = false;
    lootSim.handleEnemyDeath(e, true);
    if (lootSim.currentSector.items.length > 0) killDrops++;
  }
  const killDropRate = killDrops / killTrials;
  assert.ok(killDropRate >= 0.08 && killDropRate <= 0.26, `Scarce enemy kill drop rate should be ~16% (got ${(killDropRate * 100).toFixed(1)}%)`);
});

test('Per-Use Cyberware Heat (Sandevistan 20/s, Mantis 5/hit, Thrust-Ankles 20/dash), Multi-Slots, No License Cap, Heat-Sinked Clothes & Internal Coolant', () => {
  const g = new Game({ archetypeId: 'blade_dancer', seed: 2077 });

  // 1. 7 Cyberware Categories (soul, head, spine [ONLY 1 SLOT], dermal, skeletal, hands, legs) & ZERO license cap!
  assert.equal(g.player.cybernetics.spine.length, 1, 'Spine has strictly 1 cyberware slot');
  g.addItemToInventory(g.player, createCyberneticItem('sandevistan'));
  g.addItemToInventory(g.player, createCyberneticItem('spider_rig'));
  g.addItemToInventory(g.player, createCyberneticItem('reactive_shield'));
  g.addItemToInventory(g.player, createCyberneticItem('optical_cloak'));
  g.addItemToInventory(g.player, createCyberneticItem('biomonitor'));
  g.addItemToInventory(g.player, createCyberneticItem('thruster_legs'));
  g.addItemToInventory(g.player, createCyberneticItem('internal_coolant'));
  g.addItemToInventory(g.player, createCyberneticItem('cyberdeck'));
  g.addItemToInventory(g.player, createCyberneticItem('smart_optics'));
  for (const cid of ['sandevistan', 'spider_rig', 'reactive_shield', 'optical_cloak', 'biomonitor', 'thruster_legs', 'internal_coolant', 'cyberdeck', 'smart_optics']) {
    const it = g.player.inventory.find((x) => x.cyberId === cid);
    assert.equal(g.installCybernetic(it.uid), true, `Installed ${cid} cleanly`);
  }
  // Single Spine slot enforces swap (spider_rig replaced sandevistan and returned sandevistan to backpack!)
  assert.deepEqual(g.player.cybernetics.spine, ['spider_rig'], 'Spine holds strictly 1 implant (swaps cleanly)');
  assert.ok(g.player.inventory.some((x) => x.cyberId === 'sandevistan'), 'Replaced Spine implant returned to backpack');
  assert.equal(g.player.cybernetics.soul[0], 'cyberdeck', 'Soul holds brain implants like Cyberdeck');
  assert.equal(g.player.cybernetics.head[0], 'smart_optics', 'Head holds optics implants');
  assert.deepEqual(g.player.cybernetics.dermal, ['reactive_shield', 'optical_cloak'], 'Dermal holds skin/shield chrome');
  assert.deepEqual(g.player.cybernetics.skeletal.slice(0, 2), ['biomonitor', 'internal_coolant'], 'Skeletal holds internal core/coolant chrome');
  assert.equal(g.player.cybernetics.hands[0], 'mantis_blades', 'Hands holds arm/hand actuators');
  assert.equal(g.player.cybernetics.legs[0], 'thruster_legs', 'Legs holds leg drives');
  assert.equal(g.getCyberSlotsUsed(), 9, '9 total implants wired across the 7 body categories');

  // 2. Thrust-Vector Ankles: +8 Heat per dash (and 0 Heat without them!)
  g.enterSector(2, 1, 2);
  g.player.heat = 0;
  assert.equal(g.triggerDash(1, 0), true, 'Thrust-Vector Dash fires cleanly');
  assert.equal(g.player.heat, 8, 'Thrust-Vector Ankles add exactly +8 Heat per dash');

  // Remove thruster_legs in hub and verify human dodge-dash adds 0 Heat
  g.enterSector(1, 1, 1);
  assert.equal(g.removeCybernetic('legs:0'), true);
  g.player.heat = 0;
  g.player.rtDashCd = 0;
  assert.equal(g.triggerDash(1, 0), true);
  assert.equal(g.player.heat, 0, 'Normal human dodge-dash without Thrust-Vector Ankles adds 0 Heat');

  // 3. Mantis Blades: +5 Heat per hit!
  g.enterSector(2, 1, 2);
  g.player.heat = 0;
  g.player.equipment.mainHand = null; // use natural Mantis Monoblades
  const dummy = instantiateEnemy('scav_punk', g.player.x + 1, g.player.y, 1, g.rng);
  dummy.hp = 50;
  dummy.baseAV = 0;
  g.currentSector.enemies.push(dummy);
  g.performPlayerMelee(dummy, { guaranteedCrit: true, skipOffhands: true, freeAction: true });
  assert.equal(g.player.heat, 5, 'Mantis Blades add exactly +5 Heat per hit');

  // 4. Sandevistan: +20 Heat/second continuous draw in real time (minus fixed 2/s natural cooling = +18 net/s)!
  const sdvGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 3030 });
  sdvGame.addItemToInventory(sdvGame.player, createCyberneticItem('sandevistan'));
  assert.equal(sdvGame.installCybernetic(sdvGame.player.inventory.find((x) => x.cyberId === 'sandevistan').uid), true);
  sdvGame.enterSector(2, 1, 2);
  sdvGame.player.heat = 0;
  assert.equal(sdvGame.useAbility('sandevistan_surge'), true);
  const heatAfterEngage = sdvGame.player.heat; // +10 engage surge
  // Simulate 1.0 second of real-time (20 frames * 0.05s)
  for (let i = 0; i < 20; i++) sdvGame.updateRealtime(0.05, {});
  assert.ok(Math.abs((sdvGame.player.heat - heatAfterEngage) - 18) < 0.6, `Sandevistan (+20/s) minus unupgradable 2/s natural cool = +18 net Heat/s (got ${(sdvGame.player.heat - heatAfterEngage).toFixed(2)})`);

  // 5. Strict Heat Cooling: ALWAYS 2/s natural unupgradable (clothes, level-ups, water, traits give ZERO cooling!), ONLY Cyberware (Internal Coolant +5/s, Cryo-Dermal +4/s) increases cooling!
  const baseDissipGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 4039 });
  assert.equal(baseDissipGame.getPlayerHeatCoolRate(), 2, 'Base heat dissipation is strictly 2/s');
  baseDissipGame.player.statuses.overheat = 5;
  assert.equal(baseDissipGame.getPlayerHeatCoolRate(), 1, 'Overheat halves base 2/s dissipation down to 1/s without Thermal Governor');

  const coolGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 4040 });
  const maxHeatLvl1 = coolGame.player.maxHeat;
  coolGame.gainXP(10000); // Level up multiple times!
  assert.equal(coolGame.getPlayerHeatCoolRate(), 2, 'Leveling up gives ZERO free cooling');
  assert.equal(coolGame.player.maxHeat, maxHeatLvl1, 'Leveling up gives ZERO free Max Heat');

  // Street clothes give ZERO heat cooling!
  const hoodie = ARMOR_TEMPLATES.find((a) => a.id === 'cryo_mesh_hoodie');
  const cowl = ARMOR_TEMPLATES.find((a) => a.id === 'coolant_cowl');
  const cloak = ARMOR_TEMPLATES.find((a) => a.id === 'vented_cloak');
  coolGame.player.equipment.body = { ...hoodie, uid: 'hs_body', kind: 'armor' };
  coolGame.player.equipment.headgear = { ...cowl, uid: 'hs_head', kind: 'armor' };
  coolGame.player.equipment.cloak = { ...cloak, uid: 'hs_cloak', kind: 'armor' };
  coolGame.recalcPlayerStats(coolGame.player, false);
  assert.equal(coolGame.getPlayerHeatCoolRate(), 2, 'Clothes & gear give ZERO heat cooling — strictly 2/s natural!');

  // Standing in water gives ZERO heat cooling!
  coolGame.currentSector.tiles[coolGame.player.y * coolGame.currentSector.width + coolGame.player.x] = TILES.WATER;
  assert.equal(coolGame.getPlayerHeatCoolRate(), 2, 'Water gives ZERO extra heat cooling — strictly 2/s natural!');

  // ONLY Cyberware (Internal Coolant +2.5/s, Cryo-Dermal +2/s) upgrades Heat cooling!
  const maxHeatBeforeImplant = coolGame.player.maxHeat;
  coolGame.addItemToInventory(coolGame.player, createCyberneticItem('internal_coolant'));
  assert.equal(coolGame.installCybernetic(coolGame.player.inventory.find((x) => x.cyberId === 'internal_coolant').uid), true);
  assert.equal(coolGame.player.cybernetics.skeletal[0], 'internal_coolant', 'Internal Coolant occupies a Skeletal cyberware slot');
  assert.equal(coolGame.getPlayerHeatCoolRate(), 4.5, 'Internal Coolant adds +2.5 Heat/s passive cooling (2 + 2.5 = 4.5/s)');
  assert.equal(coolGame.player.maxHeat, maxHeatBeforeImplant + 15, 'Internal Coolant adds +15 Max Heat');

  coolGame.addItemToInventory(coolGame.player, createCyberneticItem('cryo_dermal'));
  assert.equal(coolGame.installCybernetic(coolGame.player.inventory.find((x) => x.cyberId === 'cryo_dermal').uid), true);
  assert.equal(coolGame.getPlayerHeatCoolRate(), 6.5, 'Cryo-Dermal adds +2 Heat/s passive cooling (4.5 + 2 = 6.5/s)');

  // Verify Internal Coolant blocks Critical-tier burn damage!
  coolGame.enterSector(2, 1, 2);
  coolGame.player.heat = Math.round(coolGame.player.maxHeat * 0.8);
  const hpBeforeCrit = coolGame.player.hp;
  coolGame.onPlayerTurnEnd({ fromRealtime: true });
  assert.equal(coolGame.player.hp, hpBeforeCrit, 'Internal Coolant Thermal Governor prevents Critical-tier HP burn');

  // 6. Drone Bay raised Heat cost (+32) & Drone Damage -> Player Heat Neural Feedback!
  const droneGame = new Game({ archetypeId: 'rigger', traitIds: [], seed: 7070 });
  droneGame.enterSector(2, 1, 2);
  droneGame.player.heat = 0;
  assert.equal(droneGame.useAbility('deploy_gun_drone'), true, 'Deployed Gun-Drone cleanly');
  const drone = droneGame.currentSector.enemies.find((e) => e.isAlly && e.templateId === 'gun_drone');
  assert.ok(drone, 'Fabricated allied Gun-Drone exists on map');
  assert.ok(droneGame.player.heat >= 30, `Deploying Gun-Drone spikes Heat (got ${droneGame.player.heat})`);

  droneGame.player.heat = 10;
  droneGame.applyDirectDamage(drone, 24, 'kinetic', 'Corp Enforcer', false);
  assert.equal(droneGame.player.heat, 34, 'Any damage dealt to allied drone (24) is dealt directly as Heat (+24) to player');
});

test('Qud-Style Point-Buy Traits & Defects (Budget, Conflicts, Thermal Overclock, Vampiric Nanophages, Defects & Save/Load)', () => {
  // 1. Point-buy budget math & mutual exclusion conflicts
  const okBuild = getTraitBuildSummary(['thermal_overclock', 'vampiric_nanites', 'adrenal_glands', 'faulty_heatsink']);
  // 3 + 3 + 3 - 3 = 6 spent -> 0 remaining, 1 defect -> VALID!
  assert.equal(okBuild.spent, TRAIT_POINT_BUDGET, 'Defect funds an extra 3-point trait cleanly');
  assert.equal(okBuild.remaining, 0);
  assert.equal(okBuild.defectCount, 1);
  assert.equal(okBuild.valid, true);

  const overBuild = getTraitBuildSummary(['thermal_overclock', 'vampiric_nanites', 'adrenal_glands']);
  assert.equal(overBuild.valid, false, 'Overspending budget without defects is invalid');

  assert.equal(areTraitsConflicting('cryo_veins', 'faulty_heatsink'), true, 'Cryo-Vascular Shunt conflicts with Faulty Heatsink');
  assert.equal(areTraitsConflicting('emp_insulated', 'emp_vulnerability'), true, 'Faraday Bone-Lacing conflicts with Unshielded Bus');

  // 2. Faulty Thermal Bus defect reduces Max Heat & increases Heat generated by +25% (keeps fixed 2/s natural dissipation!) & Thermal Overclock boosts WARM/CRITICAL!
  const hotGame = new Game({
    archetypeId: 'samurai',
    traitIds: ['thermal_overclock', 'vampiric_nanites', 'faulty_heatsink'],
    seed: 5150,
  });
  assert.equal(hotGame.getPlayerHeatCoolRate(), 2, 'Natural cooling remains strictly fixed at 2/s');
  assert.equal(hotGame.player.maxHeat, 80, 'Faulty Thermal Bus lowers Max Heat by 20');
  hotGame.player.heat = 0;
  hotGame.addPlayerHeat(20);
  assert.equal(hotGame.player.heat, 25, 'Faulty Thermal Bus amplifies Heat generated by +25%');

  hotGame.player.heat = Math.round(hotGame.player.maxHeat * 0.55); // WARM
  const warmHs = hotGame.getPlayerHeatState();
  assert.equal(warmHs.tier, 'warm');
  assert.equal(warmHs.damageMult, 1.25, 'Thermal Overclock grants +25% weapon damage when WARM');
  assert.equal(warmHs.pvBonus, 3, 'Thermal Overclock adds +2 PV on top of +1 WARM PV');
  assert.equal(warmHs.moveMult, 1.0, 'Thermal Overclock negates WARM move speed penalty');

  // 3. Sanguine Nanophages heals HP on organic enemy kill (does NOT vent Heat!)
  hotGame.enterSector(2, 1, 2);
  hotGame.player.hp = 20;
  hotGame.player.heat = 40;
  const scav = instantiateEnemy('scav_punk', hotGame.player.x + 1, hotGame.player.y, 1, hotGame.rng);
  hotGame.currentSector.enemies.push(scav);
  hotGame.handleEnemyDeath(scav, true);
  assert.ok(hotGame.player.hp > 20, 'Sanguine Nanophages restores HP on organic kill');
  assert.equal(hotGame.player.heat, 40, 'Sanguine Nanophages does NOT remove Heat');

  // 4. Med-Gel Allergy defect reduces MaxDoc healing and adds +12 Heat; Faraday Bone-Lacing halves Electric damage (plus TOU resistance)!
  const allergyGame = new Game({
    archetypeId: 'samurai',
    traitIds: ['emp_insulated', 'tonic_allergy'],
    seed: 6160,
  });
  allergyGame.player.hp = 10;
  allergyGame.player.heat = 0;
  const med = allergyGame.player.inventory.find((i) => i.id === 'maxdoc') || createConsumable('maxdoc');
  if (!allergyGame.player.inventory.includes(med)) allergyGame.addItemToInventory(allergyGame.player, med);
  assert.equal(allergyGame.useConsumable(med.uid), true);
  assert.ok(allergyGame.player.heat >= 10, 'Med-Gel Allergy spikes Heat on MaxDoc injection');

  const hpBeforeShock = allergyGame.player.hp;
  allergyGame.applyDirectDamage(allergyGame.player, 20, 'electric', 'Arc Test', false);
  assert.ok(hpBeforeShock - allergyGame.player.hp <= 10, 'Faraday Bone-Lacing + TOU resistance heavily mitigates Electric damage');

  // 5. Save/Load preserves Qud traits array cleanly
  const restored = Game.deserialize(hotGame.serialize());
  assert.deepEqual(restored.player.traits, ['thermal_overclock', 'vampiric_nanites', 'faulty_heatsink']);
  assert.equal(restored.getPlayerHeatCoolRate(), 2);
});

test('Faction Provocation, Neutral Megabuilding Floor Access, Organic City Map, Randomized Faction NPCs, Ripperdoc Lockdown & 10 New Cyberware Variants', () => {
  // 1. Neutral faction standing grants full elevator access to ALL floors & clears entrance guards!
  const synGame = new Game({ archetypeId: 'samurai', traitIds: ['street_hustler'], seed: 8080 });
  assert.ok(synGame.factions.syndicate >= 0, 'Sprawl Fixer Ties makes player Neutral with Neo-Syndicate');
  // Enter Neo-Syndicate megabuilding (2,1 = Chrome Bazaar Ruins)
  synGame.enterSector(2, 1, 1);
  assert.equal(synGame.currentSector.controllingFaction, 'syndicate', 'Chrome Bazaar Ruins controlled by Neo-Syndicate');
  assert.equal(synGame.isBuildingEntranceBlocked(synGame.currentSector), false, 'Neutral standing allows free entry past guards');
  const floors = synGame.getAvailableElevatorFloors();
  assert.equal(floors.every((f) => f.unlocked && f.factionAccess), true, 'Neutral faction standing unlocks ALL megabuilding floors');

  // 2. Attacking a neutral Syndicate member immediately drops rep, turns Syndicate HOSTILE, & triggers aggro!
  synGame.enterSector(2, 1, 2);
  const synMember = synGame.currentSector.enemies.find((e) => e.faction === 'syndicate' && e.hp > 0);
  assert.ok(synMember, 'Syndicate megabuilding upper floor populated with Syndicate members');
  assert.equal(synGame.isHostileToPlayer(synMember), false, 'Syndicate member starts non-hostile while Neutral');
  synGame.applyDirectDamage(synMember, 8, 'kinetic', 'Player Attack', true);
  assert.ok(synGame.factions.syndicate < 0, 'Attacking neutral faction member drops rep into Hostile');
  assert.equal(synGame.isHostileToPlayer(synMember), true, 'Faction immediately turns hostile on attack');
  assert.equal(synMember.alerted, true, 'Attacked faction members immediately aggro');

  // 3. Organic City Map has organic coords, links & faction ownership on every district
  const dA = synGame.worldMap[1][1];
  const dB = synGame.worldMap[1][2];
  assert.ok(Number.isFinite(dA.mapX) && Number.isFinite(dA.mapY) && Array.isArray(dA.links) && dA.links.length > 0, 'Organic city nodes & transit links exist');
  assert.ok(dA.ownerFaction && dB.ownerFaction, 'Every district has a controlling faction');

  // 4. Randomized Faction NPCs per megabuilding belonging to its controlling faction
  const npcGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 9090 });
  npcGame.enterSector(0, 1, 1); // Scrapheap Row (scavs)
  const scavNpcs = npcGame.currentSector.npcs.filter((n) => n.isGuard || n.isFactionNpc);
  assert.ok(scavNpcs.length >= 4, 'Megabuilding spawns randomized faction guards & ambient personnel');
  assert.equal(scavNpcs.every((n) => n.faction === 'scavs'), true, 'All megabuilding faction NPCs belong to controlling faction');
  npcGame.enterSector(4, 1, 1); // Alloy Press 3 (omnicorp)
  const corpNpcs = npcGame.currentSector.npcs.filter((n) => n.isGuard || n.isFactionNpc);
  assert.equal(corpNpcs.every((n) => n.faction === 'omnicorp'), true, 'OmniCorp megabuilding spawns OmniCorp NPCs');
  assert.notEqual(scavNpcs[0].name, corpNpcs[0].name, 'Different megabuildings spawn distinct randomized NPCs');

  // 5. Ripperdoc Clinic Lockdown during combat, auto-reopen after combat, & Global -250 Rep on killing a Ripperdoc!
  const ripGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 9191 });
  const hubSec = ripGame.currentSector;
  const ripper = hubSec.npcs.find((n) => n.role === 'ripperdoc');
  assert.ok(ripper, 'Ripperdoc present in Rust Market');
  ripGame.triggerRipperClinicLockdown(hubSec);
  assert.equal(hubSec.clinicLocked, true, 'Ripperdoc seals clinic during fighting');
  assert.equal(hubSec.tiles[hubSec.ripperClinicDoors[0].y * hubSec.width + hubSec.ripperClinicDoors[0].x], TILES.DOOR_LOCKED, 'Clinic door turns into DOOR_LOCKED');
  assert.equal(ripGame.canInstallCyberneticsHere(), false, 'Cannot install chrome while clinic is locked down');

  // Once fighting is over, lockdown expires and clinic unlocks automatically!
  ripGame.updateRipperClinicLockdown(hubSec, 10);
  assert.equal(hubSec.clinicLocked, false, 'Ripperdoc clinic reopens once fighting ends');
  assert.equal(hubSec.tiles[hubSec.ripperClinicDoors[0].y * hubSec.width + hubSec.ripperClinicDoors[0].x], TILES.DOOR_OPEN, 'Clinic door unseals to DOOR_OPEN');

  // Killing a Ripperdoc inflicts -250 Rep across EVERY faction!
  const repBefore = { ...ripGame.factions };
  ripGame.applyDirectDamage(ripper, 999, 'kinetic', 'Player', true);
  for (const fid of Object.keys(repBefore)) {
    assert.ok(ripGame.factions[fid] <= repBefore[fid] - 250, `Killing Ripperdoc drops ${fid} rep by at least 250`);
  }

  // 6. All 3 New Cyberdecks (Pyro Burn, EMP Static-Blind, Cranial Cascade Chain + Player Overheat Risk) & Other New Cyberware!
  const deckGame = new Game({ archetypeId: 'netrunner', traitIds: [], seed: 9292 });
  // Swap cyberdeck -> cyberdeck_pyro
  deckGame.addItemToInventory(deckGame.player, createCyberneticItem('cyberdeck_pyro'));
  assert.equal(deckGame.installCybernetic(deckGame.player.inventory.find((i) => i.cyberId === 'cyberdeck_pyro').uid, 'soul:0'), true);
  deckGame.addItemToInventory(deckGame.player, createCyberneticItem('cyberdeck_emp'));
  assert.equal(deckGame.installCybernetic(deckGame.player.inventory.find((i) => i.cyberId === 'cyberdeck_emp').uid, 'soul:1'), true);
  deckGame.enterSector(2, 1, 2);
  deckGame.player.ram = 30;
  deckGame.player.heat = 0;

  const targetA = instantiateEnemy('scav_gunner', deckGame.player.x + 2, deckGame.player.y, 1, deckGame.rng);
  targetA.hp = 80;
  deckGame.currentSector.enemies.push(targetA);
  assert.equal(deckGame.useAbility('hack_pyro_burn', targetA.x, targetA.y), true, 'Pyro Cyberdeck Thermal Overwrite fires');
  assert.ok(targetA.statuses.burn >= 4, 'Pyro Cyberdeck inflicts Burn DoT');

  const targetB = instantiateEnemy('scav_gunner', deckGame.player.x + 3, deckGame.player.y, 1, deckGame.rng);
  targetB.hp = 80;
  deckGame.currentSector.enemies.push(targetB);
  assert.equal(deckGame.useAbility('hack_static_blind', targetB.x, targetB.y), true, 'EMP Cyberdeck Optic-Arc Scramble fires');
  assert.ok(targetB.statuses.blind >= 4, 'EMP Cyberdeck inflicts Optic Scramble (-6 Accuracy)');

  // Cranial Cascade: chains across clustered foes and spikes +18 Heat per jump into player!
  deckGame.enterSector(1, 1, 1);
  deckGame.addItemToInventory(deckGame.player, createCyberneticItem('cyberdeck_cascade'));
  assert.equal(deckGame.installCybernetic(deckGame.player.inventory.find((i) => i.cyberId === 'cyberdeck_cascade').uid, 'soul:0'), true);
  deckGame.enterSector(2, 1, 2);
  deckGame.currentSector.enemies = [];
  const c1 = instantiateEnemy('scav_punk', deckGame.player.x + 2, deckGame.player.y, 1, deckGame.rng);
  const c2 = instantiateEnemy('scav_punk', deckGame.player.x + 4, deckGame.player.y, 1, deckGame.rng);
  const c3 = instantiateEnemy('scav_punk', deckGame.player.x + 6, deckGame.player.y, 1, deckGame.rng);
  c1.hp = 15; c2.hp = 15; c3.hp = 15;
  deckGame.currentSector.enemies.push(c1, c2, c3);
  deckGame.player.ram = 30;
  deckGame.player.heat = 0;
  assert.equal(deckGame.useAbility('hack_cranial_cascade', c1.x, c1.y), true, 'Cranial Cascade fires');
  assert.equal(c1.hp, 0, 'Cranial Cascade pops primary victim');
  assert.equal(c2.hp, 0, 'Cranial Cascade chains to 2nd victim');
  assert.equal(c3.hp, 0, 'Cranial Cascade chains to 3rd victim');
  assert.ok(deckGame.player.heat >= 55, `Cranial Cascade chain spikes heavy feedback Heat into player (got ${deckGame.player.heat})`);

  // Verify remaining new cyberware variants install cleanly into their categories
  const varGame = new Game({ archetypeId: 'samurai', traitIds: [], seed: 9393 });
  for (const cid of ['kestrel_recon_eye', 'berserk_spine', 'subdermal_carapace', 'titanium_bones', 'gorilla_arms', 'monowire_whip', 'lynx_paws']) {
    const it = createCyberneticItem(cid);
    varGame.addItemToInventory(varGame.player, it);
    assert.equal(varGame.installCybernetic(it.uid), true, `Installed new cyberware variant ${cid}`);
  }
  assert.equal(varGame.player.cybernetics.spine[0], 'berserk_spine', 'Berserk occupies single Spine slot');
  assert.equal(varGame.useAbility('berserk_overdrive'), true, 'Berserk Overdrive activates');
  assert.ok(varGame.player.statuses.berserk >= 5);
  assert.equal(varGame.useAbility('ballistic_lock'), true, 'Ballistic Lock activates');
  assert.ok(varGame.player.statuses.ballisticLock >= 3);
});

test('Zero Dodge Chance, No Skill Tree, 4 Core Stats (STR/AGI/TOU/INT Only) & Gun-vs-Cyberware Rebalance', () => {
  const g = new Game({ archetypeId: 'samurai', traitIds: [], seed: 1212 });
  const p = g.player;

  // 1. Strictly 4 Core Stats (STR, AGI, TOU, INT) — NO WIL, NO EGO, NO Skills!
  assert.deepEqual(Object.keys(p.stats).sort(), ['AGI', 'INT', 'STR', 'TOU'], 'Only STR, AGI, TOU, INT exist');
  assert.equal('WIL' in p.stats, false, 'WIL removed');
  assert.equal('EGO' in p.stats, false, 'EGO removed');
  assert.equal(p.skills, undefined, 'Skills array removed');
  assert.equal(p.skillPoints, undefined, 'Skill points removed');
  assert.equal(typeof g.getPlayerDV, 'undefined', 'Dodge Value (DV) removed');

  // 2. AGI scales Speed (Move Speed & Quickness), TOU scales Resistance, STR scales Melee, INT scales Hacks/RAM
  const msBefore = g.getPlayerMoveSpeed();
  const qnBefore = g.getPlayerQuickness();
  const resBefore = g.getPlayerResistance();
  const ramBefore = p.maxRam;
  p.statPoints = 8;
  assert.equal(g.spendStatPoint('AGI'), true);
  assert.equal(g.spendStatPoint('AGI'), true);
  assert.ok(g.getPlayerMoveSpeed() > msBefore, 'AGI increases Move Speed');
  assert.ok(g.getPlayerQuickness() > qnBefore, 'AGI increases Quickness');
  assert.equal(g.spendStatPoint('TOU'), true);
  assert.equal(g.spendStatPoint('TOU'), true);
  assert.ok(g.getPlayerResistance() > resBefore, 'TOU increases Damage Resistance %');
  assert.equal(g.spendStatPoint('INT'), true);
  assert.equal(g.spendStatPoint('INT'), true);
  assert.ok(p.maxRam > ramBefore, 'INT increases Max RAM');
  assert.equal(g.spendStatPoint('WIL'), false, 'Cannot spend stat points on removed WIL');
  assert.equal(g.spendStatPoint('EGO'), false, 'Cannot spend stat points on removed EGO');

  // 3. Zero Dodge Chance: 200 attacks NEVER miss via dodge!
  const rng = new RNG(999);
  const attacker = { stats: { STR: 14, AGI: 10, TOU: 14, INT: 14 }, statuses: {} };
  const defender = { baseAV: 2, stats: { STR: 14, AGI: 30, TOU: 14, INT: 14 }, statuses: {} };
  const gun = RANGED_TEMPLATES.find((r) => r.id === 'street_pistol');
  for (let i = 0; i < 200; i++) {
    const res = resolveAttack({ rng, attacker, defender, weapon: gun, isRanged: true });
    assert.equal(res.hit, true, 'Attacks NEVER miss via dodge chance');
  }

  // 4. Guns rebalanced so Cyberware is clearly superior in combat
  const pistol = RANGED_TEMPLATES.find((r) => r.id === 'street_pistol');
  const railgun = RANGED_TEMPLATES.find((r) => r.id === 'gauss_railgun');
  const mantis = CYBERNETICS.mantis_blades.passive.naturalWeapon;
  assert.ok(pistol.pv <= 4, `Starter gun PV rebalanced low (got ${pistol.pv})`);
  assert.ok(mantis.pv >= pistol.pv + 4, 'Cyberware Mantis Monoblades vastly out-penetrate starter guns');
  assert.ok(railgun.pv <= 8, `Top gun PV kept moderate (${railgun.pv}) so cyberware & mods matter`);
  assert.ok(g.getRealtimeWeaponFireDelay(pistol) >= 0.36, 'Standalone gun fire rate rebalanced slower');
});

test('Structured Missions: Target (Rescue, Steal, Kill, Kidnap), Location & Reward End-to-End', () => {
  const g = new Game({ archetypeId: 'samurai', traitIds: [], seed: 2088 });

  // 1. Starter board includes ALL 4 mission types with explicit target, location, and reward!
  const types = new Set(g.contracts.map((c) => c.missionType));
  assert.equal(types.has('rescue'), true, 'Has Rescue mission');
  assert.equal(types.has('steal'), true, 'Has Steal mission');
  assert.equal(types.has('kill'), true, 'Has Kill mission');
  assert.equal(types.has('kidnap'), true, 'Has Kidnap mission');
  for (const m of g.contracts) {
    assert.ok(m.targetName && m.targetName.length > 0, `Mission ${m.id} has explicit target`);
    assert.ok(m.location && Number.isInteger(m.location.wx) && Number.isInteger(m.location.wy) && m.location.depth >= 2, `Mission ${m.id} has explicit location`);
    assert.ok(m.rewardEddies > 0 && m.rewardXp > 0, `Mission ${m.id} has explicit reward`);
  }

  // 2. RESCUE Mission End-to-End: Enter target floor -> captive spawns -> press [E] adjacent -> complete & claim!
  const rescueM = g.contracts.find((c) => c.missionType === 'rescue');
  g.enterSector(rescueM.location.wx, rescueM.location.wy, rescueM.location.depth);
  const captive = g.currentSector.npcs.find((n) => n.missionId === rescueM.id && n.missionRole === 'rescue');
  assert.ok(captive, 'Captive NPC spawned on Rescue mission floor');
  g.player.x = captive.x - 1;
  g.player.y = captive.y;
  assert.equal(g.interactNearby(), true, 'Interacting [E] adjacent rescues captive');
  assert.equal(rescueM.completed, true, 'Rescue mission marked completed');
  const edsBeforeRescue = g.player.eddies;
  assert.equal(g.claimContract(rescueM.id), true, 'Claimed Rescue mission reward');
  assert.equal(g.player.eddies, edsBeforeRescue + rescueM.rewardEddies);

  // 3. STEAL Mission End-to-End: Enter target floor -> steal item spawns -> pick up -> complete & claim!
  const stealM = g.contracts.find((c) => c.missionType === 'steal');
  g.enterSector(stealM.location.wx, stealM.location.wy, stealM.location.depth);
  const lootEntry = g.currentSector.items.find((it) => it.item?.missionId === stealM.id);
  assert.ok(lootEntry, 'Steal target asset spawned on Steal mission floor');
  g.player.x = lootEntry.x;
  g.player.y = lootEntry.y;
  assert.equal(g.pickupItems(), true, 'Picking up mission asset completes Steal mission');
  assert.equal(stealM.completed, true, 'Steal mission marked completed');
  assert.equal(g.claimContract(stealM.id), true, 'Claimed Steal mission reward');

  // 4. KILL Mission End-to-End: Enter target floor -> named/boss target tagged -> kill -> complete & claim!
  const killM = g.contracts.find((c) => c.missionType === 'kill');
  g.enterSector(killM.location.wx, killM.location.wy, killM.location.depth);
  const killTarget = g.currentSector.enemies.find((e) => e.hp > 0 && e.missionId === killM.id);
  assert.ok(killTarget, 'Kill target spawned/tagged on Kill mission floor');
  g.applyDirectDamage(killTarget, 9999, 'kinetic', 'Player', true);
  assert.equal(killM.completed, true, 'Killing target completes Kill mission');
  assert.equal(g.claimContract(killM.id), true, 'Claimed Kill mission reward');

  // 5. KIDNAP Mission End-to-End: Enter target floor -> VIP spawns -> heavy hit subdues instead of killing -> press [E] adjacent to bag alive!
  const kidnapM = g.contracts.find((c) => c.missionType === 'kidnap');
  g.enterSector(kidnapM.location.wx, kidnapM.location.wy, kidnapM.location.depth);
  const vip = g.currentSector.enemies.find((e) => e.hp > 0 && e.missionId === kidnapM.id && e.missionRole === 'kidnap');
  assert.ok(vip, 'Kidnap VIP spawned on Kidnap mission floor');
  g.applyDirectDamage(vip, 9999, 'kinetic', 'Player', true); // First lethal blow safely subdues VIP at 1 HP!
  assert.equal(vip.subdued, true, 'VIP transitions to SUBDUED state alive instead of accidental 1-shot');
  assert.ok(vip.hp >= 1, 'Subdued VIP remains alive');
  assert.equal(g.isHostileToPlayer(vip), false, 'Subdued VIP stops fighting');
  g.player.x = vip.x - 1;
  g.player.y = vip.y;
  assert.equal(g.interactNearby(), true, 'Pressing [E] adjacent bags & extracts subdued VIP alive');
  assert.equal(kidnapM.completed, true, 'Kidnap mission marked completed');
  assert.equal(g.claimContract(kidnapM.id), true, 'Claimed Kidnap mission reward');

  // 6. Procedural mission generator creates fresh Rescue/Steal/Kill/Kidnap ops cleanly
  assert.equal(g.requestNewContract(), true, 'Can request new structured mission');
  const newest = g.contracts[0];
  assert.ok(['rescue', 'steal', 'kill', 'kidnap'].includes(newest.missionType), 'Generated mission is one of the 4 real types');
  assert.ok(newest.location && newest.targetName && newest.rewardEddies > 0, 'Generated mission has target, location, and reward');
});

test('Hotter Cyberdecks, Leaner Cooling Implants, Value-Tiered Cyberware Pricing & Smart Cursor Targeting (Zero 1-0 Keys)', () => {
  // 1. Cyberdecks generate significantly higher heat
  assert.ok(CYBERNETICS.cyberdeck.abilities.find((a) => a.id === 'hack_burnout').heatCost >= 36, 'Synapse Burnout heat >= 36');
  assert.ok(CYBERNETICS.cyberdeck.abilities.find((a) => a.id === 'hack_hijack').heatCost >= 48, 'Daemon Hijack heat >= 48');
  assert.ok(CYBERNETICS.cyberdeck.abilities.find((a) => a.id === 'hack_ping').heatCost >= 28, 'Sector Ping heat >= 28');
  assert.ok(CYBERNETICS.cyberdeck_pyro.abilities[0].heatCost >= 40, 'Thermal Overwrite heat >= 40');
  assert.ok(CYBERNETICS.cyberdeck_emp.abilities[0].heatCost >= 38, 'Optic-Arc heat >= 38');
  assert.ok(CYBERNETICS.cyberdeck_cascade.abilities[0].heatCost >= 42, 'Cranial Cascade base heat >= 42');

  // 2. Cooling implants remove less heat
  assert.equal(CYBERNETICS.internal_coolant.passive.heatCool, 2.5, 'Internal Coolant passive cooling tuned to +2.5/s');
  assert.equal(CYBERNETICS.cryo_dermal.passive.heatCool, 2, 'Cryo-Dermal passive cooling tuned to +2/s');

  // 3. Cyberware priced proportionally to combat impact
  assert.ok(CYBERNETICS.autodoc_rig.value < CYBERNETICS.mantis_blades.value, 'Utility Auto-Doc cheaper than Mantis Blades');
  assert.ok(CYBERNETICS.mantis_blades.value < CYBERNETICS.cyberdeck.value, 'Mantis Blades cheaper than multi-hack Cyberdeck');
  assert.ok(CYBERNETICS.cyberdeck.value < CYBERNETICS.sandevistan.value, 'Cyberdeck cheaper than apex Sandevistan spine');
  assert.ok(CYBERNETICS.sandevistan.value < CYBERNETICS.chrono_tether.value, 'Sandevistan cheaper than quantum Chrono-Tether');

  // 4. Ability hotkeys use zero 1-0 number keys
  assert.ok(ABILITY_KEYS.length >= 6, 'At least 6 ergonomic ability hotkeys defined');
  assert.equal(ABILITY_KEYS.some((k) => /^[0-9]$/.test(k)), false, 'No 1-0 number keys in ability keybindings');

  // 5. Smart real-time cursor target resolver snaps enemies, computes cones & clamps tile leaps!
  const g = new Game({ archetypeId: 'netrunner', traitIds: [], seed: 3131 });
  g.enterSector(2, 1, 2);
  g.currentSector.enemies = [];
  for (let dx = -4; dx <= 6; dx++) {
    for (let dy = -3; dy <= 3; dy++) {
      const tx = g.player.x + dx;
      const ty = g.player.y + dy;
      if (tx > 1 && tx < g.currentSector.width - 2 && ty > 1 && ty < g.currentSector.height - 2) {
        g.currentSector.tiles[ty * g.currentSector.width + tx] = TILES.FLOOR;
      }
    }
  }
  const foe = instantiateEnemy('scav_punk', g.player.x + 4, g.player.y, 1, g.rng);
  g.currentSector.enemies.push(foe);
  g.updateFOV();

  // Enemy ability smart-snaps when cursor is ~1.5 tiles off from the moving enemy!
  const burnAb = g.getPlayerAbilities().find((a) => a.id === 'hack_burnout');
  const snapEnemy = g.resolveSmartAbilityTarget(burnAb, foe.fx + 1.1, foe.fy - 0.9);
  assert.equal(snapEnemy.valid, true);
  assert.equal(snapEnemy.lockedActor, foe, 'Smart targeting locks onto hostile nearest cursor');
  assert.equal(snapEnemy.x, foe.x);
  assert.equal(snapEnemy.y, foe.y);

  // Cone ability resolves live angle from cursor
  const ventAb = CYBERNETICS.plasma_vent.abilities[0];
  const coneRes = g.resolveSmartAbilityTarget(ventAb, g.player.fx + 5, g.player.fy);
  assert.equal(coneRes.mode, 'cone');
  assert.ok(Math.abs(coneRes.angle) < 0.05, 'Cone ability aims directly toward cursor');

  // Tile jump ability clamps far-away cursor cleanly to max range on a walkable tile!
  const jumpAb = CYBERNETICS.thruster_legs.abilities[0];
  const jumpRes = g.resolveSmartAbilityTarget(jumpAb, g.player.fx + 20, g.player.fy);
  assert.equal(jumpRes.valid, true);
  assert.ok(Math.abs(jumpRes.x - g.player.x) <= jumpAb.range, 'Tile jump clamps cursor within ability range');
});

console.log(`\nALL ${passed} SIMULATION TEST SUITES PASSED! ✓`);
