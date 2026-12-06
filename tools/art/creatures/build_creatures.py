# Plan 149 phase 8 — the detective's creatures, made in Blender by script, in the life look the animals have (one
# smooth skinned mesh, colour baked into COLOR_0, one white material; true size in metres on y=0, the nose along +X,
# meshopt on — tools/art/animals/README.md):
#   hollow   The Hollow Man (2.5 m): a gaunt woodcutter grown long, birch bark for skin, a black hole for a heart, twigs
#            for a crown; walks like stilts
#   moth     The Lantern Moth (2.2 m): a man-sized moth over a street, grey dusty wings, a furry body, eyes that glow
#            faintly (their own material, "glow"); its origin on the ground, its body hovering ~1 m up
#   drowned  The Drowned (1.7 m, cases.ts' h): a woman who went through the ice — pale, wet hair over her face, a
#            waterlogged dress, water hanging off her
# The two people are the game's own Blender Studio bodies (public/life/person-{man,woman}-bs.glb, plan 131) — their
# skin and weights — reshaped bone by bone, decimated, painted; the moth is built from parts here.
# Each has the clips idle, move, strike, recoil, die (idle and move loop; die ends on its last pose); plan 155 adds
# stilled (held by the rhyme: a frozen tremble, looping), flinch (turned from a light it hates), emerge (out of its
# lair: up from low) and roar (its threat, as it comes out).
#
#   blender -b --factory-startup -P tools/art/creatures/build_creatures.py -- [--only hollow,moth]
#
# Output: apps/client/public/life/creatures/<kind>.glb and manifest.json. See README.md beside this file.
import bpy
import bmesh
import json
import math
import os
import random
import sys

import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
LIFE = os.path.join(ROOT, "apps/client/public/life")
OUT = os.path.join(LIFE, "creatures")
FPS = 24
CLIPS = ["idle", "move", "strike", "recoil", "die", "stilled", "flinch", "emerge", "roar"]
# (plan 172 phase 18) clips only some have: the tell before a grasp or a swoop (crouch), the swoop itself (lunge)
EXTRA = ["crouch", "lunge"]

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


# ---------------------------------------------------------------- colour (sRGB 0..1, numpy-friendly)
def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])


def blend(a, b, t):
    """a → b by t (arrays: per vertex)."""
    a = hexc(a) if isinstance(a, str) else np.asarray(a, dtype=float)
    b = hexc(b) if isinstance(b, str) else np.asarray(b, dtype=float)
    t = np.clip(np.asarray(t, dtype=float), 0, 1)
    if t.ndim:
        t = t[:, None]
    return a + (b - a) * t


def sstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def seg(t, t0, t1):
    """0 before t0, 1 after t1, eased between."""
    return ease((t - t0) / (t1 - t0)) if t1 > t0 else float(t >= t1)


def nz(p, s=1.0, off=(0, 0, 0)):
    return noise.noise(Vector((p[0] * s + off[0], p[1] * s + off[1], p[2] * s + off[2])))


# ---------------------------------------------------------------- Blender plumbing
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def activate(o):
    bpy.context.view_layer.update()
    for x in bpy.context.scene.objects:
        x.select_set(False)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)


def mode(o, m):
    activate(o)
    if bpy.context.object.mode != m:
        bpy.ops.object.mode_set(mode=m)


def coords(mo):
    n = len(mo.data.vertices)
    a = np.empty(n * 3)
    mo.data.vertices.foreach_get("co", a)
    return a.reshape(n, 3)


def set_coords(mo, P):
    mo.data.vertices.foreach_set("co", np.asarray(P, dtype=np.float64).ravel())
    mo.data.update()


def normals(mo):
    n = len(mo.data.vertices)
    a = np.empty(n * 3)
    mo.data.vertices.foreach_get("normal", a)
    return a.reshape(n, 3)


def tris_of(mo):
    return sum(len(p.vertices) - 2 for p in mo.data.polygons)


def material(name, rough=0.85, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (1, 1, 1, 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit[0], 1)
        b.inputs["Emission Strength"].default_value = emit[1]
    return m


def paint_corners(mo, C):
    """COLOR_0 from a colour a vertex (sRGB), written to every corner."""
    me = mo.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    attr = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    vi = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", vi)
    rgba = np.ones((len(me.loops), 4))
    rgba[:, :3] = np.clip(np.asarray(C)[vi], 0, 1)
    attr.data.foreach_set("color_srgb", rgba.ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = 0


def write_groups(mo, names, W):
    for g in list(mo.vertex_groups):
        mo.vertex_groups.remove(g)
    for j, n in enumerate(names):
        idx = np.nonzero(W[:, j] > 1e-4)[0]
        if not len(idx):
            continue
        g = mo.vertex_groups.new(name=n)
        for i in idx:
            g.add([int(i)], float(W[i, j]), "REPLACE")


def read_groups(mo, names):
    gi = {g.index: g.name for g in mo.vertex_groups}
    col = {n: j for j, n in enumerate(names)}
    W = np.zeros((len(mo.data.vertices), len(names)))
    for v in mo.data.vertices:
        for g in v.groups:
            n = gi.get(g.group)
            if n in col:
                W[v.index, col[n]] += g.weight
    s = W.sum(1, keepdims=True)
    return np.where(s > 0, W / np.maximum(s, 1e-9), 0)


def decimate(mo, budget):
    activate(mo)
    tris = tris_of(mo)
    if tris > budget:
        md = mo.modifiers.new("dec", "DECIMATE")
        md.ratio = budget / tris * 0.98
        md.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=md.name)


def finish_weights(mo):
    activate(mo)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    mo.data.shade_smooth()


# ---------------------------------------------------------------- parts built here: tubes, blades (verts, faces, weights, colours)
class Parts:
    """Geometry made here, each vertex with its bone weights ({bone: w}) and colour; joined into one object."""

    def __init__(self):
        self.V, self.F, self.W, self.C, self.M = [], [], [], [], []

    def add(self, verts, faces, weights, colours, mat=0):
        base = len(self.V)
        self.V += [tuple(v) for v in verts]
        self.F += [[base + i for i in f] for f in faces]
        self.W += weights
        self.C += [tuple(c) for c in colours]
        self.M += [mat] * len(faces)

    def object(self, name, mats):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.V, [], self.F)
        me.update()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.M)
        groups = {}
        for i, w in enumerate(self.W):
            for b, x in w.items():
                if x <= 1e-4:
                    continue
                if b not in groups:
                    groups[b] = o.vertex_groups.new(name=b)
                groups[b].add([i], x, "REPLACE")
        paint_corners(o, np.array(self.C))
        me.shade_smooth()
        return o


def frames_along(pts, up):
    """Parallel-transported frames along a polyline: (tangent, normal, binormal) each point."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    T = []
    for i in range(n):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        T.append((b - a).normalized())
    up = Vector(up)
    N0 = (up - T[0] * T[0].dot(up))
    if N0.length < 1e-6:
        N0 = T[0].orthogonal()
    N = [N0.normalized()]
    for i in range(1, n):
        q = T[i - 1].rotation_difference(T[i])
        v = q @ N[-1]
        v = (v - T[i] * T[i].dot(v)).normalized()
        N.append(v)
    B = [T[i].cross(N[i]) for i in range(n)]
    return T, N, B


def tube(pts, radii, sides=6, up=(0, 0, 1), cap0=False, tip=True, twist=0.0):
    """A tube along pts; radii per point: r or (a, b) — a along the frame's normal, b along its binormal. The last
    point a tip (a single vertex) when tip. Returns verts, faces, ring index per vertex (−1 a tip/cap centre)."""
    T, N, B = frames_along(pts, up)
    verts, faces, ring = [], [], []
    n = len(pts)
    rings = n - 1 if tip else n
    for i in range(rings):
        r = radii[i]
        a, b = (r, r) if isinstance(r, (int, float)) else r
        for k in range(sides):
            ph = 2 * math.pi * k / sides + twist * i
            verts.append(Vector(pts[i]) + N[i] * (a * math.cos(ph)) + B[i] * (b * math.sin(ph)))
            ring.append(i)
    for i in range(rings - 1):
        for k in range(sides):
            a0, a1 = i * sides + k, i * sides + (k + 1) % sides
            faces.append([a0, a1, a1 + sides, a0 + sides])
    if tip:
        verts.append(Vector(pts[-1]))
        ring.append(n - 1)
        t = len(verts) - 1
        last = (rings - 1) * sides
        for k in range(sides):
            faces.append([last + k, last + (k + 1) % sides, t])
    if cap0:
        verts.append(Vector(pts[0]))
        ring.append(0)
        c = len(verts) - 1
        for k in range(sides):
            faces.append([(k + 1) % sides, k, c])
    return verts, faces, ring


def curve(p0, p1, bulge=(0, 0, 0), n=8, sag=0.0):
    """Points from p0 to p1 bowed by `bulge` at the middle, sagging by `sag` (gravity) — a quadratic."""
    p0, p1, bu = Vector(p0), Vector(p1), Vector(bulge)
    out = []
    for i in range(n):
        t = i / (n - 1)
        p = p0.lerp(p1, t) + bu * (4 * t * (1 - t)) - Z * (sag * 4 * t * (1 - t))
        out.append(p)
    return out


# ---------------------------------------------------------------- write a clip (as the animals': only keys linear interpolation needs)
def _thin(vals, err, tol):
    n = len(vals)
    keep = [0]
    i = 0
    while i < n - 1:
        j = i + 2
        while j < n and all(err(vals[k], vals[i], vals[j], (k - i) / (j - i)) <= tol for k in range(i + 1, j)):
            j += 1
        keep.append(j - 1)
        i = j - 1
    return keep


def moving(frames, size):
    ltol, qtol = 0.001 * size, math.radians(0.15)
    locs = {b for b in frames[0] if any(f[b][0].length > ltol for f in frames)}
    rots = {b for b in frames[0] if any(f[b][1].rotation_difference(Quaternion()).angle > qtol for f in frames)}
    return locs, rots


def write_action(arm, name, frames, size=1.0, all_locs=(), all_rots=()):
    act = bpy.data.actions.new(name)
    slot = act.slots.new(id_type="OBJECT", name=arm.name)
    layer = act.layers.new("Layer")
    strip = layer.strips.new(type="KEYFRAME")
    cb = strip.channelbag(slot, ensure=True)
    n = len(frames)
    ltol = 0.001 * size
    qtol = math.radians(0.15)

    def lerr(v, a, b, t):
        return (v - a.lerp(b, t)).length

    def qerr(v, a, b, t):
        return v.rotation_difference(a.slerp(b, t)).angle

    def put(path, i, group, keys, vals):
        fc = cb.fcurves.new(path, index=i, group_name=group)
        fc.keyframe_points.add(len(keys))
        fc.keyframe_points.foreach_set("co", [x for f in keys for x in (f, vals[f][i])])
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"

    for b in frames[0]:
        locs = [f[b][0] for f in frames]
        if b in all_locs or any(l.length > ltol for l in locs):
            keys = _thin(locs, lerr, ltol * 0.5)
            for i in range(3):
                put(f'pose.bones["{b}"].location', i, b, keys, locs)
        prev = None
        qs = []
        for f in frames:
            q = f[b][1].copy()
            if prev is not None and prev.dot(q) < 0:
                q.negate()
            qs.append(q)
            prev = q
        if b in all_rots or any(q.rotation_difference(Quaternion()).angle > qtol for q in qs):
            keys = _thin(qs, qerr, qtol)
            for i in range(4):
                put(f'pose.bones["{b}"].rotation_quaternion', i, b, keys, qs)
    act.use_fake_user = True
    act.frame_range = (0, n - 1)
    act.use_frame_range = True
    return act


# ---------------------------------------------------------------- the rig and its poses
class Rig:
    def __init__(self, arm, mo):
        self.arm, self.mo = arm, mo
        bones = arm.data.bones
        order = []

        def walk(b):
            order.append(b.name)
            for c in b.children:
                walk(c)

        for b in bones:
            if b.parent is None:
                walk(b)
        self.order = order
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rinv = {n: m.inverted() for n, m in self.rest.items()}
        self.R3 = {n: m.to_3x3().normalized() for n, m in self.rest.items()}
        self.Rq = {n: m.to_quaternion() for n, m in self.R3.items()}
        self.parent = {b.name: b.parent.name if b.parent else None for b in bones}
        self.head = {b.name: b.head_local.copy() for b in bones}
        self.tail = {b.name: b.tail_local.copy() for b in bones}
        V = coords(mo)
        self.V = V
        self.W = read_groups(mo, order)
        self.size = float(V[:, 2].max() - V[:, 2].min())
        # (a sample of the skin, to keep a pose above the ground)
        step = max(1, len(V) // 2500)
        self.sV = np.c_[V[::step], np.ones(len(V[::step]))]
        self.sW = self.W[::step]

    def pose(self):
        return Pose(self)

    def low(self, pz):
        """The lowest point of the skin in this pose."""
        Wm = pz.world()
        K = np.array([np.array(Wm[n] @ self.rinv[n]) for n in self.order])
        out = np.einsum("mb,bij,mj->mi", self.sW, K, self.sV, optimize=True)
        return float(out[:, 2].min())


class Pose:
    """A pose: each bone's [location, rotation] in its own rest frame (Blender's pose bones), with helpers in world
    terms (Z up, the creature facing +X, its left +Y)."""

    def __init__(self, R):
        self.R = R
        self.L = {n: [Vector(), Quaternion()] for n in R.order}
        self._W = None

    def copy_out(self):
        return {n: [l.copy(), q.copy()] for n, (l, q) in self.L.items()}

    def world(self):
        if self._W is None:
            R = self.R
            P = {}
            for n in R.order:
                l, q = self.L[n]
                Lm = Matrix.Translation(l) @ q.to_matrix().to_4x4()
                p = R.parent[n]
                P[n] = (P[p] @ R.rinv[p] @ R.rest[n] @ Lm) if p else R.rest[n] @ Lm
            self._W = P
        return self._W

    def rot(self, n, axis, deg):
        """Turn bone n about a world axis (as it sits at rest), after what it has — its children along."""
        if n not in self.L or not deg:
            return
        ax = self.R.R3[n].inverted() @ Vector(axis)
        self.L[n][1] = self.L[n][1] @ Quaternion(ax.normalized(), math.radians(deg))
        self._W = None

    def _frame(self, n):
        R = self.R
        p = R.parent[n]
        if p is None:
            return R.rest[n]
        return self.world()[p] @ R.rinv[p] @ R.rest[n]

    def set_world(self, n, Qw):
        """Bone n's world turn from its rest (Qw), whatever its parents do."""
        Xq = self._frame(n).to_quaternion()
        self.L[n][1] = Xq.inverted() @ Qw @ self.R.Rq[n]
        self._W = None

    def wq(self, n):
        return self.world()[n].to_quaternion() @ self.R.Rq[n].inverted()

    def place(self, n, pos):
        """Bone n's head at a world point."""
        F = self._frame(n)
        self.L[n][0] = F.inverted() @ Vector(pos)
        self._W = None

    def shift(self, n, d):
        self.place(n, self.at(n) + Vector(d))

    def at(self, n):
        return self.world()[n].translation.copy()


