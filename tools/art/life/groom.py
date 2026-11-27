# Plan 132 — the groom: every hairstyle and beard made on the new body's own head (Blender Studio's, plan 131) as
# layered strand cards on the shared strand sheets (bake_strands.py → public/life/hair/strands-*.ktx2), with a scalp
# layer under the hair: a soft painted hairline.
#   blender -b <bs-WHO.blend: build_bs.py with BS_DEBUG> -P tools/art/life/groom.py -- OUT_DIR [STYLE,STYLE…|all]
# writes OUT_DIR/hair-STYLE.glb and OUT_DIR/beard-STYLE.glb: the rig and its meshes — wear-…-groom (the cards; its
# node's extras name its sheet), wear-…-scalp (the hairline; hair only). No texture inside: the game loads the
# sheets once (life-people.ts hairSheet).
#
# A style is a guide field: roots on the scalp inside its hairline (or a region of it), each grown from a comb
# direction (away from a part, back, up, out, to a tie) into a strand that keeps off the head and the body by its
# layer's offset, bends under its own weight and stays out of the face; each guide a card along it — flat to what's
# under it, tapering — or a ringlet coiled round it, a lock's tube, a braid; its tile of the sheet by its layer
# (the inner volume dense and wide, the outer thinner, the wisps sparse). Ties gather the hair to a point: a knot
# wound there (a bun), or a tail hanging from it (a ponytail, pigtails, braids).
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1] if len(argv) > 1 else "all"
SEED = int(os.environ.get("GROOM_SEED", "7"))
WOMAN = "woman" in os.path.basename(bpy.data.filepath)
COLS, ROWS = 16, 1  # the sheets' tiles (bake_strands.py)
TILE_L = 0.32  # a tile's length on the head (m)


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
Nv = np.array([mw.to_3x3() @ v.normal for v in me.vertices])
Nv /= np.maximum(np.linalg.norm(Nv, axis=1, keepdims=True), 1e-9)
full_tree = BVHTree.FromPolygons([tuple(map(float, x)) for x in P], [tuple(map(int, t)) for t in TRI])

eyes = bpy.data.objects.get("eyes")
E = np.array([eyes.matrix_world @ v.co for v in eyes.data.vertices]) if eyes else P[head_w > 0.5]
ez = float(E[:, 2].mean())
H = np.where(head_w > 0.5)[0]
crown = P[H][np.argmax(P[H][:, 2])]
ear = {}
for S, sx in (("L", 1), ("R", -1)):
    m = H[(np.abs(P[H, 2] - (ez - 0.015)) < 0.02) & (P[H, 0] * sx > 0)]
    ear[S] = P[m][np.argmax(P[m][:, 0] * sx)]
C = (ear["L"] + ear["R"]) / 2
C[2] = ez - 0.005
neck_z = float((rig.matrix_world @ rig.data.bones["neck"].head_local)[2])
chin_z = float(P[H][(np.abs(P[H, 0]) < 0.01) & (P[H, 1] < C[1] - 0.04)][:, 2].min())
print(f"  head: eyes {ez:.3f}, crown {crown[2]:.3f}, ears ±{(ear['L'][0] - ear['R'][0]) / 2:.3f}, chin {chin_z:.3f}, neck {neck_z:.3f}")


def azim(X):
    return np.arctan2(X[..., 0] - C[0], -(X[..., 1] - C[1]))


# the hairline: how high over the eyes it runs round the head (|azimuth|: 0 the forehead, π the nape)
HAIRLINE = [(0.0, 0.072), (0.45, 0.068), (0.75, 0.058), (1.05, 0.036), (1.22, 0.0), (1.32, -0.028),
            (1.45, 0.004), (1.62, 0.012), (1.85, -0.02), (2.3, -0.055), (3.2, -0.072)]  # fmt: skip


def density(X, spec=None):
    """How much hair grows at each point (0…1): over the hairline, softly; not the ears; in the style's region."""
    spec = spec or {}
    a = np.abs(azim(X))
    h = X[:, 2] - ez
    line = interp(HAIRLINE, a) + spec.get("hairline_up", 0.0)
    d = smooth(line - 0.003, line + 0.009, h)
    for S in "LR":
        d *= smooth(0.022, 0.032, np.linalg.norm(X - ear[S], axis=1))
    if "strip" in spec:
        w = spec["strip"]
        d *= smooth(w + 0.006, w - 0.002, np.abs(X[:, 0] - C[0]))
    if "top" in spec:
        d *= smooth(spec["top"] - 0.006, spec["top"] + 0.008, h)
    return d


# (what hair keeps off: the body without its ears — round each a smooth ball, so hair flows over an ear instead of
# following its folds and crossing itself)
_no_ear = np.ones(len(P), dtype=bool)
for S in "LR":
    _no_ear &= np.linalg.norm(P - ear[S], axis=1) > 0.03
hull = BVHTree.FromPolygons([tuple(map(float, x)) for x in P], [tuple(map(int, t)) for t in TRI[_no_ear[TRI].all(1)]])
EAR_BALL = {S: (ear[S] - np.array([math.copysign(0.012, ear[S][0] - C[0]), -0.004, 0.0]), 0.028) for S in "LR"}


def nearest(x):
    loc, n, fi, d = hull.find_nearest(Vector(x))
    loc, n = np.array(loc), np.array(n)
    for c, r in EAR_BALL.values():
        dv = x - c
        dl = np.linalg.norm(dv)
        if r + 0.01 > dl > 1e-6:
            bp = c + dv / dl * r
            if np.linalg.norm(x - bp) < np.linalg.norm(x - loc) or (x - loc) @ n < 0:
                loc, n = bp, dv / dl
    return loc, n


def resample(pts, n):
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, pts[:, k]) for k in range(3)], 1), s[-1]


skin_kd = KDTree(len(P))
for i, x in enumerate(P):
    skin_kd.insert(Vector(x), i)
skin_kd.balance()
KEYS = {k.name: np.array([mw @ d.co for d in k.data]) - P for k in me.shape_keys.key_blocks[1:]
        if not k.name.startswith("c")} if me.shape_keys else {}  # fmt: skip

# ── the styles ──────────────────────────────────────────────────────────────────────────────────────────
# length: (|azimuth| 0 front … π back, m from the root) knots; part: "centre" | "side" | "back" | "up" | "out" |
# None (to its tie); fall: how soon gravity takes it (0 combed along the head); lift: off the head (m); layers:
# (cards, width m, offset m, tiles[, "card" | "ring" | "tube"]); face: kept out of the face ("brow": a fringe may
# come down to the brows); trim: the lowest it hangs by |azimuth| (over the eyes, m); cut: a bob's line (over the
# eyes); ties: [{at: (over the eyes, behind the ears' middle, to the side), knot: (half sizes), tail: {…}}];
# sheet: "straight" | "curly"; region: strip (a mohawk's half width), top (only over this height); scalp: how full
# the scalp layer is (cornrows' rows show it between them)
L_IN = (0, 1, 2, 3)
L_MID = (4, 5, 6, 7)
L_OUT = (8, 9, 10, 11, 12, 13)
L_WISP = (14, 15)


