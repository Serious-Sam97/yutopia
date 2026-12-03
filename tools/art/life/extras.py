# Plan 134 phase 4 — the extras and the glasses, modelled in code on the new body (as shoes.py and hats.py): what's
# carried and worn small — bags with their piping, zips, pockets, buckles and padded straps lying over the body; a
# watch's case, bezel, dial, hands, crown and strap; glasses' shaped rims, bridge, hinges, temples hooked behind the
# ears, nose pads and lenses; a necklace's links and pendant; a knitted scarf wound round the neck, its ends fringed; a
# tie's knot and blade; a lanyard's clip and badge; mittens; bangles and beads; hoops; a walkman, its wire and its
# headphones. Each part's points go with the body: a rigid piece with one joint (a bag's body with `pack`, which swings
# it), what lies on the skin with the skin's nearest points' weights.
#   blender -b bs-WHO.blend -P tools/art/life/extras.py -- OUT_DIR NAME[,…]|all [--stills DIR] [--game]
# (NAME: extra-KIND or eyewear-KIND; --game: into OUT_DIR/NAME.glb, the person file told)
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1].split(",")
STILLS = argv[argv.index("--stills") + 1] if "--stills" in argv else None
GAME = "--game" in argv
WHO = "woman" if "woman" in os.path.basename(bpy.data.filepath) else "man"
FWD = np.array([0.0, -1.0, 0.0])
LEFT = np.array([1.0, 0.0, 0.0])
UP = np.array([0.0, 0.0, 1.0])


def smooth(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


# ── the body ────────────────────────────────────────────────────────────────────────────────────────────
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = bpy.data.objects["body"]
me = body.data
P0 = np.array([body.matrix_world @ v.co for v in me.vertices])
TRI = []
for p in me.polygons:
    vs = list(p.vertices)
    for k in range(1, len(vs) - 1):
        TRI.append((vs[0], vs[k], vs[k + 1]))
TRI = np.array(TRI)
BODY = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI])
JN = [b.name for b in rig.data.bones]
BW = np.zeros((len(P0), len(JN)))
gmap = {g.index: g.name for g in body.vertex_groups}
for v in me.vertices:
    for g in v.groups:
        n = gmap.get(g.group)
        if n in JN:
            BW[v.index, JN.index(n)] = g.weight
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)
KD = KDTree(len(P0))
for i, p in enumerate(P0):
    KD.insert(Vector(tuple(map(float, p))), i)
KD.balance()


def joint(n):
    return np.array(rig.data.bones[n].head_local)


def on_skin(p, off=0.0):
    """the skin's nearest point to p, `off` out along its normal (turned out of the body)"""
    hit = BODY.find_nearest(Vector(tuple(map(float, p))))
    q, n = np.array(hit[0]), np.array(hit[1])
    # (the face's normal turned out of the body: the mesh's own face in here and there — a strap laid "out" went in)
    # (on the trunk — its skin's nearest point weighted to it — out is away from the trunk's middle line)
    vi = KD.find(Vector(tuple(map(float, q))))[1]
    if BW[vi, [JN.index(j) for j in ("hips", "spine", "chest", "neck") if j in JN]].sum() > 0.5:
        c = np.array([0.0, joint("chest")[1] * 0.5, q[2]])
        if (q - c) @ n < 0:
            n = -n
    return q + n * off, n


# (the trunk's skin alone — what its bones carry: a strap's coat shape out from it, never from a hanging arm's)
_TJ = [JN.index(j) for j in ("hips", "spine", "chest", "neck") if j in JN]
_TT = TRI[(BW[TRI][:, :, _TJ].sum(2) > 0.5).all(1)]
TRUNK = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in _TT])


def trunk_out(p):
    """the trunk's way out at its nearest point to p: its face's normal turned away from the trunk's middle (over the
    shoulders, from the chest's height — up)"""
    hit = TRUNK.find_nearest(Vector(tuple(map(float, p))))
    q, n = np.array(hit[0]), np.array(hit[1])
    ch = joint("chest")
    c = np.array([0.0, ch[1] * 0.5, min(q[2], ch[2])])
    return -n if (q - c) @ n < 0 else n


def on_trunk(p, off=0.0):
    """the trunk's nearest point to p, `off` out along its way out (trunk_out)"""
    hit = TRUNK.find_nearest(Vector(tuple(map(float, p))))
    q = np.array(hit[0])
    n = trunk_out(p)
    return q + n * off, n


def lay(P, off, on=None):
    """a path laid on the skin (or `on`'s), `off` out"""
    on = on or on_skin
    return np.array([on(p, off)[0] for p in P])


def ring_round(c, axis, n=48, off=0.0, slab=0.006, reach=0.2, bones=None):
    """the body's section round `c` across `axis` (its outline as a radius each way, its biggest), `off` out — of the
    skin `bones` move only, if given (by the wrist the thigh is as near as the wrist's own other side)"""
    axis = unit(axis)
    a = unit(np.cross(axis, UP if abs(axis[2]) < 0.9 else LEFT))
    b = np.cross(axis, a)
    d = P0 - c
    m = (np.abs(d @ axis) < slab) & (np.linalg.norm(d - np.outer(d @ axis, axis), axis=1) < reach)
    if bones:
        m &= BW[:, [JN.index(b_) for b_ in bones if b_ in JN]].sum(1) > 0.5
    q = d[m]
    ang = np.arctan2(q @ b, q @ a)
    rad = np.hypot(q @ a, q @ b)
    R = np.zeros(n)
    for k in range(n):
        lo = -math.pi + 2 * math.pi * k / n
        sel = (ang >= lo) & (ang < lo + 2 * math.pi / n)
        R[k] = rad[sel].max() if sel.any() else np.nan
    ok = ~np.isnan(R)
    R = np.interp(np.arange(n), np.where(ok)[0], R[ok], period=n)
    for _ in range(2):
        R = 0.5 * R + 0.25 * (np.roll(R, 1) + np.roll(R, -1))
    th = -math.pi + 2 * math.pi * (np.arange(n) + 0.5) / n
    return np.array([c + (a * math.cos(t) + b * math.sin(t)) * (r + off) for t, r in zip(th, R, strict=True)]), a, b


# ── shapes ──────────────────────────────────────────────────────────────────────────────────────────────
def tube(rings, cap=True):
    R, N = len(rings), len(rings[0])
    V = [tuple(map(float, p)) for r in rings for p in r]
    F = []
    for i in range(R - 1):
        for k in range(N):
            k2 = (k + 1) % N
            F.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    if cap:
        for ring_i, rev in ((0, True), (R - 1, False)):
            c = len(V)
            V.append(tuple(map(float, np.mean(rings[ring_i], 0))))
            for k in range(N):
                k2 = (k + 1) % N
                f = (c, ring_i * N + k, ring_i * N + k2)
                F.append(f[::-1] if rev else f)
    return V, F


def resample(P, step):
    P = np.array(P, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    if d[-1] < step:
        return P
    u = np.linspace(0, d[-1], max(2, int(d[-1] / step) + 1))
    return np.stack([np.interp(u, d, P[:, c]) for c in range(3)], 1)


def sline(P, n=3, closed=False):
    P = np.array(P, float)
    for _ in range(n):
        Q = P.copy()
        if closed:
            Q = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
        else:
            Q[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
        P = Q
    return P


def tubes(paths, r, nr=8, flat=1.0, up=None, closed=False):
    """tubes along paths (r a number or per point); `flat` squashes them across `up` (a strap, a ribbon)"""
    V, F = [], []
    for P in paths:
        P = np.array(P, float)
        if closed:
            P = np.vstack([P, P[:1]])
        if len(P) < 2:
            continue
        rr = np.full(len(P), r) if np.ndim(r) == 0 else np.asarray(r)
        if len(rr) < len(P):
            rr = np.concatenate([rr, rr[: len(P) - len(rr)]])
        rings = []
        for i in range(len(P)):
            d = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
            ref = UP if up is None else up(P[i])
            a = np.cross(d, ref)
            if np.linalg.norm(a) < 1e-6:
                a = np.cross(d, LEFT)
            a = unit(a)
            b = np.cross(d, a)
            rings.append([P[i] + (a * math.cos(q) * flat + b * math.sin(q)) * rr[i] for q in np.linspace(0, 2 * math.pi, nr, endpoint=False)])
        v, f = tube(rings, cap=not closed)
        o = len(V)
        V += v
        F += [tuple(i + o for i in ff) for ff in f]
    return V, F


def rbox(c, ex, ey, ez, h, r, n=6):
    """a rounded box: centre c, axes ex ey ez, half sides h, its edges r round"""
    ex, ey, ez = unit(ex), unit(ey), unit(ez)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n, use_grid_fill=True)
    V = np.array([v.co[:] for v in bm.verts])
    F = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    hx, hy, hz = h
    inner = np.array([max(hx - r, 1e-4), max(hy - r, 1e-4), max(hz - r, 1e-4)])
    P = V * np.array([hx, hy, hz])
    Q = np.clip(P, -inner, inner)
    D = P - Q
    L = np.linalg.norm(D, axis=1, keepdims=True)
    P = Q + D / np.maximum(L, 1e-9) * r
    W = c + np.outer(P[:, 0], ex) + np.outer(P[:, 1], ey) + np.outer(P[:, 2], ez)
    return [tuple(map(float, p)) for p in W], F


def disc(c, n_, a, r, depth, seg=24):
    """a short cylinder: face c, axis n_ (out), `a` a way across it"""
    n_ = unit(n_)
    a = unit(a - n_ * (a @ n_))
    b = np.cross(n_, a)
    rings = [[c - n_ * depth * t + (a * math.cos(q) + b * math.sin(q)) * r for q in np.linspace(0, 2 * math.pi, seg, endpoint=False)] for t in (1, 0)]
    return tube(rings)


def ball(c, r, n=8, squash=(1, 1, 1)):
    rings = []
    for i in range(1, n):
        el = -math.pi / 2 + math.pi * i / n
        rings.append([c + np.array([math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)]) * r * np.array(squash)
                      for az in np.linspace(0, 2 * math.pi, 2 * n, endpoint=False)])
    return tube(rings)


