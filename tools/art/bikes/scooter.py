# Plan 145 (F6a) — the delivery scooter: a small-wheeled motor scooter with its food box, built on the bikes'
# contract (README.md: the nodes, the points, the frame) so the game's bike model, rider and drive take it as a
# bicycle with a motor (shared bike/specs.ts SCOOTER: wheelbase 1.24, wheels 0.215, the centre of gravity 0.7
# behind the front hub). No cranks turn: `crank` is still there (the rider's feet read pedal_l / pedal_r), its
# two "pedals" the foot spots on the floorboard.
#
#   blender -b --factory-startup -P tools/art/bikes/scooter.py
#
# Writes apps/client/public/life/bikes/scooter.glb and scooter-mid.glb, and manifest.json's bikes.scooter.
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bacc as ac  # noqa: E402
import bkit as bk  # noqa: E402
import build_bikes as bb  # noqa: E402
import kit  # noqa: E402

sys.path.insert(0, os.path.join(HERE, "../cars"))
import work  # noqa: E402  (its lofted body sections)

V = Vector
VID = "scooter"
WB = 1.24
R = 0.215
TW = 0.09
HEAD = 64.0  # the head angle (deg from the ground)


class Scooter:
    def __init__(self):
        self.points = {}
        self.pivots = {}
        self.info = {}


