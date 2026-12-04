# Plan 134 phase 4 — shoes made as objects (F1: modelled in code, no painted detail): each kind built round the
# body's own foot — a last (the foot's slices along it and the leg's across it, eased, the toes given room), cut to
# its collar and, for a laced shoe, its throat; a rubber sole under it with a welt, toe spring and tread; a tongue,
# eyelets and laces criss-crossed over it as geometry; a loafer's moc seam and strap, a sandal's straps. Each part
# rigid to the ankle and the toes (a shaft to the shin), written as the wardrobe's file with its sole's measure
# (F2: the foot stands on it — `sole` in the file's extras).
#
#   blender -b <dbg bs-WHO.blend> -P tools/art/life/shoes.py -- OUT_DIR KIND[,…] [--stills DIR]
# writes OUT_DIR/shoes-KIND.glb (OUT_DIR: apps/client/public/life/wear-WHO-bs)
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
# (--game: written for the game — stitches a quad each, the meshes brought to its budget, its UVs, the body's shapes
# carried, the skin it hides, into OUT_DIR/shoes-KIND.glb and the person file)
GAME = "--game" in argv
WHO = "woman" if "woman" in os.path.basename(bpy.data.filepath) else "man"


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── the kinds (metres) ──────────────────────────────────────────────────────────────────────────────────
# sole: its thickness under the heel and under the ball, how far up the sides it wraps, its welt out past the upper;
# spring: the toe's lift; collar: the opening's height off the ground behind and at the throat; throat: where the
# opening's front is along the foot (0 heel … 1 toe); lace: the laced slit's end along the foot and how many eyelets
# a side (0 none); ease: room round the foot, toe: room past the toes; shaft: a boot's top off the ground
KINDS = {
    "sneakers": {"sole": (0.021, 0.014, 0.016, 0.002), "spring": 0.012, "collar": (0.075, 0.06), "throat": 0.42,
                 "lace": (0.68, 7), "ease": 0.004, "toe": 0.016, "tread": "cups", "upper": "canvas", "padded": True,
                 "bumper": 0.008, "tab": True},
    "runners": {"sole": (0.034, 0.022, 0.02, 0.006), "spring": 0.016, "collar": (0.07, 0.055), "throat": 0.42,
                "lace": (0.68, 6), "ease": 0.004, "toe": 0.016, "tread": "waffle", "upper": "mesh", "padded": True,
                "tab": True, "outsole": True, "foxing": False},
    "hightops": {"sole": (0.028, 0.02, 0.018, 0.004), "spring": 0.012, "collar": (0.14, 0.12), "throat": 0.4, "shaft": 0.14,
                 "lace": (0.68, 8), "ease": 0.004, "toe": 0.016, "tread": "cups", "upper": "canvas", "padded": True,
                 "bumper": 0.008, "tab": True},
    "slipons": {"sole": (0.024, 0.018, 0.016, 0.003), "spring": 0.01, "collar": (0.065, 0.055), "throat": 0.52,
                "lace": (0, 0), "ease": 0.004, "toe": 0.014, "tread": "waffle", "upper": "canvas", "gore": True, "bumper": 0.006},
    "loafers": {"sole": (0.012, 0.01, 0.004, 0.003), "spring": 0.008, "collar": (0.055, 0.045), "throat": 0.5,
                "lace": (0, 0), "ease": 0.003, "toe": 0.02, "tread": "leather", "upper": "leather", "heel": 0.012,
                "moc": True, "strap": True},
    "flats": {"sole": (0.012, 0.008, 0.003, 0.002), "spring": 0.006, "collar": (0.045, 0.035), "throat": 0.6,
              "lace": (0, 0), "ease": 0.003, "toe": 0.014, "tread": "leather", "upper": "leather", "low_sides": 0.03, "bow": True},
    "sandals": {"sole": (0.022, 0.016, 0.0, 0.004), "spring": 0.006, "ease": 0.003, "toe": 0.004, "tread": "lugs",
                "upper": "straps", "lace": (0, 0)},
    "laceboots": {"sole": (0.026, 0.02, 0.012, 0.005), "spring": 0.01, "collar": (0.17, 0.155), "throat": 0.4, "shaft": 0.17,
                  "lace": (0.66, 6), "ease": 0.005, "toe": 0.018, "tread": "lugs", "upper": "leather", "heel": 0.008,
                  "hooks": 3, "tab": True},
    "boots": {"sole": (0.03, 0.022, 0.008, 0.005), "spring": 0.008, "collar": (0.24, 0.23), "throat": 0.5, "shaft": 0.24,
              "lace": (0, 0), "ease": 0.005, "toe": 0.018, "tread": "leather", "upper": "leather", "heel": 0.012, "loops": True},
    "chelsea": {"sole": (0.026, 0.016, 0.006, 0.004), "spring": 0.008, "collar": (0.15, 0.14), "throat": 0.5, "shaft": 0.15,
                "lace": (0, 0), "ease": 0.005, "toe": 0.018, "tread": "leather", "upper": "leather", "heel": 0.014,
                "gore": True, "tab": True},
    "snowboots": {"sole": (0.036, 0.028, 0.026, 0.004), "spring": 0.012, "collar": (0.2, 0.19), "throat": 0.42, "shaft": 0.2,
                  "lace": (0.62, 5), "ease": 0.008, "toe": 0.02, "tread": "lugs", "upper": "nylon", "fur": True, "foxing": False},
}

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
LACE_BONES = ("laceL", "laceR")


def lace_bones(at=None):
    """(game) the lace knots' joints on the rig, under the ankles — at `at` (S → world point) or at the ankles"""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = rig.data.edit_bones
    for S in "LR":
        name = f"lace{S}"
        b = eb.get(name) or eb.new(name)
        b.parent = eb[f"ankle{S}"]
        p = Vector(tuple(map(float, at[S]))) if at and S in at else eb[f"ankle{S}"].head.copy()
        b.head = p
        b.tail = p + Vector((0, 0, 0.02))
        b.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")


if "--game" in argv:
    lace_bones()
JN = [b.name for b in rig.data.bones]
KNOT = {}


BT = []


def body_tree():
    if not BT:
        BT.append(BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI]))
    return BT[0]


def joint(n):
    return np.array(rig.data.bones[n].head_local)


def frame(S):
    """the foot's frame: the ground under the ankle, forward along the foot, `lat` outward, `up`"""
    sx = 1.0 if S == "L" else -1.0
    a, t = joint(f"ankle{S}"), joint(f"toe{S}")
    fw = np.array([t[0] - a[0], t[1] - a[1], 0.0])
    fw /= np.linalg.norm(fw)
    up = np.array([0, 0, 1.0])
    lat = np.cross(fw, up) * -sx
    if lat[0] * sx < 0:
        lat = -lat
    side = (np.sign(P0[:, 0]) == sx) & (np.abs(P0[:, 0] - a[0]) < 0.14)
    foot = side & (P0[:, 2] < a[2] + 0.04)
    g = float(P0[foot, 2].min())
    o = np.array([a[0], a[1], g])
    rel = P0[foot] - o
    along = rel @ fw
    return {"S": S, "sx": sx, "o": o, "fw": fw, "lat": lat, "up": up, "ankle": a, "g": g, "heel": float(along.min()),
            "tip": float(along.max()), "side": side}


def to_world(F, s, u, z):
    """(along, outward, up) in the foot's frame → world"""
    return F["o"] + np.outer(s, F["fw"]) + np.outer(u, F["lat"]) + np.outer(z, F["up"]) if np.ndim(s) else F["o"] + s * F["fw"] + u * F["lat"] + z * F["up"]


def local(F, X):
    r = X - F["o"]
    return np.stack([r @ F["fw"], r @ F["lat"], r @ F["up"]], 1)


def hull2(pts):
    pts = sorted(set(map(tuple, np.round(pts, 5))))
    if len(pts) < 3:
        return np.array(pts)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lo, upp = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(upp) >= 2 and cross(upp[-2], upp[-1], p) <= 0:
            upp.pop()
        upp.append(p)
    return np.array(lo[:-1] + upp[:-1])


def polar(h, c, na):
    out = np.zeros(na)
    hs = np.vstack([h, h[:1]])
    for k in range(na):
        a = 2 * math.pi * k / na
        d = np.array([math.cos(a), math.sin(a)])
        best = 0.0
        for p, q in zip(hs[:-1], hs[1:], strict=True):
            e = q - p
            den = d[0] * e[1] - d[1] * e[0]
            if abs(den) < 1e-12:
                continue
            w = p - c
            t = (w[0] * e[1] - w[1] * e[0]) / den
            s = (w[0] * d[1] - w[1] * d[0]) / den
            if t > 0 and 0 <= s <= 1:
                best = max(best, t)
        out[k] = best
    return out


def tube(rings, cap=True):
    R, N = len(rings), len(rings[0])
    V = [tuple(map(float, p)) for r in rings for p in r]
    Fc = []
    for i in range(R - 1):
        for k in range(N):
            k2 = (k + 1) % N
            Fc.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    if cap:
        c0 = len(V)
        V.append(tuple(map(float, np.mean(rings[0], 0))))
        c1 = len(V)
        V.append(tuple(map(float, np.mean(rings[-1], 0))))
        for k in range(N):
            k2 = (k + 1) % N
            Fc.append((c0, k2, k))
            Fc.append((c1, (R - 1) * N + k, (R - 1) * N + k2))
    return V, Fc


def mesh_obj(name, V, Fc, smooth_=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, p)) for p in V], [], [tuple(map(int, f)) for f in Fc])
    m.update()
    if smooth_:
        for p in m.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    em = o.evaluated_get(dg).to_mesh()
    V = np.array([v.co[:] for v in em.vertices])
    Fc = [tuple(p.vertices) for p in em.polygons]
    o.evaluated_get(dg).to_mesh_clear()
    return V, Fc


# ── plan 162 phase 1: the game's file made coarse at its source ─────────────────────────────────────────
# (decimating the finished parts apart broke what lies on what — the foxing's stripe off the sole, a moc's cord, a
# collar's roll; so the upper's surface is brought down as soon as it's cut, and everything sewn on it is made on that)
UPPER_OUT = 420  # the upper's outer surface, triangles a shoe
# (a strip a centimetre or two wide split twice: once, a hightop's heel strip still came out in shards)
NARROW = {"sneakers": ("heel",), "hightops": ("heel",), "slipons": ("heel", "gore"), "runners": ("stripe",), "boots": ("stay",), "chelsea": ("gore",)}
PANEL_SPLIT = 1  # (the game's panels: the coarse triangles their lines cross split this many times, for them alone)
PANEL_ERR = 0.002  # (… where the corners' straight field is off by more than this, on the wrong side of a line)
UPPER_OUT_OF = {"laceboots": 220, "runners": 180, "hightops": 250}  # (laces, eyelets, a tongue: the laced ones left the least)
LINING = 0.03  # the lining kept within this of the opening (it's seen only there)


def game_dec(V, Fc, want, keep=(), factor=1.0):
    """V, Fc decimated to ~`want` triangles; the points in `keep` weighed to stay (blender's collapse costs an edge
    more by its points' weights × `factor`: a soft hold — the count is still `want`, more of it there)"""
    T = sum(len(f) - 2 for f in Fc)
    if T <= want * 1.05:
        return np.asarray(V), [tuple(f) for f in Fc]
    ob = mesh_obj("dec", V, Fc)
    # (the open edges not held: blender's collapse already weighs a boundary heavily, and held, a voxel edge's
    # hundreds of points stayed — the surface became fans onto them)
    dm = ob.modifiers.new("dec", "DECIMATE")
    dm.ratio = want / T
    dm.use_collapse_triangulate = True
    if len(keep):
        vg = ob.vertex_groups.new(name="keep")
        vg.add([int(i) for i in keep], 1.0, "REPLACE")
        dm.vertex_group = "keep"
        dm.invert_vertex_group = True
        dm.vertex_group_factor = factor
    V2, F2 = apply_mods(ob)
    bpy.data.objects.remove(ob)
    return V2, F2


def edges_of(F, V, Fc):
    """the open edges of a surface and the opening's (above 2 cm), as open_upper gives them"""
    from collections import defaultdict

    ec = defaultdict(int)
    nb = defaultdict(set)
    for f in Fc:
        for j in range(len(f)):
            a, b = f[j], f[(j + 1) % len(f)]
            ec[(min(a, b), max(a, b))] += 1
    for (a, b), c in ec.items():
        if c == 1:
            nb[a].add(b)
            nb[b].add(a)
    Lp = local(F, V)
    return set(i for i in nb if Lp[i, 2] > 0.02), nb


def thin_path(P, sag=0.0003, most=0.01):
    """a path's points where it bends past `sag` off its chord, at most `most` apart"""
    P = np.asarray(P, float)
    if len(P) < 3:
        return P
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    keep = [0]
    i = 0
    while i < len(P) - 1:
        j = i + 1
        while j + 1 < len(P) and d[j + 1] - d[i] <= most:
            ab = P[j + 1] - P[i]
            L = np.linalg.norm(ab)
            mid = P[i + 1 : j + 1]
            if L > 1e-9 and len(mid) and np.linalg.norm(np.cross(mid - P[i], ab / L), axis=1).max() > sag:
                break
            j += 1
        keep.append(j)
        i = j
    return P[keep]


PROF = {}


def spring_at(k, F, s):
    """the toe's lift at a station: the last and the sole rise together toward the toe"""
    s0, s1 = F["heel"], F["tip"] + k["toe"]
    t = (np.asarray(s) - s0) / (s1 - s0)
    return k["spring"] * smooth(0.72, 1.0, t) ** 1.5


def slit_gap(k, t, z):
    """the laced slit's half width: rounded shut at its front end, opening wider up a boot's shaft"""
    gap = k.get("gap", 0.016)
    le = k["lace"][0]
    g = gap * (0.3 + 0.7 * np.sqrt(np.clip((le - t) / 0.06, 0, 1)))
    if k.get("shaft"):
        g = g * (1 + 0.2 * smooth(0.07, k["shaft"], z))
    return g


