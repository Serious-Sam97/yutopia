# Plan 134 — garments sewn and simulated on the body (F1a): a garment's cloth drawn loose round the body (its
# torso the body's own outline with the hollows bridged — no cloth wraps under a chest or into a spine — and its
# sleeves round the arms, a little ease all round), cut to its neckline, hem and sleeves, then let fall onto the
# body by Blender's cloth simulation, so its drape, folds and the hollows it spans are the cloth's own. Then its
# edges finished (a neck's rib band, folded hems with the cloth's thickness), brought back to the body's rest pose,
# weighted to the skin under it, given the body's shapes (ages, builds) and its cut codes (`_wear`, `_neck`), UVs in
# metres round the body as the game's garments have, and written as the wardrobe's file.
#
# The body is simulated in an A pose (arms 45° down): at rest the arms hang against the sides and the cloth would
# be pinched between them; the simulated cloth is brought back to the rest pose by the inverse of its skinning.
#
#   blender -b <dbg bs-WHO.blend: build_bs.py with BS_DEBUG> -P tools/art/life/sew.py -- OUT_DIR GARMENT[,…] [--stills DIR]
# writes OUT_DIR/GARMENT.glb (OUT_DIR: apps/client/public/life/wear-WHO-bs)
import base64
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1].split(",")
STILLS = argv[argv.index("--stills") + 1] if "--stills" in argv else None
WHO = "woman" if "woman" in os.path.basename(bpy.data.filepath) else "man"


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── the garments' cuts (metres; heights off the body's own joints) ──────────────────────────────────────
# ease: how much bigger than the body round the chest, the waist, the arm (m off the bridged outline); hem: off
# the hips' joint; neck: how far under the neck's joint the neckline is behind, scoop how much lower in front;
# sleeve: its length as a share of the upper arm (shoulder → elbow); fabric: the library's cloth (photo, CC0)
SEWN = {
    "top-tee": {"live": True, "sleeve_geo": True, "ease": (0.016, 0.022, 0.011), "hem": -0.045, "neck": 0.04, "scoop": 0.035, "sleeve": 0.45,
                "fabric": "jersey", "rib": 0.016, "hem_fold": 0.018,
                "cloth": {"mass": 0.3, "tension": 30, "compression": 30, "shear": 20, "bending": 0.3}},
    # (long sleeves past 1: 2 the wrist; `flare` the skirt's widening a metre below the hips; `hood` a hood lying on
    # the back; `vee` a V neck: its depth, its half width; `band` at the neck: a facing laid flat, not a rib)
    "top-hoodie": {"live": True, "ease": (0.03, 0.04, 0.03), "hem": -0.075, "neck": 0.03, "scoop": 0.03, "sleeve": 1.97,
                   "fabric": "jersey", "rib": 0.016, "hem_fold": 0.055, "neck_band": "facing", "hood": True, "faces": 8000,
                   "cuff": 0.007, "cords": True, "hood_reach": 140,
                   # (fleece: heavy and stiff — moved as the tee's jersey it fluttered like a thin shirt; its folds
                   # big and soft, held by the faces' angles, damped, little swing — stiffer than this the angles'
                   # bending went unstable and crumpled)
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5}, "sleeve_geo": True, "hem_level": 0.35,
                   "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 0.8}},
    # (wool: heavy, stiff, damped; its long skirt free to swing)
    # (no gathered cuff: a coat's sleeve ends open — drawn gathered to the wrist, its band rode off the live
    # sleeve's rim and flapped on the hand; its layer for the armpits only, not the chest under it, which showed in
    # its V)
    "outer-coat": {"live": True, "sleeve_geo": True, "swing_hem": 0.08, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False,
                   # (heavier and stiffer than the hoodie's fleece: a coat hangs, its folds few and big)
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.8, "mass": 4},
                   "edge_thick": 0.006, "pad": 0.014,
                   # (a coat: its front edge, lapels, collar and buttons laid on — `front`; its sleeves to the wrist
                   # and closer, its hem level, its shoulders less square)
                   "front": True, "hem_level": 0.5,
                   "ease": (0.03, 0.045, 0.026), "hem": -0.36, "neck": 0.02, "scoop": 0.0, "vee": (0.2, 0.09),
                   "sleeve": 1.9, "flare": 0.18, "fabric": "wool", "rib": 0.016, "hem_fold": 0.03, "neck_band": "facing",
                   "faces": 9000, "over_bottoms": 0.03, "over_top": 0.012,
                   "cloth": {"mass": 0.6, "tension": 30, "compression": 30, "shear": 20, "bending": 2.0}},
    # (live as the coat: its skirt free to swing, its armpits not — there the cloth only fought the body's capsules)
    "top-dress": {"live": True, "sleeve_geo": True, "swing_hem": 0.06, "swing_pit": 0.0, "edge_local": True, "arm_clear": False, "lower_no_forearm": True, "skirt_hips": 1.0, "skirt_hip_share": 0.25, "ease": (0.014, 0.012, 0.016), "hem": -0.4, "neck": 0.045, "scoop": 0.06, "sleeve": 0.3, "flare": 0.3,
                  "fabric": "jersey", "rib": 0.012, "hem_fold": 0.015, "neck_band": "facing", "faces": 8000,
                  "over_bottoms": 0.0,
                  "cloth": {"mass": 0.25, "tension": 25, "compression": 25, "shear": 15, "bending": 0.2}},
    # (bottoms: waist off the thighs' joints; ease at the waist, the seat, the thigh, the knee, the ankle; the legs'
    # hems off the ankles' joints; a waistband `band` tall, hems `hem_fold`)
    "bottom-jeans": {"kind": "bottom", "waist": 0.03, "ease": (0.004, 0.012, 0.014, 0.02, 0.026), "hem": -0.015,
                     "fabric": "denim", "band": 0.038, "hem_fold": 0.02, "thick": 0.0035, "faces": 7000,
                     "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.0}},
}

# ── the body ───────────────────────────────────────────────────────────────────────────────────────────
body = bpy.data.objects["body"]
rig = body.parent
me = body.data
for o in bpy.data.objects:
    if o.type == "MESH" and o.data.shape_keys:
        for kb in o.data.shape_keys.key_blocks:
            kb.value = 0.0
P = np.array([v.co[:] for v in me.vertices])  # (rig and body at identity: rest, world)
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
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)
LEG = [JN.index(n) for n in JN if n.startswith(("thigh", "knee", "ankle", "toe"))]
legw = {S: BW[:, [j for j in LEG if JN[j].endswith(S)]].sum(1) for S in "LR"}
# (an arm is every joint of its side but the leg's — the hand's and fingers' too: left out, the A-posed hands at
# hip height made the hem's outline a skirt)
ARM = {S: [j for j, n in enumerate(JN) if n.endswith(S) and j not in LEG] for S in "LR"}
HEAD = [JN.index(n) for n in ("head", "neck") if n in JN]
armw = {S: BW[:, ARM[S]].sum(1) for S in "LR"}


def joint(n):
    return np.array(rig.data.bones[n].head_local)


neck_j, hips_j = joint("neck"), joint("hips")
sh = {S: joint(f"shoulder{S}") for S in "LR"}
el = {S: joint(f"elbow{S}") for S in "LR"}
KEYS = {}
if me.shape_keys:
    base = np.array([d.co[:] for d in me.shape_keys.key_blocks[0].data])
    for kb in me.shape_keys.key_blocks[1:]:
        # (and the body's correctives — shoulder, elbow, hip, knee: the cloth given the skin's under it, so where
        # skinning alone sinks the skin at a raised arm, the cloth over it rises with it; plan 134)
        if kb.name in ("old", "muscle", "slim", "broad") or kb.name.startswith(("cShoulder", "cElbow", "cHip", "cKnee")):
            KEYS[kb.name] = np.array([d.co[:] for d in kb.data]) - base


def body_attr(name):
    a = me.attributes.get(name)
    if a is None:
        return None
    out = np.zeros(len(P) * 3)
    a.data.foreach_get("vector", out)
    return out.reshape(-1, 3)


WEAR, NECK = body_attr("_wear"), body_attr("_neck")


# ── the A pose: the arms raised from hanging to 45° below the horizontal ─────────────────────────────
def a_pose(angle_deg=45.0):
    """Pose the rig's shoulders out to `angle_deg` below horizontal; return the posed body's points and each
    bone's deformation (armature space: posed matrix × rest inverse)."""
    bpy.context.view_layer.objects.active = rig
    for S, sx in (("L", -1), ("R", 1)):
        pb = rig.pose.bones[f"shoulder{S}"]
        d = el[S] - sh[S]
        now = math.degrees(math.atan2(-d[2], abs(d[0])))
        rot = math.radians(now - angle_deg) * sx  # (about +y: negative raises the left arm, out to +x)
        R = Matrix.Translation(Vector(sh[S])) @ Matrix.Rotation(rot, 4, "Y") @ Matrix.Translation(Vector(-sh[S]))
        pb.matrix = R @ pb.matrix
        bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    m = ev.to_mesh()
    PA = np.array([v.co[:] for v in m.vertices])
    ev.to_mesh_clear()
    D = {pb.name: np.array(pb.matrix @ rig.data.bones[pb.name].matrix_local.inverted()) for pb in rig.pose.bones}
    return PA, D


def rest_pose():
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


# ── the cloth drawn loose round the body ────────────────────────────────────────────────────────────────
def hull2(pts):
    pts = sorted(set(map(tuple, np.round(pts, 5))))
    if len(pts) < 3:
        return np.array(pts)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return np.array(lo[:-1] + up[:-1])


def polar(h, c, na):
    """The hull's radius from `c` at `na` angles (0 the front, −y; + toward +x)."""
    out = np.zeros(na)
    hs = np.vstack([h, h[:1]])
    for k in range(na):
        a = 2 * math.pi * k / na
        d = np.array([math.sin(a), -math.cos(a)])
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


def tube_mesh(rings, cap=True):
    """Rings (each N points) into a quad tube, capped at both ends."""
    R = len(rings)
    N = len(rings[0])
    V = [tuple(map(float, p)) for r in rings for p in r]
    F = []
    for i in range(R - 1):
        for k in range(N):
            k2 = (k + 1) % N
            F.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    if cap:
        c0 = len(V)
        V.append(tuple(map(float, np.mean(rings[0], 0))))
        c1 = len(V)
        V.append(tuple(map(float, np.mean(rings[-1], 0))))
        for k in range(N):
            k2 = (k + 1) % N
            F.append((c0, k2, k))
            F.append((c1, (R - 1) * N + k, (R - 1) * N + k2))
    return V, F


def inside_frac(X, PA, label):
    if not os.environ.get("SEW_DIAG"):
        return
    tr = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    h = []
    for x in X:
        loc, nn, _, _ = tr.find_nearest(Vector(x))
        h.append((x - np.array(loc)) @ np.array(nn))
    h = np.array(h)
    up = X[:, 2] > 1.4
    print(f"DIAG3 {label}: inside {np.mean(h < 0):.2f}, upper {np.mean(h[up] < 0):.2f} (n up {up.sum()})")


