// Self-contained physics & mesh deformation worker for physarum-17.
// Bundled into physarum-17/assets/shen-worker.js from shen-1/movement/src.

import {
  DEFAULT_FIN_WAVE,
  DEFAULT_IDLE_MOTION,
  Shen,
  unpackCreature,
  type Creature,
} from '../movement/src/index.ts';

export interface GameMotionSettings {
  readonly paused: boolean;
  readonly lengthM: number;
  readonly timeScale: number;
  readonly pace: number;
  readonly turn: number;
  readonly climb: number;
  readonly waves: number;
  readonly swingDeg: number;
  readonly breath: number;
  readonly curls: number;
  readonly looks: number;
  readonly drifts: number;
}

type Incoming =
  | { readonly type: 'init'; readonly dataBaseUrl: string; readonly worldSize: number; readonly version?: string }
  | { readonly type: 'settings'; readonly settings: Partial<GameMotionSettings> }
  | { readonly type: 'resetSculpture' }
  | {
      readonly type: 'step';
      readonly dt: number;
      readonly posBuffer?: Float32Array<ArrayBuffer>;
      readonly normBuffer?: Float32Array<ArrayBuffer>;
      readonly tanBuffer?: Float32Array<ArrayBuffer>;
    };

const DEG = Math.PI / 180;
const SIM_LENGTH_M = 4;

let creature: Creature | undefined;
let shen: Shen | undefined;
let uvWeld: Uint32Array | undefined;
let vertexUvWeight: Float32Array | undefined;
let dominantUvWinding = -1;
let scale = 1;
let centerX = 0;
let centerY = 0;
let centerZ = 0;

let settings: GameMotionSettings = {
  paused: false,
  lengthM: 400,
  timeScale: 1,
  pace: 0.2,
  turn: 0,
  climb: 0,
  waves: 2.4,
  swingDeg: 66,
  breath: 0,
  curls: 0.65,
  looks: 0,
  drifts: 1,
};

/** Rotate -90 deg around Y (longest Z -> X, tail +X, head -X), center, and scale to game WORLD_SIZE. */
function transformVerticesInPlace(vertices: Float32Array): void {
  const len = vertices.length;
  for (let i = 0; i < len; i += 3) {
    const x = vertices[i]!;
    const y = vertices[i + 1]!;
    const z = vertices[i + 2]!;
    const rx = -z;
    const ry = y;
    const rz = x;
    vertices[i] = (rx - centerX) * scale;
    vertices[i + 1] = (ry - centerY) * scale;
    vertices[i + 2] = (rz - centerZ) * scale;
  }
}

/** Computes smooth vertex normals welded across UV seams directly inside the worker thread. */
function computeWeldedNormals(
  positions: Float32Array,
  index: Uint32Array,
  weld: Uint32Array,
  out: Float32Array,
): void {
  out.fill(0);
  const triCount = index.length;
  for (let t = 0; t < triCount; t += 3) {
    const a = index[t]! * 3;
    const b = index[t + 1]! * 3;
    const c = index[t + 2]! * 3;
    const ax = positions[a]!, ay = positions[a + 1]!, az = positions[a + 2]!;
    const ux = positions[b]! - ax, uy = positions[b + 1]! - ay, uz = positions[b + 2]! - az;
    const vx = positions[c]! - ax, vy = positions[c + 1]! - ay, vz = positions[c + 2]! - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    out[a]! += nx; out[a + 1]! += ny; out[a + 2]! += nz;
    out[b]! += nx; out[b + 1]! += ny; out[b + 2]! += nz;
    out[c]! += nx; out[c + 1]! += ny; out[c + 2]! += nz;
  }
  const vCount = weld.length;
  for (let i = 0; i < vCount; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      const ci = canon * 3, ii = i * 3;
      out[ci]! += out[ii]!;
      out[ci + 1]! += out[ii + 1]!;
      out[ci + 2]! += out[ii + 2]!;
    }
  }
  for (let i = 0; i < vCount; i++) {
    if (weld[i]! === i) {
      const ii = i * 3;
      const x = out[ii]!, y = out[ii + 1]!, z = out[ii + 2]!;
      const inv = 1 / (Math.hypot(x, y, z) || 1);
      out[ii] = x * inv;
      out[ii + 1] = y * inv;
      out[ii + 2] = z * inv;
    }
  }
  for (let i = 0; i < vCount; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      const ci = canon * 3, ii = i * 3;
      out[ii] = out[ci]!;
      out[ii + 1] = out[ci + 1]!;
      out[ii + 2] = out[ci + 2]!;
    }
  }
}

