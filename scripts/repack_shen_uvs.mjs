// Repacks shen.json + shen.bin with clean UVs from /tmp/shen_clean_uvs.bin,
// splitting vertices cleanly along new UV seams and duplicating sparse rig/skinning
// entries so 100% of the physics & deformation rig stays bit-for-bit identical.

import fs from 'node:fs';

const SHEN_JSON = '/Users/work/Projects/shen-1/movement/data/shen.json';
const SHEN_BIN = '/Users/work/Projects/shen-1/movement/data/shen.bin';
const CLEAN_UV_BIN = '/tmp/shen_clean_uvs.bin';
const BACKUP_JSON = '/Users/work/Projects/shen-1/movement/data/shen.old-uv.json';
const BACKUP_BIN = '/Users/work/Projects/shen-1/movement/data/shen.old-uv.bin';

// Backup original once before overwriting
if (!fs.existsSync(BACKUP_JSON)) {
  fs.copyFileSync(SHEN_JSON, BACKUP_JSON);
  fs.copyFileSync(SHEN_BIN, BACKUP_BIN);
  console.log('[repack] Backed up original shen.json/bin to *.old-uv.*');
}

const head = JSON.parse(fs.readFileSync(BACKUP_JSON, 'utf8'));
const oldBin = fs.readFileSync(BACKUP_BIN);
const cleanUvsBuf = fs.readFileSync(CLEAN_UV_BIN);
const cleanFaceUvs = new Float32Array(cleanUvsBuf.buffer, cleanUvsBuf.byteOffset, cleanUvsBuf.byteLength / 4);

const CTOR = { Float32Array, Float64Array, Uint32Array, Uint16Array, Int32Array, Uint8Array };
function readTyped(meta) {
  const C = CTOR[meta.$];
  return new C(oldBin.buffer, oldBin.byteOffset + meta.at, meta.count);
}

const oldPos = readTyped(head.position);
const oldIdx = readTyped(head.index);
const oldWeld = readTyped(head.weld);
const oldMomentLeft = readTyped(head.moment.left);
const nOldV = oldWeld.length;
const nTris = oldIdx.length / 3;

if (cleanFaceUvs.length !== nTris * 6) {
  throw new Error(`Expected ${nTris * 6} UV floats, got ${cleanFaceUvs.length}`);
}

// Map old vertex -> canonical old vertex (0..nOldV-1)
const oldToCanon = new Uint32Array(nOldV);
for (let v = 0; v < nOldV; v++) oldToCanon[v] = oldWeld[v];

// Build new vertex list: split each canonical 3D vertex by unique (u, v) at 1e-6 precision
const newPosList = [];
const newUvList = [];
const newMomentList = [];
const newWeldList = [];
const newIdx = new Uint32Array(nTris * 3);
// Map old canonical vertex -> array of new vertex indices
const canonToNewVerts = new Map();
const splitMap = new Map(); // `${oldCanon}:${uq},${vq}` -> newVertIdx

for (let t = 0; t < nTris; t++) {
  for (let c = 0; c < 3; c++) {
    const oldV = oldIdx[t * 3 + c];
    const oldCanon = oldToCanon[oldV];
    const u = cleanFaceUvs[t * 6 + c * 2];
    const v = cleanFaceUvs[t * 6 + c * 2 + 1];
    const key = `${oldCanon}:${Math.round(u * 1e6)},${Math.round(v * 1e6)}`;
    let nv = splitMap.get(key);
    if (nv === undefined) {
      nv = newPosList.length / 3;
      splitMap.set(key, nv);
      newPosList.push(oldPos[oldCanon * 3], oldPos[oldCanon * 3 + 1], oldPos[oldCanon * 3 + 2]);
      newUvList.push(u, v);
      newMomentList.push(oldMomentLeft[oldCanon * 3], oldMomentLeft[oldCanon * 3 + 1], oldMomentLeft[oldCanon * 3 + 2]);
      let list = canonToNewVerts.get(oldCanon);
      if (!list) { list = []; canonToNewVerts.set(oldCanon, list); }
      list.push(nv);
      newWeldList.push(list[0]); // canonical welded vertex in new indexing
    }
    newIdx[t * 3 + c] = nv;
  }
}

const nNewV = newPosList.length / 3;
console.log(`[repack] Old verts: ${nOldV} -> New UV-split verts: ${nNewV} (tris: ${nTris})`);

