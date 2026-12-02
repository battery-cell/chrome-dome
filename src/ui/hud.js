// Ultra-Readable Tactical HUD: Vitals, Minimap, Two-Row Action/Consumables Dock, Optic Scanner & Combat Feed

import { FACTIONS, getStandingLabel } from '../data/factions.js';
import { getTileInfo } from '../world/tiles.js';
import { renderMinimap } from '../render/renderer.js';
import { getItemSpriteDataURL } from '../render/itemSprites.js';

function miniSpriteHTML(item, size = 18) {
  const src = getItemSpriteDataURL(item);
  if (!src) return '';
  return `<img class="pixel-sprite sprite-inline" src="${src}" width="${size}" height="${size}" alt="" />`;
}

export function renderHUD(game, controller) {
  const p = game.player;
  const sec = game.currentSector;

  const badge = document.getElementById('sector-badge');
  if (badge) {
    badge.textContent = sec.safe ? sec.name : `${sec.name} • Tier ${sec.tier}`;
  }
  const turnEl = document.getElementById('turn-counter');
  if (turnEl) turnEl.textContent = `Turn ${game.turn}`;

  const lvlPing = document.getElementById('lvl-ping');
  if (lvlPing) {
    const pts = p.statPoints + p.skillPoints;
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
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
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
    <div class="vital-bar">
      <div class="vital-fill" style="width:${pct}%;background:${color}"></div>
      <div class="vital-text">
        <span>${label}</span>
        <span class="mono">${Math.round(cur)} / ${Math.round(max)}${extra}</span>
      </div>
    </div>
  `;
}

function renderLeftPanel(game) {
  const el = document.getElementById('left-panel');
  if (!el) return;
  const p = game.player;
  const av = game.getPlayerAV();
  const dv = game.getPlayerDV();
  const qn = game.getPlayerQuickness();
  const licUsed = game.getLicenseUsed();
  const licCap = game.getLicenseCap();

  const pills = [];
  if (p.statuses.sandevistan > 0) pills.push(`<span class="pill" style="color:#22d3ee">Sandevistan ${p.statuses.sandevistan}t</span>`);
  if (p.statuses.cloak > 0) pills.push(`<span class="pill" style="color:#c084fc">Cloaked ${p.statuses.cloak}t</span>`);
  if (p.statuses.stim > 0) pills.push(`<span class="pill" style="color:#fbbf24">Stim ${p.statuses.stim}t</span>`);
  if (p.statuses.ping > 0) pills.push(`<span class="pill" style="color:#34d399">Ping ${p.statuses.ping}t</span>`);
  if (p.chronoAnchor) pills.push(`<span class="pill" style="color:#c084fc">Anchor ${p.chronoAnchor.turnsLeft}t</span>`);
  if (p.statuses.overheat > 0) pills.push(`<span class="pill" style="color:#fb923c">Overheat ${p.statuses.overheat}t</span>`);
  if (p.statuses.bleed > 0) pills.push(`<span class="pill" style="color:#fb7185">Bleeding ${p.statuses.bleed}t</span>`);
  if (p.statuses.burn > 0) pills.push(`<span class="pill" style="color:#fb923c">Burning ${p.statuses.burn}t</span>`);
  if (p.statuses.empStun > 0) pills.push(`<span class="pill" style="color:#38bdf8">EMP Stun ${p.statuses.empStun}t</span>`);
  if (game.hasCyber('biomonitor') && p.hp <= p.maxHp * 0.5) pills.push(`<span class="pill" style="color:#fb7185">Blood Rage</span>`);

  const mainW = game.getPrimaryMeleeWeapon();
  const rngW = p.equipment.ranged;

  el.innerHTML = `
    <div class="panel-card">
      <div class="space-between" style="margin-bottom:6px">
        <div>
          <div style="font-size:16px;font-weight:800;color:#fff;line-height:1.2">${p.name}</div>
          <div class="muted small">${p.archetypeName} • ${game.mode === 'classic' ? 'Permadeath' : 'Roleplay'}</div>
        </div>
        <span class="mono" style="background:#101725;border:1px solid var(--amber);color:var(--amber);padding:3px 9px;border-radius:6px;font-weight:800;font-size:13px">LVL ${p.level}</span>
      </div>

      ${vitalBarHTML('HP', p.hp, p.maxHp, 'linear-gradient(90deg, #dc2626, #f43f5e)')}
      ${p.maxShield > 0 ? vitalBarHTML('Shield', p.shield, p.maxShield, 'linear-gradient(90deg, #0284c7, #38bdf8)', game.hasCyber('reactive_shield') ? ` • CAP ${p.capacitorCharge}` : '') : ''}
      ${vitalBarHTML('Heat', p.heat, p.maxHeat, p.heat > p.maxHeat * 0.75 ? '#ef4444' : 'linear-gradient(90deg, #d97706, #fb923c)')}
      ${vitalBarHTML('RAM', p.ram, p.maxRam, 'linear-gradient(90deg, #059669, #34d399)')}
      ${vitalBarHTML('XP', p.xp, p.nextXp, 'linear-gradient(90deg, #7c3aed, #c084fc)')}

      ${pills.length ? `<div class="status-pills">${pills.join('')}</div>` : ''}
    </div>

    <div class="panel-card">
      <div class="card-header">
        <span>COMBAT STATS</span>
        <span class="card-sub mono">MS ${game.getPlayerMoveSpeed()}</span>
      </div>
      <div class="telemetry-grid">
        <div class="tele-chip" title="Armor Value: resists enemy penetration"><span class="lbl">Armor (AV)</span><span class="val">${av}</span></div>
        <div class="tele-chip" title="Dodge Value: chance to evade attacks"><span class="lbl">Dodge (DV)</span><span class="val">${dv}</span></div>
        <div class="tele-chip" title="Quickness: 100 = normal speed, 200+ = multiple turns"><span class="lbl">Quickness</span><span class="val" style="color:var(--cyan)">${qn}</span></div>
        <div class="tele-chip" title="Cybernetic License Capacity used / max"><span class="lbl">Chrome Lic</span><span class="val" style="color:var(--amber)">${licUsed}/${licCap}</span></div>
      </div>
      <div class="currency-strip">
        <div class="cur-box"><div class="c-lbl">Eddies</div><div class="c-val" style="color:var(--green)">${p.eddies}€$</div></div>
        <div class="cur-box"><div class="c-lbl">Cells</div><div class="c-val" style="color:var(--amber)">${p.ammo}</div></div>
        <div class="cur-box"><div class="c-lbl">Bits</div><div class="c-val" style="color:var(--purple)">${p.bits}</div></div>
      </div>
    </div>

    <div class="panel-card minimap-wrap">
      <div class="card-header" style="margin-bottom:4px">
        <span>SECTOR RADAR</span>
        <span class="card-sub mono">(${p.x}, ${p.y})</span>
      </div>
      <canvas id="minimap-canvas" width="224" height="152"></canvas>
      <div class="minimap-legend">
        <span style="color:#fff">■ You</span>
        <span style="color:#f43f5e">■ Foe</span>
        <span style="color:#22d3ee">■ Lift/Pad</span>
        <span style="color:#fbbf24">■ Stash</span>
      </div>
    </div>

    <div class="panel-card">
      <div class="card-header"><span>ACTIVE WEAPONS</span></div>
      <div class="weapon-strip">
        <div class="weapon-line">
          <div class="w-top">
            <span class="w-name" style="color:${mainW.color || '#fff'}">${miniSpriteHTML(mainW, 18)} ${mainW.name}</span>
            <span class="mono small" style="color:var(--cyan)">PV ${mainW.pv}</span>
          </div>
          <div class="w-stat">${mainW.damage} ${mainW.damageType}${mainW.shredAV ? ` • Shred ${mainW.shredAV} AV` : ''}</div>
        </div>
        <div class="weapon-line">
          <div class="w-top">
            <span class="w-name" style="color:${rngW?.color || 'var(--muted)'}">${rngW ? miniSpriteHTML(rngW, 18) : '⌖'} ${rngW ? rngW.name : 'No Ranged Equipped'}</span>
            ${rngW ? `<span class="mono small" style="color:var(--amber)">PV ${rngW.pv}</span>` : ''}
          </div>
          <div class="w-stat">${rngW ? `${rngW.damage} • ${rngW.fireMode.toUpperCase()} • Rng ${rngW.range}` : 'Equip a firearm in Gear [I]'}</div>
        </div>
      </div>
    </div>
  `;

  renderMinimap(document.getElementById('minimap-canvas'), game);
}

function renderActionDock(game, controller) {
  const hotEl = document.getElementById('hotbar');
  const consEl = document.getElementById('consumables-bar');
  if (!hotEl || !consEl) return;

  const p = game.player;
  const abilities = game.getPlayerAbilities();
  const activeMode = controller.targeting?.id || null;
  const rngW = p.equipment.ranged;

  let html = `
    <button class="hot-btn ${activeMode === 'fire' ? 'active' : ''}" data-action="fire" title="Fire equipped ranged weapon [F]">
      <div class="hb-top"><kbd>F</kbd><span class="mono" style="color:var(--amber)">${rngW ? `${rngW.ammoCost || 1} Cell` : '—'}</span></div>
      <div class="hb-name" style="color:var(--amber)">Fire Ranged</div>
      <div class="hb-meta">${rngW ? `${rngW.fireMode.toUpperCase()} • Rng ${rngW.range}` : 'None equipped'}</div>
    </button>
  `;

  abilities.forEach((ab, idx) => {
    const keyNum = idx + 1;
    const cd = p.cooldowns[ab.id] || 0;
    const isRewind = ab.id === 'chrono_anchor' && p.chronoAnchor;
    const isActive = activeMode === ab.id;
    const costParts = [];
    if (ab.ramCost) costParts.push(`${ab.ramCost}R`);
    if (ab.heatCost) costParts.push(`${ab.heatCost}H`);
    html += `
      <button class="hot-btn ${isActive ? 'active' : ''} ${cd > 0 && !isRewind ? 'on-cd' : ''}" data-ability="${ab.id}" title="${ab.desc}">
        <div class="hb-top"><kbd>${keyNum}</kbd><span class="mono" style="color:${cd > 0 && !isRewind ? 'var(--rose)' : ab.color}">${isRewind ? 'REWIND!' : cd > 0 ? `CD ${cd}t` : costParts.join(' ') || 'READY'}</span></div>
        <div class="hb-name" style="color:${ab.color}">${ab.icon} ${isRewind ? 'Rewind Time' : ab.name}</div>
        <div class="hb-meta">${ab.targetMode === 'self' ? 'Instant / Self' : `Range ${ab.range || 6}`}</div>
      </button>
    `;
  });

  html += `
    <button class="hot-btn" data-action="interact" title="Hack Terminal, Open Stash, Use Stairs, or Talk at Hub [E]">
      <div class="hb-top"><kbd>E</kbd><span class="muted">Use</span></div>
      <div class="hb-name" style="color:var(--green)">Interact</div>
      <div class="hb-meta">Hack / Loot / Lift</div>
    </button>
    <button class="hot-btn" data-action="rest" title="Out-of-combat Rest: restores up to 75% HP, full Shield/RAM & 0 Heat [R]">
      <div class="hb-top"><kbd>R</kbd><span class="muted">Safe</span></div>
      <div class="hb-name" style="color:var(--sky)">Rest & Patch</div>
      <div class="hb-meta">Heal & Cool (6t)</div>
    </button>
    <button class="hot-btn" data-action="autoexplore" title="Auto-Explore sector and grab loot until hostiles appear [O]">
      <div class="hb-top"><kbd>O</kbd><span class="muted">Auto</span></div>
      <div class="hb-name">Explore</div>
      <div class="hb-meta">Auto-Scout</div>
    </button>
  `;

  hotEl.innerHTML = html;
  hotEl.querySelectorAll('[data-ability]').forEach((btn) =>
    btn.addEventListener('click', () => controller.triggerAbility(btn.dataset.ability))
  );
  hotEl.querySelectorAll('[data-action]').forEach((btn) =>
    btn.addEventListener('click', () => controller.triggerHotbarAction(btn.dataset.action))
  );

  // Quick-Consumables Belt (1-click heals, coolant, stims, grenades right from HUD!)
  const consumables = p.inventory.filter((i) => i.kind === 'consumable');
  if (consumables.length === 0) {
    consEl.innerHTML = `<span class="cons-label">QUICK BELT:</span><span class="muted small">No consumables in backpack — grab loot stashes or visit Kestrel Arms in Rust Market.</span>`;
  } else {
    consEl.innerHTML =
      `<span class="cons-label">QUICK BELT:</span>` +
      consumables
        .map(
          (it) => `
          <button class="cons-pill" data-qcons="${it.uid}" title="${it.desc}${it.subtype === 'heal' ? ' [Shortcut: V]' : ''}">
            ${miniSpriteHTML(it, 18)}
            ${it.subtype === 'heal' ? `<kbd>V</kbd>` : ''}
            <span style="color:${it.color || '#fff'}">${it.name.replace(' Injector', '').replace(' Canister', '')}</span>
            <span class="cons-count">×${it.count || 1}</span>
          </button>
        `
        )
        .join('');

    consEl.querySelectorAll('[data-qcons]').forEach((btn) =>
      btn.addEventListener('click', () => controller.quickUseConsumable(btn.dataset.qcons))
    );
  }
}

function renderCombatLog(game) {
  const el = document.getElementById('combat-log');
  if (!el) return;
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
  if (actor && actor !== game.player) {
    const hostile = game.isHostileToPlayer(actor);
    const factionName = FACTIONS[actor.faction]?.name || actor.faction;
    const tagCol = actor.isAlly ? 'var(--green)' : hostile ? 'var(--rose)' : 'var(--amber)';
    const traits = [];
    if (actor.isRobotic) traits.push('Robotic (+35% EMP)');
    if (actor.hasCyberware) traits.push('Cyberware');
    if (actor.isBoss) traits.push('SECTOR BOSS');

    const dist = Math.max(Math.abs(actor.x - game.player.x), Math.abs(actor.y - game.player.y));
    html += `
      <div class="insp-title" style="color:${actor.color}">${actor.name} <span style="font-size:11.5px;color:${tagCol}">[${actor.isAlly ? 'ALLY' : hostile ? 'HOSTILE' : 'NEUTRAL'}]</span></div>
      <div class="insp-stats">
        <span class="insp-tag" style="color:var(--rose)">HP ${actor.hp}/${actor.maxHp}</span>
        ${actor.maxShield ? `<span class="insp-tag" style="color:var(--sky)">SHD ${actor.shield}/${actor.maxShield}</span>` : ''}
        <span class="insp-tag">AV ${actor.getAV()}</span>
        <span class="insp-tag">DV ${actor.getDV()}</span>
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
