# Plan 137 phase 0 — the clip pack: each clip in clips.py read, retargeted, cleaned, cut, mirrored where asked, and
# written to apps/client/public/life/anim/mocap.json; a report of each one's feet (their slide while down) printed.
#
#   blender -b --factory-startup -P tools/art/anim/build.py -- [--only walk] [--report]
#
# The format (version 2): {fps, joints[25], clips: {id: {dur, n, loop, src, from, to, dist, speed, q, lift, root,
# down, strikes, mirror}}} — `mirror`: its mirror "<id>-m" is made by the player (fold_mirrors.py; version 1 kept both)
#   q      base64 Int16 · n × 25 × 4: each joint's quaternion (x, y, z, w) × 32767, sign kept frame to frame
#   lift   base64 Int16 · n × 3: the hips off their rest (0.1 mm)
#   feet   base64 Int16 · n × 2 × 3: each foot's ankle (L, R) in her space (0.1 mm): the legs solved to it per body
#   root   n × 3: the root's place (x, z, m) and heading (rad) — the root motion; a loop's runs from (0, 0, 0)
#   down   n chars per foot "L"/"R": 0 off, 1 heel, 2 ball, 3 both
#   strikes {L: [t], R: [t]}: each foot's coming down (s): the sync markers
import argparse
import base64
import json
import math
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bvh as B  # noqa: E402
import clips as CL  # noqa: E402
import fold_mirrors as FM  # noqa: E402
import retarget as RT  # noqa: E402
import target as T  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

OUT = os.path.join(T.ROOT, "apps/client/public/life/anim/mocap.json")
POSED = [j for j in T.JOINTS]
RAISE = 0.04
FPS = 60  # (30 played at 120 Hz turned every frame into a corner: the bench's pops)


def args():
    a = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--only", default="")
    p.add_argument("--report", action="store_true")
    return p.parse_args(a)


def feet_track(rig, frames):
    """Each foot's ankle per frame, in her space (the rig's frame under the root, before the body's raised onto its
    sole): where the legs are solved to at play, on whichever body (its own hips and thighs) — 0.1 mm."""
    out = []
    for f in frames:
        J = rig.fk(f["pose"], f["lift"])
        for S in "LR":
            out.extend(max(-32767, min(32767, round(c * 10000))) for c in J[f"ankle{S}"][0])
    return base64.b64encode(struct.pack(f"<{len(out)}h", *out)).decode()


def pack(frames):
    qs = []
    prev = None
    for f in frames:
        row = []
        for k, j in enumerate(POSED):
            q = T.e2m(f["pose"].get(j, (0, 0, 0))).to_quaternion()
            if prev is not None and (q.x * prev[k][0] + q.y * prev[k][1] + q.z * prev[k][2] + q.w * prev[k][3]) < 0:
                q.negate()
            row.append((q.x, q.y, q.z, q.w))
        prev = row
        qs.extend(round(c * 32767) for qq in row for c in qq)
    lift = [max(-32767, min(32767, round(c * 10000))) for f in frames for c in f["lift"]]
    b64 = lambda xs: base64.b64encode(struct.pack(f"<{len(xs)}h", *xs)).decode()  # noqa: E731
    root = [round(c, 4) for f in frames for c in f["root"]]
    return b64(qs), b64(lift), root


def feet_report(rig, frames, cs, fps):
    """Each foot's slide while down: the held point's speed over the ground (m/s) and its drift over the contact
    (cm), in the scene, the root's motion included — as the bench reads it."""
    worst = {"L": [0.0, 0.0], "R": [0.0, 0.0]}
    last = {}
    for i, f in enumerate(frames):
        J = rig.fk(f["pose"], f["lift"])
        x, z, yaw = f["root"]
        Ry = Matrix.Rotation(yaw, 3, "Y")
        for S in "LR":
            heel, ball = cs[S][i]
            an, ar = J[f"ankle{S}"]
            # (the point that's down: our ball or our heel, off the foot as posed)
            pt = an + ar @ (RT.BALL_V if ball else RT.HEEL_V)
            w = Ry @ pt + Vector((x, 0, z))
            key = (S, "ball" if ball else "heel")
            if heel or ball:
                if key in last and last[key][0] == i - 1:
                    d = w - last[key][1]
                    v = math.hypot(d.x, d.z) * fps
                    worst[S][0] = max(worst[S][0], v)
                    st = last[key][2]
                    worst[S][1] = max(worst[S][1], math.hypot(w.x - st.x, w.z - st.z) * 100)
                    last[key] = (i, w, st)
                else:
                    last[key] = (i, w, w.copy())
            else:
                last.pop((S, "ball"), None)
                last.pop((S, "heel"), None)
    return worst


