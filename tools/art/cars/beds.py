# Plan 159 F1 — each carrying model's back, measured on the model itself: rays cast from inside its back (a pickup's
# bed, a flatbed's deck, a van's, a box truck's, a trailer's box, a car's boot) to its floor, its front wall or
# headboard, its tailgate or doors, its sides (and what stands in from them: a pickup's wheel tubs) and its roof — so
# the game's Jolt bed (apps/client/src/world/transport-bed.ts) has the model's own walls, and the boxes are laid inside
# them. Written into manifest.json as each car's "bed" (glTF frame: x forward, y up, z right, from the ground under the
# centre of gravity — a trailer's from under its kingpin).
#
#   blender -b --factory-startup -P tools/art/cars/beds.py -- [--car pickup-single,van-panel]
#
# build_cars.py measures it the same way as it builds (beds.measure before the groups are merged). Both then write the
# same numbers into packages/shared/src/car/beds-measured.ts (write_shared): the server counts what fits from them.
import json
import os
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# (what isn't a wall: the wheels, the Jolt hull, the lamps' light)
SKIP = ("collider", "wheel", "spin", "steer", "tyre", "hub", "lamp_")
FAR = 4.0
STEP = 0.05

# where to start looking, per kind: the old hand numbers' middle, from the tail (m) and the floor's guess (m) —
# a pickup's bed from its variant's own (b.bed), looked down on from above
SEED = {
    "van": (1.45, 0.55),
    "boxtruck": (2.6, 1.05),
    "lorry-trailer": (None, 1.25),
    "sedan": (0.65, 0.62),
    "estate": (0.65, 0.62),
    "hatch": (0.4, 0.62),
    "offroad": (0.55, 0.7),
}
# (a variant whose back isn't where its kind's is: the minibus's behind its last bench, the short 4x4's shorter)
SEED_V = {"van-minibus": 0.28, "4x4-short": 0.3}
CARRIES = ("pickup", "van", "boxtruck", "lorry-trailer", "sedan", "estate", "hatch", "offroad")


def tree():
    dg = bpy.context.evaluated_depsgraph_get()
    verts, polys = [], []
    for o in bpy.context.scene.objects:
        if o.type != "MESH" or str(o.get("grp", "")).startswith(SKIP) or o.name.startswith(SKIP):
            continue
        oe = o.evaluated_get(dg)
        me = oe.to_mesh()
        mw = o.matrix_world
        base = len(verts)
        verts += [mw @ v.co for v in me.vertices]
        polys += [[base + i for i in p.vertices] for p in me.polygons]
        oe.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys)


def hit(t, o, d, far=FAR):
    loc, _n, _i, dist = t.ray_cast(Vector(o), Vector(d), far)
    return dist if loc is not None else None


