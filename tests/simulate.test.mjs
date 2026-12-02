// Comprehensive Headless Simulation Test Suite for CHROME // SPRAWL

import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';
import { ARCHETYPES } from '../src/data/classes.js';
import { CYBERNETICS, CYBERNETIC_LIST, createCyberneticItem } from '../src/data/cybernetics.js';
import {
  MELEE_TEMPLATES,
  RANGED_TEMPLATES,
  ARMOR_TEMPLATES,
  CONSUMABLE_TEMPLATES,
  createConsumable,
  generateEquipment,
} from '../src/data/items.js';
import { getItemSpriteKey } from '../src/render/itemSprites.js';
import { computeBodyProfile } from '../src/render/chromeBody.js';
import { instantiateEnemy } from '../src/world/mapgen.js';
import { TILES } from '../src/world/tiles.js';
import { resolvePenetrations } from '../src/engine/combat.js';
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

test('Overworld travel & multi-depth procedural dungeon + Boss spawns', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 101 });
  assert.equal(g.travelWorld(2, 1), true); // Chrome Bazaar Ruins (Boss district)
  assert.equal(g.currentSector.safe, false);
  assert.ok(g.currentSector.enemies.length > 0);

  // Descend directly to Depth 2 and verify Krom-Jaw boss exists
  g.enterSector(2, 1, 2);
  assert.ok(g.currentSector.enemies.some((e) => e.templateId === 'slum_boss'), 'Expected Krom-Jaw boss on Depth 2');

  // Visit Apex Penthouse Depth 2 and verify Final Boss exists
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

  // Plasma Vent consumes Heat
  g.addItemToInventory(g.player, createCyberneticItem('plasma_vent'));
  assert.equal(g.installCybernetic(g.player.inventory.find((i) => i.cyberId === 'plasma_vent').uid), true);
  g.player.heat = 60;
  assert.equal(g.useAbility('thermal_purge', g.player.x + 2, g.player.y), true);
  assert.equal(g.player.heat, 0, 'Thermal Purge vents all Heat');
});

test('Tinkering, Salvaging, Shop Trade, Explosive Barrels, Auto-Explore & Save/Load Round-Trip', () => {
  const g = new Game({ archetypeId: 'rigger', seed: 555 });
  const startBits = g.player.bits;
  const junk = generateEquipment(g.rng, 2, 'melee', 'rare');
  g.addItemToInventory(g.player, junk);
  assert.equal(g.salvageItem(junk.uid), true);
  assert.ok(g.player.bits > startBits, 'Salvaging grants Tinker Bits');

  const mainW = g.player.equipment.mainHand;
  assert.equal(g.modItem(mainW.uid, 'mod_mono'), true, 'Weapon modding succeeds');
  assert.ok(mainW.mods.includes('mod_mono'));

  // Consumables & License Credit Wedge
  const capBefore = g.getLicenseCap();
  const wedge = createConsumable('license_wedge');
  g.addItemToInventory(g.player, wedge);
  assert.equal(g.useConsumable(wedge.uid), true);
  assert.equal(g.getLicenseCap(), capBefore + 1);

  // Travel to combat sector, run 15 auto-explore/combat turns
  assert.equal(g.travelWorld(2, 1), true);
  for (let i = 0; i < 15; i++) {
    const step = g.autoExploreStep();
    if (!step.moved) break;
  }

  // Explosive fuel barrel chain reaction
  const sec = g.currentSector;
  const bx = Math.min(sec.width - 3, g.player.x + 3);
  const by = g.player.y;
  sec.tiles[by * sec.width + bx] = TILES.BARREL_FUEL;
  g.damageTile(bx, by, 10);
  assert.equal(sec.tiles[by * sec.width + bx], TILES.FIRE, 'Fuel barrel detonates into fire');

  // Rest & Patch out-of-combat healing test
  g.enterSector(1, 1, 1);
  g.player.hp = 10;
  g.player.heat = 50;
  assert.equal(g.restHeal(), true);
  assert.ok(g.player.hp >= Math.round(g.player.maxHp * 0.75), 'Rest heals player up to 75% HP');
  assert.equal(g.player.heat, 0, 'Rest cools Heat to 0');

  // Full Save/Load Serialization Round-Trip
  const saved = g.serialize();
  const restored = Game.deserialize(saved);
  assert.equal(restored.seed, g.seed);
  assert.equal(restored.player.name, g.player.name);
  assert.equal(restored.player.bits, g.player.bits);
  assert.equal(restored.getLicenseCap(), g.getLicenseCap());
  assert.equal(restored.currentSector.key, g.currentSector.key);
  assert.ok(restored.player.getAV() === g.player.getAV());
});

test('Enemy AI actively spots, pursues, shoots, and melee-attacks uncloaked player', () => {
  const g = new Game({ archetypeId: 'samurai', seed: 303 });
  g.enterSector(2, 1, 1);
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

  // Targeted Chrome drag-and-drop socket check: dropping Spider-Rig (back) on 'head' fails, on 'back' succeeds!
  const spiderItem = createCyberneticItem('spider_rig');
  g.addItemToInventory(g.player, spiderItem, 25);
  assert.equal(g.installCybernetic(spiderItem.uid, 'head'), false, 'Incompatible socket drop rejected');
  assert.equal(g.installCybernetic(spiderItem.uid, 'back'), true, 'Matching socket drop installs chrome');
  assert.equal(g.player.cybernetics.back, 'spider_rig');

  // Removing chrome preserves grid slot placement and round-trips through save/load
  assert.equal(g.removeCybernetic('back', 18), true);
  const removedSpider = g.player.inventory.find((i) => i.cyberId === 'spider_rig');
  assert.equal(removedSpider.gridSlot, 18);

  const restored = Game.deserialize(g.serialize());
  const restoredSpider = restored.player.inventory.find((i) => i.cyberId === 'spider_rig');
  assert.equal(restoredSpider.gridSlot, 18);
});

test('QOL: Auto-Sort, Bulk-Salvage Scrap, Quick-Heal & Configurable Auto-Pickup', () => {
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

  // Bulk-Salvage only dismantles unmodded Common (Scrap) weapons/armor — never Rare, Cybernetics, or Consumables!
  const beforeBits = g.player.bits;
  const salvageRes = g.salvageJunkItems();
  assert.equal(salvageRes.count, 2);
  assert.ok(g.player.bits > beforeBits);
  assert.ok(g.player.inventory.some((i) => i.uid === rareW.uid), 'Rare gear preserved');
  assert.ok(g.player.inventory.some((i) => i.uid === cyb.uid), 'Cybernetic preserved');
  assert.ok(g.player.inventory.some((i) => i.uid === med.uid), 'Consumable preserved');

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

console.log(`\nALL ${passed} SIMULATION TEST SUITES PASSED! ✓`);