def dashes(P, out, lift=0.0004, step=0.0034, dash=0.0022, w=0.00055):
    """stitches along P: a short raised dash each (a quad in the game's files); `out(p)` the surface's way out there"""
    P = resample(P, 0.001)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    V, F = [], []
    for u in np.arange(step / 2, d[-1] - dash, step):
        a = np.array([np.interp(u, d, P[:, c]) for c in range(3)])
        b = np.array([np.interp(u + dash, d, P[:, c]) for c in range(3)])
        n = out((a + b) / 2)
        t = unit(b - a)
        sd = np.cross(n, t)
        o = len(V)
        for base in (a, b):
            for q in (-1, 1):
                V.append(tuple(map(float, base + n * (lift + w) + sd * w * q)))
        F.append((o, o + 1, o + 3, o + 2))
    return V, F


def zip_teeth(P, out, w=0.0028):
    """a zip: its teeth along P, alternate sides, a hair proud"""
    P = resample(P, 0.0016)
    V, F = [], []
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]
        n = out(a)
        t = unit(b - a)
        sd = np.cross(n, t) * (1 if i % 2 else -1)
        o = len(V)
        for q in ((0, 0), (1, 0), (1, 1), (0, 1)):
            V.append(tuple(map(float, a + t * 0.0012 * q[0] + sd * w * q[1] + n * 0.0008)))
        F.append((o, o + 1, o + 2, o + 3))
    return V, F


def strap(P, out, width, thick):
    """a flat strap along P, lying on the surface whose way out is `out(p)`"""
    P = np.array(P, float)
    rows = []
    for s_ in (-1, 1):
        row = []
        for i in range(len(P)):
            t = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
            n = out(P[i])
            sd = unit(np.cross(n, t))
            row.append(P[i] + sd * width / 2 * s_)
        rows.append(np.array(row))
    V, F = [], []
    m = len(P)
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for j in range(m - 1):
        F.append((j, j + 1, m + j + 1, m + j))
    o = mesh_obj("thk", V, F)
    so = o.modifiers.new("so", "SOLIDIFY")
    so.thickness = thick
    # (centred on its line: which way a face's normal points is the mesh's own, and one-sided the strap went into the
    # body in places)
    so.offset = 0.0
    so.use_even_offset = False
    V2, F2 = apply_mods(o)
    bpy.data.objects.remove(o)
    return [tuple(map(float, p)) for p in V2], F2


def mesh_obj(name, V, F):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, p)) for p in V], [], [tuple(f) for f in F])
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    for p in m.polygons:
        p.use_smooth = True
    return o


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    V = np.array([v.co[:] for v in m.vertices])
    F = [tuple(p.vertices) for p in m.polygons]
    e.to_mesh_clear()
    return V, F


def drape(P, off, keep_ends=True, taut=False, on=None, passes=2):
    """a path laid on the skin and smoothed, twice, then laid again (smoothed last it sank into the chest); `taut`: a
    strap pulled tight — across a hollow (under a bust, the small of the back) on the chord, not down into it"""
    P = np.array(P, float)
    a, b = P[0].copy(), P[-1].copy()
    on = on or on_skin
    for _ in range(passes):
        P = sline(lay(P, off, on), 2)
    P = lay(P, off, on)
    if taut:
        for _ in range(40):
            for i in range(1, len(P) - 1):
                mid = (P[i - 1] + P[i + 1]) / 2
                # (out: from the skin to the point — it stands off it; the mesh's own normals face in here and there)
                n = unit(P[i] - on(P[i])[0])
                if (mid - P[i]) @ n > 0:
                    P[i] = mid
    if keep_ends:
        P[0], P[-1] = a, b
    return P


def skin_out(p):
    return on_skin(p)[1]


# ── each thing ──────────────────────────────────────────────────────────────────────────────────────────
# a part: (role, V, F, weights) — weights "skin" (the skin's nearest) or a joint's name (rigid on it); role "main" in
# their colour, "bag" in their colour on the pack's joint, the rest as made (metal, stitch, zip, lens, dial, strap…)
EYE = (joint("eyeL") + joint("eyeR")) / 2
EAR = {"L": joint("earL"), "R": joint("earR")}


def eyewear(kind):
    spec = {
        "glasses": {"w": 0.025, "h": 0.017, "k": 3.4, "t": 0.0019},
        "round": {"w": 0.022, "h": 0.022, "k": 2.0, "t": 0.0012, "metal": True},
        "sunglasses": {"w": 0.027, "h": 0.019, "k": 3.0, "t": 0.0028, "lens": True},
        "aviators": {"w": 0.028, "h": 0.019, "k": 2.4, "t": 0.0011, "drop": 0.011, "lens": True, "metal": True},
        "cateye": {"w": 0.026, "h": 0.016, "k": 3.0, "t": 0.0028, "lift": 0.009},
        "halfrim": {"w": 0.025, "h": 0.016, "k": 3.4, "t": 0.0022, "half": True},
        "goggles": {"w": 0.072, "h": 0.024, "k": 3.0, "t": 0.0045, "lens": True, "one": True},
    }[kind]
    parts = []
    eyeL, eyeR = joint("eyeL"), joint("eyeR")
    front_y = min(on_skin(EYE + FWD * 0.03)[0][1], EYE[1] - 0.02) - 0.006
    rims = []
    centres = [np.array([0.0, front_y - 0.004, EYE[2]])] if spec.get("one") else [np.array([e[0], front_y, e[2] + 0.001]) for e in (eyeL, eyeR)]
    for c in centres:
        sx = 1 if c[0] >= 0 else -1
        ring = []
        for q in np.linspace(0, 2 * math.pi, 64, endpoint=False):
            cq, sq = math.cos(q), math.sin(q)
            x = spec["w"] * np.sign(cq) * abs(cq) ** (2 / spec["k"])
            z = spec["h"] * np.sign(sq) * abs(sq) ** (2 / spec["k"])
            if spec.get("lift") and sq > 0 and cq * sx > 0:
                z += spec["lift"] * (sq * abs(cq)) ** 1.5
            if spec.get("drop") and sq < 0:
                z -= spec["drop"] * (abs(sq) ** 2) * (1 - 0.5 * cq * sx)
            p = c + LEFT * x + UP * z
            # (wrapped back round the face toward the temples)
            p = p + (-FWD) * 0.18 * (abs(p[0]) - abs(c[0]) * 0.6) ** 2 * (1 if spec.get("one") else 0.6) * 10
            ring.append(p)
        rims.append((c, np.array(ring)))
    for c, ring in rims:
        if spec.get("half"):
            top = ring[(np.arange(64) < 32)]
            v, f = tubes([np.vstack([ring[60:], ring[:36]])], spec["t"], nr=8, flat=0.7, up=lambda p: FWD)
            parts.append(("main", v, f, "head"))
            lo = np.vstack([ring[35:61]])
            v, f = tubes([lo], 0.0004, nr=4)
            parts.append(("metal", v, f, "head"))
        else:
            v, f = tubes([ring], spec["t"], nr=8, flat=0.6 if not spec.get("metal") else 1.0, up=lambda p: FWD, closed=True)
            parts.append(("main" if not spec.get("one") else "main", v, f, "head"))
        if spec.get("lens") or spec.get("one"):
            # (the lens: a shallow dome inside the rim)
            rings_ = [c + (r_ - c) * s + (-FWD) * (0.0 + 0.004 * (1 - s * s)) * -1 for s in (1.0, 0.7, 0.35) for r_ in [ring]]
            rings_ = [np.array([c + (p - c) * s - FWD * 0.003 * (1 - s * s) for p in ring]) for s in (0.98, 0.66, 0.33)]
            v, f = tube(rings_)
            parts.append(("lens", v, f, "head"))
    if spec.get("one"):
        # (goggles: a padded frame, a band round the head)
        c, ring = rims[0]
        v, f = tubes([ring + (-FWD) * 0.006], 0.006, nr=10, closed=True)
        parts.append(("cushion", v, f, "head"))
        band = []
        for t in np.linspace(-1, 1, 41):
            ang = t * math.pi * 0.95
            d = np.array([math.sin(ang), -math.cos(ang), 0])
            hit = BODY.ray_cast(Vector(tuple(map(float, np.array([0, EAR["L"][1], EYE[2]]) + d * 0.3))), Vector(tuple(map(float, -d))), 0.4)
            band.append(np.array(hit[0]) + d * 0.012 if hit[0] is not None else np.array([0, EAR["L"][1], EYE[2]]) + d * 0.1)
        band = sline(np.array(band)[3:-3], 3)
        v, f = strap(band, lambda p: unit(p - np.array([0, EAR["L"][1], p[2]])), 0.032, 0.0015)
        parts.append(("strap", v, f, "head"))
        return parts
    # (the bridge over the nose; nose pads on a metal frame)
    cL, rL = rims[0] if rims[0][0][0] > 0 else rims[1]
    cR, rR = rims[1] if rims[0][0][0] > 0 else rims[0]
    inL = rL[np.argmin(rL[:, 0])]
    inR = rR[np.argmax(rR[:, 0])]
    top_ = 0.6 if not spec.get("drop") else 0.75
    bL = cL + (inL - cL) * 1.0 + UP * spec["h"] * top_ * 0.6
    bR = cR + (inR - cR) * 1.0 + UP * spec["h"] * top_ * 0.6
    arch = [bR + (bL - bR) * t + UP * 0.004 * math.sin(t * math.pi) for t in np.linspace(0, 1, 9)]
    v, f = tubes([arch], spec["t"] * 0.9, nr=8, up=lambda p: FWD)
    parts.append(("main", v, f, "head"))
    if spec.get("drop"):
        arch2 = [p + UP * 0.007 for p in arch]
        v, f = tubes([arch2], spec["t"] * 0.8, nr=6)
        parts.append(("main", v, f, "head"))
    if spec.get("metal") or spec.get("drop"):
        for inn, sx in ((inL, 1), (inR, -1)):
            pad = inn + LEFT * (-sx) * 0.002 + (-FWD) * 0.007 - UP * 0.006
            v, f = ball(pad, 0.004, n=6, squash=(0.35, 1, 1.4))
            parts.append(("pad", v, f, "head"))
            v, f = tubes([[inn + (-FWD) * 0.001, pad]], 0.0005, nr=4)
            parts.append(("metal", v, f, "head"))
    # (the temples: from each rim's outer end back along the side of the head, over the ear and down behind it)
    for c, ring, side in ((cL, rL, "L"), (cR, rR, "R")):
        sx = 1 if side == "L" else -1
        end = ring[np.argmax(ring[:, 0] * sx)]
        hinge = end + LEFT * sx * 0.002 + (-FWD) * 0.004
        v, f = rbox(hinge, LEFT, -FWD, UP, (0.0025, 0.004, 0.0035), 0.001, n=2)
        parts.append(("metal", v, f, "head"))
        ear = EAR[side]
        path = []
        for t in np.linspace(0, 1, 16):
            y = hinge[1] + (ear[1] + 0.012 - hinge[1]) * t
            z = hinge[2] + (ear[2] + 0.024 - hinge[2]) * t
            q = np.array([ear[0] + sx * 0.03, y, z])
            hit = BODY.ray_cast(Vector(tuple(map(float, q))), Vector(tuple(map(float, -LEFT * sx))), 0.1)
            x = (np.array(hit[0])[0] + sx * 0.004) if hit[0] is not None else ear[0] + sx * 0.005
            path.append(np.array([x, y, z]))
        for t in np.linspace(0.15, 1, 6):
            path.append(np.array([path[-1][0] - sx * 0.001 * t, ear[1] + 0.012 + 0.02 * t, ear[2] + 0.024 - 0.03 * t * t]))
        path = sline(np.array(path), 2)
        path[0] = hinge
        v, f = tubes([path], spec["t"] * (0.75 if not spec.get("metal") else 0.9), nr=6, flat=0.55 if not spec.get("metal") else 1.0, up=lambda p: LEFT)
        parts.append(("main", v, f, "head"))
        if spec.get("metal"):
            tip = path[-6:]
            v, f = tubes([tip], 0.0016, nr=6)
            parts.append(("tip", v, f, "head"))
    return parts


