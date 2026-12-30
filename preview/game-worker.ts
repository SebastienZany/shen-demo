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
    };

const DEG = Math.PI / 180;
const SIM_LENGTH_M = 4;

let creature: Creature | undefined;
let shen: Shen | undefined;
let scale = 1;
let centerX = 0;
let centerY = 0;
let centerZ = 0;

let settings: GameMotionSettings = {
  paused: false,
  lengthM: 100,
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
      shen = new Shen(creature, {
        lengthM: SIM_LENGTH_M,
        seed: 1,
        begins: 'sculpture',
      });
      applyControls(shen, settings);

      const vertices = new Float32Array(creature.position.length);
      const normals = new Float32Array(creature.position.length);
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

      const index = new Uint32Array(creature.index);
      const uv = new Float32Array(creature.uv);
      self.postMessage(
        {
          type: 'ready',
          vertices,
          normals,
          index,
          uv,
          settings,
        },
        [vertices.buffer, normals.buffer, index.buffer, uv.buffer],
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
    shen.vertices(shen.position, vertices);
    transformVerticesInPlace(vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    self.postMessage(
      {
        type: 'frame',
        reset: true,
        vertices,
        normals,
      },
      [vertices.buffer, normals.buffer],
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
    shen.vertices(shen.position, vertices);
    transformVerticesInPlace(vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    self.postMessage(
      {
        type: 'frame',
        vertices,
        normals,
      },
      [vertices.buffer, normals.buffer],
    );
  }
};
