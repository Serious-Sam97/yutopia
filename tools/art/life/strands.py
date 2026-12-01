# Plan 133 — hair as real strands: a style's guide curves rooted on the new head, settled as hanging ropes (gravity,
# stiff near the root, kept off the head and the body), then ~20k strands grown between them — interpolated, clumped,
# frizzed, their tips ragged — each point with its occlusion (how deep in the hair it is) and the skin's weights.
#   blender -b <bs-WHO.blend: build_bs.py with BS_DEBUG> -P tools/art/life/strands.py -- OUT_DIR STYLE[,STYLE…]
# writes OUT_DIR/hair-STYLE.strands: "STRD", a JSON header's length (u32) and the header, then (little-endian):
#   positions  u16 × 3 a point, quantised to the header's box (rest pose, metres; glTF's axes: x, z, −y)
#   tangent    i8 × 3 a point (the strand's direction there, ×127)
#   occlusion  u8 a point (0 deep in the hair … 255 its outside)
#   joints     u8 × 4 a point (the header's joint names), weights u8 × 4 a point (sum 255)
#   per strand u8 × 2: its random (shade, highlight) and its width (×1/255 of the header's widest)
# every strand has the header's `points` points, root first.
import json
import math
import os
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1].split(",") if len(argv) > 1 else ["long"]
SEED = 7
T0 = time.time()


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def interp(knots, x):
    k = np.array(knots, dtype=float)
    return np.interp(x, k[:, 0], k[:, 1])


# ── the body and its head ──────────────────────────────────────────────────────────────────────────────
body = bpy.data.objects["body"]
rig = body.parent
mw = body.matrix_world
me = body.data
P = np.array([mw @ v.co for v in me.vertices])
me.calc_loop_triangles()
TRI = np.array([t.vertices[:] for t in me.loop_triangles])
JN = [b.name for b in rig.data.bones]
gi = {g.index: g.name for g in body.vertex_groups}
BW = np.zeros((len(P), len(JN)))
for v in me.vertices:
    for g in v.groups:
        n = gi.get(g.group)
        if n in JN:
            BW[v.index, JN.index(n)] += g.weight
head_w = BW[:, JN.index("head")]
eyes = bpy.data.objects.get("eyes")
E = np.array([eyes.matrix_world @ v.co for v in eyes.data.vertices])
ez = float(E[:, 2].mean())
H = np.where(head_w > 0.5)[0]
ear = {}
for S, sx in (("L", 1), ("R", -1)):
    m = H[(np.abs(P[H, 2] - (ez - 0.015)) < 0.02) & (P[H, 0] * sx > 0)]
    ear[S] = P[m][np.argmax(P[m][:, 0] * sx)]
C = (ear["L"] + ear["R"]) / 2
C[2] = ez - 0.005
neck_z = float((rig.matrix_world @ rig.data.bones["neck"].head_local)[2])
chin_z = float(P[H][(np.abs(P[H, 0]) < 0.01) & (P[H, 1] < C[1] - 0.04)][:, 2].min())
crown_z = float(P[H][:, 2].max())


def azim(X):
    return np.arctan2(X[..., 0] - C[0], -(X[..., 1] - C[1]))


HAIRLINE = [(0.0, 0.072), (0.45, 0.068), (0.75, 0.058), (1.05, 0.036), (1.22, 0.0), (1.32, -0.028),
            (1.45, 0.004), (1.62, 0.012), (1.85, -0.02), (2.3, -0.055), (3.2, -0.072)]  # fmt: skip


def density(X):
    a = np.abs(azim(X))
    h = X[:, 2] - ez
    line = interp(HAIRLINE, a)
    d = smooth(line - 0.003, line + 0.009, h)
    for S in "LR":
        d *= smooth(0.022, 0.032, np.linalg.norm(X - ear[S], axis=1))
    return d


_no_ear = np.ones(len(P), dtype=bool)
for S in "LR":
    _no_ear &= np.linalg.norm(P - ear[S], axis=1) > 0.03