let tanScratchT: Float32Array | undefined;
let tanUvWeight: Float32Array | undefined;
let tanUvWeightNext: Float32Array | undefined;
let tanUvCount: Uint16Array | undefined;

/**
 * Computes smooth per-vertex UV-quality weight in [0, 1]:
 * 1.0 on healthy consistently-wound UV regions, 0.0 on vertices touching
 * collapsed (|det| < 1e-11) or mirrored UV triangles, smoothed 3 passes
 * across edges so normal-map / bump detail fades smoothly without per-triangle shards.
 */
function buildVertexUvWeight(
  uv: Float32Array,
  index: Uint32Array,
  weld: Uint32Array,
): Float32Array {
  const vCount = weld.length;
  const triCount = index.length;
  // Determine dominant UV winding sign across the atlas
  let signedArea = 0;
  for (let t = 0; t < triCount; t += 3) {
    const ia = index[t]!, ib = index[t + 1]!, ic = index[t + 2]!;
    signedArea += (uv[ib * 2]! - uv[ia * 2]!) * (uv[ic * 2 + 1]! - uv[ia * 2 + 1]!)
      - (uv[ic * 2]! - uv[ia * 2]!) * (uv[ib * 2 + 1]! - uv[ia * 2 + 1]!);
  }
  const winding = signedArea >= 0 ? 1 : -1;

  const w = new Float32Array(vCount);
  w.fill(1);
  for (let t = 0; t < triCount; t += 3) {
    const ia = index[t]!, ib = index[t + 1]!, ic = index[t + 2]!;
    const du1 = uv[ib * 2]! - uv[ia * 2]!, dv1 = uv[ib * 2 + 1]! - uv[ia * 2 + 1]!;
    const du2 = uv[ic * 2]! - uv[ia * 2]!, dv2 = uv[ic * 2 + 1]! - uv[ia * 2 + 1]!;
    const det = du1 * dv2 - du2 * dv1;
    // Mark vertices of collapsed or mirrored UV triangles as 0
    if (det * winding <= 1e-10) {
      w[weld[ia]!] = 0;
      w[weld[ib]!] = 0;
      w[weld[ic]!] = 0;
    }
  }
  for (let i = 0; i < vCount; i++) w[i] = w[weld[i]!]!;

  // Smooth 3 passes across welded triangle edges so transitions are gradual
  const next = new Float32Array(vCount);
  const count = new Uint16Array(vCount);
  for (let pass = 0; pass < 3; pass++) {
    next.fill(0);
    count.fill(0);
    for (let t = 0; t < triCount; t += 3) {
      const a = weld[index[t]!]!, b = weld[index[t + 1]!]!, c = weld[index[t + 2]!]!;
      const avg = (w[a]! + w[b]! + w[c]!) / 3;
      next[a]! += avg; count[a]! += 1;
      next[b]! += avg; count[b]! += 1;
      next[c]! += avg; count[c]! += 1;
    }
    for (let i = 0; i < vCount; i++) {
      if (weld[i]! === i) {
        const c = count[i]!;
        // Keep zero-marked vertices strictly 0 so broken triangles never leak back in
        w[i] = w[i]! === 0 ? 0 : (c > 0 ? next[i]! / c : w[i]!);
      }
    }
    for (let i = 0; i < vCount; i++) w[i] = w[weld[i]!]!;
  }
  return w;
}

