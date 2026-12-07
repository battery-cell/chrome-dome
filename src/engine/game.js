// Core Turn-Based Strategy / Roguelike Game Simulation Engine

import { RNG, clamp, distChebyshev, distEuclid } from './rng.js';
import { computeFOV, bresenhamLine, hasLineOfSight } from './fov.js';
import { findPath, findAutoExploreStep } from './pathfinding.js';
import { resolveAttack, statMod } from './combat.js';
import {
  CYBERNETICS,
  CYBERNETIC_LIST,
  CYBER_SLOT_COUNTS,
  TOTAL_CYBER_SLOTS,
  createEmptyCybernetics,
  normalizeCybernetics,
  getInstalledCyberIds,
  parseCyberSlotRef,
  createCyberneticItem,
} from '../data/cybernetics.js';
import {
  MELEE_TEMPLATES,
  RANGED_TEMPLATES,
  ARMOR_TEMPLATES,
  WEAPON_MODS,
  createConsumable,
  createValuable,
  createWeaponModItem,
  generateEquipment,
  generateLootDrop,
  applyModToItem,
  getItemGridDims,
} from '../data/items.js';
import { ALLY_DRONES } from '../data/enemies.js';
import { FACTIONS, areFactionsHostile } from '../data/factions.js';
import { ARCHETYPES, PERKS, getTraitById, resolveTraitIds } from '../data/classes.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT, MISSION_TYPE_META, createWorldMap, generateContracts, generateRepeatableContract, getBuildingProfile, getLayerName } from '../data/world.js';
import { NPC_DEFINITIONS, getNpcById, getNpcScheduleEntry, formatCityTime, getGuardProfile } from '../data/npcs.js';
import { TILES, getTileInfo } from '../world/tiles.js';
import {
  generateSector,
  sectorKey,
  instantiateEnemy,
  GATE_MID_X,
  GATE_MID_Y,
  SECTOR_WIDTH,
  SECTOR_HEIGHT,
} from '../world/mapgen.js';

export const INV_GRID_COLS = 10;
export const INV_GRID_ROWS = 7;

export class Game {
  constructor(options = {}) {
    this.seed = options.seed ?? Math.floor(Math.random() * 1e9);
    this.rng = new RNG(this.seed);
    this.mode = options.mode || 'roleplay'; // 'classic' (permadeath) or 'roleplay' (hub respawn)
    this.turn = 0;
    this.worldTime = 0;
    this.cityMinutes = options.startMinutes ?? 9 * 60; // Day 1, 09:00 Morning
    this.activeNpcId = null;
    this.activeGuardUid = null;
    this.activeVendorId = null;
    this.activeElevatorId = null;
    this.elevatorState = null; // Live wait-inside-cab state machine
    this.unlockedFloors = {}; // "wx,wy" -> max unlocked depth (default 2)
    this.buildingBribed = {}; // "wx,wy" -> true when entrance guard bribed (disables FL-02 lasers)
    this.gameOver = false;
    this.victory = false;
    this.deathCause = null;
    this.deathDetail = null;
    this.log = [];
    this.events = []; // Consumed by renderer/audio
    this.afterimages = []; // For Sandevistan & Dash trail visuals
    this.rtBullets = []; // Live real-time physical projectiles
    this.rtTickAccum = 0; // 1.0s tactical RPG heartbeat accumulator
    this.rtTime = 0;
    this.settings = {
      autoPickup: options.autoPickup || 'consumables', // 'off' | 'consumables' | 'all'
    };

    this.worldMap = createWorldMap();
    this.sectors = {}; // sectorKey -> sector object
    this.factions = {};
    for (const f of Object.values(FACTIONS)) {
      if (f.id !== 'player') this.factions[f.id] = f.initialRep ?? -200;
    }

    const initialTraits = options.traitIds ?? options.perkIds ?? (options.perkId ? [options.perkId] : ['chrome_affinity', 'scavenger_eye']);
    this.player = this.createPlayer(options.archetypeId || 'samurai', initialTraits, options.name || 'V-RUNNER');
    this.contracts = generateContracts(this.rng, 1);
    this.vendorStocks = this.generateAllVendorStocks(1);
    this.shopStock = this.vendorStocks.kestrel_arms || this.generateShopStock(1);
    this.ripperStock = this.generateRipperStock();

    // Start on Rust Market Street Boulevard (wx=1, wy=1, Layer 1)
    this.currentWx = 1;
    this.currentWy = 1;
    this.currentDepth = 1;
    this.enterSector(1, 1, 1);

    this.addLog('=== CHROME // SPRAWL MEGACITY ONLINE ===', 'system');
    this.addLog(`Welcome to RUST MARKET BOULEVARD, ${this.player.name}. Walk through any N/S/E/W Street Gate to explore adjacent city blocks, ride lifts between layers, or bump/press [E] to talk to NPCs.`, 'info');
  }

