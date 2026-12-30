import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Vec3 } from '../movement/src/index.ts';
import type { SimSettings } from './sim-worker.ts';

type MaterialMode = 'nacre' | 'dark' | 'clay' | 'wire';
type InteractionMode = 'orbit' | 'look' | 'reach' | 'pillar';

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;

// Standard Three.js renderer with ACES tone mapping + standard PCFSoftShadowMap
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f17);
scene.fog = new THREE.FogExp2(0x0b0f17, 0.025);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(4.5, 2.2, 5.2);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.8;
controls.maxDistance = 30;

// Clean three-point + hemisphere studio rig
const hemi = new THREE.HemisphereLight(0x88b4e8, 0x1a212e, 0.85);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
sun.position.set(6, 9, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 30;
const shadowExtent = 5.5;
sun.shadow.camera.left = -shadowExtent;
sun.shadow.camera.right = shadowExtent;
sun.shadow.camera.top = shadowExtent;
sun.shadow.camera.bottom = -shadowExtent;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun);
scene.add(sun.target);

const rimLight = new THREE.DirectionalLight(0x5ea2ff, 0.9);
rimLight.position.set(-7, -3, -6);
scene.add(rimLight);

// Subtle spatial reference grid moving under the creature
const grid = new THREE.GridHelper(60, 60, 0x263246, 0x151c28);
grid.position.y = -2.2;
scene.add(grid);

// Obstacle pillar mesh (visible in pillar mode — scaled to body size, ~0.035 lengths radius)
const pillarRadius = 0.14;
const pillarHeight = 3.6;
const pillarMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(pillarRadius, pillarRadius, pillarHeight, 24),
  new THREE.MeshStandardMaterial({ color: 0x3b475c, roughness: 0.75, metalness: 0.1 }),
);
pillarMesh.castShadow = true;
pillarMesh.receiveShadow = true;
pillarMesh.visible = false;
scene.add(pillarMesh);

// Target cursor marker (visible in look / reach modes)
const targetMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.08, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0x62a8ff }),
);
targetMarker.visible = false;
scene.add(targetMarker);

// Normal map from the sculpture
const normalMap = new THREE.TextureLoader().load('/data/carving.jpg');
normalMap.flipY = false;

const materials: Record<MaterialMode, THREE.Material> = {
  nacre: new THREE.MeshPhysicalMaterial({
    color: 0xb7c2cc,
    roughness: 0.32,
    metalness: 0.08,
    iridescence: 0.85,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [180, 520],
    clearcoat: 0.65,
    clearcoatRoughness: 0.2,
    normalMap,
    normalScale: new THREE.Vector2(1, 1),
  }),
  dark: new THREE.MeshPhysicalMaterial({
    color: 0x1d232c,
    roughness: 0.26,
    metalness: 0.12,
    iridescence: 0.9,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [220, 480],
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
  }),
  clay: new THREE.MeshStandardMaterial({
    color: 0x9e9589,
    roughness: 0.68,
    metalness: 0.0,
    normalMap,
    normalScale: new THREE.Vector2(1, 1),
  }),
  wire: new THREE.MeshBasicMaterial({
    color: 0x67a4ff,
    wireframe: true,
  }),
};

let shenMesh: THREE.Mesh | undefined;
let geometry: THREE.BufferGeometry | undefined;
// Triple-buffered worker snapshots (prev -> curr) interpolated into geometry's render attributes
let prevPosBuf: Float32Array | undefined;
let currPosBuf: Float32Array | undefined;
let sparePosBuffer: Float32Array | undefined;
let prevNormBuf: Float32Array | undefined;
let currNormBuf: Float32Array | undefined;
let spareNormBuffer: Float32Array | undefined;
let workerBusy = false;
let draggingPillar = false;
// Two-frame interpolation state (prev -> curr at 0..1 on every render frame)
let prevBodyPos = new THREE.Vector3();
let currBodyPos = new THREE.Vector3();
let lastRenderPos = new THREE.Vector3();
let hasRenderPos = false;
let prevPillarPos = new THREE.Vector3();
let currPillarPos = new THREE.Vector3();
let hasPillarPos = false;
let frameReceivedAt = performance.now();
let lastWorkerSentAt = performance.now();
let workerIntervalMs = 20;
let lastBlend = -1;
let simStepMs = 0;
let simHz = 0;
let simFrames = 0;
let currentSpeed = 0;
let interactionMode: InteractionMode = 'orbit';

