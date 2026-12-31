// Self-contained UV atlas & mesh integrity verifier for shen-1/movement/data/shen.{json,bin}.
// Run: npm run verify:atlas

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../movement/data');
const head = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'shen.json'), 'utf8'));
const bin = fs.readFileSync(path.join(DATA_DIR, 'shen.bin'));

const rawPos = new Float32Array(bin.buffer, bin.byteOffset + head.position.at, head.position.count);
const uv = new Float32Array(bin.buffer, bin.byteOffset + head.uv.at, head.uv.count);
const idx = new Uint32Array(bin.buffer, bin.byteOffset + head.index.at, head.index.count);
const nV = uv.length / 2;
const nT = idx.length / 3;

// Normalize to WORLD_SIZE = 9.6
let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
for (let i = 0; i < rawPos.length; i += 3) {
  const rx = -rawPos[i + 2], ry = rawPos[i + 1], rz = rawPos[i];
  if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
  if (ry < minY) minY = ry; if (ry > maxY) maxY = ry;
  if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
}
const cx = 0.5 * (minX + maxX), cy = 0.5 * (minY + maxY), cz = 0.5 * (minZ + maxZ);
const sc = 9.6 / Math.max(maxX - minX, maxY - minY, maxZ - minZ);
const pos = new Float32Array(rawPos.length);
for (let i = 0; i < rawPos.length; i += 3) {
  pos[i] = (-rawPos[i + 2] - cx) * sc;
  pos[i + 1] = (rawPos[i + 1] - cy) * sc;
  pos[i + 2] = (rawPos[i] - cz) * sc;
}

// Per-face UV area, world area, metric tensor
const faceUvArea = new Float64Array(nT);
let signedArea = 0, totalUvArea = 0, totalWorldArea = 0;
const densities = [];
const anisos = [];
for (let t = 0; t < nT; t++) {
  const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
  const du1 = uv[b * 2] - uv[a * 2], dv1 = uv[b * 2 + 1] - uv[a * 2 + 1];
  const du2 = uv[c * 2] - uv[a * 2], dv2 = uv[c * 2 + 1] - uv[a * 2 + 1];
  const det = du1 * dv2 - du2 * dv1;
  faceUvArea[t] = 0.5 * det;
  signedArea += faceUvArea[t];
  totalUvArea += Math.abs(faceUvArea[t]);

  const e1x = pos[b * 3] - pos[a * 3], e1y = pos[b * 3 + 1] - pos[a * 3 + 1], e1z = pos[b * 3 + 2] - pos[a * 3 + 2];
  const e2x = pos[c * 3] - pos[a * 3], e2y = pos[c * 3 + 1] - pos[a * 3 + 1], e2z = pos[c * 3 + 2] - pos[a * 3 + 2];
  totalWorldArea += 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);

  if (Math.abs(det) >= 1e-12) {
    const inv = 1 / det;
    const dpx = (dv2 * e1x - dv1 * e2x) * inv, dpy = (dv2 * e1y - dv1 * e2y) * inv, dpz = (dv2 * e1z - dv1 * e2z) * inv;
    const dqx = (-du2 * e1x + du1 * e2x) * inv, dqy = (-du2 * e1y + du1 * e2y) * inv, dqz = (-du2 * e1z + du1 * e2z) * inv;
    const E = dpx * dpx + dpy * dpy + dpz * dpz;
    const F = dpx * dqx + dpy * dqy + dpz * dqz;
    const G = dqx * dqx + dqy * dqy + dqz * dqz;
    densities.push(Math.sqrt(Math.max(Math.sqrt(Math.max(E * G - F * F, 0)), 1e-12)));
    const tr = E + G, disc = Math.sqrt(Math.max((E - G) ** 2 + 4 * F * F, 0));
    anisos.push(Math.sqrt((tr + disc) / Math.max(tr - disc, 1e-12)));
  }
}

