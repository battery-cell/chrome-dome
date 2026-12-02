// Core Turn-Based Strategy / Roguelike Game Simulation Engine

import { RNG, clamp, distChebyshev, distEuclid } from './rng.js';
import { computeFOV, bresenhamLine, hasLineOfSight } from './fov.js';
import { findPath, findAutoExploreStep } from './pathfinding.js';
import { resolveAttack, statMod } from './combat.js';
import { CYBERNETICS, CYBERNETIC_LIST, createCyberneticItem } from '../data/cybernetics.js';
import {
  MELEE_TEMPLATES,
  RANGED_TEMPLATES,
  ARMOR_TEMPLATES,
  WEAPON_MODS,
  createConsumable,
  generateEquipment,
  generateLootDrop,
  getSalvageYield,
  applyModToItem,
} from '../data/items.js';
import { ALLY_DRONES } from '../data/enemies.js';
import { FACTIONS, areFactionsHostile } from '../data/factions.js';
import { ARCHETYPES, PERKS, SKILLS } from '../data/classes.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT, createWorldMap, generateContracts } from '../data/world.js';
import { TILES, getTileInfo } from '../world/tiles.js';
import { generateSector, sectorKey, instantiateEnemy } from '../world/mapgen.js';

export class Game {
  constructor(options = {}) {
    this.seed = options.seed ?? Math.floor(Math.random() * 1e9);
    this.rng = new RNG(this.seed);
    this.mode = options.mode || 'roleplay'; // 'classic' (permadeath) or 'roleplay' (hub respawn)
    this.turn = 0;
    this.worldTime = 0;
    this.gameOver = false;
    this.victory = false;
    this.log = [];
    this.events = []; // Consumed by renderer/audio
    this.afterimages = []; // For Sandevistan trail visuals
    this.settings = {
      autoPickup: options.autoPickup || 'consumables', // 'off' | 'consumables' | 'all'
    };

    this.worldMap = createWorldMap();
    this.sectors = {}; // sectorKey -> sector object
    this.factions = {};
    for (const f of Object.values(FACTIONS)) {
      if (f.id !== 'player') this.factions[f.id] = f.initialRep ?? -200;
    }

    this.player = this.createPlayer(options.archetypeId || 'samurai', options.perkId || 'chrome_junkie', options.name || 'V-RUNNER');
    this.contracts = generateContracts(this.rng, 1);
    this.shopStock = this.generateShopStock(1);
    this.ripperStock = this.generateRipperStock();

    // Start in Rust Market Safe Hub (wx=1, wy=1, depth=1)
    this.currentWx = 1;
    this.currentWy = 1;
    this.currentDepth = 1;
    this.enterSector(1, 1, 1);

    this.addLog('=== CHROME // SPRAWL INITIALIZED ===', 'system');
    this.addLog(`Welcome to RUST MARKET, ${this.player.name}. Visit Doc Vex, Kestrel Arms, or step onto the Mag-Transit Pad [M] to raid the Sprawl.`, 'info');
  }

  createPlayer(archetypeId, perkId, name) {
    const arch = ARCHETYPES.find((a) => a.id === archetypeId) || ARCHETYPES[0];
    const perk = PERKS.find((p) => p.id === perkId) || PERKS[0];

    const stats = { ...arch.stats };
    if (perk.effect.stats) {
      for (const [k, v] of Object.entries(perk.effect.stats)) stats[k] += v;
    }
    if (perk.effect.rep) {
      for (const [k, v] of Object.entries(perk.effect.rep)) {
        this.factions[k] = (this.factions[k] || 0) + v;
      }
    }

    const p = {
      name,
      archetypeId: arch.id,
      archetypeName: arch.name,
      perkId: perk.id,
      perkName: perk.name,
      x: 0,
      y: 0,
      level: 1,
      xp: 0,
      nextXp: 120,
      statPoints: 0,
      skillPoints: 1,
      stats,
      skills: [...arch.startSkills],
      eddies: 250 + (perk.effect.eddies || 0),
      ammo: 36 + (perk.effect.ammo || 0),
      bits: 8 + (perk.effect.bits || 0),
      licenseCap: arch.startLicense + (perk.effect.license || 0),
      baseQuickness: 100 + (perk.effect.quickness || 0),
      baseMaxHeat: 110 + (perk.effect.maxHeat || 0),
      baseHeatCool: 12 + (perk.effect.heatCool || 0),
      energy: 1000,
      hp: 0,
      maxHp: 0,
      shield: 0,
      maxShield: 0,
      shieldDelay: 0,
      capacitorCharge: 0,
      heat: 0,
      maxHeat: 100,
      ram: 6,
      maxRam: 6,
      armorShredded: 0,
      equipment: {
        mainHand: null,
        offHand: null,
        extraHandL: null,
        extraHandR: null,
        ranged: null,
        body: null,
        headgear: null,
        boots: null,
        cloak: null,
      },
      cybernetics: {
        head: null,
        face: null,
        torso: null,
        back: null,
        arms: null,
        legs: null,
      },
      inventory: [],
      cooldowns: {}, // abilityId -> turns
      statuses: {},  // bleed, burn, empStun, overheat, sandevistan, cloak, stim, ping
      chronoAnchor: null,
      secondHeartUsedInSector: false,
      kills: 0,
      bossesKilled: [],
      terminalsHacked: 0,
      isRobotic: false,
      hasCyberware: true,
    };

    // Attach helper methods dynamically via Game helpers (we also put methods on player for combat.js compatibility)
    this.attachPlayerMethods(p);

    // Install starting cybernetic
    if (arch.startCybernetic && CYBERNETICS[arch.startCybernetic]) {
      const def = CYBERNETICS[arch.startCybernetic];
      p.cybernetics[def.slot] = def.id;
    }

    // Starting weapons & armor
    for (const wid of arch.startWeapons) {
      const tpl = MELEE_TEMPLATES.find((t) => t.id === wid);
      if (tpl) {
        const w = { ...tpl, uid: `start_${wid}`, kind: 'melee', rarity: 'uncommon', color: '#39ff14', mods: [], maxMods: 2 };
        if (!p.equipment.mainHand) p.equipment.mainHand = w;
        else this.addItemToInventory(p, w);
      }
    }
    if (arch.startRanged) {
      const tpl = RANGED_TEMPLATES.find((t) => t.id === arch.startRanged);
      if (tpl) {
        p.equipment.ranged = { ...tpl, uid: `start_${arch.startRanged}`, kind: 'ranged', rarity: 'uncommon', color: '#39ff14', mods: [], maxMods: 2 };
      }
    }
    for (const aid of arch.startArmor) {
      const tpl = ARMOR_TEMPLATES.find((t) => t.id === aid);
      if (tpl) {
        const a = { ...tpl, uid: `start_${aid}`, kind: 'armor', rarity: 'common', color: '#9fb3c8', mods: [], maxMods: 1 };
        p.equipment[tpl.slot] = a;
      }
    }
    for (const cid of arch.startConsumables) {
      this.addItemToInventory(p, createConsumable(cid));
    }

    // Give 1 bonus starter cybernetic implant in backpack so the player can immediately experiment at Doc Vex!
    const bonusChoices = ['grapple_winch', 'thruster_legs', 'smart_optics', 'plasma_vent', 'sandevistan'].filter(
      (id) => id !== arch.startCybernetic
    );
    const bonusCyb = this.rng.pick(bonusChoices);
    this.addItemToInventory(p, createCyberneticItem(bonusCyb));

    this.recalcPlayerStats(p, true);
    return p;
  }

  attachPlayerMethods(p) {
    p.getAV = () => this.getPlayerAV(p);
    p.getDV = () => this.getPlayerDV(p);
  }

  // === DERIVED PLAYER STATS ===

  getInstalledCyberDefs(p = this.player) {
    return Object.values(p.cybernetics)
      .filter(Boolean)
      .map((id) => CYBERNETICS[id])
      .filter(Boolean);
  }

  hasCyber(id, p = this.player) {
    return Object.values(p.cybernetics).includes(id);
  }

  hasSkill(id, p = this.player) {
    return p.skills.includes(id);
  }

  getLicenseUsed(p = this.player) {
    return this.getInstalledCyberDefs(p).reduce((sum, c) => sum + c.licenseCost, 0);
  }

  getLicenseCap(p = this.player) {
    let cap = p.licenseCap;
    if (this.hasSkill('chrome_tolerance', p)) cap += 2;
    return cap;
  }

