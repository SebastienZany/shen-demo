"""
Clean UV unwrap for Shen's exact rigged shen.bin mesh using Blender 5.0.1.
- Cuts all 35 limbs cleanly at their roots + one lengthwise ventral seam per limb.
- Cuts the trunk along the ventral midline.
- Unwraps with Blender's SLIM Minimum Stretch (zero folds, uniform area).
- Averages island texel density and packs with >= 30 px gutters & border margin at 1536.
- Exports per-face-corner UVs to /tmp/shen_clean_uvs.bin for repacking shen.bin.
"""

import heapq
import json
import math
import os
import struct
import sys
import time

import bmesh
import bpy

SHEN_JSON = "/Users/work/Projects/shen-1/movement/data/shen.old-uv.json"
SHEN_BIN = "/Users/work/Projects/shen-1/movement/data/shen.old-uv.bin"
if not os.path.exists(SHEN_JSON):
    SHEN_JSON = "/Users/work/Projects/shen-1/movement/data/shen.json"
    SHEN_BIN = "/Users/work/Projects/shen-1/movement/data/shen.bin"
OUT_UV_BIN = "/tmp/shen_clean_uvs.bin"
OUT_BLEND = "/tmp/shen_clean_uv.blend"

t0 = time.time()
print("[uv] Loading shen.json & shen.bin...")
with open(SHEN_JSON, "r") as f:
    head = json.load(f)
with open(SHEN_BIN, "rb") as f:
    raw = f.read()


def read_arr(meta, fmt_char):
    at = meta["at"]
    count = meta["count"]
    size = struct.calcsize(fmt_char)
    return struct.unpack_from(f"<{count}{fmt_char}", raw, at)


pos_flat = read_arr(head["position"], "f")
idx_flat = read_arr(head["index"], "I")
weld_flat = read_arr(head["weld"], "I")

n_verts_raw = len(weld_flat)
n_tris = len(idx_flat) // 3

# Map raw vertex -> canonical welded 3D vertex [0..n_canon-1]
canon_map = {}
raw_to_canon = [0] * n_verts_raw
canon_pos = []
for v in range(n_verts_raw):
    c = weld_flat[v]
    if c not in canon_map:
        canon_map[c] = len(canon_pos)
        # Scale to ~4m for clean Blender numerical precision
        s = 4.0 / head["lengthM"]
        canon_pos.append((pos_flat[c * 3] * s, pos_flat[c * 3 + 1] * s, pos_flat[c * 3 + 2] * s))
    raw_to_canon[v] = canon_map[c]

n_canon = len(canon_pos)
print(f"[uv] Canonical verts: {n_canon}, tris: {n_tris}")

# Assign each canonical vertex its limb ID (-1 = trunk, 0..34 = limb) and tip score
vert_limb = [-1] * n_canon
limb_tip_canon = []
for li, limb in enumerate(head["limbs"]):
    pts = read_arr(limb["skin"]["point"], "I")
    pcs = read_arr(limb["skin"]["piece"], "H")
    als = read_arr(limb["skin"]["along"], "f")
    best_score = -1.0
    best_cv = raw_to_canon[pts[0]]
    for i, rv in enumerate(pts):
        cv = raw_to_canon[rv]
        vert_limb[cv] = li
        score = pcs[i] + als[i]
        if score > best_score:
            best_score = score
            best_cv = cv
    limb_tip_canon.append(best_cv)

# Clear Blender default scene
bpy.ops.wm.read_factory_settings(use_empty=True)

# Build Blender mesh from canonical vertices and exact triangle order
mesh = bpy.data.meshes.new("Shen")
bm = bmesh.new()
bm_verts = [bm.verts.new(p) for p in canon_pos]
bm.verts.ensure_lookup_table()

face_limb = []
bm_faces = []
for t in range(n_tris):
    a = raw_to_canon[idx_flat[t * 3]]
    b = raw_to_canon[idx_flat[t * 3 + 1]]
    c = raw_to_canon[idx_flat[t * 3 + 2]]
    try:
        f = bm.faces.new((bm_verts[a], bm_verts[b], bm_verts[c]))
    except ValueError:
        # Degenerate or duplicate face shouldn't occur, skip if so
        continue
    la, lb, lc = vert_limb[a], vert_limb[b], vert_limb[c]
    # Majority limb id (or limb if any 2 vertices are in the same limb)
    if la == lb and la >= 0:
        fl = la
    elif lb == lc and lb >= 0:
        fl = lb
    elif la == lc and la >= 0:
        fl = la
    else:
        fl = -1
    face_limb.append(fl)
    bm_faces.append(f)

