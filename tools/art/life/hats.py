# Plan 134 phase 4 — the hats, modelled in code on the new body's head (as tools/art/life/shoes.py the shoes): each a
# crown fitted to the head's own shape and the hair's allowance over it, its opening on a line round the head (the brow
# in front, over or above the ears, the nape behind); then what each kind has — a beanie's folded cuff, a pom-pom, a
# cap's six seamed panels, its button, its stitched eyelets, its brim and its strap's arch, a bucket's sloping
# stitched brim, a flat cap's crown pulled over its peak, a beret's puff and band, a trapper's ear flaps lined with fur,
# a bandana's knot and tails, a headband, earmuffs, headphones, a claw clip.
#   blender -b bs-WHO.blend -P tools/art/life/hats.py -- OUT_DIR KIND[,…]|all [--stills DIR] [--game]
# (--game: into OUT_DIR/hat-KIND.glb — its parts meshes of their own, the person file told; as shoes.py)
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1].split(",")
STILLS = argv[argv.index("--stills") + 1] if "--stills" in argv else None
GAME = "--game" in argv
WHO = "woman" if "woman" in os.path.basename(bpy.data.filepath) else "man"


def smooth(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── the body, the head ──────────────────────────────────────────────────────────────────────────────────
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


def joint(n):
    return np.array(rig.data.bones[n].head_local)


EYE = (joint("eyeL") + joint("eyeR")) / 2
EAR = (joint("earL") + joint("earR")) / 2
HEADJ = joint("head")
# (the head's middle: between the ears, at the eyes' height a little back)
C = np.array([0.0, EAR[1] - 0.008, EYE[2] + 0.008])
FWD = np.array([0.0, -1.0, 0.0])
LEFT = np.array([1.0, 0.0, 0.0])
UP = np.array([0.0, 0.0, 1.0])


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def tubes(paths, r, nr=8):
    return tubes_along(paths, r, nr=nr)


def dirof(az, el):
    """a direction off the head's middle: `az` round from the front (+ toward the left), `el` up"""
    return np.array([math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)])


SKIN = {}


def skin_r(az, el):
    """how far the skin is off the head's middle that way (rays out to the body's surface)"""
    key = (round(az, 4), round(el, 4), OUTSIDE[0])
    if key not in SKIN:
        d = dirof(az, el)
        r = None
        if OUTSIDE[0]:
            # (a mask's: over the face the first skin out of the head's middle is the mouth's own inside — the ray
            # comes in from outside instead, to the outermost; a shoulder in its way, the plain ray after all)
            far = 0.3
            hit = BODY.ray_cast(Vector(tuple(map(float, C + d * far))), Vector(tuple(map(float, -d))), far)
            if hit[0] is not None and 0.05 < far - hit[3] < 0.17:
                r = far - hit[3]
        if r is None:
            hit = BODY.ray_cast(Vector(tuple(map(float, C))), Vector(tuple(map(float, d))), 0.4)
            r = hit[3] if hit[0] is not None else 0.09
        SKIN[key] = r
    return SKIN[key]


OUTSIDE = [False]


# (the hair's room under a hat: the game presses the hair inside it — lifePeople hatPressed)
ROOM = [1.0]


def allowance(az, el):
    return ROOM[0] * (0.006 + 0.004 * max(0.0, math.sin(el)) + 0.003 * max(0.0, -math.cos(az)))


def edge_z(spec, az):
    """the opening's height round the head: through the brow in front, the ears' line at the sides, the nape behind;
    a beret tipped to one side, a cap's arch at its back"""
    f, s_, b = spec["cut"]
    a = ((f + b) / 2 + s_) / 2
    bb = (f - b) / 2
    cc = ((f + b) / 2 - s_) / 2
    z = a + bb * math.cos(az) + cc * math.cos(2 * az)
    z += spec.get("tilt", 0.0) * math.sin(az)
    if spec.get("arch"):
        w, h = spec["arch"]
        d = abs(((az - math.pi + math.pi) % (2 * math.pi)) - math.pi)
        z += h * float(smooth(w, 0.0, d)) ** 0.7
    return EAR[2] + z


def el_at(spec, az, extra):
    """the elevation at which the crown's surface that way stands at the opening's height"""
    want = edge_z(spec, az)
    lo, hi = -1.3, 1.55
    for _ in range(40):
        m = (lo + hi) / 2
        r = skin_r(az, m) + allowance(az, m) + extra
        z = C[2] + r * math.sin(m)
        if z > want:
            hi = m
        else:
            lo = m
    return (lo + hi) / 2


def crown(spec, NA=72, NT=26, extra=0.0, shape=None):
    """the crown: rings round the head from its top down to the opening, each point the skin's distance that way and
    the hair's room and `extra` out; `shape(P, az, t)` moves it (a flat cap's top, a beret's puff). The last ring is the
    opening's edge."""
    rings = []
    azs = np.linspace(0, 2 * math.pi, NA, endpoint=False)
    edges = [el_at(spec, az, extra) for az in azs]
    for i in range(1, NT + 1):
        t = i / NT
        ring = []
        for az, e in zip(azs, edges, strict=True):
            el = math.pi / 2 - (math.pi / 2 - e) * t ** 0.95
            r = skin_r(az, el) + allowance(az, el) + extra
            P = C + dirof(az, el) * r
            if shape:
                P = shape(P, az, t)
            ring.append(P)
        rings.append(np.array(ring))
    # (smoothed round each ring and down the meridians: the skin's rays are lumpy at the ears)
    R = np.array(rings)
    for _ in range(3):
        R[:, :] = 0.5 * R + 0.25 * (np.roll(R, 1, 1) + np.roll(R, -1, 1))
    for _ in range(2):
        R[1:-1] = 0.5 * R[1:-1] + 0.25 * (R[:-2] + R[2:])
    # (the pole: on from the first ring's middle as the crown rises to it; a flattened top's flat)
    top = R[0].mean(0) + (R[0].mean(0) - R[1].mean(0)) * (0.0 if FLAT_TOP[0] else 0.3)
    return R, top, azs


FLAT_TOP = [False]


def grid_mesh(R, top=None, closed=True):
    """rings (rows × round) as a mesh; a pole on top"""
    V, F = [], []
    n_r, n = R.shape[:2]
    for r in R:
        V += [tuple(map(float, p)) for p in r]
    for i in range(n_r - 1):
        for j in range(n):
            j2 = (j + 1) % n if closed else j + 1
            if j2 >= n:
                continue
            a, b = i * n + j, i * n + j2
            F.append((a, b, b + n, a + n))
    if top is not None:
        c = len(V)
        V.append(tuple(map(float, top)))
        for j in range(n):
            F.append((c, (j + 1) % n, j))
    return V, F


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