hull = BVHTree.FromPolygons([tuple(map(float, x)) for x in P], [tuple(map(int, t)) for t in TRI[_no_ear[TRI].all(1)]])
EAR_BALL = [(ear[S] - np.array([math.copysign(0.012, ear[S][0] - C[0]), -0.004, 0.0]), 0.028) for S in "LR"]


# (the face kept clear: an ellipsoid over it, hair slides round it to the sides — with the body alone, the front's
# strands fell straight down across the face)
FACE_C = np.array([C[0], C[1] - 0.055, ez - 0.035])
FACE_R = np.array([0.072, 0.075, 0.1])


def nearest(x):
    loc, n, _, _ = hull.find_nearest(Vector(x))
    loc, n = np.array(loc), np.array(n)
    q = (x - FACE_C) / FACE_R
    ql = np.linalg.norm(q)
    if ql < 1.0 and x[1] < C[1] - 0.02:
        # (inside it: its surface out along the way from its middle, a normal that way)
        fs = FACE_C + q / max(ql, 1e-6) * FACE_R
        fn = (q / max(ql, 1e-6)) / FACE_R
        fn /= np.linalg.norm(fn)
        if (x - loc) @ n >= 0 or True:
            return fs, fn
    for c, r in EAR_BALL:
        dv = x - c
        dl = np.linalg.norm(dv)
        if r + 0.01 > dl > 1e-6:
            bp = c + dv / dl * r
            if np.linalg.norm(x - bp) < np.linalg.norm(x - loc) or (x - loc) @ n < 0:
                loc, n = bp, dv / dl
    return loc, n


skin_kd = KDTree(len(P))
for i, x in enumerate(P):
    skin_kd.insert(Vector(x), i)
skin_kd.balance()
print(f"  head: eyes {ez:.3f}, crown {crown_z:.3f}, chin {chin_z:.3f}, neck {neck_z:.3f} ({time.time() - T0:.1f} s)")

# ── the styles ─────────────────────────────────────────────────────────────────────────────────────────
# length by |azimuth| (m); part; root lift (how far the second point stands off the scalp, m — volume); stiffness
# along the strand (0 root … 1 tip: how much a guide keeps its line); clumps; frizz (m at the tip); strands
STYLES = {
    "long": {"part": "centre", "length": [(0.0, 0.28), (0.8, 0.33), (1.6, 0.38), (3.2, 0.42)], "lift": 0.006,
             "stiff": [(0.0, 0.55), (0.1, 0.28), (0.4, 0.07), (1.0, 0.02)], "guides": 520, "clumps": 160,
             "clump": (0.25, 0.75), "frizz": 0.0025, "strands": 22000, "points": 16, "width": 0.00009},
}


# ── roots ──────────────────────────────────────────────────────────────────────────────────────────────
rng = np.random.default_rng(SEED)
sd = np.where(head_w > 0.4, density(P), 0.0)
_tri = TRI[(sd[TRI] > 0.02).any(1)]
_A, _B, _C = P[_tri[:, 0]], P[_tri[:, 1]], P[_tri[:, 2]]
_area = np.linalg.norm(np.cross(_B - _A, _C - _A), axis=1) / 2 * sd[_tri].mean(1)


def sample_roots(n):
    pick = rng.choice(len(_tri), n, p=_area / _area.sum())
    u, v = rng.random(n), rng.random(n)
    flip = u + v > 1
    u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
    X = _A[pick] + (_B[pick] - _A[pick]) * u[:, None] + (_C[pick] - _A[pick]) * v[:, None]
    X = X[rng.random(n) < density(X)]
    out = []
    for x in X:
        loc, nn = nearest(x)
        out.append((loc, nn))
    return np.array([o[0] for o in out]), np.array([o[1] for o in out])


