# Plan 163 phase 5 (F3 a) — the woods' spruces made in Blender: a trunk, whorls of branches up it, each branch a
# drooping row of needle fronds (the atlas's spray, cut out by its alpha) with side fronds off them, and snow lying
# along the top of the branches — not the stacked cones they were. Three levels each:
#
#   spruce-N        near (within ~45 m): every whorl, its side fronds, its snow
#   spruce-N-mid    out to 150 m: every other whorl, its fronds longer and wider, no side ones
#   spruce-N-solid  the shadow pass and past 150 m: a few ragged cones, the snow on their shoulders
#
# Same frame as the procedural ones they replace (grounds3d.ts pineGeometry, life-trees.ts lifePineGeometry): metres,
# Y up, standing on y = 0. Every mesh carries POSITION, NORMAL (a card lit as the crown's outside is), COLOR_0 (linear,
# the season's is the snow layer's), TEXCOORD_0 into the woods' atlas (life-trees.ts: solid white u 0.1–0.4, needles
# u 0.6–0.8) and the snow's `_drop` (how far it stands over what it lies on) and `_at` (when it comes in: wx3d.ts AT,
# 0 for what isn't snow). Seeded: the same woods every build.
#
#   /opt/homebrew/bin/blender -b --factory-startup -P tools/art/life/build_woods.py -- [--out DIR]
import math
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = arg("--out", os.path.join(os.path.dirname(__file__), "../../../apps/client/public/life"))
bpy.ops.wm.read_factory_settings(use_empty=True)

SOLID = (0.1, 0.4)
NEEDLE = (0.6, 0.8)
CONE_AT = (0.35, 0.62)  # wx3d.ts AT.cone: when a tier's snow comes in


def lin(c):
    return [max(0.0, v) ** 2.2 for v in c]


