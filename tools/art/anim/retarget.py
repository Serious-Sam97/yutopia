# Plan 137 phase 0 — a captured clip onto the game's rig: mapped, scaled, rooted, its feet cleaned, cut to a loop,
# mirrored.
#
# 1. The source's frame → ours. Its left (the left hip less the right), its up (hips → head) and its ahead (left ×
#    up) make a basis; every place is scaled by our leg's length over its own (THIGH + SHIN over its thigh + shin).
# 2. Each of our joints takes the world turn of its source bone, relative to that bone at rest (the source stands
#    in a T-pose with every channel 0, our rig with every joint unturned): the trunk's and the head's as they are
#    (its rest and ours are both standing straight); each upper arm, forearm and hand turned first from our rest
#    (straight down) to the source's (out to its side), so the limb's line follows the source's.
# 3. The root: under the hips, its place and its heading low-passed (σ ≈ a quarter second), so the pelvis' sway and
#    twist stay in the hips and the root runs smooth: the game's capsule moves with it (F3c's root motion).
# 4. The feet: each foot's heel (the ankle) and ball (the toe joint) on the ground when low and still; while down, the
#    point that's down is held where it landed (its slide taken out, eased in and out), and the leg solved by IK to
#    it, the knee toward where the source's knee is.
# 5. A loop: cut between two of the left foot's strikes a cycle apart, the pair whose poses match best; what's left
#    of a mismatch spread over the cycle.
import math
import os

from mathutils import Matrix, Quaternion, Vector

import target as T

# each source's bones for our joints
MAPS = {
    "cmu": {
        "hips": "Hips", "spine": "Spine", "chest": "Spine1", "neck": "Neck", "head": "Head",
        "shoulderL": "LeftArm", "elbowL": "LeftForeArm", "wristL": "LeftHand",
        "shoulderR": "RightArm", "elbowR": "RightForeArm", "wristR": "RightHand",
        "thighL": "LeftUpLeg", "kneeL": "LeftLeg", "ankleL": "LeftFoot", "toeL": "LeftToeBase",
        "thighR": "RightUpLeg", "kneeR": "RightLeg", "ankleR": "RightFoot", "toeR": "RightToeBase",
    },
    # (plan 137 phase 15: Mixamo's skeleton, FBX → BVH by fbx2bvh.py; its upper chest Spine2)
    "mixamo": {
        "hips": "mixamorig:Hips", "spine": "mixamorig:Spine", "chest": "mixamorig:Spine2", "neck": "mixamorig:Neck",
        "head": "mixamorig:Head",
        "shoulderL": "mixamorig:LeftArm", "elbowL": "mixamorig:LeftForeArm", "wristL": "mixamorig:LeftHand",
        "shoulderR": "mixamorig:RightArm", "elbowR": "mixamorig:RightForeArm", "wristR": "mixamorig:RightHand",
        "thighL": "mixamorig:LeftUpLeg", "kneeL": "mixamorig:LeftLeg", "ankleL": "mixamorig:LeftFoot",
        "toeL": "mixamorig:LeftToeBase",
        "thighR": "mixamorig:RightUpLeg", "kneeR": "mixamorig:RightLeg", "ankleR": "mixamorig:RightFoot",
        "toeR": "mixamorig:RightToeBase",
    },
    "100style": {
        "hips": "Hips", "spine": "Chest2", "chest": "Chest4", "neck": "Neck", "head": "Head",
        "shoulderL": "LeftShoulder", "elbowL": "LeftElbow", "wristL": "LeftWrist",
        "shoulderR": "RightShoulder", "elbowR": "RightElbow", "wristR": "RightWrist",
        "thighL": "LeftHip", "kneeL": "LeftKnee", "ankleL": "LeftAnkle", "toeL": "LeftToe",
        "thighR": "RightHip", "kneeR": "RightKnee", "ankleR": "RightAnkle", "toeR": "RightToe",
    },
}
ARMS = ("shoulder", "elbow", "wrist")
SIDES = ("L", "R")
# (the hands as the rig's REST holds them: relaxed)
HAND = {"fingers": 0.45, "index": 0.35, "thumb": 0.7}


def _child(bvh, name):
    j = bvh.by[name]
    if j.children:
        # (the limb's own next bone: the one furthest off, for a hand with fingers)
        return max(j.children, key=lambda c: c.offset.length).offset
    return j.end if j.end is not None else Vector((0, 1, 0))


def _gauss(vals, sigma):
    """A centred Gaussian low-pass of a list of floats (edges held)."""
    if sigma <= 0:
        return list(vals)
    r = int(math.ceil(sigma * 3))
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-r, r + 1)]
    n = len(vals)
    out = []
    for i in range(n):
        s = 0.0
        ws = 0.0
        for k in range(-r, r + 1):
            j = min(n - 1, max(0, i + k))
            s += vals[j] * w[k + r]
            ws += w[k + r]
        out.append(s / ws)
    return out


def _gauss_trend(vals, sigma):
    """A low-pass that keeps a track's trend to its ends: the edges reflected through their own point (a body moving
    at 2.7 m/s at a clip's end still moves at it there; held, the edges pulled its last steps back to ~1.8)."""
    n = len(vals)
    r = min(n - 1, int(math.ceil(sigma * 3)))
    if r <= 0:
        return list(vals)
    ext = [2 * vals[0] - vals[k] for k in range(r, 0, -1)] + list(vals) + [2 * vals[-1] - vals[n - 1 - k] for k in range(1, r + 1)]
    return _gauss(ext, sigma)[r : r + n]


def _unwrap(a):
    out = [a[0]]
    for x in a[1:]:
        p = out[-1]
        out.append(p + math.atan2(math.sin(x - p), math.cos(x - p)))
    return out


class Raw:
    """A source's frames in our space, scaled, before the root's split: per frame each joint's world turn (Matrix3)
    and each place we need."""

    def __init__(self, bvh, src, first, last, fps_out=30):
        M = MAPS[src]
        self.src = src
        w0 = bvh.world(None)
        left = (w0[M["thighL"]][1] - w0[M["thighR"]][1]).normalized()
        up = (w0[M["head"]][1] - w0[M["hips"]][1])
        # (phase 15: Mixamo's rest head stands a little ahead of its hips — "up" off it tilted the ground: over the tiled
        # sprint's 8.6 m its footfalls climbed past the floor's band. Its files are Y up: up is up)
        if src == "mixamo":
            up = Vector((0.0, 1.0, 0.0))
        up = (up - left * up.dot(left)).normalized()
        ahead = left.cross(up).normalized()
        B = Matrix((left, up, ahead))  # (rows: a source vector → ours)
        self.B = B
        Bt = B.transposed()
        leg = (bvh.by[M["kneeL"]].offset.length + bvh.by[M["ankleL"]].offset.length)
        s = (T.THIGH + T.SHIN) / leg
        self.scale = s
        # each joint's rest line in the source (ours), for the arms' turn from straight down to it
        self.C = {}
        down = Vector((0, -1, 0))
        for S in SIDES:
            for a in ARMS:
                j = f"{a}{S}"
                # (the hand continues the forearm's line: its own bone's line is the fingers', often off it)
                line = _child(bvh, M[f"elbow{S}"] if a == "wrist" else M[j])
                d = (B @ (w0[M[j]][0] @ line)).normalized()
                self.C[j] = down.rotation_difference(d).to_matrix()
        # resampled to fps_out, linear in place, slerped in turn
        fps = bvh.fps
        n = int((last - first) / fps * fps_out) + 1
        self.fps = fps_out
        self.n = n
        self.R = []  # per frame: {joint: Matrix3}, ours, world
        self.P = []  # per frame: {joint or "ball"+S: Vector}, ours, world, scaled
        cache = {}

        def W(f):
            if f not in cache:
                cache[f] = bvh.world(f)
            return cache[f]

        for i in range(n):
            ft = first + i / fps_out * fps
            f0 = int(math.floor(ft))
            f1 = min(len(bvh.frames) - 1, f0 + 1)
            a = ft - f0
            wa, wb = W(f0), W(f1)
            R = {}
            P = {}
            for j, b in M.items():
                qa = wa[b][0].to_quaternion()
                qb = wb[b][0].to_quaternion()
                if qa.dot(qb) < 0:
                    qb.negate()
                q = qa.slerp(qb, a)
                m = B @ q.to_matrix() @ Bt
                R[j] = m @ self.C[j] if j in self.C else m
                P[j] = (B @ wa[b][1].lerp(wb[b][1], a)) * s
            self.R.append(R)
            self.P.append(P)
        # the floor: the low heels and balls over the clip (a flat floor)
        lows = sorted(min(p[f"ankle{S}"].y, p[f"toe{S}"].y) for p in self.P for S in SIDES)
        self.floor = lows[int(len(lows) * 0.03)]