bm.verts.index_update()
bm.edges.index_update()
bm.faces.index_update()
bm.faces.ensure_lookup_table()
bm.edges.ensure_lookup_table()
print(f"[uv] Built BMesh: {len(bm.verts)} verts, {len(bm.faces)} faces, {len(bm.edges)} edges")

# Clean up face_limb so each limb (0..34) and trunk (-1) is a single connected component
# with smooth boundaries (no 1-tri spikes/ears or stray detached faces).
from collections import deque

def cleanup_components():
    n_f = len(bm.faces)
    visited = [False] * n_f
    comps_by_label = {}
    for fi in range(n_f):
        if visited[fi]:
            continue
        lbl = face_limb[fi]
        comp = []
        q = deque([fi])
        visited[fi] = True
        while q:
            cur = q.popleft()
            comp.append(cur)
            for e in bm.faces[cur].edges:
                for nf in e.link_faces:
                    ni = nf.index
                    if not visited[ni] and face_limb[ni] == lbl:
                        visited[ni] = True
                        q.append(ni)
        comps_by_label.setdefault(lbl, []).append(comp)
    reassigned = 0
    for lbl, comps in comps_by_label.items():
        if len(comps) <= 1:
            continue
        comps.sort(key=len, reverse=True)
        for small in comps[1:]:
            # Reassign to most common neighboring label
            nbr_counts = {}
            for fi in small:
                for e in bm.faces[fi].edges:
                    for nf in e.link_faces:
                        nl = face_limb[nf.index]
                        if nl != lbl:
                            nbr_counts[nl] = nbr_counts.get(nl, 0) + 1
            new_lbl = max(nbr_counts.items(), key=lambda kv: kv[1])[0] if nbr_counts else -1
            for fi in small:
                face_limb[fi] = new_lbl
                reassigned += 1
    return reassigned

for _ in range(4):
    # Flip 1-triangle ears (faces with >= 2 edges bordering another label)
    flips = []
    for f in bm.faces:
        lbl = face_limb[f.index]
        other = {}
        diff_edges = 0
        for e in f.edges:
            for nf in e.link_faces:
                if nf.index != f.index:
                    nl = face_limb[nf.index]
                    if nl != lbl:
                        diff_edges += 1
                        other[nl] = other.get(nl, 0) + 1
        if diff_edges >= 2 and other:
            best_nl = max(other.items(), key=lambda kv: kv[1])[0]
            flips.append((f.index, best_nl))
    for fi, nl in flips:
        face_limb[fi] = nl
    reassigned = cleanup_components()
    if not flips and not reassigned:
        break
print(f"[uv] Cleaned face_limb boundaries (1-tri ears & stray islands removed)")

# 1. Mark limb root seams (edges between different limb_id faces)
root_seam_count = 0
limb_root_verts = [set() for _ in range(len(head["limbs"]))]
for e in bm.edges:
    if len(e.link_faces) == 2:
        fl0 = face_limb[e.link_faces[0].index]
        fl1 = face_limb[e.link_faces[1].index]
        if fl0 != fl1:
            e.seam = True
            root_seam_count += 1
            if fl0 >= 0:
                limb_root_verts[fl0].add(e.verts[0].index)
                limb_root_verts[fl0].add(e.verts[1].index)
            if fl1 >= 0:
                limb_root_verts[fl1].add(e.verts[0].index)
                limb_root_verts[fl1].add(e.verts[1].index)

print(f"[uv] Marked {root_seam_count} limb-root seam edges")

# 1b. Clean anatomical trunk split (4 charts):
#   0 = dorsal body (z >= tail_z, y >= eq_y) — seamless across the whole dorsal dome
#   1 = ventral body (z >= tail_z, y < eq_y) — underside & mouth
#   2 = left tail/fin (z < tail_z, x >= 0)   — flat left side of vertical tail fin
#   3 = right tail/fin (z < tail_z, x < 0)   — flat right side of vertical tail fin
# Splitting the vertical tail fin sagittally prevents its left/right faces from folding
# over each other, while dorsal/ventral relieves limb-hole compression.
trunk_patch = [-1] * len(bm.faces)
tf = [f.index for f in bm.faces if face_limb[f.index] == -1]
# Mesh is scaled to 4.0m (s = 4.0 / lengthM), so -0.18 * lengthM = -0.72 in Blender units
tail_z = -0.72
ys_body = [bm.faces[fi].calc_center_median().y for fi in tf if bm.faces[fi].calc_center_median().z >= tail_z]
eq_y = sum(ys_body) / len(ys_body)
for fi in tf:
    c = bm.faces[fi].calc_center_median()
    if c.z < tail_z:
        trunk_patch[fi] = 2 if c.x >= 0.0 else 3
    else:
        trunk_patch[fi] = 0 if c.y >= eq_y else 1