def hexlin(h):
    return lin([((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255])


class Soup:
    """Triangles with their own points: position, normal, colour, uv, drop, at — as three's Cards are."""

    def __init__(self):
        self.p, self.n, self.c, self.uv, self.drop, self.at, self.tris = [], [], [], [], [], [], []

    def vert(self, p, n, c, uv, drop=0.0, at=0.0):
        self.p.append(p)
        self.n.append(n)
        self.c.append(c)
        self.uv.append(uv)
        self.drop.append(drop)
        self.at.append(at)
        return len(self.p) - 1

    def strip(self, rows, n_of, c_of, uv_of, both=True, drop_of=None, at=0.0):
        """A grid of points rows × cols (each row a list of points): quads between, both faces if `both`."""
        R = len(rows)
        C = len(rows[0])
        for face in (0, 1) if both else (0,):
            ids = [
                [
                    self.vert(
                        rows[i][j],
                        n_of(i, j),
                        c_of(i, j),
                        uv_of(i, j),
                        drop_of(i, j) if drop_of else 0.0,
                        at,
                    )
                    for j in range(C)
                ]
                for i in range(R)
            ]
            # (one-sided: wound so it faces the way its normal says — out of a cone, up off a branch)
            flip = False
            if not both:
                g = np.cross(rows[0][1] - rows[0][0], rows[1][0] - rows[0][0])
                flip = float(np.dot(g, n_of(0, 0))) < 0
            for i in range(R - 1):
                for j in range(C - 1):
                    a, b, c, d = ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j]
                    if (face == 0) != flip:
                        self.tris += [(a, b, c), (a, c, d)]
                    else:
                        self.tris += [(a, c, b), (a, d, c)]

    def mesh(self, name):
        P = np.asarray(self.p, dtype=np.float64)
        bl = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
        me = bpy.data.meshes.new(name)
        me.from_pydata(bl.tolist(), [], self.tris)
        me.update()
        # its own normals: a card's, as three's Cards set them (Blender's frame)
        N = np.asarray(self.n, dtype=np.float64)
        N /= np.maximum(1e-9, np.linalg.norm(N, axis=1))[:, None]
        me.normals_split_custom_set_from_vertices(np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1).tolist())
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        C = np.ones((len(self.c), 4))
        C[:, :3] = np.asarray(self.c)
        col.data.foreach_set("color", C.ravel())
        me.color_attributes.active_color = col
        uvl = me.uv_layers.new(name="UVMap")
        U = np.asarray(self.uv)
        loops = np.zeros(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", loops)
        uvl.data.foreach_set("uv", np.stack([U[loops, 0], 1.0 - U[loops, 1]], 1).ravel())
        for nm, vals in (("_drop", self.drop), ("_at", self.at)):
            a = me.attributes.new(nm, "FLOAT", "POINT")
            a.data.foreach_set("value", np.asarray(vals, dtype=np.float64))
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        print(f"[woods] {name}: {len(self.tris)} tris")
        return ob


def v3(x, y, z):
    return np.array([x, y, z], dtype=np.float64)


def norm(v):
    return v / max(1e-9, float(np.linalg.norm(v)))


def trunk(s, rng, H, base_r, rings=6, sides=8):
    bark = hexlin(0x3a2e26)
    rows = []
    for i in range(rings + 1):
        t = i / rings
        y = t * H
        r = base_r * (1 - t) ** 1.1 + 0.02
        lean = v3(math.sin(t * 2.1) * 0.03, 0, math.cos(t * 1.7) * 0.03)
        rows.append([v3(math.cos(a) * r, y, math.sin(a) * r) + lean for a in np.linspace(0, 2 * math.pi, sides + 1)])

    def n_of(i, j):
        a = 2 * math.pi * j / sides
        return v3(math.cos(a), 0.15, math.sin(a))

    def c_of(i, j):
        k = 0.85 + 0.25 * ((i * 7 + j * 3) % 5) / 5
        return [bark[0] * k, bark[1] * k, bark[2] * k]

    s.strip(rows, n_of, c_of, lambda i, j: (0.25, i / rings), both=False)


def crown_r(k, w):
    """The crown's radius a fraction k up it (0 its foot, 1 its tip): a spruce's, a little full in its lower third."""
    return 2.7 * w * (1 - k) ** 0.92 * (1 + 0.08 * math.sin(k * math.pi * 1.4))


def branch_path(base, d, L, k, rng, n=4, s0=0.08, s1=1.04):
    """Points along a branch: out from the trunk, rising a little, drooping to its tip (more so low on the tree)."""
    rise = 0.12 + 0.3 * k
    droop = 0.42 * (1 - k) + 0.06 + rng.uniform(-0.05, 0.05)
    up = v3(0, 1, 0)
    pts = []
    for i in range(n + 1):
        s = s0 + (s1 - s0) * i / n
        pts.append(base + d * L * s + up * (rise * L * s - droop * L * s * s))
    return pts


def along(pts, t):
    """The point t (0–1) of the way along a branch's points."""
    x = t * (len(pts) - 1)
    i = min(len(pts) - 2, int(x))
    return pts[i] + (pts[i + 1] - pts[i]) * (x - i)


def spray_width(L, s):
    """A branch's spray, how wide (half) at s along it: narrow at the trunk, widest past its middle, a point at its tip."""
    return (0.16 + 0.32 * L**0.75) * math.sin(math.pi * min(1.0, 0.12 + s * 0.9)) ** 0.8


def spruce(name, seed, H=10.5, w=1.0, snow=0.5, level="near"):
    rng = np.random.default_rng(seed)
    s = Soup()
    near = level == "near"
    trunk(s, rng, H * 0.45, 0.26 * (H / 10.5) ** 0.5, rings=3 if near else 2, sides=8 if near else 5)
    # its core: the solid's cones drawn in, darker — the crown's mass, the fronds its ragged edge round it (near: smaller
    # and darker still, a shadowed inside — its facets up close were flat dark planes, plan 163)
    cones(s, np.random.default_rng(seed + 2000), H, w, snow, 7 if near else 5, shrink=0.6 if near else 0.72, seg=12 if near else 8, dark=0.7 if near else 0.85)
    yb = 1.0 + rng.uniform(0, 0.35)
    dy = 0.62 * (H / 10.5) ** 0.45 * (1 if near else 1.8)
    snow_col = hexlin(0xeef2f5)
    golden = math.pi * (3 - math.sqrt(5))
    y = yb
    wh = 0
    while y < H - 0.35:
        k = (y - yb) / (H - yb)
        R = crown_r(k, w)
        nb = max(3, round(7 - 3 * k + rng.uniform(-0.6, 0.6)))
        for b in range(nb):
            a = wh * golden + 2 * math.pi * b / nb + rng.uniform(-0.25, 0.25)
            d = v3(math.cos(a), 0, math.sin(a))
            side = v3(-math.sin(a), 0, math.cos(a))
            L = max(0.25, R * rng.uniform(0.95, 1.22))
            base = v3(0, y + rng.uniform(-0.08, 0.08), 0) + d * (0.2 * (1 - k))
            pts = branch_path(base, d, L, k, rng, n=4 if near else 2)
            n_seg = len(pts) - 1
            roll = rng.uniform(-0.3, 0.3)
            wide = 1.0 if near else 1.45
            # (lit as the crown's outside: out from the trunk and up)
            out = norm(d * 0.45 + v3(0, 1, 0))
            tone = rng.uniform(0.85, 1.15)

            def c_of(i, j, _k=k, _tone=tone, _n=n_seg):
                t = i / _n
                v = _tone * (0.62 + 0.38 * t + 0.18 * _k)
                return lin([0.12 * v, 0.2 * v, 0.14 * v])

            # its fronds: a needle spray a card (the atlas's spray is one frond, wide at its foot, a point at its tip),
            # each ~0.8 m along the branch from where the last one's middle was, overlapping, turned a little each
            # way; near, a pair of side fronds off each, angled out and forward
            sd = norm(side * math.cos(roll) + v3(0, 1, 0) * math.sin(roll))
            flen = 0.85 if near else 1.25
            nf = max(1, math.ceil(L / (flen * 0.62)))
            for f in range(nf):
                t0 = min(0.9, f / nf)
                t1 = min(1.0, t0 + flen / L)
                p0 = along(pts, t0)
                p1 = along(pts, t1)
                fw = (0.2 + 0.1 * min(1.0, L)) * wide * (1 - 0.3 * t0)
                twist = rng.uniform(-0.35, 0.35)
                fd = norm(sd * math.cos(twist) + v3(0, 1, 0) * math.sin(twist))
                fronds = [(p0, p1, fd)]
                if near and L > 0.6 and f < nf - 1:
                    for sgn in ((-1,) if f % 2 else (1,)):
                        q1 = p0 + (p1 - p0) * 0.55 + side * sgn * flen * 0.42 + v3(0, -0.06, 0)
                        fronds.append((p0 + (p1 - p0) * 0.2, q1, fd))
                for q0, q1, qd in fronds:
                    s.strip(
                        [[q0 - qd * fw, q0, q0 + qd * fw], [q1 - qd * fw * 0.5, q1, q1 + qd * fw * 0.5]],
                        lambda i, j, _o=out: _o,
                        lambda i, j, _t=t0: c_of(int(round((_t + 0.5 * i) * n_seg)), j),
                        lambda i, j: (NEEDLE[0] + (NEEDLE[1] - NEEDLE[0]) * j / 2, 0.04 + 0.92 * i),
                    )
            # the snow along its top: its inner two thirds, a ridge, coming in at its own time
            if near and rng.uniform() < snow * (0.75 + 0.5 * k):
                at = CONE_AT[0] + (CONE_AT[1] - CONE_AT[0]) * rng.uniform()
                lo = 0 if near else 0
                srows = []
                drops = []
                for i, p in enumerate(pts[lo : n_seg : 2 if near else 1]):
                    t = (i * (2 if near else 1) + lo) / n_seg
                    sw = spray_width(L, t) * wide * 0.5
                    hgt = (0.05 + 0.07 * L**0.5) * math.sin(math.pi * min(1.0, 0.15 + t)) + 0.015
                    lift = v3(0, 0.03, 0)
                    srows.append([p - sd * sw + lift, p + v3(0, hgt, 0) + lift, p + sd * sw + lift])
                    drops.append([0.03, hgt + 0.03, 0.03])
                if len(srows) >= 2:
                    s.strip(
                        srows,
                        lambda i, j: v3(0, 1, 0),
                        lambda i, j: snow_col,
                        lambda i, j: (0.25, 0.5),
                        both=False,
                        drop_of=lambda i, j, _d=drops: _d[i][j],
                        at=at,
                    )
        y += dy * rng.uniform(0.85, 1.15)
        wh += 1
    return s.mesh(name)


def solid(name, seed, H=10.5, w=1.0, snow=0.5, tiers=5):
    """The shadow pass's and past 150 m: a few ragged open cones and the snow on their shoulders (~200 triangles)."""
    rng = np.random.default_rng(seed + 1000)
    s = Soup()
    cones(s, rng, H, w, snow, tiers, seg=7)
    trunk(s, rng, min(H, 2.4), 0.26 * (H / 10.5) ** 0.5, rings=1, sides=5)
    return s.mesh(name)


def cones(s, rng, H, w, snow, tiers, shrink=1.02, seg=8, dark=1.0):
    """A spruce's mass: tiers up it (pineGeometry's: broad at the foot, each tier's rim drooping and ragged, its top
    under the next), `shrink` of their radius, the snow on their shoulders — the solid level whole, and the core the
    fronds hang out of at the near and mid ones (no sky through the crown)."""
    green = [c * dark for c in lin([0.13, 0.19, 0.15])]
    snow_col = hexlin(0xeef2f5)
    for t in range(tiers):
        k = t / max(1, tiers - 1)
        y0 = 1.1 + k * (H - 2.6)
        rad = 2.7 * w * (1 - k * 0.82) * (0.92 + rng.uniform() * 0.16) * shrink
        h = (2.6 - k * 0.9) * (H / 10.5) ** 0.5 * (7 / max(4, tiers)) ** 0.6
        jag = [0.8 + rng.uniform() * 0.4 for _ in range(seg)]
        jag.append(jag[0])
        angs = np.linspace(0, 2 * math.pi, seg + 1)
        # rim (drooping by how far it reaches), a shoulder half way in, the top
        rim = [v3(math.cos(a) * rad * jag[i], y0 - 0.3 * (jag[i] - 0.75), math.sin(a) * rad * jag[i]) for i, a in enumerate(angs)]
        mid = [v3(math.cos(a) * rad * 0.5 * (0.9 + 0.1 * jag[i]), y0 + h * 0.42, math.sin(a) * rad * 0.5 * (0.9 + 0.1 * jag[i])) for i, a in enumerate(angs)]
        apex = v3(0, y0 + h, 0)
        s.strip(
            [rim, mid, [apex] * (seg + 1)],
            lambda i, j, _s=seg: norm(v3(math.cos(2 * math.pi * j / _s), 0.9 + 0.4 * i, math.sin(2 * math.pi * j / _s))),
            lambda i, j, _k=k: [c * (0.82 + 0.22 * i + 0.12 * _k) for c in green],
            lambda i, j: (0.25, 0.5),
            both=False,
        )
        if rng.uniform() < snow + 0.3:
            at = CONE_AT[0] + (CONE_AT[1] - CONE_AT[0]) * ((t * 0.618 + 0.3) % 1)
            f = 0.62 + 0.2 * snow
            lift = v3(0, 0.05, 0)
            sr = [mid[i] + (rim[i] - mid[i]) * (f - 0.5) * 2 * 0.5 + lift for i in range(seg + 1)]
            rows = [sr, [m + lift for m in mid], [apex + lift] * (seg + 1)]
            s.strip(
                rows,
                lambda i, j: v3(0, 1, 0),
                lambda i, j: snow_col,
                lambda i, j: (0.25, 0.5),
                both=False,
                drop_of=lambda i, j: 0.05 if i else 0.02,
                at=at,
            )


# the six spruces of the woods' pools (grounds-stream.ts): three of the usual, a young one, a tall thin one, an old
# broad one heavy with snow — pineGeometry's options
KINDS = [
    dict(seed=1),
    dict(seed=2),
    dict(seed=3),
    dict(seed=4, H=6.5, w=0.82, snow=0.55),
    dict(seed=5, H=13.5, w=0.72, snow=0.45),
    dict(seed=6, H=11.0, w=1.22, snow=0.68),
]
for i, k in enumerate(KINDS):
    o = {x: k[x] for x in ("H", "w", "snow") if x in k}
    spruce(f"spruce-{i}", k["seed"], level="near", **o)
    spruce(f"spruce-{i}-mid", k["seed"], level="mid", **o)
    solid(f"spruce-{i}-solid", k["seed"], **o)

os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, "woods.glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format="GLB",
    export_yup=True,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_attributes=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="NONE",
    export_meshopt_compression_enable=True,
    export_extras=False,
)
print(f"[woods] wrote {path} {os.path.getsize(path) / 1024:.0f} KB")
