# Plan 138 (docs/plan/138-the-wardrobe-cas.md, F2c): the Armário — six wardrobes and a walk-in closet, modelled here and
# exported as one GLB (public/life/furn/wardrobes.glb).
#
# Each look is a node "wardrobe.<n>" (and "walkin_closet.0") under "wardrobes", in the kit's frame: written below in kit
# coordinates (x across its tiles, y up, z out from the wall toward the room — the front at z = its depth) and turned
# into Blender's (X = x, Y = -z, Z = y) as they're made; the glTF exporter's +Y up turns them back. Its meshes are named
# "<node>|<role>" (a role a colour and material the game gives: wood, wood-dark, inner, paint, mirror, metal, brass,
# iron, cloth-a … cloth-f, hanger, card, sole).
#
# A door is an empty "<node>.door.<k>" at its hinge (or a sliding one's rest), its parts under it, with an extra
# "swing" (rad round the kit's y: + opens a right-hand door toward the room, − a left-hand one) or "slide" (m along x):
# the game opens it while someone uses the wardrobe (furn/wardrobes.ts, liveparts' "door").
#   blender -b -P tools/art/furniture/wardrobe.py -- apps/client/public/life/furn/wardrobes.glb
import math
import sys

import bmesh
import random
import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp/wardrobes.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
root = bpy.data.objects.new("wardrobes", None)
scene.collection.objects.link(root)

MATS = {}


def mat(name):
    if name not in MATS:
        MATS[name] = bpy.data.materials.new(name)
    return MATS[name]


def K(x, y, z):
    """A kit point (x across, y up, z out) in Blender's frame."""
    return Vector((x, -z, y))


def KS(sx, sy, sz):
    return Vector((sx, sz, sy))


def obj(name, bm, role, parent, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat(role))
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = parent
    return o


def box(parent, role, c, s, bevel=0.0, name="box", rot_y=0.0, rot_x=0.0, rot_z=0.0):
    """A box in kit coordinates: middle c, size s (x, y, z); its edges rounded `bevel` m; turned round its middle."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=KS(*s), verts=bm.verts)
    if bevel > 0:
        b = min(bevel, min(s) * 0.45)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=2, affect="EDGES", profile=0.6)
    from mathutils import Matrix

    # (kit turns: round kit y is round Blender Z; round kit x is Blender X; round kit z is round Blender -Y)
    m = Matrix.Rotation(rot_y, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X") @ Matrix.Rotation(-rot_z, 4, "Y")
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bmesh.ops.translate(bm, vec=K(*c), verts=bm.verts)
    return obj(name, bm, role, parent)


def cyl(parent, role, c, r, h, seg=12, name="cyl", axis="y", r2=None):
    """A cylinder in kit coordinates: its base's middle c, radius r (r2 at the top), height h along kit `axis`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    from mathutils import Matrix

    bmesh.ops.translate(bm, vec=Vector((0, 0, h / 2)), verts=bm.verts)
    if axis == "x":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Y"), verts=bm.verts)
    elif axis == "z":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=K(*c), verts=bm.verts)
    return obj(name, bm, role, parent, smooth=True)


def tube(parent, role, pts, r, name="tube", seg=8, r_end=None):
    """A round bar through kit points (narrowing to `r_end` at its last, if given)."""
    bm = bmesh.new()
    rings = []
    P = [K(*p) for p in pts]
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        a = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).normalized()
        b = t.cross(a)
        rr = r if r_end is None else r + (r_end - r) * i / max(1, len(P) - 1)
        rings.append([bm.verts.new(p + (a * math.cos(k / seg * math.tau) + b * math.sin(k / seg * math.tau)) * rr) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, role, parent, smooth=True)


def profile_x(parent, role, poly, x0, x1, name="moulding"):
    """A moulding: an outline [(z, y)] (kit: out, up) run along x from x0 to x1."""
    bm = bmesh.new()
    vs = [bm.verts.new(K(x0, y, z)) for z, y in poly]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=Vector((x1 - x0, 0, 0)), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, role, parent)


def profile_z(parent, role, poly, z0, z1, name="side-moulding"):
    """A moulding: an outline [(x, y)] (kit: across, up) run along z from z0 to z1."""
    bm = bmesh.new()
    vs = [bm.verts.new(K(x, y, z0)) for x, y in poly]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=Vector((0, -(z1 - z0), 0)), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, role, parent)


def piece(name):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    e.parent = root
    return e


def door(P, k, hinge, swing=None, slide=None):
    """A door's empty at its hinge (kit point), its parts made after under it (their points still the kit's)."""
    e = bpy.data.objects.new(f"{P.name}.door.{k}", None)
    scene.collection.objects.link(e)
    e.parent = P
    e.location = K(*hinge)
    if swing is not None:
        e["swing"] = swing
    if slide is not None:
        e["slide"] = slide
    return e


def under(e, objs):
    """Parts made in the kit's frame put under a door's empty, kept where they are."""
    for o in objs:
        o.parent = e
        o.location = o.location - e.location
        # (the mesh's points are absolute: shift the mesh, not the object)
        o.data.transform(__import__("mathutils").Matrix.Translation(-e.location))
        o.location = Vector((0, 0, 0))


# ── the inside every wardrobe shares: a rail of clothes on hangers, a shelf with folded things, shoes ──────────────────
CLOTH_ROLES = ["cloth-a", "cloth-b", "cloth-c", "cloth-d", "cloth-e", "cloth-f"]


def hanger(P, x, y, z, k=1.0):
    # (a wooden hanger: a shallow arch across the garment's shoulders, its hook over the rail — its ends inside them)
    a = 0.16 * k
    pts = [(x, y - 0.085, z - a), (x, y - 0.06, z - a / 2), (x, y - 0.052, z), (x, y - 0.06, z + a / 2), (x, y - 0.085, z + a)]
    tube(P, "hanger", pts, 0.008, "hanger", 6)
    tube(P, "metal", [(x, y - 0.03, z), (x, y + 0.01, z), (x, y + 0.03, z + 0.012), (x, y + 0.03, z - 0.01)], 0.0025, "hook", 5)