def build():
    B = Scooter()
    obs = []
    HF, HR = V((WB / 2, 0, R)), V((-WB / 2, 0, R))
    floor = 0.27  # the floorboard's top
    BB = V((0.0, 0.0, floor - 0.01))
    # the steering axis: back from the vertical by 90° − HEAD, through a point just behind the front hub (trail ~5 cm)
    t = math.radians(90 - HEAD)
    a = V((-math.sin(t), 0, math.cos(t)))
    P0 = HF + V((-0.06, 0, 0))
    SB = P0 + a * ((0.55 - P0.z) / a.z)
    ST = P0 + a * ((1.0 - P0.z) / a.z)

    # ── the wheels: fat little tyres on alloy rims, the drum hubs ──
    for tag, H in (("f", HF), ("r", HR)):
        g = f"spin_{tag}"
        prof = [(0.135, -TW / 2 + 0.004), (0.165, -TW / 2), (0.2, -TW / 2 + 0.004), (R, -TW / 4), (R, TW / 4), (0.2, TW / 2 - 0.004), (0.165, TW / 2), (0.135, TW / 2 - 0.004)]
        o = kit.lathe(f"tyre{tag}", prof, 28, "tyre", g, axis="y", cap=False)
        kit.move(o, H)
        obs.append(o)
        obs.append(bk.cyl_ax(f"rim{tag}", H, (0, 1, 0), 0.138, TW - 0.012, "alloy", g, n=24))
        obs.append(bk.cyl_ax(f"hub{tag}", H, (0, 1, 0), 0.075, TW + 0.03, "alloy_dark", g, n=18))
        for k in range(5):
            an = 2 * math.pi * k / 5
            d = V((math.cos(an), 0, math.sin(an)))
            for sg in (1, -1):
                obs.append(bk.rod(f"spoke{tag}{k}{sg}", H + d * 0.07 + V((0, sg * (TW / 2 - 0.004), 0)), H + d * 0.132 + V((0, sg * (TW / 2 - 0.008), 0)), 0.012, "alloy", g, n=6))

    # ── the steering: the fork's legs, the fender, the column inside the shield, the bars' cowl and the lamp ──
    for sg in (1, -1):
        obs.append(bk.rod(f"fork{sg}", HF + V((0.0, sg * (TW / 2 + 0.025), 0.0)), SB + V((0.02, sg * 0.06, 0.0)), 0.022, "alloy_dark", "steer", n=10))
    obs.append(bk.box("fork.crown", SB + V((0.02, 0, 0)), (0.07, 0.16, 0.05), "alloy_dark", "steer", r=0.01))
    obs.append(bk.rod("column", SB, ST - a * 0.05, 0.02, "steel", "steer", n=10))
    fender = []
    for k in range(9):
        an = math.radians(25 + k * 14)
        fender.append(HF + V((math.cos(an) * (R + 0.04), 0, math.sin(an) * (R + 0.04))))
    obs.append(bk.sweep("fender", fender, 0.06, "paint", "steer", n=12, rfun=None))
    # the bars' cowl: a rounded box across the top of the column, the lamp in its nose, the speedo on its back
    cowl_c = ST + V((0.02, 0, 0.0))
    obs.append(kit.box("cowl", cowl_c, (0.22, 0.36, 0.13), "paint", "steer", r=0.05))
    obs.append(kit.box("cowl.dash", cowl_c + V((-0.1, 0, 0.05)), (0.06, 0.16, 0.05), "trim", "steer", r=0.015))
    lamp = cowl_c + V((0.11, 0, 0.0))
    obs.append(bk.cyl_ax("lamp.rim", lamp, (1, 0, 0), 0.065, 0.03, "chrome", "steer", n=20))
    obs.append(bk.cyl_ax("lamp.glow", lamp + V((0.005, 0, 0)), (1, 0, 0), 0.055, 0.03, "emit_head", "steer", n=20))
    obs.append(bk.cyl_ax("lamp.lens", lamp + V((0.012, 0, 0)), (1, 0, 0), 0.058, 0.01, "lens", "steer", n=20))
    B.points["lamp_f"] = (lamp + V((0.02, 0, 0)), "steer")
    # the bars: out of the cowl to each side, the grips, the levers (still), the mirrors on stalks
    for sg, nm in ((1, "l"), (-1, "r")):
        grip = cowl_c + V((-0.06, sg * 0.33, 0.0))
        obs.append(bk.rod(f"bar{nm}", cowl_c + V((-0.03, sg * 0.16, 0.0)), grip - V((0, sg * 0.06, 0)), 0.012, "chrome", "steer", n=8))
        obs.append(bk.rod(f"grip{nm}", grip - V((0, sg * 0.065, 0)), grip + V((0, sg * 0.055, 0)), 0.017, "rubber", "steer", n=10))
        obs.append(bk.rod(f"lever{nm}", grip + V((0.03, -sg * 0.04, 0.01)), grip + V((0.06, sg * 0.05, -0.005)), 0.006, "alloy", "steer", n=6))
        B.points[f"grip_{nm}"] = (grip, "steer")
        st0 = cowl_c + V((-0.03, sg * 0.2, 0.05))
        st1 = st0 + V((-0.03, sg * 0.05, 0.18))
        obs.append(bk.rod(f"mstalk{nm}", st0, st1, 0.006, "chrome", "steer", n=6))
        obs.append(bk.cyl_ax(f"mirror{nm}", st1 + V((0, 0, 0.03)), (1, 0, 0), 0.05, 0.02, "trim", "steer", n=16))
        obs.append(bk.cyl_ax(f"mglass{nm}", st1 + V((-0.011, 0, 0.03)), (1, 0, 0), 0.044, 0.004, "reflector", "steer", n=16))
        obs += [kit.box(f"ind{nm}", cowl_c + V((0.06, sg * 0.17, 0.0)), (0.05, 0.04, 0.03), "lens_amber", "steer", r=0.008)]

    # ── the body: the shield round the column, the floorboard, the tunnel under it, the cowl under the seat ──
    mid = (SB + ST) / 2 + V((0.0, 0, -0.05))
    shield = kit.box("shield", mid + V((0.0, 0, -0.08)), (0.17, 0.44, 0.78), "paint", "frame", r=0.06)
    kit.rot(shield, "Y", -t, about=mid)
    obs.append(shield)
    inner = kit.box("shield.in", mid + V((-0.09, 0, -0.12)), (0.03, 0.4, 0.62), "trim", "frame", r=0.02)
    kit.rot(inner, "Y", -t, about=mid)
    obs.append(inner)
    obs.append(kit.box("nose", V((SB.x + 0.0, 0, 0.32)), (0.26, 0.36, 0.22), "paint", "frame", r=0.06))
    obs.append(kit.box("floor", V((0.07, 0, floor - 0.035)), (0.5, 0.36, 0.07), "paint", "frame", r=0.02))
    obs.append(kit.box("floor.mat", V((0.06, 0, floor + 0.002)), (0.44, 0.3, 0.006), "rubber", "frame", r=0.002))
    for k in range(6):
        obs.append(kit.box(f"floor.rib{k}", V((-0.14 + k * 0.08, 0, floor + 0.006)), (0.012, 0.28, 0.006), "trim", "frame"))
    obs.append(kit.box("skirt", V((0.07, 0, 0.17)), (0.52, 0.3, 0.12), "trim", "frame", r=0.02))
    rear = [(-0.14, 0.17, 0.2, 0.62, 0.06), (-0.3, 0.19, 0.24, 0.74, 0.08), (-0.55, 0.19, 0.32, 0.76, 0.08), (-0.78, 0.15, 0.46, 0.74, 0.06), (-0.88, 0.09, 0.56, 0.7, 0.04)]
    o = work.lofted("rear", rear, "paint", "frame", n=5 if bk.LOD == "near" else 3)
    obs.append(o)
    # the seat on its top, its strap, the grab rail and the rack behind it with the food box
    seat_top = 0.8
    obs.append(kit.box("seat", V((-0.33, 0, seat_top - 0.045)), (0.56, 0.3, 0.09), "vinyl", "frame", r=0.04))
    obs.append(kit.box("seat.strap", V((-0.3, 0, seat_top + 0.002)), (0.025, 0.3, 0.008), "trim", "frame"))
    B.points["saddle"] = (V((-0.24, 0, 0.82)), "frame")
    for sg in (1, -1):
        obs.append(bk.sweep(f"rail{sg}", [V((-0.55, sg * 0.15, 0.74)), V((-0.7, sg * 0.17, 0.79)), V((-0.92, sg * 0.15, 0.79)), V((-0.95, 0, 0.79))], 0.011, "steel", "frame", n=8))
    obs.append(kit.box("rack", V((-0.76, 0, 0.8)), (0.38, 0.3, 0.015), "steel", "frame", r=0.005))
    box_c = V((-0.76, 0, 1.03))
    obs.append(kit.box("foodbox", box_c, (0.44, 0.44, 0.42), "nylon", "frame", r=0.03))
    obs.append(kit.box("foodbox.lid", box_c + V((0, 0, 0.215)), (0.45, 0.45, 0.025), "paint", "frame", r=0.01))
    obs.append(kit.box("foodbox.band", box_c + V((0, 0, 0.05)), (0.452, 0.452, 0.07), "paint", "frame", r=0.005))
    obs.append(kit.box("foodbox.latch", box_c + V((-0.225, 0, 0.14)), (0.02, 0.08, 0.05), "chrome", "frame", r=0.005))
    # the engine on the right, the muffler, the swing arm's cover, the hugger over the back wheel, the lamps, the plate
    obs.append(kit.box("engine", V((-0.38, -0.13, 0.26)), (0.48, 0.12, 0.2), "cast", "frame", r=0.03))
    obs.append(kit.box("engine.cover", V((-0.38, -0.195, 0.26)), (0.42, 0.012, 0.16), "alloy_dark", "frame", r=0.02))
    obs.append(bk.cyl_ax("muffler", V((-0.66, -0.2, 0.3)), (1, 0, 0.2), 0.065, 0.36, "steel", "frame", n=16))
    obs.append(bk.rod("tailpipe", V((-0.84, -0.2, 0.34)), V((-0.92, -0.2, 0.36)), 0.02, "chrome", "frame", n=8))
    obs.append(bk.rod("header", V((-0.2, -0.12, 0.2)), V((-0.48, -0.2, 0.27)), 0.018, "steel", "frame", n=8))
    hug = []
    for k in range(8):
        an = math.radians(40 + k * 12)
        hug.append(HR + V((math.cos(an) * (R + 0.035), 0, math.sin(an) * (R + 0.035))))
    obs.append(bk.sweep("hugger", hug, 0.055, "trim", "frame", n=10))
    tl = V((-0.9, 0, 0.64))
    obs.append(kit.box("tail.lens", tl, (0.04, 0.16, 0.06), "lens_red", "frame", r=0.012))
    obs.append(kit.box("tail.glow", tl + V((-0.003, 0, 0)), (0.03, 0.13, 0.045), "emit_tail", "frame", r=0.01))
    B.points["lamp_r"] = (tl + V((-0.02, 0, 0)), "frame")
    for sg in (1, -1):
        obs.append(kit.box(f"rind{sg}", tl + V((0.0, sg * 0.13, 0.0)), (0.04, 0.05, 0.035), "lens_amber", "frame", r=0.008))
    obs.append(kit.box("plate", V((-0.92, 0, 0.5)), (0.006, 0.16, 0.1), "plate", "frame"))

    # ── the side stand (on the left, under the floorboard's back) ──
    Kl = V((-0.12, 0.15, 0.15))
    ds_ = V((-1.0, 0.0, 0.08)).normalized()
    dd = V((-0.18, 0.4, -1.0)).normalized()
    lean = math.radians(8)
    L_ = (Kl.z - 0.0) / -dd.z
    for _ in range(3):
        foot = Kl + dd * L_
        L_ = (Kl.z - abs(foot.y) * math.sin(lean)) / -dd.z
    ko, axis, ang, foot = ac.kickstand(Kl, ds_, dd, L_, "frame", "kickstand", mount_y=Kl.y)
    obs += ko
    B.pivots["kickstand"] = (Kl, axis, "root")
    B.info["kickstand"] = dict(axis="x", down=round(ang, 4), lean=round(lean, 4), lean_side="left")
    B.points["stand_foot"] = (foot, "root")

    # ── points and pivots (the bikes' contract) ──
    pedal = {"l": V((0.04, 0.11, floor + 0.015)), "r": V((0.04, -0.11, floor + 0.015))}
    B.points["bb"] = (BB, "root")
    B.points["hub_f"] = (HF, "wheel_f")
    B.points["hub_r"] = (HR, "wheel_r")
    B.points["steer_top"] = (ST, "root")
    B.points["steer_bottom"] = (SB, "root")
    B.pivots["frame"] = (V((0, 0, 0)), None, "root")
    B.pivots["steer"] = (SB, a, "root")
    B.pivots["wheel_f"] = (HF, None, "steer")
    B.pivots["spin_f"] = (HF, None, "wheel_f")
    B.pivots["wheel_r"] = (HR, None, "root")
    B.pivots["spin_r"] = (HR, None, "wheel_r")
    B.pivots["crank"] = (BB, None, "root")
    B.pivots["pedal_l"] = (pedal["l"], None, "crank")
    B.pivots["pedal_r"] = (pedal["r"], None, "crank")
    B.info.update(dict(HF=HF, HR=HR, SB=SB, ST=ST, a=a, BB=BB, box=box_c))
    return B, obs