def loose_shell(spec, PA, D):
    """The garment's cloth before it falls: the torso's outline at each height with its hollows bridged (a convex
    hull), out by the ease; the sleeves round the arms; one surface (a voxel union), cut to the garment."""
    ease_c, ease_w, ease_a = spec["ease"]
    # (the arms by where they are, posed: along each arm past its shoulder — by weight, the collarbones' and the
    # trapezius' skin went with the shoulder joints and the top of the chest was left out)
    on_arm = np.zeros(len(PA), dtype=bool)
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a2 = np.array(D[f"wrist{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
        ax = (a2 - a0) / np.linalg.norm(a2 - a0)
        t = (PA - a0) @ ax
        rad = np.linalg.norm((PA - a0) - np.outer(t, ax), axis=1)
        on_arm |= (t > 0.035) & (rad < 0.075 + 0.25 * np.maximum(0, -t)) & (armw[S] > 0.3)
        # (and the hands, spread off that line: anything well out past the shoulder that the arm moves)
        on_arm |= (armw[S] > 0.6) & (PA[:, 0] * (1 if S == "L" else -1) > abs(sh[S][0]) + 0.04)
    # (the head alone left out: the neck joint carries the trapezius and the top of the chest)
    torso = ~on_arm & (BW[:, JN.index("head")] < 0.5)
    hem_z = hips_j[2] + spec["hem"] - 0.03
    top_z = neck_j[2] + 0.015
    NA = 64
    rings = []
    zs = np.arange(hem_z, top_z, 0.012)
    cs, rs = [], []
    for z in zs:
        m = torso & (np.abs(PA[:, 2] - z) < 0.015)
        pts = PA[m][:, :2]
        if len(pts) < 8:
            cs.append(cs[-1] if cs else np.zeros(2))
            rs.append(rs[-1] if rs else np.full(NA, 0.1))
            continue
        h = hull2(pts)
        c = pts.mean(0)
        r = polar(h, c, NA)
        # (sitting on the shoulders — almost no ease over them, or it has nothing to rest on and slides down)
        e = (ease_c + (ease_w - ease_c) * smooth(neck_j[2] - 0.25, hips_j[2], z)) * smooth(neck_j[2] - 0.02, neck_j[2] - 0.14, z) + 0.003
        # (a skirt's flare below the hips: round both legs, wider as it falls)
        e += spec.get("flare", 0.0) * max(0.0, hips_j[2] - 0.05 - z)
        cs.append(c)
        rs.append(r + e)
    cs, rs = np.array(cs), np.array(rs)
    raw = rs.copy()
    # (smoothed up and down and round each ring, a few millimetres in at most — cloth that starts inside the body
    # stays there, so it's pushed out of the skin after; kept to the slices, it was ridged ring by ring)
    for _ in range(8):
        rs[1:-1] = (rs[:-2] + 2 * rs[1:-1] + rs[2:]) / 4
        cs[1:-1] = (cs[:-2] + 2 * cs[1:-1] + cs[2:]) / 4
        rs = (np.roll(rs, 1, 1) + 2 * rs + np.roll(rs, -1, 1)) / 4
    rs = np.maximum(rs, raw - 0.003)
    ang = 2 * math.pi * np.arange(NA) / NA
    dirs = np.stack([np.sin(ang), -np.cos(ang)], 1)
    if os.environ.get("SEW_DIAG"):
        for z, c, r, rr in zip(zs, cs, rs, raw, strict=True):
            if z > 1.3:
                fr = PA[(np.abs(PA[:, 2] - z) < 0.006) & (np.abs(PA[:, 0] - c[0]) < 0.02)]
                fy = fr[:, 1].min() if len(fr) else 0
                print(f"DIAG z {z:.3f} c {c.round(3)} r_front {r[0]:.3f} raw {rr[0]:.3f} front y of cloth {c[1]-r[0]:.3f} body front y {fy:.3f} n {int((torso & (np.abs(PA[:, 2] - z) < 0.015)).sum())}")
    for z, c, r in zip(zs, cs, rs, strict=True):
        rings.append(np.column_stack([c[None, :] + dirs * r[:, None], np.full(NA, z)]))
    V, F = tube_mesh(rings)
    parts = [(V, F)]
    # (the sleeves: tubes round the posed upper arms, from inside the torso out past the sleeve's end)
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        L = np.linalg.norm(a1 - a0)
        arm = (armw[S] > 0.5)
        rel = PA[arm] - a0
        t = rel @ ax
        rad = np.linalg.norm(rel - np.outer(t, ax), axis=1)
        e1 = np.cross(ax, [0, 1.0, 0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        srings = []
        for tt in np.linspace(-0.06, min(spec["sleeve"], 1.0) * L + 0.04, 14):
            sel = np.abs(t - tt) < 0.02
            r = (np.percentile(rad[sel], 80) if sel.sum() > 5 else 0.05) + ease_a
            c = a0 + ax * tt
            srings.append([c + (e1 * math.cos(q) + e2 * math.sin(q)) * r for q in np.linspace(0, 2 * math.pi, 32, endpoint=False)])
        parts.append(tube_mesh(np.array(srings)))
        if spec["sleeve"] > 1.0:
            # (a long sleeve on down the forearm, from the elbow, a little looser)
            a2 = np.array(D[f"elbow{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
            ax2 = (a2 - a1) / np.linalg.norm(a2 - a1)
            L2 = np.linalg.norm(a2 - a1)
            rel2 = PA[arm] - a1
            t2 = rel2 @ ax2
            rad2 = np.linalg.norm(rel2 - np.outer(t2, ax2), axis=1)
            f1 = np.cross(ax2, [0, 1.0, 0])
            f1 /= np.linalg.norm(f1)
            f2 = np.cross(ax2, f1)
            frings = []
            for tt in np.linspace(-0.05, (spec["sleeve"] - 1.0) * L2 + 0.04, 14):
                sel = (np.abs(t2 - tt) < 0.02) & (rad2 < 0.08)
                r = (np.percentile(rad2[sel], 80) if sel.sum() > 5 else 0.04) + ease_a * 1.15
                if "cuff" in spec:
                    # (a rib cuff gathers it in at the wrist, the sleeve bloused over it)
                    end = (spec["sleeve"] - 1.0) * L2
                    r = r - (ease_a * 1.15 - spec["cuff"]) * smooth(end - 0.09, end - 0.03, tt)
                c = a1 + ax2 * tt
                frings.append([c + (f1 * math.cos(q) + f2 * math.sin(q)) * r for q in np.linspace(0, 2 * math.pi, 32, endpoint=False)])
            parts.append(tube_mesh(np.array(frings)))
    if spec.get("hood") and os.environ.get("SEW_HOOD_SIM"):
        # (a hood down, beside photographs: its cloth a soft horseshoe round the back of the neck — a deep pouch
        # hanging on the upper back at the middle, thinning to its two ends at the front of the neckline — sewn in
        # with the rest; the neckline isn't cut through it)
        nk = np.array(D["neck"] @ np.r_[neck_j, 1])[:3]
        rings_h, path = [], []
        f0 = math.radians(spec.get("hood_reach", 150))
        for f in np.linspace(-f0, f0, 41):
            w = math.cos(f / 2) ** 2
            R = 0.098 + 0.02 * w
            c = np.array([nk[0] + R * math.sin(f), nk[1] + R * math.cos(f), nk[2] - 0.03 - 0.06 * w])
            out = np.array([math.sin(f), math.cos(f), 0.0])
            a_, b_ = 0.02 + 0.022 * w, 0.03 + 0.085 * w
            path.append((c, max(a_, b_)))
            rings_h.append([c + out * a_ * math.cos(q) + np.array([0, 0, 1.0]) * b_ * math.sin(q) for q in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
        parts.append(tube_mesh(np.array(rings_h)))
        spec["_hood_path"] = path
    allV, allF = [], []
    for V_, F_ in parts:
        o = len(allV)
        allV += V_
        allF += [tuple(i + o for i in f) for f in F_]
    m = bpy.data.meshes.new("shell")
    m.from_pydata(allV, [], allF)
    m.update()
    ob = bpy.data.objects.new("shell", m)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new("union", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0085
    # (the voxels' steps smoothed away: kept, they fell into the cloth as ripples across it a centimetre apart)
    sm_ = ob.modifiers.new("smooth", "SMOOTH")
    sm_.factor = 0.9
    sm_.iterations = int(os.environ.get("SEW_SMOOTH", "12"))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    U = np.array([v.co[:] for v in em.vertices])
    UF = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    # (cut: the hem, the neckline — lower in front —, each sleeve's end)
    keep = U[:, 2] > hips_j[2] + spec["hem"]
    nk = np.array(D["neck"] @ np.r_[neck_j, 1])[:3]
    th = np.arctan2(U[:, 0] - nk[0], -(U[:, 1] - nk[1]))
    neckline = nk[2] - spec["neck"] - spec["scoop"] * np.maximum(0, np.cos(th)) ** 2
    near_neck = np.hypot(U[:, 0] - nk[0], U[:, 1] - nk[1]) < 0.16
    if "vee" in spec:
        depth, half = spec["vee"]
        front = U[:, 1] < nk[1]
        v = depth * np.maximum(0, 1 - np.abs(U[:, 0] - nk[0]) / half) * front
        neckline = np.minimum(neckline, nk[2] - spec["neck"] - v)
        near_neck |= front & (np.abs(U[:, 0] - nk[0]) < half) & (U[:, 2] > nk[2] - spec["neck"] - depth - 0.01)
    if "_hood_path" in spec:
        inhood = np.zeros(len(U), dtype=bool)
        for c, r in spec["_hood_path"]:
            inhood |= np.linalg.norm(U - c, axis=1) < r + 0.014
        near_neck &= ~inhood
    keep &= ~(near_neck & (U[:, 2] > neckline))
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        t = (U - a0) @ ax
        off = np.linalg.norm((U - a0) - np.outer(t, ax), axis=1)
        # (the sleeve's own cloth only — out to 12 cm from the arm it cut into the torso's side under the armpit,
        # a hole there)
        if spec["sleeve"] <= 1.0:
            keep &= ~((t > spec["sleeve"] * np.linalg.norm(a1 - a0)) & (off < 0.085))
        else:
            a2 = np.array(D[f"elbow{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
            ax2 = (a2 - a1) / np.linalg.norm(a2 - a1)
            t2 = (U - a1) @ ax2
            off2 = np.linalg.norm((U - a1) - np.outer(t2, ax2), axis=1)
            keep &= ~((t2 > (spec["sleeve"] - 1.0) * np.linalg.norm(a2 - a1)) & (off2 < 0.09))
    # (and every point of it outside the skin before it falls)
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    for i, x in enumerate(U):
        loc, nn, _, _ = treeA.find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if h < 0.008:
            U[i] = np.array(loc) + np.array(nn) * 0.008
    if os.environ.get("SEW_NOCUT"):
        keep[:] = True
    inside_frac(U, PA, "after the push")
    faces = [f for f in UF if keep[list(f)].all()]
    # (the largest piece only)
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in U]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.verts.ensure_lookup_table()
    seen, best = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        comp, stack = [], [v]
        seen.add(v.index)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        if len(comp) > len(best):
            best = comp
    keepset = {v.index for v in best}
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keepset], context="VERTS")
    m = bpy.data.meshes.new("cloth")
    bm.to_mesh(m)
    bm.free()
    return m


def loose_bottom(spec, PA, D):
    """A bottom's cloth before it falls: the hips' outline at each height (hollows bridged) from the waist down past
    the crotch, each leg's below it, out by the ease; one surface by a voxel union; cut at the waist and the hems."""
    e_waist, e_seat, e_thigh, e_knee, e_ankle = spec["ease"]
    on_arm = np.zeros(len(PA), dtype=bool)
    for S in "LR":
        on_arm |= armw[S] > 0.3
    th_z = joint("thighL")[2]
    kn_z = joint("kneeL")[2]
    an_z = joint("ankleL")[2]
    top_z = th_z + spec["waist"]
    hem_z = an_z + spec["hem"]
    # (the crotch: the lowest of the body's middle above the knees)
    mid = (np.abs(PA[:, 0]) < 0.012) & (PA[:, 2] > kn_z + 0.1) & (PA[:, 2] < th_z) & (legw["L"] + legw["R"] < 0.5)
    crotch_z = PA[mid, 2].min() if mid.any() else th_z - 0.12
    print(f"  waist {top_z:.3f}, crotch {crotch_z:.3f}, hems {hem_z:.3f}")
    NA = 64
    ang = 2 * math.pi * np.arange(NA) / NA
    dirs = np.stack([np.sin(ang), -np.cos(ang)], 1)

    def rings_of(mask, zs, ease):
        cs, rs = [], []
        for z in zs:
            m = mask & (np.abs(PA[:, 2] - z) < 0.015)
            pts = PA[m][:, :2]
            if len(pts) < 8:
                cs.append(cs[-1] if cs else np.zeros(2))
                rs.append(rs[-1] if rs else np.full(NA, 0.06))
                continue
            c = pts.mean(0)
            cs.append(c)
            rs.append(polar(hull2(pts), c, NA) + ease(z))
        cs, rs = np.array(cs), np.array(rs)
        raw = rs.copy()
        for _ in range(6):
            rs[1:-1] = (rs[:-2] + 2 * rs[1:-1] + rs[2:]) / 4
            cs[1:-1] = (cs[:-2] + 2 * cs[1:-1] + cs[2:]) / 4
            rs = (np.roll(rs, 1, 1) + 2 * rs + np.roll(rs, -1, 1)) / 4
        rs = np.maximum(rs, raw - 0.002)
        return [np.column_stack([c[None, :] + dirs * r[:, None], np.full(NA, z)]) for z, c, r in zip(zs, cs, rs, strict=True)]

    hips = ~on_arm & (PA[:, 2] < top_z + 0.06)
    # (the hips' hull on down past the crotch, round both thighs, its floor the crotch's seam: the legs' tubes, met
    # in the middle, made a web through the body there and the fall flung it)
    low_z = crotch_z - spec.get("rise_below", 0.085)
    zs = np.arange(low_z, top_z + 0.03, 0.012)
    parts = [tube_mesh(rings_of(hips, zs, lambda z: e_waist + (e_seat - e_waist) * smooth(top_z, crotch_z + 0.08, z)))]
    for S in "LR":
        side = (legw[S] > 0.5) & (PA[:, 0] * (1 if S == "L" else -1) > 0)
        zl = np.arange(an_z - 0.01, crotch_z + 0.06, 0.012)[::-1]

        def ease(z):
            if z > kn_z:
                return e_knee + (e_thigh - e_knee) * smooth(kn_z, crotch_z, z)
            return e_ankle + (e_knee - e_ankle) * smooth(an_z, kn_z, z)

        R = rings_of(side, zl, ease)
        # (on past the ankle as the ankle's ring, down to the hem and a little more: the foot left out)
        for z in np.arange(an_z - 0.022, hem_z - 0.03, -0.012):
            r = R[-1].copy()
            r[:, 2] = z
            R.append(r)
        parts.append(tube_mesh(R))
    allV, allF = [], []
    for V_, F_ in parts:
        o = len(allV)
        allV += V_
        allF += [tuple(i + o for i in f) for f in F_]
    m = bpy.data.meshes.new("shell")
    m.from_pydata(allV, [], allF)
    m.update()
    ob = bpy.data.objects.new("shell", m)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new("union", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0085
    # (the voxels' steps smoothed away: kept, they fell into the cloth as ripples across it a centimetre apart)
    sm_ = ob.modifiers.new("smooth", "SMOOTH")
    sm_.factor = 0.9
    sm_.iterations = int(os.environ.get("SEW_SMOOTH", "12"))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    U = np.array([v.co[:] for v in em.vertices])
    UF = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    keep = (U[:, 2] < top_z) & (U[:, 2] > hem_z)
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    zone = np.zeros(len(U), dtype=bool)
    for i, x in enumerate(U):
        if zone[i]:
            continue
        loc, nn, _, _ = treeA.find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if h < 0.006:
            U[i] = np.array(loc) + np.array(nn) * 0.006
    if os.environ.get("SEW_DIAG"):
        d = Vector((0.31, 0.17, 0.935)).normalized()
        ins = []
        for i, x in enumerate(U):
            if not keep[i]:
                continue
            o, n = Vector(tuple(map(float, x))), 0
            for _ in range(40):
                hit = treeA.ray_cast(o, d, 3.0)
                if hit[0] is None:
                    break
                n += 1
                o = hit[0] + d * 1e-5
            if n % 2:
                ins.append(x)
        ins = np.array(ins)
        print("DIAG8 inside after the push", len(ins), "of", int(keep.sum()), ins[:12].round(3) if len(ins) else "")
    faces = [f for f in UF if keep[list(f)].all()]
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in U]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    m = bpy.data.meshes.new("cloth")
    bm.to_mesh(m)
    bm.free()
    spec["_pin_z"] = top_z - 0.03
    spec["_crotch"] = crotch_z
    return m


# ── the fall ───────────────────────────────────────────────────────────────────────────────────────────
D_LAST = None


def simulate(spec, cloth_mesh, PA, frames=36, self_coll=False, to=None, lower=20, friction=8.0, hands=True):
    """Let the cloth fall onto the body (posed `PA`) under gravity (its collider the body, a few millimetres thick;
    `self_coll`: the cloth kept off itself too — where it's folded close, under the arms)."""
    sc = bpy.context.scene
    # (the body as it'll be dressed under it: from the waist down, a pair of trousers' thickness out — fallen on
    # bare hips, the trousers came through the tee's hem)
    nrm = np.zeros_like(PA)
    fn = np.cross(PA[TRI[:, 1]] - PA[TRI[:, 0]], PA[TRI[:, 2]] - PA[TRI[:, 0]])
    for c in range(3):
        np.add.at(nrm, TRI[:, c], fn)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    waist = hips_j[2] + 0.1
    under = spec.get("over_bottoms", 0.0 if spec.get("kind") == "bottom" else 0.02) * smooth(waist + 0.05, waist - 0.04, PA[:, 2]) * (np.maximum(armw["L"], armw["R"]) < 0.5)
    # (an outer garment's: the top under it too, all over the torso and arms — on the bare body, the tee came
    # through the coat's shoulders)
    over_top = spec.get("over_top", 0.0)
    if over_top:
        under = under + over_top * (BW[:, JN.index("head")] < 0.5) * (np.maximum(armw["L"], armw["R"]) < 0.5) + over_top * 0.7 * (np.maximum(armw["L"], armw["R"]) >= 0.5)
    if spec.get("pad"):
        # (a coat's shoulder pads: its shoulders set square on a padded line from the neck's foot out over the joint)
        for S_ in "LR":
            tip = np.array(D_LAST[f"shoulder{S_}"] @ np.r_[sh[S_], 1])[:3] if D_LAST is not None else sh[S_]
            d_ = np.linalg.norm(PA - (tip + np.array([0, 0, 0.03])), axis=1)
            under = under + spec["pad"] * smooth(0.11, 0.04, d_) * (PA[:, 2] > tip[2] - 0.04)
    PC = PA + nrm * under[:, None]
    tri = TRI
    if not hands:
        # (the hands left out: let down to the sides they hang at a top's hem, and pushed it out in flaps)
        hw = BW[:, [j for j, n in enumerate(JN) if n.startswith(("wrist", "fingers", "index", "thumb", "ring", "little"))]].sum(1)
        if spec.get("lower_no_forearm"):
            # (and a short sleeve's forearm: let down along a skirt's side it pinched the cloth into a fold and drew the
            # hem up there)
            hw = hw + BW[:, [j for j, n in enumerate(JN) if n.startswith(("elbow", "forearm"))]].sum(1)
        tri = TRI[~(hw > 0.5)[TRI].all(1)]
    PT = None
    if to is not None:
        # (the body moving to `to` over `lower` frames — the arms let down from the A pose to the sides — and the
        # cloth carried with it: the sleeves settle between the arms and the sides as cloth does)
        nt = np.zeros_like(to)
        ft = np.cross(to[TRI[:, 1]] - to[TRI[:, 0]], to[TRI[:, 2]] - to[TRI[:, 0]])
        for c in range(3):
            np.add.at(nt, TRI[:, c], ft)
        nt /= np.maximum(np.linalg.norm(nt, axis=1, keepdims=True), 1e-9)
        PT = to + nt * under[:, None]
    if "_crotch" in spec and os.environ.get("SEW_CROTCH_OUT"):
        # (a bottom's: the crotch left out — the body folds into itself there, and cloth between its folds was flung)
        cz = spec["_crotch"]
        zone = (np.abs(PA[:, 0]) < 0.045) & (PA[:, 2] > cz - 0.12) & (PA[:, 2] < cz + 0.03)
        tri = TRI[~zone[TRI].all(1)]
    bm_ = bpy.data.meshes.new("collider")
    bm_.from_pydata([tuple(map(float, p)) for p in PC], [], [tuple(map(int, t)) for t in tri])
    bm_.update()
    col = bpy.data.objects.new("collider", bm_)
    sc.collection.objects.link(col)
    if PT is not None:
        col.shape_key_add(name="Basis")
        kb = col.shape_key_add(name="to")
        kb.data.foreach_set("co", PT.astype(np.float32).ravel())
        kb.value = 0.0
        kb.keyframe_insert("value", frame=1)
        kb.value = 1.0
        kb.keyframe_insert("value", frame=lower)
    col.modifiers.new("col", "COLLISION")
    col.collision.thickness_outer = 0.004
    col.collision.cloth_friction = friction
    ob = bpy.data.objects.new("cloth", cloth_mesh)
    sc.collection.objects.link(ob)
    cm = ob.modifiers.new("cloth", "CLOTH")
    cs = cm.settings
    if "_pin_z" in spec and not os.environ.get("SEW_NOPIN"):
        # (a bottom held up by its waist, as a belt holds it: the band pinned, the rest let fall)
        vg = ob.vertex_groups.new(name="pin")
        vg.add([v.index for v in cloth_mesh.vertices if v.co.z > spec["_pin_z"]], 1.0, "REPLACE")
        cs.vertex_group_mass = "pin"
        cs.pin_stiffness = 1.0
    c = spec["cloth"]
    cs.quality = 12
    cs.mass = c["mass"]
    cs.tension_stiffness = c["tension"]
    cs.compression_stiffness = c["compression"]
    cs.shear_stiffness = c["shear"]
    cs.bending_stiffness = c["bending"]
    cs.air_damping = 2.0
    cm.collision_settings.distance_min = 0.003
    cm.collision_settings.collision_quality = 3
    cm.collision_settings.use_self_collision = self_coll
    cm.collision_settings.self_distance_min = 0.004
    cm.point_cache.frame_start = 1
    cm.point_cache.frame_end = frames
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    X = np.array([v.co[:] for v in em.vertices])
    F = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    sc.frame_set(1)
    bpy.data.objects.remove(ob)
    bpy.data.objects.remove(col)
    return X, F


# ── finishing ──────────────────────────────────────────────────────────────────────────────────────────
def thin(X, F, faces):
    """Fewer faces for the game (its budget): the fallen cloth collapsed to ~`faces` quads' worth, its shape and
    big folds kept."""
    m = bpy.data.meshes.new("thin")
    m.from_pydata([tuple(map(float, p)) for p in X], [], [tuple(map(int, f)) for f in F])
    m.update()
    ob = bpy.data.objects.new("thin", m)
    bpy.context.scene.collection.objects.link(ob)
    dm = ob.modifiers.new("d", "DECIMATE")
    dm.ratio = min(1.0, faces / max(len(F), 1))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    X2 = np.array([v.co[:] for v in em.vertices])
    F2 = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    return X2, F2



def boundary_loops(F):
    from collections import defaultdict

    cnt = defaultdict(int)
    for f in F:
        for i in range(len(f)):
            e = tuple(sorted((f[i], f[(i + 1) % len(f)])))
            cnt[e] += 1
    nxt = defaultdict(list)
    for (a, b), c in cnt.items():
        if c == 1:
            nxt[a].append(b)
            nxt[b].append(a)
    loops, seen = [], set()
    for s in list(nxt):
        if s in seen:
            continue
        loop = [s]
        seen.add(s)
        prev, cur = None, s
        while True:
            cand = [x for x in nxt[cur] if x != prev and x not in seen]
            if not cand:
                break
            prev, cur = cur, cand[0]
            seen.add(cur)
            loop.append(cur)
        if len(loop) > 8:
            loops.append(loop)
    return loops


LOOP_OF = []


def finish(spec, X, F):
    """The cloth relaxed a little and its edges finished as cloth is: each open edge a clean band of its own — a
    smooth curve, evenly spaced, lying just over the cloth's edge (its voxel-cut, thinned edge hidden under it) —
    a folded hem at the sleeves and the waist (its face over the cloth, the fold's thickness, the turn inside), and
    round the neck a rib band standing up off it."""
    X = X.copy()
    LOOP_OF.clear()
    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    for _ in range(2):
        X = np.array([0.5 * X[i] + 0.5 * X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
    loops = boundary_loops(F)
    # (the cloth next to each edge relaxed harder: a band lies over it)
    near = np.zeros(len(X), dtype=bool)
    for lp in loops:
        near[lp] = True
    for _ in range(2):
        for i in np.where(near)[0]:
            near[list(nb[i])] = True
    for _ in range(4):
        avg = np.array([X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
        X[near] = 0.4 * X[near] + 0.6 * avg[near]
    Vl, Fl = [tuple(p) for p in X], list(F)
    cloth_c = X.mean(0)
    nk_z = max(np.mean(X[lp][:, 2]) for lp in loops) if loops else 0
    # (the cloth's thickness at its edges: a coat's wool several millimetres — at a tee's it read as paper)
    T = spec.get("edge_thick", 0.0022)
    ctree = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])

    def surf_n(q):
        """the cloth's normal at q, out from the body"""
        h_ = ctree.find_nearest(Vector(tuple(map(float, q))))
        if h_[0] is None:
            return None
        nn_ = np.array(h_[1])
        sk_ = PTREE.find_nearest(Vector(tuple(map(float, q))))
        if sk_[0] is not None and nn_ @ (np.array(q) - np.array(sk_[0])) < 0:
            nn_ = -nn_
        return nn_

    for lp in loops:
        L0 = X[lp].copy()
        neck = abs(np.mean(L0[:, 2]) - nk_z) < 1e-6
        band = neck and spec.get("kind") == "bottom"
        facing = neck and spec.get("neck_band") == "facing"
        neck = neck and not band and not facing
        c0 = L0.mean(0)
        r0 = np.linalg.norm(L0 - c0, axis=1).mean()
        cuff = not neck and not band and not facing and r0 < 0.075 and "cuff" in spec
        if not neck and not band and not facing and r0 > 0.12 and "hem_level" in spec:
            # (a rib hem is level: a knit band pulls the hem straight round, its waves gone)
            L0[:, 2] = c0[2] + (L0[:, 2] - c0[2]) * spec["hem_level"]
        for _ in range(30):
            L0 = (np.roll(L0, 1, 0) + 2 * L0 + np.roll(L0, -1, 0)) / 4
        # (smoothing a closed edge shrinks it: grown back to its own size round its own middle — shrunk, the band
        # sat inside the cloth's edge and the edge showed round it in scallops)
        c1 = L0.mean(0)
        L0 = c0 + (L0 - c1) * (r0 / max(np.linalg.norm(L0 - c1, axis=1).mean(), 1e-9))
        # (evenly spaced along it, ~6 mm apart)
        seg = np.linalg.norm(np.roll(L0, -1, 0) - L0, axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        per = s[-1]
        n = max(24, int(per / 0.006))
        ts = np.linspace(0, per, n, endpoint=False)
        Lc = np.vstack([L0, L0[:1]])
        C = np.stack([np.interp(ts, s, Lc[:, k]) for k in range(3)], 1)
        ctr = C.mean(0)
        # (the edge's plane: its normal the band's way into the cloth — toward the cloth's middle)
        _, _, vt = np.linalg.svd(C - ctr)
        pn = vt[2]
        if (cloth_c - ctr) @ pn < 0:
            pn = -pn
        out = (C - ctr) - np.outer((C - ctr) @ pn, pn)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        pl = np.tile(pn, (len(C), 1))
        if spec.get("edge_local") and (neck or facing):
            # (a neckline's only: a short sleeve's underside lies on the side, and the side's normal taken for its
            # own set its band off it in a loop)
            # (each point's own frame — the cloth's normal there, and into the cloth across the edge — not the edge's
            # plane's: a scooped neckline isn't flat, and its facing stood off it in teeth at the shoulders)
            for k_ in range(len(C)):
                sn = surf_n(C[k_])
                if sn is None:
                    continue
                tg = C[(k_ + 1) % len(C)] - C[k_ - 1]
                tg /= max(np.linalg.norm(tg), 1e-9)
                q_ = np.cross(sn, tg)
                q_ /= max(np.linalg.norm(q_), 1e-9)
                if q_ @ pn < 0:
                    q_ = -q_
                out[k_], pl[k_] = sn, q_
            for _ in range(6):
                out = (np.roll(out, 1, 0) + 2 * out + np.roll(out, -1, 0)) / 4
                pl = (np.roll(pl, 1, 0) + 2 * pl + np.roll(pl, -1, 0)) / 4
            out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
            pl -= out * np.sum(pl * out, axis=1, keepdims=True)
            pl /= np.maximum(np.linalg.norm(pl, axis=1, keepdims=True), 1e-9)
        if not os.environ.get("SEW_NO_TRIM") and (not (neck or band or facing) or spec.get("edge_local")):
            # (hems and cuffs only: a V's edge isn't flat, its plane's normal points out of the chest, and pushed
            # along it the cloth by the lapels crumpled)
            # (the cloth's own edge kept inside its band: smoothed and levelled, the band ran straight while the cut
            # edge under it zigzagged out below it — a hem of hanging shards)
            ring, seen = list(lp), set(lp)
            for depth, keep in ((0, 0.004), (1, 0.007), (2, 0.010)):
                kc = KDTree(len(C))
                for k_, c_ in enumerate(C):
                    kc.insert(Vector(tuple(map(float, c_))), k_)
                kc.balance()
                for i in ring:
                    k_ = kc.find(Vector(tuple(map(float, X[i]))))[1]
                    d_ = (X[i] - C[k_]) @ pl[k_]
                    if d_ < keep:
                        # (along the cloth, not straight along the edge's normal: up a flared skirt that pulled the
                        # hem in under itself in a bubble)
                        # (a sleeve's straight along its axis: under the arm the nearest cloth is the side's, and
                        # projected on that the sleeve's hem was pulled off its band in a gap)
                        sn = surf_n(X[i]) if r0 > 0.09 else None
                        sv = pl[k_] if sn is None else pl[k_] - sn * (pl[k_] @ sn)
                        sv /= max(np.linalg.norm(sv), 1e-9)
                        X[i] = X[i] + sv * ((keep - d_) / max(sv @ pl[k_], 0.3))
                        Vl[i] = tuple(X[i])
                if os.environ.get("SEW_TRIMDIAG"):
                    print(f"TRIM loop n={len(lp)} neck={neck} facing={facing} depth={depth} ring={len(ring)} zC={C[:, 2].mean():.3f}")
                nxt = []
                for i in ring:
                    for j in nb[i]:
                        if j not in seen:
                            seen.add(j)
                            nxt.append(j)
                ring = nxt
        lift = 0.0016
        if neck:
            # (the rib: from a little down on the cloth, up off the neckline toward the neck, over and back inside)
            h = spec["rib"]
            up = -pl * 0.85 - out * 0.15
            up /= np.linalg.norm(up, axis=1, keepdims=True)
            rings = [C + out * lift + pl * 0.012, C + out * lift, C + out * lift + up * h,
                     C - out * T + up * h, C - out * T, C - out * T + pl * 0.008]
        else:
            # (a waistband: a hem as deep as the band, the cloth's thickness doubled)
            h = spec["band"] if band else spec["hem_fold"]
            Tk = spec.get("thick", T) if band else T
            Ce = C
            if cuff:
                # (a rib cuff gathers to the wrist: its edge drawn in round the arm, a funnel from the sleeve —
                # as wide as the sleeve, it stood off the wrist as a box)
                loc_ = PTREE.find_nearest(Vector(tuple(map(float, ctr))))
                wr = (loc_[3] if loc_[0] is not None else 0.03) + spec["cuff"]
                rr = np.linalg.norm(C - ctr, axis=1).mean()
                if rr > wr:
                    Ce = ctr + (C - ctr) * (wr / rr)
            rings = [C + out * lift + pl * h, Ce + out * lift, Ce + out * (lift * 0.5) - pl * 0.0012, Ce - out * Tk,
                     C - out * Tk + pl * h]
        idx_prev = None
        LOOP_OF.append((len(Vl), len(Vl) + n * len(rings), list(lp)))
        for r in rings:
            base = len(Vl)
            Vl += [tuple(p) for p in r]
            idx = list(range(base, base + n))
            if idx_prev is not None:
                for j in range(n):
                    j2 = (j + 1) % n
                    q = (idx_prev[j], idx_prev[j2], idx[j2], idx[j])
                    A_, B_, C_ = np.array(Vl[q[0]]), np.array(Vl[q[1]]), np.array(Vl[q[2]])
                    nrm_ = np.cross(B_ - A_, C_ - A_)
                    mid = (A_ + C_) / 2
                    if nrm_ @ (mid - ctr - pn * ((mid - ctr) @ pn)) < 0:
                        q = q[::-1]
                    Fl.append(q)
            idx_prev = idx
    return np.array(Vl), Fl



# ── back to the rest pose, weighted, shaped, coded, unwrapped ─────────────────────────────────────────
def to_rest(Xa, PA, D, sleeve=None):
    """Back to the rest pose by the inverse of the skinning of the skin under each point in the A pose (where the
    arms stand off the sides: each point's skin its own) — those weights its own too. The torso's cloth by the skin
    that isn't wholly the arm's (the shoulder's top is in)."""
    kd = KDTree(len(PA))
    for i, p in enumerate(PA):
        kd.insert(Vector(p), i)
    kd.balance()
    notarm = np.where(np.maximum(armw["L"], armw["R"]) < 0.9)[0]
    kdt = KDTree(len(notarm))
    for i in notarm:
        kdt.insert(Vector(PA[i]), int(i))
    kdt.balance()
    out = np.zeros_like(Xa)
    W = np.zeros((len(Xa), len(JN)))
    names = [pb_ for pb_ in JN]
    Dm = np.array([D[n] for n in names])
    for i, x in enumerate(Xa):
        hits = (kdt if sleeve is not None and not sleeve[i] else kd).find_n(Vector(x), 8)
        ww = np.array([1 / max(h[2], 2e-3) ** 2 for h in hits])
        w = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum()
        W[i] = w
        M = np.tensordot(w, Dm, axes=1)
        out[i] = (np.linalg.inv(M) @ np.r_[x, 1])[:3]
    return out, W


SLEEVE = None


def trunk_tree():
    """The rest body without its arms and hands: what the torso's cloth lies on (by the hip, the hand hanging at the
    side was the nearest skin, and the cloth was pushed off it in a flap the hand's shape)."""
    tri = [tuple(map(int, t)) for t in TRI if (np.maximum(armw["L"], armw["R"])[list(t)] < 0.5).all()]
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in P], tri)


def no_hands_tree():
    hw = BW[:, [j for j, n in enumerate(JN) if n.startswith(("wrist", "fingers"))]].sum(1)
    tri = [tuple(map(int, t)) for t in TRI if not (hw[list(t)] > 0.5).all()]
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in P], tri)


def arm_clear(X, XA, F, torso, spec):
    """The torso's cloth below the armpits after the arms were let down: its drape as it fell in the A pose (the
    arms sweeping down dragged the coat's sides out in a ledge at the waist), then kept off the arms and hands as
    they hang at rest — pressed in under them, as a coat's side lies under the arm (the hand was inside the side,
    the cloth through it). Only below the armpits: above, the cloth went with the shoulders."""
    X = X.copy()
    if not spec.get("arm_clear", True) or os.environ.get("SEW_NOARMCLEAR"):
        return X
    ease = spec.get("ease", (0.02, 0.02, 0.02))[2] + spec.get("edge_thick", 0.004)
    segs = []
    for S in "LR":
        b = rig.data.bones
        wr = np.array(b[f"wrist{S}"].head_local)
        tip = np.array(b[f"fingers3{S}"].tail_local) if f"fingers3{S}" in b else wr + (wr - el[S]) * 0.6
        for a0, a1, js, clear in ((sh[S], el[S], (f"shoulder{S}",), ease), (el[S], wr, (f"elbow{S}", f"forearm{S}"), ease),
                                  (wr, tip, (f"wrist{S}", f"fingers{S}", f"fingers2{S}", f"fingers3{S}"), 0.006)):
            w = BW[:, [JN.index(j) for j in js if j in JN]].sum(1)
            sk = P[w > 0.5]
            ax = a1 - a0
            t = np.clip((sk - a0) @ ax / (ax @ ax), 0, 1)
            r = np.percentile(np.linalg.norm(sk - (a0 + t[:, None] * ax), axis=1), 90) if len(sk) else 0.04
            segs.append((a0, a1, r + clear))
    arm_z = min(sh["L"][2], sh["R"][2])
    # (the sides only, where the arms came down: across the back its drape from the A pose made a crease over the hips)
    w = smooth(arm_z - 0.14, arm_z - 0.26, X[:, 2]) * torso * smooth(0.09, 0.15, np.abs(X[:, 0]))
    if spec.get("drape_hem_fade"):
        # (a skirt's hem keeps its settled fall: its drape from the A pose, unsettled there, curled the hem in under
        # itself in a bubble — the waist and hips take it, where the arms coming down left a ledge and saddlebags)
        hz = hips_j[2] + spec.get("hem", 0.0)
        w = w * smooth(hz + 0.04, hz + 0.2, X[:, 2])
    if spec.get("arm_drape", True):
        dX = (XA - X) * w[:, None]
        if spec.get("drape_hem_fade"):
            # (its width only: the A pose's side hung at another height, and the hem's band jogged up the sides)
            dX[:, 2] = 0
        X = X + dX
    # (not a flared skirt's: fallen in the A pose, unsettled, its hem curled in under itself in a bubble)
    moved = np.zeros(len(X), dtype=bool)
    # (nor a skirt's hem: the fingers hang at it, and pushed in there it was notched)
    lowest = hips_j[2] + spec.get("hem", 0.0) + 0.14 if spec.get("drape_hem_fade") else -9.0

    def push():
        for a0, a1, r in segs:
            ax = a1 - a0
            t = np.clip((X - a0) @ ax / (ax @ ax), 0, 1)
            q = a0 + t[:, None] * ax
            v = X - q
            dist = np.linalg.norm(v, axis=1)
            # (well under the armpit: at it, a short sleeve's seam was pushed in off the arm and opened in holes)
            hit = torso & (dist < r) & (X[:, 2] < arm_z - spec.get("arm_clear_below", 0.06)) & (X[:, 2] > lowest)
            if not hit.any():
                continue
            # (toward the body, across the arm's axis: the cloth goes under the arm, never round its outside)
            c = np.zeros_like(q[hit])
            c[:, 1] = q[hit][:, 1]
            u = c - q[hit]
            u -= np.outer(u @ ax / (ax @ ax), ax)
            u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
            X[hit] = q[hit] + u * r
            moved[hit] = True

    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    for _ in range(3):
        push()
        near = moved.copy()
        for _r in range(3):
            for i in np.where(near)[0]:
                near[list(nb[i])] = True
        near &= torso
        for _s in range(4):
            avg = np.array([X[list(nb[i])].mean(0) if nb[i] else X[i] for i in range(len(X))])
            X[near] = X[near] * 0.5 + avg[near] * 0.5
    push()
    # (never deeper than what's worn under it — the top's thickness, the trousers' allowance below the waist, the
    # cloth's own: pressed in by the arm to the bare skin, the tee and the jeans came through the coat's sides)
    tree = trunk_tree()
    waist = hips_j[2] + 0.1
    for i in np.where(moved | (w > 0))[0]:
        x = X[i]
        loc, nn, _, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        # (the tee's hem stands off the waist more than its body: a centimetre more there)
        floor = spec.get("over_top", 0.0) + spec.get("over_bottoms", 0.02) * smooth(waist + 0.05, waist - 0.04, x[2]) + 0.006 + 0.01 * smooth(waist - 0.12, waist - 0.02, x[2]) * smooth(waist + 0.16, waist + 0.06, x[2])
        h = (x - np.array(loc)) @ np.array(nn)
        if h < floor:
            X[i] = np.array(loc) + np.array(nn) * floor
    print(f"  arms let down: {int((w > 0.5).sum())} torso points to their drape, {int(moved.sum())} kept off the arms")
    return X


def over_bottoms(X, allow):
    """Cloth below the waist pushed out to the trousers' allowance off the rest body (its normal's way) — the
    trunk's and legs' skin, never the hands'."""
    if allow <= 0:
        return X
    tree = trunk_tree()
    waist = hips_j[2] + 0.1
    X = X.copy()
    for i, x in enumerate(X):
        a = allow * smooth(waist + 0.05, waist - 0.04, x[2])
        if a < 1e-4:
            continue
        loc, nn, _, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if -0.01 < h < a + 0.003:
            X[i] = x + np.array(nn) * (a + 0.003 - h)
    return X


def out_of_body(X, F, gap=0.0035, rounds=6, still=None):
    """Every cloth point inside the rest body (by the parity of its ray's crossings) moved out to the skin nearest it,
    `gap` off; the cloth relaxed a little between rounds so what moved doesn't crease."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI])
    trunk_tri = [tuple(map(int, t)) for t in TRI if (np.maximum(armw["L"], armw["R"])[list(t)] < 0.5).all()]
    trunk = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], trunk_tri)
    d = Vector((0.31, 0.17, 0.935)).normalized()

    def inside(x):
        o = Vector(tuple(map(float, x)))
        n = 0
        for _ in range(40):
            hit = tree.ray_cast(o, d, 3.0)
            if hit[0] is None:
                break
            n += 1
            o = hit[0] + d * 1e-5
        return n % 2 == 1

    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    X = X.copy()
    touched = np.zeros(len(X), dtype=bool)
    for r in range(rounds):
        moved = 0
        for i, x in enumerate(X):
            # (the torso's cloth onto the torso's own skin, not the arm lying against it)
            t_ = tree if SLEEVE is None or i >= len(SLEEVE) or SLEEVE[i] else trunk
            loc, nn, _, _ = t_.find_nearest(Vector(tuple(map(float, x))))
            if loc is None:
                continue
            h = (x - np.array(loc)) @ np.array(nn)
            if h < gap and (h > -0.004 or inside(x)):
                X[i] = np.array(loc) + np.array(nn) * gap
                moved += 1
                touched[i] = True
        if r < rounds - 1:
            # (relaxed — where it was moved and a ring round it the most: crushed under the arm it crumpled)
            near = touched.copy()
            for i in np.where(touched)[0]:
                near[list(nb[i])] = True
            k = np.where(near, 0.75, 0.25)
            if still is not None:
                # (an edge's band kept as it was built: relaxed, its fold's rings, a millimetre apart, crumpled)
                k = np.where(still, 0.0, k)
            k = k[:, None]
            avg = np.array([X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
            X = (1 - k) * X + k * avg
        print(f"  out of the body: round {r + 1}, {moved} points moved")
    return X


def nearest_of(Q, X):
    kd = KDTree(len(X))
    for i, p in enumerate(X):
        kd.insert(Vector(tuple(map(float, p))), i)
    kd.balance()
    return [kd.find(Vector(tuple(map(float, q))))[1] for q in Q]


def weights_rest(X):
    """Each cloth point's weights: the skin's under it (8 nearest at rest, by distance) — the torso's cloth the
    torso's skin's only (the sleeve's points and the edges' new ones by everything)."""
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(Vector(p), i)
    kd.balance()
    noarm = np.where(np.maximum(armw["L"], armw["R"]) < 0.5)[0]
    kdt = KDTree(len(noarm))
    for k, i in enumerate(noarm):
        kdt.insert(Vector(P[i]), int(i))
    kdt.balance()
    W = np.zeros((len(X), len(JN)))
    for i, x in enumerate(X):
        torso_pt = SLEEVE is not None and i < len(SLEEVE) and not SLEEVE[i]
        hits = (kdt if torso_pt else kd).find_n(Vector(x), 8)
        ww = np.array([1 / max(h[2], 2e-3) ** 2 for h in hits])
        W[i] = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum()
    return W


def seam_blend(W, F, sleeve, rings=4, iters=80):
    """The weights across the armhole's seam eased from the sleeve's to the torso's, as the skin's are round the
    shoulder: a band `rings` edges either side of it made harmonic (the band's edge held). Cut sharp at the seam,
    an arm raised took the sleeve up off the side and left the armpit open."""
    nb = [set() for _ in range(len(W))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    nb = [list(n) for n in nb]
    d = np.full(len(W), 10**6)
    front = [i for i in range(len(W)) if any(sleeve[j] != sleeve[i] for j in nb[i])]
    d[front] = 0
    for r in range(1, rings + 1):
        nxt = []
        for i in front:
            for j in nb[i]:
                if d[j] > r:
                    d[j] = r
                    nxt.append(j)
        front = nxt
    band = np.where(d < rings)[0]
    W = W.copy()
    if not len(band):
        return W
    for _ in range(iters):
        W[band] = np.array([W[nb[i]].mean(0) if nb[i] else W[i] for i in band])
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    print(f"  the armhole's weights eased over {len(band)} points")
    return W


def hidden_skin(X, F, cone=None, reach=None, n=64):
    """The body's points the garment hides from every eye: none of `n` rays out of the skin (within `cone`° of its
    normal) gets past the cloth within `reach`. What shows up a sleeve, under a hem, through a neckline is kept —
    and under the cloth, where nothing can see it, the skin can't come through the cloth in a pose."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    # (the body stops an eye as the cloth does: a ray from the inside of an arm went through the chest and out — no
    # eye is in there — and under a coat hardly any skin was hidden, the elbow coming through its sleeve in a run)
    flesh = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI]) if os.environ.get("SEW_HIDE_OLD") is None else None
    if reach is None:
        reach = 0.2 if flesh is None else 0.35
    # (no eye sees skin more than 60° off its face: from 75°, grazing rays got out up a sleeve to its end 6 cm off, and
    # the forearm there, kept, came through the sleeve as the wrist bent)
    if cone is None:
        cone = 75.0 if flesh is None else float(os.environ.get("SEW_HIDE_CONE", "60"))
    # (a few grazing rays may get out — straight down a sleeve's gap to its cuff, 20 cm off: no eye sees skin that
    # way; with none allowed the forearm under a coat's sleeve was all kept, and came through it)
    max_esc = int(os.environ.get("SEW_HIDE_ESC", "0" if flesh is None else "4"))
    N = np.array([v.normal[:] for v in me.vertices])
    k = np.arange(n) + 0.5
    z = 1 - k / n * (1 - math.cos(math.radians(cone)))
    r = np.sqrt(np.maximum(0, 1 - z * z))
    a = k * math.pi * (3 - math.sqrt(5))
    dirs = np.column_stack([r * np.cos(a), r * np.sin(a), z])
    hid = np.zeros(len(P), dtype=bool)
    # (never the hands or the head: by a coat's side the hand's own fingers and the coat stopped every ray, and the
    # hands were drawn with holes)
    # (the hand itself: the wrist's bone reaches up the forearm, and taken from 0.3 the forearm under a sleeve was kept
    # and came through it in a run)
    bare = (BW[:, [j for j, n_ in enumerate(JN) if n_.startswith(("fingers", "index", "thumb", "ring", "little", "middle", "pinky", "head", "eye", "ear", "jaw"))]].sum(1) > 0.3) | (BW[:, [j for j, n_ in enumerate(JN) if n_.startswith("wrist")]].sum(1) > 0.75)
    for i, (x, nn) in enumerate(zip(P, N)):
        if bare[i]:
            continue
        loc, _, _, dist = cloth.find_nearest(Vector(tuple(map(float, x))), 0.12)
        if loc is None:
            continue
        t1 = np.cross(nn, [0.0, 0.0, 1.0] if abs(nn[2]) < 0.9 else [1.0, 0.0, 0.0])
        t1 /= np.linalg.norm(t1)
        t2 = np.cross(nn, t1)
        # (from just off the skin: from 2 mm, where the cloth lies 2 mm off it — tight, where the skin comes through
        # first — the rays started outside it and all got out)
        o = Vector(tuple(map(float, x + nn * (0.0003 if flesh is not None else 0.002))))
        esc = 0
        for d in dirs:
            w = d[0] * t1 + d[1] * t2 + d[2] * nn
            wv = Vector(tuple(map(float, w)))
            if cloth.ray_cast(o, wv, reach)[0] is None and (flesh is None or flesh.ray_cast(o, wv, reach)[0] is None):
                esc += 1
                if esc > max_esc and not os.environ.get("SEW_DIAG"):
                    break
        hid[i] = esc <= max_esc
        if os.environ.get("SEW_DIAG") and abs(x[0]) < 0.02 and 1.25 < x[2] < 1.4:
            print("DIAG7", x.round(3), nn.round(2), "escapes", esc, "cloth at", round(dist, 3))
    if os.environ.get("SEW_HIDDIAG"):
        aw_ = np.maximum(armw["L"], armw["R"])
        near_ = np.array([cloth.find_nearest(Vector(tuple(map(float, x))), 0.12)[0] is not None for x in P])
        for nm_, m_ in (("arm", aw_ > 0.5), ("trunk", (aw_ < 0.5) & (P[:, 2] > hips_j[2]))):
            print(f"HIDDIAG {nm_}: near cloth {int((m_ & near_).sum())} of {int(m_.sum())}, hidden before erode {int((m_ & hid).sum())}")
        dist_ = np.array([(lambda h: h[3] if h[0] is not None else 1.0)(cloth.find_nearest(Vector(tuple(map(float, x))), 0.2)) for x in P])
        np.save(os.environ["SEW_HIDDIAG"], np.column_stack([P, hid, near_, dist_, N]))
        np.save(os.environ["SEW_HIDDIAG"] + ".cloth.npy", X)
        import pickle
        pickle.dump([tuple(map(int, f)) for f in F], open(os.environ["SEW_HIDDIAG"] + ".faces.pkl", "wb"))
    # (two rings in from where the eye gets in: at a neckline a head bowed showed the skin's holes under the rib)
    nb = [set() for _ in range(len(P))]
    for t in TRI:
        for k in range(3):
            nb[t[k]].update((t[(k + 1) % 3], t[k - 1]))
    if flesh is not None:
        # (a point the rays happened to get out of, ringed by hidden ones, hidden too — eroded round, each such speck
        # opened a hole in what's hidden two rings wide, and the elbow came through the sleeve there)
        # (only true specks — every neighbour hidden, or all but one: from 60%, it grew into a neckline's open edge
        # and the neck was drawn with holes in teeth along it)
        for _ in range(2):
            hid = np.array([h or (bool(nb[i]) and not bare[i] and sum(not hid[j] for j in nb[i]) <= 1) for i, h in enumerate(hid)])
    for _ in range(int(os.environ.get("SEW_ERODE", "2"))):
        hid = np.array([h and all(hid[j] for j in nb[i]) for i, h in enumerate(hid)])
    print(f"  the skin it hides: {hid.sum()} of {len(P)} points")
    return hid


def lifted_skin(X, F, spec):
    """(plan 134) The skin under the cloth round each armpit: (point, side 1 L / 2 R) — an arm's only inside its
    sleeve (hanging against the side at rest, the arm below a tee's sleeve met the torso's cloth and went too)."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    N = np.array([v.normal[:] for v in me.vertices])
    out = []
    for S, code in (("L", 1), ("R", 2)):
        pit = sh[S] + np.array([-0.03 if S == "L" else 0.03, 0.0, -0.09])
        a0, a1, a2 = sh[S], el[S], joint(f"wrist{S}")
        L1, L2 = np.linalg.norm(a1 - a0), np.linalg.norm(a2 - a1)
        t1 = (P0 - a0) @ ((a1 - a0) / L1)
        t2 = (P0 - a1) @ ((a2 - a1) / L2)
        along = np.where(t1 < L1, t1, L1 + t2)
        sl = spec.get("sleeve", 0.0)
        end = sl * L1 if sl <= 1 else L1 + (sl - 1) * L2
        # (short of the sleeve's end by as much as it slides up the arm raised: painted as cloth past it, the arm
        # showed a grey band below the sleeve)
        # (the layer is cloth, not paint: up to the sleeve's end, a centimetre short — a long sleeve's only to the
        # forearm's middle: down to the wrist, it showed past the cuff as a dark flap on the hand)
        short = 0.01 if sl <= 1 else 0.14
        arm_ok = (armw[S] < 0.5) | (along < end - short)
        near = np.where((np.linalg.norm(P0 - pit, axis=1) < (0.38 if sl <= 1 else 0.5)) & (np.sign(P0[:, 0]) == (1 if S == "L" else -1)) & arm_ok)[0]
        dpit = np.linalg.norm(P0 - pit, axis=1)
        # (never the neck or the head: a layer of cloth there read as a turtleneck)
        neckw = BW[:, [JN.index(n_) for n_ in ("neck", "head") if n_ in JN]].sum(1)
        for i in near:
            # (the armpit's hollow and the arm inside the sleeve always — at rest the hollow isn't under the
            # cloth along its normal, and with the arm up it showed in the cloth's slit)
            if neckw[i] > 0.3:
                continue
            # (the hollow's reach below the shoulder only: 17 cm from it reached the neck's foot on the woman, and in a
            # scooped neckline the layer there showed in dress-coloured teeth)
            if (dpit[i] < 0.17 and P0[i][2] < sh[S][2] - 0.03) or (armw[S][i] >= 0.5 and along[i] < end - short):
                out.append((i, code))
                continue
            if not spec.get("lift_torso", True):
                continue
            o = Vector(tuple(map(float, P0[i] + N[i] * 0.001)))
            if cloth.ray_cast(o, Vector(tuple(map(float, N[i]))), 0.09)[0] is not None:
                out.append((i, code))
    print(f"  the skin round the armpits let go with a raised arm: {len(out)} points")
    return np.array(out, dtype=int).reshape(-1, 2)


def tucked_skin(X, F, depth=0.007, rings=4):
    """How far in the skin under the cloth is drawn (m): the points whose normal meets the cloth within 6 cm, eased
    in over `rings` rings from the skin that's out in the open — a few millimetres the eye can't tell through an
    opening, and the skin doesn't come through the cloth where its skinning and the body's part in a pose."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    N = np.array([v.normal[:] for v in me.vertices])
    under = np.zeros(len(P), dtype=bool)
    for i, (x, nn) in enumerate(zip(P, N)):
        if cloth.ray_cast(Vector(tuple(map(float, x + nn * 0.001))), Vector(tuple(map(float, nn))), 0.06)[0] is not None:
            under[i] = True
    nb = [set() for _ in range(len(P))]
    for t in TRI:
        for k in range(3):
            nb[t[k]].update((t[(k + 1) % 3], t[k - 1]))
    d = np.where(under, 10**6, 0)
    front = list(np.where(~under)[0])
    for r in range(1, rings + 1):
        nxt = []
        for i in front:
            for j in nb[i]:
                if d[j] > r:
                    d[j] = r
                    nxt.append(j)
        front = nxt
    t = np.clip(d / rings, 0, 1)
    # (deeper under the armpits: with an arm raised, the cloth stretched across there cuts a couple of centimetres
    # inside the side, and the skin showed through it in a slit)
    deep = np.full(len(P), depth)
    for S in "LR":
        pit = sh[S] + np.array([-0.03 if S == "L" else 0.03, 0.0, -0.09])
        deep += 0.028 * smooth(0.2, 0.06, np.linalg.norm(P - pit, axis=1))
    amt = deep * t * t * (3 - 2 * t)
    print(f"  the skin it tucks in: {(amt > 0).sum()} points")
    return amt


def clear_skin(X, gap=0.002):
    trees = {False: trunk_tree(), True: no_hands_tree()}
    out = X.copy()
    for i, x in enumerate(X):
        sl = SLEEVE is None or i >= len(SLEEVE) or bool(SLEEVE[i])
        loc, nn, _, _ = trees[sl].find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if -0.03 < h < gap:
            out[i] = x + np.array(nn) * (gap - h)
    return out


def uv_round(X, spec=None):
    """UVs in metres as the game's garments: the torso u round it from the front (+ the wearer's left; the sides
    ±0.22, the back ±0.44), v its height; a sleeve u round the arm from under it, v along it."""
    UV = np.zeros((len(X), 2))
    c = np.array([0.0, (P[:, 1].max() + P[:, 1].min()) / 2])
    for i, x in enumerate(X):
        a = math.atan2(x[0] - c[0], -(x[1] - c[1]))
        UV[i] = (a / math.pi * 0.44, x[2])
    for S in "LR":
        a0, a1 = sh[S], el[S]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        t = (X - a0) @ ax
        rel = (X - a0) - np.outer(t, ax)
        off = np.linalg.norm(rel, axis=1)
        m = (t > 0.02) & (off < 0.09) & (np.sign(X[:, 0]) == (1 if S == "L" else -1))
        e1 = np.array([0, 0, -1.0]) - ax * (-ax[2])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        ang = np.arctan2(rel @ e2, rel @ e1)
        UV[m] = np.column_stack([ang * 0.05, -t])[m]
    if spec and spec.get("kind") == "bottom":
        # (a leg: u round it from its inside seam, v its height)
        for S, sx in (("L", 1), ("R", -1)):
            c = joint(f"knee{S}")
            m = (X[:, 2] < spec["_crotch"] + 0.02) & (np.sign(X[:, 0]) == sx)
            a = np.arctan2(-(X[:, 1] - c[1]), (X[:, 0] - c[0]) * -sx)
            # (0.22/π a radian: the shader's leg seams, every 0.22, fall on its inside and its outside)
            UV[m] = np.column_stack([a * (0.22 / math.pi), X[:, 2]])[m]
    return UV


def arm_up_pose(S):
    """The rig posed as the body's shoulder corrective is made (build_bs.py 5b): the arm 150° off its rest line, out to
    the side; with the body's own corrective on. Returns the posed skin, its normals and the bones' deformations."""
    sx = 1 if S == "L" else -1
    up = el[S] - sh[S]
    up = up / np.linalg.norm(up)
    tw = np.array([sx, 0, 0.2]) - up * (np.array([sx, 0, 0.2]) @ up)
    tw /= np.linalg.norm(tw)
    a = math.radians(150)
    target = up * math.cos(a) + tw * math.sin(a)
    rest_pose()
    pb = rig.pose.bones[f"shoulder{S}"]
    q = Vector(tuple(map(float, up))).rotation_difference(Vector(tuple(map(float, target))))
    R = Matrix.Translation(Vector(sh[S])) @ q.to_matrix().to_4x4() @ Matrix.Translation(Vector(-sh[S]))
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
    keys = me.shape_keys.key_blocks if me.shape_keys else None
    ck = keys.get(f"cShoulder{S}") if keys else None
    if ck is not None:
        ck.value = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    m = ev.to_mesh()
    PU = np.array([v.co[:] for v in m.vertices])
    NU = np.array([v.normal[:] for v in m.vertices])
    ev.to_mesh_clear()
    Dp = {b_.name: np.array(b_.matrix @ rig.data.bones[b_.name].matrix_local.inverted()) for b_ in rig.pose.bones}
    if ck is not None:
        ck.value = 0.0
    rest_pose()
    return PU, NU, Dp


def wrapped(S, Xr, F, W):
    """(plan 134) The garment's own `cShoulder{S}`: with the arm raised, skinning alone pulls whatever stands off the
    skin toward the bones where it blends them (a centimetre of ease at the armpit shrinks to a few millimetres, and
    the cloth sank into the body there). Each cloth point put back where it stood off the skin under it — the skin's
    place and turn in that pose, the same distance out — and that, back through its own skinning, is the shape."""
    PU, NU, Dp = arm_up_pose(S)
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI])
    N0 = np.array([v.normal[:] for v in me.vertices])
    Dm = np.array([Dp[n] for n in JN])
    out = np.zeros_like(Xr)
    for i, x in enumerate(Xr):
        loc, nn, fi, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        t = TRI[fi]
        A, B, C = P[t[0]], P[t[1]], P[t[2]]
        v0, v1, v2 = B - A, C - A, np.array(loc) - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-14:
            continue
        bv = (d11 * d20 - d01 * d21) / den
        bw = (d00 * d21 - d01 * d20) / den
        bu = 1 - bv - bw
        bar = np.array([bu, bv, bw])
        n0 = (bar[:, None] * N0[t]).sum(0)
        n0 /= max(np.linalg.norm(n0), 1e-9)
        n1 = (bar[:, None] * NU[t]).sum(0)
        n1 /= max(np.linalg.norm(n1), 1e-9)
        s1 = (bar[:, None] * PU[t]).sum(0)
        o = x - np.array(loc)
        h = o @ n0
        tang = o - h * n0
        rq = Vector(tuple(map(float, n0))).rotation_difference(Vector(tuple(map(float, n1))))
        goal = s1 + h * n1 + np.array(rq @ Vector(tuple(map(float, tang))))
        M = np.tensordot(W[i], Dm, axes=1)
        now = (M @ np.r_[x, 1])[:3]
        u_, sv, vt = np.linalg.svd(M[:3, :3])
        inv = vt.T @ np.diag(sv / (sv * sv + 0.02)) @ u_.T
        out[i] = inv @ (goal - now)
    nb = [set() for _ in range(len(Xr))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    nb = [list(x) for x in nb]
    for _ in range(3):
        out = 0.5 * out + 0.5 * np.array([out[x].mean(0) if x else out[i] for i, x in enumerate(nb)])
    n_ = np.linalg.norm(out, axis=1, keepdims=True)
    out *= np.minimum(1, 0.06 / np.maximum(n_, 1e-9))
    print(f"  cShoulder{S} (wrapped): up to {n_.max() * 100:.1f} cm, median {np.median(n_) * 100:.2f}")
    return out


def raised(spec, S, Xr, F, W, band=None):
    """(plan 134) The garment's shoulder corrective, `cShoulder{S}`, as the body's (build_bs.py 5b: the arm 150° up
    off its rest line, out to the side). The cloth skinned to the rig (an armature under the cloth) and simulated as
    the arm rises over 22 frames and settles, held softly to its skinned place (the hems' bands wholly) so it only
    corrects what skinning gets wrong: the sleeve riding on the shoulder, the armpit closed, the hem drawn up. Back
    through the skinning in that pose, smoothed and capped: at full weight the game shows the simulated cloth."""
    sc = bpy.context.scene
    sx = 1 if S == "L" else -1
    up = el[S] - sh[S]
    up = up / np.linalg.norm(up)
    tw = np.array([sx, 0, 0.2]) - up * (np.array([sx, 0, 0.2]) @ up)
    tw /= np.linalg.norm(tw)
    a = math.radians(150)
    target = up * math.cos(a) + tw * math.sin(a)
    rest_pose()
    pb = rig.pose.bones[f"shoulder{S}"]
    pb.rotation_mode = "QUATERNION"
    q = Vector(tuple(map(float, up))).rotation_difference(Vector(tuple(map(float, target))))
    R = Matrix.Translation(Vector(sh[S])) @ q.to_matrix().to_4x4() @ Matrix.Translation(Vector(-sh[S]))
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
    q_up = pb.rotation_quaternion.copy()
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.keyframe_insert("rotation_quaternion", frame=1)
    pb.rotation_quaternion = q_up
    pb.keyframe_insert("rotation_quaternion", frame=22)
    keys = me.shape_keys.key_blocks if me.shape_keys else None
    ck = keys.get(f"cShoulder{S}") if keys else None
    if ck is not None:
        ck.value = 0.0
        ck.keyframe_insert("value", frame=1)
        ck.value = 1.0
        ck.keyframe_insert("value", frame=22)
    colm = body.modifiers.new("sewcol", "COLLISION")
    body.collision.thickness_outer = 0.004
    body.collision.cloth_friction = 6.0
    mm = bpy.data.meshes.new("raise")
    mm.from_pydata([tuple(map(float, p)) for p in Xr], [], [tuple(map(int, f)) for f in F])
    mm.update()
    ob = bpy.data.objects.new("raise", mm)
    sc.collection.objects.link(ob)
    for n in JN:
        ob.vertex_groups.new(name=n)
    for vi in range(len(Xr)):
        for j in np.argsort(-W[vi])[:4]:
            if W[vi, j] > 1e-4:
                ob.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
    goal = ob.vertex_groups.new(name="goal")
    soft = float(os.environ.get("SEW_RAISE_HOLD", "0.35"))
    for vi in range(len(Xr)):
        goal.add([vi], 1.0 if band is not None and band[vi] else soft, "REPLACE")
    am = ob.modifiers.new("rig", "ARMATURE")
    am.object = rig
    cm = ob.modifiers.new("cloth", "CLOTH")
    cs = cm.settings
    c = spec["cloth"]
    cs.quality = 10
    cs.mass = c["mass"]
    cs.tension_stiffness = c["tension"]
    cs.compression_stiffness = c["compression"]
    cs.shear_stiffness = c["shear"]
    cs.bending_stiffness = c["bending"]
    cs.air_damping = 2.0
    cs.vertex_group_mass = "goal"
    cs.pin_stiffness = float(os.environ.get("SEW_RAISE_PIN", "0.4"))
    cm.collision_settings.distance_min = 0.003
    cm.collision_settings.collision_quality = 3
    frames = int(os.environ.get("SEW_RAISE_FRAMES", "40"))
    cm.point_cache.frame_start = 1
    cm.point_cache.frame_end = frames
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    Xu = np.array([v.co[:] for v in em.vertices])
    ob.evaluated_get(dg).to_mesh_clear()
    Dp = {b_.name: np.array(b_.matrix @ rig.data.bones[b_.name].matrix_local.inverted()) for b_ in rig.pose.bones}
    # (clean up: the keys, the collider, the cloth; the rest pose back)
    sc.frame_set(1)
    rig.animation_data_clear()
    if me.shape_keys and me.shape_keys.animation_data:
        me.shape_keys.animation_data_clear()
    if ck is not None:
        ck.value = 0.0
    body.modifiers.remove(colm)
    bpy.data.objects.remove(ob)
    rest_pose()
    if len(Xu) != len(Xr):
        print(f"  cShoulder{S}: the cloth came back changed, left out")
        return None
    Dm = np.array([Dp[n] for n in JN])
    out = np.zeros_like(Xr)
    for i in range(len(Xr)):
        M = np.tensordot(W[i], Dm, axes=1)
        out[i] = (np.linalg.inv(M) @ np.r_[Xu[i], 1])[:3] - Xr[i]
    # (smoothed over the cloth: a corrective that's a few sharp moves is right in its own pose only)
    nb = [set() for _ in range(len(Xr))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    nb = [list(x) for x in nb]
    for _ in range(int(os.environ.get("SEW_RAISE_SMOOTH", "6"))):
        out = 0.5 * out + 0.5 * np.array([out[x].mean(0) if x else out[i] for i, x in enumerate(nb)])
    n_ = np.linalg.norm(out, axis=1, keepdims=True)
    out *= np.minimum(1, 0.08 / np.maximum(n_, 1e-9))
    print(f"  cShoulder{S}: up to {n_.max() * 100:.1f} cm, median {np.median(n_) * 100:.1f}")
    return out


def coat_front(spec, Xr, F, W, sleeve):
    """(plan 134) A coat's make, laid on its cloth after it has fallen (as a hood's): the front's overlapping edge
    from the V's foot to the hem — a strip the cloth's thickness proud, a step at its edge — four buttons down it,
    lapels folded back along the V widening to the collar, and a turned-down collar round the back of the neck.
    Each a thin shell standing off the cloth; weighted as the cloth under it."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    depth, half = spec["vee"]
    z_foot = nk[2] - spec["neck"] - depth
    z_hem = hips_j[2] + spec["hem"] + 0.03
    V_, F_ = [], []

    def on(x, z, off, toward=(0, -1.0, 0)):
        """the cloth's surface seen from `toward` at (x, z), `off` out along its normal"""
        d = np.array(toward)
        hit = tree.ray_cast(Vector((x, 0.6 * d[1], z)), Vector(tuple(map(float, -d))), 1.5)
        if hit[0] is None or (d[1] < 0 and hit[0][1] > nk[1] + 0.02):
            return None
        n = np.array(hit[1])
        if n @ d < 0:
            n = -n
        return np.array(hit[0]) + n * off, n

    def strip(rows):
        """quads between consecutive rows (lists of points of the same length)"""
        base = len(V_)
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k in range(m - 1):
                a = base + i * m + k
                F_.append((a, a + 1, a + m + 1, a + m))

    # (the front edge: a strip 3.5 cm wide right of the middle, its edge a step down to the cloth)
    zs = np.linspace(z_foot + 0.01, z_hem, 28)
    rows = []
    for z in zs:
        r = []
        for x, off in ((0.008, 0.0005), (0.008, 0.0065), (-0.006, 0.0072), (-0.045, 0.006)):
            q = on(x, z, off)
            if q is None:
                break
            r.append(q[0])
        if len(r) == 4:
            rows.append(r)
    if len(rows) > 2:
        strip(rows)
    # (four buttons down it: low cylinders)
    for k in range(4):
        z = z_foot - 0.05 - k * (z_foot - 0.05 - (hips_j[2] + 0.02)) / 3
        q = on(-0.016, z, 0.0072)
        if q is None:
            continue
        c, n = q
        t1 = np.cross(n, [0, 0, 1.0])
        t1 /= max(np.linalg.norm(t1), 1e-9)
        t2 = np.cross(n, t1)
        ring0 = [c + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.012 for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
        ring1 = [p + n * 0.005 for p in ring0]
        Vb, Fb = tube_mesh(np.array([ring0, ring1]), cap=True)
        o = len(V_)
        V_.extend(Vb)
        F_.extend(tuple(i + o for i in f) for f in Fb)
    # (the lapels: along each side of the V — its edge the neckline's own points, from the cloth — folded back,
    # widening to 7 cm at the collar, laid outward along the cloth from the edge)
    neck_loop = None
    for a0_, a1_, lp in LOOP_OF:
        L = Xr[lp]
        if np.linalg.norm(L[:, :2] - nk[:2], axis=1).mean() < 0.16 and (neck_loop is None or L[:, 2].mean() > Xr[neck_loop][:, 2].mean()):
            neck_loop = lp
    if neck_loop is not None:
        L = Xr[neck_loop]
        for sx in (1, -1):
            sel = [i for i, p in enumerate(L) if p[1] < nk[1] - 0.02 and p[0] * sx > 0.002 and p[2] < nk[2] - spec["neck"] - 0.012]
            pts = sorted((L[i] for i in sel), key=lambda p: p[2])
            if len(pts) < 4:
                continue
            # (resampled evenly up the edge)
            pts = np.array(pts)
            seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            ts = np.linspace(0, seg[-1], 16)
            E = np.stack([np.interp(ts, seg, pts[:, k]) for k in range(3)], 1)
            # (its edge a clean line: the neckline as fallen is wavy, and the lapel along it scalloped)
            for _ in range(20):
                E[1:-1] = (E[:-2] + 2 * E[1:-1] + E[2:]) / 4
            rows = []
            for k, e in enumerate(E):
                t = k / (len(E) - 1)
                # (widest a little under the collar, narrowing into it: full width at the top it reached over the
                # shoulders' tops and stood there in black spikes)
                w = (0.012 + 0.058 * min(t / 0.8, 1.0) ** 1.3) * (1 - 0.35 * float(smooth(0.8, 1.0, t)))
                loc, n, _, _ = tree.find_nearest(Vector(tuple(map(float, e))))
                n = np.array(n)
                if n[1] > 0:
                    n = -n
                out = np.array([sx, 0, 0.0]) - n * (n @ np.array([sx, 0, 0.0]))
                out /= max(np.linalg.norm(out), 1e-9)
                far = tree.find_nearest(Vector(tuple(map(float, e + out * w))))
                if far[0] is None:
                    continue
                fn = np.array(far[1])
                if fn[1] > 0:
                    fn = -fn
                fp = np.array(far[0])
                if np.linalg.norm(fp - (e + out * w)) > 0.015:
                    continue
                # (rolled: standing off the coat along its fold, its outer edge a step down — flat, it didn't read)
                # (its fold over the V's own edge by 7 mm: the cut edge zigzags, and beside the lapel it showed in steps)
                ei = e - out * 0.007
                rows.append([ei + n * 0.001, ei + n * 0.011, fp + fn * 0.008, fp + fn * 0.002 + out * 0.003])
            print(f"  lapel {sx}: {len(rows)} rows")
            if len(rows) > 2 and not os.environ.get("SEW_NO_LAPEL"):
                strip(rows)
    # (the collar: round the back of the neck, from one lapel's top to the other's, up 2 cm and turned down over)
    rows = []
    # (round the neck at its own opening: rays from outside grazed the shoulders' tops and caught there, and the
    # collar's points stood out over the shoulders in spikes)
    r_nk = float(np.median(np.linalg.norm(Xr[neck_loop][:, :2] - nk[:2], axis=1))) if neck_loop is not None else 0.075
    for f in np.linspace(-math.radians(150), math.radians(150), 31):
        d = np.array([math.sin(f), math.cos(f), 0.0])
        z = nk[2] - spec["neck"] + 0.005 - 0.02 * (1 - math.cos(f / 2) ** 2)
        hit = tree.find_nearest(Vector(tuple(map(float, nk + d * r_nk + np.array([0, 0, z - nk[2]])))))
        if hit[0] is None:
            continue
        p0 = np.array(hit[0])
        p0[2] = min(p0[2], z + 0.01)
        # (lower toward its ends, laid into the lapels' tops: standing full height there it rose in points by the
        # throat)
        hgt = 1.0 - 0.6 * smooth(math.radians(105), math.radians(150), abs(f))
        # (its turned-down fall laid on the coat's own surface: out level from the neck, over the shoulders' slope it
        # stood off them in a fin)
        def onto(q, off):
            h_ = tree.find_nearest(Vector(tuple(map(float, q))))
            if h_[0] is None:
                return q
            nn_ = np.array(h_[1])
            if nn_ @ d < 0 and nn_[2] < 0.5:
                nn_ = -nn_
            return np.array(h_[0]) + nn_ * off
        rows.append([p0 + d * 0.002 + np.array([0, 0, 0.022 * hgt]), p0 + d * 0.012 + np.array([0, 0, 0.026 * hgt]),
                     onto(p0 + d * 0.024, 0.007), onto(p0 + d * 0.034 - np.array([0, 0, 0.012]), 0.003)])
    if len(rows) > 2:
        cols = list(zip(*rows, strict=True))
        strip([list(c) for c in cols])
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  coat's front, lapels, collar, buttons: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def hood(spec, Xr, F, W, sleeve):
    """(plan 134) A hood down, laid on the cloth after it has fallen (fallen with it, a hood flattened to nothing on
    the back): a soft horseshoe round the back of the neck — a deep pouch on the upper back at the middle, thinning
    to its two ends at the front of the neckline — standing on the cloth, weighted as the cloth under it."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    f0 = math.radians(spec.get("hood_reach", 150))
    rings = []
    nq = 28
    for f in np.linspace(-f0, f0, 47):
        w = math.cos(f / 2) ** 2
        d = np.array([math.sin(f), math.cos(f), 0.0])
        zc = nk[2] - 0.03 - 0.06 * w
        hit = tree.ray_cast(Vector(tuple(map(float, nk + d * 0.4 + np.array([0, 0, zc - nk[2]])))), Vector(tuple(map(float, -d))), 0.6)
        if hit[0] is None:
            continue
        # (beside photographs of a hood down: thin at its ends over the shoulders, a deep bag down the back drawn to a
        # point at the middle — a tube round the neck read as a float — its seam down the middle a crease, and its top
        # low over the shoulders: standing tall at its sides it read from the front as ears)
        w3 = w ** 3
        a_ = (0.01 + 0.028 * w) * (1 - 0.3 * math.exp(-((f / 0.1) ** 2)))
        b_lo, b_hi = 0.022 + 0.14 * w3, 0.01 + 0.045 * w ** 4
        c = np.array(hit[0]) + d * (a_ * 0.75)
        ring = []
        for q in np.linspace(0, 2 * math.pi, nq, endpoint=False):
            sq, cq = math.sin(q), math.cos(q)
            lo = sq < 0
            # (its lower half pointed: drawn down to its tip rather than round)
            z = (b_hi * sq) if not lo else (-b_lo * abs(sq) ** 0.7)
            r_ = a_ * cq * (1.0 if lo else 0.8) * (1 - 0.35 * (abs(sq) if lo else 0))
            ring.append(c + d * r_ + np.array([0, 0, 1.0]) * z)
        rings.append(ring)
    if len(rings) < 4:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    V_, F_ = tube_mesh(np.array(rings), cap=True)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  hood: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def cords(spec, Xr, F, W, sleeve):
    """(plan 134) A hoodie's drawstrings: two cords out of the hood's ends at the front of the neckline, hanging down
    the chest a hand's length, a metal tip at each end — round tubes laid on the cloth, weighted as the cloth there."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    Xr, F = list(map(tuple, Xr)), list(F)
    n0 = len(Xr)
    nk = neck_j
    L, r0, nr = spec.get("cord_len", 0.24), 0.0028, 8
    for sx in (1, -1):
        rings = []
        for k, t in enumerate(np.linspace(0, 1, 26)):
            z = nk[2] - 0.045 - L * t
            x = sx * (0.032 + 0.006 * t)
            ray = tree.ray_cast(Vector((x, -0.5, z)), Vector((0, 1, 0)), 1.0)
            if ray[0] is None:
                continue
            c = np.array(ray[0]) + np.array([0, -1.0, 0]) * (r0 + 0.0015)
            r = r0 * (1.2 if t > 0.92 else 1.0)
            rings.append([c + np.array([math.cos(q), 0.6 * math.sin(q), 0]) * r for q in np.linspace(0, 2 * math.pi, nr, endpoint=False)])
        if len(rings) < 3:
            continue
        base = len(Xr)
        for rg in rings:
            Xr += [tuple(map(float, p)) for p in rg]
        R = len(rings)
        for i in range(R - 1):
            for k in range(nr):
                k2 = (k + 1) % nr
                F.append((base + i * nr + k, base + (i + 1) * nr + k, base + (i + 1) * nr + k2, base + i * nr + k2))
        c = base + R * nr
        Xr.append(tuple(map(float, np.mean(rings[-1], 0) - np.array([0, 0, 0.002]))))
        for k in range(nr):
            F.append((base + (R - 1) * nr + k, c, base + (R - 1) * nr + (k + 1) % nr))
    Xr = np.array(Xr)
    if len(Xr) > n0:
        src = nearest_of(Xr[n0:], Xr[:n0])
        W = np.r_[W, W[src]]
        sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  cords: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


CLOTH_MAIN = None


BAND_SRC = None
PROXY_SRC = None


def write_cloth(name, spec, Xr, W, sleeve, o=None):
    """(plan 135) The garment's live cloth for Jolt: its main cloth (no bands) thinned to a proxy of ~1.2k points,
    each with the skin's weights (4 joints), how far it may swing off its skinned place (none at the collar and the
    shoulders, worn; centimetres at the hem and a sleeve's end), its faces — in the glTF's frame (x, z, -y).
    Written beside the garment as NAME.cloth.json; the game rides the drawn garment on it."""
    import json

    n0, Fm = CLOTH_MAIN
    Xm = Xr[:n0]
    # (thinned in the A pose, where a sleeve and the side are apart — each proxy point then the main cloth's point
    # nearest it there, and that point's place at rest: matched at rest, a sleeve's underside lying on the side took
    # the side's weights, and a raised arm tore the sleeve open)
    XA = globals().get("XA_LAST")
    if XA is not None and len(XA) >= n0:
        XpA, Fp = thin(XA[:n0], [f for f in Fm if max(f) < n0], spec.get("cloth_faces", 2400))
        srcA = nearest_of(XpA, XA[:n0])
        Xp = Xm[srcA]
    else:
        Xp, Fp = thin(Xm, [f for f in Fm if max(f) < n0], spec.get("cloth_faces", 2400))
        srcA = None
    # (its edges smoothed along themselves, kept to their size: thinned, a rim zigzags, and the bands riding it with it)
    Xp = Xp.copy()
    for lp in boundary_loops(Fp):
        L0 = Xp[lp].copy()
        c0 = L0.mean(0)
        r0 = np.linalg.norm(L0 - c0, axis=1).mean()
        for _ in range(12):
            L0 = (np.roll(L0, 1, 0) + 2 * L0 + np.roll(L0, -1, 0)) / 4
        c1 = L0.mean(0)
        Xp[lp] = c0 + (L0 - c1) * (r0 / max(np.linalg.norm(L0 - c1, axis=1).mean(), 1e-9))
    # (triangles only)
    T = []
    for f in Fp:
        for k in range(1, len(f) - 1):
            T.append((f[0], f[k], f[k + 1]))
    src = srcA if srcA is not None else nearest_of(Xp, Xm)
    Wp = W[:n0][src]
    slv = np.array([bool(sleeve[j]) if sleeve is not None and j < len(sleeve) else False for j in src])
    sz = max(sh["L"][2], sh["R"][2])
    hang = np.zeros(len(Xp))
    for i, x in enumerate(Xp):
        if slv[i]:
            S = "L" if x[0] > 0 else "R"
            ax = (el[S] - sh[S]) / np.linalg.norm(el[S] - sh[S])
            t = (x - sh[S]) @ ax
            hang[i] = spec.get("swing_sleeve", 0.025) * smooth(0.02, 0.14, t)
            if spec.get("sleeve", 0) > 1:
                # (a long sleeve's cuff held to the wrist, as a rib cuff is: let swing, it opened like a bell)
                a2 = joint(f"wrist{S}")
                hang[i] *= smooth(0.03, 0.11, np.linalg.norm(x - a2))
        else:
            hang[i] = spec.get("swing_hem", 0.04) * smooth(sz - 0.06, hips_j[2] + spec.get("hem", 0.0), x[2])
        # (slack round the armpits: a raised arm pulls the cloth across them — held to its skinned place there, it
        # stretched open; free to swing several centimetres it lies on the body's capsules)
        for S_ in "LR":
            pit = sh[S_] + np.array([-0.03 if S_ == "L" else 0.03, 0.0, -0.09])
            hang[i] = max(hang[i], spec.get("swing_pit", 0.07) * smooth(0.16, 0.06, np.linalg.norm(x - pit)))
    joints, rows = [], []
    for i in range(len(Xp)):
        top = np.argsort(-Wp[i])[:4]
        ww = Wp[i][top]
        ww = ww / max(ww.sum(), 1e-9)
        row = []
        for j, w in zip(top, ww, strict=True):
            if w < 1e-3:
                continue
            nmj = JN[j]
            if nmj not in joints:
                joints.append(nmj)
            row += [joints.index(nmj), round(float(w), 4)]
        rows.append(row)
    gl = np.column_stack([Xp[:, 0], Xp[:, 2], -Xp[:, 1]])
    out = {
        "joints": joints,
        "v": [round(float(c), 5) for c in gl.ravel()],
        "f": [int(i) for t in T for i in t],
        "w": rows,
        "swing": [round(float(h), 4) for h in hang],
        # (its cloth's own physics in the game: plan 135, cloth-live.ts Phys)
        "phys": spec.get("phys", {}),
        "slv": [int(v) for v in slv],
        # (what's worn under it, thick: an outer's body as the cloth lies on it is the top's — over the bare body the
        # coat sank into the tee's back in a run)
        "under": round(float(spec.get("over_top", 0.0)), 4),
        # (how far behind its skinned place each point may go: none below the waist — the trousers there, a swung
        # hem went into them — a few millimetres elsewhere)
        "back": [round(float(spec.get("back_stop", 0.006) * smooth(hips_j[2] + 0.06, hips_j[2] + 0.14, x[2])), 4) for x in Xp],
    }
    global PROXY_SRC
    PROXY_SRC = src
    if o is not None:
        embed_cloth(o, Xr, Xm, Xp, T, n0, np.array(sleeve, dtype=bool) if sleeve is not None else None)
    path = os.path.join(OUT, f"{name}.cloth.json")
    with open(path, "w") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print(f"  live cloth: {len(Xp)} points, {len(T)} triangles, {len(joints)} joints -> {path}")


def embed_cloth(o, Xr, Xm, Xp, T, n0, sleeve_of=None):
    """(plan 135) Each drawn point's place on the live cloth, as attributes the game reads (`_cloth`: the proxy's
    triangle, two barycentrics; `_clotho`: the distance off it along its points' blended normals) — the triangle
    found in the A pose, where a sleeve and the side are apart (at rest a sleeve's hem lies on the side, and riding the
    side's triangles it was torn open by a raised arm); a band's point its own edge's; the rest's places at rest."""
    XA = globals().get("XA_LAST")
    Tn = np.array(T)
    # (the proxy's points in the A pose: the main cloth's nearest to each)
    srcp = PROXY_SRC if PROXY_SRC is not None else nearest_of(Xp, Xm)
    XpA = XA[srcp] if XA is not None and len(XA) >= n0 else Xp
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in XpA], [tuple(map(int, t)) for t in Tn])
    treeR = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xp], [tuple(map(int, t)) for t in Tn])
    # (its points' normals at rest, area-weighted)
    VN = np.zeros_like(Xp)
    fn = np.cross(Xp[Tn[:, 1]] - Xp[Tn[:, 0]], Xp[Tn[:, 2]] - Xp[Tn[:, 0]])
    for c in range(3):
        np.add.at(VN, Tn[:, c], fn)
    VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-12)
    bsrc = globals().get("BAND_SRC")
    tri_of = np.zeros(len(Xr), dtype=int)
    for i in range(len(Xr)):
        if i < n0 and XA is not None and len(XA) >= n0:
            tri_of[i] = treeA.find_nearest(Vector(tuple(map(float, XA[i]))))[2]
        elif bsrc is not None and n0 <= i < n0 + len(bsrc):
            j = int(bsrc[i - n0])
            tri_of[i] = treeA.find_nearest(Vector(tuple(map(float, XA[j]))))[2] if XA is not None else treeR.find_nearest(Vector(tuple(map(float, Xr[i]))))[2]
        else:
            tri_of[i] = treeR.find_nearest(Vector(tuple(map(float, Xr[i]))))[2]
    E = np.zeros((len(Xr), 3))
    O = np.zeros((len(Xr), 3))
    for i, x in enumerate(Xr):
        t = Tn[tri_of[i]]
        A, B, C = Xp[t[0]], Xp[t[1]], Xp[t[2]]
        n_ = np.cross(B - A, C - A)
        n_ /= max(np.linalg.norm(n_), 1e-12)
        q = x - n_ * ((x - A) @ n_)
        v0, v1, v2 = B - A, C - A, q - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        u = (d11 * d20 - d01 * d21) / den if abs(den) > 1e-14 else 0.0
        v = (d00 * d21 - d01 * d20) / den if abs(den) > 1e-14 else 0.0
        w = 1 - u - v
        foot = w * A + u * B + v * C
        nb = w * VN[t[0]] + u * VN[t[1]] + v * VN[t[2]]
        nb /= max(np.linalg.norm(nb), 1e-12)
        E[i] = (tri_of[i], u, v)
        O[i] = ((x - foot) @ nb, 0, 0)
    me_ = o.data
    # (`_clotho`'s y: 1 for an edge's band — the game smooths those along their rings, riding a proxy's ragged rim;
    # its z: 1 for a sleeve's — the game rides a sleeve's points on the sleeve's triangles only)
    if bsrc is not None:
        O[n0 : n0 + len(bsrc), 1] = 1.0
    if sleeve_of is not None:
        O[: len(sleeve_of), 2] = sleeve_of[: len(O)].astype(float)
    for an, arr in (("_cloth", E), ("_clotho", O)):
        if an in me_.attributes:
            me_.attributes.remove(me_.attributes[an])
        a = me_.attributes.new(an, "FLOAT_VECTOR", "POINT")
        a.data.foreach_set("vector", arr.astype(np.float32).ravel())
    print(f"  live cloth: {len(Xr)} drawn points placed on it")


def flat_front(cz):
    """The body pulled back at the front of its crotch to its thighs' fronts (each height): denim bridges it, and the
    cloth fallen on the body's own shape showed it all."""
    d = np.zeros_like(P)
    for z in np.arange(cz - 0.06, cz + 0.13, 0.01):
        thighs = (np.abs(P[:, 0]) > 0.07) & (np.abs(P[:, 0]) < 0.14) & (np.abs(P[:, 2] - z) < 0.012)
        if thighs.sum() < 4:
            continue
        # (back behind the thighs' fronts by a centimetre — the fly's stiff panel lies flat across them)
        yf = P[thighs, 1].min() + 0.012
        m = (np.abs(P[:, 0]) < 0.09) & (np.abs(P[:, 2] - z) < 0.005) & (P[:, 1] < yf)
        w = smooth(0.09, 0.05, np.abs(P[m, 0])) * smooth(cz + 0.15, cz + 0.09, P[m, 2])
        d[m, 1] = (yf - P[m, 1]) * w
    print(f"  the crotch's front bridged: {(np.abs(d[:, 1]) > 0.002).sum()} points, up to {np.abs(d[:, 1]).max() * 100:.1f} cm")
    return d


P0 = P.copy()
PTREE = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI])


