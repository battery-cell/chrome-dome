// Ultra-Readable Tactical HUD: Vitals, Minimap, Two-Row Action/Consumables Dock, Optic Scanner & Combat Feed

import { FACTIONS, getStandingLabel } from '../data/factions.js';
import { MISSION_TYPE_META } from '../data/world.js';
import { ABILITY_KEYS } from '../data/cybernetics.js';
import { getTileInfo } from '../world/tiles.js';
import { renderMinimap } from '../render/renderer.js';
import { getItemSpriteDataURL } from '../render/itemSprites.js';

let lastLeftTopHTML = '';
let lastLeftBotHTML = '';
let lastMinimapSig = '';
let lastHotbarHTML = '';
let lastConsHTML = '';
let lastFloorLootSig = '';
let lastLogSig = '';

function miniSpriteHTML(item, size = 18) {
  const src = getItemSpriteDataURL(item);
  if (!src) return '';
  return `<img class="pixel-sprite sprite-inline" src="${src}" width="${size}" height="${size}" alt="" />`;
}

export function renderHUD(game, controller) {
  const p = game.player;
  const sec = game.currentSector;
  if (!p || !sec) return;

  const badge = document.getElementById('sector-badge');
  if (badge) {
    if (sec.safe) {
      badge.textContent = sec.name;
      badge.style.borderLeftColor = 'var(--green)';
    } else {
      const hostilesLeft = sec.enemies.filter((e) => e.hp > 0 && game.isHostileToPlayer(e)).length;
      badge.textContent =
        hostilesLeft > 0
          ? `${sec.name} • ${hostilesLeft} HOSTILES`
          : `${sec.name} • FLOOR CLEAR`;
      badge.style.borderLeftColor = hostilesLeft > 0 ? 'var(--red)' : 'var(--green)';
    }
  }
  const clockEl = document.getElementById('city-clock');
  if (clockEl && game.getCityTime) {
    const t = game.getCityTime();
    clockEl.textContent = `DAY ${t.day} • ${t.clockStr} ${t.phase.label}`;
    clockEl.style.color = t.phase.color;
    clockEl.style.borderColor = t.phase.color;
  }
  const turnEl = document.getElementById('turn-counter');
  if (turnEl) turnEl.textContent = `T${game.turn}`;

  const lvlPing = document.getElementById('lvl-ping');
  if (lvlPing) {
    const pts = p.statPoints || 0;
    lvlPing.textContent = pts;
    lvlPing.classList.toggle('hidden', pts <= 0);
  }
  const cPing = document.getElementById('contract-ping');
  if (cPing) {
    const claimable = game.contracts.filter((c) => c.completed && !c.claimed).length;
    cPing.textContent = claimable;
    cPing.classList.toggle('hidden', claimable <= 0);
  }

  renderLeftPanel(game);
  renderActionDock(game, controller);
  renderFloorLootBanner(game, controller);
  renderCombatLog(game);
}

function renderFloorLootBanner(game, controller) {
  const el = document.getElementById('floor-loot-banner');
  if (!el) return;
  const items = game.getFloorItemsUnderPlayer();
  if (!items || items.length === 0) {
    if (lastFloorLootSig !== '') {
      lastFloorLootSig = '';
      el.classList.add('hidden');
      el.innerHTML = '';
    }
    return;
  }
  const sig = items.map((e) => e.item.uid || e.item.name).join('|');
  if (sig === lastFloorLootSig) return;
  lastFloorLootSig = sig;
  el.classList.remove('hidden');
  const shown = items.slice(0, 3);
  const more = items.length - shown.length;
  el.innerHTML = `
    <div class="loot-items">
      ${shown
        .map(
          (entry) =>
            `<span style="display:inline-flex;align-items:center;gap:4px;color:${entry.item.color || '#fff'}">${miniSpriteHTML(entry.item, 20)} ${entry.item.name}</span>`
        )
        .join('<span class="muted">•</span>')}
      ${more > 0 ? `<span class="muted">+${more} more</span>` : ''}
    </div>
    <button class="btn green sm" id="btn-grab-floor"><kbd>G</kbd> Grab All</button>
  `;
  document.getElementById('btn-grab-floor')?.addEventListener('click', () => {
    controller.triggerHotbarAction('pickup');
  });
}

