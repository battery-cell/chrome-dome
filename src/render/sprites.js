// Textured 2.5D Pixel-Art Tile & Animated Character Sprite Renderer

import { TILES } from '../world/tiles.js';
import { getPixelSprite } from './pixelart.js';
import { getPlayerSprite32 } from './playerSprite.js';
import { getItemSpriteCanvas } from './itemSprites.js';
import {
  getFloorTexture,
  getBuildingFloorTexture,
  getBuildingWallTopTexture,
  getBuildingWallFaceTexture,
  getWallTopTexture,
  getWallFaceTexture,
  getDoorTexture,
  getLiquidTexture,
  getTileVariant,
} from './textures.js';

function isWallTile(t) {
  return t === TILES.WALL || t === TILES.WALL_NEON || t === TILES.BUILDING_WALL || t === TILES.ELEVATOR_WALL;
}

function drawCanvasPixelPerfect(ctx, img, px, py, w, h) {
  if (!img) return false;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, px, py, w, h);
  ctx.imageSmoothingEnabled = prev;
  return true;
}

function drawSpritePixelPerfect(ctx, spriteKey, px, py, size, pad = 0) {
  const spr = getPixelSprite(spriteKey);
  if (!spr) return false;
  return drawCanvasPixelPerfect(ctx, spr, px + pad, py + pad, size - pad * 2, size - pad * 2);
}

