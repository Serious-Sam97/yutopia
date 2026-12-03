# Plan 154, phase 4 — the builder's tools in the life look: the felling axe, the claw hammer and the sledgehammer,
# written as one .glb (apps/client/public/life/tools/tools.glb), a root node each — `axe`, `hammer`, `sledge` — that
# tp/view.ts lifeTool clones into the hand (tp/tools3d.ts toolModel stays the fallback, drawn till this loads).
#
# Each tool's origin is where the right hand grips it; its handle runs up Blender's +z to its head, the head's face
# (the axe's edge, a hammer's striking face) toward Blender's −y. glTF is y-up: that comes out as three's +y up the
# handle and +z the face — tools3d.ts's frame. Bevels applied; the handle's wood a warm ash with a darker, oiled end;
# the steel forged dark with its edge and faces ground bright (worn where it strikes); the sledge's grip rubber.
#
#   blender -b --factory-startup -P tools/art/tools/build_tools.py -- [--out DIR]
import math
import os
import sys

import bmesh
import bpy

ROOT = os.path.join(os.path.dirname(__file__), "../../..")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(ROOT, "apps/client/public/life/tools")
os.makedirs(OUT, exist_ok=True)

# base colour (linear), metal, roughness
FLAT = {
    "ash": ((0.42, 0.25, 0.12), 0.0, 0.55),
    "oiled": ((0.2, 0.1, 0.045), 0.0, 0.42),
    "forged": ((0.05, 0.052, 0.056), 0.85, 0.5),
    "bright": ((0.6, 0.61, 0.62), 1.0, 0.22),
    "rubber": ((0.015, 0.015, 0.015), 0.0, 0.85),
    "paint": ((0.45, 0.06, 0.03), 0.0, 0.5),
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


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj_from(bm, name, kind, bevel=0.0, segs=2):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat(kind))
    for p in me.polygons:
        p.use_smooth = True
    if bevel > 0:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = segs
        b.limit_method = "ANGLE"
        b.angle_limit = math.radians(40)
    return ob


def tube(name, kind, z0, z1, r0, r1, sx=1.0, n=12, cap=True):
    """A tapered round (or oval: sx) rod along z."""
    bm = bmesh.new()
    rings = []
    for z, r in ((z0, r0), (z1, r1)):
        ring = [bm.verts.new((math.cos(a) * r * sx, math.sin(a) * r, z)) for a in (i / n * math.tau for i in range(n))]
        rings.append(ring)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[1])
    return obj_from(bm, name, kind)


def block(name, kind, cx, cy, cz, w, d, h, bevel=0.004):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = cx + v.co.x * w
        v.co.y = cy + v.co.y * d
        v.co.z = cz + v.co.z * h
    return obj_from(bm, name, kind, bevel)


def loft(name, kind, sections, bevel=0.003):
    """A solid through rectangles across y: each (y, half-width x, z bottom, z top)."""
    bm = bmesh.new()
    rings = []
    for y, hx, zb, zt in sections:
        rings.append([bm.verts.new(p) for p in ((-hx, y, zb), (hx, y, zb), (hx, y, zt), (-hx, y, zt))])
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from(bm, name, kind, bevel)


def join(name, parts):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for p in parts:
        bpy.context.view_layer.objects.active = p
        for m in p.modifiers:
            bpy.ops.object.modifier_apply(modifier=m.name)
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


def axe():
    L = 0.74
    parts = [
        # the haft: oval, swelled at the end the hands hold, a knob
        tube("haft", "ash", -0.06, L + 0.03, 0.02, 0.016, sx=0.78, n=14),
        tube("end", "oiled", -0.085, 0.06, 0.023, 0.021, sx=0.8, n=14),
        # the head: its eye round the haft, a short poll behind (+y), the cheeks flaring out ahead (−y) to the edge
        block("eye", "forged", 0, 0.0, L - 0.03, 0.05, 0.06, 0.1),
        block("poll", "forged", 0, 0.045, L - 0.03, 0.042, 0.035, 0.06),
        loft(
            "cheeks",
            "forged",
            [
                (-0.028, 0.022, L - 0.08, L + 0.02),
                (-0.09, 0.01, L - 0.1, L + 0.03),
                (-0.13, 0.005, L - 0.115, L + 0.045),
            ],
        ),
        # (its edge, ground bright)
        loft("edge", "bright", [(-0.13, 0.0052, L - 0.115, L + 0.045), (-0.152, 0.0012, L - 0.12, L + 0.05)], 0.0008),
    ]
    return join("axe", parts)


def hammer():
    L = 0.3
    parts = [
        tube("handle", "ash", -0.05, L + 0.01, 0.016, 0.012, sx=0.75, n=12),
        tube("grip", "oiled", -0.055, 0.07, 0.0175, 0.016, sx=0.78, n=12),
        # the head across the top: its neck, the round face ahead (−y), the claw curling behind and down
        block("neck", "forged", 0, -0.01, L - 0.01, 0.03, 0.07, 0.032),
    ]
    face = tube("face", "bright", -0.0, 0.0, 0.019, 0.019, n=16)
    # (a short round along −y: made along z, turned)
    bpy.data.objects.remove(face)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.018, radius2=0.019, depth=0.035)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        v.co.x, v.co.y, v.co.z = x, -0.06 + z, L - 0.01 + y
    parts.append(obj_from(bm, "face", "bright", 0.002))
    claw = []
    for k in range(5):
        t = k / 4
        a = t * 1.1
        claw.append((0.03 + 0.07 * math.sin(a) / 1.0, 0.014 - 0.004 * t, L - 0.0 - 0.06 * (1 - math.cos(a)), L + 0.012 - 0.06 * (1 - math.cos(a))))
    parts.append(loft("claw", "forged", [(y, hx, zb, zt) for (y, hx, zb, zt) in claw], 0.002))
    # (its split: two prongs, the gap a thin bright line)
    parts.append(block("split", "bright", 0, 0.085, L - 0.035, 0.004, 0.03, 0.02, 0.0005))
    return join("hammer", parts)


def sledge():
    L = 0.84
    parts = [
        tube("handle", "ash", -0.06, L - 0.02, 0.021, 0.018, sx=0.8, n=14),
        tube("grip", "rubber", -0.09, 0.07, 0.024, 0.023, sx=0.82, n=14),
        # the head: a heavy block across the handle's top, a bright face at each end, a painted band
        block("head", "forged", 0, 0, L, 0.075, 0.2, 0.075, 0.006),
        block("faceA", "bright", 0, -0.107, L, 0.08, 0.016, 0.08, 0.005),
        block("faceB", "bright", 0, 0.107, L, 0.08, 0.016, 0.08, 0.005),
        block("band", "paint", 0, 0, L, 0.077, 0.05, 0.077, 0.002),
    ]
    return join("sledge", parts)


clear()
made = [axe(), hammer(), sledge()]
# (side by side in the file; each its own root, at its grip — the client clones a root by its name)
for o in bpy.context.scene.objects:
    o.select_set(o in made)
path = os.path.join(OUT, "tools.glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
)
print(f"wrote {path} ({os.path.getsize(path)} bytes)")
