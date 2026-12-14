"""BULLSEYE: bake the dartboard face in Blender from a photographed sisal texture.

Run with Blender's Python module (bpy) or Blender itself:
    python board_face.py <sisal-tile.png> <out-dir> [size]
    blender -b -P board_face.py -- <sisal-tile.png> <out-dir> [size]

It builds the real board hardware first (board.py: wires, staples, raised numbers, on the
regulation radii), lays a sisal face under it textured with the photographed fibre tile,
and bakes, over the whole face (the same square UV layout as the game's face canvas):
  face-normal.jpg   tangent-space normals of the fibre relief
  face-ao.png       ambient occlusion: the fibres' own gaps and the contact shadows of
                    every wire, staple and number on the sisal (ray traced in Cycles)
  face-fibre.png    the fibre tile laid over the face at true scale
The game multiplies its segment colours by the fibre and occlusion maps and lights the
result with the normal map, so the themes still recolour the board.
"""
import os
import runpy
import sys

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
TILE = os.path.abspath(argv[0])
OUT = os.path.abspath(argv[1] if len(argv) > 1 else ".")
SIZE = int(argv[2]) if len(argv) > 2 else 2048
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# 1) the hardware, exactly as the game has it
sys.argv = ["board.py", os.path.join(OUT, "_hardware.glb")] + ([FONT] if os.path.exists(FONT) else [])
runpy.run_path(os.path.join(HERE, "board.py"), run_name="__main__")
os.remove(os.path.join(OUT, "_hardware.glb"))

import bpy  # noqa: E402

BOARD_R = 2.26
TILE_MM = 38  # one photo tile covers this much of the board
scene = bpy.context.scene

# 2) the sisal face: a square covering the board, UVs 0..1 like the game's face canvas
bpy.ops.mesh.primitive_plane_add(size=BOARD_R * 2, location=(0, 0, 0))
face = bpy.context.active_object
face.name = "face"
for o in scene.objects:
    if o.name in ("surround",):
        o.hide_render = True  # the surround is outside the face; keep it out of the bake

mat = bpy.data.materials.new("sisal")
mat.use_nodes = True
nt = mat.node_tree
N = nt.nodes
L = nt.links
for n in list(N):
    if n.type != "OUTPUT_MATERIAL":
        N.remove(n)
out = N["Material Output"]
bsdf = N.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.9
uv = N.new("ShaderNodeTexCoord")
mapping = N.new("ShaderNodeMapping")
rep = (BOARD_R * 200) / TILE_MM
mapping.inputs["Scale"].default_value = (rep, rep, 1)
img = N.new("ShaderNodeTexImage")
img.image = bpy.data.images.load(TILE)
img.image.colorspace_settings.name = "Non-Color"
img.extension = "REPEAT"
img.interpolation = "Cubic"
bw = N.new("ShaderNodeRGBToBW")
bump = N.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.8
bump.inputs["Distance"].default_value = 0.004
emit = N.new("ShaderNodeEmission")
L.new(uv.outputs["UV"], mapping.inputs["Vector"])
L.new(mapping.outputs["Vector"], img.inputs["Vector"])
L.new(img.outputs["Color"], bw.inputs["Color"])
L.new(bw.outputs["Val"], bump.inputs["Height"])
L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
L.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
face.data.materials.append(mat)

target = N.new("ShaderNodeTexImage")
nt.nodes.active = target

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 64
scene.render.bake.margin = 4
bpy.context.view_layer.objects.active = face
for o in scene.objects:
    o.select_set(o == face)
# occlusion reaches a few millimetres: fibre gaps and the shadow under each wire
scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = 0.06


def bake(kind, name, colorspace="Non-Color", ext="png", **kw):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=False)
    im.colorspace_settings.name = colorspace
    target.image = im
    bpy.ops.object.bake(type=kind, **kw)
    path = os.path.join(OUT, f"{name}.{ext}")
    im.filepath_raw = path
    im.file_format = "JPEG" if ext == "jpg" else "PNG"
    if ext == "jpg":
        scene.render.image_settings.quality = 90
    im.save()
    print("baked", path)


bake("NORMAL", "face-normal", ext="png", normal_space="TANGENT")
bake("AO", "face-ao")
# the fibre tile itself, at true scale over the face
L.new(img.outputs["Color"], emit.inputs["Color"])
L.new(emit.outputs["Emission"], out.inputs["Surface"])
scene.cycles.samples = 4
bake("EMIT", "face-fibre")
