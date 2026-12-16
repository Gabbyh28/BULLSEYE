"""BULLSEYE: the three venues, modelled and rendered in Blender (Cycles).

Run with Blender's Python module (bpy) or Blender itself:
    python venues.py <arena|pub|basement> <out-dir> [quality]
    blender -b -P venues.py -- <arena|pub|basement> <out-dir> [quality]

Each venue is a real 3D room built here (no photos): walls, floor, furniture, people,
lights and materials, with a dartboard on the wall. From it the script renders:
  <venue>-pano.jpg   360-degree equirectangular panorama from the player's eyes (lights and
                     reflections in the game, the background of the cinematic)
  <venue>-wall.jpg   the wall behind the board, 4 x 4 m, straight on, lit as in the room
  <venue>-bg.jpg     the room seen from behind the oche (the page background)
  arena-crowd.jpg    the arena's stands from the stage (the side of the cinematic)

Blender axes: Z up; the board wall is the plane y = 0, the room is at y < 0, the board's
centre is 1.73 m up. The panorama faces +X at its centre so the game's equirectangular
mapping puts the board where the board is.
quality: 'draft' (fast) or 'final'.
"""
import math
import os
import random
import sys

import bpy  # noqa: I001
import bmesh  # noqa: F401

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
VENUE = argv[0] if argv else "pub"
OUT = os.path.abspath(argv[1] if len(argv) > 1 else ".")
QUALITY = argv[2] if len(argv) > 2 else "final"
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
BOARD_Z = 1.73
EYE = (0.0, -2.2, 1.62)


# ───────────────────────── helpers ─────────────────────────

def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, emit=None, strength=1.0, alpha=None, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha is not None:
        b.inputs["Alpha"].default_value = alpha
    return m


