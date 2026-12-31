// Tower footprints match the overview. A tower is 1.19 units wide and
// the tightest alleys are 0.41 wide. A 0.2 lattice always leaves a lane.
export const HALF = 0.595,
  EYE = 0.335;
const CLEARANCE = HALF + 0.081,
  CELL = 0.2,
  STEP = 0.075;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
export const yawTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
export function shortAngle(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
const mix = (a, b, t) => a + (b - a) * t;

// The same swept segment test guards both route shortcuts and manual input.
function entry(a, dx, dz, b, half) {
  let lo = 0,
    hi = 1;
  for (const [off, d] of [
    [b.x - a.x, dx],
    [b.z - a.z, dz],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(off) > half) return Infinity;
      continue;
    }
    const left = (off - half) / d,
      right = (off + half) / d;
    lo = Math.max(lo, Math.min(left, right));
    hi = Math.min(hi, Math.max(left, right));
    if (lo > hi) return Infinity;
  }
  return lo;
}

function heapPush(queue, item) {
  let i = queue.length;
  while (i > 0) {
    const j = (i - 1) >> 1;
    if (queue[j].priority <= item.priority) break;
    queue[i] = queue[j];
    i = j;
  }
  queue[i] = item;
}
function heapPop(queue) {
  const top = queue[0],
    tail = queue.pop();
  if (queue.length) {
    let i = 0;
    while (i * 2 + 1 < queue.length) {
      let j = i * 2 + 1;
      if (j + 1 < queue.length && queue[j + 1].priority < queue[j].priority)
        j++;
      if (tail.priority <= queue[j].priority) break;
      queue[i] = queue[j];
      i = j;
    }
    queue[i] = tail;
  }
  return top;
}

export function streetMap(files, span) {
  const bound = Math.max(2.9, span * 0.56 - 0.07);
  const reach = Math.ceil(bound / CELL) + 4,
    stride = reach * 2 + 1;
  const key = (i, j) => (j + reach) * stride + i + reach;
  const grid = new Map();
  const nearby = (x, z) => grid.get(key(Math.floor(x), Math.floor(z)));
  for (const f of files) {
    for (let i = Math.floor(f.x - 1); i <= Math.floor(f.x + 1); i++) {
      for (let j = Math.floor(f.z - 1); j <= Math.floor(f.z + 1); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(f);
      }
    }
  }
  function clear(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > bound) return false;
    const near = nearby(x, z);
    if (near)
      for (const f of near)
        if (Math.abs(x - f.x) <= CLEARANCE && Math.abs(z - f.z) <= CLEARANCE)
          return false;
    return true;
  }
  function line(a, b, skip, half = CLEARANCE) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.5),
    );
    let previous;
    for (let i = 0; i <= steps; i++) {
      const near = nearby(a.x + (dx * i) / steps, a.z + (dz * i) / steps);
      if (!near || near === previous) continue;
      previous = near;
      for (const f of near)
        if (f !== skip && Number.isFinite(entry(a, dx, dz, f, half)))
          return false;
    }
    return true;
  }
  function facing(f, p) {
    const d = distance(p, f);
    return {
      ...p,
      yaw: yawTo(p, f),
      pitch: clamp(
        Math.atan2(Math.min(0.87, f.h * 0.52) - EYE, d),
        -0.29,
        0.35,
      ),
    };
  }
  // Try multiple sides, including diagonal approaches in narrow blocks.
  // Favor an open street and a short approach over a close-up of one wall.
  function entrance(f, from) {
    let best,
      score = -Infinity;
    const ideal = clamp(2.15 + f.h * 0.32, 2.24, 3.12);
    for (let i = 0; i < 24; i++) {
      const angle = ((i + 2) * Math.PI) / 12,
        x = Math.sin(angle),
        z = Math.cos(angle);
      let last;
      for (let step = 0; step < 41; step++) {
        const d =
          (CLEARANCE + 0.02) / Math.max(Math.abs(x), Math.abs(z)) +
          step * 0.067;
        const p = { x: f.x + x * d, z: f.z + z * d };
        if (!clear(p.x, p.z)) break;
        last = p;
        if (d >= ideal) break;
      }
      if (!last || !line(last, f, f, HALF)) continue;
      // Leave a little perspective but favor a broad, legible sign.
      const angleCost = Math.abs(Math.min(Math.abs(x), Math.abs(z)) - 0.3);
      const s =
        distance(last, f) -
        0.47 * angleCost -
        (from?.x !== undefined ? Math.min(3, distance(last, from)) * 0.19 : 0);
      if (s > score) {
        best = last;
        score = s;
      }
    }
    if (!best) return null;
    return facing(f, best);
  }
  // Clip a true 3D ray to the nearest visible tower. Reuse the collision
  // grid so looking around in a large city never raycasts the full mesh.
  function pick(origin, direction, max = 36) {
    const dx = direction.x * max,
      dz = direction.z * max,
      dy = direction.y * max;
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.5),
    );
    let result,
      closest = 1,
      previous;
    for (let i = 0; i <= steps && (i - 1) / steps <= closest; i++) {
      const near = nearby(
        origin.x + (i * dx) / steps,
        origin.z + (i * dz) / steps,
      );
      if (!near || near === previous) continue;
      previous = near;
      for (const f of near) {
        const t = entry(origin, dx, dz, f, HALF);
        if (t >= closest) continue;
        const y = origin.y + t * dy;
        let hit = t;
        if (y < 0) continue;
        if (y > f.h) {
          if (dy >= 0) continue;
          hit = (f.h - origin.y) / dy;
          if (
            hit >= closest ||
            Math.abs(origin.x + hit * dx - f.x) > HALF ||
            Math.abs(origin.z + hit * dz - f.z) > HALF
          )
            continue;
        }
        result = f;
        closest = hit;
      }
    }
    return result;
  }
  function slide(p, dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP));
    for (let i = 0; i < n; i++) {
      const x = clamp(p.x + dx / n, -bound, bound),
        z = clamp(p.z + dz / n, -bound, bound);
      if (clear(x, p.z)) p.x = x;
      if (clear(p.x, z)) p.z = z;
    }
  }
  function node(p) {
    let best,
      d = Infinity;
    const x = Math.round(p.x / CELL),
      z = Math.round(p.z / CELL);
    for (let i = x - 2; i <= x + 2; i++)
      for (let j = z - 2; j <= z + 2; j++) {
        const q = { x: i * CELL, z: j * CELL },
          cost = distance(p, q);
        if (cost < d && clear(q.x, q.z) && line(p, q)) {
          best = { ...q, i, j, id: key(i, j) };
          d = cost;
        }
      }
    return best;
  }
  // Bounded A* on demand. No city-wide grid allocation on entry.
  function path(a, b) {
    if (!clear(a.x, a.z) || !clear(b.x, b.z)) return null;
    if (line(a, b)) return [a, b];
    const start = node(a),
      end = node(b);
    if (!start || !end) return null;
    const best = new Map([[start.id, 0]]);
    const queue = [{ ...start, g: 0, priority: 0 }];
    const dirs = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ];
    while (queue.length && best.size < 46000) {
      const p = heapPop(queue);
      if (p.g !== best.get(p.id)) continue;
      if (p.id === end.id) {
        const reverse = [b];
        for (let cur = p; cur; cur = cur.prev)
          reverse.push({ x: cur.x, z: cur.z });
        reverse.push(a);
        reverse.reverse();
        // Merge straight runs, then skip corners only on a clear segment.
        const out = [a];
        for (let i = 1; i < reverse.length - 1; i++) {
          if (!line(out.at(-1), reverse[i + 1])) out.push(reverse[i]);
        }
        out.push(b);
        return out;
      }
      for (const [di, dj] of dirs) {
        const i = p.i + di,
          j = p.j + dj,
          k = key(i, j),
          g = p.g + 1;
        if ((best.get(k) ?? Infinity) <= g) continue;
        const x = i * CELL,
          z = j * CELL;
        if (!clear(x, z)) continue;
        const h = Math.abs(i - end.i) + Math.abs(j - end.j);
        best.set(k, g);
        heapPush(queue, {
          x,
          z,
          i,
          j,
          id: k,
          g,
          prev: p,
          priority: g + h * 1.0001,
        });
      }
    }
    return null;
  }
  return { bound, clear, slide, entrance, path, line, pick, facing };
}

