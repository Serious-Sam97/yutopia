# Plan 133 — a hairstyle's design as a clay block on the new head, before any hair: its mass as one smooth surface,
# drawn the way a designer would — round the head (by azimuth: the front, the temple, the side, behind the ear, the
# back) its thickness over the skull from the crown down, where it ends, how it falls below the head — rendered in
# clay from four sides for a sign-off beside photographs. Beards the same over the face.
#   blender -b <bs-WHO.blend: build_bs.py BS_DEBUG> -P tools/art/life/blockout.py -- OUT_DIR STYLE[,STYLE…]
# writes OUT_DIR/STYLE-{front,threeq,side,back}.png and OUT_DIR/STYLE.npz (the surface: its points and faces)
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

LIB = __name__ != "__main__"  # (groom.py reads the designs from here: no scene, no renders)
if not LIB:
    argv = sys.argv[sys.argv.index("--") + 1 :]
    OUT = os.path.abspath(argv[0])
    WANT = argv[1].split(",")
    os.makedirs(OUT, exist_ok=True)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def interp(knots, x):
    k = np.array(knots, dtype=float)
    return np.interp(x, k[:, 0], k[:, 1])


body = bpy.data.objects["body"]
mw = body.matrix_world
me = body.data
P = np.array([mw @ v.co for v in me.vertices])
me.calc_loop_triangles()
TRI = np.array([t.vertices[:] for t in me.loop_triangles])
tree = BVHTree.FromPolygons([tuple(map(float, x)) for x in P], [tuple(map(int, t)) for t in TRI])
eyes = bpy.data.objects["eyes"]
E = np.array([eyes.matrix_world @ v.co for v in eyes.data.vertices])
ez = float(E[:, 2].mean())
rig = body.parent
JN = [b.name for b in rig.data.bones]
head_j = np.array(rig.matrix_world @ rig.data.bones["head"].head_local)
neck_z = float((rig.matrix_world @ rig.data.bones["neck"].head_local)[2])
# (the head's middle: between the ears at the eyes' height, a little behind)
gi = {g.index: g.name for g in body.vertex_groups}
hw = np.zeros(len(P))
for v in me.vertices:
    for g in v.groups:
        if gi.get(g.group) == "head":
            hw[v.index] = g.weight
H = np.where(hw > 0.5)[0]
ears = {}
for S, sx in (("L", 1), ("R", -1)):
    m = H[(np.abs(P[H, 2] - (ez - 0.015)) < 0.02) & (P[H, 0] * sx > 0)]
    ears[S] = P[m][np.argmax(P[m][:, 0] * sx)]
O = (ears["L"] + ears["R"]) / 2
O[2] = ez + 0.01
crown = float(P[H][:, 2].max())
chin = float(P[H][(np.abs(P[H, 0]) < 0.01) & (P[H, 1] < O[1] - 0.04)][:, 2].min())
mid = P[(np.abs(P[:, 0] - O[0]) < 0.004) & (P[:, 2] < ez - 0.05) & (P[:, 2] > ez - 0.12) & (P[:, 1] < O[1] - 0.05)]
zs = np.linspace(ez - 0.11, ez - 0.06, 26)
fronts = np.array([mid[np.abs(mid[:, 2] - z) < 0.002][:, 1].min() if (np.abs(mid[:, 2] - z) < 0.002).any() else 9 for z in zs])
# (the lips stick out; the seam between them is the deepest point between the two most forward)
lo = np.argmin(fronts[:13]); hi = 13 + np.argmin(fronts[13:])
lip_z = float(zs[lo + np.argmax(fronts[lo:hi + 1])])
print(f"  lips at {lip_z - ez:.3f} under the eyes")
print(f"  head: eyes {ez:.3f}, crown {crown:.3f}, chin {chin:.3f}")


def skin_h(th, z):
    """The skin's distance from the head's axis at height z, toward azimuth th (0 the front, +the left): a ray from
    the axis outward; 0 over the crown."""
    u = Vector((math.sin(th), -math.cos(th), 0.0))
    hit = tree.ray_cast(Vector((O[0], O[1], z)), u, 0.5)
    return hit[3] if hit[0] is not None else 0.0


