# Plan 92, phase 8 — the work vehicles: the snowmobile, the snowcat, the plough truck, the tractor, the toboggan,
# and the shuttle bus (the visitor's car is a saloon GL: an alias in the manifest). Built from the same kit,
# in the same frame (kit.py), with the same kinds of groups and points as the road cars, plus their own moving
# parts, named for the game:
#   skis        wheel_fl/fr › steer_fl/fr: the snowmobile's skis (they steer; nothing spins)
#   tracks      track_l / track_r: a track's belt (its lugs; the game scrolls or leaves it); roller_l0…, roller_r0…:
#               each road wheel and sprocket, turning about its own axle (y)
#   blade       the plough truck's blade (its pivot at the frame; axis y lifts it, z angles it)
#   runners     runner_l / runner_r: the toboggan's (still)
#   steering    the handlebar (snowmobile) or wheel; beacon: the amber light (emit_ind)
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

import kit
import parts
from dress import Car
import zones  # noqa: E402


class Spec:
    """A work vehicle's numbers as the build reads them (dims, its wheels), in the car's frame."""

    def __init__(self, **d):
        self.__dict__.update(d)
        self.boot = {"kind": "none"}

    def door_list(self):
        return [dict(grp=g, side=1 if g.endswith("l") else -1) for g in getattr(self, "doors", [])]