const settings: SimSettings = {
  paused: false,
  autoSwim: false,
  holdPlace: false,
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

const worker = new Worker(new URL('./sim-worker.ts', import.meta.url), { type: 'module' });

function pushSettings(): void {
  worker.postMessage({ type: 'settings', settings });
}

worker.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (msg.type === 'error') {
    statusEl.textContent = `Error: ${msg.message}`;
    return;
  }

  if (msg.type === 'ready') {
    const vertices = msg.vertices as Float32Array;
    const normals = msg.normals as Float32Array;
    const index = msg.index as Uint32Array;
    const uv = msg.uv as Float32Array;

    prevPosBuf = vertices.slice();
    currPosBuf = vertices;
    sparePosBuffer = new Float32Array(vertices.length);
    prevNormBuf = normals.slice();
    currNormBuf = normals;
    spareNormBuffer = new Float32Array(normals.length);

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals.slice(), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));

    shenMesh = new THREE.Mesh(geometry, materials.nacre);
    shenMesh.castShadow = true;
    shenMesh.receiveShadow = true;
    shenMesh.frustumCulled = false;
    scene.add(shenMesh);

    const [px, py, pz] = msg.position as Vec3;
    prevBodyPos.set(px, py, pz);
    currBodyPos.set(px, py, pz);
    lastRenderPos.set(px, py, pz);
    hasRenderPos = true;
    controls.target.set(px, py, pz);
    camera.position.set(px + 3.8, py + 1.8, pz + 4.4);
    controls.update();

    statusEl.textContent = 'Ready';
    pushSettings();
    return;
  }

  if (msg.type === 'frame' && geometry && shenMesh && prevPosBuf && currPosBuf && prevNormBuf && currNormBuf) {
    const now = performance.now();
    const isReset = Boolean(msg.reset);
    if (!isReset) {
      const dtMs = Math.max(8, Math.min(120, now - frameReceivedAt));
      workerIntervalMs = workerIntervalMs * 0.7 + dtMs * 0.3;
      simFrames++;
    }
    frameReceivedAt = now;
    lastBlend = -1;
    workerBusy = false;

    const incomingPos = msg.vertices as Float32Array;
    const incomingNorm = msg.normals as Float32Array;

    if (isReset) {
      prevPosBuf.set(incomingPos);
      currPosBuf.set(incomingPos);
      prevNormBuf.set(incomingNorm);
      currNormBuf.set(incomingNorm);
      sparePosBuffer = incomingPos;
      spareNormBuffer = incomingNorm;
    } else {
      // Rotate 3 buffers: old prev -> spare (back to worker), old curr -> new prev, incoming -> new curr
      sparePosBuffer = prevPosBuf;
      spareNormBuffer = prevNormBuf;
      prevPosBuf = currPosBuf;
      prevNormBuf = currNormBuf;
      currPosBuf = incomingPos;
      currNormBuf = incomingNorm;
    }

    const [px, py, pz] = msg.position as Vec3;
    if (isReset) {
      prevBodyPos.set(px, py, pz);
      currBodyPos.set(px, py, pz);
      lastRenderPos.set(px, py, pz);
    } else {
      prevBodyPos.copy(currBodyPos);
      currBodyPos.set(px, py, pz);
    }

    if (msg.pillarAt) {
      const [ox, oy, oz] = msg.pillarAt as Vec3;
      if (!hasPillarPos || isReset) {
        prevPillarPos.set(ox, oy, oz);
        currPillarPos.set(ox, oy, oz);
        hasPillarPos = true;
      } else {
        prevPillarPos.copy(currPillarPos);
        currPillarPos.set(ox, oy, oz);
      }
    } else {
      hasPillarPos = false;
    }

    simStepMs = msg.stepMs as number;
    currentSpeed = msg.speed as number;
  }
};