def main():
    a = args()
    only = set(x for x in a.only.split(",") if x)
    rig = T.Target("man")
    try:
        out = json.load(open(OUT))
    except (OSError, ValueError):
        out = {"version": 1, "clips": {}}
    if not only:
        # (a whole build: only what clips.py lists)
        out["clips"] = {}
    out.update(
        {
            "version": 1,
            "about": "plan 137: captured clips (tools/art/anim) on the game's rig. Her space: x her left, y up, z "
            "ahead; joints' quaternions under their parents (three.js); the hips' lift off their rest; the root's "
            "place and heading per frame (root motion).",
            "fps": FPS,
            "joints": POSED,
            # (the body the clips are solved on — the man's — its thigh joints under the hips: another body's feet are
            # moved out or in by its own hips' width against these, so its legs stand as his do)
            "rig": {"thighL": [round(c, 5) for c in rig.file["thighL"]], "thighR": [round(c, 5) for c in rig.file["thighR"]],
                    "hips": [round(c, 5) for c in rig.rest_hips]},
        }
    )
    for c in CL.CLIPS:
        if only and c["id"] not in only:
            continue
        t0 = time.time()
        path = os.path.join(CL.SRC, c["file"])
        bv = B.BVH(path)
        if c.get("fps"):
            # (some CMU subjects — 143 — were captured at 60 fps and written at 120: played at their real rate)
            bv.dt = 1 / c["fps"]
        last = c["last"] if c["last"] is not None else len(bv.frames) - 1
        raw = RT.Raw(bv, c["src"], c["first"], last, FPS)
        raw.still = c.get("still_v")
        raw.band = c.get("band")
        raw.afloat = c.get("afloat", False)
        raw.lying = c.get("lying", False)
        raw.held_yaw = c.get("held_yaw", False)
        # (a run's foot leaves the floor fast: a pin eased out over 0.13 s dragged it back down while it rose 28 cm,
        # the hips sunk 29 cm to reach — `ease` (s) shorter for runs)
        # (round 12: a hard stop's root smoothed less — over 0.25 s its braking was blurred to half its speed)
        prep = RT.prepare(raw, rig, sigma_s=c.get("root_sigma", 0.25), ease_s=c.get("ease", 0.13))
        fl = {S: math.degrees(raw.flat[S].to_quaternion().angle) for S in "LR"}
        info = {"from": 0, "to": prep.n, "dist": 0.0, "mismatch": 0.0}
        lo, hi = (None if v is None else round(v * FPS) for v in (c.get("cut") or [None, None]))
        try:
            if c.get("still"):
                prep, info = RT.loop_still(prep, lo, hi, fps=FPS, least_s=c.get("least", 6.0), fade_s=c.get("fade", 1.2))
            elif c.get("loop"):
                prep, info = RT.loop_prep(prep, lo, hi, fps=FPS, fade_s=c.get("fade", 0.25), cycle_s=c.get("cycle", 0.6),
                                          face=c.get("face", True))
            else:
                prep, info = RT.one_shot(prep, lo, hi)
        except RuntimeError as e:
            print(f"{c['id']}: skipped — {e}")
            continue
        # (moving clips' hips raised for our legs — the reach pass lets them down where a leg can't reach; standing
        # ones keep their soft knees)
        # (a run's strike was never the trouble — its stance knee bends anyway — and its hips raised popped its
        # knees: walking clips only, the foot's own reach with it)
        walking = not (c.get("still") or c.get("kind") in ("turn", "shift", "air", "land", "up", "stumble", "act") or c.get("still_v") or c.get("crouch"))
        prep.raise_ = c.get("raise", RAISE if walking else 0.0)
        prep.foot_reach = walking
        if "held" in c:
            prep.held_passes = c["held"]
        if "air" in c:
            # (a run's swing foot flicks: CMU's toe markers at speed — more passes of the airborne legs' smoothing)
            prep.air_passes = c["air"]
        frames, cs = RT.solve(prep, rig), prep.cs
        sets = [(c["id"], frames, cs)]
        if c.get("mirror"):
            mcs = {"L": cs["R"], "R": cs["L"]}
            # (the mirror's root: sideways and its turn the other way)
            sets.append((c["id"] + "-m", RT.mirror(frames), mcs))
        for cid, fr, cc in sets:
            q, lift, root = pack(fr)
            n = len(fr)
            dur = n / FPS
            down = {S: "".join(str(int(h) + 2 * int(b)) for h, b in cc[S]) for S in "LR"}
            # (a loop's strikes wrap: its first frame's is one when its last frame had that foot up — its cycle
            # starts on a strike)
            looped = bool(c.get("loop") or c.get("still"))
            st = {S: [round(i / FPS, 4) for i in RT.strikes(cc, S, wrap=looped)] for S in "LR"}
            out["clips"][cid] = {
                "dur": round(dur, 4),
                "n": n,
                "loop": bool(c.get("loop") or c.get("still")),
                "kind": c.get("kind", "loop" if c.get("loop") else "still" if c.get("still") else "once"),
                "src": c["credit"],
                "file": c["file"],
                "from": c["first"],
                "to": last,
                "dist": round(info["dist"], 4),
                "speed": round(info["dist"] / dur, 4) if c.get("loop") else 0.0 if c.get("still") else None,
                # (a loop's way off her facing, + to her left: 0 ahead; sideways and back their own)
                "way": round(info.get("way", 0.0) * (-1 if cid.endswith("-m") else 1), 4) if c.get("loop") else None,
                "q": q,
                "lift": lift,
                "feet": feet_track(rig, fr),
                "root": root,
                "down": down,
                "strikes": st,
                # (a turn's own: how far it turns, in degrees, + to her left — the graph warps it to the turn asked)
                "turn": (prep.root[-1][2] - prep.root[0][2]) * 57.29578 * (-1 if cid.endswith("-m") else 1)
                if c.get("kind") == "turn" or c.get("turned") else None,
            }
            # (a loop measured across its join too: its first frame again, a cycle on)
            if c.get("loop") or c.get("still"):
                f0 = dict(fr[0])
                x0, z0, y0 = f0["root"]
                wy = info.get("way", 0.0) * (-1 if cid.endswith("-m") else 1)
                f0["root"] = (x0 + info["dist"] * math.sin(wy), z0 + info["dist"] * math.cos(wy), y0)
                w = feet_report(rig, fr + [f0], {S: cc[S] + cc[S][:1] for S in "LR"}, FPS)
            else:
                w = feet_report(rig, fr, cc, FPS)
            print(
                f"{cid}: {n} frames {dur:.2f}s"
                + (f" · cycle {info['dist']:.3f} m, {info['dist'] / dur:.2f} m/s, mismatch {info['mismatch']:.4f}" if c.get("loop") else "")
                + f" · slide L {w['L'][0]:.3f} m/s {w['L'][1]:.2f} cm · R {w['R'][0]:.3f} m/s {w['R'][1]:.2f} cm"
                + f" · flat L {fl['L']:.1f}° R {fl['R']:.1f}°"
                + f" · {time.time() - t0:.1f}s"
            )
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    # (phase 14: each mirror folded into its clip's flag — the player makes it: half the pack)
    print("mirrors folded: %d (%d kept)" % FM.fold(out))
    json.dump(out, open(OUT, "w"), separators=(",", ":"))
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")


main()