def loft(P, role, x, y, z, rings, name, turn=0.0, seg=14, wave=0.0, seed=0):
    """A soft hanging thing: rings of an ellipse [(down from y, half-width across z, half-thickness along x)], each a
    little off (`wave`: the cloth's ripple down its hem), turned `turn` round the vertical; smooth."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    vs = []
    ph = rnd.random() * math.tau
    for j, (dy, hz, hx) in enumerate(rings):
        ring = []
        f = j / max(1, len(rings) - 1)
        for k in range(seg):
            a = k / seg * math.tau
            # (a ripple growing down the garment: its folds)
            r = 1.0 + wave * f * math.sin(a * 3 + ph + f * 2.0) * (0.6 + 0.4 * math.sin(a * 5 + ph))
            px, pz = math.cos(a) * hx * r, math.sin(a) * hz * (1 + 0.25 * (r - 1))
            ca, sa = math.cos(turn), math.sin(turn)
            ring.append(bm.verts.new(K(x + px * ca + pz * sa, y - dy, z - px * sa + pz * ca)))
        vs.append(ring)
    for j in range(len(vs) - 1):
        for k in range(seg):
            bm.faces.new((vs[j][k], vs[j][(k + 1) % seg], vs[j + 1][(k + 1) % seg], vs[j + 1][k]))
    bm.faces.new(vs[0][::-1])
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, role, P, smooth=True)


def sleeve(P, role, x, y, z, s, length, r, name, turn=0.0, fwd=0.0, k=1.0):
    """A sleeve hanging from a shoulder at (x, y, z ± …): a soft tube down and a little out, narrowing to its cuff."""
    ca, sa = math.cos(turn), math.sin(turn)
    def at(dx, dy, dz):
        return (x + dx * ca + dz * sa, y + dy, z - dx * sa + dz * ca)
    pts = [at(fwd * t, -length * t, s * (0.215 + 0.03 * t) * k) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
    # (narrower at the cuff)
    return tube(P, role, pts, r, name, 10, r * 0.75)


def garment(P, x, y, z, kind, role, i, half=0.3):
    """One thing hanging from a hanger at y: across z (the wardrobe's depth: its shoulders along it), its thickness
    along x — rounded, with its sleeves, a little turned, as clothes hang in a full wardrobe (plan 138's were boards
    3 cm thin: from the front a row of sticks)."""
    rnd = random.Random(i * 7919 + len(kind))
    # (k: the garment narrowed across to the room there is — `half` from the rail to the back board — less a margin;
    # its widest a dress's hem, 0.29 out)
    k = min(1.0, (half - 0.012) / 0.3)
    turn = (rnd.random() - 0.5) * 0.16

    def R(rings):
        return [(dy, hz * k, hx) for dy, hz, hx in rings]

    x += (rnd.random() - 0.5) * 0.008
    if kind == "shirt":
        L = 0.7 + rnd.random() * 0.06
        rings = [(0.0, 0.09, 0.012), (0.03, 0.2, 0.028), (0.07, 0.225, 0.034), (0.25, 0.215, 0.036), (0.5, 0.205, 0.033),
                 (L - 0.04, 0.2, 0.03), (L, 0.19, 0.018)]  # fmt: skip
        loft(P, role, x, y, z, R(rings), f"shirt{i}", turn, wave=0.05, seed=i)
        for sgn in (-1, 1):
            sleeve(P, role, x, y - 0.07, z, sgn, 0.55, 0.026, f"sleeve{i}{sgn}", turn, 0.004, k)
        box(P, role, (x, y + 0.005, z), (0.03, 0.035, 0.12 * k), 0.012, f"collar{i}", rot_y=turn)
    elif kind == "knit":
        L = 0.62
        rings = [(0.0, 0.1, 0.018), (0.04, 0.22, 0.032), (0.09, 0.24, 0.04), (0.35, 0.23, 0.041), (L - 0.05, 0.22, 0.038),
                 (L, 0.2, 0.024)]  # fmt: skip
        loft(P, role, x, y, z, R(rings), f"knit{i}", turn, wave=0.03, seed=i)
        for sgn in (-1, 1):
            sleeve(P, role, x, y - 0.09, z, sgn, 0.5, 0.034, f"knitsleeve{i}{sgn}", turn, 0.006, k)
    elif kind == "coat":
        L = 1.0 + rnd.random() * 0.08
        rings = [(0.0, 0.1, 0.02), (0.04, 0.23, 0.038), (0.09, 0.25, 0.046), (0.4, 0.24, 0.048), (0.75, 0.25, 0.045),
                 (L - 0.04, 0.26, 0.042), (L, 0.25, 0.024)]  # fmt: skip
        loft(P, role, x, y, z, R(rings), f"coat{i}", turn, wave=0.06, seed=i)
        for sgn in (-1, 1):
            sleeve(P, role, x, y - 0.09, z, sgn, 0.66, 0.036, f"coatsleeve{i}{sgn}", turn, 0.01, k * 1.06)
        # (its collar turned down round the hanger's hook)
        loft(P, role, x, y + 0.01, z, R([(0.0, 0.07, 0.026), (0.06, 0.12, 0.036), (0.12, 0.13, 0.04)]), f"coatcollar{i}", turn, seed=i + 1)
    elif kind == "dress":
        L = 0.95 + rnd.random() * 0.1
        rings = [(0.0, 0.07, 0.01), (0.04, 0.16, 0.024), (0.12, 0.17, 0.03), (0.3, 0.14, 0.026), (0.45, 0.18, 0.03),
                 (0.7, 0.24, 0.034), (L, 0.29, 0.032)]  # fmt: skip
        loft(P, role, x, y, z, R(rings), f"dress{i}", turn, wave=0.12, seed=i)
    else:  # trousers folded over the hanger's bar: two legs as one, the fold round the bar
        L = 0.42 + rnd.random() * 0.04
        rings = [(0.04, 0.17, 0.018), (0.08, 0.175, 0.022), (0.25, 0.165, 0.022), (L, 0.155, 0.02)]
        loft(P, role, x, y - 0.0, z, R(rings), f"trousers{i}", turn, wave=0.04, seed=i)
        # (the fold over the bar, down into the legs: no gap between them)
        loft(P, role, x, y + 0.035, z, R([(0.0, 0.17, 0.012), (0.035, 0.175, 0.024), (0.085, 0.172, 0.02)]), f"fold{i}", turn, seed=i)


def interior(P, x0, x1, base, top, depth, seed=0, rail=1.72):
    """Inside a carcass from x0 to x1 (inner faces), its floor at `base`, its roof at `top`, `depth` deep (inner, from
    z 0.04): the back and floor in `inner`, a shelf, a rail with things on hangers, folded piles, shoes."""
    zc = 0.04 + depth / 2
    box(P, "inner", ((x0 + x1) / 2, (base + top) / 2, 0.05), (x1 - x0, top - base, 0.012), 0, "back")
    box(P, "inner", ((x0 + x1) / 2, base + 0.009, zc), (x1 - x0, 0.018, depth), 0, "floor")
    # (the shelf over the rail, with room over it for the piles and a hatbox; plan 138 had it under the rail — the
    # hangers through it)
    rail = min(rail, top - 0.42)
    sh = rail + 0.14
    half = zc - 0.056
    box(P, "inner", ((x0 + x1) / 2, sh, zc), (x1 - x0, 0.02, depth), 0.003, "shelf")
    # (the rail, its two cups on the sides)
    cyl(P, "metal", (x0, rail, zc), 0.012, x1 - x0, 12, "rail", "x")
    for x in (x0 + 0.01, x1 - 0.01):
        cyl(P, "metal", (x - 0.005, rail, zc), 0.022, 0.01, 12, "cup", "x")
    kinds = ["shirt", "knit", "coat", "dress", "shirt", "trousers", "shirt", "coat", "knit", "trousers", "dress", "shirt"]
    # (a full rail: a garment every 6 cm, as a wardrobe in use)
    n = max(4, int((x1 - x0 - 0.12) / 0.06))
    for i in range(n):
        x = x0 + 0.07 + i * (x1 - x0 - 0.14) / max(1, n - 1)
        k = kinds[(i * 3 + seed) % len(kinds)]
        role = CLOTH_ROLES[(i * 5 + seed * 2) % len(CLOTH_ROLES)]
        hanger(P, x, rail, zc, min(1.0, (half - 0.012) / 0.3))
        garment(P, x, rail - 0.05, zc, k, role, i, half)
    # (folded piles and a box on the shelf)
    w = x1 - x0
    for j, (fx, nn) in enumerate([(0.2, 4), (0.45, 3), (0.72, 5)]):
        if fx * w > w - 0.18:
            continue
        # (not into the hatbox at the right end)
        if w > 0.9 and fx * w + 0.16 > w - 0.31:
            continue
        for k in range(nn):
            role = CLOTH_ROLES[(j * 2 + k + seed) % len(CLOTH_ROLES)]
            box(P, role, (x0 + fx * w, sh + 0.02 + 0.03 * k + 0.015, zc + 0.02), (0.3, 0.03, 0.26), 0.008, f"fold{j}{k}")
    if w > 0.9:
        box(P, "card", (x1 - 0.17, sh + 0.11, zc), (0.26, 0.18, 0.32), 0.004, "hatbox")
    # (shoes on the floor: pairs)
    for j in range(int(w / 0.3)):
        x = x0 + 0.12 + j * 0.3
        role = ["sole", "cloth-b", "wood-dark", "cloth-e"][(j + seed) % 4]
        for s in (-1, 1):
            box(P, role, (x + s * 0.05, base + 0.05, zc + 0.08), (0.08, 0.07, 0.25), 0.02, f"shoe{j}{s}")
            box(P, "sole", (x + s * 0.05, base + 0.024, zc + 0.08), (0.085, 0.012, 0.26), 0.004, f"sole{j}{s}")


# ── the carcass: two sides, a top and a bottom, its plinth or legs, its cornice ──────────────────────────────────────
W0, W1 = 0.4, 1.6  # (1.2 m across in a 2-tile footprint)
D = 0.6  # deep, from the wall to the doors' backs (z 0.02 … 0.62)
ZF = 0.62  # the front


def carcass(P, role, legs, top=2.0, t=0.022):
    h = top - legs
    for x in (W0 + t / 2, W1 - t / 2):
        box(P, role, (x, legs + h / 2, 0.02 + D / 2), (t, h, D), 0.003, "side")
    # (the top and bottom between the sides, not over them: their ends in the sides' outer faces flickered)
    box(P, role, ((W0 + W1) / 2, top - t / 2, 0.02 + D / 2), (W1 - W0 - 2 * t, t, D - 0.002), 0.003, "top")
    box(P, role, ((W0 + W1) / 2, legs + t / 2, 0.02 + D / 2), (W1 - W0 - 2 * t, t, D - 0.002), 0.003, "bottom")
    return t


def raised_panel(parent, role, x, y, w, h, z, depth=0.022, name="panel"):
    """A raised-and-fielded door: a board the door's size, its frame (stiles, rails, a middle rail) proud of it, two
    fields raised in the openings."""
    st = 0.07
    box(parent, role, (x, y, z - 0.002), (w, h, depth * 0.7), 0.002, f"{name}-board")
    fz = z + depth * 0.25
    box(parent, role, (x - w / 2 + st / 2, y, fz), (st, h, depth * 0.5), 0.003, f"{name}-stile")
    box(parent, role, (x + w / 2 - st / 2, y, fz), (st, h, depth * 0.5), 0.003, f"{name}-stile")
    box(parent, role, (x, y + h / 2 - st / 2, fz), (w - 2 * st, st, depth * 0.5), 0.003, f"{name}-rail")
    box(parent, role, (x, y - h / 2 + st / 2, fz), (w - 2 * st, st, depth * 0.5), 0.003, f"{name}-rail")
    mid = y - h * 0.08
    box(parent, role, (x, mid, fz), (w - 2 * st, 0.07, depth * 0.5), 0.003, f"{name}-mid")
    top0, top1 = mid + 0.035, y + h / 2 - st
    bot0, bot1 = y - h / 2 + st, mid - 0.035
    for (a0, a1) in ((top0, top1), (bot0, bot1)):
        box(parent, role, (x, (a0 + a1) / 2, z + 0.004), (w - 2 * st - 0.05, a1 - a0 - 0.05, depth * 0.45), 0.014, f"{name}-field")


def cornice(P, role, y, x0=W0 - 0.03, x1=W1 + 0.03, zf=ZF + 0.03, big=False):
    s = 1.5 if big else 1.0
    prof = [(0.0, 0.0), (0.0 + 0.012 * s, 0.0), (0.02 * s, 0.012 * s), (0.032 * s, 0.02 * s), (0.034 * s, 0.045 * s), (0.044 * s, 0.05 * s), (0.044 * s, 0.07 * s), (0.0, 0.07 * s)]
    profile_x(P, role, [(zf - 0.03 + a, y + b) for a, b in prof], x0, x1, "cornice")
    for x, sgn in ((x0, -1), (x1, 1)):
        prof2 = [(0.0, 0.0), (0.012 * s, 0.0), (0.02 * s, 0.012 * s), (0.032 * s, 0.02 * s), (0.034 * s, 0.045 * s), (0.044 * s, 0.05 * s), (0.044 * s, 0.07 * s), (0.0, 0.07 * s)]
        profile_z(P, role, [(x + sgn * (a - 0.015), y + b) for a, b in prof2], 0.02, zf, "cornice-side")


def knob(P, role, x, y, z):
    """A knob's stem and its ball — both returned: they go with the door (plan 138 left the stem on the carcass)."""
    stem = cyl(P, role, (x, y, z), 0.008, 0.02, 10, "knob-stem", "z")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.018)
    bmesh.ops.scale(bm, vec=Vector((1, 0.6, 1)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=K(x, y, z + 0.026), verts=bm.verts)
    return [stem, obj("knob", bm, role, P, smooth=True)]


def glints(P, cx, cy, z, w, h):
    """A mirror's two soft diagonal glints (the game can't show the room in it: a silvered pane reads as a mirror by
    these), 2 mm in front of its glass (nearer, they flickered with it)."""
    out = []
    d = w * math.tan(math.radians(32))
    for y0, t in ((cy - h * 0.05, 0.06), (cy + h * 0.12, 0.022)):
        bm = bmesh.new()
        x0, x1 = cx - w / 2 + 0.004, cx + w / 2 - 0.004
        vs = [bm.verts.new(K(x, y, z)) for x, y in ((x0, y0), (x1, y0 + d), (x1, y0 + d + t), (x0, y0 + t))]
        bm.faces.new(vs)
        out.append(obj("glint", bm, "glint", P))
    return out


def hinges(P, role, x, ys, z):
    for y in ys:
        cyl(P, role, (x, y - 0.04, z), 0.007, 0.08, 8, "hinge")


# ── 0 · oak, two doors: raised panels, a cornice, a plinth, brass knobs ─────────────────────────────────────────────
def oak():
    P = piece("wardrobe.0")
    legs = 0.1
    t = carcass(P, "wood", legs, 1.95)
    box(P, "wood-dark", ((W0 + W1) / 2, legs / 2, 0.32), (W1 - W0 + 0.02, legs, D + 0.02), 0.006, "plinth")
    profile_x(P, "wood", [(ZF + 0.01, legs - 0.01), (ZF + 0.025, legs + 0.0), (ZF + 0.02, legs + 0.02), (ZF, legs + 0.03)], W0 - 0.01, W1 + 0.01, "plinth-moulding")
    cornice(P, "wood", 1.95)
    interior(P, W0 + t, W1 - t, legs + t, 1.95 - t, D - 0.06, 0)
    dy0, dy1 = legs + 0.03, 1.92
    for k, (h, sw, dx) in enumerate(((W0 + t * 0.2, -1.85, 1), (W1 - t * 0.2, 1.85, -1))):
        e = door(P, k, (h, dy0, ZF), swing=sw)
        w = (W1 - W0) / 2 - 0.006
        cx = h + dx * w / 2
        parts = []
        before = set(o.name for o in scene.objects)
        raised_panel(P, "wood", cx, (dy0 + dy1) / 2, w, dy1 - dy0, ZF + 0.011)
        parts += [o for o in scene.objects if o.name not in before]
        # (at the meeting edge, away from the hinge)
        parts += knob(P, "brass", cx + dx * (w / 2 - 0.05), 1.05, ZF + 0.022)
        under(e, parts)
        hinges(P, "brass", h - dx * 0.002, (dy0 + 0.2, dy1 - 0.15), ZF + 0.012)


# ── 1 · painted cream: a mirror on one door, beaded panels, a swan-neck crest, brass ─────────────────────────────────
def cream():
    P = piece("wardrobe.1")
    legs = 0.12
    t = carcass(P, "paint", legs, 1.98)
    # (bracket feet and a shaped apron)
    for x in (W0 + 0.05, W1 - 0.05):
        box(P, "paint", (x, legs / 2, ZF - 0.04), (0.1, legs, 0.08), 0.01, "foot")
        box(P, "paint", (x, legs / 2, 0.08), (0.1, legs, 0.08), 0.01, "foot")
    box(P, "paint", ((W0 + W1) / 2, legs - 0.03, ZF - 0.013), (W1 - W0 - 0.004, 0.06, 0.02), 0.004, "apron")
    cornice(P, "paint", 1.98)
    # (a crest: an arched board over the cornice)
    bm = bmesh.new()
    arc = [((W0 + W1) / 2 + 0.5 * math.cos(a), 2.05 + 0.1 * math.sin(a)) for a in [math.pi * i / 20 for i in range(21)]]
    vs = [bm.verts.new(K(x, y, ZF + 0.01)) for x, y in [(W0 + 0.1, 2.05)] + arc[::-1][1:-1] + [(W1 - 0.1, 2.05)]]
    vs += [bm.verts.new(K(W1 - 0.1, 2.05 - 0.001, ZF + 0.01))][:0]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=Vector((0, 0.02, 0)), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj("crest", bm, "paint", P)
    interior(P, W0 + t, W1 - t, legs + t, 1.98 - t, D - 0.06, 3)
    dy0, dy1 = legs + 0.02, 1.95
    for k, (h, sw, dx) in enumerate(((W0 + t * 0.2, -1.85, 1), (W1 - t * 0.2, 1.85, -1))):
        e = door(P, k, (h, dy0, ZF), swing=sw)
        w = (W1 - W0) / 2 - 0.006
        cx = h + dx * w / 2
        before = set(o.name for o in scene.objects)
        H = dy1 - dy0
        box(P, "paint", (cx, (dy0 + dy1) / 2, ZF + 0.011), (w, H, 0.022), 0.004, "slab")
        if k == 1:
            # (the mirror in a beaded frame)
            box(P, "paint", (cx, (dy0 + dy1) / 2 + 0.05, ZF + 0.025), (w - 0.1, H - 0.3, 0.008), 0.004, "frame")
            box(P, "mirror", (cx, (dy0 + dy1) / 2 + 0.05, ZF + 0.03), (w - 0.14, H - 0.34, 0.004), 0, "mirror")
            glints(P, cx, (dy0 + dy1) / 2 + 0.05, ZF + 0.034, w - 0.14, H - 0.34)
        else:
            for (py, ph) in (((dy0 + dy1) / 2 + H * 0.2, H * 0.48), (dy0 + H * 0.17, H * 0.26)):
                for d in (0.0,):
                    box(P, "paint", (cx, py, ZF + 0.024 + d), (w - 0.12, ph, 0.006), 0.003, "bead")
                    box(P, "paint", (cx, py, ZF + 0.026), (w - 0.16, ph - 0.04, 0.004), 0.002, "inset")
        parts = [o for o in scene.objects if o.name not in before]
        parts += knob(P, "brass", cx + dx * (w / 2 - 0.045), 1.05, ZF + 0.022)
        under(e, parts)
        hinges(P, "brass", h - dx * 0.002, (dy0 + 0.25, dy1 - 0.2), ZF + 0.012)


# ── 2 · walnut, mid-century: tapered splayed legs, slab doors, a long brass bar pull ──────────────────────────────────
def walnut():
    P = piece("wardrobe.2")
    legs = 0.2
    t = carcass(P, "wood", legs, 1.92, 0.026)
    for x, z in ((W0 + 0.07, 0.1), (W1 - 0.07, 0.1), (W0 + 0.07, ZF - 0.06), (W1 - 0.07, ZF - 0.06)):
        sx = -0.03 if x < 1 else 0.03
        sz = -0.03 if z < 0.3 else 0.03
        tube(P, "wood-dark", [(x, legs, z), (x + sx, 0.0, z + sz)], 0.018, "leg", 10)
        cyl(P, "brass", (x + sx, 0.0, z + sz), 0.014, 0.025, 10, "ferrule")
    # (a recessed plinth rail under the box)
    box(P, "wood-dark", ((W0 + W1) / 2, legs - 0.02, 0.32), (W1 - W0 - 0.06, 0.04, D - 0.06), 0.004, "rail")
    interior(P, W0 + t, W1 - t, legs + t, 1.92 - t, D - 0.06, 5)
    dy0, dy1 = legs + 0.01, 1.91
    for k, (h, sw, dx) in enumerate(((W0, -1.85, 1), (W1, 1.85, -1))):
        e = door(P, k, (h, dy0, ZF), swing=sw)
        w = (W1 - W0) / 2 - 0.004
        cx = h + dx * w / 2
        before = set(o.name for o in scene.objects)
        box(P, "wood", (cx, (dy0 + dy1) / 2, ZF + 0.011), (w, dy1 - dy0, 0.022), 0.003, "slab")
        # (a vertical brass bar along the door's meeting edge)
        bx = cx + dx * (w / 2 - 0.04)
        cyl(P, "brass", (bx, 0.75, ZF + 0.04), 0.008, 0.6, 12, "bar")
        for y in (0.78, 1.32):
            cyl(P, "brass", (bx, y, ZF + 0.022), 0.006, 0.02, 8, "standoff", "z")
        parts = [o for o in scene.objects if o.name not in before]
        under(e, parts)


# ── 3 · sliding mirror doors: aluminium frames on a top and bottom track, a white carcass ─────────────────────────────
def sliding():
    P = piece("wardrobe.3")
    legs = 0.04
    t = carcass(P, "paint", legs, 2.0)
    box(P, "paint", ((W0 + W1) / 2, legs / 2, 0.32), (W1 - W0, legs, D), 0.003, "base")
    # (the tracks)
    for y in (legs + 0.03, 1.97):
        box(P, "metal", ((W0 + W1) / 2, y, ZF + 0.045), (W1 - W0 - 0.02, 0.03, 0.09), 0.003, "track")
    interior(P, W0 + t, W1 - t, legs + t, 2.0 - t, D - 0.06, 2)
    w = (W1 - W0) / 2 + 0.03
    for k, (cx, z, sl) in enumerate((((W0 + W1) / 2 - w / 2 + 0.015, ZF + 0.025, None), ((W0 + W1) / 2 + w / 2 - 0.015, ZF + 0.065, -(w - 0.04)))):
        e = door(P, k, (cx, legs + 0.045, z), slide=sl if sl is not None else 0.0)
        before = set(o.name for o in scene.objects)
        y0, y1 = legs + 0.045, 1.955
        H = y1 - y0
        for x in (cx - w / 2 + 0.012, cx + w / 2 - 0.012):
            box(P, "metal", (x, (y0 + y1) / 2, z), (0.024, H, 0.03), 0.004, "stile")
        for y in (y0 + 0.02, y1 - 0.02):
            box(P, "metal", (cx, y, z), (w - 0.04, 0.04, 0.026), 0.004, "rail")
        box(P, "mirror", (cx, (y0 + y1) / 2, z), (w - 0.04, H - 0.07, 0.008), 0, "mirror")
        glints(P, cx, (y0 + y1) / 2, z + 0.006, w - 0.04, H - 0.07)
        parts = [o for o in scene.objects if o.name not in before]
        under(e, parts)


# ── 4 · a rustic armoire: pine, an arched crown, chunky stiles, iron strap hinges and a latch, bun feet ─────────────
def rustic():
    P = piece("wardrobe.4")
    legs = 0.12
    t = carcass(P, "wood", legs, 1.95, 0.035)
    for x in (W0 + 0.06, W1 - 0.06):
        for z in (0.08, ZF - 0.05):
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.06)
            bmesh.ops.scale(bm, vec=Vector((1, 1, 1.0)), verts=bm.verts)
            bmesh.ops.translate(bm, vec=K(x, 0.06, z), verts=bm.verts)
            obj("bun", bm, "wood-dark", P, smooth=True)
    box(P, "wood", ((W0 + W1) / 2, legs + 0.02, 0.32), (W1 - W0 + 0.04, 0.05, D + 0.04), 0.008, "base")
    # (the arched crown board, thick, on a flat cornice)
    cornice(P, "wood", 1.95, big=True)
    bm = bmesh.new()
    arc = [((W0 + W1) / 2 + 0.64 * math.cos(a), 2.05 + 0.08 * math.sin(a)) for a in [math.pi * i / 24 for i in range(25)]]
    vs = [bm.verts.new(K(x, y, ZF + 0.03)) for x, y in [(W0 - 0.04, 2.05)] + arc[::-1][1:-1] + [(W1 + 0.04, 2.05)]]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=Vector((0, 0.05, 0)), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj("crown", bm, "wood", P)
    interior(P, W0 + t, W1 - t, legs + 0.05, 1.95 - t, D - 0.07, 7)
    dy0, dy1 = legs + 0.05, 1.93
    for k, (h, sw, dx) in enumerate(((W0 + t * 0.2, -1.8, 1), (W1 - t * 0.2, 1.8, -1))):
        e = door(P, k, (h, dy0, ZF), swing=sw)
        w = (W1 - W0) / 2 - 0.006
        cx = h + dx * w / 2
        before = set(o.name for o in scene.objects)
        H = dy1 - dy0
        # (planked: four boards, two battens)
        for j in range(4):
            bx = cx - w / 2 + w / 8 + j * w / 4
            box(P, "wood", (bx, (dy0 + dy1) / 2, ZF + 0.014), (w / 4 - 0.004, H, 0.028), 0.005, "plank")
        for y in (dy0 + 0.25, dy1 - 0.25):
            box(P, "wood-dark", (cx, y, ZF + 0.034), (w - 0.04, 0.1, 0.014), 0.004, "batten")
            # (an iron strap hinge across the batten from the hinge side)
            box(P, "iron", (h + dx * 0.16, y, ZF + 0.043), (0.32, 0.03, 0.004), 0.001, "strap")
            for j in range(3):
                cyl(P, "iron", (h + dx * (0.05 + j * 0.11), y, ZF + 0.045), 0.006, 0.004, 6, "nail", "z")
        parts = [o for o in scene.objects if o.name not in before]
        if k == 0:
            # (the latch: a ring pull on a plate)
            parts.append(box(P, "iron", (cx + w / 2 - 0.05, 1.05, ZF + 0.03), (0.05, 0.12, 0.006), 0.002, "plate"))
            bm = bmesh.new()
            bmesh.ops.create_circle(bm, cap_ends=False, segments=16, radius=0.03)
            ring = [K(cx + w / 2 - 0.05 + v.co.x, 1.02 + v.co.y, ZF + 0.04) for v in bm.verts]
            bm.free()
            parts.append(tube(P, "iron", ring + [ring[0]], 0.004, "ring", 6))
        under(e, parts)