def build(name, spec):
    global SLEEVE, P
    print(f"  {name}: posing")
    PA, D = a_pose(float(os.environ.get("SEW_ANGLE", spec.get("apose", 45.0))))
    global D_LAST
    D_LAST = D
    P = P0.copy()
    if spec.get("kind") == "bottom" and WHO == "man":
        # (the crotch measured on the body as it is, then bridged)
        mid = (np.abs(P[:, 0]) < 0.012) & (P[:, 2] > joint("kneeL")[2] + 0.1) & (P[:, 2] < joint("thighL")[2]) & (legw["L"] + legw["R"] < 0.5)
        dlt = flat_front(P[mid, 2].min())
        P = P + dlt
        PA = PA + dlt
    global PA_LAST
    PA_LAST = PA
    if os.environ.get("SEW_DIAG"):
        Dm = np.array([D[n] for n in JN])
        idx = np.arange(0, len(P), 7)
        err = []
        for i in idx:
            M = np.tensordot(BW[i], Dm, axes=1)
            err.append(np.linalg.norm((np.linalg.inv(M) @ np.r_[PA[i], 1])[:3] - P[i]))
        err = np.array(err)
        md = body.modifiers.get("rig") or next((m for m in body.modifiers if m.type == "ARMATURE"), None)
        print(f"DIAG4 inverse on the body: median {np.median(err)*1000:.1f} mm, p95 {np.percentile(err,95)*1000:.1f}, max {err.max()*1000:.1f}; dual quat {getattr(md, 'use_deform_preserve_volume', None)}; drivers {bool(me.shape_keys and me.shape_keys.animation_data and me.shape_keys.animation_data.drivers)}")
    bottom = spec.get("kind") == "bottom"
    band = None
    m = loose_bottom(spec, PA, D) if bottom else loose_shell(spec, PA, D)
    print(f"  {name}: shell {len(m.vertices)} vertices, falling")
    if os.environ.get("SEW_FRAMES") == "0":
        X, F = np.array([v.co[:] for v in m.vertices]), [tuple(p.vertices) for p in m.polygons]
    else:
        X, F = simulate(spec, m, PA, int(os.environ.get("SEW_FRAMES", "36")))
    X, F = thin(X, F, spec.get("faces", 7000))
    if os.environ.get("SEW_APOSE"):
        X, F = finish(spec, X, F)
        Xr, W = X, np.zeros((len(X), len(JN)))
        W[:, JN.index("chest")] = 1
    else:
        # (which cloth is the sleeve's — nearest an arm in the A pose, where they're apart — and which the torso's:
        # at rest the arm lies against the side, and the torso's cloth under it put on the arm went out with it)
        # (the edges finished in the A pose, where a sleeve is round: at rest, pinched between the arm and the side,
        # its hem's band was built off a crushed edge and stood out in a flap)
        n0 = len(X)
        lowered = not bottom and not os.environ.get("SEW_NO_LOWER")
        early = not os.environ.get("SEW_FINISH_REST") and not lowered
        if early:
            X, F = finish(spec, X, F)
        kdA = KDTree(len(PA))
        for i, p_ in enumerate(PA):
            kdA.insert(Vector(p_), i)
        kdA.balance()
        sleeve = np.array([max(armw["L"][kdA.find(Vector(x))[1]], armw["R"][kdA.find(Vector(x))[1]]) > 0.5 for x in X])
        if (os.environ.get("SEW_SLEEVE_GEO") or spec.get("sleeve_geo")) and not os.environ.get("SEW_NO_SLEEVE_GEO"):
            # (a sleeve is its tube: past the shoulder joint along the posed arm, near its axis — by the skin nearest,
            # its underside by the armpit was the torso's, and a raised arm split the sleeve along it)
            for S in "LR":
                a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
                a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
                ax = (a1 - a0) / np.linalg.norm(a1 - a0)
                t = (X - a0) @ ax
                off = np.linalg.norm((X - a0) - np.outer(t, ax), axis=1)
                sleeve |= (t > 0.015) & (off < 0.095) & (np.sign(X[:, 0]) == (1 if S == "L" else -1))
        if bottom:
            sleeve[:] = False
        SLEEVE = sleeve
        global XA_LAST
        XA_LAST = X.copy()
        Xr, WA = to_rest(X, PA, D, sleeve)
        rest_pose()
        if lowered:
            # (the rest's places from the cloth carried down with the arms, not the inverse of its skinning: brought
            # back that way, the sleeves' undersides went into the sides and were pushed out in flaps)
            mm = bpy.data.meshes.new("lower")
            mm.from_pydata([tuple(map(float, p)) for p in X], [], [tuple(map(int, f)) for f in F])
            mm.update()
            # (on the bare body: over the trousers' allowance, a tight tube over a cone, the tee crept up off the
            # hips as it settled — the allowance put back after, the cloth there pushed out over it)
            Xs, Fs = simulate({**spec, "over_bottoms": 0.0}, mm, PA, frames=int(os.environ.get("SEW_LOWER_FRAMES", "50")),
                              to=P, lower=20, friction=float(os.environ.get("SEW_LOWER_FRICTION", "8")), hands=False)
            if len(Xs) == len(X):
                Xs = arm_clear(Xs, X, F, ~np.asarray(SLEEVE[: len(Xs)], dtype=bool), spec)
                Xr = over_bottoms(Xs, spec.get("over_bottoms", 0.02))
                if os.environ.get("SEW_DUMP"):
                    np.savez(os.environ["SEW_DUMP"] + "-lower.npz", XA=X, Xs=Xs, Xo=Xr, P=P, PA=PA, SL=SLEEVE, BW=BW, JN=np.array(JN), TRI=TRI)
        # (brought back from the A pose, the cloth under the arms folded into the body — it showed nothing there, the
        # skin hidden under it, a hole through the armpit; settled again with the arms down, it was crushed out of
        # the gap. Every point inside the body moved out onto the skin nearest it, the cloth relaxed, again)
        band = np.arange(len(Xr)) >= n0
        Xr = out_of_body(Xr, F, still=band if early else None)
        inside_frac(Xr, P, "out of the body at rest")
        if not early:
            n0 = len(Xr)
            F_pre = F
            Xr, F = finish(spec, Xr, F)
            # (the hems' new points as the cloth they're folded from, sleeve or torso; then out of the body once
            # more — crushed between the arm and the side, a hem went in)
            if len(Xr) > n0:
                # (a band is its own edge's — sleeve or torso — found among the edges' points only: lowered, a
                # sleeve's hem lies against the tee's side, and its band's points taken for the torso's tore it open)
                # (each band's points from its own edge only: a hem's band by the hands took the cuff's side, and a
                # raised arm drew it up in strips)
                src = np.zeros(len(Xr) - n0, dtype=int)
                for a0, a1, lp in LOOP_OF:
                    lpa = np.array(lp)
                    src[a0 - n0 : a1 - n0] = lpa[nearest_of(Xr[a0:a1], Xr[lpa])]
                global BAND_SRC
                BAND_SRC = src
                SLEEVE = np.r_[SLEEVE, SLEEVE[src]]
                WA = np.r_[WA, WA[src]]
            band = np.arange(len(Xr)) >= n0
            global CLOTH_MAIN
            CLOTH_MAIN = (n0, F_pre)
        Xr = out_of_body(Xr, F, gap=0.0025, rounds=2, still=band)
        # (plan 134: weighted as the skin under it in the A pose — the rest's nearest skin, the torso's alone, left the
        # cloth at the shoulders moving less than the skin, and the skin came through it in a pose)
        W = WA if os.environ.get("SEW_WEIGHTS") != "rest" else weights_rest(Xr)
        W = seam_blend(W, F, SLEEVE, int(os.environ.get("SEW_RINGS", spec.get("seam_rings", 2))))
        if os.environ.get("SEW_DIAG"):
            aw = np.maximum(W[:, ARM["L"]].sum(1), W[:, ARM["R"]].sum(1))
            jumps = []
            for f in F:
                for k in range(len(f)):
                    i, j = f[k], f[(k + 1) % len(f)]
                    if abs(aw[i] - aw[j]) > 0.25:
                        jumps.append((abs(aw[i] - aw[j]), Xr[i].round(3), bool(SLEEVE[i]), bool(SLEEVE[j]), i >= n0, j >= n0))
            jumps.sort(key=lambda t: -t[0])
            print("DIAG9 arm-weight jumps over 0.25:", len(jumps))
            for t in jumps[:15]:
                print("DIAG9", t)
    if os.environ.get("SEW_DIAG"):
        inside_frac(Xr, P, "at rest (before clearing)")
        sel = np.where((np.abs(X[:, 0]) < 0.03) & (X[:, 2] > 1.42) & (X[:, 2] < 1.47) & (X[:, 1] < 0))[0][:4]
        for i in sel:
            top = np.argsort(-W[i])[:3]
            print("DIAG5", X[i].round(3), "->", Xr[i].round(3), [(JN[j], round(W[i, j], 2)) for j in top])
    if not os.environ.get("SEW_APOSE"):
        Xr = clear_skin(Xr)
        if os.environ.get("SEW_DUMP"):
            np.savez(os.environ["SEW_DUMP"] + "-clear.npz", X=Xr, SL=SLEEVE)
        if spec.get("hood"):
            Xr, F, W, SLEEVE = hood(spec, Xr, F, W, SLEEVE)
        if spec.get("front"):
            Xr, F, W, SLEEVE = coat_front(spec, Xr, F, W, SLEEVE)
        if spec.get("cords"):
            Xr, F, W, SLEEVE = cords(spec, Xr, F, W, SLEEVE)
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(Vector(p), i)
    kd.balance()
    nn = np.array([kd.find(Vector(x))[1] for x in Xr])
    # (the mesh, its UVs, codes, weights, shapes, on the wardrobe's own object)
    o = bpy.data.objects[f"wear-{name}"]
    old = o.data
    nm = bpy.data.meshes.new(f"wear-{name}")
    nm.from_pydata([tuple(map(float, p)) for p in Xr], [], [tuple(map(int, f)) for f in F])
    nm.update()
    for mat in old.materials:
        nm.materials.append(mat)
    uv = nm.uv_layers.new(name="UVMap")
    UV = uv_round(Xr, spec)
    for poly in nm.polygons:
        for li in poly.loop_indices:
            uv.data[li].uv = tuple(map(float, UV[nm.loops[li].vertex_index]))
    for an, src in (("_wear", WEAR), ("_neck", NECK)):
        if src is not None:
            a = nm.attributes.new(an, "FLOAT_VECTOR", "POINT")
            a.data.foreach_set("vector", src[nn].ravel())
    # (plan 134: how far each point stands off the skin under it, at rest — the game skins the skin's point and
    # keeps this distance off it, turned with it: skinned alone, a blend of two bones through a big turn pulls what
    # stands off the skin in, and at a raised arm the cloth sank into the body)
    # (each point tied to the skin it lies on — the torso's cloth to the trunk's skin, not an arm lying against it —
    # and given that skin's weights and shapes, so the point it's drawn off is that skin wherever it goes)
    trunk_tri = TRI[(np.maximum(armw["L"], armw["R"]) < 0.5)[TRI].all(1)]
    # (and a sleeve's to the arm's: its underside, lying against the side at rest, tied there tore the sleeve open
    # as the arm went up)
    # (wholly the arm's: a triangle shared with the armpit, mostly the trunk's, held a sleeve's underside to the side)
    arm_tri = TRI[(np.maximum(armw["L"], armw["R"]) >= 0.5)[TRI].all(1)]
    trees = {
        False: (BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in trunk_tri]), trunk_tri),
        True: (BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in arm_tri]), arm_tri),
    }
    OFF = np.zeros_like(Xr)
    ANC = np.zeros((len(Xr), 3), dtype=int)
    BAR = np.zeros((len(Xr), 3))
    # (plan 134, "é só para o tecido seguir normal": each point follows the skin that was under it with the arms out
    # — the A pose, where the arm and the side are apart — the body's whole skin, one surface: across the armpit
    # that skin stretches without tearing, and the cloth over it with it. Tied by kind at rest instead — a sleeve to
    # the arm, the torso to the trunk — the cloth tore between them as the arm went up)
    XA = globals().get("XA_LAST")
    PAp = globals().get("PA_LAST")
    a_tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in PAp], [tuple(map(int, t)) for t in TRI]) if XA is not None and PAp is not None and os.environ.get("SEW_ANCHOR_A") else None
    nA = len(XA) if a_tree is not None else 0
    for i, x in enumerate(Xr):
        if i < nA:
            _, _, fi, _ = a_tree.find_nearest(Vector(tuple(map(float, XA[i]))))
            t = TRI[fi]
            A, B, C = P0[t[0]], P0[t[1]], P0[t[2]]
            nrm_ = np.cross(B - A, C - A)
            nrm_ /= max(np.linalg.norm(nrm_), 1e-12)
            loc = x - nrm_ * ((x - A) @ nrm_)
        else:
            arm_pt = bool(SLEEVE[i]) if SLEEVE is not None and i < len(SLEEVE) else True
            tr, tl = trees[arm_pt]
            loc, _, fi, _ = tr.find_nearest(Vector(tuple(map(float, x))))
            if loc is None:
                tr, tl = trees[True]
                loc, _, fi, _ = tr.find_nearest(Vector(tuple(map(float, x))))
            t = tl[fi]
            A, B, C = P0[t[0]], P0[t[1]], P0[t[2]]
        v0, v1, v2 = B - A, C - A, np.array(loc) - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        bv = (d11 * d20 - d01 * d21) / den if abs(den) > 1e-14 else 0.0
        bw = (d00 * d21 - d01 * d20) / den if abs(den) > 1e-14 else 0.0
        ANC[i] = t
        BAR[i] = np.clip([1 - bv - bw, bv, bw], 0, 1)
        BAR[i] /= max(BAR[i].sum(), 1e-9)
        OFF[i] = x - (BAR[i][:, None] * P0[t]).sum(0)
    if not os.environ.get("SEW_W_OLD"):
        W = (BAR[:, :, None] * BW[ANC]).sum(1)
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        if SLEEVE is not None and spec.get("kind") != "bottom" and not os.environ.get("SEW_NO_SEAM"):
            # (eased across the armhole's seam: cut sharp there, a raised arm stretched the cloth between across the
            # inside of the body, and the side showed a slit of skin)
            W = seam_blend(W, F, SLEEVE, int(os.environ.get("SEW_RINGS", spec.get("seam_rings", 6))))
        if spec.get("skirt_hips", 0) and spec.get("kind") != "bottom":
            # (a skirt hangs from the hips: below them its cloth follows the hips and both thighs together, the
            # legs pushing it on the live cloth — skinned to each thigh, a thigh raised to kneel or run tore the cloth
            # between the legs into shards)
            hz = (joint("thighL")[2] + joint("thighR")[2]) / 2
            sk = smooth(hz + 0.02, hz - 0.14, Xr[:, 2]) * spec["skirt_hips"]
            if SLEEVE is not None:
                sk = sk * ~np.asarray(SLEEVE[: len(Xr)], dtype=bool)
            # (each side its own thigh, blended smoothly across the middle — the front over a raised knee goes up with
            # it — and a share the hips': the hips' and both thighs' alike, the knees came through it)
            side = smooth(-0.07, 0.07, Xr[:, 0])
            # (the hips' share at the back only, under the seat: in front, a quarter the hips' drew the cloth down under
            # the raised thigh and the knee came through it)
            yc = float(np.median(Xr[sk > 0.5, 1])) if (sk > 0.5).any() else 0.0
            hp = spec.get("skirt_hip_share", 0.25) * smooth(yc - 0.03, yc + 0.06, Xr[:, 1])
            tgt = np.zeros((len(Xr), len(JN)))
            tgt[:, JN.index("hips")] = hp
            tgt[:, JN.index("thighL")] = (1 - hp) * side
            tgt[:, JN.index("thighR")] = (1 - hp) * (1 - side)
            W = W * (1 - sk[:, None]) + sk[:, None] * tgt
            W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        if spec.get("kind") != "bottom" and os.environ.get("SEW_BINARY_ARM"):
            # (each point the arm's or the trunk's, never between: a point blended between two bones turned far apart
            # is drawn in toward the joint — at a raised arm, into the body, and the band across the armpit fell in
            # as a slit. Whole to one side or the other, that band spans the armpit straight, outside it)
            armj = [j for j, n_ in enumerate(JN) if any(j in ARM[S_] for S_ in "LR")]
            rest_j = [j for j in range(len(JN)) if j not in armj]
            aw = W[:, armj].sum(1)
            W = W.copy()
            W[np.ix_(aw >= 0.5, rest_j)] = 0
            W[np.ix_(aw < 0.5, armj)] = 0
            W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    a = nm.attributes.new("_off", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", OFF.astype(np.float32).ravel())
    for p in nm.polygons:
        p.use_smooth = True
    if o.data.shape_keys:
        o.shape_key_clear()
    o.data = nm
    o.vertex_groups.clear()
    for n in JN:
        o.vertex_groups.new(name=n)
    for vi in range(len(Xr)):
        top = np.argsort(-W[vi])[:4]
        for j in top:
            if W[vi, j] > 1e-4:
                o.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
    o.shape_key_add(name="Basis")
    for kn, Dk in KEYS.items():
        dn = Dk[nn] if os.environ.get("SEW_W_OLD") else (BAR[:, :, None] * Dk[ANC]).sum(1)
        if kn.startswith("cShoulder") and spec.get("kind") != "bottom" and SLEEVE is not None and os.environ.get("SEW_SLIDE"):
            # (plan 134, beside photographs of arms raised in a tee: the sleeve slides down the arm toward the
            # shoulder, its underside folding over the armpit, and that side of the tee rides up — along the arm, so
            # it holds in any raised pose, not only the one it was made in)
            S = kn[-1]
            sx = 1 if S == "L" else -1
            ax = (el[S] - sh[S]) / np.linalg.norm(el[S] - sh[S])
            t = (Xr - sh[S]) @ ax
            side = np.sign(Xr[:, 0]) == sx
            slv = np.array([bool(SLEEVE[i]) if i < len(SLEEVE) else False for i in range(len(Xr))]) & side
            slide = spec.get("raise_slide", 0.055) * smooth(-0.01, 0.1, t)
            dn = dn - np.outer(slide * slv, ax)
            # (the side: drawn up toward the armpit, the most under it, less toward the middle and the hem's far side)
            lat = smooth(0.02, 0.14, np.abs(Xr[:, 0]))
            rise = spec.get("raise_hem", 0.04) * lat * smooth(sh[S][2] + 0.02, sh[S][2] - 0.25, Xr[:, 2])
            dn = dn + np.outer(rise * (~slv) * side, [0.0, 0.0, 1.0])
        if np.linalg.norm(dn, axis=1).max() < 0.004:
            continue
        kb = o.shape_key_add(name=kn)
        kb.data.foreach_set("co", (Xr + dn).ravel())
        kb.value = 0.0
    # (the shoulders' own: wrapped to the skin in the body's pose — the simulated one, SEW_RAISE, made in one pose,
    # tore the cloth in the game's others)
    # (by default none of its own: drawn off the skin by its `_off` in the game, the body's own, carried over in
    # KEYS, is the cloth's too)
    if spec.get("kind") != "bottom" and not os.environ.get("SEW_APOSE") and (os.environ.get("SEW_RAISE") or os.environ.get("SEW_WRAP")):
        for S in "LR":
            dk = raised(spec, S, Xr, F, W, band) if os.environ.get("SEW_RAISE") else wrapped(S, Xr, F, W)
            if dk is not None:
                if o.data.shape_keys and o.data.shape_keys.key_blocks.get(f"cShoulder{S}"):
                    o.shape_key_remove(o.data.shape_keys.key_blocks[f"cShoulder{S}"])
                kb = o.shape_key_add(name=f"cShoulder{S}")
                kb.data.foreach_set("co", (Xr + dk).ravel())
                kb.value = 0.0
    global XR_LAST
    XR_LAST = Xr.copy()
    o["fabric"] = spec["fabric"]
    o["sewn"] = 1
    if not os.environ.get("SEW_APOSE"):
        # (the skin it hides, as the glTF's places in mm — x, z, -y — for the game to drop those of the body's
        # points standing there)
        H = P0[hidden_skin(Xr, F) | (np.linalg.norm(P - P0, axis=1) > 0.002)]
        q = np.round(np.column_stack([H[:, 0], H[:, 2], -H[:, 1]]) * 1000).astype("<i2")
        o["hides"] = base64.b64encode(q.tobytes()).decode()
        # (and how far in the skin under it is drawn: x, z, -y in mm, then the depth in hundredths of a mm)
        amt = tucked_skin(Xr, F, depth=spec.get("tuck", 0.007))
        k = np.where(amt > 0)[0]
        T = P0[k]
        q = np.column_stack([np.round(np.column_stack([T[:, 0], T[:, 2], -T[:, 1]]) * 1000), np.round(amt[k] * 1e5)])
        o["tucks"] = base64.b64encode(q.astype("<i2").tobytes()).decode()
        if spec.get("kind") != "bottom" and not os.environ.get("SEW_NO_LIFTS"):
            # (the skin under it round each armpit — the side, the armpit, the inside of the upper arm — not drawn
            # in the game while that arm is raised: stretched across there, the cloth cut inside the body and the
            # skin showed through it; with it gone the cloth shows. x, z, -y in mm, the side 1 L / 2 R)
            lk = lifted_skin(Xr, F, spec)
            T = P0[lk[:, 0]]
            q = np.column_stack([np.round(np.column_stack([T[:, 0], T[:, 2], -T[:, 1]]) * 1000), lk[:, 1], np.zeros(len(lk))])
            o["lifts"] = base64.b64encode(q.astype("<i2").tobytes()).decode()
    if spec.get("live") and globals().get("CLOTH_MAIN") is not None:
        write_cloth(name, spec, Xr, W, SLEEVE, o)
    print(f"  {name}: {len(Xr)} vertices, {sum(len(f) - 2 for f in F)} triangles")
    return o


def export(name, o):
    coll = bpy.data.collections.new(f"s-{name}")
    bpy.context.scene.collection.children.link(coll)
    coll.objects.link(rig)
    coll.objects.link(o)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, use_active_collection=True, export_format="GLB", export_yup=True, export_skins=True,
        export_animations=False, export_morph=True, export_morph_normal=False, export_vertex_color="ACTIVE",
        export_image_format="AUTO", export_meshopt_compression_enable=True, export_apply=False,
        export_extras=True, export_attributes=True,
    )  # fmt: skip
    bpy.context.scene.collection.children.unlink(coll)
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB")


