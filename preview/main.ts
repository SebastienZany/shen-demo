/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Vec3 } from '../movement/src/index.ts';
import type { SimSettings } from './sim-worker.ts';

type MaterialMode = 'nacre' | 'cuttlefish' | 'neutral' | 'wire';
type InteractionMode = 'orbit' | 'look' | 'reach' | 'pillar';
type SwimMode = 'manual' | 'auto' | 'hold';

const MODE_COPY: Record<InteractionMode, { readonly desc: string; readonly hint: string }> = {
  orbit: {
    desc: 'Drag to orbit around Shen. Scroll to zoom.',
    hint: 'Drag to orbit · Scroll to zoom · Right-drag to pan · Space to pause',
  },
  look: {
    desc: 'Move your cursor over the scene to guide Shen’s gaze.',
    hint: 'Move cursor to guide Shen’s gaze · Drag to orbit · Scroll to zoom',
  },
  reach: {
    desc: 'Move your cursor and Shen will reach its left limbs toward it.',
    hint: 'Move cursor for Shen to reach toward · Drag to orbit · Scroll to zoom',
  },
  pillar: {
    desc: 'Click and drag to move the pillar into Shen’s path.',
    hint: 'Drag to move the obstacle pillar · Scroll to zoom · Right-drag to pan',
  },
};

const DEFAULTS: SimSettings = {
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

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const loadingOverlay = document.getElementById('loading-overlay') as HTMLDivElement;
const loadingText = document.getElementById('loading-text') as HTMLSpanElement;
const hintBar = document.getElementById('hint-bar') as HTMLDivElement;
const modeDesc = document.getElementById('mode-desc') as HTMLParagraphElement;

// Standard Three.js renderer with ACES tone mapping + standard PCFSoftShadowMap
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a0b);
scene.fog = new THREE.FogExp2(0x070a0b, 0.025);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(4.5, 2.2, 5.2);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.8;
controls.maxDistance = 30;

// Clean three-point + hemisphere studio rig
const hemi = new THREE.HemisphereLight(0xcbd6e2, 0x0a0e14, 0.42);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff8ee, 2.0);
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

const rimLight = new THREE.DirectionalLight(0x88a8c4, 0.55);
rimLight.position.set(-7, -3, -6);
scene.add(rimLight);

// Subtle spatial reference grid moving under the creature
const grid = new THREE.GridHelper(60, 60, 0x1b2624, 0x0f1615);
grid.position.y = -2.2;
scene.add(grid);

// Obstacle pillar mesh (visible in pillar mode — scaled to body size, ~0.035 lengths radius)
const pillarRadius = 0.14;
const pillarHeight = 3.6;
const pillarMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(pillarRadius, pillarRadius, pillarHeight, 24),
  new THREE.MeshStandardMaterial({ color: 0x2a3432, roughness: 0.82, metalness: 0.06 }),
);
pillarMesh.castShadow = true;
pillarMesh.receiveShadow = true;
pillarMesh.visible = false;
scene.add(pillarMesh);

// Target cursor marker (visible in look / reach modes once cursor moves)
const targetMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.08, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0x82b5a5 }),
);
targetMarker.visible = false;
scene.add(targetMarker);

// Normal map from the sculpture
const carvingUrl = import.meta.env.VITE_CARVING_URL || new URL('data/carving.jpg', window.location.href).href;
const normalMap = new THREE.TextureLoader().load(carvingUrl);
normalMap.flipY = false;
normalMap.colorSpace = THREE.NoColorSpace;
normalMap.anisotropy = 8;

/** Neutral bright diffused studio dome PMREM so thin-film iridescence produces clean pastel abalone rainbows. */
function createStudioEnvironment(targetRenderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(targetRenderer);
  const envScene = new THREE.Scene();

  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 512;
  domeCanvas.height = 256;
  const ctx = domeCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#c8d2dc');
  grad.addColorStop(0.28, '#6a7582');
  grad.addColorStop(0.52, '#222a33');
  grad.addColorStop(0.75, '#0e131a');
  grad.addColorStop(1.0, '#06090e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const addSoftBlob = (cx: number, cy: number, rx: number, ry: number, color: string): void => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  addSoftBlob(128, 52, 120, 48, 'rgba(255, 255, 255, 0.85)');
  addSoftBlob(375, 64, 115, 44, 'rgba(245, 244, 240, 0.75)');
  addSoftBlob(256, 114, 130, 34, 'rgba(180, 196, 208, 0.32)');

  const domeTex = new THREE.CanvasTexture(domeCanvas);
  domeTex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(24, 32, 16),
    new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide }),
  );
  envScene.add(dome);

  // Overhead & side softboxes only — dark lower hemisphere so undersides fall naturally into shadow
  const addPanel = (
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    size: [number, number],
  ): void => {
    const color = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), mat);
    panel.position.set(pos[0], pos[1], pos[2]);
    panel.lookAt(0, 0, 0);
    envScene.add(panel);
  };

  addPanel(0xfafcff, 2.0, [4, 13, 6], [14, 10]);
  addPanel(0xe4eff8, 1.35, [-12, 7, 5], [10, 7]);
  addPanel(0xf8f4ec, 1.15, [12, 6, 4], [9, 6]);
  addPanel(0xd8e4f0, 1.3, [-7, 6, -11], [10, 6]);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  domeTex.dispose();
  return rt.texture;
}