def section(hw, zb, zt, r, n=6):
    """A rounded rectangle (y, z) round, counter-clockwise from the bottom's middle."""
    r = min(r, hw * 0.95, (zt - zb) * 0.48)
    pts = [(0.0, zb)]
    corners = [((hw - r, zb + r), -math.pi / 2), ((hw - r, zt - r), 0.0), ((-hw + r, zt - r), math.pi / 2), ((-hw + r, zb + r), math.pi)]
    for (cy, cz), a0 in corners:
        for i in range(n + 1):
            a = a0 + (math.pi / 2) * i / n
            pts.append((cy + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def smooth_stations(st, k):
    """Stations (x, hw, zb, zt, r) resampled to k through monotone cubics (quality pass 2: no kinks)."""
    import bodies

    st = sorted(st, key=lambda q: q[0])
    out = []
    for i in range(k):
        x = st[0][0] + (st[-1][0] - st[0][0]) * i / (k - 1)
        out.append(tuple([x] + [bodies.pchip_table([(q[0], q[j]) for q in st], x) for j in range(1, 5)]))
    return out[::-1]


def windshield(name, x0, z0, hw, h, kind, lean=0.32, wrap=0.12):
    """A snowmobile's windshield: a curved pane from its foot (x0, z0) up and back, `hw` half wide, `h` tall at
    the middle (less at the sides), wrapped back toward its edges."""
    nu, nv = (9, 4) if parts.NEAR else (5, 2)
    verts, faces = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u = -1 + 2 * i / nu
            t = j / nv
            hh = h * (1 - 0.35 * u * u)
            z = z0 + hh * t * math.cos(lean)
            x = x0 - hh * t * math.sin(lean) - wrap * u * u
            verts.append((x, u * hw, z))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    o = kit.mk(name, verts, faces, kind, smooth=True)
    return kit.solidify(o, 0.005)


def windshield_edge(x0, z0, hw, h, lean=0.32, wrap=0.12):
    """The windshield's top edge and sides, for its trim."""
    pts = []
    for i in range(13):
        u = -1 + 2 * i / 12
        hh = h * (1 - 0.35 * u * u)
        pts.append((x0 - hh * math.sin(lean) - wrap * u * u, u * hw, z0 + hh * math.cos(lean)))
    return [(x0 - wrap, -hw, z0)] + pts + [(x0 - wrap, hw, z0)]


def lofted(name, stations, kind, grp="body", n=6, angle=40):
    """A body lofted through stations (x, half-width, bottom, top, corner radius), capped."""
    rings = [(x, section(hw, zb, zt, r, n)) for x, hw, zb, zt, r in stations]
    m = len(rings[0][1])
    verts, faces = [], []
    for x, sec in rings:
        verts += [(x, y, z) for y, z in sec]
    for i in range(len(rings) - 1):
        for k in range(m):
            a, c = i * m + k, i * m + (k + 1) % m
            faces.append((a, c, c + m, a + m))
    faces.append(tuple(range(m)))
    last = (len(rings) - 1) * m
    faces.append(tuple(range(last + m - 1, last - 1, -1)))
    o = kit.mk(name, verts, faces, kind, grp, smooth=True, angle=angle)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def track_belt(name, side, wheels, w, kind="track", grp=None, lugs=True):
    """A track's belt round its wheels ((x, z, r) each, at y = side's), with lugs across it."""
    # the belt's outline: the hull of the wheel circles (top and bottom runs, round the end wheels)
    pts = []
    xs = sorted(wheels, key=lambda p: -p[0])
    front, rear = xs[0], xs[-1]
    bottom = min(z - r for x, z, r in wheels)
    top = max(z + r for x, z, r in wheels)
    for i in range(10):
        a = -math.pi / 2 + math.pi * i / 9
        pts.append((front[0] + math.cos(a) * front[2], front[1] + math.sin(a) * front[2]))
    for i in range(10):
        a = math.pi / 2 + math.pi * i / 9
        pts.append((rear[0] + math.cos(a) * rear[2], rear[1] + math.sin(a) * rear[2]))
    # (the bottom run on the road wheels' bottoms)
    outer = kit.offset_poly(pts, 0.03)
    inner = pts
    y0, y1 = side - w / 2, side + w / 2
    verts, faces = [], []
    n = len(pts)
    for poly, yy in ((outer, (y0, y1)), (inner, (y0, y1))):
        for x, z in poly:
            verts.append((x, yy[0], z))
        for x, z in poly:
            verts.append((x, yy[1], z))
    # outer band, inner band, the two sides
    O0, O1, I0, I1 = 0, n, 2 * n, 3 * n
    for i in range(n):
        j = (i + 1) % n
        faces.append((O0 + i, O0 + j, O1 + j, O1 + i))
        faces.append((I0 + i, I1 + i, I1 + j, I0 + j))
        faces.append((O0 + i, I0 + i, I0 + j, O0 + j))
        faces.append((O1 + i, O1 + j, I1 + j, I1 + i))
    g = grp or ("track_l" if side > 0 else "track_r")
    o = kit.mk(name, verts, faces, kind, g, smooth=False)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    obs = [o]
    if lugs:
        # lugs every ~12 cm round the outline
        per = 0.12
        L = sum((Vector(outer[(i + 1) % n]) - Vector(outer[i])).length for i in range(n))
        k = int(L / per)
        acc, seg = 0.0, 0
        p_prev = Vector(outer[0])
        dist = [0.0]
        for i in range(1, n + 1):
            dist.append(dist[-1] + (Vector(outer[i % n]) - Vector(outer[i - 1])).length)
        for t in range(k):
            d = t * L / k
            while seg < n - 1 and dist[seg + 1] < d:
                seg += 1
            a, bpt = Vector(outer[seg]), Vector(outer[(seg + 1) % n])
            f = (d - dist[seg]) / max(1e-6, dist[seg + 1] - dist[seg])
            p = a + (bpt - a) * f
            tang = (bpt - a).normalized()
            nrm = Vector((tang.y, -tang.x))
            lug = kit.box(f"{name}.lug{t}", (0, 0, 0), (0.035, w, 0.025), kind, g)
            # (each pad's cleat: a steel bar across it)
            cl = kit.box(f"{name}.cleat{t}", (0, 0, 0.015), (0.012, w * 0.9, 0.012), "steel", g)
            ang0 = math.atan2(tang.y, tang.x)
            kit.rot(cl, "Y", -ang0)
            kit.move(cl, (p.x + nrm.x * 0.02, side, p.y + nrm.y * 0.02))
            obs.append(cl)
            ang = math.atan2(tang.y, tang.x)
            kit.rot(lug, "Y", -ang)
            kit.move(lug, (p.x + nrm.x * 0.008, side, p.y + nrm.y * 0.008))
            obs.append(lug)
    return obs


def roller(name, x, y, z, r, w, grp, kind="steel_paint"):
    obs = [kit.cyl(name, (x, y, z), r, w, "rubber", grp, axis="y", n=24)]
    obs.append(kit.cyl(name + ".hub", (x, y + (w / 2 + 0.005) * (1 if y > 0 else -1), z), r * 0.6, 0.012, kind, grp, axis="y", n=20))
    return obs


def lamps_round(car, x, y, z, r, grp="lamp_head"):
    return parts.headlamp(f"lamp{y:.2f}{z:.2f}", (x, y, z), r * 2, r * 2, grp, round_=True)


def tail_lamp(car, x, y, z, w=0.1, h=0.07):
    tag = "l" if y > 0 else "r"
    obs = [kit.box(f"tl{y:.2f}", (x, y, z), (0.03, w, h), "lens_red", r=0.01)]
    obs.append(kit.box(f"tle{y:.2f}", (x + 0.006, y, z), (0.02, w * 0.8, h * 0.8), "emit_tail", "lamp_tail"))
    obs.append(kit.box(f"tlb{y:.2f}", (x + 0.004, y, z), (0.02, w * 0.6, h * 0.6), "emit_brake", "lamp_brake"))
    obs.append(kit.box(f"ti{y:.2f}", (x, y, z - h * 0.9), (0.03, w, h * 0.6), "lens_amber", r=0.008))
    obs.append(kit.box(f"tie{y:.2f}", (x + 0.006, y, z - h * 0.9), (0.02, w * 0.8, h * 0.45), "emit_ind", f"lamp_ind_{tag}"))
    return obs


def glass_box(name, x0, x1, y0, y1, z0, z1, kind="glass", grp="body"):
    """A pane (thin along x or y), and (quality pass 2) its rubber seal round it — in the scene beside it, so
    the build takes it with the rest."""
    g = kit.box(name, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), kind, grp, r=0.01)
    if parts.NEAR:
        thin_x = abs(x1 - x0) < abs(y1 - y0)
        c = (max(x0, x1) if thin_x else (x0 + x1) / 2, max(y0, y1, key=abs) if not thin_x else (y0 + y1) / 2)
        lo, hi = (min(y0, y1), max(y0, y1)) if thin_x else (min(x0, x1), max(x0, x1))
        corners = [(lo, z0), (hi, z0), (hi, z1), (lo, z1)]
        pts = []
        for a, zz in kit.round_poly(corners, 0.03, 2):
            pts.append((c[0], a, zz) if thin_x else (a, c[1], zz))
        parts.outline_tube(name + ".seal", pts, 0.011, "rubber", grp, n=4)
    return g


def wheel_at(car, tag, x, y, r, w, style="steel", aggressive=False, dual=False):
    at = (x, y, r)
    obs = parts.wheel(tag, style, r, w, aggressive=aggressive)
    parts.place_wheel(obs, at, 1 if y > 0 else -1)
    if dual:
        extra = parts.wheel(tag + "b", style, r, w, aggressive=aggressive)
        for o in extra:
            o["grp"] = f"spin_{tag}" if o["grp"].startswith("spin") else f"steer_{tag}"
        parts.place_wheel(extra, (x, y - (w + 0.02) * (1 if y > 0 else -1), r), 1 if y > 0 else -1)
        obs += extra
    car.pivot(f"wheel_{tag}", at, (0, 1, 0), parent="root")
    car.pivot(f"steer_{tag}", at, (0, 0, 1), parent=f"wheel_{tag}")
    car.pivot(f"spin_{tag}", at, (0, 1, 0), parent=f"steer_{tag}")
    car.pt(f"hub_{tag}", at)
    return obs


def mirror_arm(car, x, y, z, grp="body"):
    s = 1 if y > 0 else -1
    obs = [kit.tube(f"marm{s}", [(x, y - s * 0.05, z - 0.15), (x + 0.05, y + s * 0.12, z - 0.1), (x + 0.05, y + s * 0.2, z + 0.15)], 0.012, "chrome", grp, n=6)]
    obs.append(kit.box(f"mhead{s}", (x + 0.05, y + s * 0.22, z + 0.1), (0.04, 0.16, 0.3), "trim", grp, r=0.02))
    obs.append(kit.box(f"mglass{s}", (x + 0.02, y + s * 0.22, z + 0.1), (0.004, 0.14, 0.27), "reflector", grp, r=0.01))
    return obs


def seat_simple(car, i, x, y, z, w, kind):
    car.pt(f"seat_{i}", (x, y, z))
    return parts.seat(f"seat{i}", (x, y, z), w, kind)


def cab_kit(car, x_dash, y_mid, z_dash, width, floor_z, x_back, door_y=None):
    """A cab's inside: the dash's top and face, the printed cluster in front of the driver, a switch row, the
    floor mat, the door cards; the driver sits at y_mid."""
    obs = [kit.box("cab.dashtop", (x_dash, 0, z_dash), (0.32, width, 0.06), "dash", r=0.02)]
    obs.append(kit.box("cab.dashface", (x_dash - 0.13, 0, z_dash - 0.18), (0.06, width - 0.05, 0.32), "dash", r=0.02))
    obs.append(kit.plate("cab.cluster", (x_dash - 0.165, y_mid, z_dash - 0.08), 0.42, 0.105, "cluster", normal="-x", t=0.003))
    for tag, dy in (("fuel", 0.165), ("temp", -0.165)):
        c = (x_dash - 0.17, y_mid + dy, z_dash - 0.08)
        nd = kit.box(f"wneedle.{tag}", (0, 0, 0.015), (0.003, 0.003, 0.03), "needle", f"needle_{tag}")
        kit.rot(nd, "X", 0.6)
        kit.move(nd, c)
        obs.append(nd)
        car.pivot(f"needle_{tag}", c, (-1, 0, 0))
    for i in range(6):
        cap = kit.plate(f"wswitch{i}", (x_dash - 0.162, -y_mid * 0.2 + (i - 2.5) * 0.034, z_dash - 0.2), 0.026, 0.026, "switch", normal="-x", t=0.008)
        uv = cap.data.uv_layers[0]
        for li, (u0, v0) in zip(cap.data.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[li].uv = ((i + u0) / 8.0, v0)
        obs.append(cap)
    obs.append(kit.box("cab.mat", ((x_dash + x_back) / 2, 0, floor_z + 0.01), (abs(x_dash - x_back), width - 0.1, 0.02), "rubber", r=0.005))
    if door_y:
        for sd in (1, -1):
            g = f"door_f{'l' if sd > 0 else 'r'}"
            obs.append(kit.box(f"cab.card{sd}", ((x_dash + x_back) / 2 - 0.1, sd * (door_y - 0.04), floor_z + 0.45), (abs(x_dash - x_back) - 0.3, 0.02, 0.5), "vinyl", g, r=0.01))
            obs.append(kit.box(f"cab.pull{sd}", ((x_dash + x_back) / 2, sd * (door_y - 0.06), floor_z + 0.6), (0.14, 0.02, 0.03), "chrome", g, r=0.005))
    return obs


def ram(name, a, b_, r, grp="body"):
    """A hydraulic ram from a to b: its barrel, its chrome rod, the hose to it."""
    a, b_ = Vector(a), Vector(b_)
    mid = a + (b_ - a) * 0.55
    return [kit.tube(name + ".barrel", [a, mid], r, "steel_paint", grp, n=12), kit.tube(name + ".rod", [mid, b_], r * 0.55, "chrome", grp, n=10), kit.tube(name + ".hose", [a + Vector((0, 0, r)), a + Vector((0.15, 0.05, r + 0.1)), a + Vector((0.4, 0.1, r + 0.05))], 0.01, "hose", grp, n=6)]


def marker(name, at, kind="lens_amber", emit="emit_ind", grp="lamp_ind_l", size=(0.03, 0.07, 0.03)):
    return [kit.box(name, at, size, kind, r=0.008), kit.box(name + "e", at, tuple(x * 0.8 for x in size), emit, grp)]


# ── the snowmobile ─────────────────────────────────────────────────────────────────────────────────────────


def snowmobile(car):
    b = car.b
    ap = car.objs.extend
    # the hood: lofted from the nose's point back to the cowl
    st = [(1.3, 0.1, 0.42, 0.5, 0.05), (1.2, 0.28, 0.33, 0.6, 0.09), (0.95, 0.4, 0.28, 0.72, 0.12), (0.6, 0.47, 0.27, 0.8, 0.12), (0.3, 0.48, 0.27, 0.84, 0.1), (0.15, 0.46, 0.27, 0.8, 0.08)]
    # (quality pass 2) the hood through its stations smoothly (a monotone cubic, 14 sections, rounder corners)
    ap([lofted("hood", smooth_stations(st, 14 if parts.NEAR else 6), "paint", n=7 if parts.NEAR else 3)])
    # the belly pan and the tunnel the track runs in, the running boards
    ap([lofted("tunnel", [(0.2, 0.27, 0.3, 0.6, 0.03), (-1.6, 0.27, 0.3, 0.55, 0.03), (-1.68, 0.25, 0.32, 0.52, 0.03)], "paint2", n=3)])
    for s in (1, -1):
        ap([kit.box(f"board{s}", (-0.45, s * 0.36, 0.3), (1.2, 0.22, 0.02), "trim", r=0.004)])
        for i in range(8):
            ap([kit.box(f"tread{s}{i}", (-0.95 + i * 0.14, s * 0.36, 0.313), (0.03, 0.2, 0.006), "chrome")])
    # the seat, its grab strap, the rack behind
    # (quality pass 2) the seat lofted: the rider's dip, the passenger's step, rolled edges, its piping
    seat_st = [(0.02, 0.15, 0.6, 0.7, 0.05), (-0.06, 0.2, 0.6, 0.745, 0.07), (-0.35, 0.21, 0.6, 0.735, 0.075), (-0.62, 0.21, 0.6, 0.745, 0.075), (-0.72, 0.205, 0.6, 0.79, 0.075), (-1.05, 0.2, 0.6, 0.795, 0.075), (-1.12, 0.15, 0.6, 0.76, 0.05)]
    ap([lofted("seat", smooth_stations(seat_st, 16 if parts.NEAR else 7), "vinyl", n=5 if parts.NEAR else 2)])
    if parts.NEAR:
        for s_ in (1, -1):
            ap([kit.tube(f"seat.pipe{s_}", [(0.0, s_ * 0.17, 0.69), (-0.08, s_ * 0.198, 0.725), (-0.6, s_ * 0.208, 0.72), (-0.72, s_ * 0.204, 0.77), (-1.08, s_ * 0.195, 0.775)], 0.006, "trim", n=5, cap=False)])
    ap([kit.box("seat.strap", (-0.55, 0, 0.756), (0.7, 0.04, 0.012), "trim")])
    ap([kit.tube("rack", [(-1.15, 0.24, 0.66), (-1.62, 0.24, 0.66), (-1.62, -0.24, 0.66), (-1.15, -0.24, 0.66)], 0.012, "chrome", n=6)])
    car.pt("seat_0", (-0.3, 0, 0.78))
    car.pt("seat_1", (-0.85, 0, 0.78))
    car.pt("eye", (-0.25, 0, 1.55))
    # the windscreen
    # (quality pass 2) the windscreen curved round the rider: taller in the middle, wrapped back at its sides
    ap([windshield("windscreen", 0.32, 0.84, 0.43, 0.3, "glass_tint")])
    # the handlebar: its post, bar, grips, the throttle lever
    hb = Vector((0.05, 0, 0.9))
    ap([kit.tube("hb.post", [(0.12, 0, 0.78), hb], 0.018, "trim", "steering", n=8)])
    ap([kit.tube("hb.bar", [(0.0, 0.32, 0.94), (0.05, 0.12, 0.9), (0.05, -0.12, 0.9), (0.0, -0.32, 0.94)], 0.012, "chrome", "steering", n=8)])
    for s in (1, -1):
        ap([kit.cyl(f"grip{s}", (0.0, s * 0.33, 0.94), 0.018, 0.12, "rubber", "steering", axis="y", n=10)])
    car.pivot("steering", tuple(hb), (0, 0, 1))
    # the skis on their spindles (they steer), the shocks
    for tag, s in (("fl", 1), ("fr", -1)):
        at = (0.62, s * 0.5, 0.22)
        g = f"steer_{tag}"
        ski = [(1.38, 0.0, 0.16), (1.3, 0.0, 0.08), (1.15, 0.0, 0.03), (0.9, 0.0, 0.015), (0.2, 0.0, 0.015), (0.15, 0.0, 0.03)]
        pts = [(x, s * 0.5, z) for x, _, z in ski]
        ap([kit.tube(f"ski{tag}", pts, 0.03, "trim", g, n=6)])
        ap([kit.box(f"skifoot{tag}", (0.75, s * 0.5, 0.012), (1.1, 0.14, 0.012), "trim", g, r=0.004)])
        ap([kit.box(f"skikeel{tag}", (0.7, s * 0.5, 0.0), (0.9, 0.012, 0.012), "steel", g)])
        ap([kit.tube(f"spindle{tag}", [(0.62, s * 0.5, 0.04), (0.62, s * 0.5, 0.3), (0.55, s * 0.42, 0.38)], 0.02, "steel_paint", g, n=8)])
        ap([kit.tube(f"arm{tag}", [(0.62, s * 0.48, 0.28), (0.4, s * 0.25, 0.34)], 0.015, "steel_paint", n=6)])
        ap([kit.cyl(f"shock{tag}", (0.6, s * 0.45, 0.45), 0.025, 0.25, "chrome", axis="z", n=10)])
        car.pivot(f"wheel_{tag}", at, (0, 1, 0), parent="root")
        car.pivot(g, at, (0, 0, 1), parent=f"wheel_{tag}")
        car.pt(f"hub_{tag}", at)
    # the track and its bogie wheels (each turns), the drive sprocket
    wheels = [(0.15, 0.24, 0.13), (-0.25, 0.1, 0.09), (-0.7, 0.1, 0.09), (-1.15, 0.1, 0.09), (-1.5, 0.13, 0.12)]
    ap(track_belt("track", 0.0, wheels, 0.38, "track", "track_l"))
    for i, (x, z, r) in enumerate(wheels):
        for s in (1, -1):
            ap(roller(f"bogie{i}{s}", x, s * 0.12, z, r, 0.05, f"roller_{i}"))
        car.pivot(f"roller_{i}", (x, 0, z), (0, 1, 0))
    # the lamps: a pair in the hood's nose, the tail on the flap
    for s in (1, -1):
        ap(parts.headlamp(f"head{s}", (1.235, s * 0.13, 0.535), 0.12, 0.07, "lamp_head", depth=0.04, bezel="trim", yaw=-s * 0.12))
        car.pt(f"headlight_{'l' if s > 0 else 'r'}", (1.1, s * 0.16, 0.6))
    ap(tail_lamp(car, -1.69, 0.12, 0.48, 0.14, 0.05))
    ap(tail_lamp(car, -1.69, -0.12, 0.48, 0.14, 0.05))
    ap([kit.box("flap", (-1.72, 0, 0.22), (0.012, 0.4, 0.28), "rubber", r=0.004)])
    ap([kit.tube("exhaust", [(0.4, -0.3, 0.32), (0.3, -0.42, 0.3)], 0.02, "steel", n=8)])
    car.pt("exhaust_0", (0.28, -0.44, 0.3))
    # (the quality pass) the cowl's vents and its stripe, the headlight's bezel, the windshield's trim and
    # bolts, the handlebar's controls, the seat's pleats, the bumper loop, the hand grip behind
    for s_ in (1, -1):
        for k in range(4):
            ap([kit.box(f"vent{s_}{k}", (0.85 - k * 0.07, s_ * 0.43, 0.55), (0.04, 0.03, 0.012), "gap", r=0.004)])
        ap([kit.box(f"stripe{s_}", (0.55, s_ * 0.478, 0.5), (0.9, 0.004, 0.035), "paint2")])
    ap([kit.box("bezel", (1.21, 0, 0.535), (0.03, 0.4, 0.11), "gloss", r=0.03)])
    ap([kit.tube("ws.trim", windshield_edge(0.32, 0.84, 0.43, 0.3), 0.008, "trim", n=6, cap=False)])
    for s_ in (1, -1):
        ap([kit.cyl(f"ws.bolt{s_}", (0.19, s_ * 0.425, 0.9), 0.008, 0.01, "chrome", axis="y", n=8)])
        ap([kit.box(f"lever{s_}", (0.08, s_ * 0.27, 0.95), (0.08, 0.012, 0.012), "chrome", "steering", r=0.004)])
        ap([kit.box(f"pod{s_}", (0.03, s_ * 0.22, 0.925), (0.05, 0.05, 0.035), "trim", "steering", r=0.01)])
    ap([kit.box("hb.pad", (0.05, 0, 0.92), (0.06, 0.22, 0.035), "vinyl", "steering", r=0.015)])
    ap([kit.plate("hb.gauge", (0.11, 0, 0.97), 0.1, 0.05, "cluster", "steering", normal="-x", t=0.01)])
    for k in range(6) if parts.NEAR else ():
        z_ = 0.742 if k < 3 else 0.79
        ap([kit.tube(f"seat.pl{k}", [(-0.12 - k * 0.17, -0.17, z_), (-0.12 - k * 0.17, 0.17, z_ + 0.004)], 0.006, "vinyl", n=6)])
    ap([kit.tube("bumper", [(1.3, 0.25, 0.4), (1.42, 0.15, 0.42), (1.42, -0.15, 0.42), (1.3, -0.25, 0.4)], 0.018, "chrome", n=8)])
    ap([kit.tube("grab", [(-1.45, 0.2, 0.66), (-1.5, 0.2, 0.82), (-1.5, -0.2, 0.82), (-1.45, -0.2, 0.66)], 0.014, "trim", n=8)])
    ap([kit.box("badge.sm", (0.7, 0.475, 0.62), (0.3, 0.004, 0.05), "chrome")])
    ap([kit.box("badge.sm.r2", (0.7, -0.475, 0.62), (0.3, 0.004, 0.05), "chrome")])
    ap([kit.box("badge.sm.r", (0.7, -0.475, 0.62), (0.3, 0.004, 0.05), "chrome")])


# ── the snowcat ────────────────────────────────────────────────────────────────────────────────────────────


def snowcat(car):
    b = car.b
    ap = car.objs.extend
    tw = 0.6
    ty = 1.0  # each track's middle off the centre line
    # the hull between the tracks, the cab and the rear cabin
    ap([kit.box("hull", (0, 0, 0.8), (4.4, 1.3, 0.6), "paint", r=0.06)])
    for s in (1, -1):
        ap([kit.box(f"fender{s}", (0.0, s * ty, 1.3), (4.5, tw + 0.12, 0.05), "paint", r=0.02)])
        for k in range(5):
            ap([kit.box(f"fs{s}{k}", (-1.8 + k * 0.9, s * 0.66, 1.15), (0.06, 0.08, 0.3), "steel_paint", r=0.01)])
    # the cab: a box on the front with its glass all round
    cab = kit.box("cab", (1.25, 0, 1.95), (1.6, 2.1, 1.3), "paint", r=0.08)
    ap([cab])
    ap([kit.box("cab.roof", (1.25, 0, 2.62), (1.7, 2.2, 0.06), "paint2", r=0.03)])
    ap([glass_box("cab.ws", 2.05, 2.06, -0.95, 0.95, 1.5, 2.45)])
    for s in (1, -1):
        ap([glass_box(f"cab.side{s}", 0.6, 1.9, s * 1.05, s * 1.06, 1.6, 2.45, "glass", f"door_f{'l' if s > 0 else 'r'}")])
        ap([kit.box(f"cab.door{s}", (1.25, s * 1.056, 1.75), (1.3, 0.02, 0.6), "paint", f"door_f{'l' if s > 0 else 'r'}", r=0.02)])
        ap([kit.box(f"cab.handle{s}", (0.75, s * 1.075, 1.85), (0.12, 0.02, 0.03), "chrome", f"door_f{'l' if s > 0 else 'r'}", r=0.01)])
        car.pivot(f"door_f{'l' if s > 0 else 'r'}", (1.9, s * 1.06, 1.8), (0, 0, 1), side=s, kind="hinge")
    # the rear cabin (people carried behind)
    ap([kit.box("cabin", (-1.3, 0, 1.85), (2.0, 2.1, 1.1), "paint", r=0.08)])
    for s in (1, -1):
        for k in range(3):
            ap([glass_box(f"cabin.w{s}{k}", -2.15 + k * 0.62, -1.65 + k * 0.62, s * 1.05, s * 1.06, 1.75, 2.25)])
    ap([kit.box("rear.door", (-2.31, 0, 1.75), (0.03, 0.8, 1.0), "paint", "boot", r=0.02)])
    ap([glass_box("rear.win", -2.33, -2.32, -0.3, 0.3, 1.85, 2.2, "glass", "boot")])
    car.pivot("boot", (-2.32, -0.4, 1.75), (0, 0, 1), kind="hinge")
    # the tracks: road wheels, the sprocket at the back, the idler in front
    wheels = [(1.85, 0.62, 0.36), (0.95, 0.42, 0.42), (0.0, 0.42, 0.42), (-0.95, 0.42, 0.42), (-1.95, 0.62, 0.36)]
    for s in (1, -1):
        tag = "l" if s > 0 else "r"
        ap(track_belt(f"track{tag}", s * ty, wheels, tw, "track", f"track_{tag}"))
        for i, (x, z, r) in enumerate(wheels):
            ap(roller(f"rw{tag}{i}", x, s * ty, z, r - 0.02, tw * 0.8, f"roller_{tag}{i}"))
            car.pivot(f"roller_{tag}{i}", (x, s * ty, z), (0, 1, 0))
    # hubs for the game's wheel slots (fl/fr/rl/rr at the outer road wheels)
    for tag, x, s in (("fl", 1.25, 1), ("fr", 1.25, -1), ("rl", -1.35, 1), ("rr", -1.35, -1)):
        car.pt(f"hub_{tag}", (x, s * ty, 0.45))
    # lamps: two pairs on the cab's front, the beacon, the work lights; the tails
    for s in (1, -1):
        ap(lamps_round(car, 2.08, s * 0.7, 2.35, 0.07))
        ap(lamps_round(car, 2.25, s * 0.45, 0.95, 0.09))
        car.pt(f"headlight_{'l' if s > 0 else 'r'}", (2.3, s * 0.45, 0.95))
        ap(tail_lamp(car, -2.33, s * 0.85, 1.5))
        ap(mirror_arm(car, 2.0, s * 1.1, 2.0))
    ap([kit.cyl("beacon", (1.25, 0.6, 2.72), 0.08, 0.14, "lens_amber", axis="z", n=16)])
    ap([kit.cyl("beacon.e", (1.25, 0.6, 2.72), 0.055, 0.1, "emit_ind", "beacon", axis="z", n=12)])
    ap([kit.box("grille", (2.21, 0, 0.85), (0.04, 1.1, 0.35), "trim", r=0.02)])
    for i in range(6):
        ap([kit.box(f"gr{i}", (2.235, 0, 0.72 + i * 0.05), (0.02, 1.0, 0.012), "chrome")])
    ap([kit.tube("stack", [(1.6, -0.62, 1.3), (1.6, -0.62, 2.8)], 0.04, "steel", n=10)])
    car.pt("exhaust_0", (1.6, -0.62, 2.82))
    # seats: the driver, beside him, four behind
    ap(seat_simple(car, 0, 1.0, 0.45, 1.4, 0.5, "vinyl"))
    ap(seat_simple(car, 1, 1.0, -0.45, 1.4, 0.5, "vinyl"))
    for k, x in enumerate((-0.8, -1.8)):
        ap(parts.bench(f"cbench{k}", (x, 0, 1.38), 1.8, "vinyl"))
        car.pt(f"seat_{2 + 2 * k}", (x, 0.45, 1.38))
        car.pt(f"seat_{3 + 2 * k}", (x, -0.45, 1.38))
    car.pt("eye", (1.05, 0.45, 2.15))
    # (the quality pass) the cab's inside, wipers, a roof rack and its ladder, the tracks' pads' cleats
    ap(cab_kit(car, 1.88, 0.45, 1.85, 1.9, 1.3, 0.55, door_y=1.06))
    for s_ in (0.5, -0.5):
        ap([kit.tube(f"cwiper{s_}", [(2.07, s_, 1.55), (2.075, s_ - 0.3, 1.95)], 0.007, "trim", n=6)])
    ap(extras_rack_simple(1.25, 2.68, 1.5, 0.9))
    for k in range(6):
        ap([kit.tube(f"cladder{k}", [(-2.36, 0.55, 1.3 + k * 0.2), (-2.36, 0.85, 1.3 + k * 0.2)], 0.01, "chrome", n=6)])
    for sd in (0.55, 0.85):
        ap([kit.tube(f"cladder.s{sd}", [(-2.36, sd, 1.25), (-2.36, sd, 2.4)], 0.012, "chrome", n=6)])
    hub = Vector((1.5, 0.45, 1.75))
    ap(parts.steering_wheel(tuple(hub), math.radians(35), r=0.2))
    car.pivot("steering", tuple(hub), (math.cos(0.61), 0, -math.sin(0.61)), ratio=12)
    ap([kit.box("dash", (1.8, 0, 1.6), (0.3, 1.9, 0.3), "dash", r=0.04)])


# ── the plough truck ───────────────────────────────────────────────────────────────────────────────────────


def ploughtruck(car):
    b = car.b
    ap = car.objs.extend
    fx = 1.8  # the front axle
    rx = -2.4
    # the frame rails
    for s in (1, -1):
        ap([kit.box(f"rail{s}", (-0.3, s * 0.45, 0.72), (6.0, 0.1, 0.25), "under")])
    # the bonnet (a long nose), its grille, the wings over the front wheels
    ap([lofted("bonnet", [(3.4, 0.5, 0.95, 1.6, 0.06), (2.9, 0.55, 0.9, 1.68, 0.08), (2.05, 0.58, 0.9, 1.72, 0.08)], "paint", "bonnet", n=4)])
    car.pivot("bonnet", (2.05, 0, 1.72), (0, 1, 0))
    ap([kit.box("grille", (3.42, 0, 1.28), (0.06, 0.9, 0.55), "chrome", r=0.03)])
    for i in range(9):
        ap([kit.box(f"gbar{i}", (3.455, 0, 1.06 + i * 0.055), (0.02, 0.84, 0.02), "trim")])
    for s in (1, -1):
        wing = lofted(f"wing{s}", [(3.0, 0.22, 0.85, 1.25, 0.08), (1.8, 0.24, 0.9, 1.3, 0.1), (1.2, 0.2, 0.85, 1.15, 0.08)], "paint", n=4)
        kit.move(wing, (0, s * 0.95, 0))
        ap([wing])
        ap(lamps_round(car, 3.2, s * 0.95, 1.33, 0.1))
        car.pt(f"headlight_{'l' if s > 0 else 'r'}", (3.32, s * 0.95, 1.33))
        ap([kit.box(f"indf{s}", (3.15, s * 1.08, 1.2), (0.04, 0.1, 0.06), "lens_amber", r=0.01)])
        ap([kit.box(f"indfe{s}", (3.16, s * 1.08, 1.2), (0.03, 0.08, 0.04), "emit_ind", f"lamp_ind_{'l' if s > 0 else 'r'}")])
    # the cab
    ap([kit.box("cab", (1.35, 0, 2.1), (1.5, 2.3, 1.55), "paint", r=0.07)])
    ap([kit.box("cab.roof", (1.35, 0, 2.9), (1.55, 2.32, 0.06), "paint", r=0.03)])
    ap([glass_box("cab.ws", 2.1, 2.11, -1.0, 1.0, 2.1, 2.75)])
    ap([glass_box("cab.back", 0.59, 0.6, -0.8, 0.8, 2.3, 2.7)])
    for s in (1, -1):
        g = f"door_f{'l' if s > 0 else 'r'}"
        ap([kit.box(f"cdoor{s}", (1.4, s * 1.16, 1.9), (1.1, 0.03, 0.9), "paint", g, r=0.02)])
        ap([glass_box(f"cwin{s}", 0.9, 1.95, s * 1.16, s * 1.17, 2.15, 2.75, "glass", g)])
        ap([kit.box(f"ch{s}", (0.95, s * 1.185, 2.0), (0.14, 0.02, 0.03), "chrome", g, r=0.01)])
        car.pivot(g, (1.95, s * 1.17, 1.9), (0, 0, 1), side=s, kind="hinge")
        for k in range(2):
            ap([kit.box(f"step{s}{k}", (1.4, s * 1.12, 0.6 + k * 0.35), (0.4, 0.2, 0.03), "chrome", r=0.006)])
        ap(mirror_arm(car, 2.05, s * 1.15, 2.4))
    # the beacon bar on the roof
    ap([kit.box("bar", (1.35, 0, 2.97), (0.25, 1.4, 0.07), "trim", r=0.02)])
    for s in (1, -1):
        ap([kit.cyl(f"bcn{s}", (1.35, s * 0.55, 3.05), 0.08, 0.14, "lens_amber", axis="z", n=16)])
        ap([kit.cyl(f"bcne{s}", (1.35, s * 0.55, 3.05), 0.055, 0.1, "emit_ind", "beacon", axis="z", n=12)])
    # the spreader body behind: a hopper with ribs, its spinner at the tail
    ap([kit.box("hopper", (-1.55, 0, 1.7), (2.7, 2.2, 1.1), "blade", r=0.04)])
    for k in range(6):
        ap([kit.box(f"hrib{k}", (-2.75 + k * 0.48, 0, 1.7), (0.05, 2.24, 1.12), "blade", r=0.01)])
    ap([kit.box("hopper.top", (-1.55, 0, 2.27), (2.72, 2.22, 0.05), "trim", r=0.01)])
    ap([kit.cyl("spinner", (-3.05, 0, 0.75), 0.3, 0.04, "steel", axis="z", n=24)])
    ap([kit.box("chute", (-2.95, 0, 1.0), (0.3, 0.3, 0.4), "steel", r=0.02)])
    for s in (1, -1):
        ap(tail_lamp(car, -2.92, s * 1.0, 1.3, 0.14, 0.1))
        ap([kit.box(f"tank{s}", (0.1, s * 0.75, 0.85), (0.9, 0.35, 0.4), "chrome", r=0.12)])
        ap([kit.box(f"guard{s}", (rx, s * 0.95, 1.08), (1.3, 0.62, 0.05), "trim", r=0.01)])
        ap([kit.box(f"mflap{s}", (rx - 0.65, s * 0.95, 0.65), (0.012, 0.55, 0.6), "rubber", r=0.004)])
    pr = kit.plate("plate_r", (-2.94, 0.0, 0.9), 0.4, 0.13, "plate", "plate_r", normal="-x")
    ap([pr])
    car.pivot("plate_r", (-2.94, 0.0, 0.9), (-1, 0, 0), w=0.4, h=0.13)
    ap([kit.tube("stack", [(0.55, -0.85, 1.0), (0.55, -0.95, 1.6), (0.55, -0.95, 3.1)], 0.055, "chrome", n=12)])
    car.pt("exhaust_0", (0.55, -0.95, 3.12))
    # the blade: on its frame in front (its own group: it lifts and angles)
    bz = 0.55
    blade = []
    prof = [(0.0, 0.0), (0.12, 0.05), (0.2, 0.25), (0.18, 0.6), (0.08, 0.85), (0.02, 0.9), (-0.04, 0.85), (0.06, 0.6), (0.08, 0.25), (0.0, 0.05)]
    verts, faces = [], []
    n = len(prof)
    for yy in (-1.5, 1.5):
        for u, v in prof:
            verts.append((3.9 + u, yy, bz - 0.4 + v))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    faces.append(tuple(range(n)))
    faces.append(tuple(range(2 * n - 1, n - 1, -1)))
    bo = kit.mk("blade", verts, faces, "blade", "blade", smooth=True, angle=30)
    bm = bmesh.new()
    bm.from_mesh(bo.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(bo.data)
    bm.free()
    blade.append(bo)
    blade.append(kit.box("blade.edge", (3.92, 0, bz - 0.39), (0.06, 3.0, 0.04), "steel", "blade"))
    for s in (1, -1):
        blade.append(kit.tube(f"blade.arm{s}", [(3.95, s * 0.4, bz), (3.5, s * 0.4, bz + 0.1), (3.35, s * 0.4, 0.75)], 0.04, "under", "blade", n=8))
        blade.append(kit.cyl(f"blade.mark{s}", (3.98, s * 1.45, bz + 0.6), 0.015, 0.9, "lens_red", "blade", axis="z", n=8))
    blade.append(kit.cyl("blade.ram", (3.55, 0, bz + 0.25), 0.05, 0.6, "chrome", "blade", axis="x", n=12))
    ap(blade)
    car.pivot("blade", (3.35, 0, 0.75), (0, 1, 0))
    # (the quality pass) its hydraulics: the lift ram over the A-frame, the two angle rams, their hoses
    ap(ram("blade.lift", (3.38, 0.0, 1.05), (3.62, 0.0, bz + 0.3), 0.05, "blade"))
    for s_ in (1, -1):
        ap(ram(f"blade.angle{s_}", (3.45, s_ * 0.2, bz + 0.05), (3.9, s_ * 0.9, bz + 0.1), 0.035, "blade"))
    ap([kit.box("blade.frame", (3.45, 0, 0.75), (0.25, 0.9, 0.12), "under", r=0.02)])
    # the wheels: singles in front, doubles behind
    ap(wheel_at(car, "fl", fx, 0.95, 0.5, 0.3, "steel", aggressive=True))
    ap(wheel_at(car, "fr", fx, -0.95, 0.5, 0.3, "steel", aggressive=True))
    ap(wheel_at(car, "rl", rx, 0.95, 0.5, 0.28, "steel", aggressive=True, dual=True))
    ap(wheel_at(car, "rr", rx, -0.95, 0.5, 0.28, "steel", aggressive=True, dual=True))
    # the cab inside
    ap(seat_simple(car, 0, 1.0, 0.5, 1.55, 0.55, "vinyl"))
    ap(seat_simple(car, 1, 1.0, -0.5, 1.55, 0.55, "vinyl"))
    car.pt("eye", (1.05, 0.5, 2.38))
    ap([kit.box("dash", (1.95, 0, 1.75), (0.25, 2.1, 0.35), "dash", r=0.04)])
    ap(cab_kit(car, 2.0, 0.5, 1.95, 2.1, 1.3, 0.62, door_y=1.16))
    for s_ in (1, -1):
        ap(marker(f"pmark{s_}", (2.12, s_ * 1.1, 2.88), grp=f"lamp_ind_{'l' if s_ > 0 else 'r'}"))
        ap(marker(f"pside{s_}", (0.0, s_ * 1.12, 0.95), size=(0.06, 0.02, 0.03), grp=f"lamp_ind_{'l' if s_ > 0 else 'r'}"))
    for s_ in (0.5, -0.5):
        ap([kit.tube(f"pwiper{s_}", [(2.115, s_, 2.15), (2.12, s_ - 0.35, 2.6)], 0.007, "trim", n=6)])
    hub = Vector((1.62, 0.5, 1.95))
    ap(parts.steering_wheel(tuple(hub), math.radians(40), r=0.24))
    car.pivot("steering", tuple(hub), (math.cos(0.7), 0, -math.sin(0.7)), ratio=20)


# ── the tractor ────────────────────────────────────────────────────────────────────────────────────────────


def tractor(car):
    ap = car.objs.extend
    fx, rx = 1.35, -0.95
    # the bonnet: long, narrow, over the engine; the grille; the radiator cap
    ap([lofted("bonnet", [(1.95, 0.3, 0.75, 1.35, 0.06), (1.6, 0.33, 0.72, 1.42, 0.08), (0.2, 0.34, 0.72, 1.48, 0.08)], "paint", n=4)])
    ap([kit.box("grille", (1.97, 0, 1.05), (0.04, 0.5, 0.5), "grille_mesh", r=0.02)])
    for i in range(8):
        ap([kit.box(f"gb{i}", (1.99, 0, 0.84 + i * 0.06), (0.02, 0.46, 0.015), "chrome")])
    ap([kit.box("engine", (0.95, 0, 0.6), (1.4, 0.5, 0.35), "cast", r=0.04)])
    # (the quality pass) the engine's side: the head, injector lines, the starter, the air cleaner and its
    # pre-cleaner bowl, the battery box, the front weights, the steps up to the cab
    ap([kit.box("eng.head", (0.95, 0, 0.82), (1.2, 0.42, 0.1), "cast", r=0.02)])
    for k in range(4):
        x = 0.5 + k * 0.3
        ap([kit.tube(f"inj{k}", [(x, 0.22, 0.88), (x, 0.32, 0.8), (1.45, 0.34, 0.7)], 0.006, "steel", n=5)])
    ap([kit.cyl("starter", (0.45, -0.3, 0.55), 0.06, 0.25, "cast", axis="x", n=12)])
    ap([kit.cyl("aircleaner", (0.4, -0.38, 1.25), 0.1, 0.35, "paint", axis="z", n=16, bevel_r=0.02)])
    ap([kit.cyl("precleaner", (0.4, -0.38, 1.5), 0.07, 0.12, "glass", axis="z", n=14)])
    ap([kit.box("battbox", (0.0, 0.5, 0.85), (0.3, 0.2, 0.22), "trim", r=0.02)])
    for k in range(5):
        ap([kit.box(f"weight{k}", (2.12, -0.32 + k * 0.16, 0.6), (0.18, 0.14, 0.3), "under", r=0.02)])
    ap([kit.box("weightbar", (2.05, 0, 0.6), (0.1, 0.9, 0.12), "under", r=0.02)])
    for s_ in (1, -1):
        for k in range(3):
            ap([kit.box(f"step{s_}{k}", (-0.25, s_ * 0.62, 0.45 + k * 0.22), (0.3, 0.14, 0.025), "steel", r=0.004)])
        ap([kit.tube(f"handrail{s_}", [(-0.05, s_ * 0.6, 1.0), (-0.05, s_ * 0.62, 1.9)], 0.015, "chrome", n=6)])
    ap([kit.tube("stack", [(1.3, 0.0, 1.45), (1.3, 0.0, 2.1)], 0.045, "steel", n=10)])
    ap([kit.cyl("stack.cap", (1.3, 0.0, 2.12), 0.05, 0.02, "steel", axis="z", n=10)])
    car.pt("exhaust_0", (1.3, 0.0, 2.15))
    ap([kit.box("frontaxle", (fx, 0, 0.42), (0.15, 1.5, 0.12), "under", r=0.02)])
    # the fenders over the big rear wheels, the platform, the cab
    for s in (1, -1):
        pts = [(rx + math.cos(a) * 0.72, s * 0.8, 0.62 + math.sin(a) * 0.72) for a in [math.pi * k / 16 for k in range(17)]]
        f = kit.tube(f"fender{s}", pts, 0.02, "paint", n=6)
        ap([f])
        sheet = []
        for k in range(17):
            a = math.pi * k / 16
            for yy in (0.6, 1.0):
                sheet.append((rx + math.cos(a) * 0.72, s * yy, 0.62 + math.sin(a) * 0.72))
        faces = [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(16)]
        ap([kit.mk(f"fsheet{s}", sheet, faces, "paint", smooth=True)])
        ap(lamps_round(car, 1.98, s * 0.2, 1.3, 0.06))
        car.pt(f"headlight_{'l' if s > 0 else 'r'}", (2.0, s * 0.2, 1.3))
        ap(tail_lamp(car, rx - 0.75, s * 0.8, 1.2, 0.08, 0.06))
        ap(mirror_arm(car, -0.2, s * 0.6, 1.9))
    ap([kit.box("platform", (-0.6, 0, 0.92), (1.0, 1.2, 0.05), "under", r=0.01)])
    cab_g = []
    for s in (1, -1):
        for x in (-0.05, -1.25):
            cab_g.append(kit.tube(f"post{s}{x}", [(x, s * 0.58, 0.95), (x, s * 0.56, 2.25)], 0.03, "trim", n=8))
        cab_g.append(glass_box(f"cside{s}", -1.2, -0.1, s * 0.57, s * 0.58, 1.3, 2.2, "glass", f"door_f{'l' if s > 0 else 'r'}"))
        car.pivot(f"door_f{'l' if s > 0 else 'r'}", (-0.08, s * 0.58, 1.6), (0, 0, 1), side=s, kind="hinge")
    cab_g.append(kit.box("roof", (-0.65, 0, 2.3), (1.45, 1.3, 0.1), "paint", r=0.04))
    cab_g.append(glass_box("cws", -0.04, -0.03, -0.55, 0.55, 1.4, 2.22))
    cab_g.append(glass_box("cback", -1.27, -1.26, -0.55, 0.55, 1.3, 2.22))
    ap(cab_g)
    ap([kit.box("beacon", (-0.3, 0.45, 2.4), (0.12, 0.12, 0.1), "lens_amber", r=0.04)])
    ap([kit.box("beacon.e", (-0.3, 0.45, 2.4), (0.08, 0.08, 0.07), "emit_ind", "beacon")])
    ap(seat_simple(car, 0, -0.75, 0.0, 1.15, 0.5, "vinyl"))
    ap([kit.box("t.dash", (-0.15, 0, 1.35), (0.15, 0.6, 0.25), "dash", r=0.03)])
    ap([kit.plate("t.cluster", (-0.23, 0, 1.4), 0.36, 0.09, "cluster", normal="-x", t=0.003)])
    for k, (y, h) in enumerate(((0.25, 0.25), (0.35, 0.2), (-0.3, 0.22))):
        ap([kit.tube(f"tlever{k}", [(-0.6, y, 1.0), (-0.55, y, 1.0 + h)], 0.008, "chrome", n=6)])
        ap([kit.cyl(f"tknob{k}", (-0.55, y, 1.02 + h), 0.018, 0.03, "lens_red" if k == 2 else "trim", axis="z", n=10)])
    car.pt("eye", (-0.7, 0, 1.98))
    hub = Vector((-0.25, 0.0, 1.55))
    ap(parts.steering_wheel(tuple(hub), math.radians(50), r=0.2))
    car.pivot("steering", tuple(hub), (math.cos(0.87), 0, -math.sin(0.87)), ratio=18)
    ap([kit.tube("column", [hub, hub + Vector((0.3, 0, -0.35))], 0.03, "trim", n=8)])
    # the three-point hitch behind
    for s in (1, -1):
        ap([kit.tube(f"hitch{s}", [(rx - 0.4, s * 0.35, 0.65), (rx - 0.9, s * 0.4, 0.45)], 0.03, "under", n=8)])
    ap([kit.tube("hitchtop", [(rx - 0.4, 0, 1.0), (rx - 0.9, 0, 0.85)], 0.03, "under", n=8)])
    # the wheels: small steering fronts, big lugged rears
    ap(wheel_at(car, "fl", fx, 0.72, 0.4, 0.22, "steel", aggressive=True))
    ap(wheel_at(car, "fr", fx, -0.72, 0.4, 0.22, "steel", aggressive=True))
    ap(wheel_at(car, "rl", rx, 0.8, 0.6, 0.4, "offroad", aggressive=True))
    ap(wheel_at(car, "rr", rx, -0.8, 0.6, 0.4, "offroad", aggressive=True))


# ── the forklift (docs/plan/168-transport-in-depth.md phase 3) ────────────────────────────────────────────────
# A counterbalance truck: drive wheels under the mast in front, small steering wheels under the counterweight
# behind (it steers by its rear), an overhead guard over the seat. Its mast tilts (the "mast" pivot, about y at its
# foot) and its carriage — backrest and two forks — slides up it (the "forks" group, moved along z by the client).


def forklift(car):
    ap = car.objs.extend
    fx, rx = 0.72, -0.7
    # the chassis and the counterweight: a cast lump rounded behind
    ap([kit.box("chassis", (0.0, 0, 0.42), (1.7, 0.95, 0.36), "paint", r=0.05)])
    ap([lofted("cweight", [(-1.28, 0.36, 0.3, 1.0, 0.12), (-1.05, 0.5, 0.25, 1.12, 0.1), (-0.72, 0.52, 0.25, 1.15, 0.06)], "cast", n=5)])
    ap([kit.box("cweight.pin", (-1.3, 0, 0.45), (0.06, 0.14, 0.1), "steel", r=0.01)])
    # the bonnet under the seat (the battery or the engine), its side grilles
    ap([kit.box("bonnet", (-0.3, 0, 0.82), (0.9, 0.86, 0.44), "paint", r=0.06)])
    for s_ in (1, -1):
        for k in range(5):
            ap([kit.box(f"vent{s_}{k}", (-0.55 + k * 0.1, s_ * 0.435, 0.85), (0.04, 0.012, 0.22), "grille_mesh")])
        ap([kit.box(f"step{s_}", (0.3, s_ * 0.5, 0.38), (0.36, 0.16, 0.03), "steel", r=0.005)])
        ap([kit.box(f"fender{s_}", (fx, s_ * 0.5, 0.68), (0.72, 0.26, 0.05), "paint", r=0.02)])
    # the floor, the cowl and its dash, the levers (lift, tilt, side-shift)
    ap([kit.box("floor", (0.4, 0, 0.6), (0.7, 0.86, 0.04), "under", r=0.01)])
    ap([kit.box("cowl", (0.78, 0, 0.95), (0.16, 0.86, 0.66), "paint", r=0.04)])
    ap([kit.plate("f.cluster", (0.69, -0.12, 1.2), 0.22, 0.09, "cluster", normal="-x", t=0.003)])
    for k in range(3):
        y = 0.18 + k * 0.08
        ap([kit.tube(f"flever{k}", [(0.7, y, 1.18), (0.6, y, 1.34)], 0.008, "chrome", n=6)])
        ap([kit.cyl(f"fknob{k}", (0.6, y, 1.36), 0.018, 0.03, "lens_red" if k == 0 else "trim", axis="z", n=10)])
    ap(seat_simple(car, 0, -0.28, 0.0, 1.04, 0.48, "vinyl"))
    car.pt("eye", (-0.2, 0, 1.78))
    hub = Vector((0.42, 0.0, 1.3))
    ap(parts.steering_wheel(tuple(hub), math.radians(55), r=0.17))
    car.pivot("steering", tuple(hub), (math.cos(0.96), 0, -math.sin(0.96)), ratio=14)
    ap([kit.tube("column", [hub, hub + Vector((0.28, 0, -0.3))], 0.03, "trim", n=8)])
    # the overhead guard: four posts, a frame, bars across
    for s_ in (1, -1):
        ap([kit.tube(f"gpostf{s_}", [(0.82, s_ * 0.42, 1.25), (0.62, s_ * 0.42, 2.12)], 0.03, "trim", n=8)])
        ap([kit.tube(f"gpostr{s_}", [(-0.72, s_ * 0.44, 1.04), (-0.62, s_ * 0.42, 2.12)], 0.03, "trim", n=8)])
        ap([kit.tube(f"grail{s_}", [(0.62, s_ * 0.42, 2.12), (-0.62, s_ * 0.42, 2.12)], 0.03, "trim", n=8)])
    for k in range(7):
        x = -0.6 + k * 0.2
        ap([kit.box(f"gbar{k}", (x, 0, 2.12), (0.03, 0.84, 0.03), "trim")])
    ap([kit.box("beacon", (-0.5, 0.3, 2.2), (0.11, 0.11, 0.1), "lens_amber", r=0.04)])
    ap([kit.box("beacon.e", (-0.5, 0.3, 2.2), (0.07, 0.07, 0.07), "emit_ind", "beacon")])
    for s in (1, -1):
        ap(lamps_round(car, 0.7, s * 0.4, 2.02, 0.05))
        car.pt(f"headlight_{'l' if s > 0 else 'r'}", (0.74, s * 0.4, 2.02))
        ap(tail_lamp(car, -1.27, s * 0.34, 0.95, 0.07, 0.05))
    car.pt("exhaust_0", (-1.2, -0.3, 0.3))
    # the mast: two channels, cross ties, the lift chains and the ram between them, the tilt rams to the chassis
    for s_ in (1, -1):
        ap([kit.box(f"mast{s_}", (1.06, s_ * 0.34, 1.16), (0.1, 0.07, 2.08), "steel_paint", "mast", r=0.008)])
        ap([kit.box(f"mastin{s_}", (1.06, s_ * 0.27, 1.16), (0.07, 0.05, 2.0), "steel", "mast")])
        ap([kit.tube(f"chain{s_}", [(1.1, s_ * 0.16, 0.2), (1.1, s_ * 0.16, 2.1)], 0.012, "steel", "mast", n=6)])
        ap(ram(f"tilt{s_}", (0.72, s_ * 0.36, 0.62), (1.02, s_ * 0.36, 0.95), 0.03))
    for z in (0.16, 1.2, 2.18):
        ap([kit.box(f"mtie{z}", (1.06, 0, z), (0.08, 0.72, 0.07), "steel_paint", "mast", r=0.008)])
    ap([kit.cyl("liftram", (1.04, 0, 1.0), 0.04, 1.7, "chrome", "mast", axis="z", n=12)])
    car.pivot("mast", (1.0, 0, 0.3), (0, 1, 0))
    # the carriage: its plate and backrest, the two forks — heel down the plate, blade out ahead, thinning to the tip
    ap([kit.box("carriage", (1.15, 0, 0.42), (0.05, 0.92, 0.4), "steel", "forks", r=0.006)])
    for k in range(2):
        ap([kit.box(f"cbar{k}", (1.16, 0, 0.28 + k * 0.3), (0.07, 1.0, 0.06), "steel", "forks", r=0.006)])
    for k in range(5):
        y = -0.4 + k * 0.2
        ap([kit.box(f"backrest{k}", (1.15, y, 0.98), (0.03, 0.03, 0.8), "steel", "forks")])
    ap([kit.box("backrest.top", (1.15, 0, 1.38), (0.03, 0.86, 0.03), "steel", "forks")])
    for s_ in (1, -1):
        ap([kit.box(f"fork.heel{s_}", (1.2, s_ * 0.27, 0.3), (0.05, 0.11, 0.52), "under", "forks", r=0.006)])
        ap([lofted_y(f"fork{s_}", [(1.2, s_ * 0.27, 0.055, 0.06, 0.11, 0.008), (1.9, s_ * 0.27, 0.05, 0.06, 0.1, 0.006), (2.28, s_ * 0.27, 0.04, 0.06, 0.08, 0.004)], "under", "forks")])
    car.pivot("forks", (1.15, 0, 0.0), (0, 1, 0), parent="mast")
    car.pt("forks", (1.75, 0, 0.09))
    # the wheels: the drive pair in front, the small steering pair behind (solid tyres)
    ap(wheel_at(car, "fl", fx, 0.5, 0.3, 0.2, "steel"))
    ap(wheel_at(car, "fr", fx, -0.5, 0.3, 0.2, "steel"))
    ap(wheel_at(car, "rl", rx, 0.42, 0.24, 0.16, "steel"))
    ap(wheel_at(car, "rr", rx, -0.42, 0.24, 0.16, "steel"))


# ── the toboggan ───────────────────────────────────────────────────────────────────────────────────────────


def toboggan(car):
    ap = car.objs.extend
    # slats along it, curled up at the front; cross bars; the rope
    for i in range(6):
        y = -0.25 + i * 0.1
        pts = [(-1.05, y, 0.12), (0.4, y, 0.12), (0.62, y, 0.16), (0.74, y, 0.28), (0.72, y, 0.4), (0.62, y, 0.44)]
        verts, faces = [], []
        for x, yy, z in pts:
            for dy in (-0.042, 0.042):
                verts.append((x, yy + dy, z))
                verts.append((x, yy + dy, z + 0.018))
        for k in range(len(pts) - 1):
            a = k * 4
            b_ = a + 4
            faces += [(a + 1, a + 3, b_ + 3, b_ + 1), (a, b_, b_ + 2, a + 2), (a, a + 1, b_ + 1, b_), (a + 2, b_ + 2, b_ + 3, a + 3)]
        faces += [(0, 2, 3, 1), (len(verts) - 4, len(verts) - 3, len(verts) - 1, len(verts) - 2)]
        o = kit.mk(f"slat{i}", verts, faces, "wood", smooth=True)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        ap([o])
    for x in (-0.9, -0.4, 0.1, 0.45):
        ap([kit.box(f"bar{x}", (x, 0, 0.1), (0.05, 0.6, 0.025), "wood", r=0.008)])
    ap([kit.tube("rope", [(0.7, 0.3, 0.38), (0.4, 0.34, 0.2), (-0.9, 0.34, 0.2)], 0.008, "canvas", n=6)])
    ap([kit.tube("rope2", [(0.7, -0.3, 0.38), (0.4, -0.34, 0.2), (-0.9, -0.34, 0.2)], 0.008, "canvas", n=6)])
    ap([kit.box("pad", (-0.35, 0, 0.15), (1.1, 0.5, 0.04), "tweed", r=0.015)])
    for x in (-0.9, -0.4, 0.1, 0.45):
        for y in (-0.22, 0.22):
            ap([kit.cyl(f"bolt{x}{y}", (x, y, 0.115), 0.008, 0.006, "steel", axis="z", n=8)])
    ap([kit.tube("curlbrace", [(0.62, -0.28, 0.36), (0.62, 0.28, 0.36)], 0.012, "wood", n=8)])
    for s in (1, -1):
        g = "runner_l" if s > 0 else "runner_r"
        ap([kit.tube(f"runner{s}", [(-1.05, s * 0.22, 0.02), (0.45, s * 0.22, 0.02), (0.68, s * 0.22, 0.1), (0.72, s * 0.22, 0.24)], 0.012, "steel", g, n=6)])
        for x in (-0.8, -0.3, 0.2):
            ap([kit.box(f"post{s}{x}", (x, s * 0.22, 0.06), (0.03, 0.02, 0.08), "steel", g)])
        car.pivot(g, (0, s * 0.22, 0.02), (0, 1, 0))
    for i, x in enumerate((-0.55, 0.05)):
        car.pt(f"seat_{i}", (x, 0, 0.16))
    car.pt("eye", (-0.5, 0, 1.0))
    for tag, x, s in (("fl", 0.55, 1), ("fr", 0.55, -1), ("rl", -0.65, 1), ("rr", -0.65, -1)):
        car.pt(f"hub_{tag}", (x, s * 0.22, 0.1))


# ── plan 158: the conventional tractor (F1a), the box truck on the same cab (F8a), the trailer made real (F7a) ──────


def lofted_y(name, stations, kind, grp="body", n=4, angle=40):
    """A body lofted through stations (x, y-centre, half-width, bottom, top, corner radius), capped: a fender,
    a fairing off the middle."""
    rings = [(x, [(yc + y, z) for y, z in section(hw, zb, zt, r, n)]) for x, yc, hw, zb, zt, r in stations]
    m = len(rings[0][1])
    verts, faces = [], []
    for x, sec in rings:
        verts += [(x, y, z) for y, z in sec]
    for i in range(len(rings) - 1):
        for k in range(m):
            a, c = i * m + k, i * m + (k + 1) % m
            faces.append((a, c, c + m, a + m))
    faces.append(tuple(range(m)))
    last = (len(rings) - 1) * m
    faces.append(tuple(range(last + m - 1, last - 1, -1)))
    o = kit.mk(name, verts, faces, kind, grp, smooth=True, angle=angle)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def front_fender(name, side, xf, xb, xw, rw, yin, yout, top, kind="paint"):
    """A conventional's front fender, one side: a swept shell from the bumper (xf) over its wheel (centre xw,
    radius rw) down to the step (xb) — its underside the wheel's arch cut out, its top rising over the wheel."""
    k = 26 if parts.NEAR else 12
    R = rw + 0.15
    st = []
    for i in range(k + 1):
        x = xf - (xf - xb) * i / k
        u = (xf - x) / (xf - xb)
        # (the crown over the wheel, low at the nose, swept down at the back into the step)
        zt = top - 0.2 * max(0.0, 1 - u / 0.18) ** 2 - 0.55 * max(0.0, (u - 0.62) / 0.38) ** 1.6
        dx = x - xw
        zb = rw + math.sqrt(max(0.0, R * R - dx * dx)) if abs(dx) < R else (0.78 if x > xw else 0.7)
        zb = max(zb, 0.72 if x > xw else 0.68)
        zb = min(zb, zt - 0.06)
        # (narrower at the nose: the bonnet's line)
        hw = (yout - yin) / 2 * (0.82 + 0.18 * min(1.0, u / 0.15))
        yc = side * (yout - hw)
        st.append((x, yc, hw, zb, zt, 0.12 if parts.NEAR else 0.08))
    return lofted_y(name, st, kind, n=4 if parts.NEAR else 2)


def gladhand_lines(name, a, b_, colour, turns=7, r=0.1, grp="body"):
    """A coiled air or light line from a (the cab's back) to b_ (its glad hand, on the pogo arm)."""
    a, b_ = Vector(a), Vector(b_)
    d = b_ - a
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((0, 1, 0))
    up = side.cross(d).normalized()
    pts = []
    n = turns * (10 if parts.NEAR else 5)
    for i in range(n + 1):
        t = i / n
        ang = t * turns * 2 * math.pi
        sag = -0.18 * math.sin(math.pi * t)
        rr = r * math.sin(math.pi * min(1.0, t * 6, (1 - t) * 6) / 2)
        pts.append(a + d * t + side * (rr * math.cos(ang)) + up * (rr * math.sin(ang)) + Vector((0, 0, sag)))
    return [kit.tube(name, pts, 0.011, colour, grp, n=6, cap=False)]


def west_coast_mirror(car, name, x, y, z, grp="body"):
    """A tall West Coast mirror on two arms off the door's frame: its chrome back, its glass, the spot mirror
    under it."""
    s = 1 if y > 0 else -1
    yo = y + s * 0.24
    obs = [kit.tube(f"{name}.arm0", [(x, y, z + 0.3), (x + 0.05, yo, z + 0.26)], 0.013, "chrome", grp, n=6)]
    obs.append(kit.tube(f"{name}.arm1", [(x, y, z - 0.25), (x + 0.05, yo, z - 0.2)], 0.013, "chrome", grp, n=6))
    obs.append(kit.box(f"{name}.head", (x + 0.07, yo, z + 0.04), (0.05, 0.19, 0.46), "chrome", grp, r=0.02))
    obs.append(kit.box(f"{name}.glass", (x + 0.04, yo, z + 0.04), (0.006, 0.17, 0.43), "reflector", grp, r=0.01))
    obs.append(kit.cyl(f"{name}.spot", (x + 0.05, yo, z - 0.33), 0.08, 0.04, "chrome", grp, axis="x", n=20))
    obs.append(kit.cyl(f"{name}.spotg", (x + 0.028, yo, z - 0.33), 0.07, 0.006, "reflector", grp, axis="x", n=20))
    return obs


def tank(name, x0, x1, y, z, r, kind="chrome"):
    """A saddle tank: its drum, two straps round it, the tread plate step on its top, its filler cap."""
    s = 1 if y > 0 else -1
    obs = [kit.cyl(name, ((x0 + x1) / 2, y, z), r, x1 - x0, kind, axis="x", n=28 if parts.NEAR else 14, bevel_r=0.02 if parts.NEAR else 0.0)]
    for k, xx in enumerate((x0 + 0.18, x1 - 0.18)):
        obs.append(kit.cyl(f"{name}.strap{k}", (xx, y, z), r + 0.008, 0.05, "trim", axis="x", n=28 if parts.NEAR else 14))
        obs.append(kit.box(f"{name}.bkt{k}", (xx, y - s * (r * 0.7), z), (0.07, r * 0.8, 0.12), "under"))
    obs.append(kit.cyl(f"{name}.cap", (x1 - 0.35, y + s * r * 0.55, z + r * 0.82), 0.055, 0.04, "chrome", axis="z", n=16))
    obs.append(kit.box(f"{name}.tread", ((x0 + x1) / 2 + 0.25, y, z + r + 0.015), (0.5, r * 1.1, 0.025), "steel", r=0.005))
    return obs


def conv_cab(car, nose, back, hw, roof, seat_x, seat_y, seat_z, eye_z, fx, wheel_r, top=1.42, bonnet_l=None, air=True):
    """A conventional cab (plan 158 F1a, the box truck's too: F8a): the long bonnet with its chrome grille, the
    swept fenders over the front wheels, the headlamps in them, the bumper; the cab behind with its raked two-piece
    screen, the doors with their windows, the visor, the cab lights; mirrors, grab handles, steps; inside, a dash
    that wraps round the driver, the gauges, the seats, the wheel, the gear lever, the back wall, the headliner."""
    ap = car.objs.extend
    near = parts.NEAR
    cowl = back + (seat_x - back) + 0.85 if bonnet_l is None else nose - 0.2 - bonnet_l
    gx = nose - 0.2  # (the grille's face)
    bz0 = 0.98  # (the bonnet's foot)
    # the bonnet: narrow at the grille, crowned, wider at the cowl
    st = [
        (gx, 0, 0.58, bz0, top + 0.6, 0.07),
        (gx - 0.1, 0, 0.62, bz0, top + 0.66, 0.12),
        (gx - (gx - cowl) * 0.45, 0, 0.7, bz0, top + 0.74, 0.17),
        (cowl + 0.05, 0, 0.78, bz0, top + 0.8, 0.18),
        (cowl - 0.02, 0, 0.8, bz0, top + 0.8, 0.18),
    ]
    ap([lofted_y("bonnet", st, "paint", n=5 if near else 2)])
    # its centre crease, the vents in its sides, the ornament on its nose
    ap([kit.box("bonnet.crease", ((gx + cowl) / 2 - 0.05, 0, top + 0.77), (gx - cowl - 0.25, 0.04, 0.02), "chrome", r=0.008)])
    if near:
        for sd in (1, -1):
            for k in range(5):
                ap([kit.box(f"louvre{sd}{k}", (cowl + 0.25 + k * 0.09, sd * 0.765, top + 0.35), (0.035, 0.02, 0.3), "gloss", r=0.006)])
    ap(parts.grille("grille", (gx + 0.03, 0, (bz0 + top + 0.58) / 2 + 0.02), 1.02, top + 0.46 - bz0, "horizontal" if not air else "vertical", "chrome"))
    ap([kit.box("grille.crown", (gx + 0.02, 0, top + 0.6), (0.09, 1.12, 0.07), "chrome", r=0.025)])
    ap([kit.cyl("ornament", (gx - 0.05, 0, top + 0.68), 0.05, 0.03, "chrome", axis="x", n=16)])
    # the fenders, their headlamps and the turn lamps outboard, the hood mirrors on their tops
    xw = fx
    for sd in (1, -1):
        tag = "l" if sd > 0 else "r"
        ap([front_fender(f"fender{sd}", sd, gx + 0.05, min(cowl - 0.35, xw - wheel_r - 0.27), xw, wheel_r, 0.62, hw, top)])
        lx = gx + 0.055
        ly = sd * (hw - 0.26)
        ap(parts.headlamp(f"head{sd}", (lx, ly, top - 0.4), 0.34, 0.16, "lamp_head", bezel="chrome"))
        car.pt(f"headlight_{tag}", (lx + 0.02, ly, top - 0.4))
        ap(marker(f"indf{sd}", (gx - 0.08, ly, top - 0.16), grp=f"lamp_ind_{tag}", size=(0.14, 0.12, 0.05)))
        ap([kit.tube(f"hm.arm{sd}", [(gx - 0.45, sd * (hw - 0.2), top - 0.05), (gx - 0.4, sd * (hw - 0.05), top + 0.2)], 0.01, "chrome", n=6)])
        ap([kit.cyl(f"hm.head{sd}", (gx - 0.4, sd * (hw - 0.02), top + 0.26), 0.075, 0.04, "chrome", axis="x", n=18)])
        ap([kit.cyl(f"hm.glass{sd}", (gx - 0.425, sd * (hw - 0.02), top + 0.26), 0.065, 0.006, "reflector", axis="x", n=18)])
    # the bumper: chrome, its ends swept back, the tow pins, the step in the middle
    ap([kit.box("bumper", (nose - 0.1, 0, 0.66), (0.2, hw * 2 - 0.36, 0.38), "chrome", r=0.05)])
    for sd in (1, -1):
        e = kit.box(f"bumper.end{sd}", (0, 0, 0), (0.2, 0.3, 0.38), "chrome", r=0.05)
        kit.rot(e, "Z", sd * 0.45)
        kit.move(e, (nose - 0.18, sd * (hw - 0.14), 0.66))
        ap([e])
        ap([kit.cyl(f"towpin{sd}", (nose - 0.02, sd * 0.42, 0.56), 0.035, 0.08, "steel", axis="x", n=12)])
    if near:
        for k in range(4):
            ap([kit.box(f"bstep{k}", (nose - 0.02, -0.25 + k * 0.17, 0.83), (0.04, 0.12, 0.012), "steel", r=0.003)])
    # the cab: its tub to the waist (open at the top, its walls a skin thick: seen into through the glass, and from
    # inside), the roof over it, the pillars and panels round the windows
    zb = 1.05
    ws0 = top + 0.86  # (the screen's foot: the cowl's top, the waist)
    ws_x0, ws_x1 = cowl, cowl - 0.32
    rz = roof
    st = [
        (cowl + 0.05, 0, hw - 0.16, zb + 0.05, ws0 - 0.02, 0.1),
        (ws_x0, 0, hw - 0.05, zb, ws0, 0.14),
        (back + 0.08, 0, hw - 0.04, zb, ws0, 0.14),
        (back, 0, hw - 0.08, zb + 0.04, ws0 - 0.04, 0.12),
    ]
    tub = lofted_y("cab", st, "paint", n=4 if near else 2)
    bm = bmesh.new()
    bm.from_mesh(tub.data)
    bm.normal_update()
    lid = [f for f in bm.faces if f.normal.z > 0.7 and f.calc_center_median().z > ws0 - 0.08]
    bmesh.ops.delete(bm, geom=lid, context="FACES")
    bm.to_mesh(tub.data)
    bm.free()
    kit.solidify(tub, 0.035)
    ap([tub])
    st = [
        (ws_x1 + 0.03, 0, hw - 0.06, rz - 0.15, rz - 0.07, 0.03),
        (ws_x1 - 0.12, 0, hw - 0.04, rz - 0.16, rz, 0.07),
        (back + 0.08, 0, hw - 0.04, rz - 0.16, rz, 0.07),
        (back, 0, hw - 0.08, rz - 0.14, rz - 0.04, 0.06),
    ]
    ap([lofted_y("cab.roof", st, "paint", n=3 if near else 2)])
    ex, ez = ws_x1 - ws_x0, (rz - 0.08) - ws0
    # (the door window's front edge: raked as the screen, a hand behind it)
    dx1 = ws_x0 - 0.12
    dx0 = back + 0.32
    dz0, dz1 = zb + 0.1, ws0 + 0.02
    # (plan 160: its doors' lower panels, their outer face — the livery's "cab" zone)
    car.cab_door = (dx0, dx1, dz0, dz1, hw - 0.01)
    def edge_x(z):
        return dx1 - 0.05 + (z - dz1 - 0.06) * (ex / ez) * 0.9
    for sd in (1, -1):
        y0, y1 = sorted((sd * (hw - 0.065), sd * (hw - 0.03)))
        # the A-pillar, the quarter panel between it and the door's window, the B/C panel behind the window
        ap([kit.tube(f"apillar{sd}", [(ws_x0 + 0.02, sd * (hw - 0.11), ws0 - 0.03), (ws_x1 - 0.02, sd * (hw - 0.1), rz - 0.06)], 0.065, "paint", n=8 if near else 5)])
        quarter = [(edge_x(ws0) - 0.04, ws0 - 0.03), (ws_x0 + 0.02, ws0 - 0.03), (ws_x1 - 0.02, rz - 0.12), (edge_x(rz - 0.12) - 0.04, rz - 0.12)]
        ap([kit.prism(f"quarter{sd}", quarter, y0, y1, "paint")])
        ap([kit.box(f"bpanel{sd}", ((back + dx0 + 0.06) / 2, (y0 + y1) / 2, (ws0 + rz - 0.12) / 2 - 0.01), (dx0 + 0.06 - back, y1 - y0, rz - 0.12 - ws0 + 0.04), "paint")])
    # the back wall above the waist, round its window
    for y_, w_ in ((0.45 + (hw - 0.45) / 2, hw - 0.5), (-(0.45 + (hw - 0.45) / 2), hw - 0.5)):
        ap([kit.box(f"bwall{y_:.1f}", (back + 0.02, y_, (ws0 + rz - 0.12) / 2), (0.04, w_, rz - 0.12 - ws0 + 0.04), "paint")])
    ap([kit.box("bwall.lo", (back + 0.02, 0, (ws0 + rz - 0.75) / 2), (0.04, 0.92, rz - 0.75 - ws0 + 0.02), "paint")])
    ap([kit.box("bwall.hi", (back + 0.02, 0, (rz - 0.35 + rz - 0.12) / 2), (0.04, 0.92, 0.25), "paint")])
    # the screen: two panes on the raked face, the post between, their rubber; the wipers below them
    L = math.hypot(ex, ez)
    nx, nz = ez / L, -ex / L
    def on_face(t, y, out=0.012):
        return (ws_x0 + ex * t + nx * out, y, ws0 + ez * t + nz * out)
    for sd in (1, -1):
        pts = [on_face(0.06, sd * 0.04), on_face(0.06, sd * (hw - 0.18)), on_face(0.9, sd * (hw - 0.2)), on_face(0.9, sd * 0.04)]
        ap([parts.glass_pane(f"ws{sd}", pts, "glass")])
        if near:
            ap([parts.outline_tube(f"ws{sd}.seal", [on_face(t, y, 0.014) for t, y in ((0.06, sd * 0.04), (0.06, sd * (hw - 0.18)), (0.9, sd * (hw - 0.2)), (0.9, sd * 0.04))], 0.012, "rubber")])
        w = kit.tube(f"wiper{sd}", [on_face(0.08, sd * 0.2, 0.03), on_face(0.7, sd * 0.45, 0.03)], 0.008, "trim", n=6)
        ap([w])
    ap([kit.tube("ws.post", [on_face(0.04, 0, 0.016), on_face(0.92, 0, 0.016)], 0.02, "trim", n=6)])
    # the visor over the screen and its cab lights; the drip rails
    vx = ws_x1 - 0.02
    ap([kit.box("visor", (vx + 0.1, 0, rz - 0.04), (0.28, hw * 2 - 0.2, 0.04), "paint", r=0.015)])
    for k in range(5):
        y = -0.5 + k * 0.25
        ap(marker(f"cablight{k}", (vx + 0.2, y, rz - 0.01), grp="lamp_ind_l" if y >= 0 else "lamp_ind_r", size=(0.06, 0.1, 0.04)))
    for sd in (1, -1):
        ap([kit.tube(f"drip{sd}", [(ws_x1 - 0.05, sd * (hw - 0.03), rz - 0.06), (back + 0.06, sd * (hw - 0.03), rz - 0.06)], 0.012, "trim", n=6)])
    # the doors: their panels, windows (the front edge raked with the screen), handles; hinged at the front
    for sd in (1, -1):
        g = f"door_f{'l' if sd > 0 else 'r'}"
        y = sd * (hw - 0.025)
        ap([kit.box(f"door{sd}", ((dx0 + dx1) / 2, y, (dz0 + dz1) / 2), (dx1 - dx0, 0.03, dz1 - dz0), "paint", g, r=0.02)])
        top_y = rz - 0.2
        poly = [(dx0 + 0.06, dz1 + 0.06), (dx1 - 0.05, dz1 + 0.06), (edge_x(top_y), top_y), (dx0 + 0.06, top_y)]
        pts = [(x, y + sd * 0.012, z) for x, z in poly]
        ap([parts.glass_pane(f"dwin{sd}", pts, "glass", g)])
        if near:
            ap([parts.outline_tube(f"dwin{sd}.frame", [(x, y + sd * 0.016, z) for x, z in poly], 0.014, "trim", g)])
        ap([kit.box(f"dh{sd}", (dx0 + 0.16, y + sd * 0.025, dz1 - 0.12), (0.2, 0.025, 0.04), "chrome", g, r=0.012)])
        ap([kit.box(f"dkey{sd}", (dx0 + 0.32, y + sd * 0.02, dz1 - 0.12), (0.03, 0.02, 0.03), "chrome", g, r=0.008)])
        car.pivot(g, (dx1, y, (dz0 + dz1) / 2), (0, 0, 1), side=sd, kind="hinge")
        # the West Coast mirrors on the door's frame (on the cab, not the door)
        ap(west_coast_mirror(car, f"mir{sd}", dx1 + 0.05, sd * hw, ws0 + 0.45))
        # the steps up behind the fender, the grab handles beside the door
        for k in range(2):
            ap([kit.box(f"step{sd}{k}", (dx1 - 0.65, sd * (hw - 0.14), 0.5 + k * 0.36), (0.42, 0.26, 0.035), "steel", r=0.006)])
            if near:
                for j in range(5):
                    ap([kit.box(f"stepg{sd}{k}{j}", (dx1 - 0.83 + j * 0.09, sd * (hw - 0.14), 0.52 + k * 0.36), (0.02, 0.24, 0.006), "under")])
        ap([kit.box(f"stepbox{sd}", (dx1 - 0.65, sd * (hw - 0.3), 0.7), (0.44, 0.05, 0.55), "trim", r=0.01)])
        for gx_ in (dx1 + 0.06, dx0 - 0.03):
            ap([kit.tube(f"grab{sd}{gx_:.1f}", [(gx_, y + sd * 0.01, dz0 + 0.1), (gx_, y + sd * 0.06, dz0 + 0.15), (gx_, y + sd * 0.06, dz1 + 0.3), (gx_, y + sd * 0.01, dz1 + 0.35)], 0.016, "chrome", n=6)])
    # the back wall's window
    ap([glass_box("cab.back", back + 0.01, back + 0.02, -0.45, 0.45, rz - 0.75, rz - 0.35)])
    # the air cleaners at the cowl's sides (chrome canisters, their pipes into the cowl)
    if air:
        for sd in (1, -1):
            ax = cowl + 0.15
            ay = sd * (hw - 0.05)
            ap([kit.box(f"aircl{sd}.foot", (ax, ay, top + 0.08), (0.3, 0.12, 0.3), "steel", r=0.01)])
            ap([kit.cyl(f"aircl{sd}", (ax, ay, top + 0.55), 0.2, 0.62, "chrome", axis="z", n=28 if near else 12, bevel_r=0.02 if near else 0.0)])
            for k, dz in enumerate((-0.18, 0.18)):
                ap([kit.cyl(f"aircl{sd}.band{k}", (ax, ay, top + 0.55 + dz), 0.208, 0.04, "trim", axis="z", n=28 if near else 12)])
            ap([kit.cyl(f"aircl{sd}.cap", (ax, ay, top + 0.89), 0.17, 0.06, "trim", axis="z", n=24 if near else 10)])
    # inside: a dash wrapping round the driver, its gauges, the seats, the wheel, the lever, the walls
    floor_z = seat_z - 0.45
    dash_x, dash_z = cowl - 0.12, max(seat_z + 0.3, ws0 - 0.06)
    ap([kit.box("cab.floor", ((cowl + back) / 2, 0, floor_z - 0.03), (cowl - back - 0.1, hw * 2 - 0.12, 0.04), "rubber")])
    ap([kit.box("dash", (dash_x, 0, dash_z - 0.22), (0.34, hw * 2 - 0.16, 0.44), "dash", r=0.05)])
    wing = kit.box("dash.wing", (0, 0, 0), (0.45, 0.32, 0.36), "dash", r=0.04)
    kit.rot(wing, "Z", -0.55 * (1 if seat_y > 0 else -1))
    kit.move(wing, (dash_x - 0.3, seat_y - (0.55 if seat_y > 0 else -0.55), dash_z - 0.3))
    ap([wing])
    ap(cab_kit(car, dash_x + 0.04, seat_y, dash_z, hw * 2 - 0.2, floor_z, back + 0.15, door_y=hw - 0.03))
    if near:
        for i in range(6):
            c = (dash_x - 0.13, seat_y + (i - 2.5) * 0.075, dash_z + 0.05)
            ap([kit.cyl(f"gauge{i}", c, 0.03, 0.012, "gauge", axis="x", n=16), kit.cyl(f"gaugering{i}", (c[0] + 0.004, c[1], c[2]), 0.034, 0.008, "chrome", axis="x", n=16)])
    ap(seat_simple(car, 0, seat_x, seat_y, seat_z, 0.58, "vinyl"))
    ap(seat_simple(car, 1, seat_x, -seat_y, seat_z, 0.58, "vinyl"))
    for sd in (seat_y, -seat_y):
        ap([kit.box(f"seatbase{sd:.1f}", (seat_x - 0.05, sd, (floor_z + seat_z) / 2 - 0.08), (0.36, 0.34, seat_z - floor_z - 0.2), "trim", r=0.02)])
    car.pt("eye", (seat_x + 0.05, seat_y, eye_z))
    hub = Vector((seat_x + 0.48, seat_y, seat_z + 0.3))
    ap(parts.steering_wheel(tuple(hub), math.radians(30), r=0.25))
    car.pivot("steering", tuple(hub), (math.cos(0.52), 0, -math.sin(0.52)), ratio=20)
    ap([kit.tube("column", [tuple(hub - Vector((-0.02, 0, 0.0))), (dash_x - 0.05, seat_y, dash_z - 0.35)], 0.03, "trim", n=8)])
    ap([kit.tube("lever", [(seat_x + 0.28, 0.02, floor_z + 0.02), (seat_x + 0.2, 0.02, floor_z + 0.62)], 0.012, "chrome", n=6)])
    ap([kit.cyl("lever.knob", (seat_x + 0.2, 0.02, floor_z + 0.66), 0.035, 0.07, "trim", axis="z", n=12)])
    ap([kit.box("cab.backwall", (back + 0.06, 0, (floor_z + ws0) / 2), (0.03, hw * 2 - 0.14, ws0 - floor_z), "headliner")])
    ap([kit.box("cab.liner", ((ws_x1 + back) / 2 - 0.05, 0, rz - 0.17), (ws_x1 - back - 0.12, hw * 2 - 0.16, 0.02), "headliner")])
    ap([kit.box("cab.console", (back + 0.3, 0, rz - 0.3), (0.4, hw * 2 - 0.4, 0.2), "dash", r=0.03)])
    return cowl


def lorry(car):
    """The lorry's tractor unit (plan 158 F1a): a conventional — the long bonnet, its fenders, the day cab and its
    roof fairing and side extenders, the stacks, the saddle tanks, the fifth wheel with its jaws over the drive axle,
    the deck plate and the coiled lines to the trailer, the quarter fenders and the flaps on their hangers."""
    ap = car.objs.extend
    near = parts.NEAR
    b = car.b
    nose = b.ahead
    tail = b.ahead - b.L
    fx, rx = b.ahead - b.axle_f, b.ahead - b.axle_r
    hw = b.W / 2
    # the frame: two rails nose to tail, the cross members, the battery box
    for sd in (1, -1):
        ap([kit.box(f"rail{sd}", ((nose - 0.25 + tail + 0.05) / 2, sd * 0.43, 0.92), (nose - 0.25 - tail - 0.05, 0.1, 0.27), "under")])
    for k in range(6):
        ap([kit.box(f"xm{k}", (tail + 0.25 + k * 1.25, 0, 0.92), (0.08, 0.86, 0.2), "under")])
    # the engine's sump and the gearbox under the bonnet, seen between the wheels
    ap([kit.box("sump", (fx - 0.2, 0, 0.82), (1.3, 0.62, 0.32), "cast", r=0.04)])
    ap([kit.box("gearbox", (fx - 1.4, 0, 0.88), (0.9, 0.45, 0.4), "cast", r=0.05)])
    ap([kit.tube("shaft", [(fx - 1.85, 0, 0.85), (rx + 0.1, 0, 0.62)], 0.055, "steel", n=10)])
    ap([kit.box("diff", (rx, 0, 0.6), (0.4, 0.42, 0.4), "cast", r=0.08)])
    ap([kit.cyl("axle.r", (rx, 0, b.wheel_r), 0.08, b.track * 2 - 0.3, "under", axis="y", n=12)])
    ap([kit.cyl("axle.f", (fx, 0, b.wheel_r + 0.05), 0.06, b.track * 2 - 0.3, "under", axis="y", n=12)])
    # the cab
    cowl = conv_cab(car, nose, 0.6, hw, b.roof - 0.6, 1.65, 0.6, 1.85, 2.62, fx, b.wheel_r, top=1.42)
    # the roof fairing (its top the trailer's), the side extenders closing the gap behind
    rz = b.roof - 0.6
    st = [(cowl - 0.42, 0, hw - 0.3, rz - 0.05, rz + 0.03, 0.02), (cowl - 0.8, 0, hw - 0.12, rz - 0.05, rz + 0.3, 0.1), (cowl - 1.2, 0, hw - 0.07, rz - 0.05, rz + 0.5, 0.14), (0.9, 0, hw - 0.05, rz - 0.05, b.roof - 0.01, 0.16), (0.58, 0, hw - 0.05, rz - 0.05, b.roof, 0.16)]
    ap([lofted_y("fairing", st, "paint", n=4 if near else 2)])
    for sd in (1, -1):
        e = kit.box(f"extender{sd}", (0.5, sd * (hw - 0.04), (1.45 + b.roof - 0.05) / 2), (0.32, 0.03, b.roof - 1.5), "paint", r=0.012)
        kit.rot(e, "Z", -sd * 0.08, about=(0.66, sd * (hw - 0.04), 0))
        ap([e])
    # the stacks behind the cab, their perforated heat shields, their clamps
    for sd in (1, -1):
        sx, sy = 0.2, sd * (hw - 0.17)
        ap([kit.tube(f"stack{sd}", [(sx, sy, 1.15), (sx, sy, b.roof + 0.12)], 0.07, "chrome", n=16 if near else 8)])
        ap([kit.cyl(f"shield{sd}", (sx, sy, 2.4), 0.085, 1.0, "steel", axis="z", n=16 if near else 8)])
        if near:
            for k in range(14):
                ap([kit.cyl(f"shieldh{sd}{k}", (sx + 0.08 * math.cos(k * 0.9), sy + 0.08 * math.sin(k * 0.9), 2.0 + (k % 7) * 0.12), 0.015, 0.012, "gloss", axis="x", n=8)])
        for z in (1.7, 3.1):
            ap([kit.box(f"sclamp{sd}{z}", (sx + 0.1, sy, z), (0.2, 0.05, 0.05), "steel", r=0.01)])
        cap = kit.cyl(f"stackcap{sd}", (sx, sy, b.roof + 0.13), 0.072, 0.02, "chrome", axis="z", n=16 if near else 8)
        ap([cap])
    car.pt("exhaust_0", (0.2, -(hw - 0.17), b.roof + 0.15))
    # the saddle tanks under the doors, the battery box behind one
    for sd in (1, -1):
        ap(tank(f"tank{sd}", -0.35, 1.05 if sd > 0 else 0.6, sd * (hw - 0.36), 0.72, 0.32, "chrome" if sd > 0 else "alloy"))
    ap([kit.box("batt", (0.85, -(hw - 0.36), 0.72), (0.45, 0.62, 0.55), "trim", r=0.02)])
    # the deck plate behind the cab; the coiled lines (service blue, emergency red, the light line) to the pogo arm
    ap([kit.box("deck", (-0.1, 0, 1.12), (1.2, 1.3, 0.03), "steel", r=0.005)])
    if near:
        for k in range(10):
            ap([kit.box(f"deckg{k}", (-0.65 + k * 0.12, 0, 1.14), (0.02, 1.2, 0.006), "under")])
    ap([kit.tube("pogo", [(0.05, -0.3, 1.14), (0.05, -0.3, 2.35), (-0.25, -0.3, 2.45)], 0.02, "steel", n=6)])
    for k, (col, dy) in enumerate((("hose_red", -0.42), ("hose_blue", -0.3), ("hose_yellow", -0.18))):
        ap(gladhand_lines(f"line{k}", (0.58, dy, 2.2), (-0.25, -0.3 + (k - 1) * 0.06, 2.4), col, r=0.08))
        ap([kit.box(f"gh{k}", (-0.3, -0.3 + (k - 1) * 0.06, 2.4), (0.08, 0.05, 0.05), col, r=0.012)])
    # the fifth wheel: its plate (greased), the slot and the jaws to the back, the ramps, the release handle
    hx = -1.7
    pin = 1.22
    ap([kit.box("fw.mount", (hx, 0, pin - 0.17), (0.9, 1.1, 0.14), "under", r=0.02)])
    for sd in (1, -1):
        ap([kit.box(f"fw.bracket{sd}", (hx, sd * 0.38, pin - 0.1), (0.25, 0.08, 0.16), "steel_paint", r=0.01)])
    ap([kit.cyl("fw.plate", (hx, 0, pin - 0.06), 0.52, 0.07, "steel", axis="z", n=32 if near else 14)])
    ap([kit.cyl("fw.grease", (hx, 0, pin - 0.023), 0.45, 0.004, "gloss", axis="z", n=32 if near else 14)])
    for sd in (1, -1):
        jaw = kit.prism(f"fw.jaw{sd}", [(hx - 0.05, 0.0), (hx - 0.55, sd * 0.25), (hx - 0.55, sd * 0.08), (hx - 0.12, sd * 0.05)] if sd > 0 else [(hx - 0.05, 0.0), (hx - 0.12, sd * 0.05), (hx - 0.55, sd * 0.08), (hx - 0.55, sd * 0.25)], pin - 0.03, pin - 0.02, "under", axis="z")
        ap([jaw])
        r_ = kit.box(f"fw.ramp{sd}", (hx - 0.66, sd * 0.33, pin - 0.12), (0.38, 0.16, 0.04), "steel")
        kit.rot(r_, "Y", -0.3, about=(hx - 0.66, sd * 0.33, pin - 0.12))
        ap([r_])
    ap([kit.tube("fw.handle", [(hx + 0.05, -0.45, pin - 0.06), (hx + 0.05, -0.85, pin - 0.1), (hx + 0.15, -0.9, pin - 0.1)], 0.015, "lens_red", n=6)])
    car.pt("fifth_wheel", (hx, 0, pin))
    # the back: quarter fenders over the drive wheels, the frame end's lamps, the flaps on their hangers (they swing)
    for sd in (1, -1):
        tag = "l" if sd > 0 else "r"
        qf = kit.box(f"qfender{sd}", (rx + 0.3, sd * (b.track), b.wheel_r * 2 + 0.06), (0.7, 0.68, 0.03), "trim", r=0.01)
        kit.rot(qf, "Y", 0.2, about=(rx + 0.3, sd * b.track, b.wheel_r * 2 + 0.06))
        ap([qf])
        hy = sd * b.track
        ap([kit.tube(f"hanger{sd}", [(rx - 0.4, sd * 0.45, 0.98), (rx - 0.62, sd * 0.45, 0.98), (rx - 0.62, hy, 0.98)], 0.025, "chrome", n=8)])
        g = f"flap_{tag}"
        ap([kit.box(f"mflap{sd}", (rx - 0.63, hy, 0.98 - 0.36), (0.012, 0.6, 0.68), "rubber", g, r=0.004)])
        ap([kit.box(f"mflapw{sd}", (rx - 0.635, hy, 0.98 - 0.06), (0.012, 0.6, 0.08), "chrome", g, r=0.004)])
        car.pivot(g, (rx - 0.63, hy, 0.98), (0, 1, 0))
        ap(tail_lamp(car, tail + 0.04, sd * 0.6, 0.95, 0.2, 0.1))
    ap([kit.box("lampbar", (tail + 0.06, 0, 0.92), (0.1, 1.5, 0.14), "steel_paint", r=0.02)])
    pr = kit.plate("plate_r", (tail + 0.005, 0.0, 0.82), 0.52, 0.11, "plate", "plate_r", normal="-x")
    ap([pr])
    car.pivot("plate_r", (tail + 0.005, 0.0, 0.82), (-1, 0, 0), w=0.52, h=0.11)
    # the wheels: polished, the steer axle singles, the drive axle twins
    ap(wheel_at(car, "fl", fx, b.track, b.wheel_r, b.wheel_w, "truck", aggressive=False))
    ap(wheel_at(car, "fr", fx, -b.track, b.wheel_r, b.wheel_w, "truck", aggressive=False))
    ap(wheel_at(car, "rl", rx, b.track, b.wheel_r, b.wheel_w * 0.85, "truck", aggressive=True, dual=True))
    ap(wheel_at(car, "rr", rx, -b.track, b.wheel_r, b.wheel_w * 0.85, "truck", aggressive=True, dual=True))
    # (plan 160) the livery's zones: the cab's doors
    ap(zones.cab_doors(car))


def boxtruck(car):
    """The depot's box truck (plan 158 F8a): the lorry's conventional cab on a medium chassis — a shorter bonnet,
    no stacks; the tall box behind with its roll-up door, twin wheels behind."""
    ap = car.objs.extend
    near = parts.NEAR
    b = car.b
    nose = b.ahead
    tail = b.ahead - b.L
    fx, rx = b.ahead - b.axle_f, b.ahead - b.axle_r
    hw = b.W / 2
    for sd in (1, -1):
        ap([kit.box(f"rail{sd}", ((nose - 0.25 + tail + 0.1) / 2, sd * 0.42, 0.74), (nose - 0.25 - tail - 0.1, 0.09, 0.24), "under")])
        ap([kit.box(f"guard{sd}", ((0.95 + rx) / 2 + 0.2, sd * (hw - 0.06), 0.62), (0.95 - rx - 1.1, 0.03, 0.05), "steel_paint")])
        ap([kit.box(f"guard2{sd}", ((0.95 + rx) / 2 + 0.2, sd * (hw - 0.06), 0.82), (0.95 - rx - 1.1, 0.03, 0.05), "steel_paint")])
    for k in range(6):
        ap([kit.box(f"xm{k}", (tail + 0.3 + k * 1.5, 0, 0.74), (0.08, 0.84, 0.18), "under")])
    ap([kit.box("sump", (fx - 0.2, 0, 0.7), (1.0, 0.55, 0.28), "cast", r=0.04)])
    ap([kit.tube("shaft", [(fx - 1.3, 0, 0.72), (rx + 0.1, 0, 0.55)], 0.05, "steel", n=10)])
    ap([kit.box("diff", (rx, 0, 0.52), (0.36, 0.38, 0.36), "cast", r=0.07)])
    ap(tank("tank", 0.1, 1.0, -(hw - 0.34), 0.62, 0.27, "alloy"))
    ap([kit.box("battery", (0.55, hw - 0.34, 0.66), (0.6, 0.4, 0.42), "trim", r=0.02)])
    ap([kit.tube("exhaust", [(fx - 0.6, -0.3, 0.6), (rx + 1.2, -0.55, 0.55), (rx + 1.0, -0.95, 0.42)], 0.05, "steel", n=10)])
    car.pt("exhaust_0", (rx + 0.98, -0.98, 0.42))
    # the cab: the lorry's, its bonnet shorter, no air cleaners
    conv_cab(car, nose, 1.0, hw, 3.0, 1.95, 0.55, 1.72, 2.5, fx, b.wheel_r, top=1.28, bonnet_l=1.25, air=False)
    # the box: GRP sides on a floor over the wheels, its corner posts and rails, the rub strip in the paint
    bx0, bx1 = 0.92, tail + 0.04
    zb, zt = 1.05, b.roof
    ap([kit.box("box", ((bx0 + bx1) / 2, 0, (zb + zt) / 2), (bx0 - bx1, b.W - 0.02, zt - zb), "fibre", r=0.03)])
    for x in (bx0, bx1):
        for sd in (1, -1):
            ap([kit.box(f"post{x:.1f}{sd}", (x, sd * (hw - 0.01), (zb + zt) / 2), (0.08, 0.05, zt - zb + 0.02), "steel", r=0.01)])
    for z in (zb + 0.03, zt - 0.02):
        for sd in (1, -1):
            ap([kit.box(f"brail{z:.1f}{sd}", ((bx0 + bx1) / 2, sd * hw, z), (bx0 - bx1 + 0.04, 0.03, 0.06), "steel", r=0.005)])
    if near:
        for sd in (1, -1):
            for k in range(1, 7):
                x = bx0 - k * (bx0 - bx1) / 7
                ap([kit.box(f"bpost{sd}{k}", (x, sd * (hw + 0.003), (zb + zt) / 2), (0.05, 0.008, zt - zb - 0.1), "fibre", r=0.003)])
    for sd in (1, -1):
        for k in range(3):
            ap(marker(f"side{sd}{k}", (bx0 - 0.4 - k * 2.0, sd * (hw + 0.01), zb + 0.12), size=(0.07, 0.02, 0.035), grp=f"lamp_ind_{'l' if sd > 0 else 'r'}"))
    # the box's front cap over the cab roof (an aero nose), its marker lamps
    ap([lofted_y("boxnose", [(bx0 + 0.42, 0, hw - 0.3, 3.0, 3.05, 0.02), (bx0 + 0.2, 0, hw - 0.12, 2.98, zt - 0.25, 0.1), (bx0 + 0.02, 0, hw - 0.05, 2.95, zt - 0.05, 0.12)], "fibre", n=3 if near else 2)])
    # the roll-up door, its handle and frame (as plan 145)
    door = []
    dz0, dz1 = zb + 0.05, zt - 0.12
    n = int((dz1 - dz0) / 0.16)
    for k in range(n):
        door.append(kit.box(f"slat{k}", (tail - 0.005, 0, dz0 + (k + 0.5) * (dz1 - dz0) / n), (0.03, b.W - 0.22, (dz1 - dz0) / n - 0.012), "steel_paint", "boot", r=0.006))
    door.append(kit.box("door.handle", (tail - 0.03, 0, dz0 + 0.12), (0.03, 0.4, 0.04), "chrome", "boot", r=0.01))
    door.append(kit.box("door.strap", (tail - 0.025, 0.4, dz0 + 0.3), (0.012, 0.05, 0.5), "webbing", "boot"))
    ap(door)
    car.pivot("boot", (tail, 0, dz1), (0, 1, 0))
    for sd in (1, -1):
        ap([kit.box(f"jamb{sd}", (tail - 0.015, sd * (hw - 0.06), (zb + zt) / 2), (0.05, 0.1, zt - zb), "steel", r=0.01)])
    ap([kit.box("header", (tail - 0.015, 0, zt - 0.06), (0.05, b.W - 0.04, 0.12), "steel", r=0.01)])
    ap([kit.box("sill", (tail - 0.02, 0, zb + 0.02), (0.06, b.W - 0.04, 0.06), "steel", r=0.01)])
    ap([kit.box("underrun", (tail + 0.08, 0, 0.5), (0.12, b.W - 0.2, 0.14), "steel_paint", r=0.02)])
    for sd in (1, -1):
        tag = "l" if sd > 0 else "r"
        ap([kit.box(f"ubrace{sd}", (tail + 0.2, sd * 0.42, 0.7), (0.3, 0.06, 0.32), "under")])
        ap(tail_lamp(car, tail + 0.0, sd * (hw - 0.25), 0.78, 0.22, 0.1))
        ap([kit.box(f"wing{sd}", (rx, sd * (hw - 0.3), 1.0), (1.2, 0.58, 0.04), "trim", r=0.01)])
        g = f"flap_{tag}"
        ap([kit.box(f"mflap{sd}", (rx - 0.62, sd * (hw - 0.3), 0.62), (0.012, 0.55, 0.62), "rubber", g, r=0.004)])
        car.pivot(g, (rx - 0.62, sd * (hw - 0.3), 0.93), (0, 1, 0))
    pr = kit.plate("plate_r", (tail + 0.01, 0.0, 0.72), 0.52, 0.11, "plate", "plate_r", normal="-x")
    ap([pr])
    car.pivot("plate_r", (tail + 0.01, 0.0, 0.72), (-1, 0, 0), w=0.52, h=0.11)
    ap(wheel_at(car, "fl", fx, b.track, b.wheel_r, b.wheel_w, "steel"))
    ap(wheel_at(car, "fr", fx, -b.track, b.wheel_r, b.wheel_w, "steel"))
    ap(wheel_at(car, "rl", rx, b.track, b.wheel_r, b.wheel_w, "steel", dual=True))
    ap(wheel_at(car, "rr", rx, -b.track, b.wheel_r, b.wheel_w, "steel", dual=True))
    # (plan 160) the livery's zones: the box's sides and door, the cab's doors
    ap(zones.boxtruck(car, bx0, bx1, zb, zt, hw, tail))


def lorry_trailer(car):
    """The lorry's 11 m box trailer (plan 158 F7a): its origin on the ground under the kingpin (car/trailer.ts
    TRAILER); the box on extruded corner posts with its rails and logistic posts, the aero skirts, the landing legs
    (their feet and inner legs the `legs` node: wound up when hitched), the crank; the tandem on air bags, twin tyres;
    the ICC bar, its lamps and tape; the barn doors (boot_l / boot_r) with their locking bars and hinges; the front
    wall's glad hands and socket; the flaps on their hangers (flap_l / flap_r: they swing)."""
    ap = car.objs.extend
    near = parts.NEAR
    b = car.b
    nose = b.ahead
    tail = b.ahead - b.L
    a1, a2 = b.ahead - b.axle_f, b.ahead - b.axle_r
    hw = b.W / 2
    zb, zt = 1.25, b.roof
    # the box: its skin a little in from the posts; the corner posts, the top and bottom rails
    ap([kit.box("box", ((nose + tail) / 2, 0, (zb + zt) / 2), (b.L - 0.1, b.W - 0.03, zt - zb - 0.06), "fibre", r=0.012)])
    for x in (nose - 0.04, tail + 0.04):
        for sd in (1, -1):
            ap([kit.box(f"post{x:.1f}{sd}", (x, sd * (hw - 0.04), (zb + zt) / 2), (0.1, 0.09, zt - zb), "steel", r=0.015)])
    for z, h in ((zb + 0.06, 0.14), (zt - 0.05, 0.1)):
        for sd in (1, -1):
            ap([kit.box(f"rail{z:.1f}{sd}", ((nose + tail) / 2, sd * (hw - 0.005), z), (b.L - 0.02, 0.035, h), "steel", r=0.008)])
    # the roof's bows, the front's rails
    for sd in (1, -1):
        ap([kit.box(f"frail{sd}", (nose - 0.005, 0, zb + 0.06 if sd > 0 else zt - 0.05), (0.035, b.W - 0.05, 0.12), "steel", r=0.008)])
    if near:
        # the logistic posts along each side (a rivet line each), and rivets along the rails
        for sd in (1, -1):
            k = int((b.L - 0.6) / 0.61)
            for i in range(1, k):
                x = nose - 0.3 - i * (b.L - 0.6) / k
                ap([kit.box(f"lpost{sd}{i}", (x, sd * (hw - 0.012), (zb + zt) / 2), (0.045, 0.01, zt - zb - 0.3), "fibre", r=0.004)])
        for k in range(1, 9):
            x = nose - k * b.L / 9
            ap([kit.box(f"bow{k}", (x, 0, zt - 0.01), (0.04, b.W - 0.1, 0.012), "fibre")])
    # the red and white tape along the bottom rail and the back (conspicuity)
    n_tape = 14 if near else 6
    for sd in (1, -1):
        for i in range(n_tape):
            x = nose - 0.4 - i * (b.L - 0.8) / n_tape
            ap([kit.box(f"tape{sd}{i}", (x, sd * (hw + 0.008), zb + 0.06), ((b.L - 0.8) / n_tape * 0.48, 0.004, 0.05), "lens_red" if i % 2 else "reflector")])
    # the side markers: amber ahead, red behind (lit with the tail lamps)
    for sd in (1, -1):
        tag = "l" if sd > 0 else "r"
        ap(marker(f"sidef{sd}", (nose - 0.3, sd * (hw + 0.012), zb + 0.22), size=(0.08, 0.02, 0.04), grp=f"lamp_ind_{tag}"))
        ap(marker(f"sidem{sd}", ((nose + tail) / 2, sd * (hw + 0.012), zb + 0.22), size=(0.08, 0.02, 0.04), grp=f"lamp_ind_{tag}"))
        ap(marker(f"sider{sd}", (tail + 0.3, sd * (hw + 0.012), zb + 0.22), kind="lens_red", emit="emit_tail", grp="lamp_tail", size=(0.08, 0.02, 0.04)))
        ap(marker(f"topr{sd}", (tail + 0.02, sd * (hw - 0.12), zt - 0.04), kind="lens_red", emit="emit_tail", grp="lamp_tail", size=(0.03, 0.08, 0.05)))
        ap(marker(f"topf{sd}", (nose + 0.02, sd * (hw - 0.12), zt - 0.04), size=(0.03, 0.08, 0.05), grp=f"lamp_ind_{tag}"))
    # the front wall: the glad hands (red emergency, blue service) and the light socket on their plate
    ap([kit.box("front.plate", (nose + 0.02, -0.25, zb + 0.35), (0.03, 0.5, 0.26), "steel", r=0.01)])
    for k, col in enumerate(("hose_red", "hose_blue")):
        y = -0.42 + k * 0.16
        ap([kit.box(f"glad{k}", (nose + 0.06, y, zb + 0.35), (0.06, 0.1, 0.06), col, r=0.012)])
        ap([kit.cyl(f"gladc{k}", (nose + 0.09, y, zb + 0.35), 0.022, 0.03, "rubber", axis="x", n=10)])
    ap([kit.cyl("sock7", (nose + 0.06, -0.1, zb + 0.35), 0.05, 0.08, "trim", axis="x", n=14)])
    ap([kit.cyl("sock7c", (nose + 0.1, -0.1, zb + 0.35), 0.042, 0.01, "hose_yellow", axis="x", n=14)])
    # under the front: the upper coupler plate, the kingpin
    ap([kit.box("coupler", (-0.4, 0, zb - 0.03), (2.6, 1.7, 0.05), "under")])
    ap([kit.cyl("kingpin", (0, 0, zb - 0.1), 0.045, 0.12, "steel", axis="z", n=12)])
    ap([kit.cyl("kingpin.collar", (0, 0, zb - 0.06), 0.07, 0.03, "steel", axis="z", n=12)])
    # the frame: two main beams, cross members to the slider
    lx = -2.4
    for sd in (1, -1):
        ap([kit.box(f"frame{sd}", ((nose - 0.3 + tail) / 2, sd * 0.5, zb - 0.16), (nose - 0.3 - tail, 0.08, 0.3), "under")])
    for k in range(9):
        ap([kit.box(f"xm{k}", (nose - 0.6 - k * 1.1, 0, zb - 0.1), (0.07, 2.2, 0.12), "under")])
    # the landing legs: their outer tubes fixed, the inner legs and feet (`legs`) wound up and down; the brace, the crank
    for sd in (1, -1):
        y = sd * 0.95
        ap([kit.box(f"leg{sd}", (lx, y, (0.55 + zb) / 2), (0.15, 0.15, zb - 0.55), "steel_paint", r=0.01)])
        ap([kit.box(f"leggear{sd}", (lx, y, zb - 0.35), (0.22, 0.2, 0.2), "steel_paint", r=0.02)])
        ap([kit.box(f"legin{sd}", (lx, y, 0.36), (0.11, 0.11, 0.42), "steel", "legs", r=0.01)])
        ap([kit.box(f"foot{sd}", (lx, y, 0.04), (0.36, 0.3, 0.06), "steel", "legs", r=0.012)])
        ap([kit.box(f"footp{sd}", (lx, y, 0.09), (0.08, 0.08, 0.08), "steel", "legs")])
        ap([kit.tube(f"legbrace{sd}", [(lx, y, 0.75), (lx + 1.0, sd * 0.55, zb - 0.12)], 0.035, "steel_paint", n=6)])
        ap([kit.tube(f"legbrace2{sd}", [(lx, y, 0.75), (lx, sd * 0.5, zb - 0.12)], 0.03, "steel_paint", n=6)])
    car.pivot("legs", (lx, 0, 0.3), (0, 0, 1))
    ap([kit.tube("legx", [(lx, 0.95, 0.8), (lx, -0.95, 0.8)], 0.03, "steel_paint", n=6)])
    ap([kit.tube("legshaft", [(lx, 0.95, zb - 0.35), (lx, -0.95, zb - 0.35)], 0.022, "steel", n=6)])
    ap([kit.tube("crank", [(lx, -1.05, zb - 0.35), (lx, -1.15, zb - 0.35), (lx + 0.03, -1.15, zb - 0.62), (lx + 0.03, -1.24, zb - 0.62)], 0.016, "steel", n=6)])
    ap([kit.cyl("crankknob", (lx + 0.03, -1.27, zb - 0.62), 0.025, 0.07, "trim", axis="y", n=10)])
    # the aero skirts between the legs and the tandem, on their struts
    sx0, sx1 = lx - 0.35, a1 + 0.75
    for sd in (1, -1):
        ap([kit.box(f"skirt{sd}", ((sx0 + sx1) / 2, sd * (hw - 0.04), 0.78), (sx0 - sx1, 0.02, 0.8), "trim", r=0.01)])
        if near:
            for k in range(5):
                x = sx0 - 0.3 - k * (sx0 - sx1 - 0.6) / 4
                ap([kit.tube(f"strut{sd}{k}", [(x, sd * (hw - 0.06), 1.05), (x, sd * 0.55, zb - 0.2)], 0.012, "steel", n=6)])
    # the spare in its cradle
    ap([kit.cyl("spare", (-4.9, 0, zb - 0.42), 0.48, 0.28, "tyre", axis="z", n=24 if near else 12)])
    ap([kit.box("cradle", (-4.9, 0, zb - 0.58), (1.05, 0.9, 0.04), "steel")])
    # the slider (the tandem's frame), its trailing arms, air bags, the axles; the twin tyres
    ap([kit.box("slider", ((a1 + a2) / 2, 0, zb - 0.32), (a1 - a2 + 1.4, 1.15, 0.12), "under")])
    for x, front in ((a1, True), (a2, False)):
        tag = ("fl", "fr") if front else ("rl", "rr")
        ap(wheel_at(car, tag[0], x, b.track, b.wheel_r, b.wheel_w * 0.5, "steel", dual=True))
        ap(wheel_at(car, tag[1], x, -b.track, b.wheel_r, b.wheel_w * 0.5, "steel", dual=True))
        ap([kit.cyl(f"axle{x:.1f}", (x, 0, b.wheel_r), 0.065, b.track * 2 - 0.3, "under", axis="y", n=10)])
        for sd in (1, -1):
            ap([kit.box(f"arm{x:.1f}{sd}", (x + 0.3, sd * 0.5, b.wheel_r + 0.1), (0.8, 0.09, 0.08), "steel", r=0.01)])
            ap([kit.cyl(f"bag{x:.1f}{sd}", (x - 0.25, sd * 0.5, b.wheel_r + 0.32), 0.13, 0.26, "rubber", axis="z", n=16 if near else 8)])
            ap([kit.cyl(f"chamber{x:.1f}{sd}", (x + 0.15, sd * 0.35, b.wheel_r + 0.05), 0.08, 0.2, "steel_paint", axis="y", n=12)])
    # the flaps behind the tandem on their hangers (they swing)
    for sd in (1, -1):
        tag = "l" if sd > 0 else "r"
        hy = sd * b.track
        ap([kit.tube(f"hanger{sd}", [(a2 - 0.62, sd * 0.55, zb - 0.2), (a2 - 0.62, hy, zb - 0.2)], 0.022, "steel", n=6)])
        g = f"flap_{tag}"
        ap([kit.box(f"mflap{sd}", (a2 - 0.63, hy, zb - 0.2 - 0.38), (0.012, 0.6, 0.72), "rubber", g, r=0.004)])
        car.pivot(g, (a2 - 0.63, hy, zb - 0.2), (0, 1, 0))
    # the back: the barn doors, their locking bars (cams, keepers, handles), the hinges; the frame round them
    dz0, dz1 = zb + 0.09, zt - 0.12
    for sd in (1, -1):
        g = "boot_l" if sd > 0 else "boot_r"
        y0, y1 = sd * 0.012, sd * (hw - 0.1)
        ap([kit.box(f"bdoor{sd}", (tail - 0.01, (y0 + y1) / 2, (dz0 + dz1) / 2), (0.035, abs(y1 - y0), dz1 - dz0), "fibre", g, r=0.006)])
        for k in (0.28, 0.72):
            y = sd * (abs(y1 - y0) * k)
            ap([kit.tube(f"lock{sd}{k}", [(tail - 0.05, y, dz0 + 0.02), (tail - 0.05, y, dz1 - 0.02)], 0.017, "chrome", g, n=6)])
            for z in (dz0 + 0.03, dz1 - 0.03):
                ap([kit.box(f"keep{sd}{k}{z:.1f}", (tail - 0.05, y, z), (0.06, 0.07, 0.06), "steel", g, r=0.008)])
            for z in (dz0 + 0.5, dz0 + 1.4) if near else ():
                ap([kit.box(f"guide{sd}{k}{z:.1f}", (tail - 0.04, y, z), (0.03, 0.06, 0.05), "steel", g, r=0.006)])
            h = kit.box(f"lockh{sd}{k}", (tail - 0.07, y - sd * 0.1, dz0 + 0.95), (0.03, 0.22, 0.045), "chrome", g, r=0.01)
            ap([h])
        for z in (dz0 + 0.2, (dz0 + dz1) / 2, dz1 - 0.2) if near else (dz0 + 0.3, dz1 - 0.3):
            ap([kit.box(f"hinge{sd}{z:.1f}", (tail - 0.035, sd * (hw - 0.12), z), (0.04, 0.16, 0.07), "steel", g, r=0.01)])
        ap([kit.box(f"dseal{sd}", (tail - 0.03, sd * 0.012, (dz0 + dz1) / 2), (0.02, 0.025, dz1 - dz0), "rubber", g)])
        car.pivot(g, (tail - 0.02, sd * (hw - 0.07), (dz0 + dz1) / 2), (0, 0, 1), kind="hinge")
        ap([kit.box(f"bjamb{sd}", (tail - 0.01, sd * (hw - 0.04), (zb + zt) / 2), (0.06, 0.08, zt - zb), "steel", r=0.01)])
    ap([kit.box("bheader", (tail - 0.01, 0, zt - 0.06), (0.06, b.W - 0.04, 0.12), "steel", r=0.01)])
    ap([kit.box("bsill", (tail - 0.01, 0, zb + 0.04), (0.08, b.W - 0.04, 0.1), "steel", r=0.01)])
    for k in range(3):
        ap(marker(f"idlamp{k}", (tail - 0.02, -0.15 + k * 0.15, zt - 0.06), kind="lens_red", emit="emit_tail", grp="lamp_tail", size=(0.03, 0.06, 0.04)))
    # the ICC bar: its uprights to the frame, its tape; the lamp panel on the sill with the plate
    ap([kit.box("icc", (tail + 0.12, 0, 0.5), (0.1, b.W - 0.35, 0.12), "steel_paint", r=0.02)])
    for sd in (1, -1):
        ap([kit.box(f"iccup{sd}", (tail + 0.2, sd * 0.5, 0.82), (0.12, 0.08, 0.62), "steel_paint", r=0.01)])
        ap([kit.box(f"iccbr{sd}", (tail + 0.55, sd * 0.5, 0.95), (0.7, 0.06, 0.06), "under")])
    for i in range(8):
        ap([kit.box(f"icct{i}", (tail + 0.065, -0.95 + i * 0.27, 0.5), (0.004, 0.13, 0.05), "lens_red" if i % 2 else "reflector")])
    for sd in (1, -1):
        for k in range(2):
            ap(tail_lamp(car, tail + 0.06, sd * (hw - 0.3 - k * 0.3), zb - 0.12, 0.14, 0.09))
    pr = kit.plate("plate_r", (tail + 0.04, 0.0, 0.78), 0.52, 0.11, "plate", "plate_r", normal="-x")
    ap([pr])
    car.pivot("plate_r", (tail + 0.04, 0.0, 0.78), (-1, 0, 0), w=0.52, h=0.11)
    # (no one rides it: the eye a point the client's cab code reads, high at its front)
    car.pt("eye", (nose - 0.5, 0, zt - 0.5))
    car.pt("kingpin", (0, 0, zb - 0.16))
    car.pt("doors", (tail - 0.05, 0, zb))
    # (plan 160) the livery's zones: the box's sides and its barn doors
    ap(zones.trailer(car, nose, tail, zb, zt, hw))


BUILD = {
    "snowmobile": (snowmobile, Spec(id="snowmobile", kind="snowmobile", L=3.0, W=1.15, roof=1.15, ahead=1.3, cog=0.5, axle_f=0.68, axle_r=2.23, wheel_r=0.22, wheel_w=0.14, track=0.5)),
    "snowcat": (snowcat, Spec(id="snowcat", kind="snowcat", L=4.6, W=2.4, roof=2.7, ahead=2.2, cog=0.95, axle_f=0.95, axle_r=3.55, wheel_r=0.45, wheel_w=0.6, track=1.0, doors=["door_fl", "door_fr"])),
    "ploughtruck": (ploughtruck, Spec(id="ploughtruck", kind="ploughtruck", L=6.6, W=2.5, roof=3.0, ahead=3.6, cog=1.1, axle_f=1.8, axle_r=6.0, wheel_r=0.5, wheel_w=0.3, track=0.95, doors=["door_fl", "door_fr"])),
    "tractor": (tractor, Spec(id="tractor", kind="tractor", L=3.3, W=1.9, roof=2.4, ahead=1.75, cog=0.9, axle_f=0.4, axle_r=2.7, wheel_r=0.6, wheel_w=0.4, track=0.8, doors=["door_fl", "door_fr"])),
    "forklift": (forklift, Spec(id="forklift", kind="forklift", L=2.36, W=1.2, roof=2.2, ahead=1.08, cog=0.55, axle_f=0.36, axle_r=1.78, wheel_r=0.3, wheel_w=0.2, track=0.5)),
    "toboggan": (toboggan, Spec(id="toboggan", kind="toboggan", L=1.8, W=0.6, roof=0.35, ahead=0.75, cog=0.2, axle_f=0.2, axle_r=1.4, wheel_r=0.1, wheel_w=0.08, track=0.22)),
    # (plan 158) the depot's: the box truck on the conventional cab (shared car/specs.ts BOXTRUCK: its axles 3.3 ahead of
    # and 2.1 behind its centre), the lorry's conventional tractor (LORRY: 3.0 / 2.0, the fifth wheel 1.7 behind) and
    # its trailer (car/trailer.ts TRAILER: its origin the kingpin, the box 1.2 ahead of it to 9.8 behind, the tandem's
    # middle 7.6 behind, 1.31 apart; twin tyres, each half the width)
    "boxtruck": (boxtruck, Spec(id="boxtruck", kind="boxtruck", L=8.75, W=2.46, roof=3.45, ahead=4.25, cog=1.15, axle_f=0.95, axle_r=6.35, wheel_r=0.46, wheel_w=0.24, track=0.975, doors=["door_fl", "door_fr"])),
    "lorry": (lorry, Spec(id="lorry", kind="lorry", L=7.15, W=2.5, roof=3.95, ahead=4.25, cog=1.15, axle_f=1.25, axle_r=6.25, wheel_r=0.52, wheel_w=0.3, track=1.0, doors=["door_fl", "door_fr"])),
    "lorry-trailer": (lorry_trailer, Spec(id="lorry-trailer", kind="lorry-trailer", L=11.0, W=2.5, roof=3.95, ahead=1.2, cog=1.6, axle_f=8.145, axle_r=9.455, wheel_r=0.45, wheel_w=0.56, track=1.02)),
}
WORK = list(BUILD) + ["shuttle"]


def build(wid, lod="near"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.MATS.clear()
    kit.SEG = {"near": 1.0, "mid": 0.5}.get(lod, 0.35)
    parts.NEAR = lod == "near"
    fn, spec = BUILD[wid]
    car = Car(spec, {"wheels": "steel", "name": wid})
    fn(car)
    kit.uv_all()
    return car


def extras_rack_simple(x, z, L, hw):
    """A roof rack: two rails and cross bars."""
    obs = []
    for sd in (1, -1):
        obs.append(kit.tube(f"wrack{sd}", [(x - L / 2, sd * hw, z + 0.1), (x + L / 2, sd * hw, z + 0.1)], 0.016, "trim", n=8))
        for xx in (x - L / 2 + 0.05, x + L / 2 - 0.05):
            obs.append(kit.tube(f"wrackleg{sd}{xx}", [(xx, sd * hw, z + 0.1), (xx, sd * hw, z)], 0.012, "trim", n=6))
    for k in range(6):
        xx = x - L / 2 + k * L / 5
        obs.append(kit.tube(f"wrackx{k}", [(xx, hw, z + 0.1), (xx, -hw, z + 0.1)], 0.01, "trim", n=6))
    return obs