# ── the designs ────────────────────────────────────────────────────────────────────────────────────────
# Per key azimuth (|th|: 0 front, 0.8 temple, 1.57 side, 2.3 behind the ear, 3.14 back): the hair's thickness over
# the skin by height over the eyes (m) — `thick` knots — down to `end` (its lowest, over the eyes, m); under the
# head's widest it falls straight (`fall`: how far out it leans per metre down); `round`: its lower edge curled in
# (a bob, curls); `meet`: its lower edge ends on the skin (a short cut), not in the air. Each key's knots are
# blended round the head; left and right the same unless `part` shifts the volume.
DESIGNS = {
    # a man's short cut, textured: longer on top swept up and back from a lifted front, short tapered sides and
    # nape (photos: short/c4, c5)
    "short": {
        "keys": {
            0.0: {"thick": [(0.062, 0.002), (0.072, 0.014), (0.088, 0.036), (0.11, 0.052), (0.13, 0.048)], "end": 0.062},
            0.8: {"thick": [(0.02, 0.002), (0.05, 0.006), (0.08, 0.026), (0.105, 0.044), (0.13, 0.048)], "end": 0.02},
            1.57: {"thick": [(0.005, 0.001), (0.04, 0.003), (0.075, 0.012), (0.1, 0.03), (0.13, 0.042)], "end": 0.006},
            2.3: {"thick": [(-0.05, 0.001), (-0.01, 0.004), (0.05, 0.012), (0.1, 0.026), (0.12, 0.034)], "end": -0.05},
            3.14: {"thick": [(-0.065, 0.001), (-0.03, 0.005), (0.03, 0.014), (0.1, 0.026)], "end": -0.065},
        },
        "meet": True,
        # (for the hair in it: the front grows up and back from its hairline; each hair's length by azimuth)
        "flow_up": 0.95,
        "hair_len": [(0.0, 0.1), (0.8, 0.085), (1.3, 0.045), (1.7, 0.03), (2.4, 0.035), (3.14, 0.035)],
        "grooves": (0.0016, 28, 2.2),
        "curls": (700, (0.007, 0.012), 0.0045, 0.075),
    },
    # long straight, centre part, to the chest in front and mid-back behind (photos: long/c6, c3)
    "long": {
        "keys": {
            0.0: {"thick": [(0.07, 0.004), (0.1, 0.016), (0.13, 0.018)], "end": 0.07, "drop": -0.3},
            0.8: {"thick": [(-0.3, 0.022), (-0.03, 0.02), (0.03, 0.016), (0.1, 0.016), (0.13, 0.018)], "end": 0.035, "drop": -0.3},
            1.57: {"thick": [(-0.36, 0.026), (-0.05, 0.022), (0.0, 0.018), (0.1, 0.016), (0.13, 0.018)], "end": -0.3, "drop": -0.36, "fall": 0.05},
            2.3: {"thick": [(-0.4, 0.028), (-0.05, 0.024), (0.05, 0.018), (0.12, 0.018)], "end": -0.4, "drop": -0.4, "fall": 0.02},
            3.14: {"thick": [(-0.42, 0.028), (-0.05, 0.024), (0.05, 0.02), (0.12, 0.018)], "end": -0.44, "drop": -0.44, "fall": 0.0},
        },
        "hang_from": 0.9,
        "rest": (9, 9),
        "split": 1.62,
        "fan": 0.05,
        "grooves": (0.0016, 52, 1.6),
        "part": 0.006,
        "hem_slope": 0.05,
    },
    # curly past the shoulders: big and round, widest at the jaw, the curls in clusters (photos: curly/c2, c7)
    "curly": {
        "keys": {
            0.0: {"thick": [(0.06, 0.006), (0.085, 0.04), (0.12, 0.062)], "end": 0.06},
            0.8: {"thick": [(-0.03, 0.02), (0.0, 0.035), (0.04, 0.055), (0.1, 0.064), (0.12, 0.064)], "end": -0.03},
            1.57: {"thick": [(-0.26, 0.06), (-0.1, 0.095), (-0.03, 0.09), (0.06, 0.072), (0.12, 0.064)], "end": -0.26, "fall": 0.14},
            2.3: {"thick": [(-0.29, 0.06), (-0.1, 0.09), (0.06, 0.072), (0.12, 0.064)], "end": -0.29, "fall": 0.14},
            3.14: {"thick": [(-0.3, 0.06), (-0.1, 0.085), (0.06, 0.07), (0.12, 0.064)], "end": -0.3, "fall": 0.08},
        },
        "round": 0.06,
        "hang_from": 1.1,
        "rest": (1.2, 2.25),
        "curls": (2600, (0.007, 0.013), 0.011, -0.5),
        "hem_slope": 0.012,
    },
    # a bun high on the crown, the hair pulled back sleek toward it (photos: bun/c1, c2)
    "bun": {
        "keys": {
            0.0: {"thick": [(0.068, 0.001), (0.08, 0.006), (0.1, 0.01), (0.13, 0.012)], "end": 0.068},
            0.8: {"thick": [(0.018, 0.001), (0.04, 0.005), (0.08, 0.009), (0.12, 0.012)], "end": 0.018},
            1.57: {"thick": [(0.004, 0.001), (0.03, 0.005), (0.08, 0.009), (0.12, 0.012)], "end": 0.004},
            2.3: {"thick": [(-0.05, 0.001), (-0.02, 0.005), (0.04, 0.009), (0.12, 0.012)], "end": -0.05},
            3.14: {"thick": [(-0.068, 0.001), (-0.03, 0.006), (0.04, 0.01), (0.12, 0.012)], "end": -0.068},
        },
        "meet": True,
        "grooves": (0.0007, 90, 0.6),
        # (the bun: over the eyes, behind the axis (m), its coil's radius, its rope's)
        "knot": (0.112, 0.058, 0.026, 0.02),
    },
}


# ── every other style (plan 133, after the five signed off) ─────────────────────────────────────────────
def cut(top, sides, nape, front, fe=0.062, te=0.02, se=0.006, be=-0.05, ne=-0.065, **kw):
    """A short cut ending on the head: `front` its height at the hairline's front, `top` over the crown, `sides`
    over the ears, `nape` at the back; ends (over the eyes): front, temple, side, behind the ear, nape."""
    mid_s, mid_n = (sides + top) / 2, (nape + top) / 2
    d = {"keys": {
        0.0: {"thick": [(fe, 0.001), (fe + 0.012, front * 0.55), (fe + 0.03, front), (0.13, top)], "end": fe},
        0.8: {"thick": [(te, 0.001), (te + 0.03, sides * 1.2), (0.08, mid_s), (0.11, top), (0.13, top)], "end": te},
        1.57: {"thick": [(se, 0.001), (0.04, sides), (0.08, mid_s), (0.11, top), (0.13, top)], "end": se},
        2.3: {"thick": [(be, 0.001), (-0.01, nape), (0.05, mid_n), (0.12, top)], "end": be},
        3.14: {"thick": [(ne, 0.001), (-0.03, nape), (0.03, mid_n), (0.1, top)], "end": ne},
    }, "meet": True}
    d.update(kw)
    return d