def spread(R, N, n, r):
    """n of the roots, no two nearer than r (greedy: a blue noise)."""
    kd = KDTree(n)
    keep = []
    for i in rng.permutation(len(R)):
        if keep:
            _, _, d = kd.find(Vector(R[i])) if len(keep) else (None, None, 1)
            if d is not None and d < r:
                continue
        keep.append(i)
        kd = KDTree(len(keep))
        for j, k in enumerate(keep):
            kd.insert(Vector(R[k]), j)
        kd.balance()
        if len(keep) >= n:
            break
    return R[keep], N[keep]


def comb(spec, p, n):
    side = p[0] - C[0]
    a = abs(float(azim(p[None])[0]))
    if spec["part"] == "centre":
        sg = np.sign(side) if abs(side) > 0.002 else rng.choice([-1, 1])
        # (the front back over the head and to the side; the sides down and back)
        d = np.array([sg * 1.0, 0.6 + 1.2 * (1 - smooth(0.3, 0.9, a)), 0.15])
    else:
        d = np.array([0.0, 1.0, 0.0])
    d = d / np.linalg.norm(d)
    dn = np.array([0.0, 0.0, -1.0])
    d = d * (1 - smooth(1.3, 2.4, a)) + dn * smooth(1.3, 2.4, a)
    d = d - n * (d @ n)
    return d / max(np.linalg.norm(d), 1e-9)


# ── the guides, settled ────────────────────────────────────────────────────────────────────────────────
def settle(spec, R, N):
    """Each guide a rope of M points: its root fixed, its second point fixed off the scalp along its comb (the
    root's lift), the rest falling under gravity, keeping their lengths, bending as stiff as `stiff` along them,
    kept off the head and the body; ~150 steps."""
    G = len(R)
    M = 24
    L = np.array([interp(spec["length"], abs(float(azim(r[None])[0]))) for r in R]) * (0.92 + 0.12 * rng.random(G))
    seg = L / (M - 1)
    X = np.zeros((G, M, 3))
    D = np.array([comb(spec, R[g], N[g]) for g in range(G)])
    for g in range(G):
        lift = N[g] * spec["lift"]
        for i in range(M):
            X[g, i] = R[g] + lift * min(1.0, i) + D[g] * seg[g] * i
    pin = 2
    prev = X.copy()
    st = np.array([interp(spec["stiff"], i / (M - 1)) for i in range(M)])
    grav = np.array([0.0, 0.0, -1.0])
    off = 0.003 + 0.004 * np.linspace(0, 1, M)
    for step in range(150):
        v = (X - prev) * 0.9
        prev = X.copy()
        X[:, pin:] += v[:, pin:] + grav * 0.0009
        for _ in range(6):
            # lengths
            for i in range(pin - 1, M - 1):
                d = X[:, i + 1] - X[:, i]
                ln = np.linalg.norm(d, axis=1, keepdims=True)
                corr = d * (1 - seg[:, None] / np.maximum(ln, 1e-9))
                if i < pin:
                    X[:, i + 1] -= corr
                else:
                    X[:, i] += corr * 0.5
                    X[:, i + 1] -= corr * 0.5
            # bending: each point toward the straight line from the two before it, by its stiffness
            for i in range(pin, M):
                want = 2 * X[:, i - 1] - X[:, i - 2]
                X[:, i] += (want - X[:, i]) * st[i] * 0.5
        # off the head and the body (a step in three: the BVH is the slow part)
        if step % 3 == 0 or step > 140:
            for g in range(G):
                for i in range(pin, M):
                    loc, nn = nearest(X[g, i])
                    h = (X[g, i] - loc) @ nn
                    if h < off[i]:
                        X[g, i] += nn * (off[i] - h)
    return X, seg


