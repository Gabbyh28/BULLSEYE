"""BULLSEYE: bake the dartboard face in Blender, its sisal made procedurally (or from a tile).

Run with Blender's Python module (bpy) or Blender itself:
    python board_face.py procedural <out-dir> [size]
    python board_face.py <sisal-tile.png> <out-dir> [size]
    blender -b -P board_face.py -- procedural <out-dir> [size]

'procedural' grows the sisal in shader nodes, with no picture: each fibre end is a Voronoi
cell about 0.45 mm across, rounded and shadowed at its rim, with its own shade; the fibres
gather in bundles a few millimetres wide, and the bundles lean in slightly different ways.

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
TILE = None if argv[0] == "procedural" else os.path.abspath(argv[0])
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
bw = N.new("ShaderNodeMath")  # the fibre height, 0..1
bw.operation = "ADD"
bw.inputs[1].default_value = 0
if TILE:
    img = N.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(TILE)
    img.image.colorspace_settings.name = "Non-Color"
    img.extension = "REPEAT"
    img.interpolation = "Cubic"
    gray = N.new("ShaderNodeRGBToBW")
    L.new(uv.outputs["UV"], mapping.inputs["Vector"])
    L.new(mapping.outputs["Vector"], img.inputs["Vector"])
    L.new(img.outputs["Color"], gray.inputs["Color"])
    L.new(gray.outputs["Val"], bw.inputs[0])
else:
    def math(op, a, b=None, val=None):
        m = N.new("ShaderNodeMath")
        m.operation = op
        for k, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                m.inputs[k].default_value = x
            else:
                L.new(x, m.inputs[k])
        return m.outputs[0]
    # face square = 4.52 units across = 452 mm, so 1 mm = 0.01 units
    tc = N.new("ShaderNodeTexCoord")
    # bundles: low-frequency warp so neighbouring fibres lean together
    warp = N.new("ShaderNodeTexNoise")
    warp.inputs["Scale"].default_value = 18
    warp.inputs["Detail"].default_value = 3
    L.new(tc.outputs["Object"], warp.inputs["Vector"])
    wv = N.new("ShaderNodeVectorMath"); wv.operation = "SUBTRACT"
    wv.inputs[1].default_value = (0.5, 0.5, 0.5)
    L.new(warp.outputs["Color"], wv.inputs[0])
    ws = N.new("ShaderNodeVectorMath"); ws.operation = "SCALE"
    ws.inputs["Scale"].default_value = 0.004
    L.new(wv.outputs["Vector"], ws.inputs[0])
    pos = N.new("ShaderNodeVectorMath"); pos.operation = "ADD"
    L.new(tc.outputs["Object"], pos.inputs[0]); L.new(ws.outputs["Vector"], pos.inputs[1])
    # fibre ends: Voronoi cells ~0.45 mm, rounded tops, a dark gap at each rim
    vor = N.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 225
    vor.inputs["Randomness"].default_value = 0.9
    L.new(pos.outputs["Vector"], vor.inputs["Vector"])
    edge = N.new("ShaderNodeTexVoronoi")
    edge.feature = "DISTANCE_TO_EDGE"
    edge.inputs["Scale"].default_value = 225
    edge.inputs["Randomness"].default_value = 0.9
    L.new(pos.outputs["Vector"], edge.inputs["Vector"])
    dome = math("POWER", math("MINIMUM", math("MULTIPLY", edge.outputs["Distance"], 4.0), 1.0), 0.6)
    # each fibre its own shade
    shade = N.new("ShaderNodeSeparateColor")
    L.new(vor.outputs["Color"], shade.inputs["Color"])
    own = math("MULTIPLY_ADD", shade.outputs["Red"], 0.35, 0.65)
    # bundle-level light and dark, a few mm across
    bundle = N.new("ShaderNodeTexNoise")
    bundle.inputs["Scale"].default_value = 60
    bundle.inputs["Detail"].default_value = 2
    L.new(tc.outputs["Object"], bundle.inputs["Vector"])
    bnd = math("MULTIPLY_ADD", bundle.outputs["Fac"], 0.5, 0.75)
    h = math("MULTIPLY", math("MULTIPLY", dome, own), bnd)
    L.new(h, bw.inputs[0])
bump = N.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.8
bump.inputs["Distance"].default_value = 0.004
emit = N.new("ShaderNodeEmission")
L.new(bw.outputs[0], bump.inputs["Height"])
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
L.new(bw.outputs[0], emit.inputs["Color"])
L.new(emit.outputs["Emission"], out.inputs["Surface"])
scene.cycles.samples = 4
bake("EMIT", "face-fibre")