worker.postMessage({ type: 'init', baseUrl: window.location.href });

// Pointer interaction for Look / Reach / Pillar modes
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const hitPoint = new THREE.Vector3();

function updateCursorTarget(clientX: number, clientY: number): void {
  if (interactionMode === 'orbit') return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  if (interactionMode === 'pillar') {
    dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), lastRenderPos);
  } else {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    dragPlane.setFromNormalAndCoplanarPoint(camDir, lastRenderPos);
  }
  if (!raycaster.ray.intersectPlane(dragPlane, hitPoint)) return;

  const target: Vec3 = [hitPoint.x, hitPoint.y, hitPoint.z];
  if (interactionMode === 'look') {
    targetMarker.position.copy(hitPoint);
    targetMarker.visible = true;
    (settings as { lookTarget?: Vec3 }).lookTarget = target;
  } else if (interactionMode === 'reach') {
    targetMarker.position.copy(hitPoint);
    targetMarker.visible = true;
    (settings as { reachTarget?: Vec3 }).reachTarget = target;
  } else if (interactionMode === 'pillar') {
    pillarMesh.visible = true;
    (settings as { pillar?: SimSettings['pillar'] }).pillar = {
      at: [hitPoint.x, lastRenderPos.y, hitPoint.z],
      radius: pillarRadius,
      height: pillarHeight,
    };
  }
  pushSettings();
}

canvas.addEventListener('pointerdown', (e) => {
  if (interactionMode === 'pillar' && e.button === 0) {
    draggingPillar = true;
    controls.enabled = false;
    updateCursorTarget(e.clientX, e.clientY);
  }
});

window.addEventListener('pointerup', () => {
  if (draggingPillar) {
    draggingPillar = false;
    controls.enabled = true;
  }
});

window.addEventListener('pointercancel', () => {
  if (draggingPillar) {
    draggingPillar = false;
    controls.enabled = true;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (interactionMode === 'look' || interactionMode === 'reach' || draggingPillar) {
    updateCursorTarget(e.clientX, e.clientY);
  }
});

// Wire up UI controls
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnSculpture = document.getElementById('btn-sculpture') as HTMLButtonElement;
const btnHold = document.getElementById('btn-hold') as HTMLButtonElement;
const btnAuto = document.getElementById('btn-auto') as HTMLButtonElement;
const selectMaterial = document.getElementById('select-material') as HTMLSelectElement;
const selectMode = document.getElementById('select-mode') as HTMLSelectElement;

function togglePause(): void {
  (settings as { paused: boolean }).paused = !settings.paused;
  btnPlay.textContent = settings.paused ? 'Play' : 'Pause';
  btnPlay.classList.toggle('active', settings.paused);
  pushSettings();
}

btnPlay.addEventListener('click', togglePause);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    togglePause();
  }
});

btnSculpture.addEventListener('click', () => {
  worker.postMessage({ type: 'resetSculpture' });
});

btnHold.addEventListener('click', () => {
  const next = !settings.holdPlace;
  (settings as { holdPlace: boolean; autoSwim: boolean }).holdPlace = next;
  if (next) (settings as { autoSwim: boolean }).autoSwim = false;
  btnHold.classList.toggle('active', settings.holdPlace);
  btnAuto.classList.toggle('active', settings.autoSwim);
  pushSettings();
});

btnAuto.addEventListener('click', () => {
  const next = !settings.autoSwim;
  (settings as { autoSwim: boolean; holdPlace: boolean }).autoSwim = next;
  if (next) (settings as { holdPlace: boolean }).holdPlace = false;
  btnAuto.classList.toggle('active', settings.autoSwim);
  btnHold.classList.toggle('active', settings.holdPlace);
  pushSettings();
});