# ── the strands between them ───────────────────────────────────────────────────────────────────────────
def grow(spec, X, R):
    G, M, _ = X.shape
    K = spec["points"]
    n = spec["strands"]
    SR, SN = sample_roots(int(n * 1.3))
    SR, SN = SR[:n], SN[:n]
    gkd = KDTree(G)
    for g in range(G):
        gkd.insert(Vector(R[g]), g)
    gkd.balance()
    # clumps: a set of the guides, each child pulled toward its nearest
    cl = rng.choice(G, spec["clumps"], replace=False)
    ckd = KDTree(len(cl))
    for j, g in enumerate(cl):
        ckd.insert(Vector(R[g]), j)
    ckd.balance()
    t = np.linspace(0, 1, M)
    out = np.zeros((len(SR), K, 3))
    for s, (r, nr) in enumerate(zip(SR, SN, strict=True)):
        # (blended only from guides on its own side of the part: across it, the average fell down the face)
        side = np.sign(r[0] - C[0])
        hits = [h for h in gkd.find_n(Vector(r), 10) if np.sign(R[h[1]][0] - C[0]) == side or abs(r[0] - C[0]) < 0.003][:3]
        if not hits:
            hits = gkd.find_n(Vector(r), 1)
        w = np.array([1 / max(h[2], 1e-4) ** 2 for h in hits])
        w /= w.sum()
        shape = sum(w[k] * (X[hits[k][1]] - X[hits[k][1], 0]) for k in range(len(hits)))
        p = r + shape
        # (its clump's line: the clump guide's, from this root — the strands gather along it toward the tip)
        cands = [h for h in ckd.find_n(Vector(r), 6) if np.sign(R[cl[h[1]]][0] - C[0]) == side]
        cg = cl[(cands[0] if cands else ckd.find_n(Vector(r), 1)[0])[1]]
        cs = X[cg] - X[cg, 0] + r + (X[cg, 0] - r) * 0.85
        k0, k1 = spec["clump"]
        ck = (k0 + (k1 - k0) * rng.random()) * t[:, None] ** 0.8
        p = p * (1 - ck) + cs * ck
        # frizz: a slow wander off its line, more toward the tip; one in forty a flyaway
        amp = spec["frizz"] * (6 if rng.random() < 0.025 else 1)
        ph = rng.random(6) * 6.3
        f1 = np.stack([np.sin(t * 9 + ph[0]) + 0.5 * np.sin(t * 23 + ph[1]),
                       np.sin(t * 8 + ph[2]) + 0.5 * np.sin(t * 19 + ph[3]),
                       np.sin(t * 7 + ph[4]) + 0.5 * np.sin(t * 17 + ph[5])], 1)  # fmt: skip
        p = p + f1 * amp * t[:, None] ** 1.3
        # ragged tips: cut a little short
        keep = 0.82 + 0.18 * rng.random() ** 0.6
        seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
        sl = np.concatenate([[0], np.cumsum(seg)])
        tt = np.linspace(0, sl[-1] * keep, K)
        out[s] = np.stack([np.interp(tt, sl, p[:, k]) for k in range(3)], 1)
    # (each point off the body again: the interpolation cut corners)
    for s in range(len(out)):
        for i in range(1, K):
            loc, nn = nearest(out[s, i])
            h = (out[s, i] - loc) @ nn
            if h < 0.0025:
                out[s, i] += nn * (0.0025 - h)
    return out


def occlusion(S):
    """How deep in the hair each point is: round a middle in the head, the hair's outermost reach each way (48 × 24
    directions), each point by how far from it inward — the outside 1, the deepest 0."""
    c = np.array([C[0], C[1], ez + 0.02])
    Q = S.reshape(-1, 3) - c
    r = np.linalg.norm(Q, axis=1)
    az = np.arctan2(Q[:, 0], -Q[:, 1])
    el = np.arcsin(np.clip(Q[:, 2] / np.maximum(r, 1e-9), -1, 1))
    ia = np.clip(((az + math.pi) / (2 * math.pi) * 48).astype(int), 0, 47)
    ie = np.clip(((el + math.pi / 2) / math.pi * 24).astype(int), 0, 23)
    cell = ia * 24 + ie
    rmax = np.zeros(48 * 24)
    np.maximum.at(rmax, cell, r)
    depth = rmax[cell] - r
    return np.clip(1 - depth / 0.025, 0, 1).reshape(S.shape[:2])