def basis(d, f):
    d = Vector(d).normalized()
    f = Vector(f)
    f = (f - d * d.dot(f)).normalized()
    s = d.cross(f)
    return Matrix((f, s, d)).transposed()


def frame_rot(d0, f0, d1, f1):
    return (basis(d1, f1) @ basis(d0, f0).transposed()).to_quaternion()


def qax(axis, deg):
    return Quaternion(Vector(axis).normalized(), math.radians(deg))


def run(R, n, fn, loop=False, ground=None):
    out = []
    for i in range(n + 1):
        t = i / n
        pz = R.pose()
        fn(pz, (i % n) / n if loop else t, i)
        if ground is not None:
            low = R.low(pz)
            if t >= ground or low < 0:
                pz.shift(R.mover, (0, 0, -low))
        out.append(pz.copy_out())
    return out


# ================================================================ the people: a Blender Studio body reshaped
KEEP = ["hips", "spine", "chest", "neck", "head",
        "shoulderL", "elbowL", "wristL", "thumbL", "indexL", "fingersL", "ringL", "littleL",
        "shoulderR", "elbowR", "wristR", "thumbR", "indexR", "fingersR", "ringR", "littleR",
        "thighL", "kneeL", "ankleL", "toeL", "thighR", "kneeR", "ankleR", "toeR"]  # fmt: skip
MERGE = {"skirt": "hips", "pack": "chest", "scarf": "chest", "hair": "head", "earL": "head", "earR": "head",
         "eyeL": "head", "eyeR": "head", "forearmL": "elbowL", "forearmR": "elbowR"}  # fmt: skip
FINGERS = ["thumb", "index", "fingers", "ring", "little"]
for s in "LR":
    for f in FINGERS:
        MERGE[f"{f}2{s}"] = f"{f}{s}"
        MERGE[f"{f}3{s}"] = f"{f}{s}"


def load_person(who):
    """The game's Blender Studio body (plan 131): its skin and weights, the joints of its rig. Facing −Y as it comes."""
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(LIFE, f"person-{who}-bs.glb"))
    rig = bpy.data.objects["rig"]
    body = bpy.data.objects["body"]
    J = {b.name: np.array(rig.matrix_world @ b.head_local) for b in rig.data.bones}
    for o in list(bpy.data.objects):
        if o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    activate(body)
    if body.data.shape_keys:
        body.shape_key_clear()
    mw = body.matrix_world.copy()
    body.parent = None
    body.data.transform(mw)
    body.matrix_world = Matrix()
    for md in list(body.modifiers):
        body.modifiers.remove(md)
    me = body.data
    if me.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    for a in [a.name for a in me.attributes if a.name.startswith("_") or a.name in ("sharp_edge", "sharp_face")]:
        me.attributes.remove(me.attributes[a])
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.materials.clear()
    # (one skin: the import's seams welded; the eyes' openings — their balls are gone — and any other hole closed)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    edges = [e for e in bm.edges if e.is_boundary]
    holes = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.triangulate(bm, faces=holes["faces"])
    bm.to_mesh(me)
    bm.free()
    print(f"[creatures] {who}: {len(me.vertices)} verts, {len(edges)} hole edges closed")
    names = [g.name for g in body.vertex_groups]
    W0 = read_groups(body, names)
    W = np.zeros((len(me.vertices), len(KEEP)))
    col = {n: j for j, n in enumerate(KEEP)}
    for j, n in enumerate(names):
        t = n
        while t not in col and t in MERGE:
            t = MERGE[t]
        if t in col:
            W[:, col[t]] += W0[:, j]
    s = W.sum(1, keepdims=True)
    W = np.where(s > 0, W / np.maximum(s, 1e-9), 0)
    for g in list(body.vertex_groups):
        body.vertex_groups.remove(g)
    return body, J, W


def person_bones(J):
    """The kept bones: parent, head and tail (a tail at the next joint)."""
    par = {"hips": None, "spine": "hips", "chest": "spine", "neck": "chest", "head": "neck"}
    tail = {"hips": J["spine"], "spine": J["chest"], "chest": J["neck"], "neck": J["head"],
            "head": J["head"] + np.array([0, 0, 0.2])}  # fmt: skip
    for s in "LR":
        par.update({f"shoulder{s}": "chest", f"elbow{s}": f"shoulder{s}", f"wrist{s}": f"elbow{s}",
                    f"thigh{s}": "hips", f"knee{s}": f"thigh{s}", f"ankle{s}": f"knee{s}", f"toe{s}": f"ankle{s}"})  # fmt: skip
        tail[f"shoulder{s}"] = J[f"elbow{s}"]
        tail[f"elbow{s}"] = J[f"wrist{s}"]
        tail[f"wrist{s}"] = J[f"fingers{s}"]
        tail[f"thigh{s}"] = J[f"knee{s}"]
        tail[f"knee{s}"] = J[f"ankle{s}"]
        tail[f"ankle{s}"] = J[f"toe{s}"]
        tail[f"toe{s}"] = J[f"toe{s}"] + np.array([0, -0.07, -0.01])
        for f in FINGERS:
            par[f"{f}{s}"] = f"wrist{s}"
            a, b = J[f"{f}2{s}"], J[f"{f}3{s}"]
            tail[f"{f}{s}"] = b + (b - a)
    return par, tail


def reshape(V, J, W, par, tail, params):
    """Each bone's part of the skin stretched along its bone and thinned across it (lateral, depth) about its head;
    a child's head follows its parent. Linear blend over the weights, so the joins stay smooth."""
    I = np.eye(3)
    A, H = {}, {}
    for n in KEEP:
        h = J[n]
        u = tail[n] - h
        u = u / np.linalg.norm(u)
        sl, sx, sd = params.get(n) or params.get(n[:-1]) or (1, 1, 1)
        a = np.array([1.0, 0, 0]) - u * u[0]
        if np.linalg.norm(a) < 0.3:
            a = np.array([0, 1.0, 0]) - u * u[1]
        a /= np.linalg.norm(a)
        d = np.cross(u, a)
        A[n] = I + (sl - 1) * np.outer(u, u) + (sx - 1) * np.outer(a, a) + (sd - 1) * np.outer(d, d)
        p = par[n]
        H[n] = h.copy() if p is None else H[p] + A[p] @ (h - J[p])
    out = np.zeros_like(V)
    for j, n in enumerate(KEEP):
        out += W[:, j : j + 1] * (H[n] + (V - J[n]) @ A[n].T)
    newT = {n: H[n] + A[n] @ (tail[n] - J[n]) for n in KEEP}

    def follow(n, p):
        return H[n] + A[n] @ (np.asarray(p) - J[n])

    return out, H, newT, follow


def place_person(V, H, T, height, extra=()):
    """Turned to face +X (its left +Y), scaled to `height`, standing on z=0 with its feet's middle at the origin."""
    Rz = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.0]])
    V = V @ Rz.T
    s = height / (V[:, 2].max() - V[:, 2].min())
    V = V * s
    low = V[V[:, 2] < V[:, 2].min() + 0.04 * height]
    off = np.array([-(low[:, 0].min() + low[:, 0].max()) / 2, -(low[:, 1].min() + low[:, 1].max()) / 2, -V[:, 2].min()])

    def g(p):
        return (Rz @ np.asarray(p)) * s + off

    return V * 1 + off, {n: g(p) for n, p in H.items()}, {n: g(p) for n, p in T.items()}, g, s


def make_armature(bones):
    """A new armature from (name, parent, head, tail); each bone's z axis forward (+X) — up for bones along X."""
    ad = bpy.data.armatures.new("Armature")
    arm = bpy.data.objects.new("Armature", ad)
    bpy.context.scene.collection.objects.link(arm)
    mode(arm, "EDIT")
    for name, parent, head, tail in bones:
        eb = ad.edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        u = (eb.tail - eb.head).normalized()
        eb.align_roll(Z if abs(u.dot(X)) > 0.7 else X)
    for name, parent, head, tail in bones:
        if parent:
            ad.edit_bones[name].parent = ad.edit_bones[parent]
            ad.edit_bones[name].use_connect = False
    mode(arm, "OBJECT")
    return arm


def bind(arm, mo):
    mo.parent = arm
    md = mo.modifiers.new("Armature", "ARMATURE")
    md.object = arm


# ---------------------------------------------------------------- a person's body in motion (legs on two-bone IK)
def leg_ik(pz, side, target, fwd, foot_q):
    """The ankle at `target`, the knee toward `fwd`, the foot turned by foot_q (world)."""
    R = pz.R
    th, kn, an = "thigh" + side, "knee" + side, "ankle" + side
    hip = pz.at(th)
    L1 = (R.head[kn] - R.head[th]).length
    L2 = (R.head[an] - R.head[kn]).length
    d = Vector(target) - hip
    D = min(max(d.length, 0.2 * (L1 + L2)), 0.9995 * (L1 + L2))
    dn = d.normalized()
    a = (L1 * L1 - L2 * L2 + D * D) / (2 * D)
    hh = math.sqrt(max(L1 * L1 - a * a, 0.0))
    f = Vector(fwd)
    f = (f - dn * dn.dot(f)).normalized()
    knee = hip + dn * a + f * hh
    ankle = hip + dn * D
    d0 = (R.head[kn] - R.head[th]).normalized()
    pz.set_world(th, frame_rot(d0, X, (knee - hip).normalized(), f))
    d1 = (R.head[an] - R.head[kn]).normalized()
    pz.set_world(kn, frame_rot(d1, X, (ankle - knee).normalized(), f))
    pz.set_world(an, foot_q)


def foot(R, side, x=0.0, y=0.0, z=0.0, pitch=0.0, yaw=0.0):
    """Where the ankle goes for a foot set down at (x, y) off its rest, lifted z, pitched (+ heel up about the ball,
    − toes up about the heel), turned by yaw about z. Returns (ankle target, the foot's world turn)."""
    a = R.head["ankle" + side]
    ball = Vector((R.head["toe" + side].x, a.y, 0.0))
    heel = Vector((a.x - 0.35 * (ball.x - a.x), a.y, 0.0))
    q = qax(Z, yaw) @ qax(Y, pitch)
    piv = ball if pitch > 0 else heel
    p = piv + qax(Y, pitch) @ (a - piv)
    return Vector((p.x + x, p.y + y, p.z + z)), q


def plant(pz, side, x=0.0, y=0.0, z=0.0, pitch=0.0, yaw=0.0, fwd=None):
    t, q = foot(pz.R, side, x, y, z, pitch, yaw)
    if fwd is None:
        fwd = pz.wq("hips") @ X
        fwd.z = 0
        fwd = (fwd.normalized() + Z * -0.05).normalized() if fwd.length > 1e-6 else X
    leg_ik(pz, side, t, fwd, q)


def gait(R, t, step, stance, lift, toe_off=12.0, heel=-8.0, drag=None):
    """Each foot's (x, z, pitch) at t of the cycle: L from 0, R half a cycle on. A stance foot slides back under
    the body; a swing foot comes forward over a lift. `drag`: {side: (lift, pitch)} a foot that drags."""
    out = {}
    for side, ph in (("L", 0.0), ("R", 0.5)):
        u = (t + ph) % 1.0
        lf, toe = lift, toe_off
        if drag and side in drag:
            lf, toe = drag[side]
        if u < stance:
            s = u / stance
            x = step / 2 - step * s
            z = 0.0
            # (the heel down at the strike, the heel up as it pushes off)
            pitch = heel * (1 - sstep(0, 0.18, s)) + toe_off * float(sstep(0.7, 1.0, s))
            if drag and side in drag:
                pitch = toe * float(sstep(0.6, 1.0, s))
        else:
            s = (u - stance) / (1 - stance)
            e = ease(s)
            x = -step / 2 + step * e
            z = lf * math.sin(math.pi * min(1.0, s * 1.15))
            pitch = toe * (1 - s) + heel * float(sstep(0.6, 1.0, s)) if not (drag and side in drag) else toe * (1 - 0.3 * s)
        out[side] = (x, z, pitch, u < stance, u)
    return out


def hips_at(pz, d=(0, 0, 0), q=None):
    R = pz.R
    if q is not None:
        pz.set_world("hips", q)
    pz.place("hips", R.head["hips"] + Vector(d))


def legs(pz, feet, y=0.0):
    for side, (x, z, pitch, *_r) in feet.items():
        plant(pz, side, x, (y if side == "L" else -y), z, pitch)


def arm(pz, side, fwd=0.0, out=0.0, elbow=0.0, twist=0.0, wrist=0.0, curl=0.0, spread=0.0):
    """An arm from its hang: swung forward (deg), out from the body (deg), the elbow bent (deg), the hand bent,
    the fingers curled (deg) and spread (deg)."""
    sg = 1 if side == "L" else -1
    sh, el, wr = "shoulder" + side, "elbow" + side, "wrist" + side
    pz.rot(sh, Y, -fwd)
    pz.rot(sh, X, out * sg)
    pz.rot(sh, Z, twist * sg)
    pz.rot(el, Y, -elbow)
    pz.rot(wr, Y, -wrist)
    for k, f in enumerate(FINGERS):
        n = f + side
        if f == "thumb":
            pz.rot(n, Y, -curl * 0.5)
            pz.rot(n, X, -sg * spread * 0.8)
        else:
            pz.rot(n, Y, -curl)
            pz.rot(n, X, sg * spread * (k - 2.5) / 2)