def cap(t=0.01, **kw):
    """The hair pulled back sleek to a tie (a bun, a tail): a thin cap ending at the hairline."""
    d = {"keys": {
        0.0: {"thick": [(0.068, 0.001), (0.08, t * 0.6), (0.1, t), (0.13, t * 1.2)], "end": 0.068},
        0.8: {"thick": [(0.018, 0.001), (0.04, t * 0.5), (0.08, t * 0.9), (0.12, t * 1.2)], "end": 0.018},
        1.57: {"thick": [(0.004, 0.001), (0.03, t * 0.5), (0.08, t * 0.9), (0.12, t * 1.2)], "end": 0.004},
        2.3: {"thick": [(-0.05, 0.001), (-0.02, t * 0.5), (0.04, t * 0.9), (0.12, t * 1.2)], "end": -0.05},
        3.14: {"thick": [(-0.068, 0.001), (-0.03, t * 0.6), (0.04, t), (0.12, t * 1.2)], "end": -0.068},
    }, "meet": True, "grooves": (0.0007, 90, 0.6)}
    d.update(kw)
    return d


def falls(drop, t, front_end=0.07, temple_end=0.035, **kw):
    """Hair that falls: over the head `t` thick, down to `drop` (over the eyes) behind, a little less in front."""
    d = {"keys": {
        0.0: {"thick": [(front_end, 0.004), (front_end + 0.03, t * 0.9), (0.13, t)], "end": front_end, "drop": drop + 0.06},
        0.8: {"thick": [(drop, t * 1.2), (-0.03, t * 1.1), (0.03, t), (0.13, t)], "end": temple_end, "drop": drop + 0.06},
        1.57: {"thick": [(drop, t * 1.4), (-0.05, t * 1.2), (0.0, t), (0.13, t)], "end": drop + 0.03, "drop": drop, "fall": 0.05},
        2.3: {"thick": [(drop, t * 1.4), (-0.05, t * 1.3), (0.05, t), (0.12, t)], "end": drop, "drop": drop, "fall": 0.02},
        3.14: {"thick": [(drop, t * 1.4), (-0.05, t * 1.3), (0.05, t * 1.1), (0.12, t)], "end": drop - 0.02, "drop": drop - 0.02, "fall": 0.0},
    }, "hang_from": 0.9, "rest": (9, 9), "split": 1.62, "fan": 0.05, "hem_slope": 0.05}
    d.update(kw)
    return d


DESIGNS.update({
    # ── short ──
    "crew": cut(0.016, 0.006, 0.005, 0.016, grooves=(0.001, 40, 2.0), curls=(500, (0.005, 0.009), 0.0025, 0.07),
                hair_len=[(0.0, 0.035), (1.5, 0.016), (3.14, 0.012)]),
    "buzz": cut(0.006, 0.005, 0.004, 0.006, curls=(500, (0.004, 0.007), 0.0012, 0.0), hair_len=[(0.0, 0.009), (3.14, 0.008)]),
    "fade": cut(0.014, 0.0015, 0.001, 0.012, curls=(400, (0.005, 0.008), 0.002, 0.08),
                hair_len=[(0.0, 0.025), (1.2, 0.012), (1.6, 0.004), (3.14, 0.004)]),
    "slick": cut(0.02, 0.008, 0.008, 0.022, flow_up=1.7, grooves=(0.0012, 60, 0.4),
                 hair_len=[(0.0, 0.12), (0.9, 0.1), (1.5, 0.05), (3.14, 0.04)]),
    "quiff": cut(0.04, 0.006, 0.008, 0.07, flow_up=0.95, grooves=(0.0016, 28, 2.2), curls=(500, (0.007, 0.012), 0.004, 0.08),
                 hair_len=[(0.0, 0.11), (0.7, 0.08), (1.3, 0.03), (3.14, 0.025)]),
    "sidepart": cut(0.022, 0.008, 0.008, 0.024, flow_up=0.9, part=0.003, part_at=0.45, grooves=(0.0012, 50, 1.0),
                    hair_len=[(0.0, 0.08), (0.9, 0.06), (1.5, 0.03), (3.14, 0.02)]),
    "spiky": cut(0.035, 0.012, 0.01, 0.035, flow="out", curls=(320, (0.008, 0.014), 0.012, 0.04)),
    "mohawk": cut(0.07, 0.07, 0.06, 0.06, strip=0.026, flow="out", grooves=(0.002, 30, 1.0)),
    "undercut": {**cut(0.045, 0.0015, 0.0015, 0.05, flow_up=1.4, grooves=(0.0016, 40, 1.2),
                       hair_len=[(0.0, 0.13), (0.9, 0.11), (3.14, 0.09)]),
                 "keys": {
                     0.0: {"thick": [(0.062, 0.001), (0.075, 0.03), (0.1, 0.05), (0.13, 0.045)], "end": 0.062},
                     0.8: {"thick": [(0.02, 0.001), (0.06, 0.0015), (0.075, 0.03), (0.11, 0.045)], "end": 0.02},
                     1.57: {"thick": [(0.006, 0.001), (0.07, 0.0015), (0.09, 0.03), (0.12, 0.045)], "end": 0.006},
                     2.3: {"thick": [(-0.05, 0.001), (0.06, 0.0015), (0.085, 0.03), (0.12, 0.04)], "end": -0.05},
                     3.14: {"thick": [(-0.065, 0.001), (0.05, 0.0015), (0.075, 0.03), (0.1, 0.04)], "end": -0.065},
                 }},
    "pixie": {"keys": {
        0.0: {"thick": [(0.05, 0.002), (0.065, 0.012), (0.1, 0.022), (0.13, 0.026)], "end": 0.05},
        0.8: {"thick": [(0.012, 0.002), (0.04, 0.01), (0.1, 0.02), (0.13, 0.026)], "end": 0.012},
        1.57: {"thick": [(0.004, 0.001), (0.03, 0.006), (0.1, 0.018), (0.13, 0.024)], "end": 0.004},
        2.3: {"thick": [(-0.045, 0.001), (0.0, 0.007), (0.1, 0.018), (0.12, 0.022)], "end": -0.045},
        3.14: {"thick": [(-0.055, 0.001), (-0.02, 0.008), (0.05, 0.018), (0.12, 0.022)], "end": -0.055},
    }, "meet": True, "part": 0.003, "part_at": 0.4, "grooves": (0.0014, 30, 2.2),
        "curls": (500, (0.006, 0.01), 0.004, 0.05)},
    # ── long and mid ──
    "waist": falls(-0.62, 0.016, grooves=(0.0016, 52, 1.6), part=0.006),
    "wavy": falls(-0.32, 0.026, grooves=(0.003, 36, 2.5), part=0.005, part_at=0.35, fan=0.06),
    "swept": falls(-0.34, 0.018, front_end=0.062, grooves=(0.0016, 52, 1.6), part=0.005, part_at=0.45),
    "curtain": falls(-0.17, 0.018, front_end=0.06, fan=None, grooves=(0.0016, 52, 1.6), part=0.006),
    "bob": falls(-0.085, 0.02, round=0.04, hang_from=0.95, split=None, fan=None, part=0.005, part_at=0.35,
                 grooves=(0.0015, 50, 1.0)),
    "halfup": {**falls(-0.36, 0.016, grooves=(0.0016, 52, 1.6), part=0.006), "knot": (0.07, 0.085, 0.014, 0.011)},
    # ── curls ──
    "afro": {"keys": {
        0.0: {"thick": [(0.06, 0.02), (0.09, 0.05), (0.13, 0.06)], "end": 0.06},
        0.8: {"thick": [(0.02, 0.03), (0.06, 0.055), (0.13, 0.06)], "end": 0.02},
        1.57: {"thick": [(-0.01, 0.035), (0.04, 0.06), (0.13, 0.06)], "end": -0.01},
        2.3: {"thick": [(-0.04, 0.035), (0.0, 0.058), (0.13, 0.06)], "end": -0.04},
        3.14: {"thick": [(-0.06, 0.03), (-0.02, 0.055), (0.13, 0.06)], "end": -0.06},
    }, "meet": True, "curls": (2600, (0.006, 0.011), 0.009, -0.5), "flow": "shell"},
    "locs": falls(-0.26, 0.03, grooves=(0.006, 40, 0.8), part=0.006),
    "twists": falls(-0.1, 0.03, grooves=(0.005, 50, 0.6), split=None, fan=None, part=0.005),
    # ── tied ──
    "messybun": cap(0.014, knot=(0.07, 0.07, 0.03, 0.024), curls=(500, (0.006, 0.012), 0.004, 0.0)),
    "topknot": cap(0.01, knot=(0.118, 0.02, 0.022, 0.017)),
    "manbun": cap(0.012, knot=(0.088, 0.07, 0.02, 0.016)),
    "ponytail": cap(0.01, tails=[{"at": (0.01, 0.092, 0.0), "len": 0.28, "width": 0.045}]),
    "highpony": cap(0.01, tails=[{"at": (0.07, 0.075, 0.0), "len": 0.3, "width": 0.045}]),
    "pigtails": cap(0.01, part=0.003, tails=[{"at": (-0.005, 0.035, 0.078), "len": 0.22, "width": 0.036},
                                              {"at": (-0.005, 0.035, -0.078), "len": 0.22, "width": 0.036}]),
    "braids": cap(0.01, part=0.003, tails=[{"at": (-0.012, 0.03, 0.076), "len": 0.3, "width": 0.034, "kind": "braid"},
                                            {"at": (-0.012, 0.03, -0.076), "len": 0.3, "width": 0.034, "kind": "braid"}]),
    "crown": cap(0.012, knot=(-0.03, 0.095, 0.016, 0.014)),
    "cornrows": cap(0.004, grooves=(0.0016, 18, 0.0)),
})
DESIGNS["waist"]["keys"][3.14]["end"] = -0.62
DESIGNS["bob"]["keys"][1.57]["fall"] = 0.08
DESIGNS["bob"]["keys"][2.3]["fall"] = 0.04
for _d in DESIGNS.values():
    for _k in ("split", "fan"):
        if _k in _d and _d[_k] is None:
            del _d[_k]