def arm_bones(S):
    return [f"{b}{S}" for b in ("elbow", "wrist", "forearm", "fingers", "fingers2", "fingers3", "index", "index2", "index3", "thumb",
                                "thumb2", "thumb3", "ring", "ring2", "ring3", "little", "little2", "little3")]


def wrist_frame(S):
    w, e = joint(f"wrist{S}"), joint(f"elbow{S}")
    ax = unit(e - w)
    return w, ax


def watch():
    parts = []
    w, ax = wrist_frame("L")
    c0 = w + ax * 0.035
    ring, a, b = ring_round(c0, ax, n=48, off=0.0015, bones=arm_bones("L"))
    # (the case on the back of the wrist: outward of the arm's middle, the face toward the back of the hand)
    out = unit(LEFT * 1.0 + FWD * 0.15)
    k = int(np.argmax(ring @ out))
    face = ring[k]
    n_ = unit(face - c0 - ax * ((face - c0) @ ax))
    up_ = ax
    centre = face + n_ * 0.004
    v, f = disc(centre + n_ * 0.004, n_, up_, 0.019, 0.009, seg=40)
    parts.append(("metal", v, f, f"wrist"))
    v, f = tubes([[centre + n_ * 0.0045 + (unit(up_) * math.cos(q) + np.cross(n_, unit(up_)) * math.sin(q)) * 0.0185 for q in np.linspace(0, 2 * math.pi, 40, endpoint=False)]], 0.0016, nr=6, closed=True)
    parts.append(("metal", v, f, "wrist"))
    v, f = disc(centre + n_ * 0.0042, n_, up_, 0.0165, 0.0008, seg=40)
    parts.append(("dial", v, f, "wrist"))
    side = np.cross(n_, up_)
    for q, L_, wd in ((0.6, 0.011, 0.0009), (2.2, 0.014, 0.0006)):
        d = unit(up_ * math.cos(q) + side * math.sin(q))
        v, f = rbox(centre + n_ * 0.0052 + d * L_ / 2, d, np.cross(n_, d), n_, (L_ / 2, wd, 0.0003), 0.0002, n=1)
        parts.append(("hands", v, f, "wrist"))
    for i in range(12):
        q = i / 12 * 2 * math.pi
        d = unit(up_ * math.cos(q) + side * math.sin(q))
        v, f = rbox(centre + n_ * 0.005 + d * 0.0145, d, np.cross(n_, d), n_, (0.0012 if i % 3 else 0.002, 0.0004, 0.0002), 0.0001, n=1)
        parts.append(("hands", v, f, "wrist"))
    v, f = disc(centre + side * 0.021 + n_ * 0.0005, side, up_, 0.0022, 0.003, seg=12)
    parts.append(("metal", v, f, "wrist"))
    # (the strap round the wrist, its buckle under it)
    for dz in (-1, 1):
        band = ring + ax * dz * 0.0
    band_c = np.vstack([ring, ring[:1]])
    for off_ax in (0.0,):
        rows = [band_c + ax * (s_ * 0.0095) for s_ in (-1, 1)]
    V, F = [], []
    m = len(band_c)
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for j in range(m - 1):
        F.append((j, j + 1, m + j + 1, m + j))
    o = mesh_obj("thk", V, F)
    so = o.modifiers.new("so", "SOLIDIFY")
    so.thickness = 0.0028
    so.offset = 1.0
    V2, F2 = apply_mods(o)
    bpy.data.objects.remove(o)
    parts.append(("main", [tuple(p) for p in V2], F2, "wrist"))
    kb = int(np.argmin(ring @ out))
    under = ring[kb]
    nb = unit(under - c0 - ax * ((under - c0) @ ax))
    v, f = tubes([[under + nb * 0.004 + ax * 0.011 * math.cos(q) + np.cross(nb, ax) * 0.0 + np.cross(ax, nb) * 0.009 * math.sin(q) for q in np.linspace(0, 2 * math.pi, 20, endpoint=False)]], 0.0012, nr=5, closed=True)
    parts.append(("metal", v, f, "wrist"))
    for p in parts:
        pass
    return [(r, V_, F_, "wristL") for r, V_, F_, _ in parts]


def bracelets():
    parts = []
    w, ax = wrist_frame("R")
    for i, (dz, kind) in enumerate(((0.028, "beads"), (0.04, "bangle"), (0.05, "cord"))):
        ring, a, b = ring_round(w + ax * dz, ax, n=40, off=0.004 if kind != "cord" else 0.0025, bones=arm_bones("R"))
        if kind == "beads":
            P = resample(np.vstack([ring, ring[:1]]), 0.0072)[:-1]
            for p in P:
                v, f = ball(p, 0.0034, n=6)
                parts.append(("main", v, f, "wristR"))
        elif kind == "bangle":
            v, f = tubes([ring * 1.0 + (ring - (w + ax * dz)) * 0.12], 0.0022, nr=8, flat=0.5, up=lambda p: ax, closed=True)
            parts.append(("metal", v, f, "wristR"))
        else:
            v, f = tubes([ring], 0.0011, nr=6, closed=True)
            parts.append(("cord", v, f, "wristR"))
    return parts