def spine(pz, fwd=0.0, side=0.0, turn=0.0, split=(0.4, 0.6)):
    a, b = split
    for n, k in (("spine", a), ("chest", b)):
        pz.rot(n, Y, fwd * k)
        pz.rot(n, X, side * k)
        pz.rot(n, Z, turn * k)


def look(pz, fwd=0.0, side=0.0, turn=0.0, neck=0.45):
    for n, k in (("neck", neck), ("head", 1 - neck)):
        pz.rot(n, Y, fwd * k)
        pz.rot(n, X, side * k)
        pz.rot(n, Z, turn * k)


# ================================================================ The Hollow Man
HOLLOW_SHAPE = {
    "hips": (1.0, 0.86, 0.8), "spine": (1.18, 0.86, 0.66), "chest": (1.1, 1.04, 0.7), "neck": (1.5, 0.7, 0.72),
    "head": (1.14, 0.84, 0.9), "shoulder": (1.34, 0.64, 0.64), "elbow": (1.42, 0.6, 0.6), "wrist": (1.32, 0.78, 0.72),
    "thumb": (1.45, 0.75, 0.75), "index": (1.85, 0.72, 0.72), "fingers": (1.9, 0.72, 0.72), "ring": (1.85, 0.72, 0.72),
    "little": (1.7, 0.72, 0.72), "thigh": (1.14, 0.72, 0.72), "knee": (1.2, 0.62, 0.62), "ankle": (1.12, 0.8, 0.85),
    "toe": (1.2, 0.8, 0.8),
}  # fmt: skip


def hollow_paint(P, Nn, W, idx, F):
    """Birch bark: off-white, dark lenticel bands across it, scars and knots at the joints, fissured dark low on the
    legs, twig hands; the black hole in the chest, the eyes, the mouth. Painted on the finished (decimated) skin from
    positions, the marks no finer than its vertices (or they come out as triangles)."""
    n = len(P)
    H = F["J"]
    rnd = np.array([nz(p, 2.0) for p in P])
    dash = np.array([nz((p[0] * 3.5, p[1] * 3.5, p[2] * 11), 1.0, (1, 7, 2)) for p in P])
    scar = np.array([nz(p, 3.0, (9, 2, 4)) for p in P])
    C = blend("#e3ded3", "#c2bbac", rnd * 0.5 + 0.5)
    near = np.zeros(n)
    for jn in ("elbowL", "elbowR", "kneeL", "kneeR", "shoulderL", "shoulderR"):
        near = np.maximum(near, sstep(0.16, 0.04, np.linalg.norm(P - H[jn], axis=1)))
    C = blend(C, "#2f2a25", sstep(0.08, 0.42, dash) * 0.9)
    C = blend(C, "#3d352d", sstep(0.42, 0.7, scar) * 0.75)
    C = blend(C, "#3d352d", near * 0.7)
    # (low on the legs the bark goes old: dark and fissured, pale ridges between)
    low = sstep(0.62, 0.18, P[:, 2])
    fis = np.array([nz((p[0] * 7, p[1] * 7, p[2] * 1.5), 1.0, (3, 3, 3)) for p in P])
    C = blend(C, blend("#3a332c", "#857d70", sstep(0.0, 0.5, fis)), low * 0.9)
    # (the hands go to twigs: grey-brown, dark at the tips)
    hand = sum(W[:, idx[f + s]] for f in FINGERS for s in "LR") + 0.5 * (W[:, idx["wristL"]] + W[:, idx["wristR"]])
    C = blend(C, blend("#6b5d4e", "#2e2620", sstep(0.0, 0.25, F["fingertip"] - P[:, 2])), np.clip(hand, 0, 1))
    # (the face: greyer bark, darker round the holes)
    face = W[:, idx["head"]] * (P[:, 2] < F["brow"])
    C = blend(C, "#7a7265", face * 0.7)
    # (the hole: black at its heart, splintered brown at the rim)
    e = F["cavity"]
    C = blend(C, "#4a3a2d", sstep(1.45, 1.1, e))
    C = blend(C, "#120e0b", sstep(1.1, 0.95, e))
    C = blend(C, "#030202", sstep(0.95, 0.75, e))
    C = blend(C, "#2a241f", F["eyes_rim"])
    C = blend(C, "#030303", F["eyes"])
    C = blend(C, "#060505", F["mouth"])
    return C


def twig(parts, start, direction, length, r0, depth, rnd, w, bark):
    """A birch twig: a thin five-sided tube, kinked as it goes and bending up, forking `depth` times."""
    d = Vector(direction).normalized()
    pts, rr = [Vector(start)], []
    n = 5
    p = Vector(start)
    for i in range(1, n):
        d = (d + Vector((rnd.uniform(-0.35, 0.35), rnd.uniform(-0.35, 0.35), rnd.uniform(0.0, 0.3)))).normalized()
        p = p + d * (length / (n - 1))
        pts.append(p)
    for i in range(n):
        t = i / (n - 1)
        rr.append(r0 * (1 - 0.8 * t) + 0.0015)
    v, f, ring = tube(pts, rr, 5, up=Z)
    col = [tuple(blend(bark, "#241d18", ring[k] / (n - 1))) for k in range(len(v))]
    parts.add(v, f, [w] * len(v), col)
    if depth > 0:
        for _ in range(rnd.choice((1, 2, 2))):
            at = pts[rnd.randint(1, n - 3)]
            nd = (d + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.1, 0.8)))).normalized()
            twig(parts, at, nd, length * rnd.uniform(0.35, 0.55), r0 * 0.55, depth - 1, rnd, w, bark)


def build_hollow():
    body, J0, W = load_person("man")
    par, tail = person_bones(J0)
    V0 = coords(body)
    V, H, T, follow = reshape(V0, J0, W, par, tail, HOLLOW_SHAPE)
    marks0 = {k: follow("head", J0[k]) for k in ("eyeL", "eyeR", "earL", "earR")}
    V, H, T, g, s = place_person(V, H, T, 2.28)
    mk = {k: g(p) for k, p in marks0.items()}
    eyes = [mk["eyeL"], mk["eyeR"]]
    set_coords(body, V)
    idx = {n: j for j, n in enumerate(KEEP)}
    P = V.copy()
    Nn = normals(body)
    head_w = W[:, idx["head"]]
    ec = (eyes[0] + eyes[1]) / 2
    hs = HOLLOW_SHAPE["head"][0] * s  # (the head's scale: its features' distances)
    # the chest's hole: an oval pushed in deep, its edge ragged, a splintered lip round it
    zc = H["chest"][2] + 0.3 * (H["neck"][2] - H["chest"][2])
    band = P[(np.abs(P[:, 2] - zc) < 0.03) & (np.abs(P[:, 1]) < 0.03)]
    front, back = band[:, 0].max(), band[:, 0].min()
    cav = {"zc": zc, "ry": 0.105, "rz": 0.15, "mid": back + 0.2 * (front - back)}

    def cavity_e(P):
        ang = np.arctan2(P[:, 2] - zc, P[:, 1])
        rag = np.array([1 + 0.25 * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, 0.5))) for a in ang])
        e = np.sqrt((P[:, 1] / cav["ry"]) ** 2 + ((P[:, 2] - zc) / cav["rz"]) ** 2) / rag
        return np.where(P[:, 0] > cav["mid"], e, 9.0)

    e = cavity_e(P)
    depth = 0.12 * np.clip(1 - e * e, 0, 1) ** 0.5
    lip = 0.012 * sstep(1.4, 1.05, e) * sstep(0.8, 1.05, e)
    P[:, 0] += -depth + lip
    # the face made a mask of bark: the eyes deep sockets, the cheeks sunk, a long split for a mouth, the ears flat
    for c in eyes:
        d = np.linalg.norm(P - c, axis=1)
        k = sstep(0.06 * hs / 1.3, 0.02, d) * (Nn[:, 0] > -0.1) * (head_w > 0.5)
        P -= Nn * (0.03 * k)[:, None]
    for sd in (1, -1):
        cheek = ec + np.array([0.0, 0.045 * sd, -0.06]) * hs
        d = np.linalg.norm(P - cheek, axis=1)
        P -= Nn * (0.014 * sstep(0.05 * hs, 0.0, d) * (head_w > 0.5))[:, None]
    mz = ec[2] - 0.07 * hs
    mouth_k = (sstep(0.045 * hs, 0.025 * hs, np.abs(P[:, 1])) * sstep(0.012, 0.003, np.abs(P[:, 2] - mz))
               * (P[:, 0] > ec[0] - 0.04) * (head_w > 0.5))  # fmt: skip
    P -= Nn * (0.012 * mouth_k)[:, None]
    for k in ("earL", "earR"):
        c = mk[k]
        d = np.linalg.norm(P - c, axis=1)
        pull = sstep(0.06 * hs, 0.02, d) * (head_w > 0.6)
        P[:, 1] -= (P[:, 1] - c[1] * 0.75) * 0.55 * pull
    # the bark: lumps and ridges up the limbs
    bump = np.array([0.007 * nz(p, 8.0) + 0.004 * nz((p[0] * 26, p[1] * 26, p[2] * 5), 1.0, (2, 2, 2)) for p in P])
    P += Nn * (bump * (e > 1.3))[:, None]
    set_coords(body, P)
    write_groups(body, KEEP, W)
    mat = material("hollow", 0.88)
    body.data.materials.append(mat)
    body.data.shade_smooth()
    decimate(body, 7800)
    # painted on the finished skin
    P = coords(body)
    Wd = read_groups(body, KEEP)
    eyed = np.min([np.linalg.norm(P - c, axis=1) for c in eyes], axis=0)
    hw = Wd[:, idx["head"]]
    F = {"J": H, "cavity": cavity_e(P), "eyes": sstep(0.038 * hs / 1.3, 0.026 * hs / 1.3, eyed) * (hw > 0.5),
         "eyes_rim": sstep(0.06 * hs / 1.3, 0.035 * hs / 1.3, eyed) * (hw > 0.5),
         "mouth": (sstep(0.05 * hs, 0.03 * hs, np.abs(P[:, 1])) * sstep(0.024, 0.01, np.abs(P[:, 2] - mz))
                   * (P[:, 0] > ec[0] - 0.04) * (hw > 0.5)),
         "fingertip": float(H["fingersL"][2] - 0.05), "brow": float(ec[2] + 0.04)}  # fmt: skip
    paint_corners(body, hollow_paint(P, normals(body), Wd, idx, F))
    # the crown: birch twigs through the skull, a few out of the shoulders
    rnd = random.Random(149)
    parts = Parts()
    skull = V[W[:, idx["head"]] > 0.6]
    ztop = skull[:, 2].max()
    hc = np.array([skull[:, 0].mean() - 0.02, 0, ztop - 0.1])
    for i in range(8):
        a = -math.pi * 0.85 + i * (math.pi * 1.7 / 7) + rnd.uniform(-0.15, 0.15)
        dirn = Vector((math.cos(a) * 0.45 - 0.3, math.sin(a) * 0.8, 0.95))
        st = Vector(hc) + Vector((math.cos(a) * 0.05, math.sin(a) * 0.06, 0.05))
        twig(parts, st, dirn, rnd.uniform(0.2, 0.34), 0.011, 1, rnd, {"head": 1.0}, "#4f4034")
    for sd in ("L", "R"):
        sg = 1 if sd == "L" else -1
        st = Vector(H["shoulder" + sd]) + Vector((-0.07, -0.02 * sg, 0.06))
        twig(parts, st, (-0.5, 0.45 * sg, 0.8), 0.26, 0.012, 1, rnd, {"shoulder" + sd: 0.4, "chest": 0.6}, "#5b4c3e")
    tw = parts.object("twigs", [mat])
    join(body, [tw])
    finish_weights(body)
    bones = [(n, par[n], H[n], T[n]) for n in KEEP]
    return body, bones, {"height_body": 2.28}


def join(main, others):
    for o in bpy.context.scene.objects:
        o.select_set(o is main or o in others)
    bpy.context.view_layer.objects.active = main
    bpy.ops.object.join()