def profile(F):
    """the foot along it: at each station its outline's inner and outer edge and its top, smoothed (each station's own
    hull was lumpy over the toes and the ankle's bones)"""
    key = F["S"]
    if key in PROF:
        return PROF[key]
    L = local(F, P0[F["side"]])
    foot = L[L[:, 2] < 0.11]
    ss = np.linspace(F["heel"], F["tip"], 40)
    lo, hi, top = [], [], []
    for s in ss:
        m = np.abs(foot[:, 0] - s) < 0.009
        sec = foot[m]
        if len(sec) < 4:
            lo.append(lo[-1] if lo else -0.03)
            hi.append(hi[-1] if hi else 0.03)
            top.append(top[-1] if top else 0.05)
            continue
        lo.append(sec[:, 1].min())
        hi.append(sec[:, 1].max())
        # (the top: under the ankle's front, the instep — not the shin rising behind it)
        top.append(min(np.percentile(sec[:, 2], 97), 0.1))
    lo, hi, top = map(np.array, (lo, hi, top))
    for _ in range(6):
        for a in (lo, hi, top):
            a[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4
    PROF[key] = {"s": ss, "lo": lo, "hi": hi, "top": top}
    return PROF[key]


# ── the last ────────────────────────────────────────────────────────────────────────────────────────────
def last(F, k):
    """The upper's volume: the foot's slices along it (its outline round each, the ease out from it, its bottom flat on
    the sole's top), the toes given room past them and rounded, and a boot's shaft — the leg's slices across it —
    joined by the voxels into one smooth closed surface."""
    e = k["ease"]
    L = local(F, P0[F["side"]])
    s_top = k.get("shaft", 0.0)
    na = 56
    ang = 2 * math.pi * np.arange(na) / na
    s0, s1 = F["heel"], F["tip"]
    toe = k["toe"]
    # (the foot's own section at each station — its hull across it, as a radius round a centre line — smoothed along
    # the foot and round each section: the foot's shape, the ankle's taper, without its slices' lumps)
    foot = L[L[:, 2] < 0.105]
    ns = 44
    ss = np.linspace(s0 + 0.003, s1 - 0.003, ns)
    secs = []
    for s in ss:
        sec = foot[np.abs(foot[:, 0] - s) < 0.006][:, 1:]
        secs.append(sec if len(sec) >= 6 else None)
    for i in range(ns):
        if secs[i] is None:
            secs[i] = secs[i - 1] if i else next(x for x in secs if x is not None)
    cy = np.array([np.mean(hull2(x)[:, 0]) for x in secs])
    cz = np.array([0.45 * x[:, 1].max() for x in secs])
    for _ in range(12):
        cy[1:-1] = (cy[:-2] + 2 * cy[1:-1] + cy[2:]) / 4
        cz[1:-1] = (cz[:-2] + 2 * cz[1:-1] + cz[2:]) / 4
    R = np.array([polar(hull2(x), np.array([cy[i], cz[i]]), na) for i, x in enumerate(secs)])
    # (closed before it is smoothed — each radius the most of its neighbours' — so smoothing doesn't sink the instep's
    # and the heel's peaks under the skin; then never inside the foot's own section)
    raw = R.copy()
    Rm = R.copy()
    for d in (1, 2):
        Rm = np.maximum(Rm, np.vstack([R[d:], R[-d:]]))
        Rm = np.maximum(Rm, np.vstack([R[:d], R[:-d]]))
    R = np.maximum(Rm, np.maximum(np.roll(Rm, 1, 1), np.roll(Rm, -1, 1)))
    for _ in range(10):
        R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
    for _ in range(3):
        R = (np.roll(R, 1, 1) + 2 * R + np.roll(R, -1, 1)) / 4
    R = np.maximum(R, raw)
    for _ in range(2):
        R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
    R = R + e

    def ring_at(i, sy=1.0, sz=1.0, s=None):
        y = cy[i] + R[i] * np.cos(ang) * sy
        z = (cz[i] + R[i] * np.sin(ang)) * sz
        # (its sides straight down to the sole below a wall's height: a shoe stands square on its sole)
        zw = 0.018 * sz
        for side in (1, -1):
            m = (np.cos(ang) * side > 0)
            above = m & (z >= zw)
            if above.any():
                j = np.where(above)[0][np.argmin(z[above])]
                low = m & (z < zw)
                y[low] = cy[i] + side * np.maximum(np.abs(y[low] - cy[i]), abs(y[j] - cy[i]))
        z = np.maximum(z, 0.0)
        s_ = ss[i] if s is None else s
        return np.stack([np.full(na, s_), y, z + spring_at(k, F, s_)], 1)

    # (ahead of the ball the toe box is the ball's section drawn in: round in plan toward a point by the big toe, its
    # top coming down to the tip — a last's toe, not the toes' own lumps)
    ib = int(np.searchsorted(ss, s0 + 0.7 * (s1 - s0)))
    send = s1 + toe
    rings = []
    # (behind the heel: its round, closing in)
    for q in (0.99, 0.95, 0.86, 0.7, 0.45):
        c_ = math.sqrt(1 - q * q)
        rings.append(ring_at(0, max(c_, 0.1), 0.8 + 0.2 * c_, ss[0] - 0.016 * q))
    for i in range(ib):
        rings.append(ring_at(i))
    sb = ss[ib]
    hw = R[ib].max()
    for s_ in np.concatenate([np.linspace(sb, send - 0.012, 14)[1:], send - 0.012 + 0.012 * np.sin(np.linspace(0, 1, 6)[1:] * math.pi / 2)]):
        q = (s_ - sb) / (send - sb)
        sy = max(math.sqrt(max(1 - q ** 2.4, 0.0)), 0.12)
        sz = max((1 - 0.5 * q ** 1.25) * math.sqrt(max(1 - q ** 7, 0.0)), 0.28)
        r_ = ring_at(ib, sy, sz, s_)
        r_[:, 1] -= 0.18 * hw * q * q
        # (never under the toes: where the toes still are, the box at least their height and width, a little out)
        if s_ < s1:
            sec = foot[np.abs(foot[:, 0] - s_) < 0.005]
            if len(sec) > 4:
                spr_ = spring_at(k, F, s_)
                need_top = sec[:, 2].max() + 0.6 * e + spr_
                top_now = r_[:, 2].max()
                if top_now < need_top:
                    r_[:, 2] = spr_ + (r_[:, 2] - spr_) * (need_top - spr_) / max(top_now - spr_, 1e-4)
                lo_n, hi_n = sec[:, 1].min() - 0.6 * e, sec[:, 1].max() + 0.6 * e
                ym = (r_[:, 1].max() + r_[:, 1].min()) / 2
                hw_now = (r_[:, 1].max() - r_[:, 1].min()) / 2
                need = max(ym - lo_n, hi_n - ym)
                if hw_now < need:
                    r_[:, 1] = ym + (r_[:, 1] - ym) * need / max(hw_now, 1e-4)
        rings.append(r_)
    V, Fc = tube([to_world(F, r[:, 0], r[:, 1], r[:, 2]) for r in rings])
    parts = [(V, Fc)]
    if s_top > 0:
        # (the shaft: the leg's slices across it, from the ankle's foot up to the boot's top and past it)
        leg = L[(L[:, 2] > 0.05) & (L[:, 2] < s_top + 0.04) & (L[:, 0] < 0.08)]
        srings = []
        for z in np.arange(0.06, s_top + 0.035, 0.01):
            m = np.abs(leg[:, 2] - z) < 0.008
            if m.sum() < 6:
                continue
            pts = leg[m][:, :2]
            h = hull2(pts)
            c = pts.mean(0)
            r = polar(h, c, na) + e + 0.002
            srings.append(np.stack([c[0] + r * np.cos(ang), c[1] + r * np.sin(ang), np.full(na, z)], 1))
        if len(srings) > 2:
            # (its front's middle at each height: where a boot's slit runs)
            zs_ = np.array([r[0, 2] for r in srings])
            ys_ = np.array([r[:, 1][r[:, 0] > np.percentile(r[:, 0], 70)].mean() for r in srings])
            for _ in range(4):
                ys_[1:-1] = (ys_[:-2] + 2 * ys_[1:-1] + ys_[2:]) / 4
            SHAFT_MID[F["S"]] = (zs_, ys_)
            V2, F2 = tube([to_world(F, r[:, 0], r[:, 1], r[:, 2]) for r in srings])
            parts.append((V2, F2))
    allV, allF = [], []
    for V_, F_ in parts:
        o_ = len(allV)
        allV += V_
        allF += [tuple(i + o_ for i in f) for f in F_]
    ob = mesh_obj("last", allV, allF)
    rm = ob.modifiers.new("r", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0028
    sm = ob.modifiers.new("s", "SMOOTH")
    sm.factor = 0.8
    sm.iterations = 16
    V, Fc = apply_mods(ob)
    bpy.data.objects.remove(ob)
    return V, Fc


# ── the opening ─────────────────────────────────────────────────────────────────────────────────────────
def cut_height(F, k, Lp):
    """how high the upper reaches at each point (off the ground): behind the throat, the collar (higher behind, lower
    at the throat, rising smoothly onto the instep; a boot's, its shaft's top); a laced shoe's slit from the throat to
    the lace's end (a boot's on up its shaft's front), down to the instep's top; in front, no limit"""
    s0, s1 = F["heel"], F["tip"] + k["toe"]
    t = (Lp[:, 0] - s0) / (s1 - s0)
    hb, ht = k["collar"]
    th = k["throat"]
    zc = hb + (ht - hb) * smooth(0.0, th, t)
    if not k.get("shaft"):
        pr = profile(F)
        ztop = np.interp(Lp[:, 0], pr["s"], pr["top"]) + k["ease"] + 0.008 + spring_at(k, F, Lp[:, 0])
        zc = zc + np.maximum(ztop - zc, 0) * smooth(th - 0.12, th, t) ** 1.5
    z = np.where(t < th, zc, 1e9)
    le, n_ = k["lace"]
    if n_:
        back = th - (0.16 if k.get("shaft") else 0.05)
        slit = (t >= back) & (t < le) & (np.abs(Lp[:, 1] - slit_mid(F, Lp[:, 0], Lp[:, 2])) < slit_gap(k, t, Lp[:, 2]))
        z = np.where(slit, np.minimum(z, 0.02), z)
    if k.get("low_sides"):
        # (a flat: cut low along its sides behind the throat, the vamp whole)
        z = np.where(t < th, np.minimum(z, k["low_sides"] + 0.035 * smooth(th - 0.22, th, t) ** 2), z)
    return z


LAT_MID = {}
SHAFT_MID = {}


def slit_mid(F, s, z):
    """the slit's middle: on the foot the instep's line; up a shaft its front's middle at that height"""
    m = lat_mid(F, s)
    if F["S"] in SHAFT_MID:
        zs, ys = SHAFT_MID[F["S"]]
        m = m + (np.interp(z, zs, ys) - m) * smooth(0.08, 0.11, np.asarray(z))
    return m


def lat_mid(F, s):
    """the foot's middle across it at each station (the instep's line)"""
    key = F["S"]
    if key not in LAT_MID:
        L = local(F, P0[F["side"]])
        L = L[L[:, 2] < 0.1]
        ss = np.linspace(F["heel"], F["tip"], 30)
        mids = []
        for s_ in ss:
            m = np.abs(L[:, 0] - s_) < 0.01
            top = L[m]
            if len(top) < 4:
                mids.append(mids[-1] if mids else 0.0)
                continue
            # (where the top is highest across; none where the leg rises out of it — the ankle's — filled after)
            if top[:, 2].max() > 0.088:
                mids.append(np.nan)
                continue
            hi = top[top[:, 2] > np.percentile(top[:, 2], 75)]
            mids.append(float(np.median(hi[:, 1])))
        mids = np.array(mids)
        ok = ~np.isnan(mids)
        mids = np.interp(np.arange(len(mids)), np.where(ok)[0], mids[ok])
        for _ in range(4):
            mids[1:-1] = (mids[:-2] + 2 * mids[1:-1] + mids[2:]) / 4
        LAT_MID[key] = (ss, mids)
    ss, mids = LAT_MID[key]
    return np.interp(s, ss, mids)


def open_upper(F, k, V, Fc):
    """the last cut to its opening and its bottom (the sole's under it); the cut edge laid on the cut's line; then
    given its thickness inward (a lining) — its edge a rolled collar"""
    Lp = local(F, V)
    zc = cut_height(F, k, Lp)
    sole_wrap = k["sole"][2]
    zb = max(0.004, sole_wrap * 0.3) + spring_at(k, F, Lp[:, 0])
    phi = np.maximum(Lp[:, 2] - zc, zb - Lp[:, 2])
    drop = phi > 0
    # (each kept point next to a dropped one moved onto the cut's line along their edge: a clean edge, not the
    # voxels' staircase)
    acc = np.zeros_like(V)
    cnt = np.zeros(len(V))
    for f in Fc:
        for j in range(len(f)):
            a_, b_ = f[j], f[(j + 1) % len(f)]
            for i0, i1 in ((a_, b_), (b_, a_)):
                if not drop[i0] and drop[i1]:
                    d = phi[i1] - phi[i0]
                    if d > 1e-9:
                        acc[i0] += V[i0] + (V[i1] - V[i0]) * (-phi[i0] / d)
                        cnt[i0] += 1
    m = cnt > 0
    V = V.copy()
    V[m] = acc[m] / cnt[m][:, None]
    keep = [f for f in Fc if not any(drop[i] for i in f)]
    used = np.zeros(len(V), bool)
    for f in keep:
        used[list(f)] = True
    # (the largest piece only)
    par = list(range(len(V)))

    def root(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i

    for f in keep:
        r0 = root(f[0])
        for i in f[1:]:
            ri = root(i)
            if ri != r0:
                par[ri] = r0
    roots = np.array([root(f[0]) for f in keep])
    big = np.bincount(roots).argmax()
    keep = [f for f, r in zip(keep, roots, strict=True) if r == big]
    used = np.zeros(len(V), bool)
    for f in keep:
        used[list(f)] = True
    remap = -np.ones(len(V), int)
    remap[used] = np.arange(int(used.sum()))
    V = V[used]
    Fc = [tuple(int(remap[i]) for i in f) for f in keep]
    # (the opening's edge relaxed along itself and laid on the cut's height: on the voxels' corners it was stepped)
    from collections import defaultdict

    ec = defaultdict(int)
    nb = defaultdict(set)
    for f in Fc:
        for j in range(len(f)):
            a, b = f[j], f[(j + 1) % len(f)]
            ec[(min(a, b), max(a, b))] += 1
    for (a, b), c in ec.items():
        if c == 1:
            nb[a].add(b)
            nb[b].add(a)
    edge = np.array(sorted(nb))
    Lp = local(F, V)
    top_edge = [i for i in edge if Lp[i, 2] > 0.02]
    for _ in range(4):
        new = V.copy()
        for i in top_edge:
            n_ = [j for j in nb[i] if j in nb]
            if len(n_) == 2:
                new[i] = 0.5 * V[i] + 0.25 * (V[n_[0]] + V[n_[1]])
        V = new
    return V, Fc, set(top_edge), nb


def thicken(V, Fc, t, inward=True):
    ob = mesh_obj("thk", V, Fc)
    so = ob.modifiers.new("so", "SOLIDIFY")
    so.thickness = t
    so.offset = -1.0 if inward else 1.0
    so.use_rim = True
    # (no even offset: the cut edge's slivers would fling it metres)
    so.use_even_offset = False
    so.use_quality_normals = True
    V2, F2 = apply_mods(ob)
    bpy.data.objects.remove(ob)
    return V2, F2


def lining_near(V, Vt, Ft, top_edge):
    """(plan 162) a thickened upper's lining — the solidify's copies, after the surface's own points — only within
    LINING of the opening, where it can be seen; the rest of it is under the foot"""
    n = len(V)
    E = np.array([V[i] for i in top_edge]) if top_edge else np.zeros((0, 3))
    if not len(E):
        return Vt, Ft
    far = np.array([np.linalg.norm(E - V[i], axis=1).min() > LINING for i in range(n)])
    # (a face with any of the copies' points, all of its points far: the lining, or the rim along the bottom's edge)
    out = [f for f in Ft if not (any(i >= n for i in f) and all(far[i % n] for i in f))]
    used = sorted({i for f in out for i in f})
    re = {o: j for j, o in enumerate(used)}
    return np.asarray(Vt)[used], [tuple(re[i] for i in f) for f in out]


# ── the sole ────────────────────────────────────────────────────────────────────────────────────────────
SOLE_EXTRA = []


def sole(F, k, V_upper):
    """the sole: the upper's footprint grown by the welt, as thick as `sole` under the heel and the ball, wrapped up
    the sides; the toe sprung up; its bottom treaded; a heel block for a heeled shoe"""
    th_h, th_b, wrap, welt = k["sole"]
    Lu = local(F, V_upper)
    # (plan 162: the game's sole coarse at its source — decimated, its top edge tore and the foxing sank into it)
    ns, nu = (14, 5) if GAME else (80, 22)
    # (the outline: the upper's footprint's hull, round it as a radius from its middle, smoothed, out by the welt)
    low = Lu[Lu[:, 2] < 0.03 + spring_at(k, F, Lu[:, 0])][:, :2]
    c = (low.min(0) + low.max(0)) / 2
    na_ = 240
    r = polar(hull2(low), c, na_)
    for _ in range(4):
        r = (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4
    r = r + welt
    aa = 2 * math.pi * np.arange(na_) / na_
    O = np.stack([c[0] + r * np.cos(aa), c[1] + r * np.sin(aa)], 1)
    s0, s1 = O[:, 0].min(), O[:, 0].max()
    # (stations closer toward the ends, where the outline turns)
    ss = s0 + (s1 - s0) * (1 - np.cos(np.linspace(0, math.pi, ns))) / 2
    lo_, hi_ = [], []
    On = np.roll(O, -1, 0)
    for s in np.clip(ss, s0 + 1e-6, s1 - 1e-6):
        cr = (O[:, 0] - s) * (On[:, 0] - s) <= 0
        dx = On[cr, 0] - O[cr, 0]
        dx = np.where(np.abs(dx) < 1e-12, 1e-12, dx)
        y = O[cr, 1] + (s - O[cr, 0]) / dx * (On[cr, 1] - O[cr, 1])
        lo_.append(y.min())
        hi_.append(y.max())
    lo_, hi_ = np.array(lo_), np.array(hi_)
    t = (ss - s0) / (s1 - s0)
    mid = (lo_ + hi_) / 2
    half = (hi_ - lo_) / 2
    lo_, hi_ = mid - half, mid + half
    thick = th_h + (th_b - th_h) * smooth(0.15, 0.6, t)
    spring = spring_at(k, F, ss)
    heel = k.get("heel", 0.0) * (1 - smooth(0.22, 0.3, t))
    bottom = -thick + spring - heel
    # (`top` the sole's top at its edge: up the sides by `wrap`)
    us = np.linspace(-1, 1, nu)
    rings_bot, rings_top = [], []
    for i, s in enumerate(ss):
        x = mid[i] + us * half[i]
        rings_bot.append(np.stack([np.full(nu, s), x, np.full(nu, bottom[i])], 1))
    # (the tread: its bottom grooved — cups: shallow pockets; lugs: deep blocks; waffle: a grid; leather: smooth)
    tread = k.get("tread", "cups")
    bot = np.array(rings_bot)
    if tread != "leather" and not GAME:
        depth = {"cups": 0.0015, "lugs": 0.0045, "waffle": 0.0018}[tread]
        per = {"cups": 0.012, "lugs": 0.017, "waffle": 0.008}[tread]
        S_, U_ = np.meshgrid(ss, us, indexing="ij")
        if tread == "lugs":
            # (chevron lugs: blocks in rows bent to a V, out to the sole's edge — seen on its side as notches)
            ph = (S_ - s0 + 0.45 * np.abs(U_ * half[:, None])) / per
            g1 = (np.abs((ph % 1.0) - 0.5) < 0.3).astype(float)
            g2 = (np.abs(((U_ * half[:, None]) / 0.012 + 0.5 * np.floor(ph)) % 1.0 - 0.5) < 0.38).astype(float)
            groove = (1 - g1 * g2) * depth
            edge_in = smooth(0.0, 0.03, (S_ - s0) / (s1 - s0)) * smooth(1.0, 0.97, (S_ - s0) / (s1 - s0))
        else:
            g1 = 0.5 + 0.5 * np.cos(2 * math.pi * (S_ - s0) / per)
            g2 = 0.5 + 0.5 * np.cos(2 * math.pi * (U_ * half[:, None]) / per) if tread != "cups" else np.ones_like(g1)
            groove = (np.clip((g1 * g2 - 0.55) * 4, 0, 1)) * depth
            edge_in = smooth(0.95, 0.75, np.abs(U_)) * smooth(0.0, 0.06, (S_ - s0) / (s1 - s0)) * smooth(1.0, 0.92, (S_ - s0) / (s1 - s0))
        bot[:, :, 2] = bot[:, :, 2] + groove * edge_in
    # (the sole as a closed solid: its bottom grid, its side wall up to `wrap` (its top edge), its top grid inside)
    Vv, Ff = [], []

    def add_grid(G, flip=False):
        b = len(Vv)
        R, C = G.shape[:2]
        for r in G:
            Vv.extend(r)
        for i in range(R - 1):
            for j in range(C - 1):
                a = b + i * C + j
                f = (a, a + 1, a + C + 1, a + C)
                Ff.append(f[::-1] if flip else f)

    # (the side wall: the outline loop at heights from the bottom to the wrap's top)
    loop = [(i, 0) for i in range(ns)] + [(ns - 1, j) for j in range(1, nu)] + [(i, nu - 1) for i in range(ns - 2, -1, -1)] + [(0, j) for j in range(nu - 2, 0, -1)]
    nl = len(loop)
    # (each outline point's outward direction in plan, and its distance round the outline)
    LP = np.array([bot[i, j, :2] for i, j in loop])
    tg = np.roll(LP, -1, 0) - np.roll(LP, 1, 0)
    nrm = np.stack([tg[:, 1], -tg[:, 0]], 1)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    cen = LP.mean(0)
    nrm[np.einsum("ij,ij->i", nrm, LP - cen) < 0] *= -1
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(LP, axis=0), axis=1))])
    tt = np.array([t[i] for i, j in loop])
    up_edge = k.get("bumper", 0.0) * smooth(0.86, 0.985, tt)
    ztop = np.array([wrap + spring[i] + 0.002 for i, j in loop]) + up_edge
    zbot = np.array([bot[i, j, 2] for i, j in loop])
    leather = k["upper"] in ("leather", "nylon")
    cup = k.get("tread") in ("cups", "waffle") or k.get("upper") in ("canvas", "mesh")
    fox = k.get("foxing", k.get("upper") == "canvas")

    def wall_off(h):
        """how far out the wall is at height h (0 bottom … 1 top): the bevel, a cupsole's groove, a boot's ribs"""
        o = 0.0015 * np.sin(np.pi * min(h * 1.4, 1.0)) * np.ones(len(loop))
        if cup and 0.47 <= h <= 0.56 and not GAME:
            o = o - 0.0009
        if k.get("tread") == "lugs" and 0.25 <= h <= 0.85 and not GAME:
            o = o + 0.0005 * (np.sin(2 * np.pi * arc / 0.0036) > 0)
        return o

    hs = [0.0, 0.5, 1.0] if GAME else [0.0, 0.06, 0.18, 0.32, 0.46, 0.47, 0.56, 0.57, 0.7, 0.86, 1.0]

    def wall_at(h):
        """the wall as drawn at height h: between the game's few rings, straight"""
        if not GAME:
            return wall_off(h)
        j = min(int(np.searchsorted(hs, h, side="right")) - 1, len(hs) - 2)
        u = (h - hs[j]) / (hs[j + 1] - hs[j])
        return wall_off(hs[j]) * (1 - u) + wall_off(hs[j + 1]) * u

    rings = []
    for h in hs:
        z = zbot + (ztop - zbot) * h
        o = wall_off(h)
        xy = LP + nrm * o[:, None]
        rings.append(np.stack([xy[:, 0], xy[:, 1], z], 1))
    # (the welt's ledge: from the wall's top in to the upper, then down inside it)
    inn = LP - nrm * (welt + 0.0015)
    rings.append(np.stack([inn[:, 0], inn[:, 1], ztop], 1))
    if not GAME:
        rings.append(np.stack([inn[:, 0], inn[:, 1], np.array([wrap * 0.3 + spring[i] for i, j in loop])], 1))
    SOLE_EXTRA.clear()
    # (plan 162: the game's foxing and outsole one band each, on the coarse sole's own outline and wall)
    sel = np.arange(nl)
    nf = len(sel)
    if fox:
        # (the foxing stripe round a cupsole, a hair proud of it)
        fv, ff = [], []
        for h in ((0.64, 0.8) if GAME else (0.62, 0.66, 0.78, 0.82)):
            z = (zbot + (ztop - zbot) * h)[sel]
            xy = (LP + nrm * (wall_at(h) + 0.00035 * (0.66 <= h <= 0.78 or GAME))[:, None])[sel]
            fv += [tuple(map(float, (x_, y_, z_))) for (x_, y_), z_ in zip(xy, z, strict=True)]
        for a_ in range(len(fv) // nf - 1):
            for j in range(nf):
                j2 = (j + 1) % nf
                ff.append((a_ * nf + j, (a_ + 1) * nf + j, (a_ + 1) * nf + j2, a_ * nf + j2))
        SOLE_EXTRA.append(("foxing", fv, ff))
    if k.get("outsole"):
        # (a runner's outsole: a darker rubber skin over the bottom and up the wall's foot)
        ov_, of_ = [], []
        for h in ((0.0, 0.2) if GAME else (0.0, 0.06, 0.16, 0.2)):
            z = (zbot + (ztop - zbot) * h)[sel]
            xy = (LP + nrm * (wall_at(h) + 0.0003)[:, None])[sel]
            ov_ += [tuple(map(float, (x_, y_, z_ - 0.0002 * (h == 0)))) for (x_, y_), z_ in zip(xy, z, strict=True)]
        for a_ in range(len(ov_) // nf - 1):
            for j in range(nf):
                j2 = (j + 1) % nf
                of_.append((a_ * nf + j, (a_ + 1) * nf + j, (a_ + 1) * nf + j2, a_ * nf + j2))
        b_ = len(ov_)
        # (the game's: the wall's foot only — its bottom, seen only as a foot lifts, is the sole's)
        bot_ = bot[:0] if GAME else bot
        R_, C_ = bot_.shape[:2]
        for r in bot_:
            ov_ += [tuple(map(float, (p_[0], p_[1], p_[2] - 0.0003))) for p_ in r]
        for i in range(R_ - 1):
            for j in range(C_ - 1):
                a = b_ + i * C_ + j
                of_.append((a + C_, a + C_ + 1, a + 1, a))
        SOLE_EXTRA.append(("outsole", ov_, of_))
    if leather:
        # (the welt's stitching round the ledge)
        mid_ = (LP - nrm * (welt * 0.5 + 0.0007))
        P3 = np.stack([mid_[:, 0], mid_[:, 1], ztop + 0.0002], 1)
        sv, sf = [], []
        d_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P3, axis=0), axis=1))])
        if GAME:
            Pd = resample(P3, 0.001)
            sv, sf = strip_along(Pd + np.array([0, 0, 0.0006]), np.tile([0, 0, 1.0], (len(Pd), 1)), 0.0006, 0.0032)
        for u in (np.arange(0, d_[-1] - 0.003, 0.0032) if not GAME else []):
            a3 = np.array([np.interp(u, d_, P3[:, c]) for c in range(3)])
            b3 = np.array([np.interp(u + 0.0022, d_, P3[:, c]) for c in range(3)])
            tg3 = b3 - a3
            tg3 /= max(np.linalg.norm(tg3), 1e-9)
            sd = np.cross(np.array([0, 0, 1.0]), tg3)
            o = len(sv)
            for base in (a3, b3):
                for q in range(4):
                    ang = q * math.pi / 2
                    sv.append(tuple(map(float, base + np.array([0, 0, 1.0]) * 0.0004 * (1 + math.sin(ang)) + sd * 0.0006 * math.cos(ang))))
            for q in range(4):
                q2 = (q + 1) % 4
                sf.append((o + q, o + q2, o + 4 + q2, o + 4 + q))
        SOLE_EXTRA.append(("stitch", sv, sf))
    b0 = len(Vv)
    for r in rings:
        Vv.extend(r)
    for a in range(len(rings) - 1):
        for j in range(nl):
            j2 = (j + 1) % nl
            Ff.append((b0 + a * nl + j, b0 + (a + 1) * nl + j, b0 + (a + 1) * nl + j2, b0 + a * nl + j2))
    add_grid(bot, flip=True)
    if not GAME:
        # (the game's open on top: inside the upper, under the foot)
        topg = bot.copy()
        topg[:, :, 2] = np.array([wrap * 0.3 + spring[i] for i in range(ns)])[:, None]
        add_grid(topg)
    Vw = to_world(F, np.array([p[0] for p in Vv]), np.array([p[1] for p in Vv]), np.array([p[2] for p in Vv]))
    return Vw, Ff, {"heel": float(th_h + k.get("heel", 0.0)), "ball": float(th_b), "spring": float(k["spring"]),
                    "len": float(s1 - s0), "s0": float(s0), "s1": float(s1), "width": float((hi_ - lo_).max())}


