# Plan 160 F1a — livery zones: patches laid on a vehicle's big panels (its sides between the arches, a stripe its
# whole length, the bonnet, the roof, the boot's lid or its back, a van's cargo side, a box's sides and doors, a
# cab's doors). A road body's are its paint's own faces there, cut to the zone and lifted off it, a piece on each part
# that opens (a door's, a lid's) so each rides its own; a work vehicle's flat box takes a flat grid. UVs 0–1 across the
# whole zone. Material `zone_<name>`: the game paints a livery's picture for each zone
# (apps/client/src/world/tp/car/livery-paint.ts) and hides those it doesn't use. 4 mm off the paint (a van's side is
# fluted 1.5 mm deep; a door sits a hair proud), and dented as the paint under it is (build_cars.follow_dents). Each
# zone's real size goes into the manifest ("zones": {name: {w, h, nose}}), so a picture is laid out in metres, never
# stretched.
#
# UVs: u runs left to right as seen from outside, v from the bottom up (a bonnet's and a roof's: from the nose back,
# across from the car's right to its left as seen from in front). `nose`: which end of a side's picture points to
# the vehicle's front ("l" on its left side, "r" on its right) — "" on the top and the back.
import bpy
import kit

KIND = "zone_"


def _zones(car):
    if not hasattr(car, "zones"):
        car.zones = {}
    return car.zones


def _copy(car, skin, zn, outward, planes, uvf, out, kinds=("paint",)):
    """A zone made of the paint's own faces: those turned to `outward` (and not under another panel — a ray off each
    one outward meets no shell), cut at `planes` [(point, normal): what's on the normal's side goes], lifted `out`
    along their normals, UVs from `uvf(point)`. One piece per painted part (a door's, the body's), riding it. Its
    points are the paint's own, so it dents as the paint does (build_cars.follow_dents) and never sinks under it."""
    import bmesh
    from mathutils import Vector

    outward = Vector(outward)
    obs = []
    for o in [o for o in car.objs if o.type == "MESH" and o.get("kind") in kinds]:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.transform(o.matrix_world)
        bm.normal_update()
        drop = []
        for f in bm.faces:
            n = f.normal
            if n.dot(outward) < 0.35:
                drop.append(f)
                continue
            c = f.calc_center_median()
            # (wholly outside a cut: gone; across it: cut below)
            if any(all((v.co - Vector(pc)).dot(Vector(pn)) > 0 for v in f.verts) for pc, pn in planes):
                drop.append(f)
                continue
            # (under another panel — the body's flange under a door, a sill under the skirt: not the outside)
            hit, _n = skin.hit(c + n * 0.003, n, 2.5)
            if hit is not None:
                drop.append(f)
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        for pc, pn in planes:
            if not bm.faces:
                break
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=Vector(pc), plane_no=Vector(pn), clear_outer=True)
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
        if len(bm.faces) == 0:
            bm.free()
            continue
        uv = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for lp in f.loops:
                lp[uv].uv = uvf(lp.vert.co)
        bm.normal_update()
        for v in bm.verts:
            v.co += v.normal * out
        me = bpy.data.meshes.new(f"{zn}.{o['grp']}")
        bm.to_mesh(me)
        bm.free()
        obs.append(kit.obj(f"{zn}.{o['grp']}.{len(obs)}", me, KIND + zn, o["grp"], smooth=True, angle=50))
    return obs


def side(car, skin, name, x0, x1, z0, z1, side_, cuts=(), out=0.004):
    """A zone on one side between x0 < x1 and z0 < z1 — the paint's faces there, a piece on each part: `name` +
    "_l"/"_r"."""
    tag = "l" if side_ > 0 else "r"
    zn = f"{name}_{tag}"
    L = x1 - x0
    if L < 0.3 or z1 - z0 < 0.08:
        return []
    planes = [((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, 0, z0), (0, 0, -1)), ((0, 0, z1), (0, 0, 1)), ((0, 0.1 * side_, 0), (0, -side_, 0))]
    # (seen from the left, u grows to the rear; from the right, to the front)
    obs = _copy(car, skin, zn, (0, side_, 0), planes, lambda p: (((x1 - p.x) / L) if side_ > 0 else ((p.x - x0) / L), (p.z - z0) / (z1 - z0)), out)
    if obs:
        _zones(car)[zn] = dict(w=round(L, 3), h=round(z1 - z0, 3), nose=tag)
    return obs


