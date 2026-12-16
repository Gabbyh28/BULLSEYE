"""BULLSEYE: the dart's metal parts, modelled in Blender and exported for the game.

Run with Blender's Python module (bpy) or Blender itself:
    python dart.py <out.glb>
    blender -b -P dart.py -- <out.glb>

Units match the game: the dart lies along +Y (Blender +Z, exported Y-up) with the tip
at 0; the barrel runs from 0.30 to 0.83 and the shaft screws in at 0.83.
Meshes (the game applies its own materials, so barrel finishes still work):
  point                 steel point with a fine grip and a rounded tip
  barrel_straight       straight tungsten barrel, machined ring grip
  barrel_torpedo        front-loaded torpedo barrel, ring grip
  barrel_scallop        straight barrel with scalloped grooves and a smooth front
  collar                threaded collar where the shaft goes in
UVs run around (u) and along (v) each part, for the knurl bump texture.
"""
import math
import sys

import bpy  # noqa: I001  (bpy first: it provides bmesh)
import bmesh

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else "dart.glb"
SEG = 40  # around the dart

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lathe(name, prof):
    """Spin a profile [(radius, z)] around Z, with UVs around and along."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    z0 = prof[0][1]
    z1 = prof[-1][1]
    rings = []
    for k in range(SEG + 1):
        a = 2 * math.pi * k / SEG
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
    for k in range(SEG):
        for j in range(len(prof) - 1):
            f = bm.faces.new((rings[k][j], rings[k + 1][j], rings[k + 1][j + 1], rings[k][j + 1]))
            for loop, (kk, jj) in zip(f.loops, [(k, j), (k + 1, j), (k + 1, j + 1), (k, j + 1)]):
                loop[uv].uv = (kk / SEG, (prof[jj][1] - z0) / (z1 - z0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(35))
    except AttributeError:
        pass
    return ob


def rings(z_from, z_to, r_out, r_in, pitch=0.024, land=0.013, chamfer=0.0025):
    """Machined ring grip: flat lands with chamfered grooves between them."""
    out = []
    z = z_from
    while z + pitch <= z_to + 1e-9:
        out += [(r_out - chamfer * 0.6, z), (r_out, z + chamfer), (r_out, z + land - chamfer), (r_out - chamfer * 0.6, z + land),
                (r_in, z + land + chamfer), (r_in, z + pitch - chamfer)]
        z += pitch
    return out, z


# ── point: tapered steel with a short grip and a rounded tip ──
pt = [(0.0, 0.0), (0.0016, 0.0016), (0.0034, 0.008), (0.0062, 0.04), (0.0085, 0.09)]
for i in range(6):  # fine grip grooves
    z = 0.15 + i * 0.018
    pt += [(0.0098, z), (0.0104, z + 0.004), (0.0104, z + 0.012), (0.0098, z + 0.016)]
pt += [(0.0108, 0.27), (0.0112, 0.3)]
lathe("point", pt)

# ── barrels ──
def barrel(name, body):
    prof = [(0.0112, 0.3), (0.019, 0.312), (0.026, 0.33)] + body + [(0.0145, 0.815), (0.0145, 0.83)]
    lathe(name, prof)


# straight: a short nose, then a long ring grip, then a stepped back
g, z = rings(0.36, 0.73, 0.0345, 0.0305)
barrel("barrel_straight", [(0.03, 0.345)] + g + [(0.033, z + 0.004), (0.033, 0.78), (0.024, 0.805)])

# torpedo: fat at the front, tapering to the back, rings on the fat part
tor = [(0.034, 0.35), (0.0385, 0.39)]
z = 0.41
while z < 0.66:
    t = (z - 0.41) / 0.25
    ro = 0.0395 - t * 0.008
    tor += [(ro - 0.0015, z), (ro, z + 0.0025), (ro, z + 0.011), (ro - 0.0015, z + 0.0135), (ro - 0.004, z + 0.016), (ro - 0.004, z + 0.021)]
    z += 0.024
tor += [(0.029, 0.7), (0.024, 0.76), (0.02, 0.8)]
barrel("barrel_torpedo", tor)

# scallop: smooth front half, then deep rounded scallops
sc = [(0.031, 0.345), (0.0335, 0.37), (0.0335, 0.5)]
z = 0.51
while z < 0.74:
    for k in range(7):
        a = math.pi * k / 6
        sc.append((0.0335 - 0.0045 * math.sin(a), z + 0.028 * k / 6))
    z += 0.034
sc += [(0.0335, 0.765), (0.03, 0.79), (0.022, 0.807)]
barrel("barrel_scallop", sc)

# ── collar: a short threaded ring ──
col = [(0.0118, 0.83)]
for i in range(5):
    z = 0.832 + i * 0.006
    col += [(0.0152, z), (0.0158, z + 0.003), (0.0152, z + 0.006)]
col += [(0.0118, 0.862)]
lathe("collar", col)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_materials="NONE", export_apply=True, use_selection=True)
for o in scene.objects:
    print(o.name, len(o.data.polygons), "faces")
print("wrote", OUT)