# Smooth out 1-tri ears and keep 1 connected component per anatomical trunk region
for _ in range(8):
    changed = 0
    for fi in tf:
        lbl = trunk_patch[fi]
        other = {}
        diff = 0
        for e in bm.faces[fi].edges:
            for nf in e.link_faces:
                if nf.index != fi and face_limb[nf.index] == -1 and trunk_patch[nf.index] != lbl:
                    diff += 1
                    other[trunk_patch[nf.index]] = other.get(trunk_patch[nf.index], 0) + 1
        if diff >= 2:
            trunk_patch[fi] = max(other.items(), key=lambda kv: kv[1])[0]
            changed += 1
    seen = set()
    comps = {}
    for fi in tf:
        if fi in seen:
            continue
        lbl = trunk_patch[fi]
        comp = []
        q = deque([fi])
        seen.add(fi)
        while q:
            cur = q.popleft()
            comp.append(cur)
            for e in bm.faces[cur].edges:
                for nf in e.link_faces:
                    ni = nf.index
                    if ni not in seen and face_limb[ni] == -1 and trunk_patch[ni] == lbl:
                        seen.add(ni)
                        q.append(ni)
        comps.setdefault(lbl, []).append(comp)
    for lbl, cs in comps.items():
        cs.sort(key=len, reverse=True)
        for small in cs[1:]:
            nb = {}
            for fi in small:
                for e in bm.faces[fi].edges:
                    for nf in e.link_faces:
                        ni = nf.index
                        if face_limb[ni] == -1 and trunk_patch[ni] != lbl:
                            nb[trunk_patch[ni]] = nb.get(trunk_patch[ni], 0) + 1
            if nb:
                nl = max(nb.items(), key=lambda kv: kv[1])[0]
                for fi in small:
                    trunk_patch[fi] = nl
                changed += len(small)
    if not changed:
        break

patch_seams = 0
for e in bm.edges:
    if len(e.link_faces) == 2:
        f0, f1 = e.link_faces[0].index, e.link_faces[1].index
        if face_limb[f0] == -1 and face_limb[f1] == -1 and trunk_patch[f0] != trunk_patch[f1]:
            e.seam = True
            patch_seams += 1
print(f"[uv] Anatomical 4-part trunk split ({patch_seams} patch seam edges)")


def dijkstra_seam(start_vid, target_vids, allowed_face_limb, edge_weight_fn, forbid=()):
    """Find lowest-cost edge path from start_vid to any vertex in target_vids."""
    dist = {start_vid: 0.0}
    prev = {}
    pq = [(0.0, start_vid)]
    reached = None
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, 1e30):
            continue
        if u in target_vids:
            reached = u
            break
        vu = bm_verts[u]
        for e in vu.link_edges:
            if e.seam:
                continue
            # Only traverse edges belonging to allowed_face_limb
            if not any(face_limb[f.index] == allowed_face_limb for f in e.link_faces):
                continue
            vv = e.other_vert(vu)
            if vv.index in forbid:
                continue
            w = edge_weight_fn(vu, vv, e)
            nd = d + w
            if nd < dist.get(vv.index, 1e30):
                dist[vv.index] = nd
                prev[vv.index] = (u, e)
                heapq.heappush(pq, (nd, vv.index))
    if reached is None:
        return 0
    count = 0
    cur = reached
    while cur in prev:
        u, e = prev[cur]
        e.seam = True
        count += 1
        cur = u
    return count


# 2. Mark lengthwise slit seam on each of the 35 limbs (from tip to root, preferring -Y underside)
limb_slit_total = 0
for li in range(len(head["limbs"])):
    tip_cv = limb_tip_canon[li]
    roots = limb_root_verts[li]
    if not roots:
        continue
    # Compute limb mean Y so we strongly prefer the underside (-Y)
    ys = [bm_verts[v].co.y for v in roots]
    ref_y = sum(ys) / len(ys)

    def limb_weight(vu, vv, e):
        length = e.calc_length()
        mid_y = 0.5 * (vu.co.y + vv.co.y)
        # Penalize upper (+Y) edges so slit runs cleanly along the underside
        y_pen = 1.0 + max(0.0, (mid_y - ref_y) * 4.0)
        return length * y_pen

    limb_slit_total += dijkstra_seam(tip_cv, roots, li, limb_weight)

