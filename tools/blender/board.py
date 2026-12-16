"""BULLSEYE: the dartboard hardware, modelled in Blender and exported for the game.

Run with Blender's Python module (bpy) or Blender itself:
    python board.py <out.glb> [bold-font.ttf]
    blender -b -P board.py -- <out.glb> [bold-font.ttf]

Units match the game's 3D scene: 1 unit = 100 mm, the board face is the XY plane
with +Z towards the player, and sector 20 points up (+Y). Exported Z-up as is.
Meshes (the game gives them its own materials, so the board skins still work):
  wires     the spider: round wires on every scoring ring, the 20 radial wires,
            and the number-ring wire, with rounded ends
  numbers   raised, bevelled metal numerals 1-20 around the board
  surround  the black catch-ring around the board, with rounded edges
The scoring radii are the regulation ones (the same as js/engine.js R).
"""
import math
import sys

import bpy  # noqa: I001  (bpy first: it provides bmesh)
import bmesh

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else "board.glb"
FONT = argv[1] if len(argv) > 1 else None

MM = 0.01  # units per millimetre
# the game's engine radii (it scores with these; the wires must sit on them)
R = {"bull": 9, "outerBull": 20, "trebleIn": 95, "trebleOut": 110, "doubleIn": 155, "doubleOut": 170}
SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
BOARD_R = 2.26
WIRE = 0.0062  # round wire radius (0.62 mm in the game's scale: a slightly heavy look reads well on screens)
RADIAL = 0.0052
NUM_R = 1.97  # numbers sit on this radius
NUM_RING = 2.19  # the wire ring around the numbers

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def smooth(obj, angle=40):
    for p in obj.data.polygons:
        p.use_smooth = True
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(angle))
    except AttributeError:
        pass
    return obj


def ring_curve(name, radius, thickness, z):
    """A round wire bent into a full circle."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = thickness
    cu.bevel_resolution = 1
    cu.resolution_u = 2
    sp = cu.splines.new("NURBS")
    n = max(32, int(radius * 80))
    sp.points.add(n - 1)
    for i in range(n):
        a = 2 * math.pi * i / n
        sp.points[i].co = (radius * math.cos(a), radius * math.sin(a), z, 1)
    sp.use_cyclic_u = True
    sp.order_u = 4
    return link(bpy.data.objects.new(name, cu))


def straight_wire(name, p0, p1, thickness):
    """A straight round wire with rounded ends."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = thickness
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(1)
    sp.points[0].co = (*p0, 1)
    sp.points[1].co = (*p1, 1)
    ob = link(bpy.data.objects.new(name, cu))
    # rounded ends: a small sphere on each
    caps = []
    for p in (p0, p1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=4, radius=thickness, location=p)
        caps.append(bpy.context.active_object)
    return [ob, *caps]


def to_mesh_join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    smooth(ob)
    return ob


# ── the spider ──
parts = []
for key in ["bull", "outerBull", "trebleIn", "trebleOut", "doubleIn", "doubleOut"]:
    parts.append(ring_curve(f"ring_{key}", R[key] * MM, WIRE, 0.004))
parts.append(ring_curve("ring_numbers", NUM_RING, WIRE * 1.2, 0.005))
for i in range(20):
    a = math.radians(90 - i * 18 - 9)
    r0 = R["outerBull"] * MM
    r1 = (R["doubleOut"] + 6) * MM
    parts += straight_wire(f"radial_{i}", (r0 * math.cos(a), r0 * math.sin(a), 0.004), (r1 * math.cos(a), r1 * math.sin(a), 0.004), RADIAL)
to_mesh_join(parts, "wires")

# ── staples: small U-shaped clips over the wires, holding the spider to the board ──
def staple(name, x, y, along):
    """A staple straddling a wire at (x, y); `along` is the wire's direction (radians)."""
    across = along + math.pi / 2
    half = 0.016
    ux, uy = math.cos(across) * half, math.sin(across) * half
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.0022
    cu.bevel_resolution = 1
    sp = cu.splines.new("POLY")
    pts = [(x - ux, y - uy, -0.004), (x - ux, y - uy, 0.012), (x + ux, y + uy, 0.012), (x + ux, y + uy, -0.004)]
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    return link(bpy.data.objects.new(name, cu))


staples = []
for i in range(20):
    a = math.radians(90 - i * 18 - 9)
    for r in (57, 132, 190):  # along each radial wire, between the rings
        staples.append(staple(f"s{i}_{r}", r * MM * math.cos(a), r * MM * math.sin(a), a))
    for key in ("trebleOut", "doubleOut"):  # on the ring wires, mid-segment
        b = a + math.radians(9)
        rr = R[key] * MM
        staples.append(staple(f"t{i}_{key}", rr * math.cos(b), rr * math.sin(b), b + math.pi / 2))
to_mesh_join(staples, "staples")

# ── the numbers: raised metal numerals, upright, like a real number ring ──
font = bpy.data.fonts.load(FONT) if FONT else None
nums = []
for i, v in enumerate(SECTORS):
    a = math.radians(90 - i * 18)
    cu = bpy.data.curves.new(f"n{v}", "FONT")
    cu.body = str(v)
    if font:
        cu.font = font
    cu.size = 0.31
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.012
    cu.bevel_depth = 0.006
    cu.bevel_resolution = 1
    cu.resolution_u = 4
    ob = link(bpy.data.objects.new(f"n{v}", cu))
    ob.location = (NUM_R * math.cos(a), NUM_R * math.sin(a), 0.018)
    nums.append(ob)
to_mesh_join(nums, "numbers")

# ── the surround: a black catch-ring with rounded edges ──
prof = [(BOARD_R + 0.02, -0.5), (BOARD_R + 0.02, 0.02), (BOARD_R + 0.035, 0.085), (BOARD_R + 0.08, 0.12),
        (2.95, 0.12), (3.04, 0.11), (3.1, 0.06), (3.12, 0.0), (3.12, -0.5)]
bm = bmesh.new()
verts = [bm.verts.new((r, 0, z)) for r, z in prof]
for a, b in zip(verts, verts[1:]):
    bm.edges.new((a, b))
bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], cent=(0, 0, 0), axis=(0, 0, 1), angle=math.radians(360), steps=96, use_duplicate=False)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
me = bpy.data.meshes.new("surround")
bm.to_mesh(me)
bm.free()
sur = link(bpy.data.objects.new("surround", me))
smooth(sur, 50)
bpy.context.view_layer.objects.active = sur
sur.select_set(True)
bpy.ops.object.modifier_add(type="SUBSURF")
sur.modifiers["Subdivision"].levels = 1
bpy.ops.object.modifier_apply(modifier="Subdivision")
smooth(sur, 50)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=False, export_materials="NONE", export_texcoords=False, export_apply=True, use_selection=True)
for o in scene.objects:
    print(o.name, len(o.data.polygons), "faces")
print("wrote", OUT)
