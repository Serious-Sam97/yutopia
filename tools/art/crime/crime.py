# Plan 170, phase 16 — the criminal's things in the life look, written as one .glb
# (apps/client/public/life/crime.glb), a root node each, that tp/crime-props.ts clones (its own small shapes stay the
# fallback, drawn till this loads):
#   in a hand — `sack` (the loot sack: burlap, creased, its neck cinched with a cord and a knot, a patch sewn on; its
#   neck at the origin, hanging down), `wad` (notes in a paper band, long along the front), `picks` (the hook pick out
#   of the fist and the L tension key under it), `slimjim` (a spring-steel strip up from the fist, its notch at the
#   end), `snips` (side cutters, the jaws to the front), `drill` (a corded drill by its pistol grip, the bit to the
#   front), `plates` (a pair of number plates, held flat to the front), `burner` (a black candybar, its face to the
#   front);
#   Dino's wares — `watch`, `phone`, `jewellery` (a ring box open, a chain by it);
#   the shed — `lift` (a two-post car lift, its arms out), `shelf` (steel shelving: wheels, a door skin, boxes of
#   parts), `drawer` (a till's drawer out: notes in their trays, coins).
# Blender's +z is up and −y the front: glTF's y-up export makes that three's +y up and +z the front.
#
#   blender -b --factory-startup -P tools/art/crime/crime.py -- [--out DIR] [--stills DIR]
import math
import os
import sys

import bmesh
import bpy

ROOT = os.path.join(os.path.dirname(__file__), "../../..")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(ROOT, "apps/client/public/life")
STILLS = argv[argv.index("--stills") + 1] if "--stills" in argv else None
os.makedirs(OUT, exist_ok=True)

# base colour (linear), metal, roughness
FLAT = {
    "burlap": ((0.25, 0.17, 0.08), 0.0, 0.95),
    "burlapDark": ((0.12, 0.08, 0.035), 0.0, 0.95),
    "cord": ((0.42, 0.33, 0.2), 0.0, 0.9),
    "note": ((0.12, 0.21, 0.09), 0.0, 0.8),
    "noteLight": ((0.2, 0.32, 0.15), 0.0, 0.8),
    "paper": ((0.8, 0.74, 0.56), 0.0, 0.85),
    "steel": ((0.55, 0.57, 0.6), 1.0, 0.3),
    "steelDark": ((0.1, 0.105, 0.11), 0.9, 0.45),
    "black": ((0.012, 0.012, 0.014), 0.0, 0.55),
    "rubber": ((0.02, 0.02, 0.022), 0.0, 0.9),
    "red": ((0.42, 0.03, 0.02), 0.0, 0.5),
    "yellow": ((0.65, 0.4, 0.02), 0.0, 0.5),
    "blue": ((0.03, 0.09, 0.3), 0.0, 0.45),
    "green": ((0.05, 0.3, 0.1), 0.0, 0.5),
    "screen": ((0.2, 0.33, 0.1), 0.0, 0.25),
    "key": ((0.045, 0.05, 0.055), 0.0, 0.6),
    "plate": ((0.82, 0.82, 0.78), 0.0, 0.45),
    "plateInk": ((0.02, 0.02, 0.03), 0.0, 0.5),
    "gold": ((0.83, 0.6, 0.18), 1.0, 0.25),
    "glass": ((0.03, 0.04, 0.06), 0.2, 0.08),
    "leather": ((0.09, 0.045, 0.02), 0.0, 0.6),
    "velvet": ((0.15, 0.01, 0.03), 0.0, 0.95),
    "white": ((0.75, 0.75, 0.72), 0.0, 0.5),
    "liftBlue": ((0.02, 0.12, 0.32), 0.3, 0.5),
    "tyre": ((0.012, 0.012, 0.013), 0.0, 0.92),
    "card": ((0.38, 0.27, 0.15), 0.0, 0.9),
    "paintCar": ((0.3, 0.05, 0.04), 0.5, 0.35),
    "coin": ((0.7, 0.62, 0.4), 1.0, 0.35),
    "tray": ((0.03, 0.03, 0.033), 0.2, 0.6),
}
MATS = {}