# ── laces, tongue, eyelets ──────────────────────────────────────────────────────────────────────────────
def surface_tree(V, Fc):
    tris = []
    for f in Fc:
        for j in range(1, len(f) - 1):
            tris.append((f[0], f[j], f[j + 1]))
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in V], tris)


def on_top(tree, F, s, u, above=0.0):
    """the upper's surface at (along, outward) seen from above"""
    p = to_world(F, s, u, 0.4)
    hit = tree.ray_cast(Vector(tuple(map(float, p))), Vector((0, 0, -1.0)), 0.6)
    if hit[0] is None:
        return None
    n = np.array(hit[1])
    if n[2] < 0:
        n = -n
    return np.array(hit[0]) + n * above, n


def tubes_along(paths, r, nr=8, flat=1.0):
    """tubes along paths; `flat` < 1 squashes them across their up (a flat lace's ribbon)"""
    V, Fc = [], []
    if GAME:
        nr = max(4, round(nr * 0.34))
    for P in paths:
        P = np.array(P)
        if len(P) < 2:
            continue
        if GAME:
            closed = len(P) > 3 and np.linalg.norm(P[0] - P[-1]) < 1e-6
            # (a short loop — a bow's — thinned like a line: resampled it fell to two points on top of each other)
            closed = closed and np.linalg.norm(np.diff(P, axis=0), axis=1).sum() > 0.017 * 8
            # (a closed loop — a collar's roll, a binding — even every 1.7 cm (a thin binding's 1.1): on the voxels' edge thinning kept its jitter)
            P = resample(P, 0.017 if r >= 0.004 else 0.011) if closed else thin_path(P, 0.0008, 0.016)
            if closed and np.linalg.norm(P[0] - P[-1]) > 1e-6:
                P = np.vstack([P, P[:1]])
        rings = []
        for i in range(len(P)):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            d /= max(np.linalg.norm(d), 1e-9)
            a = np.cross(d, [0, 0, 1.0])
            if np.linalg.norm(a) < 1e-6:
                a = np.cross(d, [1.0, 0, 0])
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            rings.append([P[i] + (a * math.cos(q) + b * math.sin(q) * flat) * r for q in np.linspace(0, 2 * math.pi, nr, endpoint=False)])
        v, f = tube(rings)
        o = len(V)
        V += v
        Fc += [tuple(i + o for i in ff) for ff in f]
    return V, Fc