scene.environment = createStudioEnvironment(renderer);

/**
 * Computes intrinsic per-vertex geometric features (welded across UV seams):
 * - aGeom.x: smoothed signed discrete mean curvature in [-1, 1] (+ convex ridges/domes, - concave folds/crevices)
 * - aGeom.y: normalized radial distance from the creature's center of mass in [0, 1] (core mantle -> fin/tentacle tips)
 */
function computeGeometryFeatures(
  vertices: Float32Array,
  normals: Float32Array,
  index: Uint32Array,
  weld: Uint32Array,
): Float32Array {
  const vCount = weld.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let canonCount = 0;
  for (let i = 0; i < vCount; i++) {
    if (weld[i] === i) {
      cx += vertices[i * 3]!;
      cy += vertices[i * 3 + 1]!;
      cz += vertices[i * 3 + 2]!;
      canonCount++;
    }
  }
  const invCount = 1 / Math.max(1, canonCount);
  cx *= invCount;
  cy *= invCount;
  cz *= invCount;

  // Accumulate 1-ring Laplacian vectors on canonical welded vertices
  const lap = new Float32Array(vCount * 3);
  const deg = new Uint32Array(vCount);
  const triCount = index.length;
  const addEdge = (u: number, v: number): void => {
    const ui = u * 3;
    const vi = v * 3;
    lap[ui]! += vertices[vi]! - vertices[ui]!;
    lap[ui + 1]! += vertices[vi + 1]! - vertices[ui + 1]!;
    lap[ui + 2]! += vertices[vi + 2]! - vertices[ui + 2]!;
    deg[u]!++;
  };
  for (let t = 0; t < triCount; t += 3) {
    const a = weld[index[t]!]!;
    const b = weld[index[t + 1]!]!;
    const c = weld[index[t + 2]!]!;
    addEdge(a, b);
    addEdge(a, c);
    addEdge(b, a);
    addEdge(b, c);
    addEdge(c, a);
    addEdge(c, b);
  }

  let curv = new Float32Array(vCount);
  let nextCurv = new Float32Array(vCount);
  let maxR = 1e-6;
  const radial = new Float32Array(vCount);
  for (let i = 0; i < vCount; i++) {
    if (weld[i] !== i) continue;
    const d = deg[i]!;
    const ii = i * 3;
    if (d > 0) {
      const lx = lap[ii]! / d;
      const ly = lap[ii + 1]! / d;
      const lz = lap[ii + 2]! / d;
      curv[i] = -(normals[ii]! * lx + normals[ii + 1]! * ly + normals[ii + 2]! * lz);
    }
    const r = Math.hypot(vertices[ii]! - cx, vertices[ii + 1]! - cy, vertices[ii + 2]! - cz);
    radial[i] = r;
    if (r > maxR) maxR = r;
  }

  // Smooth discrete mean curvature over the welded mesh graph (4 Laplacian passes)
  const smoothSum = new Float32Array(vCount);
  for (let pass = 0; pass < 4; pass++) {
    smoothSum.fill(0);
    for (let t = 0; t < triCount; t += 3) {
      const a = weld[index[t]!]!;
      const b = weld[index[t + 1]!]!;
      const c = weld[index[t + 2]!]!;
      smoothSum[a]! += curv[b]! + curv[c]!;
      smoothSum[b]! += curv[a]! + curv[c]!;
      smoothSum[c]! += curv[a]! + curv[b]!;
    }
    for (let i = 0; i < vCount; i++) {
      if (weld[i] !== i) continue;
      const d = deg[i]!;
      nextCurv[i] = d > 0 ? 0.5 * curv[i]! + 0.5 * (smoothSum[i]! / d) : curv[i]!;
    }
    const tmp = curv;
    curv = nextCurv;
    nextCurv = tmp;
  }

  let sqSum = 0;
  for (let i = 0; i < vCount; i++) {
    if (weld[i] === i) sqSum += curv[i]! * curv[i]!;
  }
  const rms = Math.sqrt(sqSum * invCount) || 1;
  const invScale = 1 / (1.35 * rms);
  const invMaxR = 1 / maxR;

  const out = new Float32Array(vCount * 2);
  for (let i = 0; i < vCount; i++) {
    const canon = weld[i]!;
    out[i * 2] = Math.tanh(curv[canon]! * invScale);
    out[i * 2 + 1] = radial[canon]! * invMaxR;
  }
  return out;
}

const nacreMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.38,
  metalness: 0.16,
  iridescence: 0.8,
  iridescenceIOR: 1.48,
  iridescenceThicknessRange: [340, 510],
  clearcoat: 0.18,
  clearcoatRoughness: 0.28,
  envMapIntensity: 0.8,
  normalMap,
  normalScale: new THREE.Vector2(1.35, -1.35),
});
nacreMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute vec2 aGeom;
      attribute vec3 aRestNorm;
      varying vec2 vGeom;
      varying vec3 vRestNorm;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGeom = aGeom;
      vRestNorm = aRestNorm;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec2 vGeom;
      varying vec3 vRestNorm;`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
      float carvedSlope = clamp( length( normal - nonPerturbedNormal ) * 0.85, 0.0, 1.0 );
      float dorsal = smoothstep( -0.45, 0.75, normalize( vRestNorm ).y );
      float crevice = clamp( -vGeom.x, 0.0, 1.0 );
      float ridge = smoothstep( 0.1, 0.85, vGeom.x );
      float edgeThin = smoothstep( 0.35, 0.95, vGeom.y );

      // Ancient celadon-slate & dark wet river-stone skin (linear space) — physically lit, never emissive
      vec3 ventralCol = vec3( 0.20, 0.23, 0.21 );
      vec3 dorsalCol = vec3( 0.09, 0.11, 0.11 );
      vec3 skinBase = mix( ventralCol, dorsalCol, dorsal * ( 1.0 - edgeThin * 0.35 ) );

      // Sumi-ink / wet obsidian depth in concave folds & carved grooves so every sculpted line reads crisply
      float foldMask = clamp( crevice * 0.78 + carvedSlope * 0.35, 0.0, 1.0 );
      skinBase = mix( skinBase, vec3( 0.014, 0.018, 0.020 ), foldMask * 0.65 );

      // Subtle pale celadon-jade shift along thin outer fins & slender tentacle tips
      skinBase = mix( skinBase, vec3( 0.17, 0.24, 0.22 ), edgeThin * 0.3 );
      material.diffuseColor = skinBase * ( 1.0 - metalnessFactor );

      #ifdef USE_IRIDESCENCE
        // Geometry-driven thin-film interference tuned to celadon, deep teal, and tarnished antique bronze
        float geomFactor = clamp( 0.45 + 0.34 * vGeom.x - 0.22 * vGeom.y + 0.20 * carvedSlope, 0.0, 1.0 );
        material.iridescenceThickness = mix( iridescenceThicknessMinimum, iridescenceThicknessMaximum, geomFactor );
        material.iridescence *= mix( 0.35, 1.0, smoothstep( -0.45, 0.35, vGeom.x ) );
      #endif

      // Supple wet-skin / carved-jade finish: matte in deep ink-like folds, softly damp on raised sculpted crests
      material.roughness = clamp( material.roughness + 0.20 * crevice - 0.08 * ridge, 0.24, 0.74 );
      #ifdef USE_CLEARCOAT
        material.clearcoat *= mix( 0.3, 1.0, smoothstep( -0.3, 0.5, vGeom.x ) );
      #endif`,
    );
};

const cuttlefishMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.28,
  metalness: 0.14,
  iridescence: 0.95,
  iridescenceIOR: 1.5,
  iridescenceThicknessRange: [260, 620],
  clearcoat: 0.62,
  clearcoatRoughness: 0.14,
  envMapIntensity: 0.95,
  normalMap,
  normalScale: new THREE.Vector2(1.25, -1.25),
});
cuttlefishMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute vec2 aGeom;
      attribute vec3 aRestNorm;
      attribute vec3 aRestPos;
      attribute vec4 aEye;
      varying vec2 vGeom;
      varying vec3 vRestNorm;
      varying vec3 vRestPos;
      varying vec4 vEye;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGeom = aGeom;
      vRestNorm = aRestNorm;
      vRestPos = aRestPos;
      vEye = aEye;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec2 vGeom;
      varying vec3 vRestNorm;
      varying vec3 vRestPos;
      varying vec4 vEye;

      vec3 cfHash3( vec3 p ) {
        p = vec3(
          dot( p, vec3( 127.1, 311.7, 74.7 ) ),
          dot( p, vec3( 269.5, 183.3, 246.1 ) ),
          dot( p, vec3( 113.5, 271.9, 124.6 ) )
        );
        return fract( sin( p ) * 43758.5453123 );
      }

      // Returns (minDist, cellHashA, cellHashB) for a 3D organic Voronoi cellular field.
      vec3 cfVoronoi( vec3 x ) {
        vec3 n = floor( x );
        vec3 f = fract( x );
        float md = 8.0;
        vec3 bestH = vec3( 0.0 );
        for ( int k = -1; k <= 1; k++ ) {
          for ( int j = -1; j <= 1; j++ ) {
            for ( int i = -1; i <= 1; i++ ) {
              vec3 g = vec3( float( i ), float( j ), float( k ) );
              vec3 h = cfHash3( n + g );
              vec3 r = g + ( 0.14 + 0.72 * h ) - f;
              float d = dot( r, r );
              if ( d < md ) {
                md = d;
                bestH = h;
              }
            }
          }
        }
        return vec3( sqrt( md ), bestH.x, bestH.y );
      }`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      // Keep the cuttlefish cornea glassy-smooth without stone-carving bumps.
      float cfEyeCornea = smoothstep( 0.62, 0.90, vEye.z );
      normal = normalize( mix( normal, nonPerturbedNormal, cfEyeCornea ) );`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
      float carvedSlope = clamp( length( normal - nonPerturbedNormal ) * 0.85, 0.0, 1.0 );
      float dorsal = smoothstep( -0.48, 0.42, normalize( vRestNorm ).y );
      float crevice = clamp( -vGeom.x, 0.0, 1.0 );
      float eyeBlend = smoothstep( 0.68, 0.90, vEye.z );
      float nDotV = clamp( abs( dot( normal, normalize( vViewPosition ) ) ), 0.0, 1.0 );

      // --- 1. Cuttlefish velvety dark-umber dermis + pale translucent ventral folds ---
      vec3 p = vRestPos;
      vec3 mottle = cfVoronoi( p * 6.5 );
      vec3 darkDermis = mix( vec3( 0.022, 0.014, 0.011 ), vec3( 0.042, 0.027, 0.020 ), mottle.y );
      vec3 paleVentral = vec3( 0.17, 0.21, 0.20 );
      vec3 skinBase = mix( paleVentral, darkDermis, dorsal );
      float foldDark = clamp( crevice * 0.72 + carvedSlope * 0.30, 0.0, 1.0 );
      skinBase = mix( skinBase, vec3( 0.008, 0.006, 0.005 ), foldDark * 0.65 );

      // --- 2. Multi-scale iridescent leucophore / iridophore spots (3D rest-pose, seam-free) ---
      // Primary elongated spots (slightly stretched front-to-back along Z like real cuttlefish)
      vec3 vMain = cfVoronoi( p * vec3( 14.0, 14.0, 9.2 ) );
      float mainPresent = step( 0.28, vMain.y );
      float mainRadius = mix( 0.18, 0.38, vMain.z );
      float mainCore = smoothstep( mainRadius, mainRadius * 0.15, vMain.x ) * mainPresent;
      float mainHalo = smoothstep( mainRadius * 1.45, mainRadius * 0.25, vMain.x ) * mainPresent;

      // Secondary sparkling pinpoint iridophore flecks
      vec3 vFine = cfVoronoi( p * 36.0 + vec3( 4.1, 1.7, 9.3 ) );
      float finePresent = step( 0.42, vFine.y );
      float fineSpot = smoothstep( 0.28, 0.06, vFine.x ) * finePresent;

      // Ultra-fine starlight micro-glitter around spots
      vec3 vMicro = cfVoronoi( p * 68.0 + vec3( 11.2, 5.4, 2.8 ) );
      float microGlint = smoothstep( 0.24, 0.05, vMicro.x ) * step( 0.56, vMicro.y );

      // Soft pale-mint ocelli on ventral/lower-cheek zones
      vec3 vVent = cfVoronoi( p * 11.5 + vec3( 2.3, 7.1, 3.7 ) );
      float ventSpot = smoothstep( 0.36, 0.08, vVent.x ) * step( 0.30, vVent.y ) * ( 1.0 - dorsal );

      // Iridescent spot palette: emerald green, aqua-turquoise, warm champagne-gold, pearl white
      float phase = vMain.z * 6.2831 + ( 1.0 - nDotV ) * 3.2;
      vec3 colEmerald = vec3( 0.24, 0.92, 0.58 );
      vec3 colAqua    = vec3( 0.22, 0.85, 0.90 );
      vec3 colGold    = vec3( 0.98, 0.74, 0.32 );
      vec3 colPearl   = vec3( 0.85, 0.96, 0.92 );
      vec3 spotTint = mix( colEmerald, colAqua, 0.5 + 0.5 * sin( phase ) );
      spotTint = mix( spotTint, colGold, smoothstep( 0.55, 0.95, sin( phase + 2.1 ) ) * 0.75 );
      spotTint = mix( spotTint, colPearl, mainCore * 0.55 );

      float finePhase = vFine.z * 6.2831 + ( 1.0 - nDotV ) * 4.0;
      vec3 fineTint = mix( colEmerald, colGold, 0.5 + 0.5 * sin( finePhase ) );
      fineTint = mix( fineTint, colAqua, 0.5 + 0.5 * cos( finePhase * 1.3 ) );

      float spotMask = clamp( mainHalo * 0.85 + fineSpot * 0.90 + microGlint * 0.65, 0.0, 1.0 );
      vec3 spotCol = spotTint * mainHalo * 0.62 + fineTint * fineSpot * 0.65 + colPearl * microGlint * 0.45;
      skinBase = mix( skinBase, vec3( 0.26, 0.52, 0.38 ), ventSpot * 0.55 );
      skinBase += spotCol * ( 0.45 + 0.55 * dorsal ) * ( 1.0 - eyeBlend );

      // --- 3. Iconic iridescent cuttlefish eye with W-shaped pupil ---
      vec2 euv = vEye.xy;
      float er = length( euv );
      // Classic cuttlefish W-pupil curve (arches up in the center, curls up at both tips)
      float wx = euv.x;
      float wArch = -0.05 + 0.13 * cos( clamp( wx, -0.68, 0.68 ) * 4.9 );
      float wTips = 0.22 * pow( clamp( abs( wx ) / 0.58, 0.0, 1.0 ), 3.0 );
      float wCenterY = wArch + wTips;
      float wHalfH = mix( 0.115, 0.055, clamp( abs( wx ) / 0.62, 0.0, 1.0 ) );
      float wEndMask = smoothstep( 0.60, 0.46, abs( wx ) );
      float pupilDist = abs( euv.y - wCenterY ) - wHalfH * wEndMask;
      float pupilMask = smoothstep( 0.035, -0.025, pupilDist ) * wEndMask;

      // Chartreuse-lime / gold iridescent inner rim hugging the upper W-arch
      float upperRimBand = smoothstep( 0.16, 0.02, abs( euv.y - ( wCenterY + wHalfH + 0.05 ) ) )
                         * smoothstep( 0.50, 0.24, abs( wx ) ) * ( 1.0 - pupilMask );

      // Pearlescent silver-white lower iris -> warm copper-gold champagne upper brow
      vec3 irisLower = vec3( 0.68, 0.75, 0.72 );
      vec3 irisUpper = vec3( 0.84, 0.60, 0.42 );
      float upperGrad = smoothstep( 0.08, 0.62, euv.y );
      vec3 irisCol = mix( irisLower, irisUpper, upperGrad );
      irisCol = mix( irisCol, vec3( 0.74, 0.88, 0.26 ), upperRimBand * 0.92 );

      // Subtle dark limbal frame around the eyeball rim
      float limbal = smoothstep( 0.80, 0.98, er );
      irisCol = mix( irisCol, vec3( 0.05, 0.06, 0.06 ), limbal * 0.78 );
      vec3 eyeCol = mix( irisCol, vec3( 0.004, 0.004, 0.005 ), pupilMask );

      vec3 finalBase = mix( skinBase, eyeCol, eyeBlend );
      float localMetal = mix( 0.10 + spotMask * 0.36, mix( 0.42, 0.02, pupilMask ), eyeBlend );
      material.diffuseColor = finalBase * ( 1.0 - localMetal );
      material.specularColor = mix( vec3( 0.04 ), finalBase, localMetal );

      #ifdef USE_IRIDESCENCE
        float spotThick = mix( 290.0, 580.0, fract( vMain.z * 1.7 + vFine.z * 0.6 ) );
        float eyeThick = mix( 340.0, 510.0, upperGrad );
        material.iridescenceThickness = mix( mix( 380.0, spotThick, spotMask ), eyeThick, eyeBlend );
        material.iridescence = mix( 0.18 + spotMask * 0.82, mix( 0.95, 0.15, pupilMask ), eyeBlend );
      #endif

      // Wet glossy mucus finish: very slick on cornea & spots, velvety-damp on dark dermis
      float bodyRough = clamp( 0.32 + 0.16 * crevice - 0.14 * spotMask, 0.14, 0.62 );
      material.roughness = mix( bodyRough, mix( 0.14, 0.05, pupilMask ), eyeBlend );
      #ifdef USE_CLEARCOAT
        material.clearcoat = mix( 0.55 + spotMask * 0.30, 1.0, eyeBlend );
        material.clearcoatRoughness = mix( 0.14, 0.04, eyeBlend );
      #endif`,
    );
};

