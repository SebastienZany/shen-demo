import {
  DEFAULT_FIN_WAVE,
  DEFAULT_IDLE_MOTION,
  Shen,
  unpackCreature,
  type Collider,
  type Creature,
  type Vec3,
} from '../movement/src/index.ts';

export interface SimSettings {
  readonly paused: boolean;
  readonly autoSwim: boolean;
  readonly holdPlace: boolean;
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
  readonly lookTarget?: Vec3 | undefined;
  readonly reachTarget?: Vec3 | undefined;
  readonly pillar?: { readonly at: Vec3; readonly radius: number; readonly height: number } | undefined;
}

type Incoming =
  | { readonly type: 'init'; readonly baseUrl: string }
  | { readonly type: 'settings'; readonly settings: SimSettings }
  | { readonly type: 'resetSculpture' }
  | {
      readonly type: 'step';
      readonly dt: number;
      readonly posBuffer?: Float32Array<ArrayBuffer>;
      readonly normBuffer?: Float32Array<ArrayBuffer>;
    };

const DEG = Math.PI / 180;
const LENGTH_M = 4;
/** Max pillar glide speed in body-lengths per scaled second (keeps collisions smooth without solver stalls). */
const PILLAR_PACE = 0.1;

let creature: Creature | undefined;
let shen: Shen | undefined;
let settings: SimSettings = {
  paused: false,
  autoSwim: false,
  holdPlace: false,
  lengthM: 50,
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
let autoTime = 0;
let pillarPos: [number, number, number] | undefined;
let homePos: [number, number, number] | undefined;
let homeHeading: number | undefined;
const holdCurrent: [number, number, number] = [0, 0, 0];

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

function applyControls(s: Shen, cfg: SimSettings, dt: number): void {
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
    drifts: cfg.holdPlace ? 0 : cfg.drifts,
  };

  if (cfg.pillar) {
    const [tx, ty, tz] = cfg.pillar.at;
    if (!pillarPos) {
      pillarPos = [tx, ty, tz];
    } else {
      const dx = tx - pillarPos[0];
      const dy = ty - pillarPos[1];
      const dz = tz - pillarPos[2];
      const dist = Math.hypot(dx, dy, dz);
      const maxMove = (PILLAR_PACE * s.lengthM * dt) / s.scaledS;
      if (dist > 1e-6) {
        const share = Math.min(1, maxMove / dist);
        pillarPos[0] += dx * share;
        pillarPos[1] += dy * share;
        pillarPos[2] += dz * share;
      }
    }
    const [px, py, pz] = pillarPos;
    const halfH = cfg.pillar.height / 2;
    const collider: Collider = {
      id: 'pillar',
      line: [
        [px, py - halfH, pz],
        [px, py + halfH, pz],
      ],
      radius: cfg.pillar.radius,
    };
    s.colliders = [collider];
  } else {
    pillarPos = undefined;
    s.colliders = [];
  }

  if (cfg.holdPlace) {
    const pos = s.position;
    if (!homePos || homeHeading === undefined) {
      homePos = [pos[0], pos[1], pos[2]];
      homeHeading = s.heading;
    }
    const hRad = homeHeading * DEG;
    const fx = Math.sin(hRad);
    const fz = Math.cos(hRad);
    // Right/left lateral unit vector perpendicular to heading
    const sx = fz;
    const sz = -fx;
    const dx = homePos[0] - pos[0];
    const dy = homePos[1] - pos[1];
    const dz = homePos[2] - pos[2];
    const fwdErr = dx * fx + dz * fz;
    const sideErr = dx * sx + dz * sz;
    const backIn = 2.5 * s.scaledS;
    const maxPace = 0.45 * s.fullPace;
    const maxClimb = 0.45 * s.fullClimb;
    s.controls.pace = Math.max(-maxPace, Math.min(maxPace, fwdErr / backIn));
    s.controls.climb = Math.max(-maxClimb, Math.min(maxClimb, dy / backIn));
    s.controls.course = homeHeading;
    s.controls.turn = 0;
    // Gentle lateral restoring flow cancels slow sideways slip from asymmetric limb curls
    const maxLat = 0.25 * s.fullPace;
    const latSpeed = Math.max(-maxLat, Math.min(maxLat, sideErr / (3.5 * s.scaledS)));
    holdCurrent[0] = sx * latSpeed;
    holdCurrent[1] = 0;
    holdCurrent[2] = sz * latSpeed;
  } else {
    homePos = undefined;
    homeHeading = undefined;
    holdCurrent[0] = 0;
    holdCurrent[1] = 0;
    holdCurrent[2] = 0;
    s.controls.course = undefined;
    if (cfg.autoSwim) {
      autoTime += dt;
      s.controls.pace = 0.55 * s.fullPace;
      s.controls.turn = Math.sin(autoTime * 0.25) * 0.35 * s.fullTurn;
      s.controls.climb = Math.sin(autoTime * 0.18 + 0.7) * 0.2 * s.fullClimb;
    } else {
      s.controls.pace = cfg.pace * s.fullPace;
      s.controls.turn = cfg.turn * s.fullTurn;
      s.controls.climb = cfg.climb * s.fullClimb;
    }
  }

  s.controls.look = cfg.lookTarget;
  if (cfg.reachTarget) {
    s.controls.reach = [{ limbs: ['arm1, left', 'arm2, left', 'feeler, left'], at: cfg.reachTarget }];
  } else {
    s.controls.reach = undefined;
  }
}