def ribbons_along(paths, r, nr=8, flat=1.0):
    """(plan 162: the game's laces) flat ribbons 2r wide along paths — one strip, drawn both sides"""
    V, Fc = [], []
    for P in paths:
        P = thin_path(np.array(P), 0.0008, 0.016)
        if len(P) < 2:
            continue
        o = len(V)
        for i in range(len(P)):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            d /= max(np.linalg.norm(d), 1e-9)
            a = np.cross(d, [0, 0, 1.0])
            if np.linalg.norm(a) < 1e-6:
                a = np.cross(d, [1.0, 0, 0])
            a /= np.linalg.norm(a)
            V += [tuple(map(float, P[i] - a * r)), tuple(map(float, P[i] + a * r))]
        for i in range(len(P) - 1):
            b = o + 2 * i
            Fc.append((b, b + 1, b + 3, b + 2))
    return V, Fc


LAST_ENDS = []
END_MESH = []


def laces(F, k, tree, whole=None):
    """eyelets each side of the slit, a tongue under it, the laces criss-crossed over it and tied in a bow"""
    le, n_ = k["lace"]
    if not n_:
        return [], [], [], [], [], []
    s0, s1 = F["heel"], F["tip"] + k["toe"]
    th = k["throat"]
    gap = k.get("gap", 0.016)
    # (the eyelets: candidates densely along the slit's edges — over the instep from the lace's end back to the throat,
    # seen from above; a boot's on up its shaft's front, seen from in front — then as many rows as the shoe has, evenly
    # spaced along that line)
    def front_hit(s_, u, z):
        p = to_world(F, s_ + 0.12, u, z)
        hit = tree.ray_cast(Vector(tuple(map(float, p))), Vector(tuple(map(float, -F["fw"]))), 0.3)
        if hit[0] is None:
            return None
        n = np.array(hit[1])
        n = n if n @ F["fw"] > 0 else -n
        return np.array(hit[0]) + n * 0.0012, n

    cand = []
    t_end = th + 0.03 if k.get("shaft") else th - 0.02
    for t_ in np.linspace(le - 0.02, t_end, 40):
        s_ = s0 + t_ * (s1 - s0)
        m_ = float(lat_mid(F, np.array([s_]))[0])
        row = [on_top(tree, F, s_, m_ + side * (float(slit_gap(k, t_, 0.05)) + 0.006), 0.0012) for side in (-1, 1)]
        if all(x is not None for x in row):
            cand.append(row)
    if k.get("shaft") and cand:
        s_ = s0 + (th - 0.06) * (s1 - s0)
        z0 = float((cand[-1][0][0] - F["o"]) @ F["up"])
        for z in np.linspace(z0 + 0.008, k["shaft"] - 0.014, 24):
            g = float(slit_gap(k, th - 0.1, z))
            row = [front_hit(s_, float(slit_mid(F, s_, z)) + side * (g + 0.005), z) for side in (-1, 1)]
            if all(x is not None for x in row):
                cand.append(row)
    n_rows = n_ + (k.get("hooks", 0) if k.get("shaft") else 0)
    mids_ = np.array([(r[0][0] + r[1][0]) / 2 for r in cand])
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mids_, axis=0), axis=1))])
    eyes = [cand[int(np.argmin(np.abs(arc - a_)))] for a_ in np.linspace(0, arc[-1], n_rows)]
    # (eyelets: low rings)
    EV, EF = [], []
    for row in eyes:
        for c, n in row:
            a = np.cross(n, [1.0, 0, 0])
            a /= max(np.linalg.norm(a), 1e-9)
            b = np.cross(n, a)
            ne_ = 5 if GAME else 10
            r0 = [c + (a * math.cos(q) + b * math.sin(q)) * 0.0028 for q in np.linspace(0, 2 * math.pi, ne_, endpoint=False)]
            r1 = [c + n * 0.0012 + (a * math.cos(q) + b * math.sin(q)) * 0.0028 for q in np.linspace(0, 2 * math.pi, ne_, endpoint=False)]
            r2 = [c + n * 0.0012 + (a * math.cos(q) + b * math.sin(q)) * 0.0016 for q in np.linspace(0, 2 * math.pi, ne_, endpoint=False)]
            v, f = tube([r0, r2] if GAME else [r0, r1, r2], cap=not GAME)
            o = len(EV)
            EV += v
            EF += [tuple(i + o for i in ff) for ff in f]
    # (the laces: across each row and crossing to the next, lying over the tongue a few millimetres up)
    paths = []
    for i in range(len(eyes) - 1):
        for a, b in ((0, 1), (1, 0)):
            p0, n0 = eyes[i][a]
            p1, n1 = eyes[i + 1][b]
            mid = (p0 + p1) / 2 + (n0 + n1) / 2 * 0.0035
            paths.append([p0 + n0 * 0.002, (p0 * 0.75 + p1 * 0.25) + (n0 + n1) / 2 * 0.003, mid, (p0 * 0.25 + p1 * 0.75) + (n0 + n1) / 2 * 0.003, p1 + n1 * 0.002])
    # (across the first row, low)
    p0, n0 = eyes[0][0]
    p1, n1 = eyes[0][1]
    paths.append([p0, (p0 + p1) / 2 + n0 * 0.003, p1])
    # (the bow at the top: two loops and two ends hanging)
    top = (eyes[-1][0][0] + eyes[-1][1][0]) / 2 + eyes[-1][0][1] * 0.005
    KNOT[F["S"]] = top.copy()
    ends = []
    # (the knot, then each side a loop lying out over the shoe and an end hanging down its side)
    knot = [top + F["lat"] * 0.003 * math.cos(q) + F["fw"] * 0.003 * math.sin(q) + F["up"] * 0.001 for q in np.linspace(0, 2 * math.pi, 9)]
    paths.append(knot)
    for side in (-1, 1):
        loop_ = [top + F["lat"] * side * (0.026 * math.sin(q) ** 0.8) + F["fw"] * (0.009 * math.sin(2 * q) - 0.004 * q) + F["up"] * (0.004 * math.sin(q))
                 for q in np.linspace(0, math.pi, 12)]
        paths.append(loop_)
        end = [top + F["lat"] * side * (0.006 + 0.018 * j) + F["fw"] * (0.01 * j) - F["up"] * (0.045 * j * j) for j in np.linspace(0, 1, 10)]
        ends.append(end)
    # (each lace's run laid on the upper — or the tongue — a little out: a chord across a boot's round front sank inside)
    sk = whole or tree
    laid = []
    for P in paths:
        P = [np.array(p) for p in P]
        for j in range(1, len(P) - 1):
            hit = sk.find_nearest(Vector(tuple(map(float, P[j]))))
            if hit[0] is None:
                continue
            n = np.array(hit[1])
            ref = P[j] - np.array(body_tree().find_nearest(Vector(tuple(map(float, P[j]))))[0])
            if n @ ref < 0:
                n = -n
            q = np.array(hit[0]) + n * 0.003
            if (q - P[j]) @ n > 0:
                P[j] = q
        laid.append(P)
    paths = laid
    # (the ends laid on the shoe's side as they hang, a little off it)
    hung = []
    for P in ends:
        P = [np.array(p) for p in P]
        for j in range(1, len(P)):
            hit = sk.find_nearest(Vector(tuple(map(float, P[j]))))
            if hit[0] is None:
                continue
            n = np.array(hit[1])
            if n @ (P[j] - np.array(body_tree().find_nearest(Vector(tuple(map(float, P[j]))))[0])) < 0:
                n = -n
            q = np.array(hit[0]) + n * 0.0035
            if (q - P[j]) @ n > 0:
                P[j] = q
        hung.append(P)
    ends = hung
    LAST_ENDS[:] = ends
    LV, LF = (ribbons_along if GAME else tubes_along)(paths, 0.0021, nr=8, flat=0.42)
    # (the loose ends a mesh of their own: on the knot's joint, they swing)
    END_MESH[:] = [(ribbons_along if GAME else tubes_along)(ends, 0.0021, nr=8, flat=0.42)]
    # (the tongue: a padded strip under the laces from the vamp up past the collar)
    TV, TF = [], []
    rows = []
    nc = 5 if GAME else 7  # (the tongue's points across, and its rows along)
    for t_ in np.linspace(le + 0.02, th + 0.01 if k.get("shaft") else max(th - 0.12, 0.05), 9 if GAME else 14):
        s_ = s0 + t_ * (s1 - s0)
        m_ = float(lat_mid(F, np.array([s_]))[0])
        r = []
        for u in np.linspace(-(gap + 0.01), gap + 0.01, nc):
            q = on_top(whole or tree, F, s_, m_ + u, -0.0015)
            if q is None:
                break
            r.append(q[0])
        if len(r) == nc:
            rows.append(r)
    if k.get("shaft") and len(rows) > 2:
        # (a boot's tongue on up its shaft's front, inside the slit, to past its top)
        s_ = s0 + (th - 0.06) * (s1 - s0)
        m_ = float(lat_mid(F, np.array([s_]))[0])
        z0 = float(rows[-1][3][2] - F["g"])
        for z in np.linspace(z0 + 0.012, k["shaft"] + 0.012, 4 if GAME else 9):
            r = []
            for u in np.linspace(-(gap + 0.01), gap + 0.01, nc):
                p = to_world(F, s_ + 0.12, float(slit_mid(F, s_, z)) + u * (1 + 0.2 * float(smooth(0.07, k["shaft"], z))), min(z, k["shaft"] - 0.002))
                hit = (whole or tree).ray_cast(Vector(tuple(map(float, p))), Vector(tuple(map(float, -F["fw"]))), 0.3)
                if hit[0] is None:
                    break
                n = np.array(hit[1])
                n = n if n @ F["fw"] > 0 else -n
                q = np.array(hit[0]) - n * 0.0015
                if z > k["shaft"] - 0.002:
                    q = q + F["up"] * (z - k["shaft"] + 0.002)
                r.append(q)
            if len(r) == nc:
                rows.append(r)
    if len(rows) > 2:
        rows = np.array(rows)
        n = len(rows)
        if not k.get("shaft"):
            # (rising past the collar behind the throat: the last rows lifted up and back)
            for i in range(n):
                lift = max(0.0, (i - (n - 5)) / 4) * 0.014
                rows[i] = rows[i] + F["up"] * lift
            # (its top rounded: the last rows drawn in to their middle, the corners most)
            h_ = nc // 2
            for i in range(n - 3, n):
                q = (i - (n - 4)) / 3
                c_ = rows[i][h_].copy()
                for j in range(nc):
                    u = abs(j - h_) / h_
                    w = 1 - 0.55 * q ** 1.5 * (0.4 + 0.6 * u)
                    rows[i][j] = c_ + (rows[i][j] - c_) * w - F["up"] * 0.006 * q ** 2 * u ** 2
        b = 0
        for r in rows:
            TV += [tuple(map(float, p)) for p in r]
        for i in range(n - 1):
            for j in range(nc - 1):
                a = i * nc + j
                TF.append((a, a + 1, a + nc + 1, a + nc))
        if not GAME:  # (the game's tongue one surface, drawn both sides, like its upper)
            TV, TF = thicken(np.array(TV), TF, 0.004, inward=True)
            TV = list(TV)
    return LV, LF, EV, EF, TV, TF


MOC_STITCH = []


def moc(F, k, tree):
    """a loafer's moc seam round its vamp — a raised cord — and its strap across"""
    s0, s1 = F["heel"], F["tip"] + k["toe"]
    paths = []
    ring = []
    ln = s1 - s0
    # (the apron's seam: a U from beside the throat round over the toes, a raised cord whip-stitched across)
    for q in np.linspace(-math.pi / 2, math.pi / 2, 50):
        s_ = s0 + (0.6 + 0.33 * math.cos(q) ** 0.8) * ln
        u = float(lat_mid(F, np.array([s_]))[0]) + 0.03 * math.sin(q)
        r = on_top(tree, F, s_, u, 0.0012)
        if r is not None:
            ring.append(r[0])
    MOC_STITCH.clear()
    if len(ring) > 10:
        P = smooth_line(resample(np.array(ring), 0.002), 3)
        paths.append(P)
        d_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        whips = []
        if GAME:
            Q, N = [], []
            for p_ in resample(P, 0.001):
                hit = tree.find_nearest(Vector(tuple(map(float, p_))))
                if hit[0] is None:
                    continue
                n = np.array(hit[1])
                if n @ F["up"] < 0:
                    n = -n
                Q.append(np.array(hit[0]) + n * 0.0024)
                N.append(n)
            sv_, sf_ = strip_along(Q, N, 0.0032, 0.004)
            MOC_STITCH.append((sv_, sf_))
        for u_ in (np.arange(0.003, d_[-1] - 0.003, 0.004) if not GAME else []):
            c = np.array([np.interp(u_, d_, P[:, j]) for j in range(3)])
            c2 = np.array([np.interp(u_ + 0.001, d_, P[:, j]) for j in range(3)])
            tg = c2 - c
            tg /= max(np.linalg.norm(tg), 1e-9)
            side = np.cross(tg, F["up"])
            side /= max(np.linalg.norm(side), 1e-9)
            ends_ = on_surface(tree, np.array([c - side * 0.0032 + tg * 0.0008, c + side * 0.0032 - tg * 0.0008]), 0.0005)
            whips.append([ends_[0], c + (c - tree.find_nearest(Vector(tuple(map(float, c))))[0]) * 0.6, ends_[1]])
        if not GAME:
            sv_, sf_ = tubes_along(whips, 0.00065, nr=6)
            MOC_STITCH.append((sv_, sf_))
    MV, MF = tubes_along(paths, 0.0016)
    SV, SF = [], []
    if k.get("strap"):
        s_ = s0 + 0.62 * (s1 - s0)
        rows = []
        for ds in (-0.009, 0.009):
            r = []
            for u in np.linspace(-0.045, 0.045, 15):
                q = on_top(tree, F, s_ + ds, float(lat_mid(F, np.array([s_]))[0]) + u, 0.0016)
                if q is None:
                    break
                r.append(q[0])
            rows.append(r)
        if all(len(r) == 15 for r in rows):
            for r in rows:
                SV += [tuple(map(float, p)) for p in r]
            for j in range(14):
                SF.append((j, j + 1, 16 + j, 15 + j))
            SV, SF = thicken(np.array(SV), SF, 0.0025, inward=False)
            SV = list(SV)
    return MV, MF, SV, SF


SANDAL_EXTRA = []


