"""
Transfers Andy's exact sculpted normal map (carving.old-uv.jpg) from Shen's old UV layout
onto the brand-new clean UV layout (/tmp/shen_clean_uv.blend) in Blender 5.0.1 Cycles.
Baking Shen onto itself (OldUV -> UVMap) converts tangent-space normals through world space
with zero ray misses and 100% geometric alignment.
"""

import json
import os
import struct
import time
import bpy

CLEAN_BLEND = "/tmp/shen_clean_uv.blend"
OLD_JSON = "/Users/work/Projects/shen-1/movement/data/shen.old-uv.json"
OLD_BIN = "/Users/work/Projects/shen-1/movement/data/shen.old-uv.bin"
OLD_CARVING = "/Users/work/Projects/shen-1/movement/data/carving.old-uv.jpg"
OUT_SHEN1 = "/Users/work/Projects/shen-1/movement/data/carving.jpg"
OUT_GAME = "/Users/work/Projects/physarum-17/assets/shen-v24-normal-med.jpg"

t0 = time.time()
bpy.ops.wm.open_mainfile(filepath=CLEAN_BLEND)
obj = bpy.data.objects["Shen"]
mesh = obj.data
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.shade_smooth()

# Load old UVs per face corner from shen.old-uv.bin
with open(OLD_JSON, "r") as f:
    old_head = json.load(f)
with open(OLD_BIN, "rb") as f:
    old_raw = f.read()

old_idx = struct.unpack_from(f"<{old_head['index']['count']}I", old_raw, old_head["index"]["at"])
old_uv = struct.unpack_from(f"<{old_head['uv']['count']}f", old_raw, old_head["uv"]["at"])

old_uv_layer = mesh.uv_layers.new(name="OldUV")
for poly_i, poly in enumerate(mesh.polygons):
    for c in range(3):
        ov = old_idx[poly_i * 3 + c]
        loop_i = poly.loop_indices[c]
        # Note: carving.old-uv.jpg has flipY = false in Three.js, so v_blender = 1 - v_old
        old_uv_layer.data[loop_i].uv = (old_uv[ov * 2], 1.0 - old_uv[ov * 2 + 1])

# Make new clean UVMap the active render/bake UV layer
clean_uv_layer = mesh.uv_layers["UVMap"]
mesh.uv_layers.active = clean_uv_layer
clean_uv_layer.active_render = True

# Load old carving normal map
src_img = bpy.data.images.load(OLD_CARVING)
src_img.colorspace_settings.name = "Non-Color"

# Create 2048x2048 target image
dst_img = bpy.data.images.new("CleanCarving", width=2048, height=2048, alpha=False, float_buffer=False)
dst_img.colorspace_settings.name = "Non-Color"

# Shader: read OldUV -> src_img -> Tangent Space Normal Map (OldUV) -> Principled BSDF Normal
mat = bpy.data.materials.new("TransferNormalMat")
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()

out_node = nodes.new("ShaderNodeOutputMaterial")
bsdf = nodes.new("ShaderNodeBsdfPrincipled")
links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

uv_node = nodes.new("ShaderNodeUVMap")
uv_node.uv_map = "OldUV"

src_tex = nodes.new("ShaderNodeTexImage")
src_tex.image = src_img
links.new(uv_node.outputs["UV"], src_tex.inputs["Vector"])

nmap = nodes.new("ShaderNodeNormalMap")
nmap.space = "TANGENT"
nmap.uv_map = "OldUV"
links.new(src_tex.outputs["Color"], nmap.inputs["Color"])
links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

# Active unconnected target image node for Cycles bake
dst_tex = nodes.new("ShaderNodeTexImage")
dst_tex.image = dst_img
nodes.active = dst_tex

mesh.materials.clear()
mesh.materials.append(mat)

# Configure Cycles for tangent-space normal transfer
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 1
scene.cycles.use_adaptive_sampling = False
scene.render.bake.use_selected_to_active = False
scene.render.bake.margin = 24
scene.render.bake.margin_type = "EXTEND"
scene.render.bake.normal_space = "TANGENT"
scene.render.bake.normal_r = "POS_X"
scene.render.bake.normal_g = "POS_Y"
scene.render.bake.normal_b = "POS_Z"

print("[bake] Transferring carving normal map OldUV -> clean UVMap in Cycles...")
bpy.ops.object.bake(type="NORMAL")

scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 92
dst_img.save_render(OUT_SHEN1, scene=scene)
dst_img.save_render(OUT_GAME, scene=scene)
print(f"[bake] Saved clean carving.jpg to shen-1 and physarum-17 in {time.time() - t0:.1f}s")