def layers(k, w, off=1.0, wisps=True):
    """The usual four layers, k× as many cards, w× as wide, off× as far out."""
    out = [(int(380 * k), 0.03 * w, 0.004 * off, L_IN), (int(360 * k), 0.022 * w, 0.011 * off, L_MID),
           (int(380 * k), 0.013 * w, 0.018 * off, L_OUT)]  # fmt: skip
    if wisps:
        out.append((int(140 * k), 0.007 * w, 0.022 * off, L_WISP))
    return out


SHORT_TRIM = [(0.0, -0.2), (1.0, -0.2), (1.15, 0.0), (1.45, 0.012), (1.9, 0.0), (2.4, -0.2), (3.2, -0.2)]
STYLES = {
    # ── long and mid ─────────────────────────────────────────────────────────────────────────────────────
    "long": {"part": "centre", "length": [(0.0, 0.26), (0.8, 0.30), (1.6, 0.34), (3.2, 0.38)], "fall": 0.5,
             "lift": 0.012, "wave": (0.004, 0.11), "twist": 0.5, "layers": layers(1.0, 1.0), "face": True},
    "waist": {"part": "centre", "length": [(0.0, 0.34), (0.8, 0.45), (1.6, 0.55), (3.2, 0.62)], "fall": 0.45,
              "lift": 0.012, "wave": (0.003, 0.13), "twist": 0.4, "layers": layers(1.1, 1.0), "face": True},
    "swept": {"part": "side", "length": [(0.0, 0.24), (0.8, 0.28), (1.6, 0.32), (3.2, 0.36)], "fall": 0.45,
              "lift": 0.014, "wave": (0.005, 0.1), "twist": 0.5, "layers": layers(1.0, 1.0), "face": "brow"},
    "wavy": {"part": "side", "length": [(0.0, 0.24), (0.8, 0.28), (1.6, 0.31), (3.2, 0.34)], "fall": 0.5,
             "lift": 0.016, "wave": (0.008, 0.085), "twist": 0.6, "layers": layers(1.0, 1.0, 1.2), "face": True},
    "curtain": {"part": "centre", "length": [(0.0, 0.17), (0.8, 0.2), (1.6, 0.22), (3.2, 0.24)], "fall": 0.45,
                "lift": 0.013, "wave": (0.004, 0.1), "twist": 0.5, "layers": layers(0.9, 0.9), "face": True,
                "fringe": 0.3},
    "bob": {"part": "side", "length": [(0.0, 0.2), (0.8, 0.22), (1.6, 0.22), (3.2, 0.2)], "fall": 0.5,
            "lift": 0.014, "cut": -0.075, "twist": 0.3, "layers": layers(0.95, 0.95), "face": True},
    # ── curls ────────────────────────────────────────────────────────────────────────────────────────────
    "curly": {"part": "centre", "length": [(0.0, 0.08), (0.6, 0.11), (1.2, 0.14), (3.2, 0.17)], "fall": 0.6,
              "lift": 0.02, "ring": (0.004, 0.0085, 0.024), "sheet": "curly", "face": True,
              "layers": [(260, 0.028, 0.006, L_IN), (200, 0.022, 0.014, L_MID), (420, 0.014, 0.02, L_OUT, "ring"),
                         (190, 0.012, 0.03, L_MID, "ring")]},  # fmt: skip
    # (an afro: a rounded mass — its hair laid on shells round the head, 1 to 4.5 cm out, combed every way along
    # them, the outer ones coiled; grown straight out from the scalp it read as a sea urchin)
    "afro": {"part": "shell", "length": [(0.0, 0.05), (3.2, 0.05)], "fall": 0.0, "lift": 0.0, "jitter": 0.0,
             "ring": (0.004, 0.006, 0.008), "ring_segs": 4, "sheet": "curly", "face": True, "hairline_up": -0.004,
             "layers": [(420, 0.03, 0.008, L_IN), (420, 0.03, 0.018, L_IN), (420, 0.028, 0.028, L_MID),
                        (380, 0.016, 0.036, L_OUT, "ring"), (220, 0.014, 0.045, L_MID, "ring")]},  # fmt: skip
    "locs": {"part": "centre", "length": [(0.0, 0.2), (0.8, 0.26), (1.6, 0.3), (3.2, 0.32)], "fall": 0.45,
             "lift": 0.01, "sheet": "curly", "face": True, "tube": 0.0062,
             "layers": [(120, 0.022, 0.004, L_IN), (170, 0.016, 0.01, L_IN, "rope")]},
    "twists": {"part": "centre", "length": [(0.0, 0.12), (0.8, 0.15), (1.6, 0.17), (3.2, 0.18)], "fall": 0.5,
               "lift": 0.012, "sheet": "curly", "face": True, "tube": 0.0048, "twist2": 0.016,
               "layers": [(140, 0.022, 0.004, L_IN), (210, 0.011, 0.01, L_IN, "rope")]},
    # ── short ────────────────────────────────────────────────────────────────────────────────────────────
    "short": {"part": "side", "length": [(0.0, 0.07), (0.9, 0.055), (1.5, 0.03), (2.4, 0.026), (3.2, 0.018)],
              "trim": SHORT_TRIM, "fall": 0.15, "lift": 0.009, "jitter": 0.45, "twist": 0.6, "face": True,
              "layers": [(900, 0.016, 0.002, L_IN), (700, 0.012, 0.006, L_MID), (600, 0.008, 0.01, L_OUT), (120, 0.005, 0.012, L_WISP)]},  # fmt: skip
    "sidepart": {"part": "side", "length": [(0.0, 0.08), (0.9, 0.06), (1.5, 0.028), (2.4, 0.024), (3.2, 0.016)],
                 "trim": SHORT_TRIM, "fall": 0.1, "lift": 0.007, "jitter": 0.12, "twist": 0.3, "face": True,
                 "layers": [(900, 0.016, 0.002, L_IN), (750, 0.012, 0.005, L_MID), (500, 0.008, 0.008, L_OUT), (60, 0.005, 0.01, L_WISP)]},  # fmt: skip
    "crew": {"part": "back", "length": [(0.0, 0.035), (0.9, 0.03), (1.5, 0.015), (3.2, 0.012)], "trim": SHORT_TRIM,
             "fall": 0.05, "lift": 0.004, "jitter": 0.35, "twist": 0.5, "face": True,
             "layers": [(1100, 0.012, 0.0015, L_IN), (900, 0.009, 0.004, L_MID), (500, 0.006, 0.006, L_OUT)]},
    "buzz": {"part": "back", "length": [(0.0, 0.009), (3.2, 0.008)], "fall": 0.0, "lift": 0.001, "jitter": 0.5,
             "twist": 0.4, "face": True, "layers": [(2200, 0.008, 0.0008, L_MID), (1400, 0.006, 0.0018, L_OUT)]},
    "fade": {"part": "back", "length": [(0.0, 0.02), (3.2, 0.015)], "fall": 0.02, "lift": 0.002, "jitter": 0.45,
             "twist": 0.4, "face": True, "fade": (0.025, 0.07),
             "layers": [(1600, 0.01, 0.001, L_MID), (1000, 0.007, 0.0025, L_OUT)]},
    "slick": {"part": "back", "length": [(0.0, 0.12), (0.9, 0.1), (1.5, 0.05), (3.2, 0.04)], "trim": SHORT_TRIM,
              "fall": 0.25, "lift": 0.004, "twist": 0.15, "face": True, "gloss": True,
              "layers": [(700, 0.018, 0.002, L_IN), (650, 0.013, 0.005, L_MID), (380, 0.008, 0.007, L_OUT)]},
    "quiff": {"part": "up", "length": [(0.0, 0.09), (0.7, 0.07), (1.3, 0.025), (3.2, 0.02)], "trim": SHORT_TRIM,
              "fall": 0.18, "lift": 0.012, "jitter": 0.2, "twist": 0.5, "face": True, "up_front": True,
              "layers": [(900, 0.016, 0.002, L_IN), (700, 0.012, 0.007, L_MID), (500, 0.008, 0.012, L_OUT), (80, 0.005, 0.014, L_WISP)]},  # fmt: skip
    "pixie": {"part": "side", "length": [(0.0, 0.09), (0.8, 0.07), (1.5, 0.035), (3.2, 0.03)], "trim": SHORT_TRIM,
              "fall": 0.25, "lift": 0.01, "jitter": 0.3, "twist": 0.5, "face": "brow", "fringe": 0.6,
              "layers": [(900, 0.016, 0.002, L_IN), (700, 0.012, 0.006, L_MID), (500, 0.008, 0.01, L_OUT), (100, 0.005, 0.012, L_WISP)]},  # fmt: skip
    "spiky": {"part": "up", "length": [(0.0, 0.06), (1.0, 0.055), (1.6, 0.03), (3.2, 0.025)], "trim": SHORT_TRIM,
              "fall": 0.0, "lift": 0.006, "jitter": 0.5, "twist": 0.4, "face": True, "taper": True,
              "layers": [(700, 0.014, 0.002, L_IN), (700, 0.01, 0.006, L_OUT), (300, 0.007, 0.009, L_WISP)]},
    "mohawk": {"part": "up", "length": [(0.0, 0.08), (3.2, 0.07)], "fall": 0.0, "lift": 0.006, "jitter": 0.25,
               "twist": 0.3, "face": True, "strip": 0.028, "taper": True, "shaved": True,
               "layers": [(500, 0.016, 0.002, L_IN), (420, 0.012, 0.007, L_OUT), (120, 0.007, 0.01, L_WISP)]},
    "undercut": {"part": "back", "length": [(0.0, 0.13), (0.9, 0.11), (3.2, 0.09)], "fall": 0.12, "lift": 0.012,
                 "twist": 0.4, "jitter": 0.15, "face": True, "top": 0.045, "shaved": True,
                 "layers": [(600, 0.018, 0.003, L_IN), (520, 0.013, 0.008, L_MID), (320, 0.009, 0.012, L_OUT)]},
    # ── tied ─────────────────────────────────────────────────────────────────────────────────────────────
    "bun": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.003, "face": False,
            "ties": [{"at": (0.025, 0.088, 0.0), "knot": (0.034, 0.024, 0.03), "knot_cards": 260}],
            "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT), (60, 0.006, 0.01, L_WISP)]},  # fmt: skip
    "messybun": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.007, "face": False,
                 "jitter": 0.2, "loose": 0.12,
                 "ties": [{"at": (0.06, 0.07, 0.0), "knot": (0.04, 0.03, 0.035), "knot_cards": 320, "knot_loose": 0.35}],
                 "layers": [(650, 0.022, 0.003, L_IN), (600, 0.016, 0.007, L_MID), (380, 0.011, 0.011, L_OUT), (200, 0.006, 0.013, L_WISP)]},  # fmt: skip
    "topknot": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.003, "face": False,
                "ties": [{"at": (0.105, 0.02, 0.0), "knot": (0.03, 0.03, 0.026), "knot_cards": 220}],
                "layers": [(650, 0.022, 0.002, L_IN), (550, 0.016, 0.005, L_MID), (300, 0.011, 0.008, L_OUT)]},
    "manbun": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.005, "face": False,
               "ties": [{"at": (0.075, 0.07, 0.0), "knot": (0.03, 0.024, 0.026), "knot_cards": 200}],
               "layers": [(650, 0.022, 0.002, L_IN), (550, 0.016, 0.006, L_MID), (320, 0.011, 0.009, L_OUT), (60, 0.006, 0.011, L_WISP)]},  # fmt: skip
    "ponytail": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.004, "face": False,
                 "ties": [{"at": (0.01, 0.092, 0.0), "tail": {"len": 0.28, "n": 420, "width": 0.022}}],
                 "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT), (60, 0.006, 0.01, L_WISP)]},  # fmt: skip
    "highpony": {"part": None, "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.004, "face": False,
                 "ties": [{"at": (0.07, 0.075, 0.0), "tail": {"len": 0.3, "n": 440, "width": 0.022}}],
                 "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT), (60, 0.006, 0.01, L_WISP)]},  # fmt: skip
    "pigtails": {"part": "centre", "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.004, "face": False,
                 "ties": [{"at": (-0.005, 0.035, 0.078), "tail": {"len": 0.22, "n": 260, "width": 0.018}},
                          {"at": (-0.005, 0.035, -0.078), "tail": {"len": 0.22, "n": 260, "width": 0.018}}],
                 "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT)]},
    "braids": {"part": "centre", "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.004, "face": False,
               "ties": [{"at": (-0.012, 0.03, 0.076), "tail": {"len": 0.3, "kind": "braid", "width": 0.034}},
                        {"at": (-0.012, 0.03, -0.076), "tail": {"len": 0.3, "kind": "braid", "width": 0.034}}],
               "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT)]},
    "halfup": {"part": "centre", "length": [(0.0, 0.26), (0.8, 0.30), (1.6, 0.34), (3.2, 0.38)], "fall": 0.5,
               "lift": 0.012, "wave": (0.004, 0.11), "twist": 0.5, "face": True, "tie_top": 0.045,
               "ties": [{"at": (0.05, 0.088, 0.0), "knot": (0.022, 0.016, 0.02), "knot_cards": 90}],
               "layers": layers(1.0, 1.0)},
    "crown": {"part": "centre", "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.004, "face": False,
              "ties": [{"at": (-0.03, 0.09, 0.0), "knot": (0.022, 0.016, 0.02), "knot_cards": 90}, {"at": (0.02, 0.07, 0.05), "crown": 0.03}],
              "layers": [(700, 0.022, 0.002, L_IN), (600, 0.016, 0.005, L_MID), (380, 0.011, 0.008, L_OUT)]},
    "cornrows": {"part": "back", "length": [(0.0, 0.3), (3.2, 0.3)], "fall": 0.0, "lift": 0.0, "face": False,
                 "rows": 9, "scalp": 0.45, "layers": []},
}
# beards: grown where the old beard's shell grows, by its density (build_bs.py moved it onto the new face);
# blen: length by how far under the eyes (m)
BEARD_LAYERS = [(800, 0.01, 0.0015, L_IN + L_MID), (900, 0.007, 0.0045, L_OUT), (380, 0.004, 0.007, L_WISP)]
for _b, _bl, _k in (
    ("full", [(0.035, 0.012), (0.07, 0.02), (0.1, 0.032), (0.15, 0.042)], 1.0),
    ("boxed", [(0.035, 0.01), (0.07, 0.014), (0.1, 0.02), (0.15, 0.024)], 1.0),
    ("goatee", [(0.035, 0.012), (0.07, 0.016), (0.1, 0.026), (0.15, 0.03)], 0.55),
    ("mustache", [(0.0, 0.014), (0.2, 0.014)], 0.35),
    ("chinstrap", [(0.0, 0.012), (0.2, 0.014)], 0.55),
    ("muttonchops", [(0.0, 0.018), (0.2, 0.022)], 0.6),
):
    # (beard hair is coarse and waves: the curl sheet, a small wave down each lock — straight, it read as felt)
    STYLES[f"beard-{_b}"] = {"beard": f"wear-beard-{_b}-fur-shell", "blen": _bl, "fall": 0.0, "lift": 0.004,
                             "twist": 0.8, "jitter": 0.35, "face": False, "part": None, "length": [(0.0, 0.02), (3.2, 0.02)],
                             "sheet": "curly", "wave": (0.0018, 0.014),
                             "layers": [(int(n * _k), w, o, t) for n, w, o, t in BEARD_LAYERS]}  # fmt: skip
STYLES["beard-stubble"] = {"beard": "wear-beard-stubble-fur-shell", "stubble": True, "layers": [], "part": None}
# the face's hair: grown where the person's own brows and lashes are (their meshes in the file), in place of them
STYLES["brows"] = {"face_part": "brows", "part": None, "fall": 0.0, "lift": 0.0003, "twist": 0.05, "jitter": 0.08,
                   "face": False, "blen": [(0.0, 0.0065), (0.02, 0.0075), (0.045, 0.0065), (0.07, 0.005)], "taper": True,
                   "u_span": 0.14, "layers": [(720, 0.0009, 0.0002, L_IN), (260, 0.0007, 0.0004, L_MID)]}  # fmt: skip
STYLES["lashes"] = {"face_part": "lashes", "part": None, "fall": 0.0, "lift": 0.0, "twist": 0.2, "jitter": 0.1, "free": True,
                    "face": False, "taper": True, "u_span": 0.18, "layers": [(360, 0.0018, 0.0004, L_IN)]}  # fmt: skip


# ── one style ──────────────────────────────────────────────────────────────────────────────────────────
class Groom:
    def __init__(self, style):
        self.style = style
        self.spec = STYLES[style]
        self.rng = np.random.default_rng(SEED + sum(map(ord, style)))
        self.VP, self.VUV, self.VN, self.FC = [], [], [], []
        self.ties = []
        for t in self.spec.get("ties", []):
            dz, dy, dx = t["at"]
            tp = np.array([C[0] + dx, C[1] + dy, ez + dz])
            hit = full_tree.find_nearest(Vector(tp))
            self.ties.append({**t, "p": np.array(hit[0]) + np.array(hit[1]) * 0.004, "n": np.array(hit[1])})
        self.face = None
        if "face_part" in self.spec:
            fo = bpy.data.objects.get(self.spec["face_part"])
            if fo is not None:
                fo.data.calc_loop_triangles()
                FP = np.array([fo.matrix_world @ v.co for v in fo.data.vertices])
                FT = np.array([t.vertices[:] for t in fo.data.loop_triangles])
                eyesC = {S: E[(E[:, 0] - C[0]) * sx > 0].mean(0) for S, sx in (("L", 1), ("R", -1))}
                eyeR = {S: float(np.linalg.norm(E[(E[:, 0] - C[0]) * sx > 0] - eyesC[S], axis=1).max()) for S, sx in (("L", 1), ("R", -1))}
                self.face = (FP, FT, eyesC, eyeR)
        self.beard = None
        if "beard" in self.spec:
            sh = bpy.data.objects[self.spec["beard"]]
            sa = np.zeros(len(sh.data.vertices) * 3)
            sh.data.attributes["_shell"].data.foreach_get("vector", sa)
            sa = sa.reshape(-1, 3)
            sp = np.array([sh.matrix_world @ v.co for v in sh.data.vertices])
            # (its innermost layer, where it grows)
            m = (sa[:, 0] < sa[:, 0].min() + 0.01) & (sa[:, 1] > 0.02)
            self.beard = (sp[m], sa[m, 1], sh, sa)

    # (roots)
    def roots(self, n):
        rng = self.rng
        if self.face is not None:
            eyesC = self.face[2]
            out = []
            for S, sx in (("L", 1), ("R", -1)):
                c = eyesC[S]
                for _ in range(n // 2):
                    if self.spec["face_part"] == "lashes":
                        # (the lid's edge: an ellipse round the eye's opening, its upper arc and its lower — just in
                        # front of the eyeball: a ray there goes through the opening into the socket)
                        upper = rng.random() < 0.88
                        th = (0.15 + 0.7 * rng.random()) * math.pi * (1 if upper else -1)
                        R = self.face[3][S]
                        dv = np.array([sx * math.cos(th) * 0.0145, -R, math.sin(th) * (0.0058 if upper else 0.005)])
                        out.append(c + dv / np.linalg.norm(dv) * (R + 0.0012))
                        continue
                    else:
                        # (a brow: a band arching over the eye — thick at its inner end, a thin tail)
                        t = rng.random()
                        x = c[0] + sx * (-0.017 + 0.049 * t)
                        hh = 0.0048 * (1 - t) + 0.0014
                        z = c[2] + 0.017 + 0.006 * math.sin(math.pi * min(1.0, t * 1.25)) + (rng.random() * 2 - 1) * hh
                    hit = full_tree.ray_cast(Vector((x, c[1] - 0.06, z)), Vector((0, 1, 0)), 0.12)
                    if hit[0] is not None:
                        out.append(np.array(hit[0]))
            return np.array(out)
        if self.beard is not None:
            X, D = self.beard[0], self.beard[1]
            pick = rng.choice(len(X), n, p=D / D.sum())
            return np.array([nearest(X[i] + rng.normal(0, 0.003, 3))[0] for i in pick])
        sd = np.where(head_w > 0.4, density(P, self.spec), 0.0)
        tri = TRI[(sd[TRI] > 0.02).any(1)]
        A, B, Cc = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
        area = np.linalg.norm(np.cross(B - A, Cc - A), axis=1) / 2 * sd[tri].mean(1)
        pick = rng.choice(len(tri), n, p=area / area.sum())
        u, v = rng.random(n), rng.random(n)
        flip = u + v > 1
        u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
        X = A[pick] + (B[pick] - A[pick]) * u[:, None] + (Cc[pick] - A[pick]) * v[:, None]
        return X[rng.random(n) < density(X, self.spec)]

    def tie_of(self, p):
        """The tie a root's hair goes to, or None (half-up: only the top's)."""
        ties = [t for t in self.ties if "crown" not in t]
        if not ties:
            return None
        if "tie_top" in self.spec and p[2] - ez < self.spec["tie_top"]:
            return None
        return min(ties, key=lambda t: np.linalg.norm(t["p"] - p))

    def comb(self, p, n):
        """The direction a root's hair leaves it."""
        spec = self.spec
        side = p[0] - C[0]
        part = spec.get("part")
        a = abs(float(azim(p[None])[0]))
        if self.face is not None:
            if self.spec["face_part"] == "lashes":
                # (out of the lid, forward and up, a curl: the upper; the lower down)
                c = self.face[2]["L" if side > 0 else "R"]
                up = 1.0 if p[2] >= c[2] else -0.7
                d = np.array([0.0, -1.0, 0.0]) + np.array([0, 0, up * 0.9]) + np.array([(p[0] - c[0]) * 25, 0, 0])
                return d / max(np.linalg.norm(d), 1e-9)
            # (a brow: out toward the temple, its inner end up, flat to the brow)
            dx = abs(side)
            d = np.array([math.copysign(1.0, side if abs(side) > 1e-4 else 1), 0.0, 0.6 * (1 - smooth(0.012, 0.03, dx)) + 0.05])
            d = d - n * (d @ n)
            return d / max(np.linalg.norm(d), 1e-9)
        if self.beard is not None:
            d = np.array([0.0, 0.0, -1.0]) + n * 0.6
            if p[2] > ez - 0.075 and p[1] < C[1] - 0.06:
                d = d + np.array([math.copysign(0.6, side if abs(side) > 1e-4 else 1), 0, 0])
            d = d - n * (d @ n) * 0.6
            return d / max(np.linalg.norm(d), 1e-9)
        tie = self.tie_of(p)
        if tie is not None:
            d = tie["p"] - p
        elif part == "centre":
            d = np.array([np.sign(side) * 1.0, 0.55, 0.05])
        elif part == "side":
            px = C[0] + 0.025
            d = np.array([1.0, 0.5, -0.1]) if p[0] - px >= 0 else np.array([-0.8, 0.7, -0.2])
        elif part == "up":
            d = n * 1.0 + np.array([0, 0.25, 0.5])
            if spec.get("up_front") and a > 0.7:
                d = np.array([0.0, 1.0, -0.2])
        elif part == "out":
            d = n + np.array([0, 0, 0.15])
        elif part == "shell":
            d = self.rng.normal(0, 1, 3)
            d = d - n * (d @ n)
        else:  # "back"
            d = np.array([0.0, 1.0, 0.1])
        if spec.get("fringe") and a < spec["fringe"] and tie is None:
            # (a fringe: forward and down over the forehead, swept a little to one side)
            d = np.array([0.35, -1.0, -0.7])
        d = d / np.linalg.norm(d)
        if tie is None and part not in ("up", "out"):
            # (round the back and the sides: down the head)
            dn = np.array([0.0, 0.0, -1.0])
            d = d * (1 - smooth(1.4, 2.6, a)) + dn * smooth(1.4, 2.6, a)
        if part not in ("up", "out"):
            d = d - n * (d @ n)
        return d / max(np.linalg.norm(d), 1e-9)

    def grow(self, p0, n0, length, off, d0=None, tie="auto", face=None):
        """A guide from its root: steps of ~6 mm, combed, then falling; kept `off` outside the body; out of the
        face; to its tie and no further."""
        spec, rng = self.spec, self.rng
        # (steps of 6 mm, or a quarter of a short strand: three steps of 6 mm made a 7 mm brow hair 18 mm long)
        step = min(0.006, length / 4)
        nseg = max(3, int(round(length / step)))
        pts = [p0 + n0 * off * 0.5]
        d = self.comb(p0, n0) if d0 is None else d0
        if spec.get("jitter"):
            ang = rng.normal(0, spec["jitter"])
            d = d * math.cos(ang) + np.cross(n0, d) * math.sin(ang)
        fall = spec.get("fall", 0.3)
        lift = spec.get("lift", 0.005)
        face = spec.get("face") if face is None else face
        wob = rng.normal(0, 0.05, 3)
        trim_j = rng.normal(0, 0.004)
        tie = self.tie_of(p0) if tie == "auto" else tie
        up = spec.get("part") in ("up", "out") and d0 is None
        for i in range(nseg):
            t = (i + 1) / nseg
            g = smooth(0.0, 1.0, t / max(fall, 1e-3)) if fall > 0 else 0
            dn = d * (1 - g) + np.array([0, 0, -1.0]) * g + wob * 0.08
            if tie is not None:
                to = tie["p"] - pts[-1]
                if np.linalg.norm(to) < 0.012:
                    break
                dn = to / np.linalg.norm(to) + wob * 0.03
            a = abs(float(azim(pts[-1][None])[0]))
            if pts[-1][2] < chin_z:
                dn = dn + np.array([0, 0.25 if a > 1.0 else -0.05, 0])
            dn /= np.linalg.norm(dn)
            q = pts[-1] + dn * step
            if not spec.get("free"):
                loc, nn = nearest(q)
                want = off + lift * min(1.0, t * 4)
                h = (q - loc) @ nn
                if h < want:
                    q = q + nn * (want - h)
            else:
                # (a lash: curling up as it grows, free of the lid it would slide along)
                d = d + np.array([0.0, 0.0, 0.35 if d[2] > -0.2 else -0.1]) * step / 0.003
            if face:
                top = ez + (0.015 if face == "brow" else 0.08)
                if chin_z - 0.01 < q[2] < top and q[1] < C[1] - 0.055 and abs(q[0] - C[0]) < 0.068:
                    q[0] = C[0] + math.copysign(0.068, q[0] - C[0] if abs(q[0] - C[0]) > 1e-4 else 1.0)
            if "trim" in spec and i > 1 and q[2] - ez < interp(spec["trim"], a) + trim_j:
                break
            if "cut" in spec and i > 1 and q[2] - ez < spec["cut"] + trim_j * 0.5:
                break
            d = (q - pts[-1]) / max(np.linalg.norm(q - pts[-1]), 1e-9)
            pts.append(q)
        pts = np.array(pts)
        if "wave" in spec and len(pts) > 3:
            amp, lam = spec["wave"]
            sl = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
            T = np.gradient(pts, axis=0)
            ph = rng.random() * 6.3
            for i in range(1, len(pts)):
                _, nn = nearest(pts[i])
                sd = np.cross(T[i], nn)
                sd /= max(np.linalg.norm(sd), 1e-9)
                pts[i] = pts[i] + sd * amp * math.sin(2 * math.pi * sl[i] / lam + ph) * min(1.0, sl[i] / 0.03)
        if not up and not spec.get("free"):
            for _ in range(4):
                pts[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
                for i in range(2, len(pts)):
                    loc, nn = nearest(pts[i])
                    h = (pts[i] - loc) @ nn
                    if h < off:
                        pts[i] = pts[i] + nn * (off - h)
        return pts

    # (cards)
    def _quads(self, n, base):
        for i in range(n - 1):
            a_, b_ = base + 2 * i, base + 2 * i + 1
            self.FC.append((a_, b_, b_ + 2, a_ + 2))

    def _tile(self, tile):
        # (a narrow card — a brow's hair, a lash — takes only the tile's middle: the whole tuft squeezed onto 2 mm
        # thinned every strand under the alpha cut)
        c = tile % COLS
        h = self.spec.get("u_span", 0.92) / 2
        return (c + 0.5 - h) / COLS, (c + 0.5 + h) / COLS, 1 - 0.002, 0.002

    def card(self, pts, width, tile, normal_from=None):
        rng = self.rng
        pts, ln = resample(pts, max(4, min(12, int(len(pts) / 3.5))))
        n = len(pts)
        T = np.gradient(pts, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
        tw = rng.normal(0, self.spec.get("twist", 0.1))
        u0, u1, vt, vb = self._tile(tile)
        base = len(self.VP)
        taper = self.spec.get("taper")
        for i in range(n):
            t = i / (n - 1)
            nn = nearest(pts[i])[1] if normal_from is None else (pts[i] - normal_from) / max(np.linalg.norm(pts[i] - normal_from), 1e-9)
            a = np.cross(T[i], nn)
            a /= max(np.linalg.norm(a), 1e-9)
            a = a * math.cos(tw * t) + nn * math.sin(tw * t)
            w = width * (0.75 + 0.35 * math.sin(math.pi * min(1.0, t * 1.4))) * (1 - (0.8 if taper else 0.35) * t)
            v = vb + (1 - t) * min(1.0, max(ln, 0.05) / TILE_L) * (vt - vb)
            for side, u in ((-1, u0), (1, u1)):
                self.VP.append(pts[i] + a * w * 0.5 * side)
                self.VUV.append((u, v))
                self.VN.append(nn)
        self._quads(n, base)

    def band(self, cs, across, normals, width, tile, widths=None):
        """A band along a path (its centres), `across` its width's direction at each, lit by `normals`."""
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(cs, axis=0), axis=1))])
        L = arc[-1]
        u0, u1, vt, vb = self._tile(tile)
        base = len(self.VP)
        n = len(cs)
        for i in range(n):
            t = i / (n - 1)
            w = (widths[i] if widths is not None else width * (0.85 + 0.15 * math.sin(math.pi * t)) * (1 - 0.25 * t))
            v = vb + (1 - arc[i] / max(L, 1e-6)) * min(1.0, max(L, 0.05) / TILE_L) * (vt - vb)
            for side, u in ((-1, u0), (1, u1)):
                self.VP.append(cs[i] + across[i] * w * 0.5 * side)
                self.VUV.append((u, v))
                self.VN.append(normals[i])
        self._quads(n, base)

    def frames(self, g, n):
        gp, ln = resample(g, n)
        T = np.gradient(gp, axis=0)
        T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
        Ns, Bs = [], []
        for i in range(n):
            _, nn = nearest(gp[i])
            N = nn - T[i] * (nn @ T[i])
            N /= max(np.linalg.norm(N), 1e-9)
            Ns.append(N)
            Bs.append(np.cross(T[i], N))
        return gp, ln, T, np.array(Ns), np.array(Bs)

    def ringlet(self, g, band, tile, r0, r1, pitch):
        """A curl: a band coiled round the lock's line (its width along the lock, its face out from it)."""
        rng = self.rng
        _, ln = resample(g, 8)
        n = max(8, int(ln / pitch * self.spec.get("ring_segs", 6)) + 2)
        gp, ln, T, Ns, Bs = self.frames(g, n)
        hand = 1 if rng.random() < 0.5 else -1
        ph = rng.random() * 6.3
        pk = pitch * (0.85 + 0.3 * rng.random())
        cs, rs = [], []
        for i in range(n):
            t = i / (n - 1)
            th = hand * 2 * math.pi * ln * t / pk + ph
            radial = math.cos(th) * Ns[i] + math.sin(th) * Bs[i]
            cs.append(gp[i] + radial * (r0 + (r1 - r0) * t))
            rs.append(radial)
        self.band(np.array(cs), T, rs, band, tile)

    def tube(self, g, r, tile, twist=0.0):
        """A lock as a tube: three bands round it (a loc), or two twisted round each other (a twist)."""
        _, ln = resample(g, 8)
        n = max(6, int(ln / 0.012))
        gp, ln, T, Ns, Bs = self.frames(g, n)
        k = 3 if not twist else 2
        for j in range(k):
            cs, ac, nr = [], [], []
            for i in range(n):
                t = i / (n - 1)
                th = 2 * math.pi * j / k + (2 * math.pi * ln * t / twist if twist else 0)
                radial = math.cos(th) * Ns[i] + math.sin(th) * Bs[i]
                rr = r * (1 - 0.2 * t) * (1.0 if not twist else 1.3)
                cs.append(gp[i] + radial * (rr if twist else rr * 0.5))
                ac.append(np.cross(T[i], radial))
                nr.append(radial)
            self.band(np.array(cs), np.array(ac), nr, 2 * r * (1.0 if not twist else 0.9), tile)

    def braid(self, g, width, tiles, brush=True):
        """Three strands over and under each other down a path: a braid."""
        _, ln = resample(g, 8)
        pitch = width * 1.5
        # (ten points a turn for a braid you look at; a rope among hundreds, four)
        n = max(8, int(ln / pitch * (10 if brush else 4)))
        gp, ln, T, Ns, Bs = self.frames(g, n)
        for k in range(3):
            cs, ac, nr = [], [], []
            for i in range(n):
                t = i / (n - 1)
                th = 2 * math.pi * ln * t / pitch + 2 * math.pi * k / 3
                taper = 1 - 0.45 * t
                off = (math.sin(th) * Bs[i] * 0.32 + math.sin(2 * th) * Ns[i] * 0.12) * width * taper
                cs.append(gp[i] + off)
                ac.append(Bs[i] * math.cos(th) * 0.4 + np.cross(T[i], Ns[i]) * 0.9)
                nr.append(Ns[i])
            ac = np.array(ac)
            ac /= np.maximum(np.linalg.norm(ac, axis=1, keepdims=True), 1e-9)
            ws = [width * 0.5 * (1 - 0.45 * i / (n - 1)) for i in range(n)]
            self.band(np.array(cs), ac, nr, width * 0.5, int(self.rng.choice(tiles)), widths=ws)
        if not brush:
            return
        # (its end: a little brush of loose hair)
        end, tn = gp[-1], T[-1]
        for _ in range(14):
            d = tn + self.rng.normal(0, 0.35, 3)
            pts = np.array([end + d * s for s in np.linspace(0, 0.05 + 0.03 * self.rng.random(), 5)])
            self.card(pts, 0.008, int(self.rng.choice(L_OUT)), normal_from=end - Ns[-1] * 0.02)

    def knot(self, tie):
        rng = self.rng
        kx, ky, kz = tie["knot"]
        out_ = tie["n"] / np.linalg.norm(tie["n"])
        up_ = np.array([0, 0, 1.0]) - out_ * out_[2]
        up_ /= np.linalg.norm(up_)
        ac_ = np.cross(up_, out_)
        ctr = tie["p"] + out_ * ky * 0.85
        loose = tie.get("knot_loose", 0.0)
        for _ in range(tie["knot_cards"]):
            ax = rng.normal(0, 1, 3)
            ax /= np.linalg.norm(ax)
            e1 = np.cross(ax, rng.normal(0, 1, 3))
            e1 /= np.linalg.norm(e1)
            e2 = np.cross(ax, e1)
            sh = 0.7 + 0.32 * rng.random() + (rng.random() * loose if rng.random() < 0.3 else 0)
            a0 = rng.random() * 6.3
            span = 3.2 + 2.8 * rng.random()
            pts = []
            for j in range(18):
                th = a0 + span * j / 17
                v = math.cos(th) * e1 + math.sin(th) * e2
                pts.append(ctr + sh * (ac_ * kx * (v @ ac_) + out_ * ky * (v @ out_) + up_ * kz * (v @ up_)))
            self.card(np.array(pts), 0.014 * (0.8 + 0.4 * rng.random()), int(rng.choice(L_MID + L_OUT)), normal_from=ctr)

    def tail(self, tie):
        # (a tail hangs: its own gravity, whatever its style's — combed flat to a tie, it had none and stuck out)
        fall = self.spec.get("fall")
        self.spec["fall"] = tie["tail"].get("fall", 0.35)
        try:
            self._tail(tie)
        finally:
            self.spec["fall"] = fall

    def _tail(self, tie):
        rng = self.rng
        tl = tie["tail"]
        out_ = tie["n"] / np.linalg.norm(tie["n"])
        if tl.get("kind") == "braid":
            p0 = tie["p"] + out_ * 0.012
            g = self.grow(p0, out_, tl["len"], 0.012, d0=out_ * 0.4 + np.array([0, 0.1, -1.0]), tie=None, face=False)
            self.braid(g, tl["width"], L_IN + L_MID)
            return
        for _ in range(tl["n"]):
            p0 = tie["p"] + out_ * 0.01 + rng.normal(0, 0.007, 3)
            d0 = out_ * 0.7 + np.array([0, 0.05, -1.0]) + rng.normal(0, 0.12, 3)
            ln = tl["len"] * (0.75 + 0.3 * rng.random())
            g = self.grow(p0, out_, ln, 0.008 + 0.01 * rng.random(), d0=d0 / np.linalg.norm(d0), tie=None, face=False)
            if len(g) >= 3:
                self.card(g, tl["width"] * (0.7 + 0.6 * rng.random()), int(rng.choice(L_IN + L_MID + L_OUT)))

    def crown(self, tie):
        """A braid round the head over the hairline — a crown."""
        r = tie["crown"]
        pts = []
        for j in range(60):
            th = -2.8 + 5.6 * j / 59
            q = np.array([C[0] + math.sin(th) * 0.12, C[1] - math.cos(th) * 0.12, ez + 0.06 + 0.015 * math.cos(th)])
            loc, nn = nearest(q)
            pts.append(loc + nn * 0.012)
        self.braid(np.array(pts), r, L_IN + L_MID)

    def rows(self, k):
        """Cornrows: braids flat to the scalp from the hairline to the nape, in rows."""
        for j in range(k):
            x = (j - (k - 1) / 2) / ((k - 1) / 2) * 0.072
            q = np.array([C[0] + x, C[1] - 0.12, ez + 0.07])
            loc, nn = nearest(q)
            pts = [loc]
            d = np.array([0.0, 1.0, 0.0])
            for _ in range(70):
                p = pts[-1] + d * 0.006
                loc, nn = nearest(p)
                p = loc + nn * 0.003
                if p[2] < ez - 0.07:
                    break
                d = (p - pts[-1]) / max(np.linalg.norm(p - pts[-1]), 1e-9)
                d = d + np.array([0, 0.25, -0.15])
                d /= np.linalg.norm(d)
                pts.append(p)
            if len(pts) > 6:
                self.braid(np.array(pts), 0.012, L_IN)

    # (the whole)
    def make(self):
        spec, rng = self.spec, self.rng
        if self.beard is None:
            length_k = spec.get("length", [(0, 0.1), (3.2, 0.1)])
        total = 0
        for layer in spec["layers"]:
            nc, width, off, tiles = layer[:4]
            kind = layer[4] if len(layer) > 4 else "card"
            R = self.roots(int(nc * 1.25))[:nc]
            for p in R:
                _, n0 = nearest(p)
                a = abs(float(azim(p[None])[0]))
                if self.face is not None:
                    if spec["face_part"] == "lashes":
                        c = self.face[2]["L" if p[0] > C[0] else "R"]
                        ln = ((0.0115 if WOMAN else 0.009) if p[2] >= c[2] else 0.003) * (0.7 + 0.5 * rng.random())
                    else:
                        ln = interp(spec["blen"], abs(p[0] - C[0])) * (0.8 + 0.4 * rng.random())
                elif self.beard is not None:
                    ln = interp(spec["blen"], ez - p[2]) * (0.8 + 0.4 * rng.random())
                else:
                    ln = interp(length_k, a) * (0.85 + 0.25 * rng.random())
                    if "fade" in spec:
                        # (shorter down the sides and the back, to nothing at the nape)
                        lo, hi = spec["fade"]
                        ln *= smooth(-0.06, hi, p[2] - ez) * 0.85 + 0.15
                if spec.get("shaved") and kind == "card" and layer is spec["layers"][0]:
                    pass
                g = self.grow(p, n0, ln, off)
                if len(g) < 3:
                    continue
                w = width * (0.8 + 0.4 * rng.random())
                if kind == "ring":
                    r0, r1, pitch = spec["ring"]
                    self.ringlet(g, w, int(rng.choice(tiles)), r0, r1, pitch)
                elif kind == "tube":
                    self.tube(g, spec["tube"], int(rng.choice(tiles)))
                elif kind == "rope":
                    # (a loc, a twist: a rope of hair — a narrow braid, no loose end)
                    self.braid(g, w, tiles, brush=False)
                elif kind == "tube2":
                    self.tube(g, spec["tube"], int(rng.choice(tiles)), twist=spec["twist2"])
                else:
                    self.card(g, w, int(rng.choice(tiles)))
                total += 1
        for t in self.ties:
            if "knot" in t:
                self.knot(t)
            if "tail" in t:
                self.tail(t)
            if "crown" in t:
                self.crown(t)
        if spec.get("rows"):
            self.rows(spec["rows"])
        print(f"  {self.style}: {total} guides, {len(self.FC) * 2} triangles")


# ── the meshes, weights, shapes and the file ───────────────────────────────────────────────────────────
def mesh_obj(name, Vp, F, UV=None, Nn=None, col=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, x)) for x in Vp], [], [tuple(f) for f in F])
    if UV is not None:
        uvl = m.uv_layers.new(name="UVMap")
        lu = np.array([UV[li] for f in m.polygons for li in [m.loops[k].vertex_index for k in f.loop_indices]])
        uvl.data.foreach_set("uv", lu.ravel())
    if col is not None:
        ca = m.color_attributes.new("Col", "BYTE_COLOR", "POINT")
        ca.data.foreach_set("color", np.concatenate([col, np.ones((len(Vp), 1))], 1).ravel().astype(np.float32))
    m.update()
    if Nn is not None:
        m.normals_split_custom_set_from_vertices([tuple(map(float, x)) for x in Nn])
    return bpy.data.objects.new(name, m)


