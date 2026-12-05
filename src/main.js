// Main Game Controller: Bootstraps Game, Renderer, Audio, Modals, Keyboard/Mouse Input & Auto-Explore Loop

import { Game } from './engine/game.js';
import { CanvasRenderer } from './render/renderer.js';
import { SynthAudio } from './render/audio.js';
import { renderHUD, renderInspector } from './ui/hud.js';
import { ModalManager } from './ui/modals.js';
import { findPath } from './engine/pathfinding.js';
import { TILES, getTileInfo } from './world/tiles.js';

const SAVE_KEY = 'chrome_sprawl_save_v1';
const PREFS_KEY = 'chrome_sprawl_prefs_v1';

class GameController {
  constructor() {
    this.desktop = typeof window !== 'undefined' ? window.chromeSprawlDesktop || null : null;
    this.desktopInfo = this.desktop?.getAppInfo ? this.desktop.getAppInfo() : null;
    this.prefs = this.loadPrefs();

    this.audio = new SynthAudio();
    if (this.prefs.muted) this.audio.muted = true;

    this.canvas = document.getElementById('game-canvas');
    this.renderer = new CanvasRenderer(this.canvas, this.audio);
    if (this.prefs.zoom) this.renderer.setTileSize(this.prefs.zoom);

    this.modals = new ModalManager(this);
    this.game = null;

    this.targeting = null; // { id, mode, range, aoeRadius, color, label, grenadeUid }
    this.autoExploreTimer = null;
    this.hoverTile = null;
    this.keys = new Set();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.mouseClientX = null;
    this.mouseClientY = null;
    this.hudSyncAccum = 0;
    this.gameOverModalDelay = 0;
    this.lastTime = performance.now();

    this.bindUI();
    this.bindInput();
    this.syncMuteButton();
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('beforeunload', () => {
      if (this.game && !this.game.gameOver) this.saveGame(true);
    });
    this.renderer.resize();

    // Open Character Creation on first load (with Continue Save option if present!)
    this.modals.open('charcreate');
    requestAnimationFrame((t) => this.loop(t));
  }

  loadPrefs() {
    try {
      const raw = this.desktop?.loadPrefs ? this.desktop.loadPrefs() : localStorage.getItem(PREFS_KEY);
      if (raw) return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      // ignore
    }
    return { autoPickup: 'consumables', muted: false, zoom: 38 };
  }

  savePrefs() {
    try {
      const str = JSON.stringify(this.prefs);
      if (this.desktop?.savePrefs) this.desktop.savePrefs(str);
      else localStorage.setItem(PREFS_KEY, str);
    } catch {
      // ignore
    }
  }