// Helper to remap a sparse vertex-subset table ({ point: Uint32Array, ...parallelArrays })
// Deduplicates by old canonical vertex first, then expands to every new UV-split copy.
function remapSparseTable(table, fieldsWithStrides) {
  const oldPts = readTyped(table.point);
  const arrays = fieldsWithStrides.map(([k, stride]) => ({ key: k, stride, arr: readTyped(table[k]), C: CTOR[table[k].$] }));

  // First, map oldCanon -> first row index in oldPts
  const seenCanon = new Set();
  const rows = [];
  for (let i = 0; i < oldPts.length; i++) {
    const oldCanon = oldToCanon[oldPts[i]];
    if (seenCanon.has(oldCanon)) continue;
    seenCanon.add(oldCanon);
    const newVerts = canonToNewVerts.get(oldCanon);
    if (!newVerts) continue;
    for (const nv of newVerts) rows.push([nv, i]);
  }

  const out = {};
  const newPts = new Uint32Array(rows.length);
  for (let r = 0; r < rows.length; r++) newPts[r] = rows[r][0];
  out.point = newPts;
  for (const f of arrays) {
    const dst = new f.C(rows.length * f.stride);
    for (let r = 0; r < rows.length; r++) {
      const srcRow = rows[r][1];
      for (let s = 0; s < f.stride; s++) dst[r * f.stride + s] = f.arr[srcRow * f.stride + s];
    }
    out[f.key] = dst;
  }
  return out;
}

// Build override map for every modified typed array by dot-path
const overrides = new Map();
overrides.set('position', new Float32Array(newPosList));
overrides.set('index', newIdx);
overrides.set('weld', new Uint32Array(newWeldList));
overrides.set('uv', new Float32Array(newUvList));
overrides.set('moment.left', new Float32Array(newMomentList));

// Sparse tables
const neckMapped = remapSparseTable(head.neck, [['along', 1]]);
overrides.set('neck.point', neckMapped.point);
overrides.set('neck.along', neckMapped.along);

for (let i = 0; i < head.eyes.length; i++) {
  const m = remapSparseTable(head.eyes[i], [['along', 1], ['opens', 1]]);
  overrides.set(`eyes[${i}].point`, m.point);
  overrides.set(`eyes[${i}].along`, m.along);
  overrides.set(`eyes[${i}].opens`, m.opens);
}

const breathMapped = remapSparseTable(head.breath, [['way', 3]]);
overrides.set('breath.point', breathMapped.point);
overrides.set('breath.way', breathMapped.way);

for (let i = 0; i < head.limbs.length; i++) {
  const m = remapSparseTable(head.limbs[i].skin, [['piece', 1], ['along', 1], ['round', 2], ['grown', 1]]);
  overrides.set(`limbs[${i}].skin.point`, m.point);
  overrides.set(`limbs[${i}].skin.piece`, m.piece);
  overrides.set(`limbs[${i}].skin.along`, m.along);
  overrides.set(`limbs[${i}].skin.round`, m.round);
  overrides.set(`limbs[${i}].skin.grown`, m.grown);
}

const finMapped = remapSparseTable(head.fin.coat.skin, [
  ['s', 1], ['r', 1], ['offset', 2], ['plane', 6], ['rest', 2], ['corner', 1], ['basis', 32],
]);
for (const [k, v] of Object.entries(finMapped)) overrides.set(`fin.coat.skin.${k}`, v);

// Pack all arrays into a brand-new binary buffer with 8-byte alignment
const chunks = [];
let offset = 0;
function appendArray(typed) {
  const align = Math.max(typed.BYTES_PER_ELEMENT, 8);
  const pad = (align - (offset % align)) % align;
  if (pad > 0) {
    chunks.push(Buffer.alloc(pad));
    offset += pad;
  }
  const at = offset;
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  chunks.push(buf);
  offset += buf.byteLength;
  return { $: typed.constructor.name, at, count: typed.length };
}

function rebuildJson(obj, path = '') {
  if (!obj || typeof obj !== 'object') return obj;
  if (obj.$ && typeof obj.at === 'number' && typeof obj.count === 'number') {
    const typed = overrides.has(path) ? overrides.get(path) : readTyped(obj);
    return appendArray(typed);
  }
  if (Array.isArray(obj)) {
    return obj.map((item, i) => rebuildJson(item, `${path}[${i}]`));
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = rebuildJson(v, path ? `${path}.${k}` : k);
  }
  return out;
}

const newHead = rebuildJson(head);
const newBin = Buffer.concat(chunks);
fs.writeFileSync(SHEN_JSON, JSON.stringify(newHead));
fs.writeFileSync(SHEN_BIN, newBin);
fs.copyFileSync(SHEN_JSON, '/Users/work/Projects/physarum-17/assets/shen/shen.json');
fs.copyFileSync(SHEN_BIN, '/Users/work/Projects/physarum-17/assets/shen/shen.bin');
console.log(`[repack] Wrote new shen.json (${(fs.statSync(SHEN_JSON).size / 1024).toFixed(1)} KB) and shen.bin (${(newBin.byteLength / 1048576).toFixed(1)} MB) to both shen-1 and physarum-17!`);