# ── 5 · modern white: handleless gloss, long vertical chrome pulls, a reveal at the base ─────────────────────────────
def modern():
    P = piece("wardrobe.5")
    legs = 0.06
    t = carcass(P, "paint", legs, 2.02, 0.019)
    box(P, "metal", ((W0 + W1) / 2, legs / 2, 0.3), (W1 - W0 - 0.06, legs, D - 0.06), 0.002, "reveal")
    interior(P, W0 + t, W1 - t, legs + t, 2.02 - t, D - 0.05, 9)
    dy0, dy1 = legs + 0.005, 2.015
    for k, (h, sw, dx) in enumerate(((W0, -1.9, 1), (W1, 1.9, -1))):
        e = door(P, k, (h, dy0, ZF), swing=sw)
        w = (W1 - W0) / 2 - 0.002
        cx = h + dx * w / 2
        before = set(o.name for o in scene.objects)
        box(P, "paint", (cx, (dy0 + dy1) / 2, ZF + 0.01), (w, dy1 - dy0, 0.02), 0.002, "slab")
        bx = cx + dx * (w / 2 - 0.035)
        box(P, "metal", (bx, 1.05, ZF + 0.035), (0.016, 0.9, 0.012), 0.004, "pull")
        for y in (0.62, 1.48):
            box(P, "metal", (bx, y, ZF + 0.024), (0.012, 0.02, 0.016), 0.002, "post")
        parts = [o for o in scene.objects if o.name not in before]
        under(e, parts)