def sandal(F, k):
    """a sandal's straps over the foot: across the toes, across the instep, round the back of the ankle"""
    L = local(F, P0[F["side"]])
    s0, s1 = F["heel"], F["tip"]
    tree_b = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI])
    straps = []
    for t_, w in ((0.82, 0.014), (0.55, 0.02)):
        s_ = s0 + t_ * (s1 - s0)
        m = (np.abs(L[:, 0] - s_) < 0.006) & (L[:, 2] < 0.1)
        sec = L[m]
        if len(sec) < 4:
            continue
        lo, hi = sec[:, 1].min(), sec[:, 1].max()
        rows = []
        for ds in (-w / 2, w / 2):
            r = []
            for u in np.linspace(lo - 0.004, hi + 0.004, 17):
                p = to_world(F, s_ + ds, u, 0.3)
                hit = tree_b.ray_cast(Vector(tuple(map(float, p))), Vector((0, 0, -1.0)), 0.5)
                if hit[0] is None:
                    q = to_world(F, s_ + ds, u, 0.004)
                else:
                    q = np.array(hit[0]) + np.array(hit[1]) * 0.0025
                    q[2] = max(q[2], F["g"] + 0.002)
                r.append(q)
            rows.append(r)
        straps.append(rows)
    # (the heel strap: round the back of the heel above the bone, its ends down to the sole each side)
    ring = L[(np.abs(L[:, 2] - 0.042) < 0.005) & (L[:, 0] < s0 + 0.09)]
    if len(ring) > 8:
        h = hull2(ring[:, :2])
        cs, cyy = s0 + 0.06, float(np.median(ring[:, 1]))
        rr = polar(h, np.array([cs, cyy]), 72) + 0.003
        rows = []
        for zz in (0.034, 0.05):
            r = []
            for i in range(72):
                a = 2 * math.pi * i / 72
                if math.cos(a) > -0.05:
                    continue
                r.append((cs + rr[i] * math.cos(a), cyy + rr[i] * math.sin(a), zz))
            r = sorted(r, key=lambda p: math.atan2(p[1] - cyy, -(p[0] - cs)))
            rows.append(np.array(r))
        n = min(len(rows[0]), len(rows[1]))
        if n > 6:
            hs = []
            for e_ in (0, n - 1):
                # (each end: a quarter strap down to the sole)
                top_ = [rows[0][e_], rows[1][e_]]
                col = []
                for zz in np.linspace(0.05, 0.0, 6):
                    col.append([np.array([p[0] + 0.006 * (1 - zz / 0.05), p[1], zz]) for p in top_])
                hs.append(col)
            straps.append([to_world(F, rows[0][:n, 0], rows[0][:n, 1], rows[0][:n, 2]), to_world(F, rows[1][:n, 0], rows[1][:n, 1], rows[1][:n, 2])])
            for col in hs:
                a_ = np.array([c[0] for c in col])
                b_ = np.array([c[1] for c in col])
                straps.append([to_world(F, a_[:, 0], a_[:, 1], a_[:, 2]), to_world(F, b_[:, 0], b_[:, 1], b_[:, 2])])
    V, Fc = [], []
    for rows in straps:
        b = len(V)
        m = len(rows[0])
        for r in rows:
            V += [tuple(map(float, p)) for p in r]
        for j in range(m - 1):
            Fc.append((b + j, b + j + 1, b + m + j + 1, b + m + j))
    if not V:
        return [], []
    # (the straps' stitching: a row in from each edge)
    SANDAL_EXTRA.clear()
    stv, stf = [], []
    st_tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in V], [tuple(f) for f in Fc])
    for rows in straps:
        A, B = np.array(rows[0]), np.array(rows[1])
        w_ = np.linalg.norm(B - A, axis=1, keepdims=True)
        for P, Q in ((A, B), (B, A)):
            line = P + (Q - P) / np.maximum(w_, 1e-6) * np.minimum(0.0018, w_ * 0.3)
            sv_, sf_ = stitch_row(st_tree, line, 0.0032)
            o_ = len(stv)
            stv += sv_
            stf += [tuple(i + o_ for i in f) for f in sf_]
    SANDAL_EXTRA.append(("stitch", stv, stf))
    # (a buckle on the heel strap's outer end)
    if len(straps) >= 3:
        A, B = np.array(straps[2][0]), np.array(straps[2][1])
        e_ = int(np.argmax([local(F, A[[0]])[0, 1] * F["sx"] * 0 + local(F, A[[0]])[0, 1], local(F, A[[-1]])[0, 1]]))
        c = (A[0 if e_ == 0 else -1] + B[0 if e_ == 0 else -1]) / 2
        out_ = F["lat"] * (1 if local(F, c[None])[0, 1] > 0 else -1)
        fr = [c + out_ * 0.004 + F["up"] * 0.011 * math.cos(q) * 0.8 + F["fw"] * 0.009 * math.sin(q) for q in np.linspace(0, 2 * math.pi, 17)]
        bv, bf = tubes_along([fr], 0.0012, nr=6)
        pin = tubes_along([[c + out_ * 0.004 + F["fw"] * -0.008, c + out_ * 0.005 + F["fw"] * 0.009]], 0.0008, nr=6)
        SANDAL_EXTRA.append(("metal", bv + pin[0], bf + [tuple(i + len(bv) for i in f) for f in pin[1]]))
    V2, F2 = thicken(np.array(V), Fc, 0.003, inward=False)
    return list(V2), F2


# ── weights, writing ────────────────────────────────────────────────────────────────────────────────────
def weights(F, V, k):
    """rigid to the foot: ahead of the ball's crease the toe's, behind it the ankle's; a shaft's top the shin's"""
    Lp = local(F, V)
    s0, s1 = F["heel"], F["tip"]
    t = (Lp[:, 0] - s0) / (s1 - s0)
    toe = smooth(0.66, 0.76, t)
    shin = smooth(0.09, 0.16, Lp[:, 2]) * (1 - smooth(0.4, 0.55, t)) if k.get("shaft") else np.zeros(len(V))
    W = np.zeros((len(V), len(JN)))
    S = F["S"]
    W[:, JN.index(f"toe{S}")] = toe * (1 - shin)
    W[:, JN.index(f"ankle{S}")] = (1 - toe) * (1 - shin)
    W[:, JN.index(f"knee{S}")] = shin
    return W


# ── detail: panels, stitching, tabs ─────────────────────────────────────────────────────────────────────
def tris_of(Fc):
    T = []
    for f in Fc:
        for j in range(1, len(f) - 1):
            T.append((f[0], f[j], f[j + 1]))
    return np.array(T)