HEEL = 0.082  # (moves.ts HEEL: the heel behind the ankle)
# The life body stands on its shoe's sole (plan 134 phase 4): its ball meets the rig's (model.ts fitLeg) and its sole
# lies the shoe's heel under the rig's foot, the whole body raised by it. So what's held on the floor is the sole's
# heel and ball: SOLE under the rig's — the default sneakers' (shoes.py: 0.021); another shoe's few millimetres more
# or less are the runtime foot lock's.
SOLE = 0.021
HEEL_V = Vector((0, -T.ANKLE - SOLE, -HEEL))
BALL_V = Vector((0, -T.ANKLE - SOLE, T.BALL))
FLOOR = -SOLE  # (the floor in the rig's frame, before the body's raised onto the sole)


def lows(raw):
    """Each foot's ankle and toe joint at their lowest (a flat foot's, standing): the 3rd percentile, per side."""
    out = {}
    for S in SIDES:
        a = sorted(p[f"ankle{S}"].y for p in raw.P)
        t = sorted(p[f"toe{S}"].y for p in raw.P)
        out[S] = (a[int(raw.n * 0.03)], t[int(raw.n * 0.03)])
    return out


def _runs(flags):
    out = []
    i = 0
    n = len(flags)
    while i < n:
        if not flags[i]:
            i += 1
            continue
        j = i
        while j < n and flags[j]:
            j += 1
        out.append((i, j))
        i = j
    return out