# ---- its clips
def hollow_clips(R):
    s = R.size / 2.5
    out = {}

    def stand(pz, t):
        """Its stance: stiff, a little forward, the head cocked; long arms hanging forward of the thighs."""
        spine(pz, fwd=6, side=0)
        look(pz, fwd=10, side=7)
        for sd in "LR":
            arm(pz, sd, fwd=6, out=4, elbow=10, curl=12, spread=6)

    def idle(pz, t, i):
        w = 2 * math.pi * t
        hips_at(pz, (0, 0, -0.01), qax(X, 1.4 * math.sin(w)) @ qax(Z, 2 * math.sin(w + 1)))
        spine(pz, fwd=6 + 1.5 * math.sin(2 * w), side=-1.2 * math.sin(w), turn=-3 * math.sin(w + 1))
        # (the head creeps over, then jerks back — a twitch, frames 38–44)
        tw = math.exp(-((t - 0.56) / 0.025) ** 2)
        look(pz, fwd=10 + 3 * math.sin(w), side=7 + 5 * math.sin(w + 0.5) - 14 * tw, turn=6 * math.sin(w) + 10 * tw)
        for sd, ph in (("L", 0), ("R", 1.7)):
            arm(pz, sd, fwd=6 + 2 * math.sin(w + ph), out=4, elbow=10, curl=12 + 14 * (0.5 + 0.5 * math.sin(w * 2 + ph)),
                spread=6 + 6 * tw)  # fmt: skip
        plant(pz, "L")
        plant(pz, "R")

    out["idle"] = run(R, 72, idle, loop=True)

    # move: stilts — knees all but locked, the hips vaulting over each stance foot, a stiff side-to-side lurch
    speed = 2.2
    n = 24
    step = speed * (n / FPS) / 2
    L = (R.head["ankleL"] - R.head["thighL"]).length
    hip_rest = R.head["thighL"].z - R.head["ankleL"].z

    def move(pz, t, i):
        ft = gait(R, t, step, 0.6, 0.16 * s, toe_off=10, heel=-6)
        st = [ft[k][0] for k in "LR" if ft[k][3]]
        xs = min(st, key=abs) if st else 0.0
        hz = math.sqrt(max((0.992 * L) ** 2 - xs * xs, 0)) - hip_rest
        w = 2 * math.pi * t
        roll = 5 * math.cos(w)
        hips_at(pz, (0.03, 0.05 * s * math.cos(w), hz), qax(Z, 7 * math.sin(w)) @ qax(Y, 7) @ qax(X, roll))
        spine(pz, fwd=4, side=-roll * 0.7, turn=-9 * math.sin(w))
        jerk = 3 * math.sin(4 * w)
        look(pz, fwd=8 + jerk, side=7 - roll * 0.4, turn=4 * math.sin(w))
        for sd, sg in (("L", 1), ("R", -1)):
            sw = -sg * 14 * math.sin(w)
            arm(pz, sd, fwd=10 + sw, out=6, elbow=12 + max(0, sw) * 0.5, curl=18, spread=8)
        legs(pz, ft)

    out["move"] = run(R, n, move, loop=True)

    # strike (1.08 s): the right arm up and back, the body wound, a long swipe down and across (the hit at ~0.5 s)
    def strike(pz, t, i):
        up = seg(t, 0.0, 0.36)
        sw = seg(t, 0.36, 0.52)
        back = seg(t, 0.62, 1.0)
        k = (up - sw) * (1 - back)
        hit = sw * (1 - back)
        hips_at(pz, (0.12 * hit * s - 0.05 * k * s, 0, -0.04 * hit), qax(Z, -18 * k + 22 * hit) @ qax(Y, 6 + 10 * hit - 6 * k))
        spine(pz, fwd=6 - 10 * k + 22 * hit, turn=-20 * k + 22 * hit, side=4 * k)
        look(pz, fwd=10 - 14 * k + 8 * hit, side=7 * (1 - k), turn=12 * k - 10 * hit)
        arm(pz, "R", fwd=6 + 150 * k + 20 * hit, out=4 + 25 * k + 10 * hit, elbow=10 + 30 * k - 5 * hit, twist=30 * k,
            curl=12 - 10 * (k + hit), spread=6 + 22 * (k + hit))  # fmt: skip
        arm(pz, "L", fwd=6 - 15 * k + 30 * hit, out=4 + 15 * k, elbow=10 + 20 * k, curl=20, spread=8)
        plant(pz, "R", x=-0.05 * hit)
        plant(pz, "L", x=0.42 * s * hit, z=0.12 * s * math.sin(math.pi * seg(t, 0.32, 0.5)) * (1 - back))

    out["strike"] = run(R, 26, strike)

    # recoil (0.58 s): snapped back from the chest, arms thrown wide, a step back, then upright again with a jerk
    def recoil(pz, t, i):
        k = seg(t, 0.0, 0.18) * (1 - seg(t, 0.35, 1.0))
        jit = math.sin(t * 40) * (1 - t) * 0.25
        hips_at(pz, (-0.1 * k * s, 0, -0.02 * k), qax(Y, -8 * k) @ qax(X, 3 * jit))
        spine(pz, fwd=6 - 20 * k, side=5 * jit, turn=8 * k)
        look(pz, fwd=10 - 34 * k, side=7 + 10 * jit, turn=-10 * k)
        for sd in "LR":
            arm(pz, sd, fwd=6 + 26 * k, out=4 + 32 * k, elbow=10 + 40 * k, curl=12 - 10 * k, spread=6 + 25 * k)
        plant(pz, "L", x=-0.18 * s * k)
        plant(pz, "R", x=-0.05 * s * k)

    out["recoil"] = run(R, 14, recoil)

    # die (2.17 s): a shudder, then it goes over backwards like a felled tree — rigid, from the heels — and settles
    heel = Vector((R.head["ankleL"].x - 0.12 * s, 0, 0))

    def die(pz, t, i):
        sh = seg(t, 0.0, 0.08) * (1 - seg(t, 0.2, 0.3))
        jit = math.sin(i * 2.3) * sh
        u = seg(t, 0.2, 0.3) * 0.08 + max(0.0, min(1.0, (t - 0.25) / 0.45)) ** 2.2 * 0.92
        th = 90 * min(1.0, u) + 5 * math.sin(math.pi * seg(t, 0.7, 0.84)) * float(t > 0.7)
        q = qax(Y, -th) @ qax(X, 2 * jit)
        hips_at(pz, (0, 0, 0), q)
        rel = R.head["hips"] - heel
        pz.place("hips", heel + qax(Y, -th) @ rel)
        flop = seg(t, 0.7, 0.85)
        spine(pz, fwd=6 * (1 - u) - 4 * flop, side=3 * jit)
        look(pz, fwd=10 * (1 - flop) - 12 * flop, side=7 + 20 * flop, turn=25 * flop)
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=6 - 16 * u - 8 * flop, out=4 + 10 * sh + 30 * flop * (1.2 if sd == "L" else 0.7),
                elbow=10 + 25 * flop, curl=12 + 30 * flop, spread=6 + 15 * sh)  # fmt: skip
        for sd in "LR":
            pz.rot("ankle" + sd, Y, 18 * flop)

    out["die"] = run(R, 52, die, ground=0.72)

    # crouch (0.8 s, plan 172: the grasp's tell): it stoops and both long arms come up and out at you, the fingers
    # spread — held there; the swipe (strike) follows
    def crouch(pz, t, i):
        k = ease(seg(t, 0.0, 0.85))
        sh = math.sin(i * 2.1) * 0.5 * k
        hips_at(pz, (0.1 * k * s, 0, -0.07 * k), qax(Y, 12 * k))
        spine(pz, fwd=6 + 24 * k, side=sh)
        look(pz, fwd=10 - 26 * k, side=7 * (1 - k), turn=2 * sh)
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=6 + 88 * k + 3 * sh * sg, out=4 + 8 * k, elbow=10 + 8 * (1 - k), twist=20 * k,
                curl=12 - 10 * k, spread=6 + 30 * k)  # fmt: skip
        plant(pz, "L", x=0.28 * s * k)
        plant(pz, "R", x=-0.06 * s * k)

    out["crouch"] = run(R, 20, crouch)
    _person_extra(R, out, s, stance=(6, 10, 7))
    return out, {"move_speed": speed, "hit": round(0.46 * 26 / FPS, 2)}


def _person_extra(R, out, s, stance):
    """(plan 155) The four clips the fight's tells need, for the two built from people: stilled, flinch, emerge, roar.
    `stance`: its spine's lean, its head's lean and tilt (degrees) at rest."""
    sp, hf, hs = stance

    # stilled (2 s, loops): held by the rhyme — rigid, the head jerked back, the arms pinned to its sides, trembling
    def stilled(pz, t, i):
        tr = math.sin(i * 2.7) * 0.6 + math.sin(i * 1.3) * 0.4
        hips_at(pz, (0, 0.004 * tr, 0), qax(X, 0.8 * tr))
        spine(pz, fwd=sp - 8, side=0.8 * tr)
        look(pz, fwd=hf - 26, side=hs * 0.3 + 2 * tr, turn=3 * math.sin(2 * math.pi * t))
        for sd in "LR":
            arm(pz, sd, fwd=-4, out=1, elbow=4, curl=35 + 6 * tr, spread=2)
        plant(pz, "L")
        plant(pz, "R")

    out["stilled"] = run(R, 48, stilled, loop=True)

    # flinch (0.75 s): turned from the light — the head away, the right forearm up before its face, half a step back
    def flinch(pz, t, i):
        k = seg(t, 0.0, 0.16) * (1 - seg(t, 0.55, 1.0))
        hips_at(pz, (-0.08 * k * s, 0, -0.015 * k), qax(Z, 14 * k) @ qax(Y, -5 * k))
        spine(pz, fwd=sp + 8 * k, turn=18 * k, side=-4 * k)
        look(pz, fwd=hf + 12 * k, side=hs - 14 * k, turn=35 * k)
        arm(pz, "R", fwd=6 + 95 * k, out=4 + 10 * k, elbow=10 + 95 * k, twist=20 * k, curl=12 + 25 * k, spread=6)
        arm(pz, "L", fwd=6 - 10 * k, out=4 + 18 * k, elbow=10 + 25 * k, curl=20, spread=8 + 10 * k)
        plant(pz, "L", x=-0.16 * s * k)
        plant(pz, "R")

    out["flinch"] = run(R, 18, flinch)

    # emerge (1.6 s): out of its lair — up from a crouch, the back first, the head last, a shake as it stands
    def emerge(pz, t, i):
        up = seg(t, 0.1, 0.8)
        head = seg(t, 0.55, 0.95)
        low = 1 - up
        sh = math.sin(i * 3.1) * math.exp(-((t - 0.85) / 0.06) ** 2)
        hips_at(pz, (0.05 * low * s, 0, -0.42 * s * low), qax(Y, 30 * low) @ qax(X, 3 * sh))
        spine(pz, fwd=sp + 40 * low, side=3 * sh)
        look(pz, fwd=hf + 30 * (1 - head), side=hs * head + 4 * sh, turn=-10 * (1 - head))
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=6 + 55 * low, out=4 + 10 * low, elbow=10 + 50 * low, curl=12 + 30 * low, spread=6 + 10 * sh)
        plant(pz, "L", x=0.06 * s * low)
        plant(pz, "R", x=-0.04 * s * low)

    out["emerge"] = run(R, 38, emerge)

    # roar (1.2 s): its threat — the chest thrown out, the arms flung wide, the head thrust at you, shaking
    def roar(pz, t, i):
        k = seg(t, 0.05, 0.3) * (1 - seg(t, 0.8, 1.0))
        sh = math.sin(i * 2.9) * k
        hips_at(pz, (0.03 * k * s, 0, -0.03 * k), qax(Y, -6 * k) @ qax(X, 1.5 * sh))
        spine(pz, fwd=sp - 14 * k, side=2 * sh)
        look(pz, fwd=hf + 18 * k, side=hs * (1 - k) + 3 * sh, turn=2 * sh)
        for sd in "LR":
            arm(pz, sd, fwd=6 + 30 * k, out=4 + 60 * k, elbow=10 + 30 * k, curl=12 - 10 * k, spread=6 + 30 * k)
        plant(pz, "L", x=0.1 * s * k)
        plant(pz, "R", x=-0.04 * s * k)

    out["roar"] = run(R, 29, roar)


# ================================================================ The Drowned
DROWNED_SHAPE = {
    "spine": (1.03, 0.92, 0.9), "chest": (1.0, 0.94, 0.92), "neck": (1.08, 0.88, 0.88), "shoulder": (1.04, 0.86, 0.86),
    "elbow": (1.06, 0.84, 0.84), "wrist": (1.08, 0.9, 0.88), "index": (1.2, 0.85, 0.85), "fingers": (1.2, 0.85, 0.85),
    "ring": (1.2, 0.85, 0.85), "little": (1.18, 0.85, 0.85), "thumb": (1.12, 0.85, 0.85), "thigh": (1.0, 0.9, 0.9),
    "knee": (1.0, 0.88, 0.88),
}  # fmt: skip
SKIN = "#bcc7ca"
DRESS = "#33424a"
HAIR = "#121617"
WATER = "#d4e6ea"


def drowned_paint(P, Nn, W, idx, F):
    """Pale, the cold's blue at the lips, the fingers, the feet; milk-blind eyes; her scalp under wet black hair;
    the dress — slate, soaked darker downward, pondweed at the hem — clinging to the body."""
    n = len(P)
    rnd = np.array([nz(p, 4.0) for p in P])
    C = blend(SKIN, "#a9b5ba", rnd * 0.5 + 0.5)
    # (veins: faint blue tracery)
    vein = np.array([abs(nz(p, 9.0, (3, 1, 7))) for p in P])
    C = blend(C, "#8a9cab", sstep(0.06, 0.0, vein) * 0.35)
    cold = sum(W[:, idx[f + s]] for f in FINGERS for s in "LR") + sstep(0.12, 0.02, P[:, 2])
    C = blend(C, "#7d8a9c", np.clip(cold, 0, 1) * 0.6)
    C = blend(C, "#5f6a80", F["lips"])
    C = blend(C, "#4b5260", F["sockets"] * 0.7)
    C = blend(C, "#d6dcd8", F["eyes"])
    # (the scalp: wet hair plastered down)
    C = blend(C, HAIR, F["scalp"])
    # (the dress's bodice and sleeves painted on: wet cloth clings)
    rag = np.array([nz(p, 7.0, (2, 9, 4)) for p in P])
    torso = W[:, idx["chest"]] + W[:, idx["spine"]] + W[:, idx["hips"]] + W[:, idx["thighL"]] + W[:, idx["thighR"]]
    sleeve = (W[:, idx["shoulderL"]] + W[:, idx["shoulderR"]]) * (P[:, 2] > F["elbow_z"] + 0.03 + rag * 0.03)
    neckline = P[:, 2] < F["neckline"] + rag * 0.015
    dress = ((torso > 0.45) & neckline) | (sleeve > 0.5)
    wet = sstep(F["neckline"], F["hem"], P[:, 2])
    cloth = blend(blend(DRESS, "#4a5a60", rnd * 0.5 + 0.5), "#1d272c", wet * 0.7)
    C = np.where(dress[:, None], cloth, C)
    return C


