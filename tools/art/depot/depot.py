# Plan 157, phase 1 (F1a) — the depot's yard in the life look: the dispatcher's office (an annex on the shed's front, its
# glazed hatch and counter, a canopy, the lit "DESPACHO" box on its roof, her desk inside), the loads board's frame, a
# dock door (roll-up curtain, guides, head box, seals, bumpers, dock light, signal, wall flood) and the frame round the
# shed's own big door, the roll cage of parcels, the EUR pallet, a wrapped load, a stack of empties, the dumpster, the
# diesel tank and its pump, the bollard, the bench and its ashtray, the cone, the wheel stop, the flood pole, the sign
# pylon and the sliding gate's leaf — written as one .glb (apps/client/public/life/depot.glb), a root node each by
# name. tp/depot3d.ts places them in each depot's kit frame (shared depots.ts) and merges them by material.
#
# Each one's origin is its foot's middle on the ground (the annex's: its footprint's middle; a wall-hung one's — the
# board, the docks — on the wall's face at the door's middle): its width along Blender's x, its front toward Blender's
# −y (three's +z — out of the shed, toward the yard), height up z. Faces the client draws its own pictures on (the
# board, the sign box, the pylon, the posters) are left as "face" recesses at the sizes tp/depot3d.ts FACES has.
# Lamps are "glow" (lit by the client at night), the signal's lenses "glowRed"/"glowGreen", the glass "glass" and the
# chain-link "chainlink" (both made see-through by the client). Bevels applied; flat PBR colours.
#
#   blender -b --factory-startup -P tools/art/depot/depot.py -- [--out DIR]
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.join(os.path.dirname(__file__), "../../..")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(ROOT, "apps/client/public/life")
os.makedirs(OUT, exist_ok=True)