def weigh(o, X):
    for nme in JN:
        o.vertex_groups.new(name=nme)
    k_hair = np.clip((neck_z + 0.035 - X[:, 2]) / 0.14, 0, 1) * 0.85
    for vi, x in enumerate(X):
        hits = skin_kd.find_n(Vector(x), 8)
        ww = np.array([1 / max(d, 2e-3) ** 2 for _, _, d in hits])
        sw = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum()
        for j in np.argsort(-sw)[:4]:
            if sw[j] > 1e-4:
                o.vertex_groups[JN[j]].add([vi], float(sw[j]) * (1 - k_hair[vi]), "REPLACE")
        if k_hair[vi] > 0:
            o.vertex_groups["hair"].add([vi], float(k_hair[vi]), "ADD")


HAIR_KEYS = {"fHeadLong", "fBrowH", "fEarSize", "fEarOut", "old", "muscle", "slim", "broad"}


def shape(o, X, beard=False, lid=False):
    """The body's shapes under it — a face's axes, age, build (and a beard's talk and smile): each vertex moves with
    the skin nearest it. Only those that move it 1.5 mm or more (each shape on every vertex made a file 7 MB)."""
    near = [skin_kd.find_n(Vector(x), 4) for x in X]
    idx = np.array([[h[1] for h in hs] for hs in near])
    w = np.array([[1 / max(h[2], 1e-3) ** 2 for h in hs] for hs in near])
    w /= w.sum(1, keepdims=True)
    o.shape_key_add(name="Basis")
    kept = []
    for nm, D in KEYS.items():
        # (hair: only what moves the head and the shoulders under it — the face's axes move a face, not its hair)
        if not beard and nm not in HAIR_KEYS:
            continue
        # (a blink moves the lid's lashes and nothing else of the face's hair)
        if nm == "blink" and not lid:
            continue
        d = (w[:, :, None] * D[idx]).sum(1)
        if np.linalg.norm(d, axis=1).max() < 0.0015:
            continue
        kb = o.shape_key_add(name=nm)
        kb.data.foreach_set("co", (X + d).ravel())
        kept.append(nm)
    return kept