def loft(spec):
    """The hair's outer surface: round the head (NA azimuths), each azimuth's profile marched down from the crown in
    elevation from the head's middle — the skin there, out by the design's thickness at that height (tapered to the
    skin at a cut's edge) — and, where the hair falls (`fall`), on straight down from under the head's widest to its
    end, leaning out. Each profile resampled to NZ points by its length."""
    keys = sorted(spec["keys"].items())
    ks = [k for k, _ in keys]
    NA, NZ = 192, 96

    def key_at(a, field, z=None):
        a = abs(a)
        i = int(np.searchsorted(ks, a)) if a <= ks[-1] else len(ks) - 1
        i = min(max(i, 1), len(ks) - 1)
        k0, k1 = ks[i - 1], ks[i]
        w = smooth(0, 1, (a - k0) / max(k1 - k0, 1e-6))
        d0, d1 = keys[i - 1][1], keys[i][1]
        if field == "thick":
            return interp(d0["thick"], z) * (1 - w) + interp(d1["thick"], z) * w
        return d0.get(field, 0.0) * (1 - w) + d1.get(field, 0.0) * w

    up = np.array([0.0, 0.0, 1.0])
    V = np.zeros((NA, NZ, 3))
    Vi = np.zeros((NA, NZ, 3))
    prof, onhead, sides = [], [], []
    for ia in range(NA):
        th = -math.pi + 2 * math.pi * ia / NA
        u = np.array([math.sin(th), -math.cos(th), 0.0])
        end = key_at(th, "end")
        hangs = abs(th) >= spec.get("hang_from", 9.0)
        if hangs and any("drop" in d for _, d in keys):
            end = key_at(th, "drop")
        fall = key_at(th, "fall")
        # (it falls only from the side back — over the face never; the front goes back from its hairline)
        hangs = abs(th) >= spec.get("hang_from", 9.0)
        if not hangs:
            end = max(end, key_at(0.0, "end") if abs(th) < 0.5 else end)
        pts = []
        r_last = 0.1
        for phi in np.linspace(math.radians(89.5), math.radians(-80), 400):
            d = math.cos(phi) * u + math.sin(phi) * up
            hit = tree.ray_cast(Vector(tuple(map(float, O))), Vector(tuple(map(float, d))), 0.4)
            r = hit[3] if hit[0] is not None else r_last
            r_last = r
            ps = O + d * r
            zr = ps[2] - ez
            if zr < end and not hangs:
                break
            t = key_at(th, "thick", zr)
            if spec.get("strip"):
                # (only a strip down the middle of the head: a mohawk)
                t *= smooth(spec["strip"] + 0.008, spec["strip"] - 0.004, abs(ps[0] - O[0]))
            if spec.get("meet"):
                t *= smooth(end, end + 0.026, zr)
            if hangs and zr < 0.0 and phi < math.radians(-15):
                break
            # (each point: the hair's outside, then the skin under it — the hair fills between)
            pts.append(np.r_[ps + d * t, ps])
        pts = np.array(pts).reshape(-1, 6)
        if hangs and len(pts) and pts[-1][2] - ez > end:
            # (falling: straight down from the last point, leaning out by `fall`, kept off the body)
            p0 = pts[-1][:3].copy()
            for z in np.linspace(p0[2] - 0.005, ez + end, 60):
                q = p0.copy()
                q[2] = z
                q += u * fall * (p0[2] - z)
                if spec.get("fan") and spec.get("split") and abs(th) < spec["split"]:
                    # (the front's sheet fans out over the collarbone as it falls, as wide as the shoulder lets it)
                    hf_ = spec.get("hang_from", 9.0)
                    q[0] += math.copysign(1, th) * spec["fan"] * smooth(hf_, spec["split"], abs(th)) * smooth(0, 0.14, p0[2] - z)
                h_skin = math_skin(u, q)
                h_now = (q - np.array([O[0], O[1], q[2]])) @ u
                tmin = key_at(th, "thick", z - ez)
                if h_now < h_skin + tmin:
                    # (a shoulder in the way: the hair rests on it and ends there — only the back's goes on down
                    # the back; pushed out over the shoulders it was a cape)
                    rest = spec.get("rest", (1.4, 2.55))
                    if rest[0] <= abs(th) < rest[1] and z < neck_z:
                        break
                    if spec.get("split") and abs(th) < spec["split"] and z < neck_z:
                        # (in front of the shoulder: down the chest, pushed forward off it)
                        hf = tree.ray_cast(Vector((float(q[0]), float(O[1]), float(q[2]))), Vector((0, -1, 0)), 0.5)
                        if hf[0] is not None:
                            q[1] = min(q[1], hf[0][1] - tmin)
                        pts = np.vstack([pts, np.r_[q, q + np.array([0, tmin, 0])]])
                        continue
                    if (abs(th) >= rest[1] or spec.get("split")) and z < neck_z:
                        # (down the back: it lies on the back — pushed back off it, never out sideways into a cape)
                        q[0] = O[0] + (q[0] - O[0]) * (1 - 0.22 * smooth(0, 0.25, neck_z - z))
                        hb = tree.ray_cast(Vector((float(q[0]), float(O[1]), float(q[2]))), Vector((0, 1, 0)), 0.5)
                        if hb[0] is not None:
                            q[1] = max(q[1], hb[0][1] + tmin)
                        pts = np.vstack([pts, np.r_[q, q - np.array([0, tmin, 0])]])
                        continue
                    else:
                        q += u * (h_skin + tmin - h_now)
                pts = np.vstack([pts, np.r_[q, q - u * tmin]])
        if spec.get("round") and len(pts) > 4:
            # (a rounded lower edge: the last few centimetres curled in toward the skin)
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts[:, :3], axis=0), axis=1))])
            k = smooth(L[-1] - spec["round"], L[-1], L)
            for i in range(len(pts)):
                hz = (pts[i][:3] - np.array([O[0], O[1], pts[i][2]])) @ u
                pts[i][:3] -= u * hz * 0.12 * k[i]
                pts[i][3:] -= u * hz * 0.12 * k[i]
        prof.append(pts)
        onhead.append(not hangs)
        sides.append(0 if not (hangs and spec.get("split")) else (1 if abs(th) < spec["split"] else 2))
    # (the hem evened round the head: a profile far longer than its neighbour is cut back along a slope, so the
    # lower edge climbs in a curve — at the shoulder, beside the face — instead of a fin between them)
    zend = np.array([p_[:, 2].min() for p_ in prof])
    slope = spec.get("hem_slope", 0.01)
    di = np.abs(np.arange(NA)[:, None] - np.arange(NA)[None, :])
    di = np.minimum(di, NA - di)
    cut = np.maximum(zend, (zend[None, :] - slope * di).max(1))
    META.clear()
    META["len"] = np.zeros(NA)
    META["onhead"] = np.array(onhead)
    META["side"] = np.array(sides)
    for ia, pts in enumerate(prof):
        if cut[ia] > zend[ia] + 1e-4:
            k = int(np.argmax(pts[:, 2] < cut[ia]))
            if k > 1:
                a_, b_ = pts[k - 1], pts[k]
                t_ = (a_[2] - cut[ia]) / max(a_[2] - b_[2], 1e-9)
                pts = np.vstack([pts[:k], a_ + (b_ - a_) * t_])
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts[:, :3], axis=0), axis=1))])
        META["len"][ia] = L[-1]
        tt = np.linspace(0, L[-1], NZ)
        V[ia] = np.stack([np.interp(tt, L, pts[:, c]) for c in range(3)], 1)
        Vi[ia] = np.stack([np.interp(tt, L, pts[:, c]) for c in range(3, 6)], 1)
    META["inner"] = Vi
    V = sculpt(V, spec)
    # (one top point)
    V[:, 0] = V[:, 0].mean(0)
    Vi[:, 0] = Vi[:, 0].mean(0)
    META["inner"] = Vi
    return V