def top(car, skin, name, x0, x1, hw, grp="body", out=0.004):
    """A zone on top (a bonnet, a roof, a boot's lid) between x0 < x1, |y| ≤ hw: v from its nose back."""
    if x1 - x0 < 0.25 or hw < 0.2:
        return []
    planes = [((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, hw, 0), (0, 1, 0)), ((0, -hw, 0), (0, -1, 0))]
    # (seen from in front, its right — the car's left, +y — is the picture's right)
    obs = _copy(car, skin, name, (0, 0, 1), planes, lambda p: ((p.y + hw) / (2 * hw), (x1 - p.x) / (x1 - x0)), out)
    keep = [o for o in obs if o["grp"] == grp]
    kit.kill(*[o for o in obs if o["grp"] != grp])
    obs = keep
    if obs:
        _zones(car)[name] = dict(w=round(2 * hw, 3), h=round(x1 - x0, 3), nose="")
    return obs


def back(car, skin, x_tail, hw, z0, z1, split=None, grp="body", out=0.004):
    """A zone on the tail (its back doors, a tailgate, a box's door): |y| ≤ hw, z0..z1 — a piece on each of its
    doors."""
    if z1 - z0 < 0.12 or hw < 0.25:
        return []
    planes = [((0, hw, 0), (0, 1, 0)), ((0, -hw, 0), (0, -1, 0)), ((0, 0, z0), (0, 0, -1)), ((0, 0, z1), (0, 0, 1)), ((x_tail + 0.6, 0, 0), (1, 0, 0))]
    # (seen from behind, the car's left (+y) is the picture's left)
    obs = _copy(car, skin, "back", (-1, 0, 0), planes, lambda p: ((hw - p.y) / (2 * hw), (p.z - z0) / (z1 - z0)), out)
    want = set(split) if split else {grp}
    keep = [o for o in obs if o["grp"] in want]
    kit.kill(*[o for o in obs if o["grp"] not in want])
    obs = keep
    if obs:
        _zones(car)["back"] = dict(w=round(2 * hw, 3), h=round(z1 - z0, 3), nose="")
    return obs


def _grid(name, corners, uvs, kind, grp, w, h, step=0.25):
    """A flat quad (corners counter-clockwise seen from outside, their UVs) cut in a grid of ~`step` — enough points
    that it dents as the panel under it does (build_cars.follow_dents)."""
    from mathutils import Vector

    nu = max(1, round(w / step))
    nv = max(1, round(h / step))
    P = [Vector(c) for c in corners]
    U = [Vector(u) for u in uvs]

    def at(arr, a, b_):
        return arr[0] * (1 - a) * (1 - b_) + arr[1] * a * (1 - b_) + arr[2] * a * b_ + arr[3] * (1 - a) * b_

    verts = [at(P, i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    o = kit.mk(name, verts, faces, kind, grp, smooth=False)
    uv = o.data.uv_layers.new(name="UVMap")
    for p in o.data.polygons:
        for li in p.loop_indices:
            vi = o.data.loops[li].vertex_index
            j, i = divmod(vi, nu + 1)
            uv.data[li].uv = tuple(at(U, i / nu, j / nv))
    return o


def plane(car, name, corners, grp, uvs, w, h, nose):
    """A flat zone (a box's side, a cab's door): corners [(x, y, z)×4] counter-clockwise seen from outside, their
    UVs."""
    o = _grid(f"{name}.{grp}", corners, uvs, KIND + name, grp, w, h)
    _zones(car)[name] = dict(w=round(w, 3), h=round(h, 3), nose=nose)
    return [o]


def side_plane(car, name, x0, x1, z0, z1, y, side_, grp="body"):
    """A flat zone on a side at |y|, facing out: `name` + "_l"/"_r"."""
    tag = "l" if side_ > 0 else "r"
    s = side_
    if s > 0:
        # (seen from the left: the rear (x0) on the right)
        c = [(x1, s * y, z0), (x0, s * y, z0), (x0, s * y, z1), (x1, s * y, z1)]
    else:
        c = [(x0, s * y, z0), (x1, s * y, z0), (x1, s * y, z1), (x0, s * y, z1)]
    return plane(car, f"{name}_{tag}", c, grp, [(0, 0), (1, 0), (1, 1), (0, 1)], x1 - x0, z1 - z0, tag)


def back_plane(car, x, hw, z0, z1, split=None, grp="body"):
    """A flat zone on a flat tail at x (a box's back), facing −x; `split`: its two doors' groups."""
    obs = []
    halves = [(hw, 0.006, split[0], 0.0, 0.5 - 0.003 / hw), (-0.006, -hw, split[1], 0.5 + 0.003 / hw, 1.0)] if split else [(hw, -hw, grp, 0.0, 1.0)]
    for ya, yb, g, u0, u1 in halves:
        c = [(x, ya, z0), (x, yb, z0), (x, yb, z1), (x, ya, z1)]
        obs.append(_grid(f"back.{g}", c, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)], KIND + "back", g, abs(ya - yb), z1 - z0))
    _zones(car)["back"] = dict(w=round(2 * hw, 3), h=round(z1 - z0, 3), nose="")
    return obs


# ── a road body's zones (dress.py) ──────────────────────────────────────────────────────────────────────────


