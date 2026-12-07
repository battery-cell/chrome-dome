// Completely Redesigned, Ultra-Readable Modals with Grid Sprite Inventory & Drag-and-Drop Chrome Workstation

import { CYBERNETICS, CYBERNETIC_SPECS, CYBER_SLOTS, TOTAL_CYBER_SLOTS, normalizeCybernetics, getInstalledCyberIds, parseCyberSlotRef } from '../data/cybernetics.js';
import { WEAPON_MODS, RARITIES, getItemGridDims } from '../data/items.js';
import {
  ARCHETYPES,
  CORE_STATS,
  PERKS,
  TRAIT_POINT_BUDGET,
  MAX_DEFECTS,
  getTraitById,
  getTraitBuildSummary,
  areTraitsConflicting,
} from '../data/classes.js';
import { FACTIONS, getStandingLabel } from '../data/factions.js';
import { BIOMES, WORLD_WIDTH, WORLD_HEIGHT, MISSION_TYPE_META, getBuildingProfile } from '../data/world.js';
import { NPC_DEFINITIONS, getNpcById, getNpcScheduleEntry, getGuardProfile } from '../data/npcs.js';
import { getItemSpriteDataURL } from '../render/itemSprites.js';
import { getPixelSprite } from '../render/pixelart.js';
import { renderChromeBody, computeBodyProfile, BODY_LOGICAL_W, BODY_LOGICAL_H } from '../render/chromeBody.js';
import { renderDocPortrait, PORTRAIT_W, PORTRAIT_H } from '../render/docPortrait.js';

export class ModalManager {
  constructor(controller) {
    this.ctrl = controller;
    this.backdrop = document.getElementById('modal-backdrop');
    this.box = document.getElementById('modal-box');
    this.tooltipEl = document.getElementById('game-tooltip');
    this.current = null;
    this.selectedTinkerUid = null;
    this.selectedInvRef = null; // { source: 'inv', uid } or { source: 'eq', slot }
    this.selectedChromeRef = null; // { source: 'slot', slot } or { source: 'inv', uid } or { source: 'catalog', cyberId }
    this.invFilter = 'all';
    this.cyberTab = 'rig';
    this.chromeViewMode = 'anatomy'; // 'anatomy' | 'xray' | 'thermal'
    this.catalogSlotFilter = 'all';
    this.docMessage = null;
    this.docMood = 'idle';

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
    this.box.classList.remove('modal-ripperdoc');
    this.backdrop.classList.add('hidden');
    this.box.innerHTML = '';
    this.ctrl.refreshUI();
  }