def thicken(V, F, t, inward=True):
    o = mesh_obj("thk", V, F)
    so = o.modifiers.new("so", "SOLIDIFY")
    so.thickness = t
    so.offset = -1.0 if inward else 1.0
    so.use_rim = True
    so.use_even_offset = False
    so.use_quality_normals = True
    V2, F2 = apply_mods(o)
    bpy.data.objects.remove(o)
    return V2, F2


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


def tubes_along(paths, r, nr=8, flat=1.0, up=None):
    V, F = [], []
    for P in paths:
        P = np.array(P)
        if len(P) < 2:
            continue
        rings = []
        for i in range(len(P)):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            d /= max(np.linalg.norm(d), 1e-9)
            ref = UP if up is None else up(P[i])
            a = np.cross(d, ref)
            if np.linalg.norm(a) < 1e-6:
                a = np.cross(d, LEFT)
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            rings.append([P[i] + (a * math.cos(q) + b * math.sin(q) * flat) * r for q in np.linspace(0, 2 * math.pi, nr, endpoint=False)])
        v, f = tube(rings)
        o = len(V)
        V += v
        F += [tuple(i + o for i in ff) for ff in f]
    return V, F


def resample(P, step):
    P = np.array(P)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    if d[-1] < step:
        return P
    u = np.arange(0, d[-1], step)
    return np.stack([np.interp(u, d, P[:, c]) for c in range(3)], 1)


def out_of(p):
    """the way out of the head at a point"""
    d = p - C
    return d / max(np.linalg.norm(d), 1e-9)


def stitches(P, lift=0.0004, step=0.0034, dash=0.0022, w=0.00055, out=None):
    """a row of stitches along a line: a short raised dash each (a quad in the game's files)"""
    P = resample(P, 0.001)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    V, F = [], []
    for u in np.arange(step / 2, d[-1] - dash, step):
        a = np.array([np.interp(u, d, P[:, c]) for c in range(3)])
        b = np.array([np.interp(u + dash, d, P[:, c]) for c in range(3)])
        n = (out or out_of)((a + b) / 2)
        t = b - a
        t /= max(np.linalg.norm(t), 1e-9)
        sd = np.cross(n, t)
        o = len(V)
        if GAME:
            for base in (a, b):
                for q in (-1, 1):
                    V.append(tuple(map(float, base + n * (lift + w * 0.8) + sd * w * q)))
            F.append((o, o + 1, o + 3, o + 2))
            continue
        for base in (a, b):
            for q in range(4):
                ang = q * math.pi / 2
                V.append(tuple(map(float, base + n * (lift + w * 0.6 * (1 + math.sin(ang))) + sd * w * math.cos(ang))))
        for q in range(4):
            q2 = (q + 1) % 4
            F.append((o + q, o + q2, o + 4 + q2, o + 4 + q))
    return V, F


def strip(A, B, n=2):
    """a band between two lines (rows A → B)"""
    rows = [A + (B - A) * (i / (n - 1)) for i in range(n)]
    V, F = [], []
    m = len(A)
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for i in range(n - 1):
        for j in range(m - 1):
            a = i * m + j
            F.append((a, a + 1, a + m + 1, a + m))
    return V, F


def ring_strip(A, B, n=2):
    """a closed band between two rings"""
    rows = [A + (B - A) * (i / (n - 1)) for i in range(n)]
    V, F = [], []
    m = len(A)
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for i in range(n - 1):
        for j in range(m):
            j2 = (j + 1) % m
            a = i * m + j
            F.append((a, i * m + j2, (i + 1) * m + j2, a + m))
    return V, F


def ball(c, r, n=14, bumps=0.0, seed=0):
    rng = np.random.default_rng(seed)
    rings = []
    for i in range(1, n):
        el = -math.pi / 2 + math.pi * i / n
        ring = []
        for j in range(2 * n):
            az = 2 * math.pi * j / (2 * n)
            d = np.array([math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)])
            ring.append(c + d * r * (1 + bumps * (rng.random() - 0.5)))
        rings.append(ring)
    return tube(rings)


# ── the kinds ───────────────────────────────────────────────────────────────────────────────────────────
# cut: the opening's height (m) off the ears' line — in front, at the sides, behind; thick: the cloth's
KINDS = {
    "beanie": {"cut": (0.088, 0.014, -0.03), "thick": 0.004, "fabric": "knit", "cuff": 0.042},
    "pompom": {"cut": (0.088, 0.014, -0.03), "thick": 0.004, "fabric": "knit", "cuff": 0.042, "pom": 0.04},
    "trapper": {"cut": (0.08, 0.03, -0.01), "thick": 0.005, "fabric": "tweed", "flaps": True},
    "cap": {"cut": (0.088, 0.048, 0.022), "thick": 0.0025, "fabric": "twill", "room": 0.6, "panels": 6, "brim": (0.072, 1.25), "arch": (0.42, 0.04)},
    "visor": {"cut": (0.085, 0.045, 0.02), "thick": 0.0025, "fabric": "twill", "band": 0.028, "brim": (0.07, 1.2), "room": 0.5},
    "bucket": {"cut": (0.085, 0.038, 0.005), "thick": 0.003, "fabric": "twill", "room": 0.8, "bucket": (0.055, 0.55)},
    "flatcap": {"cut": (0.088, 0.042, 0.005), "thick": 0.003, "fabric": "tweed", "room": 0.7, "flat": True, "brim": (0.05, 1.05)},
    "beret": {"cut": (0.095, 0.05, 0.03), "thick": 0.003, "fabric": "wool", "tilt": -0.014, "beret": 0.032, "room": 0.8},
    "bandana": {"cut": (0.075, 0.03, -0.035), "thick": 0.0015, "fabric": "linen", "knot": True},
    "headband": {"cut": (0.08, 0.055, 0.045), "thick": 0.003, "fabric": "jersey", "band": 0.03, "room": 0.5},
    "earmuffs": {"fabric": "boucle", "muffs": "fur"},
    "headphones": {"fabric": None, "muffs": "phones"},
    "hairclip": {"fabric": None, "clip": True},
    # (plan 170 phase 12: the criminal's — a face covered. The balaclava: the whole head and the neck, an opening at
    # the eyes; the face cover: a bandana tied over the nose, its corner hanging off the chin)
    "balaclava": {"cut": (-0.092, -0.078, -0.07), "thick": 0.003, "fabric": "knit", "room": 0.3, "mask": "balaclava"},
    "facecover": {"cut": (-0.1, -0.05, -0.04), "thick": 0.0015, "fabric": "linen", "room": 0.8, "mask": "face"},
    # (plan 171 phase 0: the builder's hard hat — a shell stood off the head, a lip all round, a short peak)
    "hardhat": {"cut": (0.092, 0.06, 0.04), "thick": 0.004, "fabric": "twill", "room": 1.6, "bucket": (0.012, 0.2), "brim": (0.034, 1.15), "hard": True},
}