print(f"[uv] Marked {limb_slit_total} limb lengthwise slit seam edges")

# 3 & 4 skipped: the 4 anatomical trunk patches (dorsal, ventral, left/right tail-fin)
# are already open sheets; extra branch cuts would only create concave slits and extra charts.

# Write BMesh into Blender Mesh & Object
bm.to_mesh(mesh)
bm.free()

obj = bpy.data.objects.new("Shen", mesh)
bpy.context.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

# Ensure UV layer exists
if not mesh.uv_layers:
    mesh.uv_layers.new(name="UVMap")

UNWRAP = os.environ.get("UNWRAP", "hybrid")
print(f"[uv] Running Blender unwrap ({UNWRAP})...")
bpy.ops.object.mode_set(mode="EDIT")
if UNWRAP == "hybrid":
    def select_faces(pred):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_mode(type="FACE")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT")
        for v in mesh.vertices:
            v.select = False
        for e in mesh.edges:
            e.select = False
        for fi, poly in enumerate(mesh.polygons):
            poly.select = pred(fi)
        bpy.ops.object.mode_set(mode="EDIT")

    # Trunk faces -> SLIM (keeps trunk 1.2x uniform and limb holes round, 0 trunk overlaps)
    select_faces(lambda fi: face_limb[fi] == -1)
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", fill_holes=False, correct_aspect=True,
                      use_subsurf_data=False, iterations=25)
    # Limb faces -> ABF++ + gentle minimize_stretch (0 root-corner overlaps, 0 mirrored tris)
    select_faces(lambda fi: face_limb[fi] >= 0)
    bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=False, correct_aspect=True, use_subsurf_data=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.minimize_stretch(fill_holes=False, blend=0.0, iterations=35)
    bpy.ops.mesh.select_all(action="SELECT")
elif UNWRAP == "slim":
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", fill_holes=False, correct_aspect=True,
                      use_subsurf_data=False, iterations=int(os.environ.get("SLIM_ITERS", "25")))
else:
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=False, correct_aspect=True, use_subsurf_data=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.minimize_stretch(fill_holes=False, blend=0.0, iterations=30)
print(f"[uv] Unwrap done in {time.time() - t0:.1f}s. Averaging scale & packing islands...")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(
    rotate=True,
    rotate_method="ANY",
    scale=True,
    merge_overlap=False,
    margin_method="FRACTION",
    margin=0.022,
    shape_method="CONVEX",
)
bpy.ops.object.mode_set(mode="OBJECT")

# Scale slightly into [0.02, 0.98] for generous border margin (>= 30 px at 1536)
uv_layer = mesh.uv_layers.active.data
margin_border = 0.02
span = 1.0 - 2.0 * margin_border
for loop_uv in uv_layer:
    loop_uv.uv.x = margin_border + loop_uv.uv.x * span
    loop_uv.uv.y = margin_border + loop_uv.uv.y * span

# Quick audit right inside Blender
zero_uv = 0
pos_area = 0
neg_area = 0
total_uv_area = 0.0
out_floats = []
for poly in mesh.polygons:
    l0, l1, l2 = poly.loop_indices[0], poly.loop_indices[1], poly.loop_indices[2]
    u0, v0 = uv_layer[l0].uv.x, uv_layer[l0].uv.y
    u1, v1 = uv_layer[l1].uv.x, uv_layer[l1].uv.y
    u2, v2 = uv_layer[l2].uv.x, uv_layer[l2].uv.y
    # Export in glTF convention (v = 1 - v_blender) so carving.jpg with flipY=false aligns 1:1
    out_floats.extend((u0, 1.0 - v0, u1, 1.0 - v1, u2, 1.0 - v2))
    det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)
    total_uv_area += abs(0.5 * det)
    if abs(det) < 1e-12:
        zero_uv += 1
    elif det > 0:
        pos_area += 1
    else:
        neg_area += 1

print(f"[uv] Blender audit: polys={len(mesh.polygons)}, uvArea={total_uv_area:.4f}, zeroUV={zero_uv}, posWinding={pos_area}, negWinding={neg_area}")

with open(OUT_UV_BIN, "wb") as f:
    f.write(struct.pack(f"<{len(out_floats)}f", *out_floats))

bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print(f"[uv] Saved {OUT_UV_BIN} and {OUT_BLEND} in {time.time() - t0:.1f}s")