function vitalBarHTML(label, cur, max, color, extra = '') {
  const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
  return `
    <div class="vital-row">
      <div class="vital-meta">
        <span class="vital-lbl">${label}</span>
        <span class="mono vital-num">${Math.round(cur)}<span class="muted">/${Math.round(max)}</span>${extra}</span>
      </div>
      <div class="vital-track">
        <div class="vital-fill" style="width:${pct}%;background:${color}"></div>
      </div>
    </div>
  `;
}

function renderLeftPanel(game) {
  const el = document.getElementById('left-panel');
  if (!el) return;
  const p = game.player;
  const av = game.getPlayerAV();
  const resPct = game.getPlayerResistance ? game.getPlayerResistance() : 0;
  const qn = game.getPlayerQuickness();
  const coolRate = game.getPlayerHeatCoolRate ? game.getPlayerHeatCoolRate() : 2;
  const xpPct = p.nextXp > 0 ? Math.max(0, Math.min(100, (p.xp / p.nextXp) * 100)) : 0;

  const hs = game.getPlayerHeatState ? game.getPlayerHeatState() : { tier: 'nominal', label: 'NOMINAL', color: '#f5b82e', overheated: false, inTorpor: false };
  const pills = [];
  if (p.statuses.sandevistan > 0) pills.push(`<span class="status-tag" style="color:var(--cyan)">SDV ${p.statuses.sandevistan}t</span>`);
  if (p.statuses.berserk > 0) pills.push(`<span class="status-tag" style="color:#ef4444">BRK ${p.statuses.berserk}t</span>`);
  if (p.statuses.ballisticLock > 0) pills.push(`<span class="status-tag" style="color:#94a3b8">LOCK ${p.statuses.ballisticLock}t</span>`);
  if (p.statuses.cloak > 0) pills.push(`<span class="status-tag" style="color:var(--purple)">CLK ${p.statuses.cloak}t</span>`);
  if (p.statuses.stim > 0) pills.push(`<span class="status-tag" style="color:var(--amber)">STIM ${p.statuses.stim}t</span>`);
  if (p.statuses.ping > 0) pills.push(`<span class="status-tag" style="color:var(--green)">PING ${p.statuses.ping}t</span>`);
  if (p.chronoAnchor) pills.push(`<span class="status-tag" style="color:var(--purple)">ANC ${p.chronoAnchor.turnsLeft}t</span>`);
  if (p.statuses.overheat > 0) pills.push(`<span class="status-tag pulse-danger" style="color:#ff1f44">OVERHEAT ${p.statuses.overheat}t</span>`);
  if (p.statuses.torpor > 0) pills.push(`<span class="status-tag pulse-danger" style="color:#fb923c">TORPOR ${p.statuses.torpor}t</span>`);
  if (p.statuses.bleed > 0) pills.push(`<span class="status-tag" style="color:var(--red)">BLD ${p.statuses.bleed}t</span>`);
  if (p.statuses.burn > 0) pills.push(`<span class="status-tag" style="color:var(--orange)">BRN ${p.statuses.burn}t</span>`);
  if (p.statuses.empStun > 0) pills.push(`<span class="status-tag" style="color:var(--sky)">EMP ${p.statuses.empStun}t</span>`);
  if (game.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) pills.push(`<span class="status-tag" style="color:var(--red)">RAGE</span>`);

  const mainW = game.getPrimaryMeleeWeapon();
  const rngW = p.equipment.ranged;

  // Create persistent left-panel container once so #minimap-canvas is NEVER destroyed & recreated!
  if (!document.getElementById('hud-left-top')) {
    el.innerHTML = `
      <div id="hud-left-top" style="display:contents"></div>
      <div class="hud-sec">
        <div class="sec-head">
          <span>RADAR</span>
          <span class="sec-sub mono" id="hud-radar-coords">${p.x},${p.y}</span>
        </div>
        <canvas id="minimap-canvas" width="224" height="148"></canvas>
      </div>
      <div id="hud-left-bot" style="display:contents"></div>
    `;
    lastLeftTopHTML = '';
    lastLeftBotHTML = '';
    lastMinimapSig = '';
  }

  const topHTML = `
    <div class="hud-sec">
      <div class="runner-head">
        <div style="min-width:0">
          <div class="runner-name">${p.name}</div>
          <div class="runner-sub">${p.archetypeName} • ${game.mode === 'classic' ? 'IRONMAN' : 'ROLEPLAY'}</div>
        </div>
        <span class="mono lvl-tag">LV.${p.level}</span>
      </div>
      <div class="xp-hairline" title="XP ${p.xp} / ${p.nextXp}">
        <div class="xp-hairline-fill" style="width:${xpPct}%"></div>
      </div>

      <div class="vitals-stack">
        ${vitalBarHTML('HP', p.hp, p.maxHp, '#ff3b5c')}
        ${p.maxShield > 0 ? vitalBarHTML('SHD', p.shield, p.maxShield, '#2ee6ff', game.hasCyber('reactive_shield') ? ` <span style="color:var(--sky)">[${p.capacitorCharge}]</span>` : '') : ''}
        ${vitalBarHTML('HEAT', p.heat, p.maxHeat, hs.color, hs.tier !== 'nominal' ? ` <span style="color:${hs.color};font-weight:800">[${hs.label}]</span>` : '')}
        ${vitalBarHTML('RAM', p.ram, p.maxRam, '#4ade80')}
      </div>

      ${pills.length ? `<div class="status-pills">${pills.join('')}</div>` : ''}
    </div>

    <div class="hud-sec">
      <div class="stat-ledger">
        <div class="stat-cell" title="Armor Value (mitigates enemy penetrations)"><span class="sl">AV</span><span class="sv">${av}</span></div>
        <div class="stat-cell" title="Toughness Damage Resistance (%)"><span class="sl">RES</span><span class="sv" style="color:var(--green)">${resPct}%</span></div>
        <div class="stat-cell" title="Quickness (scales with AGI & Cyberware)"><span class="sl">QN</span><span class="sv" style="color:var(--cyan)">${qn}</span></div>
        <div class="stat-cell" title="Heat Dissipation: fixed 2/s natural + installed Cyberware ONLY!"><span class="sl">COOL</span><span class="sv" style="color:var(--sky)">-${coolRate}/s</span></div>
      </div>
      <div class="res-ledger" style="grid-template-columns:1fr 1fr">
        <div class="res-cell"><span class="sl">€$</span><span class="sv" style="color:var(--green)">${p.eddies}</span></div>
        <div class="res-cell"><span class="sl">CELLS</span><span class="sv" style="color:var(--amber)">${p.ammo}</span></div>
      </div>
    </div>
  `;

  if (topHTML !== lastLeftTopHTML) {
    lastLeftTopHTML = topHTML;
    const topEl = document.getElementById('hud-left-top');
    if (topEl) topEl.innerHTML = topHTML;
  }

  const tracked = game.getTrackedMission ? game.getTrackedMission() : null;
  let missionCardHTML = '';
  if (tracked) {
    const meta = MISSION_TYPE_META[tracked.missionType] || MISSION_TYPE_META.kill;
    const loc = tracked.location || {};
    let directive = '';
    if (tracked.completed) {
      directive = `<span style="color:var(--green);font-weight:800">✓ READY TO CLAIM — Press [J]</span>`;
    } else if (game.currentWx !== loc.wx || game.currentWy !== loc.wy) {
      directive = `Travel to <strong style="color:var(--cyan)">${loc.districtName}</strong> (${loc.wx},${loc.wy}) via [M]`;
    } else if (game.currentDepth !== loc.depth) {
      directive = `Ride Elevator [E] to <strong style="color:var(--amber)">${loc.floorCode}</strong>`;
    } else {
      const tPos = game.getMissionTargetPosInSector ? game.getMissionTargetPosInSector(tracked) : null;
      if (tPos) {
        const dx = tPos.x - p.x;
        const dy = tPos.y - p.y;
        const dist = Math.round(Math.hypot(dx, dy));
        const ns = dy < -2 ? 'N' : dy > 2 ? 'S' : '';
        const ew = dx < -2 ? 'W' : dx > 2 ? 'E' : '';
        const dir = ns + ew || 'HERE';
        directive = `<strong style="color:${tPos.color}">${tPos.label}</strong> • ${dist}t ${dir}`;
      } else {
        directive = `Search ${loc.floorCode} for ${tracked.targetName}`;
      }
    }
    missionCardHTML = `
      <div class="hud-sec" style="border-left:2px solid ${meta.color};cursor:pointer" id="hud-mission-tracker" title="Click to open Missions [J]">
        <div class="sec-head">
          <span style="color:${meta.color}">${meta.icon} ${meta.label} OP</span>
          <span class="sec-sub mono" style="color:var(--green)">+${tracked.rewardEddies}€$</span>
        </div>
        <div style="font-size:12px;font-weight:800;color:#fff;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${tracked.targetName}</div>
        <div class="small muted" style="font-size:11px;margin-bottom:3px">${loc.districtName || 'Sprawl'} • ${loc.floorCode || 'FL-02'}</div>
        <div class="small" style="font-size:11px;color:var(--text-soft)">${directive}</div>
      </div>
    `;
  }

  const botHTML = `
    ${missionCardHTML}
    <div class="hud-sec">
      <div class="sec-head"><span>LOADOUT</span><span class="sec-sub mono">MS ${game.getPlayerMoveSpeed()}</span></div>
      <div class="weapon-strip">
        <div class="weapon-line">
          <div class="w-top">
            <span class="w-name" style="color:${mainW.color || '#fff'}">${miniSpriteHTML(mainW, 16)} ${mainW.name}</span>
            <span class="mono" style="font-size:11px;color:var(--cyan)">PV ${mainW.pv}</span>
          </div>
          <div class="w-stat">${mainW.damage} ${mainW.damageType}${mainW.knockback ? ` • KB ${mainW.knockback}` : ''}${mainW.shredAV ? ` • -${mainW.shredAV} AV` : ''}</div>
        </div>
        <div class="weapon-line">
          <div class="w-top">
            <span class="w-name" style="color:${rngW?.color || 'var(--muted)'}">${rngW ? miniSpriteHTML(rngW, 16) : '—'} ${rngW ? rngW.name : 'No Ranged'}</span>
            ${rngW ? `<span class="mono" style="font-size:11px;color:var(--amber)">PV ${rngW.pv}</span>` : ''}
          </div>
          <div class="w-stat">${rngW ? `${rngW.damage} • ${rngW.fireMode.toUpperCase()} • R${rngW.range}${rngW.knockback ? ` • KB ${rngW.knockback}` : ''}` : 'Equip in [I]'}</div>
        </div>
      </div>
    </div>
  `;

  if (botHTML !== lastLeftBotHTML) {
    lastLeftBotHTML = botHTML;
    const botEl = document.getElementById('hud-left-bot');
    if (botEl) {
      botEl.innerHTML = botHTML;
      document.getElementById('hud-mission-tracker')?.addEventListener('click', () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
      });
    }
  }

  const coordsEl = document.getElementById('hud-radar-coords');
  if (coordsEl) coordsEl.textContent = `${p.x},${p.y}`;

  const sec = game.currentSector;
  const mmSig = `${sec.key}|${p.x},${p.y}|${game.turn}|${sec.enemies.length}`;
  if (mmSig !== lastMinimapSig) {
    lastMinimapSig = mmSig;
    renderMinimap(document.getElementById('minimap-canvas'), game);
  }
}

