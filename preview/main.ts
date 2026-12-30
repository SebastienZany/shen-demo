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

// Obstacle pillar mesh (visible in pillar mode)
const pillarRadius = 0.35;
const pillarHeight = 5.5;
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
let weldMap: Uint32Array | undefined;
let spareBuffer: Float32Array | undefined;
let workerBusy = false;
let currentPos = new THREE.Vector3();
let prevPos = new THREE.Vector3();
let hasPrevPos = false;
let simStepMs = 0;
let currentSpeed = 0;
let interactionMode: InteractionMode = 'orbit';

const settings: SimSettings = {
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

const worker = new Worker(new URL('./sim-worker.ts', import.meta.url), { type: 'module' });

function pushSettings(): void {
  worker.postMessage({ type: 'settings', settings });
}

/** Computes smooth vertex normals welded across UV seams so no seam lines appear. */
function computeWeldedNormals(geom: THREE.BufferGeometry, weld: Uint32Array): void {
  geom.computeVertexNormals();
  const n = geom.attributes.normal as THREE.BufferAttribute;
  const arr = n.array as Float32Array;
  const count = weld.length;
  // Accumulate duplicates into their canonical welded vertex
  for (let i = 0; i < count; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      arr[canon * 3]! += arr[i * 3]!;
      arr[canon * 3 + 1]! += arr[i * 3 + 1]!;
      arr[canon * 3 + 2]! += arr[i * 3 + 2]!;
    }
  }
  for (let i = 0; i < count; i++) {
    const canon = weld[i]!;
    if (canon === i) {
      const x = arr[i * 3]!;
      const y = arr[i * 3 + 1]!;
      const z = arr[i * 3 + 2]!;
      const len = Math.hypot(x, y, z) || 1;
      arr[i * 3] = x / len;
      arr[i * 3 + 1] = y / len;
      arr[i * 3 + 2] = z / len;
    }
  }
  for (let i = 0; i < count; i++) {
    const canon = weld[i]!;
    if (canon !== i) {
      arr[i * 3] = arr[canon * 3]!;
      arr[i * 3 + 1] = arr[canon * 3 + 1]!;
      arr[i * 3 + 2] = arr[canon * 3 + 2]!;
    }
  }
  n.needsUpdate = true;
}

worker.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (msg.type === 'error') {
    statusEl.textContent = `Error: ${msg.message}`;
    return;
  }

  if (msg.type === 'ready') {
    const vertices = msg.vertices as Float32Array;
    const index = msg.index as Uint32Array;
    const uv = msg.uv as Float32Array;
    weldMap = msg.weld as Uint32Array;

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    computeWeldedNormals(geometry, weldMap);

    spareBuffer = new Float32Array(vertices.length);

    shenMesh = new THREE.Mesh(geometry, materials.nacre);
    shenMesh.castShadow = true;
    shenMesh.receiveShadow = true;
    shenMesh.frustumCulled = false;
    scene.add(shenMesh);

    const [px, py, pz] = msg.position as Vec3;
    currentPos.set(px, py, pz);
    prevPos.copy(currentPos);
    hasPrevPos = true;
    controls.target.copy(currentPos);
    camera.position.set(px + 3.8, py + 1.8, pz + 4.4);
    controls.update();

    statusEl.textContent = 'Ready';
    pushSettings();
    return;
  }

  if (msg.type === 'frame' && geometry && weldMap) {
    workerBusy = false;
    const incoming = msg.vertices as Float32Array;
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const oldBuf = posAttr.array as Float32Array;
    posAttr.array = incoming;
    posAttr.needsUpdate = true;
    spareBuffer = oldBuf;

    computeWeldedNormals(geometry, weldMap);

    const [px, py, pz] = msg.position as Vec3;
    currentPos.set(px, py, pz);
    if (hasPrevPos) {
      const dx = currentPos.x - prevPos.x;
      const dy = currentPos.y - prevPos.y;
      const dz = currentPos.z - prevPos.z;
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
      controls.target.x += dx;
      controls.target.y += dy;
      controls.target.z += dz;
    }
    prevPos.copy(currentPos);
    hasPrevPos = true;

    // Keep directional shadow frustum centered on Shen
    sun.position.set(currentPos.x + 6, currentPos.y + 9, currentPos.z + 5);
    sun.target.position.copy(currentPos);
    grid.position.set(Math.floor(currentPos.x), currentPos.y - 2.2, Math.floor(currentPos.z));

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

  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  dragPlane.setFromNormalAndCoplanarPoint(camDir, currentPos);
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
    pillarMesh.position.set(hitPoint.x, currentPos.y, hitPoint.z);
    pillarMesh.visible = true;
    (settings as { pillar?: SimSettings['pillar'] }).pillar = {
      at: [hitPoint.x, currentPos.y, hitPoint.z],
      radius: pillarRadius,
      height: pillarHeight,
    };
  }
  pushSettings();
}

canvas.addEventListener('pointermove', (e) => {
  if (interactionMode === 'look' || interactionMode === 'reach' || (interactionMode === 'pillar' && e.buttons === 1)) {
    updateCursorTarget(e.clientX, e.clientY);
  }
});

// Wire up UI controls
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnSculpture = document.getElementById('btn-sculpture') as HTMLButtonElement;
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

btnAuto.addEventListener('click', () => {
  (settings as { autoSwim: boolean }).autoSwim = !settings.autoSwim;
  btnAuto.classList.toggle('active', settings.autoSwim);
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
    const px = currentPos.x + 1.4;
    const pz = currentPos.z + 1.8;
    pillarMesh.position.set(px, currentPos.y, pz);
    (settings as { pillar?: SimSettings['pillar'] }).pillar = {
      at: [px, currentPos.y, pz],
      radius: pillarRadius,
      height: pillarHeight,
    };
  } else {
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

bindSlider('ctl-pace', 'val-pace', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; pace: number }).autoSwim = false;
  btnAuto.classList.remove('active');
  (settings as { pace: number }).pace = v;
});
bindSlider('ctl-turn', 'val-turn', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; turn: number }).autoSwim = false;
  btnAuto.classList.remove('active');
  (settings as { turn: number }).turn = v;
});
bindSlider('ctl-climb', 'val-climb', (v) => v.toFixed(2), (v) => {
  (settings as { autoSwim: boolean; climb: number }).autoSwim = false;
  btnAuto.classList.remove('active');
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

function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    displayedFps = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
    if (shenMesh) {
      statusEl.textContent = `${displayedFps} fps · sim ${simStepMs.toFixed(1)} ms · ${currentSpeed.toFixed(2)} m/s`;
    }
  }

  if (shenMesh && !workerBusy) {
    workerBusy = true;
    if (spareBuffer) {
      const transfer = spareBuffer;
      spareBuffer = undefined;
      worker.postMessage({ type: 'step', dt, buffer: transfer }, [transfer.buffer]);
    } else {
      worker.postMessage({ type: 'step', dt });
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(tick);