def earrings():
    parts = []
    for S, sx in (("L", 1), ("R", -1)):
        # (the lobe: the ear's own skin — weighted to its joint — at its lowest; the hoop through it, hanging below)
        g = JN.index(f"ear{S}") if f"ear{S}" in JN else None
        m = (BW[:, g] > 0.5) if g is not None else np.zeros(len(P0), bool)
        if not m.any():
            m = np.linalg.norm(P0 - EAR[S], axis=1) < 0.035
        ear = P0[m]
        lobe = ear[np.argmin(ear[:, 2] - 0.3 * np.abs(ear[:, 0]))]
        # (pierced through the lobe a few mm in from its edge: the hoop's top inside it)
        c = lobe + UP * 0.003 - UP * 0.0085
        hoop = [c + UP * 0.0085 * math.cos(q) + FWD * 0.0085 * math.sin(q) for q in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
        v, f = tubes([hoop], 0.0011, nr=6, closed=True)
        parts.append(("main", v, f, f"ear{S}" if g is not None else "head"))
    return parts


def neck_ring(z_off, off, n=64):
    nk = joint("neck")
    c = nk + UP * z_off
    ring, a, b = ring_round(c, UP, n=n, off=off, reach=0.12)
    return ring


def necklace():
    parts = []
    nk = joint("neck")
    ch = joint("chest")
    # (round the neck's foot, down in front to a pendant on the breastbone)
    ring = neck_ring(-0.035, 0.004)
    fr = int(np.argmin(ring[:, 1]))
    P = np.roll(ring, -fr, 0)
    n = len(P)
    dip = np.array([0.0, 0.0, -1.0])
    for i in range(n):
        t = min(i, n - i) / (n / 2)
        P[i] = P[i] + dip * 0.05 * (1 - t) ** 2
    P = lay(P, 0.0025)
    P = sline(P, 4, closed=True)
    links = resample(np.vstack([P, P[:1]]), 0.0035)
    for i in range(len(links) - 1):
        a_, b_ = links[i], links[i + 1]
        d = unit(b_ - a_)
        o_ = skin_out(a_)
        ax2 = unit(np.cross(d, o_)) if i % 2 else o_
        ring_ = [(a_ + b_) / 2 + d * 0.0022 * math.cos(q) + ax2 * 0.0013 * math.sin(q) for q in np.linspace(0, 2 * math.pi, 8, endpoint=False)]
        v, f = tubes([ring_], 0.00045, nr=4, closed=True)
        parts.append(("main", v, f, "skin"))
    low = P[0]
    o_ = skin_out(low)
    v, f = disc(low - UP * 0.011 + o_ * 0.003, o_, UP, 0.0075, 0.0018, seg=20)
    parts.append(("main", v, f, "skin"))
    return parts


def scarf():
    parts = []
    # (wound twice round the neck's foot — two thick knit loops — its ends hanging down the front, fringed)
    for k_, (z, off) in enumerate(((-0.02, 0.018), (-0.055, 0.03))):
        ring = neck_ring(z, off, n=48)
        rr = np.full(len(ring) + 1, 0.016 + 0.004 * k_)
        v, f = tubes([sline(ring, 2, closed=True)], rr[:-1], nr=12, flat=0.65, up=lambda p: UP, closed=True)
        parts.append(("main", v, f, "skin"))
    ring = neck_ring(-0.06, 0.03, n=48)
    fr = ring[int(np.argmin(ring[:, 1]))]
    for sx, L_ in ((1, 0.36), (-1, 0.3)):
        top = fr + LEFT * sx * 0.035 + FWD * 0.012
        path = [top - UP * L_ * t + LEFT * sx * 0.01 * t for t in np.linspace(0, 1, 18)]
        path = drape(path, 0.03)
        path[0] = top
        v, f = strap(path, skin_out, 0.085, 0.006)
        parts.append(("main", v, f, "skin"))
        # (the fringe: tassels off the end)
        end = path[-1]
        o_ = skin_out(end)
        sd = unit(np.cross(o_, unit(path[-1] - path[-2])))
        for j in np.linspace(-0.05, 0.05, 11):
            base = end + sd * j + o_ * 0.012
            v, f = tubes([[base, base - UP * 0.035 + o_ * 0.002]], 0.0013, nr=4)
            parts.append(("main", v, f, "skin"))
    return parts


def tie():
    parts = []
    ring = neck_ring(-0.012, 0.009, n=48)
    fr = ring[int(np.argmin(ring[:, 1]))]
    knot = fr + FWD * 0.004 - UP * 0.004
    v, f = rbox(knot, LEFT, FWD, UP, (0.017, 0.008, 0.014), 0.006, n=4)
    V2 = [tuple(knot + (np.array(p) - knot) * [1, 1, 1] - UP * (0.006 * (np.array(p)[2] < knot[2]) * abs(np.array(p)[0] - knot[0]) / 0.017)) for p in v]
    parts.append(("main", V2, f, "torso"))
    hips = joint("hips")
    L_ = knot[2] - (hips[2] + 0.06)
    path = [knot - UP * L_ * t for t in np.linspace(0, 1, 26)]
    path = drape(path, 0.012)
    path[0] = knot - UP * 0.01 + FWD * 0.002
    rows = []
    for s_ in (-1, 1):
        row = []
        for i, p in enumerate(path):
            t = i / (len(path) - 1)
            w = 0.018 + 0.026 * t ** 0.8
            o_ = skin_out(p)
            d = unit(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
            sd = unit(np.cross(o_, d))
            row.append(p + sd * s_ * w)
        rows.append(np.array(row))
    tip = path[-1] - UP * 0.04
    V, F = [], []
    m = len(path)
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for j in range(m - 1):
        F.append((j, j + 1, m + j + 1, m + j))
    ti = len(V)
    V.append(tuple(map(float, tip)))
    F.append((m - 1, ti, 2 * m - 1))
    o = mesh_obj("thk", V, F)
    so = o.modifiers.new("so", "SOLIDIFY")
    so.thickness = 0.003
    so.offset = 1.0
    V2, F2 = apply_mods(o)
    bpy.data.objects.remove(o)
    parts.append(("main", [tuple(p) for p in V2], F2, "torso"))
    v, f = dashes(path[1:], skin_out, lift=0.0032)
    parts.append(("stitch", v, f, "torso"))
    return parts


def lanyard():
    parts = []
    ring = neck_ring(-0.04, 0.003, n=64)
    fr = int(np.argmin(ring[:, 1]))
    P = np.roll(ring, -fr, 0)
    n = len(P)
    for i in range(n):
        t = min(i, n - i) / (n / 2)
        P[i] = P[i] - UP * 0.16 * (1 - t) ** 1.6
    P = sline(lay(P, 0.014), 3, closed=True)
    P = lay(P, 0.014)
    v, f = strap(np.vstack([P, P[:1]]), skin_out, 0.014, 0.001)
    parts.append(("main", v, f, "torso"))
    low = P[0]
    o_ = skin_out(low)
    v, f = rbox(low - UP * 0.012 + o_ * 0.003, LEFT, UP, o_, (0.004, 0.009, 0.003), 0.0015, n=2)
    parts.append(("metal", v, f, "torso"))
    card = low - UP * 0.06 + o_ * 0.006
    v, f = rbox(card, LEFT, UP, o_, (0.029, 0.045, 0.0016), 0.003, n=3)
    parts.append(("card", v, f, "torso"))
    v, f = rbox(card + o_ * 0.002 + UP * 0.01, LEFT, UP, o_, (0.024, 0.024, 0.0003), 0.001, n=1)
    parts.append(("photo", v, f, "torso"))
    return parts


def bag_body(c, ex, ey, ez, h, r, joint_="pack"):
    """a bag's body: rounded, its edges piped and stitched — in their colour"""
    parts = []
    v, f = rbox(c, ex, ey, ez, h, r, n=8)
    parts.append(("bag", v, f, joint_))
    ex, ey, ez = unit(ex), unit(ey), unit(ez)
    for s_ in (-1, 1):
        # (the piping round its front's and its back's edges)
        loop = []
        for q in np.linspace(0, 2 * math.pi, 64, endpoint=False):
            cq, sq = math.cos(q), math.sin(q)
            x = h[0] * np.sign(cq) * abs(cq) ** 0.25
            y = h[1] * np.sign(sq) * abs(sq) ** 0.25
            loop.append(c + ex * x * 0.985 + ey * y * 0.985 + ez * h[2] * s_ * 0.98)
        v, f = tubes([loop], 0.0028, nr=6, closed=True)
        parts.append(("bag", v, f, joint_))
    return parts


def zipper(P, out, joint_):
    out_parts = []
    v, f = zip_teeth(P, out)
    out_parts.append(("zip", v, f, joint_))
    end = P[-1]
    n = out(end)
    v, f = rbox(end + n * 0.003, unit(P[-1] - P[-2]), np.cross(n, unit(P[-1] - P[-2])), n, (0.006, 0.004, 0.002), 0.0015, n=2)
    out_parts.append(("metal", v, f, joint_))
    v, f = rbox(end + n * 0.004 - UP * 0.012, UP, np.cross(n, UP), n, (0.009, 0.004, 0.0012), 0.0012, n=2)
    out_parts.append(("metal", v, f, joint_))
    return out_parts


def shoulder_strap(a, b, via, width, thick, joint_="skin", lift=None):
    """a strap from a over `via` (lying on the body) to b"""
    path = [a + (via - a) * t for t in np.linspace(0, 1, 14)] + [via + (b - via) * t for t in np.linspace(0, 1, 18)[1:]]
    path = drape(path, thick / 2 + 0.009 if lift is None else lift, taut=True)
    v, f = strap(path, skin_out, width, thick)
    out = [("strap", v, f, joint_)]
    for s_ in (-1, 1):
        sd_path = []
        for i, p in enumerate(path):
            t = unit(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
            sd_path.append(p + unit(np.cross(skin_out(p), t)) * s_ * (width / 2 - 0.0025))
        v, f = dashes(np.array(sd_path), skin_out, lift=thick / 2 + 0.0002)
        out.append(("stitch", v, f, joint_))
    return out, path


def backpack():
    parts = []
    pk = joint("pack")
    back = on_skin(pk + (-FWD) * 0.2)[0]
    c = np.array([0.0, back[1] + 0.075, pk[2] - 0.02])
    h = (0.135, 0.19, 0.065)
    parts += bag_body(c, LEFT, UP, -FWD, h, 0.04)
    # (its front pocket, zipped round its top)
    pc = c + (-FWD) * (h[2] + 0.018) - UP * 0.07
    parts += bag_body(pc, LEFT, UP, -FWD, (0.1, 0.08, 0.02), 0.018)
    zp = [pc + (-FWD) * 0.02 + LEFT * 0.09 * math.cos(q) + UP * 0.07 * math.sin(q) for q in np.linspace(0.15, math.pi - 0.15, 30)]
    parts += zipper(np.array(zp), lambda p: -FWD, "pack")
    zm = [c + (-FWD) * 0.0 + LEFT * 0.12 * math.cos(q) * 1.0 + UP * (h[1] - 0.01) * math.sin(q) + (-FWD) * h[2] * 0.0 for q in np.linspace(0.3, math.pi - 0.3, 30)]
    zm = [p + (-FWD) * (h[2] * 0.9) * (1 - abs(math.cos(i / 29 * math.pi - math.pi / 2)) * 0) for i, p in enumerate(zm)]
    parts += zipper(np.array(zm), lambda p: unit(p - c), "pack")
    # (the handle on top)
    tp = c + UP * h[1]
    v, f = tubes([[tp + LEFT * 0.03 * math.cos(q) + UP * 0.02 * math.sin(q) + (-FWD) * 0.01 for q in np.linspace(0, math.pi, 10)]], 0.005, nr=6, flat=0.4, up=lambda p: -FWD)
    parts.append(("bag", v, f, "pack"))
    # (the shoulder straps: from the top's corners over each shoulder, down the front of it and back to its bottom)
    for S, sx in (("L", 1), ("R", -1)):
        sh = joint(f"shoulder{S}")
        a = c + LEFT * sx * 0.07 + UP * (h[1] - 0.03) - (-FWD) * h[2]
        via = sh + LEFT * (-sx) * 0.05 + UP * 0.07
        b = c + LEFT * sx * 0.12 - UP * (h[1] - 0.02) - (-FWD) * h[2]
        front = on_skin(sh + FWD * 0.09 - UP * 0.16 + LEFT * (-sx) * 0.035, 0.008)[0]
        st, path = shoulder_strap(a, front, via, 0.055, 0.009)
        parts += st
        pit = on_skin(sh + LEFT * sx * 0.0 - UP * 0.2 + (-FWD) * 0.03 + LEFT * (-sx) * 0.04, 0.006)[0]
        st2, path2 = shoulder_strap(front, b, pit, 0.025, 0.002)
        parts += st2
        v, f = rbox(front + skin_out(front) * 0.012, LEFT, UP, skin_out(front), (0.013, 0.009, 0.003), 0.002, n=2)
        parts.append(("metal", v, f, "torso"))
    return parts


def cross_strap(top_side, hip_side, bag_at, width=0.035, flank=False, bag_end=None):
    """a strap from the bag (`bag_at`) round to the front, over the shoulder and down the back to it again — to
    `bag_end` if given: its other clip (one point for both ends, the two runs met there in a fold)"""
    sh = joint(f"shoulder{top_side}")
    a = bag_at
    b = a if bag_end is None else bag_end
    via = sh + UP * 0.06 + LEFT * (-1 if top_side == "L" else 1) * 0.04
    front = on_skin(joint("chest") + FWD * 0.2 + LEFT * 0.0, 0.006)[0]
    back = on_skin(joint("chest") - FWD * 0.2 + LEFT * (1 if hip_side == "L" else -1) * 0.04, 0.006)[0]
    over = [front + (via - front) * t for t in np.linspace(0, 1, 14)] + [via + (back - via) * t for t in np.linspace(0, 1, 12)[1:]]
    over += [back + (b - back) * t for t in np.linspace(0, 1, 12)[1:]]
    if not flank:
        path = [a + (front - a) * t for t in np.linspace(0, 1, 14)] + over[1:]
        path = drape(path, 0.012, taut=True)
        v, f = strap(path, skin_out, width, 0.003)
        return [("strap", v, f, "torso")]
    # (a bag on the back: round the flank to the front — straight there it went through the body, and laid on the skin
    # point by point the strap jumped from side to side. Below the chest on the flank's side laid on the trunk's skin
    # alone and turned by its way out — at a narrow waist the hanging arm's skin was the nearest, it zigzagged and its
    # band twisted — elsewhere on the skin as any strap (on the trunk alone it lost the shoulder blade, carried by the
    # shoulder); one strap — in two, the runs met at the chest in a break)
    # (the flank's point from inside the trunk — 20 cm out its nearest skin was the hanging arm's — halfway up between
    # the clip and the chest: at the spine joint's height, under a woman's clip, it dipped and came back up)
    sgn = 1 if hip_side == "L" else -1
    ch = joint("chest")

    def on_(p, off=0.0):
        return on_trunk(p, off) if (p[2] < ch[2] and p[0] * sgn > 0.05) else on_skin(p, off)

    # (round the waist to the front low on that side, then straight up across the body to the other shoulder — to the
    # chest's middle it went up the flank under the armpit, between the hanging arm and the trunk, and poked out there)
    front = on_skin(joint("spine") + FWD * 0.2 + LEFT * sgn * 0.06, 0.006)[0]
    mid = joint("spine") + LEFT * sgn * 0.1
    mid[2] = (a[2] + front[2]) / 2
    fl = on_trunk(mid, 0.006)[0]
    # (down the back from the shoulder straight to its clip: by the side bag's point left of the spine, to a clip right
    # of it, it went right, left and right again)
    back = on_skin(0.5 * (via + b) - FWD * 0.15, 0.006)[0]
    path = [a + (fl - a) * t for t in np.linspace(0, 1, 10)] + [fl + (front - fl) * t for t in np.linspace(0, 1, 12)[1:]]
    path += [front + (via - front) * t for t in np.linspace(0, 1, 14)[1:]] + [via + (back - via) * t for t in np.linspace(0, 1, 12)[1:]]
    path += [back + (b - back) * t for t in np.linspace(0, 1, 12)[1:]]
    path = drape(path, 0.012, taut=True, on=on_, passes=5)
    v, f = strap(path, lambda p: on_(p)[1], width, 0.003)
    return [("strap", v, f, "torso")]


def side_bag(kind):
    parts = []
    hips = joint("hips")
    S, sx = ("L", 1)
    side = on_skin(hips + LEFT * sx * 0.2 + UP * 0.02, 0.0)[0]
    if kind == "satchel":
        # (the user's, 12-01: a messenger's bag rides on the back — on the lower back, a little to its side, its flap out;
        # at the hip it stuck out sideways. Its width round the body along the skin there, the strap from its top corner
        # nearest the side, round that side to the front and over the other shoulder)
        # (a little to its side — 7 cm over, a woman's narrower waist ended before the bag's corner, and the strap's clip
        # there was in the air)
        bk, out = on_skin(hips - FWD * 0.2 + LEFT * sx * 0.03 + UP * 0.05, 0.0)
        out = unit(out - UP * float(np.dot(out, UP)))
        w = unit(np.cross(UP, out))
        if float(np.dot(w, LEFT * sx)) < 0:
            w = -w
        c = bk + out * 0.038 - UP * 0.02
        # (on the pelvis, rigid: on the pack's spring — its pivot the backpack's, high on the back — it stood off the back
        # as they leant into a walk)
        parts += bag_body(c, out, UP, w, (0.04, 0.11, 0.14), 0.02, "hips")
        # (its flap over its outside, two straps buckled over it)
        v, f = rbox(c + out * 0.044 + UP * 0.03, w, UP, out, (0.142, 0.09, 0.004), 0.01, n=4)
        parts.append(("bag", v, f, "hips"))
        for dz in (-0.06, 0.06):
            p = c + out * 0.05 + w * dz
            v, f = rbox(p, w, UP, out, (0.008, 0.07, 0.0015), 0.001, n=2)
            parts.append(("strapb", v, f, "hips"))
            v, f = tubes([[p - UP * 0.02 + w * 0.009 * math.cos(q) + UP * 0.007 * math.sin(q) + out * 0.003 for q in np.linspace(0, 2 * math.pi, 14, endpoint=False)]], 0.0012, nr=5, closed=True)
            parts.append(("metal", v, f, "hips"))
        # (clipped at its top edge on the body's side — from its outer corner, 10 cm out and off the back, it began in the
        # air beside a narrow waist — at both corners: the run round the flank at the flank's, the run down the back at
        # the other; one clip for both, the two met there in a fold)
        top = c - out * 0.03 + UP * 0.11
        parts += cross_strap("R", "L", top + w * 0.09, flank=True, bag_end=top - w * 0.09)
    elif kind == "crossbody":
        c = side + LEFT * sx * 0.035 + FWD * 0.04 + UP * 0.03
        parts += bag_body(c, FWD, UP, LEFT * sx, (0.09, 0.07, 0.03), 0.018)
        zp = [c + UP * 0.068 + FWD * 0.08 * t + LEFT * sx * 0.0 for t in np.linspace(-1, 1, 30)]
        parts += zipper(np.array(zp), lambda p: UP, "pack")
        parts += cross_strap("R", "L", c + UP * 0.07, 0.025)
    elif kind == "tote":
        sh = joint("shoulderR")
        c = on_skin(hips + LEFT * -0.2, 0.0)[0] + LEFT * -0.06 + UP * 0.08
        parts += bag_body(c, FWD, UP, LEFT * -1, (0.17, 0.16, 0.05), 0.012)
        for dz in (-0.07, 0.07):
            a = c + UP * 0.16 + FWD * dz
            via = sh + UP * 0.05 + FWD * dz * 0.5
            path = [a + (via - a) * t for t in np.linspace(0, 1, 10)]
            path = sline(np.array(path), 2)
            v, f = strap(path, lambda p: LEFT * -1, 0.022, 0.003)
            parts.append(("bag", v, f, "pack"))
    elif kind == "fannypack":
        front = on_skin(hips + FWD * 0.2 + UP * 0.02, 0.0)[0]
        c = front + FWD * 0.04
        parts += bag_body(c, LEFT, UP, FWD, (0.12, 0.06, 0.035), 0.025)
        zp = [c + FWD * 0.03 + UP * 0.045 + LEFT * 0.1 * t for t in np.linspace(-1, 1, 30)]
        parts += zipper(np.array(zp), lambda p: unit(FWD + UP * 0.6), "pack")
        ring, _, _ = ring_round(hips + UP * 0.03 + FWD * 0.06, UP, n=64, off=0.006, bones=["hips", "spine"])
        v, f = strap(np.vstack([ring, ring[:1]]), skin_out, 0.03, 0.002)
        parts.append(("strap", v, f, "torso"))
        bk = ring[int(np.argmax(ring[:, 1]))]
        v, f = rbox(bk + skin_out(bk) * 0.006, LEFT, UP, skin_out(bk), (0.022, 0.016, 0.004), 0.003, n=2)
        parts.append(("buckle", v, f, "torso"))
    return parts


def mittens():
    parts = []
    for S in "LR":
        w, ax = wrist_frame(S)
        hand = joint(f"fingers{S}")
        down = -ax
        # (the hand's shell: the skin over the hand from the wrist to past the fingertips, a knit's thickness out)
        mask = ((P0 - w) @ down > -0.03) & ((P0 - w) @ down < 0.21) & (np.linalg.norm((P0 - w) - np.outer((P0 - w) @ down, down), axis=1) < 0.08)
        idx = np.where(mask)[0]
        rings = []
        for t in np.linspace(-0.025, 0.17, 30):
            c = w + down * t
            ring, a, b = ring_round(c, down, n=28, off=0.006, slab=0.007, reach=0.08,
                                    bones=[b_ for b_ in arm_bones(S) if not b_.startswith("thumb")])
            mid = ring.mean(0)
            dv = ring - mid
            r_ = np.linalg.norm(dv, axis=1, keepdims=True)
            ring = mid + dv / np.maximum(r_, 1e-9) * np.minimum(r_, 0.052 - 0.02 * max(0.0, (t - 0.08) / 0.09))
            rings.append(ring)
        rings = [sline(r, 3, closed=True) for r in rings]
        for _ in range(4):
            rings[1:-1] = [0.5 * rings[i] + 0.25 * (rings[i - 1] + rings[i + 1]) for i in range(1, len(rings) - 1)]
        # (its tip rounded: rings drawn in over the last 2.5 cm)
        last = rings[-1]
        mid_ = last.mean(0)
        for q in np.linspace(0.25, 1, 4):
            rings.append(np.array([mid_ + down * 0.025 * math.sin(q * math.pi / 2) + (p - mid_) * math.cos(q * math.pi / 2) for p in last]))
        v, f = tube(rings)
        parts.append(("main", v, f, f"wrist{S}"))
        th = [joint(f"thumb{S}"), joint(f"thumb2{S}"), joint(f"thumb3{S}")]
        th.append(th[-1] + unit(th[-1] - th[-2]) * 0.025)
        v, f = tubes([sline(resample(np.array(th), 0.006), 2)], np.linspace(0.016, 0.012, len(resample(np.array(th), 0.006))), nr=12)
        parts.append(("main", v, f, f"wrist{S}"))
        # (the cuff: a ribbed knit band round the wrist, its top rolled)
        base, a_, b_ = ring_round(w + ax * 0.02, ax, n=48, off=0.009, bones=arm_bones(S))
        cen = base.mean(0)
        rib = np.array([1 + 0.03 * math.sin(2 * math.pi * 12 * i / len(base)) for i in range(len(base))])
        crings = [cen + (base - cen) * rib[:, None] + ax * h_ for h_ in np.linspace(-0.004, 0.038, 8)]
        v, f = tube(crings, cap=False)
        parts.append(("main", v, f, "skin"))
        v, f = tubes([cen + (base - cen) * 1.03 + ax * 0.038], 0.0035, nr=8, closed=True)
        parts.append(("main", v, f, "skin"))
    return parts


def walkman():
    parts = []
    hips = joint("hips")
    side = on_skin(hips + LEFT * -0.19 + FWD * 0.03 + UP * 0.03, 0.0)[0]
    c = side + LEFT * -0.022
    v, f = rbox(c, FWD, UP, LEFT * -1, (0.055, 0.042, 0.016), 0.005, n=3)
    parts.append(("main", v, f, "hips"))
    out = LEFT * -1
    v, f = rbox(c + out * 0.016 + UP * 0.006, FWD, UP, out, (0.035, 0.018, 0.0012), 0.003, n=2)
    parts.append(("window", v, f, "hips"))
    for i in range(5):
        p = c + UP * 0.044 + FWD * (-0.035 + i * 0.017)
        v, f = rbox(p, FWD, UP, out, (0.006, 0.004, 0.007), 0.0015, n=1)
        parts.append(("metal", v, f, "hips"))
    # (the wire up to the headphones, and the headphones' foam pads on the ears, a thin band over the head)
    neck = joint("neck")
    wire = [c + UP * 0.044, c + UP * 0.12 + FWD * 0.02, on_skin(joint("chest") + LEFT * -0.06 + FWD * 0.2, 0.012)[0], neck + FWD * 0.07 + LEFT * -0.04, EAR["R"] + LEFT * -0.02 - UP * 0.02]
    wire = sline(resample(np.array(wire), 0.01), 4)
    v, f = tubes([wire], 0.0014, nr=5)
    parts.append(("wire", v, f, "skin"))
    for S, sx in (("L", 1), ("R", -1)):
        e = EAR[S] + LEFT * sx * 0.014
        v, f = disc(e + LEFT * sx * 0.012, LEFT * sx, UP, 0.026, 0.014, seg=20)
        parts.append(("foam", v, f, "head"))
    band = []
    for el in np.linspace(0.05, math.pi - 0.05, 24):
        d = np.array([math.cos(el), 0, math.sin(el)])
        cH = np.array([0.0, EAR["L"][1], EAR["L"][2]])
        hit = BODY.ray_cast(Vector(tuple(map(float, cH + d * 0.3))), Vector(tuple(map(float, -d))), 0.4)
        band.append(np.array(hit[0]) + d * 0.014 if hit[0] is not None else cH + d * 0.11)
    v, f = tubes([sline(np.array(band), 2)], 0.0018, nr=6, flat=0.4, up=lambda p: unit(p - np.array([0, EAR["L"][1], EAR["L"][2]])))
    parts.append(("metal", v, f, "head"))
    return parts


# ── (plan 152 F5a) the police's duty kit: worn with the uniform (shared uniform.ts) over a navy shirt and a dark vest ──
# The duty belt round the waist (its buckle, keepers) with a holster on the left hip (cross-draw: the taser's yellow back
# and grip out of its top), a cuffs pouch at the small of the back, a radio on the right hip (its antenna, its clip); a
# gold badge on the vest's left chest, a small POLÍCIA on its right, POLÍCIA across its back; a shoulder patch on each
# sleeve. The belt rides the pelvis (rigid on `hips`) and lies over the cloth (the game's overWorn); what's on the vest
# goes out with its `coat` shape; the patches sit on the sleeves (no coat shape: the vest has none).
def skin_plate(c, out, up, w, h, off, depth, shape="rect", on=None, n=10):
    """a thin plate laid on the skin (or `on`'s) round c — `out` its way out, `up` its up — w × h, `off` out, `depth`
    thick; `shape` rect, oval or shield (a heater's: flat top, round point below)"""
    on = on or on_skin
    out = unit(out)
    up = unit(up - out * (up @ out))
    ac = np.cross(up, out)
    V, F, idx = [], [], {}
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            if shape == "oval" and u * u + v * v > 1.02:
                continue
            if shape == "shield" and v < 0 and u * u + (v * 0.85) ** 2 > 1.0:
                continue
            p = on(c + ac * u * w / 2 + up * v * h / 2, off)[0]
            idx[(i, j)] = len(V)
            V.append(tuple(map(float, p)))
    for j in range(n):
        for i in range(n):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if all(k in idx for k in q):
                F.append(tuple(idx[k] for k in q))
    o = mesh_obj("plate", V, F)
    so = o.modifiers.new("so", "SOLIDIFY")
    so.thickness = depth
    so.offset = 0.0
    V2, F2 = apply_mods(o)
    bpy.data.objects.remove(o)
    return [tuple(map(float, p)) for p in V2], F2


def text_on(text, c, size, off, depth, on=None, across=None):
    """letters (Blender's own face) laid on the trunk round c, `size` their height, `off` out, `depth` thick; read from
    outside — `across` the way the text runs (LEFT on the chest, read from before them; −LEFT on the back)"""
    on = on or on_trunk
    across = unit(LEFT if across is None else across)
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = text
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.size = size * 1.38
    cu.extrude = depth / 2
    cu.resolution_u = 3
    to = bpy.data.objects.new("txt", cu)
    bpy.context.scene.collection.objects.link(to)
    dg = bpy.context.evaluated_depsgraph_get()
    m = to.evaluated_get(dg).to_mesh()
    L = np.array([v.co[:] for v in m.vertices])
    F = [tuple(p.vertices) for p in m.polygons]
    to.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(to)
    # (its middle on c, whatever the font's own origin)
    L[:, :2] -= (L[:, :2].min(0) + L[:, :2].max(0)) / 2
    bpy.data.curves.remove(cu)
    # (each point cast onto the skin along the way out at c: the nearest skin from a point off the back was the shoulder
    # blade's bulge, and the word slid off the spine)
    _, n0 = on(c, 0.0)
    n0 = unit(n0)
    V = []
    for x, y, z in L:
        p = c + across * x + UP * y
        hit = BODY.ray_cast(Vector(tuple(map(float, p + n0 * 0.08))), Vector(tuple(map(float, -n0))), 0.2)
        q, n_ = (np.array(hit[0]), unit(np.array(hit[1]))) if hit[0] is not None else on(p, 0.0)
        if n_ @ n0 < 0:
            n_ = -n_
        V.append(tuple(map(float, q + n_ * (off + z))))
    return V, F


def belt_ring(z, off, n=72):
    """round the body at height z, `off` out — from inside out: a ray each way from the trunk's middle there, its first
    skin (the hanging arms further out aren't met)"""
    sl = P0[(np.abs(P0[:, 2] - z) < 0.02) & (np.abs(P0[:, 0]) < 0.04)]
    mid = np.array([0.0, (sl[:, 1].min() + sl[:, 1].max()) / 2, z]) if len(sl) else np.array([0.0, 0.0, z])
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        d = LEFT * math.cos(a) + FWD * math.sin(a)
        hit = BODY.ray_cast(Vector(tuple(map(float, mid))), Vector(tuple(map(float, d))), 0.4)
        out.append(np.full(3, np.nan) if hit[0] is None else np.array(hit[0]) + d * off)
    P = np.array(out)
    good = ~np.isnan(P[:, 0])
    for c in range(3):
        P[:, c] = np.interp(np.arange(n), np.where(good)[0], P[good, c], period=n)
    P[:, 2] = z
    return sline(P, 2, closed=True)


def duty():
    parts = []
    hips = joint("hips")
    ch = joint("chest")
    # the belt: 5 cm of black webbing round the waist, over the trousers' waistband and the shirt tucked in
    ring = belt_ring(float(hips[2]) + 0.1, 0.016)
    v, f = strap(np.vstack([ring, ring[:1]]), skin_out, 0.05, 0.006)
    parts.append(("main", v, f, "hips"))
    fr = ring[int(np.argmin(ring[:, 1]))]
    fo = unit(skin_out(fr) - UP * float(skin_out(fr) @ UP))
    # (its buckle, a plate a little wider than the belt; the keepers' snaps round it)
    v, f = rbox(fr + fo * 0.006, LEFT, UP, fo, (0.032, 0.028, 0.004), 0.004, n=3)
    parts.append(("metal", v, f, "hips"))

    def at_side(sx, fwd):
        """a spot on the belt: `sx` +1 the left, −1 the right; `fwd` −1 back … 1 front (round the waist)"""
        a = math.atan2(fwd, sx)
        d = LEFT * math.cos(a) + FWD * math.sin(a)
        k = int(np.argmax(ring @ d))
        p = ring[k]
        o = unit(skin_out(p) - UP * float(skin_out(p) @ UP))
        return p, o, unit(np.cross(UP, o))

    for sx in (-1, 1):
        for fw in (0.55, -0.65):
            p, o, t = at_side(sx * 0.9, fw)
            v, f = rbox(p + o * 0.006, t, UP, o, (0.012, 0.03, 0.003), 0.002, n=2)
            parts.append(("main", v, f, "hips"))
            v, f = disc(p + o * 0.0095 + UP * 0.016, o, t, 0.004, 0.002, seg=10)
            parts.append(("metal", v, f, "hips"))
    # the holster on the left hip, a little forward (cross-draw): its shell hangs off the belt; the taser's back and grip
    # out of its top — yellow, the grip black
    p, o, t = at_side(1, 0.35)
    hc = p + o * 0.028 - UP * 0.03
    v, f = rbox(hc, t, UP, o, (0.034, 0.06, 0.019), 0.009, n=4)
    parts.append(("main", v, f, "hips"))
    v, f = rbox(p + o * 0.009, t, UP, o, (0.022, 0.034, 0.004), 0.003, n=2)
    parts.append(("main", v, f, "hips"))
    v, f = rbox(hc + UP * 0.062 + t * 0.006, t, UP, o, (0.028, 0.01, 0.015), 0.005, n=3)
    parts.append(("taser", v, f, "hips"))
    grip = hc + UP * 0.074 - t * 0.026 + o * 0.002
    v, f = rbox(grip, unit(UP * 0.8 - t * 0.6), np.cross(o, unit(UP * 0.8 - t * 0.6)), o, (0.03, 0.012, 0.014), 0.006, n=3)
    parts.append(("grip", v, f, "hips"))
    # the cuffs' pouch at the small of the back, right of the middle: a box with its flap and snap
    p, o, t = at_side(-0.35, -1)
    cc = p + o * 0.024 - UP * 0.005
    v, f = rbox(cc, t, UP, o, (0.05, 0.034, 0.018), 0.008, n=4)
    parts.append(("main", v, f, "hips"))
    v, f = rbox(cc + o * 0.017 + UP * 0.014, t, UP, o, (0.051, 0.022, 0.003), 0.004, n=3)
    parts.append(("main", v, f, "hips"))
    v, f = disc(cc + o * 0.021 + UP * 0.006, o, t, 0.0045, 0.002, seg=10)
    parts.append(("metal", v, f, "hips"))
    # the radio on the right hip: its body on a clip, its antenna and knobs up top, its keypad's face
    p, o, t = at_side(-1, 0.25)
    rc = p + o * 0.03 + UP * 0.005
    v, f = rbox(rc, t, UP, o, (0.03, 0.06, 0.017), 0.006, n=4)
    parts.append(("radio", v, f, "hips"))
    v, f = rbox(p + o * 0.009, t, UP, o, (0.014, 0.03, 0.003), 0.002, n=2)
    parts.append(("metal", v, f, "hips"))
    v, f = tubes([[rc + UP * 0.06 + t * 0.014, rc + UP * 0.15 + t * 0.016]], 0.0045, nr=8)
    parts.append(("radio", v, f, "hips"))
    for dx in (-0.012, 0.0):
        v, f = tubes([[rc + UP * 0.06 + t * dx, rc + UP * 0.072 + t * dx]], 0.0042, nr=8)
        parts.append(("metal", v, f, "hips"))
    v, f = rbox(rc + o * 0.0175 - UP * 0.012, t, UP, o, (0.021, 0.03, 0.0012), 0.002, n=2)
    parts.append(("screen", v, f, "hips"))
    # on the vest: the badge on the left chest (a gold shield), a small POLÍCIA on the right, POLÍCIA across the back
    bc, bn = on_trunk(ch + FWD * 0.25 + LEFT * 0.085 + UP * 0.1, 0.0)
    v, f = skin_plate(bc, bn, UP, 0.05, 0.06, 0.004, 0.003, "shield", on=on_trunk, n=8)
    parts.append(("vbadge", v, f, "torso"))
    v, f = skin_plate(bc + UP * 0.006, bn, UP, 0.026, 0.026, 0.0065, 0.002, "oval", on=on_trunk, n=8)
    parts.append(("vpatch", v, f, "torso"))
    cc, cn = on_trunk(ch + FWD * 0.25 - LEFT * 0.085 + UP * 0.105, 0.0)
    v, f = text_on("POLÍCIA", cc, 0.014, 0.003, 0.0012, across=LEFT)
    parts.append(("letters", v, f, "torso"))
    hit = BODY.ray_cast(Vector(tuple(map(float, ch - FWD * 0.4 + UP * 0.02))), Vector(tuple(map(float, FWD))), 0.5)
    bk = np.array(hit[0])
    v, f = text_on("POLÍCIA", bk, 0.052, 0.003, 0.0016, across=-LEFT)
    parts.append(("letters", v, f, "torso"))
    # a patch on each sleeve, a hand under the shoulder: navy, its rim gold, a gold star in its middle
    for S, sx in (("L", 1), ("R", -1)):
        sh = joint(f"shoulder{S}")
        el = joint(f"elbow{S}")
        down = unit(sh - el)
        c = sh + (el - sh) * 0.3 + LEFT * sx * 0.06
        q, n_ = on_skin(c, 0.0)
        n_ = unit(n_ - down * float(n_ @ down))
        v, f = skin_plate(q, n_, down, 0.066, 0.08, 0.02, 0.0025, "shield", n=10)
        parts.append(("patch", v, f, f"shoulder{S}"))
        v, f = skin_plate(q, n_, down, 0.072, 0.086, 0.0195, 0.0018, "shield", n=10)
        parts.append(("badge", v, f, f"shoulder{S}"))
        v, f = skin_plate(q + down * 0.008, n_, down, 0.022, 0.022, 0.0218, 0.0012, "oval", n=8)
        parts.append(("badge", v, f, f"shoulder{S}"))
    return parts


ITEMS = {f"eyewear-{k}": (lambda k=k: eyewear(k)) for k in ("glasses", "round", "sunglasses", "aviators", "cateye", "halfrim", "goggles")}
ITEMS.update({
    "extra-watch": watch, "extra-bracelets": bracelets, "extra-earrings": earrings, "extra-necklace": necklace,
    "extra-scarf": scarf, "extra-tie": tie, "extra-lanyard": lanyard, "extra-backpack": backpack,
    "extra-satchel": lambda: side_bag("satchel"), "extra-crossbody": lambda: side_bag("crossbody"),
    "extra-tote": lambda: side_bag("tote"), "extra-fannypack": lambda: side_bag("fannypack"),
    "extra-mittens": mittens, "extra-walkman": walkman, "extra-duty": duty,
})  # fmt: skip
# (the library's cloth the game draws a thing's own colour in, where it has one)
FABRIC = {"extra-scarf": "knit", "extra-mittens": "knit", "extra-tie": "twill", "extra-lanyard": "twill",
          "extra-backpack": "twill", "extra-satchel": "leather", "extra-crossbody": "leather", "extra-tote": "linen",
          "extra-fannypack": "twill", "extra-watch": "leather", "extra-duty": "twill"}  # fmt: skip
# (what's worn over the clothes, out over thick ones: the game's `coat` weight a unit is COAT_M further out)
COATED = {"extra-scarf", "extra-tie", "extra-lanyard", "extra-backpack", "extra-satchel", "extra-crossbody", "extra-tote",
          "extra-fannypack", "extra-walkman", "extra-necklace"}  # fmt: skip
COAT_M = 0.045
LOOKS = {"metal": ((0.66, 0.64, 0.6), 0.3, 1.0), "stitch": ((0.82, 0.78, 0.7), 0.8, 0.0), "zip": ((0.12, 0.12, 0.13), 0.45, 0.6),
         "lens": ((0.06, 0.07, 0.08), 0.1, 0.2), "dial": ((0.93, 0.92, 0.88), 0.3, 0.0), "hands": ((0.08, 0.08, 0.09), 0.4, 0.5),
         "strap": ((0.1, 0.1, 0.11), 0.6, 0.0), "pad": ((0.85, 0.85, 0.85), 0.2, 0.0), "tip": ((0.1, 0.1, 0.1), 0.4, 0.0),
         "cushion": ((0.08, 0.08, 0.09), 0.5, 0.0), "card": ((0.92, 0.93, 0.95), 0.25, 0.0), "photo": ((0.4, 0.5, 0.6), 0.5, 0.0),
         "cord": ((0.15, 0.1, 0.06), 0.8, 0.0), "strapb": ((0.18, 0.1, 0.05), 0.5, 0.0), "buckle": ((0.1, 0.1, 0.1), 0.4, 0.2),
         "window": ((0.15, 0.16, 0.18), 0.15, 0.0), "wire": ((0.1, 0.1, 0.1), 0.5, 0.0), "foam": ((0.75, 0.55, 0.2), 1.0, 0.0),
         "main": ((0.45, 0.32, 0.2), 0.6, 0.0), "bag": ((0.45, 0.32, 0.2), 0.6, 0.0),
         # (plan 152: the duty kit's — the taser's yellow back and black grip, the radio, its screen, the gold of a badge
         # and a patch's rim, a patch's navy, the white letters; on the vest the same, its own names: they take the coat)
         "taser": ((0.85, 0.66, 0.05), 0.45, 0.0), "grip": ((0.025, 0.025, 0.027), 0.7, 0.0),
         "radio": ((0.03, 0.03, 0.033), 0.5, 0.1), "screen": ((0.05, 0.12, 0.1), 0.15, 0.0),
         "badge": ((0.72, 0.55, 0.2), 0.3, 1.0), "patch": ((0.04, 0.06, 0.16), 0.85, 0.0),
         "vbadge": ((0.72, 0.55, 0.2), 0.3, 1.0), "vpatch": ((0.04, 0.06, 0.16), 0.85, 0.0),
         "letters": ((0.88, 0.88, 0.86), 0.7, 0.0)}  # fmt: skip
# (plan 152) the duty kit's parts on the vest: out with it over the clothes (its `coat` shape) — the belt lies over the
# cloth by the game's overWorn, the patches on the sleeves stand off by their own
VEST_ROLES = ("-vbadge", "-vpatch", "-letters")
VEST_M = 0.017


# (the wardrobe's fixes, 12-01) what lies on the torso — a tie, a lanyard, a bag's strap — goes with the torso's bones
# only: by the skin's nearest, a tie's knot was the head's (56% of the tie: it turned with the head), a strap took an
# elbow's and a thigh's and moved with the arm and the stride
TORSO = ["hips", "spine", "chest", "neck", "shoulderL", "shoulderR"]


def weights_of(V, how):
    W = np.zeros((len(V), len(JN)))
    if how in ("skin", "torso"):
        keep = np.array([j in TORSO for j in JN]) if how == "torso" else None
        for i, x in enumerate(V):
            near = KD.find_n(Vector(tuple(map(float, x))), 4)
            w = np.array([1 / max(d, 1e-4) for _, _, d in near])
            W[i] = (w[:, None] * BW[[j for _, j, _ in near]]).sum(0) / w.sum()
            if keep is not None:
                W[i] = W[i] * keep
                t = W[i].sum()
                if t > 1e-6:
                    W[i] /= t
                else:
                    W[i, JN.index("chest")] = 1.0
    else:
        W[:, JN.index(how)] = 1.0
    return W


def write(name, parts):
    import json

    by_role = {}
    for role, V, F, how in parts:
        if not len(V):
            continue
        by_role.setdefault(role, []).append((np.array(V, float), F, how))
    made = []
    for role, items in by_role.items():
        allV, allF, allW = [], [], []
        for V, F, how in items:
            o_ = len(allV)
            allV += [tuple(map(float, p)) for p in V]
            allF += [tuple(int(i) + o_ for i in f) for f in F]
            allW.append(weights_of(V, how))
        W = np.vstack(allW)
        oname = f"wear-{name}" if role == "main" else f"wear-{name}-{role}"
        old = bpy.data.objects.get(oname)
        m = bpy.data.meshes.new(oname)
        m.from_pydata(allV, [], allF)
        m.update()
        for p in m.polygons:
            p.use_smooth = True
        rgb, rough, metal = LOOKS[role]
        mt = bpy.data.materials.new(f"{oname}-m")
        mt.use_nodes = True
        bsdf = mt.node_tree.nodes["Principled BSDF"]
        bsdf.inputs[0].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        m.materials.append(mt)
        if old is not None and old.type == "MESH":
            old.data = m
            o = old
            for md in list(o.modifiers):
                if md.type != "ARMATURE":
                    o.modifiers.remove(md)
        else:
            o = bpy.data.objects.new(oname, m)
            bpy.context.scene.collection.objects.link(o)
            o.parent = rig
            o.modifiers.new("rig", "ARMATURE").object = rig
        o.vertex_groups.clear()
        for n_ in JN:
            o.vertex_groups.new(name=n_)
        for vi in range(len(allV)):
            for j in np.argsort(-W[vi])[:4]:
                if W[vi, j] > 1e-4:
                    o.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
        if role == "main":
            o["life"] = json.dumps({"kind": name})
        made.append(o)
    # (old pieces of this name no longer made — a props.py earring's -L/-R — left out of the file)
    for o in bpy.data.objects:
        if o.type == "MESH" and (o.name == f"wear-{name}" or o.name.startswith(f"wear-{name}-")) and o not in made:
            o.hide_render = True
            o["_old"] = 1
    print(f"  {name}: " + ", ".join(f"{o.name} {len(o.data.vertices)}" for o in made))
    return made


def game(name, made):
    import subprocess

    head = np.arange(len(P0))
    moves = {}
    if me.shape_keys:
        basis = np.array([d.co[:] for d in me.shape_keys.key_blocks[0].data])
        for kb in me.shape_keys.key_blocks[1:]:
            if kb.name not in ("blink", "talk", "smile") and not kb.name.startswith(("cShoulder", "cElbow", "cHip", "cKnee")):
                moves[kb.name] = np.array([d.co[:] for d in kb.data]) - basis
    for o in made:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for lp in f.loops:
                c = lp.vert.co
                lp[uv].uv = (c.x, c.y) if ax == 2 else ((c.y, c.z) if ax == 0 else (c.x, c.z))
        bm.to_mesh(o.data)
        bm.free()
        X = np.array([v.co[:] for v in o.data.vertices])
        near = [KD.find_n(Vector(tuple(map(float, x))), 4) for x in X]
        if not o.data.shape_keys:
            o.shape_key_add(name="Basis")
        for kname, D in moves.items():
            d = np.zeros_like(X)
            for i, nn in enumerate(near):
                w = np.array([1 / max(dd, 1e-4) for _, _, dd in nn])
                d[i] = (w[:, None] * D[[j for _, j, _ in nn]]).sum(0) / w.sum()
            if np.linalg.norm(d, axis=1).max() < 0.0008:
                continue
            kb = o.shape_key_add(name=kname)
            kb.data.foreach_set("co", (X + d).ravel())
            kb.value = 0.0
        if name in COATED or (name == "extra-duty" and o.name.endswith(VEST_ROLES)):
            # (over thick clothes — the game's `coat` weight by the thickest top or coat worn, lifePeople coatOf — out
            # COAT_M a unit: what lies on the body along the skin's way out there, a bag's body whole, by its anchor's)
            d = np.zeros_like(X)
            # (a lanyard's card, photo and clip too: point by point, each by its own nearest skin, the card crumpled over a
            # hoodie — the wardrobe's fixes, 12-01)
            if o.name.endswith("-bag") or o.name in ("wear-extra-lanyard-card", "wear-extra-lanyard-photo", "wear-extra-lanyard-metal"):
                c_ = X.mean(0)
                d[:] = unit(c_ - on_skin(c_)[0]) * COAT_M
            else:
                # (from its nearest skin, a strap's two edges at the flank took the trunk's and the hanging arm's, pushed
                # apart up to 12 cm over a parka, and it wrinkled all along; the wardrobe's fixes, 12-01)
                # (its way: the trunk's own out at its nearest — up over a shoulder, round the back — evened along the
                # piece, so a strap's points all go one way: straight out from the trunk's axis, it turned fast over the
                # shoulder by the neck, a 6 cm step there)
                D = np.array([trunk_out(x) for x in X])
                E = np.array([e.vertices[:] for e in o.data.edges], int)
                if len(E):
                    for _ in range(12):
                        acc = D.copy()
                        cnt = np.ones(len(X))
                        np.add.at(acc, E[:, 0], D[E[:, 1]])
                        np.add.at(acc, E[:, 1], D[E[:, 0]])
                        np.add.at(cnt, E[:, 0], 1)
                        np.add.at(cnt, E[:, 1], 1)
                        D = acc / cnt[:, None]
                # (plan 152: the duty kit's on the vest — a vest stands 2–3 cm off, not a parka's belly: a third the unit,
                # the game's overWorn laying it on the cloth from there)
                k_ = VEST_M if name == "extra-duty" else COAT_M
                d = D / np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-9) * k_
            kb = o.shape_key_add(name="coat")
            kb.data.foreach_set("co", (X + d).ravel())
            kb.value = 0.0
        if o.name == f"wear-{name}" and name == "extra-mittens":
            # (the hands' skin in them hidden, as a shoe's foot: a finger came through)
            import base64

            hand = [j for j in JN if j.startswith(("fingers", "index", "thumb", "ring", "little"))]
            m = BW[:, [JN.index(j) for j in hand]].sum(1) > 0.3
            H = P0[m]
            q = np.round(np.column_stack([H[:, 0], H[:, 2], -H[:, 1]]) * 1000).astype("<i2")
            o["hides"] = base64.b64encode(q.tobytes()).decode()
        if o.name == f"wear-{name}":
            o["sewn"] = 1
            if FABRIC.get(name):
                o["fabric"] = FABRIC[name]
    coll = bpy.data.collections.new(f"g-{name}")
    bpy.context.scene.collection.children.link(coll)
    coll.objects.link(rig)
    for o in made:
        coll.objects.link(o)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, use_active_collection=True, export_format="GLB", export_yup=True, export_skins=True,
        export_animations=False, export_morph=True, export_morph_normal=False, export_vertex_color="NONE",
        export_image_format="AUTO", export_meshopt_compression_enable=True, export_apply=False,
        export_extras=True, export_attributes=True,
    )  # fmt: skip
    bpy.context.scene.collection.children.unlink(coll)
    here = os.path.dirname(os.path.abspath(__file__))
    subprocess.run(["python3", "-I", os.path.join(here, "pack_glb.py"), path, path], check=True, capture_output=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB, {tris} triangles")
    person = os.path.join(os.path.dirname(OUT), f"person-{WHO}-bs.glb")
    if os.path.exists(person) and os.path.basename(OUT) == f"wear-{WHO}-bs":
        kv = ["sewn=true", "alias=null", "cc0=null", "_file=true", f"fabric={FABRIC[name]}" if FABRIC.get(name) else "fabric=null"]
        subprocess.run(["python3", "-I", os.path.join(here, "glb_life.py"), person, name, *kv], check=True)


def stills(name, made):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 420, 420
    for o in bpy.data.objects:
        if o.type == "MESH" and (o.name.startswith("wear-") or o.name in ("brows", "lashes")):
            o.hide_render = o not in made
    if body.data.shape_keys:
        for kb in body.data.shape_keys.key_blocks:
            kb.value = 0.0
    for m_ in body.data.materials:
        if m_ and m_.use_nodes:
            for nd in m_.node_tree.nodes:
                if nd.type == "BSDF_PRINCIPLED":
                    for l_ in list(nd.inputs["Alpha"].links):
                        m_.node_tree.links.remove(l_)
                    nd.inputs["Alpha"].default_value = 1.0
    if not sc.world:
        sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.88, 0.84, 1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.45
    sc.view_settings.view_transform = "Standard"
    if not bpy.data.objects.get("xsun"):
        ld = bpy.data.lights.new("xsun", "SUN")
        ld.energy = 3.5
        lo = bpy.data.objects.new("xsun", ld)
        sc.collection.objects.link(lo)
        lo.rotation_euler = (0.7, 0.2, 0.9)
    co = bpy.data.objects.get("xcam")
    if co is None:
        cam = bpy.data.cameras.new("xcam")
        cam.lens = 50
        co = bpy.data.objects.new("xcam", cam)
        sc.collection.objects.link(co)
    sc.camera = co
    pts = np.vstack([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in made])
    a = (pts.min(0) + pts.max(0)) / 2
    size = max(0.12, float(np.linalg.norm(pts.max(0) - pts.min(0))))
    dist = size * 1.6 + 0.12
    views = [FWD * 1.0 + LEFT * 0.35 + UP * 0.15, LEFT * 1.0 + UP * 0.1, -FWD * 1.0 + LEFT * 0.3 + UP * 0.2, FWD * 0.7 - LEFT * 0.7 + UP * 0.35]
    os.makedirs(STILLS, exist_ok=True)
    for i, v in enumerate(views):
        co.location = Vector(tuple(map(float, a + unit(v) * dist)))
        d = Vector(tuple(map(float, a))) - co.location
        co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(STILLS, f"{WHO}-{name}-{i}.png")
        bpy.ops.render.render(write_still=True)


if WANT == ["all"]:
    WANT = list(ITEMS)
for name in WANT:
    made = write(name, ITEMS[name]())
    if STILLS:
        stills(name, made)
    if GAME:
        game(name, made)