def build_drowned():
    body, J0, W = load_person("woman")
    par, tail = person_bones(J0)
    V0 = coords(body)
    V, H, T, follow = reshape(V0, J0, W, par, tail, DROWNED_SHAPE)
    eyes0 = [follow("head", J0["eyeL"]), follow("head", J0["eyeR"])]
    V, H, T, g, s = place_person(V, H, T, 1.7)
    eyes = [g(p) for p in eyes0]
    set_coords(body, V)
    idx = {n: j for j, n in enumerate(KEEP)}
    P = V.copy()
    Nn = normals(body)
    head_w = W[:, idx["head"]]
    ec = (eyes[0] + eyes[1]) / 2
    # the eyes: milk-white, a little sunk; the sockets dark
    eyem = np.zeros(len(P))
    sock = np.zeros(len(P))
    for c in eyes:
        d = np.linalg.norm(P - c, axis=1)
        eyem = np.maximum(eyem, sstep(0.016, 0.011, d) * (Nn[:, 0] > 0.2))
        sock = np.maximum(sock, sstep(0.03, 0.012, d) * (Nn[:, 0] > 0.0))
        P -= Nn * (0.003 * sstep(0.02, 0.01, d))[:, None]
    mz = ec[2] - 0.065
    lips = sstep(0.028, 0.012, np.abs(P[:, 1])) * sstep(0.014, 0.004, np.abs(P[:, 2] - mz)) * (P[:, 0] > ec[0] - 0.03) * (head_w > 0.5)
    # the scalp, under the hair: above a hairline round the face
    skull = P[head_w > 0.6]
    hc = np.array([skull[:, 0].mean() - 0.01, 0, ec[2] + 0.02])
    rel = P - hc
    hairline = (rel[:, 2] > 0.035 - 0.07 * sstep(0.0, -0.08, rel[:, 0]))
    scalp = (head_w > 0.5) & hairline
    scalp_f = scalp.astype(float)
    set_coords(body, P)
    hem_z = H["kneeL"][2] - 0.1
    F = {"lips": lips, "sockets": sock, "eyes": eyem, "scalp": scalp_f, "elbow_z": float(H["elbowL"][2]),
         "neckline": float(H["neck"][2] - 0.07), "hem": float(hem_z)}  # fmt: skip
    C = drowned_paint(P, Nn, W, idx, F)
    write_groups(body, KEEP, W)
    paint_corners(body, C)
    mat = material("drowned", 0.5)
    body.data.materials.append(mat)
    body.data.shade_smooth()
    # (the skin to push the hair and the dress off)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    decimate(body, 4600)
    rnd = random.Random(1491)
    parts = Parts()

    def clear_of(p, gap):
        p = Vector(p)
        for _ in range(3):
            loc, nrm, _i, dist = bvh.find_nearest(p)
            if loc is None:
                break
            off = p - loc
            if off.dot(nrm) < 0 or off.length < gap:
                p = loc + nrm * gap
        return p

    def wofs(p):
        """A strand point's weights: the head's above the chin, then the chest's coming in below."""
        k = float(sstep(ec[2] - 0.08, ec[2] - 0.32, p[2]))
        w = {"head": 1 - 0.55 * k, "chest": 0.55 * k}
        return w

    # the hair: a wet cap over the scalp, and clumps — flat ribbons — from round the head down over the face and the
    # shoulders, a few with pondweed in them, some with a drop hanging off the end
    Pd = coords(body)
    Nd = normals(body)
    Wd = read_groups(body, KEEP)
    rel_d = Pd - hc
    cap_v = (Wd[:, idx["head"]] > 0.5) & (rel_d[:, 2] > 0.03 - 0.07 * sstep(0.0, -0.08, rel_d[:, 0]))
    vmap, cv, cf = {}, [], []
    for poly in body.data.polygons:
        vs = list(poly.vertices)
        if all(cap_v[v] for v in vs):
            for v in vs:
                if v not in vmap:
                    vmap[v] = len(cv)
                    cv.append(Vector(Pd[v] + Nd[v] * 0.006))
            cf.append([vmap[v] for v in vs])
    parts.add(cv, cf, [{"head": 1.0}] * len(cv), [tuple(blend(HAIR, "#262e2e", rnd.random() * 0.3)) for _ in cv])
    hair_r = float(np.linalg.norm(rel_d[cap_v], axis=1).max()) + 0.006
    clumps = [("front", math.radians(-42 + i * 84 / 9 + rnd.uniform(-3, 3)), rnd.uniform(0.3, 0.42)) for i in range(10)]
    clumps += [("back", math.radians(52 + i * 256 / 19 + rnd.uniform(-4, 4)), rnd.uniform(0.32, 0.5)) for i in range(20)]
    for kind, a, length in clumps:
        ca, sa = math.cos(a), math.sin(a)
        el = math.radians(58 if kind == "front" else rnd.uniform(40, 55))
        root = Vector(hc) + Vector((ca * math.cos(el), sa * math.cos(el), math.sin(el))) * (hair_r - 0.012)
        out = Vector((ca, sa, 0))
        p = root.copy()
        path = [p.copy()]
        k = 0
        while p.z > ec[2] - length:
            k += 1
            drift = out * (0.012 if k < 3 else 0.002)
            p = p + drift - Z * 0.035
            p = clear_of(p, 0.012 if k < 4 else 0.014)
            path.append(p.copy())
        sm = [path[0]] + [(path[i - 1] + path[i] * 2 + path[i + 1]) / 4 for i in range(1, len(path) - 1)] + [path[-1]]
        pts = [sm[0]] + [clear_of(q, 0.011) for q in sm[1:]]
        pts[0] = Vector(hc) + (pts[0] - Vector(hc)) * 0.96
        nn = len(pts)
        rr = [(0.004, 0.02 * (1 - 0.55 * (i / (nn - 1)) ** 1.5) + 0.003) for i in range(nn)]
        v, f, ring = tube(pts, rr, 4, up=out, tip=True)
        weed = rnd.random() < 0.25
        col = []
        for kk in range(len(v)):
            tk = ring[kk] / (nn - 1)
            c = blend(HAIR, "#26302e", rnd.random() * 0.4)
            if weed and tk > 0.6:
                c = blend(c, "#2f4a24", 0.8)
            col.append(tuple(c))
        parts.add(v, f, [wofs(q) for q in v], col)
        if rnd.random() < 0.45:  # (a drop hanging off its tip)
            drip(parts, pts[-1], wofs(pts[-1]), rnd)

    # the skirt: a tube from the waist to below the knee, clinging, its hem torn, sodden darker down
    Vb = coords(body)
    Wb = read_groups(body, KEEP)
    waist = H["spine"][2] - 0.02
    sides = 22
    rings = []
    zs = list(np.linspace(waist, hem_z, 13))
    hipsW = Wb[:, idx["hips"]] + Wb[:, idx["thighL"]] + Wb[:, idx["thighR"]] + Wb[:, idx["kneeL"]] + Wb[:, idx["kneeR"]] + Wb[:, idx["spine"]]
    from math import atan2

    prev = None
    for ri, z in enumerate(zs):
        band = Vb[(np.abs(Vb[:, 2] - z) < 0.03) & (hipsW > 0.4)]
        cx = (band[:, 0].min() + band[:, 0].max()) / 2 if len(band) else 0.0
        pts2 = band[:, :2] - np.array([cx, 0])
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            dv = np.array([math.cos(a), math.sin(a)])
            # (the hull's reach that way: the furthest of the band's points, projected)
            r = float((pts2 @ dv).max()) if len(pts2) else 0.15
            r += (-0.008 if ri == 0 else 0.012) + 0.05 * (ri / 12) ** 1.6
            if prev is not None and ri > 1:
                r = max(r, prev[k] - 0.01)
            ring.append(r)
        prev = ring
        rings.append((cx, z, ring))
    sv, sf, sw, sc = [], [], [], []
    for ri, (cx, z, ring) in enumerate(rings):
        for k in range(sides):
            a = 2 * math.pi * k / sides
            zz = z
            if ri == len(rings) - 1:  # (the hem torn: up and down)
                zz += 0.05 * nz((math.cos(a), math.sin(a), 0.3), 2.0) + 0.02 * math.sin(a * 7)
            p = Vector((cx + ring[k] * math.cos(a), ring[k] * math.sin(a), zz))
            sv.append(p)
            t = ri / (len(rings) - 1)
            side_l = 0.5 + 0.5 * max(-1, min(1, p.y / 0.12))
            k_leg = float(sstep(0.1, 0.55, t))
            w = {"hips": 1 - 0.85 * k_leg, "thighL": 0.85 * k_leg * side_l, "thighR": 0.85 * k_leg * (1 - side_l)}
            if t > 0.85:
                kk = (t - 0.85) / 0.15 * 0.3
                w = {b: x * (1 - kk) for b, x in w.items()}
                w["kneeL"] = kk * side_l
                w["kneeR"] = kk * (1 - side_l)
            sw.append(w)
            c = blend(blend(DRESS, "#1d272c", t * 0.75), "#2c3f26", sstep(0.6, 1.0, t) * max(0.0, nz(p, 9.0)) * 1.6)
            sc.append(tuple(c))
    nr = len(rings)
    for ri in range(nr - 1):
        for k in range(sides):
            a0, a1 = ri * sides + k, ri * sides + (k + 1) % sides
            sf.append([a0, a0 + sides, a1 + sides, a1])
    # (its inside, a cloth's thickness in, facing in; joined at the hem)
    base = len(sv)
    for i in range(len(sv)):
        p = sv[i]
        ri = i // sides
        cx = rings[ri][0]
        d = Vector((p.x - cx, p.y, 0)).normalized()
        sv.append(p - d * 0.008)
        sw.append(sw[i])
        sc.append(tuple(blend(sc[i], "#0f1518", 0.6)))
    for ri in range(nr - 1):
        for k in range(sides):
            a0, a1 = base + ri * sides + k, base + ri * sides + (k + 1) % sides
            sf.append([a0, a1, a1 + sides, a0 + sides])
    last = (nr - 1) * sides
    for k in range(sides):
        a0, a1 = last + k, last + (k + 1) % sides
        sf.append([a0, base + a0, base + a1, a1])
    parts.add(sv, sf, sw, sc)
    # water hanging off the hem and the fingertips
    for k in range(0, sides, 3):
        p = sv[last + k]
        drip(parts, p, sw[last + k], rnd)
    for sd in "LR":
        tip = Vector(T["fingers" + sd])
        drip(parts, tip, {"fingers" + sd: 1.0}, rnd)
    extra = parts.object("hair_dress", [mat])
    join(body, [extra])
    finish_weights(body)
    bones = [(n, par[n], H[n], T[n]) for n in KEEP]
    return body, bones, {"height_body": 1.7}


def drip(parts, at, w, rnd):
    """A drop of water hanging: a short tapered spindle, bluish white."""
    L = rnd.uniform(0.025, 0.05)
    a = Vector(at)
    pts = [a, a - Z * (L * 0.5), a - Z * L]
    v, f, ring = tube(pts, [0.004, 0.0055], 4, up=X, tip=True)
    parts.add(v, f, [w] * len(v), [tuple(hexc(WATER))] * len(v))