def stills(name, o):
    sc = bpy.context.scene
    if os.environ.get("SEW_DIAG"):
        dg = bpy.context.evaluated_depsgraph_get()
        bm_ = body.evaluated_get(dg).to_mesh()
        PB = np.array([v.co[:] for v in bm_.vertices])
        body.evaluated_get(dg).to_mesh_clear()
        gm = o.evaluated_get(dg).to_mesh()
        G = np.array([v.co[:] for v in gm.vertices])
        o.evaluated_get(dg).to_mesh_clear()
        tr = BVHTree.FromPolygons([tuple(map(float, p)) for p in PB], [tuple(map(int, t)) for t in TRI])
        ins = []
        for x in G:
            loc, nn, _, _ = tr.find_nearest(Vector(x))
            ins.append((x - np.array(loc)) @ np.array(nn))
        ins = np.array(ins)
        up = G[:, 2] > 1.4
        print("DIAG6 garment vs its rest points: max", np.abs(G - XR_LAST).max().round(4) if len(G) == len(XR_LAST) else "count differs", "keys", [(k.name, k.value) for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else None, "pose", [(pb.name, round(pb.matrix_basis.to_euler().y, 3)) for pb in rig.pose.bones if pb.matrix_basis != Matrix.Identity(4)][:5])
        print(f"DIAG2 garment verts {len(G)} inside {np.mean(ins < 0):.2f}, upper inside {np.mean(ins[up] < 0):.2f}; body moved vs PA? max {np.abs(PB - PA_LAST).max():.3f}")
    sc.render.engine = "BLENDER_WORKBENCH"
    shd = sc.display.shading
    shd.light = "STUDIO"
    shd.color_type = "OBJECT"
    shd.show_cavity = True
    shd.cavity_type = "BOTH"
    sc.render.resolution_x = sc.render.resolution_y = 640
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.color = (0.9, 0.88, 0.85)
    shd.background_type = "WORLD"
    keep = {o.name} if os.environ.get("SEW_NOBODY") else {"body", "eyes", o.name}
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            ob.hide_render = ob.name not in keep
    body.color = (0.82, 0.66, 0.55, 1)
    o.color = (0.75, 0.32, 0.18, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    low = SEWN.get(name, {}).get("kind") == "bottom"
    look = Vector((0, 0, float(hips_j[2] - (0.35 if low else -0.28))))
    os.makedirs(STILLS, exist_ok=True)
    for nm_, th in (("front", 0.0), ("threeq", 0.7), ("side", math.pi / 2), ("back", math.pi)):
        d = Vector((math.sin(th), -math.cos(th), 0.08)).normalized()
        cam.location = look + d * (2.4 if low else 1.6)
        cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(STILLS, f"{WHO}-{name}-{nm_}.png")
        bpy.ops.render.render(write_still=True)


def to_person(name, spec):
    """The person file's wear table told what was sewn (tools/art/life/glb_life.py): sewn, its cloth, a bottom's
    waist as cut."""
    import subprocess

    kv = ["sewn=true", f"fabric={spec['fabric']}"]
    if "vee" in spec:
        # (its V as sewn, for what's under it to be hidden by: the wear table's neck, scoop, vee in decimetres)
        # (a little wider than sewn: what's under shows a margin past the V's edge, its cut under the lapels)
        kv += [f"neck={spec['neck'] * 10:.2f}", f"scoop={spec['vee'][0] * 13:.2f}", f"vee={spec['vee'][1] * 14:.2f}"]
        # (and the V in metres off the neck's joint — depth, half width, the neckline's drop — for what shows in it)
        kv.append(f"cutVee=[{spec['vee'][0]:.3f},{spec['vee'][1]:.3f},{spec['neck']:.3f}]")
    if spec.get("kind") == "bottom":
        kv.append(f"cutTop={spec['_pin_z'] + 0.03:.4f}")
    else:
        # (a top's hem as cut, for its details: a hoodie's rib band, its pouch)
        kv.append(f"cutHem={hips_j[2] + spec['hem']:.4f}")
    person = os.path.join(os.path.dirname(OUT), f"person-{WHO}-bs.glb")
    if os.path.exists(person) and os.path.basename(OUT) == f"wear-{WHO}-bs":
        tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), "glb_life.py")
        subprocess.run(["python3", "-I", tool, person, name, *kv], check=True)


for g in WANT:
    ob = build(g, SEWN[g])
    export(g, ob)
    to_person(g, SEWN[g])
    if STILLS:
        stills(g, ob)
sys.stdout.flush()