  createPlayer(archetypeId, traitInput, name) {
    const arch = ARCHETYPES.find((a) => a.id === archetypeId) || ARCHETYPES[0];
    const traitIds = resolveTraitIds(traitInput);
    const traitDefs = traitIds.map((id) => getTraitById(id)).filter(Boolean);

    const stats = {
      STR: arch.stats.STR || 14,
      AGI: arch.stats.AGI || 14,
      TOU: arch.stats.TOU || 14,
      INT: arch.stats.INT || 14,
    };
    let bonusEddies = 0;
    let bonusAmmo = 0;
    let bonusQuickness = 0;
    let bonusMaxHeat = 0;
    const startMods = [];

    for (const tr of traitDefs) {
      const eff = tr.effect || {};
      if (eff.stats) {
        for (const [k, v] of Object.entries(eff.stats)) {
          if (k in stats) stats[k] += v;
        }
      }
      if (eff.rep) {
        for (const [k, v] of Object.entries(eff.rep)) {
          this.factions[k] = (this.factions[k] || 0) + v;
        }
      }
      if (eff.eddies) bonusEddies += eff.eddies;
      if (eff.ammo) bonusAmmo += eff.ammo;
      if (eff.quickness) bonusQuickness += eff.quickness;
      if (eff.maxHeat) bonusMaxHeat += eff.maxHeat;
      if (eff.startMod) startMods.push(eff.startMod);
    }

    const p = {
      name,
      archetypeId: arch.id,
      archetypeName: arch.name,
      traits: traitIds,
      perkId: traitIds[0] || null,
      perkName: traitDefs.length ? traitDefs.map((t) => t.name).join(', ') : 'Baseline Human',
      x: 0,
      y: 0,
      fx: 0.5,
      fy: 0.5,
      aimAngle: 0,
      isMoving: false,
      walkCycle: 0,
      facingX: 1,
      rtFireCd: 0,
      rtMeleeCd: 0,
      rtDashCd: 0,
      rtDashTimer: 0,
      rtDashDx: 0,
      rtDashDy: 0,
      rtInvuln: 0,
      rtBurstQueue: [],
      level: 1,
      xp: 0,
      nextXp: 340,
      statPoints: 0,
      stats,
      eddies: Math.max(0, 75 + bonusEddies),
      ammo: Math.max(0, 32 + bonusAmmo),
      baseQuickness: 100 + bonusQuickness,
      baseMaxHeat: Math.max(60, 100 + bonusMaxHeat),
      baseHeatCool: 2,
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
      cybernetics: createEmptyCybernetics(),
      inventory: [],
      cooldowns: {}, // abilityId -> turns
      statuses: {},  // bleed, burn, empStun, overheat, torpor, sandevistan, cloak, stim, ping
      headBlown: false,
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

    // Install starting cybernetic into slot 0 of its body part
    if (arch.startCybernetic && CYBERNETICS[arch.startCybernetic]) {
      const def = CYBERNETICS[arch.startCybernetic];
      p.cybernetics[def.slot][0] = def.id;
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

    // Starting Weapon Mod items granted by Traits
    for (const modId of startMods) {
      const mItem = createWeaponModItem(modId);
      if (mItem) this.addItemToInventory(p, mItem);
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
    p.getStat = (k) => this.getPlayerStat(k, p);
  }

  // === DERIVED PLAYER STATS ===

  getInstalledCyberDefs(p = this.player) {
    return getInstalledCyberIds(p.cybernetics)
      .map((id) => CYBERNETICS[id])
      .filter(Boolean);
  }

  hasCyber(id, p = this.player) {
    return getInstalledCyberIds(p.cybernetics).includes(id);
  }

  hasAnyCyberdeck(p = this.player) {
    return this.getInstalledCyberDefs(p).some((c) => c.id === 'cyberdeck' || c.passive?.isCyberdeck);
  }

  isNeutralOrAlliedWith(factionId) {
    if (!factionId || factionId === 'player') return true;
    const rep = this.factions?.[factionId] ?? (factionId === 'free_runners' ? 300 : -250);
    return rep >= 0;
  }

  triggerRipperClinicLockdown(sec = this.currentSector) {
    if (!sec || !Array.isArray(sec.ripperClinicDoors) || sec.ripperClinicDoors.length === 0) return;
    // Only lock down if a living ripperdoc is actually in this sector
    const ripper = (sec.npcs || []).find((n) => n.role === 'ripperdoc' && !n.dead && (n.hp ?? 1) > 0);
    if (!ripper) return;
    sec.clinicLockdownTimer = 8;
    if (!sec.clinicLocked) {
      sec.clinicLocked = true;
      for (const door of sec.ripperClinicDoors) {
        if (door.x >= 0 && door.x < sec.width && door.y >= 0 && door.y < sec.height) {
          sec.tiles[door.y * sec.width + door.x] = TILES.DOOR_LOCKED;
        }
      }
      ripper.speechText = 'Fighting outside! Clinic blast doors SEALED until it\'s over!';
      ripper.speechTimer = 4.2;
      this.addLog(`RIPPERDOC LOCKDOWN: ${ripper.name} sealed the clinic blast doors until the fighting stops!`, 'warn');
      this.emit({ type: 'sound', name: 'door' });
      this.updateFOV();
    }
  }

  unlockRipperClinic(sec = this.currentSector) {
    if (!sec || !sec.clinicLocked) return;
    sec.clinicLocked = false;
    sec.clinicLockdownTimer = 0;
    for (const door of sec.ripperClinicDoors || []) {
      if (door.x >= 0 && door.x < sec.width && door.y >= 0 && door.y < sec.height) {
        if (sec.tiles[door.y * sec.width + door.x] === TILES.DOOR_LOCKED) {
          sec.tiles[door.y * sec.width + door.x] = TILES.DOOR_OPEN;
        }
      }
    }
    const ripper = (sec.npcs || []).find((n) => n.role === 'ripperdoc' && !n.dead && (n.hp ?? 1) > 0);
    if (ripper) {
      ripper.speechText = 'Shooting\'s over? Alright, clinic doors open again.';
      ripper.speechTimer = 3.2;
    }
    this.addLog('Combat cleared — Ripperdoc clinic blast doors unsealed!', 'heal');
    this.emit({ type: 'sound', name: 'door' });
    this.updateFOV();
  }

  updateRipperClinicLockdown(sec = this.currentSector, dt = 1) {
    if (!sec || !sec.clinicLocked) return;
    const fightingActive = (sec.enemies || []).some((e) => e.hp > 0 && this.isHostileToPlayer(e) && e.alerted);
    if (fightingActive) {
      sec.clinicLockdownTimer = Math.max(sec.clinicLockdownTimer || 0, 4);
      return;
    }
    sec.clinicLockdownTimer = Math.max(0, (sec.clinicLockdownTimer || 0) - dt);
    if (sec.clinicLockdownTimer <= 0) {
      this.unlockRipperClinic(sec);
    }
  }

  provokeFaction(factionId, victim = null, isKill = false) {
    if (!factionId || factionId === 'player') return;
    const curRep = this.factions[factionId] ?? (factionId === 'free_runners' ? 300 : -250);
    const wasPeaceful = curRep >= 0;
    const drop = isKill ? 180 : 120;
    const nextRep = wasPeaceful ? Math.min(-50, curRep - drop) : curRep - (isKill ? 35 : 15);
    this.factions[factionId] = Math.max(-1000, nextRep);

    const facName = FACTIONS[factionId]?.name || factionId.toUpperCase();
    if (wasPeaceful) {
      this.addLog(`FACTION PROVOKED! ${facName} turns HOSTILE (${this.factions[factionId]} Rep) — nearby members open fire!`, 'danger');
      this.emit({ type: 'sound', name: 'guard_bark' });
      this.emit({ type: 'shake', amount: 2.0 });
    }

    const sec = this.currentSector;
    if (!sec) return;
    const p = this.player;

    // Alert every enemy of that faction in this sector immediately
    for (const en of sec.enemies || []) {
      if (en.hp > 0 && en.faction === factionId && !en.isAlly) {
        en.alerted = true;
        en.lastKnownTarget = { x: p.x, y: p.y };
      }
    }

    // Convert armed non-ripperdoc NPCs of that faction in this sector into live combatants!
    if (Array.isArray(sec.npcs)) {
      for (let i = sec.npcs.length - 1; i >= 0; i--) {
        const npc = sec.npcs[i];
        if (!npc || npc.dead || npc.role === 'ripperdoc' || npc.nonCombatant) continue;
        if (npc.faction !== factionId) continue;
        // Convert this faction NPC into a live hostile enemy right where they stand!
        const tplId = npc.combatTemplate || (factionId === 'omnicorp' ? 'corp_enforcer' : factionId === 'syndicate' ? 'street_ronin' : factionId === 'rogue_ai' ? 'net_witch' : 'scav_gunner');
        const fighter = instantiateEnemy(tplId, npc.x, npc.y, Math.max(1, sec.depth || 1), this.rng);
        fighter.name = npc.name;
        fighter.faction = factionId;
        fighter.color = npc.color || fighter.color;
        fighter.fx = npc.fx ?? npc.x + 0.5;
        fighter.fy = npc.fy ?? npc.y + 0.5;
        fighter.hp = Math.min(fighter.maxHp, npc.hp > 0 ? npc.hp : fighter.maxHp);
        fighter.alerted = true;
        fighter.lastKnownTarget = { x: p.x, y: p.y };
        sec.enemies.push(fighter);
        sec.npcs.splice(i, 1);
      }
    }

    // Fighting erupted — Ripperdocs immediately seal their clinics!
    this.triggerRipperClinicLockdown(sec);
  }

  handleNpcDeath(npc, creditedToPlayer = false) {
    if (!npc || npc.dead) return;
    const sec = this.currentSector;
    npc.dead = true;
    npc.hp = 0;

    this.spawnGoreSplatter(npc.x, npc.y, {
      intensity: 'death',
      isRobotic: false,
      fx: npc.fx,
      fy: npc.fy,
    });
    this.emit({ type: 'sound', name: 'gore', delay: 0.02 });
    this.emit({ type: 'deathBurst', x: npc.x, y: npc.y, color: npc.color || '#ff3355', isRobotic: false });

    if (sec?.npcs) {
      sec.npcs = sec.npcs.filter((n) => n !== npc && n.uid !== npc.uid);
    }

    if (npc.missionRole === 'rescue') {
      const m = this.contracts?.find((c) => c.id === npc.missionId);
      if (m && !m.completed && !m.failed) {
        m.failed = true;
        this.addLog(`MISSION FAILED: Captive ${npc.name} was killed before extraction!`, 'danger');
        this.emit({ type: 'floatText', x: npc.x, y: npc.y, text: 'MISSION FAILED!', color: '#ff1f44' });
      }
      return;
    }

    if (npc.role === 'ripperdoc') {
      // Venerated by the whole Sprawl: killing a Ripperdoc costs -250 Rep with EVERY faction!
      for (const fid of Object.keys(this.factions)) {
        this.factions[fid] = Math.max(-1000, (this.factions[fid] || 0) - 250);
      }
      this.addLog(`SACRILEGE! You killed ${npc.name}, a venerated Ripperdoc — EVERY faction in the Sprawl turns against you (-250 Global Rep)!`, 'danger');
      this.emit({ type: 'floatText', x: npc.x, y: npc.y, text: '-250 ALL FACTIONS!', color: '#ff1f44' });
      this.emit({ type: 'shake', amount: 4.0 });
      this.emit({ type: 'sound', name: 'overheat' });
      if (sec) {
        sec.items.push({ x: npc.x, y: npc.y, item: createConsumable('maxdoc') });
      }
      // Nearby factions in this sector also aggro immediately!
      if (sec?.controllingFaction) {
        this.provokeFaction(sec.controllingFaction, npc, true);
      }
      return;
    }

    if (creditedToPlayer && npc.faction) {
      this.provokeFaction(npc.faction, npc, true);
    }
  }

  getInstalledCyberCount(id, p = this.player) {
    return getInstalledCyberIds(p.cybernetics).filter((cid) => cid === id).length;
  }

  getCyberSlotsUsed(p = this.player) {
    return getInstalledCyberIds(p.cybernetics).length;
  }

  getCyberSlotsTotal() {
    return TOTAL_CYBER_SLOTS;
  }

  getPlayerTraits(p = this.player) {
    if (!p) return [];
    const ids = Array.isArray(p.traits) ? p.traits : p.perkId ? resolveTraitIds([p.perkId]) : [];
    return ids.map((id) => getTraitById(id)).filter(Boolean);
  }

  hasTrait(id, p = this.player) {
    if (!p) return false;
    const ids = Array.isArray(p.traits) ? p.traits : p.perkId ? resolveTraitIds([p.perkId]) : [];
    return ids.includes(id);
  }

  // Strictly 2 Heat/s natural unupgradable dissipation + installed Cyberware ONLY!
  getPlayerHeatCoolRate(p = this.player) {
    if (!p) return 2;
    let coolRate = 2;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.heatCool) coolRate += cyb.passive.heatCool;
    }
    const hs = this.getPlayerHeatState(p);
    // Internal Coolant's Thermal Governor keeps full cooling even when Overheated!
    const hasGovernor = this.hasCyber('internal_coolant', p);
    if (!hasGovernor && coolRate > 0) {
      coolRate = Math.max(0.5, Math.round(coolRate * hs.coolMult * 2) / 2);
    }
    return coolRate;
  }

  getPlayerStat(statKey, p = this.player) {
    let val = p.stats[statKey] || 14;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.stats?.[statKey]) val += cyb.passive.stats[statKey];
    }
    for (const eq of Object.values(p.equipment)) {
      if (!eq) continue;
      if (statKey === 'INT' && eq.intBonus) val += eq.intBonus;
    }
    return val;
  }

  // TOU (Toughness) provides % Damage Resistance (2% per point above 10, up to 45%)
  getPlayerResistance(p = this.player) {
    if (!p) return 0;
    const tou = this.getPlayerStat('TOU', p);
    return clamp(Math.max(0, (tou - 10) * 2), 0, 45);
  }

  getPlayerAV(p = this.player) {
    const tou = this.getPlayerStat('TOU', p);
    let av = 1 + Math.max(0, Math.floor((tou - 14) / 3));
    for (const eq of Object.values(p.equipment)) {
      if (eq && eq.kind === 'armor') av += eq.av || 0;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.av) av += cyb.passive.av;
    }
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.av) av += tr.effect.av;
    }
    if ((p.statuses?.berserk || 0) > 0) av += 5;
    if ((p.statuses?.ballisticLock || 0) > 0) av += 6;
    return Math.max(0, av - (p.armorShredded || 0));
  }

  isPlayerOverheated(p = this.player) {
    if (!p) return false;
    return (p.statuses?.overheat || 0) > 0 || (p.maxHeat > 0 && p.heat >= p.maxHeat);
  }

  getPlayerHeatState(p = this.player) {
    if (!p) {
      return {
        ratio: 0, tier: 'nominal', label: 'NOMINAL', color: '#38bdf8',
        overheated: false, inTorpor: false, qnPenalty: 0,
        pvBonus: 0, moveMult: 1, cdMult: 1, damageMult: 1, coolMult: 1,
      };
    }
    const maxH = Math.max(1, p.maxHeat || 100);
    const ratio = clamp((p.heat || 0) / maxH, 0, 1);
    const overheated = (p.statuses?.overheat || 0) > 0 || ratio >= 1;
    const inTorpor = (p.statuses?.torpor || 0) > 0;

    let tier = 'nominal';
    let label = 'NOMINAL';
    let color = '#38bdf8';
    let qnPenalty = 0;
    let pvBonus = 0;
    let moveMult = 1.0;
    let cdMult = 1.0;
    let damageMult = 1.0;
    let coolMult = 1.0;

    if (overheated) {
      tier = 'overheat';
      label = 'OVERHEAT!';
      color = '#ff1f44';
      qnPenalty = 35;
      pvBonus = 0;
      moveMult = 0.72;
      cdMult = 1.4;
      damageMult = 0.85;
      coolMult = 0.5;
    } else if (ratio >= 0.7) {
      tier = 'critical';
      label = 'CRITICAL';
      color = '#ff4d2e';
      qnPenalty = 25;
      pvBonus = 1;
      moveMult = 0.8;
      cdMult = 1.28;
      damageMult = 0.92;
      coolMult = 0.85;
    } else if (ratio >= 0.4) {
      tier = 'warm';
      label = 'WARM';
      color = '#f5b82e';
      qnPenalty = 10;
      pvBonus = 1;
      moveMult = 0.92;
      cdMult = 1.12;
      damageMult = 1.0;
      coolMult = 1.0;
    }

    // Thermal Overclocking Qud trait: turn WARM / CRITICAL heat into lethal overclocked edge!
    if (this.hasTrait('thermal_overclock', p) && (tier === 'warm' || tier === 'critical')) {
      pvBonus += 2;
      damageMult = 1.25;
      moveMult = 1.0;
    }

    if (inTorpor) {
      qnPenalty = Math.max(qnPenalty, 55);
      moveMult = Math.min(moveMult, 0.55);
      cdMult = Math.max(cdMult, 1.65);
      damageMult = Math.min(damageMult, 0.75);
    }

    return {
      ratio,
      tier,
      label,
      color,
      overheated,
      inTorpor,
      qnPenalty,
      pvBonus,
      moveMult,
      cdMult,
      damageMult,
      coolMult,
    };
  }

  getPlayerQuickness(p = this.player) {
    const hs = this.getPlayerHeatState(p);
    if (p.statuses.sandevistan > 0 && !hs.inTorpor && !hs.overheated) return 260;
    let qn = p.baseQuickness + statMod(this.getPlayerStat('AGI', p)) * 5;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.quickness) qn += cyb.passive.quickness;
    }
    if (p.statuses.stim > 0) qn += 45;
    if (this.hasCyber('biomonitor', p) && p.hp <= p.maxHp * 0.5) qn += 40;
    qn = Math.max(45, qn - hs.qnPenalty);
    return qn;
  }

  getPlayerMoveSpeed(p = this.player) {
    let ms = 100 + statMod(this.getPlayerStat('AGI', p)) * 5;
    for (const eq of Object.values(p.equipment)) {
      if (eq?.moveSpeed) ms += eq.moveSpeed;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.moveSpeed) ms += cyb.passive.moveSpeed;
    }
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.moveSpeed) ms += tr.effect.moveSpeed;
    }
    ms = Math.max(45, Math.round(ms * this.getPlayerHeatState(p).moveMult));
    return ms;
  }

  getPlayerFOVRadius(p = this.player) {
    let r = 10;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.fovBonus) r += cyb.passive.fovBonus;
    }
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.fovBonus) r += tr.effect.fovBonus;
    }
    return Math.max(4, r);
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

  /**
   * Smart real-time cursor target resolver for Cyberware abilities.
   * Snaps enemy abilities to the hostile nearest the cursor, clamps tile jumps/spawns to range,
   * and computes live cone angles for directional exhaust/whip abilities.
   */
  resolveSmartAbilityTarget(ab, aimWorldX, aimWorldY) {
    const p = this.player;
    const sec = this.currentSector;
    if (!ab || !p || !sec) return { x: p?.x ?? 0, y: p?.y ?? 0, valid: false, mode: 'self' };

    const pfx = Number.isFinite(p.fx) ? p.fx : p.x + 0.5;
    const pfy = Number.isFinite(p.fy) ? p.fy : p.y + 0.5;
    const ax = Number.isFinite(aimWorldX) ? aimWorldX : pfx + Math.cos(p.aimAngle || 0) * 3;
    const ay = Number.isFinite(aimWorldY) ? aimWorldY : pfy + Math.sin(p.aimAngle || 0) * 3;
    const range = ab.range || 6;

    if (ab.targetMode === 'self' || (ab.id === 'chrono_anchor' && p.chronoAnchor)) {
      return { x: p.x, y: p.y, valid: true, mode: 'self' };
    }

    if (ab.targetMode === 'cone') {
      const angle = Math.atan2(ay - pfy, ax - pfx);
      const tx = clamp(Math.round(p.x + Math.cos(angle) * range), 1, sec.width - 2);
      const ty = clamp(Math.round(p.y + Math.sin(angle) * range), 1, sec.height - 2);
      return {
        x: tx,
        y: ty,
        angle,
        coneHalfAngle: ab.coneHalfAngle || 0.7,
        valid: true,
        mode: 'cone',
      };
    }

    const findBestEnemyInRange = (maxCursorDist = Infinity) => {
      let best = null;
      let bestScore = Infinity;
      for (const en of sec.enemies || []) {
        if (en.hp <= 0 || en.isAlly) continue;
        if (distChebyshev(p.x, p.y, en.x, en.y) > range) continue;
        const idx = en.y * sec.width + en.x;
        if (sec.visible[idx] !== 1 && !(p.statuses?.ping > 0)) continue;
        const ex = Number.isFinite(en.fx) ? en.fx : en.x + 0.5;
        const ey = Number.isFinite(en.fy) ? en.fy : en.y + 0.5;
        const cursorDist = Math.hypot(ex - ax, ey - ay);
        if (cursorDist > maxCursorDist) continue;
        if (cursorDist < bestScore) {
          bestScore = cursorDist;
          best = en;
        }
      }
      return best;
    };

    if (ab.targetMode === 'enemy') {
      const snapped = findBestEnemyInRange(3.2) || findBestEnemyInRange(Infinity);
      if (snapped) {
        return { x: snapped.x, y: snapped.y, lockedActor: snapped, valid: true, mode: 'enemy' };
      }
      return {
        x: clamp(Math.floor(ax), 0, sec.width - 1),
        y: clamp(Math.floor(ay), 0, sec.height - 1),
        lockedActor: null,
        valid: false,
        mode: 'enemy',
      };
    }

    if (ab.targetMode === 'any') {
      // Mag-Grapple: snap to hostile near cursor (2.4t magnet) to yank & stun, otherwise zip to clamped tile!
      const snappedEnemy = findBestEnemyInRange(2.4);
      if (snappedEnemy) {
        return { x: snappedEnemy.x, y: snappedEnemy.y, lockedActor: snappedEnemy, valid: true, mode: 'enemy' };
      }
      const dx = ax - pfx;
      const dy = ay - pfy;
      const d = Math.hypot(dx, dy) || 1;
      const clampedDist = Math.min(d, range);
      const tx = clamp(Math.floor(pfx + (dx / d) * clampedDist), 1, sec.width - 2);
      const ty = clamp(Math.floor(pfy + (dy / d) * clampedDist), 1, sec.height - 2);
      return { x: tx, y: ty, lockedActor: null, valid: true, mode: 'tile' };
    }

    // Tile placement / jump abilities (Rocket Slam, Phantom Vault, Drone Bay): clamp to range & snap to nearest walkable tile!
    const dx = ax - pfx;
    const dy = ay - pfy;
    const d = Math.hypot(dx, dy);
    const clampedDist = d > 0.01 ? Math.min(d, range) : 1;
    const cx = d > 0.01 ? pfx + (dx / d) * clampedDist : pfx + 1;
    const cy = d > 0.01 ? pfy + (dy / d) * clampedDist : pfy;
    const rawTx = clamp(Math.floor(cx), 1, sec.width - 2);
    const rawTy = clamp(Math.floor(cy), 1, sec.height - 2);

    if (this.isWalkable(rawTx, rawTy, sec) && distChebyshev(p.x, p.y, rawTx, rawTy) <= range) {
      return { x: rawTx, y: rawTy, valid: true, mode: 'tile' };
    }

    let bestTile = null;
    let bestTileDist = Infinity;
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const tx = rawTx + ox;
        const ty = rawTy + oy;
        if (tx < 1 || tx >= sec.width - 1 || ty < 1 || ty >= sec.height - 1) continue;
        if (distChebyshev(p.x, p.y, tx, ty) > range) continue;
        if (!this.isWalkable(tx, ty, sec)) continue;
        const td = Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy);
        if (td < bestTileDist) {
          bestTileDist = td;
          bestTile = { x: tx, y: ty };
        }
      }
    }
    if (bestTile) {
      return { x: bestTile.x, y: bestTile.y, valid: true, mode: 'tile' };
    }
    return { x: rawTx, y: rawTy, valid: false, mode: 'tile' };
  }

  recalcPlayerStats(p = this.player, fillVitals = false) {
    const tou = this.getPlayerStat('TOU', p);
    const intel = this.getPlayerStat('INT', p);

    let maxHp = 48 + (tou - 10) * 4 + (p.level - 1) * (12 + Math.max(2, statMod(tou) * 2));
    let maxShield = 0;
    let maxRam = 6 + Math.max(0, statMod(intel) * 2);
    let maxHeat = p.baseMaxHeat;

    for (const eq of Object.values(p.equipment)) {
      if (!eq) continue;
      if (eq.hpBonus) maxHp += eq.hpBonus;
      if (eq.shieldBonus) maxShield += eq.shieldBonus;
      if (eq.ramBonus) maxRam += eq.ramBonus;
    }
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.maxHp) maxHp += cyb.passive.maxHp;
      if (cyb.passive?.maxShield) maxShield += cyb.passive.maxShield;
      if (cyb.passive?.maxRam) maxRam += cyb.passive.maxRam;
      if (cyb.passive?.maxHeat) maxHeat += cyb.passive.maxHeat;
    }
    let maxHpMult = 1.0;
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.maxHp) maxHp += tr.effect.maxHp;
      if (tr.effect?.maxRam) maxRam += tr.effect.maxRam;
      if (tr.effect?.maxHpMult) maxHpMult *= tr.effect.maxHpMult;
    }
    maxHp = Math.round(maxHp * maxHpMult);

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

  // === CITY CLOCK, SECTORS & SEAMLESS MEGACITY NAVIGATION ===

  getCityTime() {
    return formatCityTime(this.cityMinutes || 0);
  }

  get currentSector() {
    return this.sectors[sectorKey(this.currentWx, this.currentWy, this.currentDepth)];
  }

  enterSector(wx, wy, depth, spawnAt = 'entry', options = {}) {
    wx = clamp(wx, 0, WORLD_WIDTH - 1);
    wy = clamp(wy, 0, WORLD_HEIGHT - 1);
    const district = this.worldMap[wy][wx];
    district.visited = true;
    const { hour } = this.getCityTime();

    const key = sectorKey(wx, wy, depth);
    if (!this.sectors[key]) {
      this.sectors[key] = generateSector({ wx, wy, depth, district, seed: this.seed, currentHour: hour });
    }
    const sec = this.sectors[key];
    if (!sec.npcs) sec.npcs = [];
    if (!sec.elevators) sec.elevators = [];
    if (!sec.building) sec.building = getBuildingProfile(district, BIOMES[district.biomeId]);
    this.currentWx = wx;
    this.currentWy = wy;
    this.currentDepth = depth;

    // Unlock this building layer on the elevator directory whenever reached!
    if (depth >= 2) {
      this.unlockBuildingFloor(wx, wy, depth);
    }

    // Fixer Lift Keycode: active missions targeting a floor of this district unlock that floor on the lobby lift!
    for (const m of this.contracts || []) {
      if (!m.completed && !m.failed && !m.claimed && m.location?.wx === wx && m.location?.wy === wy && m.location?.depth >= 2) {
        this.unlockBuildingFloor(wx, wy, m.location.depth);
      }
    }

    // If player bribed the entrance guards for this building, disable FL-02 laser grids!
    if (depth === 2 && this.buildingBribed?.[`${wx},${wy}`]) {
      for (let i = 0; i < sec.tiles.length; i++) {
        if (sec.tiles[i] === TILES.LASER_GATE) sec.tiles[i] = TILES.BUILDING_FLOOR;
      }
    }

    if (!options.preserveElevator) {
      this.elevatorState = null;
    }

    let pos = sec.spawn;
    if (spawnAt === 'stairsDown' && sec.stairsDown) pos = sec.stairsDown;
    else if (spawnAt === 'elevatorMain' && sec.elevators?.length) {
      const mainCab = sec.elevators.find((e) => e.role === 'main') || sec.elevators[0];
      pos = { x: mainCab.cx, y: mainCab.cy };
    } else if (spawnAt === 'elevatorAscent' && sec.elevators?.length) {
      const ascCab = sec.elevators.find((e) => e.role === 'ascent') || sec.elevators[0];
      pos = { x: ascCab.cx, y: ascCab.cy };
    } else if (spawnAt === 'gateN') pos = { x: GATE_MID_X, y: 1 };
    else if (spawnAt === 'gateS') pos = { x: GATE_MID_X, y: sec.height - 2 };
    else if (spawnAt === 'gateW') pos = { x: 1, y: GATE_MID_Y };
    else if (spawnAt === 'gateE') pos = { x: sec.width - 2, y: GATE_MID_Y };

    // Ensure landing tile is walkable
    if (!getTileInfo(sec.tiles[pos.y * sec.width + pos.x]).walkable) {
      sec.tiles[pos.y * sec.width + pos.x] = TILES.FLOOR;
    }

    this.player.x = pos.x;
    this.player.y = pos.y;
    this.player.fx = pos.x + 0.5;
    this.player.fy = pos.y + 0.5;
    this.player.rtDashTimer = 0;
    this.player.rtBurstQueue = [];
    this.rtBullets = [];
    this.player.secondHeartUsedInSector = false;
    this.player.chronoAnchor = null;
    this.player.armorShredded = 0;
    this.afterimages = [];

    // Ensure every enemy & NPC in this sector has synced float coords
    for (const en of sec.enemies || []) {
      if (!Number.isFinite(en.fx)) en.fx = en.x + 0.5;
      if (!Number.isFinite(en.fy)) en.fy = en.y + 0.5;
    }
    for (const npc of sec.npcs || []) {
      if (!Number.isFinite(npc.fx)) npc.fx = npc.x + 0.5;
      if (!Number.isFinite(npc.fy)) npc.fy = npc.y + 0.5;
    }

    // Snap NPCs in this sector to their current scheduled station/location!
    this.syncSectorNpcsToSchedule(sec, true);

    if (sec.safe) {
      this.player.hp = this.player.maxHp;
      this.player.shield = this.player.maxShield;
      this.player.ram = this.player.maxRam;
      this.player.statuses.bleed = 0;
      this.player.statuses.burn = 0;
      this.player.statuses.empStun = 0;
      if (!options.silentLog) {
        this.addLog(`Entered ${sec.name}. Vitals stabilized.`, 'heal');
      }
    } else if (!options.silentLog) {
      this.addLog(`Entered ${sec.name} [Threat Tier ${sec.tier}].`, 'system');
    }

    this.ensureSectorMissionTargets(sec);

    this.updateFOV();
    if (!options.preserveElevator) {
      this.emit({ type: 'sound', name: 'transit' });
    }
    this.emit({ type: 'autosave' });
  }

  travelWorld(wx, wy) {
    if (wx < 0 || wx >= WORLD_WIDTH || wy < 0 || wy >= WORLD_HEIGHT) return false;
    if (!this.currentSector.safe && this.hasVisibleHostiles()) {
      this.addLog('Cannot fast-travel while hostiles have line of sight!', 'warn');
      return false;
    }
    // Walking across city districts takes ~15 minutes per district block
    const dist = Math.abs(wx - this.currentWx) + Math.abs(wy - this.currentWy);
    if (dist > 0) this.cityMinutes += dist * 15;
    this.enterSector(wx, wy, 1, 'entry');
    return true;
  }

  walkAcrossStreetGate(nx, ny) {
    const sec = this.currentSector;
    if (this.currentDepth !== 1) return false;
    if (ny === 0 && this.currentWy > 0) {
      this.cityMinutes += 6;
      this.enterSector(this.currentWx, this.currentWy - 1, 1, 'gateS');
      return true;
    }
    if (ny === sec.height - 1 && this.currentWy < WORLD_HEIGHT - 1) {
      this.cityMinutes += 6;
      this.enterSector(this.currentWx, this.currentWy + 1, 1, 'gateN');
      return true;
    }
    if (nx === 0 && this.currentWx > 0) {
      this.cityMinutes += 6;
      this.enterSector(this.currentWx - 1, this.currentWy, 1, 'gateE');
      return true;
    }
    if (nx === sec.width - 1 && this.currentWx < WORLD_WIDTH - 1) {
      this.cityMinutes += 6;
      this.enterSector(this.currentWx + 1, this.currentWy, 1, 'gateW');
      return true;
    }
    return false;
  }

  waitHours(hours = 2) {
    if (this.gameOver) return false;
    if (!this.currentSector.safe && this.hasVisibleHostiles()) {
      this.addLog('Cannot pass time while hostiles are nearby!', 'warn');
      return false;
    }
    const mins = Math.max(15, Math.round(hours * 60));
    this.cityMinutes += mins;
    this.turn += Math.max(1, Math.round(hours * 4));
    const p = this.player;
    const elapsedSec = mins * 60;
    const coolRate = this.getPlayerHeatCoolRate(p);
    p.heat = Math.max(0, p.heat - elapsedSec * coolRate);
    if (p.heat < p.maxHeat) {
      p.statuses.overheat = 0;
      p.statuses.torpor = 0;
    }
    p.ram = p.maxRam;
    p.shield = p.maxShield;
    for (const k of Object.keys(p.cooldowns)) {
      p.cooldowns[k] = 0;
    }
    this.syncSectorNpcsToSchedule(this.currentSector, true);
    const t = this.getCityTime();
    this.addLog(`Passed ${hours}h — City Clock is now ${t.clockStr} (${t.phase.label}, Day ${t.day}).`, 'system');
    this.emit({ type: 'sound', name: 'scan' });
    this.updateFOV();
    return true;
  }

  // === LIVING NPC SCHEDULES, PATHING & CONVERSATION ===

  getNpcAt(x, y, sec = this.currentSector) {
    if (!sec?.npcs) return null;
    return sec.npcs.find((n) => n.x === x && n.y === y) || null;
  }

  getAdjacentNpc() {
    const p = this.player;
    const sec = this.currentSector;
    if (!sec?.npcs) return null;
    return sec.npcs.find((n) => Math.abs(n.x - p.x) <= 1 && Math.abs(n.y - p.y) <= 1) || null;
  }

  syncSectorNpcsToSchedule(sec, snap = false) {
    if (!sec?.npcs || sec.npcs.length === 0) return;
    const { hour } = this.getCityTime();
    for (const npc of sec.npcs) {
      if (npc.localVendor || npc.isGuard) {
        npc.openForBusiness = true;
        if (!Number.isFinite(npc.fx)) npc.fx = npc.x + 0.5;
        if (!Number.isFinite(npc.fy)) npc.fy = npc.y + 0.5;
        continue;
      }
      const def = getNpcById(npc.npcId);
      if (!def) continue;
      const sched = getNpcScheduleEntry(def, hour);
      npc.targetX = sched.x;
      npc.targetY = sched.y;
      npc.activity = sched.activity;
      npc.openForBusiness = !!sched.open;
      if (snap) {
        if (this.player.x !== sched.x || this.player.y !== sched.y) {
          npc.x = sched.x;
          npc.y = sched.y;
          npc.fx = sched.x + 0.5;
          npc.fy = sched.y + 0.5;
        }
      }
    }
  }

  advanceSectorNpcs(sec) {
    if (!sec?.npcs || sec.npcs.length === 0) return;
    this.syncSectorNpcsToSchedule(sec, false);
    for (const npc of sec.npcs) {
      if (npc.x === npc.targetX && npc.y === npc.targetY) continue;
      // Step 1 tile along A* path toward their scheduled station/noodle bar/bunk!
      const path = findPath(
        npc.x,
        npc.y,
        npc.targetX,
        npc.targetY,
        sec.width,
        sec.height,
        (x, y) => {
          const t = sec.tiles[y * sec.width + x];
          const info = getTileInfo(t);
          if (!info.walkable || t === TILES.STREET_GATE) return Infinity;
          if (this.player.x === x && this.player.y === y) return 12;
          if (sec.npcs.some((other) => other !== npc && other.x === x && other.y === y)) return 8;
          return info.cost || 1;
        },
        140
      );
      if (path && path.length > 0) {
        const next = path[0];
        if (
          this.isWalkable(next.x, next.y, sec) &&
          !sec.npcs.some((other) => other !== npc && other.x === next.x && other.y === next.y)
        ) {
          const ox = npc.x;
          const oy = npc.y;
          npc.x = next.x;
          npc.y = next.y;
          this.emit({ type: 'slide', actorId: npc.uid, fromX: ox, fromY: oy, toX: next.x, toY: next.y, duration: 0.12 });
        }
      }
    }
  }

  talkToNpc(npcOrId) {
    const isObj = npcOrId && typeof npcOrId === 'object';
    if (isObj && npcOrId.missionRole === 'rescue') {
      return this.completeRescueMission(npcOrId);
    }
    if (isObj && npcOrId.isFactionNpc) {
      const bark = npcOrId.ambientBark || 'Keep moving, runner.';
      npcOrId.speechText = bark;
      npcOrId.speechTimer = 3.5;
      this.addLog(`${npcOrId.name} (${npcOrId.title}): "${bark}"`, 'info');
      this.emit({ type: 'sound', name: 'scan' });
      return true;
    }
    if (isObj && npcOrId.isGuard) {
      this.activeGuardUid = npcOrId.uid;
      this.activeNpcId = npcOrId.npcId || `guard_${npcOrId.guardBiome || 'slums'}`;
      this.activeNpcLocal = null;
      this.emit({ type: 'sound', name: 'scan' });
      this.emit({ type: 'openModal', modal: 'dialogue' });
      return true;
    }
    const npcId = typeof npcOrId === 'string' ? npcOrId : npcOrId?.npcId;
    if (!npcId) return false;
    const def = getNpcById(npcId);
    if (!def) return false;
    this.activeGuardUid = null;
    this.activeNpcId = npcId;
    this.activeNpcLocal = isObj && npcOrId.localVendor
      ? { name: npcOrId.name, title: npcOrId.title, activity: npcOrId.activity, openHoursText: npcOrId.openHoursText, color: npcOrId.color }
      : null;
    if (def.role === 'ripperdoc' || def.role === 'gunrunner') {
      this.activeVendorId = npcId;
    }
    this.emit({ type: 'sound', name: 'scan' });
    this.emit({ type: 'openModal', modal: 'dialogue' });
    return true;
  }

  // === BUILDING ENTRANCE GUARDS: PROXIMITY "BUGGER OFF" BARKS & DIALOGUE ACTIONS ===

  getActiveGuard() {
    if (!this.activeGuardUid) return null;
    const sec = this.currentSector;
    return sec?.npcs?.find((n) => n.uid === this.activeGuardUid && n.isGuard) || null;
  }

  isBuildingEntranceBlocked(sec = this.currentSector) {
    if (!sec || sec.depth !== 1 || !sec.buildingBounds || !sec.npcs) return false;
    if (sec.controllingFaction && sec.controllingFaction !== 'free_runners' && this.isNeutralOrAlliedWith(sec.controllingFaction)) {
      return false;
    }
    return sec.npcs.some((n) => n.isGuard && !n.cleared);
  }

  isTileBlockedByBuildingGuard(tx, ty, sec = this.currentSector) {
    if (!this.isBuildingEntranceBlocked(sec)) return false;
    const b = sec.buildingBounds;
    if (!b) return false;
    // Block the front doorway tiles AND the entire building interior while uncleared guards hold the entrance!
    return tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h;
  }

  markBuildingGuardsCleared(sec = this.currentSector) {
    if (!sec?.npcs) return;
    for (const n of sec.npcs) {
      if (n.isGuard) {
        const prevX = n.x;
        const prevY = n.y;
        n.cleared = true;
        n.warningLevel = 0;
        const destX = Number.isFinite(n.clearedX) ? n.clearedX : (n.homeX <= 26 ? n.homeX - 2 : n.homeX + 2);
        const destY = Number.isFinite(n.clearedY) ? n.clearedY : n.homeY;
        n.x = destX;
        n.y = destY;
        n.targetX = destX;
        n.targetY = destY;
        n.activity = `Standing aside at ${n.buildingName} Entrance`;
        if (prevX !== destX || prevY !== destY) {
          this.emit({ type: 'slide', actorId: n.uid, fromX: prevX, fromY: prevY, toX: destX, toY: destY, duration: 0.22 });
        }
      }
    }
  }

  bribeGuard(guardUid = this.activeGuardUid) {
    const sec = this.currentSector;
    const guard = sec?.npcs?.find((n) => n.uid === guardUid && n.isGuard);
    if (!guard) return { ok: false, message: 'No guard found.' };
    const prof = getGuardProfile(guard.guardBiome);
    const cost = guard.bribeCost || prof.bribeBase || 40;
    if (this.player.eddies < cost) {
      this.addLog(`Not enough Eddies to bribe ${guard.name} (Need ${cost}€$, have ${this.player.eddies}€$).`, 'warn');
      return { ok: false, message: `"${cost}€$ or bugger off, broke-ass runner."` };
    }
    this.player.eddies -= cost;
    this.markBuildingGuardsCleared(sec);
    this.buildingBribed[`${this.currentWx},${this.currentWy}`] = true;
    // Also disable FL-02 laser grids immediately if FL-02 was already generated!
    const fl2 = this.sectors[sectorKey(this.currentWx, this.currentWy, 2)];
    if (fl2) {
      for (let i = 0; i < fl2.tiles.length; i++) {
        if (fl2.tiles[i] === TILES.LASER_GATE) fl2.tiles[i] = TILES.BUILDING_FLOOR;
      }
    }
    guard.speechText = 'Go on in—FL-02 lasers are offline.';
    guard.speechTimer = 3.2;
    this.addLog(`Bribed ${guard.name} (-${cost}€$): Building entrance cleared & FL-02 security lasers disabled!`, 'heal');
    this.emit({ type: 'sound', name: 'pickup' });
    return { ok: true, message: prof.bribeSuccess };
  }

  intimidateGuard(guardUid = this.activeGuardUid) {
    const sec = this.currentSector;
    const guard = sec?.npcs?.find((n) => n.uid === guardUid && n.isGuard);
    if (!guard) return { ok: false, message: 'No guard found.' };
    const prof = getGuardProfile(guard.guardBiome);
    const req = guard.intimidateReq || 16;
    const str = this.getPlayerStat('STR');
    const cybCount = this.getInstalledCyberDefs().length;
    const success = str >= req || cybCount >= 3 || this.player.level >= (sec.tier || 1) + 2;
    if (success) {
      this.markBuildingGuardsCleared(sec);
      guard.speechText = 'Alright, alright—go on in...';
      guard.speechTimer = 3.0;
      this.addLog(`Intimidated ${guard.name}: Entrance guards stepped aside!`, 'system');
      this.emit({ type: 'sound', name: 'scan' });
      return { ok: true, message: prof.intimidateSuccess };
    }
    guard.warningLevel = Math.min(2, (guard.warningLevel || 0) + 1);
    guard.speechText = 'Ha! Bugger off, rookie!';
    guard.speechTimer = 3.0;
    this.addLog(`${guard.name} wasn't intimidated (Need STR ${req}+ or 3+ Chrome).`, 'warn');
    this.emit({ type: 'sound', name: 'guard_bark' });
    return { ok: false, message: prof.intimidateFail };
  }

  bluffGuard(guardUid = this.activeGuardUid) {
    const sec = this.currentSector;
    const guard = sec?.npcs?.find((n) => n.uid === guardUid && n.isGuard);
    if (!guard) return { ok: false, message: 'No guard found.' };
    const prof = getGuardProfile(guard.guardBiome);
    const req = guard.bluffReq || 16;
    const intel = this.getPlayerStat('INT');
    const success = intel >= req || this.hasAnyCyberdeck();
    if (success) {
      this.markBuildingGuardsCleared(sec);
      guard.speechText = 'Pass verified. Head to the lift.';
      guard.speechTimer = 3.0;
      this.addLog(`Spoofed credentials for ${guard.name}: Building entrance cleared!`, 'system');
      this.emit({ type: 'sound', name: 'hack' });
      return { ok: true, message: prof.bluffSuccess };
    }
    guard.warningLevel = Math.min(2, (guard.warningLevel || 0) + 1);
    guard.speechText = 'Fake pass! Bugger off!';
    guard.speechTimer = 3.0;
    this.addLog(`${guard.name} saw through your bluff (Need INT ${req}+ or Cyberdeck).`, 'warn');
    this.emit({ type: 'sound', name: 'guard_bark' });
    return { ok: false, message: prof.bluffFail };
  }

  checkGuardProximity(dt = 0, isTurnBased = false) {
    const sec = this.currentSector;
    if (!sec?.npcs || this.elevatorState) return;
    const p = this.player;
    const pfx = Number.isFinite(p.fx) ? p.fx : p.x + 0.5;
    const pfy = Number.isFinite(p.fy) ? p.fy : p.y + 0.5;

    for (const guard of sec.npcs) {
      if (!guard.isGuard) continue;
      if ((guard.barkCooldown || 0) > 0) {
        guard.barkCooldown = Math.max(0, guard.barkCooldown - (isTurnBased ? 1.0 : dt));
      }
      if ((guard.speechTimer || 0) > 0) {
        guard.speechTimer = Math.max(0, guard.speechTimer - (isTurnBased ? 1.0 : dt));
        if (guard.speechTimer <= 0) guard.speechText = '';
      }

      const gfx = Number.isFinite(guard.fx) ? guard.fx : guard.x + 0.5;
      const gfy = Number.isFinite(guard.fy) ? guard.fy : guard.y + 0.5;
      const dist = Math.hypot(pfx - gfx, pfy - gfy);
      const prof = getGuardProfile(guard.guardBiome);

      if (!guard.cleared && this.isNeutralOrAlliedWith(guard.faction)) {
        this.markBuildingGuardsCleared(sec);
        guard.speechText = `Standing recognized (${guard.factionLabel || 'Faction'}). Full building access granted.`;
        guard.speechTimer = 3.2;
        guard.barkCooldown = 8.0;
        continue;
      }

      if (guard.cleared) {
        if (dist <= 2.1 && (guard.barkCooldown || 0) <= 0) {
          const line = this.rng.pick(prof.clearedBarks);
          guard.speechText = line;
          guard.speechTimer = 2.6;
          guard.barkCooldown = 8.0;
        }
        continue;
      }

      if (dist <= 2.35 && (guard.barkCooldown || 0) <= 0) {
        const veryClose = dist <= 1.55 && ((guard.warningLevel || 0) >= 1 || dist <= 1.25);
        const barkPool = veryClose ? prof.shoveBarks : prof.warningBarks;
        const bark = this.rng.pick(barkPool);
        guard.warningLevel = Math.min(2, (guard.warningLevel || 0) + 1);
        guard.speechText = bark;
        guard.speechTimer = 3.2;
        guard.barkCooldown = isTurnBased ? 3.0 : 3.6;

        this.addLog(`${guard.name}: "${bark}"`, veryClose ? 'warn' : 'info');
        this.emit({ type: 'sound', name: 'guard_bark' });
        this.emit({ type: 'floatText', x: guard.x, y: guard.y - 0.5, text: 'HEY!', color: guard.color || '#fb7185' });

        // Gentle physical shove-back when crowding right into a hostile/annoyed guard's face!
        if (veryClose && !isTurnBased && dist > 0.05) {
          const pushX = ((pfx - gfx) / dist) * 0.52;
          const pushY = ((pfy - gfy) / dist) * 0.52;
          this.moveFloatActor(p, pushX, pushY, 0.27, sec, true);
          this.emit({ type: 'shake', amount: 1.0 });
        }
      }
    }
  }

  // === MULTI-LAYER BUILDING ELEVATORS (WAIT-INSIDE-CAB SYSTEM) ===

  getMaxUnlockedFloor(wx = this.currentWx, wy = this.currentWy) {
    const k = `${wx},${wy}`;
    return Math.max(2, this.unlockedFloors?.[k] || 2);
  }

  unlockBuildingFloor(wx, wy, depth) {
    if (!this.unlockedFloors) this.unlockedFloors = {};
    const k = `${wx},${wy}`;
    this.unlockedFloors[k] = Math.max(this.unlockedFloors[k] || 2, depth);
  }

  getElevatorAt(x, y, sec = this.currentSector) {
    if (!sec?.elevators || sec.elevators.length === 0) return null;
    for (const cab of sec.elevators) {
      if (x >= cab.minX && x <= cab.maxX && y >= cab.minY && y <= cab.maxY) return cab;
      if (Math.abs(x - cab.panelX) <= 1 && Math.abs(y - cab.panelY) <= 1 && x >= cab.minX - 1 && x <= cab.maxX + 1 && y >= cab.minY - 1 && y <= cab.maxY + 1) {
        return cab;
      }
    }
    return null;
  }

  isElevatorDoorClosed(x, y) {
    const ev = this.elevatorState;
    if (!ev || !ev.cabBounds) return false;
    return ev.doorOpenAmount < 0.72 && x === ev.cabBounds.doorX && y === ev.cabBounds.doorY;
  }

  getAvailableElevatorFloors(cab = null) {
    const sec = this.currentSector;
    const district = this.worldMap[this.currentWy]?.[this.currentWx];
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;
    const building = sec.building || getBuildingProfile(district, biome);
    const maxUnlocked = this.getMaxUnlockedFloor(this.currentWx, this.currentWy);
    const activeCab = cab || this.getElevatorAt(this.player.x, this.player.y, sec);
    const isAscentLift = activeCab?.role === 'ascent';
    const ownerFaction = sec.controllingFaction || building.ownerFaction || district?.ownerFaction;
    const factionAccess = !!ownerFaction && this.isNeutralOrAlliedWith(ownerFaction);

    return building.layers.map((layer) => {
      const isCurrent = layer.depth === this.currentDepth;
      const unlocked =
        factionAccess ||
        layer.depth <= maxUnlocked ||
        (isAscentLift && layer.depth === this.currentDepth + 1);
      const secVisited = !!this.sectors[sectorKey(this.currentWx, this.currentWy, layer.depth)];
      const existingSec = this.sectors[sectorKey(this.currentWx, this.currentWy, layer.depth)];
      const cleared = existingSec && !existingSec.safe && existingSec.enemies.filter((e) => e.hp > 0 && this.isHostileToPlayer(e)).length === 0;
      const floorMissions = this.getActiveMissionsForFloor(this.currentWx, this.currentWy, layer.depth);
      return {
        ...layer,
        isCurrent,
        unlocked: unlocked || floorMissions.length > 0,
        factionAccess,
        visited: secVisited,
        cleared: !!cleared,
        missions: floorMissions,
        reason: unlocked || floorMissions.length > 0 ? '' : `Reach via Floor ${layer.depth - 1} Express Lift (or gain Neutral standing with ${building.guardFaction}) to unlock`,
      };
    });
  }

  openElevatorPanel(cab = null) {
    if (this.elevatorState) return false;
    const foundCab = cab || this.getElevatorAt(this.player.x, this.player.y);
    this.activeElevatorId = foundCab?.id || null;
    this.emit({ type: 'sound', name: 'scan' });
    this.emit({ type: 'openModal', modal: 'elevator' });
    return true;
  }

  startElevatorRide(targetDepth, options = {}) {
    if (this.gameOver || this.elevatorState) return false;
    const sec = this.currentSector;
    const district = this.worldMap[this.currentWy]?.[this.currentWx];
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;
    const building = sec.building || getBuildingProfile(district, biome);

    if (targetDepth < 1 || targetDepth > building.maxDepth || targetDepth === this.currentDepth) {
      return false;
    }

    const cab = this.getElevatorAt(this.player.x, this.player.y, sec) || sec.elevators?.[0] || null;
    const floors = this.getAvailableElevatorFloors(cab);
    const destInfo = floors.find((f) => f.depth === targetDepth);
    if (!destInfo || !destInfo.unlocked) {
      this.addLog('That floor is locked—reach it via the Express Lift first!', 'warn');
      return false;
    }

    // Unlock target floor immediately when riding to it
    this.unlockBuildingFloor(this.currentWx, this.currentWy, targetDepth);

    if (options.instant || !cab) {
      const spawnMode = targetDepth === 1 ? 'elevatorMain' : targetDepth < this.currentDepth ? 'elevatorAscent' : 'elevatorMain';
      this.enterSector(this.currentWx, this.currentWy, targetDepth, spawnMode);
      return true;
    }

    // Ensure player is cleanly inside the 3x3 cab bounds before closing the doors!
    const p = this.player;
    p.fx = clamp(Number.isFinite(p.fx) ? p.fx : p.x + 0.5, cab.minX + 0.35, cab.maxX + 0.65);
    p.fy = clamp(Number.isFinite(p.fy) ? p.fy : p.y + 0.5, cab.minY + 0.35, cab.maxY + 0.65);
    p.x = clamp(Math.floor(p.fx), cab.minX, cab.maxX);
    p.y = clamp(Math.floor(p.fy), cab.minY, cab.maxY);

    const floorsToTravel = Math.abs(targetDepth - this.currentDepth);
    const visualDir = building.goesDown
      ? (targetDepth > this.currentDepth ? 'down' : 'up')
      : (targetDepth > this.currentDepth ? 'up' : 'down');

    this.elevatorState = {
      phase: 'closing',
      timer: 0,
      phaseDuration: 0.48,
      fromDepth: this.currentDepth,
      toDepth: targetDepth,
      currentDisplayDepth: this.currentDepth,
      lastFloorTick: this.currentDepth,
      floorsToTravel,
      direction: visualDir,
      goesDown: building.goesDown,
      doorOpenAmount: 1.0,
      cabBounds: { ...cab },
      buildingName: building.buildingName,
      targetLayerName: destInfo.name,
      targetCode: destInfo.code,
      layers: building.layers,
      switchedSector: false,
    };

    this.addLog(`Elevator doors closing — riding to ${destInfo.name}...`, 'system');
    this.emit({ type: 'sound', name: 'elevator_door' });
    this.updateFOV();
    return true;
  }

  updateElevator(dt) {
    const ev = this.elevatorState;
    if (!ev) return;

    ev.timer += dt;

    if (ev.phase === 'closing') {
      ev.doorOpenAmount = Math.max(0, 1 - ev.timer / ev.phaseDuration);
      if (ev.timer >= ev.phaseDuration) {
        ev.doorOpenAmount = 0;
        ev.phase = 'traveling';
        ev.timer = 0;
        ev.phaseDuration = 1.45 + Math.max(0, ev.floorsToTravel - 1) * 0.72;
        this.emit({ type: 'sound', name: 'elevator_hum' });
        this.updateFOV();
      }
    } else if (ev.phase === 'traveling') {
      const prog = Math.min(1, ev.timer / ev.phaseDuration);
      const exactDepth = ev.fromDepth + (ev.toDepth - ev.fromDepth) * prog;
      const dispDepth = Math.round(exactDepth);
      ev.currentDisplayDepth = dispDepth;
      if (dispDepth !== ev.lastFloorTick) {
        ev.lastFloorTick = dispDepth;
        this.emit({ type: 'sound', name: 'scan' });
      }

      if (ev.timer >= ev.phaseDuration) {
        // Preserve player's relative position inside the 3x3 cab across floor arrival!
        const p = this.player;
        const relX = clamp((p.fx ?? ev.cabBounds.cx + 0.5) - (ev.cabBounds.cx + 0.5), -1.1, 1.1);
        const relY = clamp((p.fy ?? ev.cabBounds.cy + 0.5) - (ev.cabBounds.cy + 0.5), -1.1, 1.1);

        this.cityMinutes += Math.max(1, ev.floorsToTravel);
        const spawnMode = ev.toDepth === 1 ? 'elevatorMain' : 'elevatorMain';
        this.enterSector(this.currentWx, this.currentWy, ev.toDepth, spawnMode, { preserveElevator: true, silentLog: true });

        const newSec = this.currentSector;
        const destCab = newSec.elevators?.find((e) => e.role === 'main') || newSec.elevators?.[0] || null;
        if (destCab) {
          ev.cabBounds = { ...destCab };
          p.fx = clamp(destCab.cx + 0.5 + relX, destCab.minX + 0.35, destCab.maxX + 0.65);
          p.fy = clamp(destCab.cy + 0.5 + relY, destCab.minY + 0.35, destCab.maxY + 0.65);
          p.x = clamp(Math.floor(p.fx), destCab.minX, destCab.maxX);
          p.y = clamp(Math.floor(p.fy), destCab.minY, destCab.maxY);
        }

        ev.switchedSector = true;
        ev.currentDisplayDepth = ev.toDepth;
        ev.phase = 'opening';
        ev.timer = 0;
        ev.phaseDuration = 0.52;
        ev.doorOpenAmount = 0;
        this.emit({ type: 'sound', name: 'elevator_ding' });
        this.emit({ type: 'sound', name: 'elevator_door', delay: 0.14 });
        this.updateFOV();
      }
    } else if (ev.phase === 'opening') {
      ev.doorOpenAmount = Math.min(1, ev.timer / ev.phaseDuration);
      if (ev.timer >= ev.phaseDuration) {
        const destName = ev.targetLayerName;
        this.elevatorState = null;
        this.updateFOV();
        const sec = this.currentSector;
        this.addLog(
          sec.safe
            ? `DING! Arrived at ${destName}. Vitals stabilized.`
            : `DING! Elevator doors open onto ${destName} [Threat Tier ${sec.tier}].`,
          sec.safe ? 'heal' : 'system'
        );
      }
    }
  }

  buyNoodleMeal() {
    const p = this.player;
    const cost = 25;
    if (p.eddies < cost) {
      this.addLog(`Not enough Eddies for Synth-Ramen (Need ${cost}€$, have ${p.eddies}€$).`, 'warn');
      return false;
    }
    p.eddies -= cost;
    p.hp = p.maxHp;
    p.shield = p.maxShield;
    p.ram = p.maxRam;
    p.statuses.bleed = 0;
    p.statuses.burn = 0;
    this.cityMinutes += 20;
    this.syncSectorNpcsToSchedule(this.currentSector, false);
    this.addLog(`Ate Chef Riku's Cryo-Chili Synth-Ramen (-${cost}€$): Full HP, Shield & RAM restored!`, 'heal');
    this.emit({ type: 'sound', name: 'heal' });
    return true;
  }

  isNearOpenRipperdoc() {
    const sec = this.currentSector;
    if (!sec?.npcs) return false;
    const { hour } = this.getCityTime();
    return sec.npcs.some((npc) => {
      const def = getNpcById(npc.npcId);
      if (!def || def.role !== 'ripperdoc') return false;
      const sched = getNpcScheduleEntry(def, hour);
      return sched.open && distChebyshev(this.player.x, this.player.y, npc.x, npc.y) <= 10;
    });
  }

  useStairs(direction, options = {}) {
    const sec = this.currentSector;
    const tile = sec.tiles[this.player.y * sec.width + this.player.x];
    const cab = this.getElevatorAt(this.player.x, this.player.y, sec);
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;
    const maxDepth = sec.building?.maxDepth || biome.maxDepth || 4;

    if (direction === 'down') {
      if (tile === TILES.STAIRS_DOWN || (cab && this.currentDepth < maxDepth)) {
        const targetDepth = this.currentDepth + 1;
        if (options.animated) {
          return this.startElevatorRide(targetDepth);
        }
        this.unlockBuildingFloor(this.currentWx, this.currentWy, targetDepth);
        this.enterSector(this.currentWx, this.currentWy, targetDepth, 'elevatorMain');
        return true;
      }
    }
    if (direction === 'up') {
      if ((tile === TILES.STAIRS_UP || cab) && this.currentDepth > 1) {
        const targetDepth = this.currentDepth - 1;
        if (options.animated) {
          return this.startElevatorRide(targetDepth);
        }
        this.enterSector(this.currentWx, this.currentWy, targetDepth, targetDepth === 1 ? 'elevatorMain' : 'stairsDown');
        return true;
      }
      if (tile === TILES.TRANSIT_PAD) {
        this.emit({ type: 'openModal', modal: 'worldmap' });
        return true;
      }
    }
    this.addLog('Step inside an elevator cab or transit pad first.', 'warn');
    return false;
  }

  // === FOV & SPATIAL HELPERS ===

  isOpaque(x, y, sec = this.currentSector) {
    if (x < 0 || x >= sec.width || y < 0 || y >= sec.height) return true;
    if (sec === this.currentSector && this.isElevatorDoorClosed(x, y)) return true;
    const t = sec.tiles[y * sec.width + x];
    return !!getTileInfo(t).opaque;
  }

  isWalkable(x, y, sec = this.currentSector, ignoreActors = false) {
    if (x < 0 || x >= sec.width || y < 0 || y >= sec.height) return false;
    if (sec === this.currentSector && this.isElevatorDoorClosed(x, y)) return false;
    if (this.isTileBlockedByBuildingGuard(x, y, sec)) return false;
    const t = sec.tiles[y * sec.width + x];
    if (!getTileInfo(t).walkable) return false;
    if (!ignoreActors) {
      if (this.player.x === x && this.player.y === y) return false;
      if (sec.enemies.some((e) => e.hp > 0 && e.x === x && e.y === y)) return false;
      if (sec.npcs?.some((n) => n.x === x && n.y === y)) return false;
    }
    return true;
  }

  getActorAt(x, y, sec = this.currentSector) {
    if (this.player.x === x && this.player.y === y) return this.player;
    const npc = sec.npcs?.find((n) => n.x === x && n.y === y);
    if (npc) return npc;
    return sec.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y) || null;
  }

  isHostileToPlayer(enemy) {
    if (!enemy || enemy.hp <= 0 || enemy.isAlly || enemy.subdued || enemy.faction === 'player') return false;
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
    this.cityMinutes += 2; // 2 city minutes per turn so schedules visibly cycle!
    this.onPlayerTurnEnd();
    this.advanceWorld();
    this.advanceSectorNpcs(this.currentSector);
    this.updateFOV();
  }

  onPlayerTurnEnd(options = {}) {
    const p = this.player;
    const sec = this.currentSector;
    const fromRealtime = !!options.fromRealtime;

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
          if (k === 'berserk') this.addLog('Berserk Overdrive subsided.', 'info');
          if (k === 'ballisticLock') this.addLog('Dermal Ballistic Lock disengaged.', 'info');
          if (k === 'cloak') this.addLog('Optical cloak faded.', 'info');
          if (k === 'overheat') this.addLog('Thermal lockout cleared — heat sinks venting.', 'info');
          if (k === 'torpor') this.addLog('Neural TORPOR subsided — motor servos back online.', 'heal');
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

    // Turn-based sustained cyberware heat & cooling (real-time applies smooth per-second dt in updateRealtime!)
    if (!fromRealtime) {
      if (p.statuses.sandevistan > 0) {
        this.addPlayerHeat(20);
        if (this.gameOver) return;
      }
      if (p.statuses.berserk > 0) {
        this.addPlayerHeat(16);
        if (this.gameOver) return;
      }
      if (p.statuses.cloak > 0) {
        this.addPlayerHeat(10);
        if (this.gameOver) return;
      }
      if (!sec.safe && this.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) {
        this.addPlayerHeat(6);
        if (this.gameOver) return;
      }

      const coolRate = this.getPlayerHeatCoolRate(p);
      if (p.heat > 0) {
        p.heat = Math.max(0, p.heat - coolRate);
      }
    }

    const hs = this.getPlayerHeatState(p);
    const hasCoolantLoop = this.hasCyber('internal_coolant', p);

    // Passive RAM regen (HALTED during Torpor! Scales with INT!)
    if (!hs.inTorpor) {
      const intBonusRegen = Math.max(0, Math.floor((this.getPlayerStat('INT', p) - 14) / 4));
      let ramRegen = 2 + intBonusRegen;
      for (const cyb of this.getInstalledCyberDefs(p)) {
        if (cyb.passive?.ramRegen) ramRegen += cyb.passive.ramRegen;
      }
      for (const tr of this.getPlayerTraits(p)) {
        if (tr.effect?.ramRegen) ramRegen += tr.effect.ramRegen;
      }
      if (hs.tier === 'warm' || hs.tier === 'critical') ramRegen = Math.max(1, ramRegen - 1);
      p.ram = Math.min(p.maxRam, p.ram + ramRegen);
    }

    // Shield recharge (HALTED during Torpor / Overheat!)
    if (p.maxShield > 0 && !hs.inTorpor && !hs.overheated) {
      if (p.shieldDelay > 0) p.shieldDelay--;
      else if (p.shield < p.maxShield) {
        p.shield = Math.min(p.maxShield, p.shield + 6);
      }
    }

    // High-impact Heat Thermal Strain DoT (Internal Coolant Loop blocks Critical burn & cuts Meltdown by 75%!)
    if (hs.overheated && !sec.safe) {
      const rawBurn = Math.max(4, Math.round(p.maxHp * 0.06));
      let burnDmg = rawBurn;
      if (hasCoolantLoop) burnDmg = Math.max(1, Math.round(burnDmg * 0.25));
      else if (this.hasCyber('plasma_vent')) burnDmg = Math.max(2, Math.round(burnDmg * 0.5));
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: `MELTDOWN -${burnDmg}`, color: '#ff3b5c' });
      this.emit({ type: 'impactBurst', x: p.x, y: p.y, count: 8, color: '#fb923c', speed: 2.4 });
      this.applyDirectDamage(p, burnDmg, 'neural', 'Cyberware Thermal Meltdown');
      if (this.gameOver) return;
    } else if (hs.tier === 'critical' && !sec.safe && !hasCoolantLoop) {
      const critBurn = this.hasCyber('plasma_vent') ? 1 : 3;
      this.applyDirectDamage(p, critBurn, 'thermal', 'Critical Chrome Heat');
      if (this.gameOver) return;
    }

    // Status DoTs on player
    if (p.statuses.bleed > 0) {
      this.spawnGoreSplatter(p.x, p.y, { intensity: 'drip', isRobotic: false, fx: p.fx, fy: p.fy });
      this.applyDirectDamage(p, 3, 'monomolecular', 'Bleeding');
    }
    if (p.statuses.burn > 0 && !this.hasCyber('plasma_vent')) {
      const burnDmg = this.hasCyber('cryo_dermal') ? 2 : 4;
      this.applyDirectDamage(p, burnDmg, 'thermal', 'Burning');
    }

    // Tile hazard under player
    this.applyTileHazard(p, sec);

    // Update Ripperdoc clinic lockdown state (auto-reopens once fighting ends!)
    this.updateRipperClinicLockdown(sec, 1);

    // Fade Sandevistan afterimages
    this.afterimages = this.afterimages
      .map((a) => ({ ...a, alpha: a.alpha - 0.16 }))
      .filter((a) => a.alpha > 0.05);
  }

  addPlayerHeat(amount) {
    if (!amount || this.gameOver) return;
    const p = this.player;
    const prevTier = this.getPlayerHeatState(p).tier;
    const wasOverheated = this.isPlayerOverheated(p);
    let heatMult = 1.0;
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.heatGainMult) heatMult *= tr.effect.heatGainMult;
    }
    p.heat += amount * heatMult;

    if (p.heat >= p.maxHeat) {
      p.heat = p.maxHeat;
      p.statuses.overheat = Math.max(p.statuses.overheat || 0, 5);
      p.statuses.torpor = Math.max(p.statuses.torpor || 0, 5);

      // Overheating violently crashes Sandevistan time-dilation!
      if ((p.statuses.sandevistan || 0) > 0) {
        p.statuses.sandevistan = 0;
        this.addLog('OVERHEAT CRASHED SANDEVISTAN! Spinal overclock forcibly terminated!', 'danger');
      }

      if (!wasOverheated) {
        const rawShock = Math.max(6, Math.round(p.maxHp * 0.08));
        const shockDmg = this.hasCyber('plasma_vent') ? Math.max(3, Math.round(rawShock * 0.5)) : rawShock;
        this.addLog(
          `OVERHEAT! TORPOR INFLICTED (5t: -55 QN, -45% Speed, No Dash/RAM)! Using Cyberware now has a 25% CHANCE TO BLOW YOUR HEAD UP! (-${shockDmg} thermal shock)`,
          'danger'
        );
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'OVERHEAT! TORPOR!', color: '#ff1f44' });
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 1.5, color: '#ff4d2e' });
        this.emit({ type: 'impactBurst', x: p.x, y: p.y, count: 16, color: '#fb923c', speed: 3.4 });
        this.emit({ type: 'shake', amount: 3.4 });
        this.emit({ type: 'sound', name: 'overheat' });
        this.emit({ type: 'sound', name: 'torpor', delay: 0.12 });
        this.applyDirectDamage(p, shockDmg, 'neural', 'Cyberware Overheat Shock');
      } else {
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'STILL OVERHEATED!', color: '#ff1f44' });
        this.emit({ type: 'impactBurst', x: p.x, y: p.y, count: 8, color: '#ff4d2e', speed: 2.6 });
      }
      return;
    }

    const nextTier = this.getPlayerHeatState(p).tier;
    if (nextTier !== prevTier) {
      if (nextTier === 'critical') {
        this.addLog('THERMAL CRITICAL (70%+ Heat)! -25 QN, -20% Speed, burning HP/turn — cool down before OVERHEAT!', 'danger');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'HEAT CRITICAL!', color: '#ff4d2e' });
        this.emit({ type: 'sound', name: 'overheat' });
      } else if (nextTier === 'warm' && prevTier === 'nominal') {
        this.addLog('Chrome running WARM (40%+ Heat): +1 PV overclock edge, -10 QN.', 'warn');
      }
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
      if (target.isNpc) {
        return this.talkToNpc(target);
      }
      if (target.missionRole === 'kidnap' && target.subdued) {
        return this.captureKidnapTarget(target);
      }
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

    // Seamless edge-walking across N/S/E/W Street Gates into adjacent city blocks!
    if (tile === TILES.STREET_GATE) {
      if (this.walkAcrossStreetGate(nx, ny)) return true;
    }

    // Bump-interact with doors, street stations, terminals, chests, explosive barrels!
    if (tile === TILES.DOOR_LOCKED) {
      this.addLog('Ripperdoc clinic blast door is SEALED until the fighting outside is done!', 'warn');
      this.emit({ type: 'sound', name: 'guard_bark' });
      return false;
    }
    if (tile === TILES.DOOR_CLOSED) {
      sec.tiles[ny * sec.width + nx] = TILES.DOOR_OPEN;
      this.addLog('Bulkhead door slides open.', 'info');
      this.emit({ type: 'sound', name: 'door' });
      this.spendPlayerEnergy(400);
      return true;
    }
    if (info.interact && ['ripperdoc', 'shop', 'contracts', 'noodle'].includes(info.interact)) {
      const roleMap = { ripperdoc: 'ripperdoc', shop: 'gunrunner', contracts: 'fixer', noodle: 'bartender' };
      const matchNpc = sec.npcs?.find((n) => n.role === roleMap[info.interact] && distChebyshev(nx, ny, n.x, n.y) <= 6)
        || sec.npcs?.find((n) => n.role === roleMap[info.interact]);
      if (matchNpc) {
        return this.talkToNpc(matchNpc);
      }
      if (info.interact !== 'noodle') {
        this.emit({ type: 'openModal', modal: info.interact });
        return true;
      }
    }
    if (tile === TILES.ELEVATOR_PANEL) {
      const cab = this.getElevatorAt(nx, ny, sec);
      return this.openElevatorPanel(cab);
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

    // Tower entrance guards standing in front of the door block entry until threatened or bribed!
    if (this.isTileBlockedByBuildingGuard(nx, ny, sec)) {
      const guard = sec.npcs?.find((n) => n.isGuard && !n.cleared);
      this.addLog('Entrance blocked by Security! Threaten or Bribe the guards to enter.', 'warn');
      if (guard) return this.talkToNpc(guard);
      return false;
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
    p.fx = nx + 0.5;
    p.fy = ny + 0.5;
    this.emit({ type: 'slide', actorId: 'player', fromX: prevX, fromY: prevY, toX: nx, toY: ny, duration: 0.09 });

    // Configurable Auto-Pickup + ground items notice
    const floorItems = sec.items.filter((it) => it.x === nx && it.y === ny);
    if (floorItems.length > 0) {
      const mode = this.settings?.autoPickup || 'consumables';
      const autoPicked = [];
      const remaining = [];
      for (const entry of floorItems) {
        if (entry.item.kind === 'mission_item') {
          this.collectMissionItem(entry);
          continue;
        }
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
    this.checkGuardProximity(0, true);
    return true;
  }

  waitTurn() {
    if (this.gameOver) return false;
    this.spendPlayerEnergy(1000);
    return true;
  }

  // Qud-style "Rest / Quick-Patch" when out of combat: recovers HP (up to 75%/50%) & Shield/RAM.
  // Only dissipates Heat at natural (2/s) + Cyberware rate over the 6 turns passed — NO free instant cooling!
  restHeal() {
    if (this.gameOver) return false;
    if (this.hasVisibleHostiles()) {
      this.addLog('Cannot Rest while hostiles are in sight!', 'warn');
      return false;
    }
    const p = this.player;
    const healCap = this.currentSector.safe ? 0.75 : 0.5;
    const targetHp = Math.max(p.hp, Math.round(p.maxHp * healCap));
    const healed = targetHp - p.hp;
    p.hp = targetHp;
    p.shield = p.maxShield;
    p.ram = p.maxRam;
    p.statuses.bleed = 0;
    p.statuses.burn = 0;
    const coolPerTurn = this.getPlayerHeatCoolRate(p);
    p.heat = Math.max(0, p.heat - coolPerTurn * 6);
    if (p.statuses.overheat > 0) p.statuses.overheat = Math.max(0, p.statuses.overheat - 6);
    if (p.statuses.torpor > 0) p.statuses.torpor = Math.max(0, p.statuses.torpor - 6);
    for (let i = 0; i < 6; i++) {
      for (const k of Object.keys(p.cooldowns)) {
        if (p.cooldowns[k] > 0) p.cooldowns[k]--;
      }
    }
    this.turn += 6;
    this.cityMinutes += 30;
    this.syncSectorNpcsToSchedule(this.currentSector, false);
    this.addLog(
      this.currentSector.safe
        ? `RESTED (6 turns): Patched +${healed} HP, recharged Shield/RAM & dissipated ${Math.round(coolPerTurn * 6)} Heat.`
        : `FIELD PATCH (6 turns): Stabilized to ${Math.round(healCap * 100)}% HP (+${healed}), dissipated ${Math.round(coolPerTurn * 6)} Heat.`,
      'heal'
    );
    this.emit({ type: 'sound', name: 'heal' });
    this.emit({ type: 'floatText', x: p.x, y: p.y, text: healed > 0 ? `+${healed} HP` : 'PATCHED', color: '#34d399' });
    return true;
  }

  interactNearby() {
    if (this.elevatorState) return false;
    const p = this.player;
    const sec = this.currentSector;
    // First check adjacent subdued Kidnap VIP or Rescue Hostage!
    const adjVip = (sec.enemies || []).find(
      (e) => e.hp > 0 && e.missionRole === 'kidnap' && e.subdued && distChebyshev(p.x, p.y, e.x, e.y) <= 1
    );
    if (adjVip) {
      return this.captureKidnapTarget(adjVip);
    }
    const adjHostage = (sec.npcs || []).find(
      (n) => !n.dead && n.missionRole === 'rescue' && distChebyshev(p.x, p.y, n.x, n.y) <= 1
    );
    if (adjHostage) {
      return this.completeRescueMission(adjHostage);
    }

    // Check tile underfoot (Elevator Cab, Stairs, Transit Pad)
    const under = sec.tiles[p.y * sec.width + p.x];
    if (under === TILES.ELEVATOR_FLOOR) {
      const cab = this.getElevatorAt(p.x, p.y, sec);
      return this.openElevatorPanel(cab);
    }
    if (under === TILES.STAIRS_DOWN) return this.useStairs('down', { animated: true });
    if (under === TILES.STAIRS_UP) return this.useStairs('up', { animated: true });
    if (under === TILES.TRANSIT_PAD) {
      this.emit({ type: 'openModal', modal: 'worldmap' });
      return true;
    }

    // Check adjacent NPC (including Building Entrance Guards!) to talk to!
    const adjNpc = this.getAdjacentNpc();
    if (adjNpc) {
      return this.talkToNpc(adjNpc);
    }

    // Check adjacent Elevator Floor Selector Panel!
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = p.x + dx;
        const ty = p.y + dy;
        if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) continue;
        if (sec.tiles[ty * sec.width + tx] === TILES.ELEVATOR_PANEL) {
          const cab = this.getElevatorAt(tx, ty, sec);
          return this.openElevatorPanel(cab);
        }
      }
    }

    // Check adjacent interactive tiles (or range 6 for terminals with Cyberdeck!)
    const termRange = this.hasAnyCyberdeck() ? 6 : 1;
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
          if (info.interact && ['ripperdoc', 'shop', 'contracts', 'noodle'].includes(info.interact)) {
            const roleMap = { ripperdoc: 'ripperdoc', shop: 'gunrunner', contracts: 'fixer', noodle: 'bartender' };
            const matchNpc = sec.npcs?.find((n) => n.role === roleMap[info.interact] && distChebyshev(tx, ty, n.x, n.y) <= 6)
              || sec.npcs?.find((n) => n.role === roleMap[info.interact]);
            if (matchNpc) return this.talkToNpc(matchNpc);
            if (info.interact !== 'noodle') {
              this.emit({ type: 'openModal', modal: info.interact });
              return true;
            }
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
    let pickedAny = false;
    let blockedCount = 0;
    for (const entry of here) {
      if (entry.item.kind === 'mission_item') {
        this.collectMissionItem(entry);
        pickedAny = true;
      } else if (entry.item.subtype === 'ammo') {
        p.ammo += entry.item.amount || 15;
        this.addLog(`Loaded +${entry.item.amount || 15} Energy Cells.`, 'loot');
        const idx = sec.items.indexOf(entry);
        if (idx !== -1) sec.items.splice(idx, 1);
        pickedAny = true;
      } else {
        const ok = this.addItemToInventory(p, entry.item, null, true);
        if (ok) {
          this.addLog(`Packed ${entry.item.name} into storage grid.`, 'loot');
          const idx = sec.items.indexOf(entry);
          if (idx !== -1) sec.items.splice(idx, 1);
          pickedAny = true;
        } else {
          blockedCount++;
        }
      }
    }
    if (blockedCount > 0) {
      this.addLog(`STORAGE CASE FULL! Rotate, drop, or salvage items in [I] to fit ${blockedCount} item(s).`, 'warn');
    }
    if (!pickedAny) return false;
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

  hasPistolEquipped(p = this.player) {
    const r = p?.equipment?.ranged;
    if (!r) return false;
    if (r.isPistol) return true;
    const id = String(r.id || '').toLowerCase();
    const nm = String(r.name || '').toLowerCase();
    return id.includes('pistol') || nm.includes('pistol') || nm.includes('sidearm');
  }

  getPrimaryMeleeWeapon() {
    const p = this.player;
    if (p.equipment.mainHand) return p.equipment.mainHand;
    if (this.hasCyber('mantis_blades')) {
      const base = CYBERNETICS.mantis_blades.passive.naturalWeapon;
      const lvlBonus = Math.floor((p.level - 1) / 2);
      return { ...base, id: 'mantis_blades', color: CYBERNETICS.mantis_blades.color, pv: base.pv + lvlBonus, pvCap: base.pvCap + lvlBonus };
    }
    if (this.hasCyber('gorilla_arms')) {
      const base = CYBERNETICS.gorilla_arms.passive.naturalWeapon;
      const lvlBonus = Math.floor((p.level - 1) / 2);
      return { ...base, id: 'gorilla_arms', color: CYBERNETICS.gorilla_arms.color, pv: base.pv + lvlBonus, pvCap: base.pvCap + lvlBonus };
    }
    if (this.hasCyber('monowire_whip')) {
      const base = CYBERNETICS.monowire_whip.passive.naturalWeapon;
      const lvlBonus = Math.floor((p.level - 1) / 2);
      return { ...base, id: 'monowire_whip', color: CYBERNETICS.monowire_whip.color, pv: base.pv + lvlBonus, pvCap: base.pvCap + lvlBonus };
    }
    if (this.hasPistolEquipped(p)) {
      const lvlBonus = Math.floor((p.level - 1) / 2);
      return {
        name: 'Gun-Fu Breach Kick',
        damage: '1d6+2',
        pv: 5 + lvlBonus,
        pvCap: 11 + lvlBonus,
        damageType: 'kinetic',
        knockback: 3,
        isBreachKick: true,
        color: '#fbbf24',
        accuracy: 2,
      };
    }
    if (p.equipment.ranged) {
      return {
        name: 'Tactical Stock Bash',
        damage: '1d6+1',
        pv: 4,
        pvCap: 9,
        damageType: 'kinetic',
        knockback: 2,
        isBreachKick: true,
        color: '#cbd5e1',
        accuracy: 1,
      };
    }
    return { name: 'Cyber-Fist', damage: '1d4', pv: 3, pvCap: 7, damageType: 'kinetic', knockback: 1, accuracy: 0 };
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

    const hs = this.getPlayerHeatState(p);
    let cybPV = 0;
    let equipCrit = 0;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.pvBonus) cybPV += cyb.passive.pvBonus;
    }
    for (const eq of Object.values(p.equipment || {})) {
      if (eq?.critBonus) equipCrit += eq.critBonus;
    }
    let bonusPV = (options.bonusPV || 0) + hs.pvBonus + cybPV;
    let bonusCrit = equipCrit;
    if (p.statuses.sandevistan > 0) bonusPV += 3;
    if (p.statuses.berserk > 0) bonusPV += 3;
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
        bonusPV,
        bonusCritChance: bonusCrit,
        guaranteedCrit: isAmbush || !!options.guaranteedCrit,
      });
      const hasPistol = this.hasPistolEquipped(p);
      const isPistolSlinger =
        hasPistol &&
        (weapon.isBreachKick || p.archetypeId === 'gunslinger');
      const kbSteps = Math.max(
        weapon.knockback || 0,
        strikeIndex === 0 && isPistolSlinger ? 3 : strikeIndex === 0 && hasPistol ? 2 : 0
      );

      const style =
        kbSteps >= 2 || weapon.knockback || weapon.destroyWalls
          ? 'heavy'
          : weapon.damageType === 'electric'
          ? 'electric'
          : weapon.name.toLowerCase().includes('mantis') || strikeIndex > 0
          ? 'cross'
          : 'slash';
      const col = res.crit
        ? '#fbbf24'
        : kbSteps >= 3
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
      if (strikeIndex === 0) {
        this.emit({ type: 'sound', name: style === 'heavy' ? 'melee_heavy' : 'slash' });
      }
      this.applyCombatResult(p, target, weapon, res, labelPrefix);
      if (res.hit && kbSteps > 0 && target.hp > 0) {
        const pushDist = res.glanced ? Math.max(1, kbSteps - 1) : kbSteps;
        if (kbSteps >= 3 && strikeIndex === 0) {
          this.addLog(`GUN-FU BREACH KICK launches ${target.name} ${pushDist} tiles back!`, 'crit');
          this.emit({ type: 'floatText', x: target.x, y: target.y, text: 'LAUNCHED!', color: '#fbbf24' });
          this.emit({ type: 'shake', amount: 2.4 });
        }
        this.knockbackActor(target, Math.sign(target.x - p.x), Math.sign(target.y - p.y), pushDist, 0, true);
      }
      if (isAmbush && res.hit && target.hp > 0) {
        target.statuses.bleed = Math.max(target.statuses.bleed || 0, 5);
      }
    };

    doStrike(mainW, '', 0);

    // Offhand & Spider-Rig extra-arm cascading attacks!
    const offhands = options.skipOffhands ? [] : this.getOffhandWeapons();
    let offChance = 0.4;
    if (this.hasCyber('spider_rig')) offChance += 0.4;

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

  getRangedSoundName(weapon, actor = null) {
    if (actor?.ai === 'hacker') return 'hack';
    const id = String(weapon?.id || '').toLowerCase();
    const nm = String(weapon?.name || '').toLowerCase();
    const mode = weapon?.fireMode || '';
    const dt = weapon?.damageType || '';

    if (mode === 'cone' || id.includes('shotgun') || nm.includes('shotgun') || nm.includes('flechette')) return 'shotgun';
    if (mode === 'pierce' || id.includes('railgun') || nm.includes('railgun') || nm.includes('gauss')) {
      return dt === 'neural' || id.includes('lance') || nm.includes('lance') ? 'neural_lance' : 'railgun';
    }
    if (mode === 'burst' || id.includes('smg') || nm.includes('smg')) return 'smg';
    if (mode === 'smart' || id.includes('smart_pistol')) return 'smart_pistol';
    if (actor?.ai === 'turret' || nm.includes('autocannon') || nm.includes('minigun') || nm.includes('cannon')) return 'autocannon';
    if (dt === 'electric' || id.includes('emp') || nm.includes('emp') || nm.includes('pulse')) return 'emp_gun';
    if (dt === 'thermal' || id.includes('plasma') || nm.includes('plasma') || nm.includes('torch')) {
      return nm.includes('laser') ? 'laser' : 'plasma';
    }
    if (dt === 'neural' || nm.includes('lance')) return 'neural_lance';
    if (nm.includes('laser')) return 'laser';
    return 'pistol';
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

    if (w.fireMode !== 'cone' && w.fireMode !== 'pierce') {
      const checkTarget = this.getActorAt(tx, ty, sec);
      if (checkTarget && checkTarget.isNpc) {
        this.addLog(`Hold fire! ${checkTarget.name} is a friendly city resident.`, 'warn');
        return false;
      }
    }

    p.ammo -= cost;
    const isAmbush = p.statuses.cloak > 0;
    if (isAmbush) p.statuses.cloak = 0;

    const hs = this.getPlayerHeatState(p);
    let traitRangedPV = 0;
    let traitRangedCrit = 0;
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.rangedPV) traitRangedPV += tr.effect.rangedPV;
      if (tr.effect?.rangedCrit) traitRangedCrit += tr.effect.rangedCrit;
    }
    let cybPV = 0;
    let cybCrit = 0;
    for (const cyb of this.getInstalledCyberDefs(p)) {
      if (cyb.passive?.pvBonus) cybPV += cyb.passive.pvBonus;
      if (cyb.passive?.rangedPV) cybPV += cyb.passive.rangedPV;
      if (cyb.passive?.rangedCritBonus) cybCrit += cyb.passive.rangedCritBonus;
    }
    let equipCrit = 0;
    for (const eq of Object.values(p.equipment || {})) {
      if (eq?.critBonus) equipCrit += eq.critBonus;
    }
    let bonusPV = traitRangedPV + cybPV + (p.statuses.stim > 0 ? 2 : 0) + (p.statuses.sandevistan > 0 ? 3 : 0) + (isAmbush ? 6 : 0) + hs.pvBonus;
    let bonusCrit = traitRangedCrit + cybCrit + equipCrit;

    if (!sec.safe && !options.freeAction) {
      const wHeat = this.getWeaponHeatCost(w);
      if (wHeat > 0) this.addPlayerHeat(wHeat);
    }

    const shotSound = this.getRangedSoundName(w);
    this.emit({ type: 'sound', name: shotSound });
    if (shotSound === 'shotgun' || shotSound === 'railgun') {
      this.emit({ type: 'shake', amount: shotSound === 'railgun' ? 3.2 : 2.1 });
    }
    // Loud gunfire echoes through the megablock and alerts nearby gangoon squads!
    const noiseRadius = shotSound === 'smart_pistol' ? 6 : shotSound === 'shotgun' || shotSound === 'railgun' ? 12 : 9;
    this.alertNearbyEnemies(p.x, p.y, noiseRadius);

    const fireSingleAtActor = (target, prefix = '', impactDelay = 0.055) => {
      const shotDist = distEuclid(p.x, p.y, target.x, target.y);
      const res = resolveAttack({
        rng: this.rng,
        attacker: p,
        defender: target,
        weapon: w,
        isRanged: true,
        bonusPV,
        bonusCritChance: bonusCrit,
        guaranteedCrit: isAmbush,
      });
      this.applyCombatResult(p, target, w, res, prefix, impactDelay);
      // Heavy weapon knockback (Shotgun blasts, Gauss Railgun, Plasma Rifle!)
      const baseKb = w.knockback || (w.fireMode === 'cone' ? 2 : w.fireMode === 'pierce' ? 2 : 0);
      if (res.hit && baseKb > 0 && target.hp > 0) {
        const pointBlankBonus = w.fireMode === 'cone' && shotDist <= 2.6 ? 1 : 0;
        const pushDist = res.glanced ? (pointBlankBonus > 0 ? 1 : 0) : baseKb + pointBlankBonus;
        if (pushDist > 0) {
          this.knockbackActor(target, Math.sign(target.x - p.x), Math.sign(target.y - p.y), pushDist);
        }
      }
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
        // Resolve closest-first so point-blank shotgun blasts bowl front gangoons into the squad behind them!
        const ordered = Array.from(hitActors).sort(
          (a, b) => distEuclid(p.x, p.y, a.x, a.y) - distEuclid(p.x, p.y, b.x, b.y)
        );
        for (const a of ordered) fireSingleAtActor(a, '[Flechette] ');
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
      if (target && target.isNpc) {
        this.addLog(`Hold fire! ${target.name} is a friendly city resident.`, 'warn');
        p.ammo += cost;
        return false;
      }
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
          fireSingleAtActor(target, shots > 1 ? `[Burst ${s + 1}] ` : '', 0.055 + s * 0.068);
        }
      } else {
        this.attackTile(tx, ty, w, true);
      }
    }

    if (!options.freeAction) {
      this.spendPlayerEnergy(1000);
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

  damageTile(x, y, dmg, fromPlayer = true) {
    const sec = this.currentSector;
    const idx = y * sec.width + x;
    const tile = sec.tiles[idx];
    const info = getTileInfo(tile);
    if (!info.destructible) return;

    if (info.explosive === 'fuel') {
      sec.tiles[idx] = TILES.FIRE;
      sec.fireTurns[idx] = 8;
      this.triggerExplosion(x, y, 2, '4d6+8', 'thermal', 'Fuel Canister Detonates!', false, fromPlayer);
      return;
    }
    if (info.explosive === 'cryo') {
      sec.tiles[idx] = TILES.WATER;
      this.triggerCryoBlast(x, y, 2, fromPlayer);
      return;
    }
    if (dmg >= 10) {
      sec.tiles[idx] = TILES.RUBBLE;
      this.addLog(`${info.name} shatters into debris!`, 'info');
      this.emit({ type: 'shake', amount: 1.6 });
      this.emit({ type: 'sound', name: 'hit' });
    }
  }

  applyCombatResult(attacker, defender, weapon, res, prefix = '', soundDelay = 0) {
    const isPlayerAtk = attacker === this.player;
    const isPlayerDef = defender === this.player;

    // Alert defender if attacked by player!
    if (isPlayerAtk && defender !== this.player && !defender.isAlly) {
      defender.alerted = true;
      defender.lastKnownTarget = { x: this.player.x, y: this.player.y };
    }

    if (res.glanced || res.penetrations <= 0) {
      this.addLog(`${prefix}${attacker.name}'s ${weapon.name} glances off ${defender.name}'s armor (PV ${res.totalPV} vs AV ${res.targetAV})!`, 'miss');
      this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'GLANCE', color: '#aabbcc' });
      this.emit({ type: 'sound', name: 'glance', delay: soundDelay });
      return;
    }

    // Apply damage through shield -> HP (ONLY credit player/allies so random NPC faction clashes never grant free XP!)
    const creditedToPlayer = isPlayerAtk || !!attacker?.isAlly;
    let finalDmg = res.damage;
    if (isPlayerAtk) {
      const hs = this.getPlayerHeatState(this.player);
      if (hs.damageMult !== 1) finalDmg = Math.max(1, Math.round(finalDmg * hs.damageMult));
      if ((this.player.statuses?.sandevistan || 0) > 0) {
        finalDmg = Math.max(1, Math.round(finalDmg * 1.25));
      }
      if ((this.player.statuses?.berserk || 0) > 0 && weapon?.kind !== 'ranged') {
        finalDmg = Math.max(1, Math.round(finalDmg * 1.6));
      }
    }
    const dirX = defender.x - attacker.x;
    const dirY = defender.y - attacker.y;
    defender._lastHitDirX = dirX;
    defender._lastHitDirY = dirY;
    defender._lastHitHeavy = !!(res.crit || res.penetrations >= 2 || weapon?.fireMode === 'cone' || weapon?.fireMode === 'pierce' || res.damageType === 'monomolecular');

    const sectorBefore = this.currentSector;
    const prevHp = defender.hp;
    const dealt = this.applyDirectDamage(defender, finalDmg, res.damageType, `${prefix}${attacker.name}`, creditedToPlayer);
    if (this.currentSector !== sectorBefore) return;
    const hpLost = Math.max(0, prevHp - Math.max(0, defender.hp));

    // Berserk Overdrive melee kill lifesteal (15% Max HP)
    if (isPlayerAtk && weapon?.kind !== 'ranged' && defender.hp <= 0 && (this.player.statuses?.berserk || 0) > 0) {
      const bHeal = Math.max(6, Math.round(this.player.maxHp * 0.15));
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + bHeal);
      this.emit({ type: 'floatText', x: this.player.x, y: this.player.y, text: `BERSERK +${bHeal}`, color: '#ef4444' });
    }

    // Per-hit Cyberware Heat Draw: Mantis Blades (+5), Gorilla Knuckles (+6), Monowire (+4), Spider-Rig Extra-Arm (+5)!
    if (isPlayerAtk && dealt > 0) {
      const isMantisStrike = !!(weapon?.isMantis || weapon?.heatOnHit || weapon?.name?.toLowerCase().includes('mantis'));
      if (isMantisStrike) {
        this.addPlayerHeat(weapon?.heatOnHit || 5);
      } else if (prefix.includes('[Extra-Arm]')) {
        this.addPlayerHeat(5);
      }
    }

    // Directional gore splatter whenever flesh/chassis is punctured (shield-only blocks don't bleed!)
    if (hpLost > 0 && defender.hp > 0) {
      const heavyHit = defender._lastHitHeavy || hpLost >= Math.max(10, (defender.maxHp || 30) * 0.25);
      this.spawnGoreSplatter(defender.x, defender.y, {
        intensity: heavyHit ? 'heavy' : 'light',
        dirX,
        dirY,
        isRobotic: !!defender.isRobotic,
        fx: defender.fx,
        fy: defender.fy,
      });
      if (heavyHit && !defender.isRobotic) {
        this.emit({ type: 'sound', name: 'gore', delay: soundDelay + 0.02 });
      }
    }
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
    if (isPlayerAtk || isPlayerDef || attacker?.isAlly || defender?.isAlly || this.currentSector.visible[defender.y * this.currentSector.width + defender.x] === 1) {
      this.addLog(
        `${prefix}${attacker.name} hits ${defender.name} with ${weapon.name} for ${dealt} ${res.damageType} dmg${penTag}${critTag}`,
        isPlayerAtk ? (res.crit ? 'crit' : 'combat') : isPlayerDef ? 'danger' : 'info'
      );
      this.emit({
        type: 'floatText',
        x: defender.x,
        y: defender.y,
        text: `${res.penetrations > 1 ? `${res.penetrations}x ` : ''}-${dealt}${res.crit ? '!' : ''}`,
        color: res.crit ? '#ffd700' : isPlayerDef ? '#ff3355' : '#00f5ff',
      });
    }
    this.emit({ type: 'sound', name: res.crit ? 'crit' : 'hit', delay: soundDelay });
    if ((isPlayerAtk || isPlayerDef) && (res.crit || res.penetrations >= 3)) this.emit({ type: 'shake', amount: 2.4 });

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
        if (defender === this.player && this.hasTrait('emp_insulated', defender)) {
          this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'FARADAY BLOCK!', color: '#38bdf8' });
        } else {
          defender.statuses.empStun = Math.max(defender.statuses.empStun || 0, 2);
          this.addLog(`${defender.name} is EMP-STUNNED!`, 'info');
          this.emit({ type: 'floatText', x: defender.x, y: defender.y, text: 'EMP STUN!', color: '#33bbff' });
          if (defender.missionRole === 'kidnap' && !defender.subdued) {
            this.subdueKidnapTarget(defender);
          }
        }
      }
      // Conductive water electric arc!
      if (res.damageType === 'electric') {
        const sec = this.currentSector;
        if (sec.tiles[defender.y * sec.width + defender.x] === TILES.WATER) {
          this.conductWaterShock(defender.x, defender.y, Math.round(res.damage * 0.65), defender, creditedToPlayer);
        }
      }
    }
  }

  applyDirectDamage(target, amount, damageType = 'kinetic', sourceLabel = '', fromPlayer = false) {
    if (!target || target.dead || amount <= 0) return 0;
    if (fromPlayer && target !== this.player && (!target.isAlly || target.isNpc)) {
      target.lastDamagedByPlayer = true;
      // Provoke neutral/allied factions immediately when the player attacks them!
      if (target.role === 'ripperdoc') {
        target.speechText = 'ARE YOU INSANE?! I\'M A RIPPERDOC — CLINIC LOCKDOWN!';
        target.speechTimer = 4.0;
        this.addLog(`${target.name} cries out — Ripperdocs don't fight back, but clinic blast doors slam shut!`, 'danger');
        this.triggerRipperClinicLockdown(this.currentSector);
      } else if (target.faction && !this.isHostileToPlayer(target)) {
        this.provokeFaction(target.faction, target, false);
      } else if (this.currentSector?.ripperClinicDoors?.length) {
        this.triggerRipperClinicLockdown(this.currentSector);
      }
    }
    let remaining = amount;

    // TOU (Toughness) Damage Resistance for the player (mitigates incoming combat & hazard damage!)
    if (target === this.player && sourceLabel !== 'Cyberware Thermal Meltdown' && sourceLabel !== 'Cyberware Overheat Shock') {
      const resPct = this.getPlayerResistance(target);
      if (resPct > 0) {
        remaining = Math.max(1, Math.round(remaining * (1 - resPct / 100)));
      }
    }

    // Electric trait modifiers for player (Faraday Bone-Lacing vs Unshielded Bus defect!)
    if (target === this.player && damageType === 'electric') {
      if (this.hasTrait('emp_insulated', target)) {
        remaining = Math.max(1, Math.round(remaining * 0.5));
      } else if (this.hasTrait('emp_vulnerability', target)) {
        remaining = Math.max(1, Math.round(remaining * 1.5));
        if (this.rng.chance(0.35)) {
          target.statuses.empStun = Math.max(target.statuses.empStun || 0, 2);
          this.addLog('UNSHIELDED BUS SHORT! Electric surge spikes +15 Heat & EMP-stuns you (2t)!', 'danger');
          this.emit({ type: 'floatText', x: target.x, y: target.y, text: 'BUS SHORT! +15H', color: '#38bdf8' });
          this.addPlayerHeat(15);
          if (this.gameOver) return remaining;
        }
      }
    }

    // Neural attacks bypass shields; EMP shreds shields faster!
    if (target.shield > 0 && damageType !== 'neural') {
      const shieldMult = damageType === 'electric' ? 1.5 : 1.0;
      const shieldAbsorb = Math.min(target.shield, Math.round(remaining * shieldMult));
      target.shield = Math.max(0, target.shield - shieldAbsorb);
      target.shieldDelay = 4;
      remaining = Math.max(0, remaining - Math.round(shieldAbsorb / shieldMult));

      // Reactive Shield Capacitor Charge + Thermal Draw (+4 Heat per absorbed hit) for player!
      if (target === this.player && this.hasCyber('reactive_shield')) {
        target.capacitorCharge = Math.min(40, (target.capacitorCharge || 0) + Math.round(shieldAbsorb * 0.8));
        if (shieldAbsorb > 0) this.addPlayerHeat(4);
      }
    }

    if (remaining > 0) {
      // Kidnap VIP protection: first time they drop to <= 35% HP (even on a huge crit!), they surrender ALIVE as SUBDUED!
      if (target !== this.player && !target.isNpc && target.missionRole === 'kidnap' && !target.subdued) {
        const nextHp = target.hp - remaining;
        if (nextHp <= Math.ceil((target.maxHp || 40) * 0.35)) {
          target.hp = Math.max(1, nextHp);
          this.subdueKidnapTarget(target);
          return amount;
        }
      }
      target.hp -= remaining;
      if (target === this.player && this.hasCyber('reactive_shield')) {
        target.capacitorCharge = Math.min(40, (target.capacitorCharge || 0) + Math.round(remaining * 0.5));
      }
    }

    // Neural-Tether Feedback: ANY damage dealt to player's allied drone is transmitted back as Heat!
    if (
      target !== this.player &&
      target.isAlly &&
      (target.isPlayerDrone || target.templateId === 'gun_drone' || target.templateId === 'emp_beetle')
    ) {
      const feedbackHeat = Math.max(1, Math.round(amount));
      this.addLog(`${target.name} took ${feedbackHeat} dmg — NEURAL FEEDBACK +${feedbackHeat} Heat!`, 'warn');
      this.emit({ type: 'floatText', x: this.player.x, y: this.player.y, text: `DRONE +${feedbackHeat}H`, color: '#fb923c' });
      this.addPlayerHeat(feedbackHeat);
    }

    // Check lethal damage
    if (target.hp <= 0) {
      if (target === this.player) {
        this.handlePlayerLethal(sourceLabel);
      } else if (target.isNpc) {
        this.handleNpcDeath(target, !!fromPlayer || !!target.lastDamagedByPlayer);
      } else {
        this.handleEnemyDeath(target, !!fromPlayer || !!target.lastDamagedByPlayer);
      }
    }
    return amount;
  }

  getWeaponHeatCost(w) {
    if (!w) return 0;
    // Standard firearms generate 0 Heat — Heat comes from Cyberware (e.g. Smart-Link Optics +4/shot)!
    if (w.kind === 'ranged' && this.hasCyber('smart_optics')) return 4;
    return 0;
  }

  spawnGoreSplatter(tx, ty, options = {}) {
    const sec = this.currentSector;
    if (!sec) return;
    if (!Array.isArray(sec.gore)) sec.gore = [];

    const {
      intensity = 'light',
      dirX = 0,
      dirY = 0,
      isRobotic = false,
      fx = null,
      fy = null,
    } = options;

    const cx = Number.isFinite(fx) ? fx : tx + 0.5;
    const cy = Number.isFinite(fy) ? fy : ty + 0.5;
    const hasDir = Math.hypot(dirX, dirY) > 0.01;
    const baseAngle = hasDir ? Math.atan2(dirY, dirX) : this.rng.float(0, Math.PI * 2);

    const bloodPalette = ['#5c0714', '#7f0a1b', '#9f1229', '#b91c1c', '#dc143c'];
    const oilPalette = ['#090f1d', '#111827', '#1e293b', '#0e7490'];
    const palette = isRobotic ? oilPalette : bloodPalette;

    const pushDecal = (d) => {
      const gx = Math.floor(d.x);
      const gy = Math.floor(d.y);
      if (gx < 0 || gx >= sec.width || gy < 0 || gy >= sec.height) return;
      sec.gore.push(d);
    };

    if (intensity === 'drip') {
      pushDecal({
        kind: isRobotic ? 'oil' : 'droplet',
        x: cx + this.rng.float(-0.26, 0.26),
        y: cy + this.rng.float(-0.26, 0.26),
        r: this.rng.float(0.07, 0.13),
        color: this.rng.pick(palette),
        alpha: this.rng.float(0.7, 0.9),
      });
    } else if (intensity === 'light') {
      const drops = this.rng.int(3, 5);
      for (let i = 0; i < drops; i++) {
        const ang = hasDir ? baseAngle + this.rng.float(-0.85, 0.85) : this.rng.float(0, Math.PI * 2);
        const dist = this.rng.float(0.12, 0.72);
        pushDecal({
          kind: isRobotic ? 'oil' : 'droplet',
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist,
          r: this.rng.float(0.06, 0.15),
          color: this.rng.pick(palette),
          alpha: this.rng.float(0.68, 0.92),
        });
      }
      if (hasDir) {
        pushDecal({
          kind: isRobotic ? 'oil' : 'streak',
          x: cx + Math.cos(baseAngle) * 0.22,
          y: cy + Math.sin(baseAngle) * 0.22,
          angle: baseAngle + this.rng.float(-0.25, 0.25),
          len: this.rng.float(0.32, 0.65),
          r: this.rng.float(0.05, 0.1),
          color: this.rng.pick(palette),
          alpha: 0.82,
        });
      }
    } else if (intensity === 'heavy') {
      const drops = this.rng.int(6, 10);
      for (let i = 0; i < drops; i++) {
        const ang = hasDir ? baseAngle + this.rng.float(-0.75, 0.75) : this.rng.float(0, Math.PI * 2);
        const dist = this.rng.float(0.12, 1.05);
        pushDecal({
          kind: isRobotic ? 'oil' : 'droplet',
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist,
          r: this.rng.float(0.08, 0.2),
          color: this.rng.pick(palette),
          alpha: this.rng.float(0.75, 0.96),
        });
      }
      for (let s = 0; s < 2; s++) {
        const ang = baseAngle + this.rng.float(-0.45, 0.45);
        pushDecal({
          kind: isRobotic ? 'oil' : 'streak',
          x: cx + Math.cos(ang) * 0.2,
          y: cy + Math.sin(ang) * 0.2,
          angle: ang,
          len: this.rng.float(0.45, 0.95),
          r: this.rng.float(0.07, 0.13),
          color: this.rng.pick(palette),
          alpha: 0.88,
        });
      }
      if (!isRobotic) {
        const gAng = baseAngle + this.rng.float(-0.6, 0.6);
        const gDist = this.rng.float(0.25, 0.85);
        pushDecal({
          kind: 'gib',
          x: cx + Math.cos(gAng) * gDist,
          y: cy + Math.sin(gAng) * gDist,
          r: this.rng.float(0.08, 0.14),
          color: '#7f1d1d',
          bone: this.rng.chance(0.35),
          alpha: 0.95,
        });
      }
    } else if (intensity === 'death' || intensity === 'extreme' || intensity === 'head_explode') {
      const isHead = intensity === 'head_explode';
      const isExtreme = intensity === 'extreme' || isHead;
      // Central crimson blood pool (or hydraulic oil pool for robots)
      const pools = isHead ? 3 : isExtreme ? 2 : 1;
      for (let pIdx = 0; pIdx < pools; pIdx++) {
        pushDecal({
          kind: isRobotic ? 'oil' : 'pool',
          x: cx + this.rng.float(-0.24, 0.24),
          y: cy + this.rng.float(-0.24, 0.24),
          r: this.rng.float(isHead ? 0.46 : 0.34, isHead ? 0.72 : 0.56),
          color: isRobotic ? '#090f1d' : (pIdx === 0 ? '#6e0817' : '#991122'),
          alpha: 0.9,
        });
      }
      // Radiating arterial spray streaks
      const streakCount = isHead ? 10 : isExtreme ? 6 : 3;
      for (let s = 0; s < streakCount; s++) {
        const ang = isHead
          ? (s / streakCount) * Math.PI * 2 + this.rng.float(-0.25, 0.25)
          : hasDir && s < 2
          ? baseAngle + this.rng.float(-0.45, 0.45)
          : this.rng.float(0, Math.PI * 2);
        const dist = this.rng.float(0.18, isHead ? 0.65 : 0.42);
        pushDecal({
          kind: isRobotic ? 'oil' : 'streak',
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist,
          angle: ang,
          len: this.rng.float(isHead ? 0.75 : 0.45, isHead ? 1.55 : 1.05),
          r: this.rng.float(0.08, isHead ? 0.17 : 0.13),
          color: this.rng.pick(palette),
          alpha: this.rng.float(0.8, 0.96),
        });
      }
      // Splattered droplets across surrounding tiles
      const dropCount = isHead ? 26 : isExtreme ? 16 : 9;
      for (let i = 0; i < dropCount; i++) {
        const ang = this.rng.float(0, Math.PI * 2);
        const dist = this.rng.float(0.2, isHead ? 2.2 : isExtreme ? 1.45 : 1.0);
        pushDecal({
          kind: isRobotic ? 'oil' : 'droplet',
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist,
          r: this.rng.float(0.06, isHead ? 0.24 : 0.18),
          color: this.rng.pick(palette),
          alpha: this.rng.float(0.74, 0.96),
        });
      }
      // Meat gibs, bone shards & skull/chrome fragments!
      const gibCount = isHead ? 12 : isExtreme ? 6 : 3;
      for (let g = 0; g < gibCount; g++) {
        const ang = this.rng.float(0, Math.PI * 2);
        const dist = this.rng.float(0.28, isHead ? 2.1 : isExtreme ? 1.35 : 0.92);
        pushDecal({
          kind: isRobotic ? 'scrap' : (isHead && g < 5 ? 'skull_frag' : 'gib'),
          x: cx + Math.cos(ang) * dist,
          y: cy + Math.sin(ang) * dist,
          r: this.rng.float(0.09, isHead ? 0.18 : 0.15),
          color: isRobotic ? '#475569' : (isHead && g < 4 ? '#f1f5f9' : '#7f1d1d'),
          bone: !isRobotic && (isHead || this.rng.chance(0.45)),
          chrome: isHead && g >= 5 && g < 8,
          alpha: 0.96,
        });
      }
    }

    // Keep persistent sector gore decals bounded for locked 60 FPS
    if (sec.gore.length > 260) {
      sec.gore.splice(0, sec.gore.length - 260);
    }

    // Emit dynamic flying gore particles for real-time visceral splat!
    if (intensity !== 'drip') {
      this.emit({
        type: 'goreBurst',
        x: cx - 0.5,
        y: cy - 0.5,
        dirAngle: hasDir ? baseAngle : null,
        intensity,
        isRobotic,
        headExplode: intensity === 'head_explode',
      });
    }
  }

  triggerCranialDetonation(abilityName = 'Cyberware') {
    const p = this.player;
    p.headBlown = true;
    p.hp = 0;
    p.statuses.sandevistan = 0;
    p.statuses.cloak = 0;
    this.deathCause = 'CRANIAL DETONATION';
    this.deathDetail = `Overheated ${abilityName} ruptured ${p.name}'s skull in a shower of chrome, bone, and gore!`;
    this.gameOver = true;

    this.spawnGoreSplatter(p.x, p.y, {
      intensity: 'head_explode',
      isRobotic: false,
      fx: p.fx,
      fy: p.fy,
    });
    this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2.8, color: '#dc143c' });
    this.emit({ type: 'shake', amount: 6.0 });
    this.emit({ type: 'sound', name: 'head_explode' });
    this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'HEAD EXPLODED!', color: '#ff1133' });

    if (this.hasCyber('biomonitor')) {
      this.addLog('BIOMONITOR SECOND HEART FAILED: No cranial brainstem signal detected!', 'danger');
    }
    this.addLog(
      `=== CRANIAL DETONATION === Overheated ${abilityName} blew ${p.name}'s head clean off on Turn ${this.turn}!`,
      'danger'
    );
  }

  resleeveCloneInHub() {
    if (this.mode !== 'roleplay') return false;
    const p = this.player;
    const loss = Math.min(p.eddies, Math.round(p.eddies * 0.25));
    p.eddies -= loss;
    p.headBlown = false;
    p.hp = p.maxHp;
    p.shield = p.maxShield;
    p.ram = p.maxRam;
    p.heat = 0;
    p.statuses = {};
    this.gameOver = false;
    this.deathCause = null;
    this.deathDetail = null;
    this.enterSector(1, 1, 1);
    this.addLog(`TRAUMA-TEAM RE-SLEEVE: Cloned replacement cranium in Rust Market (-${loss}€$). Watch your thermal gauge!`, 'warn');
    this.emit({ type: 'sound', name: 'heal' });
    return true;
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
    this.spawnGoreSplatter(p.x, p.y, { intensity: 'death', isRobotic: false, fx: p.fx, fy: p.fy });
    if (this.mode === 'roleplay') {
      const loss = Math.min(p.eddies, Math.round(p.eddies * 0.15));
      p.eddies -= loss;
      this.addLog(`FLATLINED by ${sourceLabel || 'hostile fire'}! Trauma-Team extracted you to Rust Market (-${loss} Eddies).`, 'danger');
      this.enterSector(1, 1, 1);
      return;
    }

    p.hp = 0;
    this.deathCause = 'FLATLINED';
    this.deathDetail = `Killed by ${sourceLabel || 'lethal trauma'} on Turn ${this.turn}.`;
    this.gameOver = true;
    this.addLog(`=== FLATLINED === Killed by ${sourceLabel || 'lethal trauma'} on Turn ${this.turn}.`, 'danger');
    this.emit({ type: 'sound', name: 'death' });
  }

  handleEnemyDeath(enemy, creditedToPlayer = false) {
    const p = this.player;
    const sec = this.currentSector;
    enemy.hp = 0;

    // Persistent floor gore / hydraulic oil splatter on every enemy kill!
    this.spawnGoreSplatter(enemy.x, enemy.y, {
      intensity: enemy._lastHitHeavy || enemy.isBoss ? 'extreme' : 'death',
      dirX: enemy._lastHitDirX || 0,
      dirY: enemy._lastHitDirY || 0,
      isRobotic: !!enemy.isRobotic,
      fx: enemy.fx,
      fy: enemy.fy,
    });
    if (!enemy.isRobotic) {
      this.emit({ type: 'sound', name: 'gore', delay: 0.02 });
    }

    if (enemy.isAlly) {
      this.addLog(`Allied ${enemy.name} destroyed!`, 'warn');
      return;
    }

    // If two random hostile factions killed each other with ZERO player involvement:
    // drop loot on the floor as normal, but grant NO XP, NO kill count, and NO contract progress!
    if (!creditedToPlayer) {
      if (sec.visible[enemy.y * sec.width + enemy.x] === 1) {
        this.addLog(`[Faction Clash] ${enemy.name} was taken down in crossfire.`, 'info');
        this.emit({ type: 'deathBurst', x: enemy.x, y: enemy.y, color: enemy.color, isRobotic: enemy.isRobotic });
      }
      if (enemy.isBoss || this.rng.chance(0.08)) {
        const drops = generateLootDrop(this.rng, Math.max(sec.tier, enemy.tier), enemy.isBoss);
        for (const it of drops) {
          sec.items.push({ x: enemy.x, y: enemy.y, item: it });
        }
      }
      return;
    }

    p.kills++;
    const ammoDrop = this.rng.chance(0.55) ? this.rng.int(1, 3) : 0;
    if (ammoDrop > 0) p.ammo += ammoDrop;
    const xpGain = Math.max(8, Math.round(enemy.xp || 24));
    this.gainXP(xpGain);
    this.addLog(`${enemy.name} neutralized! (+${xpGain} XP${ammoDrop > 0 ? `, +${ammoDrop} Cells` : ''})`, 'kill');
    this.emit({ type: 'sound', name: 'kill' });
    this.emit({ type: 'deathBurst', x: enemy.x, y: enemy.y, color: enemy.color, isRobotic: enemy.isRobotic });

    // Sanguine Nanophages Qud trait: organic kills restore HP (no heat venting!)
    if (!enemy.isRobotic && this.hasTrait('vampiric_nanites', p)) {
      const vampHeal = Math.max(5, Math.round(p.maxHp * 0.1));
      p.hp = Math.min(p.maxHp, p.hp + vampHeal);
      this.addLog(`Sanguine Nanophages siphon +${vampHeal} HP!`, 'heal');
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: `+${vampHeal} HP`, color: '#fb7185' });
    }

    // Scarce loot drop (gear & chrome drops are rare — earn Eddies via contracts & prized hauls!)
    const dropChance = 0.16 + (this.hasTrait('scavenger_eye', p) ? 0.12 : 0);
    if (enemy.isBoss || this.rng.chance(dropChance)) {
      const drops = generateLootDrop(this.rng, Math.max(sec.tier, enemy.tier), enemy.isBoss);
      for (const it of drops) {
        sec.items.push({ x: enemy.x, y: enemy.y, item: it });
      }
      if (enemy.isBoss) {
        this.addLog(`BOSS LOOT DROPPED by ${enemy.name}!`, 'crit');
      }
    }

    if (enemy.missionRole === 'kidnap') {
      const m = this.contracts?.find((c) => c.id === enemy.missionId);
      if (m && !m.completed && !m.failed) {
        m.failed = true;
        this.addLog(`MISSION FAILED: ${enemy.name} was killed instead of captured alive!`, 'danger');
        this.emit({ type: 'floatText', x: enemy.x, y: enemy.y, text: 'VIP KILLED — FAILED!', color: '#ff1f44' });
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
      p.nextXp = Math.round(p.nextXp * 1.62);
      p.statPoints += 2;
      this.recalcPlayerStats(p, false);
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      this.addLog(`LEVEL UP! Reached Level ${p.level} (+2 Stat Pts). Press [P] to invest in STR, AGI, TOU, or INT!`, 'crit');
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

    const checkOverheatRisk = () => {
      if (!this.isPlayerOverheated(p)) return false;
      if (this.rng.chance(0.25)) {
        this.triggerCranialDetonation(ab.name);
        return true;
      }
      const spikeDmg = Math.max(5, Math.round(p.maxHp * 0.08));
      this.addLog(
        `CRITICAL WARNING: Firing ${ab.name} while OVERHEATED! Skull conduits nearly ruptured (25% cranial pop survived, -${spikeDmg} neural dmg)!`,
        'danger'
      );
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: `NEAR POP! -${spikeDmg}`, color: '#ff2244' });
      this.emit({ type: 'sound', name: 'overheat' });
      this.emit({ type: 'shake', amount: 2.8 });
      this.spawnGoreSplatter(p.x, p.y, { intensity: 'light', isRobotic: false, fx: p.fx, fy: p.fy });
      this.applyDirectDamage(p, spikeDmg, 'neural', 'Overheated Cyberware Surge', false);
      return this.gameOver;
    };

    // Special case: Chrono-Anchor second press rewinds immediately even while on cooldown!
    if (abilityId === 'chrono_anchor' && p.chronoAnchor) {
      if (checkOverheatRisk()) return true;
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

    let cyberDmgMult = 1.0;
    let cdReduction = 0;
    for (const tr of this.getPlayerTraits(p)) {
      if (tr.effect?.cyberDmgMult) cyberDmgMult *= tr.effect.cyberDmgMult;
      if (tr.effect?.cdReduction) cdReduction += tr.effect.cdReduction;
    }

    const commitCost = () => {
      const cdVal = cdReduction > 0 && ab.cooldown > 1
        ? Math.max(1, Math.round(ab.cooldown * (1 - clamp(cdReduction, 0, 0.4))))
        : ab.cooldown;
      p.cooldowns[abilityId] = cdVal;
      if (ab.ramCost) p.ram = Math.max(0, p.ram - ab.ramCost);
      if (ab.heatCost) this.addPlayerHeat(ab.heatCost);
      if (ab.energyCost > 0) this.spendPlayerEnergy(ab.energyCost);
      else this.updateFOV();
    };

    switch (abilityId) {
      case 'sandevistan_surge': {
        if (checkOverheatRisk()) return true;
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
        if (checkOverheatRisk()) return true;
        this.afterimages.push({ x: p.x, y: p.y, alpha: 0.9, color: '#f472b6' });
        const leapFromX = p.x;
        const leapFromY = p.y;
        p.x = landing.x;
        p.y = landing.y;
        p.fx = landing.x + 0.5;
        p.fy = landing.y + 0.5;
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
        if (checkOverheatRisk()) return true;
        const intBonus = Math.max(0, statMod(this.getPlayerStat('INT'))) * 5 + (p.level - 1) * 4;
        const techMult = target.isRobotic || target.hasCyberware ? 1.5 : 1.0;
        const dmg = Math.round((this.rng.rollDice('3d6+10') + intBonus) * cyberDmgMult * techMult);
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: target.x, y2: target.y, color: '#39ff14', curved: true });
        this.emit({ type: 'sound', name: 'hack' });
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: `BURN -${dmg}`, color: '#39ff14' });
        this.addLog(`SYNAPSE BURNOUT fries ${target.name} for ${dmg} neural damage!`, 'crit');
        this.applyDirectDamage(target, dmg, 'neural', 'Synapse Burnout', true);
        if (target.hp <= 0) {
          // Neural detonation on kill!
          this.triggerExplosion(target.x, target.y, 1, '2d6+4', 'electric', 'Cyberware Overload!', false, true);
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
        if (checkOverheatRisk()) return true;
        if (target.isBoss) {
          this.addLog('Boss Black-ICE firewall blocks full Hijack — dealing heavy EMP Stun instead!', 'warn');
          target.statuses.empStun = 3;
          this.applyDirectDamage(target, 18, 'neural', 'Daemon Hijack', true);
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
        if (checkOverheatRisk()) return true;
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
        if (checkOverheatRisk()) return true;
        this.addLog(`SPIDER-RIG QUAD FLURRY hits ${adj.length} adjacent foes with all arms!`, 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 1, color: '#ff9d00' });
        for (const en of adj) {
          this.performPlayerMelee(en, { freeAction: true });
        }
        commitCost();
        return true;
      }

      case 'phase_cloak': {
        if (checkOverheatRisk()) return true;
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
        if (checkOverheatRisk()) return true;
        const dKey = abilityId === 'deploy_gun_drone' ? 'gun_drone' : 'emp_beetle';
        const tpl = ALLY_DRONES[dKey];
        const scale = 1 + (p.level - 1) * 0.2 + Math.max(0, statMod(this.getPlayerStat('INT'))) * 0.08;
        const drone = {
          ...tpl,
          uid: `ally_${dKey}_${Math.random().toString(36).slice(2, 7)}`,
          templateId: dKey,
          isPlayerDrone: true,
          x: spot.x,
          y: spot.y,
          fx: spot.x + 0.5,
          fy: spot.y + 0.5,
          rtAttackCd: 0.25,
          hp: Math.round(tpl.hp * scale),
          maxHp: Math.round(tpl.hp * scale),
          shield: 0,
          maxShield: 0,
          baseAV: tpl.av + Math.floor((p.level - 1) / 3),
          weapon: { ...tpl.weapon, pv: tpl.weapon.pv + Math.floor((p.level - 1) / 2) },
          armorShredded: 0,
          energy: 500,
          stats: { STR: 16, AGI: 18, TOU: 14, INT: 14 },
          statuses: {},
          getAV() { return Math.max(0, this.baseAV - this.armorShredded); },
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
        if (checkOverheatRisk()) return true;
        const target = this.getActorAt(tx, ty, sec);
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: tx, y2: ty, color: '#ffd000' });
        this.emit({ type: 'sound', name: 'grapple' });

        if (target && target !== p && !target.isNpc) {
          // Yank enemy next to player + Stun 2 + Impact damage!
          const pullPos = this.findAdjacentFreeTile(p.x, p.y, target.x, target.y);
          if (pullPos) {
            target.x = pullPos.x;
            target.y = pullPos.y;
            target.fx = pullPos.x + 0.5;
            target.fy = pullPos.y + 0.5;
          }
          const dmg = this.rng.rollDice('2d6+4');
          target.statuses.empStun = Math.max(target.statuses.empStun || 0, 2);
          this.addLog(`MAG-GRAPPLE yanks ${target.name} into melee range (-${dmg} dmg, STUNNED 2t)!`, 'crit');
          this.applyDirectDamage(target, dmg, 'kinetic', 'Mag-Grapple', true);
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
        p.fx = dest.x + 0.5;
        p.fy = dest.y + 0.5;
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
        if (checkOverheatRisk()) return true;
        this.afterimages.push({ x: p.x, y: p.y, alpha: 0.85, color: '#fb923c' });
        const jFromX = p.x;
        const jFromY = p.y;
        p.x = tx;
        p.y = ty;
        p.fx = tx + 0.5;
        p.fy = ty + 0.5;
        this.emit({ type: 'slide', actorId: 'player', fromX: jFromX, fromY: jFromY, toX: tx, toY: ty, duration: 0.2, arc: true });
        this.emit({ type: 'shockwave', x: tx, y: ty, radius: 2, color: '#ff6a00' });
        this.emit({ type: 'shake', amount: 3.4 });
        this.emit({ type: 'sound', name: 'explosion' });
        this.addLog('ROCKET SLAM! Kinetic shockwave rocks the area!', 'crit');
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          if (distChebyshev(tx, ty, en.x, en.y) <= 1) {
            const dmg = this.rng.rollDice('3d6+5');
            this.applyDirectDamage(en, dmg, 'kinetic', 'Rocket Slam', true);
            if (en.hp > 0) {
              this.knockbackActor(en, Math.sign(en.x - tx), Math.sign(en.y - ty), 2, 0, true);
            }
          }
        }
        commitCost();
        return true;
      }

      case 'emp_nova': {
        if (checkOverheatRisk()) return true;
        const charge = p.capacitorCharge || 0;
        p.capacitorCharge = 0;
        const baseDmg = this.rng.rollDice('2d8+8') + charge;
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 3, color: '#33bbff' });
        this.emit({ type: 'shake', amount: 3.0 });
        this.emit({ type: 'sound', name: 'emp' });
        this.addLog(`EMP NOVA unleashed! (Capacitor Bonus +${charge}, Radius 3)`, 'crit');
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          if (distEuclid(p.x, p.y, en.x, en.y) <= 3.5) {
            const mult = en.isRobotic || en.hasCyberware ? 1.4 : 1.0;
            const d = Math.round(baseDmg * mult);
            en.statuses.empStun = Math.max(en.statuses.empStun || 0, 3);
            this.emit({ type: 'floatText', x: en.x, y: en.y, text: `EMP -${d}`, color: '#33bbff' });
            this.applyDirectDamage(en, d, 'electric', 'EMP Nova', true);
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
        if (checkOverheatRisk()) return true;
        this.addLog(`SMART-OPTICS MULTI-LOCK SALVO locks onto ${targets.length} targets!`, 'crit');
        for (const t of targets) {
          this.fireRangedAt(t.x, t.y, { freeAction: true, freeAmmo: false });
        }
        commitCost();
        return true;
      }

      case 'thermal_purge': {
        if (tx === null || ty === null) return false;
        if (checkOverheatRisk()) return true;
        const vented = Math.min(50, Math.round(p.heat));
        p.heat = Math.max(0, p.heat - vented);
        if (p.heat < p.maxHeat * 0.6) {
          p.statuses.overheat = 0;
          p.statuses.torpor = 0;
        }
        const angle = Math.atan2(ty - p.y, tx - p.x);
        const bonus = Math.round(vented * 0.5);
        this.addLog(`THERMAL PURGE! Vented ${vented} Heat as a molten plasma cone (+${bonus} dmg)!`, 'crit');
        this.emit({ type: 'sound', name: 'explosion' });
        this.emit({ type: 'shake', amount: 2.8 });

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
                this.applyDirectDamage(actor, dmg, 'thermal', 'Plasma Vent', true);
              }
            }
          }
        }
        commitCost();
        return true;
      }

      case 'nanite_surge': {
        if (checkOverheatRisk()) return true;
        const heal = Math.round(p.maxHp * 0.35);
        p.hp = Math.min(p.maxHp, p.hp + heal);
        p.heat = Math.max(0, p.heat - 20);
        p.statuses.bleed = 0;
        p.statuses.burn = 0;
        if (p.statuses.overheat > 0) p.statuses.overheat = Math.max(0, p.statuses.overheat - 2);
        if (p.statuses.torpor > 0) p.statuses.torpor = Math.max(0, p.statuses.torpor - 2);
        p.armorShredded = 0;
        this.addLog(`NANITE SURGE: Restored +${heal} HP, purged statuses, vented 20 Heat.`, 'heal');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: `+${heal} HP`, color: '#44ffaa' });
        this.emit({ type: 'sound', name: 'heal' });
        commitCost();
        return true;
      }

      case 'chrono_anchor': {
        if (checkOverheatRisk()) return true;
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

      // === NEW CYBERWARE VARIANT ABILITIES ===

      case 'hack_pyro_burn': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Thermal Overwrite requires a target within range 8.', 'warn');
          return false;
        }
        if (distChebyshev(p.x, p.y, target.x, target.y) > ab.range) {
          this.addLog('Target out of Cyberdeck range (8).', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        const intelMod = Math.max(0, statMod(this.getPlayerStat('INT')));
        const dmg = Math.round((16 + intelMod * 4 + p.level * 4 + this.rng.int(1, 8)) * cyberDmgMult);
        target.statuses = target.statuses || {};
        target.statuses.burn = Math.max(target.statuses.burn || 0, 5);
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const fx = target.x + ox;
            const fy = target.y + oy;
            if (fx <= 0 || fx >= sec.width - 1 || fy <= 0 || fy >= sec.height - 1) continue;
            const t = sec.tiles[fy * sec.width + fx];
            if ((t === TILES.FLOOR || t === TILES.BUILDING_FLOOR) && ((ox === 0 && oy === 0) || this.rng.chance(0.55))) {
              sec.tiles[fy * sec.width + fx] = TILES.FIRE;
              sec.fireTurns[fy * sec.width + fx] = 6;
            }
          }
        }
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: target.x, y2: target.y, color: '#f97316', curved: true });
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: `IGNITED -${dmg}`, color: '#f97316' });
        this.emit({ type: 'impactBurst', x: target.x, y: target.y, count: 14, color: '#f97316', speed: 3.2 });
        this.emit({ type: 'sound', name: 'explosion' });
        this.addLog(`THERMAL OVERWRITE cooks ${target.name}'s chrome for ${dmg} Thermal dmg + 5t Burn!`, 'crit');
        this.applyDirectDamage(target, dmg, 'thermal', 'Thermal Overwrite', true);
        commitCost();
        return true;
      }

      case 'hack_static_blind': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Optic-Arc Scramble requires a target within range 8.', 'warn');
          return false;
        }
        if (distChebyshev(p.x, p.y, target.x, target.y) > ab.range) {
          this.addLog('Target out of Cyberdeck range (8).', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        const intelMod = Math.max(0, statMod(this.getPlayerStat('INT')));
        const dmg = Math.round((15 + intelMod * 4 + p.level * 3 + this.rng.int(1, 6)) * cyberDmgMult);
        target.statuses = target.statuses || {};
        target.statuses.blind = Math.max(target.statuses.blind || 0, 5);
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: target.x, y2: target.y, color: '#38bdf8', curved: true });
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: `SCRAMBLED -${dmg}`, color: '#38bdf8' });
        this.emit({ type: 'impactBurst', x: target.x, y: target.y, count: 12, color: '#38bdf8', speed: 3.0 });
        this.emit({ type: 'sound', name: 'emp' });
        this.addLog(`OPTIC-ARC SCRAMBLE electrocutes ${target.name} for ${dmg} Electric dmg & scrambles optics (-3 PV, -30% dmg, 5t)!`, 'crit');
        this.applyDirectDamage(target, dmg, 'electric', 'Optic-Arc Scramble', true);
        if (sec.tiles[target.y * sec.width + target.x] === TILES.WATER) {
          this.conductWaterShock(target.x, target.y, Math.round(dmg * 0.7), target, true);
        }
        commitCost();
        return true;
      }

      case 'hack_cranial_cascade': {
        const initial = this.getActorAt(tx, ty, sec);
        if (!initial || initial === p || initial.isAlly) {
          this.addLog('Cranial Cascade requires a target within range 8.', 'warn');
          return false;
        }
        if (distChebyshev(p.x, p.y, initial.x, initial.y) > ab.range) {
          this.addLog('Target out of Blackwall range (8).', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        const intelMod = Math.max(0, statMod(this.getPlayerStat('INT')));
        const baseDmg = Math.round((26 + intelMod * 5 + p.level * 4 + this.rng.int(2, 10)) * cyberDmgMult);

        commitCost();
        if (this.gameOver) return true;

        const hitSet = new Set();
        let current = initial;
        let prevX = p.x;
        let prevY = p.y;
        let jumps = 0;
        const maxJumps = 6;

        while (current && jumps < maxJumps && !this.gameOver) {
          hitSet.add(current.uid || current);
          const jumpDmg = Math.max(12, Math.round(baseDmg * Math.pow(0.9, jumps)));
          this.emit({ type: 'beam', x1: prevX, y1: prevY, x2: current.x, y2: current.y, color: '#ff1f44', curved: true });
          const willPop = current.hp <= jumpDmg;
          this.emit({
            type: 'floatText',
            x: current.x,
            y: current.y,
            text: willPop ? 'HEAD POPPED!' : `CRANIAL -${jumpDmg}`,
            color: '#ff1f44',
          });
          if (willPop) {
            this.spawnGoreSplatter(current.x, current.y, { intensity: 'extreme', isRobotic: !!current.isRobotic, fx: current.fx, fy: current.fy });
            this.emit({ type: 'shockwave', x: current.x, y: current.y, radius: 1.8, color: '#ff1f44' });
            this.emit({ type: 'sound', name: 'head_pop' });
            this.addLog(`CRANIAL CASCADE detonates ${current.name}'s skull (${jumpDmg} neural dmg)!`, 'danger');
          } else {
            this.emit({ type: 'sound', name: 'hack' });
            this.addLog(`CRANIAL CASCADE fries ${current.name}'s cortex for ${jumpDmg} neural dmg!`, 'crit');
          }

          prevX = current.x;
          prevY = current.y;
          this.applyDirectDamage(current, jumpDmg, 'neural', 'Cranial Cascade', true);

          let nextVictim = null;
          let bestD = 4.6;
          for (const cand of sec.enemies) {
            if (cand.hp <= 0 || cand.isAlly || hitSet.has(cand.uid || cand)) continue;
            const d = distEuclid(prevX, prevY, cand.x, cand.y);
            if (d <= bestD) {
              bestD = d;
              nextVictim = cand;
            }
          }
          if (!nextVictim) break;

          jumps++;
          this.addLog(`BLACKWALL CASCADE JUMPS (#${jumps}) → +22 feedback Heat slams into YOUR chrome!`, 'warn');
          this.emit({ type: 'floatText', x: p.x, y: p.y, text: `CASCADE +22H!`, color: '#ff4d2e' });
          this.addPlayerHeat(22);
          if (this.gameOver) return true;

          if (this.isPlayerOverheated(p)) {
            if (this.rng.chance(0.35)) {
              p.headBlown = true;
              p.hp = 0;
              this.gameOver = true;
              this.deathCause = 'CRANIAL DETONATION';
              this.deathDetail = `Cranial Cascade Blackwall feedback jumped ${jumps} times and blew your own skull apart!`;
              this.spawnGoreSplatter(p.x, p.y, { intensity: 'extreme', isRobotic: false, fx: p.fx, fy: p.fy });
              this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'BLACKWALL HEAD POP!', color: '#ff0033' });
              this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 3.0, color: '#ff0033' });
              this.emit({ type: 'shake', amount: 6.5 });
              this.emit({ type: 'sound', name: 'head_pop' });
              this.addLog('=== BLACKWALL SELF-DETONATION === Cranial Cascade chained too far and BLEW YOUR OWN HEAD UP!', 'danger');
              return true;
            }
          }
          current = nextVictim;
        }
        return true;
      }

      case 'mark_weakpoint': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly) {
          this.addLog('Mark Target requires a target within range 10.', 'warn');
          return false;
        }
        if (distChebyshev(p.x, p.y, target.x, target.y) > ab.range) {
          this.addLog('Target out of optic range (10).', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        target.statuses = target.statuses || {};
        target.statuses.marked = Math.max(target.statuses.marked || 0, 6);
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: 'WEAKPOINT MARKED!', color: '#f59e0b' });
        this.emit({ type: 'sound', name: 'scan' });
        this.addLog(`PREDATOR OPTICS locked onto ${target.name} (+5 PV & +40% Crit for 6t)!`, 'crit');
        commitCost();
        return true;
      }

      case 'berserk_overdrive': {
        if (checkOverheatRisk()) return true;
        p.statuses.berserk = 6;
        this.addLog('BERSERK OVERDRIVE ENGAGED! +60% Melee Dmg, +5 AV, +3 PV & 15% kill lifesteal (6s, +16 Heat/s)!', 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2, color: '#ef4444' });
        this.emit({ type: 'sound', name: 'sandevistan' });
        commitCost();
        return true;
      }

      case 'ballistic_lock': {
        if (checkOverheatRisk()) return true;
        p.statuses.ballisticLock = 4;
        this.addLog('BALLISTIC LOCK ENGAGED! Subdermal titanium scales harden (+6 AV for 4 turns)!', 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 1.5, color: '#94a3b8' });
        this.emit({ type: 'sound', name: 'scan' });
        commitCost();
        return true;
      }

      case 'seismic_stomp': {
        if (checkOverheatRisk()) return true;
        const strMod = Math.max(0, statMod(this.getPlayerStat('STR')));
        const dmg = Math.round((this.rng.rollDice('2d8+8') + strMod * 3) * cyberDmgMult);
        this.addLog(`SEISMIC STOMP shakes the deck (${dmg} kinetic dmg + knockback)!`, 'crit');
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2.5, color: '#cbd5e1' });
        this.emit({ type: 'shake', amount: 3.5 });
        this.emit({ type: 'sound', name: 'explosion' });
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          if (distEuclid(p.x, p.y, en.x, en.y) <= 2.4) {
            en.statuses = en.statuses || {};
            en.statuses.empStun = Math.max(en.statuses.empStun || 0, 2);
            this.applyDirectDamage(en, dmg, 'kinetic', 'Seismic Stomp', true);
            if (en.hp > 0) {
              this.knockbackActor(en, Math.sign(en.x - p.x), Math.sign(en.y - p.y), 2, 0, true);
            }
          }
        }
        commitCost();
        return true;
      }

      case 'gorilla_uppercut': {
        const target = this.getActorAt(tx, ty, sec);
        if (!target || target === p || target.isAlly || distChebyshev(p.x, p.y, target.x, target.y) > 2) {
          this.addLog('Shockwave Uppercut requires a target within 2 tiles.', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        const strMod = Math.max(0, statMod(this.getPlayerStat('STR')));
        const dmg = Math.round((this.rng.rollDice('2d8+8') + strMod * 3) * cyberDmgMult);
        this.emit({ type: 'floatText', x: target.x, y: target.y, text: `UPPERCUT -${dmg}!`, color: '#fb923c' });
        this.emit({ type: 'shake', amount: 3.2 });
        this.emit({ type: 'sound', name: 'melee_heavy' });
        this.addLog(`SHOCKWAVE UPPERCUT launches ${target.name} 4 tiles (${dmg} kinetic dmg)!`, 'crit');
        this.applyDirectDamage(target, dmg, 'kinetic', 'Gorilla Uppercut', true);
        if (target.hp > 0) {
          this.knockbackActor(target, Math.sign(target.x - p.x), Math.sign(target.y - p.y), 4, 0, true);
        }
        commitCost();
        return true;
      }

      case 'monowire_sweep': {
        if (tx === null || ty === null) return false;
        if (checkOverheatRisk()) return true;
        const angle = Math.atan2(ty - p.y, tx - p.x);
        const agiMod = Math.max(0, statMod(this.getPlayerStat('AGI')));
        const dmg = Math.round((this.rng.rollDice('2d7+7') + agiMod * 2) * cyberDmgMult);
        this.addLog(`THERMAL GARROTE sweeps a 3-tile fiery monowire arc!`, 'crit');
        this.emit({ type: 'sound', name: 'slash' });
        this.emit({ type: 'shockwave', x: p.x, y: p.y, radius: 2.8, color: '#f43f5e' });
        for (const en of sec.enemies.slice()) {
          if (en.hp <= 0 || en.isAlly) continue;
          const d = distEuclid(p.x, p.y, en.x, en.y);
          if (d > 3.4) continue;
          let diff = Math.abs(Math.atan2(en.y - p.y, en.x - p.x) - angle);
          if (diff > Math.PI) diff = 2 * Math.PI - diff;
          if (diff <= 0.95) {
            en.statuses = en.statuses || {};
            en.statuses.burn = Math.max(en.statuses.burn || 0, 4);
            if (!en.isRobotic) en.statuses.bleed = Math.max(en.statuses.bleed || 0, 4);
            this.emit({ type: 'floatText', x: en.x, y: en.y, text: `WHIP -${dmg}`, color: '#f43f5e' });
            this.applyDirectDamage(en, dmg, 'monomolecular', 'Thermal Monowire', true);
          }
        }
        commitCost();
        return true;
      }

      case 'phantom_vault': {
        if (tx === null || ty === null || distChebyshev(p.x, p.y, tx, ty) > 4 || !this.isWalkable(tx, ty, sec)) {
          this.addLog('Phantom Vault requires a walkable tile within 4 tiles.', 'warn');
          return false;
        }
        if (checkOverheatRisk()) return true;
        const fromX = p.x;
        const fromY = p.y;
        this.afterimages.push({ x: fromX, y: fromY, alpha: 0.85, color: '#a78bfa' });
        p.x = tx;
        p.y = ty;
        p.fx = tx + 0.5;
        p.fy = ty + 0.5;
        this.emit({ type: 'slide', actorId: 'player', fromX, fromY, toX: tx, toY: ty, duration: 0.14, arc: true });
        this.emit({ type: 'sound', name: 'cloak' });
        this.addLog('PHANTOM VAULT: Silently vaulted across the deck!', 'info');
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
      p.fx = anc.x + 0.5;
      p.fy = anc.y + 0.5;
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

  triggerFlashbang(cx, cy, radius, dice = '1d6+2', fromPlayer = true) {
    const sec = this.currentSector;
    this.addLog(`CONCUSSION FLASHBANG! Blinding shockwave (Radius ${radius})!`, 'crit');
    this.emit({ type: 'shockwave', x: cx, y: cy, radius, color: '#f8fafc' });
    this.emit({ type: 'shake', amount: 3.0 });
    this.emit({ type: 'sound', name: 'explosion' });
    let stunned = 0;
    for (let y = Math.max(1, cy - radius); y <= Math.min(sec.height - 2, cy + radius); y++) {
      for (let x = Math.max(1, cx - radius); x <= Math.min(sec.width - 2, cx + radius); x++) {
        if (distEuclid(cx, cy, x, y) > radius + 0.4) continue;
        const actor = this.getActorAt(x, y, sec);
        if (actor && !actor.isNpc && actor !== this.player) {
          actor.statuses = actor.statuses || {};
          actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 3);
          actor.armorShredded = Math.min(8, (actor.armorShredded || 0) + 1);
          if (actor.missionRole === 'kidnap' && !actor.subdued) {
            this.subdueKidnapTarget(actor);
          }
          const dmg = this.rng.rollDice(dice);
          this.emit({ type: 'floatText', x, y, text: `FLASHED 3t!`, color: '#f8fafc' });
          this.applyDirectDamage(actor, dmg, 'kinetic', 'Flashbang', fromPlayer);
          stunned++;
        }
      }
    }
    if (stunned > 0) this.addLog(`Blinded & staggered ${stunned} hostile(s) for 3 turns!`, 'crit');
  }

  triggerExplosion(cx, cy, radius, dice, dmgType, label, breachWalls = false, fromPlayer = true) {
    const sec = this.currentSector;
    this.addLog(`${label} (Radius ${radius})`, 'danger');
    this.emit({ type: 'explosion', x: cx, y: cy, radius, color: dmgType === 'electric' ? '#33bbff' : '#ff6600' });
    this.emit({ type: 'shake', amount: breachWalls ? 4.8 : 3.8 });
    this.emit({ type: 'sound', name: 'explosion' });
    this.alertNearbyEnemies(cx, cy, 12);

    for (let y = Math.max(1, cy - radius); y <= Math.min(sec.height - 2, cy + radius); y++) {
      for (let x = Math.max(1, cx - radius); x <= Math.min(sec.width - 2, cx + radius); x++) {
        if (distEuclid(cx, cy, x, y) > radius + 0.4) continue;
        const idx = y * sec.width + x;
        const tile = sec.tiles[idx];
        const info = getTileInfo(tile);

        if (x !== cx || y !== cy) {
          if (info.explosive) {
            this.damageTile(x, y, 20, fromPlayer);
          } else if (info.destructible || (breachWalls && tile === TILES.WALL)) {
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
            if (actor === this.player && this.hasTrait('emp_insulated', actor)) {
              this.emit({ type: 'floatText', x, y, text: 'FARADAY BLOCK!', color: '#38bdf8' });
            } else {
              actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 4);
              if (actor.missionRole === 'kidnap' && !actor.subdued) {
                this.subdueKidnapTarget(actor);
              }
            }
          }
          if (dmgType === 'acid') {
            actor.armorShredded = Math.min(8, (actor.armorShredded || 0) + 3);
          }
          this.applyDirectDamage(actor, dmg, dmgType, label, fromPlayer);
        }
      }
    }
  }

  triggerCryoBlast(cx, cy, radius, fromPlayer = true) {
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
          this.player.statuses.burn = 0;
          this.addLog('Cryo mist extinguishes flames on your frame!', 'info');
        } else if (actor) {
          actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 2);
          this.applyDirectDamage(actor, this.rng.rollDice('2d6+3'), 'electric', 'Cryo Blast', fromPlayer);
        }
      }
    }
  }

  conductWaterShock(startX, startY, dmg, ignoreActor, fromPlayer = false) {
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
            this.applyDirectDamage(act, dmg, 'electric', 'Electrified Coolant', fromPlayer);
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
      if (actor === this.player) {
        const fireHeat = this.hasCyber('plasma_vent') ? 6 : 14;
        this.addPlayerHeat(fireHeat);
        if (this.hasCyber('plasma_vent')) return;
      }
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

  knockbackActor(actor, dx, dy, steps, depth = 0, fromPlayer = true) {
    if (!actor || actor.hp <= 0 || actor.immobile || actor.isNpc || (dx === 0 && dy === 0) || steps <= 0) return;
    const sec = this.currentSector;
    const startX = actor.x;
    const startY = actor.y;
    const actorId = actor === this.player ? 'player' : actor.uid;

    for (let i = 0; i < steps; i++) {
      if (actor.hp <= 0) break;
      const nx = actor.x + dx;
      const ny = actor.y + dy;
      if (nx < 0 || nx >= sec.width || ny < 0 || ny >= sec.height) break;

      const idx = ny * sec.width + nx;
      const tile = sec.tiles[idx];
      const info = getTileInfo(tile);
      const occupant = this.getActorAt(nx, ny, sec);
      const rem = steps - i;

      // 1. Domino collision with another gangoon / unit!
      if (occupant && occupant !== actor) {
        if (!occupant.isNpc) {
          const domDmg = 10 + rem * 4;
          this.addLog(`DOMINO SLAM! ${actor.name} crashes into ${occupant.name} (${domDmg} dmg each)!`, 'crit');
          this.emit({ type: 'floatText', x: occupant.x, y: occupant.y, text: `DOMINO -${domDmg}!`, color: '#fbbf24' });
          this.emit({ type: 'impactBurst', x: occupant.x, y: occupant.y, count: 14, color: '#fbbf24', speed: 3.6 });
          this.emit({ type: 'sound', name: 'wall_slam', delay: 0.05 });
          this.emit({ type: 'shake', amount: 2.6 });
          this.applyDirectDamage(actor, domDmg, 'kinetic', 'Domino Collision', fromPlayer);
          this.applyDirectDamage(occupant, domDmg, 'kinetic', 'Domino Collision', fromPlayer);
          if (occupant.hp > 0 && depth < 1) {
            this.knockbackActor(occupant, dx, dy, 1, depth + 1, fromPlayer);
          }
        }
        break;
      }

      // 2. Barrel bowling — slamming a gangoon into a fuel or cryo canister detonates it!
      if (info.explosive) {
        this.addLog(`BARREL BOWLING! ${actor.name} smashes into ${info.name} — DETONATION!`, 'crit');
        this.emit({ type: 'shake', amount: 3.0 });
        this.damageTile(nx, ny, 25, fromPlayer);
        break;
      }

      // 3. Smashing straight through Glass Walls or Cover Crates!
      if (tile === TILES.GLASS_WALL || tile === TILES.CRATE) {
        sec.tiles[idx] = TILES.RUBBLE;
        actor.x = nx;
        actor.y = ny;
        const shardDmg = 8;
        this.addLog(`${actor.name} CRASHES THROUGH ${info.name} (+${shardDmg} shard dmg)!`, 'crit');
        this.emit({ type: 'floatText', x: nx, y: ny, text: tile === TILES.GLASS_WALL ? `SHATTER -${shardDmg}!` : `SMASH -${shardDmg}!`, color: tile === TILES.GLASS_WALL ? '#38bdf8' : '#fb923c' });
        this.emit({ type: 'impactBurst', x: nx, y: ny, count: 18, color: tile === TILES.GLASS_WALL ? '#7dd3fc' : '#d97706', speed: 4.0 });
        this.emit({ type: 'sound', name: 'shatter', delay: 0.04 });
        this.emit({ type: 'shake', amount: 2.1 });
        this.applyDirectDamage(actor, shardDmg, 'kinetic', 'Shatter Impact', fromPlayer);
        this.updateFOV();
        continue;
      }

      // 4. Open floor / doorway / hazard tile — fly backward!
      if (info.walkable) {
        actor.x = nx;
        actor.y = ny;
        if (tile === TILES.FIRE || tile === TILES.ACID || tile === TILES.LASER_GATE) {
          this.applyTileHazard(actor, sec);
        }
        continue;
      }

      // 5. Concrete / Neon Wall Slam — heavy crush damage + 1-turn STAGGER!
      const slam = 12 + rem * 5;
      this.addLog(`WALL SLAM! ${actor.name} crashes into concrete for +${slam} dmg & STAGGERS!`, 'crit');
      this.emit({ type: 'floatText', x: actor.x, y: actor.y, text: `WALL SLAM -${slam}!`, color: '#ff3b5c' });
      this.emit({ type: 'impactBurst', x: actor.x, y: actor.y, count: 16, color: '#cbd5e1', speed: 3.5 });
      this.emit({ type: 'sound', name: 'wall_slam', delay: 0.05 });
      this.emit({ type: 'shake', amount: 2.5 });
      if (actor.hp > 0) {
        actor.statuses = actor.statuses || {};
        actor.statuses.empStun = Math.max(actor.statuses.empStun || 0, 1);
      }
      this.applyDirectDamage(actor, slam, 'kinetic', 'Wall Slam', fromPlayer);
      break;
    }

    if (actor.x !== startX || actor.y !== startY) {
      actor.fx = actor.x + 0.5;
      actor.fy = actor.y + 0.5;
      this.emit({
        type: 'slide',
        actorId,
        fromX: startX,
        fromY: startY,
        toX: actor.x,
        toY: actor.y,
        duration: 0.14,
      });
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

    let lootNote = '';
    if (this.rng.chance(0.35)) {
      const datashard = createValuable(sec.tier >= 3 ? 'neuro_chip' : 'corp_keycard');
      if (datashard) {
        if (this.addItemToInventory(p, datashard, null, true)) {
          lootNote = ` Extracted ${datashard.name} (fence for €$).`;
        } else {
          sec.items.push({ x: p.x, y: p.y, item: datashard });
          lootNote = ` Dropped ${datashard.name} at feet.`;
        }
      }
    }
    this.gainXP(18 + sec.tier * 8);
    this.addLog(`TERMINAL BREACHED! Disabled ${lasersDisabled} laser gates & fried ${turretsFried} turrets!${lootNote}`, 'crit');
    this.emit({ type: 'sound', name: 'hack' });
    this.emit({ type: 'floatText', x, y, text: 'BREACHED!', color: '#39ff14' });

    this.spendPlayerEnergy(600);
    return true;
  }

  openChest(x, y) {
    const sec = this.currentSector;
    sec.tiles[y * sec.width + x] = TILES.CHEST_OPEN;
    const lootNames = [];
    const drops = generateLootDrop(this.rng, sec.tier + (this.rng.chance(0.15) ? 1 : 0), false);
    for (const it of drops) {
      if (!this.addItemToInventory(this.player, it, null, true)) {
        sec.items.push({ x, y, item: it });
      }
      lootNames.push(it.name);
    }
    this.addLog(`Looted Cyber-Stash: ${lootNames.join(', ')}!`, 'loot');
    this.emit({ type: 'sound', name: 'loot' });
    this.emit({ type: 'floatText', x, y, text: 'LOOT!', color: '#ffb800' });
    this.spendPlayerEnergy(500);
    return true;
  }

  // === SPATIAL 2D TETRIS-GRID STORAGE ENGINE (Probably-Stolen Style) ===

  getInventoryGridDims() {
    return { cols: INV_GRID_COLS, rows: INV_GRID_ROWS };
  }

  getStorageStats(p = this.player) {
    this.ensureSpatialGrid(p);
    let usedCells = 0;
    let totalValue = 0;
    let valuableValue = 0;
    let valuableCount = 0;
    for (const it of p.inventory) {
      const { w, h } = getItemGridDims(it);
      usedCells += w * h;
      const val = (it.value || 0) * (it.count || 1);
      totalValue += val;
      if (it.kind === 'valuable') {
        valuableValue += val;
        valuableCount++;
      }
    }
    return {
      cols: INV_GRID_COLS,
      rows: INV_GRID_ROWS,
      totalCells: INV_GRID_COLS * INV_GRID_ROWS,
      usedCells,
      totalValue,
      valuableValue,
      valuableCount,
    };
  }

  canPlaceItemAt(p, item, gx, gy, rotated = !!item.rotated, ignoreUid = item?.uid) {
    const { cols, rows } = this.getInventoryGridDims();
    const { w, h } = getItemGridDims({ ...item, rotated: !!rotated });
    if (!Number.isInteger(gx) || !Number.isInteger(gy)) return { ok: false, outOfBounds: true, blockers: [] };
    if (gx < 0 || gy < 0 || gx + w > cols || gy + h > rows) {
      return { ok: false, outOfBounds: true, blockers: [] };
    }
    const blockers = new Set();
    for (const other of p.inventory) {
      if (other.uid === ignoreUid) continue;
      if (!Number.isInteger(other.gridX) || !Number.isInteger(other.gridY)) continue;
      const od = getItemGridDims(other);
      const overlaps =
        gx < other.gridX + od.w &&
        gx + w > other.gridX &&
        gy < other.gridY + od.h &&
        gy + h > other.gridY;
      if (overlaps) blockers.add(other);
    }
    return { ok: blockers.size === 0, outOfBounds: false, blockers: Array.from(blockers), w, h };
  }

  findFreeSpatialPlacement(p, item, preferredXY = null) {
    const { cols, rows } = this.getInventoryGridDims();
    const dims = getItemGridDims(item);
    const orientations = dims.w === dims.h ? [!!item.rotated] : [!!item.rotated, !item.rotated];

    if (preferredXY && Number.isInteger(preferredXY.x) && Number.isInteger(preferredXY.y)) {
      for (const rot of orientations) {
        const chk = this.canPlaceItemAt(p, item, preferredXY.x, preferredXY.y, rot, item.uid);
        if (chk.ok) return { x: preferredXY.x, y: preferredXY.y, rotated: rot };
      }
    }

    for (const rot of orientations) {
      const { w, h } = getItemGridDims({ ...item, rotated: rot });
      for (let y = 0; y <= rows - h; y++) {
        for (let x = 0; x <= cols - w; x++) {
          const chk = this.canPlaceItemAt(p, item, x, y, rot, item.uid);
          if (chk.ok) return { x, y, rotated: rot };
        }
      }
    }
    return null;
  }

  ensureSpatialGrid(p = this.player) {
    const { cols, rows } = this.getInventoryGridDims();
    // Validate existing placements first, reset invalid/overlapping items cleanly
    const placed = [];
    for (const it of p.inventory) {
      const { w, h } = getItemGridDims(it);
      let valid =
        Number.isInteger(it.gridX) &&
        Number.isInteger(it.gridY) &&
        it.gridX >= 0 &&
        it.gridY >= 0 &&
        it.gridX + w <= cols &&
        it.gridY + h <= rows;
      if (valid) {
        for (const o of placed) {
          const od = getItemGridDims(o);
          if (
            it.gridX < o.gridX + od.w &&
            it.gridX + w > o.gridX &&
            it.gridY < o.gridY + od.h &&
            it.gridY + h > o.gridY
          ) {
            valid = false;
            break;
          }
        }
      }
      if (valid) {
        placed.push(it);
      } else {
        it.gridX = null;
        it.gridY = null;
      }
    }

    // Place any unplaced items using bin-packing scan
    for (const it of p.inventory) {
      if (it.gridX === null || it.gridY === null) {
        const pref = Number.isInteger(it.gridSlot)
          ? { x: it.gridSlot % cols, y: Math.floor(it.gridSlot / cols) }
          : null;
        const spot = this.findFreeSpatialPlacement(p, it, pref);
        if (spot) {
          it.gridX = spot.x;
          it.gridY = spot.y;
          it.rotated = spot.rotated;
          if (!Number.isInteger(it.gridSlot)) it.gridSlot = spot.y * cols + spot.x;
        } else {
          // Emergency fallback for legacy saves overflowing 10x7
          it.gridX = 0;
          it.gridY = 0;
        }
      }
    }
  }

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
    this.ensureSpatialGrid(p);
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

  moveInventoryItemToXY(uid, gx, gy, rotated = null) {
    const p = this.player;
    this.ensureSpatialGrid(p);
    const item = p.inventory.find((i) => i.uid === uid);
    if (!item) return false;

    const targetRot = rotated !== null ? !!rotated : !!item.rotated;
    const chk = this.canPlaceItemAt(p, item, gx, gy, targetRot, item.uid);

    if (chk.ok) {
      item.gridX = gx;
      item.gridY = gy;
      item.rotated = targetRot;
      item.gridSlot = gy * INV_GRID_COLS + gx;
      this.emit({ type: 'sound', name: 'equip' });
      return true;
    }

    // Smart single-item swap if dragging directly onto 1 blocking item!
    if (!chk.outOfBounds && chk.blockers.length === 1) {
      const other = chk.blockers[0];
      const oldX = item.gridX;
      const oldY = item.gridY;
      const oldRot = !!item.rotated;
      const oOldX = other.gridX;
      const oOldY = other.gridY;
      const oOldRot = !!other.rotated;

      // Temporarily park moving item at target and try placing blocker at moving item's old spot or nearest free
      item.gridX = gx;
      item.gridY = gy;
      item.rotated = targetRot;
      other.gridX = null;
      other.gridY = null;
      const swapSpot = this.findFreeSpatialPlacement(p, other, { x: oldX, y: oldY });
      if (swapSpot) {
        other.gridX = swapSpot.x;
        other.gridY = swapSpot.y;
        other.rotated = swapSpot.rotated;
        other.gridSlot = swapSpot.y * INV_GRID_COLS + swapSpot.x;
        item.gridSlot = gy * INV_GRID_COLS + gx;
        this.emit({ type: 'sound', name: 'equip' });
        return true;
      }
      // Revert if blocker can't fit
      item.gridX = oldX;
      item.gridY = oldY;
      item.rotated = oldRot;
      other.gridX = oOldX;
      other.gridY = oOldY;
      other.rotated = oOldRot;
    }

    return false;
  }

  rotateInventoryItem(uid) {
    const p = this.player;
    this.ensureSpatialGrid(p);
    const item = p.inventory.find((i) => i.uid === uid);
    if (!item) return false;
    const dims = getItemGridDims(item);
    if (dims.w === dims.h) return false; // 1x1 or 2x2 square items don't change footprint

    const nextRot = !item.rotated;
    const nextDims = getItemGridDims({ ...item, rotated: nextRot });
    // Clamp slightly inward if rotating right next to right/bottom wall of case!
    const clampedX = Math.min(item.gridX, INV_GRID_COLS - nextDims.w);
    const clampedY = Math.min(item.gridY, INV_GRID_ROWS - nextDims.h);

    if (this.moveInventoryItemToXY(uid, clampedX, clampedY, nextRot)) {
      return true;
    }
    // Otherwise try finding nearest open spot in rotated orientation
    const oldX = item.gridX;
    const oldY = item.gridY;
    const oldRot = !!item.rotated;
    item.gridX = null;
    item.gridY = null;
    item.rotated = nextRot;
    const spot = this.findFreeSpatialPlacement(p, item, { x: clampedX, y: clampedY });
    if (spot && spot.rotated === nextRot) {
      item.gridX = spot.x;
      item.gridY = spot.y;
      item.rotated = nextRot;
      item.gridSlot = spot.y * INV_GRID_COLS + spot.x;
      this.emit({ type: 'sound', name: 'equip' });
      return true;
    }
    item.gridX = oldX;
    item.gridY = oldY;
    item.rotated = oldRot;
    this.addLog(`No room to rotate ${item.name} in storage case.`, 'warn');
    return false;
  }

  dropInventoryItem(uid) {
    const p = this.player;
    const sec = this.currentSector;
    const idx = p.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const [item] = p.inventory.splice(idx, 1);
    delete item.gridX;
    delete item.gridY;
    delete item.gridSlot;
    sec.items.push({ x: p.x, y: p.y, item });
    this.addLog(`Dropped ${item.name} onto the floor.`, 'info');
    this.emit({ type: 'sound', name: 'equip' });
    return true;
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
    const gx = targetSlot % INV_GRID_COLS;
    const gy = Math.floor(targetSlot / INV_GRID_COLS);
    this.moveInventoryItemToXY(uid, gx, gy);
    item.gridSlot = targetSlot;
    if (occupant) occupant.gridSlot = oldSlot;
    return true;
  }

  sortInventoryGrid(p = this.player) {
    const kindRank = { cybernetic: 0, mod: 1, melee: 2, ranged: 3, armor: 4, valuable: 5, consumable: 6 };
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

    // Clear spatial coords & tightly bin-pack largest items first (Tetris Auto-Pack!)
    for (const it of p.inventory) {
      it.gridX = null;
      it.gridY = null;
      it.rotated = false;
    }
    const packOrder = p.inventory.slice().sort((a, b) => {
      const da = getItemGridDims(a);
      const db = getItemGridDims(b);
      const areaDiff = db.w * db.h - da.w * da.h;
      if (areaDiff !== 0) return areaDiff;
      return (b.value || 0) - (a.value || 0);
    });
    for (const it of packOrder) {
      const spot = this.findFreeSpatialPlacement(p, it);
      if (spot) {
        it.gridX = spot.x;
        it.gridY = spot.y;
        it.rotated = spot.rotated;
      }
    }

    let cybIdx = 0;
    p.inventory.forEach((it, idx) => {
      it.gridSlot = idx;
      if (it.kind === 'cybernetic') {
        it.chromeTraySlot = cybIdx++;
      }
    });
    return true;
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
    if (this.hasCyber('autodoc_rig') && (p.cooldowns.nanite_surge || 0) === 0 && p.ram >= 3) {
      return this.useAbility('nanite_surge');
    }
    this.addLog('No MaxDoc Injector available (visit an Arms Dealer or press [R] out of combat to Rest).', 'warn');
    return false;
  }

  addItemToInventory(p, item, preferredSlot = null, enforceSpace = false) {
    if (!item) return false;
    if (item.stackable) {
      const existing = p.inventory.find((i) => i.id === item.id && i.stackable);
      if (existing) {
        existing.count = (existing.count || 1) + (item.count || 1);
        return true;
      }
    }
    this.ensureSpatialGrid(p);
    const prefXY =
      Number.isInteger(preferredSlot) && preferredSlot >= 0
        ? { x: preferredSlot % INV_GRID_COLS, y: Math.floor(preferredSlot / INV_GRID_COLS) }
        : null;
    const spot = this.findFreeSpatialPlacement(p, item, prefXY);
    if (!spot && enforceSpace) {
      return false;
    }
    if (spot) {
      item.gridX = spot.x;
      item.gridY = spot.y;
      item.rotated = spot.rotated;
    }
    item.gridSlot = this.findFreeGridSlot(p, preferredSlot);
    p.inventory.push(item);
    return true;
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
    const vacatedXY = Number.isInteger(item.gridX) && Number.isInteger(item.gridY) ? { x: item.gridX, y: item.gridY } : null;
    p.inventory.splice(idx, 1);
    const prev = p.equipment[slot];
    delete item.gridSlot;
    delete item.gridX;
    delete item.gridY;
    p.equipment[slot] = item;
    if (prev) {
      const spot = this.findFreeSpatialPlacement(p, prev, vacatedXY);
      if (spot) {
        prev.gridX = spot.x;
        prev.gridY = spot.y;
        prev.rotated = spot.rotated;
      }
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
    const prefXY =
      Number.isInteger(targetGridSlot) && targetGridSlot >= 0
        ? { x: targetGridSlot % INV_GRID_COLS, y: Math.floor(targetGridSlot / INV_GRID_COLS) }
        : null;
    const spot = this.findFreeSpatialPlacement(p, item, prefXY);
    if (spot) {
      item.gridX = spot.x;
      item.gridY = spot.y;
      item.rotated = spot.rotated;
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
        const allergy = this.hasTrait('tonic_allergy', p);
        const rawAmt = Math.round(p.maxHp * (item.healPct || 0.45)) + (item.healFlat || 15);
        const amt = allergy ? Math.max(5, Math.round(rawAmt * 0.65)) : rawAmt;
        p.hp = Math.min(p.maxHp, p.hp + amt);
        p.statuses.bleed = 0;
        this.addLog(`Injected ${item.name}: +${amt} HP${allergy ? ' (Med-Gel Allergy: -35% heal, +12 Heat!)' : '!'}`, allergy ? 'warn' : 'heal');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: `+${amt} HP`, color: '#39ff14' });
        this.emit({ type: 'sound', name: 'heal' });
        consumeOne();
        if (allergy) this.addPlayerHeat(12);
        this.spendPlayerEnergy(600);
        return true;
      }
      case 'coolant': {
        p.ram = Math.min(p.maxRam, p.ram + 12);
        p.statuses.empStun = 0;
        p.statuses.blind = 0;
        this.addLog(`Used ${item.name}: +12 RAM & cleared EMP/Optic Scramble! (Heat only cools via Cyberware or 2/s natural dissipation)`, 'heal');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: '+12 RAM', color: '#38bdf8' });
        this.emit({ type: 'impactBurst', x: p.x, y: p.y, count: 10, color: '#38bdf8', speed: 2.5 });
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
      case 'adrenaline': {
        const allergy = this.hasTrait('tonic_allergy', p);
        const rawHeal = Math.round(p.maxHp * 0.3);
        const healAmt = allergy ? Math.max(4, Math.round(rawHeal * 0.65)) : rawHeal;
        p.hp = Math.min(p.maxHp, p.hp + healAmt);
        p.shield = Math.min(p.maxShield + 20, p.shield + 20);
        p.statuses.stim = Math.max(p.statuses.stim || 0, 6);
        this.addLog(`BLACK-LACE ADRENALINE! +${healAmt} HP, +20 Overshield, 6t Stim${allergy ? ' (Med-Gel Allergy: +12 Heat!)' : '!'}`, allergy ? 'warn' : 'crit');
        this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'ADRENALINE!', color: '#f472b6' });
        this.emit({ type: 'sound', name: 'sandevistan' });
        consumeOne();
        if (allergy) this.addPlayerHeat(12);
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
        p.statPoints = (p.statPoints || 0) + 1;
        this.addLog(`NEURAL UPGRADE SHARD INSTALLED! +1 Stat Point — press [P] to upgrade STR, AGI, TOU, or INT!`, 'crit');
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
        const gType = item.grenadeType || 'frag';
        consumeOne();
        this.emit({ type: 'beam', x1: p.x, y1: p.y, x2: tx, y2: ty, color: item.color, curved: true });
        if (gType === 'flash') {
          this.triggerFlashbang(tx, ty, item.radius || 3, item.damage || '1d6+2');
        } else {
          const dmgType = gType === 'emp' ? 'electric' : gType === 'acid' ? 'acid' : 'thermal';
          this.triggerExplosion(tx, ty, item.radius || 2, item.damage || '3d6+6', dmgType, item.name, gType === 'breach');
        }
        this.spendPlayerEnergy(800);
        return true;
      }
    }
    return false;
  }

  canInstallCyberneticsHere() {
    if (this.currentSector?.clinicLocked && !this.hasCyber('autodoc_rig')) return false;
    return this.currentSector.safe || this.hasCyber('autodoc_rig') || this.isNearOpenRipperdoc();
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

    const parsed = targetSlot ? parseCyberSlotRef(targetSlot) : null;
    if (parsed && parsed.region !== def.slot) {
      this.addLog(`${def.name} requires a [${def.slot.toUpperCase()}] socket (not ${parsed.region.toUpperCase()})!`, 'warn');
      return false;
    }

    p.cybernetics = normalizeCybernetics(p.cybernetics);
    const regionSlots = p.cybernetics[def.slot];
    if (!regionSlots) return false;

    let slotIndex = parsed && parsed.index !== null && parsed.index >= 0 && parsed.index < regionSlots.length
      ? parsed.index
      : regionSlots.findIndex((cid) => !cid);
    if (slotIndex === -1) slotIndex = 0;

    // Prevent installing duplicate non-stackable cybernetics (unless replacing the exact slot holding it)
    const existingId = regionSlots[slotIndex];
    if (!def.stackable && this.hasCyber(def.id, p) && existingId !== def.id) {
      this.addLog(`${def.name} is already wired into your rig!`, 'warn');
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

    regionSlots[slotIndex] = def.id;
    this.lastInstalledSlotKey = `${def.slot}:${slotIndex}`;
    this.recalcPlayerStats(p, false);
    if (def.passive?.maxShield) p.shield = p.maxShield;
    if (def.passive?.maxRam) p.ram = p.maxRam;
    if (this.currentSector.safe) {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.ram = p.maxRam;
    }
    this.addLog(`CHROME INSTALLED: ${def.name} wired into [${def.slot.toUpperCase()} #${slotIndex + 1}]!`, 'crit');
    this.emit({ type: 'sound', name: 'surgery' });
    this.emit({ type: 'autosave' });
    return true;
  }

  removeCybernetic(slotRef, targetGridSlot = null) {
    const p = this.player;
    if (!this.canInstallCyberneticsHere()) {
      this.addLog('Visit Doc Vex (or install Portable Auto-Doc) to remove chrome.', 'warn');
      return false;
    }
    p.cybernetics = normalizeCybernetics(p.cybernetics);
    const parsed = parseCyberSlotRef(slotRef);
    if (!parsed) return false;
    const regionSlots = p.cybernetics[parsed.region];
    if (!regionSlots) return false;

    let slotIndex = parsed.index;
    if (slotIndex === null || slotIndex < 0 || slotIndex >= regionSlots.length) {
      // Fallback: remove last occupied socket in this region
      for (let i = regionSlots.length - 1; i >= 0; i--) {
        if (regionSlots[i]) {
          slotIndex = i;
          break;
        }
      }
    }
    if (slotIndex === null || slotIndex < 0) return false;

    const existingId = regionSlots[slotIndex];
    if (!existingId) return false;
    if (existingId === 'spider_rig') {
      this.unequipSlot('extraHandL');
      this.unequipSlot('extraHandR');
    }
    regionSlots[slotIndex] = null;
    this.addItemToInventory(p, createCyberneticItem(existingId), targetGridSlot);
    this.recalcPlayerStats(p, false);
    this.addLog(`Removed ${CYBERNETICS[existingId].name} and stored in backpack.`, 'info');
    this.emit({ type: 'sound', name: 'extract' });
    return true;
  }

  canAttachModItem(modItem, targetItem) {
    if (!modItem || modItem.kind !== 'mod' || !targetItem) return false;
    const modDef = WEAPON_MODS.find((m) => m.id === (modItem.modId || modItem.id));
    if (!modDef) return false;
    const validTarget =
      (modDef.target === 'weapon' && (targetItem.kind === 'melee' || targetItem.kind === 'ranged')) ||
      modDef.target === targetItem.kind;
    if (!validTarget) return false;
    const maxSlots = targetItem.maxMods || 1;
    if ((targetItem.mods?.length || 0) >= maxSlots) return false;
    if (targetItem.mods?.includes(modDef.id)) return false;
    return true;
  }

  attachModItem(modUid, targetUidOrSlot) {
    const p = this.player;
    const mIdx = p.inventory.findIndex((i) => i.uid === modUid && i.kind === 'mod');
    if (mIdx === -1) return false;
    const modItem = p.inventory[mIdx];
    const modDef = WEAPON_MODS.find((m) => m.id === (modItem.modId || modItem.id));
    if (!modDef) return false;

    let target = p.equipment[targetUidOrSlot] || null;
    if (!target) {
      const allItems = [...Object.values(p.equipment).filter(Boolean), ...p.inventory];
      target = allItems.find((i) => i.uid === targetUidOrSlot) || null;
    }
    if (!target) return false;

    const validTarget =
      (modDef.target === 'weapon' && (target.kind === 'melee' || target.kind === 'ranged')) ||
      modDef.target === target.kind;
    if (!validTarget) {
      this.addLog(`${modDef.name} cannot be attached to ${target.name}.`, 'warn');
      return false;
    }
    const maxSlots = target.maxMods || 1;
    if ((target.mods?.length || 0) >= maxSlots) {
      this.addLog(`${target.name} has no free Mod Sockets (${maxSlots} max).`, 'warn');
      return false;
    }
    target.maxMods = maxSlots;
    if (!applyModToItem(target, modDef)) {
      this.addLog(`${modDef.name} is already installed on ${target.name}.`, 'warn');
      return false;
    }

    p.inventory.splice(mIdx, 1);
    this.recalcPlayerStats(p, false);
    this.addLog(`MOD ATTACHED: Installed ${modDef.name} onto ${target.name}!`, 'crit');
    this.emit({ type: 'sound', name: 'equip' });
    this.emit({ type: 'autosave' });
    return true;
  }

  // === SPECIALIZED CITY VENDORS, SHOPS, CONTRACTS, LEVELING ===

  generateAllVendorStocks(level = 1) {
    const stocks = {};
    for (const npc of NPC_DEFINITIONS) {
      if (npc.role === 'ripperdoc' || npc.role === 'gunrunner') {
        stocks[npc.id] = this.generateVendorStock(npc, level);
      }
    }
    return stocks;
  }

  generateVendorStock(npcDef, level = 1) {
    if (!npcDef) return [];
    if (npcDef.role === 'ripperdoc') {
      const ids = npcDef.cyberStock || CYBERNETIC_LIST.map((c) => c.id);
      return ids.map((cid) => createCyberneticItem(cid)).filter(Boolean);
    }

    const items = [];
    const tierBonus = npcDef.id === 'null_pointer' ? 4 : npcDef.id === 'garrick_foundry' ? 3 : npcDef.id === 'sable_ballistics' ? 2 : 1;
    const rarPick = (t) => (t >= 4 ? 'epic' : t === 3 ? 'rare' : t === 2 ? 'uncommon' : 'common');

    // Curated weapons unique to this gunrunner!
    for (const wid of npcDef.gunStock || []) {
      const mTpl = MELEE_TEMPLATES.find((t) => t.id === wid);
      const rTpl = RANGED_TEMPLATES.find((t) => t.id === wid);
      const tpl = mTpl || rTpl;
      if (!tpl) continue;
      const kind = mTpl ? 'melee' : 'ranged';
      const baseGen = generateEquipment(this.rng, Math.max(tpl.tier, tierBonus), kind, rarPick(Math.max(tpl.tier, tierBonus)));
      // Keep the vendor's exact weapon archetype while preserving rarity scaling
      const item = {
        ...tpl,
        uid: `vnd_${npcDef.id}_${wid}_${this.rng.int(100, 999)}`,
        kind,
        rarity: baseGen.rarity,
        color: baseGen.color,
        pv: tpl.pv + (baseGen.rarity === 'epic' ? 3 : baseGen.rarity === 'rare' ? 2 : baseGen.rarity === 'uncommon' ? 1 : 0),
        mods: [],
        maxMods: baseGen.maxMods || 1,
        value: Math.round(tpl.value * (baseGen.rarity === 'epic' ? 2.1 : baseGen.rarity === 'rare' ? 1.6 : baseGen.rarity === 'uncommon' ? 1.25 : 1.0)),
      };
      items.push(item);
    }

    // Curated armor unique to this dealer!
    for (const aid of npcDef.armorStock || []) {
      const tpl = ARMOR_TEMPLATES.find((t) => t.id === aid);
      if (!tpl) continue;
      const rar = rarPick(Math.max(tpl.tier, tierBonus));
      const avBonus = rar === 'epic' ? 2 : rar === 'rare' ? 1 : 0;
      items.push({
        ...tpl,
        uid: `vnd_${npcDef.id}_${aid}_${this.rng.int(100, 999)}`,
        kind: 'armor',
        rarity: rar,
        color: rar === 'epic' ? '#c45cff' : rar === 'rare' ? '#00d9ff' : rar === 'uncommon' ? '#39ff14' : '#9fb3c8',
        av: tpl.av + avBonus,
        mods: [],
        maxMods: rar === 'epic' || rar === 'rare' ? 2 : 1,
        value: Math.round(tpl.value * (rar === 'epic' ? 1.9 : rar === 'rare' ? 1.45 : 1.15)),
      });
    }

    // Curated Weapon & Armor Mod items!
    for (const mid of npcDef.modStock || []) {
      const m = createWeaponModItem(mid);
      if (m) items.push(m);
    }

    // Curated consumables
    for (const cid of npcDef.consumableStock || ['maxdoc', 'ammo_pack']) {
      const c = createConsumable(cid);
      if (c) items.push(c);
    }
    return items;
  }

  getVendorStock(npcId) {
    if (!this.vendorStocks) this.vendorStocks = this.generateAllVendorStocks(this.player?.level || 1);
    if (!this.vendorStocks[npcId]) {
      const def = getNpcById(npcId);
      if (def) this.vendorStocks[npcId] = this.generateVendorStock(def, this.player?.level || 1);
    }
    return this.vendorStocks[npcId] || [];
  }

  getActiveRipperdocDef() {
    const sec = this.currentSector;
    // If activeVendorId is a ripperdoc in this sector, prefer them
    if (this.activeVendorId) {
      const vDef = getNpcById(this.activeVendorId);
      if (vDef && vDef.role === 'ripperdoc' && sec?.npcs?.some((n) => n.npcId === vDef.id)) {
        return vDef;
      }
    }
    // Otherwise check if there's any ripperdoc in the current sector
    const secRipper = sec?.npcs?.find((n) => n.role === 'ripperdoc');
    if (secRipper) return getNpcById(secRipper.npcId);
    // Fallback to Doc Vex
    return getNpcById('doc_vex');
  }

  getActiveGunrunnerDef() {
    const sec = this.currentSector;
    if (this.activeVendorId) {
      const vDef = getNpcById(this.activeVendorId);
      if (vDef && vDef.role === 'gunrunner' && sec?.npcs?.some((n) => n.npcId === vDef.id)) {
        return vDef;
      }
    }
    const secGun = sec?.npcs?.find((n) => n.role === 'gunrunner');
    if (secGun) return getNpcById(secGun.npcId);
    return getNpcById('kestrel_arms');
  }

  generateShopStock(level = 1) {
    return this.generateVendorStock(getNpcById('kestrel_arms'), level);
  }

  generateRipperStock() {
    // Full catalog fallback (while each Ripperdoc carries their specialized cyberStock!)
    return CYBERNETIC_LIST.slice()
      .sort((a, b) => a.tier - b.tier)
      .map((c) => createCyberneticItem(c.id));
  }

  getBuyPrice(item) {
    const traitAdj = (this.hasTrait('street_hustler') ? -0.15 : 0) + (this.hasTrait('corp_bounty') ? 0.2 : 0);
    return Math.max(10, Math.round((item.value || 40) * Math.max(0.5, 1 + traitAdj)));
  }

  getSellPrice(item) {
    const traitAdj = (this.hasTrait('street_hustler') ? 0.15 : 0) + (this.hasTrait('corp_bounty') ? -0.15 : 0);
    if (item?.kind === 'valuable') {
      return Math.max(12, Math.round((item.value || 50) * Math.max(0.35, 0.65 + traitAdj)));
    }
    return Math.max(4, Math.round((item.value || 30) * Math.max(0.15, 0.28 + traitAdj)));
  }

  sellAllValuables() {
    const vals = this.player.inventory.filter((i) => i.kind === 'valuable');
    if (vals.length === 0) return { count: 0, total: 0 };
    let total = 0;
    for (const v of vals) {
      const price = this.getSellPrice(v);
      const idx = this.player.inventory.indexOf(v);
      if (idx !== -1) this.player.inventory.splice(idx, 1);
      this.player.eddies += price;
      total += price;
    }
    this.addLog(`FENCED CONTRABAND: Sold ${vals.length} valuable(s) for +${total}€$!`, 'loot');
    this.emit({ type: 'sound', name: 'loot' });
    return { count: vals.length, total };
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
    } else if (item.kind === 'mod') {
      this.addItemToInventory(this.player, createWeaponModItem(item.modId || item.id));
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

  // === STRUCTURED FIXER MISSIONS (RESCUE, STEAL, KILL, KIDNAP) ===

  findMissionSpawnTile(sec, minDist = 14) {
    if (!sec) return null;
    const sp = sec.spawn || { x: 6, y: 18 };
    let candidates = [];
    let fallback = null;
    let bestFallbackDist = -1;

    for (let y = 2; y < sec.height - 2; y++) {
      for (let x = 2; x < sec.width - 2; x++) {
        const t = sec.tiles[y * sec.width + x];
        if (t !== TILES.FLOOR && t !== TILES.BUILDING_FLOOR) continue;
        if (this.getActorAt(x, y, sec)) continue;
        const d = distEuclid(sp.x, sp.y, x, y);
        if (d > bestFallbackDist) {
          bestFallbackDist = d;
          fallback = { x, y };
        }
        if (d >= minDist) {
          candidates.push({ x, y });
        }
      }
    }
    if (candidates.length > 0) return this.rng.pick(candidates);
    return fallback;
  }

  ensureSectorMissionTargets(sec = this.currentSector) {
    if (!sec || !Array.isArray(this.contracts)) return;
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;

    for (const m of this.contracts) {
      if (m.completed || m.failed || m.claimed) continue;
      if (!m.location) continue;
      if (m.location.wx !== sec.wx || m.location.wy !== sec.wy || m.location.depth !== sec.depth) continue;

      if (m.missionType === 'rescue') {
        const already = (sec.npcs || []).some((n) => !n.dead && n.missionId === m.id);
        if (already) continue;
        const pos = this.findMissionSpawnTile(sec, 14);
        if (!pos) continue;
        sec.npcs = sec.npcs || [];
        sec.npcs.push({
          uid: `m_rescue_${m.id}`,
          npcId: `mission_rescue_${m.id}`,
          isNpc: true,
          isMissionTarget: true,
          missionId: m.id,
          missionRole: 'rescue',
          nonCombatant: true,
          name: m.targetName,
          title: 'Captive — Press [E] to Extract',
          role: 'hostage',
          faction: 'free_runners',
          sprite: 'npc_citizen',
          color: '#34d399',
          x: pos.x,
          y: pos.y,
          fx: pos.x + 0.5,
          fy: pos.y + 0.5,
          targetX: pos.x,
          targetY: pos.y,
          activity: 'Held Captive — Needs Extraction!',
          openForBusiness: true,
          speechText: 'Over here! Cut my restraints [E]!',
          speechTimer: 5.0,
          hp: 80,
          maxHp: 80,
          baseAV: 3,
          energy: 0,
          quickness: 80,
          desc: `MISSION TARGET (RESCUE): ${m.targetName}. Step adjacent and press [E] to extract.`,
        });
        // Add a local guard near the hostage
        const guardSpot = this.findAdjacentFreeTile(pos.x, pos.y, pos.x - 1, pos.y);
        if (guardSpot && biome.enemies?.length) {
          const g = instantiateEnemy(this.rng.pick(biome.enemies), guardSpot.x, guardSpot.y, sec.depth, this.rng);
          sec.enemies.push(g);
        }
        m.spawned = true;
        this.addLog(`MISSION SIGNAL DETECTED: Captive ${m.targetName} is held on this floor! Follow the green beacon and press [E] to rescue.`, 'crit');
      } else if (m.missionType === 'steal') {
        const alreadyOnFloor = (sec.items || []).some((it) => it.item?.missionId === m.id);
        const alreadyInInv = (this.player?.inventory || []).some((it) => it.missionId === m.id);
        if (alreadyOnFloor || alreadyInInv) continue;
        const pos = this.findMissionSpawnTile(sec, 14);
        if (!pos) continue;
        sec.items = sec.items || [];
        sec.items.push({
          x: pos.x,
          y: pos.y,
          item: {
            uid: `m_steal_${m.id}`,
            id: 'mission_item',
            kind: 'mission_item',
            missionId: m.id,
            name: m.targetName,
            rarity: 'epic',
            color: '#fbbf24',
            value: 0,
            glyph: '◈',
            gridW: 2,
            gridH: 1,
            desc: `MISSION TARGET (STEAL): ${m.targetName}. Grab this asset to complete "${m.title}".`,
          },
        });
        const guardSpot = this.findAdjacentFreeTile(pos.x, pos.y, pos.x - 1, pos.y);
        if (guardSpot && biome.enemies?.length) {
          sec.enemies.push(instantiateEnemy(this.rng.pick(biome.enemies), guardSpot.x, guardSpot.y, sec.depth, this.rng));
        }
        m.spawned = true;
        this.addLog(`MISSION ASSET LOCATED: ${m.targetName} detected on this floor! Follow the gold beacon to steal it.`, 'crit');
      } else if (m.missionType === 'kill') {
        const already = (sec.enemies || []).find((e) => e.hp > 0 && e.missionId === m.id);
        if (already) continue;
        // If this mission targets an existing floor boss, tag it rather than spawning a duplicate!
        const existingBoss = m.isBossTarget
          ? (sec.enemies || []).find((e) => e.hp > 0 && e.templateId === m.targetTemplateId)
          : null;
        if (existingBoss) {
          existingBoss.isMissionTarget = true;
          existingBoss.missionId = m.id;
          existingBoss.missionRole = 'kill';
          m.spawned = true;
          this.addLog(`MISSION TARGET LOCKED: ${existingBoss.name} is on this floor! Eliminate the target.`, 'crit');
          continue;
        }
        const pos = this.findMissionSpawnTile(sec, 14);
        if (!pos) continue;
        const tplId = m.targetTemplateId || this.rng.pick(biome.enemies || ['scav_breacher']);
        const target = instantiateEnemy(tplId, pos.x, pos.y, sec.depth, this.rng);
        target.name = m.targetName;
        target.isMissionTarget = true;
        target.missionId = m.id;
        target.missionRole = 'kill';
        target.maxHp = Math.round(target.maxHp * 1.25);
        target.hp = target.maxHp;
        target.color = '#ff3b5c';
        target.desc = `MISSION TARGET (KILL): ${m.targetName}. Eliminate to claim ${m.rewardEddies}€$.`;
        sec.enemies.push(target);
        m.spawned = true;
        this.addLog(`MISSION TARGET LOCKED: ${target.name} spotted on this floor! Follow the crimson beacon and eliminate them.`, 'crit');
      } else if (m.missionType === 'kidnap') {
        const already = (sec.enemies || []).find((e) => e.hp > 0 && e.missionId === m.id);
        if (already) continue;
        const pos = this.findMissionSpawnTile(sec, 14);
        if (!pos) continue;
        const tplId = m.targetTemplateId || this.rng.pick(biome.enemies || ['scav_gunner']);
        const vip = instantiateEnemy(tplId, pos.x, pos.y, sec.depth, this.rng);
        vip.name = m.targetName;
        vip.isMissionTarget = true;
        vip.missionId = m.id;
        vip.missionRole = 'kidnap';
        vip.subdued = false;
        vip.maxHp = Math.round(vip.maxHp * 1.15);
        vip.hp = vip.maxHp;
        vip.color = '#c084fc';
        vip.desc = `MISSION TARGET (KIDNAP): ${m.targetName}. Weaken to ≤35% HP or EMP-Stun to subdue, then press [E] adjacent to bag ALIVE!`;
        sec.enemies.push(vip);
        const guardSpot = this.findAdjacentFreeTile(pos.x, pos.y, pos.x - 1, pos.y);
        if (guardSpot && biome.enemies?.length) {
          sec.enemies.push(instantiateEnemy(this.rng.pick(biome.enemies), guardSpot.x, guardSpot.y, sec.depth, this.rng));
        }
        m.spawned = true;
        this.addLog(`VIP LOCATED: ${vip.name} is on this floor! Subdue them (≤35% HP or EMP) then press [E] to bag ALIVE!`, 'crit');
      }
    }
  }

  completeRescueMission(npc) {
    if (!npc || npc.dead) return false;
    const sec = this.currentSector;
    const m = this.contracts.find((c) => c.id === npc.missionId);
    npc.dead = true;
    if (sec?.npcs) {
      sec.npcs = sec.npcs.filter((n) => n !== npc && n.uid !== npc.uid);
    }
    this.emit({ type: 'shockwave', x: npc.x, y: npc.y, radius: 2.2, color: '#34d399' });
    this.emit({ type: 'floatText', x: npc.x, y: npc.y, text: 'RESCUED!', color: '#34d399' });
    this.emit({ type: 'sound', name: 'levelup' });
    if (m && !m.completed && !m.failed) {
      m.completed = true;
      this.addLog(`RESCUE COMPLETE! Extracted ${npc.name} via Evac Beacon! Claim ${m.rewardEddies}€$ in Missions [J].`, 'crit');
    } else {
      this.addLog(`Extracted ${npc.name} via Evac Beacon!`, 'heal');
    }
    this.emit({ type: 'autosave' });
    return true;
  }

  collectMissionItem(entry) {
    if (!entry || !entry.item) return false;
    const sec = this.currentSector;
    const idx = sec?.items?.indexOf(entry);
    if (idx !== -1 && idx !== undefined) sec.items.splice(idx, 1);
    const item = entry.item;
    // Try packing into inventory, or secure straight to fixer drop-satchel if storage is full
    this.addItemToInventory(this.player, item, null, true);
    const m = this.contracts.find((c) => c.id === item.missionId);
    this.emit({ type: 'shockwave', x: this.player.x, y: this.player.y, radius: 1.8, color: '#fbbf24' });
    this.emit({ type: 'floatText', x: this.player.x, y: this.player.y, text: 'STOLEN!', color: '#fbbf24' });
    this.emit({ type: 'sound', name: 'levelup' });
    if (m && !m.completed && !m.failed) {
      m.completed = true;
      this.addLog(`HEIST COMPLETE! Stole ${item.name}! Claim ${m.rewardEddies}€$ in Missions [J].`, 'crit');
    } else {
      this.addLog(`Secured ${item.name}!`, 'loot');
    }
    this.emit({ type: 'autosave' });
    return true;
  }

  subdueKidnapTarget(enemy) {
    if (!enemy || enemy.subdued) return false;
    enemy.subdued = true;
    enemy.alerted = false;
    enemy.lastKnownTarget = null;
    enemy.statuses = enemy.statuses || {};
    enemy.statuses.bleed = 0;
    enemy.statuses.burn = 0;
    enemy.statuses.empStun = 0;
    enemy.color = '#34d399';
    this.emit({ type: 'shockwave', x: enemy.x, y: enemy.y, radius: 1.6, color: '#c084fc' });
    this.emit({ type: 'floatText', x: enemy.x, y: enemy.y, text: 'SUBDUED! [E] BAG', color: '#c084fc' });
    this.emit({ type: 'sound', name: 'emp' });
    this.addLog(`${enemy.name} IS SUBDUED! Step close and press [E] to bag & extract ALIVE (do NOT kill them!).`, 'crit');
    return true;
  }

  captureKidnapTarget(enemy) {
    if (!enemy || enemy.hp <= 0 || !enemy.subdued) return false;
    const sec = this.currentSector;
    const m = this.contracts.find((c) => c.id === enemy.missionId);
    enemy.hp = 0;
    if (sec?.enemies) {
      sec.enemies = sec.enemies.filter((e) => e !== enemy && e.uid !== enemy.uid);
    }
    this.emit({ type: 'shockwave', x: enemy.x, y: enemy.y, radius: 2.2, color: '#c084fc' });
    this.emit({ type: 'floatText', x: enemy.x, y: enemy.y, text: 'VIP BAGGED!', color: '#c084fc' });
    this.emit({ type: 'sound', name: 'levelup' });
    if (m && !m.completed && !m.failed) {
      m.completed = true;
      this.addLog(`KIDNAP COMPLETE! Bagged & extracted ${enemy.name} alive! Claim ${m.rewardEddies}€$ in Missions [J].`, 'crit');
    } else {
      this.addLog(`Extracted ${enemy.name} via Fixer tether!`, 'crit');
    }
    this.emit({ type: 'autosave' });
    return true;
  }

  getTrackedMission() {
    if (!Array.isArray(this.contracts)) return null;
    const active = this.contracts.filter((c) => !c.claimed && !c.failed);
    if (active.length === 0) return null;
    return active.find((c) => c.tracked) || active[0];
  }

  setTrackedMission(missionId) {
    if (!Array.isArray(this.contracts)) return false;
    let found = false;
    for (const c of this.contracts) {
      c.tracked = c.id === missionId;
      if (c.tracked) found = true;
    }
    return found;
  }

  getActiveMissionsForDistrict(wx, wy) {
    return (this.contracts || []).filter(
      (c) => !c.completed && !c.failed && !c.claimed && c.location?.wx === wx && c.location?.wy === wy
    );
  }

  getActiveMissionsForFloor(wx, wy, depth) {
    return (this.contracts || []).filter(
      (c) =>
        !c.completed &&
        !c.failed &&
        !c.claimed &&
        c.location?.wx === wx &&
        c.location?.wy === wy &&
        c.location?.depth === depth
    );
  }

  getMissionTargetPosInSector(mission, sec = this.currentSector) {
    if (!mission || !sec || mission.completed || mission.failed || mission.claimed) return null;
    if (mission.location?.wx !== sec.wx || mission.location?.wy !== sec.wy || mission.location?.depth !== sec.depth) {
      return null;
    }
    const meta = MISSION_TYPE_META[mission.missionType] || MISSION_TYPE_META.kill;
    if (mission.missionType === 'rescue') {
      const npc = (sec.npcs || []).find((n) => !n.dead && n.missionId === mission.id);
      if (npc) return { x: npc.x, y: npc.y, fx: npc.fx ?? npc.x + 0.5, fy: npc.fy ?? npc.y + 0.5, label: 'RESCUE [E]', color: meta.color, type: 'rescue' };
    } else if (mission.missionType === 'steal') {
      const entry = (sec.items || []).find((it) => it.item?.missionId === mission.id);
      if (entry) return { x: entry.x, y: entry.y, fx: entry.x + 0.5, fy: entry.y + 0.5, label: 'STEAL [G]', color: meta.color, type: 'steal' };
    } else if (mission.missionType === 'kill') {
      const en = (sec.enemies || []).find((e) => e.hp > 0 && (e.missionId === mission.id || (mission.isBossTarget && e.templateId === mission.targetTemplateId)));
      if (en) return { x: en.x, y: en.y, fx: en.fx ?? en.x + 0.5, fy: en.fy ?? en.y + 0.5, label: 'KILL TARGET', color: meta.color, type: 'kill' };
    } else if (mission.missionType === 'kidnap') {
      const vip = (sec.enemies || []).find((e) => e.hp > 0 && e.missionId === mission.id);
      if (vip) {
        return {
          x: vip.x,
          y: vip.y,
          fx: vip.fx ?? vip.x + 0.5,
          fy: vip.fy ?? vip.y + 0.5,
          label: vip.subdued ? 'CAPTURE [E]' : 'SUBDUE VIP',
          color: vip.subdued ? '#34d399' : meta.color,
          type: 'kidnap',
          subdued: !!vip.subdued,
        };
      }
    }
    return null;
  }

  abandonMission(contractId) {
    const idx = this.contracts.findIndex((c) => c.id === contractId);
    if (idx === -1) return false;
    const m = this.contracts[idx];
    if (m.claimed) return false;
    this.contracts.splice(idx, 1);
    this.addLog(`Removed mission "${m.title}" from board.`, 'info');
    return true;
  }

  updateContractsOnKill(enemy) {
    for (const c of this.contracts) {
      if (c.completed || c.failed || c.claimed) continue;
      if (c.missionType === 'kill') {
        const matchesId = enemy.missionId && enemy.missionId === c.id;
        const matchesBoss = c.isBossTarget && c.targetTemplateId && c.targetTemplateId === enemy.templateId;
        if (matchesId || matchesBoss) {
          c.completed = true;
          this.addLog(`MISSION COMPLETE: "${c.title}"! Claim ${c.rewardEddies}€$ in Missions [J].`, 'crit');
        }
      }
    }
  }

  claimContract(contractId) {
    const c = this.contracts.find((ct) => ct.id === contractId);
    if (!c || !c.completed || c.failed || c.claimed) return false;
    c.claimed = true;
    c.tracked = false;
    const p = this.player;
    // Hand over any mission steal asset held in inventory
    p.inventory = (p.inventory || []).filter((it) => it.missionId !== c.id);
    p.eddies += c.rewardEddies || 0;
    if (c.rewardXp) this.gainXP(c.rewardXp);
    if (c.rewardCybernetic) {
      const cyb = this.rng.pick(CYBERNETIC_LIST);
      this.addItemToInventory(p, createCyberneticItem(cyb.id));
      this.addLog(`Mission Bonus Chrome: ${cyb.name}!`, 'loot');
    }
    if (c.rewardMod) {
      const mod = this.rng.pick(WEAPON_MODS);
      this.addItemToInventory(p, createWeaponModItem(mod.id));
      this.addLog(`Mission Bonus Mod: ${mod.name}!`, 'loot');
    }
    if (c.rewardRep) {
      for (const [f, val] of Object.entries(c.rewardRep)) {
        this.factions[f] = (this.factions[f] || 0) + val;
      }
    }
    this.addLog(`MISSION PAYOUT "${c.title}": +${c.rewardEddies}€$!`, 'crit');
    this.emit({ type: 'sound', name: 'levelup' });
    this.emit({ type: 'autosave' });
    return true;
  }

  requestNewContract() {
    const activeCount = this.contracts.filter((c) => !c.claimed && !c.failed).length;
    if (activeCount >= 6) {
      this.addLog('Complete & claim an active mission before taking more contracts.', 'warn');
      return false;
    }
    const fresh = generateRepeatableContract(this.rng, this.player.level, this.contracts);
    this.contracts.unshift(fresh);
    this.setTrackedMission(fresh.id);
    if (fresh.location) {
      this.unlockBuildingFloor(fresh.location.wx, fresh.location.wy, fresh.location.depth);
      if (this.currentSector) {
        this.ensureSectorMissionTargets(this.currentSector);
      }
    }
    const meta = MISSION_TYPE_META[fresh.missionType] || MISSION_TYPE_META.kill;
    this.addLog(`NEW ${meta.label} MISSION: "${fresh.title}" at ${fresh.location.districtName} ${fresh.location.floorCode} (+${fresh.rewardEddies}€$).`, 'system');
    this.emit({ type: 'sound', name: 'scan' });
    return true;
  }

  spendStatPoint(statKey) {
    const p = this.player;
    if (p.statPoints <= 0 || !['STR', 'AGI', 'TOU', 'INT'].includes(statKey) || !(statKey in p.stats)) return false;
    p.statPoints--;
    p.stats[statKey]++;
    this.recalcPlayerStats(p, false);
    this.addLog(`Upgraded ${statKey} to ${p.stats[statKey]}!`, 'info');
    return true;
  }

  // === ENEMY & ALLIED DRONE AI ===

  alertNearbyEnemies(originX, originY, radius = 9) {
    const sec = this.currentSector;
    if (!sec || sec.safe) return;
    let newlyAlerted = 0;
    for (const en of sec.enemies) {
      if (en.hp <= 0 || en.isAlly || !this.isHostileToPlayer(en)) continue;
      if (distEuclid(originX, originY, en.x, en.y) <= radius) {
        if (!en.alerted) newlyAlerted++;
        en.alerted = true;
        en.lastKnownTarget = { x: this.player.x, y: this.player.y };
      }
    }
    if (newlyAlerted >= 2) {
      this.addLog(`GUNFIRE ECHOES! ${newlyAlerted} nearby gangoons rally toward the firefight!`, 'warn');
    }
  }

  takeActorTurn(actor) {
    const sec = this.currentSector;
    if (actor.subdued) return;

    // Tick actor statuses
    if (actor.statuses.bleed > 0) {
      actor.statuses.bleed--;
      this.spawnGoreSplatter(actor.x, actor.y, { intensity: 'drip', isRobotic: !!actor.isRobotic, fx: actor.fx, fy: actor.fy });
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
        this.addPlayerHeat(22);
        this.addLog(`${actor.name} runs OVERHEAT daemon on your chrome (+22 Heat)!`, 'danger');
      }
      // Boss Special Barrage every 3rd combat turn!
      actor.bossTick = (actor.bossTick || 0) + 1;
      const bossBurst = actor.isBoss && actor.bossTick % 3 === 0 ? 2 : 1;
      if (bossBurst > 1) {
        this.addLog(`BOSS OVERDRIVE! ${actor.name} unleashes a heavy double barrage!`, 'danger');
        this.emit({ type: 'shake', amount: 2.4 });
      }
      for (let b = 0; b < bossBurst; b++) {
        if (target.hp <= 0) break;
        this.emit({
          type: 'rangedAnim',
          attackerId: actor.uid,
          x1: actor.x,
          y1: actor.y,
          x2: target.x,
          y2: target.y,
          color: actor.color,
          fireMode: actor.ai === 'hacker' ? 'hack' : actor.weapon?.fireMode || 'single',
          damageType: actor.weapon?.damageType || 'kinetic',
        });
        this.emit({ type: 'sound', name: this.getRangedSoundName(actor.weapon, actor), delay: b * 0.09 });
        const res = resolveAttack({ rng: this.rng, attacker: actor, defender: target, weapon: actor.weapon, isRanged: true });
        this.applyCombatResult(actor, target, actor.weapon, res, '', 0.055 + b * 0.09);
        if (res.hit && !res.glanced && actor.weapon?.knockback && target.hp > 0) {
          this.knockbackActor(target, Math.sign(target.x - actor.x), Math.sign(target.y - actor.y), actor.weapon.knockback, 0, !!actor.isAlly);
        }
      }
      return;
    }

    // Move toward target if not immobile
    if (!actor.immobile) {
      this.stepActorToward(actor, target.x, target.y);
    }
  }

  findTargetForActor(actor) {
    if (actor.subdued) return null;
    const sec = this.currentSector;
    const candidates = [];

    // Check player as candidate if actor is hostile to player
    if (!actor.isAlly && areFactionsHostile(actor.faction, 'player', this.factions)) {
      const p = this.player;
      const d = distEuclid(actor.x, actor.y, p.x, p.y);
      const isCloaked = (p.statuses.cloak || 0) > 0;
      const detectRange = this.hasCyber('lynx_paws') ? 7.8 : 12;
      const canSeePlayer =
        !isCloaked &&
        d <= detectRange &&
        hasLineOfSight(actor.x, actor.y, p.x, p.y, (x, y) => this.isOpaque(x, y, sec));
      if (canSeePlayer) {
        actor.alerted = true;
        actor.lastKnownTarget = { x: p.x, y: p.y };
        candidates.push({ target: p, dist: d });
      }
    }

    // Check other NPCs / drones
    for (const other of sec.enemies) {
      if (other === actor || other.hp <= 0 || other.subdued) continue;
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

  // === REAL-TIME TOP-DOWN SHOOTER / SLASHER ENGINE (60 FPS) ===

  syncFloatFromTile(actor) {
    if (!actor) return;
    actor.fx = actor.x + 0.5;
    actor.fy = actor.y + 0.5;
  }

  isCircleWalkable(fx, fy, radius, sec, isPlayer = false) {
    const minX = Math.floor(fx - radius);
    const maxX = Math.floor(fx + radius);
    const minY = Math.floor(fy - radius);
    const maxY = Math.floor(fy + radius);
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) return false;
        if (sec === this.currentSector && this.isElevatorDoorClosed(tx, ty)) return false;
        if (isPlayer && this.isTileBlockedByBuildingGuard(tx, ty, sec)) return false;
        const t = sec.tiles[ty * sec.width + tx];
        if (t === TILES.DOOR_CLOSED && isPlayer) {
          sec.tiles[ty * sec.width + tx] = TILES.DOOR_OPEN;
          this.emit({ type: 'sound', name: 'door' });
          this.updateFOV();
          continue;
        }
        if (t === TILES.STREET_GATE && !isPlayer) return false;
        if (!getTileInfo(t).walkable) return false;
      }
    }
    // Uncleared entrance guards physically block the doorway with solid collision!
    if (isPlayer && sec.npcs && sec.npcs.length > 0) {
      for (const n of sec.npcs) {
        if (!n.isGuard || n.cleared) continue;
        const gx = Number.isFinite(n.fx) ? n.fx : n.x + 0.5;
        const gy = Number.isFinite(n.fy) ? n.fy : n.y + 0.5;
        if (Math.hypot(fx - gx, fy - gy) < radius + 0.42) return false;
      }
    }
    return true;
  }

  moveFloatActor(actor, dx, dy, radius, sec, isPlayer = false) {
    if (!Number.isFinite(actor.fx)) actor.fx = actor.x + 0.5;
    if (!Number.isFinite(actor.fy)) actor.fy = actor.y + 0.5;
    let moved = false;

    if (dx !== 0) {
      const nx = actor.fx + dx;
      if (this.isCircleWalkable(nx, actor.fy, radius, sec, isPlayer)) {
        actor.fx = nx;
        moved = true;
      }
    }
    if (dy !== 0) {
      const ny = actor.fy + dy;
      if (this.isCircleWalkable(actor.fx, ny, radius, sec, isPlayer)) {
        actor.fy = ny;
        moved = true;
      }
    }

    const newTx = clamp(Math.floor(actor.fx), 0, sec.width - 1);
    const newTy = clamp(Math.floor(actor.fy), 0, sec.height - 1);
    const tileChanged = newTx !== actor.x || newTy !== actor.y;
    actor.x = newTx;
    actor.y = newTy;

    if (isPlayer && tileChanged) {
      // Seamless N/S/E/W Street Gate transition on Street Floor!
      if (sec.tiles[newTy * sec.width + newTx] === TILES.STREET_GATE && this.currentDepth === 1) {
        if (this.walkAcrossStreetGate(newTx, newTy)) return true;
      }
      this.checkRealtimeAutoPickup();
      this.updateFOV();
    }
    return moved;
  }

  checkRealtimeAutoPickup() {
    const p = this.player;
    const sec = this.currentSector;
    const floorItems = sec.items.filter((it) => it.x === p.x && it.y === p.y);
    if (floorItems.length === 0) return;
    const mode = this.settings?.autoPickup || 'consumables';
    const autoPicked = [];
    for (const entry of floorItems) {
      if (entry.item.kind === 'mission_item') {
        this.collectMissionItem(entry);
        continue;
      }
      const shouldGrab =
        mode === 'all' ||
        (mode === 'consumables' && entry.item.kind === 'consumable');
      if (!shouldGrab) continue;
      if (entry.item.subtype === 'ammo') {
        p.ammo += entry.item.amount || 25;
        autoPicked.push(`+${entry.item.amount || 25} Cells`);
        const idx = sec.items.indexOf(entry);
        if (idx !== -1) sec.items.splice(idx, 1);
      } else if (this.addItemToInventory(p, entry.item, null, true)) {
        autoPicked.push(entry.item.name);
        const idx = sec.items.indexOf(entry);
        if (idx !== -1) sec.items.splice(idx, 1);
      }
    }
    if (autoPicked.length > 0) {
      this.addLog(`Grabbed: ${autoPicked.join(', ')}.`, 'loot');
      this.emit({ type: 'sound', name: 'pickup' });
    }
  }

  triggerDash(dirX = 0, dirY = 0) {
    if (this.gameOver) return false;
    const p = this.player;
    if ((p.statuses.torpor || 0) > 0) {
      this.addLog('TORPOR locks your leg servos — cannot Dodge-Dash!', 'warn');
      this.emit({ type: 'floatText', x: p.x, y: p.y, text: 'TORPOR!', color: '#ff4d2e' });
      return false;
    }
    if ((p.rtDashCd || 0) > 0 || (p.statuses.empStun || 0) > 0) return false;

    let dx = dirX;
    let dy = dirY;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(p.aimAngle || 0);
      dy = Math.sin(p.aimAngle || 0);
    }
    const len = Math.hypot(dx, dy) || 1;
    const hasThrusters = this.hasCyber('thruster_legs');
    p.rtDashDx = dx / len;
    p.rtDashDy = dy / len;
    p.rtDashTimer = hasThrusters ? 0.17 : 0.14;
    p.rtDashBoost = hasThrusters;
    p.rtInvuln = hasThrusters ? 0.3 : 0.24;
    const sdv = (p.statuses.sandevistan || 0) > 0;
    p.rtDashCd = hasThrusters ? (sdv ? 0.28 : 0.56) : (sdv ? 0.36 : 0.82);

    // Thrust-Vector Ankles generate +8 Heat per boosted thruster dash (normal human dodge adds 0 Heat)!
    if (hasThrusters) {
      this.addPlayerHeat(8);
      this.emit({ type: 'impactBurst', x: p.x, y: p.y, count: 10, color: '#fb923c', speed: 3.4 });
    }

    this.afterimages.push({ x: p.fx - 0.5, y: p.fy - 0.5, alpha: 0.9, color: hasThrusters ? '#fb923c' : sdv ? '#22d3ee' : '#38bdf8' });
    this.emit({ type: 'sound', name: hasThrusters ? 'plasma' : 'cloak' });
    return true;
  }

  getRealtimeWeaponFireDelay(w) {
    const p = this.player;
    let cd = 0.52;
    if (w.fireMode === 'burst') cd = 0.62;
    else if (w.fireMode === 'cone') cd = 0.78;
    else if (w.fireMode === 'pierce') cd = 1.05;
    else if (w.fireMode === 'smart') cd = 0.42;
    else if (w.isPistol) cd = 0.46;
    else cd = 0.56;

    // AGI quickness slightly speeds weapon handling; cyberware (Sandevistan / Stim) provides the real burst!
    const agiMod = statMod(this.getPlayerStat('AGI', p));
    if (agiMod > 0) cd *= Math.max(0.8, 1 - agiMod * 0.03);
    if ((p.statuses.stim || 0) > 0) cd *= 0.8;
    if ((p.statuses.sandevistan || 0) > 0 && !(p.statuses.torpor > 0)) cd *= 0.58;
    cd *= this.getPlayerHeatState(p).cdMult;
    return Math.max(0.16, cd);
  }

  spawnRealtimeBullet({ fromPlayer, attacker, weapon, x, y, angle, speed, range, color, damageMult = 1, smart = false, knockback = 0, radius = 0.28 }) {
    this.rtBullets.push({
      fromPlayer: !!fromPlayer,
      attacker,
      weapon,
      x,
      y,
      px: x,
      py: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      speed,
      traveled: 0,
      maxRange: range,
      color,
      damageMult,
      smart: !!smart,
      knockback,
      radius,
    });
  }

  fireRealtimeAt(worldX, worldY) {
    if (this.gameOver) return false;
    const p = this.player;
    const sec = this.currentSector;
    if ((p.rtFireCd || 0) > 0 || (p.statuses.empStun || 0) > 0) return false;

    const w = p.equipment.ranged;
    if (!w) {
      return this.slashRealtimeAt(worldX, worldY);
    }
    const cost = w.ammoCost || 1;
    if (p.ammo < cost) {
      this.addLog(`Out of Energy Cells! Switching to Melee Breach Kick!`, 'warn');
      return this.slashRealtimeAt(worldX, worldY);
    }

    p.ammo -= cost;
    p.rtFireCd = this.getRealtimeWeaponFireDelay(w);
    const rtHeat = this.getWeaponHeatCost(w);
    if (rtHeat > 0) this.addPlayerHeat(rtHeat);

    const isAmbush = (p.statuses.cloak || 0) > 0;
    if (isAmbush) p.statuses.cloak = 0;

    const angle = Math.atan2(worldY - p.fy, worldX - p.fx);
    p.aimAngle = angle;

    const shotSound = this.getRangedSoundName(w);
    this.emit({ type: 'sound', name: shotSound });
    if (shotSound === 'shotgun' || shotSound === 'railgun') {
      this.emit({ type: 'shake', amount: shotSound === 'railgun' ? 3.2 : 2.1 });
    }
    const noiseRadius = shotSound === 'smart_pistol' ? 6 : shotSound === 'shotgun' || shotSound === 'railgun' ? 12 : 9;
    this.alertNearbyEnemies(p.x, p.y, noiseRadius);

    const smartCurve = !!(this.hasCyber('smart_optics') || w.smartAuto);
    const beamColor = w.damageType === 'electric' ? '#38bdf8' : w.damageType === 'thermal' ? '#fb923c' : w.damageType === 'acid' ? '#a3e635' : w.damageType === 'neural' ? '#c084fc' : smartCurve ? '#f472b6' : '#fbbf24';

    // Muzzle flash & shooter recoil
    this.emit({
      type: 'rangedAnim',
      attackerId: 'player',
      x1: p.fx - 0.5,
      y1: p.fy - 0.5,
      x2: p.fx - 0.5 + Math.cos(angle) * 0.8,
      y2: p.fy - 0.5 + Math.sin(angle) * 0.8,
      color: beamColor,
      fireMode: w.fireMode === 'pierce' ? 'pierce_muzzle' : 'rt_muzzle',
    });

    if (w.fireMode === 'pierce') {
      // Instant hypersonic Gauss Railgun / Sniper / Neural Lance piercing raycast!
      const maxR = (w.range || 13) + 0.5;
      const steps = Math.ceil(maxR * 4);
      const hitSet = new Set();
      let endX = p.fx;
      let endY = p.fy;
      for (let s = 1; s <= steps; s++) {
        const dist = s * 0.25;
        const rx = p.fx + Math.cos(angle) * dist;
        const ry = p.fy + Math.sin(angle) * dist;
        const tx = Math.floor(rx);
        const ty = Math.floor(ry);
        if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) break;
        endX = rx;
        endY = ry;
        const t = sec.tiles[ty * sec.width + tx];
        const info = getTileInfo(t);
        if (info.explosive) {
          this.damageTile(tx, ty, 22);
        } else if (t === TILES.GLASS_WALL || t === TILES.CRATE || (w.destroyWalls && info.destructible)) {
          this.damageTile(tx, ty, 20);
          this.updateFOV();
        } else if (!info.walkable) {
          this.emit({ type: 'impactBurst', x: tx, y: ty, count: 10, color: beamColor, speed: 3.0 });
          break;
        }
        for (const en of sec.enemies) {
          if (en.hp <= 0 || en.isAlly || hitSet.has(en.uid)) continue;
          if (Math.hypot((en.fx ?? en.x + 0.5) - rx, (en.fy ?? en.y + 0.5) - ry) <= 0.62) {
            hitSet.add(en.uid);
            this.resolveRealtimeBulletHit(en, w, p, true, isAmbush, w.knockback || 2, angle, dist);
          }
        }
      }
      this.emit({
        type: 'rangedAnim',
        attackerId: 'player',
        x1: p.fx - 0.5,
        y1: p.fy - 0.5,
        x2: endX - 0.5,
        y2: endY - 0.5,
        color: beamColor,
        fireMode: 'pierce',
        damageType: w.damageType,
      });
      return true;
    }

    if (w.fireMode === 'cone') {
      // Real-time 3-pellet Shotgun / Acid Breacher blast fan!
      const pellets = 3;
      for (let i = 0; i < pellets; i++) {
        const spread = ((i / (pellets - 1)) - 0.5) * 0.36 + (Math.random() - 0.5) * 0.04;
        this.spawnRealtimeBullet({
          fromPlayer: true,
          attacker: p,
          weapon: w,
          x: p.fx + Math.cos(angle) * 0.35,
          y: p.fy + Math.sin(angle) * 0.35,
          angle: angle + spread,
          speed: 25,
          range: (w.range || 5) + 0.8,
          color: beamColor,
          damageMult: 0.45,
          smart: false,
          knockback: w.knockback || 2,
          radius: 0.34,
        });
      }
      return true;
    }

    if (w.fireMode === 'burst') {
      // Queue 3 rapid staggered bullets (0ms, 65ms, 130ms) synced with our 3-round SMG audio!
      const shots = w.shots || 3;
      p.rtBurstQueue = p.rtBurstQueue || [];
      for (let s = 0; s < shots; s++) {
        const spread = (Math.random() - 0.5) * 0.09;
        if (s === 0) {
          this.spawnRealtimeBullet({
            fromPlayer: true,
            attacker: p,
            weapon: w,
            x: p.fx + Math.cos(angle) * 0.35,
            y: p.fy + Math.sin(angle) * 0.35,
            angle: angle + spread,
            speed: 26,
            range: (w.range || 8) + 1,
            color: beamColor,
            smart: smartCurve,
            knockback: w.knockback || 0,
          });
        } else {
          p.rtBurstQueue.push({
            delay: s * 0.068,
            weapon: w,
            angle: angle + spread,
            color: beamColor,
            smart: smartCurve,
          });
        }
      }
      return true;
    }

    // Single / Smart / Plasma / EMP Carbine
    this.spawnRealtimeBullet({
      fromPlayer: true,
      attacker: p,
      weapon: w,
      x: p.fx + Math.cos(angle) * 0.35,
      y: p.fy + Math.sin(angle) * 0.35,
      angle,
      speed: w.damageType === 'electric' ? 28 : 24,
      range: (w.range || 9) + 1.2,
      color: beamColor,
      smart: smartCurve,
      knockback: w.knockback || 0,
    });
    return true;
  }

  slashRealtimeAt(worldX, worldY) {
    if (this.gameOver) return false;
    const p = this.player;
    const sec = this.currentSector;
    if ((p.rtMeleeCd || 0) > 0 || (p.statuses.empStun || 0) > 0) return false;

    const mainW = this.getPrimaryMeleeWeapon();
    const sdv = (p.statuses.sandevistan || 0) > 0 && !(p.statuses.torpor > 0);
    const stim = (p.statuses.stim || 0) > 0;
    p.rtMeleeCd = Math.max(0.16, 0.32 * (sdv ? 0.65 : 1) * (stim ? 0.8 : 1) * this.getPlayerHeatState(p).cdMult);

    const angle = Math.atan2(worldY - p.fy, worldX - p.fx);
    p.aimAngle = angle;

    const hasPistol = this.hasPistolEquipped(p);
    const isPistolSlinger =
      hasPistol &&
      (mainW.isBreachKick || p.archetypeId === 'gunslinger');
    const kbSteps = Math.max(
      mainW.knockback || 0,
      isPistolSlinger ? 3 : hasPistol ? 2 : 0
    );

    const style = kbSteps >= 2 || mainW.destroyWalls ? 'heavy' : mainW.damageType === 'electric' ? 'electric' : 'slash';
    const col = kbSteps >= 3 ? '#fbbf24' : mainW.color || '#22d3ee';

    this.emit({
      type: 'meleeAnim',
      attackerId: 'player',
      fromX: p.fx - 0.5,
      fromY: p.fy - 0.5,
      toX: p.fx - 0.5 + Math.cos(angle) * 1.15,
      toY: p.fy - 0.5 + Math.sin(angle) * 1.15,
      color: col,
      crit: kbSteps >= 3,
      hit: true,
      style,
    });
    this.emit({ type: 'sound', name: style === 'heavy' ? 'melee_heavy' : 'slash' });

    // Smash glass/crates/barrels directly in front of your swing!
    const frontX = Math.floor(p.fx + Math.cos(angle) * 1.1);
    const frontY = Math.floor(p.fy + Math.sin(angle) * 1.1);
    if (frontX >= 0 && frontX < sec.width && frontY >= 0 && frontY < sec.height) {
      const ft = sec.tiles[frontY * sec.width + frontX];
      if (ft === TILES.GLASS_WALL || ft === TILES.CRATE || getTileInfo(ft).explosive || (mainW.destroyWalls && getTileInfo(ft).destructible)) {
        this.damageTile(frontX, frontY, 20);
        this.updateFOV();
      }
    }

    // Cleave every non-ally enemy AND any NPC inside 2.0-tile reach & 130° cone!
    let hitCount = 0;
    const cleaveTargets = [...(sec.enemies || []), ...(sec.npcs || [])];
    for (const en of cleaveTargets) {
      if (!en || en.dead || (en.hp ?? 1) <= 0 || (en.isAlly && !en.isNpc)) continue;
      const ex = en.fx ?? en.x + 0.5;
      const ey = en.fy ?? en.y + 0.5;
      const dist = Math.hypot(ex - p.fx, ey - p.fy);
      if (dist > 2.05) continue;
      let diff = Math.abs(Math.atan2(ey - p.fy, ex - p.fx) - angle);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff <= 1.18 || dist <= 0.9) {
        hitCount++;
        this.performPlayerMelee(en, { freeAction: true });
      }
    }
    return hitCount > 0 || true;
  }

  resolveRealtimeBulletHit(target, weapon, attacker, fromPlayer, guaranteedCrit = false, knockback = 0, angle = 0, shotDist = 3) {
    const p = this.player;
    const hs = fromPlayer ? this.getPlayerHeatState(p) : null;
    let traitRangedPV = 0;
    let traitRangedCrit = 0;
    let cybPV = 0;
    let cybCrit = 0;
    let equipCrit = 0;
    if (fromPlayer) {
      for (const tr of this.getPlayerTraits(p)) {
        if (tr.effect?.rangedPV) traitRangedPV += tr.effect.rangedPV;
        if (tr.effect?.rangedCrit) traitRangedCrit += tr.effect.rangedCrit;
      }
      for (const cyb of this.getInstalledCyberDefs(p)) {
        if (cyb.passive?.pvBonus) cybPV += cyb.passive.pvBonus;
        if (cyb.passive?.rangedPV) cybPV += cyb.passive.rangedPV;
        if (cyb.passive?.rangedCritBonus) cybCrit += cyb.passive.rangedCritBonus;
      }
      for (const eq of Object.values(p.equipment || {})) {
        if (eq?.critBonus) equipCrit += eq.critBonus;
      }
    }
    let bonusPV = fromPlayer
      ? traitRangedPV + cybPV + ((p.statuses.stim || 0) > 0 ? 2 : 0) + ((p.statuses.sandevistan || 0) > 0 ? 3 : 0) + (guaranteedCrit ? 6 : 0) + hs.pvBonus
      : 0;
    let bonusCrit = fromPlayer ? traitRangedCrit + cybCrit + equipCrit : 0;

    const res = resolveAttack({
      rng: this.rng,
      attacker,
      defender: target,
      weapon,
      isRanged: true,
      bonusPV,
      bonusCritChance: bonusCrit,
      guaranteedCrit,
    });
    this.applyCombatResult(attacker, target, weapon, res, '', 0);

    if (res.hit && knockback > 0 && target.hp > 0) {
      const pbBonus = weapon.fireMode === 'cone' && shotDist <= 2.6 ? 1 : 0;
      const pushDist = res.glanced ? (pbBonus > 0 ? 1 : 0) : knockback + pbBonus;
      if (pushDist > 0) {
        const kx = Math.round(Math.cos(angle));
        const ky = Math.round(Math.sin(angle));
        const dx = kx === 0 && ky === 0 ? Math.sign(target.x - attacker.x) : kx;
        const dy = kx === 0 && ky === 0 ? Math.sign(target.y - attacker.y) : ky;
        this.knockbackActor(target, dx, dy, pushDist, 0, !!fromPlayer || !!attacker?.isAlly);
      }
    }
  }

  updateRealtimeBullets(dt, enemyScale) {
    const sec = this.currentSector;
    const p = this.player;

    for (let i = this.rtBullets.length - 1; i >= 0; i--) {
      const b = this.rtBullets[i];
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.speed) || b.speed <= 0) {
        this.rtBullets.splice(i, 1);
        continue;
      }
      const stepDt = b.fromPlayer ? dt : dt * enemyScale;

      // Smart-bullet gentle homing toward nearest visible hostile
      if (b.fromPlayer && b.smart) {
        let best = null;
        let bestD = 4.2;
        for (const en of sec.enemies) {
          if (en.hp <= 0 || en.isAlly || !this.isHostileToPlayer(en)) continue;
          const d = Math.hypot((en.fx ?? en.x + 0.5) - b.x, (en.fy ?? en.y + 0.5) - b.y);
          if (d < bestD) {
            bestD = d;
            best = en;
          }
        }
        if (best) {
          const desired = Math.atan2((best.fy ?? best.y + 0.5) - b.y, (best.fx ?? best.x + 0.5) - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          const diff = Math.atan2(Math.sin(desired - cur), Math.cos(desired - cur));
          const nextA = cur + clamp(diff, -8 * stepDt, 8 * stepDt);
          b.vx = Math.cos(nextA) * b.speed;
          b.vy = Math.sin(nextA) * b.speed;
        }
      }

      b.px = b.x;
      b.py = b.y;
      const moveDist = b.speed * stepDt;
      b.x += b.vx * stepDt;
      b.y += b.vy * stepDt;
      b.traveled += moveDist;

      const tx = Math.floor(b.x);
      const ty = Math.floor(b.y);
      if (b.traveled >= b.maxRange || tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) {
        this.rtBullets.splice(i, 1);
        continue;
      }

      // Tile collision (barrels explode, glass/crates shatter, closed elevator doors & walls spark!)
      const tile = sec.tiles[ty * sec.width + tx];
      const info = getTileInfo(tile);
      if (!info.walkable || this.isElevatorDoorClosed(tx, ty)) {
        if (info.explosive) {
          this.damageTile(tx, ty, 20);
        } else if (tile === TILES.GLASS_WALL) {
          sec.tiles[ty * sec.width + tx] = TILES.RUBBLE;
          this.emit({ type: 'sound', name: 'shatter' });
          this.emit({ type: 'impactBurst', x: tx, y: ty, count: 14, color: '#7dd3fc', speed: 3.6 });
          this.updateFOV();
        } else if (tile === TILES.CRATE && b.knockback >= 2) {
          this.damageTile(tx, ty, 15);
        } else {
          this.emit({ type: 'impactBurst', x: tx, y: ty, count: 5, color: b.color, speed: 2.2 });
        }
        this.rtBullets.splice(i, 1);
        continue;
      }

      // Actor collision
      let hit = false;
      const bAngle = Math.atan2(b.vy, b.vx);
      if (b.fromPlayer) {
        for (const en of sec.enemies) {
          if (en.hp <= 0 || en.isAlly) continue;
          const ex = en.fx ?? en.x + 0.5;
          const ey = en.fy ?? en.y + 0.5;
          if (Math.hypot(ex - b.x, ey - b.y) <= (b.radius || 0.28) + 0.36) {
            const wMod = b.damageMult < 1 ? { ...b.weapon, damage: '1d3+1' } : b.weapon;
            this.resolveRealtimeBulletHit(en, wMod, p, true, false, b.knockback, bAngle, b.traveled);
            hit = true;
            break;
          }
        }
        if (!hit && Array.isArray(sec.npcs)) {
          for (const npc of sec.npcs.slice()) {
            if (!npc || npc.dead || (npc.hp ?? 1) <= 0) continue;
            const nx = npc.fx ?? npc.x + 0.5;
            const ny = npc.fy ?? npc.y + 0.5;
            if (Math.hypot(nx - b.x, ny - b.y) <= (b.radius || 0.28) + 0.36) {
              const wMod = b.damageMult < 1 ? { ...b.weapon, damage: '1d3+1' } : b.weapon;
              this.resolveRealtimeBulletHit(npc, wMod, p, true, false, b.knockback, bAngle, b.traveled);
              hit = true;
              break;
            }
          }
        }
      } else {
        // Enemy bullet hitting player (dodge-dash invulnerability frames let you dash through bullets!)
        if ((p.rtInvuln || 0) <= 0 && Math.hypot(p.fx - b.x, p.fy - b.y) <= 0.42) {
          this.resolveRealtimeBulletHit(p, b.weapon, b.attacker, false, false, b.knockback, bAngle, b.traveled);
          hit = true;
          if (this.gameOver || this.currentSector !== sec) return;
        }
      }

      if (hit) {
        this.rtBullets.splice(i, 1);
      }
    }
  }

  updateRealtimeEnemies(dt, enemyScale) {
    const sec = this.currentSector;
    const p = this.player;
    const edt = dt * enemyScale;

    for (const en of sec.enemies.slice()) {
      if (this.gameOver || this.currentSector !== sec) return;
      if (en.hp <= 0 || en.subdued) continue;
      if (!Number.isFinite(en.fx)) en.fx = en.x + 0.5;
      if (!Number.isFinite(en.fy)) en.fy = en.y + 0.5;
      if ((en.statuses?.empStun || 0) > 0) continue;

      en.rtAttackCd = Math.max(0, (en.rtAttackCd || 0) - edt);

      const target = this.findTargetForActor(en);
      if (!target) {
        // Allied drones follow player; alerted gangoons pursue last known gunfire position!
        const goal = en.isAlly
          ? { fx: p.fx, fy: p.fy, stopDist: 2.0 }
          : en.alerted && en.lastKnownTarget
          ? { fx: en.lastKnownTarget.x + 0.5, fy: en.lastKnownTarget.y + 0.5, stopDist: 0.6 }
          : null;
        if (goal && !en.immobile) {
          const gd = Math.hypot(goal.fx - en.fx, goal.fy - en.fy);
          if (gd > goal.stopDist) {
            const spd = (2.8 + ((en.quickness || 100) - 90) * 0.025) * edt;
            const ang = Math.atan2(goal.fy - en.fy, goal.fx - en.fx);
            this.moveFloatActor(en, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.27, sec, false);
          } else if (!en.isAlly) {
            en.alerted = false;
            en.lastKnownTarget = null;
          }
        }
        continue;
      }

      const tfx = target.fx ?? target.x + 0.5;
      const tfy = target.fy ?? target.y + 0.5;
      const dist = Math.hypot(tfx - en.fx, tfy - en.fy);
      const ang = Math.atan2(tfy - en.fy, tfx - en.fx);
      const hasLOS = hasLineOfSight(en.x, en.y, target.x, target.y, (x, y) => this.isOpaque(x, y, sec));

      // Allied EMP Kamikaze Beetle
      if (en.ai === 'ally_kamikaze') {
        if (dist <= 1.2) {
          this.addLog(`${en.name} DETONATES EMP CORE!`, 'crit');
          en.hp = 0;
          this.triggerExplosion(en.x, en.y, 2, '3d6+6', 'electric', 'EMP Beetle');
          continue;
        }
        const spd = 5.4 * edt;
        this.moveFloatActor(en, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.24, sec, false);
        continue;
      }

      // Smooth crowd separation so gangoons fan out instead of overlapping!
      let sepX = 0;
      let sepY = 0;
      for (const other of sec.enemies) {
        if (other === en || other.hp <= 0) continue;
        const dx = en.fx - (other.fx ?? other.x + 0.5);
        const dy = en.fy - (other.fy ?? other.y + 0.5);
        const od = Math.hypot(dx, dy);
        if (od > 0.01 && od < 0.85) {
          sepX += (dx / od) * (0.85 - od) * 2.4;
          sepY += (dy / od) * (0.85 - od) * 2.4;
        }
      }

      // Close melee strike
      if (dist <= 1.25 && en.rtAttackCd <= 0) {
        en.rtAttackCd = Math.max(0.55, 1.05 * (100 / (en.quickness || 100)));
        const res = resolveAttack({ rng: this.rng, attacker: en, defender: target, weapon: en.weapon, isRanged: false });
        this.emit({
          type: 'meleeAnim',
          attackerId: en.uid,
          targetId: target === p ? 'player' : target.uid,
          fromX: en.fx - 0.5,
          fromY: en.fy - 0.5,
          toX: tfx - 0.5,
          toY: tfy - 0.5,
          color: en.color,
          crit: res.crit,
          hit: res.hit && !res.glanced,
          style: en.isBoss ? 'heavy' : 'slash',
        });
        this.applyCombatResult(en, target, en.weapon, res);
        continue;
      }

      // Ranged real-time bullet attack!
      const canShoot = (en.range || 1) > 1 && dist <= (en.range || 7) + 0.4 && hasLOS;
      if (canShoot && en.rtAttackCd <= 0) {
        en.rtAttackCd = Math.max(0.75, (en.isBoss ? 0.95 : 1.35) * (100 / (en.quickness || 100)));
        if (en.ai === 'hacker' && target === p && this.rng.chance(0.45)) {
          this.addPlayerHeat(22);
          this.addLog(`${en.name} runs OVERHEAT daemon (+22 Heat)!`, 'danger');
        }
        this.emit({ type: 'sound', name: this.getRangedSoundName(en.weapon, en) });
        const pellets = en.weapon?.fireMode === 'cone' ? 3 : en.isBoss ? 2 : 1;
        for (let k = 0; k < pellets; k++) {
          const sp = pellets > 1 ? ((k / (pellets - 1)) - 0.5) * 0.28 : (Math.random() - 0.5) * 0.06;
          this.spawnRealtimeBullet({
            fromPlayer: en.isAlly,
            attacker: en,
            weapon: en.weapon,
            x: en.fx + Math.cos(ang) * 0.35,
            y: en.fy + Math.sin(ang) * 0.35,
            angle: ang + sp,
            speed: en.isBoss ? 14.5 : 12.0,
            range: (en.range || 8) + 2,
            color: en.isAlly ? '#22d3ee' : en.color || '#ff3b5c',
            knockback: en.weapon?.knockback || 0,
          });
        }
      }

      // Smooth steering movement (ranged enemies hold optimal distance, melee enemies rush!)
      if (!en.immobile) {
        const baseSpd = 2.6 + ((en.quickness || 100) - 90) * 0.025;
        let mx = 0;
        let my = 0;
        if (!canShoot || dist > (en.range || 1) * 0.72) {
          mx = Math.cos(ang) * baseSpd;
          my = Math.sin(ang) * baseSpd;
        } else if ((en.range || 1) > 3 && dist < 2.6) {
          // Ranged gangoon backs up slightly to keep firing space
          mx = -Math.cos(ang) * baseSpd * 0.65;
          my = -Math.sin(ang) * baseSpd * 0.65;
        }
        const mxStep = (mx + sepX) * edt;
        const myStep = (my + sepY) * edt;
        const moved = this.moveFloatActor(en, mxStep, myStep, 0.27, sec, false);
        en.isMoving = moved && Math.hypot(mxStep, myStep) > 0.002;
        if (en.isMoving) en.walkCycle = ((en.walkCycle || 0) + edt * 10) % (Math.PI * 2);
      } else {
        en.isMoving = false;
      }
    }

    sec.enemies = sec.enemies.filter((e) => e.hp > 0);
  }

  updateRealtime(dt, input = {}) {
    if (this.gameOver) return false;
    const p = this.player;
    if (!p) return false;
    dt = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0.016;

    // 0. Advance active Elevator Ride state machine BEFORE caching currentSector (since traveling switches floors!)
    if (this.elevatorState) {
      this.updateElevator(dt);
    }

    const sec = this.currentSector;
    if (!sec) return false;

    this.rtTime = (this.rtTime || 0) + dt;
    if (!Number.isFinite(p.fx)) p.fx = (Number.isFinite(p.x) ? p.x : 0) + 0.5;
    if (!Number.isFinite(p.fy)) p.fy = (Number.isFinite(p.y) ? p.y : 0) + 0.5;

    // 1. Tick player real-time action cooldowns & burst queue
    p.rtFireCd = Math.max(0, (p.rtFireCd || 0) - dt);
    p.rtMeleeCd = Math.max(0, (p.rtMeleeCd || 0) - dt);
    p.rtDashCd = Math.max(0, (p.rtDashCd || 0) - dt);
    p.rtInvuln = Math.max(0, (p.rtInvuln || 0) - dt);

    if (p.rtBurstQueue && p.rtBurstQueue.length > 0) {
      for (let i = p.rtBurstQueue.length - 1; i >= 0; i--) {
        const q = p.rtBurstQueue[i];
        q.delay -= dt;
        if (q.delay <= 0) {
          this.spawnRealtimeBullet({
            fromPlayer: true,
            attacker: p,
            weapon: q.weapon,
            x: p.fx + Math.cos(q.angle) * 0.35,
            y: p.fy + Math.sin(q.angle) * 0.35,
            angle: q.angle,
            speed: 26,
            range: (q.weapon.range || 8) + 1,
            color: q.color,
            smart: q.smart,
            knockback: q.weapon.knockback || 0,
          });
          p.rtBurstQueue.splice(i, 1);
        }
      }
    }

    // 2. Smooth Player Movement & Dodge-Dash (with Sandevistan boost!)
    const sdv = (p.statuses.sandevistan || 0) > 0;
    const stim = (p.statuses.stim || 0) > 0;
    const enemyScale = sdv ? 0.25 : 1.0;

    if (Number.isFinite(input.aimWorldX) && Number.isFinite(input.aimWorldY)) {
      p.aimAngle = Math.atan2(input.aimWorldY - p.fy, input.aimWorldX - p.fx);
    }

    if ((p.statuses.empStun || 0) <= 0) {
      let movedThisFrame = false;
      if ((p.rtDashTimer || 0) > 0) {
        p.rtDashTimer -= dt;
        const dashSpd = (p.rtDashBoost ? 28.5 : 18.5) * dt;
        movedThisFrame = this.moveFloatActor(p, p.rtDashDx * dashSpd, p.rtDashDy * dashSpd, 0.26, sec, true);
        if (Math.abs(p.rtDashDx) > 0.05) p.facingX = p.rtDashDx < 0 ? -1 : 1;
        if (Math.random() < 0.45) {
          this.afterimages.push({ x: p.fx - 0.5, y: p.fy - 0.5, alpha: 0.72, color: p.rtDashBoost ? '#fb923c' : '#22d3ee' });
        }
      } else if (input.moveX || input.moveY) {
        const len = Math.hypot(input.moveX, input.moveY) || 1;
        const moveMult = (this.getPlayerMoveSpeed() / 100) * (sdv ? 1.42 : 1) * (stim ? 1.18 : 1);
        const spd = 6.2 * moveMult * dt;
        movedThisFrame = this.moveFloatActor(p, (input.moveX / len) * spd, (input.moveY / len) * spd, 0.27, sec, true);
        if (input.moveX !== 0) p.facingX = input.moveX < 0 ? -1 : 1;
        if (sdv && Math.random() < 0.3) {
          this.afterimages.push({ x: p.fx - 0.5, y: p.fy - 0.5, alpha: 0.65, color: '#22d3ee' });
        }
      }
      p.isMoving = movedThisFrame;
      if (movedThisFrame) {
        p.walkCycle = ((p.walkCycle || 0) + dt * 13.5) % (Math.PI * 2);
      } else {
        p.walkCycle = 0;
      }

      // Hold-to-fire LMB or hold-to-slash RMB
      if (input.firing && Number.isFinite(input.aimWorldX)) {
        this.fireRealtimeAt(input.aimWorldX, input.aimWorldY);
      }
      if (input.slashing && Number.isFinite(input.aimWorldX)) {
        this.slashRealtimeAt(input.aimWorldX, input.aimWorldY);
      }
    } else {
      p.isMoving = false;
    }

    // 3. Real-time bullets & real-time enemies (runs on combat floors OR whenever provoked hostiles exist on street level!)
    this.updateRealtimeBullets(dt, enemyScale);
    const hasActiveHostiles = sec.enemies?.some((e) => e.hp > 0 && (e.isAlly || this.isHostileToPlayer(e)));
    if ((!sec.safe || hasActiveHostiles) && (!this.elevatorState || this.elevatorState.phase === 'opening')) {
      this.updateRealtimeEnemies(dt, enemyScale);
    }

    // 3b. Building Entrance Guard proximity "bugger off" barks & shove-back!
    this.checkGuardProximity(dt, false);

    // 4. Smoothly fade afterimages
    this.afterimages = this.afterimages
      .map((a) => ({ ...a, alpha: a.alpha - dt * 2.4 }))
      .filter((a) => a.alpha > 0.04);

    // 5. Smoothly interpolate scheduled NPC positions toward their integer tiles
    for (const npc of sec.npcs || []) {
      if (!Number.isFinite(npc.fx)) npc.fx = npc.x + 0.5;
      if (!Number.isFinite(npc.fy)) npc.fy = npc.y + 0.5;
      npc.fx += (npc.x + 0.5 - npc.fx) * Math.min(1, dt * 8);
      npc.fy += (npc.y + 0.5 - npc.fy) * Math.min(1, dt * 8);
    }

    // 5b. Continuous 60 FPS Cyberware Heat Draw & Thermal Dissipation (e.g. Sandevistan +20/s, Berserk +16/s!)
    let activeHeatPerSec = 0;
    if ((p.statuses.sandevistan || 0) > 0) activeHeatPerSec += 20;
    if ((p.statuses.berserk || 0) > 0) activeHeatPerSec += 16;
    if ((p.statuses.cloak || 0) > 0) activeHeatPerSec += 10;
    if (!sec.safe && this.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) activeHeatPerSec += 6;
    if (activeHeatPerSec > 0) {
      this.addPlayerHeat(activeHeatPerSec * dt);
      if (this.gameOver) return true;
    }
    if (p.heat > 0) {
      const coolPerSec = this.getPlayerHeatCoolRate(p);
      p.heat = Math.max(0, p.heat - coolPerSec * dt);
    }

    // 6. 1.0-Second RPG Heartbeat (RAM/Shield regen, Status DoTs, Cooldowns, City Clock!)
    this.rtTickAccum = Math.min(2.0, (this.rtTickAccum || 0) + dt);
    let ticked = false;
    if (this.rtTickAccum >= 1.0) {
      this.rtTickAccum -= 1.0;
      this.turn++;
      this.cityMinutes += 1;
      this.onPlayerTurnEnd({ fromRealtime: true });
      // Tick enemy DoTs & shield regen
      for (const en of sec.enemies.slice()) {
        if (en.hp <= 0) continue;
        if (en.statuses?.bleed > 0) {
          en.statuses.bleed--;
          this.spawnGoreSplatter(en.x, en.y, { intensity: 'drip', isRobotic: !!en.isRobotic, fx: en.fx, fy: en.fy });
          this.applyDirectDamage(en, 3, 'monomolecular', 'Bleed');
        }
        if (en.hp > 0 && en.statuses?.burn > 0) {
          en.statuses.burn--;
          this.applyDirectDamage(en, 4, 'thermal', 'Burn');
        }
        if (en.hp > 0 && en.statuses?.empStun > 0) {
          en.statuses.empStun--;
        }
        if (en.hp > 0 && en.statuses?.blind > 0) {
          en.statuses.blind--;
        }
        if (en.hp > 0 && en.statuses?.marked > 0) {
          en.statuses.marked--;
        }
        if (en.hp > 0 && en.maxShield > 0) {
          if (en.shieldDelay > 0) en.shieldDelay--;
          else if (en.shield < en.maxShield) en.shield = Math.min(en.maxShield, en.shield + 3);
        }
      }
      sec.enemies = sec.enemies.filter((e) => e.hp > 0);
      ticked = true;
    }

    return ticked || this.events.length > 0;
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
      version: 2,
      seed: this.seed,
      mode: this.mode,
      turn: this.turn,
      worldTime: this.worldTime,
      cityMinutes: this.cityMinutes,
      activeNpcId: this.activeNpcId,
      activeVendorId: this.activeVendorId,
      unlockedFloors: this.unlockedFloors || {},
      buildingBribed: this.buildingBribed || {},
      gameOver: this.gameOver,
      victory: this.victory,
      deathCause: this.deathCause,
      deathDetail: this.deathDetail,
      currentWx: this.currentWx,
      currentWy: this.currentWy,
      currentDepth: this.currentDepth,
      worldMap: this.worldMap,
      factions: this.factions,
      player: this.player,
      settings: this.settings,
      contracts: this.contracts,
      vendorStocks: this.vendorStocks,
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
    g.cityMinutes = data.cityMinutes ?? 9 * 60;
    g.activeNpcId = data.activeNpcId || null;
    g.activeGuardUid = null;
    g.activeVendorId = data.activeVendorId || null;
    g.activeElevatorId = null;
    g.elevatorState = null;
    g.unlockedFloors = data.unlockedFloors || {};
    g.buildingBribed = data.buildingBribed || {};
    g.gameOver = !!data.gameOver;
    g.victory = !!data.victory;
    g.deathCause = data.deathCause || null;
    g.deathDetail = data.deathDetail || null;
    g.currentWx = data.currentWx;
    g.currentWy = data.currentWy;
    g.currentDepth = data.currentDepth;
    g.worldMap = data.worldMap;
    g.factions = data.factions;
    g.player = data.player;
    g.settings = data.settings || { autoPickup: 'consumables' };
    g.contracts = data.contracts || [];
    g.vendorStocks = data.vendorStocks || g.generateAllVendorStocks(g.player?.level || 1);
    g.shopStock = data.shopStock || g.vendorStocks.kestrel_arms || [];
    g.ripperStock = data.ripperStock || g.generateRipperStock();
    g.log = data.log || [];
    g.events = [];
    g.afterimages = [];
    g.rtBullets = [];
    g.rtTickAccum = 0;
    g.rtTime = 0;
    g.sectors = {};

    for (const [k, s] of Object.entries(data.sectors)) {
      const restoredEnemies = (s.enemies || []).map((e) => ({
        ...e,
        fx: Number.isFinite(e.fx) ? e.fx : e.x + 0.5,
        fy: Number.isFinite(e.fy) ? e.fy : e.y + 0.5,
        rtAttackCd: e.rtAttackCd ?? 0.5,
        rtTelegraph: 0,
        getAV() { return Math.max(0, this.baseAV - (this.armorShredded || 0)); },
      }));
      const restoredNpcs = (s.npcs || []).map((n) => ({
        ...n,
        fx: Number.isFinite(n.fx) ? n.fx : n.x + 0.5,
        fy: Number.isFinite(n.fy) ? n.fy : n.y + 0.5,
      }));
      g.sectors[k] = {
        ...s,
        tiles: new Uint8Array(s.tiles),
        explored: new Uint8Array(s.explored),
        visible: new Uint8Array(s.visible),
        fireTurns: new Uint8Array(s.fireTurns),
        gore: Array.isArray(s.gore) ? s.gore : [],
        enemies: restoredEnemies,
        npcs: restoredNpcs,
      };
    }

    if (!g.player.statuses) g.player.statuses = {};
    if (!g.player.cooldowns) g.player.cooldowns = {};
    g.player.stats = {
      STR: g.player.stats?.STR ?? 14,
      AGI: g.player.stats?.AGI ?? 14,
      TOU: g.player.stats?.TOU ?? 14,
      INT: g.player.stats?.INT ?? 14,
    };
    g.player.baseHeatCool = 2;
    g.player.traits = resolveTraitIds(g.player.traits || (g.player.perkId ? [g.player.perkId] : []));
    g.player.cybernetics = normalizeCybernetics(g.player.cybernetics);
    if (!Number.isFinite(g.player.x)) g.player.x = 27;
    if (!Number.isFinite(g.player.y)) g.player.y = 18;
    if (!Number.isFinite(g.player.fx)) g.player.fx = g.player.x + 0.5;
    if (!Number.isFinite(g.player.fy)) g.player.fy = g.player.y + 0.5;
    g.player.rtFireCd = 0;
    g.player.rtMeleeCd = 0;
    g.player.rtDashCd = 0;
    g.player.rtDashTimer = 0;
    g.player.rtInvuln = 0;
    g.player.rtBurstQueue = [];
    g.activeNpcLocal = null;

    g.attachPlayerMethods(g.player);
    g.ensureInventoryGridSlots(g.player);
    g.recalcPlayerStats(g.player, false);
    g.updateFOV();
    return g;
  }
}
