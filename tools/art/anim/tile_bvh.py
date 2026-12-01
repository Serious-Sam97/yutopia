# Plan 137 phase 15 — a one-cycle loop (Mixamo's sprint: its last frame its first again) repeated `n` times, each
# repeat's root carried on by the cycle's own travel, so the loop pipeline (two strikes a cycle apart) can cut it.
#   python3 -I tools/art/anim/tile_bvh.py in.bvh out.bvh [n=3]
import sys

src, out = sys.argv[1], sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 3
head, mot = open(src).read().split("MOTION")
lines = mot.strip().split("\n")
frames = [[float(x) for x in ln.split()] for ln in lines[2:]]
dt = lines[1].split()[-1]
cycle = frames[:-1]
# (the root's place — the first joint's first three channels — on by the cycle's travel each repeat)
d = [frames[-1][k] - frames[0][k] for k in range(3)]
d[1] = 0.0
rows = []
for r in range(n):
    for f in cycle:
        g = list(f)
        for k in (0, 2):
            g[k] += r * d[k]
        rows.append(" ".join(f"{x:.6f}" for x in g))
open(out, "w").write(head + "MOTION\n" + f"Frames: {len(rows)}\nFrame Time: {dt}\n" + "\n".join(rows) + "\n")
print(f"wrote {out}: {len(rows)} frames ({n} × {len(cycle)}), the cycle's travel {d[0]:.1f}, {d[2]:.1f}")