  getPlayerStat(statKey, p = this.player) {
    let val = p.stats[statKey] || 14;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.stats?.[statKey]) val += cyb.passive.stats[statKey];
    }
    for (const eq of Object.values(p.equipment)) {
      if (!eq) continue;
      if (statKey === 'WIL' && eq.wilBonus) val += eq.wilBonus;
    }
    return val;
  }

  getPlayerAV(p = this.player) {
    let av = 1;
    for (const eq of Object.values(p.equipment)) {
      if (eq && eq.kind === 'armor') av += eq.av || 0;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.av) av += cyb.passive.av;
    }
    if (this.hasSkill('heavy_plating', p)) av += 2;
    return Math.max(0, av - (p.armorShredded || 0));
  }

  getPlayerDV(p = this.player) {
    let dv = 6 + statMod(this.getPlayerStat('AGI', p));
    for (const eq of Object.values(p.equipment)) {
      if (eq && eq.kind === 'armor') dv += eq.dv || 0;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.dv) dv += cyb.passive.dv;
    }
    if (this.hasSkill('reflex_dodge', p)) dv += 3;
    if (p.statuses.sandevistan > 0) dv += 4;
    if (p.statuses.cloak > 0) dv += 4;
    if (p.statuses.empStun > 0 || p.statuses.overheat > 0) dv -= 4;
    return Math.max(2, dv);
  }

  getPlayerQuickness(p = this.player) {
    if (p.statuses.sandevistan > 0) return 260;
    let qn = p.baseQuickness;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.quickness) qn += cyb.passive.quickness;
    }
    if (this.hasSkill('chrome_tolerance', p)) qn += 12;
    if (p.statuses.stim > 0) qn += 45;
    if (this.hasCyber('biomonitor', p) && p.hp <= p.maxHp * 0.5) qn += 40;
    if (p.statuses.overheat > 0) qn = Math.max(70, qn - 20);
    return qn;
  }

  getPlayerMoveSpeed(p = this.player) {
    let ms = 100;
    for (const eq of Object.values(p.equipment)) {
      if (eq?.moveSpeed) ms += eq.moveSpeed;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.moveSpeed) ms += cyb.passive.moveSpeed;
    }
    if (this.hasSkill('reflex_dodge', p)) ms += 10;
    return ms;
  }

  getPlayerFOVRadius(p = this.player) {
    let r = 10;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.fovBonus) r += cyb.passive.fovBonus;
    }
    return r;
  }

  getPlayerAbilities(p = this.player) {
    const list = [];
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.abilities) {
        for (const ab of cyb.abilities) {
          list.push({ ...ab, cyberId: cyb.id, color: cyb.color, icon: cyb.icon });
        }
      }
    }
    return list;
  }

  recalcPlayerStats(p = this.player, fillVitals = false) {
    const tou = this.getPlayerStat('TOU', p);
    const intel = this.getPlayerStat('INT', p);
    const wil = this.getPlayerStat('WIL', p);

    let maxHp = 48 + (tou - 10) * 4 + (p.level - 1) * (12 + Math.max(2, statMod(tou) * 2));
    let maxShield = 0;
    let maxRam = 6 + Math.max(0, statMod(intel) * 2);
    let maxHeat = p.baseMaxHeat + Math.max(0, statMod(wil) * 5);

    for (const eq of Object.values(p.equipment)) {
      if (!eq) continue;
      if (eq.hpBonus) maxHp += eq.hpBonus;
      if (eq.shieldBonus) maxShield += eq.shieldBonus;
      if (eq.ramBonus) maxRam += eq.ramBonus;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.maxShield) maxShield += cyb.passive.maxShield;
      if (cyb.passive?.maxRam) maxRam += cyb.passive.maxRam;
      if (cyb.passive?.maxHeat) maxHeat += cyb.passive.maxHeat;
    }
    if (this.hasSkill('heavy_plating', p)) maxHp += 24;
    if (this.hasSkill('net_breach', p)) maxRam += 8;
    if (this.hasSkill('thermal_sink', p)) maxHeat += 35;

    p.maxHp = Math.max(20, maxHp);
    p.maxShield = Math.max(0, maxShield);
    p.maxRam = Math.max(4, maxRam);
    p.maxHeat = Math.max(60, maxHeat);

    if (fillVitals) {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.ram = p.maxRam;
      p.heat = 0;
    } else {
      p.hp = clamp(p.hp, 0, p.maxHp);
      p.shield = clamp(p.shield, 0, p.maxShield);
      p.ram = clamp(p.ram, 0, p.maxRam);
      p.heat = clamp(p.heat, 0, p.maxHeat);
    }
  }

  // === LOGGING & VISUAL EVENTS ===

  addLog(text, type = 'info') {
    this.log.push({ turn: this.turn, text, type });
    if (this.log.length > 160) this.log.shift();
  }

  emit(event) {
    this.events.push(event);
    if (this.events.length > 120) this.events.shift();
  }

  drainEvents() {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  // === SECTOR & WORLD NAVIGATION ===

  get currentSector() {
    return this.sectors[sectorKey(this.currentWx, this.currentWy, this.currentDepth)];
  }

  enterSector(wx, wy, depth, spawnAt = 'entry') {
    wx = clamp(wx, 0, WORLD_WIDTH - 1);
    wy = clamp(wy, 0, WORLD_HEIGHT - 1);
    const district = this.worldMap[wy][wx];
    district.visited = true;

    const key = sectorKey(wx, wy, depth);
    if (!this.sectors[key]) {
      this.sectors[key] = generateSector({ wx, wy, depth, district, seed: this.seed });
    }
    const sec = this.sectors[key];
    this.currentWx = wx;
    this.currentWy = wy;
    this.currentDepth = depth;

    const pos = spawnAt === 'stairsDown' && sec.stairsDown ? sec.stairsDown : sec.spawn;
    this.player.x = pos.x;
    this.player.y = pos.y;
    this.player.secondHeartUsedInSector = false;
    this.player.chronoAnchor = null;
    this.player.armorShredded = 0;
    this.afterimages = [];

    if (sec.safe) {
      this.player.hp = this.player.maxHp;
      this.player.shield = this.player.maxShield;
      this.player.ram = this.player.maxRam;
      this.player.heat = 0;
      this.player.statuses = {};
      this.shopStock = this.generateShopStock(this.player.level);
      this.addLog(`Entered ${sec.name}. Vitals restored and cyberware cooled.`, 'heal');
    } else {
      this.addLog(`Deployed to ${sec.name} [Threat Tier ${sec.tier}].`, 'system');
    }

    this.updateFOV();
    this.emit({ type: 'sound', name: 'transit' });
    this.emit({ type: 'autosave' });
  }

  travelWorld(wx, wy) {
    if (wx < 0 || wx >= WORLD_WIDTH || wy < 0 || wy >= WORLD_HEIGHT) return false;
    // Allow world travel from Hub, Depth 1, or Transit Pads (or if no hostiles visible)
    if (!this.currentSector.safe && this.hasVisibleHostiles()) {
      this.addLog('Cannot engage Mag-Transit while hostiles have line of sight!', 'warn');
      return false;
    }
    this.enterSector(wx, wy, 1, 'entry');
    return true;
  }

  useStairs(direction) {
    const sec = this.currentSector;
    const tile = sec.tiles[this.player.y * sec.width + this.player.x];
    if (direction === 'down' && tile === TILES.STAIRS_DOWN) {
      this.enterSector(this.currentWx, this.currentWy, this.currentDepth + 1, 'entry');
      return true;
    }
    if (direction === 'up') {
      if (tile === TILES.STAIRS_UP && this.currentDepth > 1) {
        this.enterSector(this.currentWx, this.currentWy, this.currentDepth - 1, 'stairsDown');
        return true;
      }
      if (tile === TILES.TRANSIT_PAD) {
        this.emit({ type: 'openModal', modal: 'worldmap' });
        return true;
      }
    }
    this.addLog('No elevator or transit pad at your feet.', 'warn');
    return false;
  }

  // === FOV & SPATIAL HELPERS ===

  isOpaque(x, y, sec = this.currentSector) {
    if (x < 0 || x >= sec.width || y < 0 || y >= sec.height) return true;
    const t = sec.tiles[y * sec.width + x];
    return !!getTileInfo(t).opaque;
  }

  isWalkable(x, y, sec = this.currentSector, ignoreActors = false) {
    if (x < 0 || x >= sec.width || y < 0 || y >= sec.height) return false;
    const t = sec.tiles[y * sec.width + x];
    if (!getTileInfo(t).walkable) return false;
    if (!ignoreActors) {
      if (this.player.x === x && this.player.y === y) return false;
      if (sec.enemies.some((e) => e.hp > 0 && e.x === x && e.y === y)) return false;
    }
    return true;
  }

  getActorAt(x, y, sec = this.currentSector) {
    if (this.player.x === x && this.player.y === y) return this.player;
    return sec.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y) || null;
  }

  isHostileToPlayer(enemy) {
    if (!enemy || enemy.hp <= 0 || enemy.isAlly || enemy.faction === 'player') return false;
    return areFactionsHostile('player', enemy.faction, this.factions);
  }

  hasVisibleHostiles() {
    const sec = this.currentSector;
    return sec.enemies.some((e) => e.hp > 0 && this.isHostileToPlayer(e) && sec.visible[e.y * sec.width + e.x] === 1);
  }

  getVisibleHostiles() {
    const sec = this.currentSector;
    return sec.enemies
      .filter((e) => e.hp > 0 && this.isHostileToPlayer(e) && (sec.visible[e.y * sec.width + e.x] === 1 || this.player.statuses.ping > 0))
      .sort((a, b) => distEuclid(this.player.x, this.player.y, a.x, a.y) - distEuclid(this.player.x, this.player.y, b.x, b.y));
  }

  updateFOV() {
    const sec = this.currentSector;
    const r = this.getPlayerFOVRadius();
    const vis = computeFOV(this.player.x, this.player.y, r, sec.width, sec.height, (x, y) => this.isOpaque(x, y, sec));
    sec.visible = vis;
    for (let i = 0; i < vis.length; i++) {
      if (vis[i]) sec.explored[i] = 1;
    }
  }

  // === TURN SCHEDULER (QUD QUICKNESS ENERGY SYSTEM) ===

  spendPlayerEnergy(cost) {
    this.player.energy -= cost;
    this.turn++;
    this.onPlayerTurnEnd();
    this.advanceWorld();
    this.updateFOV();
  }

  onPlayerTurnEnd() {
    const p = this.player;
    const sec = this.currentSector;

    // Tick player cooldowns
    for (const k of Object.keys(p.cooldowns)) {
      if (p.cooldowns[k] > 0) p.cooldowns[k]--;
    }

    // Tick player statuses
    for (const k of Object.keys(p.statuses)) {
      if (p.statuses[k] > 0) {
        p.statuses[k]--;
        if (p.statuses[k] === 0) {
          if (k === 'sandevistan') this.addLog('Sandevistan overclock disengaged.', 'info');
          if (k === 'cloak') this.addLog('Optical cloak faded.', 'info');
          if (k === 'overheat') this.addLog('Thermal throttling cleared.', 'info');
        }
      }
    }

    // Chrono anchor countdown
    if (p.chronoAnchor) {
      p.chronoAnchor.turnsLeft--;
      if (p.chronoAnchor.turnsLeft <= 0) {
        this.addLog('Chrono-Tether anchor expired.', 'info');
        p.chronoAnchor = null;
      }
    }

    // Passive Heat cooling
    let coolRate = p.baseHeatCool;
    if (this.hasSkill('thermal_sink')) coolRate += 8;
    for (const eq of Object.values(p.equipment)) {
      if (eq?.heatCoolBonus) coolRate += eq.heatCoolBonus;
    }
    if (p.heat > 0) p.heat = Math.max(0, p.heat - coolRate);

    // Passive RAM regen
    let ramRegen = 2;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.ramRegen) ramRegen += cyb.passive.ramRegen;
    }
    if (this.hasSkill('net_breach')) ramRegen += 2;
    p.ram = Math.min(p.maxRam, p.ram + ramRegen);

    // Shield recharge
    if (p.maxShield > 0) {
      if (p.shieldDelay > 0) p.shieldDelay--;
      else if (p.shield < p.maxShield) {
        p.shield = Math.min(p.maxShield, p.shield + 6);
      }
    }

    // Status DoTs on player
    if (p.statuses.bleed > 0) {
      this.applyDirectDamage(p, 3, 'monomolecular', 'Bleeding');
    }
    if (p.statuses.burn > 0 && !this.hasCyber('plasma_vent')) {
      this.applyDirectDamage(p, 4, 'thermal', 'Burning');
    }

    // Tile hazard under player
    this.applyTileHazard(p, sec);

    // Fade Sandevistan afterimages
    this.afterimages = this.afterimages
      .map((a) => ({ ...a, alpha: a.alpha - 0.16 }))
      .filter((a) => a.alpha > 0.05);
  }

  addPlayerHeat(amount) {
    if (!amount) return;
    const p = this.player;
    p.heat += amount;
    if (p.heat >= p.maxHeat) {
      p.heat = p.maxHeat;
      p.statuses.overheat = 3;
      this.addLog('WARNING: Cybernetics OVERHEATED! Thermal throttling (-35 QN, -4 DV) for 3 turns!', 'danger');
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'OVERHEAT!', color: '#ff5500' });
    }
  }

  advanceWorld() {
    const sec = this.currentSector;
    let guard = 0;

    while (this.player.energy < 1000 && !this.gameOver && guard < 60) {
      guard++;
      const step = 100;
      const pQn = this.getPlayerQuickness();
      this.player.energy += (pQn / 100) * step;
      this.worldTime += 1;

      // Decay fire tiles occasionally
      if (this.worldTime % 10 === 0) {
        for (let i = 0; i < sec.fireTurns.length; i++) {
          if (sec.fireTurns[i] > 0) {
            sec.fireTurns[i]--;
            if (sec.fireTurns[i] === 0 && sec.tiles[i] === TILES.FIRE) {
              sec.tiles[i] = TILES.RUBBLE;
            }
          }
        }
      }

      // Advance enemies & allied drones
      for (const actor of sec.enemies.slice()) {
        if (actor.hp <= 0) continue;
        actor.energy += ((actor.quickness || 100) / 100) * step;
        while (actor.energy >= 1000 && actor.hp > 0 && !this.gameOver) {
          actor.energy -= 1000;
          this.takeActorTurn(actor);
        }
      }
    }

    // Remove dead enemies from sector list
    sec.enemies = sec.enemies.filter((e) => e.hp > 0);
  }

  // === PLAYER ACTIONS ===

  moveOrAct(dx, dy) {
    if (this.gameOver) return false;
    const p = this.player;
    const sec = this.currentSector;

    if (p.statuses.empStun > 0) {
      this.addLog('Your cybernetics are EMP-stunned! Turn lost.', 'warn');
      this.spendPlayerEnergy(1000);
      return true;
    }

    const nx = p.x + dx;
    const ny = p.y + dy;
    if (nx < 0 || nx >= sec.width || ny < 0 || ny >= sec.height) return false;

    const target = this.getActorAt(nx, ny, sec);
    if (target && target !== p) {
      if (target.isAlly || !this.isHostileToPlayer(target)) {
        // Swap positions with friendly/allied drone!
        target.x = p.x;
        target.y = p.y;
        p.x = nx;
        p.y = ny;
        this.addLog(`Swapped positions with ${target.name}.`, 'info');
        this.spendPlayerEnergy(Math.round((1000 * 100) / this.getPlayerMoveSpeed()));
        return true;
      }
      return this.performPlayerMelee(target);
    }

    const tile = sec.tiles[ny * sec.width + nx];
    const info = getTileInfo(tile);

    // Bump-interact with hub stations, terminals, chests, doors, explosive barrels!
    if (tile === TILES.DOOR_CLOSED) {
      sec.tiles[ny * sec.width + nx] = TILES.DOOR_OPEN;
      this.addLog('Bulkhead door slides open.', 'info');
      this.emit({ type: 'sound', name: 'door' });
      this.spendPlayerEnergy(400);
      return true;
    }
    if (info.interact && ['ripperdoc', 'shop', 'contracts', 'tinker'].includes(info.interact)) {
      this.emit({ type: 'openModal', modal: info.interact });
      return true;
    }
    if (tile === TILES.TERMINAL) {
      return this.hackTerminal(nx, ny);
    }
    if (tile === TILES.CHEST) {
      return this.openChest(nx, ny);
    }
    if (info.explosive || (info.destructible && tile === TILES.CRATE)) {
      return this.attackTile(nx, ny, this.getPrimaryMeleeWeapon());
    }

    if (!info.walkable) {
      // If holding a wall-destroying weapon (Hydraulic Crusher) & bumping a destructible wall
      const w = this.getPrimaryMeleeWeapon();
      if (w.destroyWalls && info.destructible) {
        return this.attackTile(nx, ny, w);
      }
      return false;
    }

    // Leave Sandevistan afterimage!
    if (p.statuses.sandevistan > 0) {
      this.afterimages.push({ x: p.x, y: p.y, alpha: 0.85, color: '#22d3ee' });
    }

    const prevX = p.x;
    const prevY = p.y;
    p.x = nx;
    p.y = ny;
    this.emit({ type: 'slide', actorId: 'player', fromX: prevX, fromY: prevY, toX: nx, toY: ny, duration: 0.09 });

    // Configurable Auto-Pickup + ground items notice
    const floorItems = sec.items.filter((it) => it.x === nx && it.y === ny);
    if (floorItems.length > 0) {
      const mode = this.settings?.autoPickup || 'consumables';
      const autoPicked = [];
      const remaining = [];
      for (const entry of floorItems) {
        const shouldGrab =
          mode === 'all' ||
          (mode === 'consumables' && entry.item.kind === 'consumable');
        if (shouldGrab) {
          const idxInSec = sec.items.indexOf(entry);
          if (idxInSec !== -1) sec.items.splice(idxInSec, 1);
          if (entry.item.subtype === 'ammo') {
            p.ammo += entry.item.amount || 25;
            autoPicked.push(`+${entry.item.amount || 25} Cells`);
          } else {
            this.addItemToInventory(p, entry.item);
            autoPicked.push(entry.item.name);
          }
        } else {
          remaining.push(entry);
        }
      }
      if (autoPicked.length > 0) {
        this.addLog(`Auto-grabbed: ${autoPicked.join(', ')}.`, 'loot');
        this.emit({ type: 'sound', name: 'pickup' });
      }
      if (remaining.length > 0) {
        this.addLog(`Ground: ${remaining.map((f) => f.item.name).join(', ')} [Press G to grab]`, 'loot');
      }
    }

    const moveCost = Math.round((1000 * 100) / this.getPlayerMoveSpeed());
    this.spendPlayerEnergy(moveCost);
    return true;
  }

  waitTurn() {
    if (this.gameOver) return false;
    this.spendPlayerEnergy(1000);
    return true;
  }

  // Qud-style "Rest / Quick-Patch" when out of combat: recovers HP (up to 70%), full Shield/RAM, 0 Heat
  restHeal() {
    if (this.gameOver) return false;
    if (this.hasVisibleHostiles()) {
      this.addLog('Cannot Rest while hostiles are in sight!', 'warn');
      return false;
    }
    const p = this.player;
    const targetHp = Math.max(p.hp, Math.round(p.maxHp * 0.75));
    const healed = targetHp - p.hp;
    p.hp = targetHp;
    p.shield = p.maxShield;
    p.ram = p.maxRam;
    p.heat = 0;
    p.statuses.bleed = 0;
    p.statuses.burn = 0;
    p.statuses.overheat = 0;
    for (let i = 0; i < 6; i++) {
      for (const k of Object.keys(p.cooldowns)) {
        if (p.cooldowns[k] > 0) p.cooldowns[k]--;
      }
    }
    this.turn += 6;
    this.addLog(`RESTED (6 turns): Patched +${healed} HP, recharged Shield/RAM, cooled Heat & ticked cooldowns.`, 'heal');
    this.emit({ type: 'sound', name: 'heal' });
    this.emit({ type: 'floatText', x: p.x, y: p.y, text: healed > 0 ? `+${healed} HP` : 'COOLED', color: '#34d399' });
    return true;
  }

  interactNearby() {
    const p = this.player;
    const sec = this.currentSector;
    // First check tile underfoot
    const under = sec.tiles[p.y * sec.width + p.x];
    if (under === TILES.STAIRS_DOWN) return this.useStairs('down');
    if (under === TILES.STAIRS_UP) return this.useStairs('up');
    if (under === TILES.TRANSIT_PAD) {
      this.emit({ type: 'openModal', modal: 'worldmap' });
      return true;
    }

    // Check adjacent interactive tiles (or range 6 for terminals with Cyberdeck!)
    const termRange = this.hasCyber('cyberdeck') ? 6 : 1;
    for (let dy = -termRange; dy <= termRange; dy++) {
      for (let dx = -termRange; dx <= termRange; dx++) {
        const tx = p.x + dx;
        const ty = p.y + dy;
        if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) continue;
        const t = sec.tiles[ty * sec.width + tx];
        const info = getTileInfo(t);
        if (t === TILES.TERMINAL && sec.visible[ty * sec.width + tx]) {
          return this.hackTerminal(tx, ty);
        }
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
          if (t === TILES.CHEST) return this.openChest(tx, ty);
          if (info.interact && ['ripperdoc', 'shop', 'contracts', 'tinker'].includes(info.interact)) {
            this.emit({ type: 'openModal', modal: info.interact });
            return true;
          }
        }
      }
    }

    // Otherwise try grabbing floor items
    return this.pickupItems();
  }

  pickupItems() {
    const p = this.player;
    const sec = this.currentSector;
    const here = sec.items.filter((it) => it.x === p.x && it.y === p.y);
    if (here.length === 0) {
      this.addLog('Nothing to pick up here.', 'info');
      return false;
    }
    sec.items = sec.items.filter((it) => !(it.x === p.x && it.y === p.y));
    for (const entry of here) {
      if (entry.item.subtype === 'ammo') {
        p.ammo += entry.item.amount || 15;
        this.addLog(`Loaded +${entry.item.amount || 15} Energy Cells.`, 'loot');
      } else {
        this.addItemToInventory(p, entry.item);
        this.addLog(`Picked up ${entry.item.name}.`, 'loot');
      }
    }
    this.emit({ type: 'sound', name: 'loot' });
    this.spendPlayerEnergy(400);
    return true;
  }

  autoExploreStep() {
    if (this.gameOver) return { moved: false, reason: 'gameover' };
    if (this.hasVisibleHostiles()) return { moved: false, reason: 'hostile' };
    const sec = this.currentSector;
    const p = this.player;

    // Grab items underfoot automatically during auto-explore
    if (sec.items.some((it) => it.x === p.x && it.y === p.y)) {
      this.pickupItems();
      return { moved: true };
    }

    // Open adjacent chest/terminal automatically
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = p.x + dx;
        const ty = p.y + dy;
        if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) continue;
        const t = sec.tiles[ty * sec.width + tx];
        if (t === TILES.CHEST) {
          this.openChest(tx, ty);
          return { moved: true };
        }
        if (t === TILES.TERMINAL) {
          this.hackTerminal(tx, ty);
          return { moved: true };
        }
      }
    }

    const step = findAutoExploreStep(
      p.x,
      p.y,
      sec.width,
      sec.height,
      (x, y) => {
        const t = sec.tiles[y * sec.width + x];
        const info = getTileInfo(t);
        if (info.hazard) return false;
        return info.walkable && !sec.enemies.some((e) => e.hp > 0 && e.x === x && e.y === y);
      },
      (x, y) => {
        if (sec.explored[y * sec.width + x] === 0) return true;
        if (sec.items.some((it) => it.x === x && it.y === y)) return true;
        // Adjacent to unopened chest or unhacked terminal
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < sec.width && ny >= 0 && ny < sec.height) {
              const t = sec.tiles[ny * sec.width + nx];
              if (t === TILES.CHEST || t === TILES.TERMINAL) return true;
            }
          }
        }
        return false;
      }
    );

    if (!step) {
      this.addLog('Auto-explore complete: sector fully mapped.', 'info');
      return { moved: false, reason: 'done' };
    }
    this.moveOrAct(step.x - p.x, step.y - p.y);
    return { moved: true };
  }

  // === COMBAT: MELEE, RANGED & ENVIRONMENTAL ===

  getPrimaryMeleeWeapon() {
    const p = this.player;
    if (p.equipment.mainHand) return p.equipment.mainHand;
    if (this.hasCyber('mantis_blades')) {
      const base = CYBERNETICS.mantis_blades.passive.naturalWeapon;
      const lvlBonus = Math.floor((p.level - 1) / 3);
      return { ...base, id: 'mantis_blades', color: CYBERNETICS.mantis_blades.color, pv: base.pv + lvlBonus, pvCap: base.pvCap + lvlBonus };
    }
    return { name: 'Cyber-Fist', damage: '1d4', pv: 3, pvCap: 7, damageType: 'kinetic', accuracy: 0 };
  }

  getOffhandWeapons() {
    const p = this.player;
    const list = [];
    if (p.equipment.offHand) list.push(p.equipment.offHand);
    else if (this.hasCyber('mantis_blades') && p.equipment.mainHand) {
      // Built-in Mantis offhand blade!
      list.push(CYBERNETICS.mantis_blades.passive.naturalWeapon);
    }
    if (this.hasCyber('spider_rig')) {
      if (p.equipment.extraHandL) list.push(p.equipment.extraHandL);
      if (p.equipment.extraHandR) list.push(p.equipment.extraHandR);
    }
    return list;
  }

  performPlayerMelee(target, options = {}) {
    const p = this.player;
    const mainW = options.weaponOverride || this.getPrimaryMeleeWeapon();
    const isAmbush = p.statuses.cloak > 0;
    if (isAmbush) p.statuses.cloak = 0;

    let bonusPV = (options.bonusPV || 0);
    let bonusHit = 0;
    let bonusCrit = 0;
    if (this.hasSkill('blade_mastery')) {
      bonusHit += 2;
      bonusPV += 1;
      bonusCrit += 10;
    }
    if (p.statuses.sandevistan > 0) bonusPV += 2;
    if (p.statuses.stim > 0) bonusPV += 2;
    if (this.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) bonusPV += 3;
    if (isAmbush) {
      bonusPV += 6;
      this.addLog('GHOST AMBUSH from optical cloak!', 'crit');
    }

    const doStrike = (weapon, labelPrefix = '', strikeIndex = 0) => {
      if (target.hp <= 0) return;
      const res = resolveAttack({
        rng: this.rng,
        attacker: p,
        defender: target,
        weapon,
        isRanged: false,
        bonusHit,
        bonusPV,
        bonusCritChance: bonusCrit,
        guaranteedCrit: isAmbush || !!options.guaranteedCrit,
      });
      const style =
        weapon.knockback || weapon.destroyWalls
          ? 'heavy'
          : weapon.damageType === 'electric'
          ? 'electric'
          : weapon.name.toLowerCase().includes('mantis') || strikeIndex > 0
          ? 'cross'
          : 'slash';
      const col = res.crit
        ? '#fbbf24'
        : weapon.damageType === 'thermal'
        ? '#fb923c'
        : weapon.damageType === 'electric'
        ? '#38bdf8'
        : weapon.damageType === 'monomolecular'
        ? '#f472b6'
        : '#22d3ee';
      this.emit({
        type: 'meleeAnim',
        attackerId: 'player',
        targetId: target.uid,
        fromX: p.x,
        fromY: p.y,
        toX: target.x,
        toY: target.y,
        color: col,
        crit: res.crit,
        hit: res.hit && !res.glanced,
        style,
        delay: strikeIndex * 0.075,
      });
      this.applyCombatResult(p, target, weapon, res, labelPrefix);
      if (res.hit && weapon.knockback && target.hp > 0) {
        this.knockbackActor(target, Math.sign(target.x - p.x), Math.sign(target.y - p.y), weapon.knockback);
      }
      if (isAmbush && res.hit && target.hp > 0) {
        target.statuses.bleed = Math.max(target.statuses.bleed || 0, 5);
      }
    };

    doStrike(mainW, '', 0);

    // Offhand & Spider-Rig extra-arm cascading attacks!
    const offhands = options.skipOffhands ? [] : this.getOffhandWeapons();
    let offChance = 0.35;
    if (this.hasSkill('dual_wield')) offChance += 0.3;
    if (this.hasCyber('spider_rig')) offChance += 0.35;

    let extraIdx = 1;
    for (const ow of offhands) {
      if (target.hp <= 0) break;
      if (this.rng.chance(Math.min(0.95, offChance))) {
        doStrike(ow, '[Extra-Arm] ', extraIdx++);
      }
    }

    // Biomonitor lifesteal on melee kill
    if (target.hp <= 0 && this.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) {
      const heal = Math.round(p.maxHp * 0.20);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.addLog(`Adrenal Blood Rage drains +${heal} HP!`, 'heal');
    }

    if (!options.freeAction) {
      this.spendPlayerEnergy(1000);
    }
    return true;
  }

  fireRangedAt(tx, ty, options = {}) {
    if (this.gameOver) return false;
    const p = this.player;
    const sec = this.currentSector;
    const w = p.equipment.ranged;
    if (!w) {
      this.addLog('No ranged weapon equipped! Equip one in Inventory [I].', 'warn');
      return false;
    }
    const cost = options.freeAmmo ? 0 : w.ammoCost || 1;
    if (p.ammo < cost) {
      this.addLog(`Out of Energy Cells! (Need ${cost}, have ${p.ammo})`, 'warn');
      return false;
    }

    const d = distEuclid(p.x, p.y, tx, ty);
    if (d > (w.range || 8) + 0.5) {
      this.addLog(`Target out of range (Max ${w.range || 8} tiles).`, 'warn');
      return false;
    }

    const smartCurve = !!(this.hasCyber('smart_optics') || w.smartAuto);
    if (!smartCurve && !hasLineOfSight(p.x, p.y, tx, ty, (x, y) => this.isOpaque(x, y, sec))) {
      this.addLog('Line of fire blocked! (Install Smart-Link Optics to curve shots)', 'warn');
      return false;
    }

    p.ammo -= cost;
    const isAmbush = p.statuses.cloak > 0;
    if (isAmbush) p.statuses.cloak = 0;

    let bonusHit = this.hasSkill('deadeye') ? 2 : 0;
    let bonusPV = (this.hasSkill('deadeye') ? 1 : 0) + (p.statuses.stim > 0 ? 2 : 0) + (isAmbush ? 6 : 0);
    let bonusCrit = (this.hasSkill('deadeye') ? 15 : 0) + (this.hasCyber('smart_optics') ? 20 : 0);
    const ignoreDV = smartCurve ? 0.5 : 0;

    this.emit({ type: 'sound', name: w.fireMode === 'cone' ? 'shotgun' : w.fireMode === 'pierce' ? 'railgun' : 'laser' });

    const fireSingleAtActor = (target, prefix = '') => {
      const res = resolveAttack({
        rng: this.rng,
        attacker: p,
        defender: target,
        weapon: w,
        isRanged: true,
        bonusHit,
        bonusPV,
        bonusCritChance: bonusCrit,
        ignoreDVFraction: ignoreDV,
        guaranteedCrit: isAmbush,
      });
      this.applyCombatResult(p, target, w, res, prefix);
    };

    if (w.fireMode === 'cone') {
      // Flechette shotgun cone!
      const angle = Math.atan2(ty - p.y, tx - p.x);
      const hitActors = new Set();
      this.emit({
        type: 'rangedAnim',
        attackerId: 'player',
        x1: p.x,
        y1: p.y,
        x2: tx,
        y2: ty,
        color: '#fb923c',
        fireMode: 'cone',
        damageType: w.damageType,
      });
      for (const actor of sec.enemies) {
        if (actor.hp <= 0 || actor.isAlly) continue;
        const ad = distEuclid(p.x, p.y, actor.x, actor.y);
        if (ad > (w.range || 5) + 0.5) continue;
        let diff = Math.abs(Math.atan2(actor.y - p.y, actor.x - p.x) - angle);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if (diff <= 0.58 && sec.visible[actor.y * sec.width + actor.x]) {
          hitActors.add(actor);
        }
      }
      if (hitActors.size === 0) {
        this.attackTile(tx, ty, w, true);
      } else {
        for (const a of hitActors) fireSingleAtActor(a, '[Flechette] ');
      }
    } else if (w.fireMode === 'pierce') {
      // Gauss Railgun / Neural Lance pierces every enemy along the line!
      const line = bresenhamLine(p.x, p.y, tx, ty);
      this.emit({
        type: 'rangedAnim',
        attackerId: 'player',
        x1: p.x,
        y1: p.y,
        x2: tx,
        y2: ty,
        color: w.damageType === 'neural' ? '#c084fc' : '#22d3ee',
        fireMode: 'pierce',
        damageType: w.damageType,
      });
      for (let i = 1; i < line.length; i++) {
        const pt = line[i];
        const tile = sec.tiles[pt.y * sec.width + pt.x];
        if (getTileInfo(tile).explosive || (w.destroyWalls && getTileInfo(tile).destructible)) {
          this.damageTile(pt.x, pt.y, 18);
        }
        const actor = this.getActorAt(pt.x, pt.y, sec);
        if (actor && actor !== p && !actor.isAlly) {
          fireSingleAtActor(actor, '[Pierce] ');
        }
      }
    } else {
      // Single / Burst / Smart
      const shots = w.fireMode === 'burst' ? w.shots || 3 : 1;
      const target = this.getActorAt(tx, ty, sec);
      const beamColor = w.damageType === 'electric' ? '#38bdf8' : w.damageType === 'thermal' ? '#fb923c' : smartCurve ? '#f472b6' : '#fbbf24';
      this.emit({
        type: 'rangedAnim',
        attackerId: 'player',
        x1: p.x,
        y1: p.y,
        x2: tx,
        y2: ty,
        color: beamColor,
        fireMode: w.fireMode,
        damageType: w.damageType,
        curved: smartCurve,
        shots,
      });

      if (target && target !== p) {
        for (let s = 0; s < shots; s++) {
          if (target.hp <= 0) break;
          fireSingleAtActor(target, shots > 1 ? `[Burst ${s + 1}] ` : '');
        }
      } else {
        this.attackTile(tx, ty, w, true);
      }
    }

    if (!options.freeAction) {
      const mult = this.hasSkill('gun_fu') ? 0.75 : 1.0;
      this.spendPlayerEnergy(Math.round(1000 * mult));
    }
    return true;
  }

  attackTile(tx, ty, weapon, freeAction = false) {
    const sec = this.currentSector;
    const tile = sec.tiles[ty * sec.width + tx];
    const info = getTileInfo(tile);
    if (!info.destructible) return false;
    this.damageTile(tx, ty, 15);
    if (!freeAction) this.spendPlayerEnergy(800);
    return true;
  }

  damageTile(x, y, dmg) {
    const sec = this.currentSector;
    const idx = y * sec.width + x;
    const tile = sec.tiles[idx];
    const info = getTileInfo(tile);
    if (!info.destructible) return;

    if (info.explosive === 'fuel') {
      sec.tiles[idx] = TILES.FIRE;
      sec.fireTurns[idx] = 8;
      this.triggerExplosion(x, y, 2, '4d6+8', 'thermal', 'Fuel Canister Detonates!');
      return;
    }
    if (info.explosive === 'cryo') {
      sec.tiles[idx] = TILES.WATER;
      this.triggerCryoBlast(x, y, 2);
      return;
    }
    if (dmg >= 10) {
      sec.tiles[idx] = TILES.RUBBLE;
      this.addLog(`${info.name} shatters into debris!`, 'info');
      this.emit({ type: 'shake', amount: 4 });
      this.emit({ type: 'sound', name: 'hit' });
    }
  }

  applyCombatResult(attacker, defender, weapon, res, prefix = '') {
    const isPlayerAtk = attacker === this.player;
    const isPlayerDef = defender === this.player;

    // Alert defender if attacked by player!
    if (isPlayerAtk && defender !== this.player && !defender.isAlly) {
      defender.alerted = true;
      defender.lastKnownTarget = { x: this.player.x, y: this.player.y };
    }

    if (!res.hit) {
      this.addLog(`${prefix}${attacker.name} misses ${defender.name} (DV ${res.targetDV}).`, 'miss');
      this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'DODGE', color: '#88aabb' });
      return;
    }

    if (res.glanced || res.penetrations <= 0) {
      this.addLog(`${prefix}${attacker.name}'s ${weapon.name} glances off ${defender.name}'s armor (PV ${res.totalPV} vs AV ${res.targetAV})!`, 'miss');
      this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'GLANCE', color: '#aabbcc' });
      this.emit({ type: 'sound', name: 'glance' });
      return;
    }

    // Apply damage through shield -> HP
    const dealt = this.applyDirectDamage(defender, res.damage, res.damageType, `${prefix}${attacker.name}`);
    this.emit({
      type: 'hitFlash',
      actorId: isPlayerDef ? 'player' : defender.uid,
      fromX: attacker.x,
      fromY: attacker.y,
      toX: defender.x,
      toY: defender.y,
      color: res.crit ? '#fbbf24' : res.damageType === 'electric' ? '#38bdf8' : res.damageType === 'thermal' ? '#fb923c' : '#ffffff',
      heavy: res.crit || res.penetrations >= 2,
    });
    const penTag = res.penetrations > 1 ? ` [${res.penetrations}x PEN!]` : '';
    const critTag = res.crit ? ' CRIT!' : '';
    this.addLog(
      `${prefix}${attacker.name} hits ${defender.name} with ${weapon.name} for ${dealt} ${res.damageType} dmg${penTag}${critTag}`,
      isPlayerAtk ? (res.crit ? 'crit' : 'combat') : 'danger'
    );
    this.emit({
      type: 'floatText',
      x: defender.x,
      y: defender.y,
      text: `${res.penetrations > 1 ? `${res.penetrations}x ` : ''}-${dealt}${res.crit ? '!' : ''}`,
      color: res.crit ? '#ffd700' : isPlayerDef ? '#ff3355' : '#00f5ff',
    });
    this.emit({ type: 'sound', name: res.crit ? 'crit' : 'hit' });
    if (res.crit || res.penetrations >= 3) this.emit({ type: 'shake', amount: 6 });

    // On-hit statuses & Armor Shred
    if (defender.hp > 0) {
      if (res.shredAV > 0) {
        defender.armorShredded = Math.min(8, (defender.armorShredded || 0) + res.shredAV);
        this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: `-${res.shredAV} AV`, color: '#ff9d00' });
      }
      if (res.damageType === 'acid') {
        defender.armorShredded = Math.min(8, (defender.armorShredded || 0) + 1);
      }
      if (res.bleedChance && this.rng.chance(res.bleedChance) && !defender.isRobotic) {
        defender.statuses.bleed = Math.max(defender.statuses.bleed || 0, 4);
      }
      if (res.burnChance && this.rng.chance(res.burnChance)) {
        defender.statuses.burn = Math.max(defender.statuses.burn || 0, 4);
      }
      if (res.empStunChance && (defender.isRobotic || defender.hasCyberware) && this.rng.chance(res.empStunChance)) {
        defender.statuses.empStun = Math.max(defender.statuses.empStun || 0, 2);
        this.addLog(`${defender.name} is EMP-STUNNED!`, 'info');
        this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'EMP STUN!', color: '#33bbff' });
      }
      // Conductive water electric arc!
      if (res.damageType === 'electric') {
        const sec = this.currentSector;
        if (sec.tiles[defender.y * sec.width + defender.x] === TILES.WATER) {
          this.conductWaterShock(defender.x, defender.y, Math.round(res.damage * 0.65), defender);
        }
      }
    }
  }

  applyDirectDamage(target, amount, damageType = 'kinetic', sourceLabel = '') {
    if (amount <= 0) return 0;
    let remaining = amount;

    // Neural attacks bypass shields? Actually EMP shreds shields faster!
    if (target.shield > 0 && damageType !== 'neural') {
      const shieldMult = damageType === 'electric' ? 1.5 : 1.0;
      const shieldAbsorb = Math.min(target.shield, Math.round(remaining * shieldMult));
      target.shield = Math.max(0, target.shield - shieldAbsorb);
      target.shieldDelay = 4;
      remaining = Math.max(0, remaining - Math.round(shieldAbsorb / shieldMult));

      // Reactive Shield Capacitor Charge for player!
      if (target === this.player && this.hasCyber('reactive_shield')) {
        target.capacitorCharge = Math.min(40, (target.capacitorCharge || 0) + Math.round(shieldAbsorb * 0.8));
      }
    }

    if (remaining > 0) {
      target.hp -= remaining;
      if (target === this.player && this.hasCyber('reactive_shield')) {
        target.capacitorCharge = Math.min(40, (target.capacitorCharge || 0) + Math.round(remaining * 0.5));
      }
    }

    // Check lethal damage
    if (target.hp <= 0) {
      if (target === this.player) {
        this.handlePlayerLethal(sourceLabel);
      } else {
        this.handleEnemyDeath(target);
      }
    }
    return amount;
  }

  handlePlayerLethal(sourceLabel) {
    const p = this.player;

    // 1. Chrono-Tether auto-rewind (Qud Precognition!)
    if (p.chronoAnchor) {
      this.addLog('CHRONO-TETHER TRIGGERED! Rewinding lethal timeline!', 'crit');
      this.rewindChronoAnchor();
      return;
    }

    // 2. Biomonitor Second Heart Auto-Defib!
    if (this.hasCyber('biomonitor') && !p.secondHeartUsedInSector) {
      p.secondHeartUsedInSector = true;
      p.hp = Math.max(15, Math.round(p.maxHp * 0.45));
      p.energy = 1000;
      this.addLog('SECOND HEART DEFIB ACTIVATED! Revived at 45% HP with kinetic shockwave!', 'crit');
      this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2, color: '#ff4466' });
      this.emit({ type: 'sound', name: 'emp' });
      for (const en of this.currentSector.enemies) {
        if (en.hp > 0 && !en.isAlly && distChebyshev(p.x, p.y, en.x, en.y) <= 2) {
          this.knockbackActor(en, Math.sign(en.x - p.x), Math.sign(en.y - p.y), 2);
        }
      }
      return;
    }

    // 3. Roleplay Mode Checkpoint Respawn vs Classic Permadeath
    if (this.mode === 'roleplay') {
      const loss = Math.min(p.eddies, Math.round(p.eddies * 0.15));
      p.eddies -= loss;
      this.addLog(`FLATLINED by ${sourceLabel || 'hostile fire'}! Trauma-Team extracted you to Rust Market (-${loss} Eddies).`, 'danger');
      this.enterSector(1, 1, 1);
      return;
    }

    p.hp = 0;
    this.gameOver = true;
    this.addLog(`=== FLATLINED === Killed by ${sourceLabel || 'lethal trauma'} on Turn ${this.turn}.`, 'danger');
    this.emit({ type: 'sound', name: 'death' });
  }

  handleEnemyDeath(enemy) {
    const p = this.player;
    const sec = this.currentSector;
    enemy.hp = 0;

    if (enemy.isAlly) {
      this.addLog(`Allied ${enemy.name} destroyed!`, 'warn');
      return;
    }

    p.kills++;
    const eddies = enemy.eddies || 22;
    p.eddies += eddies;
    const ammoDrop = this.rng.int(2, 5);
    p.ammo += ammoDrop;
    this.gainXP(enemy.xp || 38);
    this.addLog(`${enemy.name} neutralized! (+${enemy.xp} XP, +${eddies}€$, +${ammoDrop} Cells)`, 'kill');
    this.emit({ type: 'sound', name: 'kill' });
    this.emit({ type: 'deathBurst', x: enemy.x, y: enemy.y, color: enemy.color, isRobotic: enemy.isRobotic });

    // Loot drop
    if (enemy.isBoss || this.rng.chance(0.55)) {
      const drops = generateLootDrop(this.rng, Math.max(sec.tier, enemy.tier), enemy.isBoss);
      for (const it of drops) {
        sec.items.push({ x: enemy.x, y: enemy.y, item: it });
      }
      if (enemy.isBoss) {
        this.addLog(`BOSS LOOT DROPPED by ${enemy.name}!`, 'crit');
      }
    }

    // Contract progress
    this.updateContractsOnKill(enemy, sec.biomeId);

    if (enemy.isBoss) {
      p.bossesKilled.push(enemy.templateId);
      const dist = this.worldMap[this.currentWy][this.currentWx];
      dist.cleared = true;
    }

    if (enemy.isFinalBoss) {
      this.victory = true;
      this.addLog('=== APEX ARCHON TERMINATED! THE SPRAWL IS FREE! ===', 'crit');
      this.emit({ type: 'openModal', modal: 'victory' });
    }
  }

  gainXP(amount) {
    const p = this.player;
    p.xp += amount;
    while (p.xp >= p.nextXp) {
      p.xp -= p.nextXp;
      p.level++;
      p.nextXp = Math.round(p.nextXp * 1.48);
      p.statPoints += 2;
      p.skillPoints += 1;
      if (p.level % 2 === 0) {
        p.licenseCap += 1;
        this.addLog(`Neural maturity: +1 Cybernetic License Capacity!`, 'crit');
      }
      this.recalcPlayerStats(p, false);
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      this.addLog(`LEVEL UP! Reached Level ${p.level} (+2 Stat Pts, +1 Skill Pt). Press [P] to upgrade!`, 'crit');
      this.emit({ type: 'sound', name: 'levelup' });
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: `LVL ${p.level}!`, color: '#ffd700' });
      this.emit({ type: 'autosave' });
    }
  }

  // === ALL 14 CYBERNETIC ACTIVE ABILITIES ===

  useAbility(abilityId, tx = null, ty = null) {
    if (this.gameOver) return false;
    const p = this.player;
    const sec = this.currentSector;
    const ab = this.getPlayerAbilities().find((a) => a.id === abilityId);
    if (!ab) {
      this.addLog('Cybernetic ability not installed.', 'warn');
      return false;
    }

    // Special case: Chrono-Anchor second press rewinds immediately even while on cooldown!
    if (abilityId === 'chrono_anchor' && p.chronoAnchor) {
      this.rewindChronoAnchor();
      return true;
    }

    if ((p.cooldowns[abilityId] || 0) > 0) {
      this.addLog(`${ab.name} cooling down (${p.cooldowns[abilityId]} turns).`, 'warn');
      return false;
    }
    if (ab.ramCost > 0 && p.ram < ab.ramCost) {
      this.addLog(`Insufficient RAM for ${ab.name} (Need ${ab.ramCost}, have ${p.ram}).`, 'warn');
      return false;
    }

    const commitCost = () => {
      p.cooldowns[abilityId] = ab.cooldown;
      if (ab.ramCost) p.ram = Math.max(0, p.ram - ab.ramCost);
      if (ab.heatCost) this.addPlayerHeat(ab.heatCost);
      if (ab.energyCost > 0) this.spendPlayerEnergy(ab.energyCost);
      else this.updateFOV();
    };

    switch (abilityId) {
      case 'sandevistan_surge': {
        p.statuses.sandevistan = 5;
        this.addLog('SANDEVISTAN ENGAGED! Time dilates — 260 Quickness for 5 turns!', 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2, color: '#22d3ee' });
        this.emit({ type: 'sound', name: 'sandevistan' });
        commitCost();
        return true;
      }

      case 'apex_leap': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Apex Leap requires a hostile target within range 4.', 'warn');
          return false;
        }
        if (distChebyshev(p.x, p.y, target.x, target.y) > ab.range) {
          this.addLog('Target too far for Apex Leap (max 4 tiles).', 'warn');
          return false;
        }
        // Find free landing tile adjacent to target
        const landing = this.findAdjacentFreeTile(target.x, target.y, p.x, p.y);
        if (!landing) {
          this.addLog('No landing space next to target!', 'warn');
          return false;
        }
        this.afterimages.push({ x: p.x, y: p.y, alpha: 0.9, color: '#f472b6' });
        const leapFromX = p.x;
        const leapFromY = p.y;
        p.x = landing.x;
        p.y = landing.y;
        this.emit({ type: 'slide', actorId: 'player', fromX: leapFromX, fromY: leapFromY, toX: landing.x, toY: landing.y, duration: 0.16, arc: true });
        this.addLog(`APEX LEAP onto ${target.name}!`, 'crit');
        this.emit({ type: 'sound', name: 'slash' });
        const mantisW = CYBERNETICS.mantis_blades.passive.naturalWeapon;
        this.performPlayerMelee(target, { weaponOverride: mantisW, guaranteedCrit: true, bonusPV: 3, freeAction: true, skipOffhands: true });
        if (target.hp > 0) {
          this.performPlayerMelee(target, { weaponOverride: mantisW, guaranteedCrit: false, bonusPV: 2, freeAction: true, skipOffhands: true });
        }
        const killed = target.hp <= 0;
        commitCost();
        if (killed) {
          p.cooldowns[abilityId] = 0;
          this.addLog('EXECUTION! Apex Leap cooldown RESET!', 'crit');
        }
        return true;
      }

      case 'hack_burnout': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Select a visible hostile to run Synapse Burnout.', 'warn');
          return false;
        }
        if (distEuclid(p.x, p.y, target.x, target.y) > ab.range + 0.5) {
          this.addLog('Target outside Cyberdeck signal range.', 'warn');
          return false;
        }
        const intBonus = Math.max(0, statMod(this.getPlayerStat('INT'))) * 4 + (p.level - 1) * 3;
        const skillMult = this.hasSkill('net_breach') ? 1.3 : 1.0;
        const techMult = target.isRobotic || target.hasCyberware ? 1.5 : 1.0;
        const dmg = Math.round((this.rng.rollDice('3d6+8') + intBonus) * skillMult * techMult);
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: target.x, y2: target.y, color: '#39ff14', curved: true });
        this.emit({ type: 'sound', name: 'hack' });
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: `BURN -${dmg}`, color: '#39ff14' });
        this.addLog(`SYNAPSE BURNOUT fries ${target.name} for ${dmg} neural damage!`, 'crit');
        this.applyDirectDamage(target, dmg, 'neural', 'Synapse Burnout');
        if (target.hp <= 0) {
          // Neural detonation on kill!
          this.triggerExplosion(target.x, target.y, 1, '2d6+4', 'electric', 'Cyberware Overload!');
        }
        commitCost();
        return true;
      }

      case 'hack_hijack': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Select a hostile bot, turret, or cyborg to Hijack.', 'warn');
          return false;
        }
        if (target.isBoss) {
          this.addLog('Boss Black-ICE firewall blocks full Hijack — dealing heavy EMP Stun instead!', 'warn');
          target.statuses.empStun = 3;
          this.applyDirectDamage(target, 18, 'neural', 'Daemon Hijack');
          commitCost();
          return true;
        }
        target.faction = 'player';
        target.isAlly = true;
        target.color = '#39ff14';
        target.statuses.hacked = target.isRobotic ? 999 : 18;
        this.addLog(`DAEMON HIJACK SUCCESS! ${target.name} now fights for you!`, 'crit');
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: target.x, y2: target.y, color: '#39ff14', curved: true });
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: 'HIJACKED!', color: '#39ff14' });
        this.emit({ type: 'sound', name: 'hack' });
        commitCost();
        return true;
      }

      case 'hack_ping': {
        p.statuses.ping = 12;
        sec.explored.fill(1);
        this.addLog('SECTOR PING: Entire local subnet mapped — all hostiles, vaults & terminals revealed!', 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 6, color: '#39ff14' });
        this.emit({ type: 'sound', name: 'hack' });
        commitCost();
        return true;
      }

      case 'spider_flurry': {
        const adj = sec.enemies.filter((e) => e.hp > 0 && !e.isAlly && distChebyshev(p.x, p.y, e.x, e.y) <= 1);
        if (adj.length === 0) {
          this.addLog('No adjacent enemies for Quad Flurry!', 'warn');
          return false;
        }
        this.addLog(`SPIDER-RIG QUAD FLURRY hits ${adj.length} adjacent foes with all arms!`, 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 1, color: '#ff9d00' });
        for (const en of adj) {
          this.performPlayerMelee(en, { freeAction: true });
        }
        commitCost();
        return true;
      }

      case 'phase_cloak': {
        p.statuses.cloak = 8;
        this.addLog('PHASE-SHIFT CLOAK ACTIVE! You vanish into stealth (8 turns).', 'crit');
        this.emit({ type: 'sound', name: 'cloak' });
        commitCost();
        return true;
      }

      case 'deploy_gun_drone':
      case 'deploy_emp_beetle': {
        const activeDrones = sec.enemies.filter((e) => e.hp > 0 && e.isAlly && (e.templateId === 'gun_drone' || e.templateId === 'emp_beetle'));
        if (activeDrones.length >= 3) {
          this.addLog('Max 3 active fabricated drones already deployed in this sector!', 'warn');
          return false;
        }
        const dxTile = tx ?? p.x;
        const dyTile = ty ?? p.y;
        const spot = this.isWalkable(dxTile, dyTile, sec) && distChebyshev(p.x, p.y, dxTile, dyTile) <= ab.range
          ? { x: dxTile, y: dyTile }
          : this.findAdjacentFreeTile(p.x, p.y, p.x, p.y);
        if (!spot) {
          this.addLog('No free tile to fabricate drone.', 'warn');
          return false;
        }
        const dKey = abilityId === 'deploy_gun_drone' ? 'gun_drone' : 'emp_beetle';
        const tpl = ALLY_DRONES[dKey];
        const scale = 1 + (p.level - 1) * 0.2 + Math.max(0, statMod(this.getPlayerStat('INT'))) * 0.08;
        const drone = {
          ...tpl,
          uid: `ally_${dKey}_${Math.random().toString(36).slice(2, 7)}`,
          templateId: dKey,
          x: spot.x,
          y: spot.y,
          hp: Math.round(tpl.hp * scale),
          maxHp: Math.round(tpl.hp * scale),
          shield: 0,
          maxShield: 0,
          baseAV: tpl.av + Math.floor((p.level - 1) / 3),
          baseDV: tpl.dv,
          weapon: { ...tpl.weapon, pv: tpl.weapon.pv + Math.floor((p.level - 1) / 2) },
          armorShredded: 0,
          energy: 500,
          stats: { STR: 16, AGI: 18, WIL: 14 },
          statuses: {},
          getAV() { return Math.max(0, this.baseAV - this.armorShredded); },
          getDV() { return this.baseDV; },
        };
        sec.enemies.push(drone);
        this.addLog(`Fabricated ${drone.name} at (${spot.x}, ${spot.y})!`, 'crit');
        this.emit({ type: 'shockwave', x: spot.x, y: spot.y, radius: 1, color: tpl.color });
        this.emit({ type: 'sound', name: 'hack' });
        commitCost();
        return true;
      }

      case 'mag_grapple': {
        if (tx === null || ty === null || distChebyshev(p.x, p.y, tx, ty) > ab.range) {
          this.addLog('Select a target within 7 tiles for Mag-Grapple.', 'warn');
          return false;
        }
        const target = this.getActorAt(tx, ty, sec);
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: tx, y2: ty, color: '#ffd000' });
        this.emit({ type: 'sound', name: 'grapple' });

        if (target && target !== p) {
          // Yank enemy next to player + Stun 2 + Impact damage!
          const pullPos = this.findAdjacentFreeTile(p.x, p.y, target.x, target.y);
          if (pullPos) {
            target.x = pullPos.x;
            target.y = pullPos.y;
          }
          const dmg = this.rng.rollDice('2d6+4');
          target.statuses.empStun = Math.max(target.statuses.empStun || 0, 2);
          this.addLog(`MAG-GRAPPLE yanks ${target.name} into melee range (-${dmg} dmg, STUNNED 2t)!`, 'crit');
          this.applyDirectDamage(target, dmg, 'kinetic', 'Mag-Grapple');
          commitCost();
          return true;
        }

        // Zip player to target tile (or adjacent to targeted wall/pillar!)
        let dest = null;
        if (this.isWalkable(tx, ty, sec)) dest = { x: tx, y: ty };
        else dest = this.findAdjacentFreeTile(tx, ty, p.x, p.y);

        if (!dest) {
          this.addLog('Cannot zip to that location.', 'warn');
          return false;
        }
        this.afterimages.push({ x: p.x, y: p.y, alpha: 0.85, color: '#ffd000' });
        p.x = dest.x;
        p.y = dest.y;
        this.addLog(`Zipped across the battlefield via Mag-Grapple!`, 'info');
        commitCost();
        return true;
      }

      case 'rocket_slam': {
        if (tx === null || ty === null || distChebyshev(p.x, p.y, tx, ty) > ab.range) {
          this.addLog('Select a walkable landing tile within 5 tiles.', 'warn');
          return false;
        }
        if (!this.isWalkable(tx, ty, sec)) {
          this.addLog('Landing tile is blocked!', 'warn');
          return false;
        }
        this.afterimages.push({ x: p.x, y: p.y, alpha: 0.85, color: '#fb923c' });
        const jFromX = p.x;
        const jFromY = p.y;
        p.x = tx;
        p.y = ty;
        this.emit({ type: 'slide', actorId: 'player', fromX: jFromX, fromY: jFromY, toX: tx, toY: ty, duration: 0.2, arc: true });
        this.emit({ type: 'shockwave', x: tx, y: ty, radius: 2, color: '#ff6a00' });
        this.emit({ type: 'shake', amount: 8 });
        this.emit({ type: 'sound', name: 'explosion' });
        this.addLog('ROCKET SLAM! Kinetic shockwave rocks the area!', 'crit');
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          if (distChebyshev(tx, ty, en.x, en.y) <= 1) {
            const dmg = this.rng.rollDice('3d6+5');
            this.applyDirectDamage(en, dmg, 'kinetic', 'Rocket Slam');
            if (en.hp > 0) {
              this.knockbackActor(en, Math.sign(en.x - tx), Math.sign(en.y - ty), 2);
            }
          }
        }
        commitCost();
        return true;
      }

      case 'emp_nova': {
        const charge = p.capacitorCharge || 0;
        p.capacitorCharge = 0;
        const baseDmg = this.rng.rollDice('2d8+8') + charge;
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 3, color: '#33bbff' });
        this.emit({ type: 'shake', amount: 7 });
        this.emit({ type: 'sound', name: 'emp' });
        this.addLog(`EMP NOVA unleashed! (Capacitor Bonus +${charge}, Radius 3)`, 'crit');
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          if (distEuclid(p.x, p.y, en.x, en.y) <= 3.5) {
            const mult = en.isRobotic || en.hasCyberware ? 1.4 : 1.0;
            const d = Math.round(baseDmg * mult);
            en.statuses.empStun = Math.max(en.statuses.empStun || 0, 3);
            this.emit({ type: 'floatText', x: en.x, y: en.y, text: `EMP -${d}`, color: '#33bbff' });
            this.applyDirectDamage(en, d, 'electric', 'EMP Nova');
          }
        }
        commitCost();
        return true;
      }

      case 'multi_lock_salvo': {
        const w = p.equipment.ranged;
        if (!w) {
          this.addLog('Equip a ranged weapon to use Multi-Lock Salvo!', 'warn');
          return false;
        }
        const targets = this.getVisibleHostiles().filter((e) => distEuclid(p.x, p.y, e.x, e.y) <= (w.range || 9) + 1).slice(0, 3);
        if (targets.length === 0) {
          this.addLog('No visible hostiles in weapon range for Multi-Lock!', 'warn');
          return false;
        }
        this.addLog(`SMART-OPTICS MULTI-LOCK SALVO locks onto ${targets.length} targets!`, 'crit');
        for (const t of targets) {
          this.fireRangedAt(t.x, t.y, { freeAction: true, freeAmmo: false });
        }
        commitCost();
        return true;
      }

      case 'thermal_purge': {
        if (tx === null || ty === null) return false;
        const vented = Math.round(p.heat);
        p.heat = 0;
        p.statuses.overheat = 0;
        const angle = Math.atan2(ty - p.y, tx - p.x);
        const bonus = Math.round(vented * 0.45);
        this.addLog(`THERMAL PURGE! Vented ${vented} Heat as a molten plasma cone (+${bonus} dmg)!`, 'crit');
        this.emit({ type: 'sound', name: 'explosion' });
        this.emit({ type: 'shake', amount: 6 });

        for (let y = Math.max(1, p.y - 4); y <= Math.min(sec.height - 2, p.y + 4); y++) {
          for (let x = Math.max(1, p.x - 4); x <= Math.min(sec.width - 2, p.x + 4); x++) {
            if (x === p.x && y === p.y) continue;
            const d = distEuclid(p.x, p.y, x, y);
            if (d > 4.2) continue;
            let diff = Math.abs(Math.atan2(y - p.y, x - p.x) - angle);
            if (diff > Math.PI) diff = 2 * Math.PI - diff;
            if (diff <= 0.65 && hasLineOfSight(p.x, p.y, x, y, (ox, oy) => this.isOpaque(ox, oy, sec))) {
              if (sec.tiles[y * sec.width + x] === TILES.FLOOR) {
                sec.tiles[y * sec.width + x] = TILES.FIRE;
                sec.fireTurns[y * sec.width + x] = 6;
              }
              const actor = this.getActorAt(x, y, sec);
              if (actor && actor !== p && !actor.isAlly) {
                const dmg = this.rng.rollDice('2d8+6') + bonus;
                actor.armorShredded = Math.min(8, (actor.armorShredded || 0) + 2);
                actor.statuses.burn = 4;
                this.emit({ type: 'floatText', x, y, text: `PLASMA -${dmg}`, color: '#ff5500' });
                this.applyDirectDamage(actor, dmg, 'thermal', 'Plasma Vent');
              }
            }
          }
        }
        commitCost();
        return true;
      }

      case 'nanite_surge': {
        if (p.bits < 2) {
          this.addLog('Need 2 Tinker Bits to run Nanite Surge!', 'warn');
          return false;
        }
        p.bits -= 2;
        const heal = Math.round(p.maxHp * 0.35);
        p.hp = Math.min(p.maxHp, p.hp + heal);
        p.heat = Math.max(0, p.heat - 35);
        p.statuses.bleed = 0;
        p.statuses.burn = 0;
        p.armorShredded = 0;
        this.addLog(`NANITE SURGE: Restored +${heal} HP, purged statuses, cooled 35 Heat.`, 'heal');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: `+${heal} HP`, color: '#44ffaa' });
        this.emit({ type: 'sound', name: 'heal' });
        commitCost();
        return true;
      }

      case 'chrono_anchor': {
        p.chronoAnchor = {
          x: p.x,
          y: p.y,
          hp: p.hp,
          shield: p.shield,
          ammo: p.ammo,
          heat: p.heat,
          turnsLeft: 12,
          sectorKey: sec.key,
        };
        this.addLog('CHRONO-TETHER ANCHORED (12 turns). Trigger again or cheat death to REWIND!', 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2, color: '#e080ff' });
        this.emit({ type: 'sound', name: 'sandevistan' });
        commitCost();
        return true;
      }
    }
    return false;
  }

  rewindChronoAnchor() {
    const p = this.player;
    const anc = p.chronoAnchor;
    if (!anc) return;
    p.chronoAnchor = null;
    if (anc.sectorKey === this.currentSector.key) {
      p.x = anc.x;
      p.y = anc.y;
    }
    p.hp = Math.max(1, anc.hp);
    p.shield = anc.shield;
    p.ammo = anc.ammo;
    p.heat = anc.heat;
    p.statuses.bleed = 0;
    p.statuses.burn = 0;
    p.statuses.empStun = 0;
    this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 3, color: '#e080ff' });
    this.emit({ type: 'sound', name: 'sandevistan' });
    this.addLog('TIMELINE REWOUND to Chrono-Tether anchor!', 'crit');
    this.updateFOV();
  }

  // === EXPLOSIONS, CRYO, WATER CONDUCTION, HAZARDS ===

  triggerExplosion(cx, cy, radius, dice, dmgType, label) {
    const sec = this.currentSector;
    this.addLog(`${label} (Radius ${radius})`, 'danger');
    this.emit({ type: 'explosion', x: cx, y: cy, radius, color: dmgType === 'electric' ? '#33bbff' : '#ff6600' });
    this.emit({ type: 'shake', amount: 9 });
    this.emit({ type: 'sound', name: 'explosion' });

    for (let y = Math.max(1, cy - radius); y <= Math.min(sec.height - 2, cy + radius); y++) {
      for (let x = Math.max(1, cx - radius); x <= Math.min(sec.width - 2, cx + radius); x++) {
        if (distEuclid(cx, cy, x, y) > radius + 0.4) continue;
        const idx = y * sec.width + x;
        const tile = sec.tiles[idx];
        const info = getTileInfo(tile);

        if (x !== cx || y !== cy) {
          if (info.explosive) {
            this.damageTile(x, y, 20);
          } else if (info.destructible) {
            sec.tiles[idx] = TILES.RUBBLE;
          }
        }
        if (dmgType === 'thermal' && sec.tiles[idx] === TILES.FLOOR && this.rng.chance(0.5)) {
          sec.tiles[idx] = TILES.FIRE;
          sec.fireTurns[idx] = 6;
        }
        if (dmgType === 'acid' && sec.tiles[idx] === TILES.FLOOR && this.rng.chance(0.65)) {
          sec.tiles[idx] = TILES.ACID;
        }

        const actor = this.getActorAt(x, y, sec);
        if (actor) {
          const dmg = this.rng.rollDice(dice);
          this.emit({ type: 'floatText', x, y, text: `-${dmg}`, color: '#ff6600' });
          if (dmgType === 'electric' && (actor.isRobotic || actor.hasCyberware)) {
            actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 4);
          }
          if (dmgType === 'acid') {
            actor.armorShredded = Math.min(8, (actor.armorShredded || 0) + 3);
          }
          this.applyDirectDamage(actor, dmg, dmgType, label);
        }
      }
    }
  }

  triggerCryoBlast(cx, cy, radius) {
    const sec = this.currentSector;
    this.addLog('CRYO TANK RUPTURES! Freezing vapor coats the area!', 'info');
    this.emit({ type: 'shockwave', x: cx, y: cy, radius, color: '#00f5ff' });
    this.emit({ type: 'sound', name: 'emp' });

    for (let y = Math.max(1, cy - radius); y <= Math.min(sec.height - 2, cy + radius); y++) {
      for (let x = Math.max(1, cx - radius); x <= Math.min(sec.width - 2, cx + radius); x++) {
        if (distEuclid(cx, cy, x, y) > radius + 0.4) continue;
        const idx = y * sec.width + x;
        if (sec.tiles[idx] === TILES.FIRE) sec.tiles[idx] = TILES.WATER;
        const actor = this.getActorAt(x, y, sec);
        if (actor === this.player) {
          this.player.heat = 0;
          this.player.statuses.burn = 0;
          this.addLog('Cryo mist instantly cools your cybernetics to 0 Heat!', 'heal');
        } else if (actor) {
          actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 2);
          this.applyDirectDamage(actor, this.rng.rollDice('2d6+3'), 'electric', 'Cryo Blast');
        }
      }
    }
  }

  conductWaterShock(startX, startY, dmg, ignoreActor) {
    const sec = this.currentSector;
    const visited = new Set([`${startX},${startY}`]);
    const queue = [{ x: startX, y: startY }];
    let shocked = 0;
    while (queue.length > 0 && visited.size < 25) {
      const cur = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const k = `${nx},${ny}`;
        if (visited.has(k) || nx < 0 || nx >= sec.width || ny < 0 || ny >= sec.height) continue;
        if (sec.tiles[ny * sec.width + nx] === TILES.WATER) {
          visited.add(k);
          queue.push({ x: nx, y: ny });
          const act = this.getActorAt(nx, ny, sec);
          if (act && act !== ignoreActor && act.hp > 0) {
            shocked++;
            this.applyDirectDamage(act, dmg, 'electric', 'Electrified Coolant');
            this.emit({ type: 'floatText', x: nx, y: ny, text: `ARC -${dmg}`, color: '#33bbff' });
          }
        }
      }
    }
    if (shocked > 0) this.addLog(`Electricity arcs through the conductive pool hitting ${shocked} targets!`, 'crit');
  }

  applyTileHazard(actor, sec) {
    const t = sec.tiles[actor.y * sec.width + actor.x];
    if (t === TILES.FIRE) {
      if (actor === this.player && this.hasCyber('plasma_vent')) return;
      this.applyDirectDamage(actor, 5, 'thermal', 'Plasma Fire');
    } else if (t === TILES.ACID) {
      if (actor === this.player && this.hasCyber('thruster_legs')) return;
      actor.armorShredded = Math.min(8, (actor.armorShredded || 0) + 1);
      this.applyDirectDamage(actor, 4, 'acid', 'Corrosive Acid');
    } else if (t === TILES.LASER_GATE) {
      if (actor === this.player && this.player.statuses.cloak > 0) return;
      this.addLog(`${actor.name} trips a Security Laser Grid!`, 'danger');
      this.applyDirectDamage(actor, 10, 'thermal', 'Laser Grid');
    }
  }

  knockbackActor(actor, dx, dy, steps) {
    if (actor.immobile || (dx === 0 && dy === 0)) return;
    const sec = this.currentSector;
    for (let i = 0; i < steps; i++) {
      const nx = actor.x + dx;
      const ny = actor.y + dy;
      if (this.isWalkable(nx, ny, sec)) {
        actor.x = nx;
        actor.y = ny;
      } else {
        // Wall slam crush bonus!
        const slam = 14;
        this.addLog(`${actor.name} slams into a wall for +${slam} crush damage!`, 'crit');
        this.applyDirectDamage(actor, slam, 'kinetic', 'Wall Slam');
        break;
      }
    }
  }

  findAdjacentFreeTile(cx, cy, preferX, preferY) {
    const sec = this.currentSector;
    let best = null;
    let bestDist = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.isWalkable(nx, ny, sec)) continue;
        const d = distEuclid(nx, ny, preferX, preferY);
        if (d < bestDist) {
          bestDist = d;
          best = { x: nx, y: ny };
        }
      }
    }
    return best;
  }

  // === TERMINALS & LOOT CHESTS ===

  hackTerminal(x, y) {
    const sec = this.currentSector;
    const p = this.player;
    sec.tiles[y * sec.width + x] = TILES.TERMINAL_HACKED;
    p.terminalsHacked++;

    // Disable all laser gates in sector & stun all turrets!
    let lasersDisabled = 0;
    for (let i = 0; i < sec.tiles.length; i++) {
      if (sec.tiles[i] === TILES.LASER_GATE) {
        sec.tiles[i] = TILES.FLOOR;
        lasersDisabled++;
      }
    }
    let turretsFried = 0;
    for (const en of sec.enemies) {
      if (en.templateId === 'auto_turret' && !en.isAlly) {
        en.statuses.empStun = 12;
        turretsFried++;
      }
    }

    const eddies = 35 + sec.tier * 25 + this.rng.int(0, 30);
    const bits = 2 + sec.tier;
    p.eddies += eddies;
    p.bits += bits;
    this.gainXP(45 + sec.tier * 15);
    this.addLog(`TERMINAL BREACHED! +${eddies}€$, +${bits} Tinker Bits. Disabled ${lasersDisabled} laser gates & fried ${turretsFried} turrets!`, 'crit');
    this.emit({ type: 'sound', name: 'hack' });
    this.emit({ type: 'floatText', x, y, text: 'BREACHED!', color: '#39ff14' });

    for (const c of this.contracts) {
      if (!c.completed && c.type === 'hack_terminal') {
        c.progress++;
        if (c.progress >= c.required) {
          c.completed = true;
          this.addLog(`CONTRACT COMPLETE: "${c.title}"! Claim reward in Contracts [J].`, 'crit');
        }
      }
    }

    this.spendPlayerEnergy(600);
    return true;
  }

  openChest(x, y) {
    const sec = this.currentSector;
    sec.tiles[y * sec.width + x] = TILES.CHEST_OPEN;
    const count = this.rng.int(1, 2);
    const lootNames = [];
    for (let i = 0; i < count; i++) {
      const drops = generateLootDrop(this.rng, sec.tier + (this.rng.chance(0.35) ? 1 : 0), false);
      for (const it of drops) {
        this.addItemToInventory(this.player, it);
        lootNames.push(it.name);
      }
    }
    const eddies = 20 + sec.tier * 20;
    this.player.eddies += eddies;
    this.addLog(`Looted Cyber-Stash: ${lootNames.join(', ')} (+${eddies}€$)!`, 'loot');
    this.emit({ type: 'sound', name: 'loot' });
    this.emit({ type: 'floatText', x, y, text: 'LOOT!', color: '#ffb800' });
    this.spendPlayerEnergy(500);
    return true;
  }

  // === INVENTORY, EQUIPMENT, CONSUMABLES, CYBERNETICS, TINKERING ===

  ensureInventoryGridSlots(p = this.player) {
    const used = new Set();
    for (const it of p.inventory) {
      if (Number.isInteger(it.gridSlot) && it.gridSlot >= 0 && !used.has(it.gridSlot)) {
        used.add(it.gridSlot);
      } else {
        it.gridSlot = null;
      }
    }
    let next = 0;
    for (const it of p.inventory) {
      if (it.gridSlot === null || it.gridSlot === undefined) {
        while (used.has(next)) next++;
        it.gridSlot = next;
        used.add(next);
      }
    }
  }

  findFreeGridSlot(p = this.player, preferred = null) {
    this.ensureInventoryGridSlots(p);
    const used = new Set(p.inventory.map((i) => i.gridSlot));
    if (Number.isInteger(preferred) && preferred >= 0 && !used.has(preferred)) {
      return preferred;
    }
    let idx = 0;
    while (used.has(idx)) idx++;
    return idx;
  }

  moveInventoryItemToGridSlot(uid, targetSlot) {
    if (!Number.isInteger(targetSlot) || targetSlot < 0) return false;
    const p = this.player;
    this.ensureInventoryGridSlots(p);
    const item = p.inventory.find((i) => i.uid === uid);
    if (!item) return false;
    if (item.gridSlot === targetSlot) return true;

    const occupant = p.inventory.find((i) => i.gridSlot === targetSlot && i.uid !== uid);
    const oldSlot = item.gridSlot;
    item.gridSlot = targetSlot;
    if (occupant) {
      occupant.gridSlot = oldSlot;
    }
    return true;
  }

  sortInventoryGrid(p = this.player) {
    const kindRank = { cybernetic: 0, melee: 1, ranged: 2, armor: 3, consumable: 4 };
    const rarRank = { legendary: 0, epic: 1, rare: 2, uncommon: 3, common: 4 };
    p.inventory.sort((a, b) => {
      const ka = kindRank[a.kind] ?? 9;
      const kb = kindRank[b.kind] ?? 9;
      if (ka !== kb) return ka - kb;
      const ra = rarRank[a.rarity] ?? 5;
      const rb = rarRank[b.rarity] ?? 5;
      if (ra !== rb) return ra - rb;
      if ((b.value || 0) !== (a.value || 0)) return (b.value || 0) - (a.value || 0);
      return (a.name || '').localeCompare(b.name || '');
    });
    let cybIdx = 0;
    p.inventory.forEach((it, idx) => {
      it.gridSlot = idx;
      if (it.kind === 'cybernetic') {
        it.chromeTraySlot = cybIdx++;
      }
    });
    return true;
  }

  getSalvageableJunk(p = this.player) {
    return p.inventory.filter(
      (it) =>
        ['melee', 'ranged', 'armor'].includes(it.kind) &&
        it.rarity === 'common' &&
        (!it.mods || it.mods.length === 0)
    );
  }

  salvageJunkItems() {
    const junk = this.getSalvageableJunk(this.player);
    if (junk.length === 0) {
      this.addLog('No unmodded Scrap (Common) gear to bulk-salvage.', 'info');
      return { count: 0, totalBits: 0 };
    }
    const beforeBits = this.player.bits;
    for (const it of junk) {
      this.salvageItem(it.uid);
    }
    const totalBits = this.player.bits - beforeBits;
    this.addLog(`BULK SALVAGE: Dismantled ${junk.length} Scrap items into +${totalBits} Tinker Bits!`, 'loot');
    return { count: junk.length, totalBits };
  }

  getFloorItemsUnderPlayer() {
    const sec = this.currentSector;
    if (!sec) return [];
    return sec.items.filter((it) => it.x === this.player.x && it.y === this.player.y);
  }

  quickHeal() {
    if (this.gameOver) return false;
    const p = this.player;
    const maxdoc = p.inventory.find((i) => i.kind === 'consumable' && i.subtype === 'heal');
    if (maxdoc) {
      return this.useConsumable(maxdoc.uid);
    }
    if (this.hasCyber('autodoc_rig') && (p.cooldowns.nanite_surge || 0) === 0 && p.bits >= 2) {
      return this.useAbility('nanite_surge');
    }
    this.addLog('No MaxDoc Injector available (visit Kestrel Arms or press [R] out of combat to Rest).', 'warn');
    return false;
  }

  addItemToInventory(p, item, preferredSlot = null) {
    if (!item) return;
    if (item.stackable) {
      const existing = p.inventory.find((i) => i.id === item.id && i.stackable);
      if (existing) {
        existing.count = (existing.count || 1) + (item.count || 1);
        return;
      }
    }
    item.gridSlot = this.findFreeGridSlot(p, preferredSlot);
    p.inventory.push(item);
  }

  isEquipmentSlotValidForItem(item, slot) {
    if (!item || !slot) return false;
    if (item.kind === 'melee') {
      if (slot === 'mainHand' || slot === 'offHand') return true;
      if (slot === 'extraHandL' || slot === 'extraHandR') return this.hasCyber('spider_rig');
      return false;
    }
    if (item.kind === 'ranged') return slot === 'ranged';
    if (item.kind === 'armor') return slot === (item.slot || 'body');
    return false;
  }

  equipItem(uid, targetSlot = null) {
    const p = this.player;
    const idx = p.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = p.inventory[idx];

    let slot = targetSlot;
    if (!slot) {
      if (item.kind === 'melee') {
        if (!p.equipment.mainHand) slot = 'mainHand';
        else if (!p.equipment.offHand) slot = 'offHand';
        else if (this.hasCyber('spider_rig') && !p.equipment.extraHandL) slot = 'extraHandL';
        else if (this.hasCyber('spider_rig') && !p.equipment.extraHandR) slot = 'extraHandR';
        else slot = 'mainHand';
      } else if (item.kind === 'ranged') {
        slot = 'ranged';
      } else if (item.kind === 'armor') {
        slot = item.slot || 'body';
      } else {
        return false;
      }
    }

    if ((slot === 'extraHandL' || slot === 'extraHandR') && !this.hasCyber('spider_rig')) {
      this.addLog('Requires Arasaka Spider-Rig cybernetic to use Extra Servo-Arms!', 'warn');
      return false;
    }
    if (!this.isEquipmentSlotValidForItem(item, slot)) {
      this.addLog(`${item.name} cannot be equipped into ${slot}.`, 'warn');
      return false;
    }

    const vacatedGridSlot = item.gridSlot;
    p.inventory.splice(idx, 1);
    const prev = p.equipment[slot];
    delete item.gridSlot;
    p.equipment[slot] = item;
    if (prev) {
      prev.gridSlot = this.findFreeGridSlot(p, vacatedGridSlot);
      p.inventory.push(prev);
    }

    this.recalcPlayerStats(p, false);
    this.addLog(`Equipped ${item.name} in ${slot}.`, 'info');
    this.emit({ type: 'sound', name: 'equip' });
    return true;
  }

  swapEquippedSlots(slotA, slotB) {
    const p = this.player;
    if (slotA === slotB) return false;
    const meleeSlots = ['mainHand', 'offHand', ...(this.hasCyber('spider_rig') ? ['extraHandL', 'extraHandR'] : [])];
    if (!meleeSlots.includes(slotA) || !meleeSlots.includes(slotB)) return false;
    const tmp = p.equipment[slotA];
    p.equipment[slotA] = p.equipment[slotB];
    p.equipment[slotB] = tmp;
    this.recalcPlayerStats(p, false);
    this.emit({ type: 'sound', name: 'equip' });
    return true;
  }

  unequipSlot(slot, targetGridSlot = null) {
    const p = this.player;
    const item = p.equipment[slot];
    if (!item) return false;
    p.equipment[slot] = null;
    if (Number.isInteger(targetGridSlot) && targetGridSlot >= 0) {
      const occupant = p.inventory.find((i) => i.gridSlot === targetGridSlot);
      if (occupant && this.isEquipmentSlotValidForItem(occupant, slot)) {
        // Direct drag-swap between equipped slot and compatible grid item!
        const occIdx = p.inventory.indexOf(occupant);
        p.inventory.splice(occIdx, 1);
        delete occupant.gridSlot;
        p.equipment[slot] = occupant;
        item.gridSlot = targetGridSlot;
        p.inventory.push(item);
        this.recalcPlayerStats(p, false);
        this.addLog(`Swapped ${item.name} with ${occupant.name}.`, 'info');
        this.emit({ type: 'sound', name: 'equip' });
        return true;
      }
    }
    item.gridSlot = this.findFreeGridSlot(p, targetGridSlot);
    p.inventory.push(item);
    this.recalcPlayerStats(p, false);
    this.addLog(`Unequipped ${item.name}.`, 'info');
    return true;
  }

  useConsumable(uid, tx = null, ty = null) {
    const p = this.player;
    const idx = p.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = p.inventory[idx];
    if (item.kind !== 'consumable') return false;

    const consumeOne = () => {
      if (item.count && item.count > 1) item.count--;
      else p.inventory.splice(idx, 1);
    };

    switch (item.subtype) {
      case 'heal': {
        const amt = Math.round(p.maxHp * (item.healPct || 0.45)) + (item.healFlat || 15);
        p.hp = Math.min(p.maxHp, p.hp + amt);
        p.statuses.bleed = 0;
        this.addLog(`Injected ${item.name}: +${amt} HP!`, 'heal');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: `+${amt} HP`, color: '#39ff14' });
        this.emit({ type: 'sound', name: 'heal' });
        consumeOne();
        this.spendPlayerEnergy(600);
        return true;
      }
      case 'coolant': {
        p.heat = Math.max(0, p.heat - 60);
        p.statuses.overheat = 0;
        p.ram = Math.min(p.maxRam, p.ram + 8);
        this.addLog(`Used ${item.name}: -60 Heat, +8 RAM!`, 'heal');
        this.emit({ type: 'sound', name: 'heal' });
        consumeOne();
        this.spendPlayerEnergy(400);
        return true;
      }
      case 'stim': {
        p.statuses.stim = 10;
        this.addLog(`Kereznikov Stim injected! +45 Quickness, +2 PV for 10 turns!`, 'crit');
        this.emit({ type: 'sound', name: 'sandevistan' });
        consumeOne();
        this.spendPlayerEnergy(400);
        return true;
      }
      case 'ammo': {
        p.ammo += item.amount || 18;
        this.addLog(`Loaded +${item.amount || 18} Energy Cells.`, 'loot');
        consumeOne();
        return true;
      }
      case 'license': {
        p.licenseCap += 1;
        this.addLog(`CREDIT WEDGE CONSUMED! Cybernetic License Capacity increased to ${this.getLicenseCap()}!`, 'crit');
        this.emit({ type: 'sound', name: 'levelup' });
        consumeOne();
        return true;
      }
      case 'grenade': {
        if (tx === null || ty === null) return false;
        if (distEuclid(p.x, p.y, tx, ty) > (item.range || 7) + 0.5) {
          this.addLog('Target out of throw range!', 'warn');
          return false;
        }
        const dmgType = item.grenadeType === 'emp' ? 'electric' : item.grenadeType === 'acid' ? 'acid' : 'thermal';
        consumeOne();
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: tx, y2: ty, color: item.color, curved: true });
        this.triggerExplosion(tx, ty, item.radius || 2, item.damage || '3d6+6', dmgType, item.name);
        this.spendPlayerEnergy(800);
        return true;
      }
    }
    return false;
  }

  canInstallCyberneticsHere() {
    return this.currentSector.safe || this.hasCyber('autodoc_rig');
  }

  installCybernetic(uid, targetSlot = null) {
    const p = this.player;
    if (!this.canInstallCyberneticsHere()) {
      this.addLog('Need Doc Vex Ripperdoc Clinic in Rust Market (or Portable Auto-Doc implant) to install chrome!', 'warn');
      return false;
    }
    const idx = p.inventory.findIndex((i) => i.uid === uid && i.kind === 'cybernetic');
    if (idx === -1) return false;
    const item = p.inventory[idx];
    const def = CYBERNETICS[item.cyberId];
    if (!def) return false;

    if (targetSlot && targetSlot !== def.slot) {
      this.addLog(`${def.name} requires the [${def.slot.toUpperCase()}] socket (not ${targetSlot.toUpperCase()})!`, 'warn');
      return false;
    }

    const existingId = p.cybernetics[def.slot];
    const existingCost = existingId ? CYBERNETICS[existingId].licenseCost : 0;
    const projectedUsed = this.getLicenseUsed(p) - existingCost + def.licenseCost;
    if (projectedUsed > this.getLicenseCap(p)) {
      this.addLog(`Insufficient Cyber-License Capacity! Need ${projectedUsed}/${this.getLicenseCap(p)}. Loot Credit Wedges or level up!`, 'warn');
      return false;
    }

    const vacatedGridSlot = item.gridSlot;
    p.inventory.splice(idx, 1);
    if (existingId) {
      // Return previous cybernetic cleanly to inventory (and unequip extra hands if removing spider_rig)
      if (existingId === 'spider_rig') {
        this.unequipSlot('extraHandL');
        this.unequipSlot('extraHandR');
      }
      this.addItemToInventory(p, createCyberneticItem(existingId), vacatedGridSlot);
    }

    p.cybernetics[def.slot] = def.id;
    this.recalcPlayerStats(p, false);
    if (def.passive?.maxShield) p.shield = p.maxShield;
    if (def.passive?.maxRam) p.ram = p.maxRam;
    if (this.currentSector.safe) {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.ram = p.maxRam;
    }
    this.addLog(`CHROME INSTALLED: ${def.name} wired into [${def.slot.toUpperCase()}]!`, 'crit');
    this.emit({ type: 'sound', name: 'levelup' });
    this.emit({ type: 'autosave' });
    return true;
  }

  removeCybernetic(slot, targetGridSlot = null) {
    const p = this.player;
    if (!this.canInstallCyberneticsHere()) {
      this.addLog('Visit Doc Vex (or install Portable Auto-Doc) to remove chrome.', 'warn');
      return false;
    }
    const existingId = p.cybernetics[slot];
    if (!existingId) return false;
    if (existingId === 'spider_rig') {
      this.unequipSlot('extraHandL');
      this.unequipSlot('extraHandR');
    }
    p.cybernetics[slot] = null;
    this.addItemToInventory(p, createCyberneticItem(existingId), targetGridSlot);
    this.recalcPlayerStats(p, false);
    this.addLog(`Removed ${CYBERNETICS[existingId].name} and stored in backpack.`, 'info');
    this.emit({ type: 'sound', name: 'equip' });
    return true;
  }

  salvageItem(uid) {
    const p = this.player;
    const idx = p.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = p.inventory[idx];
    let yieldBits = getSalvageYield(item);
    let bonus = 0;
    if (this.hasCyber('autodoc_rig')) bonus += 0.5;
    if (this.hasSkill('tinker_craft')) bonus += 0.4;
    yieldBits = Math.max(1, Math.round(yieldBits * (1 + bonus)));
    p.inventory.splice(idx, 1);
    p.bits += yieldBits;
    this.addLog(`Salvaged ${item.name} into +${yieldBits} Tinker Bits.`, 'loot');
    this.emit({ type: 'sound', name: 'equip' });
    return true;
  }

  modItem(uid, modId) {
    const p = this.player;
    const mod = WEAPON_MODS.find((m) => m.id === modId);
    if (!mod) return false;
    if (p.bits < mod.bitCost) {
      this.addLog(`Need ${mod.bitCost} Tinker Bits (have ${p.bits}). Salvage loot to get Bits!`, 'warn');
      return false;
    }
    const allItems = [...Object.values(p.equipment).filter(Boolean), ...p.inventory];
    const item = allItems.find((i) => i.uid === uid);
    if (!item) return false;
    const validTarget =
      (mod.target === 'weapon' && (item.kind === 'melee' || item.kind === 'ranged')) ||
      mod.target === item.kind;
    if (!validTarget) {
      this.addLog(`${mod.name} cannot be applied to ${item.name}.`, 'warn');
      return false;
    }
    const maxSlots = (item.maxMods || 1) + (this.hasSkill('tinker_craft') ? 1 : 0);
    if ((item.mods?.length || 0) >= maxSlots) {
      this.addLog(`${item.name} has no free Mod Sockets (${maxSlots} max).`, 'warn');
      return false;
    }
    item.maxMods = maxSlots;
    if (!applyModToItem(item, mod)) {
      this.addLog(`Mod already installed on ${item.name}.`, 'warn');
      return false;
    }
    p.bits -= mod.bitCost;
    this.recalcPlayerStats(p, false);
    this.addLog(`TINKERED: Installed ${mod.name} onto ${item.name}!`, 'crit');
    this.emit({ type: 'sound', name: 'levelup' });
    return true;
  }

  // === SHOPS, CONTRACTS, LEVELING ===

  generateShopStock(level = 1) {
    const tier = clamp(Math.ceil(level / 2), 1, 5);
    const items = [];
    for (let i = 0; i < 4; i++) items.push(generateEquipment(this.rng, tier));
    items.push(createConsumable('maxdoc'));
    items.push(createConsumable('coolant'));
    items.push(createConsumable('stim'));
    items.push(createConsumable('frag_grenade'));
    items.push(createConsumable('emp_grenade'));
    items.push(createConsumable('ammo_pack'));
    items.push(createConsumable('license_wedge'));
    return items;
  }

  generateRipperStock() {
    // Doc Vex stocks ALL 14 cybernetics (sorted by tier) plus License Wedges so any build is reachable!
    return CYBERNETIC_LIST.slice()
      .sort((a, b) => a.tier - b.tier)
      .map((c) => createCyberneticItem(c.id));
  }

  getBuyPrice(item) {
    const egoDiscount = clamp(statMod(this.getPlayerStat('EGO')) * 0.04, -0.15, 0.25);
    return Math.max(10, Math.round((item.value || 40) * (1 - egoDiscount)));
  }

  getSellPrice(item) {
    return Math.max(5, Math.round((item.value || 30) * 0.45));
  }

  buyFromStock(stockList, uid) {
    const idx = stockList.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = stockList[idx];
    const price = this.getBuyPrice(item);
    if (this.player.eddies < price) {
      this.addLog(`Not enough Eddies (Need ${price}€$, have ${this.player.eddies}€$).`, 'warn');
      return false;
    }
    this.player.eddies -= price;
    if (item.kind === 'consumable') {
      this.addItemToInventory(this.player, createConsumable(item.id));
    } else {
      stockList.splice(idx, 1);
      this.addItemToInventory(this.player, item);
    }
    this.addLog(`Purchased ${item.name} for ${price}€$.`, 'loot');
    this.emit({ type: 'sound', name: 'loot' });
    return true;
  }

  sellItem(uid) {
    const idx = this.player.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = this.player.inventory[idx];
    const price = this.getSellPrice(item);
    if (item.count && item.count > 1) item.count--;
    else this.player.inventory.splice(idx, 1);
    this.player.eddies += price;
    this.addLog(`Sold ${item.name} for +${price}€$.`, 'loot');
    this.emit({ type: 'sound', name: 'loot' });
    return true;
  }

  updateContractsOnKill(enemy, biomeId) {
    for (const c of this.contracts) {
      if (c.completed) continue;
      if (c.type === 'kill_biome' && c.targetBiome === biomeId) {
        c.progress++;
      } else if (c.type === 'kill_enemy' && c.targetEnemyId === enemy.templateId) {
        c.progress++;
      }
      if (c.progress >= c.required) {
        c.completed = true;
        this.addLog(`CONTRACT COMPLETE: "${c.title}"! Claim reward in Contracts [J].`, 'crit');
      }
    }
  }

  claimContract(contractId) {
    const c = this.contracts.find((ct) => ct.id === contractId);
    if (!c || !c.completed || c.claimed) return false;
    c.claimed = true;
    const p = this.player;
    p.eddies += c.rewardEddies || 0;
    p.bits += c.rewardBits || 0;
    if (c.rewardXp) this.gainXP(c.rewardXp);
    if (c.rewardLicense) {
      p.licenseCap += 1;
      this.addLog('Contract Bonus: +1 Cybernetic License Capacity!', 'crit');
    }
    if (c.rewardCybernetic) {
      const cyb = this.rng.pick(CYBERNETIC_LIST);
      this.addItemToInventory(p, createCyberneticItem(cyb.id));
      this.addLog(`Contract Bonus Chrome: ${cyb.name}!`, 'loot');
    }
    if (c.rewardRep) {
      for (const [f, val] of Object.entries(c.rewardRep)) {
        this.factions[f] = (this.factions[f] || 0) + val;
      }
    }
    this.addLog(`Claimed contract "${c.title}": +${c.rewardEddies}€$, +${c.rewardBits} Bits!`, 'crit');
    this.emit({ type: 'sound', name: 'levelup' });
    return true;
  }

  spendStatPoint(statKey) {
    const p = this.player;
    if (p.statPoints <= 0 || !(statKey in p.stats)) return false;
    p.statPoints--;
    p.stats[statKey]++;
    this.recalcPlayerStats(p, false);
    this.addLog(`Upgraded ${statKey} to ${p.stats[statKey]}!`, 'info');
    return true;
  }

  unlockSkill(skillId) {
    const p = this.player;
    const sk = SKILLS.find((s) => s.id === skillId);
    if (!sk || p.skills.includes(skillId) || p.skillPoints < sk.cost) return false;
    p.skillPoints -= sk.cost;
    p.skills.push(skillId);
    this.recalcPlayerStats(p, false);
    this.addLog(`Unlocked Skill: ${sk.name}!`, 'crit');
    this.emit({ type: 'sound', name: 'levelup' });
    return true;
  }

  // === ENEMY & ALLIED DRONE AI ===

  takeActorTurn(actor) {
    const sec = this.currentSector;

    // Tick actor statuses
    if (actor.statuses.bleed > 0) {
      actor.statuses.bleed--;
      this.applyDirectDamage(actor, 3, 'monomolecular', 'Bleed');
      if (actor.hp <= 0) return;
    }
    if (actor.statuses.burn > 0) {
      actor.statuses.burn--;
      this.applyDirectDamage(actor, 4, 'thermal', 'Burn');
      if (actor.hp <= 0) return;
    }
    if (actor.statuses.hacked > 0 && actor.statuses.hacked < 900) {
      actor.statuses.hacked--;
      if (actor.statuses.hacked === 0) {
        actor.isAlly = false;
        actor.faction = 'omnicorp';
        this.addLog(`${actor.name} broke free from Daemon Hijack!`, 'warn');
      }
    }

    // Shield regen for shielded enemies
    if (actor.maxShield > 0) {
      if (actor.shieldDelay > 0) actor.shieldDelay--;
      else if (actor.shield < actor.maxShield) actor.shield = Math.min(actor.maxShield, actor.shield + 3);
    }

    this.applyTileHazard(actor, sec);
    if (actor.hp <= 0) return;

    if (actor.statuses.empStun > 0) {
      actor.statuses.empStun--;
      return;
    }

    // Find best hostile target (supports emergent inter-faction combat + allied drones!)
    const target = this.findTargetForActor(actor);
    if (!target) {
      // Allied drones follow the player when idle
      if (actor.isAlly && !actor.immobile && distChebyshev(actor.x, actor.y, this.player.x, this.player.y) > 2) {
        this.stepActorToward(actor, this.player.x, this.player.y);
      } else if (!actor.isAlly && !actor.immobile && actor.alerted && actor.lastKnownTarget) {
        // Alerted enemies pursue last known target location (e.g. around corners or after cloak)
        if (actor.x === actor.lastKnownTarget.x && actor.y === actor.lastKnownTarget.y) {
          actor.lastKnownTarget = null;
          actor.alerted = false;
        } else {
          this.stepActorToward(actor, actor.lastKnownTarget.x, actor.lastKnownTarget.y);
        }
      }
      return;
    }

    const d = distEuclid(actor.x, actor.y, target.x, target.y);
    const hasLOS = hasLineOfSight(actor.x, actor.y, target.x, target.y, (x, y) => this.isOpaque(x, y, sec));

    // EMP Kamikaze Beetle detonates adjacent to target!
    if (actor.ai === 'ally_kamikaze') {
      if (d <= 1.6) {
        this.addLog(`${actor.name} DETONATES EMP CORE!`, 'crit');
        actor.hp = 0;
        this.triggerExplosion(actor.x, actor.y, 2, '3d6+6', 'electric', 'EMP Beetle');
        return;
      }
      this.stepActorToward(actor, target.x, target.y);
      return;
    }

    // Melee strike if adjacent
    if (d <= 1.5) {
      const res = resolveAttack({ rng: this.rng, attacker: actor, defender: target, weapon: actor.weapon, isRanged: false });
      this.emit({
        type: 'meleeAnim',
        attackerId: actor.uid,
        targetId: target === this.player ? 'player' : target.uid,
        fromX: actor.x,
        fromY: actor.y,
        toX: target.x,
        toY: target.y,
        color: actor.color,
        crit: res.crit,
        hit: res.hit && !res.glanced,
        style: actor.isBoss ? 'heavy' : 'slash',
      });
      this.applyCombatResult(actor, target, actor.weapon, res);
      return;
    }

    // Ranged / Hacker / Turret / Boss fire
    const canShoot = (actor.range || 1) > 1 && d <= actor.range + 0.5 && hasLOS;
    if (canShoot) {
      if (actor.ai === 'hacker' && target === this.player && this.rng.chance(0.45)) {
        this.addPlayerHeat(12);
        this.addLog(`${actor.name} runs OVERHEAT daemon on your chrome (+12 Heat)!`, 'danger');
      }
      this.emit({
        type: 'rangedAnim',
        attackerId: actor.uid,
        x1: actor.x,
        y1: actor.y,
        x2: target.x,
        y2: target.y,
        color: actor.color,
        fireMode: actor.ai === 'hacker' ? 'hack' : 'single',
        damageType: actor.weapon?.damageType || 'kinetic',
      });
      this.emit({ type: 'sound', name: actor.ai === 'hacker' ? 'hack' : 'laser' });
      const res = resolveAttack({ rng: this.rng, attacker: actor, defender: target, weapon: actor.weapon, isRanged: true });
      this.applyCombatResult(actor, target, actor.weapon, res);
      return;
    }

    // Move toward target if not immobile
    if (!actor.immobile) {
      this.stepActorToward(actor, target.x, target.y);
    }
  }

  findTargetForActor(actor) {
    const sec = this.currentSector;
    const candidates = [];

    // Check player as candidate if actor is hostile to player
    if (!actor.isAlly && areFactionsHostile(actor.faction, 'player', this.factions)) {
      const p = this.player;
      const d = distEuclid(actor.x, actor.y, p.x, p.y);
      const isCloaked = (p.statuses.cloak || 0) > 0;
      const canSeePlayer =
        !isCloaked &&
        d <= 12 &&
        hasLineOfSight(actor.x, actor.y, p.x, p.y, (x, y) => this.isOpaque(x, y, sec));
      if (canSeePlayer) {
        actor.alerted = true;
        actor.lastKnownTarget = { x: p.x, y: p.y };
        candidates.push({ target: p, dist: d });
      }
    }

    // Check other NPCs / drones
    for (const other of sec.enemies) {
      if (other === actor || other.hp <= 0) continue;
      const hostile = actor.isAlly
        ? !other.isAlly && this.isHostileToPlayer(other)
        : other.isAlly || areFactionsHostile(actor.faction, other.faction, this.factions);
      if (!hostile) continue;
      const d = distEuclid(actor.x, actor.y, other.x, other.y);
      if (d <= 10 && hasLineOfSight(actor.x, actor.y, other.x, other.y, (x, y) => this.isOpaque(x, y, sec))) {
        candidates.push({ target: other, dist: d });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0].target;
  }

  stepActorToward(actor, gx, gy) {
    const sec = this.currentSector;
    const path = findPath(
      actor.x,
      actor.y,
      gx,
      gy,
      sec.width,
      sec.height,
      (x, y) => {
        const t = sec.tiles[y * sec.width + x];
        const info = getTileInfo(t);
        if (!info.walkable) return Infinity;
        if (this.getActorAt(x, y, sec)) return 8;
        return info.cost || 1;
      },
      120
    );
    if (path && path.length > 0) {
      const next = path[0];
      if (sec.tiles[next.y * sec.width + next.x] === TILES.DOOR_CLOSED) {
        sec.tiles[next.y * sec.width + next.x] = TILES.DOOR_OPEN;
        return;
      }
      if (this.isWalkable(next.x, next.y, sec)) {
        const ax = actor.x;
        const ay = actor.y;
        actor.x = next.x;
        actor.y = next.y;
        this.emit({ type: 'slide', actorId: actor.uid, fromX: ax, fromY: ay, toX: next.x, toY: next.y, duration: 0.1 });
      }
    }
  }

  // === SAVE / LOAD ===

  serialize() {
    const sectorsObj = {};
    for (const [k, s] of Object.entries(this.sectors)) {
      sectorsObj[k] = {
        ...s,
        tiles: Array.from(s.tiles),
        explored: Array.from(s.explored),
        visible: Array.from(s.visible),
        fireTurns: Array.from(s.fireTurns),
      };
    }
    return JSON.stringify({
      version: 1,
      seed: this.seed,
      mode: this.mode,
      turn: this.turn,
      worldTime: this.worldTime,
      gameOver: this.gameOver,
      victory: this.victory,
      currentWx: this.currentWx,
      currentWy: this.currentWy,
      currentDepth: this.currentDepth,
      worldMap: this.worldMap,
      factions: this.factions,
      player: this.player,
      settings: this.settings,
      contracts: this.contracts,
      shopStock: this.shopStock,
      ripperStock: this.ripperStock,
      log: this.log.slice(-60),
      sectors: sectorsObj,
    });
  }

  static deserialize(jsonStr) {
    const data = JSON.parse(jsonStr);
    const g = Object.create(Game.prototype);
    g.seed = data.seed;
    g.rng = new RNG(data.seed + data.turn);
    g.mode = data.mode || 'roleplay';
    g.turn = data.turn || 0;
    g.worldTime = data.worldTime || 0;
    g.gameOver = !!data.gameOver;
    g.victory = !!data.victory;
    g.currentWx = data.currentWx;
    g.currentWy = data.currentWy;
    g.currentDepth = data.currentDepth;
    g.worldMap = data.worldMap;
    g.factions = data.factions;
    g.player = data.player;
    g.settings = data.settings || { autoPickup: 'consumables' };
    g.contracts = data.contracts || [];
    g.shopStock = data.shopStock || [];
    g.ripperStock = data.ripperStock || [];
    g.log = data.log || [];
    g.events = [];
    g.afterimages = [];
    g.sectors = {};

    for (const [k, s] of Object.entries(data.sectors)) {
      const restoredEnemies = (s.enemies || []).map((e) => ({
        ...e,
        getAV() { return Math.max(0, this.baseAV - (this.armorShredded || 0)); },
        getDV() { return this.statuses?.empStun > 0 ? Math.max(2, this.baseDV - 5) : this.baseDV; },
      }));
      g.sectors[k] = {
        ...s,
        tiles: new Uint8Array(s.tiles),
        explored: new Uint8Array(s.explored),
        visible: new Uint8Array(s.visible),
        fireTurns: new Uint8Array(s.fireTurns),
        enemies: restoredEnemies,
      };
    }

    g.attachPlayerMethods(g.player);
    g.ensureInventoryGridSlots(g.player);
    g.recalcPlayerStats(g.player, false);
    g.updateFOV();
    return g;
  }
}
