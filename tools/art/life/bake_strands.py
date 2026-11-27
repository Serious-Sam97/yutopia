# Plan 132 — the strand sheet: tufts of real strands (Blender hair curves, real width, ~0.07 mm) rendered in
# Cycles, orthographic, into one sheet every hair card in the game samples. Not a colour: data, the game colours
# it (life-people.ts HAIR_PIECE) —
#   R  the strand's own id (0…1, random a strand: its shade, its highlight's shift)
#   G  along it, root 0 → tip 1 (darker at the root, lighter and thinner at the tip)
#   B  depth in the tuft, back 0 → front 1 (the strands behind darker: the tuft's own shadow)
#   A  coverage (the strands themselves, anti-aliased by Cycles' pixel filter)
# The sheet: COLS × ROWS tiles, each a tuft, its root at the tile's top (v = 1 in glTF's flipped v: the game reads
# `tuft(col, row)` from hair.py's CARD_TILES), the length down the tile.
#   blender -b --factory-startup -P tools/art/life/bake_strands.py -- OUT.png [straight|wavy|curly]
import math
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "/tmp/strands.png")
KIND = argv[1] if len(argv) > 1 else "straight"
SIZE = int(os.environ.get("SHEET_SIZE", "2048"))
COLS, ROWS = 16, 1
TW, TL = 0.02, 0.32  # a tile: 2 cm wide, 32 cm long (128 × 2048 px at 2048): long cards stretch it little
rng = np.random.default_rng({"straight": 11, "wavy": 23, "curly": 37}.get(KIND, 5))

# each tile's tuft: (strands, spread at the root 0…1 of the tile, clumped at the tip 0…1, length spread, kind)
# — the first row the inner volume and the middle (dense, wide), the second the outer layer and the wisps
TUFTS = [
    (520, 0.92, 0.25, 0.10), (460, 0.88, 0.35, 0.15), (420, 0.85, 0.45, 0.12), (380, 0.80, 0.30, 0.20),
    (340, 0.82, 0.55, 0.18), (300, 0.75, 0.40, 0.25), (260, 0.70, 0.60, 0.22), (240, 0.72, 0.50, 0.30),
    (200, 0.65, 0.65, 0.25), (170, 0.60, 0.55, 0.30), (140, 0.55, 0.70, 0.28), (120, 0.50, 0.60, 0.35),
    (90, 0.45, 0.75, 0.30), (60, 0.40, 0.70, 0.35), (36, 0.35, 0.80, 0.40), (18, 0.30, 0.85, 0.45),
]


def wave(kind, t, phase, amp_k):
    """The strand's sideways offset (m) and its depth offset along its length t (m) for a curl kind."""
    if kind == "wavy":
        a = 0.0016 * amp_k
        return a * np.sin(2 * math.pi * t / 0.022 + phase), 0.4 * a * np.cos(2 * math.pi * t / 0.022 + phase)
    if kind == "curly":
        # (ringlets: a clump's strands curl together — its phase shared, a little spread — wider at the ends)
        a = 0.0032 * amp_k * (0.6 + 0.4 * np.clip(t / 0.15, 0, 1))
        return a * np.sin(2 * math.pi * t / 0.028 + phase), a * np.cos(2 * math.pi * t / 0.028 + phase)
    return 0.00025 * amp_k * np.sin(2 * math.pi * t / 0.05 + phase), 0.0 * t


def tuft(cx, top, spec):
    n, spread, clump, lvar = spec
    sizes, pts, radii, ids, along, depth = [], [], [], [], [], []
    seg = 24 if KIND == "straight" else 140
    ph_tuft = rng.random() * 2 * math.pi
    # (curly: the tile holds two or three ringlets side by side, each its strands round one line, curling together)
    rings = [(-TW * 0.22, rng.random() * 6.3), (TW * 0.22, rng.random() * 6.3)] if KIND == "curly" else None
    if rings and spread > 0.7:
        rings.append((0.0, rng.random() * 6.3))
    if rings:
        n = int(n * 0.6)
    for _ in range(n):
        # (thick in the middle, thinning to the tile's edges: a card's sides fade, never a straight edge)
        x0 = float(np.clip(rng.normal(0, TW * spread * 0.24), -TW * 0.47, TW * 0.47))
        if rings:
            rc, ph_tuft = rings[rng.integers(len(rings))]
            x0 = rc + rng.normal(0, 0.0012)
        z0 = (rng.random() - 0.5) * 0.004
        ln = TL * 0.97 * (1 - lvar * rng.random() ** 1.5)
        # (the tip pulled toward the tuft's line, more for a clumped one; a little lean of its own)
        x1 = (x0 if rings else x0 * (1 - clump)) + rng.normal(0, 0.0006) + (rng.random() - 0.5) * TW * (0.02 if rings else 0.08)
        # (a stray: one in twelve wanders off its tuft)
        if rng.random() < 0.08:
            x1 = float(np.clip(x1 + rng.normal(0, TW * 0.18), -TW * 0.48, TW * 0.48))
        t = np.linspace(0, 1, seg)
        # (straight down most of its length — a strand drifting across the sheet's rows, stretched along a long
        # card, read as a ladder — gathered toward its tuft only near the tip)
        ease = np.clip((t - 0.55) / 0.45, 0, 1) ** 1.6
        x = x0 + (x1 - x0) * ease
        ph = (ph_tuft + rng.normal(0, 0.18)) if KIND != "straight" else rng.random() * 2 * math.pi
        wx, wz = wave(KIND, t * ln, ph, 0.9 + 0.2 * rng.random())
        x = x + wx * np.clip(t * 4, 0, 1)
        z = z0 + wz
        # (each strand starts a little below the tile's top: a card's root end fades in, not a hard line)
        y = top - TL * 0.1 * rng.random() ** 0.7 - t * ln * 0.9
        pts.append(np.stack([cx + x, z, y], 1))
        sizes.append(seg)
        r0 = 0.000038 + 0.000012 * rng.random()
        radii.append(r0 * (1 - 0.75 * t**2))
        ids.append(np.full(seg, rng.random()))
        along.append(t * ln / (TL * 0.97))
        depth.append(np.full(seg, (z0 + 0.002) / 0.004))
    return sizes, pts, radii, ids, along, depth


sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
cu = bpy.data.hair_curves.new("strands")
allS, allP, allR, allI, allA, allD = [], [], [], [], [], []
for i, spec in enumerate(TUFTS):
    c, r = i % COLS, i // COLS
    cx = (c + 0.5) * TW
    top = (ROWS - r) * TL - 0.001
    s, p, rr, ii, aa, dd = tuft(cx, top, spec)
    allS += s
    allP += p
    allR += rr
    allI += ii
    allA += aa
    allD += dd
cu.add_curves(allS)
P = np.concatenate(allP).astype(np.float32)
cu.position_data.foreach_set("vector", P.ravel())
if "radius" not in cu.attributes:
    cu.attributes.new("radius", "FLOAT", "POINT")
cu.attributes["radius"].data.foreach_set("value", np.concatenate(allR).astype(np.float32))
for nm, vals in (("sid", allI), ("salong", allA), ("sdepth", allD)):
    a = cu.attributes.new(nm, "FLOAT", "POINT")
    a.data.foreach_set("value", np.concatenate(vals).astype(np.float32))
ob = bpy.data.objects.new("strands", cu)
sc.collection.objects.link(ob)

# the material: emission of the three data, flat (no light): R id, G along, B depth
mat = bpy.data.materials.new("data")
mat.use_nodes = True
nt = mat.node_tree
for n_ in list(nt.nodes):
    nt.nodes.remove(n_)
out = nt.nodes.new("ShaderNodeOutputMaterial")
em = nt.nodes.new("ShaderNodeEmission")
comb = nt.nodes.new("ShaderNodeCombineColor")
for k_, nm in enumerate(("sid", "salong", "sdepth")):
    at = nt.nodes.new("ShaderNodeAttribute")
    at.attribute_name = nm
    nt.links.new(at.outputs["Fac"], comb.inputs[k_])
nt.links.new(comb.outputs["Color"], em.inputs["Color"])
nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
cu.materials.append(mat)

cam_d = bpy.data.cameras.new("cam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = max(COLS * TW, ROWS * TL)
cam = bpy.data.objects.new("cam", cam_d)
sc.collection.objects.link(cam)
cam.location = (COLS * TW / 2, -1.0, ROWS * TL / 2)
cam.rotation_euler = (math.pi / 2, 0, 0)
sc.camera = cam
sc.render.engine = "CYCLES"
try:
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"
    pr.refresh_devices()
    for d in pr.devices:
        d.use = True
    sc.cycles.device = "GPU"
except Exception:
    pass
sc.cycles.samples = int(os.environ.get("SHEET_SAMPLES", "64"))
sc.cycles.use_denoising = False
sc.cycles.filter_width = 1.2
sc.render.film_transparent = True
sc.render.resolution_x = int(SIZE)
sc.render.resolution_y = int(SIZE)
cam_d.ortho_scale = ROWS * TL  # (a square sheet: 16 × 2 cm wide = 32 cm long)
sc.view_settings.view_transform = "Raw" if "Raw" in [v.identifier for v in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items] else "Standard"
sc.display_settings.display_device = "sRGB"
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
sc.render.image_settings.color_depth = "8"
sc.render.filepath = OUT
if hasattr(sc.cycles, "curve_shape"):
    sc.cycles.curve_shape = "THICK"
bpy.ops.render.render(write_still=True)
print("wrote", OUT)
sys.stdout.flush()