# ---- her clips
def drowned_clips(R):
    s = R.size / 1.7
    out = {}

    def idle(pz, t, i):
        w = 2 * math.pi * t
        sway = math.sin(w)
        shiver = math.exp(-((t - 0.45) / 0.05) ** 2)
        tr = math.sin(i * 2.9) * shiver
        hips_at(pz, (0.012 * sway, 0.008 * math.sin(2 * w), -0.025 * s), qax(Y, 2 * sway) @ qax(X, 1.5 * math.sin(2 * w)))
        spine(pz, fwd=12 + 2 * math.sin(w + 0.6) + 1.5 * tr, side=-1.2 * math.sin(2 * w), turn=2 * tr)
        look(pz, fwd=26 + 3 * math.sin(w + 1.2), side=-6 + 2 * math.sin(2 * w) + 2 * tr, turn=4 * math.sin(w))
        for sd, ph in (("L", 0.0), ("R", 1.3)):
            arm(pz, sd, fwd=12 + 3 * math.sin(w + ph), out=-2, elbow=14 + 4 * math.sin(w + ph), twist=-10, curl=22,
                spread=3 + 6 * shiver)  # fmt: skip
        plant(pz, "L", y=-0.01)
        plant(pz, "R", y=0.01, x=0.06 * s, pitch=4)

    out["idle"] = run(R, 72, idle, loop=True)

    # move: a lurching shamble, the left foot dragging its toes, head down, the arms out a little before her
    speed = 2.0
    n = 20
    step = speed * (n / FPS) / 2

    def move(pz, t, i):
        ft = gait(R, t, step, 0.58, 0.09 * s, toe_off=14, heel=-6, drag={"L": (0.035 * s, 22)})
        w = 2 * math.pi * t
        bob = -0.035 * s * math.cos(2 * w) - 0.05 * s
        roll = 6 * math.cos(w)
        hips_at(pz, (0.05 * s, 0.03 * math.cos(w), bob), qax(Z, 8 * math.sin(w)) @ qax(Y, 12) @ qax(X, roll))
        spine(pz, fwd=10 + 3 * math.cos(2 * w), side=-roll * 0.8, turn=-10 * math.sin(w))
        look(pz, fwd=6 + 4 * math.cos(2 * w + 0.5), side=-4 + roll * 0.5, turn=4 * math.sin(w))
        for sd, sg in (("L", 1), ("R", -1)):
            sw = -sg * 10 * math.sin(w - 0.5)
            arm(pz, sd, fwd=28 + sw, out=6, elbow=22 + 6 * math.sin(2 * w + sg), twist=-10, curl=26, spread=6)
        legs(pz, ft)

    out["move"] = run(R, n, move, loop=True)

    # strike (1.08 s): she draws back, then lunges with both hands at the throat, closes them, lets go
    def strike(pz, t, i):
        wind = seg(t, 0.0, 0.3) * (1 - seg(t, 0.3, 0.45))
        go = seg(t, 0.3, 0.48) * (1 - seg(t, 0.7, 1.0))
        grab = seg(t, 0.48, 0.58) * (1 - seg(t, 0.72, 0.95))
        hips_at(pz, (-0.06 * wind * s + 0.3 * go * s, 0, -0.06 * wind * s - 0.05 * go * s), qax(Y, 8 * wind + 18 * go))
        spine(pz, fwd=12 - 8 * wind + 14 * go, turn=0)
        look(pz, fwd=26 - 22 * wind - 30 * go, side=-6 * (1 - go))
        for sd in "LR":
            arm(pz, sd, fwd=12 - 10 * wind + 80 * go, out=-2 + 12 * wind - 10 * go, elbow=14 + 30 * wind - 6 * go + 40 * grab,
                twist=-10 - 20 * go, curl=22 - 20 * go + 70 * grab, spread=3 + 25 * go * (1 - grab))  # fmt: skip
        plant(pz, "R", x=-0.05 * s * go)
        plant(pz, "L", x=0.38 * s * go, z=0.07 * s * math.sin(math.pi * seg(t, 0.28, 0.48)) * (1 - seg(t, 0.7, 1.0)))

    out["strike"] = run(R, 26, strike)

    # recoil (0.58 s): she shrinks from it, arms up over her face, turning away
    def recoil(pz, t, i):
        k = seg(t, 0.0, 0.2) * (1 - seg(t, 0.45, 1.0))
        hips_at(pz, (-0.09 * k * s, 0, -0.04 * k), qax(Y, -6 * k) @ qax(Z, 12 * k))
        spine(pz, fwd=12 - 18 * k, turn=14 * k, side=6 * k)
        look(pz, fwd=26 + 6 * k, turn=30 * k, side=-6 - 8 * k)
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=12 + 30 * k, out=-2 - 20 * k, elbow=14 + 85 * k, twist=-10 + 20 * k, curl=22 + 20 * k)
        plant(pz, "L", x=-0.14 * s * k)
        plant(pz, "R", x=-0.02 * s * k)

    out["recoil"] = run(R, 14, recoil)

    # die (2.33 s): her knees go, she kneels, then folds forward onto the ice and lies still
    L1 = (R.head["kneeL"] - R.head["thighL"]).length
    L2 = (R.head["ankleL"] - R.head["kneeL"]).length

    def die(pz, t, i):
        kn = seg(t, 0.05, 0.38)
        fall = seg(t, 0.45, 0.8)
        h0 = R.head["hips"]
        kneel_z = 0.07 + L1 * 0.95
        lie_z = 0.31 * s  # (the hips bone sits at the back of the pelvis: the belly under it)
        hz = lerp(lerp(h0.z, kneel_z + (h0.z - R.head["thighL"].z), kn), lie_z, fall)
        hx = lerp(lerp(0, -0.05 * s, kn), 0.35 * s, fall)
        pitch = 12 * kn + 76 * fall
        hips_at(pz, (hx, 0, hz - h0.z), qax(Y, pitch) @ qax(X, 6 * fall))
        spine(pz, fwd=14 * kn * (1 - fall) - 4 * fall, side=4 * fall)
        look(pz, fwd=26 + 10 * kn - 46 * fall, turn=60 * fall, side=-6 - 6 * fall)
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=12 + 20 * kn + (140 if sd == "R" else -40) * fall, out=-2 + (14 if sd == "R" else 18) * fall,
                elbow=14 + 10 * fall, twist=-10, curl=22 + 15 * fall)  # fmt: skip
        hip = pz.at("thighL")
        for sd, sg in (("L", 1), ("R", -1)):
            a = R.head["ankle" + sd]
            # (kneeling: the knee on the ground under the hip, the shin flat behind; lying: the leg out straight behind)
            kneel_t = Vector((hip.x - L2 * 0.95 - 0.05, a.y * 1.2, 0.07))
            lie_t = Vector((hip.x - (L1 + L2) * 0.97, a.y * 1.4, 0.08))
            stand_t, q0 = foot(R, sd)
            tgt = stand_t.lerp(kneel_t, kn).lerp(lie_t, fall)
            q = q0.slerp(qax(Y, 70), kn).slerp(qax(Y, 150), fall)
            fwd = X.lerp(-Z, fall).normalized()
            leg_ik(pz, sd, tgt, fwd, q)

    out["die"] = run(R, 56, die, ground=0.8)
    _person_extra(R, out, s, stance=(12, 26, -6))
    return out, {"move_speed": speed, "hit": round(0.5 * 26 / FPS, 2)}


# ================================================================ The Lantern Moth
MOTH_TILT = 50.0  # (its body from upright, at rest and in the hover: the head up and forward)
MOTH_Z = 1.45  # (the thorax's middle over the ground)


def wing_outline(fore):
    """A wing's edge in (span u, chord v — v forward), from the root round, smoothed to 28 points."""
    if fore:
        key = [(0.0, 0.08), (0.3, 0.17), (0.7, 0.24), (1.02, 0.25), (1.2, 0.16), (1.22, 0.0), (1.12, -0.22),
               (0.92, -0.42), (0.6, -0.46), (0.3, -0.32), (0.08, -0.16), (0.0, -0.08)]  # fmt: skip
    else:
        key = [(0.0, -0.04), (0.28, -0.08), (0.58, -0.16), (0.78, -0.34), (0.76, -0.56), (0.58, -0.72),
               (0.32, -0.66), (0.12, -0.42), (0.0, -0.16)]  # fmt: skip
    pts = []
    n = len(key)
    for i in range(n - 1):
        p0, p1, p2, p3 = (np.array(key[max(0, i - 1)]), np.array(key[i]), np.array(key[i + 1]),
                          np.array(key[min(n - 1, i + 2)]))  # fmt: skip
        for k in range(3):
            t = k / 3
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))  # fmt: skip
    pts.append(np.array(key[-1]))
    return pts


def wing(parts, side, fore, root, mats):
    """A wing: a polar grid from its root out to its edge, two-sided with a little thickness (thinner to the
    edge), painted dusty grey with the moth's lines, its spot and its dark border, the fringe chequered."""
    sg = 1 if side == "L" else -1
    edge = wing_outline(fore)
    ne = len(edge)
    rings = [0.1, 0.22, 0.33, 0.44, 0.55, 0.65, 0.74, 0.83, 0.92, 1.0] if fore else [0.12, 0.26, 0.4, 0.54, 0.68, 0.8, 0.91, 1.0]
    centre = np.array([0.0, -0.0 if fore else -0.1])
    rootb = ("wingF" if fore else "wingH") + side
    tipb = rootb + "2"
    verts, faces, cols, ws = [], [], [], []
    top, bot = [], []
    span = 1.24 if fore else 0.8

    def colour(u, v, r, k):
        base = hexc("#8f897e") if fore else hexc("#a39d92")
        c = base * (0.92 + 0.1 * nz((u, v, 0.3), 4.0))
        if fore:
            # (its lines across, broad enough for the grid: the antemedial, the median band darker, the postmedial
            # with a pale band beyond it, the subterminal shade; a pale crescent spot ringed dark — the "lantern")
            am = abs(r - (0.33 + 0.03 * math.sin(v * 14 + 1)))
            pm = abs(r - (0.64 + 0.03 * math.sin(v * 16)))
            c = blend(c, "#6c655b", float(sstep(0.36, 0.42, r) * sstep(0.64, 0.58, r)) * 0.8)
            c = blend(c, "#3e3832", float(sstep(0.06, 0.02, am)) * 0.85)
            c = blend(c, "#3e3832", float(sstep(0.06, 0.02, pm)) * 0.9)
            c = blend(c, "#c4bcaa", float(sstep(0.66, 0.72, r) * sstep(0.82, 0.76, r)) * 0.7)
            c = blend(c, "#655e55", float(sstep(0.82, 0.88, r)) * 0.7)
            ds = math.hypot((u - 0.56) / 1.2, v + 0.02)
            c = blend(c, "#3b352f", float(sstep(0.1, 0.075, ds)))
            c = blend(c, "#e2d7bc", float(sstep(0.075, 0.05, ds)))
        else:
            c = blend(c, "#5f584f", float(sstep(0.66, 0.8, r)) * 0.85)
            c = blend(c, "#4a443c", float(sstep(0.08, 0.04, math.hypot(u - 0.42, v + 0.32))))
        c = blend(c, "#4d463d", float(sstep(0.3, 0.08, r)) * 0.8)  # (the hair at its root)
        if r > 0.97:
            c = blend(c, "#cfc8b8" if k % 2 else "#4f4a44", 0.75)
        return c

    for face_side in (1, -1):
        # (the root)
        rp = root
        verts.append(rp + Vector((0, 0, 0.004 * face_side)))
        cols.append(tuple(colour(0, 0, 0, 0) * (1.0 if face_side > 0 else 1.12)))
        ws.append({rootb: 1.0})
        c0 = len(verts) - 1
        grid = []
        for ri, r in enumerate(rings):
            row = []
            for k in range(ne):
                e = edge[k]
                uv = centre + (e - centre) * r
                u, v = float(uv[0]), float(uv[1])
                th = 0.012 * (1 - r) + 0.002
                # (a soft camber: the wing bowed a little, its leading edge high)
                camb = 0.03 * math.sin(math.pi * min(1, max(0, (v + 0.4) / 0.6))) * r
                p = rp + Vector((v, sg * u, camb + th * face_side))
                verts.append(p)
                cols.append(tuple(colour(u, v, r, k) * (1.0 if face_side > 0 else 1.12)))
                a = float(sstep(0.35 * span, 0.75 * span, u))
                ws.append({rootb: 1 - a, tipb: a})
                row.append(len(verts) - 1)
            grid.append(row)
        for k in range(ne - 1):
            f = [c0, grid[0][k], grid[0][k + 1]]
            faces.append(f if (face_side > 0) == (sg > 0) else f[::-1])
        for ri in range(len(rings) - 1):
            for k in range(ne - 1):
                f = [grid[ri][k], grid[ri + 1][k], grid[ri + 1][k + 1], grid[ri][k + 1]]
                faces.append(f if (face_side > 0) == (sg > 0) else f[::-1])
        (top if face_side > 0 else bot).append(grid[-1])
    # (the edge: top to bottom)
    t, b = top[0], bot[0]
    for k in range(ne - 1):
        f = [t[k], b[k], b[k + 1], t[k + 1]]
        faces.append(f if sg > 0 else f[::-1])
    parts.add(verts, faces, ws, cols)


