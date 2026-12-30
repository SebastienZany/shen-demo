/**
 * Owns: finding where moved skin passes through any skin, every edge against every triangle near it.
 * Does not own: poses (posed.ts), what is done about it (room.ts keeps it from happening).
 */
const CELL_M = 12;

/** Pairs of triangles [moved, other] that cross, told as moved * count + other. `isMoved` says which triangles can have moved. */
export function crossings(position: Float32Array, triangles: Uint32Array, isMoved: Uint8Array): number[] {
  const count = triangles.length / 3,
    low = new Float32Array(count * 3),
    high = new Float32Array(count * 3),
    from = [Infinity, Infinity, Infinity],
    to = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < count; t++) {
    const a = triangles[t * 3]! * 3,
      b = triangles[t * 3 + 1]! * 3,
      c = triangles[t * 3 + 2]! * 3;
    for (let k = 0; k < 3; k++) {
      const x = position[a + k]!,
        y = position[b + k]!,
        z = position[c + k]!,
        l = Math.min(x, y, z),
        h = Math.max(x, y, z);
      low[t * 3 + k] = l;
      high[t * 3 + k] = h;
      if (isMoved[t]) {
        from[k] = Math.min(from[k]!, l);
        to[k] = Math.max(to[k]!, h);
      }
    }
  }
  const size = [0, 1, 2].map((k) => Math.floor((to[k]! - from[k]!) / CELL_M) + 1),
    cells = new Map<number, number[]>();
  const each = (t: number, visit: (key: number) => void): void => {
    const a = [0, 0, 0],
      b = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      a[k] = Math.max(0, Math.floor((low[t * 3 + k]! - from[k]!) / CELL_M));
      b[k] = Math.min(size[k]! - 1, Math.floor((high[t * 3 + k]! - from[k]!) / CELL_M));
      if (a[k]! > b[k]!) return;
    }
    for (let x = a[0]!; x <= b[0]!; x++)
      for (let y = a[1]!; y <= b[1]!; y++) for (let z = a[2]!; z <= b[2]!; z++) visit((x * size[1]! + y) * size[2]! + z);
  };
  for (let t = 0; t < count; t++)
    if (isMoved[t])
      each(t, (key) => {
        const list = cells.get(key);
        if (list) list.push(t);
        else cells.set(key, [t]);
      });
  const found = new Set<number>();
  for (let t = 0; t < count; t++)
    each(t, (key) => {
      for (const m of cells.get(key) ?? []) {
        if (m === t || (isMoved[t] && t < m)) continue;
        const i = m * 3,
          j = t * 3;
        if (
          low[i]! > high[j]! ||
          low[j]! > high[i]! ||
          low[i + 1]! > high[j + 1]! ||
          low[j + 1]! > high[i + 1]! ||
          low[i + 2]! > high[j + 2]! ||
          low[j + 2]! > high[i + 2]!
        )
          continue;
        if (found.has(m * count + t) || shareAPoint(triangles, m, t)) continue;
        if (pierces(position, triangles, m, t) || pierces(position, triangles, t, m)) found.add(m * count + t);
      }
    });
  return [...found];
}

const shareAPoint = (triangles: Uint32Array, a: number, b: number): boolean => {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (triangles[a * 3 + i] === triangles[b * 3 + j]) return true;
  return false;
};

/** Does an edge of triangle a go through triangle b (Moeller and Trumbore 1997)? */
function pierces(x: Float32Array, triangles: Uint32Array, a: number, b: number): boolean {
  const o = triangles[b * 3]! * 3,
    p = triangles[b * 3 + 1]! * 3,
    q = triangles[b * 3 + 2]! * 3,
    ox = x[o]!,
    oy = x[o + 1]!,
    oz = x[o + 2]!;
  const ux = x[p]! - ox,
    uy = x[p + 1]! - oy,
    uz = x[p + 2]! - oz,
    vx = x[q]! - ox,
    vy = x[q + 1]! - oy,
    vz = x[q + 2]! - oz;
  for (let e = 0; e < 3; e++) {
    const s = triangles[a * 3 + e]! * 3,
      t = triangles[a * 3 + ((e + 1) % 3)]! * 3,
      dx = x[t]! - x[s]!,
      dy = x[t + 1]! - x[s + 1]!,
      dz = x[t + 2]! - x[s + 2]!;
    const px = dy * vz - dz * vy,
      py = dz * vx - dx * vz,
      pz = dx * vy - dy * vx,
      det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-9) continue;
    const sx = x[s]! - ox,
      sy = x[s + 1]! - oy,
      sz = x[s + 2]! - oz,
      u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy,
      qy = sz * ux - sx * uz,
      qz = sx * uy - sy * ux,
      v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const w = (vx * qx + vy * qy + vz * qz) / det;
    if (w >= 0 && w <= 1) return true;
  }
  return false;
}