/**
 * Computes smooth welded per-vertex tangents:
 * xyz = unit +u tangent (accumulated only from healthy consistently-wound triangles),
 * w   = smooth per-vertex UV quality weight in [0, 1] (0 on mirrored/collapsed UV patches).
 */
function computeWeldedTangents(
  positions: Float32Array,
  normals: Float32Array,
  uv: Float32Array,
  index: Uint32Array,
  weld: Uint32Array,
  uvWeight: Float32Array,
  dominantWinding: number,
  out: Float32Array,
): void {
  const vCount = weld.length;
  if (!tanScratchT || tanScratchT.length !== vCount * 3) {
    tanScratchT = new Float32Array(vCount * 3);
  }
  const accT = tanScratchT;
  accT.fill(0);

  const triCount = index.length;
  for (let t = 0; t < triCount; t += 3) {
    const ia = index[t]!;
    const ib = index[t + 1]!;
    const ic = index[t + 2]!;
    const du1 = uv[ib * 2]! - uv[ia * 2]!;
    const dv1 = uv[ib * 2 + 1]! - uv[ia * 2 + 1]!;
    const du2 = uv[ic * 2]! - uv[ia * 2]!;
    const dv2 = uv[ic * 2 + 1]! - uv[ia * 2 + 1]!;
    const det = du1 * dv2 - du2 * dv1;
    if (det * dominantWinding <= 1e-12) continue;

    const a = ia * 3, b = ib * 3, c = ic * 3;
    const e1x = positions[b]! - positions[a]!, e1y = positions[b + 1]! - positions[a + 1]!, e1z = positions[b + 2]! - positions[a + 2]!;
    const e2x = positions[c]! - positions[a]!, e2y = positions[c + 1]! - positions[a + 1]!, e2z = positions[c + 2]! - positions[a + 2]!;

    const tx = dominantWinding * (e1x * dv2 - e2x * dv1);
    const ty = dominantWinding * (e1y * dv2 - e2y * dv1);
    const tz = dominantWinding * (e1z * dv2 - e2z * dv1);

    accT[a]! += tx; accT[a + 1]! += ty; accT[a + 2]! += tz;
    accT[b]! += tx; accT[b + 1]! += ty; accT[b + 2]! += tz;
    accT[c]! += tx; accT[c + 1]! += ty; accT[c + 2]! += tz;
  }

  for (let i = 0; i < vCount; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      const ci = canon * 3, ii = i * 3;
      accT[ci]! += accT[ii]!; accT[ci + 1]! += accT[ii + 1]!; accT[ci + 2]! += accT[ii + 2]!;
    }
  }

  for (let i = 0; i < vCount; i++) {
    if (weld[i]! !== i) continue;
    const ii = i * 3;
    const nx = normals[ii]!, ny = normals[ii + 1]!, nz = normals[ii + 2]!;
    let tx = accT[ii]!, ty = accT[ii + 1]!, tz = accT[ii + 2]!;
    const ndt = nx * tx + ny * ty + nz * tz;
    tx -= nx * ndt;
    ty -= ny * ndt;
    tz -= nz * ndt;
    const tLen = Math.hypot(tx, ty, tz);
    const o4 = i * 4;
    if (tLen > 1e-12) {
      const inv = 1 / tLen;
      out[o4] = tx * inv; out[o4 + 1] = ty * inv; out[o4 + 2] = tz * inv; out[o4 + 3] = uvWeight[i]!;
    } else {
      const ux = Math.abs(ny) < 0.99 ? 0 : 1;
      const uy = Math.abs(ny) < 0.99 ? 1 : 0;
      const fx = uy * nz;
      const fy = -ux * nz;
      const fz = ux * ny - uy * nx;
      const inv = 1 / (Math.hypot(fx, fy, fz) || 1);
      out[o4] = fx * inv; out[o4 + 1] = fy * inv; out[o4 + 2] = fz * inv; out[o4 + 3] = 0;
    }
  }

  for (let i = 0; i < vCount; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      const c4 = canon * 4, i4 = i * 4;
      out[i4] = out[c4]!;
      out[i4 + 1] = out[c4 + 1]!;
      out[i4 + 2] = out[c4 + 2]!;
      out[i4 + 3] = uvWeight[i]!;
    }
  }
}

