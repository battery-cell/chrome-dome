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
  WEAPON_MODS,
  createConsumable,
  createWeaponModItem,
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

  // Consumables & License Credit Wedge
  const capBefore = g.getLicenseCap();
  const wedge = createConsumable('license_wedge');
  g.addItemToInventory(g.player, wedge);
  assert.equal(g.useConsumable(wedge.uid), true);
  assert.equal(g.getLicenseCap(), capBefore + 1);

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
  assert.equal(restored.getLicenseCap(), g.getLicenseCap());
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

  // Chef Riku synth-ramen restores HP & cools Heat
  g.player.hp = 12;
  g.player.heat = 55;
  assert.equal(g.buyNoodleMeal(), true);
  assert.equal(g.player.hp, g.player.maxHp);
  assert.equal(g.player.heat, 0);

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

  // 2. Verify 2 Building Entrance Guards flank the doors & bark "bugger off" when you get too close!
  const guards = streetSec.npcs.filter((n) => n.isGuard);
  assert.equal(guards.length, 2, 'Two guards flank the building entrance');
  const guard0 = guards[0];
  assert.equal(guard0.cleared, false);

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

  // Test Intimidate & Bluff on another building's guards (OmniCorp Foundry 4,2)
  assert.equal(g.travelWorld(4, 2), true);
  const corpGuard = g.currentSector.npcs.find((n) => n.isGuard);
  assert.ok(corpGuard, 'Foundry HQ has armored entrance guards');
  g.player.stats.STR = 24;
  assert.equal(g.intimidateGuard(corpGuard.uid).ok, true, 'High STR/chrome intimidates entrance guard');
  assert.equal(corpGuard.cleared, true);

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

console.log(`\nALL ${passed} SIMULATION TEST SUITES PASSED! ✓`);