def contacts(raw, h_up=0.02, band=0.07, v_still=0.3):
    """Each frame's feet on the ground: {S: [(heel, ball)]}, and each foot's floor under it (its height off the
    point's lowest, per frame). The source's foot isn't ours (CMU's ankle stands 2.5 cm over its toe joint, ours
    6.1), so each point's height is read off its own lowest. A capture's floor isn't flat to the centimetre (CMU 07's
    steps differ by 2.8 cm): a foot's still spells near the floor are found first (slow, within `band` of its
    lowest); each spell's own floor is its points' median height there, eased between spells; then the heel's down
    while the ankle's within h_up of that floor and still, the ball's while the toe joint is."""
    dt = 1 / raw.fps
    # (a run's foot comes down still moving ~1 m/s and is down ~0.15 s: a clip may loosen both — `raw.still`)
    v_still, spell_s = getattr(raw, "still", None) or (v_still, 0.1)
    # (and a floor that drifts more than `band` over a take — CMU 104_27 stands its left foot 10 cm over the floor it
    # walks on later — a wider band: `raw.band`)
    band = getattr(raw, "band", None) or band
    lo = lows(raw)
    out = {}
    floors = {}
    for S in SIDES:
        la, lt = lo[S]
        n = raw.n
        sp = {"ankle": [], "toe": []}
        for i in range(n):
            j0, j1 = max(0, i - 1), min(n - 1, i + 1)
            for k in sp:
                d = raw.P[j1][f"{k}{S}"] - raw.P[j0][f"{k}{S}"]
                sp[k].append(math.hypot(d.x, d.z) / (dt * (j1 - j0)))
        ha = [raw.P[i][f"ankle{S}"].y - la for i in range(n)]
        ht = [raw.P[i][f"toe{S}"].y - lt for i in range(n)]
        still = [(sp["ankle"][i] < v_still and ha[i] < band) or (sp["toe"][i] < v_still and ht[i] < band) for i in range(n)]
        spells = [r for r in _runs(still) if r[1] - r[0] >= raw.fps * spell_s]
        # each spell's floor: the median of the lower point's height off its lowest
        fl = []
        for i, j in spells:
            v = sorted(min(ha[k], ht[k]) for k in range(i, j))
            fl.append(((i + j - 1) / 2, v[len(v) // 2]))
        floor = []
        for k in range(n):
            if not fl:
                floor.append(0.0)
                continue
            if k <= fl[0][0]:
                floor.append(fl[0][1])
                continue
            if k >= fl[-1][0]:
                floor.append(fl[-1][1])
                continue
            for (t0, f0), (t1, f1) in zip(fl, fl[1:]):
                if t0 <= k <= t1:
                    w = (k - t0) / (t1 - t0)
                    w = w * w * (3 - 2 * w)
                    floor.append(f0 + (f1 - f0) * w)
                    break
        rows = []
        for k in range(n):
            heel = sp["ankle"][k] < v_still and ha[k] - floor[k] < h_up
            ball = sp["toe"][k] < v_still and ht[k] - floor[k] < h_up
            rows.append((heel, ball))
        # (gaps and blips under 1/20 s closed — a point's down or up for longer than that or not at all)
        short = max(1, round(raw.fps * 0.05))
        for c in (0, 1):
            col = [r[c] for r in rows]
            for val in (False, True):
                for i, j in _runs([x == val for x in col]):
                    if j - i <= short and i > 0 and j < n:
                        for k in range(i, j):
                            col[k] = not val
            rows = [tuple(col[k] if cc == c else rows[k][cc] for cc in (0, 1)) for k in range(n)]
        # (a foot off the floor for a moment between its ball and its heel — a pivot rolling over — is still down:
        # gaps under 0.1 s in its contact closed, the point that was down held through)
        gap = round(raw.fps * 0.1)
        down = [h or b for h, b in rows]
        i = 1
        while i < n:
            if down[i - 1] and not down[i]:
                j = i
                while j < n and not down[j]:
                    j += 1
                if j < n and j - i <= gap:
                    for k in range(i, j):
                        rows[k] = rows[i - 1]
                        down[k] = True
                i = j
            else:
                i += 1
        out[S] = rows
        floors[S] = floor
    return out, floors


def despike(raw, limit=0.06):
    """A capture's glitches out (a marker swapped for a frame: CMU 39's right shoulder turns 0.16 rad in 1/120 s and
    back): a joint's frame further than `limit` (rad) from the middle of its neighbours, and leaving and coming back
    — a spike, not a swing — is put at that middle (once per Raw; the trunk, arms and head: the legs are solved)."""
    if getattr(raw, "despiked", False):
        return
    raw.despiked = True
    n = raw.n
    for j in ("hips", "spine", "chest", "neck", "head", "shoulderL", "elbowL", "wristL", "shoulderR", "elbowR",
              "wristR"):
        for _ in range(2):
            qs = [raw.R[k][j].to_quaternion() for k in range(n)]
            for k in range(1, n - 1):
                a, c, b = qs[k - 1], qs[k], qs[k + 1]
                mid = a.slerp(b, 0.5)
                off = mid.rotation_difference(c).angle
                # (a spike: far off the middle, though its neighbours are near each other)
                if off > limit and a.rotation_difference(b).angle < off:
                    raw.R[k][j] = mid.to_matrix()


def unflip(raw, jump=0.8, back=0.45, most_s=0.25):
    """A foot's capture flips out (CMU's running feet: the ankle spins 2–6 rad in a frame and back, its high knee
    bend the converter's trap): where a foot's turn under its knee jumps more than `jump` (rad) in a frame, the span
    until it's back within `back` of where it was (at most `most_s`) is slerped across from the good frame before to
    the good frame after. The toe's under the ankle the same way."""
    n = raw.n
    most = max(2, round(most_s * raw.fps))
    for S in SIDES:
        # (the arms too: CMU 127's roll spins an elbow 0.7 rad in a frame and back, its hands on the mat)
        for j, par in ((f"ankle{S}", f"knee{S}"), (f"toe{S}", f"ankle{S}"), (f"shoulder{S}", "chest"),
                       (f"elbow{S}", f"shoulder{S}"), (f"wrist{S}", f"elbow{S}")):
            loc = [(raw.R[k][par].inverted() @ raw.R[k][j]).to_quaternion() for k in range(n)]
            k = 1
            fixed = 0
            while k < n:
                if loc[k - 1].rotation_difference(loc[k]).angle > jump:
                    good = loc[k - 1]
                    e = k
                    while e < n and e - k < most and good.rotation_difference(loc[e]).angle > back:
                        e += 1
                    if e >= n or e - k >= most:
                        k += 1
                        continue
                    a, b = good, loc[e]
                    for m in range(k, e):
                        w = (m - k + 1) / (e - k + 1)
                        loc[m] = a.slerp(b, w)
                        raw.R[m][j] = raw.R[m][par] @ loc[m].to_matrix()
                    fixed += e - k
                    k = e
                k += 1
            if fixed:
                print(f"  (unflipped {j}: {fixed} frames)")


def denoise(raw, sigma_s=0.025):
    """A capture's jitter out of the trunk (CMU 104 standing feet together: the pelvis flicks 2 cm sideways in a
    frame): the hips', spine's, chest's, neck's and head's turns and the thigh joints' places low-passed over ~25 ms —
    a body's trunk never moves that fast; the limbs keep theirs (once per Raw)."""
    if getattr(raw, "denoised", False):
        return
    raw.denoised = True
    n = raw.n
    sg = sigma_s * raw.fps
    for j in ("hips", "spine", "chest", "neck", "head"):
        qs = [raw.R[k][j].to_quaternion() for k in range(n)]
        for k in range(1, n):
            if qs[k].dot(qs[k - 1]) < 0:
                qs[k].negate()
        comp = [_gauss_trend([q[i] for q in qs], sg) for i in range(4)]
        for k in range(n):
            q = Quaternion((comp[0][k], comp[1][k], comp[2][k], comp[3][k]))
            q.normalize()
            raw.R[k][j] = q.to_matrix()
    for j in ("thighL", "thighR", "hips"):
        for i in range(3):
            v = _gauss_trend([raw.P[k][j][i] for k in range(n)], sg)
            for k in range(n):
                raw.P[k][j][i] = v[k]


def calm_twist(raw, sigma_s=0.08):
    """Each upper arm's and forearm's twist (its roll about its own length) low-passed apart from its swing: a
    capture's arm roll can spin (CMU 39's right upper arm: ~60° in 4 frames and back), which swings the elbow about;
    a real arm rolls slowly. Our bones' length runs down their own y at rest (the arms hang straight down, every
    joint unturned), so the twist is the turn's part about y (once per Raw)."""
    if getattr(raw, "calmed", False):
        return
    raw.calmed = True
    n = raw.n
    for j in ("shoulderL", "elbowL", "wristL", "shoulderR", "elbowR", "wristR"):
        qs = [raw.R[k][j].to_quaternion() for k in range(n)]
        # (the twist read off the turn is only sound where the arm's swing is well short of half a turn: an arm right
        # overhead — CMU 127's roll — has none to read, its unwrapped twist leapt 2π and the smoothing spread the leap
        # into the frames about it: an elbow spun 1.4 rad in a frame. Smoothed only over the runs where it's sound)
        ok = [math.hypot(q.y, q.w) > 0.35 for q in qs]
        tw = [2 * math.atan2(q.y, q.w) for q in qs]
        for i, e in _runs(ok):
            seg = _unwrap(tw[i:e])
            sm = _gauss_trend(seg, sigma_s * raw.fps) if e - i > 2 else seg
            for k in range(i, e):
                q = qs[k]
                t_was = Quaternion((0, 1, 0), seg[k - i])
                t_new = Quaternion((0, 1, 0), sm[k - i])
                raw.R[k][j] = (q @ t_was.inverted() @ t_new).to_matrix()


def flat_feet(raw, cs):
    """Each foot's flat: a capture's foot at rest isn't flat on the floor (CMU 07's stands ~11° toes-down in its
    T-pose), so its turn while both its heel and its ball are down (the median of its up, in its own frame) is taken
    as our rest; the foot's and the toe's turns are put through it (once per Raw)."""
    if getattr(raw, "flat", None):
        return
    raw.flat = {}
    up = Vector((0, 1, 0))
    for S in SIDES:
        ups = [raw.R[k][f"ankle{S}"].inverted() @ up for k in range(raw.n) if cs[S][k][0] and cs[S][k][1]]
        if len(ups) < 5:
            raw.flat[S] = Matrix.Identity(3)
            continue
        f = Vector((sorted(u.x for u in ups)[len(ups) // 2], sorted(u.y for u in ups)[len(ups) // 2],
                    sorted(u.z for u in ups)[len(ups) // 2])).normalized()
        C = up.rotation_difference(f).to_matrix()
        raw.flat[S] = C
        for k in range(raw.n):
            raw.R[k][f"ankle{S}"] = raw.R[k][f"ankle{S}"] @ C
            raw.R[k][f"toe{S}"] = raw.R[k][f"toe{S}"] @ C


def _yaw_of(m):
    f = m @ Vector((0, 0, 1))
    return math.atan2(f.x, f.z)


def still_heading(raw, cs, ease):
    """A planted foot doesn't turn on the floor: the capture's does, a few degrees (the markers on a soft foot), and
    with its ball held the heel swung 2.5 cm sideways. So through each contact the foot's heading is held at its
    median there (its pitch and roll as captured), eased in and out over the frames either side; the toe turned
    with it (once per Raw)."""
    if getattr(raw, "headed", False):
        return
    raw.headed = True
    n = raw.n
    for S in SIDES:
        delta = [0.0] * n
        weight = [0.0] * n
        # (held while the heel's down: a foot flat on the floor doesn't twist; on its ball alone it pivots — turning
        # on the spot, a held heading snapped the ankle round as it lifted)
        for i, j in _runs([h for h, b in cs[S]]):
            ys = _unwrap([_yaw_of(raw.R[k][f"ankle{S}"]) for k in range(i, j)])
            hold = sorted(ys)[len(ys) // 2]
            for k in range(max(0, i - ease), min(n, j + ease)):
                y = _yaw_of(raw.R[k][f"ankle{S}"])
                d = math.atan2(math.sin(hold - y), math.cos(hold - y))
                if k < i:
                    w = 1 - (i - k) / (ease + 1)
                elif k >= j:
                    w = 1 - (k - j + 1) / (ease + 1)
                else:
                    w = 1.0
                w = w * w * (3 - 2 * w)
                # (where the ease out of one contact meets the ease into the next, both blended by their weights —
                # the larger alone switched from one's heading to the other's in a frame: a leg turned 0.35 rad)
                weight[k] += w
                delta[k] += d * w
        for k in range(n):
            if weight[k] > 1:
                delta[k] /= weight[k]
            if delta[k]:
                Ry = Matrix.Rotation(delta[k], 3, "Y")
                raw.R[k][f"ankle{S}"] = Ry @ raw.R[k][f"ankle{S}"]
                raw.R[k][f"toe{S}"] = Ry @ raw.R[k][f"toe{S}"]


def feet(raw, ease=4, wide=None, yaw=None):
    """Each foot's ankle target per frame (world, the floor at y 0 and a flat foot's ankle ANKLE over it), what's
    pinned (None, or ("heel"|"ball", the point on the floor, its weight)) and the contacts. Our foot's shape: the
    ankle's place sideways and ahead the source's; its height such that the lower of our heel and ball is as far off
    the floor as the source's lower point is off its floor; while a point's down it's held where it came down, the
    ankle where our foot (turned as captured) puts it, eased in and out over `ease` frames."""
    n = raw.n
    despike(raw)
    unflip(raw)
    denoise(raw)
    calm_twist(raw)
    cs, floors = contacts(raw)
    # (a stroke swum lying on a bench, in the air: no foot is down on anything — `raw.afloat`)
    if getattr(raw, "afloat", False):
        cs = {S: [(False, False)] * n for S in SIDES}
    # (plan 137 phase 8: a get-up — lying, the feet aren't stood on till the hips are up off the floor: held only from
    # there, the legs as captured below it)
    if getattr(raw, "lying", False):
        cs = {S: [c if raw.P[k]["hips"].y > 0.55 else (False, False) for k, c in enumerate(cs[S])] for S in SIDES}
    flat_feet(raw, cs)
    still_heading(raw, cs, ease)
    lo = lows(raw)
    free = {S: [None] * n for S in SIDES}
    pins = {S: [None] * n for S in SIDES}
    for S in SIDES:
        rows = cs[S]
        la, lt = lo[S]
        for k in range(n):
            A = raw.P[k][f"ankle{S}"]
            Rf = raw.R[k][f"ankle{S}"]
            clear = max(0.0, min(A.y - la, raw.P[k][f"toe{S}"].y - lt) - floors[S][k])
            low = min((Rf @ HEEL_V).y, (Rf @ BALL_V).y)
            free[S][k] = Vector((A.x, FLOOR + clear - low, A.z))
            if wide:
                free[S][k] += Matrix.Rotation(yaw[k], 3, "Y") @ Vector((wide[S], 0, 0))
        for i, j in _runs([h or b for h, b in rows]):
            # (a run [i, j) on the ground: the heel's spot while only the heel's down, then the ball's from when it
            # comes down — found from where the held heel has put the foot, so the hand-over doesn't jump)
            heel_at = None
            ball_at = None
            last = None
            for k in range(i, j):
                Rf = raw.R[k][f"ankle{S}"]
                heel, ball = rows[k]
                if ball:
                    if ball_at is None or (k > i and not rows[k - 1][1] and last is not None):
                        base = last if last is not None else free[S][k]
                        ball_at = base + Rf @ BALL_V
                        ball_at.y = FLOOR
                    pins[S][k] = ["ball", ball_at, 1.0]
                    last = ball_at - Rf @ BALL_V
                else:
                    # (the heel's spot: where it came down — or, back on it after the ball (a pivot on the spot rolls
                    # from ball to heel), where the foot as it's turned since now puts it: the first spot jumped 3 cm)
                    if heel_at is None or (k > i and rows[k - 1][1] and last is not None):
                        heel_at = (last if last is not None else free[S][k]) + Rf @ HEEL_V
                        heel_at.y = FLOOR
                        ball_at = None
                    pins[S][k] = ["heel", heel_at, 1.0]
                    last = heel_at - Rf @ HEEL_V
            # (eased in over the frames before it comes down and out over those after it leaves: the pin whole
            # while it's down, so nothing slides there; the free foot's difference taken up in the air)
            first, lastp = pins[S][i], pins[S][j - 1]
            for e in range(1, ease + 1):
                w = 1 - e / (ease + 1)
                w = w * w * (3 - 2 * w)
                for k, src in ((i - e, first), (j - 1 + e, lastp)):
                    if 0 <= k < n and not (rows[k][0] or rows[k][1]):
                        cur = pins[S][k]
                        if cur is None or cur[2] < w:
                            pins[S][k] = [src[0], src[1], w]
    # each frame off the ground: the spots its foot last left and next comes down on (a scuff guard, below)
    near = {S: [None] * n for S in SIDES}
    for S in SIDES:
        rows = cs[S]
        runs = _runs([h or b for h, b in rows])
        for k in range(n):
            if rows[k][0] or rows[k][1]:
                continue
            left = None
            comes = None
            for i, j in runs:
                if j <= k:
                    left = pins[S][j - 1][1]
                elif i > k:
                    comes = pins[S][i][1]
                    break
            near[S][k] = [q for q in (left, comes) if q is not None]
    # the body's own shift, frame by frame: up or down so a flat foot's ankle stands ANKLE over the floor under it
    # (each foot's lowest and its floor there, the two feet's middle, smoothed)
    sh = [T.ANKLE - sum(lo[S][0] + floors[S][k] for S in SIDES) / 2 for k in range(n)]
    sh = _gauss_trend(sh, raw.fps * 0.2)
    return free, pins, cs, sh, near


CLEAR = 0.012  # a foot in the air at least this far off the floor (a real toe's least clearance mid-swing)
GLIDE = 1.0  # …and near where it comes down or left, no lower than this × how far off that spot it is


def pinned_ankle(free, pin, Rfoot, spots=None):
    """The ankle for a pinned point, our foot turned `Rfoot`; the other point kept off the floor; blended with the
    free one by the pin's weight. A foot in the air (`spots`: where it last left and next comes down) is kept off
    the floor: its lower point at least CLEAR up, or GLIDE × its way from the nearest spot when nearer — it only
    meets the floor where it lands, never scuffing along it."""
    if pin is not None and pin[2] >= 1:
        kind, at, w = pin
        if kind == "ball":
            a = at - Rfoot @ BALL_V
            a.y = max(a.y, FLOOR - (Rfoot @ HEEL_V).y)
        else:
            a = at - Rfoot @ HEEL_V
            a.y = max(a.y, FLOOR - (Rfoot @ BALL_V).y)
        return a
    a = free.copy()
    if pin is not None:
        kind, at, w = pin
        b = at - Rfoot @ (BALL_V if kind == "ball" else HEEL_V)
        a = free.lerp(b, w)
    if spots is not None:
        for v in (HEEL_V, BALL_V):
            p = a + Rfoot @ v
            d = min((math.hypot(p.x - q.x, p.z - q.z) for q in spots), default=1.0)
            need = FLOOR + min(CLEAR, GLIDE * d)
            if p.y < need:
                a.y += need - p.y
    return a


class Prep:
    """A clip's frames worked out before its legs are solved: the root's track (x, z, heading) and, under it, each
    joint's turn, the hips' place and each knee's way; the feet's targets in the world (the floor at y 0): the free
    foot, what's pinned and the spots either side of a step. A loop is cut from this (`loop_prep`), then solved."""

    def __init__(self, **k):
        self.__dict__.update(k)

    def __len__(self):
        return self.n


def prepare(raw, rig, sigma_s=0.25, ease_s=0.13):
    n = raw.n
    # the root: the hips' ground place and heading, low-passed
    hx = [p["hips"].x for p in raw.P]
    hz = [p["hips"].z for p in raw.P]
    # (her heading from the line through her thigh joints — the pelvis is aligned to it below — not the pelvis bone's
    # forward: a crouched pelvis tips forward, and what's left of its forward level shrinks toward noise)
    yaw = []
    for P in raw.P:
        l = P["thighL"] - P["thighR"]
        yaw.append(math.atan2(-l.z, l.x))
    yaw = _unwrap(yaw)
    sg = sigma_s * raw.fps
    rx, rz, ry = _gauss_trend(hx, sg), _gauss_trend(hz, sg), _gauss_trend(yaw, sg)
    if getattr(raw, "held_yaw", False):
        # (plan 137, the user's slide: down on a hip and leant back, the thigh line rolled and tipped at once — its
        # level part turned ~70° off her side, and the slide's lean back played as a lean forward and sideways. Her
        # facing there is the way it goes: held along its whole travel)
        f = raw.P[-1]["hips"] - raw.P[0]["hips"]
        a = math.atan2(f.x, f.z)
        m = sum(yaw) / n
        ry = [a + 2 * math.pi * round((m - a) / (2 * math.pi))] * n
    # each foot as far out from our hip joint as the source's is from its own: the source's hips are another width
    # (CMU 104's narrower than our people's), and its feet at its own stance put our legs on a slant they can't
    # reach — the hips dropped, the knees bent (a crouch); so each foot moves sideways by the hip joints' difference
    wide = {}
    for S in SIDES:
        xs = []
        for k in range(n):
            Ry = Matrix.Rotation(-ry[k], 3, "Y")
            xs.append((Ry @ (raw.P[k][f"thigh{S}"] - raw.P[k]["hips"])).x)
        src_x = sorted(xs)[len(xs) // 2]
        # (half of it: our rig's hip joints sit wide of a real hip's centres, and the whole difference set the feet
        # hip-width apart — a straddle; real steps fall nearer the midline)
        wide[S] = 0.5 * (rig.file[f"thigh{S}"].x - src_x)
    free, pins, cs, shift, near = feet(raw, max(1, round(ease_s * raw.fps)), wide=wide, yaw=ry)
    Rs, hips_pos, pole = [], [], {S: [] for S in SIDES}
    mid_file = (rig.file["thighL"] + rig.file["thighR"]) * 0.5
    for k in range(n):
        Ry = Matrix.Rotation(-ry[k], 3, "Y")
        o = Vector((rx[k], -shift[k], rz[k]))

        def L(v):
            return Ry @ (v - o)

        R = {j: Ry @ m for j, m in raw.R[k].items()}
        # the hips' place: our thigh joints' middle where the source's are (placed below, the pelvis levelled first)
        hips_pos.append(L((raw.P[k]["thighL"] + raw.P[k]["thighR"]) * 0.5))
        Rs.append(R)
        for S in SIDES:
            th_src = L(raw.P[k][f"thigh{S}"])
            kn_src = L(raw.P[k][f"knee{S}"])
            an_src = L(raw.P[k][f"ankle{S}"])
            u = (an_src - th_src).normalized()
            pl = (kn_src - th_src) - u * (kn_src - th_src).dot(u)
            # (a straight leg's knee has no side to it — its way off the line is noise and the IK flipped the
            # thigh round: the foot's ahead leans it, as much as 4 cm of knee bend would)
            fw = R[f"ankle{S}"] @ Vector((0, 0, 1))
            fw = fw - u * fw.dot(u)
            pl = pl + fw.normalized() * 0.04 if fw.length > 1e-6 else pl
            pole[S].append(pl.normalized() if pl.length > 1e-4 else R["hips"] @ Vector((0, 0, 1)))
    # (levelled before the hips are placed off it: our thigh joints sit 11 cm ahead of the hip bone, and turning the
    # pelvis after its place was set dropped them a centimetre or more — every knee bent 18° standing)
    level_pelvis(Rs, rx, rz, raw.fps, upright=getattr(raw, "lying", False))
    # (the pelvis' side to side from the thigh joints themselves: a capture's pelvis bone can roll far more than the
    # pelvis did — CMU 104's ±19° — and our hip joints, wider apart, rose and fell 4–5 cm with it: legs that grew and
    # shrank, knees bent 50° reaching for a heel strike. So the line through our thigh joints is turned onto the line
    # through the source's, the least turn, each frame)
    axis_file = (rig.file["thighL"] - rig.file["thighR"]).normalized()
    for k in range(n):
        Ry = Matrix.Rotation(-ry[k], 3, "Y")
        src = (Ry @ (raw.P[k]["thighL"] - raw.P[k]["thighR"])).normalized()
        ours = (Rs[k]["hips"] @ axis_file).normalized()
        Rs[k]["hips"] = ours.rotation_difference(src).to_matrix() @ Rs[k]["hips"]
    hips_pos = [m - Rs[k]["hips"] @ mid_file - Vector((0, T.HIP_H - rig.life_hip_y, 0)) for k, m in enumerate(hips_pos)]
    return Prep(n=n, fps=raw.fps, root=list(zip(rx, rz, ry)), R=Rs, hips_pos=hips_pos, pole=pole, free=free,
                pins=pins, near=near, cs=cs, dist=0.0)


def level_pelvis(Rs, rx, rz, fps, walk_tilt=math.radians(3), upright=False):
    """A capture's pelvis isn't level at its rest: each subject's calibration has it tipped (CMU 104's rolled ~7°
    and swinging −5…19°, CMU 39's 17° forward) — not how they moved. The pelvis' mean up (under the root) is taken
    from the take's standing frames if it has them (the subject's own neutral), else from all of it with a walker's
    few degrees forward kept; the pelvis turned by what levels that, the spine above it keeping its own turn in the
    world (so only the pelvis changes; the legs are solved to the feet anyway)."""
    n = len(Rs)
    up = Vector((0, 1, 0))
    speed = [math.hypot(rx[min(n - 1, k + 1)] - rx[k], rz[min(n - 1, k + 1)] - rz[k]) * fps for k in range(n)]
    still = [k for k in range(n) if speed[k] < 0.05]
    use = still if len(still) > fps * 0.4 else list(range(n))
    if upright:
        # (plan 137 phase 8: a get-up's still frames are mostly lying — its pelvis "levelled" off them turned it 90°:
        # only its standing frames, the subject's own neutral, else left as captured)
        use = [k for k in range(n) if (Rs[k]["hips"] @ up).y > 0.85]
        if len(use) < fps * 0.2:
            return
        still = use
    m = Vector((0, 0, 0))
    for k in use:
        m += Rs[k]["hips"] @ up
    m.normalize()
    want = up if use is still else Vector((0, math.cos(walk_tilt), math.sin(walk_tilt)))
    C = m.rotation_difference(want).to_matrix()
    for k in range(n):
        Rs[k]["hips"] = C @ Rs[k]["hips"]


def solve(p, rig):
    """Our frames: per frame {pose, lift, root (x, z, yaw)}, the legs solved to the feet's targets."""
    n = p.n
    # (the hips raised first, then let down where a leg can't reach (below): the source's hips over its own feet sat
    # our legs 5–7 cm short — every heel strike's knee bent 35–43°, a real one's ~5°)
    up = getattr(p, "raise_", 0.0)
    if up:
        p.hips_pos = [h + Vector((0.0, up, 0.0)) for h in p.hips_pos]
    legs = []
    for k in range(n):
        x, z, yaw = p.root[k]
        Ry = Matrix.Rotation(-yaw, 3, "Y")
        o0 = Vector((x, 0.0, z))
        R = p.R[k]
        lk = {}
        for S in SIDES:
            # (the feet in the floor's frame: only the root taken off)
            ank = Ry @ (p.free[S][k] - o0)
            pin = p.pins[S][k]
            pin = None if pin is None else (pin[0], Ry @ (pin[1] - o0), pin[2])
            spots = None if p.near[S][k] is None else [Ry @ (q - o0) for q in p.near[S][k]]
            lk[S] = (pinned_ankle(ank, pin, R[f"ankle{S}"], spots), p.pole[S][k], ank, pin, spots)
        legs.append(lk)
    # a held foot's own reach first (a real one's): where its leg can't reach it, a foot on its ball lifts its heel
    # (up to ~25°, as a trailing foot does) and a foot on its heel strikes flatter (its ball no lower than the floor),
    # before the hips are let down — the trailing leg straight on a ball barely lifted held the hips down at every
    # strike, and the leading knee folded 40° to reach its heel
    reach = (T.THIGH + T.SHIN) * 0.998
    if getattr(p, "foot_reach", False):
        _foot_reach(p, rig, legs, reach * 0.99)
    # the hips lowered where a leg can't reach its foot (our legs' reach, a hair short of straight — the source's
    # straight knees and our hips' width differ), the drop eased over time so it never pops
    drop = []
    for k in range(n):
        need = 0.0
        hr, hp = p.R[k]["hips"], p.hips_pos[k]
        for S in SIDES:
            ank = legs[k][S][0]
            th = rig.thigh_at(S, hp, hr)
            d = ank - th
            # (by how much the foot's held: a foot easing off the floor, or in the air, that the leg can't reach
            # just lifts sooner — the source's trailing foot, on its own longer stride, held the hips 2–3 cm down at
            # every other strike)
            pw = legs[k][S][3][2] if legs[k][S][3] is not None else 0.0
            # (a foot on its ball alone, its heel up, is leaving: it lifts a little sooner rather than hold the hips —
            # walking; a run's legs reach as the capture had them)
            if not getattr(p, "foot_reach", False):
                pw = 1.0
            elif legs[k][S][3] is not None and legs[k][S][3][0] == "ball":
                pw *= BALL_PULL
            if d.length > reach and pw > 0:
                h = math.sqrt(max(0.0, reach * reach - d.x * d.x - d.z * d.z))
                need = max(need, ((th.y - ank.y) - h if h > 0 else d.length - reach) * min(1.0, pw))
        if os.environ.get("P137_NEED"):
            pins = {S: (legs[k][S][3][0][0] + ("*" if legs[k][S][3][2] >= 1 else "")) if legs[k][S][3] else "-" for S in SIDES}
            ds = {S: (legs[k][S][0] - rig.thigh_at(S, hp, hr)).length for S in SIDES}
            print(f"  need {k}: {need * 100:.1f} cm · L {pins['L']} {ds['L']:.3f} · R {pins['R']} {ds['R']:.3f}")
        drop.append(need)
    # (held a moment either side, then smoothed — never a hard max with the raw need: that put a corner in the hips
    # where a need came suddenly, as on a stop's last two-footed step)
    w = int(p.fps * 0.15)
    loop = p.dist > 0 or getattr(p, "still", False)
    def hold(v):
        if loop:
            return [max(v[(i + d) % n] for d in range(-w, w + 1)) for i in range(n)]
        return [max(v[max(0, i - w) : i + w + 1]) for i in range(n)]

    def smooth(v):
        if loop:
            ext = v[-3 * w :] + v + v[: 3 * w]
            return _gauss(ext, p.fps * 0.06)[3 * w : 3 * w + n]
        return _gauss(v, p.fps * 0.06)

    # (and never short of the need: where the smoothed drop falls short, raised there and smoothed again)
    target = list(drop)
    sm = smooth(hold(target))
    for _ in range(6):
        short = [max(0.0, d - x) for d, x in zip(drop, sm)]
        if max(short, default=0) < 2e-4:
            break
        target = [t + 1.6 * sh for t, sh in zip(target, short)]
        sm = smooth(hold(target))
    frames = []
    prev = None
    # (a foot handing its hold from the ball to the heel or back, while down: the new point anchored where the foot as
    # SOLVED last frame has it, in the scene — not where the captured foot's turn would (the ankle's real reach turns
    # the solved foot otherwise: a pivot's heel jumped 7 cm))
    anchor = {S: None for S in SIDES}  # (the pin it replaces, its kind, the point in the scene)
    last_solved = {S: None for S in SIDES}  # (the ankle and the foot's turn, her space, and that frame's root)
    for k in range(n):
        R = p.R[k]
        hips_rot = R["hips"]
        hips_pos = p.hips_pos[k] - Vector((0, sm[k], 0))
        lift = hips_pos - rig.rest_hips
        pose = {"hips": T.m2e(hips_rot)}

        def local(j):
            return R[T.PARENT[j]].inverted() @ R[j]

        for j in ("spine", "chest", "neck", "head"):
            pose[j] = T.m2e(local(j))
        for S in SIDES:
            for a in ARMS:
                pose[f"{a}{S}"] = T.m2e(local(f"{a}{S}"))
            side = 1 if S == "L" else -1
            pose[f"fingers{S}"] = (0.0, 0.0, -side * HAND["fingers"])
            pose[f"index{S}"] = (0.0, 0.0, -side * HAND["index"])
            pose[f"thumb{S}"] = (0.3 * HAND["thumb"], -side * HAND["thumb"], 0.0)
            # the leg: IK to the held ankle, the knee toward the source's
            ank, pole, fr_, pin, spots = legs[k][S]
            raw_pin = p.pins[S][k]
            x, z, yaw = p.root[k]
            if raw_pin is None or raw_pin[2] < 1:
                anchor[S] = None
            elif anchor[S] is not None and anchor[S][1] == raw_pin[0] and (anchor[S][0] - raw_pin[1]).length < 1e-6:
                # (the same hold as anchored: its point back under this frame's root)
                wp = anchor[S][2]
                pin = (pin[0], Matrix.Rotation(-yaw, 3, "Y") @ (wp - Vector((x, 0, z))), pin[2])
            else:
                prev_pin = p.pins[S][k - 1] if k > 0 else None
                ls = last_solved[S]
                if prev_pin is not None and prev_pin[2] >= 1 and prev_pin[0] != raw_pin[0] and ls is not None:
                    a0, r0, (x0, z0, y0) = ls
                    pt = a0 + r0 @ (BALL_V if raw_pin[0] == "ball" else HEEL_V)
                    wp = Matrix.Rotation(y0, 3, "Y") @ pt + Vector((x0, 0, z0))
                    wp.y = FLOOR
                    anchor[S] = (raw_pin[1].copy(), raw_pin[0], wp)
                    pin = (pin[0], Matrix.Rotation(-yaw, 3, "Y") @ (wp - Vector((x, 0, z))), pin[2])
                else:
                    anchor[S] = None
            th, kn, an = T.leg_ik(rig, S, hips_pos, hips_rot, ank, pole, R[f"ankle{S}"])
            # (the solved foot's turn can differ from the captured — the ankle's reach is a real one's — so the
            # pinned point and the floor's guard are found again from the foot as solved, the leg solved again)
            for _ in range(2):
                Rfoot = hips_rot @ T.e2m(th) @ Matrix.Rotation(kn, 3, "X") @ T.e2m(an)
                ank = pinned_ankle(fr_, pin, Rfoot, spots)
                th, kn, an = T.leg_ik(rig, S, hips_pos, hips_rot, ank, pole, R[f"ankle{S}"])
            pose[f"thigh{S}"] = th
            pose[f"knee{S}"] = (kn, 0.0, 0.0)
            pose[f"ankle{S}"] = an
            Rfoot = hips_rot @ T.e2m(th) @ Matrix.Rotation(kn, 3, "X") @ T.e2m(an)
            Wt = hips_rot @ T.e2m(th)
            hip_j = rig.thigh_at(S, hips_pos, hips_rot)
            knee_j = hip_j + Wt @ Vector((0, -T.THIGH, 0))
            ank_j = knee_j + Wt @ Matrix.Rotation(kn, 3, "X") @ Vector((0, -T.SHIN, 0))
            last_solved[S] = (ank_j, Rfoot, (x, z, yaw))
            # the toe: its bend under the foot (pitch only), within the rig's cap
            te = T.m2e(local(f"toe{S}"))
            pose[f"toe{S}"] = (max(-0.6, min(0.6, te[0])), 0.0, 0.0)
        if prev:
            for j in pose:
                pose[j] = T.m2e(T.e2m(pose[j]), prev[j])
        prev = pose
        frames.append({"pose": pose, "lift": tuple(lift), "root": tuple(p.root[k]), "drop": sm[k]})
    _smooth_legs(p, frames, passes=getattr(p, "air_passes", 2), held_passes=getattr(p, "held_passes", 1))
    return frames


BALL_PULL = 0.5


def _foot_reach(p, rig, legs, reach, most_ball=0.7, most_heel=0.35, sigma_s=0.09):
    n = p.n
    for S in SIDES:
        dl = [0.0] * n
        for k in range(n):
            ank, pole, free, pin, spots = legs[k][S]
            # (held, or easing in or out of a hold: a trailing foot leaving on its ball is the one that held the
            # hips down)
            if pin is None:
                continue
            th = rig.thigh_at(S, p.hips_pos[k], p.R[k]["hips"])
            Rf = p.R[k][f"ankle{S}"]
            if (ank - th).length <= reach:
                continue
            most = most_ball if pin[0] == "ball" else most_heel

            def at(dd):
                R2 = Rf @ Matrix.Rotation(dd, 3, "X")
                a = pinned_ankle(free, pin, R2, spots)
                if pin[0] != "ball" and (a + R2 @ BALL_V).y < FLOOR:
                    return a, False
                return a, True

            lo, hi = 0.0, most
            a, ok = at(hi)
            if ok and (a - th).length > reach:
                dl[k] = hi
                continue
            for _ in range(12):
                mid = (lo + hi) / 2
                a, ok = at(mid)
                if ok and (a - th).length > reach:
                    lo = mid
                else:
                    hi = mid
            dl[k] = hi
        # (eased over time: a pitch that came and went in a frame is a pop; never short of it where held)
        loop = p.dist > 0 or getattr(p, "still", False)
        w = max(1, round(sigma_s * p.fps))

        def smooth(v, sg):
            if loop:
                ext = v[-3 * w:] + v + v[: 3 * w]
                return _gauss(ext, sg)[3 * w: 3 * w + n]
            return _gauss(v, sg)

        # (never much short of it where it's needed: smoothed, the peaks taken back, smoothed again — a loop's
        # ends wrapped)
        sm = smooth(dl, sigma_s * p.fps)
        sm = [max(a, b) for a, b in zip(sm, dl)]
        sm = smooth(sm, sigma_s * p.fps * 0.6)
        for k in range(n):
            if sm[k] < 1e-4:
                continue
            ank, pole, free, pin, spots = legs[k][S]
            R2 = p.R[k][f"ankle{S}"] @ Matrix.Rotation(sm[k], 3, "X")
            p.R[k] = dict(p.R[k])
            p.R[k][f"ankle{S}"] = R2
            legs[k][S] = (pinned_ankle(free, pin, R2, spots), pole, free, pin, spots)


def _smooth_legs(p, frames, passes=2, held_passes=1):
    """The legs' small kinks taken out (an ease's corner, a guard's, the capture's toe flicks): each leg's joints
    averaged with their neighbours (¼ ½ ¼) where that foot's in the air — a held foot's frames are left exactly as
    solved, so nothing slides — and the toes everywhere (the ball is held at the toe's joint: its bend moves nothing
    held). A loop's ends wrap."""
    n = len(frames)
    loop = p.dist > 0 or getattr(p, "still", False)
    for S in SIDES:
        held = [p.pins[S][k] is not None and p.pins[S][k][2] >= 1 for k in range(n)]
        for it in range(passes):
            # (a held foot's frames too, once: a foot rolling from heel to flat to ball changes the point it turns
            # about in a frame — the knee's speed with it, a kink; a real sole's curved. A pass moves it ~1 mm)
            soft_held = it < held_passes
            new = {}
            for j in (f"thigh{S}", f"knee{S}", f"ankle{S}", f"toe{S}"):
                qs = [T.e2m(f["pose"][j]).to_quaternion() for f in frames]
                out = []
                for k in range(n):
                    if held[k] and not j.startswith("toe") and not soft_held:
                        out.append(None)
                        continue
                    a = qs[(k - 1) % n] if (loop or k > 0) else qs[k]
                    b = qs[(k + 1) % n] if (loop or k < n - 1) else qs[k]
                    c = qs[k]
                    a = a if a.dot(c) >= 0 else -a
                    b = b if b.dot(c) >= 0 else -b
                    m = Quaternion(tuple(0.5 * cc + 0.25 * aa + 0.25 * bb for cc, aa, bb in zip(c, a, b)))
                    m.normalize()
                    out.append(m)
                new[j] = out
            for j, out in new.items():
                for k, m in enumerate(out):
                    if m is not None:
                        frames[k]["pose"][j] = T.m2e(m.to_matrix(), frames[k]["pose"][j])


def retarget(raw, rig, sigma_s=0.25, ease_s=0.13):
    p = prepare(raw, rig, sigma_s, ease_s)
    return solve(p, rig), p.cs


def mirror(frames):
    """The other side's: L and R swapped, each turn mirrored in the body's left–right (three.js XYZ: x, −y, −z), the
    root's sideways and its turn negated."""
    out = []
    for f in frames:
        p = {}
        for j, e in f["pose"].items():
            o = j[:-1] + ("R" if j.endswith("L") else "L") if j[-1] in "LR" and j not in ("hips",) else j
            p[o] = (e[0], -e[1], -e[2])
        lx, ly, lz = f["lift"]
        x, z, yaw = f["root"]
        out.append({"pose": p, "lift": (-lx, ly, lz), "root": (-x, z, -yaw)})
    return out


def _pose_dist(a, b):
    d = 0.0
    for j in a:
        qa = T.e2m(a[j]).to_quaternion()
        qb = T.e2m(b[j]).to_quaternion()
        d += 1 - abs(qa.dot(qb))
    return d


def strikes(cs, S, wrap=False):
    """The frames each foot comes down (its first frame on the ground); a loop's wrap round (its frame 0 one when its
    last had the foot up)."""
    rows = cs[S]
    down = [r[0] or r[1] for r in rows]
    first = 0 if wrap else 1
    return [i for i in range(first, len(rows)) if down[i] and not down[i - 1]]


def _rot_dist(Ra, Rb, skip=("thigh", "knee", "ankle", "toe")):
    d = 0.0
    for j in Ra:
        if j.startswith(skip):
            continue
        d += 1 - abs(Ra[j].to_quaternion().dot(Rb[j].to_quaternion()))
    return d


def loop_prep(p, lo=None, hi=None, fps=60, fade_s=0.25, cycle_s=0.6, face=False):
    """The best cycle between two left strikes a gait cycle apart (inside [lo, hi) if given), made to join: in the
    cycle's own space (its start at the origin, its way straight ahead), with
    - its way the planted foot's: the right foot's spot at the cycle's start and at its end (one spot, a cycle on),
      so the foot that's down across the join never moves;
    - its last `fade_s` cross-faded into the frames that lead into its start (one cycle on): turns, hips, root, the
      feet's targets and spots — the end flows into the start as the capture itself did, nothing spread or bent."""
    K = max(2, round(fade_s * fps))
    st = [i for i in strikes(p.cs, "L") if (lo is None or i >= lo) and (hi is None or i < hi)]
    rs = strikes(p.cs, "R")
    best = None
    for k in range(len(st) - 1):
        a, b = st[k], st[k + 1]
        if b - a < fps * cycle_s or a < K:
            continue
        # (the poses alike at both ends — the feet too — and the other foot at the same point of its step)
        ra_ = max([r for r in rs if r <= a], default=None)
        rb_ = max([r for r in rs if r <= b], default=None)
        phase = abs((a - ra_) - (b - rb_)) / fps if ra_ is not None and rb_ is not None else 0.2
        d = _rot_dist(p.R[a], p.R[b], skip=()) + 10 * (p.hips_pos[a] - p.hips_pos[b]).length + 5 * phase
        # (the right foot down on the same point of it at both ends, so the cycle's way is its one spot: walking back
        # it's on its ball at one strike and its heel at the next)
        qa, qb = p.pins["R"][a], p.pins["R"][b]
        if (qa is None) != (qb is None) or (qa and qb and qa[0] != qb[0]):
            d += 3.0
        if best is None or d < best[0]:
            best = (d, a, b)
    if best is None:
        raise RuntimeError("no cycle: fewer than two left strikes (with room before the first to fade into)")
    _, a, b = best
    N = b - a
    # the way: the right foot's spot, start to end (if it's down at both), else the root's
    pr_a, pr_b = p.pins["R"][a], p.pins["R"][b]
    ra = Vector((p.root[a][0], 0, p.root[a][1]))
    rb = Vector((p.root[b][0], 0, p.root[b][1]))
    # (its spot at each end, even part-weighted — easing off as the cut comes: CMU 07's lifts right at it — so long
    # as it's the same point of the foot at both)
    # (walking back the right foot's down on its ball at one end, its heel at the other: then the left's spot — it
    # strikes at both ends — if that's one point of the foot)
    pl_a, pl_b = p.pins["L"][a], p.pins["L"][b]
    if pr_a and pr_b and pr_a[0] == pr_b[0] and pr_a[1] is not pr_b[1]:
        D = pr_b[1] - pr_a[1]
    elif pl_a and pl_b and pl_a[0] == pl_b[0] and pl_a[1] is not pl_b[1]:
        D = pl_b[1] - pl_a[1]
    else:
        print(f"  (loop: the right foot has no one spot at both ends — {pr_a and pr_a[0]} / {pr_b and pr_b[0]}; the root's way)")
        D = rb - ra
    D.y = 0.0
    way = math.atan2(D.x, D.z)
    dist = D.length
    if face:
        # (a walk sideways or back: the cycle's space her facing's — its heading ~0 — the way off it, not ahead)
        sx = sum(math.sin(p.root[k][2] - way) for k in range(a, b))
        cx = sum(math.cos(p.root[k][2] - way) for k in range(a, b))
        way += math.atan2(sx, cx)
    M = Matrix.Rotation(-way, 3, "Y")
    ahead = M @ D

    def Tw(v, on=False):
        q = M @ (v - ra)
        q.y = v.y
        return q + ahead if on else q

    def root_at(k, on=False):
        x, z, y = p.root[k]
        q = Tw(Vector((x, 0, z)), on)
        return [q.x, q.z, y - way]

    def blend_pin(x, y, w):
        if x is None and y is None:
            return None
        if x is None:
            return [y[0], y[1], y[2] * w]
        if y is None:
            return [x[0], x[1], x[2] * (1 - w)]
        if x[2] >= 1 and y[2] >= 1:
            # (down in both: the one stance across the join — the end's own spot, which is the start's a cycle on;
            # a heel's and a ball's spot aren't one point, so never lerped)
            return x
        kind = x[0] if w < 0.5 else y[0]
        return [kind, x[1].lerp(y[1], w), x[2] + (y[2] - x[2]) * w]

    roots, Rs, hps = [], [], []
    free = {S: [] for S in SIDES}
    pins = {S: [] for S in SIDES}
    near = {S: [] for S in SIDES}
    cs = {S: [] for S in SIDES}
    pole = {S: [] for S in SIDES}
    for i in range(N):
        k = a + i
        w = 0.0
        if i >= N - K:
            u = (i - (N - K) + 1) / K
            w = u * u * (3 - 2 * u)
        j = k - N  # (the frame as far before the start: what leads into it, a cycle on)
        r = root_at(k)
        if w > 0:
            r2 = root_at(j, True)
            r = [r[0] + (r2[0] - r[0]) * w, r[1] + (r2[1] - r[1]) * w, r[2] + (r2[2] - r[2]) * w]
        roots.append(r)
        if w > 0:
            Rs.append({jn: p.R[k][jn].to_quaternion().slerp(p.R[j][jn].to_quaternion(), w).to_matrix() for jn in p.R[k]})
            hps.append(p.hips_pos[k].lerp(p.hips_pos[j], w))
        else:
            Rs.append(p.R[k])
            hps.append(p.hips_pos[k])
        for S in SIDES:
            fk = Tw(p.free[S][k])
            pk = p.pins[S][k]
            pk = None if pk is None else [pk[0], Tw(pk[1]), pk[2]]
            nk = None if p.near[S][k] is None else [Tw(q) for q in p.near[S][k]]
            if w > 0:
                fj = Tw(p.free[S][j], True)
                pj = p.pins[S][j]
                pj = None if pj is None else [pj[0], Tw(pj[1], True), pj[2]]
                nj = None if p.near[S][j] is None else [Tw(q, True) for q in p.near[S][j]]
                fk = fk.lerp(fj, w)
                pk = blend_pin(pk, pj, w)
                nk = (nk or []) + (nj or []) if (nk or nj) else None
                cs[S].append(p.cs[S][j] if w >= 0.5 else p.cs[S][k])
                pv = p.pole[S][k].lerp(p.pole[S][j], w).normalized()
            else:
                cs[S].append(p.cs[S][k])
                pv = p.pole[S][k]
            free[S].append(fk)
            pins[S].append(pk)
            near[S].append(nk)
            pole[S].append(pv)
    # (the root's place even along its way: the capsule's own walk — the step's surge, ±20% of its speed under the
    # low-pass, left in the hips over it; a foot down then moves under her at the capsule's speed exactly)
    # (and its heading one: the low-passed facing still wobbles a few degrees over a step — the feet, in its frame,
    # swung about the capsule by it; the wobble is the pelvis', left in its turn)
    my = math.atan2(sum(math.sin(r[2]) for r in roots), sum(math.cos(r[2]) for r in roots))
    for i in range(N):
        x, z, y = roots[i]
        u = ahead * (i / N)
        d = Vector((u.x - x, 0.0, u.z - z))
        hp = hps[i] - Matrix.Rotation(-y, 3, "Y") @ d
        Q = Matrix.Rotation(y - my, 3, "Y")
        hps[i] = Q @ hp
        Rs[i] = {jn: Q @ m for jn, m in Rs[i].items()}
        for S in SIDES:
            pole[S][i] = Q @ pole[S][i]
        roots[i] = [u.x, u.z, my]
    cyc = Prep(n=N, fps=p.fps, root=[tuple(r) for r in roots], R=Rs, hips_pos=hps, pole=pole, free=free, pins=pins,
               near=near, cs=cs, dist=dist)
    return cyc, {"from": a, "to": b, "dist": dist, "mismatch": best[0], "way": math.atan2(ahead.x, ahead.z)}


def loop_still(p, lo=None, hi=None, fps=60, least_s=6.0, fade_s=1.2):
    """An idle's loop: standing, no steps to cut on — the two frames at least `least_s` apart whose poses (and hips)
    match best, the end cross-faded into what leads into the start. The root kept where it is (a still body: its
    small drift over the cut taken out)."""
    lo = lo or 0
    hi = hi or p.n
    K = max(2, round(fade_s * fps))
    best = None
    step = max(1, fps // 10)
    for a in range(max(lo, K), hi, step):
        for b in range(a + round(least_s * fps), hi, step):
            d = _rot_dist(p.R[a], p.R[b], skip=()) + 10 * (p.hips_pos[a] - p.hips_pos[b]).length
            if best is None or d < best[0]:
                best = (d, a, b)
    if best is None:
        raise RuntimeError("no still loop: the take's too short")
    _, a, b = best
    N = b - a
    ra = Vector((p.root[a][0], 0, p.root[a][1]))
    way = p.root[a][2]
    M = Matrix.Rotation(-way, 3, "Y")

    def Tw(v):
        q = M @ (v - ra)
        q.y = v.y
        return q

    rb = Tw(Vector((p.root[b][0], 0, p.root[b][1])))
    ey = p.root[b][2] - p.root[a][2]
    roots, Rs, hps = [], [], []
    free = {S: [] for S in SIDES}
    pins = {S: [] for S in SIDES}
    near = {S: [] for S in SIDES}
    cs = {S: [] for S in SIDES}
    pole = {S: [] for S in SIDES}
    for i in range(N):
        k = a + i
        j = k - N
        w = 0.0
        if i >= N - K:
            u = (i - (N - K) + 1) / K
            w = u * u * (3 - 2 * u)
        # (the root: its drift over the cut spread out, so the end is the start)
        f = i / N
        q = Tw(Vector((p.root[k][0], 0, p.root[k][1])))
        roots.append((q.x - rb.x * f, q.z - rb.z * f, p.root[k][2] - way - ey * f))
        if w > 0:
            Rs.append({jn: p.R[k][jn].to_quaternion().slerp(p.R[j][jn].to_quaternion(), w).to_matrix() for jn in p.R[k]})
            hps.append(p.hips_pos[k].lerp(p.hips_pos[j], w))
        else:
            Rs.append(p.R[k])
            hps.append(p.hips_pos[k])
        for S in SIDES:
            fk = Tw(p.free[S][k])
            pk = p.pins[S][k]
            pk = None if pk is None else [pk[0], Tw(pk[1]), pk[2]]
            if w > 0:
                fk = fk.lerp(Tw(p.free[S][j]), w)
                pj = p.pins[S][j]
                if pk is not None and pj is not None:
                    # (a standing foot's spot: the start's, eased to across the fade — a shuffle, never a slide
                    # while it's down: the fade's only taken while both are held, and a held point moves at most
                    # the drift)
                    pk = [pk[0], pk[1].lerp(Tw(pj[1]), w), min(pk[2], pj[2])]
            free[S].append(fk)
            pins[S].append(pk)
            near[S].append(None if p.near[S][k] is None else [Tw(x) for x in p.near[S][k]])
            cs[S].append(p.cs[S][k])
            # (the knee's way cross-faded too: left as it was, both legs turned 2° at the join)
            pole[S].append(p.pole[S][k].lerp(p.pole[S][j], w).normalized() if w > 0 else p.pole[S][k])
    cyc = Prep(n=N, fps=p.fps, root=roots, R=Rs, hips_pos=hps, pole=pole, free=free, pins=pins, near=near, cs=cs,
               dist=0.0, still=True)
    return cyc, {"from": a, "to": b, "dist": 0.0, "mismatch": best[0]}


def one_shot(p, lo, hi):
    """A clip that plays once (a start, a stop): frames [lo, hi), its root from the origin and its heading 0 at its
    first frame — root motion the graph applies from wherever the body is."""
    lo = lo or 0
    hi = hi or p.n
    ra = Vector((p.root[lo][0], 0, p.root[lo][1]))
    way = p.root[lo][2]
    M = Matrix.Rotation(-way, 3, "Y")

    def Tw(v):
        q = M @ (v - ra)
        q.y = v.y
        return q

    sl = slice(lo, hi)
    roots = []
    for k in range(lo, hi):
        q = Tw(Vector((p.root[k][0], 0, p.root[k][1])))
        roots.append((q.x, q.z, p.root[k][2] - way))
    pins = {S: [None if x is None else [x[0], Tw(x[1]), x[2]] for x in p.pins[S][sl]] for S in SIDES}
    near = {S: [None if x is None else [Tw(q) for q in x] for x in p.near[S][sl]] for S in SIDES}
    out = Prep(n=hi - lo, fps=p.fps, root=roots, R=p.R[sl], hips_pos=p.hips_pos[sl],
               pole={S: p.pole[S][sl] for S in SIDES}, free={S: [Tw(v) for v in p.free[S][sl]] for S in SIDES},
               pins=pins, near=near, cs={S: p.cs[S][sl] for S in SIDES}, dist=0.0)
    x1, z1, _ = roots[-1]
    return out, {"from": lo, "to": hi, "dist": math.hypot(x1, z1), "mismatch": 0.0}