def build_moth():
    reset()
    mat = material("moth", 0.9)
    glow = material("glow", 0.35, emit=((1.0, 0.6, 0.24), 1.0))
    parts = Parts()
    rnd = random.Random(1492)
    FUR = "#6e665b"

    def fur_col(p, base=FUR, k=0.12):
        return tuple(blend(base, "#a39a8a", 0.5 + k * 4 * nz(p, 9.0)) * 1.0)

    def blob(centre, radii, bone, base, segs=(14, 9), lump=0.012, under=None):
        """A furry ellipsoid: lumpy, its colour varied, its belly lighter."""
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=1.0)
        vs, fs = [], []
        for v in bm.verts:
            d = v.co.copy()
            p = Vector((d.x * radii[0], d.y * radii[1], d.z * radii[2]))
            p += d * (lump * nz(p, 14.0))
            vs.append(Vector(centre) + p)
        for f in bm.faces:
            fs.append([v.index for v in f.verts])
        bm.free()
        cols = []
        for p in vs:
            c = np.array(fur_col(p, base))
            if under and p.z < centre[2] - radii[2] * 0.2:
                c = blend(c, under, 0.5)
            cols.append(tuple(c))
        parts.add(vs, fs, [{bone: 1.0}] * len(vs), cols)
        return vs

    # the thorax and its collar of tufts; the head, the eyes, the palps; the abdomen ringed
    blob((0, 0, 0), (0.22, 0.18, 0.18), "body", FUR, under="#8f8679")
    for k in range(100):
        # (tufts: the collar thick round the neck, the back shaggy)
        a = rnd.uniform(0, 2 * math.pi)
        x = rnd.uniform(-0.12, 0.17)
        ring_r = 0.175 * math.sqrt(max(0.15, 1 - (x / 0.23) ** 2))
        if math.sin(a) < -0.6 and x < 0.1:
            continue
        p = Vector((x, ring_r * math.cos(a), ring_r * math.sin(a) + 0.01))
        out = Vector((0.0, math.cos(a), math.sin(a))).normalized()
        d = (out * 0.8 + Vector((-0.6, 0, 0.15))).normalized()
        # (a puff of fur: round, a soft point combed back)
        L = rnd.uniform(0.05, 0.09) * (1.3 if x > 0.08 else 1.0)
        v, f, _ = tube([p - out * 0.02, p + d * L * 0.35, p + d * L * 0.7, p + d * L], [0.035, 0.042, 0.03], 5,
                       up=out, twist=rnd.uniform(0, 1))  # fmt: skip
        c = blend(FUR, "#c2b9a6" if x > 0.08 else "#8a8174", rnd.uniform(0.3, 0.9))
        parts.add(v, f, [{"body": 1.0}] * len(v), [tuple(c)] * len(v))
    blob((0.27, 0, 0.02), (0.1, 0.1, 0.1), "head", "#6a6257", segs=(12, 8), lump=0.02)
    for sd in (1, -1):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=7, radius=0.058)
        c = Vector((0.31, 0.072 * sd, 0.035))
        vs = [c + v.co for v in bm.verts]
        fs = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        parts.add(vs, fs, [{"head": 1.0}] * len(vs), [tuple(hexc("#9a6a34"))] * len(vs), mat=1)
        # (the palps: furry, forward and down)
        v, f, _ = tube([Vector((0.31, 0.025 * sd, -0.04)), Vector((0.36, 0.03 * sd, -0.06)), Vector((0.39, 0.03 * sd, -0.06)),
                        Vector((0.41, 0.03 * sd, -0.05))], [0.03, 0.03, 0.02], 5, up=Z)  # fmt: skip
        parts.add(v, f, [{"head": 1.0}] * len(v), [fur_col(p, "#7d7468") for p in v])
        # the antennae: feathered, out and up and back, a comb each side of the shaft (wide, flat, serrated)
        n = 11
        base = Vector((0.33, 0.05 * sd, 0.08))
        pts, rr = [], []
        for i in range(n):
            t = i / (n - 1)
            pts.append(base + Vector((0.15 * t - 0.17 * t * t, sd * 0.25 * t, 0.45 * t - 0.08 * t * t)))
            w_ = 0.065 * math.sin(math.pi * min(1, t * 1.2)) * (0.75 + 0.25 * (i % 2)) + 0.004
            rr.append((0.005, w_))
        v, f, ring = tube(pts, rr, 6, up=Vector((0.0, 0, 1)), tip=True)
        cols = [tuple(blend("#3c362f", "#7e7466", 0.4 + 0.4 * (ring[k] % 2))) for k in range(len(v))]
        ab = "antL" if sd > 0 else "antR"
        parts.add(v, f, [{ab: 1.0, "head": 0.0}] * len(v), cols)
    # (the abdomen: thick, ringed, down and back; furry at its tip)
    n = 10
    pts, rr, wts = [], [], []
    for i in range(n):
        t = i / (n - 1)
        pts.append(Vector((-0.12 - 0.66 * t, 0, -0.03 - 0.12 * t * t)))
        r = (0.135 + 0.055 * math.sin(math.pi * min(1, t * 1.6))) * (1 - 0.7 * t ** 2.2) + 0.015
        rr.append(r * (0.93 if i % 2 else 1.0))
    v, f, ring = tube(pts, rr, 12, up=Z, cap0=True, tip=True)
    cols, ws = [], []
    for k, p in enumerate(v):
        t = ring[k] / (n - 1)
        c = blend("#6a6257", "#3f3932", 0.6 if ring[k] % 2 else 0.0)
        if p.z < pts[min(n - 1, ring[k])].z - 0.05:
            c = blend(c, "#968d7f", 0.5)
        cols.append(tuple(c * (0.95 + 0.1 * nz(p, 12.0))))
        a = float(sstep(0.2, 0.55, t))
        ws.append({"body": max(0.0, 1 - a * 2) if t < 0.2 else 0.0, "abdomen": 1 - a if t >= 0.2 else min(1.0, t * 5),
                   "abdomen2": a})  # fmt: skip
    parts.add(v, f, ws, cols)
    # the legs: three pairs under the thorax, hanging forward-down, the front pair the grabbing ones
    LEGS = {1: (0.1, 0.42), 2: (0.0, 0.36), 3: (-0.09, 0.32)}
    legs_geo = {}
    for li, (x0, L) in LEGS.items():
        for sd in (1, -1):
            s_ = "L" if sd > 0 else "R"
            hip = Vector((x0, 0.06 * sd, -0.11))
            knee = hip + Vector((0.12 if li == 1 else 0.02, 0.16 * sd, -0.12))
            end = knee + Vector((0.18 if li == 1 else -0.04 * li, 0.05 * sd, -L * 0.5))
            legs_geo[f"leg{li}{s_}"] = (hip, knee, end)
            pts = curve(hip, knee, n=4)[:-1] + curve(knee, end, n=5)
            rr = [0.034, 0.03, 0.027, 0.024, 0.021, 0.018, 0.015, 0.011]
            v, f, ring = tube(pts, rr, 5, up=X)
            ws = []
            for k in range(len(v)):
                a = 1.0 if ring[k] >= 3 else 0.0
                ws.append({f"leg{li}{s_}": 1 - a, f"leg{li}{s_}2": a})
            parts.add(v, f, ws, [tuple(blend("#6b6357", "#3a342e", ring[k] / 7)) for k in range(len(v))])
    # the wings: the forewing over the hindwing, each from its root at the thorax's side
    roots = {}
    for sd, s_ in ((1, "L"), (-1, "R")):
        rf = Vector((0.05, 0.12 * sd, 0.08))
        rh = Vector((-0.04, 0.11 * sd, 0.05))
        roots["wingF" + s_] = rf
        roots["wingH" + s_] = rh
        wing(parts, s_, True, rf, None)
        wing(parts, s_, False, rh, None)
    mo = parts.object("moth", [mat, glow])
    # (tilted up into the hover and lifted)
    q = qax(Y, -(90 - MOTH_TILT))
    M = Matrix.Translation((0, 0, MOTH_Z)) @ q.to_matrix().to_4x4()
    mo.data.transform(M)
    mo.data.update()
    # the bones (drawn level, then tilted with it)
    T = lambda p: M @ Vector(p)  # noqa: E731
    bones = [("root", None, Vector((0, 0, 0)), Vector((0, 0, 0.3))),
             ("body", "root", T((0, 0, 0)), T((0.2, 0, 0))),
             ("head", "body", T((0.2, 0, 0.02)), T((0.36, 0, 0.02))),
             ("antL", "head", T((0.33, 0.05, 0.08)), T((0.33, 0.25, 0.38))),
             ("antR", "head", T((0.33, -0.05, 0.08)), T((0.33, -0.25, 0.38))),
             ("abdomen", "body", T((-0.12, 0, -0.03)), T((-0.45, 0, -0.06))),
             ("abdomen2", "abdomen", T((-0.45, 0, -0.06)), T((-0.8, 0, -0.15)))]  # fmt: skip
    for s_, sd in (("L", 1), ("R", -1)):
        for w, span in (("wingF", 1.24), ("wingH", 0.8)):
            r = roots[w + s_]
            mid = r + Vector((0, sd * 0.5 * span, 0))
            bones.append((w + s_, "body", T(r), T(mid)))
            bones.append((w + s_ + "2", w + s_, T(mid), T(r + Vector((0, sd * span, 0)))))
        for li in (1, 2, 3):
            hip, knee, end = legs_geo[f"leg{li}{s_}"]
            bones.append((f"leg{li}{s_}", "body", T(hip), T(knee)))
            bones.append((f"leg{li}{s_}2", f"leg{li}{s_}", T(knee), T(end)))
    activate(mo)
    mo.data.shade_smooth()
    finish_weights(mo)
    return mo, bones, {"hover": MOTH_Z, "tilt": MOTH_TILT}


def moth_clips(R):
    out = {}
    b_axis = (R.tail["body"] - R.head["body"]).normalized()  # (the body's long axis, head-ward)

    def flap(pz, ph, amp=55, bias=10, twist=18, tipk=0.5, hind=0.85):
        """The wings' beat at phase ph (radians): up (dorsal) and down about the body's long axis, the tips lagging,
        each wing feathering as it goes."""
        for s_, sg in (("L", 1), ("R", -1)):
            for w, k, lag in (("wingF", 1.0, 0.0), ("wingH", hind, 0.25)):
                a = bias + amp * k * math.sin(ph - lag)
                pz.rot(w + s_, b_axis, sg * a)
                span = (R.tail[w + s_] - R.head[w + s_]).normalized()
                pz.rot(w + s_, span, sg * twist * math.cos(ph - lag))
                pz.rot(w + s_ + "2", b_axis, sg * amp * tipk * 0.4 * math.sin(ph - lag - 0.9))

    def dangle(pz, ph, k=1.0, reach=0.0, curl=0.0):
        for li in (1, 2, 3):
            for s_, sg in (("L", 1), ("R", -1)):
                pz.rot(f"leg{li}{s_}", Y, k * 6 * math.sin(ph - 1.2 + li * 0.4) - reach * (1.6 if li == 1 else 0.5) + curl)
                pz.rot(f"leg{li}{s_}2", Y, k * 8 * math.sin(ph - 1.8 + li * 0.4) - reach * (1.2 if li == 1 else 0.3) + curl * 1.4)
        for s_, sg in (("L", 1), ("R", -1)):
            pz.rot("ant" + s_, Y, 4 * math.sin(ph * 0.5 + (0 if sg > 0 else 0.7)))
            pz.rot("ant" + s_, X, -sg * 3 * math.sin(ph * 0.25))

    def body(pz, d=(0, 0, 0), pitch=0.0, roll=0.0, yaw=0.0):
        pz.set_world("body", qax(Z, yaw) @ qax(X, roll) @ qax(Y, pitch))
        pz.place("body", R.head["body"] + Vector(d))

    # idle: hovering — four beats in two seconds, the body lifted by each downstroke, a slow drift
    def idle(pz, t, i):
        w = 2 * math.pi * t
        ph = 4 * w
        body(pz, (0.05 * math.sin(w), 0.08 * math.sin(w + 0.5), -0.05 * math.sin(ph + 0.6)), pitch=3 * math.sin(w),
             roll=-4 * math.sin(w + 0.5), yaw=6 * math.sin(w))  # fmt: skip
        flap(pz, ph)
        pz.rot("abdomen", Y, -4 * math.sin(ph + 1.0) + 3)
        pz.rot("abdomen2", Y, -5 * math.sin(ph + 0.4))
        pz.rot("head", Y, 3 * math.sin(w * 2))
        dangle(pz, ph)

    out["idle"] = run(R, 48, idle, loop=True)

    # move: flying on, the body pitched over (forward), quicker beats (3 a second)
    def move(pz, t, i):
        w = 2 * math.pi * t
        ph = 3 * w
        body(pz, (0, 0.04 * math.sin(w), -0.06 * math.sin(ph + 0.6) - 0.05), pitch=24 + 4 * math.sin(ph), roll=-3 * math.sin(w))
        flap(pz, ph, amp=62, bias=5, twist=24)
        pz.rot("abdomen", Y, -10 - 4 * math.sin(ph + 1.0))
        pz.rot("abdomen2", Y, -8 - 5 * math.sin(ph + 0.4))
        pz.rot("head", Y, -12)
        dangle(pz, ph, 0.6, reach=-25)

    out["move"] = run(R, 24, move, loop=True)

    # strike (0.92 s): up and back, the wings high, then it drops at you — wings slammed down, the front legs out
    def strike(pz, t, i):
        up = seg(t, 0.0, 0.32) * (1 - seg(t, 0.32, 0.46))
        dive = seg(t, 0.32, 0.46) * (1 - seg(t, 0.62, 1.0))
        rest = seg(t, 0.62, 1.0)
        body(pz, (-0.15 * up + 0.7 * dive, 0, 0.22 * up - 0.3 * dive), pitch=-18 * up + 38 * dive)
        if t < 0.32:
            flap(pz, math.pi / 2, amp=0, bias=10 + 60 * up, twist=0)
        elif t < 0.62:
            flap(pz, math.pi / 2, amp=0, bias=lerp(70, -55, seg(t, 0.32, 0.44)), twist=-20 * dive)
        else:
            flap(pz, 2 * math.pi * 4 * (t - 0.62) * 0.92 * 2 - math.pi / 2, amp=55 * rest, bias=lerp(-55, 10, rest))
        pz.rot("abdomen", Y, 10 * up - 18 * dive)
        pz.rot("head", Y, -8 * up + 12 * dive)
        dangle(pz, 0, 0.4, reach=50 * dive - 20 * up)

    out["strike"] = run(R, 22, strike)

    # recoil (0.58 s): knocked back and up, the wings thrown wide and back, the legs splayed — and beating again
    def recoil(pz, t, i):
        k = seg(t, 0.0, 0.18) * (1 - seg(t, 0.4, 1.0))
        ph = 2 * math.pi * 3 * t
        body(pz, (-0.32 * k, 0, 0.12 * k), pitch=-28 * k, roll=8 * k * math.sin(ph))
        flap(pz, ph, amp=55 * (1 - k), bias=10 + 40 * k, twist=18 + 20 * k)
        pz.rot("abdomen", Y, 22 * k)
        pz.rot("abdomen2", Y, 15 * k)
        pz.rot("head", Y, -14 * k)
        dangle(pz, ph, 1.0, curl=-30 * k)

    out["recoil"] = run(R, 14, recoil)

    # die (2.5 s): beating wild and failing, it spins down, hits the street on its back, the wings crumpled, the legs
    # curling in — a last twitch
    def die(pz, t, i):
        fail = seg(t, 0.0, 0.5)
        fall = max(0.0, min(1.0, (t - 0.22) / 0.42)) ** 2
        land = seg(t, 0.62, 0.72)
        ph = 2 * math.pi * (5 * t + 3 * t * t)
        tw = math.exp(-((t - 0.88) / 0.025) ** 2)
        body(pz, (0.1 * math.sin(ph * 0.3) * (1 - land), 0, -(MOTH_Z - 0.2) * fall),
             pitch=lerp(0, 40, fall), roll=lerp(0, 170, seg(t, 0.35, 0.7)) + 6 * tw, yaw=80 * fall)  # fmt: skip
        if t < 0.66:
            flap(pz, ph, amp=lerp(55, 70, fail) * (1 - 0.5 * fall), bias=10 + 20 * math.sin(ph * 0.37), twist=30)
        else:
            k = seg(t, 0.66, 0.8)
            for s_, sg in (("L", 1), ("R", -1)):
                pz.rot("wingF" + s_, b_axis, sg * lerp(10, 18, k))
                pz.rot("wingH" + s_, b_axis, sg * lerp(10, 14, k))
                pz.rot("wingF" + s_ + "2", b_axis, sg * lerp(0, 12, k) + sg * 8 * tw)
                pz.rot("wingH" + s_ + "2", b_axis, sg * lerp(0, 10, k))
        pz.rot("abdomen", Y, 14 * land + 6 * tw)
        pz.rot("abdomen2", Y, 20 * land)
        dangle(pz, ph, 1.0 - land, curl=-55 * land - 15 * tw)

    out["die"] = run(R, 60, die, ground=0.72)

    # (plan 155) stilled (2 s, loops): held by the rhyme — the wings shut up over its back, the body sunk, shivering
    def stilled(pz, t, i):
        tr = math.sin(i * 2.7) * 0.6 + math.sin(i * 1.7) * 0.4
        body(pz, (0, 0, -0.35 + 0.02 * tr), pitch=-6, roll=2 * tr)
        for s_, sg in (("L", 1), ("R", -1)):
            for w in ("wingF", "wingH"):
                pz.rot(w + s_, b_axis, sg * (82 + 2 * tr))
                pz.rot(w + s_ + "2", b_axis, sg * 6)
        pz.rot("abdomen", Y, 6 + tr)
        pz.rot("head", Y, 10)
        dangle(pz, 0, 0.2, curl=-25 + 4 * tr)

    out["stilled"] = run(R, 48, stilled, loop=True)

    # flinch (0.75 s): from the light — the fore wings swept forward over its face, the body pulled back and up
    def flinch(pz, t, i):
        k = seg(t, 0.0, 0.16) * (1 - seg(t, 0.55, 1.0))
        ph = 2 * math.pi * 4 * t
        body(pz, (-0.25 * k, 0, 0.1 * k), pitch=-20 * k, yaw=12 * k)
        flap(pz, ph, amp=55 * (1 - k), bias=10 - 45 * k, twist=18 + 30 * k)
        pz.rot("head", Y, -20 * k)
        pz.rot("abdomen", Y, 14 * k)
        dangle(pz, ph, 1.0, curl=-30 * k)

    out["flinch"] = run(R, 18, flinch)

    # emerge (1.6 s): up off the ground — folded, then the wings open and it lifts, beating
    def emerge(pz, t, i):
        up = seg(t, 0.25, 0.95)
        op = seg(t, 0.0, 0.45)
        ph = 2 * math.pi * 4 * max(0.0, t - 0.3)
        body(pz, (0, 0, -(MOTH_Z - 0.35) * (1 - up)), pitch=20 * (1 - up), roll=0)
        if t < 0.3:
            for s_, sg in (("L", 1), ("R", -1)):
                for w in ("wingF", "wingH"):
                    pz.rot(w + s_, b_axis, sg * lerp(82, 40, op))
        else:
            flap(pz, ph, amp=55 * up + 20, bias=lerp(40, 10, up), twist=18)
        pz.rot("abdomen", Y, 10 * (1 - up))
        dangle(pz, ph, up, curl=-30 * (1 - up))

    out["emerge"] = run(R, 38, emerge)

    # roar (1.2 s): its threat — rearing, the wings flung wide and flat, the eyes on you, the legs out, a shiver in them
    def roar(pz, t, i):
        k = seg(t, 0.05, 0.3) * (1 - seg(t, 0.8, 1.0))
        sh = math.sin(i * 2.9) * k
        body(pz, (-0.1 * k, 0, 0.15 * k), pitch=-26 * k, roll=2 * sh)
        for s_, sg in (("L", 1), ("R", -1)):
            pz.rot("wingF" + s_, b_axis, sg * (10 - 12 * k + 3 * sh))
            pz.rot("wingH" + s_, b_axis, sg * (10 - 8 * k + 3 * sh))
            span = (R.tail["wingF" + s_] - R.head["wingF" + s_]).normalized()
            pz.rot("wingF" + s_, span, sg * 25 * k)
        pz.rot("abdomen", Y, 12 * k)
        pz.rot("head", Y, -10 * k)
        dangle(pz, 0, 0.5, reach=40 * k)

    out["roar"] = run(R, 29, roar)

    # crouch (0.6 s, plan 172: the swoop's tell): it rears — up and back, the wings raised high and still
    def crouch(pz, t, i):
        up = ease(seg(t, 0.0, 0.8))
        tr = math.sin(i * 2.6) * up
        body(pz, (-0.2 * up, 0, 0.3 * up), pitch=-24 * up, roll=1.5 * tr)
        flap(pz, math.pi / 2, amp=0, bias=10 + 62 * up + 2 * tr, twist=0)
        pz.rot("abdomen", Y, 12 * up)
        pz.rot("head", Y, -10 * up)
        dangle(pz, 0, 0.4, reach=-20 * up)

    out["crouch"] = run(R, 15, crouch)

    # lunge (the swoop itself, held while it dives along its line): nose down, the wings held up in a V and shivering,
    # the front legs out to take you
    def lunge(pz, t, i):
        w = 2 * math.pi * t
        body(pz, (0.3, 0, -0.22 + 0.02 * math.sin(w)), pitch=40, roll=2 * math.sin(w))
        flap(pz, 2 * w, amp=7, bias=34, twist=-26)
        pz.rot("abdomen", Y, -18)
        pz.rot("abdomen2", Y, -8)
        pz.rot("head", Y, 12)
        dangle(pz, w, 0.3, reach=50)

    out["lunge"] = run(R, 12, lunge, loop=True)
    return out, {"move_speed": 3.2, "hit": round(0.44 * 22 / FPS, 2)}