LOOKS = {
    "_": {"upper": ((0.25, 0.3, 0.4), 0.85), "stitch": ((0.2, 0.22, 0.25), 0.8), "metal": ((0.62, 0.6, 0.58), 0.35),
          "fur": ((0.86, 0.8, 0.7), 1.0), "band": ((0.08, 0.08, 0.09), 0.5), "cushion": ((0.06, 0.06, 0.065), 0.4),
          "leather": ((0.12, 0.07, 0.04), 0.5), "trim": ((0.08, 0.08, 0.09), 0.5)},
}


def look(kind, role):
    return LOOKS.get(kind, {}).get(role) or LOOKS["_"][role]


def build(kind):
    """the hat's parts: (role, V, F); role "upper" in their colour (the game's), the rest as made"""
    k = KINDS[kind]
    parts = []
    if k.get("mask") == "balaclava":
        return balaclava(kind, k)
    if k.get("mask") == "face":
        return facecover(kind, k)
    if k.get("muffs"):
        return muffs(kind, k)
    if k.get("clip"):
        return clip(kind, k)
    if k.get("band") and not k.get("brim"):
        return headband(kind, k)
    if k.get("band") and k.get("brim"):
        return visor(kind, k)

    ROOM[0] = k.get("room", 1.0)
    OUTSIDE[0] = False
    FLAT_TOP[0] = bool(k.get("flat") or k.get("beret"))
    shape = None
    if kind in ("beanie", "pompom"):
        rng = np.random.default_rng(7)
        ph = rng.random(6) * 6.28

        def shape(P, az, t):
            # (a knit's give: a little slouch at the back of the crown, a few soft ridges round it)
            f = 0.0012 * (math.sin(az * 7 + ph[0]) + 0.6 * math.sin(az * 11 + ph[1])) * math.sin(t * math.pi)
            back = 0.004 * max(0.0, -math.cos(az)) * math.sin(t * math.pi * 0.9)
            return P + out_of(P) * (f + back)
    if k.get("flat"):
        # (a flat cap: its top flattened low and pulled forward over its peak)
        z0 = C[2] + skin_r(0.0, math.pi / 2) + 0.002

        def shape(P, az, t):
            if P[2] > z0:
                P = P.copy()
                P[2] = z0 + (P[2] - z0) * 0.3
            fw = -(P[1] - C[1])
            P = P + FWD * 0.022 * float(smooth(0.0, 0.9, 1 - t)) * (0.6 + 0.4 * max(0.0, math.cos(az)))
            return P
    if k.get("beret"):
        puff = k["beret"]
        z0 = C[2] + skin_r(0.0, math.pi / 2) + 0.006

        def shape(P, az, t):
            # (a beret: a flat disc over the head, wider than it, tipped down to one side, its underside closing in
            # to the band)
            band = P.copy()
            d = P - C
            d[2] = 0
            n = d / max(np.linalg.norm(d), 1e-9)
            R0 = 0.085 + puff + 0.01
            tip = -0.022 * (n @ LEFT)
            if t <= 0.55:
                q = (t / 0.55) ** 0.8
                Q = np.array([C[0], C[1], 0.0]) + n * R0 * q
                # (flat, then rolling over toward its rim)
                Q[2] = z0 - 0.02 * q ** 5 + tip * q
            else:
                q = (t - 0.55) / 0.45
                # (round its rim and in under it to the band: out first — its side bulging just over the band — up
                # last)
                rim = np.array([C[0], C[1], 0.0]) + n * R0
                rim[2] = z0 - 0.02 + tip
                ang = q * math.pi * 0.5
                rad_k = math.cos(ang) ** 0.6
                z_k = 1 - math.sin(ang) ** 2.2
                Qxy = band[:2] + (rim[:2] - band[:2]) * rad_k
                Qz = band[2] + (rim[2] - band[2]) * z_k
                Q = np.array([Qxy[0], Qxy[1], Qz])
            return Q + LEFT * 0.008
    if kind == "bandana":
        rng = np.random.default_rng(3)
        waves = rng.random(4) * 6.28

        def shape(P, az, t):
            # (cloth over the head: a few soft folds)
            f = 0.0015 * (math.sin(az * 5 + waves[0]) + math.sin(az * 9 + waves[1]) * 0.5) * t
            return P + out_of(P) * f
    R, top, azs = crown(k, extra=k["thick"], shape=shape)
    V, F = grid_mesh(R, top)
    Vt, Ft = thicken(np.array(V), F, k["thick"], inward=True)
    parts.append(("upper", Vt, Ft))
    edge = R[-1]
    # (the opening's edge turned and stitched: a hem)
    E = np.vstack([edge, edge[:1]])
    ev, ef = tubes_along([E], k["thick"] * 0.7, nr=8, up=lambda p: out_of(p))
    parts.append(("upper", ev, ef))
    if k.get("cuff"):
        # (a beanie's folded cuff: a band over its foot, a little out, its fold a roll)
        n_ = len(R)
        hcuff = k["cuff"]
        top_i = next(i for i in range(n_) if (R[i][:, 2] - edge[:, 2]).mean() < hcuff)
        A = R[top_i] + np.array([out_of(p) for p in R[top_i]]) * 0.0045
        B = edge + np.array([out_of(p) for p in edge]) * 0.005
        rows = []
        for i in range(top_i, n_):
            rows.append(R[i] + np.array([out_of(p) for p in R[i]]) * (0.004 + 0.0012 * math.sin((i - top_i) / max(n_ - 1 - top_i, 1) * math.pi)))
        cv, cf = grid_mesh(np.array(rows), None)
        cv2, cf2 = thicken(np.array(cv), cf, 0.003, inward=True)
        parts.append(("upper", cv2, cf2))
        roll = np.vstack([A, A[:1]])
        rv, rf = tubes_along([roll], 0.0035, nr=10, up=lambda p: out_of(p))
        parts.append(("upper", rv, rf))
    if k.get("pom"):
        pv, pf = ball(top + UP * (k["pom"] * 0.75), k["pom"], n=16, bumps=0.18, seed=1)
        parts.append(("upper", pv, pf))
    if k.get("panels"):
        # (a cap's six panels: a seam up each meridian, stitched both sides, met at a button; an eyelet on each)
        n_ = k["panels"]
        for j in range(n_):
            az = 2 * math.pi * (j + 0.5) / n_
            ia = int(round(az / (2 * math.pi) * len(azs))) % len(azs)
            seam = np.array([R[i][ia] for i in range(len(R))])
            seam = np.vstack([top, seam])
            sv, sf = tubes_along([seam], 0.0017, nr=6, up=lambda p: out_of(p))
            parts.append(("upper", sv, sf))
            for off in (-1, 1):
                side = np.array([R[i][(ia + off) % len(azs)] for i in range(len(R))])
                tv, tf = stitches(side, lift=0.0003)
                parts.append(("stitch", tv, tf))
            # (the eyelet: a stitched ring two thirds up the panel)
            ib = (ia + len(azs) // (2 * n_)) % len(azs)
            c_ = R[int(len(R) * 0.3)][ib]
            n0 = out_of(c_)
            a_ = np.cross(n0, UP)
            a_ /= max(np.linalg.norm(a_), 1e-9)
            b_ = np.cross(n0, a_)
            ring_ = [c_ + n0 * 0.0006 + (a_ * math.cos(q) + b_ * math.sin(q)) * 0.0028 for q in np.linspace(0, 2 * math.pi, 13)]
            ev_, ef_ = tubes_along([ring_], 0.0007, nr=5)
            parts.append(("stitch", ev_, ef_))
        bv, bf = ball(top - UP * 0.001, 0.0095, n=8)
        bv = [tuple(top + (np.array(p) - top) * [1, 1, 0.5]) for p in bv]
        parts.append(("upper", bv, bf))
        # (rows round the foot of the crown: the sweatband's stitching seen outside)
        for h in (0.004, 0.009):
            row = np.vstack([edge + np.array([out_of(p) for p in edge]) * 0.0003 + UP * h, edge[:1] + UP * h])
            tv, tf = stitches(row)
            parts.append(("stitch", tv, tf))
    if k.get("arch"):
        # (the strap across the arch at its back, a metal slide)
        back = [i for i, az in enumerate(azs) if abs(((az - math.pi + math.pi) % (2 * math.pi)) - math.pi) < k["arch"][0] * 1.05]
        if back:
            Lp = edge[back]
            order = np.argsort([math.atan2(p[0], p[1]) for p in Lp])
            Lp = Lp[order]
            low = np.array([C + (p - C) * [1, 1, 0] + UP * (edge_z({**k, "arch": None}, math.pi) - C[2]) for p in Lp])
            low = low + np.array([out_of(p) for p in low]) * 0.002
            A = low + UP * 0.009
            sv, sf = strip(low, A)
            s2, f2 = thicken(np.array(sv), sf, 0.0016, inward=False)
            parts.append(("upper", s2, f2))
            mid = low[len(low) // 2] + UP * 0.0045 + out_of(low[len(low) // 2]) * 0.002
            mv, mf = tubes_along([[mid - LEFT * 0.008, mid + LEFT * 0.008]], 0.004, nr=4, flat=0.4, up=lambda p: out_of(p))
            parts.append(("metal", mv, mf))
    if k.get("brim"):
        parts += brim(k, edge, azs)
    if k.get("bucket"):
        parts += bucket_brim(k, edge)
    if k.get("flaps"):
        parts += flaps(k, R, edge, azs)
    if k.get("beret"):
        # (its band: a leather binding round the opening, a stalk on top)
        bv, bf = tubes_along([E + np.array([out_of(p) for p in E]) * 0.001], 0.0035, nr=8, flat=0.6, up=lambda p: out_of(p))
        parts.append(("leather", bv, bf))
        sv, sf = tubes_along([[top, top + UP * 0.012 + FWD * 0.002]], 0.0022, nr=6)
        parts.append(("upper", sv, sf))
    if k.get("knot"):
        parts += bandana_knot(k, edge, azs)
    if k.get("hard"):
        # (plan 171: a moulded shell — nothing sewn; a rib over the crown, front to back)
        parts = [q for q in parts if q[0] != "stitch"]
        for az in (0.0, math.pi):
            ia = int(round(az / (2 * math.pi) * len(azs))) % len(azs)
            rib = np.vstack([top, np.array([R[i][ia] for i in range(len(R))])])
            rv, rf = tubes_along([rib], 0.007, nr=6, flat=0.45, up=lambda p: out_of(p))
            parts.append(("upper", rv, rf))
    return parts


def brim(k, edge, azs):
    """a cap's peak: out from the crown's front edge, curved across, stiff; stitched in rows along it"""
    L, span = k["brim"]
    sel = [i for i, az in enumerate(azs) if abs(((az + math.pi) % (2 * math.pi)) - math.pi) < span]
    sel.sort(key=lambda i: ((azs[i] + math.pi) % (2 * math.pi)) - math.pi)
    rows = []
    nu = 9
    for u in np.linspace(0, 1, nu):
        row = []
        for i in sel:
            az = ((azs[i] + math.pi) % (2 * math.pi)) - math.pi
            p = edge[i]
            h = p - C
            h[2] = 0
            h /= max(np.linalg.norm(h), 1e-9)
            w = math.cos(az / span * math.pi / 2) ** 0.55
            reach = L * w
            # (down a little toward its tip, more at its sides: the curve a worn peak has)
            q = p + h * reach * u - UP * (0.012 * u * u + 0.014 * u * (1 - w) + 0.004 * u)
            row.append(q)
        rows.append(np.array(row))
    rows = np.array(rows)
    V, F = [], []
    n = rows.shape[1]
    for r in rows:
        V += [tuple(map(float, p)) for p in r]
    for a in range(nu - 1):
        for j in range(n - 1):
            F.append((a * n + j, a * n + j + 1, (a + 1) * n + j + 1, (a + 1) * n + j))
    Vt, Ft = thicken(np.array(V), F, 0.004, inward=False)
    out = [("upper", Vt, Ft)]
    # (its edge bound, rows of stitching along it)
    tipline = np.vstack([rows[:, 0], rows[-1], rows[::-1, -1]])
    tv, tf = tubes_along([tipline], 0.0022, nr=6, flat=0.8)
    out.append(("upper", tv, tf))
    for u_i in (2, 4, 6):
        line = rows[u_i] + UP * 0.0043
        sv, sf = stitches(line, lift=0.0, out=lambda p: UP)
        out.append(("stitch", sv, sf))
    return out


def bucket_brim(k, edge):
    """a bucket hat's brim: all round, sloping down, stitched in rings"""
    L, droop = k["bucket"]
    rows = []
    for u in np.linspace(0, 1, 8):
        row = []
        for p in edge:
            h = p - C
            h[2] = 0
            h /= max(np.linalg.norm(h), 1e-9)
            row.append(p + h * L * u * math.cos(droop) - UP * L * u * math.sin(droop) * (0.8 + 0.2 * u))
        rows.append(np.array(row))
    rows = np.array(rows)
    V, F = grid_mesh(rows, None)
    Vt, Ft = thicken(np.array(V), F, 0.003, inward=False)
    out = [("upper", Vt, Ft)]
    for u_i in (1, 2, 3, 4, 5, 6):
        ring = np.vstack([rows[u_i], rows[u_i][:1]])
        nrm = lambda p: (lambda h: (h / max(np.linalg.norm(h), 1e-9)))(UP * math.cos(droop) + 0.0 * p)
        sv, sf = stitches(ring + UP * 0.0032, lift=0.0, out=nrm)
        out.append(("stitch", sv, sf))
    E = np.vstack([rows[-1], rows[-1][:1]])
    tv, tf = tubes_along([E], 0.0018, nr=6)
    out.append(("upper", tv, tf))
    return out


def flaps(k, R, edge, azs):
    """a trapper's ear flaps (down over the ears from the sides, round at the foot) and its front turned up, lined with
    fur showing at their edges"""
    out = []
    for side in (1, -1):
        az0 = side * math.pi / 2
        i0 = int(round((az0 % (2 * math.pi)) / (2 * math.pi) * len(azs))) % len(azs)
        span = 7
        top_row = np.array([edge[(i0 + d) % len(azs)] for d in range(-span, span + 1)])
        rows = [top_row]
        for u in np.linspace(0, 1, 9)[1:]:
            row = []
            for j, p in enumerate(top_row):
                w = (j - span) / span
                # (rounded at its foot: narrower as it goes down)
                narrow = math.sqrt(max(1 - u ** 3, 0.05))
                q_az = az0 + side * 0 + (w * narrow) * (span / len(azs) * 2 * math.pi)
                el = math.atan2(p[2] - C[2], np.linalg.norm((p - C)[:2])) - u * 0.85
                r = skin_r(q_az, el) + 0.014
                row.append(C + dirof(q_az, el) * r)
            rows.append(np.array(row))
        rows = np.array(rows)
        V, F = [], []
        n = rows.shape[1]
        for r in rows:
            V += [tuple(map(float, p)) for p in r]
        for a in range(len(rows) - 1):
            for j in range(n - 1):
                F.append((a * n + j, a * n + j + 1, (a + 1) * n + j + 1, (a + 1) * n + j))
        Vt, Ft = thicken(np.array(V), F, 0.006, inward=True)
        out.append(("upper", Vt, Ft))
        rim = np.vstack([rows[:, 0], rows[-1], rows[::-1, -1]])
        fv, ff = tubes_along([rim], 0.006, nr=10)
        out.append(("fur", fv, ff))
    # (the front turned up: a fur band over the brow)
    front = [i for i, az in enumerate(azs) if abs(((az + math.pi) % (2 * math.pi)) - math.pi) < 1.0]
    front.sort(key=lambda i: ((azs[i] + math.pi) % (2 * math.pi)) - math.pi)
    # (on the crown: each row the crown's own surface that way, a little out, rising up it)
    A = edge[front] + np.array([out_of(p) for p in edge[front]]) * 0.002
    B = np.array([R[max(0, len(R) - 5)][i] for i in front]) + np.array([out_of(R[max(0, len(R) - 5)][i]) for i in front]) * 0.0025
    sv, sf = strip(A, B, 4)
    s2, f2 = thicken(np.array(sv), sf, 0.0035, inward=False)
    out.append(("fur", s2, f2))
    rim = B + np.array([out_of(p) for p in B]) * 0.0015
    fv, ff = tubes_along([rim], 0.0025, nr=8)
    out.append(("fur", fv, ff))
    return out


def bandana_knot(k, edge, azs):
    """a bandana's knot at the back of the head and its two tails hanging"""
    i0 = len(azs) // 2
    p = edge[i0] + out_of(edge[i0]) * 0.006
    kv, kf = ball(p, 0.013, n=10, bumps=0.25, seed=5)
    out = [("upper", kv, kf)]
    for side in (1, -1):
        path = [p + LEFT * side * 0.006 + UP * -0.002 * j - UP * 0.06 * j * j + LEFT * side * 0.025 * j + (-FWD) * 0.012 * j for j in np.linspace(0, 1, 10)]
        tv, tf = tubes_along([path], 0.014, nr=8, flat=0.12, up=lambda q: out_of(q))
        out.append(("upper", tv, tf))
    return out


def neck_r(p, z):
    """how far the neck's skin is off its own axis toward `p`, at height `z`"""
    a = np.array([0.0, HEADJ[1], z])
    d = np.array([p[0] - a[0], p[1] - a[1], 0.0])
    d = unit(d)
    hit = BODY.ray_cast(Vector(tuple(map(float, a))), Vector(tuple(map(float, d))), 0.3)
    return a, d, (hit[3] if hit[0] is not None else 0.06)


def clear_skin(R, margin):
    """every point of the rings at least `margin` off the skin, along its own ray from the head's middle (the
    smoothing pulls cloth into what stands out: the nose, the chin, the ears)"""
    for row in R:
        for i, p in enumerate(row):
            d = p - C
            n = float(np.linalg.norm(d))
            az = math.atan2(d[0], -d[1])
            el = math.asin(max(-1.0, min(1.0, d[2] / max(n, 1e-9))))
            want = skin_r(az, el) + margin
            if n < want:
                row[i] = C + d / n * want
    return R


def balaclava(kind, k):
    """a balaclava: knit over the whole head and down the neck, one opening at the eyes, hemmed"""
    OUTSIDE[0] = True
    ROOM[0] = k.get("room", 1.0)
    FLAT_TOP[0] = False
    R, top, azs = crown(k, NA=80, NT=32, extra=k["thick"])
    for _ in range(2):
        R = clear_skin(R, k["thick"] + 0.0025)
        R[:, :] = 0.6 * R + 0.2 * (np.roll(R, 1, 1) + np.roll(R, -1, 1))
    R = clear_skin(R, k["thick"] + 0.002)
    # (down the neck: a few rings on from the opening, closing on the neck's own skin)
    edge = R[-1]
    drop = 0.075
    rows = []
    for j in range(1, 7):
        t = j / 6
        row = []
        for q in edge:
            z = q[2] - drop * t
            a, d, r = neck_r(q, z)
            hug = a + d * (r + 0.006)
            w = float(smooth(0.0, 0.7, t))
            row.append(np.array([q[0], q[1], z]) * (1 - w) + hug * w)
        rows.append(np.array(row))
    R = np.vstack([R, np.array(rows)])
    for _ in range(2):
        R[-8:-1] = 0.5 * R[-8:-1] + 0.25 * (R[-9:-2] + R[-7:])
        R[-7:] = 0.5 * R[-7:] + 0.25 * (np.roll(R[-7:], 1, 1) + np.roll(R[-7:], -1, 1))
    V, F = grid_mesh(R, top)
    V = np.array(V)
    # (the eyes' opening: an oval across both, the brow over it and the nose's bridge under)
    ez = EYE[2] + 0.002

    def in_eyes(c):
        az = math.atan2(c[0], -(c[1] - C[1]))
        return (az / 0.82) ** 2 + ((c[2] - ez) / 0.019) ** 2 < 1.0 and c[1] < C[1]

    keep = [f for f in F if not in_eyes(V[list(f)].mean(0))]
    Vt, Ft = thicken(V, keep, k["thick"], inward=True)
    parts = [("upper", Vt, Ft)]
    # (its hem: the opening's own edge, a stitched roll — the loop of edges the oval left)
    from collections import defaultdict

    cnt = defaultdict(int)
    for f in keep:
        for i in range(len(f)):
            e = tuple(sorted((f[i], f[(i + 1) % len(f)])))
            cnt[e] += 1
    rim = [e for e, n_ in cnt.items() if n_ == 1 and abs(V[e[0]][2] - ez) < 0.04 and V[e[0]][1] < C[1]]
    nxt = defaultdict(list)
    for a, b in rim:
        nxt[a].append(b)
        nxt[b].append(a)
    if rim:
        loop = [rim[0][0]]
        prev = None
        while True:
            cand = [x for x in nxt[loop[-1]] if x != prev]
            if not cand or cand[0] == loop[0]:
                break
            prev = loop[-1]
            loop.append(cand[0])
            if len(loop) > len(rim) + 2:
                break
        Pth = np.array([V[i] for i in loop] + [V[loop[0]]])
        for _ in range(2):
            Pth[1:-1] = 0.5 * Pth[1:-1] + 0.25 * (Pth[:-2] + Pth[2:])
        hv, hf = tubes_along([Pth], 0.0028, nr=8, up=lambda q: out_of(q))
        parts.append(("upper", hv, hf))
    # (the neck's hem)
    E = np.vstack([R[-1], R[-1][:1]])
    ev, ef = tubes_along([E], 0.0026, nr=8)
    parts.append(("upper", ev, ef))
    return parts


def facecover(kind, k):
    """a bandana tied over the face: its top edge across the nose's bridge and back over the ears to a knot at the
    nape, the cloth over the mouth and the chin, its corner hanging in front"""
    OUTSIDE[0] = True
    ROOM[0] = k.get("room", 1.0)
    f_hi = EYE[2] - EAR[2] - 0.024
    s_hi = {**k, "cut": (f_hi, 0.004, -0.012)}
    s_lo = {**k, "cut": k["cut"]}
    azs = np.linspace(0, 2 * math.pi, 96, endpoint=False)
    NR = 9
    rows = []
    for i in range(NR):
        t = i / (NR - 1)
        spec = {**k, "cut": tuple(a + (b - a) * t for a, b in zip(s_hi["cut"], s_lo["cut"], strict=True))}
        row = []
        for az in azs:
            e = el_at(spec, az, 0.003)
            r = skin_r(az, e) + allowance(az, e) * (0.3 + 0.7 * float(smooth(1.2, 2.2, abs(((az + math.pi) % (2 * math.pi)) - math.pi)))) + 0.003
            row.append(C + dirof(az, e) * r)
        rows.append(np.array(row))
    R = np.array(rows)
    # (in front the cloth spans the nose to the chin — it doesn't dip to the lips: each ring's front eased out to the
    # line between the nose's tip and the chin's)
    for _ in range(3):
        R[:, :] = 0.5 * R + 0.25 * (np.roll(R, 1, 1) + np.roll(R, -1, 1))
    for _ in range(3):
        R[1:-1] = 0.5 * R[1:-1] + 0.25 * (R[:-2] + R[2:])
    front = np.array([float(smooth(1.0, 0.0, abs(((az + math.pi) % (2 * math.pi)) - math.pi))) for az in azs])
    ymin = R[:, :, 1].min(0)
    for i in range(1, NR):
        R[i, :, 1] = R[i, :, 1] * (1 - 0.6 * front) + np.minimum(R[i, :, 1], ymin + 0.004) * 0.6 * front
    R = clear_skin(R, k["thick"] + 0.003)
    R[:, :] = 0.6 * R + 0.2 * (np.roll(R, 1, 1) + np.roll(R, -1, 1))
    R = clear_skin(R, k["thick"] + 0.0025)
    # (the corner: on down from the chin, hanging — a triangle, with a fold or two)
    rng = np.random.default_rng(11)
    ph = rng.random(3) * 6.28
    hang = []
    for j in range(1, 6):
        t = j / 5
        row = R[-1].copy()
        w = front ** (1.0 + 2.0 * t)
        row[:, 2] -= 0.075 * t * w
        row[:, 1] += 0.012 * t * w + 0.002 * np.sin(azs * 9 + ph[0]) * t * w
        # (where it doesn't hang it stays the hem: the rows pinch together there)
        hang.append(row)
    R = np.vstack([R, np.array(hang)])
    V, F = grid_mesh(R, None)
    V = np.array(V)
    # (no cloth where nothing hangs: the pinched faces off)
    keep = []
    for f in F:
        P = V[list(f)]
        if np.linalg.norm(P[0] - P[3]) + np.linalg.norm(P[1] - P[2]) > 0.0012:
            keep.append(f)
    Vt, Ft = thicken(V, keep, k["thick"], inward=True)
    parts = [("upper", Vt, Ft)]
    E = np.vstack([R[0], R[0][:1]])
    ev, ef = tubes_along([E], 0.0016, nr=6, up=lambda q: out_of(q))
    parts.append(("upper", ev, ef))
    parts += bandana_knot(k, R[2], azs)
    return parts


def headband(kind, k):
    """a band round the head over the brow and the crown: elastic, its edges rolled"""
    ROOM[0] = k.get("room", 1.0)
    s_lo = {**k, "cut": k["cut"]}
    s_hi = {**k, "cut": tuple(c + k["band"] for c in k["cut"])}
    azs = np.linspace(0, 2 * math.pi, 96, endpoint=False)
    rows = []
    for spec in (s_lo, s_hi):
        row = []
        for az in azs:
            e = el_at(spec, az, 0.004)
            r = skin_r(az, e) + allowance(az, e) + 0.004
            row.append(C + dirof(az, e) * r)
        rows.append(np.array(row))
    mid = [(rows[0] + rows[1]) / 2]
    R = np.array([rows[0], mid[0] + np.array([out_of(p) for p in mid[0]]) * 0.0015, rows[1]])
    V, F = grid_mesh(R, None)
    Vt, Ft = thicken(np.array(V), F, 0.003, inward=True)
    out = [("upper", Vt, Ft)]
    for r in (rows[0], rows[1]):
        E = np.vstack([r, r[:1]])
        tv, tf = tubes_along([E], 0.0022, nr=8)
        out.append(("upper", tv, tf))
    return out


def visor(kind, k):
    """a visor: a band round the head, open at the back where its strap closes, and a peak"""
    parts = headband(kind, k)
    azs = np.linspace(0, 2 * math.pi, 96, endpoint=False)
    edge = []
    for az in azs:
        e = el_at(k, az, 0.004)
        r = skin_r(az, e) + allowance(az, e) + 0.004
        edge.append(C + dirof(az, e) * r)
    parts += brim(k, np.array(edge), azs)
    return parts


def muffs(kind, k):
    """earmuffs (a thin band over the head, fur cups on the ears) or headphones (a padded band, sliders, cups with
    cushions)"""
    out = []
    phones = k["muffs"] == "phones"
    # (the band: up from each ear over the top, on the hair)
    path = []
    for el in np.linspace(0.05, math.pi / 2, 14):
        path.append((el, math.pi / 2))
    pts = []
    for el, az in path:
        r = skin_r(az, el) + allowance(az, el) + 0.006
        pts.append(C + dirof(az, el) * r)
    pts2 = [C + (p - C) * [-1, 1, 1] for p in pts[::-1]]
    band = np.vstack([pts, pts2[1:]])
    bv, bf = tubes_along([band], 0.012 if phones else 0.006, nr=10, flat=0.25 if phones else 0.3, up=lambda p: out_of(p))
    out.append(("cushion" if phones else "band", bv, bf))
    if phones:
        iv, if_ = tubes_along([band + np.array([out_of(p) for p in band]) * 0.004], 0.009, nr=8, flat=0.15, up=lambda p: out_of(p))
        out.append(("metal", iv, if_))
    for side in (1, -1):
        ear = joint("earL" if side > 0 else "earR")
        n = LEFT * side
        c = ear + n * (0.016 if phones else 0.011) + UP * 0.004
        rr = 0.043 if phones else 0.04
        depth = 0.03 if phones else 0.024
        rings = []
        for t_ in np.linspace(0, 1, 7):
            r_ = rr * (0.82 + 0.18 * math.sin(t_ * math.pi)) if not phones else rr * (1 - 0.2 * t_ ** 2)
            ring = [c + n * depth * t_ + (UP * math.cos(q) * 1.15 + (-FWD) * math.sin(q)) * r_ for q in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
            rings.append(ring)
        cv, cf = tube(rings)
        out.append(("upper", cv, cf))
        if phones:
            ring = [c - n * 0.004 + (UP * math.cos(q) * 1.15 + (-FWD) * math.sin(q)) * (rr * 0.85) for q in np.linspace(0, 2 * math.pi, 25)]
            kv, kf = tubes_along([ring], 0.009, nr=10)
            out.append(("cushion", kv, kf))
            sl = [pts[0] + n * 0.0 if side > 0 else pts2[-1], c + UP * rr * 1.1 + n * depth * 0.5]
            sv, sf = tubes_along([sl], 0.004, nr=6)
            out.append(("metal", sv, sf))
    return out


def clip(kind, k):
    """a claw clip on the back of the head, in the hair: two curved jaws hinged at their top, toothed at their free
    edges, closed over a twist of hair"""
    out = []
    az, el = math.pi, 0.22
    h = C + dirof(az, el) * (skin_r(az, el) + 0.004)
    back = -FWD
    for side in (1, -1):
        rows = []
        for u in np.linspace(0, 1, 9):
            # (each jaw an arc about the hinge, the left-right axis: one curling down over the twist, one under it)
            a_ = side * 0.25 + u * (1.9 if side > 0 else -1.4)
            r_ = 0.012 + 0.003 * side
            row = [h + LEFT * 0.034 * w * (1 - 0.15 * u * u) + (UP * math.cos(a_) + back * math.sin(a_)) * r_ * (1 + 0.1 * abs(w)) for w in np.linspace(-1, 1, 16)]
            rows.append(np.array(row))
        V, F = [], []
        n = 16
        for r in rows:
            V += [tuple(map(float, x)) for x in r]
        for a2 in range(len(rows) - 1):
            for j in range(n - 1):
                F.append((a2 * n + j, a2 * n + j + 1, (a2 + 1) * n + j + 1, (a2 + 1) * n + j))
        Vt, Ft = thicken(np.array(V), F, 0.0022, inward=False)
        out.append(("upper", Vt, Ft))
        # (the teeth along its free edge)
        edge = rows[-1]
        towards = unit(h - edge.mean(0))
        for j in range(1, 15, 2):
            p0 = edge[j]
            tv, tf = tubes([[p0, p0 + towards * 0.008]], 0.0014, nr=5)
            out.append(("upper", tv, tf))
    hv, hf = tubes([[h - LEFT * 0.036, h + LEFT * 0.036]], 0.0032, nr=8)
    out.append(("metal", hv, hf))
    return out


# ── writing ─────────────────────────────────────────────────────────────────────────────────────────────
def mat(name, rgb, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs[0].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 1.0 if "metal" in name else 0.0
    return m


def write(kind, parts):
    import json

    by_role = {}
    for role, V, F in parts:
        by_role.setdefault(role, []).append((np.array(V), F))
    made = []
    head_i = JN.index("head")
    for role, items in by_role.items():
        allV, allF = [], []
        for V, F in items:
            o_ = len(allV)
            allV += [tuple(map(float, p)) for p in V]
            allF += [tuple(i + o_ for i in f) for f in F]
        name = f"wear-hat-{kind}" if role == "upper" else f"wear-hat-{kind}-{role}"
        old = bpy.data.objects.get(name)
        m = bpy.data.meshes.new(name)
        m.from_pydata(allV, [], allF)
        m.update()
        for p in m.polygons:
            p.use_smooth = True
        rgb, rough = look(kind, role)
        m.materials.append(mat(f"hat-{kind}-{role}", rgb, rough))
        if old is not None and old.type == "MESH":
            old.data = m
            o = old
            for md in list(o.modifiers):
                if md.type != "ARMATURE":
                    o.modifiers.remove(md)
        else:
            o = bpy.data.objects.new(name, m)
            bpy.context.scene.collection.objects.link(o)
            o.parent = rig
            o.modifiers.new("rig", "ARMATURE").object = rig
        o.vertex_groups.clear()
        g = o.vertex_groups.new(name="head")
        g.add(list(range(len(allV))), 1.0, "REPLACE")
        if role == "upper":
            o["life"] = json.dumps({"kind": kind})
        made.append(o)
    print(f"  {kind}: " + ", ".join(f"{o.name} {len(o.data.vertices)}" for o in made))
    return made


def game_ready(kind, made):
    """the game's: UVs in metres (box-mapped), the body's shapes the head's moves carried, its fabric"""
    k = KINDS[kind]
    head = np.where(P0[:, 2] > EAR[2] - 0.08)[0]
    from mathutils.kdtree import KDTree

    kd = KDTree(len(head))
    for j, i in enumerate(head):
        kd.insert(Vector(tuple(map(float, P0[i]))), j)
    kd.balance()
    moves = {}
    if me.shape_keys:
        basis = np.array([d.co[:] for d in me.shape_keys.key_blocks[0].data])
        for kb in me.shape_keys.key_blocks[1:]:
            # (every shape that moves the head — its build, its age, and the face's genes: fHeadLong raises its top
            # 2.3 cm, and a hat without it had the head through its crown — but its expressions and correctives)
            if kb.name not in ("blink", "talk", "smile") and not kb.name.startswith(("cShoulder", "cElbow", "cHip", "cKnee")):
                D = np.array([d.co[:] for d in kb.data]) - basis
                if np.linalg.norm(D[head], axis=1).max() > 0.001:
                    moves[kb.name] = D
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
        if moves:
            X = np.array([v.co[:] for v in o.data.vertices])
            if not o.data.shape_keys:
                o.shape_key_add(name="Basis")
            for name, D in moves.items():
                d = np.zeros_like(X)
                for i, x in enumerate(X):
                    near = kd.find_n(Vector(tuple(map(float, x))), 6)
                    w = np.array([1 / max(dist, 1e-4) for _, _, dist in near])
                    d[i] = (w[:, None] * D[head[[j for _, j, _ in near]]]).sum(0) / w.sum()
                # (plan 139: only what moves the hat itself — the face's 53 axes each moved some of the head, and every
                # one on every hat put the bucket from 1.2 to 2.1 MB; extras.py does the same)
                if np.linalg.norm(d, axis=1).max() < 0.0008:
                    continue
                kb = o.shape_key_add(name=name)
                kb.data.foreach_set("co", (X + d).ravel())
                kb.value = 0.0
        if o.name == f"wear-hat-{kind}" and k.get("fabric"):
            o["fabric"] = k["fabric"]
        if o.name == f"wear-hat-{kind}":
            o["sewn"] = 1
    print(f"  {kind} game: " + ", ".join(f"{o.name[len('wear-hat-'):]} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in made))


def game_write(kind, made):
    import subprocess

    name = f"hat-{kind}"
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
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB")
    person = os.path.join(os.path.dirname(OUT), f"person-{WHO}-bs.glb")
    if os.path.exists(person) and os.path.basename(OUT) == f"wear-{WHO}-bs":
        kv = ["sewn=true", "alias=null", "cc0=null", "_file=true"]
        kv.append(f"fabric={KINDS[kind]['fabric']}" if KINDS[kind].get("fabric") else "fabric=null")
        subprocess.run(["python3", "-I", os.path.join(here, "glb_life.py"), person, name, *kv], check=True)


def stills(kind, made):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 420, 420
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name.startswith("wear-"):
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
    if not bpy.data.objects.get("hsun"):
        ld = bpy.data.lights.new("hsun", "SUN")
        ld.energy = 3.5
        lo = bpy.data.objects.new("hsun", ld)
        sc.collection.objects.link(lo)
        lo.rotation_euler = (0.7, 0.2, 0.9)
    co = bpy.data.objects.get("hcam")
    if co is None:
        cam = bpy.data.cameras.new("hcam")
        cam.lens = 70
        co = bpy.data.objects.new("hcam", cam)
        sc.collection.objects.link(co)
    sc.camera = co
    a = C + UP * 0.02
    views = [FWD * 0.6 + LEFT * 0.2 + UP * 0.08, LEFT * 0.6 + UP * 0.06, -FWD * 0.6 + LEFT * 0.25 + UP * 0.12, FWD * 0.45 - LEFT * 0.35 + UP * 0.25]
    os.makedirs(STILLS, exist_ok=True)
    for i, v in enumerate(views):
        co.location = Vector(tuple(map(float, a + v)))
        d = Vector(tuple(map(float, a))) - co.location
        co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(STILLS, f"{WHO}-hat-{kind}-{i}.png")
        bpy.ops.render.render(write_still=True)


# (the hair the stills show under a hat: the short crop, as the game presses any hair inside it)
if STILLS:
    for o in bpy.data.objects:
        if o.type == "MESH" and (o.name.startswith("wear-hair") or o.name.startswith("hair") or o.name in ("brows", "lashes")):
            o.hide_render = True
if WANT == ["all"]:
    WANT = list(KINDS)
for kind in WANT:
    made = write(kind, build(kind))
    if STILLS:
        stills(kind, made)
    if GAME:
        game_ready(kind, made)
        game_write(kind, made)