META = {}


def sculpt(V, spec):
    """The design's surface, as a sculptor marks it: `grooves` (depth, count round the head, wander) — the hair's
    flow from the crown down as rounded clumps with sharp valleys between; `part` — a parting's depth down the top
    at the front; `curls` (count, radii, height, from-height over the eyes) — round clusters standing out of the
    mass. All pushed out from the head's middle; faded at the crown where every profile meets."""
    NA, NZ, _ = V.shape
    rng = np.random.default_rng(11)
    ctr = np.array([O[0], O[1], ez])
    D = V - ctr
    Dn = D / (np.linalg.norm(D, axis=2, keepdims=True) + 1e-9)
    A = (-math.pi + 2 * math.pi * np.arange(NA) / NA)[:, None] * np.ones((1, NZ))
    Zi = np.ones((NA, 1)) * np.linspace(0, 1, NZ)[None, :]
    crown = smooth(0.03, 0.16, Zi)
    disp = np.zeros((NA, NZ))
    if spec.get("grooves"):
        depth, count, wander = spec["grooves"]
        for octave, (k, amp) in enumerate(((1.0, 1.0), (2.3, 0.45))):
            ph = rng.uniform(0, 6.3, 3)
            x = 0.5 * count * k * A + wander * (np.sin(5.0 * Zi + ph[0]) + 0.5 * np.sin(13.0 * Zi + ph[1] + 3 * A))
            disp += depth * amp * (np.abs(np.sin(x)) - 0.64)
        s_ = Zi * META["len"][:, None]
        edge = np.where(META["onhead"][:, None], smooth(0.0, 0.03, META["len"][:, None] - s_), 1.0)
        thick = np.linalg.norm(V - META["inner"], axis=2)
        disp *= crown * edge * np.clip(thick / 0.008, 0, 1)
    if spec.get("part"):
        top = smooth(0.04, 0.08, V[:, :, 2] - ez)
        disp -= spec["part"] * np.exp(-(((A - spec.get("part_at", 0.0)) / 0.045) ** 2)) * top
    V = V + Dn * disp[:, :, None]
    if spec.get("curls"):
        n, (r0, r1), h, above = spec["curls"]
        flat = V.reshape(-1, 3)
        dn = Dn.reshape(-1, 3)
        ok = np.where((Zi.reshape(-1) > 0.02) & (flat[:, 2] - ez > above))[0]
        C = flat[rng.choice(ok, n)]
        R = rng.uniform(r0, r1, n)
        Hh = h * rng.uniform(0.6, 1.0, n)
        bump = np.zeros(len(flat))
        for i0 in range(0, n, 64):
            d2 = ((flat[:, None, :] - C[None, i0:i0 + 64, :]) ** 2).sum(2)
            bump = np.maximum(bump, (Hh[i0:i0 + 64] * np.exp(-d2 / R[i0:i0 + 64] ** 2)).max(1))
        s_ = Zi * META["len"][:, None]
        edge = np.where(META["onhead"][:, None], smooth(0.0, 0.02, META["len"][:, None] - s_), 1.0)
        flat = flat + dn * (bump * (crown * edge).reshape(-1))[:, None]
        V = flat.reshape(NA, NZ, 3)
    return V