def node_mat(name, build):
    """A material from a node builder: build(nodes, links, bsdf)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    build(nt.nodes, nt.links, nt.nodes["Principled BSDF"])
    return m


def box(name, size, loc, material, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = bool(bevel)
    return o


def cyl(name, r, h, loc, material, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def sphere(name, r, loc, material, seg=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def point_light(loc, energy, color=(1, 0.85, 0.65), radius=0.08):
    li = bpy.data.lights.new("p", "POINT")
    li.energy = energy
    li.color = color
    li.shadow_soft_size = radius
    o = bpy.data.objects.new("p", li)
    o.location = loc
    scene.collection.objects.link(o)
    return o


def spot(loc, target, energy, color=(1, 1, 1), size=0.45, blend=0.4, radius=0.1):
    li = bpy.data.lights.new("s", "SPOT")
    li.energy = energy
    li.color = color
    li.spot_size = size
    li.spot_blend = blend
    li.shadow_soft_size = radius
    o = bpy.data.objects.new("s", li)
    o.location = loc
    d = [target[i] - loc[i] for i in range(3)]
    o.rotation_euler = (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0, math.atan2(d[1], d[0]) - math.pi / 2)
    scene.collection.objects.link(o)
    return o


def area(loc, rot, size, energy, color=(1, 1, 1)):
    li = bpy.data.lights.new("a", "AREA")
    li.energy = energy
    li.color = color
    li.size = size
    o = bpy.data.objects.new("a", li)
    o.location = loc
    o.rotation_euler = rot
    scene.collection.objects.link(o)
    return o


def wood_mat(name, base=(0.18, 0.08, 0.035), dark=(0.07, 0.03, 0.012), axes="wall", plank=0.16, rough=0.45):
    """Wooden planks: one random tone per plank, fine grain along it, a dark seam between.
    axes 'wall' runs the planks up a wall (any wall: the vector is x+y, z); 'floor' along y."""
    def build(N, L, b):
        tc = N.new("ShaderNodeTexCoord")
        sep = N.new("ShaderNodeSeparateXYZ")
        L.new(tc.outputs["Object"], sep.inputs["Vector"])
        comb = N.new("ShaderNodeCombineXYZ")
        if axes == "wall":
            ad = N.new("ShaderNodeMath"); ad.operation = "ADD"
            L.new(sep.outputs["X"], ad.inputs[0]); L.new(sep.outputs["Y"], ad.inputs[1])
            L.new(ad.outputs[0], comb.inputs["X"]); L.new(sep.outputs["Z"], comb.inputs["Y"])
        else:
            L.new(sep.outputs["X"], comb.inputs["X"]); L.new(sep.outputs["Y"], comb.inputs["Y"])
        L.new(sep.outputs["Z"], comb.inputs["Z"])
        br = N.new("ShaderNodeTexBrick")
        br.inputs["Scale"].default_value = 1
        br.inputs["Brick Width"].default_value = plank
        br.inputs["Row Height"].default_value = 8
        br.inputs["Mortar Size"].default_value = 0.003
        br.inputs["Mortar Smooth"].default_value = 0.4
        br.offset = 0.5
        br.inputs["Color1"].default_value = (1, 1, 1, 1)
        br.inputs["Color2"].default_value = (0.72, 0.72, 0.72, 1)
        br.inputs["Mortar"].default_value = (0.3, 0.3, 0.3, 1)
        L.new(comb.outputs["Vector"], br.inputs["Vector"])
        # grain: thin bands across the plank width, stretched along it
        mp = N.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1, 0.04, 1)
        L.new(comb.outputs["Vector"], mp.inputs["Vector"])
        wave = N.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"; wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = 28
        wave.inputs["Distortion"].default_value = 2.5
        wave.inputs["Detail"].default_value = 3
        wave.inputs["Detail Scale"].default_value = 2
        L.new(mp.outputs["Vector"], wave.inputs["Vector"])
        ramp = N.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (*dark, 1)
        ramp.color_ramp.elements[1].color = (*base, 1)
        L.new(wave.outputs["Fac"], ramp.inputs["Fac"])
        grain = N.new("ShaderNodeMix"); grain.data_type = "RGBA"; grain.inputs["Factor"].default_value = 0.55
        grain.inputs["A"].default_value = (*base, 1)
        L.new(ramp.outputs["Color"], grain.inputs["B"])
        tone = N.new("ShaderNodeMix"); tone.data_type = "RGBA"; tone.blend_type = "MULTIPLY"; tone.inputs["Factor"].default_value = 1
        L.new(grain.outputs["Result"], tone.inputs["A"]); L.new(br.outputs["Color"], tone.inputs["B"])
        L.new(tone.outputs["Result"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        bump = N.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.25
        bump.inputs["Distance"].default_value = 0.002
        L.new(br.outputs["Fac"], bump.inputs["Height"])
        L.new(bump.outputs["Normal"], b.inputs["Normal"])
    return node_mat(name, build)


def noise_mat(name, c0, c1, scale=6, rough=0.85, bump=0.2):
    def build(N, L, b):
        tc = N.new("ShaderNodeTexCoord")
        no = N.new("ShaderNodeTexNoise")
        no.inputs["Scale"].default_value = scale
        no.inputs["Detail"].default_value = 8
        no.inputs["Roughness"].default_value = 0.6
        ramp = N.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (*c0, 1)
        ramp.color_ramp.elements[1].color = (*c1, 1)
        L.new(tc.outputs["Object"], no.inputs["Vector"])
        L.new(no.outputs["Fac"], ramp.inputs["Fac"])
        L.new(ramp.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        bp = N.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump
        L.new(no.outputs["Fac"], bp.inputs["Height"])
        L.new(bp.outputs["Normal"], b.inputs["Normal"])
    return node_mat(name, build)


def random_color_mat(name, palette, rough=0.8):
    """Each object picks a colour from the palette (Object Info random)."""
    def build(N, L, b):
        oi = N.new("ShaderNodeObjectInfo")
        ramp = N.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        els = ramp.color_ramp.elements
        for i, c in enumerate(palette):
            e = els[i] if i < 2 else els.new(i / len(palette))
            e.position = i / len(palette)
            e.color = (*c, 1)
        L.new(oi.outputs["Random"], ramp.inputs["Fac"])
        L.new(ramp.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
    return node_mat(name, build)


# ───────────────────────── the dartboard on the wall ─────────────────────────

SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]


def dartboard(center_y=-0.04):
    """A regulation board: sisal face with painted beds (shader maths), wires and numbers."""
    def build(N, L, b):
        tc = N.new("ShaderNodeTexCoord")
        sep = N.new("ShaderNodeSeparateXYZ")
        L.new(tc.outputs["Object"], sep.inputs["Vector"])
        # radius (mm) and angle of each point
        x2 = N.new("ShaderNodeMath"); x2.operation = "MULTIPLY"
        y2 = N.new("ShaderNodeMath"); y2.operation = "MULTIPLY"
        L.new(sep.outputs["X"], x2.inputs[0]); L.new(sep.outputs["X"], x2.inputs[1])
        L.new(sep.outputs["Y"], y2.inputs[0]); L.new(sep.outputs["Y"], y2.inputs[1])
        add = N.new("ShaderNodeMath"); add.operation = "ADD"
        L.new(x2.outputs[0], add.inputs[0]); L.new(y2.outputs[0], add.inputs[1])
        rr = N.new("ShaderNodeMath"); rr.operation = "SQRT"
        L.new(add.outputs[0], rr.inputs[0])
        rmm = N.new("ShaderNodeMath"); rmm.operation = "MULTIPLY"; rmm.inputs[1].default_value = 1000
        L.new(rr.outputs[0], rmm.inputs[0])
        at = N.new("ShaderNodeMath"); at.operation = "ARCTAN2"
        L.new(sep.outputs["X"], at.inputs[0]); L.new(sep.outputs["Y"], at.inputs[1])
        # sector parity: floor((angle_deg + 9) / 18) mod 2
        deg = N.new("ShaderNodeMath"); deg.operation = "MULTIPLY"; deg.inputs[1].default_value = 180 / math.pi
        L.new(at.outputs[0], deg.inputs[0])
        sh = N.new("ShaderNodeMath"); sh.operation = "ADD"; sh.inputs[1].default_value = 369
        L.new(deg.outputs[0], sh.inputs[0])
        dv = N.new("ShaderNodeMath"); dv.operation = "DIVIDE"; dv.inputs[1].default_value = 18
        L.new(sh.outputs[0], dv.inputs[0])
        fl = N.new("ShaderNodeMath"); fl.operation = "FLOOR"
        L.new(dv.outputs[0], fl.inputs[0])
        md = N.new("ShaderNodeMath"); md.operation = "MODULO"; md.inputs[1].default_value = 2
        L.new(fl.outputs[0], md.inputs[0])
        # beds by radius: single (dark/light), ring (red/green)
        dark, light, red, green = (0.012, 0.012, 0.012), (0.75, 0.66, 0.5), (0.55, 0.03, 0.04), (0.02, 0.3, 0.1)
        def mixcol(fac_out, a, b_):
            m = N.new("ShaderNodeMix"); m.data_type = "RGBA"
            m.inputs["A"].default_value = (*a, 1); m.inputs["B"].default_value = (*b_, 1)
            L.new(fac_out, m.inputs["Factor"])
            return m.outputs["Result"]
        single = mixcol(md.outputs[0], dark, light)
        ring = mixcol(md.outputs[0], red, green)
        def band(lo, hi):
            g1 = N.new("ShaderNodeMath"); g1.operation = "GREATER_THAN"; g1.inputs[1].default_value = lo
            l1 = N.new("ShaderNodeMath"); l1.operation = "LESS_THAN"; l1.inputs[1].default_value = hi
            L.new(rmm.outputs[0], g1.inputs[0]); L.new(rmm.outputs[0], l1.inputs[0])
            mu = N.new("ShaderNodeMath"); mu.operation = "MULTIPLY"
            L.new(g1.outputs[0], mu.inputs[0]); L.new(l1.outputs[0], mu.inputs[1])
            return mu.outputs[0]
        col = single
        for lo, hi, c in [(95, 110, ring), (155, 170, ring)]:
            m = N.new("ShaderNodeMix"); m.data_type = "RGBA"
            L.new(band(lo, hi), m.inputs["Factor"]); L.new(col, m.inputs["A"]); L.new(c, m.inputs["B"])
            col = m.outputs["Result"]
        for lo, hi, c in [(9, 20, green), (-1, 9, red), (170, 400, dark)]:
            m = N.new("ShaderNodeMix"); m.data_type = "RGBA"
            m.inputs["B"].default_value = (*c, 1)
            L.new(band(lo, hi), m.inputs["Factor"]); L.new(col, m.inputs["A"])
            col = m.outputs["Result"]
        # sisal fibres
        vo = N.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 420
        no = N.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 900; no.inputs["Detail"].default_value = 6
        L.new(tc.outputs["Object"], vo.inputs["Vector"]); L.new(tc.outputs["Object"], no.inputs["Vector"])
        fib = N.new("ShaderNodeMix"); fib.data_type = "FLOAT"; fib.inputs["Factor"].default_value = 0.5
        L.new(vo.outputs["Distance"], fib.inputs["A"]); L.new(no.outputs["Fac"], fib.inputs["B"])
        shade = N.new("ShaderNodeMapRange"); shade.inputs["To Min"].default_value = 0.72; shade.inputs["To Max"].default_value = 1.0
        L.new(fib.outputs["Result"], shade.inputs["Value"])
        tint = N.new("ShaderNodeMix"); tint.data_type = "RGBA"; tint.blend_type = "MULTIPLY"; tint.inputs["Factor"].default_value = 1
        L.new(col, tint.inputs["A"])
        L.new(shade.outputs["Result"], tint.inputs["B"])
        L.new(tint.outputs["Result"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.92
        bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.6; bp.inputs["Distance"].default_value = 0.0006
        L.new(fib.outputs["Result"], bp.inputs["Height"]); L.new(bp.outputs["Normal"], b.inputs["Normal"])
    face_m = node_mat("board-face", build)
    # face: a disc facing -Y (towards the room), its object space in metres with +Y up the board
    bpy.ops.mesh.primitive_circle_add(vertices=128, radius=0.226, fill_type="NGON", location=(0, center_y, BOARD_Z), rotation=(math.pi / 2, 0, 0))
    face = bpy.context.active_object
    face.name = "board-face"
    face.data.materials.append(face_m)
    # body and catch-ring
    body = cyl("board-body", 0.228, 0.04, (0, center_y + 0.021, BOARD_Z), mat("body", (0.02, 0.02, 0.022), 0.5), 96, (math.pi / 2, 0, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.045, location=(0, center_y + 0.01, BOARD_Z), rotation=(math.pi / 2, 0, 0), major_segments=96, minor_segments=16)
    ring = bpy.context.active_object
    ring.scale = (1, 1, 0.5)
    ring.data.materials.append(mat("surround", (0.015, 0.015, 0.017), 0.55))
    for p in ring.data.polygons:
        p.use_smooth = True
    wire = mat("wire", (0.85, 0.86, 0.88), 0.28, 1)
    for r in (0.009, 0.02, 0.095, 0.11, 0.155, 0.17):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.0008, location=(0, center_y - 0.001, BOARD_Z), rotation=(math.pi / 2, 0, 0), major_segments=96, minor_segments=6)
        bpy.context.active_object.data.materials.append(wire)
    for i in range(20):
        a = math.radians(90 - i * 18 - 9)
        r0, r1 = 0.02, 0.176
        mid = (r0 + r1) / 2
        cyl("radial", 0.0007, r1 - r0, (math.cos(a) * mid, center_y - 0.001, BOARD_Z + math.sin(a) * mid), wire, 6, (0, -(a - math.pi / 2), 0))
    font = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    fnt = bpy.data.fonts.load(font) if os.path.exists(font) else None
    num_m = mat("numbers", (0.92, 0.92, 0.93), 0.25, 1)
    for i, v in enumerate(SECTORS):
        a = math.radians(90 - i * 18)
        cu = bpy.data.curves.new("n", "FONT")
        cu.body = str(v)
        if fnt:
            cu.font = fnt
        cu.size = 0.031
        cu.align_x = "CENTER"
        cu.align_y = "CENTER"
        cu.extrude = 0.0015
        o = bpy.data.objects.new("n", cu)
        o.location = (math.cos(a) * 0.197, center_y - 0.003, BOARD_Z + math.sin(a) * 0.197)
        o.rotation_euler = (math.pi / 2, 0, 0)
        o.data.materials.append(num_m)
        scene.collection.objects.link(o)
    return [face, body, ring]


# ───────────────────────── the venues ─────────────────────────

def person(loc, body_m, skin_m, seated=True, scale=1.0):
    """A simple spectator: torso, head, arms; enough at stadium distance."""
    x, y, z = loc
    parts = [
        cyl("torso", 0.2 * scale, 0.55 * scale, (x, y, z + 0.3 * scale), body_m, 12),
        sphere("head", 0.11 * scale, (x, y, z + 0.7 * scale), skin_m, 12),
    ]
    if random.random() < 0.35:  # some on their feet, arms up
        for s in (-1, 1):
            parts.append(cyl("arm", 0.045 * scale, 0.45 * scale, (x + s * 0.22 * scale, y, z + 0.78 * scale), body_m, 8, (0, s * 0.35, 0)))
    return parts


def build_arena():
    floor = box("floor", (40, 40, 0.1), (0, -10, -0.05), mat("arena-floor", (0.02, 0.02, 0.03), 0.18, 0.3, coat=1))
    box("back", (40, 0.2, 20), (0, 0.15, 10), noise_mat("arena-wall", (0.012, 0.012, 0.02), (0.035, 0.03, 0.06), 3, 0.6, 0.05))
    # a backdrop panel behind the board with an LED arch
    box("panel", (3.2, 0.06, 3.0), (0, 0.04, 1.75), mat("panel", (0.03, 0.025, 0.05), 0.4, 0.2))
    bpy.ops.mesh.primitive_torus_add(major_radius=1.35, minor_radius=0.012, location=(0, 0.0, 1.73), rotation=(math.pi / 2, 0, 0), major_segments=128, minor_segments=8)
    bpy.context.active_object.data.materials.append(mat("led-ring", (0, 0, 0), emit=(0.55, 0.3, 1.0), strength=6))
    # stage platform and oche
    box("stage", (8, 6, 0.04), (0, -2.6, 0.02), mat("stage", (0.03, 0.03, 0.035), 0.25, 0.3, coat=0.8), bevel=0.01)
    box("stage-led", (8, 0.04, 0.03), (0, -5.62, 0.03), mat("stage-led", (0, 0, 0), emit=(0.3, 0.55, 1.0), strength=25))
    box("oche", (0.61, 0.05, 0.02), (0, -2.37, 0.05), mat("oche", (0.8, 0.8, 0.82), 0.3, 1))
    # tiered stands on both sides and at the back, full of people
    shirts = [(0.12, 0.03, 0.03), (0.03, 0.04, 0.1), (0.3, 0.3, 0.31), (0.025, 0.025, 0.03), (0.04, 0.04, 0.05), (0.18, 0.14, 0.04), (0.05, 0.1, 0.05), (0.15, 0.15, 0.16)]
    body_m = random_color_mat("shirts", shirts, 0.9)
    skin_m = random_color_mat("skin", [(0.55, 0.36, 0.26), (0.35, 0.2, 0.13), (0.7, 0.5, 0.4), (0.25, 0.14, 0.09)], 0.6)
    step_m = mat("steps", (0.025, 0.025, 0.03), 0.7)
    for side in (-1, 1):
        for row in range(9):
            x = side * (6 + row * 0.9)
            zb = 0.4 + row * 0.55
            box("step", (0.9, 22, 0.55), (x, -9, zb - 0.27), step_m)
            for k in range(26):
                if random.random() < 0.12:
                    continue
                person((x + random.uniform(-0.1, 0.1), -19 + k * 0.8 + random.uniform(-0.1, 0.1), zb), body_m, skin_m)
    for row in range(8):
        y = -12 - row * 0.9
        zb = 0.4 + row * 0.55
        box("step", (11, 0.9, 0.55), (0, y, zb - 0.27), step_m)
        for k in range(14):
            if random.random() < 0.12:
                continue
            person((-5.2 + k * 0.8 + random.uniform(-0.1, 0.1), y, zb), body_m, skin_m)
    # truss arch with lamps, and big screens
    truss_m = mat("truss", (0.7, 0.7, 0.72), 0.35, 1)
    for x in (-4, 4):
        box("truss-leg", (0.3, 0.3, 7), (x, -5.8, 3.5), truss_m)
    box("truss-top", (8.3, 0.3, 0.3), (0, -5.8, 7), truss_m)
    can_m = mat("can", (0.02, 0.02, 0.02), 0.4, 0.6)
    for i, x in enumerate((-3, -1.5, 0, 1.5, 3)):
        cyl("can", 0.14, 0.35, (x, -5.8, 6.7), can_m, 16)
        col = [(1, 0.85, 0.7), (0.55, 0.35, 1), (0.3, 0.6, 1)][i % 3]
        spot((x, -5.8, 6.5), (x * 0.3, -1.5 if i % 2 else 0.2, 1.2), 2600, col, 0.5, 0.5)
    for x in (-7, 7):
        box("screen", (3.6, 0.1, 2.1), (x, -0.4, 5.5), mat("screen", (0, 0, 0), emit=(0.35, 0.22, 0.75), strength=4))
    # roof rig lights and a soft fill
    for x in (-12, -6, 0, 6, 12):
        for y in (-6, -14):
            spot((x, y, 14), (x * 0.6, y, 0), 3000, (0.55, 0.4, 1.0) if (x + y) % 4 else (0.35, 0.6, 1.0), 0.6, 0.6)
    spot((0, -4.5, 6.5), (0, 0, BOARD_Z), 900, (1, 0.97, 0.92), 0.35, 0.2)  # the board's own spotlight
    area((0, -10, 12), (0, 0, 0), 20, 900, (0.4, 0.45, 0.8))
    for side in (-1, 1):  # the stands lit from the roof
        area((side * 9, -9, 9), (0, side * 0.9, 0), 8, 1500, (0.7, 0.6, 1.0))


def build_pub():
    W, D, H = 9.0, 8.0, 3.0
    wood = wood_mat("panelling", (0.2, 0.085, 0.035), (0.09, 0.035, 0.014))
    floor_m = wood_mat("floorboards", (0.13, 0.065, 0.03), (0.06, 0.028, 0.012), "floor", 0.14, 0.35)
    box("floor", (W, D, 0.05), (0, -D / 2, -0.025), floor_m)
    box("ceiling", (W, D, 0.05), (0, -D / 2, H + 0.025), mat("plaster", (0.55, 0.45, 0.34), 0.9))
    for x in (-W / 2, W / 2):
        box("wall", (0.1, D, H), (x, -D / 2, H / 2), wood)
    box("wall-back", (W, 0.1, H), (0, -D, H / 2), wood)
    box("wall-board", (W, 0.1, 5), (0, 0.05, 1.5), wood)
    beam_m = wood_mat("beam", (0.09, 0.045, 0.02), (0.04, 0.02, 0.01), "floor", 0.25, 0.55)
    for y in (-1.5, -3.5, -5.5, -7.2):
        box("beam", (W, 0.25, 0.25), (0, y, H - 0.12), beam_m)
    # dado rail and a deep red upper wall on the board wall
    box("dado", (W, 0.05, 0.06), (0, -0.02, 1.0), beam_m)
    # the bar along the right wall with shelves and bottles
    bar_m = wood_mat("bar", (0.2, 0.09, 0.04), (0.08, 0.035, 0.015), "wall", 0.12, 0.3)
    box("bar", (0.7, 4.5, 1.1), (W / 2 - 1.3, -4.2, 0.55), bar_m, bevel=0.02)
    box("bar-top", (0.85, 4.7, 0.06), (W / 2 - 1.3, -4.2, 1.13), mat("bar-top", (0.12, 0.05, 0.02), 0.15, 0, coat=1), bevel=0.01)
    brass = mat("brass", (0.8, 0.6, 0.25), 0.25, 1)
    cyl("rail", 0.025, 4.5, (W / 2 - 1.72, -4.2, 0.18), brass, 12, (math.pi / 2, 0, 0))
    for i in range(4):
        cyl("tap", 0.03, 0.4, (W / 2 - 1.3, -3.0 - i * 0.6, 1.35), brass, 12)
    shelf_m = beam_m
    glass_cols = [(0.1, 0.4, 0.1), (0.5, 0.25, 0.05), (0.6, 0.55, 0.4), (0.05, 0.15, 0.35), (0.45, 0.05, 0.05)]
    for s in range(3):
        z = 1.3 + s * 0.42
        box("shelf", (0.3, 4.5, 0.03), (W / 2 - 0.2, -4.2, z), shelf_m)
        for k in range(16):
            c = random.choice(glass_cols)
            gm = mat(f"bottle{s}{k}", c, 0.05, 0, alpha=None)
            gm.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 0.85
            h = random.uniform(0.24, 0.34)
            cyl("bottle", 0.035, h, (W / 2 - 0.2, -2.2 - k * 0.27, z + h / 2 + 0.015), gm, 12)
    # stools at the bar, tables and chairs
    for i in range(4):
        y = -2.8 - i * 0.9
        cyl("stool", 0.18, 0.05, (W / 2 - 2.0, y, 0.75), mat("leather", (0.25, 0.04, 0.03), 0.45), 20)
        cyl("stool-leg", 0.025, 0.75, (W / 2 - 2.0, y, 0.37), brass, 8)
    table_m = bar_m
    for x, y in [(-2.8, -3.0), (-2.6, -5.6), (0.6, -6.4)]:
        cyl("table", 0.42, 0.04, (x, y, 0.74), table_m, 32)
        cyl("table-leg", 0.05, 0.72, (x, y, 0.37), beam_m, 12)
        for a in range(3):
            t = a * 2.1
            box("chair", (0.4, 0.4, 0.45), (x + math.cos(t) * 0.7, y + math.sin(t) * 0.7, 0.22), mat("chair", (0.08, 0.035, 0.02), 0.5), bevel=0.02)
    # framed pictures and a window with the evening outside
    for x, z in [(-2.6, 1.9), (2.6, 1.9), (-3.6, 1.8)]:
        box("frame", (0.7, 0.04, 0.5), (x, -0.02, z), mat("frame", (0.3, 0.22, 0.08), 0.4, 0.6))
        box("pic", (0.6, 0.01, 0.4), (x, -0.045, z), noise_mat("paint", (0.05, 0.12, 0.08), (0.75, 0.5, 0.18), 3, 0.5, 0.0))
    box("window", (1.6, 0.05, 1.2), (-1.5, -D + 0.06, 1.7), mat("window", (0, 0, 0), emit=(0.25, 0.32, 0.6), strength=3))
    box("fire", (1.0, 0.3, 0.5), (-W / 2 + 0.25, -6.5, 0.4), mat("fire", (0, 0, 0), emit=(1.0, 0.35, 0.08), strength=10))
    # warm lamps
    shade_m = mat("lampshade", (0.9, 0.7, 0.4), 0.6, emit=(1, 0.75, 0.45), strength=6)
    for x, y in [(-2.8, -3.0), (-2.6, -5.6), (0.6, -6.4), (W / 2 - 1.3, -3.0), (W / 2 - 1.3, -5.0)]:
        sphere("lamp", 0.13, (x, y, H - 0.6), shade_m)
        cyl("flex", 0.006, 0.45, (x, y, H - 0.3), mat("cord", (0.02, 0.02, 0.02)), 6)
        point_light((x, y, H - 0.75), 70, (1, 0.72, 0.42), 0.12)
    for x in (-3.5, 3.5):
        box("sconce", (0.12, 0.08, 0.18), (x, -0.08, 2.2), shade_m)
        point_light((x, -0.25, 2.2), 40, (1, 0.7, 0.4), 0.05)
    spot((0, -1.4, 2.8), (0, 0, BOARD_Z), 160, (1, 0.9, 0.75), 0.55, 0.4)  # the lamp over the board
    rug = noise_mat("rug", (0.16, 0.035, 0.03), (0.05, 0.04, 0.06), 18, 0.95, 0.05)
    box("rug", (1.5, 2.6, 0.01), (0, -1.6, 0.005), rug)


def build_basement():
    W, D, H = 8.0, 7.0, 2.6
    conc = noise_mat("concrete", (0.32, 0.31, 0.3), (0.5, 0.49, 0.47), 2.5, 0.85, 0.08)
    box("floor", (W, D, 0.05), (0, -D / 2, -0.025), mat("floor", (0.12, 0.11, 0.1), 0.2, 0, coat=0.6))
    box("ceiling", (W, D, 0.05), (0, -D / 2, H + 0.025), mat("ceiling", (0.2, 0.2, 0.2), 0.9))
    for x in (-W / 2, W / 2):
        box("wall", (0.1, D, H), (x, -D / 2, H / 2), conc)
    box("wall-back", (W, 0.1, H), (0, -D, H / 2), conc)
    box("wall-board", (W, 0.1, 5), (0, 0.05, 1.5), conc)
    # LED strips along the ceiling edge: teal on the sides, warm orange at the back
    teal = mat("led-teal", (0, 0, 0), emit=(0.1, 0.85, 0.8), strength=40)
    orange = mat("led-orange", (0, 0, 0), emit=(1.0, 0.45, 0.1), strength=40)
    for x in (-W / 2 + 0.06, W / 2 - 0.06):
        box("led", (0.02, D, 0.02), (x, -D / 2, H - 0.06), teal)
    box("led", (W, 0.02, 0.02), (0, -D + 0.06, H - 0.06), orange)
    box("led", (W, 0.02, 0.02), (0, -0.06, H - 0.06), teal)
    # sofa, coffee table, pool table, bar fridge, shelves
    fabric = mat("sofa", (0.12, 0.13, 0.15), 0.9)
    box("sofa-base", (2.4, 0.9, 0.42), (-2.6, -4.8, 0.21), fabric, bevel=0.06)
    box("sofa-back", (2.4, 0.25, 0.5), (-2.6, -5.2, 0.62), fabric, bevel=0.08)
    for x in (-3.7, -1.5):
        box("sofa-arm", (0.25, 0.9, 0.3), (x, -4.8, 0.57), fabric, bevel=0.08)
    for k, c in enumerate([(0.7, 0.3, 0.1), (0.1, 0.45, 0.45)]):
        box("cushion", (0.45, 0.15, 0.4), (-3.1 + k * 1.0, -5.05, 0.65), mat(f"cushion{k}", c, 0.9), bevel=0.06)
    wood = wood_mat("wood", (0.25, 0.14, 0.07), (0.1, 0.05, 0.02), "floor", 0.2, 0.4)
    box("coffee-table", (1.0, 0.6, 0.06), (-2.6, -3.8, 0.42), wood, bevel=0.01)
    box("pool-frame", (2.6, 1.45, 0.18), (1.7, -4.2, 0.8), wood, bevel=0.03)
    box("pool-felt", (2.36, 1.21, 0.02), (1.7, -4.2, 0.9), mat("felt", (0.02, 0.25, 0.12), 0.95))
    for dx in (-1.15, 1.15):
        for dy in (-0.6, 0.6):
            box("pool-leg", (0.14, 0.14, 0.72), (1.7 + dx, -4.2 + dy, 0.36), wood)
    for k in range(9):
        sphere("ball", 0.028, (1.3 + (k % 3) * 0.06, -4.2 + (k // 3) * 0.06 - 0.06, 0.94), mat(f"ball{k}", (random.random(), random.random() * 0.6, random.random() * 0.4), 0.1))
    box("fridge", (0.55, 0.55, 0.85), (W / 2 - 0.5, -2.2, 0.42), mat("fridge", (0.05, 0.05, 0.06), 0.3, 0.5), bevel=0.02)
    box("fridge-glass", (0.45, 0.01, 0.7), (W / 2 - 0.5, -2.48, 0.45), mat("fridge-glow", (0, 0, 0), emit=(0.3, 0.9, 1.0), strength=6))
    for z in (1.3, 1.75):
        box("shelf", (0.3, 1.6, 0.03), (W / 2 - 0.2, -3.6, z), wood)
    # posters
    for x, c0, c1 in [(-2.4, (0.05, 0.1, 0.3), (0.9, 0.4, 0.1)), (2.4, (0.3, 0.05, 0.2), (0.1, 0.7, 0.6))]:
        box("poster", (0.6, 0.02, 0.85), (x, -0.02, 1.6), noise_mat("poster", c0, c1, 2, 0.5, 0.0))
    # warm bulbs
    for x, y in [(-2.6, -4.2), (1.7, -4.2), (0, -1.5)]:
        sphere("bulb", 0.05, (x, y, H - 0.35), mat("bulb", (1, 0.9, 0.7), emit=(1, 0.7, 0.4), strength=30))
        cyl("cord", 0.004, 0.3, (x, y, H - 0.17), mat("cord2", (0.02, 0.02, 0.02)), 6)
        point_light((x, y, H - 0.42), 55, (1, 0.72, 0.42), 0.05)
    box("rug", (2.6, 2.0, 0.01), (-2.6, -4.0, 0.005), noise_mat("rug2", (0.3, 0.27, 0.22), (0.15, 0.13, 0.1), 30, 0.95, 0.05))
    spot((0, -1.4, 2.5), (0, 0, BOARD_Z), 120, (1, 0.95, 0.85), 0.55, 0.4)


# ───────────────────────── build, then render ─────────────────────────

{"arena": build_arena, "pub": build_pub, "basement": build_basement}[VENUE]()
_before = set(scene.objects)
dartboard()
board_parts = [o for o in scene.objects if o not in _before]

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
draft = QUALITY == "draft"
scene.cycles.samples = 24 if draft else 96
scene.cycles.max_bounces = 6
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.004, 0.006, 1)
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 85


def camera(name, loc, rot, kind="PERSP", lens=35, ortho=4.0):
    cam = bpy.data.cameras.new(name)
    cam.type = kind
    cam.lens = lens
    cam.ortho_scale = ortho
    cam.clip_end = 200
    if kind == "PANO":
        cam.panorama_type = "EQUIRECTANGULAR"
    o = bpy.data.objects.new(name, cam)
    o.location = loc
    o.rotation_euler = rot
    scene.collection.objects.link(o)
    return o


def render(cam, w, h, name):
    scene.camera = cam
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 50 if draft else 100
    scene.render.filepath = os.path.join(OUT, f"{VENUE}-{name}.jpg")
    bpy.ops.render.render(write_still=True)
    print("rendered", scene.render.filepath)


def look(src, dst):
    d = [dst[i] - src[i] for i in range(3)]
    return (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0, math.atan2(d[1], d[0]) - math.pi / 2)


# 1) the room from behind the oche: the page background (the arena from further back, crowd in view)
if VENUE == "arena":
    render(camera("bg", (3.2, -11, 3.2), look((3.2, -11, 3.2), (0, 0, 1.9)), lens=22), 1600, 900, "bg")
else:
    render(camera("bg", (0.9, -4.6, 1.75), (math.radians(88), 0, math.radians(8)), lens=24), 1600, 900, "bg")
# 2) the panorama from the player's eyes, facing +X at the centre
render(camera("pano", EYE, (math.radians(90), 0, math.radians(-90)), "PANO"), 2048, 1024, "pano")
# 3) the wall behind the board, 4 x 4 m around the board's centre as the game's wall plane is,
#    straight on and lit as in the room; the board, floor and ceiling are hidden from the camera
#    (the board's shadow and the room's light stay). The arena's wall comes from its theme.
if VENUE != "arena":
    for o in board_parts:
        o.hide_render = True  # the game draws the board and its shadow itself
    for o in scene.objects:
        if o.name.split(".")[0] in ("floor", "ceiling", "beam", "rug", "wall"):
            o.visible_camera = False
            o.visible_shadow = False
    render(camera("wall", (0, -1.5, BOARD_Z), (math.radians(90), 0, 0), "ORTHO", ortho=4.0), 1024, 1024, "wall")

# 4) the arena's stands seen from the stage, for the side of the cinematic
if VENUE == "arena":
    for o in board_parts:
        o.hide_render = False
    src = (-1.0, -9.0, 1.8)
    render(camera("crowd", src, look(src, (9.0, -9.0, 3.2)), lens=20), 1472, 800, "crowd")