function renderActionDock(game, controller) {
  const hotEl = document.getElementById('hotbar');
  const consEl = document.getElementById('consumables-bar');
  if (!hotEl || !consEl) return;

  const p = game.player;
  const abilities = game.getPlayerAbilities();
  const activeMode = controller.aimPreview?.ability?.id || controller.targeting?.id || null;
  const rngW = p.equipment.ranged;

  const mainW = game.getPrimaryMeleeWeapon();
  const dashCd = p.rtDashCd || 0;
  const overheated = game.isPlayerOverheated ? game.isPlayerOverheated() : false;
  const inTorpor = (p.statuses?.torpor || 0) > 0;
  let html = `
    <button class="hot-btn" data-action="fire" title="Left-Click on map to shoot toward your mouse cursor in real time">
      <div class="hb-top"><kbd>LMB</kbd><span class="mono" style="color:var(--amber)">${rngW ? `${rngW.ammoCost || 1} Cell` : '—'}</span></div>
      <div class="hb-name" style="color:var(--amber)">Shoot</div>
      <div class="hb-meta">${rngW ? `${rngW.fireMode.toUpperCase()} • ${p.ammo} Cells` : 'Melee Fallback'}</div>
    </button>
    <button class="hot-btn" data-action="slash" title="Right-Click on map to Slash or Gun-Fu Breach Kick toward cursor">
      <div class="hb-top"><kbd>RMB</kbd><span class="mono" style="color:var(--cyan)">${mainW.knockback ? `KB ${mainW.knockback}` : 'ARC'}</span></div>
      <div class="hb-name" style="color:var(--cyan)">${mainW.isBreachKick ? 'Breach Kick' : 'Slash'}</div>
      <div class="hb-meta">${mainW.name.slice(0, 16)}</div>
    </button>
    <button class="hot-btn ${dashCd > 0 || inTorpor ? 'on-cd' : ''}" data-action="dash" title="${inTorpor ? 'LOCKED BY TORPOR! Cool down to restore Dodge-Dash.' : game.hasCyber('thruster_legs') ? 'Thrust-Vector Dash [SPACE/SHIFT]: +55% rocket surge, +8 Heat per dash!' : 'Press SPACE or SHIFT to Dodge-Dash through enemy bullets (0 Heat)'}">
      <div class="hb-top"><kbd>SPC</kbd><span class="mono" style="color:${inTorpor ? '#ff4d2e' : dashCd > 0 ? 'var(--rose)' : game.hasCyber('thruster_legs') ? 'var(--orange)' : 'var(--sky)'}">${inTorpor ? 'TORPOR' : dashCd > 0 ? `${dashCd.toFixed(1)}s` : game.hasCyber('thruster_legs') ? '8H' : 'READY'}</span></div>
      <div class="hb-name" style="color:${inTorpor ? '#ff4d2e' : game.hasCyber('thruster_legs') ? 'var(--orange)' : 'var(--sky)'}">${game.hasCyber('thruster_legs') ? 'Thrust-Dash' : 'Dodge-Dash'}</div>
      <div class="hb-meta">${inTorpor ? 'Servos Locked' : game.hasCyber('thruster_legs') ? '+55% Boost • 8H' : 'i-Frames • Evade'}</div>
    </button>
  `;

  abilities.forEach((ab, idx) => {
    const keyLbl = ABILITY_KEYS[idx] || '•';
    const cd = p.cooldowns[ab.id] || 0;
    const isRewind = ab.id === 'chrono_anchor' && p.chronoAnchor;
    const isActive = activeMode === ab.id;
    const costParts = [];
    if (ab.ramCost) costParts.push(`${ab.ramCost}R`);
    if (ab.heatCost) costParts.push(`${ab.heatCost}H`);
    const dangerPop = overheated && (cd <= 0 || isRewind);
    const castHint = ab.targetMode === 'self'
      ? `[${keyLbl}] Instant Cast`
      : `Tap [${keyLbl}] cursor-cast • Hold [${keyLbl}] to aim`;
    const tipText = dangerPop
      ? `⚠ OVERHEATED! 25% CHANCE TO BLOW YOUR HEAD UP ON USE! — ${castHint} — ${ab.desc}`
      : `${castHint} — ${ab.desc}`;
    html += `
      <button class="hot-btn ${isActive ? 'active' : ''} ${cd > 0 && !isRewind ? 'on-cd' : ''} ${dangerPop ? 'overheat-danger' : ''}" data-ability="${ab.id}" title="${tipText}">
        <div class="hb-top"><kbd>${keyLbl}</kbd><span class="mono" style="color:${dangerPop ? '#ff1f44' : cd > 0 && !isRewind ? 'var(--rose)' : ab.color}">${dangerPop ? '☠ 25% POP' : isRewind ? 'REWIND!' : cd > 0 ? `${cd}s` : costParts.join(' ') || 'READY'}</span></div>
        <div class="hb-name" style="color:${dangerPop ? '#ff6b81' : ab.color}">${ab.icon} ${isRewind ? 'Rewind Time' : ab.name}</div>
        <div class="hb-meta">${dangerPop ? 'OVERHEAT RISK!' : ab.targetMode === 'self' ? 'Instant / Self' : ab.targetMode === 'cone' ? `Cone R${ab.range || 4}` : `Smart R${ab.range || 6}`}</div>
      </button>
    `;
  });

  html += `
    <button class="hot-btn" data-action="interact" title="Talk to NPC, Ride Tower Lift, Rescue/Bag VIP, Hack Terminal, or Open Stash [E]">
      <div class="hb-top"><kbd>E</kbd><span class="muted">Use</span></div>
      <div class="hb-name" style="color:var(--green)">Interact</div>
      <div class="hb-meta">Talk / Lift / Op</div>
    </button>
    <button class="hot-btn" data-action="rest" title="Out-of-combat Field Patch [H] (heals HP/Shield/RAM — heat dissipates only at natural/chrome rate)">
      <div class="hb-top"><kbd>H</kbd><span class="muted">Safe</span></div>
      <div class="hb-name" style="color:var(--sky)">Field Patch</div>
      <div class="hb-meta">Heal & Patch</div>
    </button>
  `;

  if (html !== lastHotbarHTML) {
    lastHotbarHTML = html;
    hotEl.innerHTML = html;
    hotEl.querySelectorAll('[data-ability]').forEach((btn) =>
      btn.addEventListener('click', () => controller.triggerAbility(btn.dataset.ability))
    );
    hotEl.querySelectorAll('[data-action]').forEach((btn) =>
      btn.addEventListener('click', () => controller.triggerHotbarAction(btn.dataset.action))
    );
  }

  // Quick-Consumables Belt (ultra-clean 1-row tactical belt)
  const consumables = p.inventory.filter((i) => i.kind === 'consumable');
  const consHTML =
    consumables.length === 0
      ? `<span class="cons-label">BELT</span><span class="muted" style="font-size:11px">Empty</span>`
      : `<span class="cons-label">BELT</span>` +
        consumables
          .map(
            (it) => `
          <button class="cons-pill" data-qcons="${it.uid}" title="${it.desc}${it.subtype === 'heal' ? ' [V]' : ''}">
            ${miniSpriteHTML(it, 15)}
            ${it.subtype === 'heal' ? `<kbd>V</kbd>` : ''}
            <span style="color:${it.color || '#fff'}">${it.name.replace(' Injector', '').replace(' Canister', '').replace(' Mk.II', '')}</span>
            <span class="cons-count">×${it.count || 1}</span>
          </button>
        `
          )
          .join('');

  if (consHTML !== lastConsHTML) {
    lastConsHTML = consHTML;
    consEl.innerHTML = consHTML;
    consEl.querySelectorAll('[data-qcons]').forEach((btn) =>
      btn.addEventListener('click', () => controller.quickUseConsumable(btn.dataset.qcons))
    );
  }
}