self.onmessage = async (event: MessageEvent<Incoming>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    try {
      const [headRes, binRes] = await Promise.all([
        fetch(new URL('shen.json', msg.baseUrl)),
        fetch(new URL('shen.bin', msg.baseUrl)),
      ]);
      if (!headRes.ok || !binRes.ok) throw new Error('Failed to fetch creature data');
      const [head, bin] = await Promise.all([headRes.text(), binRes.arrayBuffer()]);
      creature = unpackCreature(head, bin);
      shen = new Shen(creature, {
        lengthM: LENGTH_M,
        seed: 1,
        begins: 'sculpture',
        water: (_x, _y, _z, _time, out) => {
          out[0] = holdCurrent[0];
          out[1] = holdCurrent[1];
          out[2] = holdCurrent[2];
        },
      });

      const vertices = new Float32Array(creature.position.length);
      const normals = new Float32Array(creature.position.length);
      shen.vertices([0, 0, 0], vertices);
      computeWeldedNormals(vertices, creature.index, creature.weld, normals);

      const index = new Uint32Array(creature.index);
      const uv = new Float32Array(creature.uv);
      const weld = new Uint32Array(creature.weld);

      // Compute per-vertex local eye coordinates (u, v in [-1, 1], mask in [0, 1]) from creature.eyes
      // so skin shaders can render a crisp cuttlefish iris & W-pupil locked to both moving eyes.
      const eyeData = new Float32Array((creature.position.length / 3) * 4);
      for (const eye of creature.eyes) {
        const pts = eye.point;
        const along = eye.along;
        let cx = 0, cy = 0, cz = 0, count = 0;
        for (let k = 0; k < pts.length; k++) {
          if (along[k]! <= 0.85) continue;
          const p = pts[k]! * 3;
          cx += vertices[p]!;
          cy += vertices[p + 1]!;
          cz += vertices[p + 2]!;
          count++;
        }
        if (count === 0) continue;
        cx /= count; cy /= count; cz /= count;
        const lx = eye.looks[0]!, ly = eye.looks[1]!, lz = eye.looks[2]!;
        let hx = lz, hy = 0, hz = -lx;
        const hLen = Math.hypot(hx, hy, hz) || 1;
        hx /= hLen; hz /= hLen;
        let ux = ly * hz - lz * hy;
        let uy = lz * hx - lx * hz;
        let uz = lx * hy - ly * hx;
        if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; }
        const uLen = Math.hypot(ux, uy, uz) || 1;
        ux /= uLen; uy /= uLen; uz /= uLen;
        let maxU = 1e-4, maxV = 1e-4;
        for (let k = 0; k < pts.length; k++) {
          if (along[k]! <= 0.85) continue;
          const p = pts[k]! * 3;
          const dx = vertices[p]! - cx, dy = vertices[p + 1]! - cy, dz = vertices[p + 2]! - cz;
          maxU = Math.max(maxU, Math.abs(dx * hx + dy * hy + dz * hz));
          maxV = Math.max(maxV, Math.abs(dx * ux + dy * uy + dz * uz));
        }
        for (let k = 0; k < pts.length; k++) {
          const vIdx = pts[k]!;
          const p = vIdx * 3;
          const dx = vertices[p]! - cx, dy = vertices[p + 1]! - cy, dz = vertices[p + 2]! - cz;
          const eu = (dx * hx + dy * hy + dz * hz) / maxU;
          const ev = (dx * ux + dy * uy + dz * uz) / maxV;
          const m = along[k]!;
          if (m > eyeData[vIdx * 4 + 2]!) {
            eyeData[vIdx * 4] = eu;
            eyeData[vIdx * 4 + 1] = ev;
            eyeData[vIdx * 4 + 2] = m;
            eyeData[vIdx * 4 + 3] = 1;
          }
        }
      }

      self.postMessage(
        {
          type: 'ready',
          vertices,
          normals,
          index,
          uv,
          weld,
          eyeData,
          position: shen.position,
          heading: shen.heading,
          lengthM: shen.lengthM,
        },
        [vertices.buffer, normals.buffer, index.buffer, uv.buffer, weld.buffer, eyeData.buffer],
      );
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (!shen || !creature) return;

  if (msg.type === 'settings') {
    settings = msg.settings;
    if (!settings.pillar) pillarPos = undefined;
    return;
  }

  if (msg.type === 'resetSculpture') {
    autoTime = 0;
    pillarPos = undefined;
    homePos = undefined;
    homeHeading = undefined;
    holdCurrent[0] = 0;
    holdCurrent[1] = 0;
    holdCurrent[2] = 0;
    shen.standAsSculpture();
    const vertices = new Float32Array(creature.position.length);
    const normals = new Float32Array(creature.position.length);
    shen.vertices([0, 0, 0], vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    self.postMessage(
      {
        type: 'frame',
        reset: true,
        vertices,
        normals,
        position: shen.position,
        heading: shen.heading,
        speed: Math.hypot(...shen.speed),
        pillarAt: pillarPos ? [...pillarPos] : undefined,
        stepMs: 0,
      },
      [vertices.buffer, normals.buffer],
    );
    return;
  }

  if (msg.type === 'step') {
    const t0 = performance.now();
    const wallDt = Math.min(msg.dt, 1 / 30);
    // Froude hydrodynamic scaling: a creature of length L moves sqrt(L / LENGTH_M) slower in real time
    // while keeping preview geometry/camera/shadows framed cleanly at LENGTH_M scene units.
    const froudeScale = Math.sqrt(LENGTH_M / Math.max(settings.lengthM, 0.5));
    const dt = wallDt * froudeScale * Math.max(0.05, settings.timeScale);
    if (!settings.paused) {
      applyControls(shen, settings, dt);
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
    shen.vertices([0, 0, 0], vertices);
    computeWeldedNormals(vertices, creature.index, creature.weld, normals);
    const stepMs = performance.now() - t0;
    const realSpeed = Math.hypot(...shen.speed) / froudeScale;
    self.postMessage(
      {
        type: 'frame',
        vertices,
        normals,
        position: shen.position,
        heading: shen.heading,
        speed: realSpeed,
        pillarAt: pillarPos ? [...pillarPos] : undefined,
        stepMs,
      },
      [vertices.buffer, normals.buffer],
    );
  }
};