# base colour (linear), metal, roughness
FLAT = {
    "galv": ((0.5, 0.52, 0.53), 0.85, 0.4),
    "galvDark": ((0.16, 0.17, 0.18), 0.8, 0.45),
    "steel": ((0.32, 0.33, 0.35), 0.9, 0.32),
    "curtain": ((0.42, 0.45, 0.47), 0.75, 0.42),
    "alu": ((0.62, 0.63, 0.65), 0.9, 0.28),
    "panel": ((0.56, 0.57, 0.55), 0.15, 0.5),
    "seam": ((0.2, 0.21, 0.21), 0.1, 0.6),
    "navy": ((0.014, 0.029, 0.078), 0.35, 0.42),
    "yellow": ((0.86, 0.5, 0.0), 0.25, 0.45),
    "black": ((0.02, 0.02, 0.022), 0.0, 0.6),
    "rubber": ((0.014, 0.014, 0.015), 0.0, 0.88),
    "brush": ((0.025, 0.025, 0.027), 0.0, 0.95),
    "concrete": ((0.33, 0.32, 0.3), 0.0, 0.92),
    "floor": ((0.16, 0.17, 0.17), 0.0, 0.55),
    "glass": ((0.04, 0.06, 0.07), 0.0, 0.05),
    "wood": ((0.36, 0.2, 0.09), 0.0, 0.7),
    "pine": ((0.5, 0.33, 0.16), 0.0, 0.78),
    "pineDark": ((0.33, 0.21, 0.09), 0.0, 0.82),
    "kraft": ((0.42, 0.26, 0.12), 0.0, 0.85),
    "kraftDark": ((0.28, 0.17, 0.07), 0.0, 0.85),
    "tape": ((0.62, 0.52, 0.34), 0.0, 0.35),
    "label": ((0.8, 0.78, 0.72), 0.0, 0.7),
    "wrap": ((0.7, 0.74, 0.76), 0.0, 0.22),
    "binGreen": ((0.018, 0.09, 0.035), 0.45, 0.48),
    "tankGreen": ((0.03, 0.15, 0.05), 0.3, 0.42),
    "white": ((0.78, 0.78, 0.76), 0.05, 0.5),
    "red": ((0.5, 0.02, 0.015), 0.1, 0.45),
    "orange": ((0.9, 0.17, 0.01), 0.0, 0.5),
    "reflect": ((0.86, 0.86, 0.84), 0.3, 0.2),
    "screen": ((0.006, 0.008, 0.01), 0.2, 0.25),
    "face": ((0.03, 0.03, 0.035), 0.0, 0.6),
    "glow": ((1.0, 0.93, 0.78), 0.0, 0.4),
    "glowRed": ((0.8, 0.03, 0.02), 0.0, 0.3),
    "glowGreen": ((0.03, 0.7, 0.12), 0.0, 0.3),
    "binder": ((0.08, 0.14, 0.4), 0.0, 0.6),
    "binder2": ((0.5, 0.06, 0.03), 0.0, 0.6),
    "chainlink": ((0.5, 0.52, 0.53), 0.85, 0.45),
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


def obj_from(bm, name, kind, bevel=0.0, segs=1, smooth=False):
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
        b.harden_normals = False
    return ob


def block(name, kind, cx, cy, cz, w, d, h, bevel=0.004, rz=0.0, rx=0.0, ry=0.0):
    """A box `w` wide (x), `d` deep (y), `h` high (z), its middle at (cx, cy, cz), tipped rx about x (then ry about y),
    turned rz about z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cr, sr = math.cos(rx), math.sin(rx)
    cy_, sy_ = math.cos(ry), math.sin(ry)
    c, s = math.cos(rz), math.sin(rz)
    for v in bm.verts:
        x, y, z = v.co.x * w, v.co.y * d, v.co.z * h
        y, z = y * cr - z * sr, y * sr + z * cr
        x, z = x * cy_ + z * sy_, -x * sy_ + z * cy_
        v.co.x = cx + x * c - y * s
        v.co.y = cy + x * s + y * c
        v.co.z = cz + z
    return obj_from(bm, name, kind, bevel)


def span(name, kind, x0, y0, z0, x1, y1, z1, bevel=0.004):
    """A box between two corners."""
    return block(name, kind, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), bevel)


def lathe(name, kind, prof, n=24, bevel=0.0, smooth=True, at=(0.0, 0.0)):
    """Turned round z from a profile [(r, z)…], bottom to top, capped; its axis at `at`."""
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        rings.append([bm.verts.new((at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, z)) for a in (i / n * math.tau for i in range(n))])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from(bm, name, kind, bevel, smooth=smooth)


def rod(name, kind, a, b, r, n=10, smooth=True):
    """A round bar from point a to b."""
    ax, ay, az = a
    bx, by, bz = b
    dx, dy, dz = bx - ax, by - ay, bz - az
    L = math.sqrt(dx * dx + dy * dy + dz * dz)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r, depth=L)
    ob = obj_from(bm, name, kind, smooth=smooth)
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(Vector((dx / L, dy / L, dz / L)))
    ob.location = ((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    return ob


def disc(name, kind, cx, cy, cz, r, t, axis="y", n=20):
    """A round plate `t` thick about the axis named."""
    if axis == "y":
        return rod(name, kind, (cx, cy - t / 2, cz), (cx, cy + t / 2, cz), r, n, False)
    if axis == "x":
        return rod(name, kind, (cx - t / 2, cy, cz), (cx + t / 2, cy, cz), r, n, False)
    return rod(name, kind, (cx, cy, cz - t / 2), (cx, cy, cz + t / 2), r, n, False)


def quad(name, kind, x0, x1, z0, z1, y):
    """A flat sheet in the x–z plane at y, facing −y, its UVs 0–1 across it (the chain-link's)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new(p) for p in ((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1))]
    f = bm.faces.new(vs)
    for loop, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = t
    return obj_from(bm, name, kind)


def join(name, parts):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for p in parts:
        bpy.context.view_layer.objects.active = p
        p.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for m in list(p.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
        p.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    for o in bpy.context.selected_objects:
        o.select_set(False)
    return ob


def tag(prefix, parts):
    """Every part's name made unique (join keeps the first's)."""
    for i, p in enumerate(parts):
        p.name = f"{prefix}{i}"
    return parts


# ── the dispatcher's office (shared depots.ts DEPOT_ANNEX: 3.7 × 2.0, 3.0 high) ──
def annex():
    W, D, t = 3.7, 2.0, 0.1
    top = 2.8
    fy = -D / 2  # its front's face
    P = []
    P.append(block("plinth", "concrete", 0, 0, 0.075, W + 0.06, D + 0.04, 0.15, 0.01))
    P.append(block("floor", "floor", 0, 0, 0.16, W - 0.2, D - 0.2, 0.02, 0.0))
    # walls: the back (inside, against the shed), the west with its door, the east with a window, the front's hatch
    P.append(span("back", "panel", -W / 2, D / 2 - t, 0.15, W / 2, D / 2, top))
    dy0, dy1 = -0.1, 0.85
    P.append(span("wW1", "panel", -W / 2, fy, 0.15, -W / 2 + t, dy0, top))
    P.append(span("wW2", "panel", -W / 2, dy1, 0.15, -W / 2 + t, D / 2, top))
    P.append(span("wW3", "panel", -W / 2, dy0, 2.3, -W / 2 + t, dy1, top))
    wy0, wy1, wz0, wz1 = -0.35, 0.45, 1.45, 2.2
    P.append(span("wE1", "panel", W / 2 - t, fy, 0.15, W / 2, D / 2, wz0))
    P.append(span("wE2", "panel", W / 2 - t, fy, wz1, W / 2, D / 2, top))
    P.append(span("wE3", "panel", W / 2 - t, fy, wz0, W / 2, wy0, wz1))
    P.append(span("wE4", "panel", W / 2 - t, wy1, wz0, W / 2, D / 2, wz1))
    hx, hz0, hz1 = 0.8, 1.0, 2.15
    P.append(span("wF1", "panel", -W / 2, fy, 0.15, W / 2, fy + t, hz0))
    P.append(span("wF2", "panel", -W / 2, fy, hz1, W / 2, fy + t, top))
    P.append(span("wF3", "panel", -W / 2, fy, hz0, -hx, fy + t, hz1))
    P.append(span("wF4", "panel", hx, fy, hz0, W / 2, fy + t, hz1))
    # (the panels' seams, a metre apart, on the front and the east)
    for i, x in enumerate((-1.25, 1.25)):
        P.append(block(f"seamF{i}", "seam", x, fy - 0.002, (0.15 + top) / 2, 0.012, 0.004, top - 0.15, 0.0))
    for i, y in enumerate((-0.55, 0.6)):
        P.append(block(f"seamE{i}", "seam", W / 2 + 0.002, y, (0.15 + top) / 2, 0.004, 0.012, top - 0.15, 0.0))
    # the roof, its navy fascia round the top, the alu corners
    P.append(block("roof", "galvDark", 0, -0.05, top + 0.08, W + 0.12, D + 0.1, 0.16, 0.01))
    # (its front a sign band, the lit "DESPACHO" across it just over the canopy: nothing stood up on the roof to hide the
    # loads board above from anyone at the hatch — FACES.sign)
    P.append(span("fasciaF", "navy", -W / 2 - 0.09, fy - 0.1, top - 0.14, W / 2 + 0.09, fy - 0.03, top + 0.32, 0.006))
    P.append(span("signFace", "face", -W / 2 - 0.03, fy - 0.105, top - 0.1, W / 2 + 0.03, fy - 0.095, top + 0.28, 0.0))
    for sx in (-1, 1):
        P.append(block(f"fasciaS{sx}", "navy", sx * (W / 2 + 0.07), -0.05, top + 0.08, 0.04, D + 0.1, 0.26, 0.006))
        P.append(block(f"corner{sx}", "alu", sx * (W / 2 + 0.005), fy - 0.005, (0.15 + top) / 2, 0.06, 0.06, top - 0.15, 0.004))
    # the hatch: its alu frame, two sliding panes (the right one slid open a hand), the outside counter on brackets
    P.append(span("hfB", "alu", -hx - 0.04, fy - 0.03, hz0 - 0.04, hx + 0.04, fy + t + 0.01, hz0))
    P.append(span("hfT", "alu", -hx - 0.04, fy - 0.03, hz1, hx + 0.04, fy + t + 0.01, hz1 + 0.04))
    for sx in (-1, 1):
        P.append(span(f"hfS{sx}", "alu", sx * hx - 0.04 * (sx < 0), fy - 0.03, hz0, sx * hx + 0.04 * (sx > 0), fy + t + 0.01, hz1))
    P.append(span("paneA", "glass", -hx + 0.01, fy + 0.035, hz0 + 0.01, 0.06, fy + 0.045, hz1 - 0.01, 0.0))
    P.append(span("paneB", "glass", -0.18, fy + 0.065, hz0 + 0.01, hx - 0.25, fy + 0.075, hz1 - 0.01, 0.0))
    for i, (a, b, y) in enumerate(((-hx + 0.01, 0.06, fy + 0.04), (-0.18, hx - 0.25, fy + 0.07))):
        P.append(span(f"pf{i}a", "alu", a, y - 0.012, hz0, a + 0.035, y + 0.012, hz1))
        P.append(span(f"pf{i}b", "alu", b - 0.035, y - 0.012, hz0, b, y + 0.012, hz1))
    P.append(block("counter", "steel", 0, fy - 0.17, hz0 - 0.02, 1.75, 0.36, 0.04, 0.006))
    for sx in (-1, 1):
        P.append(block(f"bracket{sx}", "steel", sx * 0.7, fy - 0.1, hz0 - 0.16, 0.03, 0.2, 0.24, 0.002, rx=0.0))
    # the canopy over the hatch: a slab, its navy edge, its light strip, two ties to the wall
    P.append(span("canopy", "alu", -1.25, fy - 0.85, 2.48, 1.25, fy, 2.54))
    P.append(span("canopyEdge", "navy", -1.27, fy - 0.89, 2.42, 1.27, fy - 0.83, 2.58))
    P.append(span("canopyLamp", "glow", -1.0, fy - 0.78, 2.465, 1.0, fy - 0.7, 2.48, 0.0))
    # (held up from under — brackets, not ties to the wall: those crossed the sign band)
    for sx in (-1, 1):
        P.append(span(f"canopyArm{sx}", "steel", sx * 1.1 - 0.015, fy - 0.7, 2.44, sx * 1.1 + 0.015, fy, 2.48))
        P.append(rod(f"canopyStrut{sx}", "steel", (sx * 1.1, fy - 0.55, 2.45), (sx * 1.1, fy - 0.01, 2.2), 0.012, 6))
    # the west door: a navy leaf, its vision panel, lever, kick plate; a step
    P.append(span("door", "navy", -W / 2 - 0.03, dy0 + 0.02, 0.17, -W / 2 + 0.02, dy1 - 0.02, 2.28))
    P.append(span("doorGlass", "glass", -W / 2 - 0.035, dy0 + 0.3, 1.45, -W / 2 - 0.028, dy1 - 0.3, 2.0, 0.0))
    P.append(span("kick", "steel", -W / 2 - 0.035, dy0 + 0.05, 0.18, -W / 2 - 0.028, dy1 - 0.05, 0.42, 0.0))
    P.append(rod("lever", "steel", (-W / 2 - 0.08, dy0 + 0.12, 1.05), (-W / 2 - 0.08, dy0 + 0.28, 1.05), 0.012, 8))
    P.append(rod("leverPost", "steel", (-W / 2 - 0.035, dy0 + 0.12, 1.05), (-W / 2 - 0.08, dy0 + 0.12, 1.05), 0.014, 8))
    P.append(span("step", "concrete", -W / 2 - 0.4, dy0 - 0.1, 0.0, -W / 2, dy1 + 0.1, 0.15, 0.01))
    # the time clock and its card rack on the west wall by the front
    P.append(block("clock", "white", -W / 2 - 0.07, -0.78, 1.4, 0.12, 0.28, 0.36, 0.01))
    P.append(block("clockFace", "screen", -W / 2 - 0.133, -0.78, 1.47, 0.004, 0.16, 0.08, 0.0))
    P.append(block("clockSlot", "black", -W / 2 - 0.133, -0.78, 1.33, 0.004, 0.14, 0.012, 0.0))
    P.append(block("rack", "galvDark", -W / 2 - 0.035, -0.4, 1.4, 0.05, 0.3, 0.6, 0.004))
    for i in range(6):
        P.append(block(f"card{i}", "label", -W / 2 - 0.07, -0.4 + (i % 2 - 0.5) * 0.12, 1.2 + (i // 2) * 0.17, 0.008, 0.075, 0.12, 0.0))
    # the east wall's window and its sill; the air-con unit and its pipe; a downpipe at the front corner
    P.append(span("winE", "glass", W / 2 - 0.05, wy0, wz0, W / 2 - 0.04, wy1, wz1, 0.0))
    P.append(span("winEf", "alu", W / 2 - 0.02, wy0 - 0.03, wz0 - 0.03, W / 2 + 0.01, wy1 + 0.03, wz0, 0.0))
    P.append(span("winEt", "alu", W / 2 - 0.02, wy0 - 0.03, wz1, W / 2 + 0.01, wy1 + 0.03, wz1 + 0.03, 0.0))
    P.append(block("ac", "white", W / 2 + 0.17, 0.62, 2.35, 0.3, 0.6, 0.45, 0.02))
    P.append(disc("acFan", "galvDark", W / 2 + 0.325, 0.62, 2.35, 0.17, 0.01, axis="x"))
    P.append(rod("acPipe", "white", (W / 2 + 0.05, 0.85, 2.12), (W / 2 + 0.05, 0.85, 0.2), 0.02, 8))
    P.append(rod("downpipe", "galvDark", (W / 2 - 0.02, fy - 0.07, top), (W / 2 - 0.02, fy - 0.07, 0.18), 0.035, 10))
    # inside: the desk under the hatch, a screen, papers, a lamp; shelves of binders on the back wall; a clock; the
    # ceiling light
    P.append(span("desk", "wood", -W / 2 + 0.12, fy + t, 0.8, W / 2 - 0.12, fy + t + 0.6, 0.85))
    P.append(span("deskCab", "panel", -W / 2 + 0.15, fy + t + 0.05, 0.17, -W / 2 + 0.65, fy + t + 0.55, 0.8))
    P.append(span("deskLeg", "steel", W / 2 - 0.2, fy + t + 0.05, 0.17, W / 2 - 0.15, fy + t + 0.55, 0.8))
    P.append(block("monitor", "black", 0.9, fy + t + 0.42, 1.12, 0.52, 0.03, 0.32, 0.006, rz=0.25))
    P.append(block("monitorFace", "screen", 0.9 - 0.004, fy + t + 0.405, 1.12, 0.48, 0.002, 0.28, 0.0, rz=0.25))
    P.append(block("monitorFoot", "black", 0.9, fy + t + 0.46, 0.88, 0.18, 0.12, 0.06, 0.004, rz=0.25))
    P.append(block("papers", "label", -0.4, fy + t + 0.3, 0.86, 0.3, 0.22, 0.015, 0.0, rz=-0.15))
    P.append(block("papers2", "label", -0.1, fy + t + 0.33, 0.865, 0.21, 0.3, 0.02, 0.0, rz=0.1))
    P.append(rod("lampArm", "black", (-1.2, fy + t + 0.45, 0.86), (-1.1, fy + t + 0.35, 1.25), 0.01, 6))
    P.append(block("lampHead", "glow", -1.08, fy + t + 0.32, 1.25, 0.12, 0.1, 0.05, 0.01))
    for k, z in enumerate((1.45, 1.9)):
        P.append(span(f"shelf{k}", "wood", -1.5, D / 2 - t - 0.3, z, 0.6, D / 2 - t, z + 0.025))
        for i in range(9):
            x = -1.45 + i * 0.12 + (0.01 if i % 3 else 0)
            P.append(block(f"binder{k}{i}", "binder" if (i + k) % 3 else "binder2", x, D / 2 - t - 0.15, z + 0.17, 0.07, 0.26, 0.29, 0.004))
    P.append(disc("wallClock", "white", 1.1, D / 2 - t - 0.01, 2.3, 0.15, 0.02))
    P.append(disc("wallClockRim", "black", 1.1, D / 2 - t - 0.005, 2.3, 0.165, 0.012))
    P.append(span("ceilLight", "glow", -0.4, -0.4, top - 0.02, 0.4, 0.2, top - 0.005, 0.0))
    # her chair behind the hatch (shared depots.ts DEPOT_DESK: the annex's middle, a hand back): five feet, a post, the
    # seat, its back
    cy_ = 0.12
    for i in range(5):
        a = i / 5 * math.tau
        P.append(rod(f"chairFoot{i}", "black", (0, cy_, 0.24), (math.cos(a) * 0.3, cy_ + math.sin(a) * 0.3, 0.2), 0.015, 6))
        P.append(disc(f"chairWheel{i}", "black", math.cos(a) * 0.3, cy_ + math.sin(a) * 0.3, 0.2, 0.025, 0.02, axis="x", n=8))
    P.append(rod("chairPost", "steel", (0, cy_, 0.24), (0, cy_, 0.48), 0.025, 8))
    P.append(block("chairSeat", "navy", 0, cy_, 0.52, 0.46, 0.44, 0.07, 0.02))
    P.append(block("chairBack", "navy", 0, cy_ + 0.24, 0.85, 0.42, 0.06, 0.5, 0.02, rx=0.12))
    P.append(rod("chairSpine", "steel", (0, cy_ + 0.2, 0.52), (0, cy_ + 0.27, 0.7), 0.015, 6))
    return join("annex", tag("annex", P))


# ── the loads board (its frame on the shed's wall over the annex; the face is the client's: FACES.board) ──
def board():
    P = []
    z0, z1, hw = 3.7, 4.75, 1.35
    P.append(span("frame", "navy", -hw, -0.12, z0, hw, 0.0, z1, 0.008))
    P.append(span("face", "screen", -hw + 0.06, -0.122, z0 + 0.06, hw - 0.06, -0.118, z1 - 0.06, 0.0))
    P.append(span("hood", "galvDark", -hw - 0.04, -0.26, z1, hw + 0.04, 0.0, z1 + 0.05))
    for sx in (-1, 1):
        P.append(span(f"arm{sx}", "galvDark", sx * (hw - 0.3) - 0.02, -0.26, z1 + 0.05, sx * (hw - 0.3) + 0.02, 0.0, z1 + 0.2))
    # (its cable down the wall to the annex's roof)
    P.append(rod("cable", "black", (hw - 0.2, -0.02, z0), (hw - 0.2, -0.02, 3.0), 0.012, 6))
    return join("board", tag("board", P))


# ── a dock door (`curtain`: the kit's own roll-up; else the frame round the shed's big door) ──
def dock(name, w, h, curtain, flood_z):
    P = []
    # seals: brush pads up the jambs (0.2 wide, 0.28 out), a header pad over (the kit's door only: the big door has its
    # own head); a steel edge outside each
    for sx in (-1, 1):
        a, b = sx * (w / 2 + 0.02), sx * (w / 2 + 0.22)
        P.append(span(f"seal{sx}", "brush", min(a, b), -0.28, 0.0, max(a, b), 0.0, h + 0.15, 0.01))
        a, b = sx * (w / 2 + 0.22), sx * (w / 2 + 0.25)
        P.append(span(f"sealEdge{sx}", "galvDark", min(a, b), -0.3, 0.0, max(a, b), 0.0, h + 0.15, 0.003))
        # bumpers: rubber blocks on steel plates either side, a truck's bed high
        bx = sx * (w / 2 + 0.36)
        P.append(span(f"bumpPlate{sx}", "steel", bx - 0.13, -0.03, 0.42, bx + 0.13, 0.0, 1.12, 0.003))
        P.append(span(f"bump{sx}", "rubber", bx - 0.11, -0.16, 0.48, bx + 0.11, -0.03, 1.06, 0.015))
    if curtain:
        P.append(span("header", "brush", -w / 2 - 0.22, -0.28, h + 0.02, w / 2 + 0.22, 0.0, h + 0.3, 0.01))
        # the guides, the curtain of ribbed slats, its bottom bar and rubber, a pull handle
        for sx in (-1, 1):
            P.append(span(f"guide{sx}", "galv", sx * w / 2 - 0.05, -0.1, 0.0, sx * w / 2 + 0.05, 0.0, h, 0.004))
        n = int(round(h / 0.12))
        for i in range(n):
            z = 0.1 + i * (h - 0.1) / n
            P.append(span(f"slat{i}", "curtain", -w / 2 + 0.03, -0.06, z, w / 2 - 0.03, -0.035, z + (h - 0.1) / n - 0.006, 0.01))
        P.append(span("bottomBar", "alu", -w / 2 + 0.03, -0.07, 0.03, w / 2 - 0.03, -0.03, 0.1))
        P.append(span("bottomRub", "rubber", -w / 2 + 0.03, -0.06, 0.0, w / 2 - 0.03, -0.04, 0.03, 0.0))
        P.append(span("handle", "steel", -0.15, -0.1, 0.55, 0.15, -0.06, 0.6, 0.004))
        P.append(span("lock", "steel", 0.3, -0.08, 0.2, 0.36, -0.06, 0.28, 0.002))
        P.append(span("headBox", "galv", -w / 2 - 0.2, -0.5, h + 0.3, w / 2 + 0.2, 0.0, h + 0.82, 0.01))
        P.append(span("headBoxEnd", "galvDark", -w / 2 - 0.22, -0.52, h + 0.28, -w / 2 - 0.18, 0.0, h + 0.84, 0.0))
        P.append(span("headBoxEnd2", "galvDark", w / 2 + 0.18, -0.52, h + 0.28, w / 2 + 0.22, 0.0, h + 0.84, 0.0))
        P.append(span("motor", "galvDark", w / 2 + 0.22, -0.4, h + 0.4, w / 2 + 0.48, -0.1, h + 0.72, 0.01))
        P.append(span("pushBox", "yellow", w / 2 + 0.25, -0.1, 1.25, w / 2 + 0.4, 0.0, 1.55, 0.006))
        P.append(span("pushBtn", "glowGreen", w / 2 + 0.29, -0.105, 1.45, w / 2 + 0.36, -0.1, 1.5, 0.0))
        P.append(span("pushBtn2", "red", w / 2 + 0.29, -0.105, 1.31, w / 2 + 0.36, -0.1, 1.36, 0.0))
    # the dock light on its swing arm east of the door; the signal's two lenses west of it (the big door's: east too,
    # past the light — the annex is west of it), its conduit up to the wall flood
    ls = 1
    ax = ls * (w / 2 + 0.62)
    P.append(span("armPlate", "galvDark", ax - 0.08, -0.03, 2.2, ax + 0.08, 0.0, 2.5, 0.003))
    P.append(rod("arm", "galvDark", (ax, -0.03, 2.35), (ax - ls * 0.35, -0.8, 2.35), 0.02, 8))
    P.append(block("dockLamp", "galvDark", ax - ls * 0.38, -0.86, 2.3, 0.22, 0.22, 0.2, 0.01, rz=ls * 0.5))
    P.append(block("dockLampFace", "glow", ax - ls * 0.38 + ls * 0.07, -0.95, 2.3, 0.15, 0.01, 0.14, 0.0, rz=ls * 0.5))
    sx_ = -(w / 2 + 0.62) if curtain else w / 2 + 0.95
    P.append(span("signal", "black", sx_ - 0.1, -0.14, 1.5, sx_ + 0.1, 0.0, 2.0, 0.008))
    P.append(disc("lensRed", "glowRed", sx_, -0.15, 1.87, 0.055, 0.02))
    P.append(disc("lensGreen", "glowGreen", sx_, -0.15, 1.63, 0.055, 0.02))
    for i, z in enumerate((1.87, 1.63)):
        P.append(span(f"visor{i}", "black", sx_ - 0.07, -0.22, z + 0.055, sx_ + 0.07, -0.14, z + 0.07, 0.0))
    P.append(rod("conduit", "galv", (sx_, -0.03, 2.0), (sx_, -0.03, flood_z - 0.2), 0.016, 8))
    # the wall flood over the door: a bracket out, its head flat, lit from under
    P.append(span("floodBr", "galvDark", -0.06, -0.4, flood_z - 0.05, 0.06, 0.0, flood_z + 0.05, 0.004))
    P.append(span("floodHead", "galvDark", -0.25, -0.62, flood_z - 0.08, 0.25, -0.3, flood_z + 0.04, 0.01))
    P.append(span("floodFace", "glow", -0.21, -0.59, flood_z - 0.085, 0.21, -0.33, flood_z - 0.075, 0.0))
    return join(name, tag(name, P))


# ── the yard's things ──
def roll_cage():
    W, Dp, H = 0.8, 0.7, 1.75
    P = []
    P.append(span("base", "galvDark", -W / 2, -Dp / 2, 0.12, W / 2, Dp / 2, 0.16, 0.006))
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (W / 2 - 0.06), sy * (Dp / 2 - 0.06)
            P.append(rod(f"castor{sx}{sy}", "galvDark", (x, y, 0.06), (x, y, 0.12), 0.02, 6))
            P.append(disc(f"wheel{sx}{sy}", "rubber", x, y + 0.02, 0.05, 0.05, 0.03, axis="x", n=12))
    # its uprights and top rails; mesh of wires on the back and both sides (the front open)
    for sx in (-1, 1):
        for sy in (-1, 1):
            P.append(rod(f"up{sx}{sy}", "galv", (sx * W / 2, sy * Dp / 2, 0.16), (sx * W / 2, sy * Dp / 2, H + 0.12), 0.014, 8))
        P.append(rod(f"topS{sx}", "galv", (sx * W / 2, -Dp / 2, H + 0.12), (sx * W / 2, Dp / 2, H + 0.12), 0.012, 6))
    P.append(rod("topB", "galv", (-W / 2, Dp / 2, H + 0.12), (W / 2, Dp / 2, H + 0.12), 0.012, 6))
    for i in range(1, 9):
        z = 0.16 + i * H / 9
        P.append(rod(f"hB{i}", "galv", (-W / 2, Dp / 2, z), (W / 2, Dp / 2, z), 0.004, 4))
        for sx in (-1, 1):
            P.append(rod(f"hS{i}{sx}", "galv", (sx * W / 2, -Dp / 2, z), (sx * W / 2, Dp / 2, z), 0.004, 4))
    for i in range(1, 6):
        x = -W / 2 + i * W / 6
        P.append(rod(f"vB{i}", "galv", (x, Dp / 2, 0.16), (x, Dp / 2, H + 0.12), 0.004, 4))
    for i in range(1, 5):
        y = -Dp / 2 + i * Dp / 5
        for sx in (-1, 1):
            P.append(rod(f"vS{i}{sx}", "galv", (sx * W / 2, y, 0.16), (sx * W / 2, y, H + 0.12), 0.004, 4))
    # (a strap across the open front; a middle shelf)
    P.append(span("strap", "yellow", -W / 2, -Dp / 2 - 0.01, 1.0, W / 2, -Dp / 2 + 0.005, 1.04, 0.0))
    P.append(span("shelf", "galvDark", -W / 2 + 0.02, -Dp / 2 + 0.02, 0.98, W / 2 - 0.02, Dp / 2 - 0.02, 1.0, 0.0))
    # parcels: below the shelf and on it, sizes varied, a little askew, taped
    boxes = [
        (-0.19, -0.05, 0.16, 0.36, 0.42, 0.3, 0.05),
        (0.19, 0.02, 0.16, 0.34, 0.5, 0.36, -0.08),
        (-0.18, 0.08, 0.46, 0.34, 0.36, 0.26, -0.1),
        (0.17, -0.08, 0.52, 0.3, 0.3, 0.22, 0.12),
        (-0.15, -0.02, 1.0, 0.44, 0.5, 0.34, 0.06),
        (0.2, 0.05, 1.0, 0.3, 0.4, 0.28, -0.04),
        (0.18, 0.0, 1.28, 0.26, 0.3, 0.2, 0.15),
        (-0.1, 0.06, 1.34, 0.36, 0.34, 0.24, -0.12),
    ]
    for i, (x, y, z, w, d, h, rz) in enumerate(boxes):
        k = "kraft" if i % 3 else "kraftDark"
        P.append(block(f"box{i}", k, x, y, z + h / 2, w, d, h, 0.006, rz=rz))
        P.append(block(f"tape{i}", "tape", x, y, z + h + 0.001, w + 0.002, 0.05, 0.003, 0.0, rz=rz))
        if i % 2 == 0:
            P.append(block(f"lab{i}", "label", x + 0.05, y - d / 2 * math.cos(rz) - 0.002, z + h * 0.6, 0.12, 0.004, 0.08, 0.0, rz=rz))
    return join("cage", tag("cage", P))


def pallet_parts(prefix, z0=0.0, dx=0.0, dy=0.0, rz=0.0, dark=False, bevel=0.0):
    """An EUR pallet (1.2 × 0.8 × 0.144), its foot at z0 — its bottom boards, nine blocks, its stringers, five top boards."""
    P = []
    c, s = math.cos(rz), math.sin(rz)
    wood = "pineDark" if dark else "pine"

    def put(name, kind, x, y, z, w, d, h):
        P.append(block(f"{prefix}{name}", kind, dx + x * c - y * s, dy + x * s + y * c, z0 + z, w, d, h, bevel, rz=rz))

    for i, y in enumerate((-0.33, 0.0, 0.33)):
        put(f"bot{i}", wood, 0, y, 0.011, 1.2, 0.1 if i != 1 else 0.145, 0.022)
        for j, x in enumerate((-0.53, 0.0, 0.53)):
            put(f"blk{i}{j}", "pineDark" if not dark else "kraftDark", x, y, 0.061, 0.145 if j != 1 else 0.145, 0.1 if i != 1 else 0.145, 0.078)
    for j, x in enumerate((-0.53, 0.0, 0.53)):
        put(f"str{j}", wood, x, 0, 0.111, 0.145, 0.8, 0.022)
    for i, y in enumerate((-0.3275, -0.165, 0.0, 0.165, 0.3275)):
        put(f"top{i}", wood, 0, y, 0.133, 1.2, 0.145 if i in (0, 2, 4) else 0.1, 0.022)
    return P


def pallet():
    return join("pallet", pallet_parts("p", bevel=0.003))


def pallet_load():
    P = pallet_parts("p", dark=True)
    # cartons four high, three by two, under stretch wrap to most of their height; the top tier showing; corner boards
    # and a strap; a label
    for k in range(4):
        for i in range(3):
            for j in range(2):
                if k < 3:
                    continue
                x = -0.4 + i * 0.4
                y = -0.2 + j * 0.4
                P.append(block(f"top{i}{j}", "kraft" if (i + j) % 2 else "kraftDark", x, y, 0.144 + k * 0.3 + 0.15, 0.39, 0.39, 0.29, 0.006))
    P.append(block("wrapped", "kraft", 0, 0, 0.144 + 0.45, 1.19, 0.79, 0.9, 0.004))
    P.append(block("wrap", "wrap", 0, 0, 0.144 + 0.47, 1.22, 0.82, 0.98, 0.03))
    for sx in (-1, 1):
        for sy in (-1, 1):
            P.append(block(f"cb{sx}{sy}", "kraftDark", sx * 0.6, sy * 0.4, 0.144 + 0.62, 0.05, 0.05, 1.22, 0.004))
    P.append(block("strap", "navy", 0, 0, 0.144 + 1.215, 0.04, 0.84, 0.006, 0.0))
    P.append(block("strapF", "navy", 0, -0.42, 0.144 + 0.6, 0.04, 0.006, 1.22, 0.0))
    P.append(block("label", "label", 0.3, -0.43, 0.144 + 0.75, 0.2, 0.004, 0.14, 0.0))
    return join("palletload", tag("pl", P))


def pallet_stack():
    P = []
    offs = [(0.0, 0.0, 0.0), (0.02, -0.01, 0.02), (-0.015, 0.01, -0.015), (0.01, 0.02, 0.01), (-0.02, -0.015, 0.03), (0.015, 0.0, -0.02), (0.0, 0.015, 0.012), (-0.01, -0.01, -0.03)]
    for n, (dx, dy, rz) in enumerate(offs):
        P += pallet_parts(f"s{n}", z0=n * 0.144, dx=dx, dy=dy, rz=rz, dark=n % 3 == 1)
    return join("palletstack", tag("ps", P))


def dumpster():
    # a front-load dumpster: its body's back square, its front sloped in at the foot, two black lids, fork pockets,
    # castors, a lifting bar
    W, Dt, Db, H = 1.8, 1.1, 0.85, 1.15
    bm = bmesh.new()
    y0t, y0b, y1 = -Dt / 2, -Dt / 2 + (Dt - Db), Dt / 2
    pts = [(-W / 2, y0b, 0.12), (W / 2, y0b, 0.12), (W / 2, y1, 0.12), (-W / 2, y1, 0.12), (-W / 2, y0t, H), (W / 2, y0t, H), (W / 2, y1, H), (-W / 2, y1, H)]
    v = [bm.verts.new(p) for p in pts]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P = [obj_from(bm, "body", "binGreen", 0.02)]
    P.append(span("rim", "binGreen", -W / 2 - 0.03, -Dt / 2 - 0.03, H - 0.06, W / 2 + 0.03, Dt / 2 + 0.03, H + 0.02, 0.01))
    for i, x in enumerate((-W / 4, W / 4)):
        P.append(block(f"lid{i}", "black", x, -0.02, H + 0.05, W / 2 - 0.03, Dt + 0.06, 0.06, 0.02, rx=-0.05))
        P.append(rod(f"lidGrip{i}", "black", (x - 0.15, -Dt / 2 - 0.04, H + 0.04), (x + 0.15, -Dt / 2 - 0.04, H + 0.04), 0.015, 6))
    for sx in (-1, 1):
        P.append(span(f"pocket{sx}", "galvDark", sx * W / 2 - 0.06 * (sx < 0), -0.3, 0.55, sx * W / 2 + 0.06 * (sx > 0), 0.3, 0.72, 0.006))
        for sy in (-1, 1):
            x, y = sx * (W / 2 - 0.12), sy * (Dt / 2 - 0.16)
            P.append(span(f"leg{sx}{sy}", "galvDark", x - 0.04, y - 0.04, 0.06, x + 0.04, y + 0.04, 0.14, 0.004))
            P.append(disc(f"castor{sx}{sy}", "rubber", x, y, 0.05, 0.05, 0.035, axis="x", n=12))
    P.append(rod("bar", "galvDark", (-W / 2 + 0.1, y1 + 0.06, 0.95), (W / 2 - 0.1, y1 + 0.06, 0.95), 0.025, 8))
    # (a white stencilled band and a hazard stripe across its front)
    P.append(block("band", "white", 0, -Dt / 2 + 0.02, H - 0.22, W * 0.5, 0.006, 0.08, 0.0, rx=-math.atan2(Dt - Db, H - 0.12)))
    return join("dumpster", tag("dump", P))


def bench():
    P = []
    for sx in (-1, 1):
        x = sx * 0.65
        P.append(span(f"legF{sx}", "galvDark", x - 0.025, -0.25, 0.0, x + 0.025, -0.2, 0.44, 0.004))
        P.append(span(f"legB{sx}", "galvDark", x - 0.025, 0.15, 0.0, x + 0.025, 0.2, 0.85, 0.004))
        P.append(span(f"rail{sx}", "galvDark", x - 0.025, -0.27, 0.4, x + 0.025, 0.2, 0.44, 0.004))
        P.append(span(f"arm{sx}", "galvDark", x - 0.03, -0.27, 0.62, x + 0.03, 0.15, 0.65, 0.004))
        P.append(span(f"armPost{sx}", "galvDark", x - 0.02, -0.24, 0.44, x + 0.02, -0.2, 0.62, 0.003))
    for i in range(3):
        y = -0.22 + i * 0.13
        P.append(span(f"seat{i}", "wood", -0.8, y, 0.44, 0.8, y + 0.11, 0.48, 0.006))
    for i, z in enumerate((0.6, 0.74)):
        P.append(block(f"back{i}", "wood", 0, 0.205, z, 1.6, 0.03, 0.1, 0.006, rx=-0.12))
    # (the smokers' bin beside it)
    P.append(lathe("ashBin", "black", [(0.0, 0.0), (0.14, 0.0), (0.14, 0.02), (0.12, 0.05), (0.12, 0.75), (0.13, 0.78), (0.13, 0.82), (0.0, 0.82)], n=18, at=(1.02, -0.05)))
    P.append(lathe("ashTop", "galv", [(0.0, 0.82), (0.13, 0.82), (0.13, 0.86), (0.0, 0.86)], n=18, smooth=False, at=(1.02, -0.05)))
    return join("bench", tag("bench", P))


def tank():
    # a self-bunded diesel tank (2.6 × 1.2 × 1.6) facing the yard, its pump on its east end, its gear on top
    W, D, H = 2.6, 1.2, 1.6
    P = [block("tank", "tankGreen", -0.15, 0, 0.1 + H / 2, W, D, H, 0.05)]
    P.append(span("skid", "galvDark", -0.15 - W / 2 + 0.05, -D / 2 + 0.05, 0.0, -0.15 + W / 2 - 0.05, D / 2 - 0.05, 0.1, 0.006))
    P.append(block("bundLine", "tankGreen", -0.15, 0, 0.1 + H * 0.55, W + 0.02, D + 0.02, 0.04, 0.01))
    P.append(lathe("manhole", "tankGreen", [(0.0, 0.1 + H), (0.28, 0.1 + H), (0.28, 0.17 + H), (0.0, 0.17 + H)], n=24, smooth=False, at=(-0.7, 0.1)))
    P.append(rod("vent", "galv", (0.5, 0.3, 0.1 + H), (0.5, 0.3, 0.75 + H), 0.025, 8))
    P.append(lathe("ventCap", "galv", [(0.0, 0.72 + H), (0.06, 0.72 + H), (0.07, 0.78 + H), (0.0, 0.82 + H)], n=10, at=(0.5, 0.3)))
    P.append(block("fill", "black", 0.1, -0.25, 0.18 + H, 0.3, 0.25, 0.16, 0.01))
    P.append(disc("gauge", "white", -1.0, -D / 2 - 0.01, 1.35, 0.09, 0.02))
    P.append(disc("gaugeRim", "black", -1.0, -D / 2 - 0.004, 1.35, 0.1, 0.012))
    # (its hazard diamond and a white panel beside it on the front)
    P.append(block("diamond", "red", -0.25, -D / 2 - 0.004, 1.15, 0.28, 0.006, 0.28, 0.0, ry=math.pi / 4))
    P.append(block("diamondIn", "white", -0.25, -D / 2 - 0.008, 1.15, 0.24, 0.004, 0.24, 0.0, ry=math.pi / 4))
    P.append(block("panelW", "white", 0.45, -D / 2 - 0.004, 1.25, 0.5, 0.006, 0.22, 0.0))
    P.append(block("panelTxt", "black", 0.45, -D / 2 - 0.008, 1.25, 0.4, 0.004, 0.05, 0.0))
    # the pump: a cabinet on the east end, its display, the nozzle's holster and the hose in a loop
    px = -0.15 + W / 2 + 0.17
    P.append(span("pump", "white", px - 0.17, -0.3, 0.1, px + 0.17, 0.3, 1.35, 0.015))
    P.append(span("pumpTop", "navy", px - 0.19, -0.32, 1.35, px + 0.19, 0.32, 1.45, 0.01))
    P.append(span("display", "screen", px - 0.12, -0.305, 0.95, px + 0.12, -0.3, 1.15, 0.0))
    P.append(span("holster", "black", px - 0.06, -0.38, 0.7, px + 0.06, -0.3, 0.85, 0.006))
    P.append(rod("nozzle", "black", (px, -0.42, 0.85), (px, -0.38, 0.62), 0.02, 8))
    hose = [(px + 0.1, -0.3, 0.5), (px + 0.2, -0.45, 0.3), (px + 0.1, -0.55, 0.18), (px - 0.12, -0.5, 0.25), (px - 0.1, -0.4, 0.6), (px, -0.4, 0.62)]
    for i, (a, b) in enumerate(zip(hose, hose[1:])):
        P.append(rod(f"hose{i}", "black", a, b, 0.016, 8))
    return join("tank", tag("tank", P))


def bollard():
    P = [disc("plate", "galvDark", 0, 0, 0.01, 0.13, 0.02, axis="z", n=16)]
    P.append(lathe("pipe", "yellow", [(0.0, 0.0), (0.085, 0.0), (0.085, 1.02), (0.07, 1.07), (0.04, 1.095), (0.0, 1.1)], n=14))
    for i, z in enumerate((0.72, 0.88)):
        P.append(lathe(f"band{i}", "black" if i == 0 else "reflect", [(0.0, z), (0.087, z), (0.087, z + 0.07), (0.0, z + 0.07)], n=14, smooth=False))
    return join("bollard", tag("bol", P))


def cone():
    P = [span("base", "black", -0.19, -0.19, 0.0, 0.19, 0.19, 0.035, 0.01)]
    P.append(lathe("cone", "orange", [(0.0, 0.035), (0.15, 0.035), (0.03, 0.72), (0.0, 0.73)], n=20))
    P.append(lathe("bandA", "reflect", [(0.0, 0.42), (0.086, 0.42), (0.074, 0.49), (0.0, 0.49)], n=20, smooth=False))
    P.append(lathe("bandB", "reflect", [(0.0, 0.28), (0.11, 0.28), (0.101, 0.33), (0.0, 0.33)], n=20, smooth=False))
    return join("cone", tag("cone", P))


def wheelstop():
    P = [block("stop", "concrete", 0, 0, 0.055, 1.8, 0.16, 0.11, 0.025)]
    for i, x in enumerate((-0.55, 0.0, 0.55)):
        P.append(block(f"paint{i}", "yellow", x, -0.04, 0.111, 0.3, 0.09, 0.004, 0.0))
    for i, x in enumerate((-0.7, 0.7)):
        P.append(disc(f"pin{i}", "galvDark", x, 0, 0.112, 0.022, 0.006, axis="z", n=10))
    return join("wheelstop", tag("ws", P))


def flood_pole():
    P = [lathe("footing", "concrete", [(0.0, 0.0), (0.32, 0.0), (0.3, 0.25), (0.0, 0.25)], n=16)]
    P.append(span("basePlate", "galvDark", -0.17, -0.17, 0.25, 0.17, 0.17, 0.28, 0.004))
    for sx in (-1, 1):
        for sy in (-1, 1):
            P.append(rod(f"nut{sx}{sy}", "galvDark", (sx * 0.12, sy * 0.12, 0.28), (sx * 0.12, sy * 0.12, 0.32), 0.015, 6))
    P.append(lathe("pole", "galv", [(0.0, 0.28), (0.11, 0.28), (0.065, 8.0), (0.0, 8.0)], n=16))
    P.append(span("cableBox", "galvDark", -0.08, -0.17, 0.9, 0.08, -0.1, 1.25, 0.004))
    # the crossarm across its front, two heads below it aimed out and down
    P.append(span("cross", "galvDark", -0.75, -0.06, 7.9, 0.75, 0.06, 8.02, 0.004))
    for sx in (-1, 1):
        x = sx * 0.55
        P.append(span(f"yoke{sx}", "galvDark", x - 0.02, -0.04, 7.62, x + 0.02, 0.04, 7.9, 0.002))
        h = block(f"head{sx}", "galvDark", x, -0.12, 7.6, 0.46, 0.14, 0.36, 0.015, rx=0.75)
        P.append(h)
        P.append(block(f"face{sx}", "glow", x, -0.195, 7.545, 0.4, 0.008, 0.3, 0.0, rx=0.75))
    return join("flood", tag("fl", P))


def pylon():
    P = [span("plinth", "concrete", -0.95, -0.25, 0.0, 0.95, 0.25, 0.45, 0.02)]
    for sx in (-1, 1):
        P.append(span(f"leg{sx}", "galvDark", sx * 0.7 - 0.08, -0.08, 0.45, sx * 0.7 + 0.08, 0.08, 2.85, 0.006))
    P.append(span("cabinet", "navy", -1.0, -0.2, 2.8, 1.0, 0.2, 5.3, 0.012))
    for sy in (-1, 1):
        P.append(span(f"face{sy}", "face", -0.93, sy * 0.2 - 0.003, 2.87, 0.93, sy * 0.2 + 0.003, 5.23, 0.0))
    P.append(span("cap", "alu", -1.04, -0.24, 5.3, 1.04, 0.24, 5.38, 0.006))
    P.append(span("trim", "alu", -1.02, -0.22, 2.76, 1.02, 0.22, 2.8, 0.004))
    return join("pylon", tag("py", P))


def gate():
    # the sliding gate's leaf: 5 × 1.9, a galvanised frame, its chain-link (UVs 0–1: the client repeats it), a
    # diagonal brace, its two wheels on a bottom track
    L, H = 5.0, 1.9  # (shared depots.ts DEPOT_GATE: the fence's corner to the gateway)
    P = []
    for i, z in enumerate((0.12, H)):
        P.append(rod(f"rail{i}", "galv", (-L / 2, 0, z), (L / 2, 0, z), 0.024, 8))
    for i, x in enumerate((-L / 2, 0.0, L / 2)):
        P.append(rod(f"post{i}", "galv", (x, 0, 0.12), (x, 0, H), 0.024, 8))
    P.append(rod("brace", "galv", (-L / 2, 0, 0.14), (0.0, 0, H - 0.02), 0.012, 6))
    P.append(quad("mesh", "chainlink", -L / 2, L / 2, 0.12, H, 0.0))
    for i, x in enumerate((-L / 2 + 0.4, L / 2 - 0.4)):
        P.append(disc(f"wheel{i}", "galvDark", x, 0, 0.07, 0.07, 0.04, axis="y", n=14))
    return join("gate", tag("gate", P))


bpy.ops.wm.read_factory_settings(use_empty=True)
made = [
    annex(),
    board(),
    dock("dockdoor", 3.0, 3.6, True, 4.62),
    dock("dockframe", 3.6, 4.3, False, 4.85),
    roll_cage(),
    pallet(),
    pallet_load(),
    pallet_stack(),
    dumpster(),
    bench(),
    tank(),
    bollard(),
    cone(),
    wheelstop(),
    flood_pole(),
    pylon(),
    gate(),
]
for o in list(bpy.context.scene.objects):
    if o not in made:
        bpy.data.objects.remove(o)
for o in bpy.context.scene.objects:
    o.select_set(o in made)
path = os.path.join(OUT, "depot.glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
)
print(f"wrote {path} ({os.path.getsize(path)} bytes)")