function renderCombatLog(game) {
  const el = document.getElementById('combat-log');
  if (!el) return;
  const last = game.log[game.log.length - 1];
  const sig = `${game.log.length}|${last ? `${last.turn}:${last.text}` : ''}`;
  if (sig === lastLogSig) return;
  lastLogSig = sig;
  const recent = game.log.slice(-55);
  el.innerHTML = recent
    .map(
      (entry) =>
        `<div class="log-entry log-${entry.type || 'info'}"><span class="log-turn">[${entry.turn}]</span>${entry.text}</div>`
    )
    .join('');
  el.scrollTop = el.scrollHeight;
}

export function renderInspector(game, tilePos) {
  const el = document.getElementById('inspector-body');
  if (!el) return;
  const sec = game.currentSector;
  if (!tilePos || tilePos.x < 0 || tilePos.x >= sec.width || tilePos.y < 0 || tilePos.y >= sec.height) {
    el.innerHTML = `Hover over any enemy, terminal, crate, or floor tile to scan stats. Click any tile to move or attack.`;
    return;
  }

  const idx = tilePos.y * sec.width + tilePos.x;
  if (!sec.explored[idx]) {
    el.innerHTML = `<span class="muted">Unexplored coordinates (${tilePos.x}, ${tilePos.y}).</span>`;
    return;
  }

  const vis = sec.visible[idx] === 1 || game.player.statuses.ping > 0;
  const actor = vis ? game.getActorAt(tilePos.x, tilePos.y, sec) : null;
  const items = vis ? sec.items.filter((i) => i.x === tilePos.x && i.y === tilePos.y) : [];
  const tile = sec.tiles[idx];
  const info = getTileInfo(tile);

  let html = '';
  if (actor && actor.isGuard) {
    html += `
      <div class="insp-title" style="color:${actor.color}">${actor.name} <span style="font-size:11px;color:${actor.cleared ? 'var(--green)' : 'var(--rose)'}">[${actor.cleared ? 'CLEARED' : 'BLOCKING DOOR'}]</span></div>
      <div class="small soft"><strong>${actor.title}</strong> • ${actor.factionLabel || 'Building Security'}</div>
      <div class="small" style="color:var(--cyan);margin-top:3px">Post: ${actor.buildingName || 'Building Entrance'}</div>
      <div class="small muted" style="margin-top:2px">${actor.cleared ? 'Stepped aside — front doors are open.' : 'Standing directly in front of the door — blocks entry!'}</div>
      <div class="small" style="margin-top:5px;color:var(--green)"><strong>Click, Bump, or press [E] nearby to Threaten or Bribe!</strong></div>
    `;
  } else if (actor && actor.missionRole === 'rescue') {
    html += `
      <div class="insp-title" style="color:#34d399">${actor.name} <span style="font-size:11px;color:#34d399">[RESCUE TARGET]</span></div>
      <div class="small soft"><strong>${actor.title}</strong></div>
      <div class="small" style="margin-top:5px;color:var(--green)"><strong>Step adjacent &amp; press [E] (or bump) to cut restraints and extract!</strong></div>
    `;
  } else if (actor && actor.isNpc) {
    html += `
      <div class="insp-title" style="color:${actor.color}">${actor.name} <span style="font-size:11px;color:${actor.openForBusiness ? 'var(--green)' : 'var(--amber)'}">[${actor.openForBusiness ? 'OPEN' : 'OFF-DUTY'}]</span></div>
      <div class="small soft"><strong>${actor.title}</strong></div>
      <div class="small" style="color:var(--cyan);margin-top:3px">Now: ${actor.activity}</div>
      ${actor.specialty ? `<div class="small muted" style="margin-top:2px">Specialty: ${actor.specialty}</div>` : ''}
      <div class="small muted">Hours: ${actor.openHoursText || 'Roaming'}</div>
      <div class="small" style="margin-top:5px;color:var(--green)"><strong>Bump, Click, or press [E] adjacent to Talk!</strong></div>
    `;
  } else if (actor && actor !== game.player) {
    const hostile = game.isHostileToPlayer(actor);
    const factionName = FACTIONS[actor.faction]?.name || actor.faction;
    const tagCol = actor.isAlly ? 'var(--green)' : hostile ? 'var(--rose)' : 'var(--amber)';
    const traits = [];
    if (actor.isRobotic) traits.push('Robotic (+35% EMP)');
    if (actor.hasCyberware) traits.push('Cyberware');
    if (actor.isBoss) traits.push('SECTOR BOSS');
    if (actor.missionRole === 'kill') traits.push('KILL TARGET');
    if (actor.missionRole === 'kidnap') traits.push(actor.subdued ? 'SUBDUED — [E] CAPTURE ALIVE!' : 'KIDNAP VIP (SUBDUE ≤35% HP / EMP)');

    const dist = Math.max(Math.abs(actor.x - game.player.x), Math.abs(actor.y - game.player.y));
    html += `
      <div class="insp-title" style="color:${actor.color}">${actor.name} <span style="font-size:11.5px;color:${tagCol}">[${actor.subdued ? 'SUBDUED' : actor.isAlly ? 'ALLY' : hostile ? 'HOSTILE' : 'NEUTRAL'}]</span></div>
      <div class="insp-stats">
        <span class="insp-tag" style="color:var(--rose)">HP ${actor.hp}/${actor.maxHp}</span>
        ${actor.maxShield ? `<span class="insp-tag" style="color:var(--sky)">SHD ${actor.shield}/${actor.maxShield}</span>` : ''}
        <span class="insp-tag">AV ${actor.getAV()}</span>
        <span class="insp-tag" style="color:var(--cyan)">QN ${actor.quickness}</span>
        <span class="insp-tag" style="color:var(--amber)">DIST ${dist}</span>
      </div>
      <div class="small soft"><strong>Weapon:</strong> ${actor.weapon?.name || 'None'} (${actor.weapon?.damage || ''} | PV ${actor.weapon?.pv || 0})</div>
      <div class="small muted">${factionName}${traits.length ? ` • ${traits.join(' • ')}` : ''}</div>
      <div class="small" style="margin-top:4px;color:var(--text-soft)">${actor.desc || ''}</div>
    `;
  } else if (actor === game.player) {
    html += `
      <div class="insp-title" style="color:var(--cyan)">${game.player.name} (You)</div>
      <div class="small soft">Standing on: <strong>${info.name}</strong> (${tilePos.x}, ${tilePos.y})</div>
      <div class="small muted">Press [E] to interact with underfoot lifts/pads or [G] to grab loot.</div>
    `;
  } else {
    html += `
      <div class="insp-title" style="color:#fff">${info.name}</div>
      <div class="small muted">Coordinates (${tilePos.x}, ${tilePos.y})${info.destructible ? ' • Destructible' : ''}${info.conductive ? ' • Conducts Electric/EMP!' : ''}${info.explosive ? ' • Shoot to Detonate!' : ''}</div>
    `;
  }

  if (items.length > 0) {
    html += `
      <div style="margin-top:8px;padding-top:6px;border-top:1px solid var(--border)">
        <strong style="color:var(--green)">Floor Loot [G]:</strong>
        ${items.map((i) => `<span style="color:${i.item.color};font-weight:700">${miniSpriteHTML(i.item, 16)} ${i.item.name}</span>`).join(', ')}
      </div>
    `;
  }

  el.innerHTML = html;
}
