// Renders a crisp annotated 1536x1536 UV atlas progress image showing:
// - Trunk anatomical charts (dorsal, ventral, left/right tail-fin) in distinct muted blues/teals
// - All 35 limb charts in warm/cool distinct colors with their limb IDs & names
// - Seam edges colored by seamScale ratio (green <= 1.6x, yellow 1.6-2.5x, red > 2.5x)
// - Any overlapping pixels highlighted in bright magenta circles
// Usage: node render_atlas_progress.mjs <out.png> "<title>"

import fs from 'node:fs';
import zlib from 'node:zlib';
import { measureAtlas, findSeamEdges } from '/Users/work/Projects/physarum-17/src/surface/atlas.js';

const outPng = process.argv[2];
const title = process.argv[3] || 'Shen UV Atlas Progress';

const head = JSON.parse(fs.readFileSync('/Users/work/Projects/physarum-17/assets/shen/shen.json', 'utf8'));
const bin = fs.readFileSync('/Users/work/Projects/physarum-17/assets/shen/shen.bin');
const rawPos = new Float32Array(bin.buffer, bin.byteOffset + head.position.at, head.position.count);
const uv = new Float32Array(bin.buffer, bin.byteOffset + head.uv.at, head.uv.count);
const idx = new Uint32Array(bin.buffer, bin.byteOffset + head.index.at, head.index.count);
const nV = uv.length / 2, nT = idx.length / 3;

// Normalize positions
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

const geom = { attributes: { position: { array: pos, count: nV }, uv: { array: uv } }, index: { array: idx } };
const atlas = measureAtlas(geom);
const seams = findSeamEdges(geom, atlas.faceUvArea);

// Map vertex -> limb (-1 = trunk, 0..34 = limb)
const vLimb = new Int16Array(nV).fill(-1);
for (let li = 0; li < head.limbs.length; li++) {
  const pt = new Uint32Array(bin.buffer, bin.byteOffset + head.limbs[li].skin.point.at, head.limbs[li].skin.point.count);
  for (let i = 0; i < pt.length; i++) vLimb[pt[i]] = li;
}

// Connected UV charts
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

// Classify each chart (dominant limb or trunk region)
const chartStats = new Map();
for (let t = 0; t < nT; t++) {
  const c = find(vToU[idx[t * 3]]);
  let st = chartStats.get(c);
  if (!st) { st = { tris: 0, su: 0, sv: 0, limbCounts: new Map(), sx: 0, sy: 0, sz: 0 }; chartStats.set(c, st); }
  st.tris++;
  const a = idx[t * 3], b = idx[t * 3 + 1], cc = idx[t * 3 + 2];
  st.su += (uv[a * 2] + uv[b * 2] + uv[cc * 2]) / 3;
  st.sv += (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[cc * 2 + 1]) / 3;
  st.sx += (rawPos[a * 3] + rawPos[b * 3] + rawPos[cc * 3]) / 3;
  st.sy += (rawPos[a * 3 + 1] + rawPos[b * 3 + 1] + rawPos[cc * 3 + 1]) / 3;
  st.sz += (rawPos[a * 3 + 2] + rawPos[b * 3 + 2] + rawPos[cc * 3 + 2]) / 3;
  const li = vLimb[a];
  st.limbCounts.set(li, (st.limbCounts.get(li) || 0) + 1);
}

const W = 1536, H = 1536;
const rgb = new Uint8Array(W * H * 3);
// Dark slate background
for (let i = 0; i < W * H; i++) { rgb[i * 3] = 14; rgb[i * 3 + 1] = 17; rgb[i * 3 + 2] = 24; }

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const chartColor = new Map();
const chartLabel = new Map();
let trunkIdx = 0;
const trunkPalette = [[52, 82, 118], [44, 102, 108], [76, 72, 122], [58, 96, 84]];
for (const [c, st] of chartStats.entries()) {
  const domLimb = [...st.limbCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  if (domLimb === -1) {
    chartColor.set(c, trunkPalette[trunkIdx % trunkPalette.length]);
    const mz = st.sz / st.tris / head.lengthM;
    const my = st.sy / st.tris / head.lengthM;
    const mx = st.sx / st.tris / head.lengthM;
    let lbl = 'TRUNK';
    if (mz < -0.18) lbl = mx >= 0 ? 'TAIL-L' : 'TAIL-R';
    else lbl = my > 0.05 ? 'DORSAL' : 'VENTRAL';
    chartLabel.set(c, `${lbl}`);
    trunkIdx++;
  } else {
    chartColor.set(c, hslToRgb((domLimb * 47) % 360, 0.52, 0.42));
    chartLabel.set(c, `${domLimb}`);
  }
}

// Rasterize triangles + detect overlaps
const own = new Int32Array(W * H).fill(-1);
const overlaps = [];
for (let t = 0; t < nT; t++) {
  const a = idx[t * 3], b = idx[t * 3 + 1], cc = idx[t * 3 + 2];
  const cid = find(vToU[a]);
  const [cr, cg, cb] = chartColor.get(cid);
  const u0 = uv[a * 2] * W, v0 = uv[a * 2 + 1] * H;
  const u1 = uv[b * 2] * W, v1 = uv[b * 2 + 1] * H;
  const u2 = uv[cc * 2] * W, v2 = uv[cc * 2 + 1] * H;
  const denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
  if (Math.abs(denom) < 1e-6) continue;
  const x0 = Math.max(0, Math.floor(Math.min(u0, u1, u2))), x1 = Math.min(W - 1, Math.ceil(Math.max(u0, u1, u2)));
  const y0 = Math.max(0, Math.floor(Math.min(v0, v1, v2))), y1 = Math.min(H - 1, Math.ceil(Math.max(v0, v1, v2)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / denom;
      const w1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / denom;
      const w2 = 1 - w0 - w1;
      if (w0 > 1e-3 && w1 > 1e-3 && w2 > 1e-3) {
        const pi = y * W + x;
        if (own[pi] !== -1) overlaps.push([x, y]);
        own[pi] = t;
        rgb[pi * 3] = cr; rgb[pi * 3 + 1] = cg; rgb[pi * 3 + 2] = cb;
      }
    }
  }
}

// Draw seam edges colored by seamScale ratio
function drawLine(x0, y0, x1, y1, r, g, b, thick = 1) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    for (let dy = -thick; dy <= thick; dy++) {
      for (let dx = -thick; dx <= thick; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
          const pi = (ny * W + nx) * 3;
          rgb[pi] = r; rgb[pi + 1] = g; rgb[pi + 2] = b;
        }
      }
    }
  }
}