def math_skin(u, q):
    hit = tree.ray_cast(Vector((float(O[0]), float(O[1]), float(q[2]))), Vector(tuple(map(float, u))), 0.5)
    return hit[3] if hit[0] is not None else 0.0


BEARDS = {
    # a full beard, groomed: close on the cheeks, fuller along the jaw, longest and squared at the chin (photos:
    # short/c2, c8). Where it grows, drawn on the skin round the face (|th|: 0 the chin's middle … 1.45 the
    # sideburn by the ear): `top` its upper edge (over the eyes, m; the cheek line, the moustache under the nose),
    # `bottom` its lower edge down the neck; `len` its length by depth under the eyes
    "beard": {"top": [(0.0, -0.056), (0.2, -0.058), (0.32, -0.054), (0.6, -0.038), (1.0, -0.022), (1.3, -0.008), (1.45, -0.002)],
              "bottom": [(0.0, -0.185), (0.5, -0.175), (0.9, -0.15), (1.2, -0.11), (1.45, -0.06)],
              "len": [(-0.01, 0.004), (0.03, 0.006), (0.06, 0.008), (0.09, 0.016), (0.12, 0.026), (0.16, 0.034)],
              "chin": 0.012, "tufts": (420, (0.005, 0.009), 0.0035)},
}
_FULL = BEARDS["beard"]
BEARDS.update({
    # (cut down from the full beard's outline: boxed shorter and squared, goatee round the mouth, a moustache, a
    # chinstrap along the jaw and up the sideburns, muttonchops on the cheeks)
    "boxed": {**_FULL, "bottom": [(0.0, -0.175), (0.5, -0.167), (0.9, -0.145), (1.2, -0.11), (1.45, -0.06)],
              "len": [(-0.01, 0.003), (0.03, 0.005), (0.06, 0.007), (0.09, 0.011), (0.12, 0.015), (0.16, 0.018)],
              "chin": 0.004},
    "goatee": {**_FULL, "a_max": 0.42, "bottom": [(0.0, -0.172), (0.5, -0.16), (1.45, -0.1)],
               "len": [(0.0, 0.006), (0.06, 0.008), (0.1, 0.014), (0.14, 0.02), (0.17, 0.022)], "chin": 0.008},
    "mustache": {**_FULL, "a_max": 0.38, "moust_only": True, "len": [(0.0, 0.008), (0.2, 0.009)], "chin": 0.0},
    "chinstrap": {**_FULL, "band": 0.034, "len": [(0.0, 0.006), (0.2, 0.007)], "chin": 0.0,
                  "bottom": [(0.0, -0.172), (0.5, -0.16), (0.9, -0.132), (1.2, -0.098), (1.45, -0.05)],
                  "top": [(0.0, -0.11), (0.6, -0.11), (1.0, -0.06), (1.3, -0.008), (1.45, -0.002)]},
    "muttonchops": {**_FULL, "a_min": 0.8, "len": [(0.0, 0.009), (0.1, 0.013), (0.2, 0.014)], "chin": 0.0},
})