def mat(kind):
    m = MATS.get(kind)
    if m:
        return m
    m = bpy.data.materials.new(kind)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    c, metal, rough = FLAT[kind]
    bsdf.inputs["Base Color"].default_value = (*c, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    MATS[kind] = m
    return m


def obj_from(bm, name, kind, bevel=0.0, segs=2, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat(kind))
    for p in me.polygons:
        p.use_smooth = smooth
    if bevel > 0:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = segs
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(40)
    return ob


def block(kind, c, size, bevel=0.002, rot=(0, 0, 0), name="b"):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    ob = obj_from(bm, name, kind, bevel, smooth=False)
    ob.rotation_euler = rot
    ob.location = c
    return ob


def rod(kind, a, b, r, n=10, r1=None, name="r"):
    """a round rod from a to b"""
    from mathutils import Vector

    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r1 is None else r1, depth=d.length)
    ob = obj_from(bm, name, kind)
    ob.location = (a + b) / 2
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return ob


def lathe(kind, prof, n=20, wobble=None, name="l"):
    """a profile (r, z) spun round z; `wobble(a, z)` scales the radius (a sack's creases)"""
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        ring = []
        for i in range(n):
            a = i / n * math.tau
            k = wobble(a, z) if wobble else 1.0
            ring.append(bm.verts.new((math.cos(a) * r * k, math.sin(a) * r * k, z)))
        rings.append(ring)
    for p, q in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((p[i], p[j], q[j], q[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return obj_from(bm, name, kind)


def torus(kind, c, R, r, rot=(0, 0, 0), n=20, m=8, sx=1.0, name="t"):
    bm = bmesh.new()
    rings = []
    for i in range(n):
        a = i / n * math.tau
        ring = []
        for j in range(m):
            b = j / m * math.tau
            x = (R + r * math.cos(b)) * math.cos(a) * sx
            y = (R + r * math.cos(b)) * math.sin(a)
            ring.append(bm.verts.new((x, y, r * math.sin(b))))
        rings.append(ring)
    for i in range(n):
        p, q = rings[i], rings[(i + 1) % n]
        for j in range(m):
            k = (j + 1) % m
            bm.faces.new((p[j], q[j], q[k], p[k]))
    ob = obj_from(bm, name, kind)
    ob.rotation_euler = rot
    ob.location = c
    return ob


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        for m in list(p.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


# ── in a hand ────────────────────────────────────────────────────────────────────────────────────────────────
def sack():
    # (as the game's own: 0.34 long from the neck; creases down it, deeper at the neck where the cord gathers it)
    prof = [(0.001, -0.34), (0.06, -0.337), (0.105, -0.32), (0.14, -0.285), (0.155, -0.235), (0.158, -0.19),
            (0.15, -0.14), (0.125, -0.095), (0.09, -0.055), (0.052, -0.025), (0.034, -0.006), (0.032, 0.004),
            (0.045, 0.024), (0.062, 0.045), (0.07, 0.06), (0.055, 0.062), (0.001, 0.05)]  # fmt: skip

    def crease(a, z):
        neck = max(0.0, min(1.0, (z + 0.12) / 0.12))
        return 1 + (0.035 + 0.11 * neck) * math.sin(a * 7 + z * 9) + 0.02 * math.sin(a * 3 + 1.3)

    parts = [
        lathe("burlap", prof, n=28, wobble=crease),
        torus("cord", (0, 0, -0.002), 0.036, 0.006, n=18, m=6),
        # (the knot and its two ends)
        block("cord", (0.04, 0, -0.004), (0.016, 0.014, 0.012), 0.004),
        rod("cord", (0.045, 0.002, -0.006), (0.07, 0.012, -0.05), 0.004, n=6),
        rod("cord", (0.045, -0.003, -0.006), (0.062, -0.016, -0.04), 0.004, n=6),
        # (a patch sewn on its belly, its stitches)
        block("burlapDark", (0.0, -0.152, -0.2), (0.075, 0.008, 0.07), 0.001, rot=(0.08, 0, 0.05)),
    ]
    for i in range(5):
        parts.append(block("cord", (-0.03 + i * 0.015, -0.157, -0.166), (0.006, 0.003, 0.002), 0.0))
    return join("sack", parts)


def wad():
    parts = []
    # (the notes: a stack, each a hair off the last — its edge reads as paper)
    for i in range(7):
        z = -0.008 + i * 0.0026
        parts.append(block("note" if i % 2 else "noteLight", (0.0008 * math.sin(i * 2.1), 0.001 * math.cos(i * 1.7), z),
                           (0.072, 0.152, 0.0023), 0.0))  # fmt: skip
    parts.append(block("paper", (0, 0, 0), (0.0745, 0.03, 0.0225), 0.0008))
    return join("wad", parts)


def picks():
    parts = [
        # the hook pick: its handle in the fist, a thin shank to the front, the hook up at its tip
        block("black", (0, 0.012, 0), (0.011, 0.062, 0.006), 0.002),
        block("steel", (0, -0.062, 0), (0.0045, 0.092, 0.0016), 0.0),
        block("steel", (0, -0.11, 0.004), (0.004, 0.006, 0.009), 0.0, rot=(0.5, 0, 0)),
        # the tension key: an L of flat spring steel under it
        block("steel", (0.012, -0.045, -0.014), (0.004, 0.075, 0.0014), 0.0),
        block("steel", (0.012, -0.008, -0.028), (0.004, 0.0014, 0.028), 0.0),
    ]
    return join("picks", parts)


def slimjim():
    parts = [
        block("black", (0, 0, 0), (0.026, 0.004, 0.11), 0.0015),
        block("steel", (0, 0, 0.33), (0.022, 0.0012, 0.56), 0.0),
        # (the notches at its end: the one that catches the rod)
        block("steel", (0.008, 0, 0.615), (0.012, 0.0012, 0.022), 0.0, rot=(0, 0.5, 0)),
        block("steel", (-0.012, 0, 0.56), (0.008, 0.0012, 0.016), 0.0, rot=(0, -0.6, 0)),
    ]
    return join("slimjim", parts)


def snips():
    parts = []
    for s in (-1, 1):
        # (a handle: dipped red grip, bowed out; the jaw past the pivot)
        parts.append(rod("red", (s * 0.022, 0.05, 0), (s * 0.014, -0.02, 0), 0.0065, n=8, r1=0.006))
        parts.append(rod("steelDark", (s * 0.014, -0.02, 0), (s * 0.003, -0.05, 0), 0.005, n=8))
        parts.append(block("steelDark", (s * 0.0045, -0.068, 0), (0.008, 0.034, 0.009), 0.0015, rot=(0, 0, s * 0.1)))
        parts.append(block("steel", (s * 0.001, -0.07, 0), (0.0015, 0.028, 0.008), 0.0))
    parts.append(rod("steel", (0, -0.05, -0.006), (0, -0.05, 0.006), 0.006, n=10))
    return join("snips", parts)


def drill():
    parts = [
        # the pistol grip in the fist, the trigger, the body over it, the chuck and a long bit to the front
        block("yellow", (0, 0.012, -0.005), (0.036, 0.046, 0.11), 0.008, rot=(0.18, 0, 0)),
        block("rubber", (0, 0.03, -0.005), (0.038, 0.014, 0.1), 0.004, rot=(0.18, 0, 0)),
        block("black", (0, -0.016, 0.03), (0.012, 0.014, 0.03), 0.003),
        rod("yellow", (0, 0.07, 0.085), (0, -0.07, 0.085), 0.034, n=16),
        rod("black", (0, 0.095, 0.085), (0, 0.07, 0.085), 0.03, n=16, r1=0.034),
        rod("steelDark", (0, -0.07, 0.085), (0, -0.115, 0.085), 0.021, n=14, r1=0.014),
        rod("steel", (0, -0.115, 0.085), (0, -0.26, 0.085), 0.0045, n=8),
        rod("steel", (0, -0.26, 0.085), (0, -0.272, 0.085), 0.0045, n=8, r1=0.0005),
        # (the side handle, the cord's stub)
        rod("black", (0.03, -0.045, 0.085), (0.11, -0.045, 0.07), 0.013, n=10),
        rod("rubber", (0, 0.03, -0.06), (0, 0.045, -0.1), 0.006, n=8),
    ]
    return join("drill", parts)


def plates():
    parts = []
    for i, (z, tilt) in enumerate(((0.0, 0.0), (0.012, 0.06))):
        # (the second behind the first, a corner of it showing)
        y = 0.006 * i
        parts.append(block("plate", (0, y, z), (0.3, 0.0025, 0.15), 0.001, rot=(tilt, 0, tilt * 0.5)))
        if i == 1:
            continue
        # (a border, the characters as raised bars — nobody reads it at arm's length)
        for sx, sz, w, h in ((0, 0.07, 0.29, 0.006), (0, -0.07, 0.29, 0.006), (-0.146, 0, 0.006, 0.14), (0.146, 0, 0.006, 0.14)):
            parts.append(block("plateInk", (sx, -0.002, sz), (w, 0.0015, h), 0.0))
        for k in range(6):
            x = -0.105 + k * 0.042 + (0.012 if k >= 3 else 0)
            parts.append(block("plateInk", (x, -0.0025, 0), (0.026 if k % 2 else 0.02, 0.0015, 0.075), 0.0))
    return join("plates", parts)


def burner():
    parts = [
        block("black", (0, 0, 0), (0.048, 0.016, 0.118), 0.005),
        block("screen", (0, -0.0082, 0.03), (0.036, 0.001, 0.034), 0.0),
        block("black", (0.016, 0.002, 0.066), (0.008, 0.008, 0.016), 0.002),
    ]
    for r in range(4):
        for c in range(3):
            parts.append(block("key", ((c - 1) * 0.013, -0.0084, -0.006 - r * 0.012), (0.0095, 0.0012, 0.0075), 0.0006))
    parts.append(block("key", (0, -0.0084, 0.008), (0.02, 0.0012, 0.008), 0.0006))
    return join("burner", parts)


# ── Dino's wares (on his table: their origin on it) ──────────────────────────────────────────────────────────
def watch():
    parts = [
        torus("leather", (0, 0, 0.028), 0.026, 0.0035, rot=(math.pi / 2, 0, 0), n=20, m=6, sx=1.15),
        rod("gold", (0, -0.002, 0.056), (0, 0.002, 0.056), 0.017, n=18),
        rod("white", (0, -0.0026, 0.056), (0, -0.002, 0.056), 0.0145, n=18),
        block("gold", (0.019, 0, 0.056), (0.004, 0.004, 0.004), 0.001),
    ]
    ob = join("watch", parts)
    # (lying on its side on the table)
    ob.rotation_euler = (math.pi / 2, 0, 0.4)
    ob.location = (0, 0, 0.004)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def phone():
    parts = [
        block("steelDark", (0, 0, 0.004), (0.07, 0.146, 0.008), 0.003),
        block("glass", (0, 0, 0.0082), (0.064, 0.138, 0.0006), 0.0),
        rod("glass", (0.018, 0.055, 0.0001), (0.018, 0.055, -0.0006), 0.007, n=10),
    ]
    return join("phone", parts)


def jewellery():
    parts = [
        # a ring box, open: its base, the lid stood up behind, the cushion, a ring in it
        block("leather", (0, 0, 0.014), (0.055, 0.05, 0.028), 0.004),
        block("leather", (0, 0.034, 0.045), (0.055, 0.012, 0.05), 0.004, rot=(-0.25, 0, 0)),
        block("velvet", (0, -0.001, 0.0285), (0.046, 0.04, 0.003), 0.001),
        torus("gold", (0, -0.002, 0.04), 0.009, 0.0018, rot=(math.pi / 2, 0, 0.3), n=16, m=6),
        block("white", (0, -0.002, 0.051), (0.005, 0.005, 0.004), 0.001, rot=(0, math.pi / 4, 0)),
    ]
    # (a chain by it, in loose loops on the table)
    for i in range(22):
        a = i * 0.55
        r = 0.03 + 0.012 * math.sin(i * 0.9)
        parts.append(torus("gold", (0.075 + r * math.cos(a), r * math.sin(a) * 0.8, 0.0016), 0.0038, 0.001,
                           rot=(0.3 * math.sin(i), 0, a), n=8, m=4, sx=1.5))  # fmt: skip
    return join("jewellery", parts)


# ── the shed ─────────────────────────────────────────────────────────────────────────────────────────────────
def lift():
    """a two-post lift: its posts 2.9 m apart across x, the car driven in along y; its origin on the floor between"""
    parts = []
    for s in (-1, 1):
        x = s * 1.45
        parts.append(block("liftBlue", (x, 0, 1.45), (0.2, 0.26, 2.9), 0.01))
        parts.append(block("steelDark", (x, 0, 0.012), (0.5, 0.6, 0.024), 0.004))
        # the carriage on its post, two arms swung in under the car, their pads
        parts.append(block("yellow", (x - s * 0.12, 0, 0.72), (0.1, 0.3, 0.34), 0.008))
        for f in (-1, 1):
            a = (x - s * 0.16, f * 0.1, 0.62)
            b = (x - s * 0.82, f * 0.62, 0.62)
            parts.append(rod("steelDark", a, b, 0.035, n=8))
            parts.append(rod("rubber", (b[0], b[1], 0.62), (b[0], b[1], 0.68), 0.06, n=12))
        # (the hydraulic ram's cover, the lock's lever)
        parts.append(rod("steel", (x + s * 0.02, 0.09, 0.5), (x + s * 0.02, 0.09, 2.6), 0.03, n=10))
        parts.append(block("red", (x - s * 0.11, -0.14, 1.25), (0.03, 0.03, 0.12), 0.004))
    # the cross-beam over the top with its hoses
    parts.append(block("liftBlue", (0, 0, 2.95), (3.1, 0.14, 0.1), 0.008))
    parts.append(rod("rubber", (-1.4, 0.05, 2.88), (1.4, 0.05, 2.88), 0.014, n=6))
    # the power unit on one post: a motor, its tank, the button box
    parts.append(rod("steelDark", (1.62, 0, 1.25), (1.62, 0, 1.55), 0.085, n=14))
    parts.append(block("white", (1.62, 0, 1.08), (0.17, 0.2, 0.28), 0.01))
    parts.append(block("yellow", (1.58, -0.14, 1.5), (0.09, 0.05, 0.13), 0.004))
    return join("lift", parts)


def shelf():
    """steel shelving against a wall (its back at y = 0, the front toward −y): wheels, a door skin, boxes of parts"""
    W, D, H = 1.9, 0.5, 2.0
    parts = []
    for sx in (-1, 1):
        for sy in (0.02, D - 0.02):
            parts.append(block("steelDark", (sx * (W / 2 - 0.02), -sy, H / 2), (0.04, 0.04, H), 0.002))
    levels = (0.12, 0.72, 1.3, 1.9)
    for z in levels:
        parts.append(block("steel", (0, -D / 2, z), (W, D, 0.03), 0.002))
    # two wheels on the bottom shelf, one on its side above
    def wheel(c, rot):
        parts.append(torus("tyre", c, 0.24, 0.085, rot=rot, n=22, m=8))
        r = bpy.data.objects.new("x", None)
        del r
        from mathutils import Euler, Vector

        ax = Vector((0, 0, 1))
        ax.rotate(Euler(rot))
        parts.append(rod("steel", Vector(c) - ax * 0.05, Vector(c) + ax * 0.05, 0.165, n=14))

    wheel((-0.6, -0.27, 0.46), (math.pi / 2, 0, 0.2))
    wheel((-0.05, -0.27, 0.46), (math.pi / 2, 0, -0.15))
    wheel((0.55, -0.26, 0.835), (0, 0, 0))
    # boxes of parts, a battery, a headlamp
    for x, z, w, h, kind in ((-0.62, 0.72, 0.42, 0.3, "card"), (-0.15, 0.72, 0.36, 0.24, "card"), (0.6, 1.3, 0.5, 0.34, "card"),
                             (0.05, 1.3, 0.3, 0.2, "steelDark"), (-0.55, 1.3, 0.32, 0.22, "red")):  # fmt: skip
        parts.append(block(kind, (x, -D / 2, z + 0.015 + h / 2), (w, 0.36, h), 0.006, rot=(0, 0, 0.06 * math.sin(x * 7))))
    parts.append(rod("steel", (0.62, -0.42, 0.28), (0.62, -0.3, 0.28), 0.1, n=14, r1=0.06))
    # a door skin leant on its end, the top shelf's bumper
    parts.append(block("paintCar", (1.2, -0.3, 0.55), (0.05, 1.0, 1.1), 0.02, rot=(0, -0.16, 0.25)))
    parts.append(block("steelDark", (0, -D / 2, 1.98), (1.6, 0.16, 0.12), 0.03))
    return join("shelf", parts)


def drawer():
    """a till's drawer out (its back at y = 0, pulled toward −y; its origin under it): notes in five trays, coins"""
    W, D, H = 0.4, 0.38, 0.09
    parts = [
        block("tray", (0, -D / 2, 0.006), (W, D, 0.012), 0.002),
        block("tray", (-W / 2 + 0.006, -D / 2, H / 2), (0.012, D, H), 0.002),
        block("tray", (W / 2 - 0.006, -D / 2, H / 2), (0.012, D, H), 0.002),
        block("steelDark", (0, -D + 0.006, H / 2), (W, 0.012, H), 0.002),
        block("tray", (0, -0.006, H / 2), (W, 0.012, H), 0.002),
        block("tray", (0, -0.14, H / 2 - 0.01), (W - 0.02, 0.008, H - 0.02), 0.0),
    ]
    for i in range(5):
        x = -W / 2 + 0.045 + i * 0.0775
        if i:
            parts.append(block("tray", (x - 0.039, -0.26, H / 2 - 0.01), (0.005, 0.22, H - 0.02), 0.0))
        for k in range(2 + (i * 3) % 4):
            parts.append(block("note" if (i + k) % 2 else "noteLight", (x, -0.26, 0.016 + k * 0.004),
                               (0.066, 0.15, 0.0035), 0.0, rot=(0, 0, 0.03 * math.sin(i + k))))  # fmt: skip
        # (the coins behind: a few stacks a tray)
        for k in range(3):
            parts.append(rod("coin", (x - 0.018 + k * 0.018, -0.075, 0.012), (x - 0.018 + k * 0.018, -0.075, 0.02 + 0.008 * ((i + k) % 3)), 0.0085, n=10))
    return join("drawer", parts)


bpy.ops.wm.read_factory_settings(use_empty=True)
made = [f() for f in (sack, wad, picks, slimjim, snips, drill, plates, burner, watch, phone, jewellery, lift, shelf, drawer)]
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made}
print("triangles:", ", ".join(f"{k} {v}" for k, v in tris.items()), "| all", sum(tris.values()))
if STILLS:
    # (each on its own, lit plainly: is it what it's meant to be?)
    os.makedirs(STILLS, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x = sc.render.resolution_y = 420
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.55, 0.55, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.9, 0.2, 0.6)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    from mathutils import Vector

    for o in made:
        for q in made:
            q.hide_render = q is not o
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
        hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
        c = (lo + hi) / 2
        r = (hi - lo).length / 2
        cam.location = c + Vector((0.9, -1.6, 0.9)).normalized() * r * 3.1
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.clip_start = 0.005
        sc.render.filepath = os.path.join(STILLS, f"crime-{o.name}.png")
        bpy.ops.render.render(write_still=True)
    for q in made:
        q.hide_render = False
# (side by side in the file; each its own root — the client clones a root by its name)
for o in bpy.context.scene.objects:
    o.select_set(o in made)
path = os.path.join(OUT, "crime.glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
    export_draco_mesh_compression_enable=False,
)
print(f"wrote {path} ({os.path.getsize(path)} bytes)")