selectMaterial.addEventListener('change', () => {
  if (shenMesh) shenMesh.material = materials[selectMaterial.value as MaterialMode];
});

selectMode.addEventListener('change', () => {
  interactionMode = selectMode.value as InteractionMode;
  targetMarker.visible = interactionMode === 'look' || interactionMode === 'reach';
  pillarMesh.visible = interactionMode === 'pillar';
  (settings as { lookTarget?: Vec3 }).lookTarget = undefined;
  (settings as { reachTarget?: Vec3 }).reachTarget = undefined;
  if (interactionMode === 'pillar') {
    const px = lastRenderPos.x - 1.6;
    const pz = lastRenderPos.z + 2.4;
    prevPillarPos.set(px, lastRenderPos.y, pz);
    currPillarPos.set(px, lastRenderPos.y, pz);
    hasPillarPos = true;
    pillarMesh.position.set(px, lastRenderPos.y, pz);
    (settings as { pillar?: SimSettings['pillar'] }).pillar = {
      at: [px, lastRenderPos.y, pz],
      radius: pillarRadius,
      height: pillarHeight,
    };
  } else {
    hasPillarPos = false;
    (settings as { pillar?: SimSettings['pillar'] }).pillar = undefined;
  }
  pushSettings();
});

function bindSlider(id: string, outId: string, format: (v: number) => string, onChange: (v: number) => void): void {
  const input = document.getElementById(id) as HTMLInputElement;
  const output = document.getElementById(outId) as HTMLOutputElement;
  input.addEventListener('input', () => {
    const v = Number(input.value);
    output.textContent = format(v);
    onChange(v);
    pushSettings();
  });
}