# ================================================================ the Shadowed (plan 172 phase 16)
SHADOWED_SHAPE = {
    "spine": (1.06, 0.94, 0.9), "chest": (1.02, 1.0, 0.92), "neck": (1.25, 0.85, 0.85), "head": (1.04, 0.94, 0.96),
    "shoulder": (1.1, 0.86, 0.86), "elbow": (1.22, 0.8, 0.8), "wrist": (1.2, 0.86, 0.82),
    "thumb": (1.3, 0.85, 0.85), "index": (1.5, 0.8, 0.8), "fingers": (1.55, 0.8, 0.8), "ring": (1.5, 0.8, 0.8),
    "little": (1.4, 0.8, 0.8), "thigh": (1.04, 0.9, 0.9), "knee": (1.06, 0.86, 0.86),
}  # fmt: skip


def build_shadowed():
    """One of the office's people with the dark worn over them: a man a little long in the arm and the neck, the dark on him
    like a coat from the neck down (charcoal — vertex paint is too coarse for a collar or a cuff: tried, a blotch),
    the skin ashen, the hands black to the wrist as if dipped, the
    eyes pale holes, the mouth a smear."""
    body, J0, W = load_person("man")
    par, tail = person_bones(J0)
    V, H, T, follow = reshape(coords(body), J0, W, par, tail, SHADOWED_SHAPE)
    marks0 = {k: follow("head", J0[k]) for k in ("eyeL", "eyeR")}
    V, H, T, g, s = place_person(V, H, T, 1.9)
    eyes = [g(marks0["eyeL"]), g(marks0["eyeR"])]
    set_coords(body, V)
    idx = {n: j for j, n in enumerate(KEEP)}
    P = V.copy()
    Nn = normals(body)
    head_w = W[:, idx["head"]]
    ec = (eyes[0] + eyes[1]) / 2
    for c in eyes:
        d = np.linalg.norm(P - c, axis=1)
        P -= Nn * (0.014 * sstep(0.04, 0.012, d) * (head_w > 0.5))[:, None]
    # (the suit: the cloth stands a little off the body — shoulders squared, the trousers' break at the ankle)
    cloth = np.clip(W[:, idx["chest"]] + W[:, idx["spine"]] + W[:, idx["shoulderL"]] + W[:, idx["shoulderR"]], 0, 1)
    P += Nn * (0.012 * cloth)[:, None]
    set_coords(body, P)
    write_groups(body, KEEP, W)
    mat = material("shadowed", 0.8)
    body.data.materials.append(mat)
    body.data.shade_smooth()
    decimate(body, 8200)
    P = coords(body)
    Wd = read_groups(body, KEEP)
    hw = Wd[:, idx["head"]]
    rnd = np.array([nz(p, 5.0) for p in P])
    C = blend("#1b1d24", "#24262e", rnd * 0.5 + 0.5)  # the suit
    # (the trousers a shade off the jacket; the shoes black)
    legs_w = sum(Wd[:, idx[n + sd]] for n in ("thigh", "knee") for sd in "LR")
    C = blend(C, "#16171b", np.clip(legs_w, 0, 1) * 0.8)
    feet = sum(Wd[:, idx[n + sd]] for n in ("ankle", "toe") for sd in "LR")
    C = blend(C, "#08080a", np.clip(feet * 1.4, 0, 1))
    zn = float(H["neck"][2])
    # (the skin: ashen, darker in the hollows; the hands black to the wrist)
    skin = np.clip(hw + Wd[:, idx["neck"]] * (P[:, 2] > zn + 0.02), 0, 1)
    C = blend(C, blend("#5d5b5e", "#3a393c", rnd * 0.5 + 0.5), skin)
    hands = sum(Wd[:, idx[f + sd]] for f in FINGERS for sd in "LR") + Wd[:, idx["wristL"]] + Wd[:, idx["wristR"]]
    C = blend(C, "#060607", np.clip(hands * 1.3, 0, 1))
    # (hair: a dark cap; the eyes pale, ringed black; the mouth a smear)
    C = blend(C, "#0c0b0c", hw * sstep(float(ec[2]) + 0.05, float(ec[2]) + 0.09, P[:, 2]) * (P[:, 0] < float(ec[0]) + 0.01))
    eyed = np.min([np.linalg.norm(P - c, axis=1) for c in eyes], axis=0)
    C = blend(C, "#050505", sstep(0.04, 0.022, eyed) * (hw > 0.5))
    C = blend(C, "#d8d4c4", sstep(0.016, 0.009, eyed) * (hw > 0.5))
    mz = float(ec[2]) - 0.075
    C = blend(C, "#070606", sstep(0.035, 0.02, np.abs(P[:, 1])) * sstep(0.016, 0.006, np.abs(P[:, 2] - mz))
              * (P[:, 0] > float(ec[0]) - 0.04) * (hw > 0.5))  # fmt: skip
    paint_corners(body, C)
    finish_weights(body)
    bones = [(n, par[n], H[n], T[n]) for n in KEEP]
    return body, bones, {"height_body": 1.9}


def shadowed_clips(R):
    """The Hollow Man's set (a man's rig too) at its own pace, and its own tell and dash: the crouch — coiled low,
    the arms drawn back, the head up at you — and the lunge, held while it goes: flat out, the arms thrown ahead."""
    out, meta = hollow_clips(R)
    s = R.size / 2.5

    def crouch(pz, t, i):
        k = ease(seg(t, 0.0, 0.8))
        sh = math.sin(i * 2.4) * 0.6 * k
        hips_at(pz, (-0.06 * k * s, 0, -0.3 * k * s), qax(Y, 20 * k))
        spine(pz, fwd=6 + 30 * k, side=sh)
        look(pz, fwd=10 - 42 * k, side=7 * (1 - k))
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=6 - 46 * k, out=4 + 14 * k, elbow=10 + 50 * k, curl=12 + 30 * k, spread=6 + 20 * k)
        plant(pz, "L", x=0.16 * s * k)
        plant(pz, "R", x=-0.2 * s * k)

    out["crouch"] = run(R, 17, crouch)

    def lunge(pz, t, i):
        w = 2 * math.pi * t
        hips_at(pz, (0.2 * s, 0, -0.2 * s + 0.015 * math.sin(w)), qax(Y, 42))
        spine(pz, fwd=6 + 26, side=1.5 * math.sin(w))
        look(pz, fwd=10 - 50)
        for sd, sg in (("L", 1), ("R", -1)):
            arm(pz, sd, fwd=6 + 100 + 4 * math.sin(w + sg), out=4 + 10, elbow=10, curl=12 - 10, spread=6 + 30)
        plant(pz, "L", x=0.34 * s, z=0.05 * s)
        plant(pz, "R", x=-0.5 * s, z=0.18 * s, pitch=40)

    out["lunge"] = run(R, 12, lunge, loop=True)
    return out, {**meta, "move_speed": 2.2}


# ================================================================ assemble, animate, export
def finish(name, mo, bones, info, clips_fn):
    mo.name = name
    mo.data.name = name
    arm = make_armature(bones)
    bind(arm, mo)
    R = Rig(arm, mo)
    R.mover = "body" if "body" in R.rest else "hips"
    made, meta = clips_fn(R)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    all_locs, all_rots = set(), set()
    for fr in made.values():
        l, r = moving(fr, R.size)
        all_locs |= l
        all_rots |= r
    first = None
    lens = {}
    for clip in CLIPS + [c for c in EXTRA if c in made]:
        fr = made[clip]
        act = write_action(arm, clip, fr, R.size, all_locs, all_rots)
        lens[clip] = round((len(fr) - 1) / FPS, 3)
        first = first or act
    arm.animation_data_create()
    arm.animation_data.action = first
    arm.animation_data.action_slot = first.slots[0]
    bpy.context.scene.frame_set(0)
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    activate(arm)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_anim_slide_to_zero=True,
        export_force_sampling=False,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=False,
        export_reset_pose_bones=True,
        export_morph=False,
        export_vertex_color="ACTIVE",
        export_texcoords=False,
        export_normals=True,
        export_meshopt_compression_enable=True,
        export_apply=False,
        export_extras=False,
        export_copyright="",
    )
    P = coords(mo)
    out = {
        "file": f"{name}.glb",
        "bytes": os.path.getsize(path),
        "tris": tris_of(mo),
        "bones": len(arm.data.bones),
        "clips": lens,
        "loop": ["idle", "move", "stilled"] + (["lunge"] if "lunge" in made else []),
        "size_m": {"length": round(float(P[:, 0].max() - P[:, 0].min()), 3),
                   "width": round(float(P[:, 1].max() - P[:, 1].min()), 3),
                   "height": round(float(P[:, 2].max()), 3)},  # fmt: skip
        "materials": [m.name for m in mo.data.materials],
        **meta,
        **{k: v for k, v in info.items() if k != "eyes"},
    }
    print(f"[creatures] wrote {path}: {out['tris']} tris, {out['bytes'] / 1024:.0f} KB, clips {lens}")
    return out


BUILDS = {
    "hollow": (build_hollow, hollow_clips),
    "moth": (build_moth, moth_clips),
    "drowned": (build_drowned, drowned_clips),
    "shadowed": (build_shadowed, shadowed_clips),
}


def main():
    only = arg("--only")
    names = only.split(",") if only else list(BUILDS)
    man_path = os.path.join(OUT, "manifest.json")
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    for n in names:
        b, c = BUILDS[n]
        mo, bones, info = b()
        manifest[n] = finish(n, mo, bones, info, c)
    manifest = {k: manifest[k] for k in BUILDS if k in manifest}
    os.makedirs(OUT, exist_ok=True)
    with open(man_path, "w") as f:
        json.dump({"_note": "tools/art/creatures/build_creatures.py — nose along +X, feet (the moth's root) on y=0, metres",
                   **manifest}, f, indent=1)  # fmt: skip
        f.write("\n")


if __name__ == "__main__":
    main()
