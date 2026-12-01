# Plan 137 phase 14 — the pack's mirrors folded away: a clip and its mirror ("<id>-m") are the same numbers, L and R
# swapped and turned the other way (retarget.mirror), so only the clip is kept, flagged `"mirror": true`, and the
# player makes its mirror when it's first asked for (world/chars/anim/mocap.ts). Half the pack.
#
# Each mirror is checked before it's dropped: its turns, hips, root, contacts, strikes, way and turn exactly the
# clip's mirrored; its feet within 1 mm (they're solved on the man's rig, whose thighs sit 0.65 mm off centre). One
# that isn't is kept as it is.
#
#   python3 -I tools/art/anim/fold_mirrors.py [pack.json]       (run at the end of build.py too)
import array
import base64
import json
import os
import sys

FEET_TOL = 10  # (0.1 mm units: 1 mm)


def _i16(s):
    a = array.array("h")
    a.frombytes(base64.b64decode(s))
    return a


def _is_mirror(joints, a, b):
    sw = [
        joints.index(j[:-1] + ("R" if j.endswith("L") else "L")) if j[-1] in "LR" and j != "hips" else joints.index(j)
        for j in joints
    ]
    for k in ("dur", "n", "loop", "dist", "speed"):
        if a.get(k) != b.get(k):
            return False
    if a["down"]["L"] != b["down"]["R"] or a["down"]["R"] != b["down"]["L"]:
        return False
    if a["strikes"]["L"] != b["strikes"]["R"] or a["strikes"]["R"] != b["strikes"]["L"]:
        return False
    if (a.get("way") or 0) != -(b.get("way") or 0):
        return False
    ta, tb = a.get("turn"), b.get("turn")
    if (ta is None) != (tb is None) or (ta is not None and abs(ta + tb) > 1e-3):
        return False
    n, J = a["n"], len(joints)
    qa, qb = _i16(a["q"]), _i16(b["q"])
    for f in range(n):
        for j in range(J):
            s, d = (f * J + sw[j]) * 4, (f * J + j) * 4
            if (qa[s], -qa[s + 1], -qa[s + 2], qa[s + 3]) != tuple(qb[d : d + 4]):
                return False
    la, lb = _i16(a["lift"]), _i16(b["lift"])
    for f in range(n):
        if (-la[f * 3], la[f * 3 + 1], la[f * 3 + 2]) != tuple(lb[f * 3 : f * 3 + 3]):
            return False
    ra, rb = a["root"], b["root"]
    for f in range(n):
        if (-ra[f * 3], ra[f * 3 + 1], -ra[f * 3 + 2]) != tuple(rb[f * 3 : f * 3 + 3]):
            return False
    if bool(a.get("feet")) != bool(b.get("feet")):
        return False
    if a.get("feet"):
        fa, fb = _i16(a["feet"]), _i16(b["feet"])
        for f in range(n):
            for s, o in ((0, 3), (3, 0)):
                if (
                    abs(-fa[f * 6 + s] - fb[f * 6 + o]) > FEET_TOL
                    or abs(fa[f * 6 + s + 1] - fb[f * 6 + o + 1]) > FEET_TOL
                    or abs(fa[f * 6 + s + 2] - fb[f * 6 + o + 2]) > FEET_TOL
                ):
                    return False
    return True


def fold(out):
    """In place: each "<id>-m" that is <id>'s mirror dropped, <id> flagged; the format's version 2."""
    joints = out["joints"]
    folded = kept = 0
    for cid in [k for k in out["clips"] if not k.endswith("-m")]:
        m = out["clips"].get(cid + "-m")
        if m is None:
            continue
        if _is_mirror(joints, out["clips"][cid], m):
            del out["clips"][cid + "-m"]
            out["clips"][cid]["mirror"] = True
            folded += 1
        else:
            kept += 1
    out["version"] = 2
    return folded, kept


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "../../../apps/client/public/life/anim/mocap.json"
    )
    out = json.load(open(path))
    before = os.path.getsize(path)
    folded, kept = fold(out)
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(f"folded {folded} mirrors ({kept} kept as they are): {before // 1024} → {os.path.getsize(path) // 1024} KB")
