// Completely Redesigned, Ultra-Readable Modals with Grid Sprite Inventory & Drag-and-Drop Chrome Workstation

import { CYBERNETICS, CYBER_SLOTS } from '../data/cybernetics.js';
import { WEAPON_MODS, RARITIES } from '../data/items.js';
import { ARCHETYPES, PERKS, SKILLS } from '../data/classes.js';
import { FACTIONS, getStandingLabel } from '../data/factions.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT } from '../data/world.js';
import { getItemSpriteDataURL } from '../render/itemSprites.js';
import { renderChromeBody, computeBodyProfile, BODY_LOGICAL_W, BODY_LOGICAL_H } from '../render/chromeBody.js';

export class ModalManager {
  constructor(controller) {
    this.ctrl = controller;
    this.backdrop = document.getElementById('modal-backdrop');
    this.box = document.getElementById('modal-box');
    this.tooltipEl = document.getElementById('game-tooltip');
    this.current = null;
    this.selectedTinkerUid = null;
    this.selectedInvRef = null; // { source: 'inv', uid } or { source: 'eq', slot }
    this.selectedChromeRef = null; // { source: 'slot', slot } or { source: 'inv', uid }
    this.invFilter = 'all';
    this.cyberTab = 'rig';

    // Drag-and-drop transient state
    this.dragPayload = null;
    this.chromeAnimFrame = null;
    this.chromeHighlightSlot = null;
    this.chromePreviewCyberId = null;
    this.chromePreviewSlot = null;

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop && this.current !== 'charcreate') {
        this.close();
      }
    });
  }

  stopChromeAnim() {
    if (this.chromeAnimFrame) {
      cancelAnimationFrame(this.chromeAnimFrame);
      this.chromeAnimFrame = null;
    }
    this.chromeHighlightSlot = null;
    this.chromePreviewCyberId = null;
    this.chromePreviewSlot = null;
  }

  isOpen() {
    return this.current !== null;
  }

  close() {
    this.stopChromeAnim();
    this.hideTooltip();
    this.dragPayload = null;
    this.current = null;
    this.backdrop.classList.add('hidden');
    this.box.innerHTML = '';
    this.ctrl.refreshUI();
  }

  open(name) {
    this.stopChromeAnim();
    this.hideTooltip();
    this.dragPayload = null;
    this.current = name;
    if (name === 'ripperdoc') this.cyberTab = 'catalog';
    else if (name === 'cybernetics') this.cyberTab = 'rig';
    this.backdrop.classList.remove('hidden');
    this.render();
  }

  render() {
    if (!this.current) return;
    this.stopChromeAnim();
    this.hideTooltip();
    switch (this.current) {
      case 'charcreate': this.renderCharCreate(); break;
      case 'inventory': this.renderInventory(); break;
      case 'cybernetics':
      case 'ripperdoc': this.renderCybernetics(); break;
      case 'tinker': this.renderTinker(); break;
      case 'worldmap': this.renderWorldMap(); break;
      case 'shop': this.renderShop(); break;
      case 'contracts': this.renderContracts(); break;
      case 'skills': this.renderSkills(); break;
      case 'settings': this.renderSettings(); break;
      case 'help': this.renderHelp(); break;
      case 'gameover': this.renderEndScreen(false); break;
      case 'victory': this.renderEndScreen(true); break;
    }
  }

  showTooltip(html, e) {
    if (!this.tooltipEl) return;
    this.tooltipEl.innerHTML = html;
    this.tooltipEl.classList.remove('hidden');
    this.moveTooltip(e);
  }

  moveTooltip(e) {
    if (!this.tooltipEl || this.tooltipEl.classList.contains('hidden')) return;
    const pad = 14;
    const w = this.tooltipEl.offsetWidth || 280;
    const h = this.tooltipEl.offsetHeight || 120;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + w + 8 > vw) x = Math.max(8, e.clientX - w - pad);
    if (y + h + 8 > vh) y = Math.max(8, e.clientY - h - pad);
    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
  }

  hideTooltip() {
    if (!this.tooltipEl) return;
    this.tooltipEl.classList.add('hidden');
  }

  buildItemTooltipHTML(it, p, hintText = '') {
    const rar = RARITIES[it.rarity] || { label: it.kind === 'cybernetic' ? 'Chrome Implant' : 'Item', color: it.color || '#9fb3c8' };
    const diff = this.formatStatDiff(it, p);
    return `
      <div class="tt-head">
        <div class="sprite-badge-wrap" style="border-color:${it.color || '#3d5275'}">${this.spriteImgHTML(it, 30)}</div>
        <div>
          <div class="tt-title" style="color:${it.color || '#fff'}">${it.name}${it.count > 1 ? ` ×${it.count}` : ''}</div>
          <div class="tt-sub">${rar.label} • ${it.value || 0}€$ ${diff}</div>
        </div>
      </div>
      <div class="tt-body">${this.formatItemStats(it)}</div>
      ${hintText ? `<div class="tt-hint">${hintText}</div>` : ''}
    `;
  }

  buildChromeTooltipHTML(def, hintText = '') {
    return `
      <div class="tt-head">
        <div class="sprite-badge-wrap" style="border-color:${def.color}">${this.spriteImgHTML(def.id, 30)}</div>
        <div>
          <div class="tt-title" style="color:${def.color}">${def.name}</div>
          <div class="tt-sub">${def.slot.toUpperCase()} SOCKET • LIC ${def.licenseCost} • ${def.archetype}</div>
        </div>
      </div>
      <div class="tt-body">${def.mechanics.map((m) => `<div>• ${m}</div>`).join('')}</div>
      ${hintText ? `<div class="tt-hint">${hintText}</div>` : ''}
    `;
  }

  spriteImgHTML(itemOrKey, size = 34, extraClass = '') {
    const src = getItemSpriteDataURL(itemOrKey);
    if (!src) return '';
    return `<img class="pixel-sprite ${extraClass}" src="${src}" width="${size}" height="${size}" alt="" draggable="false" />`;
  }

  shell(title, bodyHTML, allowClose = true, tabsHTML = '') {
    this.box.innerHTML = `
      <div class="modal-header">
        <h2>${title}</h2>
        ${allowClose ? `<button class="modal-close" id="modal-close-btn">Close [ESC]</button>` : ''}
      </div>
      ${tabsHTML ? `<div class="modal-tabs">${tabsHTML}</div>` : ''}
      <div class="modal-body">${bodyHTML}</div>
    `;
    const btn = document.getElementById('modal-close-btn');
    if (btn) btn.addEventListener('click', () => this.close());
  }

  // === 1. CHARACTER CREATION (Clean Split View with Live Build Preview) ===
  renderCharCreate() {
    const state = this.charDraft || {
      name: 'V-RUNNER',
      archetypeId: 'samurai',
      perkId: 'chrome_junkie',
      mode: 'roleplay',
    };
    this.charDraft = state;

    const arch = ARCHETYPES.find((a) => a.id === state.archetypeId) || ARCHETYPES[0];
    const perk = PERKS.find((p) => p.id === state.perkId) || PERKS[0];
    const startCyb = CYBERNETICS[arch.startCybernetic];
    const hasSave = this.ctrl.hasSavedGame();

    const archList = ARCHETYPES.map((a) => `
      <div class="card selectable ${state.archetypeId === a.id ? 'selected' : ''}" data-pick-arch="${a.id}" style="padding:11px 13px;margin-bottom:8px">
        <div class="space-between">
          <strong style="color:${a.color};font-size:15px">${a.name}</strong>
          <span class="mono small" style="color:var(--amber)">License ${a.startLicense}</span>
        </div>
        <div class="small soft" style="margin-top:3px">${a.tagline}</div>
      </div>
    `).join('');

    const perkList = PERKS.map((pk) => `
      <button class="btn ${state.perkId === pk.id ? 'amber' : ''}" data-pick-perk="${pk.id}" style="text-align:left;padding:8px 11px;justify-content:flex-start">
        ${pk.name}
      </button>
    `).join('');

    this.shell(
      'CHROME // SPRAWL — NEW RUNNER',
      `
      <div class="split-60-40">
        <div>
          <div class="section-label">1. Select Archetype</div>
          ${archList}

          <div class="section-label" style="margin-top:14px">2. Background Perk</div>
          <div class="flex-gap" style="margin-bottom:8px">${perkList}</div>
          <div class="card" style="padding:10px 12px;border-color:rgba(251,191,36,0.4)">
            <strong style="color:var(--amber)">${perk.name}:</strong>
            <span class="soft">${perk.desc}</span>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card" style="border-color:${arch.color}">
            <div class="section-label" style="color:${arch.color}">Build Preview — ${arch.name}</div>
            <div class="flex-gap" style="margin-bottom:8px">
              <div class="sprite-badge-wrap" style="border-color:${startCyb.color}">${this.spriteImgHTML(startCyb.id, 32)}</div>
              <div style="font-size:15px;font-weight:800;color:${startCyb.color}">
                ${startCyb.name}
                <div class="small muted" style="font-weight:600">${startCyb.slot.toUpperCase()} IMPLANT • LIC ${startCyb.licenseCost}</div>
              </div>
            </div>
            <div class="soft" style="margin-bottom:10px;line-height:1.55">
              ${startCyb.mechanics.map((m) => `<div style="margin-bottom:4px">• ${m}</div>`).join('')}
            </div>

            <div class="section-label" style="margin-top:10px">Starting Attributes</div>
            <div class="currency-strip" style="grid-template-columns:repeat(6,1fr);margin-bottom:12px">
              ${['STR', 'AGI', 'TOU', 'INT', 'WIL', 'EGO']
                .map((k) => {
                  const v = arch.stats[k] + (perk.effect.stats?.[k] || 0);
                  return `<div class="cur-box"><div class="c-lbl">${k}</div><div class="c-val">${v}</div></div>`;
                })
                .join('')}
            </div>

            <div class="small soft">
              <strong>License Cap:</strong> <span class="mono" style="color:var(--amber)">${arch.startLicense + (perk.effect.license || 0)}</span> •
              <strong>Eddies:</strong> <span class="mono" style="color:var(--green)">${250 + (perk.effect.eddies || 0)}€$</span> •
              <strong>Bonus:</strong> +1 Free Uninstalled Implant in Backpack!
            </div>
          </div>

          <div class="card">
            <div class="section-label">3. Runner Identity & Mode</div>
            <div style="margin-bottom:10px">
              <label class="small muted" style="display:block;margin-bottom:4px">Handle</label>
              <input id="cc-name" class="text-input" style="width:100%" value="${state.name}" maxlength="16" />
            </div>
            <div class="flex-gap" style="margin-bottom:14px">
              <button class="btn ${state.mode === 'roleplay' ? 'green' : ''}" data-pick-mode="roleplay">Roleplay (Hub Respawn)</button>
              <button class="btn ${state.mode === 'classic' ? 'pink' : ''}" data-pick-mode="classic">Classic (Permadeath)</button>
            </div>
            <div class="flex-gap">
              <button class="btn primary" id="cc-start" style="flex:1">JACK IN & DEPLOY ▶</button>
              ${hasSave ? `<button class="btn amber" id="cc-continue">Continue Save</button>` : ''}
            </div>
          </div>
        </div>
      </div>
      `,
      !!this.ctrl.game
    );

    document.getElementById('cc-name')?.addEventListener('input', (e) => {
      state.name = e.target.value.toUpperCase() || 'RUNNER';
    });
    this.box.querySelectorAll('[data-pick-arch]').forEach((el) =>
      el.addEventListener('click', () => {
        state.archetypeId = el.dataset.pickArch;
        this.renderCharCreate();
      })
    );
    this.box.querySelectorAll('[data-pick-perk]').forEach((el) =>
      el.addEventListener('click', () => {
        state.perkId = el.dataset.pickPerk;
        this.renderCharCreate();
      })
    );
    this.box.querySelectorAll('[data-pick-mode]').forEach((el) =>
      el.addEventListener('click', () => {
        state.mode = el.dataset.pickMode;
        this.renderCharCreate();
      })
    );
    document.getElementById('cc-start')?.addEventListener('click', () => {
      this.ctrl.startNewGame(state);
      this.close();
    });
    document.getElementById('cc-continue')?.addEventListener('click', () => {
      if (this.ctrl.loadSavedGame()) this.close();
    });
  }

  // === 2. GRID-BASED SPRITE INVENTORY WITH DRAG-AND-DROP ===
  renderInventory() {
    const game = this.ctrl.game;
    const p = game.player;
    game.ensureInventoryGridSlots(p);
    const hasSpider = game.hasCyber('spider_rig');

    const tabsHTML = [
      { id: 'all', label: `All (${p.inventory.length})` },
      { id: 'weapons', label: 'Weapons' },
      { id: 'armor', label: 'Armor' },
      { id: 'consumable', label: 'Consumables' },
      { id: 'cybernetic', label: 'Chrome Implants' },
    ]
      .map((t) => `<button class="tab-btn ${this.invFilter === t.id ? 'active' : ''}" data-inv-tab="${t.id}">${t.label}</button>`)
      .join('');

    const slots = [
      { key: 'mainHand', label: 'Main Hand' },
      { key: 'offHand', label: 'Off-Hand' },
      ...(hasSpider
        ? [
            { key: 'extraHandL', label: 'Servo-Arm L' },
            { key: 'extraHandR', label: 'Servo-Arm R' },
          ]
        : []),
      { key: 'ranged', label: 'Ranged' },
      { key: 'headgear', label: 'Headgear' },
      { key: 'body', label: 'Torso Armor' },
      { key: 'cloak', label: 'Cloak / Belt' },
      { key: 'boots', label: 'Boots' },
    ];

    // Resolve selected item for Inspector
    let selectedItem = null;
    let selectedSlotKey = null;
    if (this.selectedInvRef?.source === 'eq') {
      const eqIt = p.equipment[this.selectedInvRef.slot];
      if (eqIt) {
        selectedItem = eqIt;
        selectedSlotKey = this.selectedInvRef.slot;
      }
    } else if (this.selectedInvRef?.source === 'inv') {
      const invIt = p.inventory.find((i) => i.uid === this.selectedInvRef.uid);
      if (invIt) selectedItem = invIt;
    }
    if (!selectedItem && p.inventory.length > 0) {
      selectedItem = p.inventory[0];
      this.selectedInvRef = { source: 'inv', uid: selectedItem.uid };
    } else if (!selectedItem && p.equipment.mainHand) {
      selectedItem = p.equipment.mainHand;
      selectedSlotKey = 'mainHand';
      this.selectedInvRef = { source: 'eq', slot: 'mainHand' };
    }

    const eqHTML = slots
      .map((s) => {
        const it = p.equipment[s.key];
        const isSel = this.selectedInvRef?.source === 'eq' && this.selectedInvRef.slot === s.key;
        const borderCol = it ? (it.color || '#3d5275') : '';
        return `
          <div class="eq-slot ${it ? 'filled' : 'empty'} ${isSel ? 'selected' : ''}"
               data-eq-slot="${s.key}"
               ${it ? 'draggable="true"' : ''}
               style="${borderCol ? `border-color:${borderCol}` : ''}"
               title="${it ? `${it.name} — Drag to backpack to unequip, or double-click` : `Drop compatible gear here (${s.label})`}">
            <div class="sprite-badge-wrap" style="${borderCol ? `border-color:${borderCol}` : ''}">
              ${it ? this.spriteImgHTML(it, 32) : `<span class="muted small" style="opacity:0.45">+</span>`}
            </div>
            <div class="eq-slot-info">
              <div class="eq-slot-label">${s.label}</div>
              ${
                it
                  ? `<div class="eq-slot-name" style="color:${it.color || '#fff'}">${it.name}</div>
                     <div class="eq-slot-stat">${this.formatShortItemStat(it)}</div>`
                  : `<div class="muted small">Empty</div>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    // Build 6-column Backpack Grid (minimum 30 cells, auto-expanding in rows of 6)
    const maxUsedSlot = p.inventory.reduce((mx, i) => Math.max(mx, i.gridSlot ?? 0), -1);
    const totalCells = Math.max(30, Math.ceil((maxUsedSlot + 7) / 6) * 6);
    const slotMap = new Map();
    for (const it of p.inventory) slotMap.set(it.gridSlot, it);

    const matchesFilter = (it) => {
      if (this.invFilter === 'all') return true;
      if (this.invFilter === 'weapons') return it.kind === 'melee' || it.kind === 'ranged';
      return it.kind === this.invFilter;
    };

    let gridCellsHTML = '';
    for (let idx = 0; idx < totalCells; idx++) {
      const it = slotMap.get(idx);
      if (!it) {
        gridCellsHTML += `<div class="inv-cell" data-grid-slot="${idx}"></div>`;
        continue;
      }
      const isSel = this.selectedInvRef?.source === 'inv' && this.selectedInvRef.uid === it.uid;
      const dimmed = !matchesFilter(it);
      const tag = this.getItemMicroTag(it);
      const diffArrow = this.getDiffArrowHTML(it, p);
      gridCellsHTML += `
        <div class="inv-cell occupied ${isSel ? 'selected' : ''} ${dimmed ? 'dimmed' : ''}"
             data-grid-slot="${idx}"
             data-inv-uid="${it.uid}"
             draggable="true"
             style="border-color:${it.color || '#3d5275'}"
             title="${it.name} — Drag onto gear slot or another cell. Double-click for quick action.">
          <span class="cell-tag">${tag}</span>
          ${diffArrow}
          ${this.spriteImgHTML(it, 40, 'cell-sprite')}
          ${it.count > 1 ? `<span class="cell-count">×${it.count}</span>` : ''}
        </div>
      `;
    }

    // Inspector card for selected item
    let inspectorHTML = `<div class="item-inspector-card"><div class="muted small">Click any item in the grid or equipped slots to inspect stats. Drag items directly onto equipment slots, between cells, or onto Salvage!</div></div>`;
    if (selectedItem) {
      const it = selectedItem;
      const rarInfo = RARITIES[it.rarity] || { label: it.kind === 'cybernetic' ? 'Chrome Implant' : 'Standard', color: it.color || '#9fb3c8' };
      const diffHTML = selectedSlotKey ? '' : this.formatStatDiff(it, p);
      let actions = '';
      if (selectedSlotKey) {
        actions += `<button class="btn" data-unequip="${selectedSlotKey}">Unequip to Grid</button>`;
      } else if (it.kind === 'melee' || it.kind === 'ranged' || it.kind === 'armor') {
        actions += `<button class="btn green" data-equip="${it.uid}">Equip</button>`;
        if (it.kind === 'melee') {
          actions += `<button class="btn" data-equip-slot="${it.uid}:offHand">Off-Hand</button>`;
          if (hasSpider) {
            actions += `<button class="btn amber" data-equip-slot="${it.uid}:extraHandL">Arm 3</button>`;
            actions += `<button class="btn amber" data-equip-slot="${it.uid}:extraHandR">Arm 4</button>`;
          }
        }
        actions += `<button class="btn pink" data-salvage="${it.uid}">Salvage</button>`;
      } else if (it.kind === 'consumable') {
        actions +=
          it.subtype === 'grenade'
            ? `<button class="btn amber" data-throw="${it.uid}">Throw</button>`
            : `<button class="btn green" data-use="${it.uid}">Use</button>`;
      } else if (it.kind === 'cybernetic') {
        actions += `<button class="btn amber" data-install="${it.uid}">Install Chrome</button>`;
        actions += `<button class="btn" data-open-chrome="1">Open Chrome Rig [C]</button>`;
        actions += `<button class="btn pink" data-salvage="${it.uid}">Salvage</button>`;
      }

      inspectorHTML = `
        <div class="item-inspector-card" style="border-color:${it.color || '#2b3e5d'}">
          <div class="item-inspector-head">
            <div class="inspector-sprite-box" style="border-color:${it.color || '#354b6e'}">
              ${this.spriteImgHTML(it, 42)}
            </div>
            <div style="min-width:0;flex:1">
              <div class="item-title" style="color:${it.color || '#fff'}">${it.name}${it.count > 1 ? ` ×${it.count}` : ''} ${diffHTML}</div>
              <div class="small muted">${rarInfo.label} • Value ${it.value || 0}€$${selectedSlotKey ? ` • Equipped (${selectedSlotKey})` : ''}${it.maxMods ? ` • Mods ${it.mods?.length || 0}/${it.maxMods}` : ''}</div>
              <div class="item-meta">${this.formatItemStats(it)}</div>
            </div>
          </div>
          <div class="flex-gap">${actions}</div>
        </div>
      `;
    }

    const junkList = game.getSalvageableJunk(p);

    this.shell(
      `GRID INVENTORY & GEAR LOADOUT — ${p.eddies}€$ • ${p.bits} Bits`,
      `
      <div class="inv-layout">
        <div class="card">
          <div class="space-between" style="margin-bottom:8px">
            <span class="section-label" style="margin:0">Equipped Gear ${hasSpider ? '• 4-Arm Rig' : ''}</span>
            <span class="small muted">Drag or Right-Click</span>
          </div>
          <div class="eq-grid">${eqHTML}</div>
          ${inspectorHTML}
        </div>

        <div class="card">
          <div class="space-between" style="margin-bottom:8px">
            <span class="section-label" style="margin:0">Backpack Grid (${p.inventory.length} items)</span>
            <div class="qol-bar">
              <button class="btn sm" id="btn-sort-inv" title="Auto-sort backpack by category & rarity">⇅ Auto-Sort</button>
              <button class="btn pink sm" id="btn-salvage-junk" ${junkList.length === 0 ? 'disabled' : ''} title="Dismantle all unmodded Common (Scrap) weapons & armor into Tinker Bits">⚙ Salvage Scrap (${junkList.length})</button>
            </div>
          </div>
          <div class="inv-grid-wrap">${gridCellsHTML}</div>
          <div class="inv-drop-actions">
            <div class="drop-action-zone" id="inv-salvage-drop">⚙ Drop Gear or Chrome Here to Salvage for Tinker Bits</div>
          </div>
        </div>
      </div>
      `,
      true,
      tabsHTML
    );

    // QOL Sort & Bulk Salvage buttons
    document.getElementById('btn-sort-inv')?.addEventListener('click', () => {
      game.sortInventoryGrid();
      this.ctrl.showToast('Backpack grid auto-sorted.', 'green');
      this.renderInventory();
    });
    document.getElementById('btn-salvage-junk')?.addEventListener('click', () => {
      const res = game.salvageJunkItems();
      if (res.count > 0) {
        this.ctrl.showToast(`Salvaged ${res.count} Scrap item(s) for +${res.totalBits} Bits!`, 'pink');
        this.selectedInvRef = null;
      }
      this.renderInventory();
      this.ctrl.refreshUI();
    });

    // Filter tabs
    this.box.querySelectorAll('[data-inv-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.invFilter = b.dataset.invTab;
        this.renderInventory();
      })
    );

    // Selection, Tooltips, Right-Click Quick Action & Double-Click on grid cells
    const quickActOnItem = (uid) => {
      const it = p.inventory.find((i) => i.uid === uid);
      if (!it) return;
      if (it.kind === 'melee' || it.kind === 'ranged' || it.kind === 'armor') {
        game.equipItem(uid);
      } else if (it.kind === 'consumable') {
        if (it.subtype === 'grenade') {
          this.close();
          this.ctrl.beginGrenadeTarget(it);
          return;
        }
        game.useConsumable(uid);
      } else if (it.kind === 'cybernetic') {
        game.installCybernetic(uid);
      }
      this.renderInventory();
      this.ctrl.refreshUI();
    };

    this.box.querySelectorAll('[data-inv-uid]').forEach((cell) => {
      const uid = cell.dataset.invUid;
      const it = p.inventory.find((i) => i.uid === uid);
      cell.removeAttribute('title');
      if (it) {
        cell.addEventListener('mouseenter', (e) => {
          if (!this.dragPayload) {
            this.showTooltip(
              this.buildItemTooltipHTML(it, p, 'Drag to equip/sort • Right-click or Double-click for quick action'),
              e
            );
          }
        });
        cell.addEventListener('mousemove', (e) => this.moveTooltip(e));
        cell.addEventListener('mouseleave', () => this.hideTooltip());
      }
      cell.addEventListener('click', () => {
        this.selectedInvRef = { source: 'inv', uid };
        this.renderInventory();
      });
      cell.addEventListener('dblclick', () => quickActOnItem(uid));
      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.hideTooltip();
        quickActOnItem(uid);
      });
    });

    // Selection, Tooltips, Right-Click & Double-Click on equipped slots
    this.box.querySelectorAll('[data-eq-slot]').forEach((el) => {
      const slot = el.dataset.eqSlot;
      const eqIt = p.equipment[slot];
      if (eqIt) {
        el.removeAttribute('title');
        el.addEventListener('mouseenter', (e) => {
          if (!this.dragPayload) {
            this.showTooltip(
              this.buildItemTooltipHTML(eqIt, p, 'Drag to backpack to unequip • Right-click or Double-click to unequip'),
              e
            );
          }
        });
        el.addEventListener('mousemove', (e) => this.moveTooltip(e));
        el.addEventListener('mouseleave', () => this.hideTooltip());
      }
      el.addEventListener('click', () => {
        if (p.equipment[slot]) {
          this.selectedInvRef = { source: 'eq', slot };
          this.renderInventory();
        }
      });
      el.addEventListener('dblclick', () => {
        if (p.equipment[slot]) {
          game.unequipSlot(slot);
          this.renderInventory();
          this.ctrl.refreshUI();
        }
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (p.equipment[slot]) {
          this.hideTooltip();
          game.unequipSlot(slot);
          this.renderInventory();
          this.ctrl.refreshUI();
        }
      });
    });

    // === DRAG & DROP WIRING FOR INVENTORY ===
    const highlightEqSlotsForItem = (item) => {
      this.box.querySelectorAll('[data-eq-slot]').forEach((el) => {
        const sl = el.dataset.eqSlot;
        el.classList.remove('drag-valid', 'drag-invalid');
        if (!item) return;
        if (game.isEquipmentSlotValidForItem(item, sl)) el.classList.add('drag-valid');
        else el.classList.add('drag-invalid');
      });
    };

    const clearInvDragHighlights = () => {
      this.dragPayload = null;
      this.box.querySelectorAll('.dragging, .drag-valid, .drag-invalid, .drag-over').forEach((el) => {
        el.classList.remove('dragging', 'drag-valid', 'drag-invalid', 'drag-over');
      });
    };

    // Draggable Grid Cells
    this.box.querySelectorAll('.inv-cell.occupied').forEach((cell) => {
      cell.addEventListener('dragstart', (e) => {
        this.hideTooltip();
        const uid = cell.dataset.invUid;
        const item = p.inventory.find((i) => i.uid === uid);
        if (!item) return;
        this.dragPayload = { source: 'inv', uid, item };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'inv', uid }));
        cell.classList.add('dragging');
        highlightEqSlotsForItem(item);
      });
      cell.addEventListener('dragend', () => clearInvDragHighlights());
    });

    // Draggable Equipped Slots
    this.box.querySelectorAll('.eq-slot.filled').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        this.hideTooltip();
        const slot = el.dataset.eqSlot;
        const item = p.equipment[slot];
        if (!item) return;
        this.dragPayload = { source: 'eq', slot, item };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'eq', slot }));
        el.classList.add('dragging');
        if (item.kind === 'melee') highlightEqSlotsForItem(item);
      });
      el.addEventListener('dragend', () => clearInvDragHighlights());
    });

    // Drop onto Grid Cells (Move / Swap / Unequip into exact cell!)
    this.box.querySelectorAll('.inv-cell').forEach((cell) => {
      const targetSlot = parseInt(cell.dataset.gridSlot, 10);
      cell.addEventListener('dragover', (e) => {
        if (!this.dragPayload) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        cell.classList.add('drag-over');
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearInvDragHighlights();
        if (!payload) return;
        if (payload.source === 'inv') {
          game.moveInventoryItemToGridSlot(payload.uid, targetSlot);
          this.selectedInvRef = { source: 'inv', uid: payload.uid };
        } else if (payload.source === 'eq') {
          const movedUid = payload.item?.uid;
          game.unequipSlot(payload.slot, targetSlot);
          if (movedUid) this.selectedInvRef = { source: 'inv', uid: movedUid };
        }
        this.renderInventory();
        this.ctrl.refreshUI();
      });
    });

    // Drop onto Equipped Slots (Equip / Swap!)
    this.box.querySelectorAll('[data-eq-slot]').forEach((el) => {
      const targetEqSlot = el.dataset.eqSlot;
      el.addEventListener('dragover', (e) => {
        if (!this.dragPayload?.item) return;
        if (game.isEquipmentSlotValidForItem(this.dragPayload.item, targetEqSlot)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          el.classList.add('drag-over');
        }
      });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearInvDragHighlights();
        if (!payload) return;
        if (payload.source === 'inv') {
          if (game.equipItem(payload.uid, targetEqSlot)) {
            this.selectedInvRef = { source: 'eq', slot: targetEqSlot };
          }
        } else if (payload.source === 'eq') {
          if (game.swapEquippedSlots(payload.slot, targetEqSlot)) {
            this.selectedInvRef = { source: 'eq', slot: targetEqSlot };
          }
        }
        this.renderInventory();
        this.ctrl.refreshUI();
      });
    });

    // Drop onto Salvage Zone
    const salvageZone = document.getElementById('inv-salvage-drop');
    if (salvageZone) {
      salvageZone.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'inv' && this.dragPayload.item?.kind !== 'consumable') {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          salvageZone.classList.add('drag-over');
        }
      });
      salvageZone.addEventListener('dragleave', () => salvageZone.classList.remove('drag-over'));
      salvageZone.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearInvDragHighlights();
        if (payload?.source === 'inv' && payload.item?.kind !== 'consumable') {
          game.salvageItem(payload.uid);
          this.selectedInvRef = null;
          this.renderInventory();
          this.ctrl.refreshUI();
        }
      });
    }

    // Inspector Action Buttons
    this.box.querySelectorAll('[data-unequip]').forEach((b) =>
      b.addEventListener('click', () => {
        game.unequipSlot(b.dataset.unequip);
        this.selectedInvRef = null;
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-equip]').forEach((b) =>
      b.addEventListener('click', () => {
        game.equipItem(b.dataset.equip);
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-equip-slot]').forEach((b) =>
      b.addEventListener('click', () => {
        const [uid, slot] = b.dataset.equipSlot.split(':');
        game.equipItem(uid, slot);
        this.selectedInvRef = { source: 'eq', slot };
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-use]').forEach((b) =>
      b.addEventListener('click', () => {
        game.useConsumable(b.dataset.use);
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-throw]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = p.inventory.find((i) => i.uid === b.dataset.throw);
        if (item) {
          this.close();
          this.ctrl.beginGrenadeTarget(item);
        }
      })
    );
    this.box.querySelectorAll('[data-salvage]').forEach((b) =>
      b.addEventListener('click', () => {
        game.salvageItem(b.dataset.salvage);
        this.selectedInvRef = null;
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-install]').forEach((b) =>
      b.addEventListener('click', () => {
        game.installCybernetic(b.dataset.install);
        this.selectedInvRef = null;
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-open-chrome]').forEach((b) =>
      b.addEventListener('click', () => this.open('cybernetics'))
    );
  }

  // === 3. REVAMPED DRAG-AND-DROP CHROME WORKSTATION WITH DYNAMIC ANATOMICAL BODY ===
  renderCybernetics() {
    const game = this.ctrl.game;
    const p = game.player;
    game.ensureInventoryGridSlots(p);
    const canInstall = game.canInstallCyberneticsHere();
    const licUsed = game.getLicenseUsed();
    const licCap = game.getLicenseCap();
    const backpackCybs = p.inventory.filter((i) => i.kind === 'cybernetic');

    const tabsHTML = `
      <button class="tab-btn ${this.cyberTab === 'rig' ? 'active' : ''}" data-cyb-tab="rig">Surgical Rig & Chrome Grid (${backpackCybs.length})</button>
      <button class="tab-btn ${this.cyberTab === 'catalog' ? 'active' : ''}" data-cyb-tab="catalog">Doc Vex Clinic Catalog (All 14 Cybernetics)</button>
    `;

    // License visual pips
    const pipTotal = Math.max(licCap, licUsed);
    let licPipsHTML = '';
    for (let i = 0; i < Math.min(pipTotal, 14); i++) {
      licPipsHTML += `<span class="lic-pip ${i < licUsed ? 'used' : ''}"></span>`;
    }

    let bodyHTML = `
      <div class="card" style="border-color:${canInstall ? 'var(--green)' : 'var(--amber)'};padding:10px 14px">
        <div class="space-between">
          <div>
            <strong style="color:${canInstall ? 'var(--green)' : 'var(--amber)'}">${canInstall ? 'SURGICAL LINK ONLINE — DRAG & DROP ENABLED' : 'FIELD LOCK — RUST MARKET REQUIRED'}</strong>
            <div class="small soft">${canInstall ? 'Drag implants from the Chrome Grid onto the Runner Body or matching socket to install. Drag off sockets to extract!' : 'Return to Rust Market (or wire the Portable Auto-Doc head implant) to swap chrome.'}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
            <div class="mono" style="font-size:14px;font-weight:800;color:var(--amber);white-space:nowrap">LICENSE ${licUsed} / ${licCap}</div>
            <div class="license-meter">${licPipsHTML}</div>
          </div>
        </div>
      </div>
    `;

    if (this.cyberTab === 'rig') {
      const playerStats = {
        STR: game.getPlayerStat('STR'),
        TOU: game.getPlayerStat('TOU'),
      };
      const bodyProfile = computeBodyProfile(p.cybernetics, playerStats);

      // Build dynamic anatomical modification readout badges under the body
      const modTags = [];
      if (bodyProfile.hasSpiderRig) modTags.push({ t: '4 ARMS (SPIDER-RIG)', c: '#fb923c' });
      if (bodyProfile.muscleTier >= 2) modTags.push({ t: 'MUSCLES: HEAVY BULK', c: '#fbbf24' });
      else if (bodyProfile.muscleTier === 1) modTags.push({ t: 'MUSCLES: AUGMENTED', c: '#fbbf24' });
      if (bodyProfile.hasMantisBlades) modTags.push({ t: 'MANTIS BLADES', c: '#f472b6' });
      if (bodyProfile.hasPlasmaVent) modTags.push({ t: 'PLASMA GAUNTLETS', c: '#fb923c' });
      if (bodyProfile.hasGrappleWinch) modTags.push({ t: 'HYDRAULIC WINCH', c: '#fbbf24' });
      if (bodyProfile.hasSandevistan) modTags.push({ t: 'SANDEVISTAN SPINE', c: '#22d3ee' });
      if (bodyProfile.hasDroneBay) modTags.push({ t: 'ORBITAL DRONES', c: '#22d3ee' });
      if (bodyProfile.hasReactiveShield) modTags.push({ t: 'HOLO-SHIELD CORE', c: '#38bdf8' });
      if (bodyProfile.hasBiomonitor) modTags.push({ t: 'ADRENAL HEART', c: '#fb7185' });
      if (bodyProfile.hasOpticalCloak) modTags.push({ t: 'PHASE CAMO', c: '#c084fc' });
      if (bodyProfile.hasSmartOptics) modTags.push({ t: 'SMART OPTICS', c: '#fb7185' });
      if (bodyProfile.hasCyberdeck) modTags.push({ t: 'NEURAL DECK', c: '#34d399' });
      if (bodyProfile.hasAutodoc) modTags.push({ t: 'SURGICAL ARM', c: '#34d399' });
      if (bodyProfile.hasChronoTether) modTags.push({ t: 'CHRONO HALO', c: '#c084fc' });
      if (bodyProfile.hasThrusterLegs) modTags.push({ t: 'JUMP-JET LEGS', c: '#fb923c' });
      if (modTags.length === 0) modTags.push({ t: 'BASELINE HUMAN', c: '#94a3b8' });

      const renderSocketPod = (slotId) => {
        const slotMeta = CYBER_SLOTS.find((s) => s.id === slotId);
        const cid = p.cybernetics[slotId];
        const def = cid ? CYBERNETICS[cid] : null;
        const isSel = this.selectedChromeRef?.source === 'slot' && this.selectedChromeRef.slot === slotId;
        return `
          <div class="chrome-socket-pod ${def ? 'installed' : 'empty'} ${isSel ? 'selected' : ''}"
               data-chrome-slot="${slotId}"
               ${def && canInstall ? 'draggable="true"' : ''}
               style="${def ? `border-color:${def.color}` : ''}"
               title="${def ? `${def.name} — Drag to Chrome Grid to remove, or click to inspect` : `Drop ${slotId.toUpperCase()} cybernetic here`}">
            <div class="chrome-socket-top">
              <span style="color:${def ? def.color : 'var(--muted)'}">${slotMeta.label.split(' / ')[1] || slotId}</span>
              ${def ? `<span class="mono" style="color:var(--amber)">L${def.licenseCost}</span>` : `<span class="muted">OPEN</span>`}
            </div>
            <div class="chrome-socket-body">
              <div class="chrome-socket-icon" style="${def ? `border-color:${def.color}` : ''}">
                ${def ? this.spriteImgHTML(def.id, 34) : `<span class="muted small" style="opacity:0.4">+</span>`}
              </div>
              <div class="chrome-socket-name">
                ${def ? `<span style="color:${def.color}">${def.name.split(' (')[0]}</span>` : `<span class="muted small">Drop ${slotId.toUpperCase()}</span>`}
              </div>
            </div>
          </div>
        `;
      };

      // Chrome Grid Tray (5x3 = 15 slots, expands in rows of 5)
      // Assign dedicated compact grid positions for chrome tray while preserving relative gridSlot order
      const sortedCybs = [...backpackCybs].sort((a, b) => (a.gridSlot ?? 0) - (b.gridSlot ?? 0));
      const chromeCellsCount = Math.max(15, Math.ceil((sortedCybs.length + 5) / 5) * 5);
      const chromeCellMap = new Map();
      // Place implants into cells matching their chromeTraySlot (or compact index)
      const usedTrayCells = new Set();
      for (const it of sortedCybs) {
        if (Number.isInteger(it.chromeTraySlot) && it.chromeTraySlot >= 0 && !usedTrayCells.has(it.chromeTraySlot)) {
          chromeCellMap.set(it.chromeTraySlot, it);
          usedTrayCells.add(it.chromeTraySlot);
        }
      }
      let nextTray = 0;
      for (const it of sortedCybs) {
        if (!Number.isInteger(it.chromeTraySlot) || chromeCellMap.get(it.chromeTraySlot) !== it) {
          while (usedTrayCells.has(nextTray)) nextTray++;
          it.chromeTraySlot = nextTray;
          chromeCellMap.set(nextTray, it);
          usedTrayCells.add(nextTray);
        }
      }
      const maxTrayIdx = sortedCybs.reduce((mx, i) => Math.max(mx, i.chromeTraySlot ?? 0), -1);
      const totalTrayCells = Math.max(chromeCellsCount, Math.ceil((maxTrayIdx + 2) / 5) * 5);

      let trayHTML = '';
      for (let i = 0; i < totalTrayCells; i++) {
        const it = chromeCellMap.get(i);
        if (!it) {
          trayHTML += `<div class="inv-cell" data-chrome-cell="${i}"></div>`;
          continue;
        }
        const def = CYBERNETICS[it.cyberId];
        const isSel = this.selectedChromeRef?.source === 'inv' && this.selectedChromeRef.uid === it.uid;
        trayHTML += `
          <div class="inv-cell occupied ${isSel ? 'selected' : ''}"
               data-chrome-cell="${i}"
               data-chrome-uid="${it.uid}"
               draggable="true"
               style="border-color:${def?.color || '#38bdf8'}"
               title="${def?.name} [${def?.slot.toUpperCase()} • LIC ${def?.licenseCost}] — Drag onto body or matching socket to install!">
            <span class="cell-tag" style="color:${def?.color || '#fff'}">${(def?.slot || '').slice(0, 4).toUpperCase()}</span>
            <span class="cell-count" style="color:var(--amber)">L${def?.licenseCost || 1}</span>
            ${this.spriteImgHTML(it, 40, 'cell-sprite')}
          </div>
        `;
      }

      // Resolve selected cybernetic for Inspector Card
      let selDef = null;
      let selItem = null;
      let selInstalledSlot = null;
      if (this.selectedChromeRef?.source === 'slot') {
        const cid = p.cybernetics[this.selectedChromeRef.slot];
        if (cid && CYBERNETICS[cid]) {
          selDef = CYBERNETICS[cid];
          selInstalledSlot = this.selectedChromeRef.slot;
        }
      } else if (this.selectedChromeRef?.source === 'inv') {
        const invIt = backpackCybs.find((i) => i.uid === this.selectedChromeRef.uid);
        if (invIt && CYBERNETICS[invIt.cyberId]) {
          selItem = invIt;
          selDef = CYBERNETICS[invIt.cyberId];
        }
      }
      if (!selDef) {
        if (sortedCybs[0]) {
          selItem = sortedCybs[0];
          selDef = CYBERNETICS[selItem.cyberId];
          this.selectedChromeRef = { source: 'inv', uid: selItem.uid };
        } else {
          const firstSlot = CYBER_SLOTS.find((s) => p.cybernetics[s.id]);
          if (firstSlot) {
            selDef = CYBERNETICS[p.cybernetics[firstSlot.id]];
            selInstalledSlot = firstSlot.id;
            this.selectedChromeRef = { source: 'slot', slot: firstSlot.id };
          }
        }
      }

      let chromeInspectorHTML = `<div class="item-inspector-card"><div class="muted small">Click any installed socket or backpack implant to inspect its mechanics. Drag implants onto the body to install!</div></div>`;
      if (selDef) {
        chromeInspectorHTML = `
          <div class="item-inspector-card" style="border-color:${selDef.color}">
            <div class="item-inspector-head">
              <div class="inspector-sprite-box" style="border-color:${selDef.color}">
                ${this.spriteImgHTML(selDef.id, 44)}
              </div>
              <div style="min-width:0;flex:1">
                <div class="item-title" style="color:${selDef.color}">${selDef.name}</div>
                <div class="small muted">${selDef.slot.toUpperCase()} SOCKET • LIC ${selDef.licenseCost} • ${selDef.archetype}</div>
              </div>
            </div>
            <div class="small soft" style="line-height:1.48">
              ${selDef.mechanics.map((m) => `<div style="margin-bottom:3px">• ${m}</div>`).join('')}
            </div>
            <div class="flex-gap">
              ${
                selInstalledSlot
                  ? `<button class="btn pink" data-remove-cyb="${selInstalledSlot}" ${canInstall ? '' : 'disabled'}>Remove to Chrome Grid</button>`
                  : `<button class="btn green" data-install-cyb="${selItem.uid}" ${canInstall ? '' : 'disabled'}>Install into ${selDef.slot.toUpperCase()}</button>
                     <button class="btn pink" data-salvage-cyb="${selItem.uid}">Salvage for Bits</button>`
              }
            </div>
          </div>
        `;
      }

      bodyHTML += `
        <div class="chrome-workstation">
          <div class="chrome-rig-stage">
            <div class="space-between">
              <span class="section-label" style="margin:0">Live Cyber-Anatomy Visualizer</span>
              <span class="small muted mono">STR ${playerStats.STR} • TOU ${playerStats.TOU}</span>
            </div>

            <div class="chrome-rig-columns">
              <div class="chrome-socket-col">
                ${renderSocketPod('head')}
                ${renderSocketPod('torso')}
                ${renderSocketPod('arms')}
              </div>

              <div class="chrome-body-panel">
                <div class="chrome-body-frame" id="chrome-body-dropzone" title="Drop any cybernetic directly onto your body to install into its matching socket!">
                  <canvas id="chrome-body-canvas" width="${BODY_LOGICAL_W * 3}" height="${BODY_LOGICAL_H * 3}"></canvas>
                </div>
                <div class="body-mod-tags">
                  ${modTags.map((t) => `<span class="body-mod-tag" style="color:${t.c}">${t.t}</span>`).join('')}
                </div>
              </div>

              <div class="chrome-socket-col">
                ${renderSocketPod('face')}
                ${renderSocketPod('back')}
                ${renderSocketPod('legs')}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="space-between" style="margin-bottom:8px">
              <span class="section-label" style="margin:0">Chrome Backpack Grid (${backpackCybs.length})</span>
              <button class="btn amber" data-cyb-tab="catalog" style="padding:3px 9px;font-size:11.5px">+ Buy at Clinic</button>
            </div>
            <div class="chrome-tray-grid">${trayHTML}</div>
            <div class="inv-drop-actions">
              <div class="drop-action-zone" id="chrome-extract-drop">↓ Drop Installed Chrome Here to Extract</div>
              <div class="drop-action-zone" id="chrome-salvage-drop">⚙ Drop Implant Here to Salvage</div>
            </div>
            ${chromeInspectorHTML}
          </div>
        </div>
      `;
    } else {
      const catalogHTML = game.ripperStock
        .map((it) => {
          const def = CYBERNETICS[it.cyberId];
          const price = game.getBuyPrice(it);
          const owned = game.hasCyber(def.id) || backpackCybs.some((b) => b.cyberId === def.id);
          const canBuy = game.currentSector.safe && p.eddies >= price && !owned;
          return `
            <div class="card" style="border-color:${owned ? 'var(--green)' : 'var(--border)'};display:flex;flex-direction:column;justify-content:space-between;gap:10px">
              <div>
                <div class="flex-gap" style="margin-bottom:8px;align-items:flex-start">
                  <div class="sprite-badge-wrap" style="border-color:${def.color};width:44px;height:44px">
                    ${this.spriteImgHTML(def.id, 36)}
                  </div>
                  <div style="min-width:0;flex:1">
                    <div class="space-between" style="margin-bottom:2px">
                      <span style="font-size:14.5px;font-weight:800;color:${def.color}">${def.name}</span>
                      <span class="mono small" style="color:var(--amber)">LIC ${def.licenseCost}</span>
                    </div>
                    <div class="small muted">${def.slot.toUpperCase()} SOCKET • ${def.archetype}</div>
                  </div>
                </div>
                <div class="small soft" style="line-height:1.5">${def.mechanics.map((m) => `<div>• ${m}</div>`).join('')}</div>
              </div>
              <div class="space-between" style="padding-top:8px;border-top:1px solid var(--border)">
                <span class="mono" style="font-size:14.5px;font-weight:800;color:var(--green)">${price}€$</span>
                <button class="btn ${owned ? 'green' : 'amber'}" data-buy-cyb="${it.uid}" ${canBuy ? '' : 'disabled'}>
                  ${owned ? 'OWNED' : game.currentSector.safe ? 'Buy Implant' : 'Visit Rust Market'}
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHTML += `<div class="two-col">${catalogHTML}</div>`;
    }

    this.shell(`CYBERNETICS & RIPPERDOC — ${p.eddies}€$`, bodyHTML, true, tabsHTML);

    // Tab switches
    this.box.querySelectorAll('[data-cyb-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.cyberTab = b.dataset.cybTab;
        this.renderCybernetics();
      })
    );

    if (this.cyberTab === 'rig') {
      this.bindChromeRigInteractions(game, p, canInstall, backpackCybs);
      this.startChromeBodyLoop(game);
    }

    // Standard buttons (Inspector & Catalog)
    this.box.querySelectorAll('[data-install-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = p.inventory.find((i) => i.uid === b.dataset.installCyb);
        const slot = it ? CYBERNETICS[it.cyberId]?.slot : null;
        if (game.installCybernetic(b.dataset.installCyb) && slot) {
          this.selectedChromeRef = { source: 'slot', slot };
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-remove-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        if (game.removeCybernetic(b.dataset.removeCyb)) {
          const newest = p.inventory[p.inventory.length - 1];
          this.selectedChromeRef = newest ? { source: 'inv', uid: newest.uid } : null;
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-salvage-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        game.salvageItem(b.dataset.salvageCyb);
        this.selectedChromeRef = null;
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-buy-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        if (game.buyFromStock(game.ripperStock, b.dataset.buyCyb)) {
          const bought = p.inventory[p.inventory.length - 1];
          if (bought && bought.kind === 'cybernetic') {
            const def = CYBERNETICS[bought.cyberId];
            if (def && !p.cybernetics[def.slot] && game.getLicenseUsed() + def.licenseCost <= game.getLicenseCap()) {
              game.installCybernetic(bought.uid);
            }
          }
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
  }

  startChromeBodyLoop(game) {
    this.stopChromeAnim();
    const tick = (now) => {
      if (this.current !== 'cybernetics' && this.current !== 'ripperdoc') return;
      if (this.cyberTab !== 'rig') return;
      const canvas = document.getElementById('chrome-body-canvas');
      if (!canvas) return;
      const playerStats = {
        STR: game.getPlayerStat('STR'),
        TOU: game.getPlayerStat('TOU'),
      };
      renderChromeBody(canvas, game.player.cybernetics, {
        timeSec: now / 1000,
        playerStats,
        highlightSlot: this.chromeHighlightSlot,
        previewCyberId: this.chromePreviewCyberId,
        previewSlot: this.chromePreviewSlot,
      });
      this.chromeAnimFrame = requestAnimationFrame(tick);
    };
    this.chromeAnimFrame = requestAnimationFrame(tick);
  }

  bindChromeRigInteractions(game, p, canInstall, backpackCybs) {
    const clearChromeDragState = () => {
      this.dragPayload = null;
      this.chromeHighlightSlot = null;
      this.chromePreviewCyberId = null;
      this.chromePreviewSlot = null;
      this.box.querySelectorAll('.dragging, .drag-valid, .drag-invalid, .drag-over').forEach((el) => {
        el.classList.remove('dragging', 'drag-valid', 'drag-invalid', 'drag-over');
      });
    };

    const highlightTargetSocket = (targetSlot) => {
      this.box.querySelectorAll('[data-chrome-slot]').forEach((el) => {
        el.classList.remove('drag-valid', 'drag-invalid');
        if (!targetSlot) return;
        if (el.dataset.chromeSlot === targetSlot && canInstall) el.classList.add('drag-valid');
        else el.classList.add('drag-invalid');
      });
      const bodyDrop = document.getElementById('chrome-body-dropzone');
      if (bodyDrop) {
        bodyDrop.classList.toggle('drag-valid', !!targetSlot && canInstall);
      }
    };

    // Click, Hover, Tooltip, Right-Click & Double-Click on Socket Pods
    this.box.querySelectorAll('[data-chrome-slot]').forEach((pod) => {
      const slot = pod.dataset.chromeSlot;
      const cidInstalled = p.cybernetics[slot];
      const defInstalled = cidInstalled ? CYBERNETICS[cidInstalled] : null;
      if (defInstalled) pod.removeAttribute('title');

      pod.addEventListener('mouseenter', (e) => {
        if (!this.dragPayload) {
          this.chromeHighlightSlot = slot;
          if (defInstalled) {
            this.showTooltip(
              this.buildChromeTooltipHTML(
                defInstalled,
                canInstall ? 'Drag to Chrome Grid or Right-click to remove' : 'Return to Rust Market to remove'
              ),
              e
            );
          }
        }
      });
      pod.addEventListener('mousemove', (e) => this.moveTooltip(e));
      pod.addEventListener('mouseleave', () => {
        if (!this.dragPayload && this.chromeHighlightSlot === slot) this.chromeHighlightSlot = null;
        this.hideTooltip();
      });
      pod.addEventListener('click', () => {
        this.selectedChromeRef = { source: 'slot', slot };
        this.renderCybernetics();
      });
      pod.addEventListener('dblclick', () => {
        if (p.cybernetics[slot] && canInstall) {
          game.removeCybernetic(slot);
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
      pod.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (p.cybernetics[slot] && canInstall) {
          this.hideTooltip();
          game.removeCybernetic(slot);
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });

      // Drag FROM installed socket pod
      pod.addEventListener('dragstart', (e) => {
        this.hideTooltip();
        const cid = p.cybernetics[slot];
        if (!cid || !canInstall) {
          e.preventDefault();
          return;
        }
        this.dragPayload = { source: 'chrome-slot', slot, cyberId: cid };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'chrome-slot', slot }));
        pod.classList.add('dragging');
        this.chromeHighlightSlot = slot;
      });
      pod.addEventListener('dragend', () => clearChromeDragState());

      // Drop ONTO socket pod
      pod.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'chrome-inv' && canInstall) {
          const def = CYBERNETICS[this.dragPayload.cyberId];
          if (def && def.slot === slot) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            pod.classList.add('drag-over');
            this.chromeHighlightSlot = slot;
            this.chromePreviewCyberId = def.id;
            this.chromePreviewSlot = slot;
          }
        }
      });
      pod.addEventListener('dragleave', () => {
        pod.classList.remove('drag-over');
        if (this.chromePreviewSlot === slot) {
          this.chromePreviewCyberId = null;
          this.chromePreviewSlot = null;
        }
      });
      pod.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (payload?.source === 'chrome-inv') {
          if (game.installCybernetic(payload.uid, slot)) {
            this.selectedChromeRef = { source: 'slot', slot };
          }
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
    });

    // Drop directly ONTO Center Cyber-Body Canvas (auto-routes to matching slot + live previews on body!)
    const bodyDrop = document.getElementById('chrome-body-dropzone');
    if (bodyDrop) {
      bodyDrop.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'chrome-inv' && canInstall) {
          const def = CYBERNETICS[this.dragPayload.cyberId];
          if (def) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            bodyDrop.classList.add('drag-over');
            this.chromeHighlightSlot = def.slot;
            this.chromePreviewCyberId = def.id;
            this.chromePreviewSlot = def.slot;
          }
        }
      });
      bodyDrop.addEventListener('dragleave', () => {
        bodyDrop.classList.remove('drag-over');
        this.chromePreviewCyberId = null;
        this.chromePreviewSlot = null;
      });
      bodyDrop.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (payload?.source === 'chrome-inv') {
          const def = CYBERNETICS[payload.cyberId];
          if (game.installCybernetic(payload.uid) && def) {
            this.selectedChromeRef = { source: 'slot', slot: def.slot };
          }
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
    }

    // Chrome Backpack Grid Cells (Drag, Click, Double-Click, Rearrange, Drop-to-Extract!)
    this.box.querySelectorAll('[data-chrome-cell]').forEach((cell) => {
      const trayIdx = parseInt(cell.dataset.chromeCell, 10);
      const uid = cell.dataset.chromeUid;

      if (uid) {
        const it = backpackCybs.find((i) => i.uid === uid);
        const def = it ? CYBERNETICS[it.cyberId] : null;
        cell.removeAttribute('title');
        cell.addEventListener('mouseenter', (e) => {
          if (!this.dragPayload && def) {
            this.chromeHighlightSlot = def.slot;
            this.chromePreviewCyberId = def.id;
            this.chromePreviewSlot = def.slot;
            this.showTooltip(
              this.buildChromeTooltipHTML(
                def,
                canInstall ? 'Drag onto Body/Socket or Right-click to install (live body preview!)' : 'Return to Rust Market to install'
              ),
              e
            );
          }
        });
        cell.addEventListener('mousemove', (e) => this.moveTooltip(e));
        cell.addEventListener('mouseleave', () => {
          this.hideTooltip();
          if (!this.dragPayload) {
            this.chromeHighlightSlot = null;
            this.chromePreviewCyberId = null;
            this.chromePreviewSlot = null;
          }
        });
        cell.addEventListener('click', () => {
          this.selectedChromeRef = { source: 'inv', uid };
          this.renderCybernetics();
        });
        cell.addEventListener('dblclick', () => {
          if (canInstall && def) {
            if (game.installCybernetic(uid)) {
              this.selectedChromeRef = { source: 'slot', slot: def.slot };
            }
            this.renderCybernetics();
            this.ctrl.refreshUI();
          }
        });
        cell.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          if (canInstall && def) {
            this.hideTooltip();
            if (game.installCybernetic(uid)) {
              this.selectedChromeRef = { source: 'slot', slot: def.slot };
            }
            this.renderCybernetics();
            this.ctrl.refreshUI();
          }
        });
        cell.addEventListener('dragstart', (e) => {
          this.hideTooltip();
          if (!it || !def) return;
          this.dragPayload = { source: 'chrome-inv', uid, cyberId: it.cyberId, trayIdx };
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'chrome-inv', uid }));
          cell.classList.add('dragging');
          this.chromeHighlightSlot = def.slot;
          highlightTargetSocket(def.slot);
        });
        cell.addEventListener('dragend', () => clearChromeDragState());
      }

      cell.addEventListener('dragover', (e) => {
        if (!this.dragPayload) return;
        if (this.dragPayload.source === 'chrome-slot' || this.dragPayload.source === 'chrome-inv') {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          cell.classList.add('drag-over');
        }
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (!payload) return;
        if (payload.source === 'chrome-slot') {
          // Extract installed chrome right into this grid cell!
          if (game.removeCybernetic(payload.slot)) {
            const added = p.inventory[p.inventory.length - 1];
            if (added) {
              const existing = backpackCybs.find((b) => b.chromeTraySlot === trayIdx);
              if (!existing) added.chromeTraySlot = trayIdx;
              this.selectedChromeRef = { source: 'inv', uid: added.uid };
            }
          }
        } else if (payload.source === 'chrome-inv') {
          // Move or swap cell in Chrome Grid
          const dragged = backpackCybs.find((b) => b.uid === payload.uid);
          if (dragged) {
            const occupant = backpackCybs.find((b) => b.chromeTraySlot === trayIdx && b.uid !== dragged.uid);
            const prevIdx = dragged.chromeTraySlot;
            dragged.chromeTraySlot = trayIdx;
            if (occupant) occupant.chromeTraySlot = prevIdx;
            this.selectedChromeRef = { source: 'inv', uid: dragged.uid };
          }
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      });
    });

    // Extract Drop Bar
    const extractDrop = document.getElementById('chrome-extract-drop');
    if (extractDrop) {
      extractDrop.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'chrome-slot') {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          extractDrop.classList.add('drag-over');
        }
      });
      extractDrop.addEventListener('dragleave', () => extractDrop.classList.remove('drag-over'));
      extractDrop.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (payload?.source === 'chrome-slot') {
          if (game.removeCybernetic(payload.slot)) {
            const added = p.inventory[p.inventory.length - 1];
            this.selectedChromeRef = added ? { source: 'inv', uid: added.uid } : null;
          }
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
    }

    // Salvage Drop Bar
    const salvageDrop = document.getElementById('chrome-salvage-drop');
    if (salvageDrop) {
      salvageDrop.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'chrome-inv') {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          salvageDrop.classList.add('drag-over');
        }
      });
      salvageDrop.addEventListener('dragleave', () => salvageDrop.classList.remove('drag-over'));
      salvageDrop.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (payload?.source === 'chrome-inv') {
          game.salvageItem(payload.uid);
          this.selectedChromeRef = null;
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
    }
  }

  // === 4. TINKERING & MOD BENCH ===
  renderTinker() {
    const game = this.ctrl.game;
    const p = game.player;
    const moddable = [
      ...Object.values(p.equipment).filter((i) => i && ['melee', 'ranged', 'armor'].includes(i.kind)),
      ...p.inventory.filter((i) => ['melee', 'ranged', 'armor'].includes(i.kind)),
    ];

    if (!this.selectedTinkerUid || !moddable.some((i) => i.uid === this.selectedTinkerUid)) {
      this.selectedTinkerUid = moddable[0]?.uid || null;
    }
    const selItem = moddable.find((i) => i.uid === this.selectedTinkerUid);
    const extraSlot = game.hasSkill('tinker_craft') ? 1 : 0;

    const itemListHTML = moddable
      .map((it) => {
        const maxS = (it.maxMods || 1) + extraSlot;
        const usedS = it.mods?.length || 0;
        const isSel = it.uid === this.selectedTinkerUid;
        return `
          <div class="item-row" style="cursor:pointer;border-color:${isSel ? 'var(--cyan)' : '#25344d'};background:${isSel ? 'rgba(34,211,238,0.1)' : '#111826'}" data-sel-tinker="${it.uid}">
            <div class="flex-gap" style="flex-wrap:nowrap">
              <div class="sprite-badge-wrap" style="border-color:${it.color || '#2b3d5c'}">${this.spriteImgHTML(it, 30)}</div>
              <div>
                <div class="item-title" style="color:${it.color || '#fff'}">${it.name}</div>
                <div class="item-meta">${this.formatItemStats(it)} • <strong>Sockets ${usedS}/${maxS}</strong></div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const modsHTML = selItem
      ? WEAPON_MODS.filter((m) => (m.target === 'weapon' && (selItem.kind === 'melee' || selItem.kind === 'ranged')) || m.target === selItem.kind)
          .map((m) => {
            const installed = selItem.mods?.includes(m.id);
            const canAfford = p.bits >= m.bitCost && !installed;
            return `
              <div class="item-row">
                <div>
                  <div class="item-title" style="color:var(--green)">${m.name}</div>
                  <div class="item-meta">${m.desc}</div>
                </div>
                <button class="btn amber" data-apply-mod="${m.id}" ${canAfford ? '' : 'disabled'}>${installed ? 'Installed' : `${m.bitCost} Bits`}</button>
              </div>
            `;
          })
          .join('')
      : `<div class="muted">Select a weapon or armor piece to install mods.</div>`;

    this.shell(
      `CYBER-TINKERING & MOD BENCH — ${p.bits} Tinker Bits`,
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">1. Select Weapon or Armor</div>
          ${itemListHTML || '<div class="muted">No moddable gear found.</div>'}
        </div>
        <div class="card">
          <div class="section-label">2. Apply Schematic Mods</div>
          ${modsHTML}
        </div>
      </div>
      `
    );

    this.box.querySelectorAll('[data-sel-tinker]').forEach((el) =>
      el.addEventListener('click', () => {
        this.selectedTinkerUid = el.dataset.selTinker;
        this.renderTinker();
      })
    );
    this.box.querySelectorAll('[data-apply-mod]').forEach((b) =>
      b.addEventListener('click', () => {
        if (selItem) game.modItem(selItem.uid, b.dataset.applyMod);
        this.renderTinker();
        this.ctrl.refreshUI();
      })
    );
  }

  // === 5. SPRAWL OVERWORLD MAP (With Recommended Level Tags!) ===
  renderWorldMap() {
    const game = this.ctrl.game;
    let gridHTML = '';
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let x = 0; x < WORLD_WIDTH; x++) {
        const d = game.worldMap[y][x];
        const biome = BIOMES[d.biomeId];
        const isCurrent = game.currentWx === x && game.currentWy === y;
        gridHTML += `
          <div class="world-cell ${isCurrent ? 'current' : ''}" data-travel="${x},${y}" style="border-top-color:${biome.color}">
            <div class="space-between" style="font-size:11px">
              <span class="mono" style="color:${biome.color};font-weight:800">${biome.recLevel || `T${d.tier}`}</span>
              <span>${d.hasBoss ? (d.cleared ? '✓' : '☠') : d.visited ? '●' : ''}</span>
            </div>
            <div style="font-size:12.5px;font-weight:700;color:#fff;margin:4px 0;line-height:1.25">${d.name}</div>
            <div style="font-size:11px;color:${isCurrent ? 'var(--cyan)' : 'var(--muted)'}">${isCurrent ? 'Current Sector' : biome.safe ? 'Safe Hub' : d.hasBoss ? 'Boss Depth 2' : biome.short}</div>
          </div>
        `;
      }
    }

    const atHub = game.currentWx === 1 && game.currentWy === 1 && game.currentDepth === 1;

    this.shell(
      `SPRAWL OVERWORLD MAP — Your Level: ${game.player.level}`,
      `
      <div class="card" style="padding:10px 14px">
        <div class="space-between">
          <div>
            Click any district to fast-travel via Mag-Transit (requires no hostiles in line of sight). Match your <strong>Level</strong> to the district recommendation, and descend to <strong>Depth 2</strong> in Boss Districts (<span style="color:var(--amber)">☠</span>) for guaranteed Cybernetics & Mythic gear!
          </div>
          ${atHub ? '' : `<button class="btn green" id="btn-fast-hub">⌂ Return to Rust Market Hub</button>`}
        </div>
      </div>
      <div class="world-grid">${gridHTML}</div>
      <div class="flex-gap small">
        <span style="color:#34d399;font-weight:700">■ Safe Hub</span>
        <span style="color:#fb7185;font-weight:700">■ Neon Slums (Lvl 1–2)</span>
        <span style="color:#a3e635;font-weight:700">■ Acid Catacombs (Lvl 2–4)</span>
        <span style="color:#fbbf24;font-weight:700">■ OmniCorp Foundry (Lvl 4–6)</span>
        <span style="color:#22d3ee;font-weight:700">■ THE SPIRE (Lvl 6+)</span>
      </div>
      `
    );

    document.getElementById('btn-fast-hub')?.addEventListener('click', () => {
      if (game.travelWorld(1, 1)) {
        this.ctrl.showToast('Mag-Transit complete: Rust Market Hub.', 'green');
        this.close();
      }
    });

    this.box.querySelectorAll('[data-travel]').forEach((el) =>
      el.addEventListener('click', () => {
        const [wx, wy] = el.dataset.travel.split(',').map(Number);
        if (game.travelWorld(wx, wy)) this.close();
      })
    );
  }

  // === 6. BLACK MARKET SHOP ===
  renderShop() {
    const game = this.ctrl.game;
    const p = game.player;

    const buyHTML = game.shopStock
      .map((it) => {
        const price = game.getBuyPrice(it);
        return `
          <div class="item-row">
            <div class="flex-gap" style="flex-wrap:nowrap;min-width:0">
              <div class="sprite-badge-wrap" style="border-color:${it.color || '#2b3d5c'}">${this.spriteImgHTML(it, 30)}</div>
              <div style="min-width:0">
                <div class="item-title" style="color:${it.color || '#fff'}">${it.name}</div>
                <div class="item-meta">${this.formatItemStats(it)}</div>
              </div>
            </div>
            <button class="btn green" data-buy="${it.uid}" ${p.eddies >= price ? '' : 'disabled'}>Buy ${price}€$</button>
          </div>
        `;
      })
      .join('');

    const sellHTML =
      p.inventory.length === 0
        ? `<div class="muted">No items in backpack to sell.</div>`
        : p.inventory
            .map((it) => {
              const price = game.getSellPrice(it);
              return `
                <div class="item-row">
                  <div class="flex-gap" style="flex-wrap:nowrap;min-width:0">
                    <div class="sprite-badge-wrap" style="border-color:${it.color || '#2b3d5c'}">${this.spriteImgHTML(it, 30)}</div>
                    <div style="min-width:0">
                      <div class="item-title" style="color:${it.color || '#fff'}">${it.name}${it.count > 1 ? ` ×${it.count}` : ''}</div>
                      <div class="item-meta">${this.formatItemStats(it)}</div>
                    </div>
                  </div>
                  <button class="btn amber" data-sell="${it.uid}">Sell +${price}€$</button>
                </div>
              `;
            })
            .join('');

    this.shell(
      `KESTREL BLACK MARKET ARMS — ${p.eddies}€$`,
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">Buy Gear, Meds & License Wedges</div>
          ${buyHTML}
        </div>
        <div class="card">
          <div class="section-label">Sell Loot From Backpack</div>
          ${sellHTML}
        </div>
      </div>
      `
    );

    this.box.querySelectorAll('[data-buy]').forEach((b) =>
      b.addEventListener('click', () => {
        game.buyFromStock(game.shopStock, b.dataset.buy);
        this.renderShop();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-sell]').forEach((b) =>
      b.addEventListener('click', () => {
        game.sellItem(b.dataset.sell);
        this.renderShop();
        this.ctrl.refreshUI();
      })
    );
  }

  // === 7. FIXER CONTRACTS ===
  renderContracts() {
    const game = this.ctrl.game;
    const html = game.contracts
      .map((c) => {
        const status = c.claimed ? 'CLAIMED' : c.completed ? 'READY TO CLAIM' : `${c.progress} / ${c.required}`;
        const col = c.claimed ? 'var(--muted)' : c.completed ? 'var(--green)' : 'var(--amber)';
        return `
          <div class="card" style="border-color:${col}">
            <div class="space-between" style="margin-bottom:6px">
              <strong style="color:#fff;font-size:15px">${c.title}</strong>
              <span class="mono" style="color:${col};font-weight:800">${status}</span>
            </div>
            <div class="soft" style="margin-bottom:10px">${c.desc}</div>
            <div class="space-between">
              <span class="small" style="color:var(--green);font-weight:600">
                Rewards: ${c.rewardEddies}€$ • ${c.rewardXp} XP • ${c.rewardBits} Bits${c.rewardLicense ? ' • +1 License Cap!' : ''}${c.rewardCybernetic ? ' • Random Chrome Implant!' : ''}
              </span>
              ${c.completed && !c.claimed ? `<button class="btn primary" data-claim="${c.id}">Claim Reward</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    this.shell('FIXER NYX // BOUNTY & HEIST CONTRACTS', html);

    this.box.querySelectorAll('[data-claim]').forEach((b) =>
      b.addEventListener('click', () => {
        game.claimContract(b.dataset.claim);
        this.renderContracts();
        this.ctrl.refreshUI();
      })
    );
  }

  // === 8. SKILLS, ATTRIBUTES & FACTIONS ===
  renderSkills() {
    const game = this.ctrl.game;
    const p = game.player;

    const statsHTML = ['STR', 'AGI', 'TOU', 'INT', 'WIL', 'EGO']
      .map(
        (k) => `
      <div class="item-row">
        <div>
          <strong style="color:var(--cyan);font-size:14px">${k}</strong>
          <span class="mono" style="font-size:16px;font-weight:800;margin-left:8px">${game.getPlayerStat(k)}</span>
          <span class="small muted"> (base ${p.stats[k]})</span>
        </div>
        <button class="btn green" data-upstat="${k}" ${p.statPoints > 0 ? '' : 'disabled'}>+1 Point</button>
      </div>
    `
      )
      .join('');

    const factionsHTML = Object.entries(game.factions)
      .map(([fid, rep]) => {
        const f = FACTIONS[fid];
        if (!f) return '';
        const st = getStandingLabel(rep);
        return `
          <div class="item-row">
            <div>
              <strong style="color:${f.color}">${f.name}</strong>
              <div class="small muted">${f.desc}</div>
            </div>
            <span class="mono" style="color:${st.color};font-weight:800;white-space:nowrap">${st.label} (${rep})</span>
          </div>
        `;
      })
      .join('');

    const skillsHTML = SKILLS.map((sk) => {
      const owned = p.skills.includes(sk.id);
      return `
        <div class="card" style="border-color:${owned ? 'var(--green)' : 'var(--border)'}">
          <div class="space-between" style="margin-bottom:4px">
            <strong style="color:${owned ? 'var(--green)' : '#fff'};font-size:14.5px">${sk.name}</strong>
            <span class="small muted">${sk.category}</span>
          </div>
          <div class="small soft" style="margin-bottom:10px">${sk.desc}</div>
          <button class="btn ${owned ? 'green' : 'amber'}" data-upskill="${sk.id}" ${owned || p.skillPoints < sk.cost ? 'disabled' : ''}>${owned ? 'Unlocked' : `Learn (${sk.cost} SP)`}</button>
        </div>
      `;
    }).join('');

    this.shell(
      `SKILLS, ATTRIBUTES & FACTIONS — Stat Pts: ${p.statPoints} • Skill Pts: ${p.skillPoints}`,
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">Core Attributes (Points: ${p.statPoints})</div>
          ${statsHTML}
        </div>
        <div class="card">
          <div class="section-label">Sprawl Faction Standings</div>
          ${factionsHTML}
        </div>
      </div>
      <div>
        <div class="section-label">Tactical Skill Tree (Skill Points: ${p.skillPoints})</div>
        <div class="two-col">${skillsHTML}</div>
      </div>
      `
    );

    this.box.querySelectorAll('[data-upstat]').forEach((b) =>
      b.addEventListener('click', () => {
        game.spendStatPoint(b.dataset.upstat);
        this.renderSkills();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-upskill]').forEach((b) =>
      b.addEventListener('click', () => {
        game.unlockSkill(b.dataset.upskill);
        this.renderSkills();
        this.ctrl.refreshUI();
      })
    );
  }

  // === 9. QOL & DESKTOP SETTINGS ===
  renderSettings() {
    const game = this.ctrl.game;
    const autoPickup = game?.settings?.autoPickup || 'consumables';
    const zoom = this.ctrl.renderer.tileSize;
    const muted = this.ctrl.audio.muted;
    const desktopInfo = this.ctrl.desktopInfo;

    this.shell(
      'SETTINGS & QUALITY OF LIFE',
      `
      <div class="two-col">
        <div class="card" style="display:flex;flex-direction:column;gap:12px">
          <div class="section-label" style="margin:0">Gameplay Quality of Life</div>

          <div>
            <div style="font-weight:700;margin-bottom:5px">Floor Loot Auto-Pickup</div>
            <div class="small muted" style="margin-bottom:8px">Automatically pick up matching drops when walking over them.</div>
            <div class="flex-gap">
              <button class="btn ${autoPickup === 'off' ? 'amber' : ''}" data-set-pickup="off">Manual [G]</button>
              <button class="btn ${autoPickup === 'consumables' ? 'green' : ''}" data-set-pickup="consumables">Consumables & Cells</button>
              <button class="btn ${autoPickup === 'all' ? 'green' : ''}" data-set-pickup="all">All Loot</button>
            </div>
          </div>

          <div style="padding-top:8px;border-top:1px solid var(--border)">
            <div style="font-weight:700;margin-bottom:5px">Map Zoom Level (<span class="mono" style="color:var(--cyan)">${zoom}px</span>)</div>
            <div class="flex-gap">
              <button class="btn ${zoom <= 32 ? 'amber' : ''}" data-set-zoom="30">Compact (30px)</button>
              <button class="btn ${zoom > 32 && zoom <= 42 ? 'green' : ''}" data-set-zoom="38">Standard (38px)</button>
              <button class="btn ${zoom > 42 ? 'amber' : ''}" data-set-zoom="46">Large (46px)</button>
            </div>
          </div>

          <div style="padding-top:8px;border-top:1px solid var(--border)">
            <div style="font-weight:700;margin-bottom:5px">Audio & Display</div>
            <div class="flex-gap">
              <button class="btn ${muted ? '' : 'green'}" id="set-toggle-audio">Synth SFX: ${muted ? 'Muted' : 'Enabled'}</button>
              <button class="btn" id="set-toggle-fs">Toggle Fullscreen [F11]</button>
            </div>
          </div>
        </div>

        <div class="card" style="display:flex;flex-direction:column;gap:12px">
          <div class="section-label" style="margin:0">Desktop App & Storage</div>
          <div class="small soft" style="line-height:1.55">
            <div><strong>Runtime:</strong> <span class="mono" style="color:var(--cyan)">${desktopInfo ? `Standalone Desktop (${desktopInfo.platform})` : 'Standard Runtime'}</span></div>
            ${desktopInfo?.savePath ? `<div style="margin-top:6px"><strong>Save Location:</strong><br/><span class="mono small muted" style="word-break:break-all">${desktopInfo.savePath}</span></div>` : ''}
            <div style="margin-top:8px">Autosave triggers automatically on sector travel, level-up, and chrome installation.</div>
          </div>
          <div class="flex-gap" style="margin-top:auto">
            <button class="btn green" id="set-save-now">Save Now</button>
            ${desktopInfo ? `<button class="btn" id="set-open-saves">Open Save Folder</button>` : ''}
            ${desktopInfo ? `<button class="btn pink" id="set-quit-app">Quit Desktop App</button>` : ''}
          </div>
        </div>
      </div>
      `
    );

    this.box.querySelectorAll('[data-set-pickup]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctrl.setAutoPickup(b.dataset.setPickup);
        this.renderSettings();
      })
    );
    this.box.querySelectorAll('[data-set-zoom]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctrl.setZoom(parseInt(b.dataset.setZoom, 10));
        this.renderSettings();
      })
    );
    document.getElementById('set-toggle-audio')?.addEventListener('click', () => {
      this.ctrl.toggleMute();
      this.renderSettings();
    });
    document.getElementById('set-toggle-fs')?.addEventListener('click', () => {
      this.ctrl.toggleFullscreen();
    });
    document.getElementById('set-save-now')?.addEventListener('click', () => {
      this.ctrl.saveGame(false);
    });
    document.getElementById('set-open-saves')?.addEventListener('click', () => {
      window.chromeSprawlDesktop?.openSaveFolder?.();
    });
    document.getElementById('set-quit-app')?.addEventListener('click', () => {
      this.ctrl.saveGame(true);
      window.chromeSprawlDesktop?.quitApp?.();
    });
  }

  // === 10. CONTROLS & TACTICAL GUIDE ===
  renderHelp() {
    this.shell(
      'TACTICAL GUIDE & CONTROLS',
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">Controls & QOL Shortcuts</div>
          <div style="display:flex;flex-direction:column;gap:7px">
            <div><kbd>WASD</kbd> / <kbd>Arrows</kbd> / <kbd>Numpad</kbd> / <strong>Click Tile</strong> — Move, bump-attack, or open doors.</div>
            <div><kbd>Q</kbd> <kbd>Y</kbd> <kbd>U</kbd> <kbd>Z</kbd> <kbd>X</kbd> — Diagonal movement.</div>
            <div><kbd>F</kbd> / <kbd>Tab</kbd> — Fire Ranged & cycle visible hostiles (<kbd>Enter</kbd> or Click shoots).</div>
            <div><kbd>1</kbd>–<kbd>6</kbd> (Top Row) — Trigger installed Cybernetic abilities.</div>
            <div><kbd>V</kbd> — Quick-Heal (uses MaxDoc Injector or Auto-Doc Nanite Surge).</div>
            <div><kbd>E</kbd> — Interact • <kbd>G</kbd> — Grab floor loot • <kbd>R</kbd> — Rest & Patch out of combat.</div>
            <div><kbd>O</kbd> — Auto-Explore • <kbd>Space</kbd> — Wait 1 turn • <kbd>F11</kbd> — Fullscreen.</div>
            <div><strong>Inventory & Chrome:</strong> Drag-and-drop items/chrome onto slots or body, <strong>Right-Click</strong> for instant equip/use/install, or use <strong>Auto-Sort</strong> & <strong>Salvage Scrap</strong>!</div>
          </div>
        </div>
        <div class="card">
          <div class="section-label">Caves of Qud Combat Rules</div>
          <div style="display:flex;flex-direction:column;gap:8px" class="soft">
            <div><strong>DV (Dodge Value):</strong> Attacks roll d20 + Agility vs target DV to hit.</div>
            <div><strong>PV vs AV (Penetration):</strong> Hits roll 3 exploding dice + PV vs Armor (AV). Beating AV by a lot scores <strong>2x–5x Multi-Penetrations</strong>, multiplying weapon damage!</div>
            <div><strong>Elemental Combos:</strong> Shoot <strong>Fuel Barrels</strong> for fiery explosions, <strong>Cryo Tanks</strong> to freeze foes & cool Heat, or hit enemies standing in <strong>Coolant Water</strong> with Electric/EMP to chain lightning!</div>
            <div><strong>Cybernetics:</strong> Open the Chrome Workstation (<kbd>C</kbd>) at Doc Vex to drag-and-drop chrome onto your live-edited cyber-body. Gain License Capacity via Credit Wedges, Contracts, and every 2 levels!</div>
          </div>
        </div>
      </div>
      `
    );
  }

  // === 10. VICTORY / GAME OVER ===
  renderEndScreen(victory) {
    const game = this.ctrl.game;
    const p = game.player;
    this.shell(
      victory ? 'SINGULARITY BROKEN — VICTORY!' : 'FLATLINED — RUN TERMINATED',
      `
      <div class="card" style="text-align:center;padding:28px">
        <h2 style="color:${victory ? 'var(--amber)' : 'var(--rose)'};font-size:22px;margin-bottom:10px">
          ${victory ? `${p.name} TERMINATED THE APEX ARCHON!` : `${p.name} FLATLINED ON TURN ${game.turn}`}
        </h2>
        <p class="soft" style="margin-bottom:18px;font-size:15px">
          Level ${p.level} ${p.archetypeName} • Hostiles Neutralized: ${p.kills} • Terminals Breached: ${p.terminalsHacked} • Eddies: ${p.eddies}€$
        </p>
        <div class="flex-gap" style="justify-content:center">
          ${victory ? `<button class="btn green" id="end-keep-playing">Keep Exploring Sprawl</button>` : ''}
          <button class="btn primary" id="end-new-run">Start New Run</button>
        </div>
      </div>
      `,
      victory
    );
    document.getElementById('end-keep-playing')?.addEventListener('click', () => this.close());
    document.getElementById('end-new-run')?.addEventListener('click', () => this.open('charcreate'));
  }

  getItemMicroTag(it) {
    if (it.kind === 'melee') return 'MEL';
    if (it.kind === 'ranged') return 'RNG';
    if (it.kind === 'armor') return (it.slot || 'ARM').slice(0, 3).toUpperCase();
    if (it.kind === 'cybernetic') {
      const def = CYBERNETICS[it.cyberId];
      return def ? def.slot.slice(0, 3).toUpperCase() : 'CYB';
    }
    if (it.subtype === 'grenade') return 'GRN';
    if (it.subtype === 'heal') return 'MED';
    if (it.subtype === 'ammo') return 'CEL';
    if (it.subtype === 'license') return 'LIC';
    return 'USE';
  }

  getDiffArrowHTML(item, p) {
    if (item.kind === 'melee') {
      const cur = p.equipment.mainHand;
      if (!cur) return `<span class="cell-diff diff-up">▲</span>`;
      const d = (item.pv || 0) - (cur.pv || 0);
      return d > 0 ? `<span class="cell-diff diff-up">▲</span>` : d < 0 ? `<span class="cell-diff diff-dn">▼</span>` : '';
    }
    if (item.kind === 'ranged') {
      const cur = p.equipment.ranged;
      if (!cur) return `<span class="cell-diff diff-up">▲</span>`;
      const d = (item.pv || 0) - (cur.pv || 0);
      return d > 0 ? `<span class="cell-diff diff-up">▲</span>` : d < 0 ? `<span class="cell-diff diff-dn">▼</span>` : '';
    }
    if (item.kind === 'armor') {
      const cur = p.equipment[item.slot || 'body'];
      if (!cur) return `<span class="cell-diff diff-up">▲</span>`;
      const d = (item.av || 0) - (cur.av || 0);
      return d > 0 ? `<span class="cell-diff diff-up">▲</span>` : d < 0 ? `<span class="cell-diff diff-dn">▼</span>` : '';
    }
    return '';
  }

  formatShortItemStat(it) {
    if (it.kind === 'melee') return `${it.damage} • PV ${it.pv}`;
    if (it.kind === 'ranged') return `${it.damage} • PV ${it.pv} • R${it.range}`;
    if (it.kind === 'armor') return `AV +${it.av || 0} • DV ${it.dv >= 0 ? `+${it.dv || 0}` : it.dv}`;
    return '';
  }

  formatStatDiff(item, p) {
    if (item.kind === 'melee') {
      const cur = p.equipment.mainHand;
      if (!cur) return '';
      const dPv = (item.pv || 0) - (cur.pv || 0);
      if (dPv === 0) return '';
      return `<span class="mono small ${dPv > 0 ? 'diff-up' : 'diff-dn'}">(${dPv > 0 ? '+' : ''}${dPv} PV)</span>`;
    }
    if (item.kind === 'ranged') {
      const cur = p.equipment.ranged;
      if (!cur) return '';
      const dPv = (item.pv || 0) - (cur.pv || 0);
      if (dPv === 0) return '';
      return `<span class="mono small ${dPv > 0 ? 'diff-up' : 'diff-dn'}">(${dPv > 0 ? '+' : ''}${dPv} PV)</span>`;
    }
    if (item.kind === 'armor') {
      const cur = p.equipment[item.slot || 'body'];
      if (!cur) return `<span class="mono small diff-up">(+Empty Slot)</span>`;
      const dAv = (item.av || 0) - (cur.av || 0);
      if (dAv === 0) return '';
      return `<span class="mono small ${dAv > 0 ? 'diff-up' : 'diff-dn'}">(${dAv > 0 ? '+' : ''}${dAv} AV)</span>`;
    }
    return '';
  }

  formatItemStats(it) {
    if (it.kind === 'melee') {
      return `Melee • ${it.damage} • PV ${it.pv} • ${it.damageType}${it.shredAV ? ` • Shred ${it.shredAV} AV` : ''}${it.bleedChance ? ' • Bleed' : ''}`;
    }
    if (it.kind === 'ranged') {
      return `Ranged (${it.fireMode}) • ${it.damage} • PV ${it.pv} • Rng ${it.range} • ${it.damageType}`;
    }
    if (it.kind === 'armor') {
      return `Armor (${it.slot}) • AV +${it.av || 0} • DV ${it.dv >= 0 ? `+${it.dv || 0}` : it.dv}${it.hpBonus ? ` • +${it.hpBonus} HP` : ''}${it.shieldBonus ? ` • +${it.shieldBonus} SHD` : ''}${it.ramBonus ? ` • +${it.ramBonus} RAM` : ''}`;
    }
    if (it.kind === 'cybernetic') {
      const def = CYBERNETICS[it.cyberId];
      return def ? `${def.slot.toUpperCase()} • LIC ${def.licenseCost} • ${def.shortDesc}` : it.desc;
    }
    return it.desc || '';
  }
}