function formatLength(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2).replace(/\.?0+$/, '')} km` : `${Math.round(m)} m`;
}

const lengthSlider = document.getElementById('ctl-length') as HTMLInputElement;
const lengthOut = document.getElementById('val-length') as HTMLOutputElement;
const scaleButtons = [...document.querySelectorAll<HTMLButtonElement>('.scale-btn')];

function setLengthM(m: number): void {
  const clamped = Math.max(4, Math.min(1600, m));
  (settings as { lengthM: number }).lengthM = clamped;
  lengthSlider.value = Math.log10(clamped).toFixed(4);
  lengthOut.textContent = formatLength(clamped);
  for (const btn of scaleButtons) {
    const target = Number(btn.dataset.length);
    btn.classList.toggle('active', Math.abs(target - clamped) / target < 0.03);
  }
  pushSettings();
}

lengthSlider.addEventListener('input', () => {
  setLengthM(Math.pow(10, Number(lengthSlider.value)));
});
for (const btn of scaleButtons) {
  btn.addEventListener('click', () => setLengthM(Number(btn.dataset.length)));
}

bindSlider('ctl-speed', 'val-speed', (v) => `${v.toFixed(v % 1 === 0 ? 1 : 2)}×`, (v) => {
  (settings as { timeScale: number }).timeScale = v;
});

bindSlider('ctl-pace', 'val-pace', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; holdPlace: boolean; pace: number }).autoSwim = false;
  (settings as { holdPlace: boolean }).holdPlace = false;
  btnAuto.classList.remove('active');
  btnHold.classList.remove('active');
  (settings as { pace: number }).pace = v;
});
bindSlider('ctl-turn', 'val-turn', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; holdPlace: boolean; turn: number }).autoSwim = false;
  (settings as { holdPlace: boolean }).holdPlace = false;
  btnAuto.classList.remove('active');
  btnHold.classList.remove('active');
  (settings as { turn: number }).turn = v;
});
bindSlider('ctl-climb', 'val-climb', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; holdPlace: boolean; climb: number }).autoSwim = false;
  (settings as { holdPlace: boolean }).holdPlace = false;
  btnAuto.classList.remove('active');
  btnHold.classList.remove('active');
  (settings as { climb: number }).climb = v;
});
bindSlider('ctl-waves', 'val-waves', (v) => v.toFixed(1), (v) => {
  (settings as { waves: number }).waves = v;
});
bindSlider('ctl-swing', 'val-swing', (v) => `${v.toFixed(0)}°`, (v) => {
  (settings as { swingDeg: number }).swingDeg = v;
});
bindSlider('ctl-breath', 'val-breath', (v) => v.toFixed(2), (v) => {
  (settings as { breath: number }).breath = v;
});
bindSlider('ctl-curls', 'val-curls', (v) => v.toFixed(2), (v) => {
  (settings as { curls: number }).curls = v;
});
bindSlider('ctl-looks', 'val-looks', (v) => v.toFixed(2), (v) => {
  (settings as { looks: number }).looks = v;
});
bindSlider('ctl-drifts', 'val-drifts', (v) => v.toFixed(2), (v) => {
  (settings as { drifts: number }).drifts = v;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Main render loop
let lastFrame = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
let displayedFps = 60;

const interpPos = new THREE.Vector3();

function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    displayedFps = Math.round(fpsFrames / fpsAcc);
    simHz = Math.round(simFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
    simFrames = 0;
    if (shenMesh) {
      const slowdown = Math.sqrt(settings.lengthM / 4);
      statusEl.textContent = `${displayedFps} fps · ${formatLength(settings.lengthM)} (${slowdown.toFixed(1)}× slower) · ${currentSpeed.toFixed(1)} m/s`;
    }
  }

  if (shenMesh && geometry && prevPosBuf && currPosBuf && prevNormBuf && currNormBuf) {
    // Smoothly interpolate mesh (~0.6ms), camera follow, shadow frustum, and pillar on every render frame
    const blend = settings.paused ? 1 : Math.min(1, (now - frameReceivedAt) / workerIntervalMs);
    if (blend !== lastBlend) {
      lastBlend = blend;
      const posAttr = geometry.attributes.position as THREE.BufferAttribute;
      const normAttr = geometry.attributes.normal as THREE.BufferAttribute;
      const outPos = posAttr.array as Float32Array;
      const outNorm = normAttr.array as Float32Array;
      const inv = 1 - blend;
      const len = outPos.length;
      for (let i = 0; i < len; i++) {
        outPos[i] = prevPosBuf[i]! * inv + currPosBuf[i]! * blend;
        outNorm[i] = prevNormBuf[i]! * inv + currNormBuf[i]! * blend;
      }
      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
    }

    interpPos.lerpVectors(prevBodyPos, currBodyPos, blend);
    if (hasRenderPos) {
      const dx = interpPos.x - lastRenderPos.x;
      const dy = interpPos.y - lastRenderPos.y;
      const dz = interpPos.z - lastRenderPos.z;
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
      controls.target.x += dx;
      controls.target.y += dy;
      controls.target.z += dz;
    }
    lastRenderPos.copy(interpPos);

    if (hasPillarPos) {
      pillarMesh.position.lerpVectors(prevPillarPos, currPillarPos, blend);
    }

    sun.position.set(interpPos.x + 6, interpPos.y + 9, interpPos.z + 5);
    sun.target.position.copy(interpPos);
    grid.position.set(Math.floor(interpPos.x), interpPos.y - 2.2, Math.floor(interpPos.z));

    if (!workerBusy) {
      workerBusy = true;
      const simDt = Math.min((now - lastWorkerSentAt) / 1000, 1 / 30);
      lastWorkerSentAt = now;
      if (sparePosBuffer && spareNormBuffer) {
        const posBuf = sparePosBuffer;
        const normBuf = spareNormBuffer;
        sparePosBuffer = undefined;
        spareNormBuffer = undefined;
        worker.postMessage({ type: 'step', dt: simDt, posBuffer: posBuf, normBuffer: normBuf }, [posBuf.buffer, normBuf.buffer]);
      } else {
        worker.postMessage({ type: 'step', dt: simDt });
      }
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(tick);