  showToast(message, tone = 'cyan') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2200);
  }

  syncMuteButton() {
    const btn = document.getElementById('btn-mute');
    if (btn) btn.textContent = this.audio.muted ? 'SFX: Off' : 'SFX: On';
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.prefs.muted = muted;
    this.savePrefs();
    this.syncMuteButton();
    this.showToast(muted ? 'Audio SFX muted.' : 'Audio SFX enabled.', 'cyan');
    return muted;
  }

  setAutoPickup(mode) {
    this.prefs.autoPickup = mode;
    this.savePrefs();
    if (this.game) {
      this.game.settings = this.game.settings || {};
      this.game.settings.autoPickup = mode;
    }
    const labels = { off: 'Manual [G]', consumables: 'Consumables & Cells', all: 'All Floor Loot' };
    this.showToast(`Auto-Pickup: ${labels[mode] || mode}`, 'green');
  }

  setZoom(size) {
    const applied = this.renderer.setTileSize(size);
    this.prefs.zoom = applied;
    this.savePrefs();
    this.showToast(`Map zoom: ${applied}px`, 'cyan');
  }

  toggleFullscreen() {
    if (this.desktop?.toggleFullscreen) {
      this.desktop.toggleFullscreen();
      return;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  hasSavedGame() {
    try {
      if (this.desktop?.hasSave) return !!this.desktop.hasSave();
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }

  saveGame(silent = false, asyncSave = false) {
    if (!this.game) return;
    try {
      const data = this.game.serialize();
      if (asyncSave && this.desktop?.saveGameAsync) {
        this.desktop.saveGameAsync(data);
      } else if (this.desktop?.saveGame) {
        this.desktop.saveGame(data);
      } else {
        localStorage.setItem(SAVE_KEY, data);
      }
      if (!silent) {
        this.game.addLog('Game state saved to neural storage.', 'system');
        this.showToast('Run saved.', 'green');
        this.refreshUI();
      }
    } catch {
      if (!silent) this.game.addLog('Could not save game state.', 'warn');
    }
  }

  loadSavedGame() {
    try {
      const raw = this.desktop?.loadGame ? this.desktop.loadGame() : localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      this.game = Game.deserialize(raw);
      if (this.prefs.autoPickup) {
        this.game.settings = { ...(this.game.settings || {}), autoPickup: this.prefs.autoPickup };
      }
      this.stopAutoExplore();
      this.cancelTargeting();
      this.showToast(`Loaded save: ${this.game.player.name} (Lvl ${this.game.player.level})`, 'green');
      this.refreshUI();
      return true;
    } catch {
      return false;
    }
  }

  startNewGame(options) {
    this.stopAutoExplore();
    this.cancelTargeting();
    this.gameOverModalDelay = 0;
    this.game = new Game({ ...options, autoPickup: this.prefs.autoPickup || 'consumables' });
    this.saveGame(true);
    this.refreshUI();
  }

  refreshUI() {
    if (!this.game) return;
    const events = this.game.drainEvents();
    this.renderer.ingestEvents(events);

    let shouldAutosave = false;
    for (const ev of events) {
      if (ev.type === 'openModal' && !this.modals.isOpen()) {
        this.modals.open(ev.modal);
      } else if (ev.type === 'autosave') {
        shouldAutosave = true;
      }
    }
    if (shouldAutosave && !this.game.gameOver) {
      this.saveGame(true, true);
    }
    if (this.game.gameOver && !this.modals.isOpen()) {
      if (this.game.player?.headBlown) {
        if (this.gameOverModalDelay <= 0) this.gameOverModalDelay = 1.25;
      } else {
        this.modals.open('gameover');
      }
    }

    renderHUD(this.game, this);
    renderInspector(this.game, this.hoverTile);
    this.updateTargetBanner();
  }

  updateTargetBanner() {
    const banner = document.getElementById('target-banner');
    if (!banner) return;
    if (!this.targeting) {
      banner.classList.add('hidden');
      this.renderer.targeting = null;
      return;
    }
    banner.classList.remove('hidden');
    banner.textContent = `TARGETING: ${this.targeting.label} — Click tile or press [F]/[Enter] (nearest foe), [ESC] to cancel`;
    this.renderer.targeting = this.targeting;
  }

  cancelTargeting() {
    this.targeting = null;
    this.updateTargetBanner();
  }

  stopAutoExplore() {
    if (this.autoExploreTimer) {
      clearInterval(this.autoExploreTimer);
      this.autoExploreTimer = null;
    }
  }

  startAutoExplore() {
    if (!this.game || this.game.gameOver) return;
    if (this.autoExploreTimer) {
      this.stopAutoExplore();
      return;
    }
    this.cancelTargeting();
    this.autoExploreTimer = setInterval(() => {
      if (!this.game || this.game.gameOver || this.modals.isOpen()) {
        this.stopAutoExplore();
        return;
      }
      const res = this.game.autoExploreStep();
      this.refreshUI();
      if (!res.moved) {
        this.stopAutoExplore();
      }
    }, 65);
  }

  // === TARGETING & ABILITIES ===

  beginFireTarget() {
    if (!this.game) return;
    const w = this.game.player.equipment.ranged;
    if (!w) {
      this.game.addLog('No ranged weapon equipped!', 'warn');
      this.refreshUI();
      return;
    }
    this.stopAutoExplore();
    this.targeting = {
      id: 'fire',
      mode: 'fire',
      range: w.range || 8,
      color: '#ffe066',
      label: `FIRE ${w.name.toUpperCase()} (${w.fireMode.toUpperCase()})`,
    };
    const nearest = this.game.getVisibleHostiles()[0];
    if (nearest) {
      this.hoverTile = { x: nearest.x, y: nearest.y };
      this.renderer.hoverTile = this.hoverTile;
    }
    this.refreshUI();
  }

  beginGrenadeTarget(item) {
    this.stopAutoExplore();
    this.targeting = {
      id: 'grenade',
      mode: 'grenade',
      grenadeUid: item.uid,
      range: item.range || 7,
      aoeRadius: item.radius || 2,
      color: item.color || '#ff6600',
      label: `THROW ${item.name.toUpperCase()}`,
    };
    this.refreshUI();
  }

  triggerAbility(abilityId) {
    if (!this.game || this.game.gameOver) return;
    this.stopAutoExplore();
    const ab = this.game.getPlayerAbilities().find((a) => a.id === abilityId);
    if (!ab) return;

    if (ab.targetMode === 'self' || (abilityId === 'chrono_anchor' && this.game.player.chronoAnchor)) {
      this.cancelTargeting();
      this.game.useAbility(abilityId);
      this.refreshUI();
      return;
    }

    this.targeting = {
      id: ab.id,
      mode: 'ability',
      abilityId: ab.id,
      range: ab.range || 6,
      aoeRadius: ab.aoeRadius || 0,
      color: ab.color || '#00f5ff',
      label: `${ab.name.toUpperCase()}`,
    };
    const nearest = this.game.getVisibleHostiles()[0];
    if (nearest && ab.targetMode === 'enemy') {
      this.hoverTile = { x: nearest.x, y: nearest.y };
      this.renderer.hoverTile = this.hoverTile;
    }
    this.refreshUI();
  }

  confirmTarget(tx, ty) {
    if (!this.targeting || !this.game) return;
    const t = this.targeting;
    let ok = false;
    if (t.mode === 'fire') {
      ok = this.game.fireRangedAt(tx, ty);
    } else if (t.mode === 'ability') {
      ok = this.game.useAbility(t.abilityId, tx, ty);
    } else if (t.mode === 'grenade') {
      ok = this.game.useConsumable(t.grenadeUid, tx, ty);
    }
    if (ok) this.cancelTargeting();
    this.refreshUI();
  }

  quickUseConsumable(uid) {
    if (!this.game || this.game.gameOver) return;
    const item = this.game.player.inventory.find((i) => i.uid === uid);
    if (!item) return;
    if (item.subtype === 'grenade') {
      this.beginGrenadeTarget(item);
      return;
    }
    this.stopAutoExplore();
    this.game.useConsumable(uid);
    this.refreshUI();
  }

  triggerHotbarAction(action) {
    if (!this.game) return;
    this.stopAutoExplore();
    if (action === 'fire') {
      const aim = this.renderer.aimWorld || { x: this.game.player.fx + 2, y: this.game.player.fy };
      this.game.fireRealtimeAt(aim.x, aim.y);
      this.refreshUI();
    } else if (action === 'slash') {
      const aim = this.renderer.aimWorld || { x: this.game.player.fx + 2, y: this.game.player.fy };
      this.game.slashRealtimeAt(aim.x, aim.y);
      this.refreshUI();
    } else if (action === 'dash') {
      const { moveX, moveY } = this.getHeldMoveVec();
      this.game.triggerDash(moveX, moveY);
      this.refreshUI();
    } else if (action === 'interact') {
      this.game.interactNearby();
      this.refreshUI();
    } else if (action === 'pickup') {
      this.game.pickupItems();
      this.refreshUI();
    } else if (action === 'wait') {
      this.game.waitTurn();
      this.refreshUI();
    } else if (action === 'rest') {
      this.game.restHeal();
      this.refreshUI();
    } else if (action === 'autoexplore') {
      this.startAutoExplore();
    }
  }

  // === UI & INPUT BINDING ===

  bindUI() {
    document.querySelectorAll('[data-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.game) return;
        this.stopAutoExplore();
        this.cancelTargeting();
        const m = btn.dataset.modal;
        if (this.modals.current === m) this.modals.close();
        else this.modals.open(m);
      });
    });

    document.getElementById('btn-save')?.addEventListener('click', () => this.saveGame(false));
    document.getElementById('btn-mute')?.addEventListener('click', () => this.toggleMute());
    document.getElementById('btn-settings')?.addEventListener('click', () => {
      if (this.modals.current === 'settings') this.modals.close();
      else this.modals.open('settings');
    });
    document.getElementById('btn-fullscreen')?.addEventListener('click', () => this.toggleFullscreen());
    document.getElementById('btn-help')?.addEventListener('click', () => {
      if (this.modals.current === 'help') this.modals.close();
      else this.modals.open('help');
    });
    document.getElementById('btn-newrun')?.addEventListener('click', () => {
      this.stopAutoExplore();
      this.modals.open('charcreate');
    });
    document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
      this.prefs.zoom = this.renderer.adjustZoom(4);
      this.savePrefs();
    });
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
      this.prefs.zoom = this.renderer.adjustZoom(-4);
      this.savePrefs();
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.prefs.zoom = this.renderer.adjustZoom(e.deltaY < 0 ? 3 : -3);
      this.savePrefs();
    }, { passive: false });
  }

  clearHeldInput() {
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
  }

  getHeldMoveVec() {
    let mx = 0;
    let my = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) my -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) my += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
    return { moveX: mx, moveY: my };
  }

  bindInput() {
    window.addEventListener('blur', () => this.clearHeldInput());
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseLeftDown = false;
      if (e.button === 2) this.mouseRightDown = false;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;

      // Global desktop/QOL shortcuts: F11 / Alt+Enter fullscreen, Ctrl+S / Cmd+S save
      if (e.key === 'F11' || (e.altKey && e.key === 'Enter')) {
        e.preventDefault();
        this.toggleFullscreen();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (this.game) this.saveGame(false);
        return;
      }

      if (e.key === 'Escape') {
        if (this.modals.isOpen() && this.modals.current !== 'charcreate') {
          this.modals.close();
        } else if (this.targeting) {
          this.cancelTargeting();
        } else {
          this.stopAutoExplore();
        }
        return;
      }

      if (!this.game) return;

      // Modal hotkeys
      const k = e.key.toLowerCase();
      if (this.modals.isOpen()) {
        if (this.modals.current === 'elevator' && /^[1-9]$/.test(e.key)) {
          e.preventDefault();
          const depth = parseInt(e.key, 10);
          const floors = this.game.getAvailableElevatorFloors();
          const f = floors.find((fl) => fl.depth === depth && fl.unlocked && !fl.isCurrent);
          if (f) {
            this.modals.close();
            this.game.startElevatorRide(depth);
            this.refreshUI();
          }
          return;
        }
        if (k === 'r' && this.modals.current === 'inventory') {
          e.preventDefault();
          if (this.modals.dragPayload?.item) {
            this.modals.dragPayload.rotated = !this.modals.dragPayload.rotated;
          } else if (this.modals.selectedInvRef?.source === 'inv') {
            this.game.rotateInventoryItem(this.modals.selectedInvRef.uid);
            this.modals.renderInventory();
          }
          return;
        }
        if ((k === 'i' && this.modals.current === 'inventory') ||
            (k === 'c' && (this.modals.current === 'cybernetics' || this.modals.current === 'ripperdoc')) ||
            (k === 'm' && this.modals.current === 'worldmap') ||
            (k === 'p' && this.modals.current === 'skills') ||
            (k === 'j' && this.modals.current === 'contracts')) {
          this.modals.close();
        }
        return;
      }

      // Real-time WASD / Arrow movement tracking
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        this.stopAutoExplore();
        this.keys.add(k);
        return;
      }

      // SPACE / SHIFT: Instant Real-Time Dodge-Dash!
      if (e.key === ' ' || e.key === 'Shift') {
        e.preventDefault();
        const { moveX, moveY } = this.getHeldMoveVec();
        this.game.triggerDash(moveX, moveY);
        return;
      }

      // Confirm targeting with Enter
      if (this.targeting && e.key === 'Enter') {
        e.preventDefault();
        const tgt = this.hoverTile || this.game.getVisibleHostiles()[0];
        if (tgt) this.confirmTarget(tgt.x, tgt.y);
        return;
      }

      // Number keys 1-6 (Top Row) for instant real-time cybernetic abilities
      if (/^[1-6]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        const abs = this.game.getPlayerAbilities();
        if (abs[idx]) this.triggerAbility(abs[idx].id);
        return;
      }

      // Q or F: Instant Directional Melee Slash / Pistol-Slinger Breach Kick toward cursor!
      if (k === 'q' || k === 'f') {
        e.preventDefault();
        const aim = this.mouseClientX !== null
          ? this.renderer.screenToWorld(this.mouseClientX, this.mouseClientY)
          : { x: this.game.player.fx + Math.cos(this.game.player.aimAngle || 0) * 2, y: this.game.player.fy + Math.sin(this.game.player.aimAngle || 0) * 2 };
        this.game.slashRealtimeAt(aim.x, aim.y);
        return;
      }

      // Stairs / Elevators (run full animated wait-inside-cab ride in live play!)
      if (e.key === '>') {
        this.game.useStairs('down', { animated: true });
        this.refreshUI();
        return;
      }
      if (e.key === '<') {
        this.game.useStairs('up', { animated: true });
        this.refreshUI();
        return;
      }

      switch (k) {
        case 'v': this.game.quickHeal(); this.refreshUI(); break;
        case 'e': this.game.interactNearby(); this.refreshUI(); break;
        case 'g': this.game.pickupItems(); this.refreshUI(); break;
        case 'r': this.game.restHeal(); this.refreshUI(); break;
        case 'i': this.clearHeldInput(); this.modals.open('inventory'); break;
        case 'c': this.clearHeldInput(); this.modals.open('cybernetics'); break;
        case 'm': this.clearHeldInput(); this.modals.open('worldmap'); break;
        case 'p': this.clearHeldInput(); this.modals.open('skills'); break;
        case 'j': this.clearHeldInput(); this.modals.open('contracts'); break;
        case '?': this.clearHeldInput(); this.modals.open('help'); break;
        case '+': case '=': this.prefs.zoom = this.renderer.adjustZoom(4); this.savePrefs(); break;
        case '-': this.prefs.zoom = this.renderer.adjustZoom(-4); this.savePrefs(); break;
      }
    });

    // Real-Time Mouse Aim Tracking
    this.canvas.addEventListener('mousemove', (e) => {
      if (!this.game) return;
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
      const world = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.renderer.aimWorld = world;
      const tile = { x: Math.floor(world.x), y: Math.floor(world.y) };
      if (!this.hoverTile || this.hoverTile.x !== tile.x || this.hoverTile.y !== tile.y) {
        this.hoverTile = tile;
        this.renderer.hoverTile = tile;
        renderInspector(this.game, tile);
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Left-Click = Real-Time Shoot (or Talk to NPC / Interact on Street Floor), Right-Click = Slash / Breach Kick!
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.game || this.modals.isOpen()) return;
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
      const world = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.renderer.aimWorld = world;
      const tile = { x: Math.floor(world.x), y: Math.floor(world.y) };
      const sec = this.game.currentSector;
      if (tile.x < 0 || tile.x >= sec.width || tile.y < 0 || tile.y >= sec.height) return;

      if (e.button === 2) {
        if (this.targeting) {
          this.cancelTargeting();
          return;
        }
        this.mouseRightDown = true;
        this.game.slashRealtimeAt(world.x, world.y);
        return;
      }

      if (e.button !== 0) return;

      if (this.targeting) {
        this.confirmTarget(tile.x, tile.y);
        return;
      }

      // Clicking an NPC (including Building Entrance Guards!) within talking distance opens conversation immediately!
      const p = this.game.player;
      const clickedNpc = sec.npcs?.find((n) => Math.hypot((n.fx ?? n.x + 0.5) - world.x, (n.fy ?? n.y + 0.5) - world.y) <= 1.0);
      if (clickedNpc && Math.hypot((clickedNpc.fx ?? clickedNpc.x + 0.5) - p.fx, (clickedNpc.fy ?? clickedNpc.y + 0.5) - p.fy) <= 4.5) {
        this.clearHeldInput();
        this.game.talkToNpc(clickedNpc);
        this.refreshUI();
        return;
      }

      // Clicking an Elevator Panel (or the cab floor while standing inside!) opens the Floor Selector on any floor!
      const clickedTile = sec.tiles[tile.y * sec.width + tile.x];
      if ((clickedTile === TILES.ELEVATOR_PANEL || clickedTile === TILES.ELEVATOR_FLOOR) &&
          Math.hypot(tile.x + 0.5 - p.fx, tile.y + 0.5 - p.fy) <= 2.6 &&
          !this.game.elevatorState) {
        const cab = this.game.getElevatorAt(tile.x, tile.y, sec) || this.game.getElevatorAt(p.x, p.y, sec);
        if (cab) {
          this.clearHeldInput();
          this.game.openElevatorPanel(cab);
          this.refreshUI();
          return;
        }
      }

      // On Safe Street Floors, clicking a nearby Lift / Station / Kiosk interacts cleanly
      if (sec.safe) {
        if (Math.hypot(tile.x + 0.5 - p.fx, tile.y + 0.5 - p.fy) <= 2.6) {
          this.game.interactNearby();
          this.refreshUI();
        }
        return;
      }

      // Combat Tower Floor: Fire Equipped Gun in Real Time (Hold LMB for continuous fire!)
      this.mouseLeftDown = true;
      this.game.fireRealtimeAt(world.x, world.y);
    });
  }

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    try {
      const rawDt = (now - this.lastTime) / 1000;
      const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(0.05, rawDt)) : 0.016;
      this.lastTime = now;
      if (this.game) {
        if (!this.modals.isOpen() && !this.game.gameOver) {
          const { moveX, moveY } = this.getHeldMoveVec();
          const aim =
            this.mouseClientX !== null
              ? this.renderer.screenToWorld(this.mouseClientX, this.mouseClientY)
              : { x: this.game.player.fx + Math.cos(this.game.player.aimAngle || 0) * 3, y: this.game.player.fy + Math.sin(this.game.player.aimAngle || 0) * 3 };
          if (Number.isFinite(aim.x) && Number.isFinite(aim.y)) {
            this.renderer.aimWorld = aim;
          }

          this.game.updateRealtime(dt, {
            moveX,
            moveY,
            aimWorldX: aim.x,
            aimWorldY: aim.y,
            firing: this.mouseLeftDown && !this.targeting,
            slashing: this.mouseRightDown && !this.targeting,
          });

          // Drain audio/VFX/modal events every frame for instant 60fps feedback!
          const events = this.game.drainEvents();
          if (events.length > 0) {
            this.renderer.ingestEvents(events);
            let shouldAutosave = false;
            for (const ev of events) {
              if (ev.type === 'openModal' && !this.modals.isOpen()) {
                this.clearHeldInput();
                this.modals.open(ev.modal);
              } else if (ev.type === 'autosave') {
                shouldAutosave = true;
              }
            }
            if (shouldAutosave && !this.game.gameOver) this.saveGame(true, true);
          }
          if (this.game.gameOver && !this.modals.isOpen()) {
            this.clearHeldInput();
            if (this.game.player?.headBlown) {
              if (this.gameOverModalDelay <= 0) this.gameOverModalDelay = 1.25;
            } else {
              this.modals.open('gameover');
            }
          }

          // Smooth throttled HUD refresh (~6 Hz max so DOM never thrashes at 60 FPS!)
          this.hudSyncAccum += dt;
          if (this.hudSyncAccum >= 0.16) {
            this.hudSyncAccum = 0;
            renderHUD(this.game, this);
            if (this.hoverTile) renderInspector(this.game, this.hoverTile);
          }
        } else if (this.game.gameOver && !this.modals.isOpen() && this.gameOverModalDelay > 0) {
          this.gameOverModalDelay -= dt;
          if (this.gameOverModalDelay <= 0) {
            this.gameOverModalDelay = 0;
            this.modals.open('gameover');
          }
        }
        this.renderer.render(this.game, dt, now / 1000);
      }
    } catch (err) {
      console.error('[CHROME // SPRAWL] Real-time loop recovered from error:', err);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__chromeSprawl = new GameController();
});