function applyControls(s: Shen, cfg: GameMotionSettings): void {
  const swing = cfg.swingDeg * DEG;
  s.ripple = {
    ...DEFAULT_FIN_WAVE,
    waves: cfg.waves,
    swing,
    rim: swing * (74 / 66),
  };
  s.idle = {
    ...DEFAULT_IDLE_MOTION,
    breath: cfg.breath,
    curls: cfg.curls,
    looks: cfg.looks,
    drifts: cfg.drifts,
  };
  s.controls.course = undefined;
  s.controls.pace = cfg.pace * s.fullPace;
  s.controls.turn = cfg.turn * s.fullTurn;
  s.controls.climb = cfg.climb * s.fullClimb;
  s.controls.look = undefined;
  s.controls.reach = undefined;
}

self.onmessage = async (event: MessageEvent<Incoming>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    try {
      const q = msg.version ? `?v=${encodeURIComponent(msg.version)}` : '';
      const [headRes, binRes] = await Promise.all([
        fetch(new URL(`shen.json${q}`, msg.dataBaseUrl)),
        fetch(new URL(`shen.bin${q}`, msg.dataBaseUrl)),
      ]);
      if (!headRes.ok || !binRes.ok) throw new Error('Failed to fetch Shen creature data');
      const [head, bin] = await Promise.all([headRes.text(), binRes.arrayBuffer()]);
      creature = unpackCreature(head, bin);
      // Build UV-aware weld map for tangents: welds vertices sharing both 3D weld
      // and UV coordinate (internal limb-group splits), while keeping UV seam cuts separate
      // so opposing +u tangents across a cut never cancel each other out.
      {
        const vCount = creature.weld.length;
        uvWeld = new Uint32Array(vCount);
        const map = new Map<string, number>();
        for (let i = 0; i < vCount; i++) {
          const key = `${creature.weld[i]}:${Math.round(creature.uv[i * 2]! * 1e6)},${Math.round(creature.uv[i * 2 + 1]! * 1e6)}`;
          let canon = map.get(key);
          if (canon === undefined) {
            canon = i;
            map.set(key, canon);
          }
          uvWeld[i] = canon;
        }
        vertexUvWeight = buildVertexUvWeight(creature.uv, creature.index, creature.weld);
        let area = 0;
        for (let t = 0; t < creature.index.length; t += 3) {
          const ia = creature.index[t]!, ib = creature.index[t + 1]!, ic = creature.index[t + 2]!;
          area += (creature.uv[ib * 2]! - creature.uv[ia * 2]!) * (creature.uv[ic * 2 + 1]! - creature.uv[ia * 2 + 1]!)
            - (creature.uv[ic * 2]! - creature.uv[ia * 2]!) * (creature.uv[ib * 2 + 1]! - creature.uv[ia * 2 + 1]!);
        }
        dominantUvWinding = area >= 0 ? 1 : -1;
      }
      shen = new Shen(creature, {
        lengthM: SIM_LENGTH_M,
        seed: 1,
        begins: 'sculpture',
      });
      applyControls(shen, settings);

      const vertices = new Float32Array(creature.position.length);
      const normals = new Float32Array(creature.position.length);
      const tangents = new Float32Array((creature.position.length / 3) * 4);
      shen.vertices(shen.position, vertices);

      // Compute fixed normalization from the initial sculpture pose (after -90° Y rotation)
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < vertices.length; i += 3) {
        const rx = -vertices[i + 2]!;
        const ry = vertices[i + 1]!;
        const rz = vertices[i]!;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;
        if (rz < minZ) minZ = rz;
        if (rz > maxZ) maxZ = rz;
      }
      centerX = 0.5 * (minX + maxX);
      centerY = 0.5 * (minY + maxY);
      centerZ = 0.5 * (minZ + maxZ);
      const maxSpan = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
      scale = msg.worldSize / maxSpan;

      transformVerticesInPlace(vertices);
      computeWeldedNormals(vertices, creature.index, creature.weld, normals);
      computeWeldedTangents(vertices, normals, creature.uv, creature.index, uvWeld!, vertexUvWeight!, dominantUvWinding, tangents);

      const index = new Uint32Array(creature.index);
      const uv = new Float32Array(creature.uv);
      // Extract the tip UV of every limb/tentacle/claw/tendril/feeler/whisker.
      const limbTipUvs = new Float32Array(creature.limbs.length * 2);
      for (let li = 0; li < creature.limbs.length; li++) {
        const skin = creature.limbs[li]!.skin;
        let bestScore = -1;
        let bestV = skin.point[0] ?? 0;
        for (let i = 0; i < skin.point.length; i++) {
          const score = skin.piece[i]! + skin.along[i]!;
          if (score > bestScore) {
            bestScore = score;
            bestV = skin.point[i]!;
          }
        }
        limbTipUvs[li * 2] = creature.uv[bestV * 2]!;
        limbTipUvs[li * 2 + 1] = creature.uv[bestV * 2 + 1]!;
      }
      self.postMessage(
        {
          type: 'ready',
          vertices,
          normals,
          tangents,
          index,
          uv,
          limbTipUvs,
          settings,
        },
        [vertices.buffer, normals.buffer, tangents.buffer, index.buffer, uv.buffer, limbTipUvs.buffer],
      );
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (!shen || !creature) return;

  if (msg.type === 'settings') {
    settings = { ...settings, ...msg.settings };
    return;
  }

  if (msg.type === 'resetSculpture') {
    shen.standAsSculpture();
    applyControls(shen, settings);
    const vertices = new Float32Array(creature.position.length);
    const normals = new Float32Array(creature.position.length);
    const tangents = new Float32Array((creature.position.length / 3) * 4);
    shen.vertices(shen.position, vertices);
    transformVerticesInPlace(vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    computeWeldedTangents(vertices, normals, creature.uv, creature.index, uvWeld!, vertexUvWeight!, dominantUvWinding, tangents);
    self.postMessage(
      {
        type: 'frame',
        reset: true,
        vertices,
        normals,
        tangents,
      },
      [vertices.buffer, normals.buffer, tangents.buffer],
    );
    return;
  }

  if (msg.type === 'step') {
    const wallDt = Math.min(msg.dt, 1 / 30);
    const froudeScale = Math.sqrt(SIM_LENGTH_M / Math.max(settings.lengthM, 0.5));
    const dt = wallDt * froudeScale * Math.max(0.05, settings.timeScale);
    if (!settings.paused) {
      applyControls(shen, settings);
      const maxSteps = Math.max(1, Math.min(8, Math.ceil(settings.timeScale * froudeScale * 2)));
      shen.stepSimulation(dt, maxSteps);
    }
    const vertices =
      msg.posBuffer && msg.posBuffer.length === creature.position.length
        ? msg.posBuffer
        : new Float32Array(creature.position.length);
    const normals =
      msg.normBuffer && msg.normBuffer.length === creature.position.length
        ? msg.normBuffer
        : new Float32Array(creature.position.length);
    const tangents =
      msg.tanBuffer && msg.tanBuffer.length === (creature.position.length / 3) * 4
        ? msg.tanBuffer
        : new Float32Array((creature.position.length / 3) * 4);
    shen.vertices(shen.position, vertices);
    transformVerticesInPlace(vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    computeWeldedTangents(vertices, normals, creature.uv, creature.index, uvWeld!, vertexUvWeight!, dominantUvWinding, tangents);
    self.postMessage(
      {
        type: 'frame',
        vertices,
        normals,
        tangents,
      },
      [vertices.buffer, normals.buffer, tangents.buffer],
    );
  }
};