def beard_field(spec, X, lips=True):
    """How far inside the beard's outline each point is (m): a smooth field, so its edge is a clean line."""
    th = np.arctan2(X[:, 0] - O[0], -(X[:, 1] - O[1]))
    a = np.abs(th)
    zr = X[:, 2] - ez
    # (the lips bare: the upper's red ~8.5 mm over the seam, the lower's down to ~14 mm under it)
    lips_e = np.sqrt(((X[:, 0] - O[0]) / 0.027) ** 2 + ((X[:, 2] - lip_z + 0.003) / 0.0115) ** 2)
    terms = [interp(spec["top"], a) - zr, zr - interp(spec["bottom"], a), (1.48 - a) * 0.08,
             np.where((X[:, 1] < O[1] - 0.03) & lips, (lips_e - 1) * 0.0115, 1.0),
             O[1] - 0.02 - 0.3 * np.maximum(0.0, -0.05 - zr) - X[:, 1]]
    # (the other beards are the full one's outline cut down: round the mouth only (a_max), the cheeks only
    # (a_min), a band along the jaw and up the sideburns (band), over the lip only (moust_only))
    if "a_max" in spec:
        terms.append((spec["a_max"] - a) * 0.08)
    if "a_min" in spec:
        terms.append((a - spec["a_min"]) * 0.08)
    if "band" in spec:
        terms.append(interp(spec["bottom"], a) + spec["band"] + 0.09 * smooth(1.0, 1.4, a) - zr)
    if spec.get("moust_only"):
        terms.append(X[:, 2] - lip_z - 0.004)
    return np.minimum.reduce(terms)


def beard(spec):
    """A beard's mass on the skin: the body's surface round the outline, cut finer, each point out along the
    skin's normal by its length at that depth under the eyes, thinned to nothing at the outline and dived under the
    skin past it (so the edge is the field's line, not the body's triangles); the chin let down; tufts."""
    f0 = beard_field(spec, P)
    grow = f0 > -0.012
    bm = bmesh.new()
    vmap = {}
    for t in TRI:
        if grow[t].all():
            vs = []
            for i in t:
                i = int(i)
                if i not in vmap:
                    vmap[i] = bm.verts.new(tuple(map(float, P[i])))
                vs.append(vmap[i])
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    bm.verts.ensure_lookup_table()
    X = np.array([v.co[:] for v in bm.verts])
    Nn = np.zeros_like(X)
    for k, x in enumerate(X):
        loc, nn, _, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        X[k] = loc
        Nn[k] = nn
    f = beard_field(spec, X)
    under = ez - X[:, 2]
    w = smooth(0.0, 0.006, f)
    L = interp(spec["len"], under) * w + 0.0025 * smooth(-0.003, 0.003, f) - 0.0015
    # (tufts: small rounded clumps over it, as long as the beard there allows)
    n, (r0, r1), h = spec["tufts"]
    rng = np.random.default_rng(5)
    inside = np.where(f > 0.004)[0]
    C = X[rng.choice(inside, n)]
    R = rng.uniform(r0, r1, n)
    bump = np.zeros(len(X))
    for i0 in range(0, n, 64):
        d2 = ((X[:, None, :] - C[None, i0:i0 + 64, :]) ** 2).sum(2)
        bump = np.maximum(bump, np.exp(-d2 / R[i0:i0 + 64] ** 2).max(1))
    L = L + h * bump * w * smooth(0.004, 0.02, interp(spec["len"], under))
    Y = X + Nn * L[:, None]
    chin = spec["chin"] * smooth(0.1, 0.16, under) * smooth(0.06, 0.0, np.abs(X[:, 0] - O[0])) * w
    Y[:, 2] -= chin
    for k, v in enumerate(bm.verts):
        v.co = Vector(tuple(map(float, Y[k])))
    m = bpy.data.meshes.new("clay-beard")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("clay-beard", m)
    bpy.context.scene.collection.objects.link(o)
    sm = o.modifiers.new("smooth", "SMOOTH")
    sm.iterations = 2
    sd = o.modifiers.new("sub", "SUBSURF")
    sd.levels = 1
    sd.render_levels = 1
    for p in m.polygons:
        p.use_smooth = True
    return o


