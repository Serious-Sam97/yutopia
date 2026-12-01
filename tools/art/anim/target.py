# Plan 137 phase 0 — the game's rig, as a captured clip is retargeted onto it.
#
# The game poses 25 joints (chars/rig.ts): each an Euler (three.js "XYZ" = mathutils "ZYX") under its parent, none
# turned at rest; the person faces +z, x is their own left, y up. At rest the arms hang straight down (life.ts turns
# the file's arms down and binds the mesh back), the legs are the rig's (chars/moves.ts THIGH, SHIN, ANKLE, BALL;
# the life leg is fitted to them after: model.ts fitLeg). The trunk's and arms' places are the new body's
# (public/life/person-<who>-bs.glb, its skin's joints), the arms turned down as life.ts does.
#
# A pose is only angles, and the legs are the rig's on both bodies, so one clip serves the man and the woman.
import json
import math
import os
import struct
import sys

from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "../../.."))
sys.path.insert(0, os.path.join(ROOT, "tools/art/skate-anim"))
import rig as skate_rig  # noqa: E402  (the rig's leg numbers, read from moves.ts; the leg's IK; the Euler order)

THIGH, SHIN, ANKLE, BALL, HIP_H = skate_rig.THIGH, skate_rig.SHIN, skate_rig.ANKLE, skate_rig.BALL, skate_rig.HIP_H
JOINTS = skate_rig.JOINTS
PARENT = skate_rig.PARENT
e2m = skate_rig.e2m
m2e = skate_rig.m2e


def _glb(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20 : 20 + n])


def _trs(nd):
    t = Vector(nd.get("translation", [0, 0, 0]))
    r = nd.get("rotation", [0, 0, 0, 1])
    q = Quaternion((r[3], r[0], r[1], r[2]))
    s = nd.get("scale", [1, 1, 1])
    return Matrix.Translation(t) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((s[0], s[1], s[2], 1))


class Target:
    """One body's rest (the rig's frame): each joint's offset under its parent, the arms straight down."""

    def __init__(self, who="man"):
        j = _glb(os.path.join(ROOT, f"apps/client/public/life/person-{who}-bs.glb"))
        nodes = j["nodes"]
        parent = {}
        for i, nd in enumerate(nodes):
            for c in nd.get("children", []):
                parent[c] = i
        world = {}

        def w(i):
            if i in world:
                return world[i]
            m = _trs(nodes[i])
            if i in parent:
                m = w(parent[i]) @ m
            world[i] = m
            return m

        at = {}
        for i, nd in enumerate(nodes):
            if nd.get("name") in JOINTS:
                at[nd["name"]] = w(i).translation.copy()
        # (life.ts: each upper arm turned straight down about its shoulder, then each forearm about its elbow)
        down = Vector((0, -1, 0))
        for top, nxt in (("shoulderL", "elbowL"), ("elbowL", "wristL"), ("shoulderR", "elbowR"), ("elbowR", "wristR")):
            q = (at[nxt] - at[top]).normalized().rotation_difference(down)
            o = at[top].copy()
            for k in JOINTS:
                p = PARENT[k]
                under = False
                while p:
                    if p == top:
                        under = True
                        break
                    p = PARENT[p]
                if under:
                    at[k] = q @ (at[k] - o) + o
        self.at = at
        self.file = {k: (at[k] - at[PARENT[k]]) if PARENT[k] else at[k].copy() for k in JOINTS}
        off = {k: v.copy() for k, v in self.file.items()}
        for S in "LR":
            off[f"knee{S}"] = Vector((0, -THIGH, 0))
            off[f"ankle{S}"] = Vector((0, -SHIN, 0))
            off[f"toe{S}"] = Vector((0, -ANKLE, BALL))
        self.off = off
        self.rest_hips = at["hips"].copy()
        self.life_hip_y = self.rest_hips.y + self.file["thighL"].y
        self.who = who

    # (the skate rig's interface, for its leg IK)
    def thigh_at(self, S, hips_pos, hips_rot):
        return hips_pos + hips_rot @ self.file[f"thigh{S}"] + Vector((0, HIP_H - self.life_hip_y, 0))

    def fk(self, pose, lift):
        """Every joint's place and turn (the rig's frame): {joint: (pos, rot)}."""
        out = {}
        for name in JOINTS:
            R = e2m(pose.get(name, (0.0, 0.0, 0.0)))
            par = PARENT[name]
            if par is None:
                out[name] = (self.rest_hips + Vector(lift), R)
                continue
            pp, pr = out[par]
            pos = self.thigh_at(name[-1], pp, pr) if name.startswith("thigh") else pp + pr @ self.off[name]
            out[name] = (pos, pr @ R)
        return out


def soft_limit(v, lo, hi, knee=0.75):
    """`v` kept within [lo, hi] smoothly: as it is to `knee` of the way to a limit, then easing onto it (never
    reaching it) — a hard clamp snapped a pivoting foot round where its turn passed the ankle's reach."""
    for lim, sgn in ((hi, 1), (lo, -1)):
        start = lim * knee
        if sgn * v > sgn * start:
            room = abs(lim - start)
            over = abs(v - start)
            return start + sgn * room * (1 - math.exp(-over / room))
    return v


def leg_ik(rig, S, hips_pos, hips_rot, ankle, pole, foot_rot):
    """The rig's leg (the skate's solver: thigh Euler, knee bend), the ankle's Euler within a real one's reach by a
    soft limit (the skate's clamps it hard)."""
    th, bend, _ = skate_rig.leg_ik(rig, S, hips_pos, hips_rot, ankle, pole, foot_rot)
    Wt = hips_rot @ e2m(th)
    Ws = Wt @ Matrix.Rotation(bend, 3, "X")
    ae = m2e(Ws.inverted() @ foot_rot)
    ae = (soft_limit(ae[0], -0.85, 0.95), soft_limit(ae[1], -0.45, 0.45), soft_limit(ae[2], -0.4, 0.4))
    return th, bend, ae


__all__ = ["Target", "leg_ik", "THIGH", "SHIN", "ANKLE", "BALL", "HIP_H", "JOINTS", "PARENT", "e2m", "m2e", "math"]
