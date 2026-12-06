# Plan 155 phase 2 (F3b) — the detective's clues as things, made in Blender by script, in the life look (bevelled, colour
# baked into COLOR_0, one white material; true size in metres, resting on y=0, meshopt on). One GLB, one named node a
# prop (cases.ts `prop`); apps/client/src/world/tp/case3d.ts loads it lazily while I've a case and clones the node a clue
# names. The flat ones (tracks, a wet trail, a dog's prints, the line of ash) are decals drawn there, not here.
#
#   scarf glove phone keys hat     what the taken dropped (the "who" clue)
#   post                           a fence post with a board: the handprints / a clean print / a hand stamp on it
#   bark scale rag ash bulb        the creatures' marks and trails (birch splinters, wing scales, a wet rag and pondweed,
#                                  a heap of black ash, a street lamp's bulb, blown)
#   page                           the torn page with the rhyme
#   cigarette bottle receipt       the red herrings
#
#   blender -b --factory-startup -P tools/art/clues/build_clues.py
#
# Output: apps/client/public/life/clues/clues.glb and manifest.json.
import bpy
import bmesh
import json
import math
import os
import random

import numpy as np
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
OUT = os.path.join(ROOT, "apps/client/public/life/clues")


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def activate(o):
    bpy.context.view_layer.update()
    for x in bpy.context.scene.objects:
        x.select_set(False)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)


MAT = None


def material():
    global MAT
    if MAT is None:
        MAT = bpy.data.materials.new("clue")
        MAT.use_nodes = True
        b = MAT.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (1, 1, 1, 1)
        b.inputs["Roughness"].default_value = 0.8
    return MAT


# ---------------------------------------------------------------- parts: a bmesh primitive, shaped, coloured per vertex
class Part:
    def __init__(self, bm, color):
        self.bm = bm
        self.color = color  # (vertex co) -> rgb


