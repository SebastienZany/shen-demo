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
  | { readonly type: 'step'; readonly dt: number; readonly buffer?: Float32Array<ArrayBuffer> };

const DEG = Math.PI / 180;
const LENGTH_M = 4;

let creature: Creature | undefined;
let shen: Shen | undefined;
let settings: SimSettings = {
  paused: false,
  autoSwim: true,
  pace: 0.6,
  turn: 0,
  climb: 0,
  waves: 2.4,
  swingDeg: 66,
  breath: 0.35,
  curls: 1,
  looks: 1,
  drifts: 1,
};
let autoTime = 0;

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
    drifts: cfg.drifts,
  };

  if (cfg.pillar) {
    const [px, py, pz] = cfg.pillar.at;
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
    s.colliders = [];
  }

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

  s.controls.look = cfg.lookTarget;
  if (cfg.reachTarget) {
    s.controls.reach = [
      { limbs: ['arm1, left', 'arm2, left', 'feeler, left'], at: cfg.reachTarget },
    ];
  } else if (cfg.pillar) {
    s.controls.reach = undefined;
  } else {
    s.controls.reach = undefined;
  }
}

self.onmessage = async (event: MessageEvent<Incoming>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    try {
      const [headRes, binRes] = await Promise.all([
        fetch(new URL('data/shen.json', msg.baseUrl)),
        fetch(new URL('data/shen.bin', msg.baseUrl)),
      ]);
      if (!headRes.ok || !binRes.ok) throw new Error('Failed to fetch creature data');
      const [head, bin] = await Promise.all([headRes.json(), binRes.arrayBuffer()]);
      creature = unpackCreature(head, bin);
      shen = new Shen(creature, { lengthM: LENGTH_M, seed: 1, begins: 'sculpture' });

      const vertices = shen.vertices([0, 0, 0]);
      const index = new Uint32Array(creature.index);
      const uv = new Float32Array(creature.uv);
      const weld = new Uint32Array(creature.weld);
      self.postMessage(
        {
          type: 'ready',
          vertices,
          index,
          uv,
          weld,
          position: shen.position,
          heading: shen.heading,
          lengthM: shen.lengthM,
        },
        [vertices.buffer, index.buffer, uv.buffer, weld.buffer],
      );
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (!shen || !creature) return;

  if (msg.type === 'settings') {
    settings = msg.settings;
    return;
  }

  if (msg.type === 'resetSculpture') {
    autoTime = 0;
    shen.standAsSculpture();
    const out = new Float32Array(creature.position.length);
    shen.vertices([0, 0, 0], out);
    self.postMessage(
      {
        type: 'frame',
        vertices: out,
        position: shen.position,
        heading: shen.heading,
        speed: Math.hypot(...shen.speed),
        stepMs: 0,
      },
      [out.buffer],
    );
    return;
  }

  if (msg.type === 'step') {
    const t0 = performance.now();
    if (!settings.paused) {
      applyControls(shen, settings, msg.dt);
      shen.stepSimulation(Math.min(msg.dt, 0.05), 3);
    }
    const out = msg.buffer && msg.buffer.length === creature.position.length
      ? msg.buffer
      : new Float32Array(creature.position.length);
    shen.vertices([0, 0, 0], out);
    const stepMs = performance.now() - t0;
    self.postMessage(
      {
        type: 'frame',
        vertices: out,
        position: shen.position,
        heading: shen.heading,
        speed: Math.hypot(...shen.speed),
        stepMs,
      },
      [out.buffer],
    );
  }
};
