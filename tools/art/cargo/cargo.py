# Plan 151, phase 6 (F7a) — Transport's loads in the life look: the kraft parcel, the slatted crate, the milk churn, the
# hay bale, a strapped bundle of timber, the tool chest, a stack of pizza boxes, the paper food bag and the hand trolley,
# written as one .glb (apps/client/public/life/cargo.glb), a root node each named by its cargo kind (shared
# transport.ts CargoKind) and `trolley`. tp/view.ts lifeCargo clones a root into the hands; tp/cargo3d.ts adoptLife
# merges each into one vertex-coloured mesh for the bed's boxes, the piles and the loads on others' vehicles — its own
# procedural boxes stay as the fallback (drawn till this loads) and the far model. Jolt's sizes (CARGO_SIZE) unchanged:
# each model fits its box.
#
# Each one's origin is its bottom's middle; its width along Blender's x, its depth along y, its height up z (glTF y-up:
# three's x across, y up, z its depth — cargo3d's frame). The trolley's origin is between its wheels on the ground, its
# toe ahead toward Blender's −y (three's +z). Bevels applied; flat PBR colours (the client merges them to vertices).
#
#   blender -b --factory-startup -P tools/art/cargo/cargo.py -- [--out DIR]
import math
import os
import sys

import bmesh
import bpy

ROOT = os.path.join(os.path.dirname(__file__), "../../..")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(ROOT, "apps/client/public/life")
os.makedirs(OUT, exist_ok=True)