def collider(B):
    """The Jolt hull: round the tyres, the bars, the seat, the floorboard's corners and the food box."""
    import bmesh

    I = B.info
    pts = []
    for H in (I["HF"], I["HR"]):
        for i in range(12):
            an = 2 * math.pi * i / 12
            for sg in (1, -1):
                pts.append(H + V((R * math.cos(an), sg * TW / 2, R * math.sin(an))))
    for nm in ("grip_l", "grip_r"):
        p = B.points[nm][0]
        pts += [p + V((0, 0, 0.02)), p + V((0, 0, -0.02))]
    for x in (-0.6, -0.05):
        for sg in (1, -1):
            pts.append(V((x, sg * 0.15, 0.8)))
            pts.append(V((x + 0.3, sg * 0.18, 0.2)))
    for dx in (-0.22, 0.22):
        for sg in (1, -1):
            pts.append(I["box"] + V((dx, sg * 0.22, 0.22)))
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    drop = {g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(drop), context="VERTS")
    me = bpy.data.meshes.new("collider")
    bm.to_mesh(me)
    bm.free()
    return kit.obj("collider", me, "collider", "collider", smooth=False)


def lod(level):
    bb.reset(level)
    B, obs = build()
    kit.uv_all()
    col = None
    if level == "near":
        c = collider(B)
        col = [bb.gl(v.co) for v in c.data.vertices]
    groups = bb.merged()
    tris = bb.tri_count(groups)
    if level == "mid" and tris > bb.BUDGET["mid"]:
        ratio = bb.BUDGET["mid"] * 0.95 / tris
        for obs_ in groups.values():
            for o in obs_:
                if kit.tris(o) > 200 and not o["kind"].startswith(("emit", "lens")):
                    bb.decimate(o, max(0.3, ratio))
        tris = bb.tri_count(groups)
    return B, groups, tris, col