def measure(b, kind, vid=""):
    """The back of the car in the scene now (its objects at their closed places), or None for a kind that carries
    nothing. b: the body's numbers (bodies.Body / work.Spec: L, ahead, W, and a pickup's bed)."""
    if kind not in CARRIES:
        return None
    t = tree()
    behind = b.L - b.ahead
    # ── the seed: inside the back ──
    if kind == "pickup":
        d = b.bed
        sx = b.x((d["s0"] + d["s1"]) / 2)
        top = 3.0
    elif kind == "lorry-trailer":
        # (its box: from the kingpin (the origin) back to its doors, the floor ~1.25 m)
        sx = -4.5
        top = SEED[kind][1] + 0.4
    else:
        sx = -behind + SEED_V.get(vid, SEED[kind][0])
        top = SEED[kind][1] + 0.35
    # ── its floor: the highest of a few rays straight down (a rib, a plank) ──
    downs = [hit(t, (sx + dx, dy, top), (0, 0, -1), top + 1) for dx in (-0.12, 0, 0.12) for dy in (-0.25, 0, 0.25)]
    downs = [x for x in downs if x is not None]
    if not downs:
        print(f"bed: {kind}: no floor under {sx:.2f}")
        return None
    # (the highest of them: a rib or a plank lifts what lies on it; a well under one ray doesn't drop it)
    floor = top - min(downs)
    lo = floor + 0.06
    # ── its roof: the lowest straight up (none: an open bed) ──
    ups = [hit(t, (sx + dx, dy, lo), (0, 0, 1), FAR) for dx in (-0.12, 0, 0.12) for dy in (-0.25, 0, 0.25)]
    ups = sorted(x for x in ups if x is not None and x > 0.1)
    roof = lo + ups[len(ups) // 2] if len(ups) > 4 else None
    ceil = (roof - 0.02) if roof is not None else floor + 2.8
    hs = [lo + k * STEP for k in range(int((ceil - lo) / STEP) + 1)]
    low = [h for h in hs if h <= floor + 0.35] or hs[:1]

    def reach(dirn, at_y=(-0.25, 0.0, 0.25)):
        """how far to the wall ahead (+1) or behind (−1): the nearest over its low rays; and how high it stands"""
        def at(h):
            r = [hit(t, (sx, y, h), (dirn, 0, 0), FAR + 6) for y in at_y]
            r = [x for x in r if x is not None]
            return min(r) if r else None

        near = [at(h) for h in low]
        near = [x for x in near if x is not None]
        if not near:
            return None, None
        dist = min(near)
        tall = floor
        for h in hs:
            x = at(h)
            if x is None or x > dist + 0.3:
                break
            tall = h + STEP / 2
        return dist, min(tall, ceil + 0.02)

    fwd, top_f = reach(1)
    back, top_b = reach(-1)
    if fwd is None or back is None:
        print(f"bed: {kind}: no front or back wall from {sx:.2f}")
        return None
    x1, x0 = sx + fwd, sx - back
    # ── its sides, station by station along it: the wall the most stations see; nearer ones stand in from it ──
    stations = [x0 + 0.08 + k * 0.1 for k in range(max(1, int((x1 - x0 - 0.16) / 0.1) + 1))]

    def side(s):
        def at(x, h):
            return hit(t, (x, 0, h), (0, s, 0), FAR)

        per = []
        for x in stations:
            r = [at(x, h) for h in low]
            r = [v for v in r if v is not None]
            per.append(min(r) if r else None)
        seen = sorted(v for v in per if v is not None)
        if not seen:
            return None, None, []
        wall = seen[len(seen) // 2]
        # (its height: where the wall's stations still see it)
        tall = floor
        for h in hs:
            r = [at(x, h) for x, v in zip(stations, per) if v is not None and v >= wall - 0.08]
            r = [v for v in r if v is not None and v <= wall + 0.3]
            if len(r) < max(1, len([v for v in per if v is not None and v >= wall - 0.08]) // 2):
                break
            tall = h + STEP / 2
        # (what stands in from it, run by run: a wheel tub)
        blocks, run = [], []
        for x, v in zip(stations, per):
            if v is not None and v < wall - 0.08:
                run.append((x, v))
            elif run:
                blocks.append(run)
                run = []
        if run:
            blocks.append(run)
        out = []
        for r in blocks:
            xa, xb = r[0][0] - 0.05, r[-1][0] + 0.05
            inner = min(v for _x, v in r)
            hi = floor
            for h in hs:
                if not any((at(x, h) or FAR) < wall - 0.08 for x, _v in r):
                    break
                hi = h + STEP / 2
            out.append((xa, xb, inner, hi))
        return wall, min(tall, ceil + 0.02), out

    left, top_l, blocks_l = side(1)
    right, top_r, blocks_r = side(-1)
    if left is None or right is None:
        print(f"bed: {kind}: no side walls")
        return None
    r4 = lambda v: round(v, 3)  # noqa: E731
    # (glTF: z = −Blender y: the car's left (Blender +y) is −z)
    solids = []
    for xa, xb, inner, hi in blocks_l:
        solids.append([r4(xa), r4(floor), r4(-left), r4(xb), r4(hi), r4(-inner)])
    for xa, xb, inner, hi in blocks_r:
        solids.append([r4(xa), r4(floor), r4(inner), r4(xb), r4(hi), r4(right)])
    # (between what stands in: the width a box is laid in)
    zl = max([-left] + [-inner for _a, _b, inner, _h in blocks_l])
    zr = min([right] + [inner for _a, _b, inner, _h in blocks_r])
    return {
        "x0": r4(x0),
        "x1": r4(x1),
        "zl": r4(-left),
        "zr": r4(right),
        "in": [r4(zl), r4(zr)],
        "floor": r4(floor),
        "roof": r4(roof) if roof is not None else None,
        "walls": {"front": r4(top_f), "back": r4(top_b), "left": r4(top_l), "right": r4(top_r)},
        "blocks": solids,
    }


SHARED = os.path.join(os.path.dirname(__file__), "../../../packages/shared/src/car/beds-measured.ts")


def write_shared(man):
    """Every measured back, for the server (a load that won't fit the model's back refused) — from the manifest."""
    beds = {vid: e["bed"] for vid, e in sorted(man["cars"].items()) if e.get("bed")}
    lines = [
        "// GENERATED by tools/art/cars/beds.py (write_shared) from manifest.json's \"bed\" — do not edit by hand.",
        "// (plan 159 F1) each carrying model's back as measured on it: the client draws its load in it, the server",
        "// counts what fits in it (car/beds.ts).",
        'import type { ModelBed } from "./beds";',
        "",
        "export const MODEL_BEDS: Record<string, ModelBed> = {",
    ]
    for vid, b in beds.items():
        lines.append(f"  {json.dumps(vid)}: {json.dumps(b, separators=(', ', ': '))},")
    lines += ["};", ""]
    with open(SHARED, "w") as f:
        f.write("\n".join(lines))
    print("wrote", SHARED)


def main():
    sys.path.insert(0, os.path.dirname(__file__))
    import dress
    import variants
    import work

    root = os.path.join(os.path.dirname(__file__), "../../..")
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    only = argv[argv.index("--car") + 1].split(",") if "--car" in argv else None
    path = os.path.join(root, "apps/client/public/life/cars/manifest.json")
    with open(path) as f:
        man = json.load(f)
    for vid, e in man["cars"].items():
        if only and vid not in only:
            continue
        kind = e.get("kind")
        if kind not in CARRIES:
            continue
        if vid in work.BUILD:
            car = work.build(vid, "near")
        else:
            spec, v = variants.get(vid)
            car = dress.dress(spec, v)
        bed = measure(car.b, kind, vid)
        e["bed"] = bed
        print(f"bed {vid}: {json.dumps(bed)}")
    with open(path, "w") as f:
        json.dump(man, f, indent=1)
    print("wrote", path)
    write_shared(man)


if __name__ == "__main__":
    main()