  open(name) {
    this.stopChromeAnim();
    this.hideTooltip();
    this.dragPayload = null;
    this.current = name;
    this.docMessage = null;
    this.docMood = 'idle';
    this.npcSpeechOverride = null;
    if (name === 'ripperdoc') this.cyberTab = 'catalog';
    else if (name === 'cybernetics') this.cyberTab = 'rig';
    this.box.classList.toggle('modal-ripperdoc', name === 'cybernetics' || name === 'ripperdoc');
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
      case 'worldmap': this.renderWorldMap(); break;
      case 'shop': this.renderShop(); break;
      case 'dialogue': this.renderDialogue(); break;
      case 'elevator': this.renderElevator(); break;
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

  formatCyberThermalBadge(def) {
    if (!def) return '';
    if (def.passive?.heatCool) return `-${def.passive.heatCool}H/s`;
    if (def.id === 'sandevistan') return '+20H/s';
    if (def.id === 'mantis_blades') return '+5H/hit';
    if (def.id === 'thruster_legs') return '+8H/dash';
    if (def.id === 'optical_cloak') return '+10H/s';
    if (def.id === 'spider_rig') return '+5H/hit';
    if (def.id === 'smart_optics') return '+4H/shot';
    if (def.id === 'reactive_shield') return '+4H/blk';
    if (def.id === 'biomonitor') return '+6H/s';
    if (def.id === 'plasma_vent') return 'VENT';
    const ab = def.abilities?.[0];
    return ab?.heatCost ? `+${ab.heatCost}H` : '0H';
  }

  buildChromeTooltipHTML(def, hintText = '') {
    const spec = CYBERNETIC_SPECS[def.id] || {};
    const thermBadge = this.formatCyberThermalBadge(def);
    return `
      <div class="tt-head">
        <div class="sprite-badge-wrap sprite-badge-lg" style="border-color:${def.color}">${this.spriteImgHTML(def.id, 40)}</div>
        <div>
          <div class="tt-title" style="color:${def.color}">${def.name}</div>
          <div class="tt-sub">${spec.mfr || 'BLACK-MARKET'} • ${spec.serial || `T${def.tier}`}</div>
          <div class="tt-sub">${def.slot.toUpperCase()} SOCKET • ${thermBadge} • ${spec.grade || def.archetype}</div>
        </div>
      </div>
      ${spec.material ? `<div class="tt-spec-strip"><span>MAT: ${spec.material}</span><span>BUS: ${spec.iface}</span></div>` : ''}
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

  // === 1. CHARACTER CREATION (Qud-Style Point-Buy Traits & Defects + Live Build Preview) ===
  renderCharCreate() {
    const state = this.charDraft || {
      name: 'V-RUNNER',
      archetypeId: 'samurai',
      traitIds: ['chrome_affinity', 'night_optics'],
      mode: 'roleplay',
    };
    if (!Array.isArray(state.traitIds)) state.traitIds = [];
    this.charDraft = state;

    const arch = ARCHETYPES.find((a) => a.id === state.archetypeId) || ARCHETYPES[0];
    const build = getTraitBuildSummary(state.traitIds);
    state.traitIds = build.traitIds;
    const startCyb = CYBERNETICS[arch.startCybernetic];
    const hasSave = this.ctrl.hasSavedGame();

    // Compute live preview totals from archetype + all selected Qud traits/defects
    const previewStats = { STR: arch.stats.STR, AGI: arch.stats.AGI, TOU: arch.stats.TOU, INT: arch.stats.INT };
    const statDeltas = { STR: 0, AGI: 0, TOU: 0, INT: 0 };
    let bonusEddies = 0;
    let bonusAmmo = 0;
    let bonusMaxHeat = 0;
    let bonusAv = 0;
    let bonusQn = 0;
    let bonusFov = 0;
    for (const tr of build.traits) {
      const eff = tr.effect || {};
      if (eff.stats) {
        for (const [k, v] of Object.entries(eff.stats)) {
          if (k in previewStats) {
            previewStats[k] = (previewStats[k] || 14) + v;
            statDeltas[k] = (statDeltas[k] || 0) + v;
          }
        }
      }
      if (eff.eddies) bonusEddies += eff.eddies;
      if (eff.ammo) bonusAmmo += eff.ammo;
      if (eff.maxHeat) bonusMaxHeat += eff.maxHeat;
      if (eff.av) bonusAv += eff.av;
      if (eff.quickness) bonusQn += eff.quickness;
      if (eff.fovBonus) bonusFov += eff.fovBonus;
    }
    const baseCool = 2;
    const previewMaxHeat = Math.max(60, 100 + bonusMaxHeat);
    const previewRes = Math.min(45, Math.max(0, (previewStats.TOU - 10) * 2));
    const agiMod = Math.floor((previewStats.AGI - 14) / 2);

    const archList = ARCHETYPES.map((a) => `
      <div class="card selectable ${state.archetypeId === a.id ? 'selected' : ''}" data-pick-arch="${a.id}" style="padding:8px 10px">
        <div class="space-between" style="gap:6px">
          <strong style="color:${a.color};font-size:13.5px">${a.name}</strong>
          <span class="mono small" style="color:var(--cyan);font-size:11px">${CYBERNETICS[a.startCybernetic]?.name.split(' ')[0] || 'Chrome'}</span>
        </div>
        <div class="small soft" style="margin-top:3px;font-size:11.5px;line-height:1.35">${a.tagline}</div>
      </div>
    `).join('');

    const positiveTraits = PERKS.filter((t) => t.kind !== 'defect');
    const defectTraits = PERKS.filter((t) => t.kind === 'defect');

    const renderTraitCard = (tr) => {
      const selected = state.traitIds.includes(tr.id);
      const isDefect = tr.kind === 'defect';
      const conflictWith = !selected
        ? state.traitIds.find((oid) => areTraitsConflicting(oid, tr.id))
        : null;
      const tooExpensive = !selected && !isDefect && tr.cost > build.remaining;
      const maxDefectsHit = !selected && isDefect && build.defectCount >= MAX_DEFECTS;
      const cantRemoveDefect = selected && isDefect && build.remaining + tr.cost < 0;
      const disabled = !!conflictWith || tooExpensive || maxDefectsHit || cantRemoveDefect;

      const costLabel = isDefect ? `+${Math.abs(tr.cost)} PT` : `-${tr.cost} PT`;
      const conflictName = conflictWith ? getTraitById(conflictWith)?.name : null;
      const stateNote = conflictName
        ? `Conflicts with ${conflictName}`
        : cantRemoveDefect
          ? 'Unselect a trait first to remove this defect'
          : maxDefectsHit
            ? `Max ${MAX_DEFECTS} defects`
            : tooExpensive
              ? 'Not enough points (take a Defect!)'
              : '';

      return `
        <button class="qud-trait-card ${selected ? (isDefect ? 'selected-defect' : 'selected-trait') : ''} ${isDefect ? 'is-defect' : ''}"
          data-toggle-trait="${tr.id}" ${disabled ? 'disabled' : ''} title="${stateNote || tr.desc}">
          <div class="space-between" style="gap:6px;width:100%">
            <span class="qud-trait-name">${tr.name}</span>
            <span class="qud-trait-cost ${isDefect ? 'defect-cost' : 'trait-cost'}">${costLabel}</span>
          </div>
          <div class="qud-trait-desc">${tr.desc}</div>
          ${stateNote ? `<div class="qud-trait-warn">${stateNote}</div>` : ''}
        </button>
      `;
    };

    const activePillsHTML = build.traits.length
      ? build.traits
          .map((t) => `<span class="qud-pill ${t.kind === 'defect' ? 'defect' : 'trait'}">${t.name} (${t.kind === 'defect' ? `+${Math.abs(t.cost)}` : `-${t.cost}`})</span>`)
          .join('')
      : '<span class="small muted">None selected — Baseline Human (2/s cool, 0 flaws)</span>';

    this.shell(
      'CHROME // SPRAWL — NEW RUNNER (QUD GENOTYPE BUILDER)',
      `
      <div class="split-60-40">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div>
            <div class="section-label">1. Calling / Archetype</div>
            <div class="qud-arch-grid">${archList}</div>
          </div>

          <div>
            <div class="space-between" style="margin-bottom:6px;flex-wrap:wrap;gap:6px">
              <div class="section-label" style="margin:0">2. Bio-Traits & Defects (Point-Buy)</div>
              <div class="flex-gap" style="gap:6px">
                <span class="qud-budget-badge ${build.remaining < 0 ? 'over' : build.remaining === 0 ? 'exact' : ''}">
                  POINTS: <strong>${build.remaining}</strong> / ${TRAIT_POINT_BUDGET}
                </span>
                <span class="qud-budget-badge defect-count">
                  DEFECTS: <strong>${build.defectCount}</strong> / ${MAX_DEFECTS}
                </span>
                <button class="btn" id="cc-rand-traits" style="padding:4px 8px;font-size:11.5px">🎲 Random</button>
                <button class="btn" id="cc-clear-traits" style="padding:4px 8px;font-size:11.5px">✕ Clear</button>
              </div>
            </div>

            <div class="small muted" style="margin-bottom:6px">Positive Bio-Augments & Neural Quirks (spend points):</div>
            <div class="qud-trait-grid">${positiveTraits.map(renderTraitCard).join('')}</div>

            <div class="small" style="color:var(--rose);font-weight:700;margin:10px 0 6px">Hardware Defects & Flaws (grant extra points, max ${MAX_DEFECTS}):</div>
            <div class="qud-trait-grid">${defectTraits.map(renderTraitCard).join('')}</div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card" style="border-color:${arch.color}">
            <div class="section-label" style="color:${arch.color}">Build Preview — ${arch.name}</div>
            <div class="flex-gap" style="margin-bottom:8px">
              <div class="sprite-badge-wrap" style="border-color:${startCyb.color}">${this.spriteImgHTML(startCyb.id, 32)}</div>
              <div style="font-size:15px;font-weight:800;color:${startCyb.color}">
                ${startCyb.name}
                <div class="small muted" style="font-weight:600">${startCyb.slot.toUpperCase()} IMPLANT • ${this.formatCyberThermalBadge(startCyb)}</div>
              </div>
            </div>
            <div class="soft" style="margin-bottom:10px;line-height:1.45;font-size:12.5px">
              ${startCyb.mechanics.map((m) => `<div style="margin-bottom:3px">• ${m}</div>`).join('')}
            </div>

            <div class="section-label" style="margin-top:8px">Starting Attributes</div>
            <div class="currency-strip" style="grid-template-columns:repeat(4,1fr);margin-bottom:10px">
              ${CORE_STATS
                .map(({ key: k, role }) => {
                  const v = previewStats[k];
                  const d = statDeltas[k];
                  const dTxt = d > 0 ? `<span style="color:var(--green);font-size:10px">+${d}</span>` : d < 0 ? `<span style="color:var(--rose);font-size:10px">${d}</span>` : '';
                  return `<div class="cur-box" title="${role}"><div class="c-lbl">${k}</div><div class="c-val">${v}${dTxt}</div><div style="font-size:9px;color:var(--muted)">${role.split(' ')[0]}</div></div>`;
                })
                .join('')}
            </div>

            <div class="qud-preview-stats">
              <div><span>BASE COOL</span><strong style="color:var(--sky)">-${baseCool}/s</strong></div>
              <div><span>MAX HEAT</span><strong style="color:var(--amber)">${previewMaxHeat}</strong></div>
              <div><span>RESIST</span><strong style="color:var(--green)">${previewRes}%</strong></div>
              <div><span>EDDIES</span><strong style="color:var(--green)">${Math.max(0, 75 + bonusEddies)}€$</strong></div>
              <div><span>QN</span><strong style="color:var(--purple)">${100 + bonusQn + agiMod * 5}</strong></div>
              <div><span>VISION</span><strong style="color:#e2e8f0">${Math.max(4, 10 + bonusFov)}</strong></div>
            </div>
            ${bonusAv ? `<div class="small soft" style="margin-top:6px">Trait Armor Modifier: <strong style="color:${bonusAv > 0 ? 'var(--green)' : 'var(--rose)'}">${bonusAv > 0 ? '+' : ''}${bonusAv} AV</strong></div>` : ''}

            <div class="section-label" style="margin-top:10px">Active Traits & Defects</div>
            <div class="qud-pill-list">${activePillsHTML}</div>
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
              <button class="btn primary" id="cc-start" style="flex:1" ${build.valid ? '' : 'disabled'}>JACK IN & DEPLOY ▶</button>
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
    this.box.querySelectorAll('[data-toggle-trait]').forEach((el) =>
      el.addEventListener('click', () => {
        const tid = el.dataset.toggleTrait;
        const tr = getTraitById(tid);
        if (!tr) return;
        const idx = state.traitIds.indexOf(tid);
        if (idx !== -1) {
          // Only allow removing a defect if budget stays >= 0
          if (tr.kind === 'defect' && build.remaining + tr.cost < 0) return;
          state.traitIds.splice(idx, 1);
        } else {
          if (state.traitIds.some((oid) => areTraitsConflicting(oid, tid))) return;
          if (tr.kind === 'defect') {
            if (build.defectCount >= MAX_DEFECTS) return;
          } else if (tr.cost > build.remaining) {
            return;
          }
          state.traitIds.push(tid);
        }
        this.renderCharCreate();
      })
    );
    document.getElementById('cc-clear-traits')?.addEventListener('click', () => {
      state.traitIds = [];
      this.renderCharCreate();
    });
    document.getElementById('cc-rand-traits')?.addEventListener('click', () => {
      // Qud-style random genotype generator: 0–1 defects + fill remaining points with random non-conflicting traits!
      const picked = [];
      const shuffledDefects = [...defectTraits].sort(() => Math.random() - 0.5);
      const wantDefects = Math.random() < 0.65 ? 1 : 0;
      let pts = TRAIT_POINT_BUDGET;
      for (let i = 0; i < wantDefects && i < shuffledDefects.length; i++) {
        picked.push(shuffledDefects[i].id);
        pts -= shuffledDefects[i].cost;
      }
      const shuffledPos = [...positiveTraits].sort(() => Math.random() - 0.5);
      for (const tr of shuffledPos) {
        if (tr.cost <= pts && !picked.some((oid) => areTraitsConflicting(oid, tr.id))) {
          picked.push(tr.id);
          pts -= tr.cost;
        }
      }
      state.traitIds = picked;
      this.renderCharCreate();
    });
    this.box.querySelectorAll('[data-pick-mode]').forEach((el) =>
      el.addEventListener('click', () => {
        state.mode = el.dataset.pickMode;
        this.renderCharCreate();
      })
    );
    document.getElementById('cc-start')?.addEventListener('click', () => {
      if (!getTraitBuildSummary(state.traitIds).valid) return;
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
      { id: 'mod', label: 'Mods' },
      { id: 'valuable', label: 'Contraband' },
      { id: 'consumable', label: 'Consumables' },
      { id: 'cybernetic', label: 'Chrome' },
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

    // Build Probably-Stolen-style 10x7 Spatial Multi-Cell Tetris Storage Case!
    const stats = game.getStorageStats(p);
    const { cols, rows } = stats;

    const matchesFilter = (it) => {
      if (this.invFilter === 'all') return true;
      if (this.invFilter === 'weapons') return it.kind === 'melee' || it.kind === 'ranged';
      return it.kind === this.invFilter;
    };

    // Layer 1: Background coordinate grid cells (A1..J7)
    let spatialSlotsHTML = '';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        spatialSlotsHTML += `<div class="spatial-slot" data-gx="${x}" data-gy="${y}" style="grid-column:${x + 1};grid-row:${y + 1}"></div>`;
      }
    }

    // Layer 2: Multi-cell Tetris item tiles spanning exact (gridW x gridH) footprints
    let spatialItemsHTML = '';
    for (const it of p.inventory) {
      const dims = getItemGridDims(it);
      const isSel = this.selectedInvRef?.source === 'inv' && this.selectedInvRef.uid === it.uid;
      const dimmed = !matchesFilter(it);
      const diffArrow = this.getDiffArrowHTML(it, p);
      const spriteSize = Math.min(dims.w, dims.h) >= 2 ? 52 : 34;
      const shortName = it.name.length > (dims.w * 7) ? it.name.slice(0, Math.max(6, dims.w * 7 - 1)) + '…' : it.name;
      const isVal = it.kind === 'valuable';
      spatialItemsHTML += `
        <div class="spatial-item ${isSel ? 'selected' : ''} ${dimmed ? 'dimmed' : ''} ${isVal ? 'is-valuable' : ''}"
             data-inv-uid="${it.uid}"
             draggable="true"
             style="grid-column:${it.gridX + 1} / span ${dims.w};grid-row:${it.gridY + 1} / span ${dims.h};border-color:${it.color || '#3d5275'}">
          <span class="sp-size">${dims.w}×${dims.h}</span>
          ${diffArrow}
          <div class="sp-sprite-wrap ${it.rotated ? 'rotated' : ''}">
            ${this.spriteImgHTML(it, spriteSize, 'sp-sprite')}
          </div>
          ${dims.w >= 2 || dims.h >= 2 ? `<span class="sp-name" style="color:${it.color || '#e8eef5'}">${shortName}</span>` : ''}
          ${
            it.count > 1
              ? `<span class="sp-badge">×${it.count}</span>`
              : isVal
              ? `<span class="sp-badge val">${game.getSellPrice(it)}€$</span>`
              : ''
          }
        </div>
      `;
    }

    // Inspector card for selected item
    let inspectorHTML = `<div class="item-inspector-card"><div class="muted small">Click any item in the storage case to inspect. Drag to pack, press <kbd>R</kbd> to rotate, or right-click for quick equip/use!</div></div>`;
    if (selectedItem) {
      const it = selectedItem;
      const dims = getItemGridDims(it);
      const canRotate = !selectedSlotKey && dims.w !== dims.h;
      const rarInfo = RARITIES[it.rarity] || { label: it.kind === 'cybernetic' ? 'Chrome Implant' : it.kind === 'valuable' ? 'Black-Market Haul' : 'Standard', color: it.color || '#9fb3c8' };
      const diffHTML = selectedSlotKey ? '' : this.formatStatDiff(it, p);
      let actions = '';
      if (selectedSlotKey) {
        actions += `<button class="btn" data-unequip="${selectedSlotKey}">Unequip to Case</button>`;
      } else if (it.kind === 'melee' || it.kind === 'ranged' || it.kind === 'armor') {
        actions += `<button class="btn green" data-equip="${it.uid}">Equip</button>`;
        if (it.kind === 'melee') {
          actions += `<button class="btn" data-equip-slot="${it.uid}:offHand">Off-Hand</button>`;
          if (hasSpider) {
            actions += `<button class="btn amber" data-equip-slot="${it.uid}:extraHandL">Arm 3</button>`;
            actions += `<button class="btn amber" data-equip-slot="${it.uid}:extraHandR">Arm 4</button>`;
          }
        }
        if (canRotate) actions += `<button class="btn" data-rotate="${it.uid}">↻ Rotate [R]</button>`;
        actions += `<button class="btn" data-drop="${it.uid}">Drop</button>`;
      } else if (it.kind === 'mod') {
        const eqTargets = Object.entries(p.equipment)
          .filter(([, eq]) => eq && game.canAttachModItem(it, eq));
        const invTargets = p.inventory.filter((other) => other !== it && game.canAttachModItem(it, other)).slice(0, 3);
        for (const [slotKey, eq] of eqTargets) {
          actions += `<button class="btn green" data-attach-mod="${it.uid}:${slotKey}">⚡ Attach → ${eq.name.slice(0, 18)}</button>`;
        }
        for (const tgt of invTargets) {
          actions += `<button class="btn amber" data-attach-mod="${it.uid}:${tgt.uid}">⚡ Attach → ${tgt.name.slice(0, 18)}</button>`;
        }
        if (eqTargets.length === 0 && invTargets.length === 0) {
          actions += `<span class="small muted">No compatible gear with free mod sockets.</span>`;
        }
        actions += `<button class="btn" data-drop="${it.uid}">Drop</button>`;
      } else if (it.kind === 'consumable') {
        actions +=
          it.subtype === 'grenade'
            ? `<button class="btn amber" data-throw="${it.uid}">Throw</button>`
            : `<button class="btn green" data-use="${it.uid}">Use</button>`;
        if (canRotate) actions += `<button class="btn" data-rotate="${it.uid}">↻ Rotate [R]</button>`;
        actions += `<button class="btn" data-drop="${it.uid}">Drop</button>`;
      } else if (it.kind === 'valuable') {
        if (canRotate) actions += `<button class="btn" data-rotate="${it.uid}">↻ Rotate [R]</button>`;
        actions += `<span class="small" style="color:var(--amber);align-self:center">Fence at any Arms Dealer for +${game.getSellPrice(it)}€$</span>`;
        actions += `<button class="btn" data-drop="${it.uid}">Drop</button>`;
      } else if (it.kind === 'cybernetic') {
        actions += `<button class="btn amber" data-install="${it.uid}">Install Chrome</button>`;
        actions += `<button class="btn" data-open-chrome="1">Chrome Rig [C]</button>`;
        actions += `<button class="btn" data-drop="${it.uid}">Drop</button>`;
      }

      const modMax = it.maxMods || 0;
      const installedModNames = (it.mods || [])
        .map((mid) => WEAPON_MODS.find((m) => m.id === mid)?.name || mid)
        .join(', ');

      inspectorHTML = `
        <div class="item-inspector-card" style="border-color:${it.color || '#2b3e5d'}">
          <div class="item-inspector-head">
            <div class="inspector-sprite-box" style="border-color:${it.color || '#354b6e'}">
              ${this.spriteImgHTML(it, 42)}
            </div>
            <div style="min-width:0;flex:1">
              <div class="item-title" style="color:${it.color || '#fff'}">${it.name}${it.count > 1 ? ` ×${it.count}` : ''} ${diffHTML}</div>
              <div class="small muted">${rarInfo.label} • ${dims.w}×${dims.h} Cells • Sell +${game.getSellPrice(it)}€$${selectedSlotKey ? ` • Equipped (${selectedSlotKey})` : ''}${modMax ? ` • Mod Sockets ${it.mods?.length || 0}/${modMax}` : ''}</div>
              <div class="item-meta">${this.formatItemStats(it)}</div>
              ${installedModNames ? `<div class="small" style="color:var(--green);margin-top:2px">Installed Mods: ${installedModNames}</div>` : ''}
            </div>
          </div>
          <div class="flex-gap">${actions}</div>
        </div>
      `;
    }

    const fillPct = Math.round((stats.usedCells / stats.totalCells) * 100);

    this.shell(
      `TACTICAL STORAGE CASE, LOADOUT & WEAPON MODS — ${p.eddies}€$`,
      `
      <div class="inv-layout inv-layout-spatial">
        <div class="card">
          <div class="space-between" style="margin-bottom:8px">
            <span class="section-label" style="margin:0">Equipped Gear ${hasSpider ? '• 4-Arm Rig' : ''}</span>
            <span class="small muted">Drop Gear or Mods Here</span>
          </div>
          <div class="eq-grid">${eqHTML}</div>
          ${inspectorHTML}
        </div>

        <div class="card storage-case-card">
          <div class="space-between" style="margin-bottom:6px">
            <div>
              <span class="section-label" style="margin:0">HARD-SHELL CASE [${cols}×${rows}]</span>
              <span class="mono small" style="margin-left:8px;color:${fillPct >= 88 ? 'var(--red)' : 'var(--cyan)'}">${stats.usedCells}/${stats.totalCells} CELLS (${fillPct}%)</span>
              <span class="mono small" style="margin-left:8px;color:var(--amber)">STASH ${stats.totalValue}€$</span>
            </div>
            <div class="qol-bar">
              <button class="btn sm" id="btn-sort-inv" title="Tetris Auto-Pack largest items first">⊞ Auto-Pack</button>
            </div>
          </div>

          <div class="spatial-case-frame">
            <div class="spatial-case-grid" id="spatial-case-grid" style="--cols:${cols};--rows:${rows}">
              ${spatialSlotsHTML}
              <div class="spatial-ghost hidden" id="spatial-ghost"></div>
              ${spatialItemsHTML}
            </div>
          </div>

          <div class="inv-drop-actions">
            <div class="drop-action-zone" id="inv-floor-drop">↓ Drop Here to Dump on Floor</div>
            <div class="small muted mono" style="display:flex;align-items:center;padding:0 4px">Press <kbd style="margin:0 4px">R</kbd> to Rotate • Drag Mods onto Equipped Gear to Attach</div>
          </div>
        </div>
      </div>
      `,
      true,
      tabsHTML
    );

    // QOL Sort button
    document.getElementById('btn-sort-inv')?.addEventListener('click', () => {
      game.sortInventoryGrid();
      this.ctrl.showToast('Storage case auto-packed.', 'green');
      this.renderInventory();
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
        const canEquip = game.isEquipmentSlotValidForItem(item, sl);
        const canMod = item.kind === 'mod' && p.equipment[sl] && game.canAttachModItem(item, p.equipment[sl]);
        if (canEquip || canMod) el.classList.add('drag-valid');
        else el.classList.add('drag-invalid');
      });
    };

    const clearInvDragHighlights = () => {
      this.dragPayload = null;
      const ghost = document.getElementById('spatial-ghost');
      if (ghost) ghost.classList.add('hidden');
      this.box.querySelectorAll('.dragging, .drag-valid, .drag-invalid, .drag-over').forEach((el) => {
        el.classList.remove('dragging', 'drag-valid', 'drag-invalid', 'drag-over');
      });
    };

    // Draggable Spatial Case Items
    this.box.querySelectorAll('.spatial-item').forEach((cell) => {
      cell.addEventListener('dragstart', (e) => {
        this.hideTooltip();
        const uid = cell.dataset.invUid;
        const item = p.inventory.find((i) => i.uid === uid);
        if (!item) return;
        this.dragPayload = { source: 'inv', uid, item, rotated: !!item.rotated };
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
        this.dragPayload = { source: 'eq', slot, item, rotated: !!item.rotated };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'eq', slot }));
        el.classList.add('dragging');
        if (item.kind === 'melee') highlightEqSlotsForItem(item);
      });
      el.addEventListener('dragend', () => clearInvDragHighlights());
    });

    // Spatial 10x7 Storage Case Drop Zone with Live Multi-Cell Ghost Preview!
    const caseGrid = document.getElementById('spatial-case-grid');
    const ghostEl = document.getElementById('spatial-ghost');
    const computeDropCoords = (e, item, rotated) => {
      const rect = caseGrid.getBoundingClientRect();
      const cellW = rect.width / cols;
      const cellH = rect.height / rows;
      const dims = getItemGridDims({ ...item, rotated: !!rotated });
      const rawX = Math.floor((e.clientX - rect.left) / cellW - (dims.w - 1) * 0.5);
      const rawY = Math.floor((e.clientY - rect.top) / cellH - (dims.h - 1) * 0.5);
      const gx = Math.max(0, Math.min(cols - dims.w, rawX));
      const gy = Math.max(0, Math.min(rows - dims.h, rawY));
      return { gx, gy, w: dims.w, h: dims.h };
    };

    if (caseGrid) {
      caseGrid.addEventListener('dragover', (e) => {
        if (!this.dragPayload?.item) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const item = this.dragPayload.item;
        const rot = !!this.dragPayload.rotated;
        const { gx, gy, w, h } = computeDropCoords(e, item, rot);
        const chk = game.canPlaceItemAt(p, item, gx, gy, rot, this.dragPayload.source === 'inv' ? item.uid : null);
        const valid = chk.ok || (!chk.outOfBounds && chk.blockers.length === 1 && this.dragPayload.source === 'inv');
        if (ghostEl) {
          ghostEl.classList.remove('hidden', 'valid', 'invalid');
          ghostEl.classList.add(valid ? 'valid' : 'invalid');
          ghostEl.style.gridColumn = `${gx + 1} / span ${w}`;
          ghostEl.style.gridRow = `${gy + 1} / span ${h}`;
        }
      });
      caseGrid.addEventListener('dragleave', (e) => {
        if (!caseGrid.contains(e.relatedTarget) && ghostEl) {
          ghostEl.classList.add('hidden');
        }
      });
      caseGrid.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        if (!payload?.item) {
          clearInvDragHighlights();
          return;
        }
        const { gx, gy } = computeDropCoords(e, payload.item, payload.rotated);
        clearInvDragHighlights();
        if (payload.source === 'inv') {
          game.moveInventoryItemToXY(payload.uid, gx, gy, payload.rotated);
          this.selectedInvRef = { source: 'inv', uid: payload.uid };
        } else if (payload.source === 'eq') {
          const movedUid = payload.item?.uid;
          game.unequipSlot(payload.slot, gy * cols + gx);
          if (movedUid) {
            game.moveInventoryItemToXY(movedUid, gx, gy, payload.rotated);
            this.selectedInvRef = { source: 'inv', uid: movedUid };
          }
        }
        this.renderInventory();
        this.ctrl.refreshUI();
      });
    }

    // Drop onto Equipped Slots (Equip, Swap, OR Attach Weapon/Armor Mod!)
    this.box.querySelectorAll('[data-eq-slot]').forEach((el) => {
      const targetEqSlot = el.dataset.eqSlot;
      el.addEventListener('dragover', (e) => {
        if (!this.dragPayload?.item) return;
        const canEquip = game.isEquipmentSlotValidForItem(this.dragPayload.item, targetEqSlot);
        const canMod =
          this.dragPayload.source === 'inv' &&
          this.dragPayload.item.kind === 'mod' &&
          p.equipment[targetEqSlot] &&
          game.canAttachModItem(this.dragPayload.item, p.equipment[targetEqSlot]);
        if (canEquip || canMod) {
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
        if (payload.source === 'inv' && payload.item?.kind === 'mod') {
          if (game.attachModItem(payload.uid, targetEqSlot)) {
            this.ctrl.showToast(`Attached ${payload.item.modName || payload.item.name}!`, 'green');
            this.selectedInvRef = { source: 'eq', slot: targetEqSlot };
          }
        } else if (payload.source === 'inv') {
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

    // Drop onto Floor Zone
    const floorDropZone = document.getElementById('inv-floor-drop');
    if (floorDropZone) {
      floorDropZone.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'inv') {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          floorDropZone.classList.add('drag-over');
        }
      });
      floorDropZone.addEventListener('dragleave', () => floorDropZone.classList.remove('drag-over'));
      floorDropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearInvDragHighlights();
        if (payload?.source === 'inv') {
          game.dropInventoryItem(payload.uid);
          this.selectedInvRef = null;
          this.renderInventory();
          this.ctrl.refreshUI();
        }
      });
    }

    // Inspector Action Buttons
    this.box.querySelectorAll('[data-rotate]').forEach((b) =>
      b.addEventListener('click', () => {
        game.rotateInventoryItem(b.dataset.rotate);
        this.renderInventory();
      })
    );
    this.box.querySelectorAll('[data-drop]').forEach((b) =>
      b.addEventListener('click', () => {
        game.dropInventoryItem(b.dataset.drop);
        this.selectedInvRef = null;
        this.renderInventory();
        this.ctrl.refreshUI();
      })
    );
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
    this.box.querySelectorAll('[data-attach-mod]').forEach((b) =>
      b.addEventListener('click', () => {
        const [modUid, targetRef] = b.dataset.attachMod.split(':');
        if (game.attachModItem(modUid, targetRef)) {
          this.ctrl.showToast('Weapon/Armor Mod attached!', 'green');
          this.selectedInvRef = p.equipment[targetRef]
            ? { source: 'eq', slot: targetRef }
            : { source: 'inv', uid: targetRef };
        }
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

  // Compute projected stat deltas if candidateDef were installed into an open (or first) slot
  computeChromeStatDeltas(game, candidateDef) {
    if (!candidateDef) return [];
    const p = game.player;
    const regionSlots = normalizeCybernetics(p.cybernetics)[candidateDef.slot] || [];
    const hasOpen = regionSlots.some((cid) => !cid);
    const currentId = hasOpen ? null : regionSlots[0];
    if (!candidateDef.stackable && currentId === candidateDef.id) return [];
    const curDef = currentId ? CYBERNETICS[currentId] : null;

    const deltas = [];
    const addDelta = (label, newVal, oldVal, colorPos = 'var(--green)', colorNeg = 'var(--rose)') => {
      const diff = (newVal || 0) - (oldVal || 0);
      if (diff !== 0) {
        deltas.push({
          label,
          diff,
          text: `${diff > 0 ? '+' : ''}${diff} ${label}`,
          color: diff > 0 ? colorPos : colorNeg,
        });
      }
    };

    const np = candidateDef.passive || {};
    const op = curDef?.passive || {};
    addDelta('AV', np.av, op.av);
    addDelta('PV', (np.pvBonus || 0) + (np.rangedPV || 0), (op.pvBonus || 0) + (op.rangedPV || 0));
    addDelta('QN', np.quickness, op.quickness);
    addDelta('SHD', np.maxShield, op.maxShield);
    addDelta('RAM', np.maxRam, op.maxRam);
    addDelta('HEAT CAP', np.maxHeat, op.maxHeat);
    addDelta('COOL/s', np.heatCool, op.heatCool, 'var(--sky)', 'var(--rose)');
    addDelta('MS', np.moveSpeed, op.moveSpeed);
    addDelta('FOV', np.fovBonus, op.fovBonus);
    for (const sk of ['STR', 'AGI', 'TOU', 'INT']) {
      addDelta(sk, np.stats?.[sk], op.stats?.[sk]);
    }
    return deltas;
  }

  // === 3. HIGH-DETAIL RIPPERDOC SURGICAL CONSOLE & HARDWARE APPRAISAL WORKSTATION ===
  renderCybernetics() {
    const game = this.ctrl.game;
    const p = game.player;
    game.ensureInventoryGridSlots(p);
    const ripperDef = game.getActiveRipperdocDef();
    const { hour } = game.getCityTime();
    const ripperSched = ripperDef ? getNpcScheduleEntry(ripperDef, hour) : { open: true, activity: 'Clinic Open' };
    const ripperNpcHere = game.currentSector.npcs?.find((n) => n.npcId === ripperDef?.id || (n.localVendor && n.role === 'ripperdoc'));
    const ripperInSector = !!ripperNpcHere;
    const ripperOpenHere = !!ripperNpcHere && (ripperNpcHere.localVendor || !!ripperSched.open);
    const vendorStock = ripperDef ? game.getVendorStock(ripperDef.id) : game.ripperStock;

    const canInstall = game.canInstallCyberneticsHere();
    const portraitMode = ripperOpenHere || game.currentSector.safe ? 'clinic' : game.hasCyber('autodoc_rig') ? 'autodoc' : 'offline';
    p.cybernetics = normalizeCybernetics(p.cybernetics);
    const coolRate = game.getPlayerHeatCoolRate ? game.getPlayerHeatCoolRate() : 2;
    const backpackCybs = p.inventory.filter((i) => i.kind === 'cybernetic');
    const installedCount = getInstalledCyberIds(p.cybernetics).length;

    const getCyberAtSlotKey = (slotKey) => {
      const parsed = parseCyberSlotRef(slotKey);
      if (!parsed || parsed.index === null) return null;
      return p.cybernetics[parsed.region]?.[parsed.index] || null;
    };

    const tabsHTML = `
      <button class="tab-btn ${this.cyberTab === 'rig' ? 'active' : ''}" data-cyb-tab="rig">⛨ SURGICAL BAY & CRYO-TRAY (${installedCount}/${TOTAL_CYBER_SLOTS} WIRED • ${backpackCybs.length} STORED)</button>
      <button class="tab-btn ${this.cyberTab === 'catalog' ? 'active' : ''}" data-cyb-tab="catalog">◈ ${(ripperDef?.name || 'DOC VEX').toUpperCase()} STOCK (${vendorStock.length} SPECIALTY IMPLANTS)</button>
    `;

    // Resolve selected cybernetic early so Doc Vex & live telemetry can react to it
    const sortedCybs = [...backpackCybs].sort((a, b) => (a.gridSlot ?? 0) - (b.gridSlot ?? 0));
    let selDef = null;
    let selItem = null;
    let selInstalledSlot = null;
    let selCatalogItem = null;

    if (this.selectedChromeRef?.source === 'slot') {
      const cid = getCyberAtSlotKey(this.selectedChromeRef.slot);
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
    } else if (this.selectedChromeRef?.source === 'catalog') {
      const cid = this.selectedChromeRef.cyberId;
      if (cid && CYBERNETICS[cid]) {
        selDef = CYBERNETICS[cid];
        selCatalogItem = vendorStock.find((it) => it.cyberId === cid) || null;
      }
    }
    if (!selDef) {
      if (sortedCybs[0]) {
        selItem = sortedCybs[0];
        selDef = CYBERNETICS[selItem.cyberId];
        this.selectedChromeRef = { source: 'inv', uid: selItem.uid };
      } else {
        for (const s of CYBER_SLOTS) {
          const idx = (p.cybernetics[s.id] || []).findIndex(Boolean);
          if (idx !== -1) {
            const sk = `${s.id}:${idx}`;
            selDef = CYBERNETICS[p.cybernetics[s.id][idx]];
            selInstalledSlot = sk;
            this.selectedChromeRef = { source: 'slot', slot: sk };
            break;
          }
        }
      }
    }

    // If inspecting a catalog preview item on the Rig tab, lock live preview onto the body!
    if (this.cyberTab === 'rig' && this.selectedChromeRef?.source === 'catalog' && selDef) {
      this.chromePreviewCyberId = selDef.id;
      this.chromePreviewSlot = selDef.slot;
      this.chromeHighlightSlot = selDef.slot;
    }

    // Ripperdoc contextual dialogue line
    const selSpec = selDef ? CYBERNETIC_SPECS[selDef.id] : null;
    let docSpeaker = `${(ripperDef?.name || 'DOC VEX').toUpperCase()} // ${(ripperDef?.specialty || 'RIPPERDOC CLINIC').toUpperCase()}`;
    let docLine = this.docMessage;
    if (!docLine) {
      if (portraitMode === 'offline') {
        docSpeaker = 'LINK OFFLINE // NO RIPPERDOC NEARBY';
        docLine = 'Visit an open Ripperdoc clinic (Doc Vex, Dr. Kora Lin, Butcher-9, or The Architect) or wire the Portable Auto-Doc to swap chrome in the field.';
      } else if (portraitMode === 'autodoc') {
        docSpeaker = 'AUTO-DOC MK.II // AUTONOMOUS FIELD SURGERY';
        docLine = selSpec?.docNote || 'Sterile field engaged. Drag any implant from your cryo-tray directly onto the chassis to perform live neural wiring.';
      } else if (!ripperOpenHere && ripperInSector) {
        docLine = ripperDef.greetings.closed;
      } else if (selSpec?.docNote) {
        docLine = selSpec.docNote;
      } else {
        docLine = ripperDef?.greetings?.open || '"Drag chrome onto the scan rig—I\'ll wire it clean."';
      }
    }

    // Thermal Cooling & Multi-Socket Industrial LED Meter (replaces old License Cap!)
    let slotPipsHTML = '';
    for (let i = 0; i < TOTAL_CYBER_SLOTS; i++) {
      const stateClass = i < installedCount ? 'used' : 'open';
      slotPipsHTML += `<span class="lic-pip ${stateClass}"></span>`;
    }

    const statusBadgeClass = portraitMode === 'clinic' ? 'online' : portraitMode === 'autodoc' ? 'autodoc' : 'offline';
    const statusBadgeText =
      portraitMode === 'clinic'
        ? '● SURGICAL LINK ONLINE'
        : portraitMode === 'autodoc'
        ? '● FIELD AUTO-DOC ACTIVE'
        : '▲ FIELD LOCK (RUST MARKET)';

    // Top Industrial Ripperdoc Console Header (Doc Vex Portrait + Speech + Biometrics + Thermal Cooling Bus)
    let bodyHTML = `
      <div class="ripper-console-bar">
        <div class="doc-monitor-frame ${statusBadgeClass}">
          <canvas id="doc-portrait-canvas" width="${PORTRAIT_W * 2}" height="${PORTRAIT_H * 2}"></canvas>
          <div class="doc-monitor-tag">${portraitMode === 'clinic' ? 'CAM-01 // VEX' : portraitMode === 'autodoc' ? 'AUTODOC-MK2' : 'NO CARRIER'}</div>
        </div>

        <div class="doc-speech-panel">
          <div class="doc-speech-head">
            <span class="doc-speaker">${docSpeaker}</span>
            <span class="ripper-status-pill ${statusBadgeClass}">${statusBadgeText}</span>
          </div>
          <div class="doc-dialogue" id="doc-dialogue-line">${docLine}</div>
          <div class="ripper-bio-strip">
            <span class="bio-chip"><span>AV</span><strong>${game.getPlayerAV()}</strong></span>
            <span class="bio-chip"><span>RES</span><strong style="color:var(--green)">${game.getPlayerResistance()}%</strong></span>
            <span class="bio-chip"><span>QN</span><strong style="color:var(--cyan)">${game.getPlayerQuickness()}</strong></span>
            <span class="bio-chip"><span>SHD</span><strong style="color:var(--sky)">${p.maxShield}</strong></span>
            <span class="bio-chip"><span>RAM</span><strong style="color:var(--green)">${p.maxRam}</strong></span>
            <span class="bio-chip"><span>COOL</span><strong style="color:var(--sky)">-${coolRate}/s</strong></span>
            <span class="bio-chip"><span>HEAT</span><strong style="color:var(--amber)">${p.maxHeat}</strong></span>
          </div>
        </div>

        <div class="ripper-power-bay">
          <div class="power-bay-row">
            <span class="power-bay-lbl">MULTI-BAY SOCKETS</span>
            <span class="mono" style="font-size:15px;font-weight:800;color:var(--cyan)">${installedCount} / ${TOTAL_CYBER_SLOTS}</span>
          </div>
          <div class="license-meter">${slotPipsHTML}</div>
          <div class="power-bay-currencies">
            <div class="pb-cur"><span>COOLING</span><strong style="color:var(--sky)">-${coolRate}/s</strong></div>
            <div class="pb-cur"><span>EDDIES</span><strong style="color:var(--green)">${p.eddies}€$</strong></div>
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

      const modTags = [];
      if (bodyProfile.hasSpiderRig) modTags.push({ t: '4 ARMS (SPIDER-RIG)', c: '#fb923c' });
      if (bodyProfile.muscleTier >= 2) modTags.push({ t: 'FRAME: HEAVY BULK', c: '#fbbf24' });
      else if (bodyProfile.muscleTier === 1) modTags.push({ t: 'FRAME: AUGMENTED', c: '#fbbf24' });
      if (bodyProfile.hasMantisBlades) modTags.push({ t: 'MANTIS BLADES', c: '#f472b6' });
      if (bodyProfile.hasPlasmaVent) modTags.push({ t: 'PLASMA VENT', c: '#fb923c' });
      if (bodyProfile.hasGrappleWinch) modTags.push({ t: 'MAG-WINCH', c: '#fbbf24' });
      if (bodyProfile.hasSandevistan) modTags.push({ t: 'SANDEVISTAN', c: '#22d3ee' });
      if (bodyProfile.hasDroneBay) modTags.push({ t: 'DRONE BAY', c: '#22d3ee' });
      if (bodyProfile.hasReactiveShield) modTags.push({ t: 'ARC SHIELD', c: '#38bdf8' });
      if (bodyProfile.hasBiomonitor) modTags.push({ t: 'BIO-HEART', c: '#fb7185' });
      if (bodyProfile.hasOpticalCloak) modTags.push({ t: 'PHASE CLOAK', c: '#c084fc' });
      if (bodyProfile.hasSmartOptics) modTags.push({ t: 'SMART OPTICS', c: '#fb7185' });
      if (bodyProfile.hasCyberdeck) modTags.push({ t: 'CYBERDECK', c: '#34d399' });
      if (bodyProfile.hasAutodoc) modTags.push({ t: 'AUTO-DOC', c: '#34d399' });
      if (bodyProfile.hasChronoTether) modTags.push({ t: 'CHRONO-LOOP', c: '#c084fc' });
      if (bodyProfile.hasThrusterLegs) modTags.push({ t: 'THRUST ANKLES', c: '#fb923c' });
      if (bodyProfile.hasInternalCoolant) modTags.push({ t: 'CRYO COOLANT', c: '#38bdf8' });
      if (modTags.length === 0) modTags.push({ t: 'BASELINE HUMAN FRAME', c: '#94a3b8' });

      const slotCodes = {
        soul: 'SOUL',
        head: 'HEAD',
        spine: 'SPINE',
        dermal: 'DERMAL',
        skeletal: 'SKELETAL',
        hands: 'HANDS',
        legs: 'LEGS',
      };

      const renderSocketPod = (regionId) => {
        const regionSlots = p.cybernetics[regionId] || [null, null];
        const filled = regionSlots.filter(Boolean).length;
        const podsHTML = regionSlots
          .map((cid, idx) => {
            const slotKey = `${regionId}:${idx}`;
            const def = cid ? CYBERNETICS[cid] : null;
            const isSel = this.selectedChromeRef?.source === 'slot' && this.selectedChromeRef.slot === slotKey;
            const badgeTxt = def ? this.formatCyberThermalBadge(def) : 'OPEN';
            return `
              <div class="chrome-socket-pod compact ${def ? 'installed' : 'empty'} ${isSel ? 'selected' : ''}"
                   data-chrome-slot="${slotKey}"
                   data-chrome-region="${regionId}"
                   ${def && canInstall ? 'draggable="true"' : ''}
                   style="${def ? `--pod-accent:${def.color};border-color:${def.color}` : ''}">
                <div class="chrome-socket-body">
                  <div class="chrome-socket-icon ${def ? 'has-chrome' : ''}" style="${def ? `border-color:${def.color}` : ''}">
                    ${def ? this.spriteImgHTML(def.id, 30) : `<span class="muted small" style="opacity:0.35;font-size:15px">+</span>`}
                  </div>
                  <div class="chrome-socket-info">
                    <div class="chrome-socket-name">
                      ${def ? `<span style="color:${def.color}">${def.name.split(' (')[0]}</span>` : `<span class="muted small">Bay #${idx + 1}</span>`}
                    </div>
                    <div class="chrome-socket-sub mono" style="color:${def?.passive?.heatCool ? 'var(--sky)' : def ? 'var(--amber)' : 'var(--muted)'}">
                      ${badgeTxt}
                    </div>
                  </div>
                </div>
              </div>
            `;
          })
          .join('');

        return `
          <div class="chrome-region-group">
            <div class="chrome-region-head">
              <span class="socket-code">${slotCodes[regionId]}</span>
              <span class="mono" style="font-size:9.5px;color:${filled > 0 ? 'var(--cyan)' : 'var(--muted)'}">${filled}/${regionSlots.length}</span>
            </div>
            <div class="chrome-region-slots">${podsHTML}</div>
          </div>
        `;
      };

      // Cryo-Tray Chrome Grid (5 columns, minimum 15 padded anti-static cells)
      const chromeCellsCount = Math.max(15, Math.ceil((sortedCybs.length + 5) / 5) * 5);
      const chromeCellMap = new Map();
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
          trayHTML += `<div class="inv-cell cryo-cell" data-chrome-cell="${i}"></div>`;
          continue;
        }
        const def = CYBERNETICS[it.cyberId];
        const isSel = this.selectedChromeRef?.source === 'inv' && this.selectedChromeRef.uid === it.uid;
        trayHTML += `
          <div class="inv-cell cryo-cell occupied ${isSel ? 'selected' : ''}"
               data-chrome-cell="${i}"
               data-chrome-uid="${it.uid}"
               draggable="true"
               style="border-color:${def?.color || '#38bdf8'}">
            <span class="cell-tag" style="color:${def?.color || '#fff'}">${(def?.slot || '').slice(0, 4).toUpperCase()}</span>
            <span class="cell-count" style="color:${def?.passive?.heatCool ? 'var(--sky)' : 'var(--amber)'}">${this.formatCyberThermalBadge(def)}</span>
            ${this.spriteImgHTML(it, 48, 'cell-sprite')}
          </div>
        `;
      }

      // Detailed "Probably Stolen"-Inspired Hardware Appraisal & Spec Sheet
      let chromeInspectorHTML = `
        <div class="appraisal-sheet">
          <div class="muted small">Select any installed socket or cryo-tray implant to run a full hardware appraisal, or drag directly onto the operating bay.</div>
        </div>
      `;
      if (selDef) {
        const spec = CYBERNETIC_SPECS[selDef.id] || {
          mfr: 'UNREGISTERED',
          serial: `CYB-0${selDef.tier}`,
          material: 'Composite Alloy',
          iface: 'Neural Bus',
          grade: 'BLACK-MARKET',
        };
        const deltas = selInstalledSlot ? [] : this.computeChromeStatDeltas(game, selDef);
        const primaryAb = selDef.abilities?.[0];
        const heatTxt = primaryAb?.heatCost ? `${primaryAb.heatCost} Heat` : '0 Heat';
        const ramTxt = primaryAb?.ramCost ? `${primaryAb.ramCost} RAM` : '0 RAM';
        const cdTxt = primaryAb?.cooldown ? `${primaryAb.cooldown}t CD` : 'Passive';

        let actionBtns = '';
        if (selInstalledSlot) {
          actionBtns = `<button class="btn pink" data-remove-cyb="${selInstalledSlot}" ${canInstall ? '' : 'disabled'}>↓ Extract to Cryo-Tray</button>`;
        } else if (selItem) {
          const regionSlots = p.cybernetics[selDef.slot] || [];
          const hasOpenSlot = regionSlots.some((c) => !c);
          actionBtns = `
            <button class="btn green" data-install-cyb="${selItem.uid}" ${canInstall ? '' : 'disabled'}>⚡ ${hasOpenSlot ? 'Wire Into Open' : 'Swap Into'} ${selDef.slot.toUpperCase()} Bay</button>
          `;
        } else if (selCatalogItem) {
          const price = game.getBuyPrice(selCatalogItem);
          const alreadyOwned = !selDef.stackable && (game.hasCyber(selDef.id) || backpackCybs.some((b) => b.cyberId === selDef.id));
          const canBuy = ripperOpenHere && p.eddies >= price && !alreadyOwned;
          actionBtns = `
            <button class="btn amber" data-buy-cyb="${selCatalogItem.uid}" ${canBuy ? '' : 'disabled'}>
              ${alreadyOwned ? 'ALREADY OWNED' : ripperOpenHere ? `Buy & Wire (${price}€$)` : !ripperInSector ? `Visit ${ripperDef?.name || 'Clinic'} (${price}€$)` : `Closed (${ripperDef?.openHoursText})`}
            </button>
            <button class="btn" id="btn-clear-preview">Clear Preview</button>
          `;
        }

        chromeInspectorHTML = `
          <div class="appraisal-sheet" style="border-color:${selDef.color}">
            <div class="appraisal-top-strip">
              <span class="mono" style="color:${selDef.color}">${spec.mfr}</span>
              <span class="mono muted">${spec.serial}</span>
              <span class="grade-badge" style="color:${selDef.color};border-color:${selDef.color}">${spec.grade}</span>
            </div>

            <div class="appraisal-head">
              <div class="appraisal-viewport" style="border-color:${selDef.color}">
                ${this.spriteImgHTML(selDef.id, 60)}
              </div>
              <div style="min-width:0;flex:1">
                <div class="appraisal-name" style="color:${selDef.color}">${selDef.name}</div>
                <div class="small muted">${selDef.archetype} • ${selDef.slot.toUpperCase()} BAY • ${this.formatCyberThermalBadge(selDef)}</div>
                <div class="appraisal-spec-grid">
                  <div><span class="spec-k">MAT</span><span class="spec-v">${spec.material}</span></div>
                  <div><span class="spec-k">BUS</span><span class="spec-v">${spec.iface}</span></div>
                  <div><span class="spec-k">DRAW</span><span class="spec-v">${heatTxt} • ${ramTxt} • ${cdTxt}</span></div>
                  <div><span class="spec-k">VAL</span><span class="spec-v">${selDef.value}€$</span></div>
                </div>
              </div>
            </div>

            ${
              deltas.length > 0
                ? `<div class="appraisal-deltas">
                    <span class="spec-k" style="margin-right:4px">PROJECTED:</span>
                    ${deltas.map((d) => `<span class="delta-pill" style="color:${d.color};border-color:${d.color}">${d.text}</span>`).join('')}
                  </div>`
                : ''
            }

            <div class="appraisal-mechs">
              ${selDef.mechanics.map((m) => `<div>▸ ${m}</div>`).join('')}
            </div>

            <div class="flex-gap">${actionBtns}</div>
          </div>
        `;
      }

      const previewBannerHTML =
        this.selectedChromeRef?.source === 'catalog' && selDef
          ? `<div class="preview-mode-banner">HOLO-PREVIEWING: <strong style="color:${selDef.color}">${selDef.name}</strong> (Unowned Catalog Hardware)</div>`
          : '';

      bodyHTML += `
        <div class="chrome-workstation">
          <div class="chrome-rig-stage">
            <div class="rig-stage-toolbar">
              <div class="rig-bay-id">
                <span class="bay-dot"></span>
                <span>BAY-01 // SURGICAL CHASSIS</span>
              </div>
              <div class="view-mode-group">
                <button class="view-mode-btn ${this.chromeViewMode === 'anatomy' ? 'active' : ''}" data-view-mode="anatomy">ANATOMY</button>
                <button class="view-mode-btn ${this.chromeViewMode === 'xray' ? 'active' : ''}" data-view-mode="xray">X-RAY</button>
                <button class="view-mode-btn ${this.chromeViewMode === 'thermal' ? 'active' : ''}" data-view-mode="thermal">THERMAL</button>
              </div>
            </div>

            ${previewBannerHTML}

            <div class="chrome-rig-columns">
              <div class="chrome-socket-col">
                ${renderSocketPod('soul')}
                ${renderSocketPod('dermal')}
                ${renderSocketPod('hands')}
                ${renderSocketPod('legs')}
              </div>

              <div class="chrome-body-panel">
                <div class="chrome-body-frame mode-${this.chromeViewMode}" id="chrome-body-dropzone" title="Drag any cybernetic directly onto your body to install into its matching socket!">
                  <canvas id="chrome-body-canvas" width="${BODY_LOGICAL_W * 2}" height="${BODY_LOGICAL_H * 2}"></canvas>
                </div>
                <div class="body-mod-tags">
                  ${modTags.map((t) => `<span class="body-mod-tag" style="color:${t.c}">${t.t}</span>`).join('')}
                </div>
              </div>

              <div class="chrome-socket-col">
                ${renderSocketPod('head')}
                ${renderSocketPod('spine')}
                ${renderSocketPod('skeletal')}
              </div>
            </div>
          </div>

          <div class="chrome-right-col">
            <div class="card chrome-tray-card">
              <div class="space-between" style="margin-bottom:8px">
                <span class="section-label" style="margin:0">CRYO-TRAY HARDWARE STORAGE (${backpackCybs.length})</span>
                <button class="btn amber sm" data-cyb-tab="catalog">+ Clinic Catalog</button>
              </div>
              <div class="chrome-tray-grid">${trayHTML}</div>
              <div class="inv-drop-actions">
                <div class="drop-action-zone" id="chrome-extract-drop">↓ Drop Wired Socket to Extract</div>
              </div>
            </div>
            ${chromeInspectorHTML}
          </div>
        </div>
      `;
    } else {
      // === TAB 2: ACTIVE RIPPERDOC SPECIALIZED CHROME MANIFEST ===
      const slotFilters = [
        { id: 'all', label: `ALL (${vendorStock.length})` },
        { id: 'soul', label: 'SOUL' },
        { id: 'head', label: 'HEAD' },
        { id: 'spine', label: 'SPINE' },
        { id: 'dermal', label: 'DERMAL' },
        { id: 'skeletal', label: 'SKELETAL' },
        { id: 'hands', label: 'HANDS' },
        { id: 'legs', label: 'LEGS' },
      ];
      const filteredStock = vendorStock.filter((it) => {
        if (this.catalogSlotFilter === 'all') return true;
        return CYBERNETICS[it.cyberId]?.slot === this.catalogSlotFilter;
      });

      const otherRippersHTML = NPC_DEFINITIONS.filter((n) => n.role === 'ripperdoc')
        .map((n) => {
          const sc = getNpcScheduleEntry(n, hour);
          const isHere = n.id === ripperDef?.id;
          return `
            <div class="vendor-dir-chip ${isHere ? 'current' : ''}">
              <div>
                <strong style="color:${n.color}">${n.name}</strong>
                <span class="muted small"> • ${n.districtName}</span>
                <div class="small soft">${n.specialty}</div>
              </div>
              <div style="text-align:right">
                <div class="mono small" style="color:${sc.open ? 'var(--green)' : 'var(--muted)'}">${sc.open ? '● OPEN' : '○ CLOSED'}</div>
                <div class="mono" style="font-size:10px;color:var(--muted)">${n.openHoursText}</div>
              </div>
            </div>
          `;
        })
        .join('');

      const filterBarHTML = `
        <div class="catalog-filter-bar">
          <div class="flex-gap">
            ${slotFilters
              .map(
                (sf) =>
                  `<button class="view-mode-btn ${this.catalogSlotFilter === sf.id ? 'active' : ''}" data-cat-filter="${sf.id}">${sf.label}</button>`
              )
              .join('')}
          </div>
          <span class="small muted mono">${(ripperDef?.name || 'DOC VEX').toUpperCase()} • ${ripperDef?.openHoursText || ''} • ${ripperOpenHere ? 'OPEN FOR SURGERY' : ripperInSector ? 'OFF-DUTY RIGHT NOW' : 'VISIT IN PERSON TO BUY'}</span>
        </div>
      `;

      const catalogHTML = filteredStock.length
        ? filteredStock
            .map((it) => {
              const def = CYBERNETICS[it.cyberId];
              const spec = CYBERNETIC_SPECS[def.id] || {};
              const price = game.getBuyPrice(it);
              const installed = game.hasCyber(def.id);
              const inBag = backpackCybs.some((b) => b.cyberId === def.id);
              const owned = !def.stackable && (installed || inBag);
              const canBuy = ripperOpenHere && p.eddies >= price && !owned;
              const thermBadge = this.formatCyberThermalBadge(def);
              return `
                <div class="catalog-card ${owned ? 'owned' : ''}" style="border-color:${owned ? 'var(--green)' : '#283a58'}">
                  <div class="appraisal-top-strip">
                    <span class="mono" style="color:${def.color}">${spec.mfr || 'BLACK-MARKET'}</span>
                    <span class="mono muted">${spec.serial || `T${def.tier}`}</span>
                    <span class="grade-badge" style="color:${def.color};border-color:${def.color}">${spec.grade || `T${def.tier}`}</span>
                  </div>
                  <div class="catalog-card-head">
                    <div class="appraisal-viewport catalog-vp" style="border-color:${def.color}">
                      ${this.spriteImgHTML(def.id, 52)}
                    </div>
                    <div style="min-width:0;flex:1">
                      <div class="space-between" style="margin-bottom:2px">
                        <span class="catalog-name" style="color:${def.color}">${def.name}</span>
                        <span class="socket-lic mono" style="color:${def.passive?.heatCool ? 'var(--sky)' : 'var(--amber)'}">${thermBadge}</span>
                      </div>
                      <div class="small muted">${def.slot.toUpperCase()} SOCKET • ${def.archetype}</div>
                      <div class="catalog-specs">
                        <span><strong>MAT:</strong> ${spec.material || 'Alloy'}</span>
                        <span><strong>BUS:</strong> ${spec.iface || 'Neural'}</span>
                      </div>
                    </div>
                  </div>
                  <div class="appraisal-mechs">
                    ${def.mechanics.map((m) => `<div>▸ ${m}</div>`).join('')}
                  </div>
                  ${spec.docNote ? `<div class="catalog-doc-quote">${spec.docNote}</div>` : ''}
                  <div class="catalog-card-foot">
                    <span class="mono" style="font-size:15px;font-weight:800;color:${p.eddies >= price || owned ? 'var(--green)' : 'var(--rose)'}">${price}€$</span>
                    <div class="flex-gap">
                      <button class="btn sm" data-preview-cyb="${def.id}">👁 Preview on Body</button>
                      <button class="btn sm ${owned ? 'green' : 'amber'}" data-buy-cyb="${it.uid}" ${canBuy ? '' : 'disabled'}>
                        ${installed ? 'WIRED' : inBag ? 'IN TRAY' : ripperOpenHere ? 'Buy & Wire' : !ripperInSector ? `Visit ${ripperDef?.name}` : 'Clinic Closed'}
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')
        : `<div class="card muted">No implants in this slot carried by ${ripperDef?.name || 'this clinic'}. Check other city Ripperdocs below!</div>`;

      bodyHTML += `
        ${filterBarHTML}
        <div class="two-col">${catalogHTML}</div>
        <div class="card">
          <div class="section-label" style="margin-bottom:8px">SPRAWL RIPPERDOC NETWORK — SPECIALIZED CHROME CLINICS</div>
          <div class="two-col">${otherRippersHTML}</div>
        </div>
      `;
    }

    this.shell(`RIPPERDOC SURGICAL WORKSTATION // ${(ripperDef?.name || 'DOC VEX').toUpperCase()}`, bodyHTML, true, tabsHTML);

    // Tab switches
    this.box.querySelectorAll('[data-cyb-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.cyberTab = b.dataset.cybTab;
        if (this.cyberTab === 'catalog' && this.selectedChromeRef?.source === 'catalog') {
          this.selectedChromeRef = null;
        }
        this.ctrl.audio?.play('scan');
        this.renderCybernetics();
      })
    );

    // Diagnostic view mode toggles (ANATOMY / X-RAY / THERMAL)
    this.box.querySelectorAll('[data-view-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        this.chromeViewMode = b.dataset.viewMode;
        this.ctrl.audio?.play('scan');
        this.renderCybernetics();
      })
    );

    // Catalog slot filters
    this.box.querySelectorAll('[data-cat-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        this.catalogSlotFilter = b.dataset.catFilter;
        this.ctrl.audio?.play('scan');
        this.renderCybernetics();
      })
    );

    // Catalog "Preview on Body" button -> jumps to Rig tab with live body preview!
    this.box.querySelectorAll('[data-preview-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        const cid = b.dataset.previewCyb;
        this.selectedChromeRef = { source: 'catalog', cyberId: cid };
        this.cyberTab = 'rig';
        this.docMessage = CYBERNETIC_SPECS[cid]?.docNote || null;
        this.docMood = 'active';
        this.ctrl.audio?.play('scan');
        this.renderCybernetics();
      })
    );

    document.getElementById('btn-clear-preview')?.addEventListener('click', () => {
      this.selectedChromeRef = null;
      this.chromePreviewCyberId = null;
      this.chromePreviewSlot = null;
      this.docMessage = null;
      this.docMood = 'idle';
      this.renderCybernetics();
    });

    if (this.cyberTab === 'rig') {
      this.bindChromeRigInteractions(game, p, canInstall, backpackCybs);
    }

    // Start live animation loop for BOTH Doc Vex Portrait AND Surgical Cyber-Body!
    this.startChromeBodyLoop(game, portraitMode);

    // Action buttons (Inspector & Catalog)
    this.box.querySelectorAll('[data-install-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = p.inventory.find((i) => i.uid === b.dataset.installCyb);
        const def = it ? CYBERNETICS[it.cyberId] : null;
        if (game.installCybernetic(b.dataset.installCyb) && def) {
          this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || `${def.slot}:0` };
          this.docMessage = `"${def.name} wired clean into ${def.slot.toUpperCase()}. Keep an eye on your heat gauge."`;
          this.docMood = 'success';
        } else {
          this.docMessage = '"Need my clinic chair (or Auto-Doc), or you already have that implant wired."';
          this.docMood = 'warn';
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-remove-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        const parsed = parseCyberSlotRef(b.dataset.removeCyb);
        const oldId = parsed && parsed.index !== null ? p.cybernetics[parsed.region]?.[parsed.index] : null;
        if (game.removeCybernetic(b.dataset.removeCyb)) {
          const newest = p.inventory[p.inventory.length - 1];
          this.selectedChromeRef = newest ? { source: 'inv', uid: newest.uid } : null;
          this.docMessage = `"Extracted ${CYBERNETICS[oldId]?.name || 'implant'} and sealed it in your cryo-tray."`;
          this.docMood = 'active';
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
    this.box.querySelectorAll('[data-buy-cyb]').forEach((b) =>
      b.addEventListener('click', () => {
        if (game.buyFromStock(vendorStock, b.dataset.buyCyb)) {
          const bought = p.inventory[p.inventory.length - 1];
          if (bought && bought.kind === 'cybernetic') {
            const def = CYBERNETICS[bought.cyberId];
            const regionSlots = def ? p.cybernetics[def.slot] || [] : [];
            const hasOpen = regionSlots.some((c) => !c);
            if (def && hasOpen && game.installCybernetic(bought.uid)) {
              this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || `${def.slot}:0` };
              this.docMessage = `"Sold and wired straight into ${def.slot.toUpperCase()}. Pleasure doing business."`;
            } else {
              this.selectedChromeRef = { source: 'inv', uid: bought.uid };
              this.docMessage = '"Packed into your cryo-tray. Swap out a bay whenever you\'re ready."';
            }
            this.docMood = 'success';
          }
        }
        this.renderCybernetics();
        this.ctrl.refreshUI();
      })
    );
  }

  startChromeBodyLoop(game, portraitMode = 'clinic') {
    if (this.chromeAnimFrame) {
      cancelAnimationFrame(this.chromeAnimFrame);
      this.chromeAnimFrame = null;
    }
    const tick = (now) => {
      if (this.current !== 'cybernetics' && this.current !== 'ripperdoc') return;
      const t = now / 1000;

      // Always animate Doc Vex / Auto-Doc / Offline CRT Portrait
      const portraitCanvas = document.getElementById('doc-portrait-canvas');
      if (portraitCanvas) {
        renderDocPortrait(portraitCanvas, portraitMode, t, this.docMood);
      }

      // Animate 160x216 High-Res Surgical Body when on Rig tab
      if (this.cyberTab === 'rig') {
        const canvas = document.getElementById('chrome-body-canvas');
        if (canvas) {
          const playerStats = {
            STR: game.getPlayerStat('STR'),
            TOU: game.getPlayerStat('TOU'),
          };
          renderChromeBody(canvas, game.player.cybernetics, {
            timeSec: t,
            playerStats,
            highlightSlot: this.chromeHighlightSlot,
            previewCyberId: this.chromePreviewCyberId,
            previewSlot: this.chromePreviewSlot,
            viewMode: this.chromeViewMode,
          });
        }
      }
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

    const highlightTargetSocket = (targetRegion) => {
      this.box.querySelectorAll('[data-chrome-slot]').forEach((el) => {
        el.classList.remove('drag-valid', 'drag-invalid');
        if (!targetRegion) return;
        if (el.dataset.chromeRegion === targetRegion && canInstall) el.classList.add('drag-valid');
        else el.classList.add('drag-invalid');
      });
      const bodyDrop = document.getElementById('chrome-body-dropzone');
      if (bodyDrop) {
        bodyDrop.classList.toggle('drag-valid', !!targetRegion && canInstall);
      }
    };

    const getAtSlot = (slotKey) => {
      const parsed = parseCyberSlotRef(slotKey);
      if (!parsed || parsed.index === null) return null;
      return p.cybernetics[parsed.region]?.[parsed.index] || null;
    };

    // Click, Hover, Tooltip, Right-Click & Double-Click on Socket Pods
    this.box.querySelectorAll('[data-chrome-slot]').forEach((pod) => {
      const slot = pod.dataset.chromeSlot;
      const region = pod.dataset.chromeRegion;
      const cidInstalled = getAtSlot(slot);
      const defInstalled = cidInstalled ? CYBERNETICS[cidInstalled] : null;
      if (defInstalled) pod.removeAttribute('title');

      pod.addEventListener('mouseenter', (e) => {
        if (!this.dragPayload) {
          this.chromeHighlightSlot = region;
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
        if (!this.dragPayload && this.chromeHighlightSlot === region) this.chromeHighlightSlot = null;
        this.hideTooltip();
      });
      pod.addEventListener('click', () => {
        this.selectedChromeRef = { source: 'slot', slot };
        this.chromePreviewCyberId = null;
        this.chromePreviewSlot = null;
        this.docMessage = null;
        this.docMood = 'idle';
        this.renderCybernetics();
      });
      pod.addEventListener('dblclick', () => {
        const oldId = getAtSlot(slot);
        if (oldId && canInstall) {
          game.removeCybernetic(slot);
          this.docMessage = `"Extracted ${CYBERNETICS[oldId]?.name || 'implant'} and sealed it in your cryo-tray."`;
          this.docMood = 'active';
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
      pod.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const oldId = getAtSlot(slot);
        if (oldId && canInstall) {
          this.hideTooltip();
          game.removeCybernetic(slot);
          this.docMessage = `"Extracted ${CYBERNETICS[oldId]?.name || 'implant'} and sealed it in your cryo-tray."`;
          this.docMood = 'active';
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });

      // Drag FROM installed socket pod
      pod.addEventListener('dragstart', (e) => {
        this.hideTooltip();
        const cid = getAtSlot(slot);
        if (!cid || !canInstall) {
          e.preventDefault();
          return;
        }
        this.dragPayload = { source: 'chrome-slot', slot, cyberId: cid };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ source: 'chrome-slot', slot }));
        pod.classList.add('dragging');
        this.chromeHighlightSlot = region;
      });
      pod.addEventListener('dragend', () => clearChromeDragState());

      // Drop ONTO socket pod
      pod.addEventListener('dragover', (e) => {
        if (this.dragPayload?.source === 'chrome-inv' && canInstall) {
          const def = CYBERNETICS[this.dragPayload.cyberId];
          if (def && def.slot === region) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            pod.classList.add('drag-over');
            this.chromeHighlightSlot = region;
            this.chromePreviewCyberId = def.id;
            this.chromePreviewSlot = region;
          }
        }
      });
      pod.addEventListener('dragleave', () => {
        pod.classList.remove('drag-over');
        if (this.chromePreviewSlot === region) {
          this.chromePreviewCyberId = null;
          this.chromePreviewSlot = null;
        }
      });
      pod.addEventListener('drop', (e) => {
        e.preventDefault();
        const payload = this.dragPayload;
        clearChromeDragState();
        if (payload?.source === 'chrome-inv') {
          const def = CYBERNETICS[payload.cyberId];
          if (game.installCybernetic(payload.uid, slot)) {
            this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || slot };
            this.docMessage = `"${def?.name || 'Implant'} wired clean into ${region.toUpperCase()} bay. Watch your thermal load."`;
            this.docMood = 'success';
          } else {
            this.docMessage = '"Cannot wire that implant into this bay (duplicate or clinic chair needed)."';
            this.docMood = 'warn';
          }
          this.renderCybernetics();
          this.ctrl.refreshUI();
        }
      });
    });

    // Drop directly ONTO Center Cyber-Body Canvas (auto-routes to first open matching slot + live previews on body!)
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
            this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || `${def.slot}:0` };
            this.docMessage = `"${def.name} wired clean into ${def.slot.toUpperCase()} bay. Watch your thermal load."`;
            this.docMood = 'success';
          } else {
            this.docMessage = '"Cannot wire that implant (already installed or clinic chair required)."';
            this.docMood = 'warn';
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
          this.chromePreviewCyberId = null;
          this.chromePreviewSlot = null;
          this.docMessage = null;
          this.docMood = 'idle';
          this.renderCybernetics();
        });
        cell.addEventListener('dblclick', () => {
          if (canInstall && def) {
            if (game.installCybernetic(uid)) {
              this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || `${def.slot}:0` };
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
              this.selectedChromeRef = { source: 'slot', slot: game.lastInstalledSlotKey || `${def.slot}:0` };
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

  }

  // === 5. ORGANIC MEGACITY TRANSIT MAP & LIVE VENDOR SCHEDULE DIRECTORY ===
  renderWorldMap() {
    const game = this.ctrl.game;
    const { clockStr, phase, day, hour } = game.getCityTime();

    const districts = [];
    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let x = 0; x < WORLD_WIDTH; x++) {
        districts.push(game.worldMap[y][x]);
      }
    }

    // Build curved SVG highway & mag-rail transit edges between linked districts
    const drawnEdges = new Set();
    let edgesSVG = '';
    for (const d of districts) {
      const links = d.links || [];
      for (const lk of links) {
        const other = game.worldMap[lk.wy]?.[lk.wx];
        if (!other) continue;
        const key = d.wx < other.wx || (d.wx === other.wx && d.wy < other.wy)
          ? `${d.wx},${d.wy}-${other.wx},${other.wy}`
          : `${other.wx},${other.wy}-${d.wx},${d.wy}`;
        if (drawnEdges.has(key)) continue;
        drawnEdges.add(key);

        const x1 = d.mapX ?? (80 + d.wx * 135);
        const y1 = d.mapY ?? (70 + d.wy * 110);
        const x2 = other.mapX ?? (80 + other.wx * 135);
        const y2 = other.mapY ?? (70 + other.wy * 110);
        const mx = (x1 + x2) / 2 + ((d.wx + d.wy) % 2 === 0 ? 12 : -12);
        const my = (y1 + y2) / 2 + ((other.wx + other.wy) % 2 === 0 ? -10 : 10);
        const isCurrentLink =
          (d.wx === game.currentWx && d.wy === game.currentWy) ||
          (other.wx === game.currentWx && other.wy === game.currentWy);
        const stroke = lk.express
          ? 'rgba(251, 191, 36, 0.42)'
          : isCurrentLink
          ? 'rgba(34, 211, 238, 0.72)'
          : 'rgba(100, 116, 139, 0.34)';
        const width = isCurrentLink ? 2.6 : lk.express ? 1.8 : 1.5;
        const dash = lk.express ? 'stroke-dasharray="6 5"' : '';
        edgesSVG += `<path d="M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="${width}" ${dash} />`;
      }
    }

    // Soft faction territory glow zones across the organic megacity layout
    const territoryHalosSVG = `
      <ellipse cx="195" cy="170" rx="110" ry="72" fill="rgba(52, 211, 153, 0.10)" />
      <ellipse cx="220" cy="285" rx="145" ry="95" fill="rgba(255, 42, 133, 0.08)" />
      <ellipse cx="380" cy="360" rx="175" ry="135" fill="rgba(163, 230, 53, 0.07)" />
      <ellipse cx="660" cy="260" rx="190" ry="175" fill="rgba(251, 191, 36, 0.07)" />
      <ellipse cx="900" cy="295" rx="115" ry="225" fill="rgba(34, 211, 238, 0.09)" />
    `;

    // Winding Neon Coolant Canal / River cutting naturally through the city
    const riverSVG = `
      <path d="M 30 435 C 145 450, 215 365, 315 350 C 420 335, 445 460, 540 555" fill="none" stroke="rgba(14, 165, 233, 0.24)" stroke-width="26" stroke-linecap="round" />
      <path d="M 30 435 C 145 450, 215 365, 315 350 C 420 335, 445 460, 540 555" fill="none" stroke="rgba(56, 189, 248, 0.45)" stroke-width="4" stroke-dasharray="10 8" stroke-linecap="round" />
      <path d="M 835 0 C 855 130, 815 245, 865 370 C 895 445, 855 510, 845 560" fill="none" stroke="rgba(34, 211, 238, 0.16)" stroke-width="18" />
    `;

    // Interactive organic city district nodes
    const nodesHTML = districts
      .map((d) => {
        const biome = BIOMES[d.biomeId];
        const isCurrent = game.currentWx === d.wx && game.currentWy === d.wy;
        const mx = d.mapX ?? (80 + d.wx * 135);
        const my = d.mapY ?? (70 + d.wy * 110);
        const leftPct = (mx / 1000) * 100;
        const topPct = (my / 560) * 100;
        const facId = d.ownerFaction || 'scavs';
        const fac = FACTIONS[facId];
        const rep = game.factions[facId] ?? 0;
        const standing = getStandingLabel(rep);
        const peaceful = game.isNeutralOrAlliedWith(facId);
        const distVendors = NPC_DEFINITIONS.filter((n) => n.wx === d.wx && n.wy === d.wy && (n.role === 'ripperdoc' || n.role === 'gunrunner'));
        const vendorPips = distVendors
          .map((v) => {
            const sc = getNpcScheduleEntry(v, hour);
            const icon = v.role === 'ripperdoc' ? '✚' : '⌖';
            return `<span style="color:${sc.open ? v.color : '#64748b'}">${icon}</span>`;
          })
          .join('');
        const distMissions = game.getActiveMissionsForDistrict ? game.getActiveMissionsForDistrict(d.wx, d.wy) : [];
        const hasMissionHere = distMissions.length > 0;
        const firstMissionMeta = hasMissionHere ? (MISSION_TYPE_META[distMissions[0].missionType] || MISSION_TYPE_META.kill) : null;
        const ringColor = isCurrent ? '#22d3ee' : hasMissionHere ? firstMissionMeta.color : peaceful ? '#34d399' : (fac?.color || biome.color);
        const missionTip = hasMissionHere
          ? ` | MISSIONS: ${distMissions.map((m) => `[${(MISSION_TYPE_META[m.missionType]?.label || 'OP')}] ${m.targetName} (${m.location.floorCode})`).join(', ')}`
          : '';
        const accessTip = peaceful
          ? `NEUTRAL/ALLIED with ${fac?.name || facId} (${rep}) — ALL Megabuilding floors open!`
          : `HOSTILE with ${fac?.name || facId} (${rep}) — Guards enforce lockdown.`;

        return `
          <button class="city-node ${isCurrent ? 'current' : ''} ${d.hasBoss && !d.cleared ? 'has-boss' : ''} ${peaceful ? 'peaceful' : 'hostile'}"
            data-travel="${d.wx},${d.wy}"
            style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%;--node-col:${ringColor};--biome-col:${biome.color}"
            title="${d.name} (${biome.name}) — ${accessTip}${missionTip}">
            <span class="city-node-dot">
              ${isCurrent ? '★' : hasMissionHere ? firstMissionMeta.icon : d.hasBoss ? (d.cleared ? '✓' : '☠') : d.biomeId === 'hub' ? '◈' : ''}
            </span>
            <span class="city-node-label">
              <strong>${d.name}</strong>
              <span class="city-node-meta">
                ${hasMissionHere ? `<span style="color:${firstMissionMeta.color};font-weight:900">${firstMissionMeta.label}</span> ` : ''}<span style="color:${standing.color}">${peaceful ? 'PASS' : 'LOCK'}</span>
                ${vendorPips ? ` ${vendorPips}` : ''}
              </span>
            </span>
          </button>
        `;
      })
      .join('');

    const vendorDirectoryHTML = NPC_DEFINITIONS.filter((n) => n.role === 'ripperdoc' || n.role === 'gunrunner')
      .map((n) => {
        const sc = getNpcScheduleEntry(n, hour);
        const icon = n.role === 'ripperdoc' ? '✚ RIPPER' : '⌖ ARMS';
        return `
          <div class="vendor-dir-chip">
            <div>
              <span class="mono" style="font-size:10px;color:${n.color};font-weight:800">${icon}</span>
              <strong style="color:#fff;margin-left:4px">${n.name}</strong>
              <span class="muted small"> • ${n.districtName}</span>
              <div class="small soft">${n.specialty}</div>
            </div>
            <div style="text-align:right;white-space:nowrap">
              <div class="mono small" style="color:${sc.open ? 'var(--green)' : 'var(--muted)'}">${sc.open ? '● OPEN' : '○ CLOSED'}</div>
              <div class="mono" style="font-size:10px;color:var(--muted)">${n.openHoursText}</div>
            </div>
          </div>
        `;
      })
      .join('');

    this.shell(
      `SPRAWL ORGANIC TRANSIT MAP — DAY ${day} • ${clockStr} (${phase.label}) • LVL ${game.player.level}`,
      `
      <div class="card" style="padding:10px 14px">
        <div class="space-between" style="gap:8px;flex-wrap:wrap">
          <div class="small soft">
            Click any connected district node to travel via street arteries & mag-rail. Districts marked <strong style="color:var(--green)">PASS</strong> belong to factions you are <strong>Neutral/Allied</strong> with — granting full access to every megabuilding floor!
          </div>
          <div class="flex-gap">
            <button class="btn sm amber" id="btn-map-wait">⏱ Wait +2h</button>
          </div>
        </div>
      </div>

      <div class="city-map-viewport">
        <svg class="city-map-svg" viewBox="0 0 1000 560" preserveAspectRatio="none">
          ${territoryHalosSVG}
          ${riverSVG}
          ${edgesSVG}
          <text x="155" y="132" fill="rgba(52,211,153,0.45)" font-size="11" font-family="monospace" font-weight="800">RUST MARKET FREE ZONE</text>
          <text x="150" y="346" fill="rgba(255,42,133,0.45)" font-size="11" font-family="monospace" font-weight="800">NEO-SYNDICATE STRIP</text>
          <text x="345" y="472" fill="rgba(163,230,53,0.42)" font-size="11" font-family="monospace" font-weight="800">SUB-CONDUIT BASIN</text>
          <text x="585" y="146" fill="rgba(251,191,36,0.42)" font-size="11" font-family="monospace" font-weight="800">OMNICORP FOUNDRY BELT</text>
          <text x="868" y="40" fill="rgba(34,211,238,0.55)" font-size="11" font-family="monospace" font-weight="800">THE SPIRE</text>
        </svg>
        <div class="city-node-layer">${nodesHTML}</div>
      </div>

      <div class="flex-gap small" style="flex-wrap:wrap">
        <span style="color:#34d399;font-weight:700">● PASS = Neutral/Allied (All Floors Open)</span>
        <span style="color:#fb7185;font-weight:700">● LOCK = Hostile Faction</span>
        <span style="color:#fbbf24;font-weight:700">-- Expressway</span>
        <span class="muted">• ✚ Ripperdoc • ⌖ Gunrunner • ☠ Boss</span>
      </div>
      <div class="card">
        <div class="section-label" style="margin-bottom:8px">LIVE CITY VENDOR & SHIFT DIRECTORY (${clockStr})</div>
        <div class="two-col">${vendorDirectoryHTML}</div>
      </div>
      `
    );

    document.getElementById('btn-map-wait')?.addEventListener('click', () => {
      if (game.waitHours(2)) {
        this.renderWorldMap();
        this.ctrl.refreshUI();
      }
    });

    this.box.querySelectorAll('[data-travel]').forEach((el) =>
      el.addEventListener('click', () => {
        const [wx, wy] = el.dataset.travel.split(',').map(Number);
        if (game.travelWorld(wx, wy)) {
          this.close();
          this.ctrl.refreshUI();
        }
      })
    );
  }

  // === 6. SPECIALIZED GUNRUNNER & BLACK-MARKET ARMS DEALER ===
  renderShop() {
    const game = this.ctrl.game;
    const p = game.player;
    const gunDef = game.getActiveGunrunnerDef();
    const { hour } = game.getCityTime();
    const sched = gunDef ? getNpcScheduleEntry(gunDef, hour) : { open: true };
    const gunNpcHere = game.currentSector.npcs?.find((n) => n.npcId === gunDef?.id || (n.localVendor && n.role === 'gunrunner'));
    const inSector = !!gunNpcHere;
    const isOpenHere = !!gunNpcHere && (gunNpcHere.localVendor || !!sched.open);
    const stock = gunDef ? game.getVendorStock(gunDef.id) : game.shopStock;

    const buyHTML = stock
      .map((it) => {
        const price = game.getBuyPrice(it);
        const canBuy = isOpenHere && p.eddies >= price;
        return `
          <div class="item-row">
            <div class="flex-gap" style="flex-wrap:nowrap;min-width:0">
              <div class="sprite-badge-wrap" style="border-color:${it.color || '#2b3d5c'}">${this.spriteImgHTML(it, 30)}</div>
              <div style="min-width:0">
                <div class="item-title" style="color:${it.color || '#fff'}">${it.name}</div>
                <div class="item-meta">${this.formatItemStats(it)}</div>
              </div>
            </div>
            <button class="btn green" data-buy="${it.uid}" ${canBuy ? '' : 'disabled'}>${isOpenHere ? `Buy ${price}€$` : 'Closed'}</button>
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
                  <button class="btn amber" data-sell="${it.uid}" ${isOpenHere ? '' : 'disabled'}>Sell +${price}€$</button>
                </div>
              `;
            })
            .join('');

    const otherGunsHTML = NPC_DEFINITIONS.filter((n) => n.role === 'gunrunner')
      .map((n) => {
        const sc = getNpcScheduleEntry(n, hour);
        const isHere = n.id === gunDef?.id;
        return `
          <div class="vendor-dir-chip ${isHere ? 'current' : ''}">
            <div>
              <strong style="color:${n.color}">${n.name}</strong>
              <span class="muted small"> • ${n.districtName}</span>
              <div class="small soft">${n.specialty}</div>
            </div>
            <div style="text-align:right">
              <div class="mono small" style="color:${sc.open ? 'var(--green)' : 'var(--muted)'}">${sc.open ? '● OPEN' : '○ CLOSED'}</div>
              <div class="mono" style="font-size:10px;color:var(--muted)">${n.openHoursText}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const valItems = p.inventory.filter((i) => i.kind === 'valuable');
    const valSum = valItems.reduce((acc, i) => acc + game.getSellPrice(i), 0);

    this.shell(
      `${(gunDef?.name || 'KESTREL').toUpperCase()} // ${(gunDef?.specialty || 'ARMS DEALER').toUpperCase()} — ${p.eddies}€$`,
      `
      <div class="card" style="padding:10px 14px;border-color:${isOpenHere ? 'var(--amber)' : 'var(--border)'}">
        <div class="space-between">
          <div>
            <strong style="color:${gunDef?.color || 'var(--amber)'}">${gunDef?.name || 'Kestrel'} — ${gunDef?.title || 'Arms Dealer'}</strong>
            <div class="small soft">${isOpenHere ? (gunDef?.greetings?.open || '') : (gunDef?.greetings?.closed || 'Dealer is currently closed.')}</div>
          </div>
          <span class="mono small" style="color:${isOpenHere ? 'var(--green)' : 'var(--amber)'}">${gunDef?.openHoursText || ''}</span>
        </div>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="section-label">${(gunDef?.name || 'Dealer').toUpperCase()}'S SPECIALIZED STOCK</div>
          ${buyHTML}
        </div>
        <div class="card">
          <div class="space-between" style="margin-bottom:8px">
            <span class="section-label" style="margin:0">SELL LOOT & FENCE CONTRABAND</span>
            ${
              valItems.length > 0
                ? `<button class="btn amber sm" id="btn-fence-all" ${isOpenHere ? '' : 'disabled'}>Fence ${valItems.length} Contraband (+${valSum}€$)</button>`
                : ''
            }
          </div>
          ${sellHTML}
        </div>
      </div>
      <div class="card">
        <div class="section-label" style="margin-bottom:8px">SPRAWL ARMS DEALER NETWORK</div>
        <div class="two-col">${otherGunsHTML}</div>
      </div>
      `
    );

    document.getElementById('btn-fence-all')?.addEventListener('click', () => {
      const res = game.sellAllValuables();
      if (res.count > 0) {
        this.ctrl.showToast(`Fenced ${res.count} contraband item(s) for +${res.total}€$!`, 'amber');
      }
      this.renderShop();
      this.ctrl.refreshUI();
    });
    this.box.querySelectorAll('[data-buy]').forEach((b) =>
      b.addEventListener('click', () => {
        game.buyFromStock(stock, b.dataset.buy);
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

  // === 6b. INTERACTIVE NPC & BUILDING GUARD CONVERSATION TERMINAL ===
  renderDialogue() {
    const game = this.ctrl.game;
    const activeGuard = game.getActiveGuard?.();
    if (activeGuard) {
      this.renderGuardDialogue(activeGuard);
      return;
    }

    const npcDef = getNpcById(game.activeNpcId);
    if (!npcDef) {
      this.close();
      return;
    }

    const { clockStr, phase, hour } = game.getCityTime();
    const localInfo = game.activeNpcLocal;
    const sched = getNpcScheduleEntry(npcDef, hour);
    const isOpen = localInfo ? true : !!sched.open;
    const dispName = localInfo?.name || npcDef.name;
    const dispTitle = localInfo?.title || npcDef.title;
    const dispActivity = localInfo?.activity || sched.activity;
    const dispHours = localInfo?.openHoursText || npcDef.openHoursText;

    // Generate crisp dataURL of NPC's 16x16 sprite for conversation avatar
    let avatarHTML = '';
    if (npcDef.id === 'doc_vex') {
      avatarHTML = `<canvas id="dlg-doc-canvas" width="${PORTRAIT_W * 2}" height="${PORTRAIT_H * 2}" style="width:96px;height:96px;image-rendering:pixelated;border-radius:4px"></canvas>`;
    } else {
      const sprC = getPixelSprite(npcDef.sprite || 'npc_citizen');
      const url = sprC ? sprC.toDataURL() : '';
      avatarHTML = url
        ? `<img class="pixel-sprite" src="${url}" width="76" height="76" alt="" />`
        : `<span style="font-size:36px;color:${npcDef.color}">◉</span>`;
    }

    const activeSpeech = this.npcSpeechOverride || (isOpen ? npcDef.greetings.open : npcDef.greetings.closed);

    // Format daily schedule blocks
    const schedRowsHTML = (npcDef.schedule || [])
      .map((b) => {
        const activeNow = b === sched;
        const sH = `${String(b.start).padStart(2, '0')}:00`;
        const eH = `${String(b.end).padStart(2, '0')}:00`;
        return `
          <div class="sched-row ${activeNow ? 'active' : ''}">
            <span class="mono">${sH}–${eH}</span>
            <span class="soft">${b.activity}</span>
            <span class="mono" style="color:${b.open ? 'var(--green)' : 'var(--muted)'}">${b.open ? 'OPEN' : 'OFF'}</span>
          </div>
        `;
      })
      .join('');

    // Build role-specific interactive action choices!
    let choicesHTML = '';
    if (npcDef.role === 'ripperdoc') {
      choicesHTML += `
        <button class="btn primary" id="dlg-open-ripper" ${isOpen ? '' : 'disabled'}>
          ⚡ ${isOpen ? `Open ${npcDef.name}'s Chrome Clinic (${npcDef.specialty})` : `Clinic Closed — Open ${npcDef.openHoursText}`}
        </button>
      `;
    } else if (npcDef.role === 'gunrunner') {
      choicesHTML += `
        <button class="btn primary" id="dlg-open-shop" ${isOpen ? '' : 'disabled'}>
          ⌖ ${isOpen ? `Browse ${npcDef.name}'s Arms Locker (${npcDef.specialty})` : `Shop Closed — Open ${npcDef.openHoursText}`}
        </button>
      `;
    } else if (npcDef.role === 'fixer') {
      choicesHTML += `
        <button class="btn primary" id="dlg-open-contracts" ${isOpen ? '' : 'disabled'}>
          📋 ${isOpen ? 'Review Fixer Contracts & Bounties [J]' : `Fixer Off-Duty — Open ${npcDef.openHoursText}`}
        </button>
      `;
    } else if (npcDef.role === 'bartender') {
      choicesHTML += `
        <button class="btn green" id="dlg-buy-ramen" ${isOpen && game.player.eddies >= 25 ? '' : 'disabled'}>
          🍜 ${isOpen ? 'Order Cryo-Chili Synth-Ramen (25€$ — Full Heal, Shield & RAM)' : `Kitchen Closed — Open ${npcDef.openHoursText}`}
        </button>
      `;
    }

    // If vendor is closed, calculate exact hours until their next open shift so player can wait!
    if (!isOpen && npcDef.schedule?.some((b) => b.open)) {
      const openBlock = npcDef.schedule.find((b) => b.open);
      let waitH = openBlock.start - hour;
      if (waitH <= 0) waitH += 24;
      choicesHTML += `
        <button class="btn amber" id="dlg-wait-open" data-wait-hrs="${waitH}">
          ⏱ Wait ${waitH}h Until Shift Opens (${String(openBlock.start).padStart(2, '0')}:00)
        </button>
      `;
    }

    if (npcDef.rumors && npcDef.rumors.length > 0) {
      choicesHTML += `<button class="btn" id="dlg-ask-rumor">💬 Ask for City Intel & Vendor Rumors</button>`;
    }
    choicesHTML += `<button class="btn" id="dlg-wait-2h">⏱ Pass 2 Hours (${clockStr} → ${String((hour + 2) % 24).padStart(2, '0')}:00)</button>`;
    choicesHTML += `<button class="btn" id="dlg-leave">Leave Conversation [ESC]</button>`;

    this.shell(
      `COMMLINK // ${dispName.toUpperCase()} — ${clockStr} (${phase.label})`,
      `
      <div class="dialogue-layout">
        <div class="dialogue-portrait-col">
          <div class="dialogue-avatar-box" style="border-color:${npcDef.color}">
            ${avatarHTML}
          </div>
          <div style="text-align:center">
            <div style="font-size:16px;font-weight:800;color:${npcDef.color}">${dispName}</div>
            <div class="small muted">${dispTitle}</div>
            <div class="ripper-status-pill ${isOpen ? 'online' : 'offline'}" style="margin-top:6px;display:inline-block">
              ${isOpen ? '● ON DUTY / OPEN' : '○ OFF DUTY'}
            </div>
          </div>
          <div class="card" style="padding:9px 10px;width:100%">
            <div class="section-label" style="margin-bottom:6px;font-size:10.5px">DAILY SCHEDULE</div>
            <div class="sched-list">${localInfo ? `<div class="sched-row active"><span class="mono">00:00–24:00</span><span class="soft">${dispActivity}</span><span class="mono" style="color:var(--green)">OPEN</span></div>` : schedRowsHTML}</div>
          </div>
        </div>

        <div class="dialogue-main-col">
          <div class="card" style="border-color:${npcDef.color}">
            <div class="space-between" style="margin-bottom:8px">
              <span class="mono small" style="color:${npcDef.color};font-weight:800">CURRENTLY: ${dispActivity.toUpperCase()}</span>
              <span class="mono small muted">${localInfo ? game.currentSector.name : npcDef.districtName}</span>
            </div>
            <div class="doc-dialogue" style="font-size:13.5px;padding:12px 14px;min-height:76px">
              ${activeSpeech}
            </div>
            ${
              npcDef.specialty
                ? `<div class="small muted" style="margin-top:8px"><strong>Specialty:</strong> <span class="soft">${npcDef.specialty}</span> • <strong>Hours:</strong> <span class="mono">${dispHours}</span></div>`
                : ''
            }
          </div>

          <div class="card">
            <div class="section-label" style="margin-bottom:8px">CONVERSATION & SERVICES</div>
            <div class="dialogue-choices">${choicesHTML}</div>
          </div>
        </div>
      </div>
      `
    );

    if (npcDef.id === 'doc_vex') {
      const c = document.getElementById('dlg-doc-canvas');
      if (c) renderDocPortrait(c, 'clinic', performance.now() / 1000, 'active');
    }

    document.getElementById('dlg-open-ripper')?.addEventListener('click', () => {
      game.activeVendorId = npcDef.id;
      this.npcSpeechOverride = null;
      this.open('ripperdoc');
    });
    document.getElementById('dlg-open-shop')?.addEventListener('click', () => {
      game.activeVendorId = npcDef.id;
      this.npcSpeechOverride = null;
      this.open('shop');
    });
    document.getElementById('dlg-open-contracts')?.addEventListener('click', () => {
      this.npcSpeechOverride = null;
      this.open('contracts');
    });
    document.getElementById('dlg-buy-ramen')?.addEventListener('click', () => {
      if (game.buyNoodleMeal()) {
        this.npcSpeechOverride = '"Eat up! Hot broth, cold coolant—you\'re back at 100%, runner."';
        this.renderDialogue();
        this.ctrl.refreshUI();
      }
    });
    document.getElementById('dlg-wait-open')?.addEventListener('click', (e) => {
      const hrs = parseInt(e.currentTarget.dataset.waitHrs, 10) || 2;
      if (game.waitHours(hrs)) {
        this.npcSpeechOverride = null;
        this.renderDialogue();
        this.ctrl.refreshUI();
      }
    });
    document.getElementById('dlg-wait-2h')?.addEventListener('click', () => {
      if (game.waitHours(2)) {
        this.npcSpeechOverride = null;
        this.renderDialogue();
        this.ctrl.refreshUI();
      }
    });
    document.getElementById('dlg-ask-rumor')?.addEventListener('click', () => {
      this.rumorIdx = ((this.rumorIdx || 0) + 1) % npcDef.rumors.length;
      this.npcSpeechOverride = npcDef.rumors[this.rumorIdx];
      this.ctrl.audio?.play('scan');
      this.renderDialogue();
    });
    document.getElementById('dlg-leave')?.addEventListener('click', () => {
      this.npcSpeechOverride = null;
      this.close();
    });
  }

  // === 6c. BUILDING ENTRANCE GUARD CONVERSATION & CLEARANCE ===
  renderGuardDialogue(guard) {
    const game = this.ctrl.game;
    const prof = getGuardProfile(guard.guardBiome);
    const { clockStr, phase } = game.getCityTime();
    const sec = game.currentSector;
    const building = sec.building || getBuildingProfile(game.worldMap[game.currentWy]?.[game.currentWx], BIOMES[sec.biomeId]);
    const sprC = getPixelSprite(guard.sprite || prof.sprite || 'npc_guard_gang');
    const url = sprC ? sprC.toDataURL() : '';
    const avatarHTML = url
      ? `<img class="pixel-sprite" src="${url}" width="76" height="76" alt="" />`
      : `<span style="font-size:36px;color:${guard.color}">🛡</span>`;

    const defaultSpeech = guard.cleared
      ? prof.greetings.cleared
      : (guard.warningLevel || 0) >= 1
      ? prof.greetings.annoyed
      : prof.greetings.calm;
    const activeSpeech = this.npcSpeechOverride || defaultSpeech;

    const str = game.getPlayerStat('STR');
    const cybCount = game.getInstalledCyberDefs().length;
    const cost = guard.bribeCost || prof.bribeBase || 40;
    const intimReq = guard.intimidateReq || 16;

    const layersSummaryHTML = (building.layers || [])
      .map((l) => `
        <div class="sched-row ${l.depth === 1 ? 'active' : ''}">
          <span class="mono" style="color:${l.safe ? 'var(--green)' : l.hasBoss ? 'var(--amber)' : 'var(--rose)'}">${l.code}</span>
          <span class="soft">${l.shortTitle}</span>
          <span class="mono" style="color:${l.safe ? 'var(--green)' : 'var(--muted)'}">${l.safe ? 'SAFE' : l.hasBoss ? 'BOSS' : `T${l.tier}`}</span>
        </div>
      `)
      .join('');

    let choicesHTML = '';
    choicesHTML += `<button class="btn primary" id="grd-intel">🏢 Ask About ${building.buildingName} &amp; Its Floors</button>`;
    if (!guard.cleared) {
      choicesHTML += `
        <button class="btn amber" id="grd-bribe" ${game.player.eddies >= cost ? '' : 'disabled'}>
          €$ Bribe Guard (${cost}€$) — Make Them Step Aside &amp; Disable FL-02 Laser Grids
        </button>
        <button class="btn pink" id="grd-intimidate">
          ⚡ Threaten / Intimidate Guard (STR ${str} vs ${intimReq}, or 3+ Chrome [${cybCount}])
        </button>
      `;
    }
    choicesHTML += `<button class="btn" id="grd-leave">${guard.cleared ? 'Head Into Building Lobby [ESC]' : 'Tell Him to Shove It &amp; Walk Away [ESC]'}</button>`;

    this.shell(
      `ENTRANCE SECURITY // ${guard.name.toUpperCase()} — ${clockStr} (${phase.label})`,
      `
      <div class="dialogue-layout">
        <div class="dialogue-portrait-col">
          <div class="dialogue-avatar-box" style="border-color:${guard.color}">
            ${avatarHTML}
          </div>
          <div style="text-align:center">
            <div style="font-size:16px;font-weight:800;color:${guard.color}">${guard.name}</div>
            <div class="small muted">${guard.title}</div>
            <div class="ripper-status-pill ${guard.cleared ? 'online' : 'offline'}" style="margin-top:6px;display:inline-block">
              ${guard.cleared ? '● ENTRANCE CLEARED' : '▲ RESTRICTED PERIMETER'}
            </div>
          </div>
          <div class="card" style="padding:9px 10px;width:100%">
            <div class="section-label" style="margin-bottom:6px;font-size:10.5px">BUILDING DIRECTORY</div>
            <div class="sched-list">${layersSummaryHTML}</div>
          </div>
        </div>

        <div class="dialogue-main-col">
          <div class="card" style="border-color:${guard.color}">
            <div class="space-between" style="margin-bottom:8px">
              <span class="mono small" style="color:${guard.color};font-weight:800">${guard.factionLabel.toUpperCase()}</span>
              <span class="mono small muted">${building.buildingName}</span>
            </div>
            <div class="doc-dialogue" style="font-size:13.5px;padding:12px 14px;min-height:76px">
              ${activeSpeech}
            </div>
            <div class="small muted" style="margin-top:8px">
              <strong>Security Checkpoint:</strong> ${guard.cleared ? 'Guards have stepped aside — head through the open doors into the Ground Lobby to ride the <strong>Elevator Cab</strong>.' : 'Guards are physically blocking the front door. You must <strong>Threaten (Intimidate)</strong> or <strong>Bribe</strong> them to enter.'}
            </div>
          </div>

          <div class="card">
            <div class="section-label" style="margin-bottom:8px">INTERACTION OPTIONS</div>
            <div class="dialogue-choices">${choicesHTML}</div>
          </div>
        </div>
      </div>
      `
    );

    document.getElementById('grd-intel')?.addEventListener('click', () => {
      this.rumorIdx = ((this.rumorIdx || 0) + 1) % prof.intel.length;
      this.npcSpeechOverride = prof.intel[this.rumorIdx];
      this.ctrl.audio?.play('scan');
      this.renderGuardDialogue(guard);
    });
    document.getElementById('grd-bribe')?.addEventListener('click', () => {
      const res = game.bribeGuard(guard.uid);
      this.npcSpeechOverride = res.message;
      this.renderGuardDialogue(guard);
      this.ctrl.refreshUI();
    });
    document.getElementById('grd-intimidate')?.addEventListener('click', () => {
      const res = game.intimidateGuard(guard.uid);
      this.npcSpeechOverride = res.message;
      this.renderGuardDialogue(guard);
      this.ctrl.refreshUI();
    });
    document.getElementById('grd-leave')?.addEventListener('click', () => {
      this.npcSpeechOverride = null;
      game.activeGuardUid = null;
      this.close();
    });
  }

  // === 6d. BUILDING ELEVATOR FLOOR SELECTOR PANEL ===
  renderElevator() {
    const game = this.ctrl.game;
    const sec = game.currentSector;
    const district = game.worldMap[game.currentWy]?.[game.currentWx];
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;
    const building = sec.building || getBuildingProfile(district, biome);
    const activeCab = sec.elevators?.find((e) => e.id === game.activeElevatorId) || game.getElevatorAt(game.player.x, game.player.y, sec);
    const floors = game.getAvailableElevatorFloors(activeCab);

    // Order visually like a real building: Towers have top floor at top; Sub-surface facilities have Street FL-01 at top!
    const ordered = building.goesDown ? floors.slice() : floors.slice().reverse();

    const rowsHTML = ordered
      .map((f) => {
        const missionPills = (f.missions || [])
          .map((m) => {
            const mm = MISSION_TYPE_META[m.missionType] || MISSION_TYPE_META.kill;
            return `<span class="mono small" style="color:${mm.color};font-weight:900;margin-right:6px">${mm.icon} ${mm.label}: ${m.targetName}</span>`;
          })
          .join('');
        const statusBadge = f.isCurrent
          ? `<span class="mono small" style="color:var(--cyan);font-weight:800">● CURRENT FLOOR</span>`
          : !f.unlocked
          ? `<span class="mono small muted">🔒 LOCKED</span>`
          : f.safe
          ? `<span class="mono small" style="color:var(--green);font-weight:800">SAFE ZONE</span>`
          : f.factionAccess
          ? `<span class="mono small" style="color:var(--green);font-weight:800">✓ FACTION ACCESS</span>`
          : f.cleared
          ? `<span class="mono small" style="color:var(--green)">✓ CLEARED</span>`
          : f.hasBoss
          ? `<span class="mono small" style="color:var(--amber);font-weight:800">☠ BOSS FLOOR • T${f.tier}</span>`
          : `<span class="mono small" style="color:var(--rose)">HOSTILE • TIER ${f.tier}</span>`;

        const disabled = f.isCurrent || !f.unlocked;
        return `
          <button class="elev-floor-btn ${f.isCurrent ? 'current' : ''} ${!f.unlocked ? 'locked' : ''}"
                  data-elev-depth="${f.depth}"
                  ${disabled ? 'disabled' : ''}>
            <div class="elev-floor-left">
              <span class="elev-floor-code">${f.code}</span>
              <div>
                <div class="elev-floor-title">${f.shortTitle}</div>
                <div class="small muted">${missionPills || (!f.unlocked ? f.reason : f.isCurrent ? 'Elevator cab is currently parked on this layer.' : `Ride elevator to ${f.name}`)}</div>
              </div>
            </div>
            <div class="elev-floor-right">${statusBadge}</div>
          </button>
        `;
      })
      .join('');

    this.shell(
      `ELEVATOR CONTROL // ${building.buildingName.toUpperCase()}`,
      `
      <div class="card" style="border-color:${building.color};margin-bottom:12px">
        <div class="space-between">
          <div>
            <div class="mono small" style="color:${building.color};font-weight:800">${building.buildingType}</div>
            <div class="small soft" style="margin-top:3px">Click a destination layer below (or navigate with <kbd>W</kbd>/<kbd>S</kbd> + <kbd>Enter</kbd>). The steel doors will seal while the elevator travels through the shaft.</div>
          </div>
          <div class="mono" style="text-align:right">
            <div class="small muted">CURRENT</div>
            <div style="font-size:18px;font-weight:900;color:var(--cyan)">${floors.find((x) => x.isCurrent)?.code || `FL-0${game.currentDepth}`}</div>
          </div>
        </div>
      </div>

      <div class="elev-stack">${rowsHTML}</div>

      <div class="space-between" style="margin-top:12px">
        <span class="small muted">${activeCab?.role === 'ascent' ? 'Express Lift: Next layer unlocked from this shaft!' : 'Tip: Reach higher layers via each floor\'s East Express Lift to unlock express travel from the Lobby.'}</span>
        <button class="btn" id="elev-cancel">Step Back [ESC]</button>
      </div>
      `
    );

    this.box.querySelectorAll('[data-elev-depth]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const depth = parseInt(btn.dataset.elevDepth, 10);
        if (!Number.isFinite(depth)) return;
        this.close();
        game.startElevatorRide(depth);
        this.ctrl.refreshUI();
      });
    });

    document.getElementById('elev-cancel')?.addEventListener('click', () => this.close());
  }

  // === 7. FIXER MISSIONS (RESCUE / STEAL / KILL / KIDNAP) ===
  renderContracts() {
    const game = this.ctrl.game;
    const activeCount = game.contracts.filter((c) => !c.claimed && !c.failed).length;
    const tracked = game.getTrackedMission ? game.getTrackedMission() : null;
    const html = game.contracts
      .map((c) => {
        const meta = MISSION_TYPE_META[c.missionType] || MISSION_TYPE_META.kill;
        const loc = c.location || {};
        const isTracked = tracked && tracked.id === c.id;
        const status = c.claimed
          ? 'CLAIMED'
          : c.failed
          ? 'FAILED'
          : c.completed
          ? 'READY TO CLAIM'
          : isTracked
          ? '★ TRACKED'
          : 'ACTIVE';
        const col = c.claimed
          ? 'var(--muted)'
          : c.failed
          ? 'var(--rose)'
          : c.completed
          ? 'var(--green)'
          : meta.color;
        const rewardParts = [`${c.rewardEddies}€$`, `${c.rewardXp} XP`];
        if (c.rewardMod) rewardParts.push('Weapon/Armor Mod');
        if (c.rewardCybernetic) rewardParts.push('Cyberware Implant');
        if (c.rewardRep) {
          const repStr = Object.entries(c.rewardRep)
            .map(([f, v]) => `+${v} ${FACTIONS[f]?.name || f}`)
            .join(', ');
          if (repStr) rewardParts.push(repStr);
        }

        const isHereDistrict = game.currentWx === loc.wx && game.currentWy === loc.wy;
        const canTravel = !c.claimed && !c.failed && !c.completed && !isHereDistrict && (game.currentSector.safe || !game.hasVisibleHostiles());

        return `
          <div class="card" style="border-color:${col}">
            <div class="space-between" style="margin-bottom:6px;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:8px">
                <span class="mono small" style="background:rgba(15,23,42,0.9);border:1px solid ${meta.color};color:${meta.color};padding:2px 7px;border-radius:4px;font-weight:900">${meta.icon} ${meta.label}</span>
                <strong style="color:#fff;font-size:15px">${c.title}</strong>
              </div>
              <span class="mono" style="color:${col};font-weight:800">${status}</span>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;padding:7px 9px;background:rgba(8,13,24,0.75);border:1px solid var(--border);border-radius:6px;font-size:12px">
              <div><span class="muted" style="display:block;font-size:10px">TARGET (${meta.verb.toUpperCase()})</span><strong style="color:${meta.color}">${c.targetName || c.title}</strong></div>
              <div><span class="muted" style="display:block;font-size:10px">LOCATION</span><strong style="color:var(--cyan)">${loc.districtName || 'Sprawl'} (${loc.wx ?? 0},${loc.wy ?? 0}) • ${loc.floorCode || 'FL-02'}</strong></div>
              <div><span class="muted" style="display:block;font-size:10px">REWARD</span><strong style="color:var(--green)">${rewardParts.join(' • ')}</strong></div>
            </div>

            <div class="soft small" style="margin-bottom:10px">${c.desc}</div>
            <div class="space-between" style="gap:8px;flex-wrap:wrap">
              <div class="flex-gap" style="gap:6px">
                ${!c.claimed && !c.failed && !c.completed ? `<button class="btn sm ${isTracked ? 'green' : ''}" data-track="${c.id}">${isTracked ? '★ Tracked' : 'Track on HUD'}</button>` : ''}
                ${canTravel ? `<button class="btn sm amber" data-mission-travel="${loc.wx},${loc.wy}">✈ Travel to ${loc.districtName}</button>` : ''}
                ${!c.claimed && (c.failed || !c.isBossTarget) ? `<button class="btn sm" data-abandon="${c.id}">${c.failed ? 'Clear Failed' : 'Abandon'}</button>` : ''}
              </div>
              ${c.completed && !c.claimed && !c.failed ? `<button class="btn primary" data-claim="${c.id}">Claim Payout (+${c.rewardEddies}€$)</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    this.shell(
      `FIXER MISSIONS (RESCUE • STEAL • KILL • KIDNAP) — ${game.player.eddies}€$`,
      `
      <div class="card" style="padding:10px 14px">
        <div class="space-between" style="gap:8px;flex-wrap:wrap">
          <div class="small soft">Every Fixer Op assigns a specific <strong>Target</strong> (Rescue, Steal, Kill, or Kidnap Alive), <strong>Location</strong>, and <strong>Reward</strong>. Mission targets ping on your Radar &amp; City Map!</div>
          <button class="btn amber sm" id="btn-new-contract" ${activeCount >= 6 ? 'disabled' : ''}>+ Request New Mission</button>
        </div>
      </div>
      ${html}
      `
    );

    document.getElementById('btn-new-contract')?.addEventListener('click', () => {
      if (game.requestNewContract()) {
        this.renderContracts();
        this.ctrl.refreshUI();
      }
    });

    this.box.querySelectorAll('[data-track]').forEach((b) =>
      b.addEventListener('click', () => {
        game.setTrackedMission(b.dataset.track);
        this.renderContracts();
        this.ctrl.refreshUI();
      })
    );

    this.box.querySelectorAll('[data-mission-travel]').forEach((b) =>
      b.addEventListener('click', () => {
        const [wx, wy] = b.dataset.missionTravel.split(',').map(Number);
        if (game.travelWorld(wx, wy)) {
          this.close();
          this.ctrl.refreshUI();
        }
      })
    );

    this.box.querySelectorAll('[data-abandon]').forEach((b) =>
      b.addEventListener('click', () => {
        if (game.abandonMission(b.dataset.abandon)) {
          this.renderContracts();
          this.ctrl.refreshUI();
        }
      })
    );

    this.box.querySelectorAll('[data-claim]').forEach((b) =>
      b.addEventListener('click', () => {
        game.claimContract(b.dataset.claim);
        this.renderContracts();
        this.ctrl.refreshUI();
      })
    );
  }

  // === 8. CORE ATTRIBUTES & FACTIONS (NO SKILL TREE / NO EGO OR WIL) ===
  renderSkills() {
    const game = this.ctrl.game;
    const p = game.player;

    const derivedNotes = {
      STR: `Melee PV & +${Math.max(0, Math.floor((game.getPlayerStat('STR') - 14) / 2) * 2)} Melee Dmg`,
      AGI: `Move Speed ${game.getPlayerMoveSpeed()} • Quickness ${game.getPlayerQuickness()}`,
      TOU: `${game.getPlayerResistance()}% Damage Resistance • Max HP ${p.maxHp}`,
      INT: `Quickhack Power • Max RAM ${p.maxRam} • Allied Drones`,
    };

    const statsHTML = CORE_STATS.map(
      ({ key: k, label, role }) => `
      <div class="item-row">
        <div>
          <strong style="color:var(--cyan);font-size:14px">${k}</strong>
          <span style="color:#fff;font-weight:700;margin-left:4px">${label}</span>
          <span class="mono" style="font-size:16px;font-weight:800;margin-left:8px;color:var(--amber)">${game.getPlayerStat(k)}</span>
          <span class="small muted"> (base ${p.stats[k]})</span>
          <div class="small muted">${role} — <span style="color:var(--text-soft)">${derivedNotes[k]}</span></div>
        </div>
        <button class="btn green" data-upstat="${k}" ${p.statPoints > 0 ? '' : 'disabled'}>+1 Point</button>
      </div>
    `
    ).join('');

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

    const playerTraits = game.getPlayerTraits ? game.getPlayerTraits(p) : [];
    const traitsHTML = playerTraits.length
      ? playerTraits
          .map(
            (t) => `
          <div class="item-row" style="border-color:${t.kind === 'defect' ? 'rgba(251,113,133,0.45)' : 'rgba(56,189,248,0.35)'}">
            <div>
              <strong style="color:${t.kind === 'defect' ? 'var(--rose)' : 'var(--cyan)'}">${t.name}</strong>
              <div class="small muted">${t.desc}</div>
            </div>
            <span class="mono small" style="color:${t.kind === 'defect' ? 'var(--rose)' : 'var(--amber)'};white-space:nowrap">${t.kind === 'defect' ? 'DEFECT' : t.category.toUpperCase()}</span>
          </div>
        `
          )
          .join('')
      : '<div class="small muted">No bio-traits or defects — Baseline Human.</div>';

    this.shell(
      `RUNNER ATTRIBUTES & FACTIONS — Unspent Stat Points: ${p.statPoints}`,
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">Core Attributes (Points: ${p.statPoints})</div>
          ${statsHTML}
          <div class="small muted" style="margin-top:8px">Heat Dissipation is strictly <strong>-2/s natural</strong> + installed <strong>Cyberware</strong> (Internal Coolant / Cryo-Radiator / Plasma Vent).</div>
        </div>
        <div class="card">
          <div class="section-label">Sprawl Faction Standings</div>
          ${factionsHTML}
        </div>
      </div>
      <div class="card">
        <div class="section-label">Genotype Bio-Traits & Defects</div>
        <div style="display:flex;flex-direction:column;gap:6px">${traitsHTML}</div>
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
      'REAL-TIME SHOOTER / SLASHER CONTROLS & GUIDE',
      `
      <div class="two-col">
        <div class="card">
          <div class="section-label">Real-Time Combat &amp; Ergonomic Controls (No 1–0 Keys!)</div>
          <div style="display:flex;flex-direction:column;gap:7px">
            <div><kbd>WASD</kbd> / <kbd>Arrows</kbd> — Smooth real-time movement across streets &amp; tower floors.</div>
            <div><strong>Left-Click (Hold)</strong> — Shoot toward mouse cursor (Click NPCs on Street Floors to talk!).</div>
            <div><strong>Right-Click</strong> — Directional Melee Slash or <strong>3-Tile Pistol-Slinger Breach Kick</strong> (or cancel aiming).</div>
            <div><kbd>SPACE</kbd> / <kbd>SHIFT</kbd> — <strong>Dodge-Dash</strong> through enemy gunfire with brief invulnerability frames.</div>
            <div><kbd>Q</kbd> <kbd>R</kbd> <kbd>F</kbd> <kbd>T</kbd> <kbd>Z</kbd> <kbd>X</kbd> — <strong>Cyberware Abilities</strong> right around WASD! <strong>Tap</strong> to instant smart-cast at your cursor (auto-snaps to nearby enemies), or <strong>Hold</strong> to preview range/cone/lock &amp; <strong>Release</strong> to cast!</div>
            <div><kbd>E</kbd> — Ride Lifts, Talk, Rescue Captives, Bag Subdued VIPs, Hack Terminals, Open Stashes.</div>
            <div><kbd>G</kbd> — Grab loot • <kbd>V</kbd> — Quick-Heal • <kbd>H</kbd> — Field Patch • <kbd>I</kbd> Gear (<kbd>R</kbd> rotates) • <kbd>C</kbd> Chrome • <kbd>P</kbd> Stats • <kbd>M</kbd> Map • <kbd>J</kbd> Missions.</div>
          </div>
        </div>
        <div class="card">
          <div class="section-label">Economy, Weapon Mods & Armored Corp HQs</div>
          <div style="display:flex;flex-direction:column;gap:8px" class="soft">
            <div><strong>Earn Eddies the Hard Way:</strong> Enemies don't drop cash directly. Earn <strong style="color:var(--green)">€$</strong> by completing <strong>Fixer Missions [J]</strong> or packing stolen contraband &amp; gear into your <strong>10×7 Storage Case [I]</strong> to sell at Street Vendors!</div>
            <div><strong>Physical Weapon &amp; Armor Mods:</strong> Loot Mod chips from bosses/stashes or buy them from <strong>Mina Chen</strong> &amp; Arms Dealers, then <strong>drag a Mod onto Equipped Gear</strong> in <kbd>I</kbd> (or click Attach) to permanently upgrade PV, Armor Shred, Knockback, or Elemental damage.</div>
            <div><strong>Heavily Armored Corporate HQs:</strong> OmniCorp Foundry &amp; THE SPIRE towers field <strong>AV 9–14</strong> armored troopers &amp; mechs. Starter guns will glance off—gear up with high-PV weapons, <strong>AP Sabot Cores</strong>, EMP/Acid gear &amp; top-tier Cybernetics first!</div>
            <div><strong>Floor 1 = Street Level:</strong> Every district's ground floor has a Street Ripperdoc, Arms Dealer/Fence, Gunsmith, Mission Fixer, and a <strong>Tower Breach Lift [E]</strong> into hostile Floors 2–4.</div>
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
    const isHeadPop = !victory && (p.headBlown || game.deathCause === 'CRANIAL DETONATION');
    const canResleeve = !victory && game.mode === 'roleplay' && isHeadPop;
    this.shell(
      victory
        ? 'SINGULARITY BROKEN — VICTORY!'
        : isHeadPop
        ? 'CRANIAL DETONATION — HEAD OBLITERATED'
        : 'FLATLINED — RUN TERMINATED',
      `
      <div class="card" style="text-align:center;padding:28px;${isHeadPop ? 'border-color:#ff1f44;background:rgba(40,6,12,0.92)' : ''}">
        <h2 style="color:${victory ? 'var(--amber)' : '#ff1f44'};font-size:22px;margin-bottom:10px">
          ${
            victory
              ? `${p.name} TERMINATED THE APEX ARCHON!`
              : isHeadPop
              ? `☠ ${p.name}'S HEAD EXPLODED ON TURN ${game.turn}! ☠`
              : `${p.name} FLATLINED ON TURN ${game.turn}`
          }
        </h2>
        ${
          !victory && game.deathDetail
            ? `<p style="color:#fda4af;margin-bottom:12px;font-size:14px;font-weight:600">${game.deathDetail}</p>`
            : ''
        }
        <p class="soft" style="margin-bottom:18px;font-size:15px">
          Level ${p.level} ${p.archetypeName} • Hostiles Neutralized: ${p.kills} • Terminals Breached: ${p.terminalsHacked} • Eddies: ${p.eddies}€$
        </p>
        <div class="flex-gap" style="justify-content:center">
          ${victory ? `<button class="btn green" id="end-keep-playing">Keep Exploring Sprawl</button>` : ''}
          ${canResleeve ? `<button class="btn green" id="end-resleeve">Re-Sleeve Clone at Rust Market (-25% €$)</button>` : ''}
          <button class="btn primary" id="end-new-run">Start New Run</button>
        </div>
      </div>
      `,
      victory
    );
    document.getElementById('end-keep-playing')?.addEventListener('click', () => this.close());
    document.getElementById('end-resleeve')?.addEventListener('click', () => {
      if (game.resleeveCloneInHub()) {
        this.close();
        this.ctrl.refreshUI();
      }
    });
    document.getElementById('end-new-run')?.addEventListener('click', () => this.open('charcreate'));
  }

  getItemMicroTag(it) {
    if (it.kind === 'melee') return 'MEL';
    if (it.kind === 'ranged') return 'RNG';
    if (it.kind === 'armor') return (it.slot || 'ARM').slice(0, 3).toUpperCase();
    if (it.kind === 'mod') return 'MOD';
    if (it.kind === 'valuable') return 'VAL';
    if (it.kind === 'mission_item') return 'OP';
    if (it.kind === 'cybernetic') {
      const def = CYBERNETICS[it.cyberId];
      return def ? def.slot.slice(0, 3).toUpperCase() : 'CYB';
    }
    if (it.subtype === 'grenade') return 'GRN';
    if (it.subtype === 'heal' || it.subtype === 'adrenaline') return 'MED';
    if (it.subtype === 'ammo') return 'CEL';
    if (it.subtype === 'license') return 'THM';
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
    if (it.kind === 'armor') {
      return `AV +${it.av || 0}${it.moveSpeed ? ` • +${it.moveSpeed} MS` : ''}${it.hpBonus ? ` • +${it.hpBonus} HP` : ''}${it.shieldBonus ? ` • +${it.shieldBonus} SHD` : ''}`;
    }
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
      return `Melee • ${it.damage} • PV ${it.pv} • ${it.damageType}${it.knockback ? ` • KB ${it.knockback}` : ''}${it.shredAV ? ` • Shred ${it.shredAV} AV` : ''}${it.bleedChance ? ' • Bleed' : ''}`;
    }
    if (it.kind === 'ranged') {
      return `Ranged (${it.fireMode}) • ${it.damage} • PV ${it.pv} • Rng ${it.range} • ${it.damageType}${it.knockback ? ` • KB ${it.knockback}` : ''}${it.shredAV ? ` • Shred ${it.shredAV} AV` : ''}`;
    }
    if (it.kind === 'armor') {
      return `Armor (${it.slot}) • AV +${it.av || 0}${it.moveSpeed ? ` • +${it.moveSpeed} MS` : ''}${it.hpBonus ? ` • +${it.hpBonus} HP` : ''}${it.shieldBonus ? ` • +${it.shieldBonus} SHD` : ''}${it.ramBonus ? ` • +${it.ramBonus} RAM` : ''}${it.intBonus ? ` • +${it.intBonus} INT` : ''}${it.critBonus ? ` • +${it.critBonus}% Crit` : ''}`;
    }
    if (it.kind === 'mod') {
      return `Attachable Mod (${(it.target || 'gear').toUpperCase()}) — ${it.desc || ''} Drag onto compatible equipped gear in [I]!`;
    }
    if (it.kind === 'valuable') {
      return `Black-Market Contraband • Fence Value ~${Math.round((it.value || 50) * 0.65)}€$ — ${it.desc || ''}`;
    }
    if (it.kind === 'cybernetic') {
      const def = CYBERNETICS[it.cyberId];
      return def ? `${def.slot.toUpperCase()} BAY • ${this.formatCyberThermalBadge(def)} • ${def.shortDesc}` : it.desc;
    }
    return it.desc || '';
  }
}