for (const e of seams) {
  const s = e.paired ? Math.hypot(e.alphaRe, e.alphaIm) : 99;
  const r = e.paired ? Math.max(s, 1 / Math.max(s, 1e-9)) : 99;
  let col = [90, 220, 140], th = 0;
  if (!e.paired) { col = [255, 0, 255]; th = 2; }
  else if (r > 2.5) { col = [255, 60, 60]; th = 2; }
  else if (r > 1.6) { col = [255, 200, 50]; th = 1; }
  drawLine(e.ax * W, e.ay * H, e.bx * W, e.by * H, col[0], col[1], col[2], th);
}

// Highlight any overlaps with bright magenta rings
for (const [ox, oy] of overlaps) {
  for (let a = 0; a < 36; a++) {
    const ang = (a / 36) * Math.PI * 2;
    const rx = Math.round(ox + Math.cos(ang) * 14);
    const ry = Math.round(oy + Math.sin(ang) * 14);
    if (rx >= 0 && rx < W && ry >= 0 && ry < H) {
      const pi = (ry * W + rx) * 3;
      rgb[pi] = 255; rgb[pi + 1] = 40; rgb[pi + 2] = 220;
    }
  }
}

// Minimal 5x7 uppercase + digit bitmap font (zero dependencies)
const FONT = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['01110','10000','11110','10001','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00001','01110'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'B': ['11110','10001','10001','11110','10001','10001','11110'],
  'C': ['01110','10001','10000','10000','10000','10001','01110'],
  'D': ['11110','10001','10001','10001','10001','10001','11110'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'F': ['11111','10000','10000','11110','10000','10000','10000'],
  'G': ['01110','10001','10000','10111','10001','10001','01110'],
  'H': ['10001','10001','10001','11111','10001','10001','10001'],
  'I': ['01110','00100','00100','00100','00100','00100','01110'],
  'K': ['10001','10010','10100','11000','10100','10010','10001'],
  'L': ['10000','10000','10000','10000','10000','10000','11111'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'N': ['10001','11001','10101','10011','10001','10001','10001'],
  'O': ['01110','10001','10001','10001','10001','10001','01110'],
  'P': ['11110','10001','10001','11110','10000','10000','10000'],
  'R': ['11110','10001','10001','11110','10100','10010','10001'],
  'S': ['01111','10000','10000','01110','00001','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100'],
  'U': ['10001','10001','10001','10001','10001','10001','01110'],
  'V': ['10001','10001','10001','10001','10001','01010','00100'],
  'W': ['10001','10001','10001','10101','10101','11011','10001'],
  'X': ['10001','10001','01010','00100','01010','10001','10001'],
  'Y': ['10001','10001','01010','00100','00100','00100','00100'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '=': ['00000','00000','11111','00000','11111','00000','00000'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  ':': ['00000','00100','00100','00000','00100','00100','00000'],
  '|': ['00100','00100','00100','00100','00100','00100','00100'],
  '<': ['00010','00100','01000','10000','01000','00100','00010'],
  '>': ['01000','00100','00010','00001','00010','00100','01000'],
  '(': ['00010','00100','01000','01000','01000','00100','00010'],
  ')': ['01000','00100','00010','00010','00010','00100','01000'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

function drawText(str, x0, y0, scale, r, g, b) {
  const s = str.toUpperCase();
  let cx = x0;
  for (const ch of s) {
    const gl = FONT[ch] || FONT[' '];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (gl[gy][gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = cx + gx * scale + sx, py = y0 + gy * scale + sy;
            if (px >= 0 && px < W && py >= 0 && py < H) {
              const pi = (py * W + px) * 3;
              rgb[pi] = r; rgb[pi + 1] = g; rgb[pi + 2] = b;
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

// Draw top banner
for (let y = 0; y < 44; y++) {
  for (let x = 0; x < W; x++) {
    const pi = (y * W + x) * 3;
    rgb[pi] = 10; rgb[pi + 1] = 12; rgb[pi + 2] = 18;
  }
}
const banner = `${title} | CHARTS=${chartStats.size} OVERLAPS=${overlaps.length} | SEAMS: GREEN<=1.6X YELLOW<=2.5X RED>2.5X`;
drawText(banner, 16, 14, 2, 235, 240, 250);

// Draw chart labels with dark drop shadow
for (const [c, st] of chartStats.entries()) {
  const lbl = chartLabel.get(c);
  const lx = Math.round((st.su / st.tris) * W) - lbl.length * 6;
  const ly = Math.round((st.sv / st.tris) * H) - 7;
  drawText(lbl, lx + 2, ly + 2, 2, 0, 0, 0);
  drawText(lbl, lx, ly, 2, 255, 255, 255);
}

// Pure-Node PNG encoder
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  Buffer.from(rgb.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(outPng, png);
console.log('Rendered:', outPng);