export function drawTile(ctx, tileId, px, py, size, biome, timeSec, neighbors = null, tx = 0, ty = 0, tileMeta = null) {
  const s = size;
  const cx = px + s / 2;
  const cy = py + s / 2;
  const variant = getTileVariant(tx, ty);
  const biomeId = biome.id || 'slums';

  // 1. Textured Biome Floor (or Polished Interior Building Floor beneath indoor tiles!)
  if (!isWallTile(tileId)) {
    const isInterior = tileId === TILES.BUILDING_FLOOR || tileId === TILES.SECURITY_DESK || tileId === TILES.ELEVATOR_PANEL;
    const floorTex = isInterior ? getBuildingFloorTexture(biomeId, variant) : getFloorTexture(biomeId, variant);
    if (!drawCanvasPixelPerfect(ctx, floorTex, px, py, s, s)) {
      ctx.fillStyle = biome.floorColor || '#131924';
      ctx.fillRect(px, py, s, s);
    }

    // Soft ambient occlusion shadow cast by wall directly North of this floor tile!
    if (neighbors && isWallTile(neighbors.n)) {
      const grad = ctx.createLinearGradient(px, py, px, py + Math.round(s * 0.28));
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, s, Math.round(s * 0.28));
    }
    // Subtle left shadow from West wall
    if (neighbors && isWallTile(neighbors.w)) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(px, py, Math.max(3, Math.round(s * 0.1)), s);
    }
  }

  switch (tileId) {
    case TILES.FLOOR:
    case TILES.BUILDING_FLOOR:
      break;

    case TILES.BUILDING_WALL: {
      const openS = neighbors ? !isWallTile(neighbors.s) : true;
      const openN = neighbors ? !isWallTile(neighbors.n) : false;
      const openW = neighbors ? !isWallTile(neighbors.w) : false;
      const openE = neighbors ? !isWallTile(neighbors.e) : false;
      const faceH = openS ? Math.round(s * 0.42) : 0;
      const capH = s - faceH;

      drawCanvasPixelPerfect(ctx, getBuildingWallTopTexture(biomeId, variant), px, py, s, capH);
      if (openS) {
        drawCanvasPixelPerfect(ctx, getBuildingWallFaceTexture(biomeId, variant), px, py + capH, s, faceH);
      }

      // Crisp metallic roofline bevel along exposed edges
      ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
      if (openN) ctx.fillRect(px, py, s, 2);
      if (openW) ctx.fillRect(px, py, 2, capH);
      if (openE) ctx.fillRect(px + s - 2, py, 2, capH);
      break;
    }

    case TILES.ELEVATOR_WALL: {
      const openS = neighbors ? !isWallTile(neighbors.s) : true;
      const faceH = openS ? Math.round(s * 0.34) : 0;
      const capH = s - faceH;
      // Heavy brushed-steel elevator shaft casing
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px, py, s, capH);
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 2, py + 2, s - 4, Math.max(2, capH - 4));
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 1, py + 1, s - 2, Math.max(2, capH - 2));
      // Cyan shaft guide rail dot
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(px + Math.round(s * 0.44), py + Math.round(capH * 0.4), Math.max(3, Math.round(s * 0.12)), 2);

      if (openS) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px, py + capH, s, faceH);
        ctx.fillStyle = '#475569';
        ctx.fillRect(px, py + capH, s, 2);
        // Subtle hazard stripe trim on shaft exterior
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(px + 3, py + capH + Math.max(2, faceH - 4), s - 6, 2);
      }
      break;
    }

    case TILES.ELEVATOR_FLOOR: {
      // Brushed steel diamond-plate elevator cab interior floor with soft overhead LED trim!
      ctx.fillStyle = '#152030';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#1d2d44';
      ctx.fillRect(px + 1, py + 1, s - 2, s - 2);
      // Anti-slip diamond-plate studs
      ctx.fillStyle = '#2d4363';
      const step = Math.max(6, Math.round(s / 4));
      for (let sy = 4; sy < s - 3; sy += step) {
        for (let sx = 4; sx < s - 3; sx += step) {
          ctx.fillRect(px + sx, py + sy, 2, 2);
        }
      }
      // Subtle cyan interior LED strip along shaft wall borders
      ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
      if (neighbors?.n === TILES.ELEVATOR_WALL) ctx.fillRect(px, py, s, 2);
      if (neighbors?.s === TILES.ELEVATOR_WALL) ctx.fillRect(px, py + s - 2, s, 2);
      if (neighbors?.w === TILES.ELEVATOR_WALL) ctx.fillRect(px, py, 2, s);
      if (neighbors?.e === TILES.ELEVATOR_WALL) ctx.fillRect(px + s - 2, py, 2, s);
      break;
    }

    case TILES.ELEVATOR_DOOR: {
      // Animated sliding double steel elevator doors (doorOpen: 1.0 = open, 0.0 = closed)
      const doorOpen = tileMeta && Number.isFinite(tileMeta.doorOpen) ? tileMeta.doorOpen : 1.0;
      const isHoriz = neighbors && (neighbors.w === TILES.ELEVATOR_WALL || neighbors.e === TILES.ELEVATOR_WALL);
      // Threshold track
      ctx.fillStyle = '#0b121e';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      // Yellow safety threshold line
      ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
      if (isHoriz) {
        ctx.fillRect(px + 2, cy - 1, s - 4, 2);
      } else {
        ctx.fillRect(cx - 1, py + 2, 2, s - 4);
      }

      // Sliding steel leaves (retract outward as doorOpen goes 0 -> 1!)
      const leafFrac = 0.5 * (1 - doorOpen * 0.84);
      if (isHoriz) {
        const lw = Math.max(3, Math.round(s * leafFrac));
        // Left & right sliding steel leaves
        ctx.fillStyle = '#475569';
        ctx.fillRect(px, py + 2, lw, s - 4);
        ctx.fillRect(px + s - lw, py + 2, lw, s - 4);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(px + 1, py + 4, Math.max(1, lw - 2), s - 8);
        ctx.fillRect(px + s - lw + 1, py + 4, Math.max(1, lw - 2), s - 8);
        // Glowing status seam LED (green = open, amber/red = sealed/moving!)
        ctx.fillStyle = doorOpen > 0.7 ? '#34d399' : '#fbbf24';
        ctx.fillRect(px + lw - 2, py + 4, 2, s - 8);
        ctx.fillRect(px + s - lw, py + 4, 2, s - 8);
      } else {
        const lh = Math.max(3, Math.round(s * leafFrac));
        // Top & bottom sliding steel leaves
        ctx.fillStyle = '#475569';
        ctx.fillRect(px + 2, py, s - 4, lh);
        ctx.fillRect(px + 2, py + s - lh, s - 4, lh);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(px + 4, py + 1, s - 8, Math.max(1, lh - 2));
        ctx.fillRect(px + 4, py + s - lh + 1, s - 8, Math.max(1, lh - 2));
        ctx.fillStyle = doorOpen > 0.7 ? '#34d399' : '#fbbf24';
        ctx.fillRect(px + 4, py + lh - 2, s - 8, 2);
        ctx.fillRect(px + 4, py + s - lh, s - 8, 2);
      }
      break;
    }

    case TILES.ELEVATOR_PANEL: {
      // Wall-mounted Elevator Floor Selector Console with glowing floor buttons!
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 4, py + 3, s - 8, s - 6);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(px + 4, py + 3, s - 8, s - 6);
      // Glowing floor buttons matrix
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5);
      ctx.fillStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
      ctx.fillRect(px + 8, py + 7, s - 16, 4);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(px + 9, py + 14, 4, 4);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(px + s - 13, py + 14, 4, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 9, py + 21, 4, 4);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(px + s - 13, py + 21, 4, 4);
      break;
    }

    case TILES.SECURITY_DESK: {
      // Building Lobby Security / Reception Desk with dual glowing monitors
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 2, py + 4, s - 4, s - 8);
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 3, py + 5, s - 6, s - 11);
      ctx.fillStyle = biome.accent || '#22d3ee';
      ctx.fillRect(px + 3, py + 5, s - 6, 2);
      // Dual cyan security monitors on counter
      ctx.fillStyle = '#082f49';
      ctx.fillRect(px + 6, py + 10, 9, 6);
      ctx.fillRect(px + s - 15, py + 10, 9, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 7, py + 11, 7, 4);
      ctx.fillRect(px + s - 14, py + 11, 7, 4);
      break;
    }

    case TILES.WALL:
    case TILES.WALL_NEON: {
      const isNeon = tileId === TILES.WALL_NEON;
      const openS = neighbors ? !isWallTile(neighbors.s) : true;
      const openN = neighbors ? !isWallTile(neighbors.n) : false;
      const openW = neighbors ? !isWallTile(neighbors.w) : false;
      const openE = neighbors ? !isWallTile(neighbors.e) : false;

      const faceH = openS ? Math.round(s * 0.36) : 0;
      const capH = s - faceH;

      // Textured 16x16 Wall Top Cap
      const topTex = getWallTopTexture(biomeId, isNeon, variant);
      drawCanvasPixelPerfect(ctx, topTex, px, py, s, capH);

      // Textured 16x8 South-Facing Vertical Wall Facade
      if (openS) {
        const faceTex = getWallFaceTexture(biomeId, isNeon, variant);
        drawCanvasPixelPerfect(ctx, faceTex, px, py + capH, s, faceH);
      }

      // Auto-tiled crisp rim highlights on edges facing walkable floor
      ctx.fillStyle = isNeon ? (biome.accent || '#22d3ee') : 'rgba(226, 232, 240, 0.32)';
      if (openN) ctx.fillRect(px, py, s, 2);
      if (openW) ctx.fillRect(px, py, 2, capH);
      if (openE) ctx.fillRect(px + s - 2, py, 2, capH);

      // Subtle animated glow pulse on WALL_NEON
      if (isNeon) {
        ctx.fillStyle = biome.accent || '#22d3ee';
        ctx.globalAlpha = 0.12 + 0.1 * Math.sin(timeSec * 3.5 + tx * 0.7);
        ctx.fillRect(px + 3, py + 3, s - 6, Math.max(3, capH - 6));
        ctx.globalAlpha = 1;
      }
      break;
    }

    case TILES.GLASS_WALL: {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, s - 4, s - 4);
      // Steel mullions + specular reflection
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 6, py + s - 7);
      ctx.lineTo(px + s - 7, py + 6);
      ctx.moveTo(px + 12, py + s - 7);
      ctx.lineTo(px + s - 7, py + 12);
      ctx.stroke();
      break;
    }

    case TILES.DOOR_CLOSED:
      drawCanvasPixelPerfect(ctx, getDoorTexture(false), px, py, s, s);
      break;

    case TILES.DOOR_LOCKED:
      drawCanvasPixelPerfect(ctx, getDoorTexture(false), px, py, s, s);
      ctx.fillStyle = 'rgba(255, 31, 68, 0.32)';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.fillStyle = '#ff1f44';
      ctx.fillRect(px + 4, py + Math.floor(s * 0.44), s - 8, Math.max(3, Math.floor(s * 0.14)));
      break;

    case TILES.DOOR_OPEN:
      drawCanvasPixelPerfect(ctx, getDoorTexture(true), px, py, s, s);
      break;

    case TILES.CRATE:
      drawSpritePixelPerfect(ctx, 'crate', px, py, s, 1);
      break;

    case TILES.WATER: {
      const frame = Math.floor(timeSec * 2.2 + tx * 0.3) & 1;
      drawCanvasPixelPerfect(ctx, getLiquidTexture('water', frame), px, py, s, s);
      break;
    }

    case TILES.ACID: {
      const frame = Math.floor(timeSec * 3 + ty * 0.4) & 1;
      drawCanvasPixelPerfect(ctx, getLiquidTexture('acid', frame), px, py, s, s);
      break;
    }

    case TILES.FIRE: {
      const frame = Math.floor(timeSec * 8 + tx + ty) & 1;
      drawCanvasPixelPerfect(ctx, getLiquidTexture('fire', frame), px, py, s, s);
      break;
    }

    case TILES.LASER_GATE: {
      const glow = 0.72 + 0.28 * Math.sin(timeSec * 10);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
      ctx.fillRect(px, py, s, s);
      ctx.strokeStyle = `rgba(251, 113, 133, ${glow})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px + 2, cy - 6);
      ctx.lineTo(px + s - 2, cy - 6);
      ctx.moveTo(px + 2, cy + 6);
      ctx.lineTo(px + s - 2, cy + 6);
      ctx.stroke();
      ctx.fillStyle = '#090d14';
      ctx.fillRect(px, cy - 10, 5, 20);
      ctx.fillRect(px + s - 5, cy - 10, 5, 20);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(px + 1, cy - 8, 3, 16);
      ctx.fillRect(px + s - 4, cy - 8, 3, 16);
      break;
    }

    case TILES.STAIRS_DOWN: {
      ctx.fillStyle = '#0b1624';
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      // Recessed lift steps
      ctx.fillStyle = '#16354d';
      ctx.fillRect(px + 5, py + 5, s - 10, 5);
      ctx.fillStyle = '#0e2538';
      ctx.fillRect(px + 7, py + 11, s - 14, 5);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 3, py + 3, s - 6, s - 6);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 2);
      ctx.lineTo(cx + 7, cy - 2);
      ctx.lineTo(cx, cy + 8);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case TILES.STAIRS_UP: {
      ctx.fillStyle = '#0a1f1a';
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 3, py + 3, s - 6, s - 6);
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 5);
      ctx.lineTo(cx + 7, cy + 5);
      ctx.lineTo(cx, cy - 6);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case TILES.TRANSIT_PAD: {
      const r = s * 0.34;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.fill();
      // Rotating segmented ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeSec * 1.4);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case TILES.TERMINAL:
      drawSpritePixelPerfect(ctx, 'terminal', px, py, s, 1);
      break;

    case TILES.TERMINAL_HACKED:
      drawSpritePixelPerfect(ctx, 'terminal_hacked', px, py, s, 1);
      break;

    case TILES.BARREL_FUEL:
      drawSpritePixelPerfect(ctx, 'barrel_fuel', px, py, s, 1);
      break;

    case TILES.BARREL_CRYO:
      drawSpritePixelPerfect(ctx, 'barrel_cryo', px, py, s, 1);
      break;

    case TILES.CHEST:
      drawSpritePixelPerfect(ctx, 'chest', px, py, s, 1);
      break;

    case TILES.CHEST_OPEN: {
      ctx.fillStyle = '#272420';
      ctx.fillRect(px + 6, py + 10, s - 12, s - 16);
      ctx.strokeStyle = '#6b6355';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(px + 6, py + 10, s - 12, s - 16);
      break;
    }

    case TILES.RIPPER_CHAIR:
    case TILES.SHOP_KIOSK:
    case TILES.FIXER_TERM:
    case TILES.TINKER_BENCH: {
      const cfg = {
        [TILES.RIPPER_CHAIR]: { bg: '#083344', col: '#22d3ee', ch: '✚' },
        [TILES.SHOP_KIOSK]: { bg: '#451a03', col: '#fbbf24', ch: '€$' },
        [TILES.FIXER_TERM]: { bg: '#4c0519', col: '#f472b6', ch: '!' },
        [TILES.TINKER_BENCH]: { bg: '#052e16', col: '#34d399', ch: '⚙' },
      }[tileId];
      ctx.fillStyle = cfg.bg;
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      ctx.strokeStyle = cfg.col;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 3.5, py + 3.5, s - 7, s - 7);
      ctx.fillStyle = cfg.col;
      ctx.font = `800 ${Math.round(s * 0.44)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.ch, cx, cy + 1);
      break;
    }

    case TILES.RUBBLE: {
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 5, py + 12, 8, 6);
      ctx.fillRect(px + 18, py + 18, 9, 6);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px + 6, py + 12, 6, 3);
      ctx.fillRect(px + 19, py + 18, 7, 3);
      ctx.fillRect(px + 12, py + 24, 6, 4);
      break;
    }

    case TILES.STREET_GATE: {
      // Glowing cyberpunk crosswalk stripes indicating seamless walk-across street border!
      const pulse = 0.45 + 0.3 * Math.sin(timeSec * 4 + tx + ty);
      ctx.fillStyle = `rgba(34, 211, 238, ${(pulse * 0.25).toFixed(3)})`;
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.55 + pulse * 0.35).toFixed(3)})`;
      for (let i = 4; i < s - 4; i += 8) {
        ctx.fillRect(px + i, py + 4, 4, s - 8);
      }
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 1.5, py + 1.5, s - 3, s - 3);
      break;
    }

    case TILES.NOODLE_BAR: {
      // Neon Noodle Bar steel-and-wood counter with steaming bowls
      ctx.fillStyle = '#2a1810';
      ctx.fillRect(px + 2, py + 5, s - 4, s - 10);
      ctx.fillStyle = '#7c3f1c';
      ctx.fillRect(px + 3, py + 6, s - 6, s - 13);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(px + 3, py + 6, s - 6, 2);
      // Tiny glowing ramen bowl
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
}

export function drawPlayerSprite(ctx, px, py, size, game, timeSec, flashAlpha = 0) {
  const p = game.player;
  const cx = px + size / 2;
  const cy = py + size / 2;
  const cloaked = p.statuses.cloak > 0;
  const sdv = p.statuses.sandevistan > 0;
  const hs = game.getPlayerHeatState ? game.getPlayerHeatState() : null;
  const overheated = !!hs?.overheated;
  const inTorpor = !!hs?.inTorpor;
  const heatCritical = hs?.tier === 'critical' || overheated;

  ctx.save();
  if (cloaked) ctx.globalAlpha = 0.45 + 0.14 * Math.sin(timeSec * 8);

  const moving = !!p.isMoving && !p.headBlown;
  const walkPhase = p.walkCycle || 0;
  const strideBob = moving ? -Math.abs(Math.sin(walkPhase)) * (inTorpor ? 1.4 : 2.6) : 0;
  const strideTilt = moving ? Math.sin(walkPhase) * (inTorpor ? 0.09 : 0.055) : 0;
  const facing = p.facingX === -1 ? -1 : 1;

  // Ground shadow + crisp locator ring beneath boots (turns molten crimson during Overheat/Torpor!)
  const shadowScale = moving ? 0.92 + Math.abs(Math.cos(walkPhase)) * 0.1 : 1;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cx, py + size - 3, size * 0.36 * shadowScale, size * 0.13 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = p.headBlown
    ? 'rgba(220, 20, 60, 0.9)'
    : overheated || inTorpor
    ? `rgba(255, 45, 75, ${(0.55 + 0.35 * Math.sin(timeSec * 8)).toFixed(2)})`
    : heatCritical
    ? 'rgba(251, 146, 60, 0.85)'
    : sdv
    ? '#ffffff'
    : 'rgba(46, 230, 255, 0.78)';
  ctx.lineWidth = overheated || inTorpor ? 2.1 : 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, py + size - 3, size * 0.38, size * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Render high-detail 32x32 dynamic edgerunner sprite with crisp stride animation & facing!
  const spr32 = getPlayerSprite32(game, timeSec);
  const drawS = Math.round(size * 1.12);
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(py + size - 1 + strideBob));
  if (p.headBlown) ctx.rotate(facing * 0.18);
  else if (strideTilt !== 0) ctx.rotate(strideTilt);
  if (facing < 0) ctx.scale(-1, 1);
  if (!drawCanvasPixelPerfect(ctx, spr32, -Math.round(drawS / 2), -drawS, drawS, drawS)) {
    drawSpritePixelPerfect(ctx, 'player', -Math.round(size / 2), -size - 1, size, 0);
  }
  ctx.restore();

  // Rising thermal steam & sparks when Critical / Overheated / Torpor!
  if (heatCritical && !p.headBlown) {
    const wisps = overheated ? 4 : 2;
    for (let i = 0; i < wisps; i++) {
      const ph = (timeSec * (overheated ? 2.6 : 1.7) + i * 0.37) % 1;
      const sx = cx + Math.sin(timeSec * 5 + i * 2.1) * (size * 0.22);
      const sy = py + size * 0.35 - ph * size * 0.55;
      ctx.globalAlpha = (1 - ph) * (overheated ? 0.72 : 0.45);
      ctx.fillStyle = i % 2 === 0 ? '#ff4d2e' : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(sx, sy, (overheated ? 3.2 : 2.3) * (1 - ph * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Headless smoking/spurting neck mist after Cranial Detonation!
  if (p.headBlown) {
    for (let i = 0; i < 4; i++) {
      const ph = (timeSec * 3.1 + i * 0.25) % 1;
      const sx = cx + Math.sin(i * 1.9 + timeSec * 4) * size * 0.18;
      const sy = py + size * 0.28 - ph * size * 0.48;
      ctx.globalAlpha = (1 - ph) * 0.85;
      ctx.fillStyle = i % 2 === 0 ? '#dc143c' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.8 * (1 - ph * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Hit-flash overlay when player takes damage
  if (flashAlpha > 0.02) {
    ctx.globalAlpha = flashAlpha * 0.68;
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Subtle holographic shield rim when Holo-Shield is active
  if (p.shield > 0) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy - 2, size * 0.48, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawEnemySprite(ctx, enemy, px, py, size, timeSec, flashAlpha = 0, flashColor = '#ffffff') {
  const cx = px + size / 2;
  const cy = py + size / 2;
  const stunned = (enemy.statuses?.empStun || 0) > 0;

  ctx.save();

  // Ground shadow + boss/ally indicator ring
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx, py + size - 5, size * 0.35, size * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  if (enemy.isBoss) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.65 + 0.3 * Math.sin(timeSec * 5);
    ctx.beginPath();
    ctx.ellipse(cx, py + size - 5, size * 0.46, size * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else if (enemy.isAlly) {
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, py + size - 5, size * 0.4, size * 0.17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const hover = ['drone', 'ally_drone', 'daemon', 'boss_archon'].includes(enemy.sprite)
    ? Math.sin(timeSec * 5 + px) * 2
    : enemy.isMoving
    ? -Math.abs(Math.sin(enemy.walkCycle || 0)) * 2.2
    : 0;

  if (!drawSpritePixelPerfect(ctx, enemy.sprite || 'scav', px, py - 2 + hover, size, 0)) {
    drawSpritePixelPerfect(ctx, 'scav', px, py - 2, size, 0);
  }

  // Crisp bright Hit-Flash burst when struck!
  if (flashAlpha > 0.02) {
    ctx.globalAlpha = flashAlpha * 0.78;
    ctx.fillStyle = flashColor;
    ctx.beginPath();
    ctx.arc(cx, cy - 1 + hover, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (stunned) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 6);
    ctx.lineTo(cx, cy);
    ctx.lineTo(px + size - 6, py + 8);
    ctx.stroke();
  }

  // HP & Shield Bar
  const barW = size - 6;
  const bx = px + 3;
  const by = py - 5;
  const hpFrac = Math.max(0, enemy.hp / enemy.maxHp);
  ctx.fillStyle = '#060910';
  ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
  ctx.fillStyle = enemy.isAlly ? '#34d399' : enemy.isBoss ? '#fbbf24' : '#f43f5e';
  ctx.fillRect(bx, by, Math.round(barW * hpFrac), 4);

  if (enemy.maxShield > 0 && enemy.shield > 0) {
    const shFrac = Math.max(0, enemy.shield / enemy.maxShield);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, by - 3.5, Math.round(barW * shFrac), 2.5);
  }

  const badges = [];
  if (stunned) badges.push({ t: '⚡', c: '#38bdf8' });
  if (enemy.statuses?.burn > 0) badges.push({ t: '🔥', c: '#fb923c' });
  if (enemy.statuses?.bleed > 0) badges.push({ t: '●', c: '#f43f5e' });
  if (badges.length > 0) {
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = badges[0].c;
    ctx.fillText(badges.map((b) => b.t).join(''), px + size - 1, py + 9);
  }

  if (enemy.isBoss) {
    ctx.font = '800 10.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = enemy.name.split(' ')[0];
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(7, 10, 17, 0.9)';
    ctx.fillRect(cx - tw / 2, py + size - 1, tw, 14);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - tw / 2, py + size - 1, tw, 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(label, cx, py + size + 9.5);
  }

  ctx.restore();
}

export function drawNpcSprite(ctx, npc, px, py, size, timeSec = 0) {
  const cx = px + size / 2;
  const col = npc.color || '#22d3ee';
  const bob = Math.sin(timeSec * 3.2 + (npc.x * 0.7 + npc.y)) * 1.1;

  ctx.save();
  // Ground friendly indicator ring
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx, py + size - 5, size * 0.36, size * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = npc.openForBusiness ? col : '#64748b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(cx, py + size - 5, size * 0.38, size * 0.15, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (!drawSpritePixelPerfect(ctx, npc.sprite || 'npc_citizen', px, py - 2 + bob, size, 0)) {
    drawSpritePixelPerfect(ctx, 'npc_citizen', px, py - 2 + bob, size, 0);
  }

  // Crisp floating Name + Open/Closed (or Guard Security) status badge above NPC
  const tagText =
    npc.isGuard
      ? `${npc.name.split(' ')[0]} ${npc.cleared ? '✓' : '🛡'}`
      : npc.role === 'citizen'
      ? npc.name
      : `${npc.name.split(' ')[0]} ${npc.openForBusiness ? '●' : '○'}`;
  ctx.font = '800 9.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(tagText).width + 8;
  const tagY = py - 7;
  ctx.fillStyle = 'rgba(7, 11, 20, 0.9)';
  ctx.fillRect(cx - tw / 2, tagY - 6, tw, 12);
  ctx.strokeStyle = npc.isGuard ? (npc.cleared ? '#34d399' : col) : npc.openForBusiness ? col : '#475569';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - tw / 2, tagY - 6, tw, 12);
  ctx.fillStyle = npc.isGuard ? (npc.cleared ? '#34d399' : col) : npc.openForBusiness ? col : '#94a3b8';
  ctx.fillText(tagText, cx, tagY + 0.5);

  // Live On-Canvas Speech Bubble when Guard tells player to bugger off (or reacts!)
  if (npc.speechText && (npc.speechTimer || 0) > 0) {
    const fade = Math.min(1, npc.speechTimer * 1.4);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    const maxBubbleW = 230;
    const text = npc.speechText.length > 48 ? `${npc.speechText.slice(0, 47)}…` : npc.speechText;
    const bw = Math.min(maxBubbleW, ctx.measureText(text).width + 18);
    const bh = 22;
    const bx = cx - bw / 2;
    const by = tagY - bh - 10;

    ctx.fillStyle = 'rgba(8, 12, 22, 0.96)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = npc.cleared ? '#34d399' : col;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx, by, bw, bh);

    // Speech pointer triangle
    ctx.fillStyle = 'rgba(8, 12, 22, 0.96)';
    ctx.beginPath();
    ctx.moveTo(cx - 5, by + bh);
    ctx.lineTo(cx + 5, by + bh);
    ctx.lineTo(cx, by + bh + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = npc.cleared ? '#34d399' : col;
    ctx.beginPath();
    ctx.moveTo(cx - 5, by + bh);
    ctx.lineTo(cx, by + bh + 5);
    ctx.lineTo(cx + 5, by + bh);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, by + bh / 2 + 0.5);
    ctx.restore();
  }

  ctx.restore();
}

export function drawFloorItem(ctx, item, px, py, size, timeSec = 0) {
  const cx = px + size / 2;
  const cy = py + size / 2;
  const col = item.color || '#fbbf24';
  const isSpecial = item.kind === 'cybernetic' || item.rarity === 'epic' || item.rarity === 'legendary';
  const bob = isSpecial ? Math.sin(timeSec * 3.8 + px * 0.13 + py * 0.17) * 1.4 : 0;

  ctx.save();
  // Ground shadow so the miniature drop sits cleanly on any biome floor
  ctx.fillStyle = 'rgba(5, 8, 15, 0.65)';
  ctx.beginPath();
  ctx.ellipse(cx, py + size * 0.78, size * 0.28, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle rarity / chrome halo ring beneath the miniature item sprite
  ctx.strokeStyle = col;
  ctx.globalAlpha = isSpecial ? 0.55 + 0.25 * Math.sin(timeSec * 4.5 + px) : 0.42;
  ctx.lineWidth = isSpecial ? 1.8 : 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, py + size * 0.77, size * 0.3, size * 0.13, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Miniature pixel-perfect version of the real item sprite!
  const spr = getItemSpriteCanvas(item);
  const drawSize = Math.max(14, Math.round(size * 0.62));
  const sx = Math.round(cx - drawSize / 2);
  const sy = Math.round(cy - drawSize / 2 - 2 + bob);

  if (!drawCanvasPixelPerfect(ctx, spr, sx, sy, drawSize, drawSize)) {
    ctx.fillStyle = col;
    ctx.font = `800 ${Math.round(size * 0.42)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sym = item.kind === 'cybernetic' ? '◈' : item.glyph || '★';
    ctx.fillText(sym, cx, cy + 1);
  }

  ctx.restore();
}