def scalp_mesh(g):
    """The scalp layer: the head's skin 1.5 mm out where the style grows, its density in the vertex colour (a beard's
    stubble: the beard shell's inner layer, by its density)."""
    spec = g.spec
    if g.beard is not None:
        sh, sa = g.beard[2], g.beard[3]
        Q = np.array([sh.matrix_world @ v.co for v in sh.data.vertices])
        inner = sa[:, 0] < sa[:, 0].min() + 0.01
        faces = [tuple(p.vertices) for p in sh.data.polygons if inner[list(p.vertices)].all()]
        used = sorted({i for f in faces for i in f})
        remap = {v: i for i, v in enumerate(used)}
        X = Q[used]
        Nn = np.array([nearest(x)[1] for x in X])
        dens = sa[used, 1]
        uv = np.stack([azim(X) / math.pi * 2.0, (X[:, 2] - ez) * 8.0], 1)
        return X + Nn * 0.0006, [tuple(remap[i] for i in f) for f in faces], uv, Nn, dens
    keep_f = [t for t in TRI if (density(P[list(t)], spec) > 0.0).any() and (head_w[list(t)] > 0.4).all()]
    used = sorted({int(i) for t in keep_f for i in t})
    remap = {v: i for i, v in enumerate(used)}
    X = P[used] + Nv[used] * 0.0015
    dens = density(P[used], spec) * spec.get("scalp", 1.0)
    if spec.get("shaved"):
        # (a shaved side: the stubble of it, the scalp's strands thin and short — the cut style's region full)
        dens = np.maximum(dens, density(P[used], {}) * 0.45)
    uv = np.stack([azim(P[used]) / math.pi * 2.0, (P[used][:, 2] - ez) * 8.0], 1)
    return X, [tuple(remap[int(i)] for i in t) for t in keep_f], uv, Nv[used], dens