export function pedestrian(map, position) {
  let vx = 0,
    vz = 0;
  function reset() {
    vx = vz = 0;
  }
  function update(forward, right, fast, dt) {
    const p = position,
      yaw = p.yaw;
    const scale = (fast ? 4.3 : 2.15) / Math.max(1, Math.hypot(forward, right));
    const tx = scale * (right * Math.cos(yaw) - forward * Math.sin(yaw));
    const tz = scale * (-right * Math.sin(yaw) - forward * Math.cos(yaw));
    const rate = forward || right ? 11 : 17;
    const integral = (1 - Math.exp(-rate * dt)) / rate;
    const dx = tx * dt + (vx - tx) * integral,
      dz = tz * dt + (vz - tz) * integral;
    vx += (tx - vx) * integral * rate;
    vz += (tz - vz) * integral * rate;
    const x = p.x,
      z = p.z;
    map.slide(p, dx, dz);
    if (Math.abs(p.x - x) < 1e-7) vx = 0;
    if (Math.abs(p.z - z) < 1e-7) vz = 0;
    return Math.hypot(p.x - x, p.z - z);
  }
  return { reset, update };
}

// Arc length parameterization keeps speed independent of segment count.
// Only the view turns before a corner. The camera stays on the safe path.
export function journey(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths.at(-1) + distance(points[i - 1], points[i]));
  const total = lengths.at(-1);
  const start = points[0],
    end = points.at(-1);
  const duration = clamp(total / 3.6 + 0.64, 0.58, 5.5);
  function at(d) {
    if (d >= total) return end;
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] <= d) i++;
    const a = points[i - 1],
      b = points[i],
      t = clamp(
        (d - lengths[i - 1]) / Math.max(1e-8, lengths[i] - lengths[i - 1]),
        0,
        1,
      );
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) };
  }
  function pose(time) {
    if (time >= duration) return { ...end };
    if (time <= 0) return { ...start };
    const t = time / duration,
      s = t * t * (3 - 2 * t);
    const d = s * total,
      p = at(d);
    const lead = yawTo(
      at(Math.max(d - 0.32, 0)),
      at(Math.min(total, d + 0.54)),
    );
    const enter = clamp(t * 4, 0, 1),
      leave = clamp((t - 0.66) / 0.34, 0, 1);
    const yaw = start.yaw + shortAngle(start.yaw, lead) * enter;
    return {
      ...p,
      yaw: yaw + shortAngle(yaw, end.yaw) * leave,
      pitch: mix(mix(start.pitch, 0.04, enter), end.pitch, leave),
    };
  }
  return { pose, duration, total, points };
}
