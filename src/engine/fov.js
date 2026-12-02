// Symmetric Recursive Shadowcasting FOV + Bresenham line utilities

export function bresenhamLine(x0, y0, x1, y1) {
  const points = [];
  if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
    return points;
  }
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  let dx = Math.abs(tx - x);
  let dy = Math.abs(ty - y);
  let sx = x < tx ? 1 : -1;
  let sy = y < ty ? 1 : -1;
  let err = dx - dy;
  const maxSteps = Math.min(512, dx + dy + 4);
  for (let steps = 0; steps < maxSteps; steps++) {
    points.push({ x, y });
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return points;
}

export function hasLineOfSight(x0, y0, x1, y1, isOpaque) {
  const line = bresenhamLine(x0, y0, x1, y1);
  for (let i = 1; i < line.length - 1; i++) {
    if (isOpaque(line[i].x, line[i].y)) return false;
  }
  return true;
}

// 8 octant multipliers
const MULT = [
  [1, 0, 0, -1, -1, 0, 0, 1],
  [0, 1, -1, 0, 0, -1, 1, 0],
  [0, 1, 1, 0, 0, -1, -1, 0],
  [1, 0, 0, 1, -1, 0, 0, -1],
];

export function computeFOV(originX, originY, radius, width, height, isOpaque) {
  const visible = new Uint8Array(width * height);
  if (!Number.isFinite(originX) || !Number.isFinite(originY) || !Number.isFinite(radius) || radius <= 0) {
    return visible;
  }
  originX = Math.round(originX);
  originY = Math.round(originY);
  radius = Math.min(64, Math.max(1, Math.round(radius)));
  if (originX >= 0 && originX < width && originY >= 0 && originY < height) {
    visible[originY * width + originX] = 1;
  }

  function castLight(row, startSlope, endSlope, xx, xy, yx, yy) {
    if (startSlope < endSlope) return;
    let nextStartSlope = startSlope;
    for (let i = row; i <= radius; i++) {
      let blocked = false;
      for (let dx = -i, dy = -i; dx <= 0; dx++) {
        const lSlope = (dx - 0.5) / (dy + 0.5);
        const rSlope = (dx + 0.5) / (dy - 0.5);
        if (startSlope < rSlope) continue;
        if (endSlope > lSlope) break;

        const sax = dx * xx + dy * xy;
        const say = dx * yx + dy * yy;
        const mx = originX + sax;
        const my = originY + say;

        if (mx < 0 || mx >= width || my < 0 || my >= height) continue;

        if (dx * dx + dy * dy <= radius * radius) {
          visible[my * width + mx] = 1;
        }

        const opaque = isOpaque(mx, my);
        if (blocked) {
          if (opaque) {
            nextStartSlope = rSlope;
            continue;
          } else {
            blocked = false;
            startSlope = nextStartSlope;
          }
        } else if (opaque && i < radius) {
          blocked = true;
          castLight(i + 1, startSlope, lSlope, xx, xy, yx, yy);
          nextStartSlope = rSlope;
        }
      }
      if (blocked) break;
    }
  }

  for (let oct = 0; oct < 8; oct++) {
    castLight(1, 1.0, 0.0, MULT[0][oct], MULT[1][oct], MULT[2][oct], MULT[3][oct]);
  }

  return visible;
}
