// Textured 2.5D Renderer + Full Attack Animation, Projectile, Recoil, Hit-Flash & Pixel Particle Engine

import { BIOMES } from '../data/world.js';
import { TILES, getTileInfo } from '../world/tiles.js';
import { drawTile, drawPlayerSprite, drawEnemySprite, drawNpcSprite, drawFloorItem } from './sprites.js';
import { bresenhamLine } from '../engine/fov.js';
import { findPath } from '../engine/pathfinding.js';

export const DEFAULT_TILE_SIZE = 38;

export class CanvasRenderer {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audio;
    this.tileSize = DEFAULT_TILE_SIZE;
    this.camX = 0;
    this.camY = 0;
    this.camInit = false;
    this.shake = 0;

    // Per-actor animation state: id -> { lunges[], recoils[], slide, flashLife, flashMax, flashColor }
    this.actorAnims = new Map();

    // Active combat VFX lists
    this.beams = [];
    this.slashArcs = [];
    this.projectiles = [];
    this.muzzleFlashes = [];
    this.shockwaves = [];
    this.particles = [];
    this.goreParticles = [];
    this.floatTexts = [];

    this.hoverTile = null;
    this.aimWorld = null;
    this.targeting = null;
    this.cachedPathKey = '';
    this.cachedPath = null;
  }

  getActorAnim(id) {
    let a = this.actorAnims.get(id);
    if (!a) {
      a = { lunges: [], recoils: [], slide: null, flashLife: 0, flashMax: 0.14, flashColor: '#ffffff' };
      this.actorAnims.set(id, a);
    }
    return a;
  }

  adjustZoom(delta) {
    this.tileSize = Math.max(26, Math.min(52, this.tileSize + delta));
    return this.tileSize;
  }

  setTileSize(size) {
    if (Number.isFinite(size)) {
      this.tileSize = Math.max(26, Math.min(52, Math.round(size)));
    }
    return this.tileSize;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = window.devicePixelRatio || 1;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = w;
    this.viewH = h;
  }

  spawnParticles(tileX, tileY, count, color, dirAngle = null, spread = Math.PI * 2, speed = 2.6) {
    for (let i = 0; i < count; i++) {
      const ang = dirAngle !== null ? dirAngle + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.95);
      const life = 0.22 + Math.random() * 0.28;
      this.particles.push({
        x: tileX + 0.5 + (Math.random() - 0.5) * 0.2,
        y: tileY + 0.5 + (Math.random() - 0.5) * 0.2,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 2.5,
        color: i % 3 === 0 ? '#ffffff' : color,
        life,
        maxLife: life,
      });
    }
  }

  spawnGoreBurst(ev) {
    const isRobo = !!ev.isRobotic;
    const isHead = !!ev.headExplode;
    const intensity = ev.intensity || 'light';
    const count = isHead ? 54 : intensity === 'extreme' ? 32 : intensity === 'death' ? 22 : intensity === 'heavy' ? 14 : 7;
    const bloodCols = ['#5c0714', '#88081a', '#b91c1c', '#dc143c', '#ef4444'];
    const oilCols = ['#0b1120', '#1e293b', '#38bdf8', '#f59e0b'];
    const palette = isRobo ? oilCols : bloodCols;
    const hasDir = ev.dirAngle !== null && ev.dirAngle !== undefined && !isHead;

    for (let i = 0; i < count; i++) {
      const ang = hasDir
        ? ev.dirAngle + (Math.random() - 0.5) * (intensity === 'heavy' ? 1.4 : 1.15)
        : Math.random() * Math.PI * 2;
      const baseSpd = isHead ? 4.8 : intensity === 'extreme' ? 3.9 : intensity === 'death' ? 3.2 : 2.5;
      const spd = baseSpd * (0.35 + Math.random() * 1.05);
      const isBone = !isRobo && (isHead ? i < 10 : intensity === 'extreme' ? i < 4 : i === 0 && intensity === 'death');
      const isChrome = isHead && i >= 10 && i < 16;
      const life = (isHead ? 0.52 : 0.32) + Math.random() * 0.36;

      this.goreParticles.push({
        x: ev.x + 0.5 + (Math.random() - 0.5) * 0.22,
        y: ev.y + 0.5 + (Math.random() - 0.5) * 0.22,
        z: isHead ? 0.45 + Math.random() * 0.2 : 0.18 + Math.random() * 0.18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: (isHead ? 4.2 : 2.4) * (0.5 + Math.random() * 0.9),
        size: isBone ? 3.4 + Math.random() * 2.2 : isChrome ? 3.0 + Math.random() * 1.8 : 2.4 + Math.random() * (isHead ? 4.2 : 2.8),
        color: isBone ? '#f1f5f9' : isChrome ? '#fb923c' : palette[i % palette.length],
        life,
        maxLife: life,
        bounced: false,
      });
    }
    // Keep gore particles bounded
    if (this.goreParticles.length > 220) {
      this.goreParticles.splice(0, this.goreParticles.length - 220);
    }
  }

  ingestEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'sound':
          if (this.audio) this.audio.play(ev.name, ev.delay || 0);
          break;

        case 'shake':
          this.shake = Math.min(5.5, this.shake + (ev.amount || 2.2) * 0.72);
          break;

        case 'slide': {
          const anim = this.getActorAnim(ev.actorId);
          anim.slide = {
            dx: ev.fromX - ev.toX,
            dy: ev.fromY - ev.toY,
            t: 0,
            dur: ev.duration || 0.1,
            arc: !!ev.arc,
          };
          break;
        }

        case 'meleeAnim': {
          const dx = ev.toX - ev.fromX;
          const dy = ev.toY - ev.fromY;
          const len = Math.hypot(dx, dy) || 1;
          const nx = dx / len;
          const ny = dy / len;
          const angle = Math.atan2(dy, dx);
          const delay = ev.delay || 0;

          // Attacker lunge forward toward target!
          const atkAnim = this.getActorAnim(ev.attackerId);
          atkAnim.lunges.push({ dx: nx * 0.48, dy: ny * 0.48, t: -delay, dur: 0.18 });

          // Sweeping weapon slash arc!
          this.slashArcs.push({
            x: ev.toX,
            y: ev.toY,
            angle,
            color: ev.color || '#22d3ee',
            crit: !!ev.crit,
            style: ev.style || 'slash',
            t: -delay,
            dur: ev.crit ? 0.26 : 0.2,
          });

          if (ev.hit) {
            this.spawnParticles(ev.toX, ev.toY, ev.crit ? 16 : 9, ev.color || '#22d3ee', angle, 1.3, ev.crit ? 3.8 : 2.6);
          }
          break;
        }

        case 'rangedAnim': {
          const dx = ev.x2 - ev.x1;
          const dy = ev.y2 - ev.y1;
          const len = Math.hypot(dx, dy) || 1;
          const nx = dx / len;
          const ny = dy / len;
          const angle = Math.atan2(dy, dx);

          // Shooter weapon recoil kickback!
          if (ev.attackerId) {
            const shooterAnim = this.getActorAnim(ev.attackerId);
            shooterAnim.recoils.push({ dx: -nx * 0.2, dy: -ny * 0.2, t: 0, dur: 0.13 });
          }

          // Bright muzzle flash!
          this.muzzleFlashes.push({
            x: ev.x1 + nx * 0.42,
            y: ev.y1 + ny * 0.42,
            color: ev.color || '#fbbf24',
            life: 0.1,
            maxLife: 0.1,
          });

          if (ev.fireMode === 'rt_muzzle' || ev.fireMode === 'pierce_muzzle') {
            break;
          } else if (ev.fireMode === 'cone') {
            // Flechette shotgun fan of 7 rapid tracers!
            for (let p = -3; p <= 3; p++) {
              const a = angle + p * 0.14;
              const dist = Math.min(5.2, Math.max(2.6, len + (Math.random() - 0.5) * 0.8));
              this.projectiles.push({
                x1: ev.x1,
                y1: ev.y1,
                x2: ev.x1 + Math.cos(a) * dist,
                y2: ev.y1 + Math.sin(a) * dist,
                color: ev.color || '#fb923c',
                curved: false,
                t: -Math.random() * 0.03,
                dur: 0.13,
                sparked: false,
              });
            }
          } else if (ev.fireMode === 'pierce') {
            // High-energy Gauss Railgun / Neural Lance beam + shock rings!
            this.beams.push({
              x1: ev.x1,
              y1: ev.y1,
              x2: ev.x2,
              y2: ev.y2,
              color: ev.color || '#22d3ee',
              thick: true,
              life: 0.3,
              maxLife: 0.3,
            });
            this.spawnParticles(ev.x2, ev.y2, 14, ev.color || '#22d3ee', angle, 1.4, 3.4);
          } else if (ev.fireMode === 'hack' || ev.damageType === 'electric') {
            // Jagged crackling lightning / data-spike bolt!
            this.beams.push({
              x1: ev.x1,
              y1: ev.y1,
              x2: ev.x2,
              y2: ev.y2,
              color: ev.color || '#38bdf8',
              jagged: true,
              life: 0.24,
              maxLife: 0.24,
            });
            this.spawnParticles(ev.x2, ev.y2, 10, ev.color || '#38bdf8');
          } else {
            // Single / Burst / Smart-Link travelling projectile bolts!
            const count = ev.shots || 1;
            const travelDur = Math.max(0.11, Math.min(0.22, len * 0.026));
            for (let s = 0; s < count; s++) {
              this.projectiles.push({
                x1: ev.x1,
                y1: ev.y1,
                x2: ev.x2 + (count > 1 ? (Math.random() - 0.5) * 0.18 : 0),
                y2: ev.y2 + (count > 1 ? (Math.random() - 0.5) * 0.18 : 0),
                color: ev.color || '#fbbf24',
                curved: !!ev.curved,
                t: -s * 0.055,
                dur: travelDur,
                sparked: false,
              });
            }
          }
          break;
        }

        case 'hitFlash': {
          const anim = this.getActorAnim(ev.actorId);
          anim.flashLife = ev.heavy ? 0.18 : 0.13;
          anim.flashMax = anim.flashLife;
          anim.flashColor = ev.color || '#ffffff';

          const dx = ev.toX - ev.fromX;
          const dy = ev.toY - ev.fromY;
          const len = Math.hypot(dx, dy) || 1;
          const mag = ev.heavy ? 0.32 : 0.2;
          anim.recoils.push({ dx: (dx / len) * mag, dy: (dy / len) * mag, t: 0, dur: 0.15 });
          break;
        }

        case 'deathBurst': {
          this.spawnParticles(ev.x, ev.y, 22, ev.color || '#f43f5e', null, Math.PI * 2, 3.6);
          this.shockwaves.push({ x: ev.x, y: ev.y, radius: 0.8, color: ev.color || '#f43f5e', life: 0.24, maxLife: 0.24, fill: false });
          break;
        }

        case 'goreBurst': {
          this.spawnGoreBurst(ev);
          break;
        }

        case 'impactBurst': {
          this.spawnParticles(ev.x, ev.y, ev.count || 14, ev.color || '#cbd5e1', null, Math.PI * 2, ev.speed || 3.4);
          break;
        }

        case 'beam':
          this.beams.push({ ...ev, life: 0.24, maxLife: 0.24 });
          break;

        case 'slash':
          this.slashArcs.push({ x: ev.x, y: ev.y, angle: -Math.PI / 4, color: ev.color || '#22d3ee', style: 'slash', t: 0, dur: 0.2 });
          break;

        case 'shockwave':
        case 'explosion':
          this.shockwaves.push({ ...ev, life: 0.36, maxLife: 0.36, fill: ev.type === 'explosion' });
          if (ev.type === 'explosion') {
            this.spawnParticles(ev.x, ev.y, 26, ev.color || '#fb923c', null, Math.PI * 2, 4.5);
          }
          break;

        case 'floatText':
          this.floatTexts.push({ ...ev, life: 1.05, maxLife: 1.05, oy: 0 });
          break;
      }
    }
  }

  updateActorAnims(dt) {
    for (const [id, anim] of this.actorAnims.entries()) {
      if (anim.flashLife > 0) anim.flashLife = Math.max(0, anim.flashLife - dt);

      if (anim.slide) {
        anim.slide.t += dt;
        if (anim.slide.t >= anim.slide.dur) anim.slide = null;
      }

      for (let i = anim.lunges.length - 1; i >= 0; i--) {
        anim.lunges[i].t += dt;
        if (anim.lunges[i].t >= anim.lunges[i].dur) anim.lunges.splice(i, 1);
      }

      for (let i = anim.recoils.length - 1; i >= 0; i--) {
        anim.recoils[i].t += dt;
        if (anim.recoils[i].t >= anim.recoils[i].dur) anim.recoils.splice(i, 1);
      }

      if (!anim.slide && anim.lunges.length === 0 && anim.recoils.length === 0 && anim.flashLife <= 0 && id !== 'player') {
        this.actorAnims.delete(id);
      }
    }
  }

  getActorVisualOffset(id, ts) {
    const anim = this.actorAnims.get(id);
    if (!anim) return { ox: 0, oy: 0, flash: 0, flashColor: '#ffffff' };

    let ox = 0;
    let oy = 0;

    if (anim.slide) {
      const p = Math.max(0, Math.min(1, anim.slide.t / anim.slide.dur));
      const ease = 1 - Math.pow(1 - p, 2);
      ox += anim.slide.dx * (1 - ease) * ts;
      oy += anim.slide.dy * (1 - ease) * ts;
      if (anim.slide.arc) {
        oy -= Math.sin(p * Math.PI) * (ts * 0.6);
      }
    }

    for (const l of anim.lunges) {
      if (l.t < 0) continue;
      const p = Math.min(1, l.t / l.dur);
      // Fast snap-forward peak at p=0.35, smooth return to 0!
      const curve = p < 0.35 ? Math.sin((p / 0.35) * (Math.PI / 2)) : Math.cos(((p - 0.35) / 0.65) * (Math.PI / 2));
      ox += l.dx * curve * ts;
      oy += l.dy * curve * ts;
    }

    for (const r of anim.recoils) {
      if (r.t < 0) continue;
      const p = Math.min(1, r.t / r.dur);
      const curve = Math.sin(p * Math.PI);
      ox += r.dx * curve * ts;
      oy += r.dy * curve * ts;
    }

    const flash = anim.flashMax > 0 ? anim.flashLife / anim.flashMax : 0;
    return { ox, oy, flash, flashColor: anim.flashColor };
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ts = this.tileSize > 0 ? this.tileSize : DEFAULT_TILE_SIZE;
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const x = (sx + (Number.isFinite(this.camX) ? this.camX : 0)) / ts;
    const y = (sy + (Number.isFinite(this.camY) ? this.camY : 0)) / ts;
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    };
  }

  screenToTile(clientX, clientY) {
    const w = this.screenToWorld(clientX, clientY);
    return { x: Math.floor(w.x), y: Math.floor(w.y) };
  }

  drawCornerBracket(ctx, px, py, s, color, pad = 2, len = 8, width = 2.4) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(px + pad, py + pad + len);
    ctx.lineTo(px + pad, py + pad);
    ctx.lineTo(px + pad + len, py + pad);
    ctx.moveTo(px + s - pad - len, py + pad);
    ctx.lineTo(px + s - pad, py + pad);
    ctx.lineTo(px + s - pad, py + pad + len);
    ctx.moveTo(px + s - pad, py + s - pad - len);
    ctx.lineTo(px + s - pad, py + s - pad);
    ctx.lineTo(px + s - pad - len, py + s - pad);
    ctx.moveTo(px + pad + len, py + s - pad);
    ctx.lineTo(px + pad, py + s - pad);
    ctx.lineTo(px + pad, py + s - pad - len);
    ctx.stroke();
  }

  drawMicroTag(ctx, cx, bottomY, text, color) {
    ctx.font = '800 9.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 8;
    ctx.fillStyle = 'rgba(7, 10, 17, 0.9)';
    ctx.fillRect(cx - w / 2, bottomY - 7, w, 13);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - w / 2, bottomY - 7, w, 13);
    ctx.fillStyle = color;
    ctx.fillText(text, cx, bottomY);
  }

  render(game, dt = 0.016, timeSec = 0) {
    if (!this.viewW || !this.viewH) this.resize();
    this.updateActorAnims(dt);

    const ctx = this.ctx;
    const sec = game.currentSector;
    const biome = BIOMES[sec.biomeId] || BIOMES.slums;
    const ts = this.tileSize;

    const pfx = Number.isFinite(game.player.fx) ? game.player.fx : game.player.x + 0.5;
    const pfy = Number.isFinite(game.player.fy) ? game.player.fy : game.player.y + 0.5;
    // Slight subtle camera look-ahead toward mouse aim (Hotline Miami feel!)
    const lookX = !sec.safe && this.aimWorld ? Math.max(-2.2, Math.min(2.2, (this.aimWorld.x - pfx) * 0.22)) : 0;
    const lookY = !sec.safe && this.aimWorld ? Math.max(-1.6, Math.min(1.6, (this.aimWorld.y - pfy) * 0.22)) : 0;
    const targetCamX = (pfx + lookX) * ts - this.viewW / 2;
    const targetCamY = (pfy + lookY) * ts - this.viewH / 2;
    if (!this.camInit) {
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.camInit = true;
    } else {
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 12);
      this.camY += (targetCamY - this.camY) * Math.min(1, dt * 12);
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shake > 0.12) {
      shakeX = (Math.random() - 0.5) * this.shake * 1.45;
      shakeY = (Math.random() - 0.5) * this.shake * 1.45;
      this.shake *= Math.pow(0.004, dt);
    } else {
      this.shake = 0;
    }
    // Subtle rhythmic elevator traction vibration while waiting inside the moving cab!
    const elevState = game.elevatorState || null;
    if (elevState && elevState.phase === 'traveling') {
      shakeX += Math.sin(timeSec * 46) * 0.75;
      shakeY += Math.cos(timeSec * 58) * 1.05;
    }

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070a11';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    try {
    ctx.translate(Math.round(-this.camX + shakeX), Math.round(-this.camY + shakeY));

    const startX = Math.max(0, Math.floor(this.camX / ts) - 1);
    const endX = Math.min(sec.width - 1, Math.ceil((this.camX + this.viewW) / ts) + 1);
    const startY = Math.max(0, Math.floor(this.camY / ts) - 1);
    const endY = Math.min(sec.height - 1, Math.ceil((this.camY + this.viewH) / ts) + 1);

    const tileAt = (x, y) => {
      if (x < 0 || x >= sec.width || y < 0 || y >= sec.height) return TILES.WALL_NEON;
      return sec.tiles[y * sec.width + x];
    };

    const interactiveTags = [];

    // 1. Textured 2.5D Tiles + Fog of War
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const idx = y * sec.width + x;
        if (!sec.explored[idx]) continue;
        const vis = sec.visible[idx] === 1;
        const t = sec.tiles[idx];
        const px = x * ts;
        const py = y * ts;
        const neighbors = {
          n: tileAt(x, y - 1),
          s: tileAt(x, y + 1),
          w: tileAt(x - 1, y),
          e: tileAt(x + 1, y),
        };
        const tileMeta =
          t === TILES.ELEVATOR_DOOR && elevState && elevState.cabBounds && x === elevState.cabBounds.doorX && y === elevState.cabBounds.doorY
            ? { doorOpen: elevState.doorOpenAmount }
            : null;
        drawTile(ctx, t, px, py, ts, biome, timeSec, neighbors, x, y, tileMeta);

        if (!vis) {
          ctx.fillStyle = 'rgba(7, 11, 20, 0.56)';
          ctx.fillRect(px, py, ts, ts);
        } else {
          if (t === TILES.TERMINAL) interactiveTags.push({ x, y, text: 'HACK [E]', color: '#34d399' });
          else if (t === TILES.CHEST) interactiveTags.push({ x, y, text: 'LOOT [E]', color: '#fbbf24' });
          else if (t === TILES.ELEVATOR_PANEL) interactiveTags.push({ x, y, text: 'FLOORS [E]', color: '#22d3ee' });
          else if (t === TILES.STAIRS_DOWN) interactiveTags.push({ x, y, text: sec.depth === 1 ? (sec.biomeId === 'hub' ? 'UNDERCITY [E]' : 'BREACH [E]') : 'ASCEND [E]', color: '#22d3ee' });
          else if (t === TILES.STAIRS_UP) interactiveTags.push({ x, y, text: sec.depth === 2 ? 'STREET [E]' : 'DOWN [E]', color: '#34d399' });
          else if (t === TILES.TRANSIT_PAD && !sec.safe) interactiveTags.push({ x, y, text: 'MAP', color: '#22d3ee' });
        }
      }
    }

    // 2b. Persistent Floor Gore Splatters (Blood pools, arterial spray streaks, gibs, skull shards & robot oil!)
    if (sec.gore && sec.gore.length > 0) {
      this.renderGoreDecals(ctx, sec, ts, startX, endX, startY, endY);
    }

    // 3. Hub Signage Pills
    if (sec.props && sec.props.length > 0) {
      ctx.font = '800 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const prop of sec.props) {
        const px = prop.x * ts + ts / 2;
        const py = prop.y * ts + ts / 2;
        const w = ctx.measureText(prop.label).width + 18;
        ctx.fillStyle = 'rgba(11, 15, 24, 0.94)';
        ctx.fillRect(px - w / 2, py - 12, w, 24);
        ctx.strokeStyle = prop.color;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px - w / 2, py - 12, w, 24);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(prop.label, px, py + 0.5);
      }
    }

    // 4. Interactive Tile Micro-Tags
    for (const tag of interactiveTags) {
      this.drawMicroTag(ctx, tag.x * ts + ts / 2, tag.y * ts + ts - 1, tag.text, tag.color);
    }

    // 5. Chrono-Tether Anchor
    if (game.player.chronoAnchor && game.player.chronoAnchor.sectorKey === sec.key) {
      const anc = game.player.chronoAnchor;
      const ax = anc.x * ts + ts / 2;
      const ay = anc.y * ts + ts / 2;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ax, ay, 14 + Math.sin(timeSec * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
      this.drawMicroTag(ctx, ax, anc.y * ts + ts + 2, 'ANCHOR', '#c084fc');
    }

    // 6. Floor Loot (miniature real item sprites!)
    for (const entry of sec.items) {
      const idx = entry.y * sec.width + entry.x;
      if (!sec.explored[idx]) continue;
      if (!sec.visible[idx] && !(game.player.statuses.ping > 0)) continue;
      drawFloorItem(ctx, entry.item, entry.x * ts, entry.y * ts, ts, timeSec);
    }

    // 7. Sandevistan Afterimages
    for (const ghost of game.afterimages) {
      ctx.save();
      ctx.globalAlpha = ghost.alpha * 0.65;
      ctx.fillStyle = ghost.color || '#22d3ee';
      ctx.fillRect(ghost.x * ts + 8, ghost.y * ts + 5, ts - 16, ts - 10);
      ctx.restore();
    }

    // 8. Enemies & Allies (smooth continuous float coords + Lunge, Recoil, Slide & Hit-Flash!)
    for (const en of sec.enemies) {
      if (en.hp <= 0) continue;
      const idx = en.y * sec.width + en.x;
      const visible = sec.visible[idx] === 1 || en.isAlly || game.player.statuses.ping > 0;
      if (!visible) continue;
      const vOff = this.getActorVisualOffset(en.uid, ts);
      const ex = (Number.isFinite(en.fx) ? en.fx - 0.5 : en.x) * ts + vOff.ox;
      const ey = (Number.isFinite(en.fy) ? en.fy - 0.5 : en.y) * ts + vOff.oy;
      drawEnemySprite(ctx, en, ex, ey, ts, timeSec, vOff.flash, vOff.flashColor);
    }

    // 8b. Living Scheduled City NPCs (Vendors, Ripperdocs, Fixers, Citizens!)
    if (sec.npcs && sec.npcs.length > 0) {
      for (const npc of sec.npcs) {
        const idx = npc.y * sec.width + npc.x;
        const visible = sec.visible[idx] === 1 || sec.safe || game.player.statuses.ping > 0;
        if (!visible) continue;
        const vOff = this.getActorVisualOffset(npc.uid, ts);
        const nx = (Number.isFinite(npc.fx) ? npc.fx - 0.5 : npc.x) * ts + vOff.ox;
        const ny = (Number.isFinite(npc.fy) ? npc.fy - 0.5 : npc.y) * ts + vOff.oy;
        drawNpcSprite(ctx, npc, nx, ny, ts, timeSec);
      }
    }

    // 8c. Mission Target Beacons (pulsing reticle ring + tag for Rescue/Steal/Kill/Kidnap on this floor!)
    if (game.getActiveMissionsForFloor && game.getMissionTargetPosInSector) {
      const floorMissions = game.getActiveMissionsForFloor(sec.wx, sec.wy, sec.depth);
      for (const m of floorMissions) {
        const pos = game.getMissionTargetPosInSector(m, sec);
        if (!pos) continue;
        const cx = pos.fx * ts;
        const cy = pos.fy * ts;
        const pulse = 1 + 0.14 * Math.sin(timeSec * 6.5);
        ctx.save();
        ctx.strokeStyle = pos.color;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, ts * 0.56 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        this.drawMicroTag(ctx, cx, (pos.fy - 0.65) * ts, pos.label, pos.color);
        ctx.restore();
      }
    }

    // 9. Player (smooth continuous float coords + Lunge, Recoil, Jump-Arc & Hit-Flash!)
    const pOff = this.getActorVisualOffset('player', ts);
    const pDrawX = (pfx - 0.5) * ts + pOff.ox;
    const pDrawY = (pfy - 0.5) * ts + pOff.oy;
    drawPlayerSprite(ctx, pDrawX, pDrawY, ts, game, timeSec, pOff.flash);

    // 9b. Live Real-Time Physical Projectiles (Player & Enemy Bullets!)
    if (game.rtBullets && game.rtBullets.length > 0) {
      for (const b of game.rtBullets) {
        const bx = b.x * ts;
        const by = b.y * ts;
        const bpx = (b.px ?? b.x) * ts;
        const bpy = (b.py ?? b.y) * ts;
        ctx.save();
        ctx.strokeStyle = b.color || '#fbbf24';
        ctx.lineWidth = b.fromPlayer ? 4.2 : 3.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx, bpy);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, b.fromPlayer ? 2.8 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 9c. Subtle Real-Time Tactical Aim Laser & Crosshair on Combat Floors!
    if (!sec.safe && !this.targeting && this.aimWorld) {
      const ax = this.aimWorld.x * ts;
      const ay = this.aimWorld.y * ts;
      const pCx = pfx * ts;
      const pCy = pfy * ts;
      ctx.save();
      ctx.strokeStyle = 'rgba(46, 230, 255, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(pCx, pCy);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crisp tactical crosshair reticle
      ctx.strokeStyle = '#2ee6ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ax, ay, 8, 0, Math.PI * 2);
      ctx.moveTo(ax - 13, ay); ctx.lineTo(ax - 5, ay);
      ctx.moveTo(ax + 5, ay); ctx.lineTo(ax + 13, ay);
      ctx.moveTo(ax, ay - 13); ctx.lineTo(ax, ay - 5);
      ctx.moveTo(ax, ay + 5); ctx.lineTo(ax, ay + 13);
      ctx.stroke();
      ctx.restore();
    }

    // 10. Smart Ability Targeting Preview (Range Ring, Live Cone Wedge, Locked-On Enemy Reticle & Clamped AoE!)
    if (this.targeting) {
      const t = this.targeting;
      const px = pfx * ts;
      const py = pfy * ts;
      const col = t.color || '#22d3ee';
      ctx.save();
      if (t.range) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(px, py, (t.range + 0.5) * ts, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      if (Number.isFinite(t.coneAngle) && Number.isFinite(t.coneHalfAngle)) {
        // Directional cone wedge preview (Plasma Vent, Thermal Garrote)
        const rPx = (t.range + 0.4) * ts;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, rPx, t.coneAngle - t.coneHalfAngle, t.coneAngle + t.coneHalfAngle);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.22;
        ctx.fill();
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (t.lockedActor && t.lockedActor.hp > 0) {
        // Smart-locked hostile reticle + dashed trajectory line!
        const ex = (Number.isFinite(t.lockedActor.fx) ? t.lockedActor.fx : t.lockedActor.x + 0.5) * ts;
        const ey = (Number.isFinite(t.lockedActor.fy) ? t.lockedActor.fy : t.lockedActor.y + 0.5) * ts;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);

        const pulse = 1 + 0.14 * Math.sin(timeSec * 10);
        ctx.beginPath();
        ctx.arc(ex, ey, ts * 0.54 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        this.drawCornerBracket(ctx, t.lockedActor.x * ts, t.lockedActor.y * ts, ts, col);
        this.drawMicroTag(ctx, ex, ey - ts * 0.72, `LOCKED: ${t.lockedActor.name.slice(0, 16)}`, col);
      } else {
        const dest = t.snapTile || this.hoverTile;
        if (dest) {
          const dxPx = (dest.x + 0.5) * ts;
          const dyPx = (dest.y + 0.5) * ts;
          ctx.strokeStyle = t.valid === false ? '#ff3b5c' : col;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(dxPx, dyPx);
          ctx.stroke();
          ctx.setLineDash([]);
          this.drawCornerBracket(ctx, dest.x * ts, dest.y * ts, ts, t.valid === false ? '#ff3b5c' : col);
          if (t.aoeRadius) {
            ctx.fillStyle = col;
            ctx.globalAlpha = 0.16;
            ctx.beginPath();
            ctx.arc(dxPx, dyPx, (t.aoeRadius + 0.5) * ts, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.2;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      }
      ctx.restore();
    }

    if (this.hoverTile && this.hoverTile.x >= 0 && this.hoverTile.x < sec.width && this.hoverTile.y >= 0 && this.hoverTile.y < sec.height) {
      const hoveredActor = game.getActorAt(this.hoverTile.x, this.hoverTile.y, sec);
      const isHostileHover = hoveredActor && hoveredActor !== game.player && game.isHostileToPlayer(hoveredActor);
      const bracketCol = this.targeting ? (this.targeting.color || '#f472b6') : isHostileHover ? '#f43f5e' : '#f8fafc';
      this.drawCornerBracket(ctx, this.hoverTile.x * ts, this.hoverTile.y * ts, ts, bracketCol);
    }

    // 11. Combat Animations: Muzzle Flashes, Projectiles, Beams, Crescent Slashes, Shockwaves, Pixel Particles, Floating Numbers!
    this.renderEffects(ctx, dt, ts);

    // 11b. Live Elevator Shaft Motion Streaks (drawn around the sealed elevator cab while riding!)
    if (elevState && elevState.phase === 'traveling' && elevState.cabBounds) {
      const cb = elevState.cabBounds;
      const shaftX = (cb.minX - 1) * ts;
      const shaftY = (cb.minY - 1) * ts;
      const shaftW = (cb.maxX - cb.minX + 3) * ts;
      const shaftH = (cb.maxY - cb.minY + 3) * ts;
      const dirSign = elevState.direction === 'up' ? 1 : -1;

      ctx.save();
      // Dim exterior floor outside the sealed elevator cab so you feel inside the moving shaft
      ctx.fillStyle = 'rgba(4, 7, 14, 0.72)';
      ctx.fillRect(this.camX - 40, this.camY - 40, this.viewW + 80, shaftY - (this.camY - 40));
      ctx.fillRect(this.camX - 40, shaftY + shaftH, this.viewW + 80, (this.camY + this.viewH + 40) - (shaftY + shaftH));
      ctx.fillRect(this.camX - 40, shaftY, shaftX - (this.camX - 40), shaftH);
      ctx.fillRect(shaftX + shaftW, shaftY, (this.camX + this.viewW + 40) - (shaftX + shaftW), shaftH);

      // Rushing neon shaft light-strips flying past left & right of the elevator walls!
      const speedPx = 320;
      const bandSpacing = 54;
      const offset = ((timeSec * speedPx * dirSign) % bandSpacing + bandSpacing) % bandSpacing;
      ctx.fillStyle = biome.accent || '#22d3ee';
      for (let sy = shaftY - bandSpacing + offset; sy < shaftY + shaftH + bandSpacing; sy += bandSpacing) {
        ctx.globalAlpha = 0.52;
        ctx.fillRect(shaftX - 10, sy, 5, 22);
        ctx.fillRect(shaftX + shaftW + 5, sy, 5, 22);
        ctx.globalAlpha = 0.16;
        ctx.fillRect(shaftX - 24, sy + 8, 10, 12);
        ctx.fillRect(shaftX + shaftW + 14, sy + 8, 10, 12);
      }
      ctx.restore();
    }

    } finally {
      ctx.restore();
    }

    // 12. Diegetic On-Screen Elevator Car Indicator HUD while waiting inside the elevator!
    if (elevState) {
      this.renderElevatorOverlay(ctx, elevState, timeSec);
    }

    // Subtle Day/Night Atmospheric City Lighting on Street Level (Layer 1)
    if (sec.depth === 1 && game.getCityTime) {
      const { phase } = game.getCityTime();
      if (phase?.tint && phase.tint !== 'rgba(0, 0, 0, 0)') {
        ctx.fillStyle = phase.tint;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    }

    if (game.player.statuses.sandevistan > 0) {
      const grad = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, this.viewW * 0.3, this.viewW / 2, this.viewH / 2, this.viewW * 0.7);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0.24)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Heat / Overheat / Torpor Screen Vignettes & Diegetic Thermal Alert
    const heatState = game.getPlayerHeatState ? game.getPlayerHeatState() : null;
    if (heatState && !game.gameOver) {
      if (heatState.inTorpor || heatState.overheated) {
        const pulse = 0.22 + 0.14 * Math.sin(timeSec * 7.5);
        const grad = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, this.viewW * 0.22, this.viewW / 2, this.viewH / 2, this.viewW * 0.72);
        grad.addColorStop(0, 'rgba(30, 6, 12, 0.08)');
        grad.addColorStop(0.65, `rgba(185, 28, 28, ${(pulse * 0.65).toFixed(3)})`);
        grad.addColorStop(1, `rgba(255, 45, 20, ${(pulse * 1.15).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        // Diegetic top-center thermal danger banner when not inside an elevator overlay
        if (!elevState) {
          const msg = heatState.overheated
            ? '⚠ OVERHEATED • TORPOR ACTIVE — CYBERWARE HAS 25% CRANIAL POP RISK! ⚠'
            : '⚠ NEURAL TORPOR — SERVOS SLUGGISH • NO DASH / RAM REGEN ⚠';
          ctx.save();
          ctx.font = '800 11.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(msg).width + 26;
          const bx = Math.round((this.viewW - tw) / 2);
          const by = 12;
          const blink = 0.72 + 0.28 * Math.sin(timeSec * 9);
          ctx.fillStyle = 'rgba(18, 4, 8, 0.9)';
          ctx.fillRect(bx, by, tw, 24);
          ctx.strokeStyle = `rgba(255, 35, 68, ${blink.toFixed(2)})`;
          ctx.lineWidth = 1.6;
          ctx.strokeRect(bx, by, tw, 24);
          ctx.fillStyle = '#ff6b81';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(msg, this.viewW / 2, by + 12.5);
          ctx.restore();
        }
      } else if (heatState.tier === 'critical') {
        const pulse = 0.1 + 0.07 * Math.sin(timeSec * 5.2);
        const grad = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, this.viewW * 0.34, this.viewW / 2, this.viewH / 2, this.viewW * 0.74);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
        grad.addColorStop(1, `rgba(251, 90, 30, ${pulse.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    }

    // Low-HP danger pulse vignette (< 28% HP) so you never accidentally flatline!
    if (!game.gameOver && game.player.maxHp > 0 && game.player.hp / game.player.maxHp <= 0.28) {
      const pulse = 0.16 + 0.12 * Math.sin(timeSec * 6.5);
      const grad = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, this.viewW * 0.28, this.viewW / 2, this.viewH / 2, this.viewW * 0.72);
      grad.addColorStop(0, 'rgba(244, 63, 94, 0)');
      grad.addColorStop(1, `rgba(244, 63, 94, ${pulse.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  renderGoreDecals(ctx, sec, ts, minX, maxX, minY, maxY) {
    ctx.save();
    for (const d of sec.gore) {
      const tx = Math.floor(d.x);
      const ty = Math.floor(d.y);
      if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) continue;
      if (tx < 0 || tx >= sec.width || ty < 0 || ty >= sec.height) continue;
      const idx = ty * sec.width + tx;
      if (!sec.explored[idx]) continue;
      const vis = sec.visible[idx] === 1;
      const px = d.x * ts;
      const py = d.y * ts;
      const r = Math.max(1.8, (d.r || 0.12) * ts);
      ctx.globalAlpha = (d.alpha || 0.85) * (vis ? 1 : 0.45);

      if (d.kind === 'pool') {
        // Layered glossy crimson blood pool
        ctx.fillStyle = d.color || '#6e0817';
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.15, r * 0.85, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#991122';
        ctx.beginPath();
        ctx.ellipse(px - r * 0.12, py - r * 0.1, r * 0.62, r * 0.44, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'streak') {
        const len = (d.len || 0.5) * ts;
        const ang = d.angle || 0;
        const ex = px + Math.cos(ang) * len;
        const ey = py + Math.sin(ang) * len;
        ctx.strokeStyle = d.color || '#9f1229';
        ctx.lineWidth = Math.max(2, r * 0.9);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // Fine splash droplet at streak tip
        ctx.fillStyle = d.color || '#b91c1c';
        ctx.beginPath();
        ctx.arc(ex + Math.cos(ang) * 2.5, ey + Math.sin(ang) * 2.5, Math.max(1.4, r * 0.45), 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'gib' || d.kind === 'skull_frag') {
        // Crimson meat chunk / bone shard / skull fragment on floor!
        ctx.fillStyle = '#4c0512';
        ctx.beginPath();
        ctx.arc(px + 1, py + 1, r * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = d.color || '#7f1d1d';
        ctx.fillRect(px - r * 0.7, py - r * 0.55, r * 1.4, r * 1.1);
        if (d.bone || d.kind === 'skull_frag') {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(px - r * 0.35, py - r * 0.3, r * 0.8, r * 0.45);
        }
        if (d.chrome) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(px, py, Math.max(2, r * 0.5), Math.max(2, r * 0.5));
        }
      } else if (d.kind === 'scrap') {
        ctx.fillStyle = d.color || '#475569';
        ctx.fillRect(px - r * 0.7, py - r * 0.5, r * 1.4, r);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      } else {
        // Blood droplet or robot hydraulic oil splotch
        ctx.fillStyle = d.color || '#991122';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  renderElevatorOverlay(ctx, ev, timeSec) {
    const panelW = Math.min(430, this.viewW - 32);
    const panelH = 92;
    const x = Math.round((this.viewW - panelW) / 2);
    const y = 18;

    ctx.save();
    // Dark brushed-steel elevator floor display housing
    ctx.fillStyle = 'rgba(7, 11, 20, 0.94)';
    ctx.fillRect(x, y, panelW, panelH);
    ctx.strokeStyle = ev.phase === 'opening' ? '#34d399' : '#22d3ee';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, panelW, panelH);

    // Header: Building name + phase status
    const dirArrow = ev.direction === 'up' ? '▲' : '▼';
    const statusText =
      ev.phase === 'closing'
        ? 'DOORS CLOSING — STAND CLEAR'
        : ev.phase === 'traveling'
        ? `${dirArrow} ${ev.direction === 'up' ? 'ASCENDING' : 'DESCENDING'} SHAFT...`
        : '★ ARRIVED — DOORS OPENING';
    ctx.font = '800 11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(ev.buildingName.toUpperCase(), x + 14, y + 17);

    ctx.textAlign = 'right';
    ctx.fillStyle = ev.phase === 'opening' ? '#34d399' : '#22d3ee';
    ctx.fillText(statusText, x + panelW - 14, y + 17);

    // Horizontal LED Floor Readout Strip (FL-01 | FL-02 | FL-03 | FL-04)
    const layers = ev.layers || [];
    const pillCount = Math.max(1, layers.length);
    const gap = 8;
    const innerW = panelW - 28;
    const pillW = Math.floor((innerW - gap * (pillCount - 1)) / pillCount);
    const pillY = y + 32;
    const pillH = 30;

    layers.forEach((layer, idx) => {
      const px = x + 14 + idx * (pillW + gap);
      const isPassing = layer.depth === ev.currentDisplayDepth;
      const isTarget = layer.depth === ev.toDepth;

      ctx.fillStyle = isPassing
        ? 'rgba(34, 211, 238, 0.24)'
        : isTarget
        ? 'rgba(251, 191, 36, 0.14)'
        : 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(px, pillY, pillW, pillH);

      ctx.strokeStyle = isPassing
        ? '#22d3ee'
        : isTarget
        ? `rgba(251, 191, 36, ${(0.55 + 0.45 * Math.sin(timeSec * 8)).toFixed(2)})`
        : '#334155';
      ctx.lineWidth = isPassing || isTarget ? 2 : 1;
      ctx.strokeRect(px, pillY, pillW, pillH);

      ctx.font = '800 12px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isPassing ? '#ffffff' : isTarget ? '#fbbf24' : '#64748b';
      ctx.fillText(layer.code, px + pillW / 2, pillY + pillH / 2 + 0.5);
    });

    // Progress bar + destination subtitle
    const barX = x + 14;
    const barY = y + 70;
    const barW = panelW - 28;
    const barH = 6;
    let frac = 0;
    if (ev.phase === 'closing') frac = 0.14 * Math.min(1, ev.timer / ev.phaseDuration);
    else if (ev.phase === 'traveling') frac = 0.14 + 0.72 * Math.min(1, ev.timer / ev.phaseDuration);
    else frac = 0.86 + 0.14 * Math.min(1, ev.timer / ev.phaseDuration);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = ev.phase === 'opening' ? '#34d399' : '#22d3ee';
    ctx.fillRect(barX, barY, Math.round(barW * frac), barH);

    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`DESTINATION: ${ev.targetLayerName}`, x + panelW / 2, y + 84);
    ctx.restore();
  }

  renderEffects(ctx, dt, ts) {
    // A. Muzzle Flashes
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const m = this.muzzleFlashes[i];
      m.life -= dt;
      if (m.life <= 0) { this.muzzleFlashes.splice(i, 1); continue; }
      const alpha = m.life / m.maxLife;
      const cx = (m.x + 0.5) * ts;
      const cy = (m.y + 0.5) * ts;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.34 * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.16 * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // B. Travelling Projectiles / Tracer Bolts
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt;
      if (pr.t < 0) continue;
      const p = Math.min(1, pr.t / pr.dur);
      const pTail = Math.max(0, p - 0.32);

      const evalPos = (u) => {
        const x1 = (pr.x1 + 0.5) * ts;
        const y1 = (pr.y1 + 0.5) * ts;
        const x2 = (pr.x2 + 0.5) * ts;
        const y2 = (pr.y2 + 0.5) * ts;
        if (!pr.curved) {
          return { x: x1 + (x2 - x1) * u, y: y1 + (y2 - y1) * u };
        }
        const mx = (x1 + x2) / 2 + (y2 - y1) * 0.25;
        const my = (y1 + y2) / 2 - (x2 - x1) * 0.25;
        const inv = 1 - u;
        return {
          x: inv * inv * x1 + 2 * inv * u * mx + u * u * x2,
          y: inv * inv * y1 + 2 * inv * u * my + u * u * y2,
        };
      };

      const head = evalPos(p);
      const tail = evalPos(pTail);

      ctx.save();
      // Glowing outer tracer
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(head.x, head.y);
      ctx.stroke();

      // Bright hot white core bolt
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tail.x + (head.x - tail.x) * 0.35, tail.y + (head.y - tail.y) * 0.35);
      ctx.lineTo(head.x, head.y);
      ctx.stroke();
      ctx.restore();

      if (p >= 1) {
        if (!pr.sparked) {
          pr.sparked = true;
          const ang = Math.atan2(pr.y2 - pr.y1, pr.x2 - pr.x1);
          this.spawnParticles(pr.x2, pr.y2, 7, pr.color, ang, 1.5, 2.8);
        }
        this.projectiles.splice(i, 1);
      }
    }

    // C. High-Energy Beams & Jagged Lightning/Hack Arcs
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) { this.beams.splice(i, 1); continue; }
      const alpha = b.life / b.maxLife;
      const x1 = (b.x1 + 0.5) * ts;
      const y1 = (b.y1 + 0.5) * ts;
      const x2 = (b.x2 + 0.5) * ts;
      const y2 = (b.y2 + 0.5) * ts;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';

      if (b.jagged) {
        // Crackling EMP / Hacker Lightning Bolt!
        const segs = 7;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const nx = -dy / (Math.hypot(dx, dy) || 1);
        const ny = dx / (Math.hypot(dx, dy) || 1);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        for (let s = 1; s < segs; s++) {
          const frac = s / segs;
          const jitter = (Math.random() - 0.5) * 14;
          ctx.lineTo(x1 + dx * frac + nx * jitter, y1 + dy * frac + ny * jitter);
        }
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = b.color || '#38bdf8';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        if (b.curved) {
          const mx = (x1 + x2) / 2 + (y2 - y1) * 0.22;
          const my = (y1 + y2) / 2 - (x2 - x1) * 0.22;
          ctx.quadraticCurveTo(mx, my, x2, y2);
        } else {
          ctx.lineTo(x2, y2);
        }
        ctx.strokeStyle = b.color || '#22d3ee';
        ctx.lineWidth = b.thick ? 8 * alpha : 4 * alpha;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = b.thick ? 3 * alpha : 1.5 * alpha;
        ctx.stroke();
      }
      ctx.restore();
    }

    // D. Sweeping Crescent Melee Slash Arcs!
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const s = this.slashArcs[i];
      s.t += dt;
      if (s.t < 0) continue;
      if (s.t >= s.dur) { this.slashArcs.splice(i, 1); continue; }
      const p = s.t / s.dur;
      const alpha = 1 - Math.pow(p, 1.5);
      const cx = (s.x + 0.5) * ts;
      const cy = (s.y + 0.5) * ts;
      const radius = ts * (s.crit ? 0.68 : 0.54);

      const drawSweep = (baseAngle, flip = 1) => {
        const span = Math.PI * 0.85;
        const head = baseAngle - (span / 2) * flip + span * Math.min(1, p * 1.45) * flip;
        const tail = baseAngle - (span / 2) * flip + span * Math.max(0, (p - 0.28) * 1.2) * flip;
        const startA = flip > 0 ? tail : head;
        const endA = flip > 0 ? head : tail;

        ctx.beginPath();
        ctx.arc(cx, cy, radius, startA, endA);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = (s.crit ? 7 : 5) * alpha;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.94, startA, endA);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (s.crit ? 3 : 2) * alpha;
        ctx.stroke();
      };

      ctx.save();
      ctx.globalAlpha = alpha;
      drawSweep(s.angle, 1);
      if (s.style === 'cross' || s.crit) {
        drawSweep(s.angle, -1);
      }
      if (s.style === 'heavy') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(cx, cy, ts * (0.25 + 0.65 * p), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // E. Shockwaves & Explosions
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.life -= dt;
      if (w.life <= 0) { this.shockwaves.splice(i, 1); continue; }
      const prog = 1 - w.life / w.maxLife;
      const r = (w.radius + 0.5) * ts * (0.3 + 0.7 * prog);
      const cx = (w.x + 0.5) * ts;
      const cy = (w.y + 0.5) * ts;
      ctx.save();
      ctx.globalAlpha = 1 - prog;
      if (w.fill) {
        ctx.fillStyle = w.color || '#fb923c';
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = w.color || '#22d3ee';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // F. Crisp Pixel Sparks & Impact Debris Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      pt.vy *= Math.pow(0.08, dt);
      const alpha = pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      const sz = Math.max(1.5, pt.size * alpha);
      ctx.fillRect(pt.x * ts - sz / 2, pt.y * ts - sz / 2, sz, sz);
      ctx.restore();
    }

    // F2. Arcing Physics Gore Particles (blood spray, bone shards, chrome shrapnel with gravity & bounce!)
    for (let i = this.goreParticles.length - 1; i >= 0; i--) {
      const gp = this.goreParticles[i];
      gp.life -= dt;
      if (gp.life <= 0) { this.goreParticles.splice(i, 1); continue; }
      gp.x += gp.vx * dt;
      gp.y += gp.vy * dt;
      gp.vz -= 12.5 * dt;
      gp.z += gp.vz * dt;
      if (gp.z <= 0) {
        gp.z = 0;
        if (!gp.bounced) {
          gp.bounced = true;
          gp.vz = Math.abs(gp.vz) * 0.28;
          gp.vx *= 0.35;
          gp.vy *= 0.35;
        } else {
          gp.vz = 0;
          gp.vx *= Math.pow(0.02, dt);
          gp.vy *= Math.pow(0.02, dt);
        }
      }
      const alpha = Math.min(1, (gp.life / gp.maxLife) * 1.4);
      const sx = gp.x * ts;
      const sy = (gp.y - gp.z * 0.65) * ts;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gp.color;
      const sz = Math.max(1.8, gp.size);
      ctx.fillRect(sx - sz / 2, sy - sz / 2, sz, sz);
      ctx.restore();
    }

    // G. Floating Damage & Status Numbers
    ctx.font = '800 15px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      f.oy -= dt * 32;
      if (f.life <= 0) { this.floatTexts.splice(i, 1); continue; }
      const px = f.x * ts + ts / 2;
      const py = f.y * ts + f.oy;
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#05080f';
      ctx.strokeText(f.text, px, py);
      ctx.fillStyle = f.color || '#fff';
      ctx.fillText(f.text, px, py);
      ctx.restore();
    }
  }
}

export function renderMinimap(canvas, game) {
  if (!canvas || !game) return;
  const sec = game.currentSector;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cw = w / sec.width;
  const ch = h / sec.height;

  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < sec.height; y++) {
    for (let x = 0; x < sec.width; x++) {
      const idx = y * sec.width + x;
      if (!sec.explored[idx]) continue;
      const t = sec.tiles[idx];
      const vis = sec.visible[idx] === 1;
      let col = null;
      if (t === TILES.STAIRS_DOWN || t === TILES.TRANSIT_PAD || t === TILES.ELEVATOR_FLOOR || t === TILES.ELEVATOR_PANEL) col = '#22d3ee';
      else if (t === TILES.ELEVATOR_DOOR) col = '#34d399';
      else if (t === TILES.ELEVATOR_WALL) col = '#64748b';
      else if (t === TILES.BUILDING_WALL) col = vis ? '#5b6c88' : '#2c3950';
      else if (t === TILES.BUILDING_FLOOR) col = vis ? '#28354d' : '#162033';
      else if (t === TILES.SECURITY_DESK) col = '#38bdf8';
      else if (t === TILES.STREET_GATE) col = '#fbbf24';
      else if (t === TILES.STAIRS_UP) col = '#34d399';
      else if (t === TILES.TERMINAL) col = '#4ade80';
      else if (t === TILES.CHEST) col = '#fbbf24';
      else if (t === TILES.RIPPER_CHAIR) col = '#22d3ee';
      else if (t === TILES.SHOP_KIOSK) col = '#fbbf24';
      else if (t === TILES.FIXER_TERM) col = '#f472b6';
      else if (t === TILES.TINKER_BENCH) col = '#34d399';
      else if (t === TILES.NOODLE_BAR) col = '#fb923c';
      else if (!getTileInfo(t).walkable) col = vis ? '#475569' : '#253145';
      else col = vis ? '#1e293b' : '#121826';

      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x * cw), Math.floor(y * ch), Math.ceil(cw), Math.ceil(ch));
    }
  }

  for (const npc of sec.npcs || []) {
    ctx.fillStyle = npc.color || '#22d3ee';
    ctx.fillRect(Math.floor(npc.x * cw) - 1, Math.floor(npc.y * ch) - 1, Math.ceil(cw) + 2, Math.ceil(ch) + 2);
  }

  for (const en of sec.enemies) {
    if (en.hp <= 0) continue;
    const vis = sec.visible[en.y * sec.width + en.x] === 1 || en.isAlly || game.player.statuses.ping > 0;
    if (!vis) continue;
    ctx.fillStyle = en.isAlly ? '#34d399' : en.isBoss ? '#fbbf24' : '#f43f5e';
    ctx.fillRect(Math.floor(en.x * cw) - 1, Math.floor(en.y * ch) - 1, Math.ceil(cw) + 2, Math.ceil(ch) + 2);
  }

  // Pulsing Fixer GPS Mission Target Beacons on Minimap (visible even in fog!)
  if (game.getActiveMissionsForFloor && game.getMissionTargetPosInSector) {
    const floorMissions = game.getActiveMissionsForFloor(sec.wx, sec.wy, sec.depth);
    for (const m of floorMissions) {
      const pos = game.getMissionTargetPosInSector(m, sec);
      if (!pos) continue;
      const mx = pos.x * cw + cw / 2;
      const my = pos.y * ch + ch / 2;
      ctx.save();
      ctx.fillStyle = pos.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mx, my - 5);
      ctx.lineTo(mx + 5, my);
      ctx.lineTo(mx, my + 5);
      ctx.lineTo(mx - 5, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.floor(game.player.x * cw) - 1, Math.floor(game.player.y * ch) - 1, Math.ceil(cw) + 2, Math.ceil(ch) + 2);
}