# base colour (linear), metal, roughness
FLAT = {
    "kraft": ((0.42, 0.26, 0.12), 0.0, 0.85),
    "kraftDark": ((0.3, 0.18, 0.08), 0.0, 0.85),
    "tape": ((0.62, 0.52, 0.34), 0.0, 0.35),
    "label": ((0.82, 0.8, 0.74), 0.0, 0.7),
    "ink": ((0.03, 0.03, 0.035), 0.0, 0.6),
    "pine": ((0.48, 0.3, 0.14), 0.0, 0.75),
    "pineDark": ((0.32, 0.19, 0.08), 0.0, 0.8),
    "galv": ((0.55, 0.57, 0.58), 0.9, 0.38),
    "galvDark": ((0.25, 0.26, 0.27), 0.9, 0.45),
    "straw": ((0.52, 0.36, 0.1), 0.0, 0.95),
    "strawDark": ((0.36, 0.24, 0.07), 0.0, 0.95),
    "twine": ((0.5, 0.36, 0.17), 0.0, 0.9),
    "plank": ((0.5, 0.32, 0.15), 0.0, 0.75),
    "plankEnd": ((0.78, 0.6, 0.38), 0.0, 0.8),
    "strap": ((0.05, 0.12, 0.35), 0.2, 0.5),
    "red": ((0.42, 0.03, 0.02), 0.3, 0.42),
    "steel": ((0.3, 0.31, 0.33), 0.9, 0.35),
    "black": ((0.02, 0.02, 0.022), 0.0, 0.6),
    "card": ((0.75, 0.66, 0.5), 0.0, 0.85),
    "printRed": ((0.5, 0.04, 0.03), 0.0, 0.6),
    "paper": ((0.5, 0.36, 0.2), 0.0, 0.9),
    "rubber": ((0.015, 0.015, 0.015), 0.0, 0.85),
    "blue": ((0.06, 0.16, 0.32), 0.6, 0.4),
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


def obj_from(bm, name, kind, bevel=0.0, segs=2, smooth=False):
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


def block(name, kind, cx, cy, cz, w, d, h, bevel=0.004, rz=0.0):
    """A box `w` wide (x), `d` deep (y), `h` high (z), its middle at (cx, cy, cz), turned rz about z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    c, s = math.cos(rz), math.sin(rz)
    for v in bm.verts:
        x, y = v.co.x * w, v.co.y * d
        v.co.x = cx + x * c - y * s
        v.co.y = cy + x * s + y * c
        v.co.z = cz + v.co.z * h
    return obj_from(bm, name, kind, bevel)


def lathe(name, kind, prof, n=24, bevel=0.0, smooth=True):
    """Turned round z from a profile [(r, z)…], bottom to top, capped."""
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        rings.append([bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)) for a in (i / n * math.tau for i in range(n))])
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
    # (made along z, centred: turned onto the line, moved to its middle)
    up = (0.0, 0.0, 1.0)
    d = (dx / L, dy / L, dz / L)
    from mathutils import Vector

    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = Vector(up).rotation_difference(Vector(d))
    ob.location = ((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    return ob


def ring(name, kind, cx, cy, cz, R, r, axis="x", n=20, m=8):
    """A torus (a tyre) about the axis named, its middle at (cx, cy, cz)."""
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=n, minor_segments=m)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(mat(kind))
    for p in ob.data.polygons:
        p.use_smooth = True
    if axis == "x":
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "y":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = (cx, cy, cz)
    return ob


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


# ── the loads (cargo3d.ts CARGO_SIZE: width, height, depth) ──


def parcel():
    w, h, d = 0.4, 0.3, 0.3
    parts = [
        block("box", "kraft", 0, 0, h / 2, w, d, h, 0.006),
        # (its flaps' seam across the top, taped; the tape down both ends)
        block("tapeTop", "tape", 0, 0, h + 0.0008, w + 0.002, 0.055, 0.0025, 0.0006),
        block("tapeL", "tape", -w / 2 - 0.0008, 0, h - 0.06, 0.0025, 0.055, 0.12, 0.0006),
        block("tapeR", "tape", w / 2 + 0.0008, 0, h - 0.06, 0.0025, 0.055, 0.12, 0.0006),
        block("seam", "kraftDark", 0, 0, h + 0.0004, w - 0.01, 0.004, 0.0016, 0.0),
        # (the address label on top, its bar code)
        block("label", "label", 0.09, 0.075, h + 0.0012, 0.13, 0.085, 0.002, 0.0006),
        block("code", "ink", 0.09, 0.055, h + 0.0024, 0.09, 0.018, 0.0012, 0.0),
        block("line1", "ink", 0.075, 0.09, h + 0.0024, 0.07, 0.006, 0.0012, 0.0),
        block("line2", "ink", 0.065, 0.104, h + 0.0024, 0.05, 0.006, 0.0012, 0.0),
    ]
    return join("parcel", parts)


def crate():
    w, h, d = 0.6, 0.4, 0.42
    parts = []
    # (four corner posts, then slats round the sides with gaps, a slatted top; a base inside)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(block(f"post{sx}{sy}", "pineDark", sx * (w / 2 - 0.025), sy * (d / 2 - 0.025), h / 2, 0.05, 0.05, h, 0.004))
    for k, z in enumerate((0.06, 0.2, 0.34)):
        for sy in (-1, 1):
            parts.append(block(f"slatF{k}{sy}", "pine", 0, sy * (d / 2 - 0.009), z, w - 0.02, 0.018, 0.1, 0.003))
        for sx in (-1, 1):
            parts.append(block(f"slatS{k}{sx}", "pine", sx * (w / 2 - 0.009), 0, z, 0.018, d - 0.02, 0.1, 0.003))
    for k in range(4):
        y = -d / 2 + 0.06 + k * (d - 0.12) / 3
        parts.append(block(f"top{k}", "pine", 0, y, h - 0.009, w - 0.01, 0.085, 0.018, 0.003))
    parts.append(block("base", "pineDark", 0, 0, 0.012, w - 0.04, d - 0.04, 0.024, 0.002))
    # (a stencilled mark on one side)
    parts.append(block("mark", "ink", 0, -d / 2 - 0.0005, 0.2, 0.16, 0.002, 0.05, 0.0))
    return join("crate", parts)


def milk():
    # a churn: a belly, shoulders in to a neck, a lid with a rim; two handles at the shoulder
    prof = [
        (0.0, 0.0),
        (0.15, 0.0),
        (0.16, 0.012),
        (0.165, 0.03),
        (0.165, 0.33),
        (0.16, 0.36),
        (0.12, 0.43),
        (0.095, 0.47),
        (0.09, 0.52),
        (0.1, 0.53),
        (0.105, 0.545),
        (0.1, 0.56),
        (0.07, 0.575),
        (0.03, 0.585),
        (0.0, 0.587),
    ]
    parts = [lathe("churn", "galv", prof, n=28)]
    # (its rolled foot and a band round the belly, a shade darker)
    parts.append(lathe("foot", "galvDark", [(0.0, 0.0), (0.168, 0.0), (0.17, 0.02), (0.0, 0.02)], n=28, smooth=False))
    parts.append(lathe("band", "galvDark", [(0.0, 0.2), (0.169, 0.2), (0.169, 0.225), (0.0, 0.225)], n=28, smooth=False))
    for sx in (-1, 1):
        parts.append(rod(f"handle{sx}", "galvDark", (sx * 0.12, -0.035, 0.43), (sx * 0.17, -0.035, 0.47), 0.008))
        parts.append(rod(f"handleB{sx}", "galvDark", (sx * 0.12, 0.035, 0.43), (sx * 0.17, 0.035, 0.47), 0.008))
        parts.append(rod(f"grip{sx}", "galvDark", (sx * 0.17, -0.04, 0.47), (sx * 0.17, 0.04, 0.47), 0.01))
    # (the lid's knob)
    parts.append(lathe("knob", "galvDark", [(0.0, 0.58), (0.025, 0.58), (0.025, 0.6), (0.0, 0.6)], n=12))
    return join("milk", parts)


def hay():
    w, h, d = 0.8, 0.42, 0.45
    parts = [block("bale", "straw", 0, 0, h / 2, w, d, h, 0.05)]
    # (cut ends shaggier: a darker, slightly proud slab each end; the strands' grain as thin ridges along the top)
    for sx in (-1, 1):
        parts.append(block(f"end{sx}", "strawDark", sx * (w / 2 - 0.006), 0, h / 2, 0.02, d - 0.03, h - 0.03, 0.01))
    for k in range(7):
        y = -d / 2 + 0.05 + k * (d - 0.1) / 6
        parts.append(block(f"grain{k}", "strawDark", 0, y, h + 0.002, w - 0.12, 0.012, 0.006, 0.002))
    # (two twine bands round its length)
    for sx in (-1, 1):
        x = sx * 0.2
        parts.append(block(f"twT{sx}", "twine", x, 0, h + 0.004, 0.012, d - 0.02, 0.006, 0.0))
        parts.append(block(f"twB{sx}", "twine", x, 0, -0.001, 0.012, d - 0.02, 0.004, 0.0))
        for sy in (-1, 1):
            parts.append(block(f"twS{sx}{sy}", "twine", x, sy * (d / 2 + 0.003), h / 2, 0.012, 0.006, h - 0.02, 0.0))
    return join("hay", parts)


def timber():
    # four planks, two by two, a blue strap round them near each end; 0.36 wide, 0.15 high, 1.4 long (its depth)
    w, h, d = 0.36, 0.15, 1.4
    parts = []
    pw, ph = w / 2 - 0.004, h / 2 - 0.003
    for i, sx in enumerate((-1, 1)):
        for j, z in enumerate((ph / 2, ph * 1.5 + 0.004)):
            L = d - (0.03 if (i + j) % 2 else 0.0)
            parts.append(block(f"plank{i}{j}", "plank", sx * (pw / 2 + 0.002), 0, z, pw, L, ph, 0.004))
            for sy in (-1, 1):
                parts.append(block(f"end{i}{j}{sy}", "plankEnd", sx * (pw / 2 + 0.002), sy * (L / 2 + 0.0008), z, pw - 0.01, 0.002, ph - 0.008, 0.0))
    for sy in (-1, 1):
        y = sy * 0.45
        parts.append(block(f"strapT{sy}", "strap", 0, y, h + 0.002, w + 0.006, 0.03, 0.003, 0.0))
        parts.append(block(f"strapB{sy}", "strap", 0, y, -0.0005, w + 0.006, 0.03, 0.002, 0.0))
        for sx in (-1, 1):
            parts.append(block(f"strapS{sy}{sx}", "strap", sx * (w / 2 + 0.002), y, h / 2, 0.003, 0.03, h, 0.0))
        parts.append(block(f"buckle{sy}", "steel", 0, y, h + 0.005, 0.03, 0.036, 0.006, 0.001))
    return join("timber", parts)


def tools():
    # a red steel tool chest: its body, the lid's seam, two drawer lines, a folding handle on top, two latches
    w, h, d = 0.6, 0.32, 0.3
    parts = [
        block("body", "red", 0, 0, h / 2, w, d, h, 0.012),
        block("seam", "black", 0, -d / 2 - 0.0005, h - 0.07, w - 0.02, 0.002, 0.004, 0.0),
        block("drawer1", "black", 0, -d / 2 - 0.0005, h * 0.45, w - 0.04, 0.002, 0.003, 0.0),
        block("drawer2", "black", 0, -d / 2 - 0.0005, h * 0.22, w - 0.04, 0.002, 0.003, 0.0),
    ]
    for k, z in enumerate((h * 0.335, h * 0.105)):
        parts.append(block(f"pull{k}", "steel", 0, -d / 2 - 0.006, z, 0.14, 0.012, 0.014, 0.003))
    for sx in (-1, 1):
        parts.append(block(f"latch{sx}", "steel", sx * 0.22, -d / 2 - 0.004, h - 0.075, 0.04, 0.008, 0.05, 0.002))
        parts.append(block(f"post{sx}", "steel", sx * 0.13, 0, h + 0.012, 0.016, 0.03, 0.024, 0.003))
    parts.append(rod("handle", "black", (-0.13, 0, h + 0.03), (0.13, 0, h + 0.03), 0.011))
    return join("tools", parts)


def pizza():
    # three boxes, a hair off square on each other; the top one's printed circle
    w, d, bh = 0.36, 0.36, 0.045
    parts = []
    for i in range(3):
        rz = (-0.03, 0.025, -0.01)[i]
        z = bh / 2 + i * (bh + 0.004)
        parts.append(block(f"box{i}", "card", 0, 0, z, w, d, bh, 0.003, rz))
        parts.append(block(f"lip{i}", "kraftDark", 0, -d / 2 * math.cos(rz) - 0.0005, z + bh * 0.25, w - 0.01, 0.002, 0.004, 0.0, rz))
    top = 3 * bh + 2 * 0.004
    parts.append(lathe("logo", "printRed", [(0.0, top), (0.1, top), (0.1, top + 0.0015), (0.0, top + 0.0015)], n=24, smooth=False))
    parts.append(lathe("logoIn", "card", [(0.0, top + 0.0015), (0.075, top + 0.0015), (0.075, top + 0.0025), (0.0, top + 0.0025)], n=24, smooth=False))
    return join("pizza", parts)


def bag():
    # a paper food bag: a little tapered, its top rolled over, a shop's red band, two twisted paper handles
    w, h, d = 0.28, 0.32, 0.16
    bm = bmesh.new()
    rings = []
    for z, k in ((0.0, 1.0), (h * 0.86, 0.94)):
        hw, hd = w / 2 * k, d / 2 * k
        rings.append([bm.verts.new(p) for p in ((-hw, -hd, z), (hw, -hd, z), (hw, hd, z), (-hw, hd, z))])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[1])
    parts = [obj_from(bm, "body", "paper", 0.004)]
    parts.append(block("roll", "kraftDark", 0, 0, h * 0.88, w * 0.95, d * 0.97, 0.035, 0.012))
    parts.append(block("band", "printRed", 0, 0, h * 0.62, w * 0.965, d * 0.965, 0.06, 0.002))
    for sy in (-1, 1):
        parts.append(rod(f"hA{sy}", "paper", (-0.05, sy * 0.05, h * 0.9), (-0.035, sy * 0.05, h + 0.04), 0.006))
        parts.append(rod(f"hB{sy}", "paper", (0.05, sy * 0.05, h * 0.9), (0.035, sy * 0.05, h + 0.04), 0.006))
        parts.append(rod(f"hT{sy}", "paper", (-0.035, sy * 0.05, h + 0.04), (0.035, sy * 0.05, h + 0.04), 0.006))
    return join("bag", parts)


def trolley():
    # a hand truck stood up: two uprights (x ±0.2) up to a handle loop, cross bars, the toe plate out ahead (−y), two
    # wheels on an axle a little behind (+y), their hubs and tyres
    parts = []
    for sx in (-1, 1):
        parts.append(rod(f"up{sx}", "blue", (sx * 0.2, 0.02, 0.06), (sx * 0.2, 0.02, 1.1), 0.014))
        parts.append(rod(f"bend{sx}", "blue", (sx * 0.2, 0.02, 1.1), (sx * 0.17, 0.04, 1.16), 0.014))
        # (the rubber grips at the top)
        parts.append(rod(f"grip{sx}", "rubber", (sx * 0.17, 0.04, 1.16), (sx * 0.06, 0.04, 1.16), 0.017))
        # (the wheel: a tyre round x, its hub)
        parts.append(ring(f"tyre{sx}", "rubber", sx * 0.26, 0.04, 0.1, 0.082, 0.024, axis="x", n=24, m=10))
        parts.append(rod(f"hub{sx}", "steel", (sx * 0.235, 0.04, 0.1), (sx * 0.285, 0.04, 0.1), 0.05, n=16))
        parts.append(block(f"bracket{sx}", "blue", sx * 0.2, 0.035, 0.1, 0.02, 0.04, 0.09, 0.003))
    parts.append(rod("handleBar", "rubber", (-0.06, 0.04, 1.16), (0.06, 0.04, 1.16), 0.017))
    for z in (0.35, 0.65, 0.9):
        parts.append(rod(f"cross{z}", "blue", (-0.2, 0.02, z), (0.2, 0.02, z), 0.009))
    parts.append(rod("axle", "steel", (-0.3, 0.04, 0.1), (0.3, 0.04, 0.1), 0.012))
    parts.append(block("toe", "steel", 0, -0.1, 0.008, 0.44, 0.22, 0.016, 0.003))
    parts.append(block("toeLip", "steel", 0, -0.205, 0.02, 0.44, 0.012, 0.03, 0.002))
    parts.append(block("toeFoot", "blue", 0, 0.01, 0.04, 0.42, 0.03, 0.06, 0.003))
    return join("trolley", parts)


bpy.ops.wm.read_factory_settings(use_empty=True)
made = [parcel(), crate(), milk(), hay(), timber(), tools(), pizza(), bag(), trolley()]
for o in list(bpy.context.scene.objects):
    if o not in made:
        bpy.data.objects.remove(o)
for o in bpy.context.scene.objects:
    o.select_set(o in made)
path = os.path.join(OUT, "cargo.glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
)
print(f"wrote {path} ({os.path.getsize(path)} bytes)")