# ── the walk-in closet (3 × 2 tiles): a U of open units round a padded bench, a long mirror ─────────────────────────
def walkin():
    P = piece("walkin_closet.0")
    T = 0.025
    H = 2.2
    # (the back run, 0.6 deep along the wall: a double hang, a tower of shelves and drawers, a long hang)
    x0, x1 = 0.02, 2.98
    # (each board off the others' planes — in one they flickered)
    box(P, "inner", (1.5, (H - 0.004) / 2, 0.03), (x1 - x0 - 2 * T, H - 0.004, 0.02), 0, "backboard")
    for x in (x0 + T / 2, x1 - T / 2):
        box(P, "wood", (x, H / 2, 0.33), (T, H, 0.6), 0.003, "upright")
    for x in (1.2, 1.8):
        box(P, "wood", (x, (H - T) / 2 + 0.06, 0.33), (T, H - T - 0.12, 0.596), 0.003, "upright")
    box(P, "wood", (1.5, H - T / 2, 0.33), (x1 - x0 - 2 * T, T, 0.6 - 0.004), 0.003, "top")
    box(P, "wood", (1.5, 0.06, 0.33), (x1 - x0 - 2 * T, 0.12, 0.6 - 0.004), 0.004, "plinth")
    # (left: two rails, shirts over trousers)
    for rail in (1.95, 1.0):
        cyl(P, "metal", (x0 + T, rail, 0.33), 0.012, 1.2 - x0 - 1.5 * T, 12, "rail", "x")
        for i in range(18):
            x = x0 + 0.08 + i * 0.061
            hanger(P, x, rail, 0.33, (0.33 - 0.04 - 0.012) / 0.3)
            k = (["shirt", "knit", "shirt"][i % 3]) if rail > 1.5 else "trousers"
            garment(P, x, rail - 0.05, 0.33, k, CLOTH_ROLES[(i * 5 + int(rail * 3)) % 6], i + int(rail * 100), 0.29)
    # (the tower: shelves of folded piles, then four drawers with pulls)
    for j, y in enumerate((1.25, 1.5, 1.75, 2.0)):
        box(P, "wood", (1.5, y, 0.33), (0.6 - T, 0.02, 0.58), 0.003, "towershelf")
        for k in range(3):
            box(P, CLOTH_ROLES[(j + k) % 6], (1.5 + (k - 1) * 0.17, y + 0.04 + 0.0, 0.36), (0.15, 0.06 + 0.02 * ((j + k) % 2), 0.26), 0.01, "pile")
    for j in range(4):
        y = 0.18 + j * 0.24
        box(P, "wood", (1.5, y + 0.11, 0.61), (0.56, 0.22, 0.02), 0.004, "drawer")
        cyl(P, "brass", (1.42, y + 0.11, 0.625), 0.006, 0.16, 8, "pull", "x")
    # (right: one long hang — coats and dresses — and a shelf of shoes over it)
    cyl(P, "metal", (1.8 + T / 2, 1.85, 0.33), 0.012, x1 - 1.8 - T, 12, "rail", "x")
    for i in range(17):
        x = 1.88 + i * 0.062
        hanger(P, x, 1.85, 0.33, (0.33 - 0.04 - 0.012) / 0.3)
        garment(P, x, 1.8, 0.33, ["coat", "dress", "coat", "knit", "dress", "shirt"][i % 6], CLOTH_ROLES[(i * 7 + 1) % 6], 50 + i, 0.29)
    box(P, "wood", (2.39, 1.98, 0.33), (1.16, 0.02, 0.58), 0.003, "hatshelf")
    for i in range(3):
        box(P, "card", (1.98 + i * 0.38, 2.08, 0.3), (0.3, 0.18, 0.36), 0.004, "box")
    # (the two side runs, 0.5 deep, out from the back toward the room: shoe shelves on the left, a long mirror ending the
    # right)
    for side, xs in ((-1, (x0, x0 + 0.5)), (1, (x1 - 0.5, x1))):
        xa, xb = xs
        # (the run from just past the back run's front (0.63) to 1.6: its back, two ends, a top and a plinth, each off
        # the others' planes — in one they flickered, dark blotches)
        za, zb = 0.632, 1.6
        zm = (za + zb) / 2
        bx0, bx1 = (xa, xa + 0.02) if side < 0 else (xb - 0.02, xb)
        box(P, "inner", ((bx0 + bx1) / 2, (H - 0.004) / 2, zm), (0.02, H - 0.004, zb - za - 2 * T), 0, "sideback")
        ex0, ex1 = (xa + 0.02, xb) if side < 0 else (xa, xb - 0.02)
        for z in (za + T / 2, zb - T / 2):
            box(P, "wood", ((ex0 + ex1) / 2, H / 2, z), (ex1 - ex0, H, T), 0.003, "sideend")
        box(P, "wood", ((ex0 + ex1) / 2, H - T / 2, zm), (ex1 - ex0 - 0.004, T, zb - za - 2 * T), 0.003, "sidetop")
        box(P, "wood", ((ex0 + ex1) / 2, 0.06, zm), (ex1 - ex0 - 0.004, 0.12, zb - za - 2 * T), 0.004, "sideplinth")
        if side < 0:
            for j, y in enumerate((0.35, 0.65, 0.95, 1.25, 1.55, 1.85)):
                box(P, "wood", ((xa + xb) / 2, y, 1.1), (xb - xa - 0.02, 0.018, 0.96), 0.003, "shoeshelf")
                for k in range(3):
                    z = 0.75 + k * 0.3
                    role = ["sole", "cloth-b", "wood-dark", "cloth-e", "cloth-a", "sole"][(j + k) % 6]
                    for s in (-1, 1):
                        box(P, role, ((xa + xb) / 2 + 0.06, y + 0.05, z + s * 0.05), (0.25, 0.07, 0.08), 0.02, "shoe")
        else:
            # (shelves of folded piles and bags facing in, its long mirror on the run's end toward the room)
            for j, y in enumerate((0.5, 0.95, 1.4, 1.85)):
                box(P, "wood", ((xa + xb) / 2, y, 1.1), (xb - xa - 0.02, 0.018, 0.96), 0.003, "sideshelf")
                for k in range(3):
                    z = 0.78 + k * 0.3
                    if (j + k) % 3 == 2:
                        box(P, ["cloth-e", "wood-dark", "cloth-a"][j % 3], ((xa + xb) / 2 + 0.02, y + 0.13, z), (0.14, 0.24, 0.26), 0.03, "bag")
                    else:
                        for n in range(3 + (j + k) % 2):
                            box(P, CLOTH_ROLES[(j * 3 + k + n) % 6], ((xa + xb) / 2 + 0.02, y + 0.03 + n * 0.03, z), (0.3, 0.028, 0.24), 0.008, "pile")
            box(P, "wood", ((xa + xb) / 2, H / 2, 1.6 + 0.012), (0.5, H, 0.02), 0.003, "mirrorback")
            box(P, "mirror", ((xa + xb) / 2, 1.05, 1.6 + 0.025), (0.42, 1.8, 0.006), 0, "mirror")
            glints(P, (xa + xb) / 2, 1.05, 1.6 + 0.03, 0.42, 1.8)
    # (a padded bench in the middle)
    # (toward the open side: room to stand between it and the back run, facing the clothes)
    # (0.8 long: room past each end for a body to walk round it)
    box(P, "wood-dark", (1.5, 0.2, 1.5), (0.8, 0.04, 0.42), 0.006, "benchframe")
    for x in (1.15, 1.85):
        for z in (1.34, 1.66):
            box(P, "wood-dark", (x, 0.1, z), (0.04, 0.2, 0.04), 0.004, "benchleg")
    box(P, "cloth-f", (1.5, 0.28, 1.5), (0.8, 0.12, 0.42), 0.04, "cushion")
    # (a round rug under where you stand)
    cyl(P, "cloth-c", (1.5, 0.0, 1.2), 0.75, 0.01, 32, "rug")


