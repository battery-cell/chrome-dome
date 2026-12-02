// Main Game Controller: Bootstraps Game, Renderer, Audio, Modals, Keyboard/Mouse Input & Auto-Explore Loop

import { Game } from './engine/game.js';
import { CanvasRenderer } from './render/renderer.js';
import { SynthAudio } from './render/audio.js';
import { renderHUD, renderInspector } from './ui/hud.js';
import { ModalManager } from './ui/modals.js';
import { findPath } from './engine/pathfinding.js';
import { getTileInfo } from './world/tiles.js';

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

  saveGame(silent = false) {
    if (!this.game) return;
    try {
      const data = this.game.serialize();
      if (this.desktop?.saveGame) {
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
      this.saveGame(true);
    }
    if (this.game.gameOver && !this.modals.isOpen()) {
      this.modals.open('gameover');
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
    if (action === 'fire') this.beginFireTarget();
    else if (action === 'interact') {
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

  bindInput() {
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
        if ((k === 'i' && this.modals.current === 'inventory') ||
            (k === 'c' && (this.modals.current === 'cybernetics' || this.modals.current === 'ripperdoc')) ||
            (k === 't' && this.modals.current === 'tinker') ||
            (k === 'm' && this.modals.current === 'worldmap') ||
            (k === 'p' && this.modals.current === 'skills') ||
            (k === 'j' && this.modals.current === 'contracts')) {
          this.modals.close();
        }
        return;
      }

      // Confirm targeting with Enter or F or cycle targets with Tab
      if (this.targeting) {
        if (e.key === 'Enter' || (k === 'f' && this.targeting.mode === 'fire')) {
          e.preventDefault();
          const tgt = this.hoverTile || this.game.getVisibleHostiles()[0];
          if (tgt) this.confirmTarget(tgt.x, tgt.y);
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          const hostiles = this.game.getVisibleHostiles();
          if (hostiles.length > 0) {
            const curIdx = hostiles.findIndex((h) => this.hoverTile && h.x === this.hoverTile.x && h.y === this.hoverTile.y);
            const next = hostiles[(curIdx + 1) % hostiles.length];
            this.hoverTile = { x: next.x, y: next.y };
            this.renderer.hoverTile = this.hoverTile;
            renderInspector(this.game, this.hoverTile);
          }
          return;
        }
      } else if (e.key === 'Tab') {
        // Outside targeting: Tab snaps focus/targeting to nearest visible hostile!
        e.preventDefault();
        const hostiles = this.game.getVisibleHostiles();
        if (hostiles.length > 0) {
          this.hoverTile = { x: hostiles[0].x, y: hostiles[0].y };
          this.renderer.hoverTile = this.hoverTile;
          renderInspector(this.game, this.hoverTile);
          if (this.game.player.equipment.ranged) this.beginFireTarget();
        }
        return;
      }

      this.stopAutoExplore();

      // Numpad movement (only when pressed on Numpad, so top-row 1-6 ALWAYS fire cybernetics!)
      const isNumpad = e.location === 3;
      const numpadMap = {
        '8': [0, -1], '2': [0, 1], '4': [-1, 0], '6': [1, 0],
        '7': [-1, -1], '9': [1, -1], '1': [-1, 1], '3': [1, 1],
      };
      if (isNumpad && numpadMap[e.key]) {
        e.preventDefault();
        const [dx, dy] = numpadMap[e.key];
        this.game.moveOrAct(dx, dy);
        this.refreshUI();
        return;
      }
      if (isNumpad && e.key === '5') {
        e.preventDefault();
        this.game.waitTurn();
        this.refreshUI();
        return;
      }

      // Number keys 1-6 (Top Row) for cybernetic abilities
      if (!isNumpad && /^[1-6]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        const abs = this.game.getPlayerAbilities();
        if (abs[idx]) this.triggerAbility(abs[idx].id);
        return;
      }

      // Movement (Arrows, WASD, Q/Y/U/Z/X/B/N diagonals, Vim H/K/L)
      const moveMap = {
        arrowup: [0, -1], w: [0, -1], k: [0, -1],
        arrowdown: [0, 1], s: [0, 1],
        arrowleft: [-1, 0], a: [-1, 0], h: [-1, 0],
        arrowright: [1, 0], d: [1, 0], l: [1, 0],
        q: [-1, -1], y: [-1, -1],
        u: [1, -1],
        z: [-1, 1], b: [-1, 1],
        x: [1, 1], n: [1, 1],
      };

      if (moveMap[k]) {
        e.preventDefault();
        const [dx, dy] = moveMap[k];
        this.game.moveOrAct(dx, dy);
        this.refreshUI();
        return;
      }

      // Wait
      if (e.key === ' ' || e.key === '.') {
        e.preventDefault();
        this.game.waitTurn();
        this.refreshUI();
        return;
      }

      // Stairs
      if (e.key === '>') {
        this.game.useStairs('down');
        this.refreshUI();
        return;
      }
      if (e.key === '<') {
        this.game.useStairs('up');
        this.refreshUI();
        return;
      }

      switch (k) {
        case 'f': this.beginFireTarget(); break;
        case 'v': this.game.quickHeal(); this.refreshUI(); break;
        case 'e': this.game.interactNearby(); this.refreshUI(); break;
        case 'g': this.game.pickupItems(); this.refreshUI(); break;
        case 'r': this.game.restHeal(); this.refreshUI(); break;
        case 'o': this.startAutoExplore(); break;
        case 'i': this.modals.open('inventory'); break;
        case 'c': this.modals.open('cybernetics'); break;
        case 't': this.modals.open('tinker'); break;
        case 'm': this.modals.open('worldmap'); break;
        case 'p': this.modals.open('skills'); break;
        case 'j': this.modals.open('contracts'); break;
        case '?': this.modals.open('help'); break;
        case '+': case '=': this.prefs.zoom = this.renderer.adjustZoom(4); this.savePrefs(); break;
        case '-': this.prefs.zoom = this.renderer.adjustZoom(-4); this.savePrefs(); break;
      }
    });

    // Mouse hover + click-to-move / click-to-target
    this.canvas.addEventListener('mousemove', (e) => {
      if (!this.game) return;
      const tile = this.renderer.screenToTile(e.clientX, e.clientY);
      if (!this.hoverTile || this.hoverTile.x !== tile.x || this.hoverTile.y !== tile.y) {
        this.hoverTile = tile;
        this.renderer.hoverTile = tile;
        renderInspector(this.game, tile);
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.targeting) this.cancelTargeting();
    });

    this.canvas.addEventListener('click', (e) => {
      if (!this.game || this.modals.isOpen()) return;
      const tile = this.renderer.screenToTile(e.clientX, e.clientY);
      const sec = this.game.currentSector;
      if (tile.x < 0 || tile.x >= sec.width || tile.y < 0 || tile.y >= sec.height) return;

      if (this.targeting) {
        this.confirmTarget(tile.x, tile.y);
        return;
      }

      this.stopAutoExplore();
      const p = this.game.player;
      const dx = tile.x - p.x;
      const dy = tile.y - p.y;

      // Click self to wait or interact underfoot
      if (dx === 0 && dy === 0) {
        this.game.interactNearby();
        this.refreshUI();
        return;
      }

      // Adjacent click -> direct move/bump/interact
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
        this.game.moveOrAct(dx, dy);
        this.refreshUI();
        return;
      }

      // Click visible hostile at range -> fire ranged if equipped, else step toward!
      const clickedActor = this.game.getActorAt(tile.x, tile.y, sec);
      if (clickedActor && clickedActor !== p && this.game.isHostileToPlayer(clickedActor) && p.equipment.ranged) {
        this.game.fireRangedAt(tile.x, tile.y);
        this.refreshUI();
        return;
      }

      // Click distant tile -> A* step one tile toward destination (or quick multi-step if safe!)
      const path = findPath(
        p.x,
        p.y,
        tile.x,
        tile.y,
        sec.width,
        sec.height,
        (x, y) => {
          const info = getTileInfo(sec.tiles[y * sec.width + x]);
          if (!info.walkable) return Infinity;
          if (this.game.getActorAt(x, y, sec)) return 10;
          return info.cost || 1;
        },
        300
      );
      if (path && path.length > 0) {
        const steps = this.game.hasVisibleHostiles() ? 1 : Math.min(path.length, 6);
        for (let i = 0; i < steps; i++) {
          const next = path[i];
          if (!this.game.moveOrAct(next.x - p.x, next.y - p.y)) break;
          if (this.game.hasVisibleHostiles()) break;
        }
        this.refreshUI();
      }
    });
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.game) {
      this.renderer.render(this.game, dt, now / 1000);
    }
    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__chromeSprawl = new GameController();
});
