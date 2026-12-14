"""BULLSEYE: the stage the winning dart is thrown from, modelled in Blender.

Run with Blender's Python module (bpy) or Blender itself:
    python stage.py <out.glb>
    blender -b -P stage.py -- <out.glb>

Units and axes match the game's 3D scene (1 unit = 10 cm at the thrower's scale; the board
is on the wall at the origin facing +Z, the floor is at y = -16, the thrower stands around
z = 13). Modelled Z-up in Blender with game-Y as Blender Z, exported Y-up.
Meshes (the game applies its own materials and lights):
  stage      the raised platform the player stands on, with bevelled edges
  edge       the LED strip along the stage front (emissive in the game)
  oche       the raised toe bar on the stage
  truss      a box-truss arch over the stage, with diagonal bracing
  cans       spotlight cans hanging from the truss
"""
import math
import sys

import bpy  # noqa: I001  (bpy first: it provides bmesh)
import bmesh

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else "stage.glb"
FLOOR = -16.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def g2b(x, y, z):
    """Game coordinates (Y up, Z toward the player) to Blender (Z up): export Y-up maps them back."""
    return (x, -z, y)


def box(name, x0, x1, y0, y1, z0, z1, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.name = name
    cx, cy, cz = g2b((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    ob.location = (cx, cy, cz)
    ob.scale = (x1 - x0, z1 - z0, y1 - y0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = ob.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        bpy.ops.object.modifier_apply(modifier="bevel")
    return ob


def tube(name, p0, p1, r, seg=8):
    """A round tube between two game-space points."""
    a = g2b(*p0)
    b = g2b(*p1)
    d = [b[i] - a[i] for i in range(3)]
    length = math.sqrt(sum(v * v for v in d))
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=length, location=[(a[i] + b[i]) / 2 for i in range(3)])
    ob = bpy.context.active_object
    ob.name = name
    # point the cylinder's Z along d
    z = (0, 0, 1)
    dn = [v / length for v in d]
    axis = (z[1] * dn[2] - z[2] * dn[1], z[2] * dn[0] - z[0] * dn[2], z[0] * dn[1] - z[1] * dn[0])
    s = math.sqrt(sum(v * v for v in axis))
    ang = math.acos(max(-1, min(1, dn[2])))
    if s > 1e-6:
        ob.rotation_mode = "AXIS_ANGLE"
        ob.rotation_axis_angle = (ang, axis[0] / s, axis[1] / s, axis[2] / s)
    elif dn[2] < 0:
        ob.rotation_euler = (math.pi, 0, 0)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(35))
    except AttributeError:
        pass
    return ob


# ── the stage: a raised platform, its LED front edge, and the oche ──
TOP = FLOOR + 1.2
join([box("st", -9, 9, FLOOR - 0.2, TOP, 9.4, 26, bevel=0.12)], "stage")
join([box("ed", -9, 9, TOP - 0.55, TOP - 0.3, 9.25, 9.4)], "edge")
join([box("oc", -3.05, 3.05, TOP, TOP + 0.38, 11.0, 11.5, bevel=0.06)], "oche")

# ── a box-truss arch over the stage ──
parts = []
W = 0.55  # truss cross-section
def truss_run(p0, p1, n):
    """A square truss between two points: four chords and zig-zag bracing."""
    out = []
    dx, dy, dz = (p1[i] - p0[i] for i in range(3))
    # the truss is either vertical or horizontal (along x)
    vertical = abs(dy) > abs(dx)
    offs = [(-W / 2, -W / 2), (W / 2, -W / 2), (W / 2, W / 2), (-W / 2, W / 2)]
    def at(t, o):
        x, y, z = p0[0] + dx * t, p0[1] + dy * t, p0[2] + dz * t
        return (x + o[0], y, z + o[1]) if vertical else (x, y + o[0], z + o[1])
    for o in offs:
        out.append(tube("chord", at(0, o), at(1, o), 0.05))
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        for a, b in zip(offs, offs[1:] + offs[:1]):
            out.append(tube("brace", at(t0, a), at(t1, b), 0.025, 6))
    return out


Y_TOP = 8.0
Z_T = 12.5
parts += truss_run((-8.5, FLOOR, Z_T), (-8.5, Y_TOP, Z_T), 14)
parts += truss_run((8.5, FLOOR, Z_T), (8.5, Y_TOP, Z_T), 14)
parts += truss_run((-8.5, Y_TOP, Z_T), (8.5, Y_TOP, Z_T), 22)
join(parts, "truss")

# ── spotlight cans hanging under the top truss, aimed down at the oche ──
cans = []
for x in (-6, -3, 0, 3, 6):
    top = (x, Y_TOP - 0.4, Z_T)
    tip = (x * 0.7, Y_TOP - 1.6, Z_T - 0.9)
    cans.append(tube("can", top, tip, 0.32, 16))
    cans.append(tube("yoke", (x, Y_TOP - 0.3, Z_T), (x, Y_TOP - 0.75, Z_T), 0.06))
join(cans, "cans")

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_materials="NONE", export_texcoords=False, export_apply=True, use_selection=True)
for o in scene.objects:
    print(o.name, len(o.data.polygons), "faces")
print("wrote", OUT)