def mesh_from(V, name, meet):
    NA, NZ, _ = V.shape
    verts = V.reshape(-1, 3)
    faces = []
    for ia in range(NA):
        ib = (ia + 1) % NA
        for iz in range(NZ - 1):
            # (no face across the shoulder's split — front and back go their ways — nor across any seam
            # stretched far wider than hair lies)
            sa, sb = META["side"][ia], META["side"][ib]
            if sa and sb and sa != sb and V[ia, iz + 1][2] < neck_z + 0.03:
                continue
            if max(np.linalg.norm(V[ia, iz] - V[ib, iz]), np.linalg.norm(V[ia, iz + 1] - V[ib, iz + 1])) > 0.05:
                continue
            faces.append((ia * NZ + iz, ib * NZ + iz, ib * NZ + iz + 1, ia * NZ + iz + 1))
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, x)) for x in verts], [], faces)
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    # (smoothed as clay: a subdivision, smooth shading)
    sd = o.modifiers.new("sub", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    for p in m.polygons:
        p.use_smooth = True
    return o


def tails(spec):
    """A tied style's tails as clay: from each tie on the head (over the eyes, behind the ears' middle, to the
    side, m) out off the head, then hanging, kept off the body; tapering — or a braid's plaits."""
    out = []
    for tl in spec.get("tails", []):
        zr, back, side = tl["at"]
        hit = tree.find_nearest(Vector((float(O[0] + side), float(O[1] + back), float(ez + zr))))
        c, n = np.array(hit[0]), np.array(hit[1])
        L, W = tl["len"], tl["width"]
        pts = [c + n * W * 0.35]
        d = n.copy()
        step = 0.006
        for i in range(int(L / step)):
            g = smooth(0.0, 0.045, (i + 1) * step)
            dn = d * (1 - g) + np.array([0.0, 0.03, -1.0]) * g
            dn /= np.linalg.norm(dn)
            q = pts[-1] + dn * step
            loc, nn, _, dist = tree.find_nearest(Vector(tuple(map(float, q))))
            h = (q - np.array(loc)) @ np.array(nn)
            if h < W * 0.5 + 0.01:
                q = q + np.array(nn) * (W * 0.5 + 0.01 - h)
            pts.append(q)
        pts = np.array(pts)
        T = np.gradient(pts, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        NS = 20
        verts, faces = [], []
        for i, (p_, t_) in enumerate(zip(pts, T)):
            s_ = i / (len(pts) - 1)
            r = W * 0.5 * (1 - 0.55 * s_ ** 1.6) * smooth(0.0, 0.08, s_ + 0.03)
            if tl.get("kind") == "braid":
                r = W * 0.5 * (0.8 - 0.35 * s_) * (0.82 + 0.18 * abs(math.sin(s_ * L / 0.022 * math.pi)))
            a_ = np.cross(t_, [0, 0, 1.0]) if abs(t_[2]) < 0.9 else np.cross(t_, [1.0, 0, 0])
            a_ /= np.linalg.norm(a_)
            b_ = np.cross(t_, a_)
            for k in range(NS):
                ang = 2 * math.pi * k / NS
                verts.append(p_ + (a_ * math.cos(ang) + b_ * math.sin(ang)) * r)
        for i in range(len(pts) - 1):
            for k in range(NS):
                k2 = (k + 1) % NS
                faces.append((i * NS + k, i * NS + k2, (i + 1) * NS + k2, (i + 1) * NS + k))
        m = bpy.data.meshes.new("tail")
        m.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
        m.update()
        o = bpy.data.objects.new("tail", m)
        bpy.context.scene.collection.objects.link(o)
        sd = o.modifiers.new("sub", "SUBSURF")
        sd.levels = 1
        sd.render_levels = 1
        for pl in m.polygons:
            pl.use_smooth = True
        out.append(o)
    return out


def knot(spec):
    if "knot" not in spec:
        return None
    zr, back, R, r = spec["knot"][:4]
    side = spec["knot"][4] if len(spec["knot"]) > 4 else 0.0
    c = Vector((float(O[0] + side), float(O[1] + back), float(ez + zr)))
    axis = (c - Vector(tuple(map(float, (O[0], O[1], ez - 0.02))))).normalized()
    q = axis.to_track_quat("Z", "Y")
    parts = []
    # (a wound bun: a thick ring, its hole filled by a low dome)
    for k, (rr, mr, up) in enumerate(((R, r, 0.0), (0.0, R * 1.05, r * 0.45))):
        at = c + axis * up
        if rr > 0:
            bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=mr, major_segments=48, minor_segments=16,
                                             location=at, rotation=q.to_euler())
        else:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=mr, segments=32, ring_count=16, location=at)
            bpy.context.active_object.scale = (1, 1, 0.62)
            bpy.context.active_object.rotation_euler = q.to_euler()
        parts.append(bpy.context.active_object)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    for p in o.data.polygons:
        p.use_smooth = True
    o.name = "knot"
    return o


if not LIB:
    # ── the scene: only the body, the eyes, the brows; clay ─────────────────────────────────────────────────
    keep = {"body", "eyes", "brows", "lashes"}
    for o in bpy.data.objects:
        if o.type == "MESH" and o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                kb.value = 0.0
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name not in keep:
            o.hide_render = True
            o.hide_viewport = True
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = "OBJECT"
    sh.show_cavity = True
    sh.cavity_type = "BOTH"
    sh.show_shadows = True
    sc.render.resolution_x = 560
    sc.render.resolution_y = 560
    sc.render.film_transparent = False
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.color = (0.9, 0.88, 0.85)
    sh.background_type = "WORLD"
    body.color = (0.86, 0.72, 0.62, 1)
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 70
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    look = Vector((float(O[0]), float(O[1]), float(ez - 0.03)))


    def shoot(path, th, up=0.04, dist=0.95):
        d = Vector((math.sin(th), -math.cos(th), up)).normalized()
        cam.location = look + d * dist
        cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)


    for style in WANT:
        if style in BEARDS:
            o = beard(BEARDS[style])
            o.color = (0.3, 0.24, 0.2, 1)
            for nm, th in (("front", 0.0), ("threeq", 0.75), ("side", 1.5708), ("back", math.pi)):
                shoot(os.path.join(OUT, f"{style}-{nm}.png"), th)
            o.hide_render = True
            print("wrote", style)
            continue
        spec = DESIGNS[style]
        V = loft(spec)
        o = mesh_from(V, f"clay-{style}", spec.get("meet"))
        o.color = (0.34, 0.27, 0.22, 1)
        k = knot(spec)
        if k:
            k.color = (0.34, 0.27, 0.22, 1)
        tls = tails(spec)
        for t_ in tls:
            t_.color = (0.34, 0.27, 0.22, 1)
        np.savez(os.path.join(OUT, f"{style}.npz"), V=V)
        for nm, th in (("front", 0.0), ("threeq", 0.75), ("side", 1.5708), ("back", math.pi)):
            shoot(os.path.join(OUT, f"{style}-{nm}.png"), th)
        o.hide_render = True
        if k:
            k.hide_render = True
        for t_ in tls:
            t_.hide_render = True
        print("wrote", style)
    sys.stdout.flush()