const winding = signedArea >= 0 ? 1 : -1;
let zeroUvTris = 0, mirroredUvTris = 0;
for (let t = 0; t < nT; t++) {
  if (Math.abs(faceUvArea[t]) < 1e-12) zeroUvTris++;
  else if (faceUvArea[t] * winding < 0) mirroredUvTris++;
}

densities.sort((a, b) => a - b);
anisos.sort((a, b) => a - b);
const p5 = densities[Math.floor(densities.length * 0.05)] || 1;
const p95 = densities[Math.floor(densities.length * 0.95)] || 1;
const densitySpread = p95 / Math.max(p5, 1e-9);
const anisoP95 = anisos[Math.floor(anisos.length * 0.95)] || 1;

// UV charts & border margin
const uvMap = new Map();
const vToU = new Uint32Array(nV);
for (let v = 0; v < nV; v++) {
  const k = `${Math.round(uv[v * 2] * 1e6)},${Math.round(uv[v * 2 + 1] * 1e6)}`;
  let id = uvMap.get(k);
  if (id === undefined) { id = uvMap.size; uvMap.set(k, id); }
  vToU[v] = id;
}
const par = new Int32Array(uvMap.size).map((_, i) => i);
const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const union = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
for (let t = 0; t < nT; t++) {
  union(vToU[idx[t * 3]], vToU[idx[t * 3 + 1]]);
  union(vToU[idx[t * 3 + 1]], vToU[idx[t * 3 + 2]]);
}
const charts = new Set();
for (let t = 0; t < nT; t++) charts.add(find(vToU[idx[t * 3]]));

let minBorder = 1;
for (let i = 0; i < uv.length; i += 2) {
  const m = Math.min(uv[i], 1 - uv[i], uv[i + 1], 1 - uv[i + 1]);
  if (m < minBorder) minBorder = m;
}
const minBorder1536 = +(minBorder * 1536).toFixed(1);

// Per-limb UV density check
const vLimb = new Int16Array(nV).fill(-1);
for (let li = 0; li < head.limbs.length; li++) {
  const pt = new Uint32Array(bin.buffer, bin.byteOffset + head.limbs[li].skin.point.at, head.limbs[li].skin.point.count);
  for (let i = 0; i < pt.length; i++) vLimb[pt[i]] = li;
}
const limbUv = new Float64Array(head.limbs.length);
const limbWorld = new Float64Array(head.limbs.length);
for (let t = 0; t < nT; t++) {
  const li = vLimb[idx[t * 3]];
  if (li < 0) continue;
  limbUv[li] += Math.abs(faceUvArea[t]);
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
  const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
  limbWorld[li] += 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
}
const meanUvPerWorld = totalUvArea / totalWorldArea;
let starvedLimbs = 0;
for (let li = 0; li < head.limbs.length; li++) {
  if ((limbUv[li] / Math.max(limbWorld[li], 1e-9)) / meanUvPerWorld < 0.35) starvedLimbs++;
}

const checks = [
  ['zeroUvTris === 0', zeroUvTris === 0, zeroUvTris],
  ['mirroredUvTris === 0', mirroredUvTris === 0, mirroredUvTris],
  ['minBorder1536 >= 16', minBorder1536 >= 16, minBorder1536],
  ['densitySpread (p95/p5) <= 4.0', densitySpread <= 4.0, +densitySpread.toFixed(2)],
  ['anisotropy p95 <= 2.0', anisoP95 <= 2.0, +anisoP95.toFixed(2)],
  ['starvedLimbs === 0', starvedLimbs === 0, starvedLimbs],
];
console.log({ uvCharts: charts.size, uvArea: +totalUvArea.toFixed(4), verts: nV, tris: nT });
let failed = 0;
for (const [name, ok, val] of checks) {
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name} (got: ${val})`);
  if (!ok) failed++;
}
process.exit(failed ? 1 : 0);