const materials: Record<MaterialMode, THREE.Material> = {
  nacre: nacreMaterial,
  cuttlefish: cuttlefishMaterial,
  neutral: new THREE.MeshStandardMaterial({
    color: 0x9a9a9a,
    roughness: 0.65,
    metalness: 0.0,
    envMapIntensity: 0.35,
    normalMap,
    normalScale: new THREE.Vector2(1, -1),
  }),
  wire: new THREE.MeshBasicMaterial({
    color: 0x7db3a4,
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
let currentSpeed = 0;
let interactionMode: InteractionMode = 'orbit';

const settings: {
  paused: boolean;
  autoSwim: boolean;
  holdPlace: boolean;
  lengthM: number;
  timeScale: number;
  pace: number;
  turn: number;
  climb: number;
  waves: number;
  swingDeg: number;
  breath: number;
  curls: number;
  looks: number;
  drifts: number;
  lookTarget?: Vec3 | undefined;
  reachTarget?: Vec3 | undefined;
  pillar?: SimSettings['pillar'] | undefined;
} = { ...DEFAULTS };

const worker = new Worker(new URL('./sim-worker.ts', import.meta.url), { type: 'module' });

function pushSettings(): void {
  worker.postMessage({ type: 'settings', settings });
}

function formatLength(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2).replace(/\.?0+$/, '')} km` : `${Math.round(m)} m`;
}

function updateStatus(): void {
  if (!shenMesh) return;
  const state = settings.paused
    ? 'Paused'
    : settings.holdPlace
      ? 'Holding place'
      : settings.autoSwim
        ? 'Auto swimming'
        : `${currentSpeed.toFixed(1)} m/s`;
  statusEl.textContent = `${formatLength(settings.lengthM)} scale · ${state}`;
}

function resetCamera(): void {
  const target = hasRenderPos ? lastRenderPos : new THREE.Vector3(0, 0, 0);
  controls.target.copy(target);
  camera.position.set(target.x + 4.5, target.y + 2.0, target.z + 5.2);
  controls.update();
}

worker.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (msg.type === 'error') {
    const errText = `Failed to load: ${msg.message}`;
    statusEl.textContent = errText;
    loadingText.textContent = errText;
    return;
  }

  if (msg.type === 'ready') {
    const vertices = msg.vertices as Float32Array;
    const normals = msg.normals as Float32Array;
    const index = msg.index as Uint32Array;
    const uv = msg.uv as Float32Array;
    const weld = msg.weld as Uint32Array;
    const eyeData = msg.eyeData as Float32Array;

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
    geometry.setAttribute('aGeom', new THREE.BufferAttribute(computeGeometryFeatures(vertices, normals, index, weld), 2));
    geometry.setAttribute('aRestNorm', new THREE.BufferAttribute(normals.slice(), 3));
    geometry.setAttribute('aRestPos', new THREE.BufferAttribute(vertices.slice(), 3));
    geometry.setAttribute('aEye', new THREE.BufferAttribute(eyeData, 4));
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
    resetCamera();

    loadingOverlay.classList.add('hidden');
    updateStatus();
    pushSettings();
    return;
  }

  if (msg.type === 'frame' && geometry && shenMesh && prevPosBuf && currPosBuf && prevNormBuf && currNormBuf) {
    const now = performance.now();
    const isReset = Boolean(msg.reset);
    if (!isReset) {
      const dtMs = Math.max(8, Math.min(120, now - frameReceivedAt));
      workerIntervalMs = workerIntervalMs * 0.7 + dtMs * 0.3;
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

    currentSpeed = msg.speed as number;
  }
};

const dataBaseUrl = new URL(import.meta.env.VITE_DATA_BASE || 'data/', window.location.href).href;
worker.postMessage({ type: 'init', baseUrl: dataBaseUrl });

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
    settings.lookTarget = target;
  } else if (interactionMode === 'reach') {
    targetMarker.position.copy(hitPoint);
    targetMarker.visible = true;
    settings.reachTarget = target;
  } else if (interactionMode === 'pillar') {
    pillarMesh.visible = true;
    settings.pillar = {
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
const btnPanelToggle = document.getElementById('btn-panel-toggle') as HTMLButtonElement;
const btnResetCamera = document.getElementById('btn-reset-camera') as HTMLButtonElement;
const btnResetAll = document.getElementById('btn-reset-all') as HTMLButtonElement;
const panel = document.getElementById('panel') as HTMLElement;
const selectMaterial = document.getElementById('select-material') as HTMLSelectElement;
const steeringSection = document.getElementById('steering-section') as HTMLElement;
const steeringBadge = document.getElementById('steering-badge') as HTMLSpanElement;
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('.mode-btn')];
const swimButtons = [...document.querySelectorAll<HTMLButtonElement>('.swim-btn')];

function togglePause(force?: boolean): void {
  settings.paused = force ?? !settings.paused;
  btnPlay.textContent = settings.paused ? 'Play' : 'Pause';
  btnPlay.classList.toggle('active', settings.paused);
  updateStatus();
  pushSettings();
}

function getTargetPanelOffset(): number {
  if (panel.classList.contains('collapsed') || window.innerWidth <= 640) return 0;
  return (panel.offsetWidth + 16) * 0.5;
}

let currentPanelOffset = 0;

function applyCameraFraming(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  if (Math.abs(currentPanelOffset) > 0.25) {
    camera.setViewOffset(w, h, currentPanelOffset, 0, w, h);
  } else {
    camera.clearViewOffset();
  }
}

currentPanelOffset = getTargetPanelOffset();
applyCameraFraming();

function togglePanel(): void {
  const collapsed = panel.classList.toggle('collapsed');
  btnPanelToggle.classList.toggle('active', !collapsed);
  btnPanelToggle.setAttribute('aria-expanded', String(!collapsed));
}

btnPlay.addEventListener('click', () => togglePause());
btnPanelToggle.addEventListener('click', togglePanel);
btnResetCamera.addEventListener('click', resetCamera);

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePause();
  } else if (e.key === 'h' || e.key === 'H') {
    togglePanel();
  }
});

btnSculpture.addEventListener('click', () => {
  worker.postMessage({ type: 'resetSculpture' });
});

selectMaterial.addEventListener('change', () => {
  if (shenMesh) shenMesh.material = materials[selectMaterial.value as MaterialMode];
});

function setInteractionMode(mode: InteractionMode): void {
  interactionMode = mode;
  for (const btn of modeButtons) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
  const copy = MODE_COPY[mode];
  modeDesc.textContent = copy.desc;
  hintBar.textContent = copy.hint;

  targetMarker.visible = false;
  pillarMesh.visible = mode === 'pillar';
  settings.lookTarget = undefined;
  settings.reachTarget = undefined;
  if (mode === 'pillar') {
    const px = lastRenderPos.x - 1.6;
    const pz = lastRenderPos.z + 2.4;
    prevPillarPos.set(px, lastRenderPos.y, pz);
    currPillarPos.set(px, lastRenderPos.y, pz);
    hasPillarPos = true;
    pillarMesh.position.set(px, lastRenderPos.y, pz);
    settings.pillar = {
      at: [px, lastRenderPos.y, pz],
      radius: pillarRadius,
      height: pillarHeight,
    };
  } else {
    hasPillarPos = false;
    settings.pillar = undefined;
  }
  pushSettings();
}

for (const btn of modeButtons) {
  btn.addEventListener('click', () => setInteractionMode(btn.dataset.mode as InteractionMode));
}

function setSwimMode(mode: SwimMode): void {
  settings.autoSwim = mode === 'auto';
  settings.holdPlace = mode === 'hold';
  for (const btn of swimButtons) {
    btn.classList.toggle('active', btn.dataset.swim === mode);
  }
  steeringSection.classList.toggle('overridden', mode !== 'manual');
  if (mode === 'auto') {
    steeringBadge.textContent = 'Auto';
    steeringBadge.hidden = false;
  } else if (mode === 'hold') {
    steeringBadge.textContent = 'Holding';
    steeringBadge.hidden = false;
  } else {
    steeringBadge.hidden = true;
  }
  updateStatus();
  pushSettings();
}

for (const btn of swimButtons) {
  btn.addEventListener('click', () => setSwimMode(btn.dataset.swim as SwimMode));
}

interface SliderBinding {
  readonly input: HTMLInputElement;
  readonly set: (v: number) => void;
}
const sliderBindings: SliderBinding[] = [];

function bindSlider(id: string, outId: string, format: (v: number) => string, onChange: (v: number) => void): void {
  const input = document.getElementById(id) as HTMLInputElement;
  const output = document.getElementById(outId) as HTMLOutputElement;
  const apply = (v: number, push: boolean): void => {
    input.value = String(v);
    output.textContent = format(v);
    onChange(v);
    if (push) pushSettings();
  };
  input.addEventListener('input', () => apply(Number(input.value), true));
  input.addEventListener('dblclick', () => {
    const def = Number(input.dataset.default);
    if (Number.isFinite(def)) apply(def, true);
  });
  sliderBindings.push({ input, set: (v) => apply(v, false) });
}

const lengthSlider = document.getElementById('ctl-length') as HTMLInputElement;
const lengthOut = document.getElementById('val-length') as HTMLOutputElement;
const scaleButtons = [...document.querySelectorAll<HTMLButtonElement>('.scale-btn')];

function setLengthM(m: number, push = true): void {
  const clamped = Math.max(4, Math.min(1600, m));
  settings.lengthM = clamped;
  lengthSlider.value = Math.log10(clamped).toFixed(4);
  lengthOut.textContent = formatLength(clamped);
  for (const btn of scaleButtons) {
    const target = Number(btn.dataset.length);
    btn.classList.toggle('active', Math.abs(target - clamped) / target < 0.03);
  }
  updateStatus();
  if (push) pushSettings();
}

lengthSlider.addEventListener('input', () => {
  setLengthM(Math.pow(10, Number(lengthSlider.value)));
});
lengthSlider.addEventListener('dblclick', () => setLengthM(DEFAULTS.lengthM));
for (const btn of scaleButtons) {
  btn.addEventListener('click', () => setLengthM(Number(btn.dataset.length)));
}

const fmtPct = (v: number) => `${Math.round(v * 100)}%`;
const fmtTurn = (v: number) => {
  const p = Math.round(v * 100);
  return p === 0 ? 'Center' : `${Math.abs(p)}% ${p > 0 ? 'R' : 'L'}`;
};
const fmtClimb = (v: number) => {
  const p = Math.round(v * 100);
  return p === 0 ? 'Level' : `${Math.abs(p)}% ${p > 0 ? 'Up' : 'Dn'}`;
};

bindSlider('ctl-speed', 'val-speed', (v) => `${v.toFixed(v % 1 === 0 ? 1 : 2)}×`, (v) => {
  settings.timeScale = v;
});

bindSlider('ctl-pace', 'val-pace', fmtPct, (v) => {
  if (settings.autoSwim || settings.holdPlace) setSwimMode('manual');
  settings.pace = v;
});
bindSlider('ctl-turn', 'val-turn', fmtTurn, (v) => {
  if (settings.autoSwim || settings.holdPlace) setSwimMode('manual');
  settings.turn = v;
});
bindSlider('ctl-climb', 'val-climb', fmtClimb, (v) => {
  if (settings.autoSwim || settings.holdPlace) setSwimMode('manual');
  settings.climb = v;
});
bindSlider('ctl-waves', 'val-waves', (v) => v.toFixed(1), (v) => {
  settings.waves = v;
});
bindSlider('ctl-swing', 'val-swing', (v) => `${v.toFixed(0)}°`, (v) => {
  settings.swingDeg = v;
});
bindSlider('ctl-breath', 'val-breath', fmtPct, (v) => {
  settings.breath = v;
});
bindSlider('ctl-curls', 'val-curls', fmtPct, (v) => {
  settings.curls = v;
});
bindSlider('ctl-looks', 'val-looks', fmtPct, (v) => {
  settings.looks = v;
});
bindSlider('ctl-drifts', 'val-drifts', fmtPct, (v) => {
  settings.drifts = v;
});

btnResetAll.addEventListener('click', () => {
  togglePause(false);
  setInteractionMode('orbit');
  setLengthM(DEFAULTS.lengthM, false);
  for (const b of sliderBindings) {
    const def = Number(b.input.dataset.default);
    if (Number.isFinite(def)) b.set(def);
  }
  setSwimMode('manual');
  selectMaterial.value = 'nacre';
  if (shenMesh) shenMesh.material = materials.nacre;
  updateStatus();
  pushSettings();
});

window.addEventListener('resize', () => {
  currentPanelOffset = getTargetPanelOffset();
  applyCameraFraming();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Main render loop
let lastFrame = performance.now();
let statusAcc = 0;

const interpPos = new THREE.Vector3();

function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  statusAcc += dt;
  if (statusAcc >= 0.5) {
    statusAcc = 0;
    updateStatus();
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

  const targetOffset = getTargetPanelOffset();
  if (Math.abs(targetOffset - currentPanelOffset) > 0.25) {
    currentPanelOffset += (targetOffset - currentPanelOffset) * Math.min(1, dt * 12);
    if (Math.abs(targetOffset - currentPanelOffset) <= 0.25) currentPanelOffset = targetOffset;
    applyCameraFraming();
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(tick);