def export(style):
    g = Groom(style)
    g.make()
    wn = style if style.startswith("beard-") or style in ("brows", "lashes") else f"hair-{style}"
    objs = []
    beard = g.beard is not None
    if g.FC:
        cards = mesh_obj(f"wear-{wn}-groom", np.array(g.VP), g.FC, np.array(g.VUV), np.array(g.VN))
        cards["sheet"] = g.spec.get("sheet", "straight")
        weigh(cards, np.array(g.VP))
        # (a brow moves with the face's shapes — its height, its angle, a blink's lid — as a beard does)
        shape(cards, np.array(g.VP), beard or g.face is not None, lid=g.style == "lashes")
        objs.append(cards)
    if (not beard and g.face is None) or g.spec.get("stubble"):
        X, F, uv, Nn, dens = scalp_mesh(g)
        sc = mesh_obj(f"wear-{wn}-scalp", X, F, uv, Nn, col=np.stack([dens, dens, dens], 1))
        weigh(sc, X)
        shape(sc, X, beard)
        objs.append(sc)
    coll = bpy.data.collections.new(f"g-{style}")
    bpy.context.scene.collection.children.link(coll)
    coll.objects.link(rig)
    for o in objs:
        m = bpy.data.materials.new(o.name)
        o.data.materials.append(m)
        coll.objects.link(o)
        o.parent = rig
        md = o.modifiers.new("rig", "ARMATURE")
        md.object = rig
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{wn}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, use_active_collection=True, export_format="GLB", export_yup=True, export_skins=True,
        export_animations=False, export_morph=True, export_morph_normal=False, export_vertex_color="ACTIVE",
        export_image_format="AUTO", export_meshopt_compression_enable=True, export_apply=False,
        export_extras=True, export_attributes=True,
    )  # fmt: skip
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB")
    bpy.context.scene.collection.children.unlink(coll)
    for o in objs:
        bpy.data.objects.remove(o)
    sys.stdout.flush()


names = list(STYLES) if WANT == "all" else WANT.split(",")
for s in names:
    export(s)