def road(car, skin):
    b = car.b
    obs = []
    arch_r = max(r for _s, r in b.arches)
    arch_top = b.arch_z + arch_r + 0.03
    doors = b.door_list()
    # (the cab's back: a pickup's side zones stop there — its bed's sides are the flank's)
    cab_end = b.gh[-1][0] - 0.05 if b.id == "pickup" else b.L
    for sd in (1, -1):
        cuts = [(b.x(d["s1"]), b.x(d["s0"]), d["grp"]) for d in doors if d["side"] == sd]
        # the side between the arches, from over the sill up to the belt
        s0 = b.arches[0][0] + b.arches[0][1] + 0.05
        s1 = min(b.arches[-1][0] - b.arches[-1][1] - 0.05, cab_end) if len(b.arches) > 1 else min(b.L - 0.3, cab_end)
        z0 = max(b.zb(s0), b.zb(s1)) + 0.07
        obs += side(car, skin, "side", b.x(s1), b.x(s0), z0, b.belt - 0.03, sd, cuts)
        # the flank: a stripe its whole length over the arches, under the belt (a little proud of the side's)
        obs += side(car, skin, "flank", b.x(b.L - 0.22), b.x(0.28), arch_top, b.belt - 0.03, sd, cuts, out=0.0055)
        # a panel van's cargo side: over the belt, behind the front door, to its back
        if b.id == "van" and not b.quarters:
            fs = max(d["s1"] for d in doors if d["grp"].startswith("door_f")) + 0.08
            obs += side(car, skin, "panel", b.x(b.L - 0.2), b.x(fs), b.belt + 0.05, b.roof - 0.16, sd, cuts)
    # the bonnet
    h = getattr(b, "hood", None)
    if h:
        obs += top(car, skin, "bonnet", b.x(h["s1"] - 0.06), b.x(h["s0"] + 0.12), b.W / 2 - 0.2, "bonnet")
    # the roof: its flat between the screen's top and the back's
    if len(b.gh) >= 5:
        obs += top(car, skin, "roof", b.x(b.gh[-3][0] - 0.05), b.x(b.gh[2][0] + 0.05), b.HR - 0.14)
    # the boot's lid (a saloon's deck) or its back (doors, a tailgate, a pickup's drop)
    k = b.boot.get("kind")
    lhw = b.lid_hw()
    if k == "deck":
        obs += top(car, skin, "boot", b.x(b.L - 0.12), b.x(b.boot["s0"] + 0.06), lhw - 0.08, "boot")
    elif k == "twin":
        obs += back(car, skin, b.x(b.L), lhw - 0.1, b.boot["plate_z"] + 0.1, b.belt - 0.04, split=("boot_l", "boot_r"))
    elif k == "drop":
        obs += back(car, skin, b.x(b.L), lhw - 0.1, b.boot["z_low"] + 0.08, b.boot.get("z_top", b.belt) - 0.06, grp="boot")
    elif k in ("tailgate", "side"):
        obs += back(car, skin, b.x(b.L), lhw - 0.1, b.boot["plate_z"] + 0.1, b.belt - 0.04, grp="boot")
    return obs


# ── the depot's work vehicles' zones (work.py) ──────────────────────────────────────────────────────────────


def cab_doors(car):
    """The conventional cab's doors (work.conv_cab sets car.cab_door): their lower panel, under the handle."""
    d = getattr(car, "cab_door", None)
    if not d:
        return []
    dx0, dx1, dz0, dz1, y = d
    obs = []
    for sd in (1, -1):
        g = f"door_f{'l' if sd > 0 else 'r'}"
        obs += side_plane(car, "cab", dx0 + 0.1, dx1 - 0.1, dz0 + 0.1, dz1 - 0.22, y + 0.004, sd, g)
    return obs


def boxtruck(car, bx0, bx1, zb, zt, hw, tail):
    """The box truck's box: its sides between the rails, its roll-up door ("boot")."""
    obs = []
    for sd in (1, -1):
        obs += side_plane(car, "box", bx1 + 0.12, bx0 - 0.12, zb + 0.1, zt - 0.08, hw + 0.012, sd)
    obs += back_plane(car, tail - 0.024, (car.b.W - 0.22) / 2 - 0.04, zb + 0.35, zt - 0.2, grp="boot")
    return obs + cab_doors(car)


def trailer(car, nose, tail, zb, zt, hw):
    """The trailer's box: its sides between the rails, its barn doors."""
    obs = []
    for sd in (1, -1):
        obs += side_plane(car, "box", tail + 0.15, nose - 0.15, zb + 0.16, zt - 0.12, hw - 0.002, sd)
    obs += back_plane(car, tail - 0.03, hw - 0.14, zb + 0.4, zt - 0.3, split=("boot_l", "boot_r"))
    return obs
