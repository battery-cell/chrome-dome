// A* pathfinding and BFS Auto-Explore

const DIRS_8 = [
  { dx: 0, dy: -1, cost: 1.0 },
  { dx: 1, dy: 0, cost: 1.0 },
  { dx: 0, dy: 1, cost: 1.0 },
  { dx: -1, dy: 0, cost: 1.0 },
  { dx: 1, dy: -1, cost: 1.05 },
  { dx: 1, dy: 1, cost: 1.05 },
  { dx: -1, dy: 1, cost: 1.05 },
  { dx: -1, dy: -1, cost: 1.05 },
];

export function findPath(sx, sy, gx, gy, width, height, getTileCost, maxSteps = 400) {
  if (sx === gx && sy === gy) return [];
  const startIdx = sy * width + sx;
  const goalIdx = gy * width + gx;

  const gScore = new Float32Array(width * height);
  gScore.fill(Infinity);
  gScore[startIdx] = 0;

  const cameFrom = new Int32Array(width * height);
  cameFrom.fill(-1);

  const closed = new Uint8Array(width * height);
  const open = [{ idx: startIdx, x: sx, y: sy, f: Math.hypot(gx - sx, gy - sy) }];

  let steps = 0;
  while (open.length > 0 && steps < maxSteps) {
    steps++;
    // Pop lowest f
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestI].f) bestI = i;
    }
    const curr = open.splice(bestI, 1)[0];
    if (curr.idx === goalIdx) {
      const path = [];
      let cur = goalIdx;
      while (cur !== startIdx && cur !== -1) {
        path.push({ x: cur % width, y: Math.floor(cur / width) });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }
    if (closed[curr.idx]) continue;
    closed[curr.idx] = 1;

    for (const d of DIRS_8) {
      const nx = curr.x + d.dx;
      const ny = curr.y + d.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (closed[nIdx]) continue;

      const tileCost = nx === gx && ny === gy ? 1 : getTileCost(nx, ny);
      if (!Number.isFinite(tileCost)) continue;

      const tentative = gScore[curr.idx] + d.cost * tileCost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = curr.idx;
        gScore[nIdx] = tentative;
        const h = Math.max(Math.abs(gx - nx), Math.abs(gy - ny)) + 0.01 * Math.hypot(gx - nx, gy - ny);
        open.push({ idx: nIdx, x: nx, y: ny, f: tentative + h });
      }
    }
  }
  return null;
}

// Find nearest interesting tile (unexplored frontier or reachable loot) for Qud-style Auto-Explore
export function findAutoExploreStep(sx, sy, width, height, isWalkable, isInteresting) {
  const visited = new Uint8Array(width * height);
  const cameFrom = new Int32Array(width * height);
  cameFrom.fill(-1);

  const startIdx = sy * width + sx;
  visited[startIdx] = 1;
  const queue = [{ x: sx, y: sy, idx: startIdx }];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    if (curr.idx !== startIdx && isInteresting(curr.x, curr.y)) {
      // Trace back to first step
      let stepIdx = curr.idx;
      while (cameFrom[stepIdx] !== startIdx && cameFrom[stepIdx] !== -1) {
        stepIdx = cameFrom[stepIdx];
      }
      return { x: stepIdx % width, y: Math.floor(stepIdx / width) };
    }

    for (const d of DIRS_8) {
      const nx = curr.x + d.dx;
      const ny = curr.y + d.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;
      if (!isWalkable(nx, ny)) continue;
      visited[nIdx] = 1;
      cameFrom[nIdx] = curr.idx;
      queue.push({ x: nx, y: ny, idx: nIdx });
    }
  }
  return null;
}