def main():
    B, groups, near_tris, col = lod("near")
    lo, hi = bb.extents(groups)
    blo, bhi = bb.extents(groups, {"steer"})
    mats = sorted({o["kind"] for g, obs in groups.items() for o in obs if g != "collider"})
    I = B.info
    root = bb.hang(B, groups, VID)
    path = os.path.join(bb.OUT, f"{VID}.glb")
    bb.export(path, root)
    bb.btex.link(path)
    size = os.path.getsize(path)
    print(f"wrote {path} ({size / 1e6:.2f} MB), {near_tris} triangles")
    pts = {k: bb.gl(p) for k, (p, g) in B.points.items()}
    entry = {
        "file": f"{VID}.glb",
        "mid": f"{VID}-mid.glb",
        "body": VID,
        "variant": VID,
        "kind": "scooter",
        "name": "Corriere 50",
        "dims": {"length": round(hi.x - lo.x, 3), "width": round(bhi.y - blo.y, 3), "height": round(hi.z, 3), "front": round(hi.x, 3), "back": round(lo.x, 3)},
        "wheelbase": WB,
        "wheel": {"f": {"r": R, "width": TW}, "r": {"r": R, "width": TW}},
        "head_angle": HEAD,
        "crank": 0,
        "crank_zero": "no cranks: pedal_l/pedal_r are the rider's foot spots on the floorboard (plan 145)",
        "points": pts,
        "steer": {"at": bb.gl(I["SB"]), "axis": bb.gl_dir(I["a"])},
        "levers": {},
        "kickstand": I["kickstand"],
        "has": {"lamp": "battery", "bell": False, "basket": False, "rack": True, "carrier": False, "pegs": False, "gyro": False, "studs": False, "guards": True, "gears": 1, "hub_gears": 0, "fixed": False, "kickstand": True, "chain_case": False, "motor": True, "box": True},
        "materials": mats,
        "tris": {"near": near_tris},
        "bytes": {"near": size},
        "colours": ["#b8282a", "#2f4a6b", "#e8e6df"],
        "colour2": None,
        "hull": col or [],
        "nodes": sorted(list(B.pivots) + (["collider"] if col else [])),
        "measured": {
            "saddle_y": round(B.points["saddle"][0].z, 3),
            "grip_y": round((B.points["grip_l"][0].z + B.points["grip_r"][0].z) / 2, 3),
            "bb_y": round(I["BB"].z, 3),
            "drop_y": None,
        },
    }
    Bm, gm, mid_tris, _ = lod("mid")
    root = bb.hang(Bm, gm, VID)
    mid = os.path.join(bb.OUT, f"{VID}-mid.glb")
    bb.export(mid, root)
    bb.btex.link(mid)
    msize = os.path.getsize(mid)
    entry["tris"]["mid"] = mid_tris
    entry["bytes"]["mid"] = msize
    print(f"wrote {mid} ({msize / 1e6:.2f} MB), {mid_tris} triangles")
    with open(bb.MANIFEST) as f:
        man = json.load(f)
    man["bikes"][VID] = entry
    with open(bb.MANIFEST, "w") as f:
        json.dump(man, f, indent=1)
    print("wrote", bb.MANIFEST)


main()