def cube(size, color, at=(0, 0, 0), rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return Part(bm, color)


def cyl(r1, r2, h, color, at=(0, 0, 0), seg=12, rot=None, caps=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
    if rot:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return Part(bm, color)


def ball(r, color, at=(0, 0, 0), scale=(1, 1, 1), seg=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return Part(bm, color)


def torus(R, r, color, at=(0, 0, 0), rot=None, seg=16, ring=6):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = i / seg * math.tau
        row = []
        for j in range(ring):
            b = j / ring * math.tau
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        verts.append(row)
    for i in range(seg):
        for j in range(ring):
            bm.faces.new((verts[i][j], verts[(i + 1) % seg][j], verts[(i + 1) % seg][(j + 1) % ring], verts[i][(j + 1) % ring]))
    if rot:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return Part(bm, color)


def sheet(w, d, color, nx=8, ny=8, bend=None, at=(0, 0, 0), thick=0.0015):
    """A thin sheet (paper, cloth) on the XY plane, bent by bend(x, y) -> z, given a thickness"""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=0.5)
    bmesh.ops.scale(bm, vec=Vector((w, d, 1)), verts=bm.verts)
    if bend:
        for v in bm.verts:
            v.co.z += bend(v.co.x, v.co.y)
    r = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    vs = [e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector((0, 0, thick)), verts=vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return Part(bm, color)


def flat(c):
    c = hexc(c) if isinstance(c, str) else np.asarray(c)
    return lambda p: c


def grain(a, b, s=30.0, axis=None):
    """Two colours mixed by noise (or by stripes along an axis)"""
    A, B = hexc(a), hexc(b)

    def f(p):
        if axis is not None:
            t = 0.5 + 0.5 * math.sin(p[axis] * s)
        else:
            t = 0.5 + 0.5 * noise.noise(Vector(p) * s)
        return A + (B - A) * max(0.0, min(1.0, t))

    return f


def build(name, parts, bevel=0.0, smooth=True, noise_amp=0.0):
    """Parts → one object at the origin (z up in Blender: y up in the GLB), coloured, bevelled"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    cols = []
    for part in parts:
        tmp = bpy.data.meshes.new("tmp")
        part.bm.to_mesh(tmp)
        part.bm.free()
        off = len(bm.verts)
        bm.from_mesh(tmp)
        bm.verts.ensure_lookup_table()
        for v in bm.verts[off:]:
            cols.append(part.color(tuple(v.co)))
        bpy.data.meshes.remove(tmp)
    if noise_amp:
        for v in bm.verts:
            v.co += Vector((noise.noise(v.co * 40), noise.noise(v.co * 40 + Vector((5, 0, 0))), noise.noise(v.co * 40 + Vector((0, 9, 0))))) * noise_amp
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(material())
    # colours: a vertex attribute while the modifiers run, then corners
    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.ones((len(cols), 4))
    rgba[:, :3] = np.clip(np.asarray(cols), 0, 1)
    attr.data.foreach_set("color_srgb", rgba.ravel())
    me.color_attributes.active_color = attr
    if bevel:
        md = o.modifiers.new("bev", "BEVEL")
        md.width = bevel
        md.segments = 2
        md.limit_method = "ANGLE"
        md.harden_normals = False
        activate(o)
        bpy.ops.object.modifier_apply(modifier=md.name)
    # point → corner, bytes
    me = o.data
    pt = me.color_attributes["Col"]
    vc = np.empty(len(me.vertices) * 4)
    pt.data.foreach_get("color_srgb", vc)
    vc = vc.reshape(-1, 4)
    vi = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", vi)
    me.color_attributes.remove(pt)
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    ca.data.foreach_set("color_srgb", vc[vi].ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    if smooth:
        me.shade_smooth()
        try:
            me.set_sharp_from_angle(angle=math.radians(40))
        except AttributeError:
            pass
    else:
        me.shade_flat()
    return o


def rz(a):
    return Matrix.Rotation(a, 3, "Z")


def rx(a):
    return Matrix.Rotation(a, 3, "X")


def ry(a):
    return Matrix.Rotation(a, 3, "Y")


# ---------------------------------------------------------------- the props
def scarf():
    # a wool scarf in a loose S on the snow, stripes along it, fringe at the ends
    def bend(x, y):
        return 0.012 * math.sin(x * 9) + 0.008 * math.cos(y * 25)

    p = sheet(0.9, 0.17, grain("#8c2a2a", "#d9c7a0", 28, axis=0), nx=24, ny=4, bend=bend, thick=0.012)
    bm = p.bm
    for v in bm.verts:
        x = v.co.x
        a = x * 2.2
        y = v.co.y
        v.co.x, v.co.y = x * math.cos(a * 0.3) - y * math.sin(a), x * math.sin(a * 0.3) * 0.6 + y * math.cos(a)
    fr = [cyl(0.003, 0.003, 0.05, flat("#d9c7a0"), at=(0.47 * s, 0.12 * s + i * 0.02 - 0.06, 0.004), seg=4, rot=ry(math.pi / 2)) for s in (-1, 1) for i in range(5)]
    return build("scarf", [p, *fr], bevel=0.003, noise_amp=0.002)


def glove():
    leather = grain("#3b2618", "#5a3a24", 50)
    parts = [cube((0.1, 0.085, 0.025), leather, at=(0, 0, 0.0125))]
    for i, (ln, ang) in enumerate([(0.07, -0.1), (0.08, 0), (0.075, 0.08), (0.06, 0.16)]):
        y = -0.031 + i * 0.021
        parts.append(cyl(0.0095, 0.0085, ln, leather, at=(0.05 + ln / 2 * math.cos(ang), y + ln / 2 * math.sin(ang), 0.012), seg=8, rot=rz(ang) @ ry(math.pi / 2)))
    parts.append(cyl(0.011, 0.01, 0.055, leather, at=(0.02, -0.06, 0.012), seg=8, rot=rz(-0.9) @ ry(math.pi / 2)))
    parts.append(cyl(0.05, 0.048, 0.05, grain("#2a1b10", "#3b2618", 60), at=(-0.072, 0, 0.022), seg=12, rot=ry(math.pi / 2)))
    o = build("glove", parts, bevel=0.004, noise_amp=0.0015)
    o.scale = (1, 1, 0.55)
    return o


def phone():
    body = cube((0.075, 0.155, 0.009), flat("#1d1f22"), at=(0, 0, 0.0045))
    screen = cube((0.068, 0.145, 0.0012), grain("#20304a", "#6f8fb8", 90), at=(0, 0, 0.0095))
    # the crack: thin pale bars across the screen
    cracks = [cube((0.002, 0.07, 0.0008), flat("#d8e4f2"), at=(0.01 * i, 0.01 * i, 0.0103), rot=rz(0.5 + i * 0.7)) for i in range(-1, 2)]
    return build("phone", [body, screen, *cracks], bevel=0.003)


def keys():
    steel = grain("#9aa0a6", "#c7cbd0", 60)
    brass = grain("#a8822f", "#d8b45a", 60)
    parts = [torus(0.022, 0.002, steel, at=(0, 0, 0.002))]
    for i, (c, a) in enumerate([(steel, 0.3), (brass, 1.4), (steel, 2.6)]):
        d = Vector((math.cos(a), math.sin(a), 0))
        parts.append(cyl(0.012, 0.012, 0.003, c, at=tuple(d * 0.034 + Vector((0, 0, 0.002))), seg=10))
        blade = cube((0.045, 0.007, 0.002), c, at=tuple(d * 0.068 + Vector((0, 0, 0.002))), rot=rz(a))
        parts.append(blade)
    parts.append(cube((0.03, 0.045, 0.002), flat("#e8e0c8"), at=(-0.04, -0.02, 0.002), rot=rz(0.4)))
    return build("keys", parts, bevel=0.0008)


def hat():
    knit = grain("#2f4f6a", "#4d7394", 120, axis=2)
    body = ball(0.1, knit, at=(0, 0, 0.0), scale=(1, 1, 0.9), seg=16, rings=10)
    bm = body.bm
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.005], context="VERTS")
    cuff = cyl(0.102, 0.1, 0.04, grain("#2a4660", "#3d5f7d", 90, axis=None), at=(0, 0, 0.02), seg=16, caps=False)
    pom = ball(0.035, grain("#d9d4c8", "#b9b2a2", 80), at=(0, 0, 0.1), seg=10, rings=7)
    o = build("hat", [body, cuff, pom], noise_amp=0.003)
    o.rotation_euler = (0.25, 1.35, 0)  # on its side, half in the snow
    o.location = (0, 0, 0.06)
    return o


def post():
    # a fence post with a board nailed on (the hands, the print, the stamp on the board), 1.25 m
    wood = grain("#5b4632", "#7a6047", 18, axis=2)
    pole = cube((0.11, 0.11, 1.25), wood, at=(0, 0, 0.625))
    board = cube((0.42, 0.03, 0.32), grain("#8c7358", "#a88d6e", 22, axis=0), at=(0, -0.07, 1.0))
    cap = cube((0.14, 0.14, 0.02), flat("#e9eef2"), at=(0, 0, 1.26))
    nails = [cyl(0.006, 0.006, 0.01, flat("#3a3a3a"), at=(sx * 0.17, -0.088, 1.0 + sy * 0.12), seg=6, rot=rx(math.pi / 2)) for sx in (-1, 1) for sy in (-1, 1)]
    return build("post", [pole, board, cap, *nails], bevel=0.008, noise_amp=0.002)


def bark():
    random.seed(3)
    parts = []
    for i in range(5):
        a = random.uniform(0, math.tau)
        L = random.uniform(0.06, 0.13)
        at = (math.cos(a) * random.uniform(0.02, 0.12), math.sin(a) * random.uniform(0.02, 0.12), 0.004)
        p = sheet(L, 0.025, grain("#efe9dc", "#2b2622", 70), nx=6, ny=2, bend=lambda x, y: 18 * y * y + 2 * x * x, at=at, thick=0.004)
        bmesh.ops.rotate(p.bm, verts=p.bm.verts, cent=Vector(at), matrix=rz(random.uniform(0, math.pi)))
        parts.append(p)
    # one grown into a nail: pointed, curved
    nail = cyl(0.012, 0.001, 0.07, flat("#d9cfbd"), at=(0.0, 0.0, 0.01), seg=6, rot=ry(1.4) @ rz(0.3))
    return build("bark", [*parts, nail], bevel=0.001, noise_amp=0.002)


def scale():
    random.seed(5)
    parts = []
    for i in range(9):
        a = random.uniform(0, math.tau)
        rr = random.uniform(0, 0.12)
        p = cyl(0.012, 0.011, 0.0015, grain("#8d8780", "#c9c2b4", 140), at=(math.cos(a) * rr, math.sin(a) * rr, 0.001), seg=10)
        bmesh.ops.scale(p.bm, vec=Vector((1.3, 1, 1)), verts=p.bm.verts)
        bmesh.ops.rotate(p.bm, verts=p.bm.verts, cent=Vector((math.cos(a) * rr, math.sin(a) * rr, 0)), matrix=rz(random.uniform(0, math.pi)) @ rx(random.uniform(-0.3, 0.3)))
        parts.append(p)
    return build("scale", parts)


def rag():
    def bend(x, y):
        return 0.02 * noise.noise(Vector((x * 9, y * 9, 0))) + 0.012

    cloth = sheet(0.32, 0.24, grain("#3e4a48", "#6a7570", 22), nx=10, ny=8, bend=bend, thick=0.006)
    weed = []
    random.seed(7)
    for i in range(7):
        a = random.uniform(0, math.tau)
        L = random.uniform(0.08, 0.18)
        at = (math.cos(a) * 0.08, math.sin(a) * 0.06, 0.028)
        w = sheet(L, 0.012, grain("#3f6b2a", "#7fae4a", 60), nx=6, ny=1, bend=lambda x, y: 0.01 * math.sin(x * 40), at=at, thick=0.002)
        bmesh.ops.rotate(w.bm, verts=w.bm.verts, cent=Vector(at), matrix=rz(a))
        weed.append(w)
    return build("rag", [cloth, *weed], noise_amp=0.003)


def ash():
    heap = ball(0.18, grain("#1b1a1a", "#4a4643", 22), at=(0, 0, 0), scale=(1.4, 1, 0.28), seg=18, rings=8)
    bm = heap.bm
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.002], context="VERTS")
    for v in bm.verts:
        v.co.z *= 0.75 + 0.5 * (0.5 + 0.5 * noise.noise(v.co * 14))
    embers = [ball(0.015, flat("#5a2a18"), at=(0.08 * math.cos(i * 2.1), 0.06 * math.sin(i * 2.1), 0.03), seg=6, rings=4) for i in range(3)]
    return build("ash", [heap, *embers], noise_amp=0.004)


def bulb():
    # a street lamp's bulb, blown: the screw base, a stump of black-sooted glass, shards round it
    base = cyl(0.022, 0.022, 0.04, grain("#8a8d90", "#b8bcc0", 120, axis=2), at=(0, 0, 0.022), seg=12, rot=ry(math.pi / 2))
    glass = ball(0.04, grain("#2a2622", "#c9d3d8", 30), at=(0.05, 0, 0.03), scale=(1, 1, 1), seg=12, rings=8)
    bmesh.ops.delete(glass.bm, geom=[v for v in glass.bm.verts if v.co.x > 0.065], context="VERTS")
    random.seed(9)
    shards = [cube((0.02, 0.012, 0.002), flat("#c9d6dc"), at=(random.uniform(0.04, 0.16), random.uniform(-0.08, 0.08), 0.002), rot=rz(random.uniform(0, 3))) for _ in range(6)]
    return build("bulb", [base, glass, *shards], bevel=0.001)


def page():
    def bend(x, y):
        return 0.02 * max(0.0, x + 0.05) ** 1.5 * 30 + 0.004 * math.sin(y * 30)

    p = sheet(0.15, 0.2, grain("#e9e1cc", "#d6caa8", 40), nx=8, ny=10, bend=bend, thick=0.001)
    # torn edge: the verts along one side pulled ragged
    for v in p.bm.verts:
        if v.co.y > 0.095:
            v.co.y += 0.012 * noise.noise(Vector((v.co.x * 80, 0, 0)))
    lines = [cube((0.1, 0.004, 0.0004), flat("#5a5348"), at=(-0.005, -0.06 + i * 0.022, 0.0026)) for i in range(6)]
    return build("page", [p, *lines], smooth=True)


def cigarette():
    paper = cyl(0.0045, 0.0045, 0.03, flat("#ece8df"), at=(0.01, 0, 0.0045), seg=8, rot=ry(math.pi / 2))
    filt = cyl(0.0046, 0.0046, 0.022, grain("#c98a3e", "#e0a85a", 300), at=(-0.016, 0, 0.0045), seg=8, rot=ry(math.pi / 2))
    tip = cyl(0.0042, 0.003, 0.004, flat("#3b3733"), at=(0.027, 0, 0.0045), seg=8, rot=ry(math.pi / 2))
    o = build("cigarette", [paper, filt, tip])
    return o


def bottle():
    green = grain("#2d5a35", "#5f8f5a", 40)
    neck = cyl(0.016, 0.013, 0.09, green, at=(0.0, 0, 0.016), seg=12, rot=ry(math.pi / 2))
    body = cyl(0.034, 0.034, 0.09, green, at=(-0.09, 0, 0.034), seg=14, rot=ry(math.pi / 2), caps=False)
    bmesh.ops.delete(body.bm, geom=[v for v in body.bm.verts if v.co.x < -0.125 and v.co.z > 0.03], context="VERTS")
    random.seed(11)
    shards = [cube((0.03, 0.02, 0.003), green, at=(random.uniform(-0.25, -0.12), random.uniform(-0.09, 0.09), 0.002), rot=rz(random.uniform(0, 3))) for _ in range(5)]
    return build("bottle", [neck, body, *shards], bevel=0.001)


def receipt():
    p = sheet(0.07, 0.16, grain("#f3f1ea", "#dcd8cc", 60), nx=3, ny=12, bend=lambda x, y: 0.4 * (y + 0.08) ** 2 + 0.01 * math.sin(x * 60), thick=0.0006)
    lines = [cube((0.05, 0.002, 0.0003), flat("#77736a"), at=(0, -0.06 + i * 0.012, 0.0012 + 0.4 * (-0.06 + i * 0.012 + 0.08) ** 2)) for i in range(8)]
    return build("receipt", [p, *lines])


# ---------------------------------------------------------------- (plan 172 phase 16) the lairs: a place each, its
# mouth dark — set down a little behind the lair's spot, its front along −y
DARK = flat("#040404")


def hatch():
    # the Shadowed's: a cellar's bulkhead — a concrete curb, two sloped plank doors, one thrown open on the dark
    conc = grain("#6f6e6a", "#8d8b85", 9)
    wood = grain("#3d3128", "#5a4a3c", 16, axis=1)
    curb = [cube((1.9, 0.14, 0.5), conc, at=(0, 0.8, 0.25)), cube((0.14, 1.6, 0.34), conc, at=(-0.88, 0, 0.17)),
            cube((0.14, 1.6, 0.34), conc, at=(0.88, 0, 0.17)), cube((1.9, 0.14, 0.16), conc, at=(0, -0.8, 0.08))]  # fmt: skip
    hole = cube((1.6, 1.5, 0.02), DARK, at=(0, 0, 0.03))
    shut = cube((0.8, 1.66, 0.05), wood, at=(-0.42, 0, 0.3), rot=rx(-0.2))
    open_ = cube((0.8, 1.66, 0.05), wood, at=(1.32, 0, 0.62), rot=ry(-1.15))
    straps = [cube((0.8, 0.06, 0.06), flat("#2a2a2c"), at=(-0.42, y, 0.3 + y * -0.2 + 0.01), rot=rx(-0.2)) for y in (-0.5, 0.5)]
    return build("hatch", [*curb, hole, shut, open_, *straps], bevel=0.012, noise_amp=0.004)


def cave():
    # the Hollow Man's: a mouth under boulders leant together, a hollow two strides deep behind it, black at the
    # back, roots hanging
    random.seed(21)
    rock = grain("#4b4a47", "#7b7972", 5)
    parts = [cube((2.2, 0.3, 1.7), DARK, at=(0, 1.75, 0.85)), cube((2.4, 2.4, 0.02), flat("#161514"), at=(0, 1.1, 0.02))]
    for k, y in enumerate((0.35, 1.2, 2.05)):
        for i in range(9):
            a = math.pi * i / 8
            r = 1.25 + k * 0.08
            sx = random.uniform(0.5, 0.75)
            parts.append(ball(1, rock, at=(math.cos(a) * r, y + random.uniform(-0.1, 0.15), math.sin(a) * r * 1.05 + 0.1),
                              scale=(sx, random.uniform(0.55, 0.8), random.uniform(0.45, 0.65)), seg=9, rings=6))  # fmt: skip
    for x, y in ((-1.9, 0.9), (1.85, 0.9), (-1.6, 2.6), (1.5, 2.7), (0, 2.9)):
        parts.append(ball(1, rock, at=(x, y, 0.3), scale=(0.7, 0.7, 0.5 if y < 2 else 1.1), seg=9, rings=6))
    for i in range(5):
        x = -0.6 + i * 0.3
        parts.append(cyl(0.012, 0.004, random.uniform(0.3, 0.7), flat("#2c241c"), at=(x, 0.2, 1.25 - 0.2), seg=5))
    return build("cave", parts, noise_amp=0.05)


def barn():
    # the Lantern Moth's: a small barn — plank walls, a tin roof, one door shut and barred, the other swung out on
    # the dark; a dead lamp over them. 4.4 m wide, 5 m deep, to walk into
    random.seed(5)
    wood = grain("#5a2f25", "#7a4636", 14, axis=2)
    trim = grain("#c9c4b8", "#e2ddd0", 20, axis=2)
    tin = grain("#4c5157", "#6c7379", 10, axis=1)
    W, D, H, T = 2.2, 5.0, 3.0, 0.12
    parts = [cube((0.2, 0.2, H), trim, at=(-1.5, 0, H / 2)), cube((0.2, 0.2, H), trim, at=(1.5, 0, H / 2)),
             cube((3.2, 0.22, 0.22), trim, at=(0, 0, 3.1)),
             # the walls: the front's two cheeks and its head, the sides, the back
             cube((W - 1.6, T, H), wood, at=(-(W + 1.6) / 2, 0.02, H / 2)), cube((W - 1.6, T, H), wood, at=((W + 1.6) / 2, 0.02, H / 2)),
             cube((2 * W, T, 0.3), wood, at=(0, 0.02, 3.35)),
             cube((T, D, H + 0.5), wood, at=(-W + T / 2, D / 2, (H + 0.5) / 2)), cube((T, D, H + 0.5), wood, at=(W - T / 2, D / 2, (H + 0.5) / 2)),
             cube((2 * W, T, H + 0.5), wood, at=(0, D, (H + 0.5) / 2)),
             # the floor within and the dark at its back
             cube((2 * W - 0.2, D - 0.1, 0.03), flat("#1a1614"), at=(0, D / 2, 0.02)),
             cube((2 * W - 0.3, 0.04, H + 0.4), DARK, at=(0, D - 0.1, (H + 0.4) / 2))]  # fmt: skip
    # the gables, stepped, and the roof's two leaves
    for y in (0.02, D):
        for k in range(4):
            parts.append(cube((2 * W * (1 - (k + 0.5) / 4.4), T, 0.32), wood, at=(0, y, 3.66 + k * 0.32)))
    sl = math.atan2(1.3, W)
    ln = math.hypot(1.3, W) + 0.35
    for sx in (-1, 1):
        parts.append(cube((ln, D + 0.6, 0.06), tin, at=(sx * (W / 2 + 0.08), D / 2, 3.5 + 0.69), rot=ry(sx * sl)))
    # the shut door, barred; the other swung out
    for i in range(5):
        parts.append(cube((0.27, 0.05, 2.85), wood, at=(-1.26 + i * 0.28, -0.04, 1.44)))
    parts.append(cube((1.5, 0.06, 0.12), trim, at=(-0.7, -0.08, 2.3), rot=ry(0.5)))
    a = 1.25
    for i in range(5):
        d = 0.14 + i * 0.28
        parts.append(cube((0.27, 0.05, 2.85), wood, at=(1.4 - math.cos(a) * d, -0.05 - math.sin(a) * d, 1.44), rot=rz(a)))
    parts.append(cyl(0.09, 0.14, 0.22, flat("#2b2b2e"), at=(0, -0.25, 3.3), seg=10))
    parts.append(cyl(0.02, 0.02, 0.3, flat("#2b2b2e"), at=(0, -0.12, 3.32), seg=6, rot=rx(math.pi / 2)))
    return build("barn", parts, bevel=0.01, noise_amp=0.004)


def culvert():
    # the Drowned's: a culvert's mouth in a bank — a headwall and its wings, the pipe's ring, black water standing
    # in it and run out before it, the bank heaped over behind
    random.seed(8)
    conc = grain("#6a6b68", "#8f908b", 7)
    earth = grain("#4a4338", "#cfd6da", 3, axis=2)
    wall = [cube((3.0, 0.3, 0.5), conc, at=(0, 0.3, 1.9)), cube((0.6, 0.3, 1.7), conc, at=(-1.2, 0.3, 0.85)),
            cube((0.6, 0.3, 1.7), conc, at=(1.2, 0.3, 0.85)), cube((1.9, 0.3, 0.12), conc, at=(0, 0.3, 0.06)),
            cube((1.6, 0.25, 1.5), conc, at=(-2.1, -0.15, 0.75), rot=rz(-0.6)), cube((1.6, 0.25, 1.5), conc, at=(2.1, -0.15, 0.75), rot=rz(0.6))]  # fmt: skip
    ring = torus(0.9, 0.11, conc, at=(0, 0.12, 0.9), rot=rx(math.pi / 2), seg=20, ring=6)
    dark = cyl(0.88, 0.88, 0.04, DARK, at=(0, 0.3, 0.9), seg=20, rot=rx(math.pi / 2))
    water = cube((1.5, 1.4, 0.02), flat("#0d1a20"), at=(0, -0.5, 0.03))
    stain = cube((0.5, 0.02, 0.9), flat("#3d4a44"), at=(0.2, 0.13, 1.5))
    bank = [ball(1, earth, at=(x, y, 0.2), scale=(sx, sy, sz), seg=12, rings=7)
            for x, y, sx, sy, sz in ((0, 3.0, 3.4, 2.2, 2.3), (-2.6, 1.7, 1.8, 1.7, 1.5), (2.7, 1.8, 1.9, 1.6, 1.6), (0.4, 3.8, 2.6, 1.5, 1.4))]  # fmt: skip
    return build("culvert", [*wall, ring, dark, water, stain, *bank], bevel=0.015, noise_amp=0.006)


BUILDS = [scarf, glove, phone, keys, hat, post, bark, scale, rag, ash, bulb, page, cigarette, bottle, receipt,
          hatch, cave, barn, culvert]  # fmt: skip


def main():
    reset()
    os.makedirs(OUT, exist_ok=True)
    objs = []
    info = {}
    for i, b in enumerate(BUILDS):
        o = b()
        objs.append(o)
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        info[o.name] = {"tris": tris, "size_m": [round(max(c[k] for c in bb) - min(c[k] for c in bb), 3) for k in (0, 1, 2)]}
    # each on its own spot in the file (the client reads them by name and zeroes their place)
    for i, o in enumerate(objs):
        o.location.x += (i % 5) * 6.0
        o.location.y += (i // 5) * 6.0
    for o in objs:
        o.select_set(True)
    path = os.path.join(OUT, "clues.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_vertex_color="ACTIVE",
        export_texcoords=False,
        export_normals=True,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_meshopt_compression_enable=True,
        export_extras=False,
        export_copyright="",
    )
    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump({"_note": "tools/art/clues/build_clues.py — one node a prop, resting on y=0, metres; each node offset in the file (zero its x/z)",
                   "file": "clues.glb", "bytes": os.path.getsize(path), "props": info}, f, indent=1)  # fmt: skip
        f.write("\n")
    print(f"[clues] wrote {path}: {os.path.getsize(path) / 1024:.0f} KB, {sum(v['tris'] for v in info.values())} tris")


if __name__ == "__main__":
    main()