def vnormals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for c in range(3):
        np.add.at(N, T[:, c], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def outward(F, V, N):
    """normals turned away from the body inside"""
    c = np.array([np.array(body_tree().find_nearest(Vector(tuple(map(float, p))))[0]) for p in V])
    flip = np.einsum("ij,ij->i", N, V - c) < 0
    N = N.copy()
    N[flip] *= -1
    return N


def iso_lines(V, T, f, level):
    """the polylines where the field f crosses level over the triangles"""
    g = f - level
    seg = {}
    pts = {}

    def cross(a, b):
        key = (min(a, b), max(a, b))
        if key not in pts:
            w = g[a] / (g[a] - g[b])
            pts[key] = V[a] + (V[b] - V[a]) * w
        return key

    links = {}
    for tri in T:
        sg = g[tri] > 0
        if sg.all() or (~sg).all():
            continue
        ks = []
        for j in range(3):
            a, b = tri[j], tri[(j + 1) % 3]
            if (g[a] > 0) != (g[b] > 0):
                ks.append(cross(a, b))
        if len(ks) == 2:
            links.setdefault(ks[0], []).append(ks[1])
            links.setdefault(ks[1], []).append(ks[0])
    seen = set()
    lines = []
    for k0 in links:
        if k0 in seen:
            continue
        # (walk to one end, then along)
        start, prev = k0, None
        while True:
            nx = [x for x in links[start] if x != prev]
            if len(links[start]) < 2 or not nx or nx[0] == k0:
                break
            prev, start = start, nx[0]
            if start == k0:
                break
        line = [start]
        seen.add(start)
        prev, cur = None, start
        while True:
            nx = [x for x in links[cur] if x != prev and x not in seen]
            if not nx:
                closed = len(links[cur]) == 2 and start in links[cur] and len(line) > 2
                break
            prev, cur = cur, nx[0]
            line.append(cur)
            seen.add(cur)
        P = np.array([pts[x] for x in line])
        if len(P) >= 4:
            if closed:
                P = np.vstack([P, P[:1]])
            lines.append(P)
    return lines


def resample(P, step):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    if d[-1] < step:
        return P
    u = np.arange(0, d[-1], step)
    return np.stack([np.interp(u, d, P[:, c]) for c in range(3)], 1)


def smooth_line(P, n=4):
    closed = np.linalg.norm(P[0] - P[-1]) < 1e-6
    for _ in range(n):
        Q = P.copy()
        Q[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
        if closed:
            Q[0] = Q[-1] = 0.5 * P[0] + 0.25 * (P[1] + P[-2])
        P = Q
    return P


def on_surface(tree, P, lift):
    """points onto the surface, `lift` out along its normal (turned out of the body)"""
    out = []
    for p in P:
        hit = tree.find_nearest(Vector(tuple(map(float, p))))
        if hit[0] is None:
            out.append(p)
            continue
        q, n = np.array(hit[0]), np.array(hit[1])
        c = np.array(body_tree().find_nearest(Vector(tuple(map(float, q))))[0])
        if n @ (q - c) < 0:
            n = -n
        out.append(q + n * lift)
    return np.array(out)


# (plan 162 phase 1: in the game's file a row of stitches is one strip along its line — a vertex where the line bends
# past a quarter millimetre off its chord, at most 12 mm apart — each point carrying how many stitches along it it is
# (`_rms`'s third, the dash drawn by the people's shader: life-people.ts plainPiece). A quad a stitch was 2–8k
# triangles a pair; a strip is a few hundred.)
STITCH_U = []  # (x, y, z, stitches along) for the plain merge to read back by place
STITCH_STEP = 0.0034


def strip_along(P, N, w, step=STITCH_STEP, sag=0.001, most=0.03):
    """a strip `w` either side of the line P (dense, its points already where the strip lies), N its normals — its
    points only where the line bends past `sag` (the stitches are dashes drawn on it, by how far along each point is)"""
    P = np.asarray(P, float)
    N = np.asarray(N, float)
    if len(P) < 2:
        return [], []
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    keep = [0]
    i = 0
    while i < len(P) - 1:
        j = i + 1
        while j + 1 < len(P) and d[j + 1] - d[i] <= most:
            a, b = P[i], P[j + 1]
            ab = b - a
            L = np.linalg.norm(ab)
            mid = P[i + 1 : j + 1]
            if L > 1e-9 and len(mid):
                off = np.linalg.norm(np.cross(mid - a, ab / L), axis=1).max()
                if off > sag:
                    break
            j += 1
        keep.append(j)
        i = j
    V, Fc = [], []
    for n_, k_ in enumerate(keep):
        t = P[min(k_ + 1, len(P) - 1)] - P[max(k_ - 1, 0)]
        t /= max(np.linalg.norm(t), 1e-9)
        sd = np.cross(N[k_], t)
        sd /= max(np.linalg.norm(sd), 1e-9)
        for q in (-1, 1):
            x = P[k_] + sd * w * q
            V.append(tuple(map(float, x)))
            STITCH_U.append((*map(float, x), float(d[k_] / step)))
        if n_:
            o = len(V) - 4
            Fc.append((o, o + 1, o + 3, o + 2))
    return V, Fc


def stitch_row(tree, P, lift, step=0.0034, dash=0.0022, w=0.00055):
    """a row of stitches along a line on the surface: short raised dashes"""
    P = smooth_line(resample(P, 0.001), 3)
    if GAME:
        Q, N = [], []
        for p_ in P:
            hit = tree.find_nearest(Vector(tuple(map(float, p_))))
            if hit[0] is None:
                continue
            n = np.array(hit[1])
            c = np.array(body_tree().find_nearest(hit[0])[0])
            if n @ (np.array(hit[0]) - c) < 0:
                n = -n
            Q.append(np.array(hit[0]) + n * (lift + w * 0.8 + 0.0002))
            N.append(n)
        return strip_along(Q, N, w * 1.1, step)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    V, Fc = [], []
    for u in np.arange(step / 2, d[-1] - dash, step):
        a = np.array([np.interp(u, d, P[:, c]) for c in range(3)])
        b = np.array([np.interp(u + dash, d, P[:, c]) for c in range(3)])
        ab = on_surface(tree, np.array([a, b]), 0.0)
        hit = tree.find_nearest(Vector(tuple(map(float, (ab[0] + ab[1]) / 2))))
        n = np.array(hit[1])
        c = np.array(body_tree().find_nearest(hit[0])[0])
        if n @ (np.array(hit[0]) - c) < 0:
            n = -n
        t = ab[1] - ab[0]
        if np.linalg.norm(t) > dash * 1.8:
            continue
        t /= max(np.linalg.norm(t), 1e-9)
        sd = np.cross(n, t)
        o = len(V)
        if GAME:
            # (one quad a stitch, a hair off the surface)
            for base in (ab[0], ab[1]):
                for q in (-1, 1):
                    V.append(tuple(map(float, base + n * (lift + w * 0.8) + sd * w * q)))
            Fc.append((o, o + 1, o + 3, o + 2))
            continue
        for e_, base in ((0, ab[0]), (1, ab[1])):
            for q in (0, 1, 2, 3):
                ang = q * math.pi / 2
                V.append(tuple(map(float, base + n * (lift + w * 0.6 * (1 + math.sin(ang))) + sd * w * math.cos(ang))))
        for q in range(4):
            q2 = (q + 1) % 4
            Fc.append((o + q, o + q2, o + 4 + q2, o + 4 + q))
        Fc.append((o + 3, o + 2, o + 1, o))
        Fc.append((o + 4, o + 5, o + 6, o + 7))
    return V, Fc


def refine_panel(V, T, N, fn, f, levels=(0.0, 0.0024), split=None):
    """(plan 162: the game's panels) the coarse upper's triangles a panel's line crosses — the field `fn` sampled on a
    grid over each, finer than its corners: a strip narrower than a triangle was lost where none of its corners lay
    in it — split PANEL_SPLIT times, the field there `fn`'s own; the rest as they are. Points welded by place (the
    lines are walked by their points). The split triangles lie in their coarse ones' planes: what's lifted off them
    is lifted off the upper as drawn."""
    n = 2 ** (split or PANEL_SPLIT)
    G = [(i, j) for i in range(n + 1) for j in range(n + 1 - i)]
    at = {g: q for q, g in enumerate(G)}
    B = np.array([(1 - (i + j) / n, i / n, j / n) for i, j in G])
    T = np.asarray(T)
    P = np.einsum("gk,tkd->tgd", B, V[T])
    fv = np.asarray(fn(P.reshape(-1, 3))).reshape(len(T), len(G))
    # (split only where the corners' straight field gets a side wrong: a wide panel's line, near straight across a
    # triangle, is cut well enough from its corners)
    lin = np.einsum("gk,tk->tg", B, np.asarray(f)[T])
    mixed = np.zeros(len(T), bool)
    for lv in levels:
        mixed |= (((fv > lv) != (lin > lv)) & (np.abs(fv - lin) > PANEL_ERR)).any(1)
    Vr, Nr, fr = list(V), list(N), list(f)
    key = {tuple(np.round(p, 7)): q for q, p in enumerate(V)}

    def put(p, nrm, fval):
        kk = tuple(np.round(p, 7))
        if kk not in key:
            key[kk] = len(Vr)
            Vr.append(p)
            Nr.append(nrm)
            fr.append(fval)
        return key[kk]

    Tr = [tuple(t) for t in T[~mixed]]
    for t in np.where(mixed)[0]:
        Nt = B @ N[T[t]]
        Nt /= np.maximum(np.linalg.norm(Nt, axis=1, keepdims=True), 1e-9)
        ix = [put(P[t][q], Nt[q], fv[t][q]) for q in range(len(G))]
        for i in range(n):
            for j in range(n - i):
                a, b, c = ix[at[(i, j)]], ix[at[(i + 1, j)]], ix[at[(i, j + 1)]]
                Tr.append((a, b, c))
                if i + j < n - 1:
                    Tr.append((b, ix[at[(i + 1, j + 1)]], c))
    return np.array(Vr), np.array(Tr), np.array(Nr), np.array(fr)


def overlay_cut(V, T, N, f, lift):
    """(plan 162: the game's panel) the upper's triangles clipped exactly on the line f = 0 — on a coarse upper, keeping
    only the triangles wholly inside left its edge's band in holes — lifted out by `lift`"""
    Vo, Fp, at = [], [], {}

    def pt(i):
        if i not in at:
            at[i] = len(Vo)
            Vo.append(tuple(map(float, V[i] + N[i] * lift)))
        return at[i]

    def cut(a, b):
        key = (min(a, b), max(a, b), "e")
        if key not in at:
            w = f[a] / (f[a] - f[b])
            n_ = N[a] * (1 - w) + N[b] * w
            n_ = n_ / max(np.linalg.norm(n_), 1e-9)
            at[key] = len(Vo)
            Vo.append(tuple(map(float, V[a] + (V[b] - V[a]) * w + n_ * lift)))
        return at[key]

    for tri in T:
        inside = f[tri] > 0
        if not inside.any():
            continue
        if inside.all():
            Fp.append(tuple(pt(i) for i in tri))
            continue
        poly = []
        for j in range(3):
            a, b = tri[j], tri[(j + 1) % 3]
            if f[a] > 0:
                poly.append(pt(a))
            if (f[a] > 0) != (f[b] > 0):
                poly.append(cut(a, b))
        for j in range(1, len(poly) - 1):
            Fp.append((poly[0], poly[j], poly[j + 1]))
    if len(Fp) < 6:
        return [], []
    return Vo, Fp


def overlay(V, Fc, T, N, f, lift, edge=0.0009):
    """a panel sewn over the upper where f > 0: the upper's own surface there, cut on the line f = 0, lifted out by
    `lift`, its cut edge turned down to the upper (the leather's thickness showing)"""
    if GAME:
        return overlay_cut(V, T, N, f, lift)
    keep = [tri for tri in T if (f[tri] > 0).all()]
    if len(keep) < 10:
        return [], []
    keep = np.array(keep)
    used = np.unique(keep)
    # (points next to the line moved onto it along their edges, so the panel's edge is clean)
    W = V.copy()
    acc = np.zeros_like(V)
    cnt = np.zeros(len(V))
    for tri in T:
        for j in range(3):
            a, b = tri[j], tri[(j + 1) % 3]
            for i0, i1 in ((a, b), (b, a)):
                if f[i0] > 0 and f[i1] <= 0:
                    w = f[i0] / (f[i0] - f[i1])
                    acc[i0] += V[i0] + (V[i1] - V[i0]) * w
                    cnt[i0] += 1
    m = cnt > 0
    W[m] = acc[m] / cnt[m][:, None]
    remap = -np.ones(len(V), int)
    remap[used] = np.arange(len(used))
    top = W[used] + N[used] * lift
    Fp = [tuple(int(remap[i]) for i in tri) for tri in keep]
    # (the boundary: edges used once; a skirt from the panel's edge down to the upper)
    from collections import Counter

    ec = Counter()
    for a, b, c in Fp:
        for e in ((a, b), (b, c), (c, a)):
            ec[(min(e), max(e))] += 1
    bd = {}
    for a, b, c in Fp:
        for e in ((a, b), (b, c), (c, a)):
            if ec[(min(e), max(e))] == 1:
                bd[e[0]] = e[1]
    Vo = list(map(tuple, top))
    if GAME:
        # (the game's: no edge turned down — it's under a millimetre, never seen at a game's distance)
        return Vo, Fp
    base = {}
    for i in bd:
        base[i] = len(Vo)
        Vo.append(tuple(top[i] - N[used[i]] * (lift + edge)))
    for i, j in bd.items():
        if j in base:
            Fp.append((j, i, base[i], base[j]))
    return Vo, Fp


def panel_fields(F, k, V, kind):
    """each panel of this kind as a field over the upper's points (metres: positive inside the panel)"""
    L = local(F, V)
    s0, s1 = F["heel"], F["tip"] + k["toe"]
    ln = s1 - s0
    s, y, z = L[:, 0], L[:, 1], L[:, 2]
    pr = profile(F)
    hw = np.interp(np.clip(s, pr["s"][0], pr["s"][-1]), pr["s"], (pr["hi"] - pr["lo"]) / 2) + k["ease"]
    dy = y - slit_mid(F, s, z)
    th, (le, n_) = k["throat"], k["lace"]
    gap = k.get("gap", 0.016)
    yc = np.interp(np.clip(s, pr["s"][0], pr["s"][-1]), pr["s"], (pr["hi"] + pr["lo"]) / 2)
    side = np.abs(y - yc)
    out = {}

    def eyestay(w=0.012, lift=0.0008, role="upper", n=2):
        band = np.minimum(gap + w - np.abs(dy), (s0 + (le + 0.03) * ln) - s)
        if not k.get("shaft"):
            band = np.minimum(band, s - (s0 + (th - 0.05) * ln))
        out["eye"] = (role, band, lift, n)

    def gores(sg, top, w_top=0.016, w_bot=0.004, z0=0.035, side_min=0.02):
        """an elastic gore each side: a V of stretch cloth from the collar down, centred at `sg` along the foot"""
        w = w_bot + (w_top - w_bot) * np.clip((z - z0) / max(top - z0, 1e-3), 0, 1)
        out["gore"] = ("elastic", np.minimum(np.minimum(w - np.abs(s - sg), z - z0), side - side_min), 0.0006, 1)

    if kind in ("sneakers", "hightops"):
        # (a rubber toe cap over the toes, the canvas's eyestay band, a heel strip up the back)
        out["toe"] = ("rubber", (s - (s0 + 0.86 * ln)) + 0.45 * dy ** 2 / hw - 0.012 * np.clip(z / 0.04, 0, 1), 0.0012, 0)
        if n_:
            eyestay()
        out["heel"] = ("trim", np.minimum(0.0075 - side, (s0 + 0.03) - s), 0.0008, 1)
    elif kind == "runners":
        # (a runner: a mudguard round its foot, a plastic heel counter, a toe bumper, a stripe on its side, all sewn
        # over the mesh)
        out["mud"] = ("trim", np.minimum(0.024 + 0.008 * smooth(0.6, 0.9, (s - s0) / ln) - z, (s0 + 0.95 * ln) - s), 0.0009, 1)
        out["toe"] = ("trim", (s - (s0 + 0.9 * ln)) + 0.5 * dy ** 2 / hw, 0.0012, 1)
        out["heel"] = ("rubber", (s0 + ln * (0.22 - 0.08 * np.clip(z / 0.06, 0, 1))) - s, 0.0015, 0)
        q = (s - s0) / ln
        band_ = np.maximum(0.0045 - np.abs((q - 0.4) * ln - 0.7 * (z - 0.03)), 0.0045 - np.abs((q - 0.47) * ln - 0.7 * (z - 0.03)))
        out["stripe"] = ("trim", np.minimum(band_, np.minimum(z - 0.02, np.minimum(0.062 - z, side - 0.7 * hw))), 0.0008, 1)
        if n_:
            eyestay(0.011, 0.0009, "trim", 1)
    elif kind == "slipons":
        out["toe"] = ("upper", (s - (s0 + 0.84 * ln)) + 0.45 * dy ** 2 / hw, 0.0008, 2)
        gores(s0 + (k["throat"] + 0.02) * ln, k["collar"][1] + 0.01, 0.011, 0.003, 0.03, 0.03)
        out["heel"] = ("trim", np.minimum(0.0075 - side, (s0 + 0.03) - s), 0.0008, 1)
    elif kind == "flats":
        out["heel"] = ("upper", (s0 + ln * (0.2 - 0.06 * np.clip(z / 0.04, 0, 1))) - s, 0.0008, 1)
    elif kind in ("laceboots", "boots", "chelsea", "snowboots"):
        if kind == "snowboots":
            # (a rubber shell round the foot, the nylon shaft above it)
            out["shell"] = ("rubber", 0.055 + 0.02 * smooth(0.55, 0.95, (s - s0) / ln) - z, 0.0016, 1)
        else:
            out["toe"] = ("upper", (s - (s0 + 0.8 * ln)) + 0.5 * dy ** 2 / hw, 0.0011, 2)
            out["heel"] = ("upper", (s0 + ln * (0.3 - 0.16 * np.clip(z / 0.07, 0, 1.2))) - s - 0.6 * np.maximum(z - 0.075, 0), 0.0011, 1)
        if n_:
            band = np.minimum(gap + 0.013 - np.abs(dy), (s0 + (le + 0.025) * ln) - s)
            out["eye"] = ("upper" if kind != "snowboots" else "trim", band, 0.0009, 2)
        if kind == "laceboots":
            out["collar"] = ("trim", z - (k["shaft"] - 0.026), 0.0026, 1)
        if kind == "chelsea":
            gores(0.004, k["shaft"], 0.019, 0.003, 0.06, 0.018)
        if kind == "boots":
            # (a back stay up the heel's seam)
            out["stay"] = ("upper", np.minimum(0.009 - side, (s0 + 0.06) - s), 0.001, 2)
    elif kind == "loafers":
        out["heel"] = ("upper", (s0 + ln * (0.26 - 0.1 * np.clip(z / 0.05, 0, 1))) - s, 0.001, 1)
    return out


def heel_tab(F, k, tree, top_edge_pts):
    """a pull tab at the back of the collar: a short loop of webbing"""
    if not len(top_edge_pts):
        return [], []
    L = local(F, top_edge_pts)
    i = int(np.argmin(L[:, 0]))
    p = top_edge_pts[i]
    back = -F["fw"]
    path = [p - F["up"] * 0.012 + back * 0.001, p - F["up"] * 0.002 + back * 0.003, p + F["up"] * 0.008 + back * 0.005,
            p + F["up"] * 0.014 + back * 0.002, p + F["up"] * 0.012 - back * 0.004]
    P = smooth_line(resample(np.array(path), 0.002), 2)
    return tubes_along([P], 0.006, nr=10, flat=0.18)


MATS = {}


def mat(name, rgb, rough, look="plain"):
    """a material with its surface: leather's grain, suede's nap, canvas's weave, rubber's fine speckle"""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs[0].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if look == "metal":
        b.inputs["Metallic"].default_value = 1.0
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if look in ("leather", "suede", "canvas", "rubber", "thread", "mesh", "elastic", "fur", "nylon"):
        bump = nt.nodes.new("ShaderNodeBump")
        if look == "mesh":
            vo = nt.nodes.new("ShaderNodeTexVoronoi")
            vo.inputs["Scale"].default_value = 700
            vo.feature = "DISTANCE_TO_EDGE"
            nt.links.new(tc.outputs["Object"], vo.inputs["Vector"])
            src = vo.outputs["Distance"]
            bump.inputs["Strength"].default_value = 0.6
        elif look in ("elastic", "nylon"):
            w1 = nt.nodes.new("ShaderNodeTexWave")
            w1.inputs["Scale"].default_value = 350 if look == "elastic" else 1500
            w1.bands_direction = "Z" if look == "elastic" else "X"
            nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])
            src = w1.outputs["Fac"]
            bump.inputs["Strength"].default_value = 0.5 if look == "elastic" else 0.15
        elif look == "canvas":
            w1 = nt.nodes.new("ShaderNodeTexWave")
            w1.inputs["Scale"].default_value = 900
            w1.bands_direction = "X"
            w2 = nt.nodes.new("ShaderNodeTexWave")
            w2.inputs["Scale"].default_value = 900
            w2.bands_direction = "Y"
            mx = nt.nodes.new("ShaderNodeMath")
            mx.operation = "MULTIPLY"
            nt.links.new(tc.outputs["Object"], w1.inputs["Vector"])
            nt.links.new(tc.outputs["Object"], w2.inputs["Vector"])
            nt.links.new(w1.outputs["Fac"], mx.inputs[0])
            nt.links.new(w2.outputs["Fac"], mx.inputs[1])
            src = mx.outputs[0]
            bump.inputs["Strength"].default_value = 0.35
        else:
            nz = nt.nodes.new("ShaderNodeTexNoise")
            nz.inputs["Scale"].default_value = {"leather": 700, "suede": 2600, "rubber": 1500, "thread": 3000, "fur": 900}[look]
            nz.inputs["Detail"].default_value = 6
            nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
            src = nz.outputs["Fac"]
            bump.inputs["Strength"].default_value = {"leather": 0.22, "suede": 0.5, "rubber": 0.08, "thread": 0.3, "fur": 1.0}[look]
            if look in ("suede", "leather", "fur"):
                # (the colour moving a little with the nap or the grain)
                big = nt.nodes.new("ShaderNodeTexNoise")
                big.inputs["Scale"].default_value = 60
                nt.links.new(tc.outputs["Object"], big.inputs["Vector"])
                ramp = nt.nodes.new("ShaderNodeMixRGB")
                ramp.blend_type = "MULTIPLY"
                ramp.inputs["Fac"].default_value = 0.35
                ramp.inputs["Color1"].default_value = (*rgb, 1)
                nt.links.new(big.outputs["Fac"], ramp.inputs["Color2"])
                nt.links.new(ramp.outputs["Color"], b.inputs[0])
        bump.inputs["Distance"].default_value = 0.0004
        nt.links.new(src, bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    MATS[name] = m
    return m


# (each kind's parts: colour, roughness, surface — the mocks' looks; the game tints the upper)
LOOKS = {
    "_": {"upper": ((0.1, 0.14, 0.28), 0.8, "canvas"), "trim": ((0.06, 0.05, 0.05), 0.6, "leather"), "rubber": ((0.9, 0.89, 0.85), 0.55, "rubber"),
          "sole": ((0.9, 0.89, 0.85), 0.55, "rubber"), "foxing": ((0.1, 0.14, 0.28), 0.5, "rubber"), "stitch": ((0.85, 0.82, 0.74), 0.8, "thread"),
          "laces": ((0.93, 0.92, 0.9), 0.85, "thread"), "metal": ((0.62, 0.6, 0.58), 0.35, "metal"), "aglet": ((0.08, 0.08, 0.08), 0.3, "plain"),
          "elastic": ((0.04, 0.04, 0.04), 0.8, "elastic"), "fur": ((0.85, 0.8, 0.7), 1.0, "fur"), "outsole": ((0.15, 0.15, 0.15), 0.6, "rubber")},
    "sneakers": {"trim": ((0.85, 0.84, 0.8), 0.6, "leather")},
    "loafers": {"upper": ((0.16, 0.07, 0.035), 0.42, "leather"), "trim": ((0.16, 0.07, 0.035), 0.42, "leather"), "sole": ((0.07, 0.045, 0.03), 0.5, "leather"),
                "stitch": ((0.2, 0.1, 0.05), 0.7, "thread")},
    "runners": {"upper": ((0.6, 0.62, 0.66), 0.85, "mesh"), "trim": ((0.08, 0.1, 0.16), 0.45, "leather"), "rubber": ((0.04, 0.04, 0.05), 0.35, "rubber"),
                "sole": ((0.94, 0.94, 0.92), 0.7, "rubber"), "outsole": ((0.13, 0.13, 0.14), 0.6, "rubber"), "stitch": ((0.8, 0.8, 0.8), 0.8, "thread")},
    "hightops": {"upper": ((0.04, 0.04, 0.045), 0.85, "canvas"), "foxing": ((0.04, 0.04, 0.045), 0.5, "rubber"), "trim": ((0.9, 0.89, 0.85), 0.6, "leather")},
    "slipons": {"upper": ((0.05, 0.05, 0.055), 0.85, "canvas"), "foxing": ((0.05, 0.05, 0.055), 0.5, "rubber"), "elastic": ((0.03, 0.03, 0.03), 0.8, "elastic")},
    "flats": {"upper": ((0.03, 0.03, 0.035), 0.22, "leather"), "trim": ((0.03, 0.03, 0.035), 0.22, "leather"), "sole": ((0.35, 0.22, 0.12), 0.6, "leather"),
              "stitch": ((0.05, 0.05, 0.05), 0.6, "thread")},
    "sandals": {"upper": ((0.3, 0.17, 0.08), 0.45, "leather"), "sole": ((0.55, 0.4, 0.25), 0.7, "leather"), "stitch": ((0.8, 0.7, 0.5), 0.8, "thread"),
                "metal": ((0.7, 0.6, 0.4), 0.3, "metal")},
    "boots": {"upper": ((0.11, 0.055, 0.03), 0.35, "leather"), "trim": ((0.11, 0.055, 0.03), 0.35, "leather"), "sole": ((0.04, 0.03, 0.025), 0.5, "leather"),
              "stitch": ((0.25, 0.14, 0.07), 0.7, "thread")},
    "chelsea": {"upper": ((0.33, 0.2, 0.11), 0.95, "suede"), "trim": ((0.2, 0.11, 0.06), 0.5, "leather"), "elastic": ((0.04, 0.035, 0.03), 0.8, "elastic"),
                "sole": ((0.12, 0.07, 0.04), 0.55, "leather"), "stitch": ((0.3, 0.2, 0.12), 0.8, "thread")},
    "snowboots": {"upper": ((0.16, 0.18, 0.12), 0.4, "nylon"), "rubber": ((0.1, 0.07, 0.05), 0.5, "rubber"), "trim": ((0.12, 0.1, 0.07), 0.5, "leather"),
                  "fur": ((0.86, 0.8, 0.7), 1.0, "fur"), "laces": ((0.5, 0.12, 0.08), 0.8, "thread"), "sole": ((0.06, 0.05, 0.05), 0.6, "rubber"),
                  "stitch": ((0.7, 0.65, 0.5), 0.8, "thread")},
    "laceboots": {"upper": ((0.62, 0.42, 0.2), 0.95, "suede"), "trim": ((0.2, 0.1, 0.05), 0.5, "leather"), "sole": ((0.22, 0.13, 0.06), 0.6, "rubber"),
                  "stitch": ((0.75, 0.6, 0.3), 0.8, "thread"), "laces": ((0.42, 0.24, 0.1), 0.8, "thread"), "metal": ((0.55, 0.42, 0.25), 0.3, "metal")},
}

UPPER_RGB = {"canvas": (0.1, 0.14, 0.28), "mesh": (0.55, 0.6, 0.7), "leather": (0.22, 0.12, 0.06), "nylon": (0.12, 0.15, 0.2),
             "straps": (0.25, 0.15, 0.08)}


def build(kind):
    k = KINDS[kind]
    objs = []
    sole_meta = None
    for S in "LR":
        F = frame(S)
        parts = []
        if k["upper"] != "straps":
            V, Fc = last(F, k)
            whole = surface_tree(V, Fc)
            V, Fc, top_edge, nb = open_upper(F, k, V, Fc)
            V0, T0 = V, tris_of(Fc)  # (the dense upper: the game's stitch lines are drawn on it, whole)
            if GAME:
                V, Fc = game_dec(V, Fc, UPPER_OUT_OF.get(kind, UPPER_OUT))
                top_edge, nb = edges_of(F, V, Fc)
            tree = surface_tree(V, Fc)
            # (the game's: one surface, drawn both sides — its cut edge is always under a collar's roll or a binding)
            Vt, Ft = (V, Fc) if GAME else thicken(V, Fc, 0.0025, inward=True)
            parts.append(("upper", Vt, Ft))
            # (the panels sewn over it, each its edge stitched)
            T = tris_of(Fc)
            N = outward(F, V, vnormals(V, T))
            F0 = panel_fields(F, k, V0, kind) if GAME else None
            for pname, (role, f, lift, nst) in panel_fields(F, k, V, kind).items():
                Vp_, Tp_, Np_, fp_ = (refine_panel(V, T, N, lambda P_, n_=pname: panel_fields(F, k, P_, kind)[n_][1], f,
                                                   split=2 if pname in NARROW.get(kind, ()) else None)
                                      if GAME else (V, T, N, f))
                # (the game's panels a little prouder: its coarse upper's normals bend more between its points)
                lift = lift + (0.0004 if GAME else 0.0)
                ov, of = overlay(Vp_, Fc, Tp_, Np_, fp_, lift)
                if ov:
                    parts.append((role, np.array(ov), of))
                for lv_ in (0.0024, 0.0044)[: 1 if GAME else nst]:
                    # (the game's from the dense upper, laid onto the coarse one by stitch_row: on the split one they
                    # broke where split triangles met whole ones)
                    for P in (iso_lines(V0, T0, F0[pname][1], lv_) if GAME else iso_lines(V, T, f, lv_)):
                        sv_, sf_ = stitch_row(tree, P, lift + 0.0001)
                        if sv_:
                            parts.append(("stitch", np.array(sv_), sf_))
            # (a padded collar: a soft roll round the opening)
            if k.get("padded") or k.get("shaft"):
                loop = order_loop(top_edge, nb)
                if loop:
                    P = dense_loop(V[loop])
                    for _ in range(8):
                        P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
                    P = np.vstack([P, P[:1]])
                    if k.get("fur"):
                        # (a fur cuff round the shaft's top: a ring cast out from the leg's middle onto the shaft)
                        zt_ = k["shaft"] - 0.004
                        Lb = local(F, P0[F["side"]])
                        sl = Lb[(np.abs(Lb[:, 2] - zt_) < 0.008) & (Lb[:, 0] < 0.08)]
                        cs_, cy_ = sl[:, 0].mean(), sl[:, 1].mean()
                        R_ = []
                        for a_ in np.linspace(0, 2 * math.pi, 49):
                            o_ = to_world(F, cs_, cy_, zt_)
                            d_ = F["fw"] * math.cos(a_) + F["lat"] * math.sin(a_)
                            hit = whole.ray_cast(Vector(tuple(map(float, o_))), Vector(tuple(map(float, d_))), 0.2)
                            if hit[0] is not None:
                                R_.append(np.array(hit[0]) + d_ * 0.006)
                        if len(R_) > 20:
                            R_ = smooth_line(np.array(R_), 3)
                            cv, cf = tubes_along([R_], 0.011, nr=14)
                            parts.append(("fur", np.array(cv), cf))
                    else:
                        r_ = {"laceboots": 0.0045, "boots": 0.0022, "chelsea": 0.0022}.get(kind, 0.0042)
                        role_ = "trim" if kind in ("laceboots", "boots", "chelsea", "runners") else "upper"
                        cv, cf = tubes_along([P], r_, nr=12)
                        parts.append((role_, np.array(cv), cf))
                    if k.get("loops"):
                        for sd in (-1, 1):
                            Lq = local(F, P)
                            i_ = int(np.argmax(Lq[:, 1] * sd - np.abs(Lq[:, 0] - np.median(Lq[:, 0])) * 0.5))
                            p_ = P[i_]
                            nrm_ = F["lat"] * sd
                            path = [p_ - F["up"] * 0.03 + nrm_ * 0.001, p_ - F["up"] * 0.01 + nrm_ * 0.003, p_ + F["up"] * 0.012 + nrm_ * 0.004,
                                    p_ + F["up"] * 0.02, p_ + F["up"] * 0.012 - nrm_ * 0.004]
                            lv_, lf_ = tubes_along([smooth_line(resample(np.array(path), 0.002), 2)], 0.005, nr=10, flat=0.2)
                            parts.append(("upper", np.array(lv_), lf_))
                    if k.get("tab"):
                        tv_, tf_ = heel_tab(F, k, tree, P)
                        if tv_:
                            parts.append(("trim", np.array(tv_), tf_))
            lv, lf, ev, ef, tv, tf = laces(F, k, tree, whole)
            if tv:
                parts.append(("upper", np.array(tv), tf))
            if lv:
                parts.append(("laces", np.array(lv), lf))
                # (the loose ends and their aglets — a hard sleeve on each — on the knot's joint, eased onto it over
                # their first centimetre)
                knot = KNOT.get(S)
                lw = JN.index(f"lace{S}") if f"lace{S}" in JN else None

                def on_lace(V_):
                    W_ = weights(F, V_, k)
                    if lw is not None and knot is not None:
                        t_ = smooth(0.002, 0.012, np.linalg.norm(V_ - knot, axis=1))
                        W_ = W_ * (1 - t_)[:, None]
                        W_[:, lw] += t_
                    return W_

                for ev_, ef_ in END_MESH:
                    if ev_:
                        Ve = np.array(ev_)
                        parts.append(("laces", Ve, ef_, on_lace(Ve)))
                for P in LAST_ENDS:
                    P = np.array(P)
                    d_ = P[-1] - P[-2]
                    d_ /= max(np.linalg.norm(d_), 1e-9)
                    av, af = tubes_along([[P[-1] - d_ * 0.009, P[-1] - d_ * 0.0045, P[-1]]], 0.0016, nr=8)
                    Va = np.array(av)
                    parts.append(("aglet", Va, af, on_lace(Va)))
            if ev:
                parts.append(("metal", np.array(ev), ef))
            if not (k.get("padded") or k.get("shaft")):
                # (a binding round the opening: the leather's edge turned and stitched)
                loop = order_loop(top_edge, nb)
                if loop:
                    P = dense_loop(V[loop])
                    for _ in range(8):
                        P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
                    P = np.vstack([P, P[:1]])
                    cv, cf = tubes_along([P], 0.0019, nr=8)
                    parts.append(("trim", np.array(cv), cf))
                    Pin = on_surface(tree, P - F["up"] * 0.005, 0.0004)
                    sv_, sf_ = stitch_row(tree, Pin, 0.0002)
                    if sv_:
                        parts.append(("stitch", np.array(sv_), sf_))
            if k.get("bow"):
                s_ = F["heel"] + 0.74 * (F["tip"] + k["toe"] - F["heel"])
                c_ = on_top(tree, F, s_, float(lat_mid(F, np.array([s_]))[0]), 0.002)
                if c_ is not None:
                    c0, n0 = c_
                    bows = []
                    for sd in (-1, 1):
                        bows.append([c0 + F["lat"] * sd * 0.012 * math.sin(q) + F["fw"] * 0.005 * math.sin(2 * q) + n0 * 0.002 * math.sin(q)
                                     for q in np.linspace(0, math.pi, 12)])
                        bows.append([c0 + F["lat"] * sd * (0.003 + 0.006 * j) - F["fw"] * 0.01 * j + n0 * 0.001 for j in np.linspace(0, 1, 5)])
                    bv, bf = tubes_along(bows, 0.0028, nr=8, flat=0.3)
                    kv, kf = tubes_along([[c0 - F["lat"] * 0.002, c0 + n0 * 0.0015, c0 + F["lat"] * 0.002]], 0.0025, nr=8)
                    parts.append(("trim", np.array(bv), bf))
                    parts.append(("trim", np.array(kv), kf))
            if k.get("moc"):
                mv, mf, sv, sf = moc(F, k, tree)
                if mv:
                    parts.append(("upper", np.array(mv), mf))
                for sv_, sf_ in MOC_STITCH:
                    if sv_:
                        parts.append(("stitch", np.array(sv_), sf_))
                if sv:
                    parts.append(("upper", np.array(sv), sf))
            Vu = V
        else:
            sv, sf = sandal(F, k)
            parts.append(("upper", np.array(sv), sf))
            for role, ev_, ef_ in SANDAL_EXTRA:
                if ev_:
                    parts.append((role, np.array(ev_), ef_))
            Vu = P0[F["side"] & (P0[:, 2] < F["g"] + 0.03)]
        Vs, Fs, meta = sole(F, k, Vu)
        parts.append(("sole", np.array(Vs), Fs))
        for role, ev_, ef_ in SOLE_EXTRA:
            if ev_:
                E = np.array(ev_)
                parts.append((role, to_world(F, E[:, 0], E[:, 1], E[:, 2]), ef_))
        sole_meta = meta
        for p_ in parts:
            # (a NaN point stops the glTF export with no word of where: say which part)
            if len(p_[1]) and np.isnan(np.asarray(p_[1], float)).any():
                raise ValueError(f"{kind} {S}: a NaN point in its {p_[0]}")
        for part in parts:
            role, Vp, Fp = part[:3]
            objs.append((S, role, Vp, Fp, part[3] if len(part) > 3 else weights(F, np.array(Vp), k)))
    return objs, sole_meta


def dense_loop(P, step=0.003):
    """a closed loop's points every `step` (the game's coarse edge has few: smoothed as they were, it shrank inside the
    upper)"""
    P = np.asarray(P, float)
    if not GAME:
        return P
    Q = resample(np.vstack([P, P[:1]]), step)
    return Q if len(Q) >= len(P) else P


def order_loop(edge_set, nb):
    """the longest closed loop through the opening's edge points"""
    seen = set()
    best = []
    for s in edge_set:
        if s in seen:
            continue
        loop = [s]
        seen.add(s)
        prev, cur = None, s
        while True:
            nx = [j for j in nb[cur] if j != prev and j in edge_set]
            if not nx:
                break
            nxt = nx[0]
            if nxt == s or nxt in seen:
                break
            loop.append(nxt)
            seen.add(nxt)
            prev, cur = cur, nxt
        if len(loop) > len(best):
            best = loop
    return best


def write(kind, objs, meta):
    import json

    by_role = {}
    for S, role, V, Fc, W in objs:
        by_role.setdefault(role, []).append((V, Fc, W))
    made = []
    for role, items in by_role.items():
        allV, allF, allW = [], [], []
        for V, Fc, W in items:
            o_ = len(allV)
            allV += [tuple(map(float, p)) for p in V]
            allF += [tuple(i + o_ for i in f) for f in Fc]
            allW.append(W)
        W = np.vstack(allW)
        name = f"wear-shoes-{kind}" if role == "upper" else f"wear-shoes-{kind}-{role}"
        old = bpy.data.objects.get(name)
        m = bpy.data.meshes.new(name)
        m.from_pydata(allV, [], allF)
        m.update()
        for p in m.polygons:
            p.use_smooth = True
        rgb, rough, look = LOOKS[kind].get(role) or LOOKS["_"][role]
        m.materials.append(mat(f"shoe-{kind}-{role}", rgb, rough, look))
        if old is not None and old.type == "MESH":
            old.data = m
            o = old
        else:
            o = bpy.data.objects.new(name, m)
            bpy.context.scene.collection.objects.link(o)
            o.parent = rig
            o.modifiers.new("rig", "ARMATURE").object = rig
        o.vertex_groups.clear()
        for n_ in JN:
            o.vertex_groups.new(name=n_)
        for vi in range(len(allV)):
            for j in np.argsort(-W[vi])[:3]:
                if W[vi, j] > 1e-4:
                    o.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
        if role == "upper":
            o["life"] = json.dumps({"sole": meta, "kind": kind})
        made.append(o)
    print(f"  {kind}: " + ", ".join(f"{o.name} {len(o.data.vertices)}" for o in made) + f"; sole {meta}")
    return made


def hide_feet():
    """the body's skin inside the shoe masked off (as the game hides it): under the opening's cut, less a little"""
    vg = body.vertex_groups.get("shoe-hide") or body.vertex_groups.new(name="shoe-hide")
    vg.remove(list(range(len(P0))))
    k = KINDS[CUR[0]]
    idx = []
    for S in "LR":
        F = frame(S)
        L = local(F, P0)
        m = F["side"] & (L[:, 0] > F["heel"] - 0.02) & (L[:, 2] < 0.3)
        if k["upper"] == "straps":
            continue
        zc = cut_height(F, k, L[m])
        idx += list(np.where(m)[0][L[m, 2] < np.minimum(zc, 0.4) - 0.022])
    vg.add([int(i) for i in idx], 1.0, "REPLACE")
    mk = body.modifiers.get("shoe-mask") or body.modifiers.new("shoe-mask", "MASK")
    mk.vertex_group = "shoe-hide"
    mk.invert_vertex_group = True


CUR = [None]


def stills(kind, made):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 520, 420
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name.startswith("wear-"):
            o.hide_render = o not in made
    if not sc.world:
        sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.88, 0.84, 1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.45
    sc.view_settings.view_transform = "Standard"
    # (the skin under the shoes not drawn: in the game the shoe hides it)
    hide_feet()
    # (the body as the shoes were made on: its base shape, no morphs)
    if body.data.shape_keys:
        for kb in body.data.shape_keys.key_blocks:
            kb.value = 0.0
    for m_ in body.data.materials:
        if m_ is None:
            continue
        # (the skin drawn whole: its alpha — the clothes' masks — unhooked, so nothing shows through the foot)
        if m_.use_nodes:
            for nd in m_.node_tree.nodes:
                if nd.type == "BSDF_PRINCIPLED":
                    for l_ in list(nd.inputs["Alpha"].links):
                        m_.node_tree.links.remove(l_)
                    nd.inputs["Alpha"].default_value = 1.0
        for at, val in (("blend_method", "OPAQUE"), ("surface_render_method", "DITHERED")):
            if hasattr(m_, at):
                try:
                    setattr(m_, at, val)
                except Exception:
                    pass
    ld = bpy.data.lights.new("sun", "SUN")
    ld.energy = 3.5
    lo = bpy.data.objects.new("sun", ld)
    sc.collection.objects.link(lo)
    lo.rotation_euler = (0.7, 0.2, 0.9)
    cam = bpy.data.cameras.new("c")
    cam.lens = 60
    co = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    F = frame("L")
    a = F["o"] + F["fw"] * 0.05 + np.array([0, 0, 0.05])
    views = [(F["lat"] * 0.55 + F["fw"] * 0.15 + np.array([0, 0, 0.18])), (F["fw"] * 0.5 + F["lat"] * 0.25 + np.array([0, 0, 0.3])),
             (-F["fw"] * 0.45 + F["lat"] * 0.25 + np.array([0, 0, 0.2])), (F["fw"] * 0.55 - F["lat"] * 0.05 + np.array([0, 0, 0.03]))]
    if os.environ.get("SHOE_R"):
        Fr = frame("R")
        ar = Fr["o"] + Fr["fw"] * 0.05 + np.array([0, 0, 0.05])
        a = ar
        views = [Fr["lat"] * 0.55 + Fr["fw"] * 0.15 + np.array([0, 0, 0.18]), Fr["fw"] * 0.5 + Fr["lat"] * 0.25 + np.array([0, 0, 0.3]),
                 -Fr["fw"] * 0.45 + Fr["lat"] * 0.25 + np.array([0, 0, 0.2]), Fr["fw"] * 0.55 - Fr["lat"] * 0.05 + np.array([0, 0, 0.03])]
    os.makedirs(STILLS, exist_ok=True)
    for i, v in enumerate(views):
        co.location = Vector(tuple(map(float, a + v)))
        d = Vector(tuple(map(float, a))) - co.location
        co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(STILLS, f"{WHO}-{kind}-{i}.png")
        bpy.ops.render.render(write_still=True)


# ── the game's files ────────────────────────────────────────────────────────────────────────────────────
# (each part's budget in triangles, both shoes)
# (plan 162 phase 1: a pair ≤ 4k — ASSET_BUDGETS.shoes; was ~33k by these, 20–30k as built. The stitches are strips,
# not decimated; the rest share what's left)
BUDGET = {"upper": 1400, "trim": 340, "rubber": 200, "elastic": 120, "fur": 360, "sole": 640, "outsole": 240,
          "foxing": 200, "laces": 440, "metal": 160, "aglet": 48, "stitch": 6000}
# (the parts drawn as they are — the upper in the library's cloth, the laces on their own joints, the fur left off
# under long trousers; every other part one mesh, `plain_merge`)
OWN = ("upper", "laces", "fur")
PAIR = 3850
# (made coarse at their source: only these brought down after; what lies on the sole wrapped onto it after)
DECIMATED = ("fur", "elastic")
ON_SOLE = {}  # (what's shrink-wrapped onto the sole: nothing since the game's sole is made coarse at its source)
SHAPES = ("old", "muscle", "slim", "broad")
FABRIC = {"canvas": "twill", "mesh": "linen", "leather": "leather", "nylon": "linen", "straps": "leather"}


def fabric_of(kind):
    """the game's material library's for its upper: suede a fine matte cloth's, else by what it's made of"""
    look = (LOOKS[kind].get("upper") or LOOKS["_"]["upper"])[2]
    return "linen" if look == "suede" else FABRIC[KINDS[kind]["upper"]]


def game_ready(kind, made):
    """each part brought to the game: its triangles to the budget, UVs in metres (box-mapped), the body's shapes the
    foot's moves carried over"""
    import bmesh

    k = KINDS[kind]
    # (the foot's points and each shape's move of them, for the shoe's points to follow their nearest)
    feet = np.where((P0[:, 2] < 0.16) & (np.abs(P0[:, 0]) > 0.02))[0]
    from mathutils.kdtree import KDTree

    kd = KDTree(len(feet))
    for j, i in enumerate(feet):
        kd.insert(Vector(tuple(map(float, P0[i]))), j)
    kd.balance()
    moves = {}
    if me.shape_keys:
        basis = np.array([d.co[:] for d in me.shape_keys.key_blocks[0].data])
        for kb in me.shape_keys.key_blocks[1:]:
            if kb.name in SHAPES:
                D = np.array([d.co[:] for d in kb.data]) - basis
                if np.linalg.norm(D[feet], axis=1).max() > 0.001:
                    moves[kb.name] = D
    # (plan 162: the pair's whole ≤ PAIR — the stitches' strips as they are, every other part's budget scaled to what's
    # left)
    roles = [o.name[len(f"wear-shoes-{kind}"):].lstrip("-").split(".")[0] or "upper" for o in made]
    tri_ = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    fixed = sum(tri_(o) for o, r in zip(made, roles) if r not in DECIMATED)
    rest = sum(min(BUDGET.get(r, 2000), tri_(o)) for o, r in zip(made, roles) if r in DECIMATED)
    scale = min(1.0, max(PAIR - fixed, 200) / max(rest, 1))

    def apply_first(o, name):
        bpy.context.view_layer.objects.active = o
        while o.modifiers[0].name != name:
            bpy.ops.object.modifier_move_up(modifier=name)
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier=name)

    # (the sole and the fur first; then what lies on the sole wrapped onto it as it now is)
    for o, r in sorted(zip(made, roles), key=lambda x: x[1] not in DECIMATED):
        if r in DECIMATED:
            want = min(BUDGET.get(r, 2000), tri_(o)) * scale
            if tri_(o) > want * 1.05:
                dm = o.modifiers.new("dec", "DECIMATE")
                dm.ratio = want / tri_(o)
                dm.use_collapse_triangulate = True
                apply_first(o, "dec")
        elif r in ON_SOLE:
            base = next((x for x, rr in zip(made, roles) if rr == "sole"), None)
            if base is not None:
                sw = o.modifiers.new("wrap", "SHRINKWRAP")
                sw.target = base
                sw.wrap_method = "NEAREST_SURFACEPOINT"
                sw.wrap_mode = "OUTSIDE_SURFACE"
                sw.offset = ON_SOLE[r]
                apply_first(o, "wrap")
    for o in made:
        role = o.name[len(f"wear-shoes-{kind}"):].lstrip("-") or "upper"
        # (a plain material — its colour, roughness, metal — the shader's grain the game's own: the upper in the
        # material library's cloth or leather, the rest as the file's)
        rgb, rough, look = LOOKS[kind].get(role) or LOOKS["_"][role]
        pm = bpy.data.materials.new(f"shoe-{kind}-{role}")
        pm.use_nodes = True
        bsdf = pm.node_tree.nodes["Principled BSDF"]
        bsdf.inputs[0].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 1.0 if look == "metal" else 0.0
        o.data.materials.clear()
        o.data.materials.append(pm)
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
                    d[i] = (w[:, None] * D[feet[[j for _, j, _ in near]]]).sum(0) / w.sum()
                kb = o.shape_key_add(name=name)
                kb.data.foreach_set("co", (X + d).ravel())
                kb.value = 0.0
        if role == "upper":
            o["fabric"] = fabric_of(kind)
            o["sewn"] = 1
            # (the skin it hides, as the glTF's places in mm — x, z, -y: inside it, under its opening's cut)
            idx = []
            if k["upper"] != "straps":
                for S in "LR":
                    F = frame(S)
                    L = local(F, P0)
                    m = F["side"] & (L[:, 0] > F["heel"] - 0.02) & (L[:, 2] < 0.32)
                    zc = cut_height(F, k, L[m])
                    idx += list(np.where(m)[0][L[m, 2] < np.minimum(zc, 0.4) - 0.012])
            H = P0[np.array(idx, int)] if idx else np.zeros((0, 3))
            q = np.round(np.column_stack([H[:, 0], H[:, 2], -H[:, 1]]) * 1000).astype("<i2")
            import base64

            o["hides"] = base64.b64encode(q.tobytes()).decode()
    plain_merge(kind, made)
    print(f"  {kind} game: " + ", ".join(f"{o.name[len('wear-shoes-'):]} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in made))


def plain_merge(kind, made):
    """(plan 162 phase 1) every part but OWN's one mesh: each point its part's colour (`_col`, linear) and roughness,
    metalness and stitch count along its row (`_rms`; −1 off a stitch) — drawn as one by the people's plainPiece, the
    stitches' dashes cut by it. A pair's 4–9 materials → ≤ 4."""
    from mathutils.kdtree import KDTree

    role_of = lambda o: o.name[len(f"wear-shoes-{kind}"):].lstrip("-").split(".")[0] or "upper"
    plain = [o for o in made if role_of(o) not in OWN]
    print(f"  {kind} parts: " + ", ".join(f"{role_of(o)} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in made))
    if not plain:
        return
    kd = None
    if STITCH_U:
        kd = KDTree(len(STITCH_U))
        for i, (x, y, z, _) in enumerate(STITCH_U):
            kd.insert((x, y, z), i)
        kd.balance()
    for o in plain:
        role = role_of(o)
        rgb, rough, look = LOOKS[kind].get(role) or LOOKS["_"][role]
        n = len(o.data.vertices)
        rms = np.zeros((n, 3))
        rms[:, 0] = rough
        rms[:, 1] = 1.0 if look == "metal" else 0.0
        rms[:, 2] = -1.0
        if role == "stitch" and kd is not None:
            for v in o.data.vertices:
                _, i, dist = kd.find(v.co)
                if dist < 1e-5:
                    rms[v.index, 2] = STITCH_U[i][3]
        a = o.data.attributes.new("_rms", "FLOAT_VECTOR", "POINT")
        a.data.foreach_set("vector", rms.astype(np.float32).ravel())
        c = o.data.attributes.new("_col", "FLOAT_VECTOR", "POINT")
        c.data.foreach_set("vector", np.tile(np.array(rgb, np.float32), n))
    if len(plain) > 1:
        with bpy.context.temp_override(active_object=plain[0], object=plain[0], selected_editable_objects=plain,
                                       selected_objects=plain):
            bpy.ops.object.join()
    o = plain[0]
    o.name = o.data.name = f"wear-shoes-{kind}-plain"
    o.data.materials.clear()
    for p_ in o.data.polygons:
        p_.material_index = 0
    pm = bpy.data.materials.new(f"shoe-{kind}-plain")
    pm.use_nodes = True
    bsdf = pm.node_tree.nodes["Principled BSDF"]
    bsdf.inputs[0].default_value = (1, 1, 1, 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 1.0
    o.data.materials.append(pm)
    made[:] = [x for x in made if x not in plain] + [o]


def game_write(kind, made, meta):
    import json
    import subprocess

    name = f"shoes-{kind}"
    coll = bpy.data.collections.new(f"g-{name}")
    bpy.context.scene.collection.children.link(coll)
    coll.objects.link(rig)
    for o in made:
        for c in list(o.users_collection):
            if c is not coll:
                pass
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
    # (the person file: sewn — its own hides, not the old cut —, its fabric, its sole, a file of its own now)
    person = os.path.join(os.path.dirname(OUT), f"person-{WHO}-bs.glb")
    if os.path.exists(person) and os.path.basename(OUT) == f"wear-{WHO}-bs":
        sole_ = {kk: round(v, 4) if isinstance(v, float) else v for kk, v in meta.items()}
        subprocess.run(["python3", "-I", os.path.join(here, "glb_life.py"), person, name, "sewn=true", f"fabric={fabric_of(kind)}",
                        "alias=null", "cc0=null", f"sole={json.dumps(sole_, separators=(',', ':'))}", "_file=true"], check=True)


OUT = os.path.abspath(argv[0])
if WANT == ["all"]:
    WANT = list(KINDS)
for kind in WANT:
    CUR[0] = kind
    KNOT.clear()
    STITCH_U.clear()
    objs, meta = build(kind)
    if GAME and KNOT:
        lace_bones(KNOT)
    made = write(kind, objs, meta)
    if STILLS:
        stills(kind, made)
    if GAME:
        game_ready(kind, made)
        game_write(kind, made, meta)
