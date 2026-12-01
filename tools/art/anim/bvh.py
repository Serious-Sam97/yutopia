# Plan 137 phase 0 — a BVH file read into mathutils: the joints, their rest offsets and every frame's world places
# and turns. Pure Python (Blender's mathutils), so the same reader serves CMU's and 100STYLE's files.
#
# A BVH joint's channels turn it in the order written (e.g. "Zrotation Yrotation Xrotation" = Rz·Ry·Rx, applied
# to the child's offset right to left); the root's three position channels place it. At rest (every channel 0)
# the skeleton stands as its offsets say — CMU's and XSens' a T-pose.
import math

from mathutils import Matrix, Quaternion, Vector


class Joint:
    __slots__ = ("name", "parent", "offset", "channels", "children", "end", "index")

    def __init__(self, name, parent):
        self.name = name
        self.parent = parent
        self.offset = Vector((0, 0, 0))
        self.channels = []
        self.children = []
        self.end = None  # an End Site's offset (the last bone's tip)
        self.index = 0  # the first of its channels in a frame's numbers


class BVH:
    def __init__(self, path):
        self.path = path
        self.joints = []
        self.by = {}
        self.frames = []
        self.dt = 1 / 30
        self._read(open(path).read().split())

    def _read(self, tok):
        i = 0
        stack = []
        cur = None
        ch = 0
        while True:
            t = tok[i]
            if t in ("ROOT", "JOINT"):
                name = tok[i + 1]
                j = Joint(name, stack[-1] if stack else None)
                if j.parent:
                    j.parent.children.append(j)
                self.joints.append(j)
                self.by[name] = j
                cur = j
                i += 2
            elif t == "End":
                # End Site { OFFSET x y z }
                cur.end = Vector((float(tok[i + 4]), float(tok[i + 5]), float(tok[i + 6])))
                i += 8
                continue
            elif t == "{":
                stack.append(cur)
                i += 1
            elif t == "}":
                stack.pop()
                cur = stack[-1] if stack else None
                i += 1
            elif t == "OFFSET":
                cur.offset = Vector((float(tok[i + 1]), float(tok[i + 2]), float(tok[i + 3])))
                i += 4
            elif t == "CHANNELS":
                n = int(tok[i + 1])
                cur.channels = tok[i + 2 : i + 2 + n]
                cur.index = ch
                ch += n
                i += 2 + n
            elif t == "MOTION":
                break
            else:
                i += 1
        n = int(tok[i + 2])
        self.dt = float(tok[i + 5])
        i += 6
        for f in range(n):
            self.frames.append([float(x) for x in tok[i : i + ch]])
            i += ch

    @property
    def fps(self):
        return 1 / self.dt

    def local(self, j, f):
        """A joint's turn (Matrix3) and its place under its parent (with the root's channels) in frame `f`."""
        vals = self.frames[f]
        R = Matrix.Identity(3)
        pos = j.offset.copy()
        for k, c in enumerate(j.channels):
            v = vals[j.index + k]
            if c.endswith("rotation"):
                R = R @ Matrix.Rotation(math.radians(v), 3, c[0].upper())
            elif c.endswith("position"):
                pos["XYZ".index(c[0].upper())] = v
        return R, pos

    def world(self, f):
        """Every joint's world turn and place in frame `f` (or the rest, f = None): {name: (R Matrix3, pos)}."""
        out = {}
        for j in self.joints:
            if f is None:
                R, pos = Matrix.Identity(3), j.offset.copy()
            else:
                R, pos = self.local(j, f)
            if j.parent is None:
                out[j.name] = (R, pos)
            else:
                pr, pp = out[j.parent.name]
                out[j.name] = (pr @ R, pp + pr @ pos)
        return out


def q_of(m):
    return m.to_quaternion()


__all__ = ["BVH", "Joint", "q_of", "Quaternion"]