oak()
cream()
walnut()
sliding()
rustic()
modern()
walkin()

# (merged a node at a time by role: fewer meshes in the file — doors kept apart, each merged under its own empty)
def merge_under(parent):
    by = {}
    for o in list(parent.children):
        if o.type != "MESH":
            continue
        by.setdefault(o.data.materials[0].name, []).append(o)
    for role, objs in by.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        objs[0].name = f"{parent.name}|{role}"


for p in list(root.children):
    for d in [c for c in p.children if c.type == "EMPTY"]:
        merge_under(d)
    merge_under(p)

# ── soft shadow baked in (plan 138's quality pass): every piece's faces cut to ~7 cm, then Cycles' ambient occlusion of
# the piece alone (its doors away — they're drawn apart, open while it's seen inside) into a colour per face corner
# ("ao", grey): the game darkens each part's colour by it — the inside, the corners, between the clothes.
AO_L = float(__import__("os").environ.get("AO_L", "0.1"))


def cut_long(o, L):
    """Big flat faces (panels, backs, shelves) cut to a grid of about L: the shade needs points to change across them.
    The smooth things — clothes, rails, hangers — are dense enough as they are."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for _ in range(7):
        big = [f for f in bm.faces if not f.smooth and f.calc_area() > (L * 1.4) ** 2]
        long_ = {e for f in big for e in f.edges if e.calc_length() > L}
        # (and a long smooth thing — a rail 1.1 m across — along its length: with points only at its ends inside the
        # cups it baked black end to end)
        long_ |= {e for f in bm.faces if f.smooth for e in f.edges if e.calc_length() > L * 1.5}
        long_ = list(long_)
        if not long_:
            break
        bmesh.ops.subdivide_edges(bm, edges=long_, cuts=1, use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()


def soften(o, passes=5):
    """The baked shade blurred across each flat run of faces: a coarse grid's points interpolated left blotches on
    plain paint. Points are kept apart by which way their face looks (a board's inside never bleeds onto its outside)."""
    me = o.data
    col = me.color_attributes["ao"].data
    key_of = {}
    val = {}
    cnt = {}
    for poly in me.polygons:
        n = poly.normal
        # (a smooth face's corners one with the vertex's others: keyed by facing, a curve split into patches)
        nk = None if poly.use_smooth else (round(n.x * 4), round(n.y * 4), round(n.z * 4))
        for li in poly.loop_indices:
            k = (me.loops[li].vertex_index, nk)
            key_of[li] = k
            val[k] = val.get(k, 0.0) + col[li].color[0]
            cnt[k] = cnt.get(k, 0) + 1
    for k in val:
        val[k] /= cnt[k]
    nbr = {}
    # (neighbours: the same facing at the vertices an edge joins)
    by_v = {}
    for k in val:
        by_v.setdefault(k[0], []).append(k)
    for e in me.edges:
        a, b = e.vertices
        for ka in by_v.get(a, ()):
            for kb in by_v.get(b, ()):
                if ka[1] == kb[1]:
                    nbr.setdefault(ka, []).append(kb)
                    nbr.setdefault(kb, []).append(ka)
    for _ in range(passes):
        nv = {}
        for k, v in val.items():
            ns = nbr.get(k)
            nv[k] = v if not ns else 0.5 * v + 0.5 * sum(val[x] for x in ns) / len(ns)
        val = nv
    for li, k in key_of.items():
        v = val[k]
        col[li].color = (v, v, v, 1.0)


scene.render.engine = "CYCLES"
scene.cycles.samples = int(__import__("os").environ.get("AO_SAMPLES", "256"))
scene.cycles.device = "CPU"
if scene.world is None:
    scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = 0.35
scene.render.bake.target = "VERTEX_COLORS"
meshes = [o for o in scene.objects if o.type == "MESH"]
for p in list(root.children):
    mine = [o for o in p.children_recursive if o.type == "MESH"]
    # (a mirror's glints take no part: in front of their glass they shaded it — they're light, 1)
    glint = [o for o in mine if o.name.endswith("|glint")]
    body = [o for o in p.children if o.type == "MESH" and o not in glint]
    # (a door: every mesh under its empty, baked together — its pull shades its slab)
    doors = [[m for m in d.children if m.type == "MESH" and m not in glint] for d in p.children if d.type == "EMPTY"]
    for o in mine:
        if o not in glint:
            cut_long(o, AO_L if o in body else AO_L * 1.6)
        ca = o.data.color_attributes.new("ao", "BYTE_COLOR", "CORNER")
        o.data.color_attributes.active_color = ca
        # (the exporter's "ACTIVE" reads the render colour: the same one)
        o.data.color_attributes.render_color_index = o.data.color_attributes.active_color_index
    for o in glint:
        for c in o.data.color_attributes["ao"].data:
            c.color = (1.0, 1.0, 1.0, 1.0)
    # (the body baked with its doors gone; each door alone)
    for group in [body] + [d for d in doors if d]:
        for o in meshes:
            o.hide_render = o not in group
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.bake(type="AO", use_selected_to_active=False)
    for o in mine:
        if o not in glint:
            soften(o)
    print("  ao:", p.name, len(body), "parts,", len(doors), "door parts")
for o in meshes:
    o.hide_render = False

tris = {}
for p in root.children:
    n = 0
    for o in p.children_recursive:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            n += len(o.data.loop_triangles)
    tris[p.name] = n

for o in scene.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_extras=True,
    export_meshopt_compression_enable=True,
    export_vertex_color="ACTIVE",
    use_selection=False,
)
print("wardrobes:", tris, "->", OUT)