def weights(S):
    """The skin's joints under each point (8 nearest, by distance), and hair hanging under the nape on the hair's."""
    F = S.reshape(-1, 3)
    hj = JN.index("hair")
    J = np.zeros((len(F), 4), dtype=np.uint8)
    Wt = np.zeros((len(F), 4), dtype=np.uint8)
    k_hair = np.clip((neck_z + 0.035 - F[:, 2]) / 0.14, 0, 1) * 0.85
    for i, x in enumerate(F):
        hits = skin_kd.find_n(Vector(x), 8)
        ww = np.array([1 / max(d, 2e-3) ** 2 for _, _, d in hits])
        sw = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum() * (1 - k_hair[i])
        sw[hj] += k_hair[i]
        top = np.argsort(-sw)[:4]
        w = sw[top] / max(sw[top].sum(), 1e-9)
        q = np.round(w * 255).astype(int)
        q[0] += 255 - q.sum()
        J[i] = top
        Wt[i] = np.clip(q, 0, 255)
    return J, Wt


def write(style, spec, S, occ, J, Wt):
    # (glTF's axes: x, z, −y — the game's)
    G = np.stack([S[..., 0], S[..., 2], -S[..., 1]], -1)
    lo, hi = G.reshape(-1, 3).min(0), G.reshape(-1, 3).max(0)
    q = np.round((G - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype(np.uint16)
    T = np.gradient(G, axis=1)
    T /= np.maximum(np.linalg.norm(T, axis=2, keepdims=True), 1e-9)
    tq = np.round(T * 127).astype(np.int8)
    n, K = S.shape[:2]
    per = np.stack([rng.integers(0, 256, n), np.clip(np.round((0.7 + 0.3 * rng.random(n)) * 255), 0, 255)], 1).astype(np.uint8)
    head = {"strands": n, "points": K, "lo": lo.round(5).tolist(), "hi": hi.round(5).tolist(), "joints": JN,
            "width": spec["width"], "style": style}  # fmt: skip
    hb = json.dumps(head).encode()
    hb += b" " * ((4 - (len(hb) + 8) % 4) % 4)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"hair-{style}.strands")
    with open(path, "wb") as f:
        f.write(b"STRD" + struct.pack("<I", len(hb)) + hb)
        f.write(q.astype("<u2").tobytes())
        f.write(tq.tobytes())
        f.write(np.round(occ * 255).astype(np.uint8).tobytes())
        f.write(J.tobytes())
        f.write(Wt.tobytes())
        f.write(per.tobytes())
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB, {n} strands × {K}")


for style in WANT:
    spec = STYLES[style]
    R, N = sample_roots(spec["guides"] * 6)
    R, N = spread(R, N, spec["guides"], 0.006)
    print(f"  {style}: {len(R)} guides ({time.time() - T0:.1f} s)")
    X, _ = settle(spec, R, N)
    print(f"  settled ({time.time() - T0:.1f} s)")
    S = grow(spec, X, R)
    print(f"  {len(S)} strands ({time.time() - T0:.1f} s)")
    occ = occlusion(S)
    J, Wt = weights(S)
    print(f"  occlusion, weights ({time.time() - T0:.1f} s)")
    write(style, spec, S, occ, J, Wt)
    # (a look at it in Blender: DEBUG_BLEND saves the guides and strands as curves)
    if os.environ.get("DEBUG_BLEND"):
        cu = bpy.data.hair_curves.new("strands")
        cu.add_curves([S.shape[1]] * len(S))
        cu.position_data.foreach_set("vector", S.reshape(-1).astype(np.float32))
        ob = bpy.data.objects.new("strands", cu)
        bpy.context.scene.collection.objects.link(ob)
        bpy.ops.wm.save_as_mainfile(filepath=os.environ["DEBUG_BLEND"])
sys.stdout.flush()
