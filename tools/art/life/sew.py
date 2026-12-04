# Plan 134 — garments sewn and simulated on the body (F1a): a garment's cloth drawn loose round the body (its
# torso the body's own outline with the hollows bridged — no cloth wraps under a chest or into a spine — and its
# sleeves round the arms, a little ease all round), cut to its neckline, hem and sleeves, then let fall onto the
# body by Blender's cloth simulation, so its drape, folds and the hollows it spans are the cloth's own. Then its
# edges finished (a neck's rib band, folded hems with the cloth's thickness), brought back to the body's rest pose,
# weighted to the skin under it, given the body's shapes (ages, builds) and its cut codes (`_wear`, `_neck`), UVs in
# metres round the body as the game's garments have, and written as the wardrobe's file.
#
# The body is simulated in an A pose (arms 45° down): at rest the arms hang against the sides and the cloth would
# be pinched between them; the simulated cloth is brought back to the rest pose by the inverse of its skinning.
#
#   blender -b <dbg bs-WHO.blend: build_bs.py with BS_DEBUG> -P tools/art/life/sew.py -- OUT_DIR GARMENT[,…] [--stills DIR]
#
# (plan 162 phase 3) The game's files then fitted to the garment budget (12k) at the file, every point's attributes,
# weights, shapes and live-cloth links kept: cd apps/client; node --experimental-strip-types tools/glb-lod.mts fit 11800 FILE…
# writes OUT_DIR/GARMENT.glb (OUT_DIR: apps/client/public/life/wear-WHO-bs)
import base64
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
WANT = argv[1].split(",")
STILLS = argv[argv.index("--stills") + 1] if "--stills" in argv else None
WHO = "woman" if "woman" in os.path.basename(bpy.data.filepath) else "man"


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── the garments' cuts (metres; heights off the body's own joints) ──────────────────────────────────────
# ease: how much bigger than the body round the chest, the waist, the arm (m off the bridged outline); hem: off
# the hips' joint; neck: how far under the neck's joint the neckline is behind, scoop how much lower in front;
# sleeve: its length as a share of the upper arm (shoulder → elbow); fabric: the library's cloth (photo, CC0)
SEWN = {
    "top-tee": {"live": True, "sleeve_geo": True, "ease": (0.016, 0.022, 0.011), "hem": -0.045, "neck": 0.04, "scoop": 0.035, "sleeve": 0.45,
                "fabric": "jersey", "rib": 0.016, "hem_fold": 0.018,
                "cloth": {"mass": 0.3, "tension": 30, "compression": 30, "shear": 20, "bending": 0.3}},
    # (plan 134 phase 2: the tee with long sleeves, a rib cuff gathered at the wrist as the hoodie's)
    "top-longtee": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "drape_from": 0.26, "arm_clear_below": 0.16, "ease": (0.016, 0.022, 0.016), "hem": -0.045, "neck": 0.04,
                    "scoop": 0.035, "sleeve": 1.95, "cuff": 0.012, "fabric": "jersey", "rib": 0.016, "hem_fold": 0.018,
                    "cloth": {"mass": 0.3, "tension": 30, "compression": 30, "shear": 20, "bending": 0.3}},
    # (a crop top: the tee cut short over the midriff, its hem a little loose)
    "top-crop": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "swing_hem": 0.015, "tuck": 0.014, "drape_from": 0.26, "arm_clear_below": 0.16,
                 "ease": (0.016, 0.026, 0.011), "hem": 0.13, "neck": 0.04, "scoop": 0.04, "sleeve": 0.45, "fabric": "jersey",
                 "rib": 0.016, "hem_fold": 0.016, "over_bottoms": 0.0,
                 "cloth": {"mass": 0.3, "tension": 30, "compression": 30, "shear": 20, "bending": 0.3}},
    # (a tank top: no sleeves, the armholes cut in past the shoulders and deep under the arms, a deep scoop; no
    # armpit layer — sleeveless, the armpit is there to be seen)
    "top-tank": {"live": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear": False, "no_lifts": True, "lower_no_arms": True,
                 "edge_relax": (4, 12),
                 # (0.008 → 0.014, plan 137 round 17: on the broader shoulders the fold's inner edge left a slit at the
                 # armhole's front and the skin showed through it)
                 "armhole_fold": 0.014,
                 "ease": (0.018, 0.024, 0.011), "hem": -0.03, "neck": 0.05, "scoop": 0.13, "sleeve": 0.02, "armhole": 0.03,
                 "armhole_reach": 0.115, "armhole_arm": 0.75, "fabric": "jersey", "rib": 0.01, "hem_fold": 0.016, "edge_local": True,
                 "cloth": {"mass": 0.25, "tension": 30, "compression": 30, "shear": 20, "bending": 0.25}},
    # (a polo: the tee's short sleeves (hemmed), a higher round neck with a folded collar round it, a two-button placket)
    "top-polo": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "drape_from": 0.26, "arm_clear_below": 0.16,
                 "ease": (0.018, 0.024, 0.014), "hem": -0.06, "neck": 0.025, "scoop": 0.025, "sleeve": 0.5, "fabric": "jersey",
                 "neck_band": "facing", "rib": 0.012, "hem_fold": 0.02, "placket": 0.1, "buttons": 2, "fold_collar": True,
                 "collar_stand": 0.028, "collar_fall": 0.045, "collar_span": 162, "edge_local": True,
                 "cloth": {"mass": 0.32, "tension": 30, "compression": 30, "shear": 20, "bending": 0.35}},
    # (a henley: the long-sleeve tee with a buttoned placket from the neck, three buttons)
    "top-henley": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "drape_from": 0.26,
                   "arm_clear_below": 0.16, "ease": (0.016, 0.022, 0.016), "hem": -0.045, "neck": 0.04, "scoop": 0.045,
                   "sleeve": 1.95, "cuff": 0.012, "placket": 0.12, "buttons": 3, "fabric": "jersey", "rib": 0.016, "hem_fold": 0.018,
                   "cloth": {"mass": 0.3, "tension": 30, "compression": 30, "shear": 20, "bending": 0.3}},
    # (a shirt: woven cotton, crisper and looser than jersey; a collar on a stand, buttoned down the whole front, a
    # cuff band at each wrist, its tail longer front and back, curved up at the sides — worn out over the trousers)
    "top-shirt": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "arm_clear": False, "ease": (0.02, 0.027, 0.005), "sleeve_pct": 65, "forearm_ease": 0.8, "lower_friction": 3, "hem": -0.1, "hem_settle": True, "straight": True, "tail": 0.05, "tail_power": 4, "neck": 0.022,
                  "scoop": 0.03, "sleeve": 1.95, "cuff": 0.016, "cuff_fold": 0.055, "cuff_thick": 0.0035, "fabric": "linen",
                  "neck_band": "facing", "rib": 0.012, "hem_fold": 0.008, "placket": 0.5, "placket_to_hem": True,
                  "placket_half": 0.015, "buttons": 7, "fold_collar": True, "collar_stand": 0.026, "collar_fall": 0.038, "collar_tip_from": 125,
                  "collar_drop": 1.3, "collar_flare": 0.03,
                  "collar_span": 170, "edge_local": True, "over_bottoms": 0.03,
                  "cloth": {"mass": 0.28, "tension": 30, "compression": 30, "shear": 20, "bending": 0.6}},
    # (the shirt buttoned to the collar, with a tie)
    # (plan 134 phase 5: tucked in, as a shirt with a tie is — its hem 3 cm under the trousers' waistband top (a bottom's
    # top is 3 cm over the thighs' joints), its last 8 cm drawn in to 4 mm off the skin, under the trousers' cloth: the
    # band, drawn over it, is the line. Its hem doesn't swing on Jolt — it would pull out of the band)
    "top-shirttie": {"tie": True, "tie_knot": 0.05, "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "arm_clear": False, "ease": (0.02, 0.027, 0.005), "sleeve_pct": 65, "forearm_ease": 0.8, "lower_friction": 3, "hem": -0.1, "hem_thigh": 0.0, "hem_gather": (0.08, 0.004), "swing_hem": 0.0, "hem_settle": True, "straight": True, "neck": 0.022,
                  "scoop": 0.03, "sleeve": 1.95, "cuff": 0.016, "cuff_fold": 0.055, "cuff_thick": 0.0035, "fabric": "linen",
                  "neck_band": "facing", "rib": 0.012, "hem_fold": 0.008, "placket": 0.5, "placket_to_hem": True,
                  "placket_half": 0.015, "buttons": 7, "fold_collar": True, "collar_stand": 0.026, "collar_fall": 0.038, "collar_tip_from": 125,
                  "collar_drop": 1.3, "collar_flare": 0.03,
                  "collar_span": 162, "edge_local": True, "over_bottoms": 0.03,
                  "cloth": {"mass": 0.28, "tension": 30, "compression": 30, "shear": 20, "bending": 0.6}},
    # (a flannel: the shirt in brushed cotton twill, heavier and softer, a little looser; two chest pockets with
    # buttoned flaps)
    "top-flannel": {"chest_pockets": True, "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "arm_clear": False, "ease": (0.022, 0.03, 0.006), "sleeve_pct": 65, "forearm_ease": 0.8, "lower_friction": 3, "hem": -0.1, "hem_settle": True, "straight": True, "tail": 0.05, "tail_power": 4, "neck": 0.022,
                  "scoop": 0.03, "sleeve": 1.95, "cuff": 0.016, "cuff_fold": 0.055, "cuff_thick": 0.0035, "fabric": "twill",
                  "neck_band": "facing", "rib": 0.012, "hem_fold": 0.008, "placket": 0.5, "placket_to_hem": True,
                  "placket_half": 0.015, "buttons": 7, "fold_collar": True, "collar_stand": 0.026, "collar_fall": 0.038, "collar_tip_from": 125,
                  "collar_drop": 1.3, "collar_flare": 0.03,
                  "collar_span": 170, "edge_local": True, "over_bottoms": 0.033,
                  "cloth": {"mass": 0.36, "tension": 30, "compression": 30, "shear": 20, "bending": 1.0}},
    # (long sleeves past 1: 2 the wrist; `flare` the skirt's widening a metre below the hips; `hood` a hood lying on
    # the back; `vee` a V neck: its depth, its half width; `band` at the neck: a facing laid flat, not a rib)
    "top-hoodie": {"live": True, "over_bottoms": 0.032, "arm_clear_below": 0.16, "ease": (0.03, 0.04, 0.03), "hem": -0.075, "neck": 0.03, "scoop": 0.03, "sleeve": 1.97,
                   "fabric": "jersey", "rib": 0.016, "hem_fold": 0.055, "neck_band": "facing", "hood": True, "faces": 8000,
                   "cuff": 0.007, "cords": True, "hood_reach": 140,
                   # (fleece: heavy and stiff — moved as the tee's jersey it fluttered like a thin shirt; its folds
                   # big and soft, held by the faces' angles, damped, little swing — stiffer than this the angles'
                   # bending went unstable and crumpled)
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5}, "sleeve_geo": True, "hem_level": 0.35,
                   "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 0.8}},
    # (a crew-neck sweater: a fine knit, loose (in the library's boucle the photograph's grain turned at the sleeve's
    # seam over the shoulder in patches); its hem band not levelled (levelled, over the woman's seat the band parted
    # from the cloth and its inside hung below it in shards); a rib round the neck, at the wrists gathered, a rib band at the hem
    # pulled level — the hoodie's knit and weight, without its hood, pouch or cords)
    "top-sweater": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                    "over_bottoms": 0.032, "ease": (0.026, 0.034, 0.012), "sleeve_pct": 70, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.06, "neck": 0.035, "scoop": 0.035,
                    "sleeve": 1.97, "fabric": "jersey", "rib": 0.02, "hem_fold": 0.05, "cuff": 0.007,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5},
                    "cloth": {"mass": 0.45, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (a crew-neck sweatshirt: the hoodie's fleece and cut — looser than the sweater, its deep rib band at the hem, rib
    # cuffs, a rib round the neck — without the hood, pouch or cords; missed in phase 2, sewn 2026-11-29)
    "top-sweatshirt": {"live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                       "over_bottoms": 0.032, "ease": (0.03, 0.04, 0.03), "sleeve_pct": 70, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.075, "neck": 0.03, "scoop": 0.03,
                       "sleeve": 1.97, "fabric": "jersey", "rib": 0.016, "hem_fold": 0.055, "cuff": 0.007,
                       "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5},
                       "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 0.8}},
    # (a cardigan: the sweater's knit, a V neck to mid-chest, buttoned from its bottom down a band to the hem — five
    # buttons; a little longer (looser too, its shoulders crumpled over the V))
    "top-cardigan": {"vee": (0.155, 0.11), "vee_curve": 1.6, "vee_blend": 0.02, "vee_smooth": 10, "neck_band": "facing", "facing_fold": 0.022, "facing_side": 0.01, "edge_local": True, "placket": 0.4, "placket_to_hem": True, "placket_at_vee": True, "placket_half": 0.016, "buttons": 5, "vee_late": True, "calm_top": 0.1, "calm_hem": 0.15, "lift_no_top": True, "torso_ease": 4, "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                    "over_bottoms": 0.039, "ease": (0.026, 0.034, 0.012), "sleeve_pct": 70, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.06, "neck": 0.05, "scoop": 0.035,
                    "sleeve": 1.97, "fabric": "jersey", "rib": 0.02, "hem_fold": 0.05, "cuff": 0.01, "cuff_fold": 0.045, "cuff_thick": 0.004,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5},
                    "cloth": {"mass": 0.45, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (a fleece: a half-zip pullover in thick polar fleece, looser and heavier than the sweater; a stand collar, a
    # doubled band 4.5 cm high round the neck, and a zip from its top down the front)
    "top-fleece": {"turtle": True, "turtle_h": 0.045, "turtle_front": 0.1, "turtle_fall_to": 0.0, "turtle_in": 0.008, "turtle_gap": 0.01, "zip": 0.2, "neck_band": "facing", "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                    "over_bottoms": 0.037, "ease": (0.03, 0.04, 0.016), "sleeve_pct": 70, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.06, "neck": 0.012, "scoop": 0.01,
                    "sleeve": 1.97, "fabric": "jersey", "rib": 0.02, "hem_fold": 0.05, "cuff": 0.007,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5},
                    "cloth": {"mass": 0.5, "tension": 30, "compression": 30, "shear": 20, "bending": 1.1}},
    # (a turtleneck: the sweater with its neck rolled — up close round the neck and turned down over itself)
    "top-turtleneck": {"turtle": True, "turtle_h": 0.06, "neck_band": "facing", "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                    "over_bottoms": 0.032, "ease": (0.026, 0.034, 0.012), "sleeve_pct": 70, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.06, "neck": 0.028, "scoop": 0.012,
                    "sleeve": 1.97, "fabric": "jersey", "rib": 0.02, "hem_fold": 0.05, "cuff": 0.007,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 2e-3, "dihedral": 1, "damp": 0.8, "iter": 14, "swing": 0.5, "mass": 2.5},
                    "cloth": {"mass": 0.45, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (wool: heavy, stiff, damped; its long skirt free to swing)
    # (no gathered cuff: a coat's sleeve ends open — drawn gathered to the wrist, its band rode off the live
    # sleeve's rim and flapped on the hand; its layer for the armpits only, not the chest under it, which showed in
    # its V)
    "outer-coat": {"live": True, "sleeve_geo": True, "swing_hem": 0.08, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False,
                   # (heavier and stiffer than the hoodie's fleece: a coat hangs, its folds few and big)
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.8, "mass": 4},
                   "edge_thick": 0.006, "pad": 0.014,
                   # (a coat: its front edge, lapels, collar and buttons laid on — `front`; its sleeves to the wrist
                   # and closer, its hem level, its shoulders less square)
                   "front": True, "hem_level": 0.5,
                   "ease": (0.03, 0.045, 0.026), "hem": -0.36, "neck": 0.02, "scoop": 0.0, "vee": (0.2, 0.09),
                   "sleeve": 1.9, "flare": 0.18, "fabric": "wool", "rib": 0.016, "hem_fold": 0.03, "neck_band": "facing",
                   "faces": 9000, "over_bottoms": 0.03, "over_top": 0.012,
                   "cloth": {"mass": 0.6, "tension": 30, "compression": 30, "shear": 20, "bending": 2.0}},
    # (a puffer: the jacket's make in a quilted nylon shell — channels 9 cm apart round the body and 8 along the
    # sleeves, puffed 1.4 cm; looser over everything, its sleeves fuller, to the hip)
    "top-puffer": {"turtle": True, "turtle_h": 0.05, "turtle_front": 0.1, "turtle_fall_to": 0.0, "turtle_in": 0.01, "turtle_gap": 0.012, "zip": 0.7,
                   "neck_band": "facing", "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                   "calm_top": 0.06, "lift_no_top": True, "torso_ease": 4, "uv_faces": True,
                   "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12, "quilt": (0.09, 0.02, 0.08, 0.3), "quilt_pit": (0.1, 0.2),
                   "over_bottoms": 0.04, "over_bottoms_post": 0.045, "ease": (0.04, 0.05, 0.03), "sleeve_pct": 75, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.04,
                   "neck": 0.012, "scoop": 0.01, "sleeve": 1.97, "fabric": "linen", "rib": 0.02, "hem_fold": 0.03,
                   "cuff": 0.012, "cuff_fold": 0.03, "cuff_thick": 0.005, "cuff_axis": True, "faces": 9000,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 14, "swing": 0.4, "mass": 2.5},
                   "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.6}},
    # (a long puffer over a top: the puffer's make, looser and longer, to the top of the thigh, its channels fatter)
    "outer-puffer": {"turtle": True, "turtle_h": 0.05, "turtle_front": 0.1, "turtle_fall_to": 0.0, "turtle_in": 0.01, "turtle_gap": 0.012, "zip": 0.7,
                   "neck_band": "facing", "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                   "calm_top": 0.06, "lift_no_top": True, "torso_ease": 4, "uv_faces": True,
                   "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12, "quilt": (0.1, 0.024, 0.09, 0.3), "quilt_pit": (0.1, 0.2),
                   "over_bottoms": 0.04, "over_bottoms_post": 0.048, "over_top": 0.02, "lift_torso": False, "ease": (0.05, 0.06, 0.04), "sleeve_pct": 75, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.16,
                   "hem_gather": (0.09, 0.058),
                   "neck": 0.012, "scoop": 0.01, "sleeve": 1.97, "fabric": "linen", "rib": 0.02, "hem_fold": 0.03,
                   "cuff": 0.012, "cuff_fold": 0.03, "cuff_thick": 0.005, "cuff_axis": True, "faces": 9000,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 14, "swing": 0.4, "mass": 2.5},
                   "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.6}},
    # (a jacket: a twill zip jacket — a stand collar, a zip from its top to the hem, a waistband at the hip and
    # straight cuff bands; the shirts' slim sleeves, a little boxy; stiffer than a shirt)
    "top-jacket": {"turtle": True, "turtle_h": 0.045, "turtle_front": 0.1, "turtle_fall_to": 0.0, "turtle_in": 0.008, "turtle_gap": 0.01, "zip": 0.7,
                   "neck_band": "facing", "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear_below": 0.16,
                   "calm_top": 0.1, "calm_hem": 0.15, "lift_no_top": True, "torso_ease": 4, "uv_faces": True, "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12,
                   "over_bottoms": 0.037, "over_bottoms_post": 0.042, "ease": (0.032, 0.04, 0.022), "sleeve_pct": 65, "forearm_ease": 0.85, "lower_friction": 3, "hem": -0.02,
                   "neck": 0.012, "scoop": 0.01, "sleeve": 1.97, "fabric": "twill", "rib": 0.02, "hem_fold": 0.045,
                   "cuff": 0.01, "cuff_fold": 0.045, "cuff_thick": 0.004, "cuff_axis": True,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 14, "swing": 0.5, "mass": 3},
                   "cloth": {"mass": 0.5, "tension": 30, "compression": 30, "shear": 20, "bending": 1.4}},
    # (a blazer: the coat's make cut short — to below the seat, its shoulders padded, its waist taken in, its sleeves
    # slim to the wrist and open; a V to the chest's foot, two buttons at the waist; herringbone, stiff and heavy)
    "top-blazer": {"live": True, "sleeve_geo": True, "swing_hem": 0.04, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.6, "mass": 3.5},
                   "edge_thick": 0.006, "pad": 0.016, "front": True, "front_buttons": 2, "front_buttons_to": 0.1, "hem_level": 0.5,
                   "vee_late": True, "vee_blend": 0.02, "edge_local": True, "facing_fold": 0.012, "calm_top": 0.1, "calm_hem": 0.15,
                   "lift_no_top": True, "torso_ease": 4, "lapel_rows": 32, "lapel_h": (0.001, 0.008, 0.007, 0.001), "lapel_smooth": 12, "lapel_w": (0.016, 0.08), "collar_ends": (112, 0.9), "lapel_across": (0.25, 0.5, 0.75), "lapel_top": 0.86, "uv_faces": True, "tuck_rings": 1, "front_rows": 64, "front_h": 0.5, "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12,
                   "ease": (0.04, 0.032, 0.02), "sleeve_pct": 65, "forearm_ease": 0.8, "lower_friction": 3, "hem": -0.15,
                   "neck": 0.02, "scoop": 0.0, "vee": (0.24, 0.09), "sleeve": 1.95, "fabric": "herringbone", "rib": 0.016,
                   "hem_fold": 0.03, "neck_band": "facing", "faces": 8000, "over_bottoms": 0.03, "over_bottoms_post": 0.042,
                   "cloth": {"mass": 0.55, "tension": 30, "compression": 30, "shear": 20, "bending": 2.0}},
    # (a sportcoat over a top: the blazer's make in tweed, a little looser for what's under it and a little longer)
    "outer-sportcoat": {"live": True, "sleeve_geo": True, "swing_hem": 0.04, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.6, "mass": 3.5},
                   "edge_thick": 0.006, "pad": 0.016, "front": True, "front_buttons": 2, "front_buttons_to": 0.1, "hem_level": 0.5,
                   "vee_late": True, "vee_blend": 0.02, "edge_local": True, "facing_fold": 0.012, "calm_top": 0.1, "calm_hem": 0.15,
                   "lift_no_top": True, "torso_ease": 4, "lapel_rows": 32, "lapel_h": (0.001, 0.008, 0.007, 0.001), "lapel_smooth": 12, "lapel_w": (0.016, 0.08), "collar_ends": (112, 0.9), "lapel_across": (0.25, 0.5, 0.75), "lapel_top": 0.86, "uv_faces": True, "tuck_rings": 1, "front_rows": 64, "front_h": 0.5, "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12,
                   "ease": (0.04, 0.034, 0.022), "sleeve_pct": 65, "forearm_ease": 0.8, "hem": -0.17,
                   "neck": 0.02, "scoop": 0.0, "vee": (0.24, 0.09), "sleeve": 1.95, "fabric": "tweed", "rib": 0.016,
                   "hem_fold": 0.03, "neck_band": "facing", "faces": 8000, "over_bottoms": 0.03, "over_bottoms_post": 0.052, "over_top": 0.01, "cut_pad": (0.0, 0.0, 0.03), "cut_side": 0.07,
                   "cloth": {"mass": 0.55, "tension": 30, "compression": 30, "shear": 20, "bending": 2.0}},
    # (a vest over a top: a quilted gilet — the puffer's channels, stand collar and full zip, sleeveless as the tank
    # (its armholes cut, folded, weighted the trunk's), to the hip; worn over a long-sleeved top)
    "outer-vest": {"turtle": True, "turtle_h": 0.045, "turtle_front": 0.1, "turtle_fall_to": 0.0, "turtle_in": 0.01, "turtle_gap": 0.012, "zip": 0.65,
                   "neck_band": "facing", "live": True, "swing_pit": 0.0, "tuck": 0.014, "arm_clear": False, "no_lifts": True, "lower_no_arms": True,
                   "lift_torso": False, "edge_relax": (4, 12), "armhole_fold": 0.01, "armhole": 0.01, "armhole_reach": 0.12, "armhole_arm": 0.75,
                   "uv_faces": True, "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12,
                   "quilt": (0.1, 0.02, 0.1, 0.3), "quilt_pit": (0.08, 0.16), "quilt_armhole": (0.05, 0.11),
                   "over_bottoms": 0.04, "over_bottoms_post": 0.048, "over_top": 0.022, "ease": (0.028, 0.04, 0.025), "hem": -0.06,
                   "neck": 0.012, "scoop": 0.01, "sleeve": 0.02, "fabric": "linen", "rib": 0.02, "hem_fold": 0.03, "edge_local": True, "faces": 7000,
                   "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 14, "swing": 0.4, "mass": 2.5},
                   "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.6}},
    # (a denim jacket over a top: the flannel's make — a pointed collar, a buttoned placket, two chest pockets — in
    # denim, cut boxy to the waist with a hem band, straight cuff bands along the forearm; stiff and heavy)
    "outer-denim": {"chest_pockets": True, "live": True, "sleeve_geo": True, "swing_pit": 0.0, "tuck": 0.014, "lift_upper_only": True, "lift_torso": False,
                    "arm_clear_below": 0.16, "ease": (0.032, 0.04, 0.02), "sleeve_pct": 70, "forearm_ease": 0.85, "lower_friction": 3, "hem": -0.16, "hem_level": 0.5,
                    "calm_top": 0.06, "calm_hem": 0.15, "lift_no_top": True, "torso_ease": 4, "uv_faces": True, "straight_back": True, "straight_to": 0.26, "straight_fade": 0.12,
                    "neck": 0.022, "scoop": 0.03, "sleeve": 1.95, "cuff": 0.014, "cuff_fold": 0.045, "cuff_thick": 0.004, "cuff_axis": True,
                    "fabric": "denim", "neck_band": "facing", "rib": 0.012, "hem_fold": 0.04, "placket": 0.5, "placket_to_hem": True,
                    "placket_half": 0.016, "buttons": 6, "fold_collar": True, "collar_stand": 0.028, "collar_fall": 0.045, "collar_tip_from": 125,
                    "collar_drop": 1.3, "collar_flare": 0.03, "collar_span": 170, "edge_local": True,
                    "over_bottoms": 0.037, "over_bottoms_post": 0.045, "over_top": 0.015,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 14, "swing": 0.4, "mass": 3},
                    "cloth": {"mass": 0.5, "tension": 30, "compression": 30, "shear": 20, "bending": 1.8}},
    # (a raincoat: a trench — the blazer's lapels and collar on the coat's long make, to the knee, its skirt flaring
    # and free to swing, five buttons down to the hips; a light gabardine, its sleeves open at the wrist)
    "outer-raincoat": {"live": True, "sleeve_geo": True, "swing_hem": 0.08, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False, "arm_clear_below": 0.16,
                       "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.8, "mass": 3},
                       "edge_thick": 0.006, "pad": 0.012, "front": True, "front_buttons": 5, "front_buttons_to": 0.0, "hem_level": 0.5,
                       "vee_late": True, "vee_blend": 0.02, "edge_local": True, "facing_fold": 0.012, "calm_top": 0.06, "calm_hem": 0.2,
                       "lift_no_top": True, "torso_ease": 4, "lapel_rows": 32, "lapel_h": (0.001, 0.008, 0.007, 0.001), "lapel_smooth": 12,
                       "lapel_w": (0.016, 0.085), "collar_ends": (112, 0.9), "lapel_across": (0.25, 0.5, 0.75), "lapel_top": 0.86, "uv_faces": True,
                       "tuck_rings": 1, "front_rows": 64, "front_h": 0.5,
                       "ease": (0.03, 0.045, 0.026), "hem": -0.42, "flare": 0.2,
                       "neck": 0.02, "scoop": 0.0, "vee": (0.22, 0.09), "sleeve": 1.92, "fabric": "twill", "rib": 0.016, "hem_fold": 0.03,
                       "neck_band": "facing", "faces": 7000, "over_bottoms": 0.035, "over_bottoms_post": 0.048, "over_top": 0.012,
                       "cloth": {"mass": 0.45, "tension": 30, "compression": 30, "shear": 20, "bending": 1.6}},
    # (a parka: a long hooded zip coat over a top — to mid-thigh, its skirt flaring and free to swing, the hoodie's
    # hood, the jacket's zip from the neck to the hem and its cuff bands along the forearm; heavy cotton twill)
    "outer-parka": {"live": True, "sleeve_geo": True, "swing_hem": 0.07, "swing_pit": 0.0, "tuck": 0.014, "lift_torso": False, "arm_clear_below": 0.16,
                    "phys": {"edge": 0, "shear": 1e-6, "bend": 1e-3, "dihedral": 1, "damp": 0.85, "iter": 16, "swing": 0.7, "mass": 3.5},
                    "hood": True, "hood_reach": 140, "hood_neck": 1.0, "zip": 0.95, "calm_top": 0.06, "calm_hem": 0.2, "lift_no_top": True, "torso_ease": 4, "uv_faces": True,
                    "ease": (0.035, 0.05, 0.03), "sleeve_pct": 75, "forearm_ease": 0.9, "lower_friction": 3, "hem": -0.3, "hem_level": 0.5, "flare": 0.15,
                    "neck": 0.03, "scoop": 0.03, "sleeve": 1.95, "fabric": "twill", "rib": 0.016, "hem_fold": 0.03, "neck_band": "facing",
                    "cuff": 0.012, "cuff_fold": 0.04, "cuff_thick": 0.005, "cuff_axis": True, "faces": 7000,
                    "over_bottoms": 0.035, "over_bottoms_post": 0.048, "over_top": 0.02,
                    "cloth": {"mass": 0.55, "tension": 30, "compression": 30, "shear": 20, "bending": 1.8}},
    # (live as the coat: its skirt free to swing, its armpits not — there the cloth only fought the body's capsules)
    "top-dress": {"live": True, "sleeve_geo": True, "swing_hem": 0.06, "swing_pit": 0.0, "edge_local": True, "arm_clear": False, "lower_no_forearm": True, "skirt_hips": 1.0, "skirt_hip_share": 0.25, "ease": (0.014, 0.012, 0.016), "hem": -0.4, "neck": 0.045, "scoop": 0.06, "sleeve": 0.3, "flare": 0.3,
                  "fabric": "jersey", "rib": 0.012, "hem_fold": 0.015, "neck_band": "facing", "faces": 8000,
                  "over_bottoms": 0.0,
                  "cloth": {"mass": 0.25, "tension": 25, "compression": 25, "shear": 15, "bending": 0.2}},
    # (bottoms: waist off the thighs' joints; ease at the waist, the seat, the thigh, the knee, the ankle; the legs'
    # hems off the ankles' joints; a waistband `band` tall, hems `hem_fold`)
    # (trousers: the jeans' make in a smooth twill, looser down the leg, a little longer)
    "bottom-trousers": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.016, 0.022, 0.032, 0.04), "hem": -0.025,
                        "fabric": "twill", "band": 0.036, "hem_fold": 0.03, "thick": 0.003, "faces": 7000, "uv_faces": True,
                        "cloth": {"mass": 0.36, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (chinos: the trousers' twill, slimmer down the leg and a little shorter, cuffed at the ankle by a deeper hem)
    "bottom-chinos": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.005, 0.014, 0.018, 0.024, 0.028), "hem": -0.005,
                      "fabric": "twill", "band": 0.036, "hem_fold": 0.04, "thick": 0.003, "faces": 7000, "uv_faces": True,
                      "cloth": {"mass": 0.36, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (suit trousers: the trousers' make in the blazer's herringbone, a straight leg, long to the shoe, heavier)
    "bottom-suit": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.016, 0.022, 0.03, 0.036), "hem": -0.035,
                    "fabric": "herringbone", "band": 0.036, "hem_fold": 0.035, "thick": 0.003, "faces": 7000, "uv_faces": True,
                    "cloth": {"mass": 0.42, "tension": 30, "compression": 30, "shear": 20, "bending": 1.1}},
    # (cargo trousers: the trousers' make, loose down the leg, a patch pocket with a buttoned flap on each thigh's
    # outside, a sturdy twill)
    "bottom-cargo": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.016, 0.03, 0.036, 0.04), "hem": -0.02,
                     "fabric": "twill", "band": 0.038, "hem_fold": 0.03, "thick": 0.003, "faces": 7000, "uv_faces": True,
                     "thigh_pockets": True, "pocket_size": (0.15, 0.17), "pocket_rise": 0.06,
                     "cloth": {"mass": 0.42, "tension": 30, "compression": 30, "shear": 20, "bending": 1.1}},
    # (joggers: soft jersey, roomy through the thigh and knee, tapering to a rib cuff gathered at each ankle; a wide
    # elastic waistband)
    "bottom-joggers": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.018, 0.03, 0.03, 0.012), "hem": 0.01,
                       "fabric": "jersey", "band": 0.042, "hem_fold": 0.045, "cuff": 0.008, "cuff_fold": 0.045, "cuff_thick": 0.004, "cuff_axis": True, "thick": 0.003, "faces": 7000, "uv_faces": True,
                       "cloth": {"mass": 0.3, "tension": 25, "compression": 25, "shear": 15, "bending": 0.4}},
    # (wide trousers: a flowing linen, close at the waist and seat, falling wide from the thigh — 7 cm off the knee and
    # 10 off the ankle on the outside, capped toward the other leg)
    "bottom-wide": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.018, 0.04, 0.07, 0.1), "inner_ease": 0.025, "hem": -0.03,
                    "fabric": "linen", "band": 0.04, "hem_fold": 0.03, "thick": 0.003, "faces": 7000, "uv_faces": True,
                    "cloth": {"mass": 0.3, "tension": 25, "compression": 25, "shear": 15, "bending": 0.5}},
    # (snow pants: a smooth padded shell, roomy all over, stiff, straight down over the boot, a wide elastic waist)
    "bottom-snowpants": {"kind": "bottom", "waist": 0.035, "back_rise": 0.025, "ease": (0.012, 0.03, 0.045, 0.045, 0.045), "inner_ease": 0.025, "hem": -0.035,
                         "fabric": "linen", "band": 0.045, "hem_fold": 0.035, "thick": 0.005, "faces": 7000, "uv_faces": True,
                         "cloth": {"mass": 0.5, "tension": 30, "compression": 30, "shear": 20, "bending": 2.0}},
    # (overalls: the jeans' denim, roomier, with a bib, a back panel and straps laid over the top worn under them)
    "bottom-overalls": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.008, 0.018, 0.024, 0.03, 0.034), "hem": -0.02,
                        "fabric": "denim", "band": 0.032, "hem_fold": 0.03, "thick": 0.0035, "faces": 7000, "uv_faces": True,
                        "bib": True, "bib_off": (0.026, 0.056),
                        "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.0}},
    # (shorts: the chinos' twill cut above the knee, a little looser at the leg, a deeper hem)
    "bottom-shorts": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.006, 0.016, 0.028, 0.03, 0.03), "hem": 0.0, "hem_knee": 0.09,
                      "fabric": "twill", "band": 0.036, "hem_fold": 0.03, "thick": 0.003, "faces": 6000, "uv_faces": True,
                      "cloth": {"mass": 0.36, "tension": 30, "compression": 30, "shear": 20, "bending": 0.9}},
    # (leggings: a stretch jersey close to the skin all the way down, a wide flat waistband, a plain hem at the ankle)
    "bottom-leggings": {"kind": "bottom", "waist": 0.03, "back_rise": 0.025, "ease": (0.007, 0.005, 0.004, 0.004, 0.003), "hem": 0.005,
                        "fabric": "jersey", "band": 0.045, "hem_fold": 0.015, "thick": 0.002, "faces": 7000, "uv_faces": True, "tuck": 0.009, "tuck_rings": 2,
                        "cloth": {"mass": 0.22, "tension": 20, "compression": 20, "shear": 12, "bending": 0.2}},
    # (skirts: from the waist, round the hips and on down round both legs, flaring below the seat; weighted as the
    # dress's skirt — each side its thigh, a share the hips' behind — so a raised knee lifts its side)
    "bottom-skirt": {"kind": "bottom", "skirt": True, "live": True, "knee_hold": 0.9, "waist": 0.035, "back_rise": 0.025, "ease": (0.006, 0.014, 0.02, 0.02, 0.02),
                     "flare": 0.14, "hem": 0.0, "hem_knee": 0.05, "skirt_hips": 1.0, "skirt_hip_share": 0.25,
                     "fabric": "tweed", "band": 0.035, "hem_fold": 0.025, "thick": 0.003, "faces": 6000, "uv_faces": True,
                     "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.4}},
    "bottom-pleated": {"kind": "bottom", "skirt": True, "live": True, "knee_hold": 0.9, "waist": 0.035, "back_rise": 0.025, "ease": (0.006, 0.016, 0.02, 0.02, 0.02),
                       "flare": 0.2, "pleats": (18, 0.012), "hem": 0.0, "hem_knee": 0.03, "skirt_hips": 1.0, "skirt_hip_share": 0.25,
                       "fabric": "tweed", "band": 0.035, "hem_fold": 0.02, "thick": 0.003, "faces": 7000, "uv_faces": True,
                       "cloth": {"mass": 0.38, "tension": 30, "compression": 30, "shear": 20, "bending": 1.2}},
    # (live on Jolt; the knee-length ones with their fronts held near the knees — plan 136)
    "bottom-longskirt": {"kind": "bottom", "skirt": True, "live": True, "waist": 0.035, "back_rise": 0.025, "ease": (0.006, 0.016, 0.022, 0.022, 0.022),
                         "flare": 0.16, "hem": 0.11, "skirt_hips": 1.0, "skirt_hip_share": 0.25, "skirt_shin": 0.85,
                         "fabric": "linen", "band": 0.035, "hem_fold": 0.02, "thick": 0.003, "faces": 7000, "uv_faces": True,
                         "cloth": {"mass": 0.3, "tension": 25, "compression": 25, "shear": 15, "bending": 0.5}},
    "bottom-jeans": {"kind": "bottom", "waist": 0.03, "ease": (0.004, 0.012, 0.014, 0.02, 0.026), "hem": -0.015,
                     "fabric": "denim", "band": 0.038, "hem_fold": 0.02, "thick": 0.0035, "faces": 7000,
                     "cloth": {"mass": 0.4, "tension": 30, "compression": 30, "shear": 20, "bending": 1.0}},
}

# ── the body ───────────────────────────────────────────────────────────────────────────────────────────
body = bpy.data.objects["body"]
rig = body.parent
me = body.data
for o in bpy.data.objects:
    if o.type == "MESH" and o.data.shape_keys:
        for kb in o.data.shape_keys.key_blocks:
            kb.value = 0.0
P = np.array([v.co[:] for v in me.vertices])  # (rig and body at identity: rest, world)
me.calc_loop_triangles()
TRI = np.array([t.vertices[:] for t in me.loop_triangles])
JN = [b.name for b in rig.data.bones]
gi = {g.index: g.name for g in body.vertex_groups}
BW = np.zeros((len(P), len(JN)))
for v in me.vertices:
    for g in v.groups:
        n = gi.get(g.group)
        if n in JN:
            BW[v.index, JN.index(n)] += g.weight
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)
LEG = [JN.index(n) for n in JN if n.startswith(("thigh", "knee", "ankle", "toe"))]
legw = {S: BW[:, [j for j in LEG if JN[j].endswith(S)]].sum(1) for S in "LR"}
# (an arm is every joint of its side but the leg's — the hand's and fingers' too: left out, the A-posed hands at
# hip height made the hem's outline a skirt)
ARM = {S: [j for j, n in enumerate(JN) if n.endswith(S) and j not in LEG] for S in "LR"}
HEAD = [JN.index(n) for n in ("head", "neck") if n in JN]
armw = {S: BW[:, ARM[S]].sum(1) for S in "LR"}


def joint(n):
    return np.array(rig.data.bones[n].head_local)


neck_j, hips_j = joint("neck"), joint("hips")
sh = {S: joint(f"shoulder{S}") for S in "LR"}
el = {S: joint(f"elbow{S}") for S in "LR"}
KEYS = {}
if me.shape_keys:
    base = np.array([d.co[:] for d in me.shape_keys.key_blocks[0].data])
    for kb in me.shape_keys.key_blocks[1:]:
        # (and the body's correctives — shoulder, elbow, hip, knee: the cloth given the skin's under it, so where
        # skinning alone sinks the skin at a raised arm, the cloth over it rises with it; plan 134)
        if kb.name in ("old", "muscle", "slim", "broad") or kb.name.startswith(("cShoulder", "cElbow", "cHip", "cKnee")):
            KEYS[kb.name] = np.array([d.co[:] for d in kb.data]) - base


def body_attr(name):
    a = me.attributes.get(name)
    if a is None:
        return None
    out = np.zeros(len(P) * 3)
    a.data.foreach_get("vector", out)
    return out.reshape(-1, 3)


WEAR, NECK = body_attr("_wear"), body_attr("_neck")


# ── the A pose: the arms raised from hanging to 45° below the horizontal ─────────────────────────────
def a_pose(angle_deg=45.0):
    """Pose the rig's shoulders out to `angle_deg` below horizontal; return the posed body's points and each
    bone's deformation (armature space: posed matrix × rest inverse)."""
    bpy.context.view_layer.objects.active = rig
    for S, sx in (("L", -1), ("R", 1)):
        pb = rig.pose.bones[f"shoulder{S}"]
        d = el[S] - sh[S]
        now = math.degrees(math.atan2(-d[2], abs(d[0])))
        rot = math.radians(now - angle_deg) * sx  # (about +y: negative raises the left arm, out to +x)
        R = Matrix.Translation(Vector(sh[S])) @ Matrix.Rotation(rot, 4, "Y") @ Matrix.Translation(Vector(-sh[S]))
        pb.matrix = R @ pb.matrix
        bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    m = ev.to_mesh()
    PA = np.array([v.co[:] for v in m.vertices])
    ev.to_mesh_clear()
    D = {pb.name: np.array(pb.matrix @ rig.data.bones[pb.name].matrix_local.inverted()) for pb in rig.pose.bones}
    return PA, D


def rest_pose():
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


# ── the cloth drawn loose round the body ────────────────────────────────────────────────────────────────
def hull2(pts):
    pts = sorted(set(map(tuple, np.round(pts, 5))))
    if len(pts) < 3:
        return np.array(pts)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return np.array(lo[:-1] + up[:-1])


def polar(h, c, na):
    """The hull's radius from `c` at `na` angles (0 the front, −y; + toward +x)."""
    out = np.zeros(na)
    hs = np.vstack([h, h[:1]])
    for k in range(na):
        a = 2 * math.pi * k / na
        d = np.array([math.sin(a), -math.cos(a)])
        best = 0.0
        for p, q in zip(hs[:-1], hs[1:], strict=True):
            e = q - p
            den = d[0] * e[1] - d[1] * e[0]
            if abs(den) < 1e-12:
                continue
            w = p - c
            t = (w[0] * e[1] - w[1] * e[0]) / den
            s = (w[0] * d[1] - w[1] * d[0]) / den
            if t > 0 and 0 <= s <= 1:
                best = max(best, t)
        out[k] = best
    return out


def tube_mesh(rings, cap=True):
    """Rings (each N points) into a quad tube, capped at both ends."""
    R = len(rings)
    N = len(rings[0])
    V = [tuple(map(float, p)) for r in rings for p in r]
    F = []
    for i in range(R - 1):
        for k in range(N):
            k2 = (k + 1) % N
            F.append((i * N + k, i * N + k2, (i + 1) * N + k2, (i + 1) * N + k))
    if cap:
        c0 = len(V)
        V.append(tuple(map(float, np.mean(rings[0], 0))))
        c1 = len(V)
        V.append(tuple(map(float, np.mean(rings[-1], 0))))
        for k in range(N):
            k2 = (k + 1) % N
            F.append((c0, k2, k))
            F.append((c1, (R - 1) * N + k, (R - 1) * N + k2))
    return V, F


def inside_frac(X, PA, label):
    if not os.environ.get("SEW_DIAG"):
        return
    tr = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    h = []
    for x in X:
        loc, nn, _, _ = tr.find_nearest(Vector(x))
        h.append((x - np.array(loc)) @ np.array(nn))
    h = np.array(h)
    up = X[:, 2] > 1.4
    print(f"DIAG3 {label}: inside {np.mean(h < 0):.2f}, upper {np.mean(h[up] < 0):.2f} (n up {up.sum()})")


def neck_cut(spec, U, nk):
    """The neckline's height at each point (round, lower in front, and a V's), and which points are near enough the
    neck for it to cut."""
    th = np.arctan2(U[:, 0] - nk[0], -(U[:, 1] - nk[1]))
    neckline = nk[2] - spec["neck"] - spec["scoop"] * np.maximum(0, np.cos(th)) ** 2
    # (`neck_back`: lower behind — up on the neck's back, a late V's back neckline was tied to the neck while the cloth
    # under it went with the shoulders, and raised arms opened it under its band)
    neckline = neckline - spec.get("neck_back", 0.0) * np.maximum(0, -np.cos(th)) ** 2
    near_neck = np.hypot(U[:, 0] - nk[0], U[:, 1] - nk[1]) < 0.16
    if "vee" in spec:
        depth, half = spec["vee"]
        front = U[:, 1] < nk[1]
        # (`vee_curve`: its sides curved in to meet the neckline behind without a corner — at a corner a cardigan's
        # band stood up off the shoulders in tabs)
        v = depth * np.maximum(0, 1 - np.abs(U[:, 0] - nk[0]) / half) ** spec.get("vee_curve", 1.0) * front
        # (the lower of the round neckline and the V, blended over a centimetre: taken sharp, where they crossed at the
        # shoulder the edge had a corner, and a cardigan's band stood up off it in a tab)
        a_, b_ = neckline, nk[2] - spec["neck"] - v
        k_ = spec.get("vee_blend", 0.0)
        neckline = np.minimum(a_, b_) if k_ <= 0 else -k_ * np.logaddexp(-a_ / k_, -b_ / k_)
        near_neck |= front & (np.abs(U[:, 0] - nk[0]) < half) & (U[:, 2] > nk[2] - spec["neck"] - depth - 0.01)
    return neckline, near_neck


def quilt_fine(spec, X, F, D):
    """`quilt` (period, depth, sleeve period, seam pinch) on the fallen cloth in the A pose: a puffer's channels — the
    cloth puffed out between seams, round the torso in rows up its height, round each sleeve in rings along the arm;
    at a seam drawn in a little (stitched through to the lining), between two the full depth out, its profile round."""
    q = spec["quilt"]
    period, depth = q[0], q[1]
    sper = q[2] if len(q) > 2 else period
    pinch = q[3] if len(q) > 3 else 0.0
    VN = np.zeros_like(X)
    for f in F:
        f = list(f)
        for k in range(1, len(f) - 1):
            a, b_, c = f[0], f[k], f[k + 1]
            VN[[a, b_, c]] += np.cross(X[b_] - X[a], X[c] - X[a])
    nb = [set() for _ in range(len(X))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    nb = [list(n_) for n_ in nb]
    for _ in range(4):
        VN = 0.5 * VN + 0.5 * np.array([VN[n_].mean(0) if n_ else VN[j] for j, n_ in enumerate(nb)])
    VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-9)
    u = (X[:, 2] - X[:, 2].min()) / period
    out = np.column_stack([X[:, 0] - hips_j[0], X[:, 1] - hips_j[1], np.zeros(len(X))])
    sleeve_m = np.zeros(len(X), bool)
    for S_ in "LR":
        a0 = np.array(D[f"shoulder{S_}"] @ np.r_[sh[S_], 1])[:3]
        a1 = np.array(D[f"shoulder{S_}"] @ np.r_[el[S_], 1])[:3]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        t = (X - a0) @ ax
        rel = (X - a0) - np.outer(t, ax)
        m = (t > 0.015) & (np.linalg.norm(rel, axis=1) < 0.095) & (np.sign(X[:, 0]) == (1 if S_ == "L" else -1))
        # (the sleeve's first channel from the armhole's seam)
        u[m] = (t[m] - 0.015) / sper
        out[m] = rel[m]
        sleeve_m |= m
    fr = u - np.floor(u)
    sn = np.sin(np.pi * fr)
    b = sn ** 0.7 - pinch * (1 - sn) ** 6
    n = np.where(((VN * out).sum(1) < 0)[:, None], -VN, VN)
    # (the torso only, and a third as deep: only to keep points there — the sleeves are dense enough, and what's left
    # of this after the arms are let down, quilted again over, doubled the channels and wobbled them)
    Dq = n * (depth * spec.get("quilt_pre", 0.35) * b * ~sleeve_m)[:, None]
    for _ in range(1):
        Dq = 0.5 * Dq + 0.5 * np.array([Dq[n_].mean(0) if n_ else Dq[j] for j, n_ in enumerate(nb)])
    print(f"  quilted: channels {period * 100:.0f} cm round the body, {sper * 100:.0f} cm along the sleeves, {depth * 1000:.0f} mm deep")
    return X + Dq


def quilt(spec, X, F, band):
    """`quilt` (period, depth, sleeve period): a puffer's channels — the cloth puffed out off the skin between seams,
    round the torso in rows `period` apart up its height, round each sleeve in rings along the arm; at a seam the cloth
    where it fell, between two the full `depth` out, its profile rounded. The bands as their edges'."""
    period, depth = spec["quilt"][0], spec["quilt"][1]
    sper = spec["quilt"][2] if len(spec["quilt"]) > 2 else period
    sl = np.asarray(SLEEVE[: len(X)], dtype=bool) if SLEEVE is not None else np.zeros(len(X), bool)
    D = np.zeros_like(X)
    hem = X[~band][:, 2].min()
    # (out along the cloth's own normal, smoothed — off the skin nearest, under a loose torso it turned every way and the
    # channels came out in lumps)
    VN = np.zeros_like(X)
    for f in F:
        f = list(f)
        for k in range(1, len(f) - 1):
            a, b_, c = f[0], f[k], f[k + 1]
            fn = np.cross(X[b_] - X[a], X[c] - X[a])
            VN[[a, b_, c]] += fn
    nb = [set() for _ in range(len(X))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    for _ in range(6):
        VN = 0.5 * VN + 0.5 * np.array([VN[list(n_)].mean(0) if n_ else VN[j] for j, n_ in enumerate(nb)])
    VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-9)
    for i in np.where(~band)[0]:
        x = X[i]
        if sl[i]:
            S_ = "L" if x[0] > 0 else "R"
            a0, a2 = sh[S_], joint(f"wrist{S_}")
            ax = (a2 - a0) / np.linalg.norm(a2 - a0)
            u = float((x - a0) @ ax) / sper
        else:
            u = float(x[2] - hem) / period
        fr = u - math.floor(u)
        # (round: a down channel's cross-section, flat-ish at its middle, pinched at its seams)
        # (and the seam itself drawn in a little: stitched through, the shell is pulled to the lining there)
        b = math.sin(math.pi * fr) ** 0.7 - spec["quilt"][3] * (1 - math.sin(math.pi * fr)) ** 6 if len(spec["quilt"]) > 3 else math.sin(math.pi * fr) ** 0.7
        n = VN[i]
        # (outward: away from the body's own line there — the arm's for a sleeve, the trunk's for the rest; by the
        # skin nearest, under a loose torso that was the arm, and channels turned inward came out as lumps)
        if sl[i]:
            c_ = a0 + ax * float((x - a0) @ ax)
            out_ = x - c_
        else:
            out_ = np.array([x[0] - hips_j[0], x[1] - hips_j[1], 0.0])
        if n @ out_ < 0:
            n = -n
        D[i] = n * depth * b
    # (flat round the armpits: puffed there, a raised arm folded the channels over each other in dark shards)
    fade = np.ones(len(X))
    for S_ in "LR":
        pit = sh[S_] + np.array([-0.03 if S_ == "L" else 0.03, 0.0, -0.09])
        fade = np.minimum(fade, smooth(spec.get("quilt_pit", (0.07, 0.16))[0], spec.get("quilt_pit", (0.07, 0.16))[1], np.linalg.norm(X - pit, axis=1)))
    # (by the sides only: round the pit's whole reach it flattened the chest's and the shoulders' top channels too)
    fade = 1 - (1 - fade) * smooth(0.08, 0.14, np.abs(X[:, 0] - hips_j[0]))
    if spec.get("armhole") is not None:
        # (a sleeveless one's flat round its armholes: puffed up to the edge, a raised arm folded the channels over the
        # armhole's band and tore it across the armpit)
        ah_ = []
        for a0_, a1_, lp in LOOP_OF:
            r_ = np.linalg.norm(X[lp] - X[lp].mean(0), axis=1).mean()
            if 0.05 < r_ < 0.13 and abs(X[lp][:, 0].mean() - hips_j[0]) > 0.08:
                ah_.append(X[a0_:a1_])
        if ah_:
            from mathutils.kdtree import KDTree as _KD

            A_ = np.vstack(ah_)
            kd_ = _KD(len(A_))
            for k_, a_ in enumerate(A_):
                kd_.insert(Vector(tuple(map(float, a_))), k_)
            kd_.balance()
            dist_ = np.array([kd_.find(Vector(tuple(map(float, x))))[2] for x in X])
            r0_, r1_ = spec.get("quilt_armhole", (0.03, 0.08))
            fade = fade * smooth(r0_, r1_, dist_)
    D *= fade[:, None]
    # (eased a little across neighbours: the cloth's points aren't on the channels' lines, and one alone stood proud)
    for _ in range(2):
        D = np.where(band[:, None], D, 0.5 * D + 0.5 * np.array([D[list(n_)].mean(0) if n_ else D[j] for j, n_ in enumerate(nb)]))
    D = band_as_edge(D)
    print(f"  quilted: channels {period * 100:.0f} cm, {depth * 1000:.0f} mm deep")
    return X + D


def hem_gather(spec, X, sleeve):
    """`hem_gather` (height, gap): a puffer's elastic hem — the trunk's cloth over its last `height` drawn in to no more
    than `gap` off the skin (eased in from there up): fallen free it bubbled out round the hips"""
    hgt, gap = spec["hem_gather"]
    flesh = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI])
    trunk = ~sleeve
    zh = X[trunk, 2].min()
    X = X.copy()
    for i in np.where(trunk & (X[:, 2] < zh + hgt))[0]:
        loc, n, _, d = flesh.find_nearest(Vector(tuple(map(float, X[i]))))
        if loc is None or d <= gap:
            continue
        w = float(1.0 - smooth(zh + hgt * 0.35, zh + hgt, X[i, 2]))
        q = np.array(loc)
        want = q + (X[i] - q) / max(d, 1e-9) * gap
        X[i] = X[i] + (want - X[i]) * w
    return X


def calm_top(spec, X, F, hold=None):
    """`calm_top`: the cloth over the shoulders and the top of the chest smoothed before its edges are finished — the
    fall leaves a V-necked knit's shoulders in small creases (no neck to hang from at the front) and its V's edge
    crimped; Taubin's steps (in, then out again) take out what's a few centimetres across and keep the shape. From
    `calm_top` below the shoulders' joints, eased in over 4 cm; an edge smoothed along itself only (with its inside
    neighbours it drew in)."""
    from collections import defaultdict as _dd

    ec = _dd(int)
    nb = [set() for _ in range(len(X))]
    for f in F:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            ec[(min(a, b), max(a, b))] += 1
            nb[a].add(b)
            nb[b].add(a)
    edge = np.zeros(len(X), bool)
    enb = [set() for _ in range(len(X))]
    for (a, b), c in ec.items():
        if c == 1:
            edge[a] = edge[b] = True
            enb[a].add(b)
            enb[b].add(a)
    use = [list(enb[i]) if edge[i] and len(enb[i]) == 2 else list(nb[i]) for i in range(len(X))]
    z0 = min(joint("shoulderL")[2], joint("shoulderR")[2]) - spec["calm_top"]
    w = np.clip((X[:, 2] - z0) / 0.04, 0.0, 1.0)
    top = w > 0
    if spec.get("calm_hem"):
        # (`calm_hem`: and round the hem, up to `calm_hem` above the hips' joint — falling over the seat, a knit's
        # hem stood out at the sides in a lip)
        zb = hips_j[2] + spec["calm_hem"]
        w = np.maximum(w, np.clip((zb - X[:, 2]) / 0.04, 0.0, 1.0) * ~np.asarray(SLEEVE[: len(X)], dtype=bool))
    if hold is not None:
        # (`hold`: what's held — the bands, built off the cloth's edges — and eased in from it over three rings)
        ring = np.where(hold, 0, 99)
        front = list(np.where(hold)[0])
        for r_ in range(1, 4):
            nxt = []
            for i in front:
                for j in nb[i]:
                    if ring[j] > r_:
                        ring[j] = r_
                        nxt.append(j)
            front = nxt
        w = w * np.clip(ring / 3.0, 0.0, 1.0)
    idx = np.where((w > 0) & np.array([len(u) >= 2 for u in use]))[0]
    X = X.copy()
    before = None
    for it in range(2 * int(spec.get("calm_steps", 12))):
        avg = np.array([X[use[i]].mean(0) for i in idx])
        if before is None:
            before = np.linalg.norm(avg - X[idx], axis=1)
        k = 0.55 if it % 2 == 0 else -0.58
        X[idx] += (k * w[idx])[:, None] * (avg - X[idx])
    after = np.linalg.norm(np.array([X[use[i]].mean(0) for i in idx]) - X[idx], axis=1)
    print(f"  the top calmed (from z {z0:.3f}): {len(idx)} points, their creases {np.percentile(before, 99) * 1000:.1f} → {np.percentile(after, 99) * 1000:.1f} mm (p99)")
    return X, w > 0, top


def late_vee(spec, Xr, F, nk_):
    """`vee_late`: the V cut on the fallen cloth — its points above the V's line that join the neck's opening dropped,
    and their faces; the cut's new edge laid up onto the line; any scrap left alone dropped too."""
    from collections import defaultdict as _dd

    nl_, nn_ = neck_cut(spec, Xr, nk_)
    nl0_, _ = neck_cut({k: v for k, v in spec.items() if k != "vee"}, Xr, nk_)
    # (all the front above the line, not only where the V is deeper than the round neckline: stopped there, the cut
    # met the fallen edge in a step, and the facing stood off its corner in a tab)
    cand_ = nn_ & (Xr[:, 2] > nl_) & ((nl_ < nl0_ - 0.004) | (Xr[:, 1] < nk_[1]))
    # (only what joins the neck's opening: points above the line alone inside the cloth, cut, left slits of
    # skin beside the V)
    ec_ = _dd(int)
    nb_ = [set() for _ in range(len(Xr))]
    for f in F:
        for k_ in range(len(f)):
            a_, b_ = f[k_], f[(k_ + 1) % len(f)]
            ec_[(min(a_, b_), max(a_, b_))] += 1
            nb_[a_].add(b_)
            nb_[b_].add(a_)
    edge_ = np.zeros(len(Xr), bool)
    for (a_, b_), c_ in ec_.items():
        if c_ == 1:
            edge_[a_] = edge_[b_] = True
    seed_ = [i for i in np.where(cand_)[0] if edge_[i] or any(edge_[j] for j in nb_[i])]
    cut_ = np.zeros(len(Xr), bool)
    cut_[seed_] = True
    todo_ = list(seed_)
    while todo_:
        i = todo_.pop()
        for j in nb_[i]:
            if cand_[j] and not cut_[j]:
                cut_[j] = True
                todo_.append(j)
    Fk_ = [f for f in F if not any(cut_[i] for i in f)]
    # (and any scrap of cloth the cut left on its own: the largest piece kept)
    par_ = list(range(len(Xr)))

    def _root(i):
        while par_[i] != i:
            par_[i] = par_[par_[i]]
            i = par_[i]
        return i

    for f in Fk_:
        r0_ = _root(f[0])
        for i in f[1:]:
            ri_ = _root(i)
            if ri_ != r0_:
                par_[ri_] = r0_
    roots_ = np.array([_root(f[0]) for f in Fk_])
    big_ = np.bincount(roots_).argmax()
    Fk_ = [f for f, r_ in zip(Fk_, roots_, strict=True) if r_ == big_]
    used_ = np.zeros(len(Xr), bool)
    for f in Fk_:
        used_[list(f)] = True
    # (the cut's new edge laid up onto the V's line: left on the triangles' corners it was notched, and the
    # band smoothed over it left the notches' skin showing)
    ec2_ = _dd(int)
    for f in Fk_:
        for k_ in range(len(f)):
            a_, b_ = f[k_], f[(k_ + 1) % len(f)]
            ec2_[(min(a_, b_), max(a_, b_))] += 1
    new_edge_ = np.zeros(len(Xr), bool)
    for (a_, b_), c_ in ec2_.items():
        if c_ == 1:
            new_edge_[a_] = new_edge_[b_] = True
    new_edge_ &= ~edge_ & nn_
    Xr = Xr.copy()
    Xr[new_edge_, 2] = np.maximum(Xr[new_edge_, 2], nl_[new_edge_])
    remap_ = -np.ones(len(Xr), dtype=int)
    remap_[used_] = np.arange(int(used_.sum()))
    F = [tuple(int(remap_[i]) for i in f) for f in Fk_]
    print(f"  the V cut: {int((~used_).sum())} points off ({int(cand_.sum())} above the line, {int(cut_.sum())} cut)")
    return Xr[used_], F


def loose_shell(spec, PA, D):
    """The garment's cloth before it falls: the torso's outline at each height with its hollows bridged (a convex
    hull), out by the ease; the sleeves round the arms; one surface (a voxel union), cut to the garment."""
    ease_c, ease_w, ease_a = spec["ease"]
    # (the arms by where they are, posed: along each arm past its shoulder — by weight, the collarbones' and the
    # trapezius' skin went with the shoulder joints and the top of the chest was left out)
    on_arm = np.zeros(len(PA), dtype=bool)
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a2 = np.array(D[f"wrist{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
        ax = (a2 - a0) / np.linalg.norm(a2 - a0)
        t = (PA - a0) @ ax
        rad = np.linalg.norm((PA - a0) - np.outer(t, ax), axis=1)
        on_arm |= (t > 0.035) & (rad < 0.075 + 0.25 * np.maximum(0, -t)) & (armw[S] > 0.3)
        # (and the hands, spread off that line: anything well out past the shoulder that the arm moves)
        on_arm |= (armw[S] > 0.6) & (PA[:, 0] * (1 if S == "L" else -1) > abs(sh[S][0]) + 0.04)
    # (the head alone left out: the neck joint carries the trapezius and the top of the chest)
    torso = ~on_arm & (BW[:, JN.index("head")] < 0.5)
    hem_z = hips_j[2] + spec["hem"] - 0.03
    top_z = neck_j[2] + 0.015
    NA = 64
    rings = []
    zs = np.arange(hem_z, top_z, 0.012)
    cs, rs = [], []
    for z in zs:
        m = torso & (np.abs(PA[:, 2] - z) < 0.015)
        pts = PA[m][:, :2]
        if len(pts) < 8:
            cs.append(cs[-1] if cs else np.zeros(2))
            rs.append(rs[-1] if rs else np.full(NA, 0.1))
            continue
        h = hull2(pts)
        c = pts.mean(0)
        r = polar(h, c, NA)
        # (sitting on the shoulders — almost no ease over them, or it has nothing to rest on and slides down)
        e = (ease_c + (ease_w - ease_c) * smooth(neck_j[2] - 0.25, hips_j[2], z)) * smooth(neck_j[2] - 0.02, neck_j[2] - 0.14, z) + 0.003
        # (a skirt's flare below the hips: round both legs, wider as it falls)
        e += spec.get("flare", 0.0) * max(0.0, hips_j[2] - 0.05 - z)
        cs.append(c)
        rs.append(r + e)
    cs, rs = np.array(cs), np.array(rs)
    if spec.get("straight") or spec.get("straight_back"):
        # (a shirt hangs from the chest and the shoulder blades over the waist's hollow to the hips — cut round it at
        # each height, a woman's pinched in at the waist like a blouse and ballooned over her hips. At each angle round
        # the body, from the hem up to the chest, its outline the upper hull of the radius against the height)
        top_s = hips_j[2] + spec.get("straight_to", 0.42)
        k_ = np.where(zs <= top_s)[0]
        if len(k_) > 2:
            for a_ in range(NA):
                zz, rr_ = zs[k_], rs[k_, a_]
                hull_ = []
                for q in range(len(zz)):
                    while len(hull_) >= 2:
                        (z1, r1), (z2, r2) = (zz[hull_[-2]], rr_[hull_[-2]]), (zz[hull_[-1]], rr_[hull_[-1]])
                        if (z2 - z1) * (rr_[q] - r1) - (r2 - r1) * (zz[q] - z1) >= 0:
                            hull_.pop()
                        else:
                            break
                    hull_.append(q)
                hz_ = np.maximum(rr_, np.interp(zz, zz[hull_], rr_[hull_]))
                if spec.get("straight_back"):
                    # (from the shoulder blades only: an open front hung off the bust, the V had no chest to lie on
                    # and slid off a shoulder)
                    w_ = min(max((-math.cos(2 * math.pi * a_ / NA) + 0.2) / 0.6, 0.0), 1.0)
                    # (and let go of up the back, not stopped: stopped, its top was a step across a woman's shoulder
                    # blades, and the cloth falling over it crumpled at her shoulders)
                    w_ = w_ * np.clip((top_s - zz) / spec.get("straight_fade", 0.15), 0.0, 1.0)
                    hz_ = rr_ + w_ * (hz_ - rr_)
                rs[k_, a_] = hz_
    raw = rs.copy()
    # (smoothed up and down and round each ring, a few millimetres in at most — cloth that starts inside the body
    # stays there, so it's pushed out of the skin after; kept to the slices, it was ridged ring by ring)
    for _ in range(8):
        rs[1:-1] = (rs[:-2] + 2 * rs[1:-1] + rs[2:]) / 4
        cs[1:-1] = (cs[:-2] + 2 * cs[1:-1] + cs[2:]) / 4
        rs = (np.roll(rs, 1, 1) + 2 * rs + np.roll(rs, -1, 1)) / 4
    rs = np.maximum(rs, raw - 0.003)
    ang = 2 * math.pi * np.arange(NA) / NA
    dirs = np.stack([np.sin(ang), -np.cos(ang)], 1)
    if os.environ.get("SEW_DIAG"):
        for z, c, r, rr in zip(zs, cs, rs, raw, strict=True):
            if z > 1.3:
                fr = PA[(np.abs(PA[:, 2] - z) < 0.006) & (np.abs(PA[:, 0] - c[0]) < 0.02)]
                fy = fr[:, 1].min() if len(fr) else 0
                print(f"DIAG z {z:.3f} c {c.round(3)} r_front {r[0]:.3f} raw {rr[0]:.3f} front y of cloth {c[1]-r[0]:.3f} body front y {fy:.3f} n {int((torso & (np.abs(PA[:, 2] - z) < 0.015)).sum())}")
    for z, c, r in zip(zs, cs, rs, strict=True):
        rings.append(np.column_stack([c[None, :] + dirs * r[:, None], np.full(NA, z)]))
    V, F = tube_mesh(rings)
    parts = [(V, F)]
    # (the sleeves: tubes round the posed upper arms, from inside the torso out past the sleeve's end)
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        L = np.linalg.norm(a1 - a0)
        arm = (armw[S] > 0.5)
        rel = PA[arm] - a0
        t = rel @ ax
        rad = np.linalg.norm(rel - np.outer(t, ax), axis=1)
        e1 = np.cross(ax, [0, 1.0, 0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        srings = []
        for tt in np.linspace(-0.06, min(spec["sleeve"], 1.0) * L + 0.04, 14):
            sel = np.abs(t - tt) < 0.02
            # (`sleeve_pct`: a slim sleeve round less of the arm's bulk — at its 80th the shirts' read fat)
            r = (np.percentile(rad[sel], spec.get("sleeve_pct", 80)) if sel.sum() > 5 else 0.05) + ease_a
            c = a0 + ax * tt
            srings.append([c + (e1 * math.cos(q) + e2 * math.sin(q)) * r for q in np.linspace(0, 2 * math.pi, 32, endpoint=False)])
        parts.append(tube_mesh(np.array(srings)))
        if spec["sleeve"] > 1.0:
            # (a long sleeve on down the forearm, from the elbow, a little looser)
            a2 = np.array(D[f"elbow{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
            ax2 = (a2 - a1) / np.linalg.norm(a2 - a1)
            L2 = np.linalg.norm(a2 - a1)
            rel2 = PA[arm] - a1
            t2 = rel2 @ ax2
            rad2 = np.linalg.norm(rel2 - np.outer(t2, ax2), axis=1)
            f1 = np.cross(ax2, [0, 1.0, 0])
            f1 /= np.linalg.norm(f1)
            f2 = np.cross(ax2, f1)
            frings = []
            for tt in np.linspace(-0.05, (spec["sleeve"] - 1.0) * L2 + 0.04, 14):
                sel = (np.abs(t2 - tt) < 0.02) & (rad2 < 0.08)
                fe = ease_a * spec.get("forearm_ease", 1.15)
                r = (np.percentile(rad2[sel], spec.get("sleeve_pct", 80)) if sel.sum() > 5 else 0.04) + fe
                if "cuff" in spec:
                    # (a rib cuff gathers it in at the wrist, the sleeve bloused over it)
                    end = (spec["sleeve"] - 1.0) * L2
                    # (never out: a shirt's cuff is set off the wrist more than its sleeve's ease, and the tube widened
                    # to it, the forearm ballooned)
                    r = r - max(0.0, fe - spec["cuff"]) * smooth(end - 0.09, end - 0.03, tt)
                c = a1 + ax2 * tt
                frings.append([c + (f1 * math.cos(q) + f2 * math.sin(q)) * r for q in np.linspace(0, 2 * math.pi, 32, endpoint=False)])
            parts.append(tube_mesh(np.array(frings)))
    if spec.get("hood") and os.environ.get("SEW_HOOD_SIM"):
        # (a hood down, beside photographs: its cloth a soft horseshoe round the back of the neck — a deep pouch
        # hanging on the upper back at the middle, thinning to its two ends at the front of the neckline — sewn in
        # with the rest; the neckline isn't cut through it)
        nk = np.array(D["neck"] @ np.r_[neck_j, 1])[:3]
        rings_h, path = [], []
        f0 = math.radians(spec.get("hood_reach", 150))
        for f in np.linspace(-f0, f0, 41):
            w = math.cos(f / 2) ** 2
            R = 0.098 + 0.02 * w
            c = np.array([nk[0] + R * math.sin(f), nk[1] + R * math.cos(f), nk[2] - 0.03 - 0.06 * w])
            out = np.array([math.sin(f), math.cos(f), 0.0])
            a_, b_ = 0.02 + 0.022 * w, 0.03 + 0.085 * w
            path.append((c, max(a_, b_)))
            rings_h.append([c + out * a_ * math.cos(q) + np.array([0, 0, 1.0]) * b_ * math.sin(q) for q in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
        parts.append(tube_mesh(np.array(rings_h)))
        spec["_hood_path"] = path
    allV, allF = [], []
    for V_, F_ in parts:
        o = len(allV)
        allV += V_
        allF += [tuple(i + o for i in f) for f in F_]
    m = bpy.data.meshes.new("shell")
    m.from_pydata(allV, [], allF)
    m.update()
    ob = bpy.data.objects.new("shell", m)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new("union", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0085
    # (the voxels' steps smoothed away: kept, they fell into the cloth as ripples across it a centimetre apart)
    sm_ = ob.modifiers.new("smooth", "SMOOTH")
    sm_.factor = 0.9
    sm_.iterations = int(os.environ.get("SEW_SMOOTH", "12"))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    U = np.array([v.co[:] for v in em.vertices])
    UF = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    # (cut: the hem, the neckline — lower in front —, each sleeve's end)
    # (a shirt's tail: the hem longer front and back, curved up to the side seams)
    hem_z = hem_target(spec, U[:, 0], U[:, 1])
    keep = U[:, 2] > hem_z
    nk = np.array(D["neck"] @ np.r_[neck_j, 1])[:3]
    # (`vee_late`: the V cut once the cloth has fallen and been let down — cut first, the open front had no neck to
    # hang from, slid down as it fell and crumpled over the shoulders)
    neckline, near_neck = neck_cut({k: v for k, v in spec.items() if k != "vee"} if spec.get("vee_late") else spec, U, nk)
    if "_hood_path" in spec:
        inhood = np.zeros(len(U), dtype=bool)
        for c, r in spec["_hood_path"]:
            inhood |= np.linalg.norm(U - c, axis=1) < r + 0.014
        near_neck &= ~inhood
    keep &= ~(near_neck & (U[:, 2] > neckline))
    for S in "LR":
        a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
        a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        t = (U - a0) @ ax
        off = np.linalg.norm((U - a0) - np.outer(t, ax), axis=1)
        # (the sleeve's own cloth only — out to 12 cm from the arm it cut into the torso's side under the armpit,
        # a hole there)
        if spec.get("armhole") is not None:
            # (sleeveless: the armhole cut in past the shoulder's joint, a strap left over the shoulder, and down
            # under the arm)
            keep &= ~((t > -spec["armhole"]) & (off < spec.get("armhole_reach", 0.11)))
        elif spec["sleeve"] <= 1.0:
            keep &= ~((t > spec["sleeve"] * np.linalg.norm(a1 - a0)) & (off < 0.085))
        else:
            a2 = np.array(D[f"elbow{S}"] @ np.r_[joint(f"wrist{S}"), 1])[:3]
            ax2 = (a2 - a1) / np.linalg.norm(a2 - a1)
            t2 = (U - a1) @ ax2
            off2 = np.linalg.norm((U - a1) - np.outer(t2, ax2), axis=1)
            keep &= ~((t2 > (spec["sleeve"] - 1.0) * np.linalg.norm(a2 - a1)) & (off2 < 0.09))
    # (and every point of it outside the skin before it falls)
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    for i, x in enumerate(U):
        loc, nn, _, _ = treeA.find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if h < 0.008:
            U[i] = np.array(loc) + np.array(nn) * 0.008
    if os.environ.get("SEW_NOCUT"):
        keep[:] = True
    inside_frac(U, PA, "after the push")
    # (no islands cut out: the neckline's radius ran over the woman's shoulder where its bump stood over the
    # neckline's height, and a tank's strap had a slot on top — a cut piece apart from the big ones put back)
    nb = [[] for _ in range(len(U))]
    for f in UF:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            if not keep[a] and not keep[b]:
                nb[a].append(b)
                nb[b].append(a)
    seen_ = np.zeros(len(U), dtype=bool)
    for s0 in np.where(~keep)[0]:
        if seen_[s0]:
            continue
        comp, stack = [s0], [s0]
        seen_[s0] = True
        while stack:
            x = stack.pop()
            for y in nb[x]:
                if not seen_[y]:
                    seen_[y] = True
                    comp.append(y)
                    stack.append(y)
        if len(comp) < 80:
            keep[comp] = True
            print(f"  an island of {len(comp)} points the cuts left, put back")
    faces = [f for f in UF if keep[list(f)].all()]
    # (the largest piece only)
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in U]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.verts.ensure_lookup_table()
    seen, best = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        comp, stack = [], [v]
        seen.add(v.index)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        if len(comp) > len(best):
            best = comp
    keepset = {v.index for v in best}
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keepset], context="VERTS")
    m = bpy.data.meshes.new("cloth")
    bm.to_mesh(m)
    bm.free()
    return m


def loose_bottom(spec, PA, D):
    """A bottom's cloth before it falls: the hips' outline at each height (hollows bridged) from the waist down past
    the crotch, each leg's below it, out by the ease; one surface by a voxel union; cut at the waist and the hems."""
    e_waist, e_seat, e_thigh, e_knee, e_ankle = spec["ease"]
    on_arm = np.zeros(len(PA), dtype=bool)
    for S in "LR":
        on_arm |= armw[S] > 0.3
    th_z = joint("thighL")[2]
    kn_z = joint("kneeL")[2]
    an_z = joint("ankleL")[2]
    top_z = th_z + spec["waist"]
    # (`hem_knee`: a short leg's hem off the knee instead of the ankle)
    hem_z = kn_z + spec["hem_knee"] if "hem_knee" in spec else an_z + spec["hem"]
    skirt = bool(spec.get("skirt"))
    # (the crotch: the lowest of the body's middle above the knees)
    mid = (np.abs(PA[:, 0]) < 0.012) & (PA[:, 2] > kn_z + 0.1) & (PA[:, 2] < th_z) & (legw["L"] + legw["R"] < 0.5)
    crotch_z = PA[mid, 2].min() if mid.any() else th_z - 0.12
    print(f"  waist {top_z:.3f}, crotch {crotch_z:.3f}, hems {hem_z:.3f}")
    NA = 64
    ang = 2 * math.pi * np.arange(NA) / NA
    dirs = np.stack([np.sin(ang), -np.cos(ang)], 1)

    inner_ = None

    def rings_of(mask, zs, ease):
        cs, rs = [], []
        for z in zs:
            m = mask & (np.abs(PA[:, 2] - z) < 0.015)
            pts = PA[m][:, :2]
            if len(pts) < 8:
                cs.append(cs[-1] if cs else np.zeros(2))
                rs.append(rs[-1] if rs else np.full(NA, 0.06))
                continue
            c = pts.mean(0)
            cs.append(c)
            e_ = ease(z)
            if skirt and spec.get("pleats"):
                # (`pleats` (count, depth): knife pleats round it, opening below the hips)
                n_p, d_p = spec["pleats"]
                e_ = e_ + d_p * (0.5 + 0.5 * np.cos(n_p * ang)) * float(smooth(crotch_z + 0.1, crotch_z - 0.05, z))
            if inner_ is not None:
                # (`inner_ease`: the ease toward the other leg capped — a wide leg's full ease all round, the two legs'
                # tubes met between the knees and the union made a web there)
                w_ = np.clip(-inner_ * dirs[:, 0], 0.0, 1.0)
                e_ = e_ * (1 - w_) + np.minimum(e_, spec["inner_ease"]) * w_
            rs.append(polar(hull2(pts), c, NA) + e_)
        cs, rs = np.array(cs), np.array(rs)
        raw = rs.copy()
        for _ in range(6):
            rs[1:-1] = (rs[:-2] + 2 * rs[1:-1] + rs[2:]) / 4
            cs[1:-1] = (cs[:-2] + 2 * cs[1:-1] + cs[2:]) / 4
            rs = (np.roll(rs, 1, 1) + 2 * rs + np.roll(rs, -1, 1)) / 4
        rs = np.maximum(rs, raw - 0.002)
        return [np.column_stack([c[None, :] + dirs * r[:, None], np.full(NA, z)]) for z, c, r in zip(zs, cs, rs, strict=True)]

    hips = ~on_arm & (PA[:, 2] < top_z + 0.06)
    # (the hips' hull on down past the crotch, round both thighs, its floor the crotch's seam: the legs' tubes, met
    # in the middle, made a web through the body there and the fall flung it)
    low_z = crotch_z - spec.get("rise_below", 0.085)
    if skirt:
        # (a skirt: the hips' hull on down round both legs to the hem, flaring below the seat — `flare` m a metre)
        low_z = hem_z - 0.04
    zs = np.arange(low_z, top_z + 0.03 + spec.get("back_rise", 0.0), 0.012)
    fl_ = spec.get("flare", 0.0)
    parts = [tube_mesh(rings_of(hips, zs, lambda z: e_waist + (e_seat - e_waist) * smooth(top_z, crotch_z + 0.08, z)
                                + fl_ * max(0.0, crotch_z + 0.08 - z)))]
    for S in ("" if skirt else "LR"):
        side = (legw[S] > 0.5) & (PA[:, 0] * (1 if S == "L" else -1) > 0)
        zl = np.arange(an_z - 0.01, crotch_z + 0.06, 0.012)[::-1]

        def ease(z):
            if z > kn_z:
                return e_knee + (e_thigh - e_knee) * smooth(kn_z, crotch_z, z)
            return e_ankle + (e_knee - e_ankle) * smooth(an_z, kn_z, z)

        inner_ = (1.0 if S == "L" else -1.0) if "inner_ease" in spec else None
        R = rings_of(side, zl, ease)
        inner_ = None
        # (on past the ankle as the ankle's ring, down to the hem and a little more: the foot left out)
        for z in np.arange(an_z - 0.022, hem_z - 0.03, -0.012):
            r = R[-1].copy()
            r[:, 2] = z
            R.append(r)
        parts.append(tube_mesh(R))
    allV, allF = [], []
    for V_, F_ in parts:
        o = len(allV)
        allV += V_
        allF += [tuple(i + o for i in f) for f in F_]
    m = bpy.data.meshes.new("shell")
    m.from_pydata(allV, [], allF)
    m.update()
    ob = bpy.data.objects.new("shell", m)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new("union", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.0085
    # (the voxels' steps smoothed away: kept, they fell into the cloth as ripples across it a centimetre apart)
    sm_ = ob.modifiers.new("smooth", "SMOOTH")
    sm_.factor = 0.9
    sm_.iterations = int(os.environ.get("SEW_SMOOTH", "12"))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    U = np.array([v.co[:] for v in em.vertices])
    UF = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    # (`back_rise`: the waist cut higher behind — level all round, over a woman's seat the top of its crease showed
    # above the waistband at the back)
    rise_ = spec.get("back_rise", 0.0) * smooth(hips_j[1] - 0.02, hips_j[1] + 0.08, U[:, 1])
    keep = (U[:, 2] < top_z + rise_) & (U[:, 2] > hem_z)
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in PA], [tuple(map(int, t)) for t in TRI])
    zone = np.zeros(len(U), dtype=bool)
    for i, x in enumerate(U):
        if zone[i]:
            continue
        loc, nn, _, _ = treeA.find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if h < 0.006:
            U[i] = np.array(loc) + np.array(nn) * 0.006
    if os.environ.get("SEW_DIAG"):
        d = Vector((0.31, 0.17, 0.935)).normalized()
        ins = []
        for i, x in enumerate(U):
            if not keep[i]:
                continue
            o, n = Vector(tuple(map(float, x))), 0
            for _ in range(40):
                hit = treeA.ray_cast(o, d, 3.0)
                if hit[0] is None:
                    break
                n += 1
                o = hit[0] + d * 1e-5
            if n % 2:
                ins.append(x)
        ins = np.array(ins)
        print("DIAG8 inside after the push", len(ins), "of", int(keep.sum()), ins[:12].round(3) if len(ins) else "")
    faces = [f for f in UF if keep[list(f)].all()]
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in U]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    m = bpy.data.meshes.new("cloth")
    bm.to_mesh(m)
    bm.free()
    spec["_pin_z"] = top_z - 0.03
    spec["_crotch"] = crotch_z
    return m


# ── the fall ───────────────────────────────────────────────────────────────────────────────────────────
D_LAST = None


def simulate(spec, cloth_mesh, PA, frames=36, self_coll=False, to=None, lower=20, friction=8.0, hands=True):
    """Let the cloth fall onto the body (posed `PA`) under gravity (its collider the body, a few millimetres thick;
    `self_coll`: the cloth kept off itself too — where it's folded close, under the arms)."""
    sc = bpy.context.scene
    # (the body as it'll be dressed under it: from the waist down, a pair of trousers' thickness out — fallen on
    # bare hips, the trousers came through the tee's hem)
    nrm = np.zeros_like(PA)
    fn = np.cross(PA[TRI[:, 1]] - PA[TRI[:, 0]], PA[TRI[:, 2]] - PA[TRI[:, 0]])
    for c in range(3):
        np.add.at(nrm, TRI[:, c], fn)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    waist = hips_j[2] + 0.1
    under = spec.get("over_bottoms", 0.0 if spec.get("kind") == "bottom" else 0.02) * smooth(waist + 0.05, waist - 0.04, PA[:, 2]) * (np.maximum(armw["L"], armw["R"]) < 0.5)
    # (an outer garment's: the top under it too, all over the torso and arms — on the bare body, the tee came
    # through the coat's shoulders)
    over_top = spec.get("over_top", 0.0)
    if over_top:
        under = under + over_top * (BW[:, JN.index("head")] < 0.5) * (np.maximum(armw["L"], armw["R"]) < 0.5) + over_top * 0.7 * (np.maximum(armw["L"], armw["R"]) >= 0.5)
    if spec.get("pad"):
        # (a coat's shoulder pads: its shoulders set square on a padded line from the neck's foot out over the joint)
        for S_ in "LR":
            tip = np.array(D_LAST[f"shoulder{S_}"] @ np.r_[sh[S_], 1])[:3] if D_LAST is not None else sh[S_]
            d_ = np.linalg.norm(PA - (tip + np.array([0, 0, 0.03])), axis=1)
            under = under + spec["pad"] * smooth(0.11, 0.04, d_) * (PA[:, 2] > tip[2] - 0.04)
    PC = PA + nrm * under[:, None]
    tri = TRI
    if not hands:
        # (the hands left out: let down to the sides they hang at a top's hem, and pushed it out in flaps)
        hw = BW[:, [j for j, n in enumerate(JN) if n.startswith(("wrist", "fingers", "index", "thumb", "ring", "little"))]].sum(1)
        if spec.get("lower_no_arms"):
            # (sleeveless: no arm in the let-down's collider — no sleeve to carry, and coming down they crushed the
            # cloth under the armholes)
            hw = hw + np.maximum(armw["L"], armw["R"])
        if spec.get("lower_no_forearm"):
            # (and a short sleeve's forearm: let down along a skirt's side it pinched the cloth into a fold and drew the
            # hem up there)
            hw = hw + BW[:, [j for j, n in enumerate(JN) if n.startswith(("elbow", "forearm"))]].sum(1)
        tri = TRI[~(hw > 0.5)[TRI].all(1)]
    PT = None
    if to is not None:
        # (the body moving to `to` over `lower` frames — the arms let down from the A pose to the sides — and the
        # cloth carried with it: the sleeves settle between the arms and the sides as cloth does)
        nt = np.zeros_like(to)
        ft = np.cross(to[TRI[:, 1]] - to[TRI[:, 0]], to[TRI[:, 2]] - to[TRI[:, 0]])
        for c in range(3):
            np.add.at(nt, TRI[:, c], ft)
        nt /= np.maximum(np.linalg.norm(nt, axis=1, keepdims=True), 1e-9)
        PT = to + nt * under[:, None]
    if "_crotch" in spec and os.environ.get("SEW_CROTCH_OUT"):
        # (a bottom's: the crotch left out — the body folds into itself there, and cloth between its folds was flung)
        cz = spec["_crotch"]
        zone = (np.abs(PA[:, 0]) < 0.045) & (PA[:, 2] > cz - 0.12) & (PA[:, 2] < cz + 0.03)
        tri = TRI[~zone[TRI].all(1)]
    bm_ = bpy.data.meshes.new("collider")
    bm_.from_pydata([tuple(map(float, p)) for p in PC], [], [tuple(map(int, t)) for t in tri])
    bm_.update()
    col = bpy.data.objects.new("collider", bm_)
    sc.collection.objects.link(col)
    if PT is not None:
        col.shape_key_add(name="Basis")
        kb = col.shape_key_add(name="to")
        kb.data.foreach_set("co", PT.astype(np.float32).ravel())
        kb.value = 0.0
        kb.keyframe_insert("value", frame=1)
        kb.value = 1.0
        kb.keyframe_insert("value", frame=lower)
    col.modifiers.new("col", "COLLISION")
    col.collision.thickness_outer = 0.004
    col.collision.cloth_friction = friction
    ob = bpy.data.objects.new("cloth", cloth_mesh)
    sc.collection.objects.link(ob)
    cm = ob.modifiers.new("cloth", "CLOTH")
    cs = cm.settings
    if "_pin_z" in spec and not os.environ.get("SEW_NOPIN"):
        # (a bottom held up by its waist, as a belt holds it: the band pinned, the rest let fall)
        vg = ob.vertex_groups.new(name="pin")
        vg.add([v.index for v in cloth_mesh.vertices if v.co.z > spec["_pin_z"]], 1.0, "REPLACE")
        cs.vertex_group_mass = "pin"
        cs.pin_stiffness = 1.0
    c = spec["cloth"]
    cs.quality = 12
    cs.mass = c["mass"]
    cs.tension_stiffness = c["tension"]
    cs.compression_stiffness = c["compression"]
    cs.shear_stiffness = c["shear"]
    cs.bending_stiffness = c["bending"]
    cs.air_damping = 2.0
    cm.collision_settings.distance_min = 0.003
    cm.collision_settings.collision_quality = 3
    cm.collision_settings.use_self_collision = self_coll
    cm.collision_settings.self_distance_min = 0.004
    cm.point_cache.frame_start = 1
    cm.point_cache.frame_end = frames
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    X = np.array([v.co[:] for v in em.vertices])
    F = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    sc.frame_set(1)
    bpy.data.objects.remove(ob)
    bpy.data.objects.remove(col)
    return X, F


# ── finishing ──────────────────────────────────────────────────────────────────────────────────────────
def thin(X, F, faces):
    """Fewer faces for the game (its budget): the fallen cloth collapsed to ~`faces` quads' worth, its shape and
    big folds kept."""
    m = bpy.data.meshes.new("thin")
    m.from_pydata([tuple(map(float, p)) for p in X], [], [tuple(map(int, f)) for f in F])
    m.update()
    ob = bpy.data.objects.new("thin", m)
    bpy.context.scene.collection.objects.link(ob)
    dm = ob.modifiers.new("d", "DECIMATE")
    dm.ratio = min(1.0, faces / max(len(F), 1))
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    X2 = np.array([v.co[:] for v in em.vertices])
    F2 = [tuple(p.vertices) for p in em.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    return X2, F2



def boundary_loops(F):
    from collections import defaultdict

    cnt = defaultdict(int)
    for f in F:
        for i in range(len(f)):
            e = tuple(sorted((f[i], f[(i + 1) % len(f)])))
            cnt[e] += 1
    nxt = defaultdict(list)
    for (a, b), c in cnt.items():
        if c == 1:
            nxt[a].append(b)
            nxt[b].append(a)
    loops, seen = [], set()
    for s in list(nxt):
        if s in seen:
            continue
        loop = [s]
        seen.add(s)
        prev, cur = None, s
        while True:
            cand = [x for x in nxt[cur] if x != prev and x not in seen]
            if not cand:
                break
            prev, cur = cur, cand[0]
            seen.add(cur)
            loop.append(cur)
        if len(loop) > 8:
            loops.append(loop)
    return loops


LOOP_OF = []
# (each band's points round one ring: by its first point's index)
LOOP_N = {}


def finish(spec, X, F):
    """The cloth relaxed a little and its edges finished as cloth is: each open edge a clean band of its own — a
    smooth curve, evenly spaced, lying just over the cloth's edge (its voxel-cut, thinned edge hidden under it) —
    a folded hem at the sleeves and the waist (its face over the cloth, the fold's thickness, the turn inside), and
    round the neck a rib band standing up off it."""
    X = X.copy()
    LOOP_OF.clear()
    LOOP_N.clear()
    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    for _ in range(2):
        X = np.array([0.5 * X[i] + 0.5 * X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
    loops = boundary_loops(F)
    # (the cloth next to each edge relaxed harder: a band lies over it)
    near = np.zeros(len(X), dtype=bool)
    for lp in loops:
        near[lp] = True
    rings_, rounds_ = spec.get("edge_relax", (2, 4))
    for _ in range(rings_):
        for i in np.where(near)[0]:
            near[list(nb[i])] = True
    for _ in range(rounds_):
        avg = np.array([X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
        X[near] = 0.4 * X[near] + 0.6 * avg[near]
    if rounds_ > 4:
        # (relaxed hard, kept off the skin: a narrow strap between two edges crumpled on the shoulder)
        # (the trunk's skin only: the arm hangs in a tank's armhole at rest, and its edge put off the arm's skin
        # came out in a sawtooth all round)
        tr_ = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI[(np.maximum(armw["L"], armw["R"]) < 0.5)[TRI].all(1)]])
        for i in np.where(near)[0]:
            loc, nn, _, _ = tr_.find_nearest(Vector(tuple(map(float, X[i]))))
            if loc is None:
                continue
            h = (X[i] - np.array(loc)) @ np.array(nn)
            if h < 0.003:
                X[i] = np.array(loc) + np.array(nn) * 0.003
    Vl, Fl = [tuple(p) for p in X], list(F)
    cloth_c = X.mean(0)
    nk_z = max(np.mean(X[lp][:, 2]) for lp in loops) if loops else 0
    neck_lp = None
    if loops and spec.get("kind") != "bottom":
        # (a top's neckline: the edge round the neck's axis — not the highest: a tank's armholes stand over its deep
        # scoop, and the neck's rib went round an armhole)
        cand = [i for i, lp in enumerate(loops) if np.mean(X[lp][:, 2]) > hips_j[2] + 0.2]
        if cand:
            neck_lp = min(cand, key=lambda i: np.linalg.norm(X[loops[i]][:, :2].mean(0) - neck_j[:2]))
    # (the cloth's thickness at its edges: a coat's wool several millimetres — at a tee's it read as paper)
    T = spec.get("edge_thick", 0.0022)
    ctree = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])

    def surf_n(q):
        """the cloth's normal at q, out from the body"""
        h_ = ctree.find_nearest(Vector(tuple(map(float, q))))
        if h_[0] is None:
            return None
        nn_ = np.array(h_[1])
        sk_ = (PTRUNK if spec.get("armhole") is not None else PTREE).find_nearest(Vector(tuple(map(float, q))))
        if sk_[0] is not None and nn_ @ (np.array(q) - np.array(sk_[0])) < 0:
            nn_ = -nn_
        return nn_

    for li, lp in enumerate(loops):
        L0 = X[lp].copy()
        neck = (li == neck_lp) if neck_lp is not None else abs(np.mean(L0[:, 2]) - nk_z) < 1e-6
        band = neck and spec.get("kind") == "bottom"
        facing = neck and spec.get("neck_band") == "facing"
        neck = neck and not band and not facing
        c0 = L0.mean(0)
        r0 = np.linalg.norm(L0 - c0, axis=1).mean()
        # (a cuff also by the wrist it's round: a man's sleeve end flattened at his hip measured wider than a cuff, and was
        # finished as a hem — a flat band standing off the hand)
        near_wrist = min(np.linalg.norm(c0 - joint(f"wrist{S_}")) for S_ in "LR") < 0.1
        cuff = not neck and not band and not facing and (r0 < 0.075 or near_wrist) and "cuff" in spec
        if not neck and not band and not facing and r0 > 0.12 and "hem_level" in spec:
            # (a rib hem is level: a knit band pulls the hem straight round, its waves gone)
            L0[:, 2] = c0[2] + (L0[:, 2] - c0[2]) * spec["hem_level"]
        # (a V neck's edge smoothed little, its point held: smoothed as a round one, a cardigan's V came out a scoop)
        # (a V neck's edge smoothed little, its point held: smoothed as a round one, a cardigan's V came out a scoop)
        vee_lp = (neck or facing) and "vee" in spec and spec.get("kind") != "bottom" and not os.environ.get("SEW_VEE_ROUND")
        k_low = int(np.argmin(L0[:, 2])) if vee_lp else -1
        p_low = L0[k_low].copy() if vee_lp else None
        for _ in range(spec.get("vee_smooth", 6) if vee_lp else 30):
            L0 = (np.roll(L0, 1, 0) + 2 * L0 + np.roll(L0, -1, 0)) / 4
            if vee_lp:
                L0[k_low] = p_low
        # (smoothing a closed edge shrinks it: grown back to its own size round its own middle — shrunk, the band
        # sat inside the cloth's edge and the edge showed round it in scallops)
        c1 = L0.mean(0)
        L0 = c0 + (L0 - c1) * (r0 / max(np.linalg.norm(L0 - c1, axis=1).mean(), 1e-9))
        # (evenly spaced along it, ~6 mm apart)
        seg = np.linalg.norm(np.roll(L0, -1, 0) - L0, axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        per = s[-1]
        n = max(24, int(per / 0.006))
        ts = np.linspace(0, per, n, endpoint=False)
        Lc = np.vstack([L0, L0[:1]])
        C = np.stack([np.interp(ts, s, Lc[:, k]) for k in range(3)], 1)
        ctr = C.mean(0)
        # (the edge's plane: its normal the band's way into the cloth — toward the cloth's middle)
        _, _, vt = np.linalg.svd(C - ctr)
        pn = vt[2]
        if (cloth_c - ctr) @ pn < 0:
            pn = -pn
        out = (C - ctr) - np.outer((C - ctr) @ pn, pn)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        pl = np.tile(pn, (len(C), 1))
        # (a sleeveless top's armhole: not flat either, round the shoulder and down under the arm)
        armhole_lp = spec.get("armhole") is not None and not (neck or band or facing) and 0.05 < r0 < 0.13
        if spec.get("edge_local") and (neck or facing or armhole_lp):
            # (a neckline's only: a short sleeve's underside lies on the side, and the side's normal taken for its
            # own set its band off it in a loop)
            # (each point's own frame — the cloth's normal there, and into the cloth across the edge — not the edge's
            # plane's: a scooped neckline isn't flat, and its facing stood off it in teeth at the shoulders)
            for k_ in range(len(C)):
                sn = surf_n(C[k_])
                if sn is None:
                    continue
                tg = C[(k_ + 1) % len(C)] - C[k_ - 1]
                tg /= max(np.linalg.norm(tg), 1e-9)
                q_ = np.cross(sn, tg)
                q_ /= max(np.linalg.norm(q_), 1e-9)
                if q_ @ pn < 0:
                    q_ = -q_
                out[k_], pl[k_] = sn, q_
            # (an armhole's more: under the hanging arm its cloth turns sharp, and its band's fold went in blocks)
            for _ in range(int(os.environ.get("SEW_PIT_FRAME", 24)) if armhole_lp else 6):
                out = (np.roll(out, 1, 0) + 2 * out + np.roll(out, -1, 0)) / 4
                pl = (np.roll(pl, 1, 0) + 2 * pl + np.roll(pl, -1, 0)) / 4
            out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
            pl -= out * np.sum(pl * out, axis=1, keepdims=True)
            pl /= np.maximum(np.linalg.norm(pl, axis=1, keepdims=True), 1e-9)
        # (not a rib's neckline: trimmed under its band, a scooped one was left in holes along it)
        # (nor a sleeveless armhole: a narrow strap trimmed from both its edges tore in a hole on the shoulder)
        if not os.environ.get("SEW_NO_TRIM") and not armhole_lp and (not (neck or band or facing) or (spec.get("edge_local") and facing)):
            # (hems and cuffs only: a V's edge isn't flat, its plane's normal points out of the chest, and pushed
            # along it the cloth by the lapels crumpled)
            # (the cloth's own edge kept inside its band: smoothed and levelled, the band ran straight while the cut
            # edge under it zigzagged out below it — a hem of hanging shards)
            ring, seen = list(lp), set(lp)
            for depth, keep in ((0, 0.004), (1, 0.007), (2, 0.010)):
                kc = KDTree(len(C))
                for k_, c_ in enumerate(C):
                    kc.insert(Vector(tuple(map(float, c_))), k_)
                kc.balance()
                for i in ring:
                    k_ = kc.find(Vector(tuple(map(float, X[i]))))[1]
                    d_ = (X[i] - C[k_]) @ pl[k_]
                    if d_ < keep:
                        # (along the cloth, not straight along the edge's normal: up a flared skirt that pulled the
                        # hem in under itself in a bubble)
                        # (a sleeve's straight along its axis: under the arm the nearest cloth is the side's, and
                        # projected on that the sleeve's hem was pulled off its band in a gap)
                        sn = surf_n(X[i]) if r0 > 0.09 else None
                        sv = pl[k_] if sn is None else pl[k_] - sn * (pl[k_] @ sn)
                        sv /= max(np.linalg.norm(sv), 1e-9)
                        X[i] = X[i] + sv * ((keep - d_) / max(sv @ pl[k_], 0.3))
                        Vl[i] = tuple(X[i])
                if os.environ.get("SEW_TRIMDIAG"):
                    print(f"TRIM loop n={len(lp)} neck={neck} facing={facing} depth={depth} ring={len(ring)} zC={C[:, 2].mean():.3f}")
                nxt = []
                for i in ring:
                    for j in nb[i]:
                        if j not in seen:
                            seen.add(j)
                            nxt.append(j)
                ring = nxt
        lift = 0.0016
        if neck:
            # (the rib: from a little down on the cloth, up off the neckline toward the neck, over and back inside)
            h = spec["rib"]
            up = -pl * 0.85 - out * 0.15
            up /= np.linalg.norm(up, axis=1, keepdims=True)
            rings = [C + out * lift + pl * 0.012, C + out * lift, C + out * lift + up * h,
                     C - out * T + up * h, C - out * T, C - out * T + pl * 0.008]
        else:
            # (a waistband: a hem as deep as the band, the cloth's thickness doubled)
            h = spec["band"] if band else (spec.get("armhole_fold", spec["hem_fold"]) if armhole_lp else spec["hem_fold"])
            if facing and "facing_fold" in spec:
                # (a neckline's facing its own depth: a knit's 5 cm hem band laid flat round a V stood up off the
                # shoulders' curve in tabs)
                h = spec["facing_fold"]
                if "facing_side" in spec:
                    # (`facing_side`: shallower over the shoulders — deep enough behind to hold the cloth under it
                    # with the arms raised, and as deep where it crosses the shoulder's curve, it stood up there in
                    # tabs)
                    th_ = np.arctan2(C[:, 0] - neck_j[0], -(C[:, 1] - neck_j[1]))
                    h = (spec["facing_fold"] + (spec["facing_side"] - spec["facing_fold"]) * np.sin(th_) ** 4)[:, None]
            Tk = spec.get("thick", T) if band else T
            if cuff and "cuff_fold" in spec:
                # (a shirt's cuff: a band sewn on, deeper than a hem and doubled)
                h = spec["cuff_fold"]
                Tk = spec.get("cuff_thick", T)
            Ce = C
            ax_cuff = None
            if cuff:
                # (a rib cuff gathers to the wrist: its edge drawn in round the arm, a funnel from the sleeve —
                # as wide as the sleeve, it stood off the wrist as a box)
                loc_ = PTREE.find_nearest(Vector(tuple(map(float, ctr))))
                wr = (loc_[3] if loc_[0] is not None else 0.03) + spec["cuff"]
                if "cuff_fold" in spec:
                    # (round the forearm's own line, its widest: from the middle of a man's sleeve end flattened at his
                    # hip, the skin nearest was close, and the sleeve drawn in to it went into his arm)
                    S_ = "L" if ctr[0] > 0 else "R"
                    e0, e1 = joint(f"elbow{S_}"), joint(f"wrist{S_}")
                    if spec.get("kind") == "bottom":
                        # (a trouser leg's: along the shin — taken along the forearm, a jogger's ankle cuff stood off
                        # the shoe as a funnel)
                        e0, e1 = joint(f"knee{S_}"), joint(f"ankle{S_}")
                    ax_e = (e1 - e0) / np.linalg.norm(e1 - e0)
                    ctr = e0 + ax_e * float((ctr - e0) @ ax_e)
                    if spec.get("cuff_axis"):
                        ax_cuff = ax_e
                    u_ = np.cross(ax_e, [0, 0, 1.0]) if abs(ax_e[2]) < 0.9 else np.cross(ax_e, [1.0, 0, 0])
                    u_ /= np.linalg.norm(u_)
                    v_ = np.cross(ax_e, u_)
                    rs_ = []
                    for q in np.linspace(0, 2 * math.pi, 12, endpoint=False):
                        dv_ = u_ * math.cos(q) + v_ * math.sin(q)
                        h_ = PTREE.ray_cast(Vector(tuple(map(float, ctr))), Vector(tuple(map(float, dv_))), 0.2)
                        if h_[0] is not None:
                            rs_.append(h_[3])
                    if rs_:
                        wr = max(rs_) + spec["cuff"]
                rr = np.linalg.norm(C - ctr, axis=1).mean()
                if rr > wr:
                    Ce = ctr + (C - ctr) * (wr / rr)
            rings = [C + out * lift + pl * h, Ce + out * lift, Ce + out * (lift * 0.5) - pl * 0.0012, Ce - out * Tk,
                     C - out * Tk + pl * h]
            if cuff and "cuff_fold" in spec and (Ce is not C or ax_cuff is not None):
                # (a shirt's cuff is a straight band the wrist's size, the sleeve gathered into it: built as a rib's
                # funnel from the sleeve's width, the sleeve's own cloth ran through its 5 cm and showed in slits)
                ax_ = pl[0]
                if ax_cuff is not None:
                    # (along the forearm, not the edge's own plane: a man's sleeve end lies flattened on his hip, its
                    # plane tilted, and the band built along it stood off his wrist in a plate)
                    # (into the sleeve: up the forearm toward the elbow)
                    ax_ = -ax_cuff
                    rel_ = C - ctr
                    out = rel_ - np.outer(rel_ @ ax_, ax_)
                    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
                    # (round the wrist's own shape, the cuff's ease off it: a circle as wide as its widest stood off a
                    # woman's slim wrist in a bell)
                    rk_ = np.full(len(C), wr)
                    for k_ in range(len(C)):
                        h_ = PTREE.ray_cast(Vector(tuple(map(float, ctr))), Vector(tuple(map(float, out[k_]))), 0.2)
                        if h_[0] is not None:
                            rk_[k_] = h_[3] + spec["cuff"]
                    for _ in range(4):
                        rk_ = (np.roll(rk_, 1) + 2 * rk_ + np.roll(rk_, -1)) / 4
                    Ce = ctr + out * rk_[:, None]
                rings = [Ce + out * lift + ax_ * h, Ce + out * lift, Ce + out * (lift * 0.5) - ax_ * 0.0012,
                         Ce - out * Tk, Ce - out * Tk + ax_ * h]
                tgt = (float(rk_.max()) if ax_cuff is not None else wr) - Tk - 0.002
                rel = X - ctr
                d_ = rel @ ax_
                rad = rel - np.outer(d_, ax_)
                r_ = np.linalg.norm(rad, axis=1)
                # (the sleeve's own cloth only, round its own axis: by the wrist hanging at the hip, the shirt's side
                # within reach was drawn in onto the skin with it, and the jeans stood through)
                own = np.asarray(SLEEVE[: len(X)], dtype=bool) if SLEEVE is not None and len(SLEEVE) >= len(X) else np.ones(len(X), dtype=bool)
                lo_ = -0.06 if ax_cuff is not None else -0.01
                sel = np.where((d_ > lo_) & (d_ < h + 0.03) & (r_ < rr + 0.03) & ((r_ > tgt) | (d_ < 0.002)) & own)[0]
                for i in sel:
                    w_ = 1.0 if d_[i] <= h else float(smooth(h + 0.03, h, d_[i]))
                    # (squared to the band along the forearm: the tilted edge's low side, past the band's fold, drawn
                    # up inside it)
                    da_ = max(d_[i], 0.002) if ax_cuff is not None else d_[i]
                    X[i] = ctr + ax_ * da_ + rad[i] / r_[i] * (r_[i] + (min(tgt, r_[i]) - r_[i]) * w_)
                    Vl[i] = tuple(X[i])
        idx_prev = None
        LOOP_OF.append((len(Vl), len(Vl) + n * len(rings), list(lp)))
        LOOP_N[len(Vl)] = n
        for r in rings:
            base = len(Vl)
            Vl += [tuple(p) for p in r]
            idx = list(range(base, base + n))
            if idx_prev is not None:
                for j in range(n):
                    j2 = (j + 1) % n
                    q = (idx_prev[j], idx_prev[j2], idx[j2], idx[j])
                    A_, B_, C_ = np.array(Vl[q[0]]), np.array(Vl[q[1]]), np.array(Vl[q[2]])
                    nrm_ = np.cross(B_ - A_, C_ - A_)
                    mid = (A_ + C_) / 2
                    if nrm_ @ (mid - ctr - pn * ((mid - ctr) @ pn)) < 0:
                        q = q[::-1]
                    Fl.append(q)
            idx_prev = idx
    return np.array(Vl), Fl



# ── back to the rest pose, weighted, shaped, coded, unwrapped ─────────────────────────────────────────
def to_rest(Xa, PA, D, sleeve=None):
    """Back to the rest pose by the inverse of the skinning of the skin under each point in the A pose (where the
    arms stand off the sides: each point's skin its own) — those weights its own too. The torso's cloth by the skin
    that isn't wholly the arm's (the shoulder's top is in)."""
    kd = KDTree(len(PA))
    for i, p in enumerate(PA):
        kd.insert(Vector(p), i)
    kd.balance()
    notarm = np.where(np.maximum(armw["L"], armw["R"]) < 0.9)[0]
    kdt = KDTree(len(notarm))
    for i in notarm:
        kdt.insert(Vector(PA[i]), int(i))
    kdt.balance()
    out = np.zeros_like(Xa)
    W = np.zeros((len(Xa), len(JN)))
    names = [pb_ for pb_ in JN]
    Dm = np.array([D[n] for n in names])
    for i, x in enumerate(Xa):
        hits = (kdt if sleeve is not None and not sleeve[i] else kd).find_n(Vector(x), 8)
        ww = np.array([1 / max(h[2], 2e-3) ** 2 for h in hits])
        w = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum()
        W[i] = w
        M = np.tensordot(w, Dm, axes=1)
        out[i] = (np.linalg.inv(M) @ np.r_[x, 1])[:3]
    return out, W


SLEEVE = None


def trunk_tree():
    """The rest body without its arms and hands: what the torso's cloth lies on (by the hip, the hand hanging at the
    side was the nearest skin, and the cloth was pushed off it in a flap the hand's shape)."""
    tri = [tuple(map(int, t)) for t in TRI if (np.maximum(armw["L"], armw["R"])[list(t)] < 0.5).all()]
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in P], tri)


def no_hands_tree():
    hw = BW[:, [j for j, n in enumerate(JN) if n.startswith(("wrist", "fingers"))]].sum(1)
    tri = [tuple(map(int, t)) for t in TRI if not (hw[list(t)] > 0.5).all()]
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in P], tri)


def arm_clear(X, XA, F, torso, spec):
    """The torso's cloth below the armpits after the arms were let down: its drape as it fell in the A pose (the
    arms sweeping down dragged the coat's sides out in a ledge at the waist), then kept off the arms and hands as
    they hang at rest — pressed in under them, as a coat's side lies under the arm (the hand was inside the side,
    the cloth through it). Only below the armpits: above, the cloth went with the shoulders."""
    X = X.copy()
    if not spec.get("arm_clear", True) or os.environ.get("SEW_NOARMCLEAR"):
        return X
    ease = spec.get("ease", (0.02, 0.02, 0.02))[2] + spec.get("edge_thick", 0.004)
    segs = []
    for S in "LR":
        b = rig.data.bones
        wr = np.array(b[f"wrist{S}"].head_local)
        tip = np.array(b[f"fingers3{S}"].tail_local) if f"fingers3{S}" in b else wr + (wr - el[S]) * 0.6
        for a0, a1, js, clear in ((sh[S], el[S], (f"shoulder{S}",), ease), (el[S], wr, (f"elbow{S}", f"forearm{S}"), ease),
                                  (wr, tip, (f"wrist{S}", f"fingers{S}", f"fingers2{S}", f"fingers3{S}"), 0.006)):
            w = BW[:, [JN.index(j) for j in js if j in JN]].sum(1)
            sk = P[w > 0.5]
            ax = a1 - a0
            t = np.clip((sk - a0) @ ax / (ax @ ax), 0, 1)
            r = np.percentile(np.linalg.norm(sk - (a0 + t[:, None] * ax), axis=1), 90) if len(sk) else 0.04
            segs.append((a0, a1, r + clear))
    arm_z = min(sh["L"][2], sh["R"][2])
    # (the sides only, where the arms came down: across the back its drape from the A pose made a crease over the hips)
    # (from under the chest: its edge mixing two shapes across a man's pecs left crumpled marks there)
    top_ = spec.get("drape_from", 0.14)
    w = smooth(arm_z - top_, arm_z - top_ - 0.12, X[:, 2]) * torso * smooth(0.09, 0.15, np.abs(X[:, 0]))
    if spec.get("drape_hem_fade"):
        # (a skirt's hem keeps its settled fall: its drape from the A pose, unsettled there, curled the hem in under
        # itself in a bubble — the waist and hips take it, where the arms coming down left a ledge and saddlebags)
        hz = hips_j[2] + spec.get("hem", 0.0)
        w = w * smooth(hz + 0.04, hz + 0.2, X[:, 2])
    if spec.get("arm_drape", True):
        dX = (XA - X) * w[:, None]
        if spec.get("drape_hem_fade"):
            # (its width only: the A pose's side hung at another height, and the hem's band jogged up the sides)
            dX[:, 2] = 0
        X = X + dX
    # (not a flared skirt's: fallen in the A pose, unsettled, its hem curled in under itself in a bubble)
    moved = np.zeros(len(X), dtype=bool)
    # (nor a skirt's hem: the fingers hang at it, and pushed in there it was notched)
    lowest = hips_j[2] + spec.get("hem", 0.0) + 0.14 if spec.get("drape_hem_fade") else -9.0

    def push():
        for a0, a1, r in segs:
            ax = a1 - a0
            t = np.clip((X - a0) @ ax / (ax @ ax), 0, 1)
            q = a0 + t[:, None] * ax
            v = X - q
            dist = np.linalg.norm(v, axis=1)
            # (well under the armpit: at it, a short sleeve's seam was pushed in off the arm and opened in holes)
            hit = torso & (dist < r) & (X[:, 2] < arm_z - spec.get("arm_clear_below", 0.06)) & (X[:, 2] > lowest)
            if not hit.any():
                continue
            # (toward the body, across the arm's axis: the cloth goes under the arm, never round its outside)
            c = np.zeros_like(q[hit])
            c[:, 1] = q[hit][:, 1]
            u = c - q[hit]
            u -= np.outer(u @ ax / (ax @ ax), ax)
            u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
            X[hit] = q[hit] + u * r
            moved[hit] = True

    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    for _ in range(3):
        push()
        near = moved.copy()
        for _r in range(3):
            for i in np.where(near)[0]:
                near[list(nb[i])] = True
        near &= torso
        for _s in range(4):
            avg = np.array([X[list(nb[i])].mean(0) if nb[i] else X[i] for i in range(len(X))])
            X[near] = X[near] * 0.5 + avg[near] * 0.5
    push()
    # (never deeper than what's worn under it — the top's thickness, the trousers' allowance below the waist, the
    # cloth's own: pressed in by the arm to the bare skin, the tee and the jeans came through the coat's sides)
    tree = trunk_tree()
    waist = hips_j[2] + 0.1
    for i in np.where(moved | (w > 0))[0]:
        x = X[i]
        loc, nn, _, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        # (the tee's hem stands off the waist more than its body: a centimetre more there)
        floor = spec.get("over_top", 0.0) + spec.get("over_bottoms", 0.02) * smooth(waist + 0.05, waist - 0.04, x[2]) + 0.006 + 0.01 * smooth(waist - 0.12, waist - 0.02, x[2]) * smooth(waist + 0.16, waist + 0.06, x[2])
        h = (x - np.array(loc)) @ np.array(nn)
        if h < floor:
            X[i] = np.array(loc) + np.array(nn) * floor
    print(f"  arms let down: {int((w > 0.5).sum())} torso points to their drape, {int(moved.sum())} kept off the arms")
    return X


def over_bottoms(X, allow, skip=None):
    """Cloth below the waist pushed out to the trousers' allowance off the rest body (its normal's way) — the
    trunk's and legs' skin, never the hands'; never a sleeve's (`skip`: a long sleeve's cuff by the hips went out
    with the side)."""
    if allow <= 0:
        return X
    tree = trunk_tree()
    waist = hips_j[2] + 0.1
    X = X.copy()
    for i, x in enumerate(X):
        if skip is not None and i < len(skip) and skip[i]:
            continue
        a = allow * smooth(waist + 0.05, waist - 0.04, x[2])
        if a < 1e-4:
            continue
        loc, nn, _, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if -0.01 < h < a + 0.003:
            X[i] = x + np.array(nn) * (a + 0.003 - h)
    return X


def out_of_body(X, F, gap=0.0035, rounds=6, still=None, whole=False):
    """Every cloth point inside the rest body (by the parity of its ray's crossings) moved out to the skin nearest it,
    `gap` off; the cloth relaxed a little between rounds so what moved doesn't crease."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI])
    trunk_tri = [tuple(map(int, t)) for t in TRI if (np.maximum(armw["L"], armw["R"])[list(t)] < 0.5).all()]
    trunk = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], trunk_tri)
    # (three rays, the most of them: one alone, straight up through the torso, the arm and the head's insides,
    # miscounted — a man's hip bone stood through his shirt)
    dirs = [Vector((0.31, 0.17, 0.935)).normalized(), Vector((-0.2, -0.95, 0.1)).normalized(), Vector((0.9, -0.3, -0.2)).normalized()]

    def inside(x):
        votes = 0
        for d in dirs:
            o = Vector(tuple(map(float, x)))
            n = 0
            for _ in range(40):
                hit = tree.ray_cast(o, d, 3.0)
                if hit[0] is None:
                    break
                n += 1
                o = hit[0] + d * 1e-5
            votes += n % 2
        return votes >= 2

    nb = [set() for _ in range(len(X))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    X = X.copy()
    touched = np.zeros(len(X), dtype=bool)
    for r in range(rounds):
        moved = 0
        for i, x in enumerate(X):
            # (the torso's cloth onto the torso's own skin, not the arm lying against it)
            # (`whole`: against the whole body — at the shoulder's point the torso's skin ends, and the torso's cloth
            # there taken onto its end stood in dots)
            # (a mask: those points only — the whole cloth against the whole body pushed a man's hem off the hands
            # hanging at his sides, and it stood out there in a lip)
            wh_ = whole is True or (whole is not False and whole is not None and i < len(whole) and whole[i])
            t_ = tree if wh_ or SLEEVE is None or i >= len(SLEEVE) or SLEEVE[i] else trunk
            loc, nn, _, _ = t_.find_nearest(Vector(tuple(map(float, x))))
            if loc is None:
                continue
            h = (x - np.array(loc)) @ np.array(nn)
            if h < gap and (h > -0.004 or inside(x)):
                X[i] = np.array(loc) + np.array(nn) * gap
                moved += 1
                touched[i] = True
        if r < rounds - 1:
            # (relaxed — where it was moved and a ring round it the most: crushed under the arm it crumpled)
            near = touched.copy()
            for i in np.where(touched)[0]:
                near[list(nb[i])] = True
            k = np.where(near, 0.75, 0.25)
            if still is not None:
                # (an edge's band kept as it was built: relaxed, its fold's rings, a millimetre apart, crumpled)
                k = np.where(still, 0.0, k)
            k = k[:, None]
            avg = np.array([X[list(n)].mean(0) if n else X[i] for i, n in enumerate(nb)])
            X = (1 - k) * X + k * avg
        print(f"  out of the body: round {r + 1}, {moved} points moved")
    return X


def nearest_of(Q, X):
    kd = KDTree(len(X))
    for i, p in enumerate(X):
        kd.insert(Vector(tuple(map(float, p))), i)
    kd.balance()
    return [kd.find(Vector(tuple(map(float, q))))[1] for q in Q]


def weights_rest(X):
    """Each cloth point's weights: the skin's under it (8 nearest at rest, by distance) — the torso's cloth the
    torso's skin's only (the sleeve's points and the edges' new ones by everything)."""
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(Vector(p), i)
    kd.balance()
    noarm = np.where(np.maximum(armw["L"], armw["R"]) < 0.5)[0]
    kdt = KDTree(len(noarm))
    for k, i in enumerate(noarm):
        kdt.insert(Vector(P[i]), int(i))
    kdt.balance()
    W = np.zeros((len(X), len(JN)))
    for i, x in enumerate(X):
        torso_pt = SLEEVE is not None and i < len(SLEEVE) and not SLEEVE[i]
        hits = (kdt if torso_pt else kd).find_n(Vector(x), 8)
        ww = np.array([1 / max(h[2], 2e-3) ** 2 for h in hits])
        W[i] = (ww[:, None] * BW[[h[1] for h in hits]]).sum(0) / ww.sum()
    return W


def pit_ease(V, Xr, F, rounds):
    """(sleeveless) per-point values eased along the cloth round both armholes, below the shoulders"""
    nb = [set() for _ in range(len(V))]
    for f in F:
        f = [int(i) for i in f if 0 <= int(i) < len(V)]
        for k_ in range(len(f)):
            nb[f[k_]].update((f[(k_ + 1) % len(f)], f[k_ - 1]))
    near = np.zeros(len(V), dtype=bool)
    for S_ in "LR":
        near |= (np.linalg.norm(Xr - sh[S_], axis=1) < 0.2) & (Xr[:, 2] < sh[S_][2] + 0.01)
    idx = [i for i in np.where(near)[0] if nb[i]]
    nbl = {i: list(nb[i]) for i in idx}
    for _ in range(rounds):
        Vn = V.copy()
        for i in idx:
            Vn[i] = 0.5 * V[i] + 0.5 * V[nbl[i]].mean(0)
        V = Vn
    return V


def hem_target(spec, x, y):
    """the hem's height wanted (`hem` off the hips, `tail` up toward the sides), at each (x, y)"""
    th_ = np.arctan2(x - hips_j[0], -(y - hips_j[1]))
    return hips_j[2] + spec["hem"] + spec.get("tail", 0) * np.abs(np.sin(th_)) ** spec.get("tail_power", 4)


def hem_settle(spec, Xr, F, sleeve):
    """(`hem_settle`) The torso's cloth let down to its hem's height at rest: the A pose's raised arms drew it up by its
    sleeves (a woman's back 14 cm, a man's all round 7) and it stayed up with them down — cut longer to make up for
    it, a longer cloth rose otherwise and caught on the thighs. Its hem measured round the hips against where it's
    wanted, each point below the chest moved down by that, all of it at the hem and none at the chest."""
    loops = boundary_loops(F)
    hem = None
    for lp in loops:
        L = Xr[lp]
        r0 = np.linalg.norm(L - L.mean(0), axis=1).mean()
        if r0 > 0.12 and (hem is None or L[:, 2].mean() < Xr[hem][:, 2].mean()):
            hem = lp
    if hem is None:
        return Xr
    L = Xr[hem]
    err = L[:, 2] - hem_target(spec, L[:, 0], L[:, 1])
    nb_ = 24
    k = np.floor((np.arctan2(L[:, 0] - hips_j[0], -(L[:, 1] - hips_j[1])) / (2 * math.pi) % 1.0) * nb_).astype(int) % nb_
    bins = np.full(nb_, np.nan)
    for b in range(nb_):
        if (k == b).any():
            bins[b] = float(np.mean(err[k == b]))
    ok = ~np.isnan(bins)
    idx = np.arange(nb_)
    bins = np.interp(idx, np.r_[idx[ok] - nb_, idx[ok], idx[ok] + nb_], np.tile(bins[ok], 3))
    for _ in range(2):
        bins = (np.roll(bins, 1) + 2 * bins + np.roll(bins, -1)) / 4
    bins = np.maximum(bins, 0.0)
    th_ = (np.arctan2(Xr[:, 0] - hips_j[0], -(Xr[:, 1] - hips_j[1])) / (2 * math.pi) % 1.0) * nb_
    k0 = np.floor(th_).astype(int) % nb_
    t = th_ - np.floor(th_)
    drop = bins[k0] * (1 - t) + bins[(k0 + 1) % nb_] * t
    chest = hips_j[2] + 0.3
    w = smooth(chest, L[:, 2].min(), Xr[:, 2]) * ~np.asarray(sleeve[: len(Xr)], dtype=bool)
    Xr = Xr.copy()
    Xr[:, 2] -= drop * w
    print(f"  the hem let down: {np.round(bins * 100, 1).min()}–{np.round(bins * 100, 1).max()} cm round it")
    return Xr


def armhole_lift(V, Xr):
    """(sleeveless) The armhole's lower edge lifted as one with a raised arm: its walls, front and back, are more the
    arm's than its bottom, and rising they closed on it and drew it down in a spike. Eased hard along the edge below
    the shoulder (the strap's top held), and a few centimetres into the cloth from it."""
    if os.environ.get("SEW_PIT_NOLIFT"):
        return V
    V = V.copy()
    reach = float(os.environ.get("SEW_PIT_LIFT_IN", 0.05))
    for _, _, lp in LOOP_OF:
        lp = np.asarray(lp, dtype=int)
        if lp.max() >= len(V):
            continue
        Lx = Xr[lp]
        S_ = "L" if Lx[:, 0].mean() > 0 else "R"
        if abs(Lx[:, 0].mean()) < 0.08 or np.linalg.norm(Lx.mean(0) - sh[S_]) > 0.2:
            continue
        # (how free each point of the edge is: none on the strap's top, whole round the bottom)
        free = smooth(sh[S_][2] - 0.01, sh[S_][2] - 0.08, Lx[:, 2])
        E = V[lp].copy()
        for _ in range(int(os.environ.get("SEW_PIT_LIFT", 400))):
            Es = (np.roll(E, 1, 0) + 2 * E + np.roll(E, -1, 0)) / 4
            E = E + free[:, None] * (Es - E)
        # (into the cloth: each point near the edge toward its nearest edge point's)
        kd = KDTree(len(lp))
        for k_, x in enumerate(Lx):
            kd.insert(Vector(tuple(map(float, x))), k_)
        kd.balance()
        side = np.where(np.sign(Xr[:, 0]) == (1 if S_ == "L" else -1))[0]
        for i in side:
            _, k_, d_ = kd.find(Vector(tuple(map(float, Xr[i]))))
            a = float(smooth(reach, 0.0, d_)) * free[k_]
            if a > 0:
                V[i] = (1 - a) * V[i] + a * E[k_]
    return V


def band_as_edge(V):
    """each band's points' values as the edge point it's folded from"""
    cm, bs = globals().get("CLOTH_MAIN"), globals().get("BAND_SRC")
    if cm is None or bs is None or os.environ.get("SEW_BAND_OWN"):
        return V
    V = V.copy()
    n0 = cm[0]
    m = min(len(bs), len(V) - n0)
    V[n0 : n0 + m] = V[np.asarray(bs[:m], dtype=int)]
    if not os.environ.get("SEW_BAND_STEPS"):
        # (and blended round each of its rings: a band's points are twice as close as its edge's, and each the
        # nearest's alone, they went in rigid pairs — posed where the edge's points part, a blazer's hem band over a
        # raised thigh came out a dark staircase)
        for a0_, a1_, _lp in LOOP_OF:
            n_ = LOOP_N.get(a0_)
            if not n_ or a1_ > len(V):
                continue
            for r0_ in range(a0_, a1_, n_):
                seg_ = V[r0_ : r0_ + n_]
                for _ in range(3):
                    seg_ = (np.roll(seg_, 1, 0) + 2 * seg_ + np.roll(seg_, -1, 0)) / 4
                V[r0_ : r0_ + n_] = seg_
    return V


def pit_share(Xr, spec, S_):
    """(sleeveless) how much of the arm's a point keeps: all on the strap, `armhole_arm` below the shoulder"""
    shz = float(sh[S_][2])
    side = np.sign(Xr[:, 0]) == (1 if S_ == "L" else -1)
    k0 = float(os.environ.get("SEW_PIT_ARM", spec.get("armhole_arm", 0.0)))
    return np.where(side, k0 + (1 - k0) * smooth(shz - 0.08, shz - 0.01, Xr[:, 2]), 1.0)


def sleeveless(W, Xr, spec, F=None):
    """(sleeveless: no sleeve to carry, and the torso's cloth under the arm went up with it — the skin there is the
    arm's in part (no collarbone in the rig: the shoulder joint is the upper arm), and a raised arm drew the armhole's
    band up the side in strips. Below the shoulder the arm's share given to the chest; the strap over the shoulder
    keeps it, the skin it lies on moves so)"""
    if spec.get("armhole") is None or os.environ.get("SEW_ARM_KEEP"):
        return W
    W = W.copy()
    for S_ in "LR":
        k = pit_share(Xr, spec, S_)
        a = W[:, ARM[S_]]
        W[:, JN.index("chest")] += a.sum(1) * (1 - k)
        W[:, ARM[S_]] = a * k[:, None]
    # (and eased along the cloth round the armhole: at the armpit's crease the skin's arm weight jumps, and the
    # cloth's edge under the arm, tied to either side of it, came apart in a notch with the arm raised)
    if F is not None and not os.environ.get("SEW_PIT_NOEASE"):
        W = pit_ease(W, Xr, F, int(os.environ.get("SEW_PIT_EASE", 30)))
    W = armhole_lift(W, Xr)
    # (each band's points as the edge it's folded from: at the armpit's crease the skin under the band's rings was
    # weighted apart, and a raised arm turned the band's fold out flat in a white block)
    W = band_as_edge(W)
    return W


def seam_blend(W, F, sleeve, rings=4, iters=80):
    """The weights across the armhole's seam eased from the sleeve's to the torso's, as the skin's are round the
    shoulder: a band `rings` edges either side of it made harmonic (the band's edge held). Cut sharp at the seam,
    an arm raised took the sleeve up off the side and left the armpit open."""
    nb = [set() for _ in range(len(W))]
    for f in F:
        for i in range(len(f)):
            nb[f[i]].update((f[(i + 1) % len(f)], f[i - 1]))
    nb = [list(n) for n in nb]
    d = np.full(len(W), 10**6)
    front = [i for i in range(len(W)) if any(sleeve[j] != sleeve[i] for j in nb[i])]
    d[front] = 0
    for r in range(1, rings + 1):
        nxt = []
        for i in front:
            for j in nb[i]:
                if d[j] > r:
                    d[j] = r
                    nxt.append(j)
        front = nxt
    band = np.where(d < rings)[0]
    W = W.copy()
    if not len(band):
        return W
    for _ in range(iters):
        W[band] = np.array([W[nb[i]].mean(0) if nb[i] else W[i] for i in band])
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    print(f"  the armhole's weights eased over {len(band)} points")
    return W


def hidden_skin(X, F, cone=None, reach=None, n=64, spec=None):
    """The body's points the garment hides from every eye: none of `n` rays out of the skin (within `cone`° of its
    normal) gets past the cloth within `reach`. What shows up a sleeve, under a hem, through a neckline is kept —
    and under the cloth, where nothing can see it, the skin can't come through the cloth in a pose."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    # (the body stops an eye as the cloth does: a ray from the inside of an arm went through the chest and out — no
    # eye is in there — and under a coat hardly any skin was hidden, the elbow coming through its sleeve in a run)
    flesh = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI]) if os.environ.get("SEW_HIDE_OLD") is None else None
    if reach is None:
        reach = 0.2 if flesh is None else 0.35
    # (no eye sees skin more than 60° off its face: from 75°, grazing rays got out up a sleeve to its end 6 cm off, and
    # the forearm there, kept, came through the sleeve as the wrist bent)
    if cone is None:
        cone = 75.0 if flesh is None else float(os.environ.get("SEW_HIDE_CONE", "60"))
    # (a few grazing rays may get out — straight down a sleeve's gap to its cuff, 20 cm off: no eye sees skin that
    # way; with none allowed the forearm under a coat's sleeve was all kept, and came through it)
    max_esc = int(os.environ.get("SEW_HIDE_ESC", "0" if flesh is None else "4"))
    N = np.array([v.normal[:] for v in me.vertices])
    k = np.arange(n) + 0.5
    z = 1 - k / n * (1 - math.cos(math.radians(cone)))
    r = np.sqrt(np.maximum(0, 1 - z * z))
    a = k * math.pi * (3 - math.sqrt(5))
    dirs = np.column_stack([r * np.cos(a), r * np.sin(a), z])
    hid = np.zeros(len(P), dtype=bool)
    # (never the hands or the head: by a coat's side the hand's own fingers and the coat stopped every ray, and the
    # hands were drawn with holes)
    # (the hand itself: the wrist's bone reaches up the forearm, and taken from 0.3 the forearm under a sleeve was kept
    # and came through it in a run)
    bare = (BW[:, [j for j, n_ in enumerate(JN) if n_.startswith(("fingers", "index", "thumb", "ring", "little", "middle", "pinky", "head", "eye", "ear", "jaw"))]].sum(1) > 0.3) | (BW[:, [j for j, n_ in enumerate(JN) if n_.startswith("wrist")]].sum(1) > 0.75)
    for i, (x, nn) in enumerate(zip(P, N)):
        if bare[i]:
            continue
        loc, _, _, dist = cloth.find_nearest(Vector(tuple(map(float, x))), 0.12)
        if loc is None:
            continue
        t1 = np.cross(nn, [0.0, 0.0, 1.0] if abs(nn[2]) < 0.9 else [1.0, 0.0, 0.0])
        t1 /= np.linalg.norm(t1)
        t2 = np.cross(nn, t1)
        # (from just off the skin: from 2 mm, where the cloth lies 2 mm off it — tight, where the skin comes through
        # first — the rays started outside it and all got out)
        o = Vector(tuple(map(float, x + nn * (0.0003 if flesh is not None else 0.002))))
        esc = 0
        for d in dirs:
            w = d[0] * t1 + d[1] * t2 + d[2] * nn
            wv = Vector(tuple(map(float, w)))
            if cloth.ray_cast(o, wv, reach)[0] is None and (flesh is None or flesh.ray_cast(o, wv, reach)[0] is None):
                esc += 1
                if esc > max_esc and not os.environ.get("SEW_DIAG"):
                    break
        hid[i] = esc <= max_esc
        if os.environ.get("SEW_DIAG") and abs(x[0]) < 0.02 and 1.25 < x[2] < 1.4:
            print("DIAG7", x.round(3), nn.round(2), "escapes", esc, "cloth at", round(dist, 3))
    if os.environ.get("SEW_HIDDIAG"):
        aw_ = np.maximum(armw["L"], armw["R"])
        near_ = np.array([cloth.find_nearest(Vector(tuple(map(float, x))), 0.12)[0] is not None for x in P])
        for nm_, m_ in (("arm", aw_ > 0.5), ("trunk", (aw_ < 0.5) & (P[:, 2] > hips_j[2]))):
            print(f"HIDDIAG {nm_}: near cloth {int((m_ & near_).sum())} of {int(m_.sum())}, hidden before erode {int((m_ & hid).sum())}")
        dist_ = np.array([(lambda h: h[3] if h[0] is not None else 1.0)(cloth.find_nearest(Vector(tuple(map(float, x))), 0.2)) for x in P])
        np.save(os.environ["SEW_HIDDIAG"], np.column_stack([P, hid, near_, dist_, N]))
        np.save(os.environ["SEW_HIDDIAG"] + ".cloth.npy", X)
        import pickle
        pickle.dump([tuple(map(int, f)) for f in F], open(os.environ["SEW_HIDDIAG"] + ".faces.pkl", "wb"))
    # (two rings in from where the eye gets in: at a neckline a head bowed showed the skin's holes under the rib)
    nb = [set() for _ in range(len(P))]
    for t in TRI:
        for k in range(3):
            nb[t[k]].update((t[(k + 1) % 3], t[k - 1]))
    if flesh is not None and spec is not None and spec.get("sleeve", 0) > 1 and spec.get("kind") != "bottom":
        # (a long sleeve's arm: all of it inside, but its last few centimetres by the cuff — no eye sees an arm through
        # its sleeve; the inner elbow, its rays out between the arm and the side at rest, was kept and came through
        # the sleeve with the elbow bent by the head)
        sl = spec["sleeve"]
        for S in "LR":
            a0, a1, a2 = sh[S], el[S], joint(f"wrist{S}")
            L1, L2 = np.linalg.norm(a1 - a0), np.linalg.norm(a2 - a1)
            t1 = (P - a0) @ ((a1 - a0) / L1)
            t2 = (P - a1) @ ((a2 - a1) / L2)
            along = np.where(t1 < L1, t1, L1 + t2)
            end = L1 + (sl - 1) * L2
            hid |= (armw[S] >= 0.5) & (along > 0.04) & (along < end - 0.07) & ~bare
    if spec is not None and spec.get("armhole") is not None and not os.environ.get("SEW_PIT_HIDE"):
        # (a sleeveless armhole: its cloth stays on the torso with an arm raised, and the skin under it at rest slides
        # up into the opening — hidden, the opening showed holes cut through to the cloth's inside. The skin within a
        # raise's reach of the armhole's edge drawn)
        ec = {}
        for f in F:
            for k in range(len(f)):
                e = tuple(sorted((int(f[k]), int(f[(k + 1) % len(f)]))))
                ec[e] = ec.get(e, 0) + 1
        edge = np.array(sorted({i for e, c in ec.items() if c == 1 for i in e}))
        Xe = np.asarray(X)[edge]
        near_sh = np.minimum(np.linalg.norm(Xe - sh["L"], axis=1), np.linalg.norm(Xe - sh["R"], axis=1)) < 0.22
        Xe = Xe[near_sh & (np.abs(Xe[:, 0]) > 0.08)]
        if len(Xe):
            kd = KDTree(len(Xe))
            for i, x in enumerate(Xe):
                kd.insert(Vector(tuple(map(float, x))), i)
            kd.balance()
            keep_ = np.array([kd.find(Vector(tuple(map(float, p_))))[2] < 0.08 for p_ in P])
            print(f"  the skin by the armholes drawn: {int((hid & keep_).sum())} points")
            hid &= ~keep_
    if flesh is not None:
        # (a point the rays happened to get out of, ringed by hidden ones, hidden too — eroded round, each such speck
        # opened a hole in what's hidden two rings wide, and the elbow came through the sleeve there)
        # (only true specks — every neighbour hidden, or all but one: from 60%, it grew into a neckline's open edge
        # and the neck was drawn with holes in teeth along it)
        for _ in range(2):
            hid = np.array([h or (bool(nb[i]) and not bare[i] and sum(not hid[j] for j in nb[i]) <= 1) for i, h in enumerate(hid)])
    for _ in range(int(os.environ.get("SEW_ERODE", "2"))):
        hid = np.array([h and all(hid[j] for j in nb[i]) for i, h in enumerate(hid)])
    print(f"  the skin it hides: {hid.sum()} of {len(P)} points")
    return hid


def lifted_skin(X, F, spec):
    """(plan 134) The skin under the cloth round each armpit: (point, side 1 L / 2 R) — an arm's only inside its
    sleeve (hanging against the side at rest, the arm below a tee's sleeve met the torso's cloth and went too)."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    N = np.array([v.normal[:] for v in me.vertices])
    out = []
    for S, code in (("L", 1), ("R", 2)):
        pit = sh[S] + np.array([-0.03 if S == "L" else 0.03, 0.0, -0.09])
        a0, a1, a2 = sh[S], el[S], joint(f"wrist{S}")
        L1, L2 = np.linalg.norm(a1 - a0), np.linalg.norm(a2 - a1)
        t1 = (P0 - a0) @ ((a1 - a0) / L1)
        t2 = (P0 - a1) @ ((a2 - a1) / L2)
        along = np.where(t1 < L1, t1, L1 + t2)
        sl = spec.get("sleeve", 0.0)
        end = sl * L1 if sl <= 1 else L1 + (sl - 1) * L2
        # (short of the sleeve's end by as much as it slides up the arm raised: painted as cloth past it, the arm
        # showed a grey band below the sleeve)
        # (the layer is cloth, not paint: up to the sleeve's end, a centimetre short — a long sleeve's only to the
        # forearm's middle: down to the wrist, it showed past the cuff as a dark flap on the hand)
        short = 0.01 if sl <= 1 else 0.14
        if sl > 1 and spec.get("lift_upper_only"):
            # (a long sleeve's layer on the upper arm only: on down past the elbow, bent by the head it and the skin
            # came through the sleeve — the forearm under it is hidden as any covered skin)
            end, short = L1, 0.02
        arm_ok = (armw[S] < 0.5) | (along < end - short)
        near = np.where((np.linalg.norm(P0 - pit, axis=1) < (0.38 if sl <= 1 else 0.5)) & (np.sign(P0[:, 0]) == (1 if S == "L" else -1)) & arm_ok)[0]
        dpit = np.linalg.norm(P0 - pit, axis=1)
        # (never the neck or the head: a layer of cloth there read as a turtleneck)
        neckw = BW[:, [JN.index(n_) for n_ in ("neck", "head") if n_ in JN]].sum(1)
        for i in near:
            # (the armpit's hollow and the arm inside the sleeve always — at rest the hollow isn't under the
            # cloth along its normal, and with the arm up it showed in the cloth's slit)
            if neckw[i] > 0.3:
                continue
            # (`lift_no_top`: nor the top of the shoulder — the cloth lies close over it, and the layer under came
            # through a cardigan's shoulders in light specks; raised, the arm leaves the shoulder's top under cloth)
            if spec.get("lift_no_top") and N[i][2] > 0.4 and P0[i][2] > sh[S][2] - 0.02:
                continue
            # (never the chest's front: no armhole shows it, and under a fitted top the layer on a man's pecs came
            # through it in blotches)
            if armw[S][i] < 0.5 and N[i][1] < -0.5 and dpit[i] > 0.11:
                continue
            # (the hollow's reach below the shoulder only: 17 cm from it reached the neck's foot on the woman, and in a
            # scooped neckline the layer there showed in dress-coloured teeth)
            if (dpit[i] < 0.17 and P0[i][2] < sh[S][2] - 0.03) or (armw[S][i] >= 0.5 and along[i] < end - short):
                out.append((i, code))
                continue
            if not spec.get("lift_torso", True):
                continue
            o = Vector(tuple(map(float, P0[i] + N[i] * 0.001)))
            if cloth.ray_cast(o, Vector(tuple(map(float, N[i]))), 0.09)[0] is not None:
                out.append((i, code))
    print(f"  the skin round the armpits let go with a raised arm: {len(out)} points")
    return np.array(out, dtype=int).reshape(-1, 2)


def tucked_skin(X, F, depth=0.007, rings=4):
    """How far in the skin under the cloth is drawn (m): the points whose normal meets the cloth within 6 cm, eased
    in over `rings` rings from the skin that's out in the open — a few millimetres the eye can't tell through an
    opening, and the skin doesn't come through the cloth where its skinning and the body's part in a pose."""
    cloth = BVHTree.FromPolygons([tuple(map(float, p)) for p in X], [tuple(map(int, f)) for f in F])
    N = np.array([v.normal[:] for v in me.vertices])
    under = np.zeros(len(P), dtype=bool)
    for i, (x, nn) in enumerate(zip(P, N)):
        # (from a few millimetres inside the skin: where the cloth lies on it — a blazer over a man's pecs, its flat
        # faces between points at the skin itself — a ray from outside it missed the cloth, that skin wasn't tucked,
        # and kneeling it came through)
        if cloth.ray_cast(Vector(tuple(map(float, x - nn * 0.004))), Vector(tuple(map(float, nn))), 0.065)[0] is not None:
            under[i] = True
    nb = [set() for _ in range(len(P))]
    for t in TRI:
        for k in range(3):
            nb[t[k]].update((t[(k + 1) % 3], t[k - 1]))
    d = np.where(under, 10**6, 0)
    front = list(np.where(~under)[0])
    for r in range(1, rings + 1):
        nxt = []
        for i in front:
            for j in nb[i]:
                if d[j] > r:
                    d[j] = r
                    nxt.append(j)
        front = nxt
    t = np.clip(d / rings, 0, 1)
    # (deeper under the armpits: with an arm raised, the cloth stretched across there cuts a couple of centimetres
    # inside the side, and the skin showed through it in a slit)
    deep = np.full(len(P), depth)
    for S in "LR":
        pit = sh[S] + np.array([-0.03 if S == "L" else 0.03, 0.0, -0.09])
        deep += 0.028 * smooth(0.2, 0.06, np.linalg.norm(P - pit, axis=1))
    amt = deep * t * t * (3 - 2 * t)
    print(f"  the skin it tucks in: {(amt > 0).sum()} points")
    return amt


def clear_skin(X, gap=0.002):
    trees = {False: trunk_tree(), True: no_hands_tree()}
    out = X.copy()
    for i, x in enumerate(X):
        sl = SLEEVE is None or i >= len(SLEEVE) or bool(SLEEVE[i])
        loc, nn, _, _ = trees[sl].find_nearest(Vector(x))
        if loc is None:
            continue
        h = (x - np.array(loc)) @ np.array(nn)
        if -0.03 < h < gap:
            out[i] = x + np.array(nn) * (gap - h)
    return out


def uv_round(X, spec=None, parts=False):
    """UVs in metres as the game's garments: the torso u round it from the front (+ the wearer's left; the sides
    ±0.22, the back ±0.44), v its height; a sleeve u round the arm from under it, v along it. `parts`: also each
    point's mapping as the torso's and as each sleeve's, and which sleeve it's in (for UVs by face)."""
    UV = np.zeros((len(X), 2))
    sl_uv, sl_m = {}, {}
    c = np.array([0.0, (P[:, 1].max() + P[:, 1].min()) / 2])
    for i, x in enumerate(X):
        a = math.atan2(x[0] - c[0], -(x[1] - c[1]))
        UV[i] = (a / math.pi * 0.44, x[2])
    for S in "LR":
        a0, a1 = sh[S], el[S]
        ax = (a1 - a0) / np.linalg.norm(a1 - a0)
        t = (X - a0) @ ax
        rel = (X - a0) - np.outer(t, ax)
        off = np.linalg.norm(rel, axis=1)
        m = (t > 0.02) & (off < 0.09) & (np.sign(X[:, 0]) == (1 if S == "L" else -1))
        e1 = np.array([0, 0, -1.0]) - ax * (-ax[2])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        ang = np.arctan2(rel @ e2, rel @ e1)
        UV[m] = np.column_stack([ang * 0.05, -t])[m]
        sl_uv[S], sl_m[S] = np.column_stack([ang * 0.05, -t]), m
    if spec and spec.get("kind") == "bottom":
        # (a leg: u round it from its inside seam, v its height)
        for S, sx in (("L", 1), ("R", -1)):
            c = joint(f"knee{S}")
            m = (X[:, 2] < spec["_crotch"] + 0.02) & (np.sign(X[:, 0]) == sx)
            a = np.arctan2(-(X[:, 1] - c[1]), (X[:, 0] - c[0]) * -sx)
            # (0.22/π a radian: the shader's leg seams, every 0.22, fall on its inside and its outside)
            UV[m] = np.column_stack([a * (0.22 / math.pi), X[:, 2]])[m]
    if parts:
        c = np.array([0.0, (P[:, 1].max() + P[:, 1].min()) / 2])
        torso = np.column_stack([np.arctan2(X[:, 0] - c[0], -(X[:, 1] - c[1])) / math.pi * 0.44, X[:, 2]])
        return UV, torso, sl_uv, sl_m
    return UV


def uv_faces(X, polys, spec):
    """(plan 134) UVs by face corner: each face one mapping — a sleeve's if most of its points are that sleeve's, else
    the torso's — and its u kept in one turn where the mapping wraps (behind, under the arm). By point, a face across
    the sleeve's edge took the torso's u at one corner and the sleeve's at the next, and a strong weave
    (herringbone) stretched over it in a zigzag band of patches; across the wrap, the whole cloth's width in a line."""
    UV, torso, sl_uv, sl_m = uv_round(X, spec, parts=True)
    out = []
    for vs in polys:
        vs = list(vs)
        if spec.get("kind") == "bottom" or not sl_m:
            uvs = UV[vs].copy()
            span = 0.44
        else:
            best, cnt = None, 0
            for S_, m_ in sl_m.items():
                k_ = int(m_[vs].sum())
                if k_ > cnt:
                    best, cnt = S_, k_
            if best is not None and cnt * 2 >= len(vs):
                uvs, span = sl_uv[best][vs].copy(), math.pi * 0.05
            else:
                uvs, span = torso[vs].copy(), 0.44
        # (one turn: a corner more than half a turn from the face's first moved by a whole turn)
        u0 = uvs[0, 0]
        for k_ in range(1, len(uvs)):
            if uvs[k_, 0] - u0 > span:
                uvs[k_, 0] -= 2 * span
            elif u0 - uvs[k_, 0] > span:
                uvs[k_, 0] += 2 * span
        out.append(uvs)
    return out


def arm_up_pose(S):
    """The rig posed as the body's shoulder corrective is made (build_bs.py 5b): the arm 150° off its rest line, out to
    the side; with the body's own corrective on. Returns the posed skin, its normals and the bones' deformations."""
    sx = 1 if S == "L" else -1
    up = el[S] - sh[S]
    up = up / np.linalg.norm(up)
    tw = np.array([sx, 0, 0.2]) - up * (np.array([sx, 0, 0.2]) @ up)
    tw /= np.linalg.norm(tw)
    a = math.radians(150)
    target = up * math.cos(a) + tw * math.sin(a)
    rest_pose()
    pb = rig.pose.bones[f"shoulder{S}"]
    q = Vector(tuple(map(float, up))).rotation_difference(Vector(tuple(map(float, target))))
    R = Matrix.Translation(Vector(sh[S])) @ q.to_matrix().to_4x4() @ Matrix.Translation(Vector(-sh[S]))
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
    keys = me.shape_keys.key_blocks if me.shape_keys else None
    ck = keys.get(f"cShoulder{S}") if keys else None
    if ck is not None:
        ck.value = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    m = ev.to_mesh()
    PU = np.array([v.co[:] for v in m.vertices])
    NU = np.array([v.normal[:] for v in m.vertices])
    ev.to_mesh_clear()
    Dp = {b_.name: np.array(b_.matrix @ rig.data.bones[b_.name].matrix_local.inverted()) for b_ in rig.pose.bones}
    if ck is not None:
        ck.value = 0.0
    rest_pose()
    return PU, NU, Dp


def wrapped(S, Xr, F, W):
    """(plan 134) The garment's own `cShoulder{S}`: with the arm raised, skinning alone pulls whatever stands off the
    skin toward the bones where it blends them (a centimetre of ease at the armpit shrinks to a few millimetres, and
    the cloth sank into the body there). Each cloth point put back where it stood off the skin under it — the skin's
    place and turn in that pose, the same distance out — and that, back through its own skinning, is the shape."""
    PU, NU, Dp = arm_up_pose(S)
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in P], [tuple(map(int, t)) for t in TRI])
    N0 = np.array([v.normal[:] for v in me.vertices])
    Dm = np.array([Dp[n] for n in JN])
    out = np.zeros_like(Xr)
    for i, x in enumerate(Xr):
        loc, nn, fi, _ = tree.find_nearest(Vector(tuple(map(float, x))))
        if loc is None:
            continue
        t = TRI[fi]
        A, B, C = P[t[0]], P[t[1]], P[t[2]]
        v0, v1, v2 = B - A, C - A, np.array(loc) - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-14:
            continue
        bv = (d11 * d20 - d01 * d21) / den
        bw = (d00 * d21 - d01 * d20) / den
        bu = 1 - bv - bw
        bar = np.array([bu, bv, bw])
        n0 = (bar[:, None] * N0[t]).sum(0)
        n0 /= max(np.linalg.norm(n0), 1e-9)
        n1 = (bar[:, None] * NU[t]).sum(0)
        n1 /= max(np.linalg.norm(n1), 1e-9)
        s1 = (bar[:, None] * PU[t]).sum(0)
        o = x - np.array(loc)
        h = o @ n0
        tang = o - h * n0
        rq = Vector(tuple(map(float, n0))).rotation_difference(Vector(tuple(map(float, n1))))
        goal = s1 + h * n1 + np.array(rq @ Vector(tuple(map(float, tang))))
        M = np.tensordot(W[i], Dm, axes=1)
        now = (M @ np.r_[x, 1])[:3]
        u_, sv, vt = np.linalg.svd(M[:3, :3])
        inv = vt.T @ np.diag(sv / (sv * sv + 0.02)) @ u_.T
        out[i] = inv @ (goal - now)
    nb = [set() for _ in range(len(Xr))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    nb = [list(x) for x in nb]
    for _ in range(3):
        out = 0.5 * out + 0.5 * np.array([out[x].mean(0) if x else out[i] for i, x in enumerate(nb)])
    n_ = np.linalg.norm(out, axis=1, keepdims=True)
    out *= np.minimum(1, 0.06 / np.maximum(n_, 1e-9))
    print(f"  cShoulder{S} (wrapped): up to {n_.max() * 100:.1f} cm, median {np.median(n_) * 100:.2f}")
    return out


def raised(spec, S, Xr, F, W, band=None):
    """(plan 134) The garment's shoulder corrective, `cShoulder{S}`, as the body's (build_bs.py 5b: the arm 150° up
    off its rest line, out to the side). The cloth skinned to the rig (an armature under the cloth) and simulated as
    the arm rises over 22 frames and settles, held softly to its skinned place (the hems' bands wholly) so it only
    corrects what skinning gets wrong: the sleeve riding on the shoulder, the armpit closed, the hem drawn up. Back
    through the skinning in that pose, smoothed and capped: at full weight the game shows the simulated cloth."""
    sc = bpy.context.scene
    sx = 1 if S == "L" else -1
    up = el[S] - sh[S]
    up = up / np.linalg.norm(up)
    tw = np.array([sx, 0, 0.2]) - up * (np.array([sx, 0, 0.2]) @ up)
    tw /= np.linalg.norm(tw)
    a = math.radians(150)
    target = up * math.cos(a) + tw * math.sin(a)
    rest_pose()
    pb = rig.pose.bones[f"shoulder{S}"]
    pb.rotation_mode = "QUATERNION"
    q = Vector(tuple(map(float, up))).rotation_difference(Vector(tuple(map(float, target))))
    R = Matrix.Translation(Vector(sh[S])) @ q.to_matrix().to_4x4() @ Matrix.Translation(Vector(-sh[S]))
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
    q_up = pb.rotation_quaternion.copy()
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.keyframe_insert("rotation_quaternion", frame=1)
    pb.rotation_quaternion = q_up
    pb.keyframe_insert("rotation_quaternion", frame=22)
    keys = me.shape_keys.key_blocks if me.shape_keys else None
    ck = keys.get(f"cShoulder{S}") if keys else None
    if ck is not None:
        ck.value = 0.0
        ck.keyframe_insert("value", frame=1)
        ck.value = 1.0
        ck.keyframe_insert("value", frame=22)
    colm = body.modifiers.new("sewcol", "COLLISION")
    body.collision.thickness_outer = 0.004
    body.collision.cloth_friction = 6.0
    mm = bpy.data.meshes.new("raise")
    mm.from_pydata([tuple(map(float, p)) for p in Xr], [], [tuple(map(int, f)) for f in F])
    mm.update()
    ob = bpy.data.objects.new("raise", mm)
    sc.collection.objects.link(ob)
    for n in JN:
        ob.vertex_groups.new(name=n)
    for vi in range(len(Xr)):
        for j in np.argsort(-W[vi])[:4]:
            if W[vi, j] > 1e-4:
                ob.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
    goal = ob.vertex_groups.new(name="goal")
    soft = float(os.environ.get("SEW_RAISE_HOLD", "0.35"))
    for vi in range(len(Xr)):
        goal.add([vi], 1.0 if band is not None and band[vi] else soft, "REPLACE")
    am = ob.modifiers.new("rig", "ARMATURE")
    am.object = rig
    cm = ob.modifiers.new("cloth", "CLOTH")
    cs = cm.settings
    c = spec["cloth"]
    cs.quality = 10
    cs.mass = c["mass"]
    cs.tension_stiffness = c["tension"]
    cs.compression_stiffness = c["compression"]
    cs.shear_stiffness = c["shear"]
    cs.bending_stiffness = c["bending"]
    cs.air_damping = 2.0
    cs.vertex_group_mass = "goal"
    cs.pin_stiffness = float(os.environ.get("SEW_RAISE_PIN", "0.4"))
    cm.collision_settings.distance_min = 0.003
    cm.collision_settings.collision_quality = 3
    frames = int(os.environ.get("SEW_RAISE_FRAMES", "40"))
    cm.point_cache.frame_start = 1
    cm.point_cache.frame_end = frames
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    Xu = np.array([v.co[:] for v in em.vertices])
    ob.evaluated_get(dg).to_mesh_clear()
    Dp = {b_.name: np.array(b_.matrix @ rig.data.bones[b_.name].matrix_local.inverted()) for b_ in rig.pose.bones}
    # (clean up: the keys, the collider, the cloth; the rest pose back)
    sc.frame_set(1)
    rig.animation_data_clear()
    if me.shape_keys and me.shape_keys.animation_data:
        me.shape_keys.animation_data_clear()
    if ck is not None:
        ck.value = 0.0
    body.modifiers.remove(colm)
    bpy.data.objects.remove(ob)
    rest_pose()
    if len(Xu) != len(Xr):
        print(f"  cShoulder{S}: the cloth came back changed, left out")
        return None
    Dm = np.array([Dp[n] for n in JN])
    out = np.zeros_like(Xr)
    for i in range(len(Xr)):
        M = np.tensordot(W[i], Dm, axes=1)
        out[i] = (np.linalg.inv(M) @ np.r_[Xu[i], 1])[:3] - Xr[i]
    # (smoothed over the cloth: a corrective that's a few sharp moves is right in its own pose only)
    nb = [set() for _ in range(len(Xr))]
    for f in F:
        for k in range(len(f)):
            nb[f[k]].update((f[(k + 1) % len(f)], f[k - 1]))
    nb = [list(x) for x in nb]
    for _ in range(int(os.environ.get("SEW_RAISE_SMOOTH", "6"))):
        out = 0.5 * out + 0.5 * np.array([out[x].mean(0) if x else out[i] for i, x in enumerate(nb)])
    n_ = np.linalg.norm(out, axis=1, keepdims=True)
    out *= np.minimum(1, 0.08 / np.maximum(n_, 1e-9))
    print(f"  cShoulder{S}: up to {n_.max() * 100:.1f} cm, median {np.median(n_) * 100:.1f}")
    return out


def coat_front(spec, Xr, F, W, sleeve):
    """(plan 134) A coat's make, laid on its cloth after it has fallen (as a hood's): the front's overlapping edge
    from the V's foot to the hem — a strip the cloth's thickness proud, a step at its edge — four buttons down it,
    lapels folded back along the V widening to the collar, and a turned-down collar round the back of the neck.
    Each a thin shell standing off the cloth; weighted as the cloth under it."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    depth, half = spec["vee"]
    z_foot = nk[2] - spec["neck"] - depth
    z_hem = hips_j[2] + spec["hem"] + 0.03
    V_, F_ = [], []

    def on(x, z, off, toward=(0, -1.0, 0)):
        """the cloth's surface seen from `toward` at (x, z), `off` out along its normal"""
        d = np.array(toward)
        hit = tree.ray_cast(Vector((x, 0.6 * d[1], z)), Vector(tuple(map(float, -d))), 1.5)
        if hit[0] is None or (d[1] < 0 and hit[0][1] > nk[1] + 0.02):
            return None
        n = np.array(hit[1])
        if n @ d < 0:
            n = -n
        return np.array(hit[0]) + n * off, n

    def strip(rows, cap_rows=False, cap_cols=False):
        """quads between consecutive rows (lists of points of the same length); `cap_rows` closes the first and last
        row across, `cap_cols` the first and last column down the rows (open, a piece's end showed its dark inside
        in a torn bit)"""
        base = len(V_)
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k in range(m - 1):
                a = base + i * m + k
                F_.append((a, a + 1, a + m + 1, a + m))
        def fan(ring):
            # (triangles: the rest of the make takes faces of three or four)
            for k in range(1, len(ring) - 1):
                F_.append((ring[0], ring[k], ring[k + 1]))

        if cap_rows and m >= 3:
            fan([base + k for k in range(m)])
            fan([base + (len(rows) - 1) * m + k for k in range(m - 1, -1, -1)])
        if cap_cols and len(rows) >= 3:
            fan([base + i * m for i in range(len(rows) - 1, -1, -1)])
            fan([base + i * m + m - 1 for i in range(len(rows))])

    # (the front edge: a strip 3.5 cm wide right of the middle, its edge a step down to the cloth)
    # (a lapelled front's from under the lapels' ends: from above the V's point it stood in the opening as a box)
    # (`front_rows`, `front_h`: a blazer's in more rows and half as proud, its ends closed — a coat's plank 7 mm off
    # in 28 rows, bent over a raised thigh, came out as a staircase and its open end showed dark)
    zs = np.linspace(z_foot + (-0.015 if spec.get("lapel_smooth") else 0.01), z_hem, int(spec.get("front_rows", 28)))
    fh_ = spec.get("front_h", 1.0)
    rows = []
    for z in zs:
        r = []
        for x, off in ((0.008, 0.0005), (0.008, 0.0065 * fh_), (-0.006, 0.0072 * fh_), (-0.045, 0.006 * fh_)):
            q = on(x, z, off)
            if q is None:
                break
            r.append(q[0])
        if len(r) == 4:
            rows.append(r)
    if len(rows) > 2:
        strip(rows, cap_rows=bool(spec.get("front_rows")))
    # (four buttons down it: low cylinders)
    # (`front_buttons` down it from the V's foot to `front_buttons_to` above the hips' joint: a coat's four to the
    # hips, a blazer's two at the waist)
    nb_ = int(spec.get("front_buttons", 4))
    z_lo = hips_j[2] + spec.get("front_buttons_to", 0.02)
    for k in range(nb_):
        z = z_foot - 0.05 - k * (z_foot - 0.05 - z_lo) / max(nb_ - 1, 1)
        q = on(-0.016, z, 0.0072)
        if q is None:
            continue
        c, n = q
        t1 = np.cross(n, [0, 0, 1.0])
        t1 /= max(np.linalg.norm(t1), 1e-9)
        t2 = np.cross(n, t1)
        ring0 = [c + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.012 for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
        ring1 = [p + n * 0.005 for p in ring0]
        Vb, Fb = tube_mesh(np.array([ring0, ring1]), cap=True)
        o = len(V_)
        V_.extend(Vb)
        F_.extend(tuple(i + o for i in f) for f in Fb)
    # (the lapels: along each side of the V — its edge the neckline's own points, from the cloth — folded back,
    # widening to 7 cm at the collar, laid outward along the cloth from the edge)
    neck_loop = None
    for a0_, a1_, lp in LOOP_OF:
        L = Xr[lp]
        if np.linalg.norm(L[:, :2] - nk[:2], axis=1).mean() < 0.16 and (neck_loop is None or L[:, 2].mean() > Xr[neck_loop][:, 2].mean()):
            neck_loop = lp
    if neck_loop is not None:
        L = Xr[neck_loop]
        for sx in (1, -1):
            sel = [i for i, p in enumerate(L) if p[1] < nk[1] - 0.02 and p[0] * sx > 0.002 and p[2] < nk[2] - spec["neck"] - 0.012]
            pts = sorted((L[i] for i in sel), key=lambda p: p[2])
            if len(pts) < 4:
                continue
            # (resampled evenly up the edge)
            pts = np.array(pts)
            seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            ts = np.linspace(0, seg[-1], int(spec.get("lapel_rows", 16)))
            E = np.stack([np.interp(ts, seg, pts[:, k]) for k in range(3)], 1)
            # (its edge a clean line: the neckline as fallen is wavy, and the lapel along it scalloped)
            for _ in range(20):
                E[1:-1] = (E[:-2] + 2 * E[1:-1] + E[2:]) / 4
            rows = []
            lh_ = spec.get("lapel_h", (0.001, 0.011, 0.008, 0.002))
            for k, e in enumerate(E):
                t = k / (len(E) - 1)
                if t > spec.get("lapel_top", 1.0):
                    # (`lapel_top`: ended short of the collar — up where the shoulder turns, its last rows twisted
                    # over each other in a crumple)
                    break
                # (widest a little under the collar, narrowing into it: full width at the top it reached over the
                # shoulders' tops and stood there in black spikes)
                lw0_, lw1_ = spec.get("lapel_w", (0.012, 0.07))
                w = (lw0_ + (lw1_ - lw0_) * min(t / 0.8, 1.0) ** 1.3) * (1 - 0.35 * float(smooth(0.8, 1.0, t)))
                loc, n, _, _ = tree.find_nearest(Vector(tuple(map(float, e))))
                n = np.array(n)
                if n[1] > 0:
                    n = -n
                out = np.array([sx, 0, 0.0]) - n * (n @ np.array([sx, 0, 0.0]))
                out /= max(np.linalg.norm(out), 1e-9)
                far = tree.find_nearest(Vector(tuple(map(float, e + out * w))))
                if far[0] is None:
                    continue
                fn = np.array(far[1])
                if fn[1] > 0:
                    fn = -fn
                fp = np.array(far[0])
                if np.linalg.norm(fp - (e + out * w)) > 0.015 and not spec.get("lapel_smooth"):
                    # (a smoothed lapel keeps the cloth's nearest — over a woman's bust the point out from the V's edge
                    # is off the cloth, and skipped there, her lapel stopped short in steps; one that jumps is taken
                    # out with the rows off the line)
                    continue
                # (rolled: standing off the coat along its fold, its outer edge a step down — flat, it didn't read)
                # (its fold over the V's own edge by 7 mm: the cut edge zigzags, and beside the lapel it showed in steps)
                ei = e - out * 0.007
                row_ = [ei + n * lh_[0], ei + n * lh_[1]]
                for fr_ in spec.get("lapel_across", ()):
                    # (`lapel_across`: points across it laid on the cloth too — straight from its fold to its edge, 8 cm
                    # over the chest's curve, the cloth came up through its middle in dark slits)
                    mid_ = tree.find_nearest(Vector(tuple(map(float, e + out * w * fr_))))
                    mn_ = np.array(mid_[1])
                    if mn_[1] > 0:
                        mn_ = -mn_
                    row_.append(np.array(mid_[0]) + mn_ * (lh_[1] + (lh_[2] - lh_[1]) * fr_))
                rows.append(row_ + [fp + fn * lh_[2], fp + fn * lh_[3] + out * 0.003])
            if spec.get("lapel_smooth") and len(rows) > 4:
                # (`lapel_smooth`: its rows smoothed along the lapel, each of its four lines — laid on the cloth as
                # fallen, its outer edge followed every ripple and read as a torn strip)
                R_ = np.array(rows)
                # (a row whose edge jumps off the line of the rows round it — its far point found on another part of
                # the cloth, by the shoulder's turn — taken out and filled in from them: smoothed in, it pulled the
                # lapel's top out in a point)
                D_ = R_[:, -2] - R_[:, 1]
                med_ = np.array([np.median(D_[max(0, k - 3) : k + 4], axis=0) for k in range(len(D_))])
                ok_ = np.linalg.norm(D_ - med_, axis=1) < 0.01
                if ok_.sum() >= 3 and not ok_.all():
                    kk_ = np.arange(len(R_))
                    for a_ in range(R_.shape[1]):
                        for c_ in range(3):
                            R_[~ok_, a_, c_] = np.interp(kk_[~ok_], kk_[ok_], R_[ok_, a_, c_])
                    print(f"  lapel {sx}: {int((~ok_).sum())} rows off the line filled in")
                for _ in range(int(spec["lapel_smooth"])):
                    R_[1:-1] = (R_[:-2] + 2 * R_[1:-1] + R_[2:]) / 4
                    # (its ends carried on from the rows before them: held, the top's last row, laid where the
                    # shoulder turns, stood in a torn bit)
                    R_[-1] = R_[-2] + (R_[-2] - R_[-3])
                    R_[0] = R_[1] + (R_[1] - R_[2])
                rows = [list(r) for r in R_]
            print(f"  lapel {sx}: {len(rows)} rows")
            if len(rows) > 2 and not os.environ.get("SEW_NO_LAPEL"):
                strip(rows, cap_rows=bool(spec.get("lapel_smooth")))
    # (the collar: round the back of the neck, from one lapel's top to the other's, up 2 cm and turned down over)
    rows = []
    # (round the neck at its own opening: rays from outside grazed the shoulders' tops and caught there, and the
    # collar's points stood out over the shoulders in spikes)
    r_nk = float(np.median(np.linalg.norm(Xr[neck_loop][:, :2] - nk[:2], axis=1))) if neck_loop is not None else 0.075
    span_ = spec.get("collar_ends", (150, 0.6))
    for f in np.linspace(-math.radians(span_[0]), math.radians(span_[0]), 31):
        d = np.array([math.sin(f), math.cos(f), 0.0])
        z = nk[2] - spec["neck"] + 0.005 - 0.02 * (1 - math.cos(f / 2) ** 2)
        hit = tree.find_nearest(Vector(tuple(map(float, nk + d * r_nk + np.array([0, 0, z - nk[2]])))))
        if hit[0] is None:
            continue
        p0 = np.array(hit[0])
        p0[2] = min(p0[2], z + 0.01)
        # (lower toward its ends, laid into the lapels' tops: standing full height there it rose in points by the
        # throat)
        hgt = 1.0 - span_[1] * smooth(math.radians(105), math.radians(span_[0]), abs(f))
        # (its turned-down fall laid on the coat's own surface: out level from the neck, over the shoulders' slope it
        # stood off them in a fin)
        def onto(q, off):
            h_ = tree.find_nearest(Vector(tuple(map(float, q))))
            if h_[0] is None:
                return q
            nn_ = np.array(h_[1])
            if nn_ @ d < 0 and nn_[2] < 0.5:
                nn_ = -nn_
            return np.array(h_[0]) + nn_ * off
        rows.append([p0 + d * 0.002 + np.array([0, 0, 0.022 * hgt]), p0 + d * 0.012 + np.array([0, 0, 0.026 * hgt]),
                     onto(p0 + d * 0.024, 0.007), onto(p0 + d * 0.034 - np.array([0, 0, 0.012]), 0.003)])
    if len(rows) > 2:
        if spec.get("lapel_smooth") and len(rows) > 4:
            # (smoothed round the neck as the lapels along them: its ends, laid on the fallen cloth by the lapels' tops,
            # stood in torn tabs)
            R_ = np.array(rows)
            for _ in range(6):
                R_[1:-1] = (R_[:-2] + 2 * R_[1:-1] + R_[2:]) / 4
            rows = [list(r) for r in R_]
        cols = list(zip(*rows, strict=True))
        strip([list(c) for c in cols], cap_cols=bool(spec.get("lapel_smooth")))
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  coat's front, lapels, collar, buttons: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def fold_collar(spec, Xr, F, W, sleeve):
    """(plan 134 phase 2) A polo's or a shirt's collar: all round the neck but the placket's gap in front, standing
    `collar_stand` up off the neckline and turned down over it `collar_fall` — laid on the cloth after it has fallen."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    neck_loop = None
    for a0_, a1_, lp in LOOP_OF:
        L = Xr[lp]
        if np.linalg.norm(L[:, :2] - nk[:2], axis=1).mean() < 0.16 and (neck_loop is None or L[:, 2].mean() > Xr[neck_loop][:, 2].mean()):
            neck_loop = lp
    if neck_loop is None:
        return Xr, F, W, sleeve
    L = Xr[neck_loop]
    stand = spec.get("collar_stand", 0.028)
    fall = spec.get("collar_fall", 0.045)
    span = math.radians(spec.get("collar_span", 168))
    ctree = tree
    rows = []
    for f in np.linspace(-span, span, 73):
        # (the neckline's own point that way: the collar sewn on along it)
        ang = np.arctan2(L[:, 0] - nk[0], L[:, 1] - nk[1])
        k = int(np.argmin(np.abs(np.angle(np.exp(1j * (ang - f))))))
        p0 = L[k].copy()
        n0 = p0 - np.array([nk[0], nk[1], p0[2]])
        n0 /= max(np.linalg.norm(n0), 1e-9)
        up = np.array([0, 0, 1.0])
        # (in front, its points: the fall a little longer and spread)
        # (round the back and sides close to the neck; toward the front its fall spreads out over the chest into
        # the collar's points, longer)
        # (a shirt's: its sides narrow nearer the front, its points longer and down, not out over the chest)
        tip = float(smooth(math.radians(spec.get("collar_tip_from", 105)), span, abs(f))) ** 1.3
        drop = fall * (1 + spec.get("collar_drop", 0.8) * tip)
        flare = 0.008 + spec.get("collar_flare", 0.065) * tip
        # (its stand lower toward the front, as a collar's band is: the fall shows there, the points open in a V)
        st = stand * (1 - 0.4 * tip)

        def clear(q, gap=0.003):
            """kept `gap` off the shirt under it"""
            h_ = ctree.find_nearest(Vector(tuple(map(float, q))))
            if h_[0] is None:
                return q
            loc = np.array(h_[0])
            nn_ = np.array(h_[1])
            if nn_ @ n0 < 0 and nn_[2] < 0.5:
                nn_ = -nn_
            d = (q - loc) @ nn_
            return q + nn_ * (gap - d) if d < gap else q

        # (its stand rising close round the neck, the fold's round top, its fall down outside the stand to over the
        # neckline's seam, flaring a little, its edge curled under)
        prof = [p0 - n0 * 0.001, p0 + up * st * 0.5 - n0 * 0.002, p0 + up * st - n0 * 0.001,
                p0 + up * (st + 0.0035) + n0 * 0.0035, p0 + up * (st + 0.001) + n0 * 0.0085]
        for t in (0.3, 0.6, 0.85, 1.0):
            prof.append(clear(p0 + up * (st - drop * t) + n0 * (0.0105 + flare * t), 0.003 + 0.002 * t))
        prof.append(clear(prof[-1] - n0 * 0.0025 - up * 0.0012, 0.0015))
        rows.append(prof)
    # (smoothed along the collar: the neckline's points it's sewn to are uneven)
    R = np.array(rows)
    for _ in range(4):
        R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
    rows = list(R)
    V_, F_ = [], []
    m = len(rows[0])
    for r in rows:
        V_.extend(tuple(map(float, p)) for p in r)
    for i in range(len(rows) - 1):
        for k in range(m - 1):
            a = i * m + k
            F_.append((a, a + 1, a + m + 1, a + m))
    n0_ = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0_ for i in f) for f in F_]
    src = nearest_of(Xr[n0_:], Xr[:n0_])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0_, dtype=bool)] if sleeve is not None else None
    print(f"  collar: {len(Xr) - n0_} points")
    return Xr, F, W, sleeve


def placket(spec, Xr, F, W, sleeve):
    """(plan 134 phase 2) A henley's placket: a strip down the front from the neck's rib, a few millimetres proud,
    its sides a step down to the cloth, and its buttons — laid on the cloth after it has fallen, as the coat's front."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    z_top = nk[2] - spec["neck"] - spec["scoop"] - 0.006
    if spec.get("placket_at_vee"):
        # (a cardigan's: from the bottom of its V, where its front band meets — the cloth's own highest in front there)
        fr_ = Xr[(np.abs(Xr[:, 0]) < 0.008) & (Xr[:, 1] < neck_j[1] - 0.02)]
        if len(fr_):
            z_top = fr_[:, 2].max() - 0.004
    if spec.get("placket_to_hem"):
        # (a shirt's: down the whole front, to the hem — its foot the cloth's lowest in front)
        fr = Xr[(np.abs(Xr[:, 0]) < 0.01) & (Xr[:, 1] < neck_j[1])]
        # (tucked: stopped 4.5 cm over it — laid proud on the cloth drawn in under the trousers, its foot and its last
        # button stood out over their fly)
        foot = 0.045 if "hem_thigh" in spec else 0.004
        spec = {**spec, "placket": z_top - (fr[:, 2].min() + foot if len(fr) else hips_j[2] + spec["hem"])}
    z_bot = z_top - spec["placket"]
    half = spec.get("placket_half", 0.014)
    V_, F_ = [], []

    def on(x, z, off):
        hit = tree.ray_cast(Vector((x, -0.6, z)), Vector((0.0, 1.0, 0.0)), 1.5)
        if hit[0] is None:
            return None
        n = np.array(hit[1])
        if n[1] > 0:
            n = -n
        return np.array(hit[0]) + n * off, n

    rows = []
    for z in np.linspace(z_top, z_bot, max(16, int(spec["placket"] / 0.012))):
        r = []
        for x, off in ((-half, 0.0005), (-half, 0.0035), (-half + 0.003, 0.004), (half - 0.003, 0.004), (half, 0.0035), (half, 0.0005)):
            q = on(x, z, off)
            if q is None:
                break
            r.append(q[0])
        if len(r) == 6:
            rows.append(r)
    if len(rows) > 2:
        base = len(V_)
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k in range(m - 1):
                a = base + i * m + k
                F_.append((a, a + 1, a + m + 1, a + m))
        # (its foot closed: a stitched square end)
        last = base + (len(rows) - 1) * m
        F_.append(tuple(last + k for k in range(m))[::-1])
    for k in range(spec.get("buttons", 3)):
        z = z_top - 0.022 - k * (spec["placket"] - 0.035) / max(1, spec.get("buttons", 3) - 1)
        q = on(0.0, z, 0.004)
        if q is None:
            continue
        c, n = q
        t1 = np.cross(n, [0, 0, 1.0])
        t1 /= max(np.linalg.norm(t1), 1e-9)
        t2 = np.cross(n, t1)
        ring0 = [c + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.0055 for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
        ring1 = [p + n * 0.0028 for p in ring0]
        Vb, Fb = tube_mesh(np.array([ring0, ring1]), cap=True)
        o = len(V_)
        V_.extend(Vb)
        F_.extend(tuple(i + o for i in f) for f in Fb)
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  placket and buttons: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def overall_bib(spec, Xr, F, W, sleeve):
    """(plan 134 phase 3) An overall's top, laid over whatever top is worn under it: a bib in front from the waistband
    up the chest, a panel behind, and a strap from each of the bib's top corners over the shoulder to the panel —
    slabs standing off the skin (`bib_off`: at the chest, and more at the waist, over a top's hem), their edges
    stepped down, a button where each strap meets the bib. Weighted as the skin under them (anchored after)."""
    off_c, off_w = spec.get("bib_off", (0.026, 0.045))
    # (down past the waistband over a top's hem: from the waistband, the hem showed between in a band)
    z_w = joint("thighL")[2] + spec["waist"] - spec.get("bib_below", 0.06)
    z_f = neck_j[2] - spec.get("bib_drop", 0.19)
    z_b = neck_j[2] - spec.get("back_drop", 0.27)
    nk = neck_j
    V_, F_ = [], []

    def off_at(z):
        return off_c + (off_w - off_c) * float(smooth(z_w + 0.12, z_w, z))

    def on(x, z, front, off):
        d = -1.0 if front else 1.0
        hit = PTREE.ray_cast(Vector((x, nk[1] + d * 0.6, z)), Vector((0.0, -d, 0.0)), 1.2)
        if hit[0] is None:
            return None
        n = np.array(hit[1])
        if n[1] * d < 0:
            n = -n
        return np.array(hit[0]) + n * off

    def strip(rows):
        base = len(V_)
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k in range(m - 1):
                a = base + i * m + k
                F_.append((a, a + 1, a + m + 1, a + m))

    def panel(front, z_top, half_top, half_bot):
        rows = []
        for z in np.linspace(z_w, z_top, 22):
            t = (z - z_w) / max(z_top - z_w, 1e-6)
            h = half_bot + (half_top - half_bot) * t
            o = off_at(z)
            r = []
            for x, oo in ((-h, o - 0.004), (-h + 0.004, o)) + tuple((float(xx), o) for xx in np.linspace(-h + 0.01, h - 0.01, 11)) + ((h - 0.004, o), (h, o - 0.004)):
                q = on(x, z, front, oo)
                if q is None:
                    break
                r.append(q)
            if len(r) == 15:
                r = np.array(r)
                # (hung flat across, as stiff cloth: over the row's points' envelope seen from its side — laid on the
                # skin it took a man's pecs, and over a woman's bust the top under it came through by its sides)
                d_ = -1.0 if front else 1.0
                yv = r[:, 1] * d_
                hull_ = []
                for k_ in range(len(r)):
                    while len(hull_) >= 2:
                        (x1, y1), (x2, y2) = (r[hull_[-2], 0], yv[hull_[-2]]), (r[hull_[-1], 0], yv[hull_[-1]])
                        if (x2 - x1) * (yv[k_] - y1) - (y2 - y1) * (r[k_, 0] - x1) >= 0:
                            hull_.pop()
                        else:
                            break
                    hull_.append(k_)
                env_ = np.interp(r[:, 0], r[hull_, 0], yv[hull_])
                r[:, 1] = np.maximum(yv, env_) * d_
                rows.append(list(r))
        if len(rows) > 4:
            R_ = np.array(rows)
            # (hung down from what's highest out — under a woman's bust the cloth falls from it, it doesn't follow
            # the ribs back in, and the top hanging from the bust under it came through)
            d_ = -1.0 if front else 1.0
            out_ = R_[:, :, 1] * d_
            for i in range(len(out_) - 2, -1, -1):
                dz_ = abs(R_[i + 1, 0, 2] - R_[i, 0, 2])
                out_[i] = np.maximum(out_[i], out_[i + 1] - spec.get("bib_fall", 0.35) * dz_)
            R_[:, :, 1] = out_ * d_
            # (and smoothed up it)
            for _ in range(3):
                R_[1:-1] = (R_[:-2] + 2 * R_[1:-1] + R_[2:]) / 4
            rows = [list(x_) for x_ in R_]
        # (its top edge stepped down too)
        if rows:
            top = rows[-1]
            rows.append([p + np.array([0.0, (0.004 if front else -0.004), 0.0]) for p in top])
        if len(rows) > 2:
            strip(rows)
        return rows

    fr = panel(True, z_f, spec.get("bib_half", 0.1), spec.get("bib_half", 0.1) + 0.03)
    bk = panel(False, z_b, spec.get("back_half", 0.12), spec.get("back_half", 0.12) + 0.02)
    # (the straps: from the bib's top corners up over the shoulders and down to the panel behind)
    sw = spec.get("strap_w", 0.035)
    for sx in (1, -1):
        xs = sx * spec.get("strap_x", 0.085)
        rows = []
        for c_z, th_range in ((z_f, np.linspace(0, math.pi / 2, 14)), (z_b, np.linspace(math.pi / 2, math.pi, 14)[1:])):
            c = np.array([xs, nk[1], c_z])
            for th in th_range:
                d = np.array([0.0, -math.cos(th), math.sin(th)])
                # (from outside in toward the strap's line through the body)
                hit = PTREE.ray_cast(Vector(tuple(map(float, c + d * 0.4))), Vector(tuple(map(float, -d))), 0.45)
                if hit[0] is None:
                    continue
                p = np.array(hit[0])
                n = np.array(hit[1])
                if n @ d < 0:
                    n = -n
                o = spec.get("strap_off", (0.026, 0.012))
                o = o[0] + (o[1] - o[0]) * math.sin(th) ** 4
                side = np.array([1.0, 0.0, 0.0]) - n * n[0]
                side /= max(np.linalg.norm(side), 1e-9)
                rows.append([p + n * (o - 0.003) - side * sw / 2, p + n * o - side * (sw / 2 - 0.003),
                             p + n * o + side * (sw / 2 - 0.003), p + n * (o - 0.003) + side * sw / 2])
        if len(rows) > 4:
            R_ = np.array(rows)
            for _ in range(4):
                R_[1:-1] = (R_[:-2] + 2 * R_[1:-1] + R_[2:]) / 4
            strip([list(r) for r in R_])
        # (its button on the bib)
        q = on(xs, z_f - 0.02, True, off_c + 0.002)
        if q is not None:
            n = np.array([0.0, -1.0, 0.0])
            t1, t2 = np.array([1.0, 0, 0]), np.array([0, 0, 1.0])
            ring0 = [q + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.009 for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
            ring1 = [p + n * 0.004 for p in ring0]
            Vb, Fb = tube_mesh(np.array([ring0, ring1]), cap=True)
            o_ = len(V_)
            V_.extend(Vb)
            F_.extend(tuple(i + o_ for i in f) for f in Fb)
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  overall's bib, panel, straps: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def chest_pockets(spec, Xr, F, W, sleeve, thighs=False):
    """(plan 134 phase 2) A work shirt's two chest pockets: a patch each side of the placket, its bottom corners cut,
    a couple of millimetres proud with its edges stepped down to the cloth; over each a flap, pointed below, and a
    button on its point — laid on the cloth after it has fallen, as the placket. `thighs`: a cargo's, one on the
    outside of each thigh, seen from that side (its across the leg front to back)."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    w, h = spec.get("pocket_size", (0.105, 0.125))
    top = neck_j[2] - spec.get("pocket_drop", 0.16)
    if thighs:
        top = (joint("kneeL")[2] + joint("thighL")[2]) / 2 + spec.get("pocket_rise", 0.06)
    V_, F_ = [], []
    side_now = [1]

    def on(x, z, off):
        if thighs:
            # (x across the pocket is front-to-back on the thigh's outside; the ray in from that side)
            sx_ = side_now[0]
            c_ = joint("kneeL" if sx_ > 0 else "kneeR")
            hit = tree.ray_cast(Vector((sx_ * 0.6, c_[1] - x, z)), Vector((-sx_, 0.0, 0.0)), 1.0)
            if hit[0] is None:
                return None
            n = np.array(hit[1])
            if n[0] * sx_ < 0:
                n = -n
            return np.array(hit[0]) + n * off, n
        hit = tree.ray_cast(Vector((x, -0.6, z)), Vector((0.0, 1.0, 0.0)), 1.5)
        if hit[0] is None:
            return None
        n = np.array(hit[1])
        if n[1] > 0:
            n = -n
        return np.array(hit[0]) + n * off, n

    def grid(rows):
        """rows (top to bottom) of points left to right, each row the same count: quads between them"""
        if len(rows) < 2:
            return
        base = len(V_)
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k in range(m - 1):
                a = base + i * m + k
                F_.append((a, a + 1, a + m + 1, a + m))

    def row(z, xl, xr, inner, edge, n=9):
        """one row across: stepped down to `edge` at its ends, `inner` across the rest"""
        xs = [xl, xl, xl + 0.003] + list(np.linspace(xl + 0.006, xr - 0.006, n)) + [xr - 0.003, xr, xr]
        offs = [edge, inner * 0.8, inner] + [inner] * n + [inner, inner * 0.8, edge]
        out = []
        for x, o in zip(xs, offs, strict=True):
            q = on(x, z, o)
            if q is None:
                return None
            out.append(q[0])
        return out

    cut = spec.get("pocket_cut", 0.014)
    for side in (-1, 1):
        side_now[0] = side
        cx = 0.0 if thighs else side * spec.get("pocket_x", 0.095)
        xl0, xr0 = cx - w / 2, cx + w / 2
        # (the pocket: its mouth under the flap, its bottom's corners cut)
        rows = []
        for z in np.linspace(top, top - h, 14):
            c = max(0.0, cut - (z - (top - h)))
            r = row(z, xl0 + c, xr0 - c, 0.0022, 0.0005)
            if r is not None:
                rows.append(r)
        # (its bottom edge stepped down too)
        if rows:
            last = rows[-1]
            q = [on(float(p[0]), float(p[2]) - 0.0015, 0.0005) for p in last]
            if all(x is not None for x in q):
                rows.append([x[0] for x in q])
        grid(rows)
        # (the flap: from a little over the pocket's mouth down to its point)
        rows = []
        for t in np.linspace(0, 1, 8):
            zs_ = [top + 0.008 - t * (0.03 + 0.014 * (1 - abs(u) ** 1.5)) for u in np.linspace(-1, 1, 15)]
            xs_ = np.linspace(xl0 - 0.002, xr0 + 0.002, 15)
            r = []
            for k_, (x, z) in enumerate(zip(xs_, zs_, strict=True)):
                edge = k_ in (0, 14) or t in (0.0, 1.0)
                q = on(float(x), float(z), 0.0025 if edge else 0.0048)
                if q is None:
                    break
                r.append(q[0])
            if len(r) == 15:
                rows.append(r)
        grid(rows)
        # (its button, on the point)
        q = on(cx, top + 0.008 - 0.044 + 0.008, 0.005)
        if q is not None:
            c, n = q
            t1 = np.cross(n, [0, 0, 1.0])
            t1 /= max(np.linalg.norm(t1), 1e-9)
            t2 = np.cross(n, t1)
            ring0 = [c + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.005 for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
            ring1 = [p + n * 0.0025 for p in ring0]
            Vb, Fb = tube_mesh(np.array([ring0, ring1]), cap=True)
            o = len(V_)
            V_.extend(Vb)
            F_.extend(tuple(i + o for i in f) for f in Fb)
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  {'thigh' if thighs else 'chest'} pockets: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def turtle_collar(spec, Xr, F, W, sleeve):
    """(plan 134 phase 2) A turtleneck's rolled neck: all round, standing up from the neckline and drawn in close to the
    neck (its skin a few millimetres in, along the neck's own line), `turtle_h` high, turned over at the top and fallen
    back down outside itself to about half — laid on the cloth after it has fallen, as the collars."""
    nk = neck_j
    hd = joint("head")
    neck_loop = None
    for a0_, a1_, lp in LOOP_OF:
        L = Xr[lp]
        if np.linalg.norm(L[:, :2] - nk[:2], axis=1).mean() < 0.16 and (neck_loop is None or L[:, 2].mean() > Xr[neck_loop][:, 2].mean()):
            neck_loop = lp
    if neck_loop is None:
        return Xr, F, W, sleeve
    L = Xr[neck_loop]
    H = spec.get("turtle_h", 0.07)
    gap = spec.get("turtle_gap", 0.006)
    T = spec.get("turtle_thick", 0.01)

    def axis(z):
        t = (z - nk[2]) / max(1e-6, hd[2] - nk[2])
        return nk[:2] + (hd[:2] - nk[:2]) * t

    def skin_r(z, d):
        a_ = axis(z)
        o = Vector((float(a_[0]), float(a_[1]), float(z)))
        hit = PTREE.ray_cast(o, Vector((float(d[0]), float(d[1]), 0.0)), 0.3)
        return (hit[3] if hit[0] is not None else 0.06)

    rows = []
    NA = 72
    ang_L = np.arctan2(L[:, 0] - nk[0], -(L[:, 1] - nk[1]))
    for k_ in range(NA):
        a = 2 * math.pi * k_ / NA - math.pi
        d = np.array([math.sin(a), -math.cos(a)])
        i = int(np.argmin(np.abs(np.angle(np.exp(1j * (ang_L - a))))))
        p0 = L[i]
        r0 = float(np.linalg.norm(p0[:2] - axis(p0[2])))
        # (lower in front, under the jaw: as high there as behind, its rim ran into the chin)
        Ha = H * (1 - spec.get("turtle_front", 0.25) * max(0.0, math.cos(a)) ** 2)
        prof = []
        # (the inner stand: from the neckline in to the neck and up it)
        for h in np.linspace(0.0, Ha, 9):
            z = p0[2] + h
            r = r0 + (skin_r(z, d) + gap - r0) * float(smooth(0.0, spec.get("turtle_in", 0.016), h))
            prof.append(np.r_[axis(z) + d * r, z])
        # (the fold over the top, round)
        rt = float(np.linalg.norm(prof[-1][:2] - axis(prof[-1][2])))
        zt = prof[-1][2]
        for q in (0.35, 0.7, 1.0):
            ang_ = math.pi * q
            prof.append(np.r_[axis(zt) + d * (rt + T * 0.5 * (1 - math.cos(ang_))), zt + T * 0.45 * math.sin(ang_)])
        # (the turned-down outside, a little looser as it falls, to about half its height; its lip tucked)
        for h in np.linspace(Ha - 0.008, Ha * spec.get("turtle_fall_to", 0.42), 6):
            z = p0[2] + h
            # (outside the stand at its own distance: off the skin at its own height, down at the neck's foot it rode
            # out over the shoulders' slope in a cowl)
            r_in = r0 + (skin_r(z, d) + gap - r0) * float(smooth(0.0, spec.get("turtle_in", 0.016), h))
            r = r_in + T + 0.004 * (Ha - h) / Ha
            prof.append(np.r_[axis(z) + d * r, z])
        last = prof[-1]
        prof.append(np.r_[axis(last[2]) + d * (np.linalg.norm(last[:2] - axis(last[2])) - T * 0.45), last[2] + 0.002])
        rows.append(prof)
    R = np.array(rows)
    # (smoothed round the neck: the neckline's points and the neck's are uneven)
    for _ in range(3):
        R = (np.roll(R, 1, 0) + 2 * R + np.roll(R, -1, 0)) / 4
    m = R.shape[1]
    V_ = [tuple(map(float, p)) for r in R for p in r]
    F_ = []
    for i in range(NA):
        j = (i + 1) % NA
        for k_ in range(m - 1):
            F_.append((i * m + k_, i * m + k_ + 1, j * m + k_ + 1, j * m + k_))
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(x + n0 for x in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  rolled neck: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def zip_line(spec, Xr, F, W, sleeve):
    """(plan 134 phase 2) A half zip: down the front from the collar's top `zip` long — its teeth a narrow raised
    track, a ridge every few millimetres, and its pull at the top — laid on the cloth (and its collar) as the placket."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])

    def on(x, z, off):
        hit = tree.ray_cast(Vector((x, -0.6, z)), Vector((0.0, 1.0, 0.0)), 1.5)
        if hit[0] is None or hit[0][1] > neck_j[1] - 0.02:
            return None
        n = np.array(hit[1])
        if n[1] > 0:
            n = -n
        return np.array(hit[0]) + n * off, n

    fr = Xr[(np.abs(Xr[:, 0]) < 0.006) & (Xr[:, 1] < neck_j[1] - 0.02)]
    if not len(fr):
        return Xr, F, W, sleeve
    z_top = fr[:, 2].max() - 0.004
    z_bot = z_top - spec["zip"]
    V_, F_ = [], []
    rows = []
    for k_, z in enumerate(np.linspace(z_top, z_bot, max(20, int(spec["zip"] / 0.003)))):
        # (its teeth: a ridge every other row)
        tooth = 0.0028 if k_ % 2 == 0 else 0.0018
        r = []
        for x, off in ((-0.009, 0.0008), (-0.009, 0.002), (-0.0035, tooth + 0.0012), (0.0035, tooth + 0.0012), (0.009, 0.002), (0.009, 0.0008)):
            q = on(x, float(z), off)
            if q is None:
                break
            r.append(q[0])
        if len(r) == 6:
            rows.append(r)
    if len(rows) > 2:
        m = len(rows[0])
        for r in rows:
            V_.extend(tuple(map(float, p)) for p in r)
        for i in range(len(rows) - 1):
            for k_ in range(m - 1):
                a = i * m + k_
                F_.append((a, a + m, a + m + 1, a + 1))
    # (its pull: a small tab hanging from the top)
    q = on(0.0, float(z_top - 0.012), 0.004)
    if q is not None:
        c, n = q
        ring = []
        for z0, w0 in ((0.008, 0.007), (-0.018, 0.009)):
            ring.append([c + np.array([dx * w0, 0, z0]) + n * dz for dx, dz in ((-1, 0), (1, 0), (1, 0.003), (-1, 0.003))])
        Vb, Fb = tube_mesh(np.array(ring), cap=True)
        Fb = list(Fb) + [tuple(reversed(f)) for f in Fb]
        o = len(V_)
        V_.extend(Vb)
        F_.extend(tuple(i + o for i in f) for f in Fb)
    if not V_:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  zip: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def hood(spec, Xr, F, W, sleeve):
    """(plan 134) A hood down, laid on the cloth after it has fallen (fallen with it, a hood flattened to nothing on
    the back): a soft horseshoe round the back of the neck — a deep pouch on the upper back at the middle, thinning
    to its two ends at the front of the neckline — standing on the cloth, weighted as the cloth under it."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    nk = neck_j
    f0 = math.radians(spec.get("hood_reach", 150))
    rings = []
    nq = 28
    neckL_ = None
    if spec.get("hood_neck"):
        best_ = None
        for a0_, a1_, lp in LOOP_OF:
            L_ = Xr[lp]
            if np.linalg.norm(L_[:, :2] - nk[:2], axis=1).mean() < 0.16 and (best_ is None or L_[:, 2].mean() > best_[:, 2].mean()):
                best_ = L_
        if best_ is not None:
            neckL_ = best_.copy()
            for _ in range(10):
                neckL_ = (np.roll(neckL_, 1, 0) + 2 * neckL_ + np.roll(neckL_, -1, 0)) / 4
    for f in np.linspace(-f0, f0, 47):
        w = math.cos(f / 2) ** 2
        d = np.array([math.sin(f), math.cos(f), 0.0])
        # (`hood_z`: how far under the neck's joint it's found, at its ends and more at the back — found as low over
        # a coat's square shoulders, the level ray ran under the shoulder's cloth to its point, and the hood's sides
        # stood out over a woman's shoulders as wings)
        hz0_, hz1_ = spec.get("hood_z", (0.03, 0.06))
        zc = nk[2] - hz0_ - hz1_ * w
        hit = tree.ray_cast(Vector(tuple(map(float, nk + d * 0.4 + np.array([0, 0, zc - nk[2]])))), Vector(tuple(map(float, -d))), 0.6)
        if hit[0] is None:
            continue
        # (beside photographs of a hood down: thin at its ends over the shoulders, a deep bag down the back drawn to a
        # point at the middle — a tube round the neck read as a float — its seam down the middle a crease, and its top
        # low over the shoulders: standing tall at its sides it read from the front as ears)
        w3 = w ** 3
        a_ = (0.01 + 0.028 * w) * (1 - 0.3 * math.exp(-((f / 0.1) ** 2)))
        b_lo, b_hi = 0.022 + 0.14 * w3, 0.01 + 0.045 * w ** 4
        if spec.get("hood_neck"):
            # (its ends thinned into the neckline: by the neck, blunt, they read as two stubs at the collarbones)
            tp_ = 0.3 + 0.7 * float(smooth(f0, f0 - math.radians(40), abs(f)))
            a_, b_lo, b_hi = a_ * tp_, b_lo * tp_, b_hi * tp_

        c = np.array(hit[0]) + d * (a_ * 0.75)
        if neckL_ is not None:
            # (`hood_neck`: its sides sewn on by the neckline, on the shoulder's top beside the neck — found by a level
            # ray in, over a coat's sloping shoulder the ray ran under the shoulder's cloth to its point, and the hood's
            # sides stood out over a woman's shoulders as wings; the back's deep bag as before, blended between)
            rel_ = neckL_[:, :2] - nk[:2]
            k_ = int(np.argmax((rel_ / np.maximum(np.linalg.norm(rel_, axis=1, keepdims=True), 1e-9)) @ d[:2]))
            # (lying down on the shoulder: its top a little over the cloth, its lower half sunk into it)
            c_n = neckL_[k_] + d * (a_ * 0.9 + 0.006) - np.array([0, 0, 1.0]) * (b_hi * 0.5)
            t_ = float(smooth(math.radians(30), math.radians(65), abs(f))) * spec["hood_neck"]
            c = (1 - t_) * c + t_ * c_n
        ring = []
        for q in np.linspace(0, 2 * math.pi, nq, endpoint=False):
            sq, cq = math.sin(q), math.cos(q)
            lo = sq < 0
            # (its lower half pointed: drawn down to its tip rather than round)
            z = (b_hi * sq) if not lo else (-b_lo * abs(sq) ** 0.7)
            r_ = a_ * cq * (1.0 if lo else 0.8) * (1 - 0.35 * (abs(sq) if lo else 0))
            ring.append(c + d * r_ + np.array([0, 0, 1.0]) * z)
        rings.append(ring)
    if len(rings) < 4:
        return Xr, F, W, sleeve
    n0 = len(Xr)
    V_, F_ = tube_mesh(np.array(rings), cap=True)
    Xr = np.r_[Xr, np.array(V_)]
    F = list(F) + [tuple(i + n0 for i in f) for f in F_]
    src = nearest_of(Xr[n0:], Xr[:n0])
    W = np.r_[W, W[src]]
    sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  hood: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


def cords(spec, Xr, F, W, sleeve):
    """(plan 134) A hoodie's drawstrings: two cords out of the hood's ends at the front of the neckline, hanging down
    the chest a hand's length, a metal tip at each end — round tubes laid on the cloth, weighted as the cloth there."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    Xr, F = list(map(tuple, Xr)), list(F)
    n0 = len(Xr)
    nk = neck_j
    L, r0, nr = spec.get("cord_len", 0.24), 0.0028, 8
    for sx in (1, -1):
        rings = []
        for k, t in enumerate(np.linspace(0, 1, 26)):
            z = nk[2] - 0.045 - L * t
            x = sx * (0.032 + 0.006 * t)
            ray = tree.ray_cast(Vector((x, -0.5, z)), Vector((0, 1, 0)), 1.0)
            if ray[0] is None:
                continue
            c = np.array(ray[0]) + np.array([0, -1.0, 0]) * (r0 + 0.0015)
            r = r0 * (1.2 if t > 0.92 else 1.0)
            rings.append([c + np.array([math.cos(q), 0.6 * math.sin(q), 0]) * r for q in np.linspace(0, 2 * math.pi, nr, endpoint=False)])
        if len(rings) < 3:
            continue
        base = len(Xr)
        for rg in rings:
            Xr += [tuple(map(float, p)) for p in rg]
        R = len(rings)
        for i in range(R - 1):
            for k in range(nr):
                k2 = (k + 1) % nr
                F.append((base + i * nr + k, base + (i + 1) * nr + k, base + (i + 1) * nr + k2, base + i * nr + k2))
        c = base + R * nr
        Xr.append(tuple(map(float, np.mean(rings[-1], 0) - np.array([0, 0, 0.002]))))
        for k in range(nr):
            F.append((base + (R - 1) * nr + k, c, base + (R - 1) * nr + (k + 1) % nr))
    Xr = np.array(Xr)
    if len(Xr) > n0:
        src = nearest_of(Xr[n0:], Xr[:n0])
        W = np.r_[W, W[src]]
        sleeve = np.r_[sleeve, np.zeros(len(Xr) - n0, dtype=bool)] if sleeve is not None else None
    print(f"  cords: {len(Xr) - n0} points")
    return Xr, F, W, sleeve


CLOTH_MAIN = None


BAND_SRC = None
PROXY_SRC = None


def write_cloth(name, spec, Xr, W, sleeve, o=None):
    """(plan 135) The garment's live cloth for Jolt: its main cloth (no bands) thinned to a proxy of ~1.2k points,
    each with the skin's weights (4 joints), how far it may swing off its skinned place (none at the collar and the
    shoulders, worn; centimetres at the hem and a sleeve's end), its faces — in the glTF's frame (x, z, -y).
    Written beside the garment as NAME.cloth.json; the game rides the drawn garment on it."""
    import json

    n0, Fm = CLOTH_MAIN
    Xm = Xr[:n0]
    # (thinned in the A pose, where a sleeve and the side are apart — each proxy point then the main cloth's point
    # nearest it there, and that point's place at rest: matched at rest, a sleeve's underside lying on the side took
    # the side's weights, and a raised arm tore the sleeve open)
    XA = globals().get("XA_LAST")
    if XA is not None and len(XA) >= n0:
        XpA, Fp = thin(XA[:n0], [f for f in Fm if max(f) < n0], spec.get("cloth_faces", 2400))
        srcA = nearest_of(XpA, XA[:n0])
        Xp = Xm[srcA]
    else:
        Xp, Fp = thin(Xm, [f for f in Fm if max(f) < n0], spec.get("cloth_faces", 2400))
        srcA = None
    # (its edges smoothed along themselves, kept to their size: thinned, a rim zigzags, and the bands riding it with it)
    Xp = Xp.copy()
    for lp in boundary_loops(Fp):
        L0 = Xp[lp].copy()
        c0 = L0.mean(0)
        r0 = np.linalg.norm(L0 - c0, axis=1).mean()
        for _ in range(12):
            L0 = (np.roll(L0, 1, 0) + 2 * L0 + np.roll(L0, -1, 0)) / 4
        c1 = L0.mean(0)
        Xp[lp] = c0 + (L0 - c1) * (r0 / max(np.linalg.norm(L0 - c1, axis=1).mean(), 1e-9))
    # (triangles only)
    T = []
    for f in Fp:
        for k in range(1, len(f) - 1):
            T.append((f[0], f[k], f[k + 1]))
    src = srcA if srcA is not None else nearest_of(Xp, Xm)
    Wp = W[:n0][src]
    slv = np.array([bool(sleeve[j]) if sleeve is not None and j < len(sleeve) else False for j in src])
    sz = max(sh["L"][2], sh["R"][2])
    hang = np.zeros(len(Xp))
    for i, x in enumerate(Xp):
        if slv[i]:
            S = "L" if x[0] > 0 else "R"
            ax = (el[S] - sh[S]) / np.linalg.norm(el[S] - sh[S])
            t = (x - sh[S]) @ ax
            hang[i] = spec.get("swing_sleeve", 0.025) * smooth(0.02, 0.14, t)
            if spec.get("sleeve", 0) > 1:
                # (a long sleeve's cuff held to the wrist, as a rib cuff is: let swing, it opened like a bell)
                a2 = joint(f"wrist{S}")
                hang[i] *= smooth(0.03, 0.11, np.linalg.norm(x - a2))
        elif spec.get("kind") == "bottom":
            # (a skirt: held at its waistband, free below the seat — plan 135 for every garment, 2026-11-29)
            top_ = spec.get("_pin_z", hips_j[2])
            hang[i] = spec.get("swing_hem", 0.05) * smooth(top_ - 0.04, top_ - 0.22, x[2])
            # (plan 136: a knee-length skirt's front held near the knees — swung free there, a running knee came
            # through it; held, it rises with the knee as skinned)
            if spec.get("knee_hold"):
                kz_ = joint("kneeL")[2]
                front_ = smooth(hips_j[1] + 0.02, hips_j[1] - 0.06, x[1])
                hang[i] *= 1.0 - spec["knee_hold"] * front_ * smooth(kz_ + 0.22, kz_ + 0.06, x[2])
        else:
            hang[i] = spec.get("swing_hem", 0.04) * smooth(sz - 0.06, hips_j[2] + spec.get("hem", 0.0), x[2])
        # (slack round the armpits: a raised arm pulls the cloth across them — held to its skinned place there, it
        # stretched open; free to swing several centimetres it lies on the body's capsules)
        for S_ in ("LR" if spec.get("kind") != "bottom" else ""):
            pit = sh[S_] + np.array([-0.03 if S_ == "L" else 0.03, 0.0, -0.09])
            hang[i] = max(hang[i], spec.get("swing_pit", 0.07) * smooth(0.16, 0.06, np.linalg.norm(x - pit)))
    if spec.get("armhole") is not None and not os.environ.get("SEW_PIT_SWING"):
        # (sleeveless: held round the armhole — its deep bottom reaches where the side starts to swing, and with an arm
        # raised the cloth there was drawn down in a spike, specks of it turned over below)
        ec = {}
        for t_ in T:
            for k_ in range(3):
                e = tuple(sorted((int(t_[k_]), int(t_[(k_ + 1) % 3]))))
                ec[e] = ec.get(e, 0) + 1
        edge = np.array(sorted({i for e, c in ec.items() if c == 1 for i in e}))
        E_ = Xp[edge]
        E_ = E_[(np.minimum(np.linalg.norm(E_ - sh["L"], axis=1), np.linalg.norm(E_ - sh["R"], axis=1)) < 0.2) & (np.abs(E_[:, 0]) > 0.08)]
        if len(E_):
            dmin = np.array([np.linalg.norm(E_ - x, axis=1).min() for x in Xp])
            hang = hang * smooth(0.06, 0.2, dmin)
    joints, rows = [], []
    for i in range(len(Xp)):
        top = np.argsort(-Wp[i])[:4]
        ww = Wp[i][top]
        ww = ww / max(ww.sum(), 1e-9)
        row = []
        for j, w in zip(top, ww, strict=True):
            if w < 1e-3:
                continue
            nmj = JN[j]
            if nmj not in joints:
                joints.append(nmj)
            row += [joints.index(nmj), round(float(w), 4)]
        rows.append(row)
    gl = np.column_stack([Xp[:, 0], Xp[:, 2], -Xp[:, 1]])
    out = {
        "joints": joints,
        "v": [round(float(c), 5) for c in gl.ravel()],
        "f": [int(i) for t in T for i in t],
        "w": rows,
        "swing": [round(float(h), 4) for h in hang],
        # (its cloth's own physics in the game: plan 135, cloth-live.ts Phys)
        "phys": spec.get("phys", {}),
        "slv": [int(v) for v in slv],
        # (what's worn under it, thick: an outer's body as the cloth lies on it is the top's — over the bare body the
        # coat sank into the tee's back in a run)
        "under": round(float(spec.get("over_top", 0.0)), 4),
        # (how far behind its skinned place each point may go: none below the waist — the trousers there, a swung
        # hem went into them — a few millimetres elsewhere)
        "back": [round(float(spec.get("back_stop", 0.006) * smooth(hips_j[2] + 0.06, hips_j[2] + 0.14, x[2])), 4) for x in Xp],
    }
    global PROXY_SRC
    PROXY_SRC = src
    if o is not None:
        embed_cloth(o, Xr, Xm, Xp, T, n0, np.array(sleeve, dtype=bool) if sleeve is not None else None)
    path = os.path.join(OUT, f"{name}.cloth.json")
    with open(path, "w") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print(f"  live cloth: {len(Xp)} points, {len(T)} triangles, {len(joints)} joints -> {path}")


def embed_cloth(o, Xr, Xm, Xp, T, n0, sleeve_of=None):
    """(plan 135) Each drawn point's place on the live cloth, as attributes the game reads (`_cloth`: the proxy's
    triangle, two barycentrics; `_clotho`: the distance off it along its points' blended normals) — the triangle
    found in the A pose, where a sleeve and the side are apart (at rest a sleeve's hem lies on the side, and riding the
    side's triangles it was torn open by a raised arm); a band's point its own edge's; the rest's places at rest."""
    XA = globals().get("XA_LAST")
    Tn = np.array(T)
    # (the proxy's points in the A pose: the main cloth's nearest to each)
    srcp = PROXY_SRC if PROXY_SRC is not None else nearest_of(Xp, Xm)
    XpA = XA[srcp] if XA is not None and len(XA) >= n0 else Xp
    treeA = BVHTree.FromPolygons([tuple(map(float, p)) for p in XpA], [tuple(map(int, t)) for t in Tn])
    treeR = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xp], [tuple(map(int, t)) for t in Tn])
    # (its points' normals at rest, area-weighted)
    VN = np.zeros_like(Xp)
    fn = np.cross(Xp[Tn[:, 1]] - Xp[Tn[:, 0]], Xp[Tn[:, 2]] - Xp[Tn[:, 0]])
    for c in range(3):
        np.add.at(VN, Tn[:, c], fn)
    VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-12)
    bsrc = globals().get("BAND_SRC")
    tri_of = np.zeros(len(Xr), dtype=int)
    for i in range(len(Xr)):
        if i < n0 and XA is not None and len(XA) >= n0:
            tri_of[i] = treeA.find_nearest(Vector(tuple(map(float, XA[i]))))[2]
        elif bsrc is not None and n0 <= i < n0 + len(bsrc):
            j = int(bsrc[i - n0])
            tri_of[i] = treeA.find_nearest(Vector(tuple(map(float, XA[j]))))[2] if XA is not None else treeR.find_nearest(Vector(tuple(map(float, Xr[i]))))[2]
        else:
            tri_of[i] = treeR.find_nearest(Vector(tuple(map(float, Xr[i]))))[2]
    E = np.zeros((len(Xr), 3))
    O = np.zeros((len(Xr), 3))
    for i, x in enumerate(Xr):
        t = Tn[tri_of[i]]
        A, B, C = Xp[t[0]], Xp[t[1]], Xp[t[2]]
        n_ = np.cross(B - A, C - A)
        n_ /= max(np.linalg.norm(n_), 1e-12)
        q = x - n_ * ((x - A) @ n_)
        v0, v1, v2 = B - A, C - A, q - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        u = (d11 * d20 - d01 * d21) / den if abs(den) > 1e-14 else 0.0
        v = (d00 * d21 - d01 * d20) / den if abs(den) > 1e-14 else 0.0
        w = 1 - u - v
        foot = w * A + u * B + v * C
        nb = w * VN[t[0]] + u * VN[t[1]] + v * VN[t[2]]
        nb /= max(np.linalg.norm(nb), 1e-12)
        E[i] = (tri_of[i], u, v)
        O[i] = ((x - foot) @ nb, 0, 0)
    me_ = o.data
    # (`_clotho`'s y: 1 for an edge's band — the game smooths those along their rings, riding a proxy's ragged rim;
    # its z: 1 for a sleeve's — the game rides a sleeve's points on the sleeve's triangles only)
    if bsrc is not None:
        O[n0 : n0 + len(bsrc), 1] = 1.0
    if sleeve_of is not None:
        O[: len(sleeve_of), 2] = sleeve_of[: len(O)].astype(float)
    for an, arr in (("_cloth", E), ("_clotho", O)):
        if an in me_.attributes:
            me_.attributes.remove(me_.attributes[an])
        a = me_.attributes.new(an, "FLOAT_VECTOR", "POINT")
        a.data.foreach_set("vector", arr.astype(np.float32).ravel())
    print(f"  live cloth: {len(Xr)} drawn points placed on it")


def flat_front(cz):
    """The body pulled back at the front of its crotch to its thighs' fronts (each height): denim bridges it, and the
    cloth fallen on the body's own shape showed it all."""
    d = np.zeros_like(P)
    for z in np.arange(cz - 0.06, cz + 0.13, 0.01):
        thighs = (np.abs(P[:, 0]) > 0.07) & (np.abs(P[:, 0]) < 0.14) & (np.abs(P[:, 2] - z) < 0.012)
        if thighs.sum() < 4:
            continue
        # (back behind the thighs' fronts by a centimetre — the fly's stiff panel lies flat across them)
        yf = P[thighs, 1].min() + 0.012
        m = (np.abs(P[:, 0]) < 0.09) & (np.abs(P[:, 2] - z) < 0.005) & (P[:, 1] < yf)
        w = smooth(0.09, 0.05, np.abs(P[m, 0])) * smooth(cz + 0.15, cz + 0.09, P[m, 2])
        d[m, 1] = (yf - P[m, 1]) * w
    print(f"  the crotch's front bridged: {(np.abs(d[:, 1]) > 0.002).sum()} points, up to {np.abs(d[:, 1]).max() * 100:.1f} cm")
    return d


P0 = P.copy()
PTREE = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI])
# (the trunk's skin alone: a sleeveless top's cloth by the hanging arm is the torso's, never the arm's)
PTRUNK = BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in TRI[(np.maximum(armw["L"], armw["R"]) < 0.5)[TRI].all(1)]])


def build(name, spec):
    global SLEEVE, P
    if os.environ.get("SEW_SPEC"):
        # (a trial: spec values over the garment's, as JSON)
        import json

        spec = {**spec, **{k: tuple(v) if isinstance(v, list) else v for k, v in json.loads(os.environ["SEW_SPEC"]).items()}}
    print(f"  {name}: posing")
    PA, D = a_pose(float(os.environ.get("SEW_ANGLE", spec.get("apose", 45.0))))
    global D_LAST
    D_LAST = D
    P = P0.copy()
    if spec.get("kind") == "bottom" and WHO == "man":
        # (the crotch measured on the body as it is, then bridged)
        mid = (np.abs(P[:, 0]) < 0.012) & (P[:, 2] > joint("kneeL")[2] + 0.1) & (P[:, 2] < joint("thighL")[2]) & (legw["L"] + legw["R"] < 0.5)
        dlt = flat_front(P[mid, 2].min())
        P = P + dlt
        PA = PA + dlt
    global PA_LAST
    PA_LAST = PA
    if os.environ.get("SEW_DIAG"):
        Dm = np.array([D[n] for n in JN])
        idx = np.arange(0, len(P), 7)
        err = []
        for i in idx:
            M = np.tensordot(BW[i], Dm, axes=1)
            err.append(np.linalg.norm((np.linalg.inv(M) @ np.r_[PA[i], 1])[:3] - P[i]))
        err = np.array(err)
        md = body.modifiers.get("rig") or next((m for m in body.modifiers if m.type == "ARMATURE"), None)
        print(f"DIAG4 inverse on the body: median {np.median(err)*1000:.1f} mm, p95 {np.percentile(err,95)*1000:.1f}, max {err.max()*1000:.1f}; dual quat {getattr(md, 'use_deform_preserve_volume', None)}; drivers {bool(me.shape_keys and me.shape_keys.animation_data and me.shape_keys.animation_data.drivers)}")
    bottom = spec.get("kind") == "bottom"
    band = None
    m = loose_bottom(spec, PA, D) if bottom else loose_shell(spec, PA, D)
    print(f"  {name}: shell {len(m.vertices)} vertices, falling")
    if os.environ.get("SEW_FRAMES") == "0":
        X, F = np.array([v.co[:] for v in m.vertices]), [tuple(p.vertices) for p in m.polygons]
    else:
        X, F = simulate(spec, m, PA, int(os.environ.get("SEW_FRAMES", "36")))
    if spec.get("vee_late") and "vee" in spec:
        # (the V cut once the cloth has fallen — cut first, the open front had no neck to hang from, slid down as it
        # fell and crumpled over the shoulders; on the fine cloth, before it's thinned: on the thinned its triangles
        # notched the edge)
        X, F = late_vee(spec, X, F, np.array(D["neck"] @ np.r_[neck_j, 1])[:3])
    if spec.get("quilt") and spec.get("quilt_pre", 0.35) > 0:
        # (first on the fine fallen cloth, before it's thinned — only so the thinning keeps points along every
        # channel: thinned flat, a loose torso's points were 3–4 cm apart, three to a channel, and its channels came out
        # in lumps. The arms let down wash this shape out; the channels are made again once it's finished)
        X = quilt_fine(spec, X, F, D)
    X, F = thin(X, F, spec.get("faces", 7000))
    if os.environ.get("SEW_APOSE"):
        X, F = finish(spec, X, F)
        Xr, W = X, np.zeros((len(X), len(JN)))
        W[:, JN.index("chest")] = 1
    else:
        # (which cloth is the sleeve's — nearest an arm in the A pose, where they're apart — and which the torso's:
        # at rest the arm lies against the side, and the torso's cloth under it put on the arm went out with it)
        # (the edges finished in the A pose, where a sleeve is round: at rest, pinched between the arm and the side,
        # its hem's band was built off a crushed edge and stood out in a flap)
        n0 = len(X)
        lowered = not bottom and not os.environ.get("SEW_NO_LOWER")
        early = not os.environ.get("SEW_FINISH_REST") and not lowered
        if early:
            # (the main cloth before its bands, for the live cloth's proxy — a skirt's, finished here: plan 135)
            global CLOTH_MAIN
            CLOTH_MAIN = (n0, F)
            X, F = finish(spec, X, F)
        kdA = KDTree(len(PA))
        for i, p_ in enumerate(PA):
            kdA.insert(Vector(p_), i)
        kdA.balance()
        sleeve = np.array([max(armw["L"][kdA.find(Vector(x))[1]], armw["R"][kdA.find(Vector(x))[1]]) > 0.5 for x in X])
        if (os.environ.get("SEW_SLEEVE_GEO") or spec.get("sleeve_geo")) and not os.environ.get("SEW_NO_SLEEVE_GEO"):
            # (a sleeve is its tube: past the shoulder joint along the posed arm, near its axis — by the skin nearest,
            # its underside by the armpit was the torso's, and a raised arm split the sleeve along it)
            for S in "LR":
                a0 = np.array(D[f"shoulder{S}"] @ np.r_[sh[S], 1])[:3]
                a1 = np.array(D[f"shoulder{S}"] @ np.r_[el[S], 1])[:3]
                ax = (a1 - a0) / np.linalg.norm(a1 - a0)
                t = (X - a0) @ ax
                off = np.linalg.norm((X - a0) - np.outer(t, ax), axis=1)
                sleeve |= (t > 0.015) & (off < 0.095) & (np.sign(X[:, 0]) == (1 if S == "L" else -1))
        # (sleeveless: none of it the arm's — the underarm's band taken for a sleeve by the skin nearest was tied to
        # the arm, and a raised arm pulled it off the armhole in shards)
        if bottom or spec.get("armhole") is not None:
            sleeve[:] = False
        SLEEVE = sleeve
        global XA_LAST
        XA_LAST = X.copy()
        Xr, WA = to_rest(X, PA, D, sleeve)
        rest_pose()
        if lowered:
            # (the rest's places from the cloth carried down with the arms, not the inverse of its skinning: brought
            # back that way, the sleeves' undersides went into the sides and were pushed out in flaps)
            mm = bpy.data.meshes.new("lower")
            mm.from_pydata([tuple(map(float, p)) for p in X], [], [tuple(map(int, f)) for f in F])
            mm.update()
            # (on the bare body: over the trousers' allowance, a tight tube over a cone, the tee crept up off the
            # hips as it settled — the allowance put back after, the cloth there pushed out over it)
            Xs, Fs = simulate({**spec, "over_bottoms": 0.0}, mm, PA, frames=int(os.environ.get("SEW_LOWER_FRAMES", "50")),
                              to=P, lower=20, friction=float(os.environ.get("SEW_LOWER_FRICTION", spec.get("lower_friction", 8))), hands=False)
            if len(Xs) == len(X):
                Xs = arm_clear(Xs, X, F, ~np.asarray(SLEEVE[: len(Xs)], dtype=bool), spec)
                if spec.get("hem_settle") and not os.environ.get("SEW_NO_SETTLE"):
                    # (let down before the trousers' allowance: after it, the waist's cloth came down into the hips
                    # under the cloth put out over them, a fold the jeans stood through)
                    Xs = hem_settle(spec, Xs, F, SLEEVE)
                    Xs = out_of_body(Xs, F, rounds=4)
                # (`over_bottoms_post`: pushed out over the trousers by more than it fell on — fallen on more, a
                # blazer's long hem hung in a shelf behind and off the man's chest)
                Xr = over_bottoms(Xs, spec.get("over_bottoms_post", spec.get("over_bottoms", 0.02)), skip=np.asarray(SLEEVE, dtype=bool) if spec.get("hem_settle") else None)
                if spec.get("hem_gather"):
                    Xr = hem_gather(spec, Xr, np.asarray(SLEEVE[: len(Xr)], dtype=bool))
                if os.environ.get("SEW_DUMP"):
                    np.savez(os.environ["SEW_DUMP"] + "-lower.npz", XA=X, Xs=Xs, Xo=Xr, P=P, PA=PA, SL=SLEEVE, BW=BW, JN=np.array(JN), TRI=TRI,
                             F=np.array([list(f) + [-1] * (4 - len(f)) for f in F]))
        # (brought back from the A pose, the cloth under the arms folded into the body — it showed nothing there, the
        # skin hidden under it, a hole through the armpit; settled again with the arms down, it was crushed out of
        # the gap. Every point inside the body moved out onto the skin nearest it, the cloth relaxed, again)
        band = np.arange(len(Xr)) >= n0
        Xr = out_of_body(Xr, F, still=band if early else None)
        inside_frac(Xr, P, "out of the body at rest")
        if spec.get("calm_top") and not early:
            # (smoothed and put out of the body again a few times over: where it lies on the bone at the shoulder's
            # point, pushed out once after, the bone's bumps came back through it as dots)
            for _ in range(int(spec.get("calm_rounds", 3))):
                # (relaxed after only where it was calmed: the whole cloth relaxed three times over drew a man's hem
                # in, and over the trousers' allowance it stood out at the sides in a lip)
                Xr, calm_, top_ = calm_top(spec, Xr, F)
                Xr = out_of_body(Xr, F, gap=0.0025, rounds=2, still=~calm_, whole=top_)
        if not early:
            n0 = len(Xr)
            F_pre = F
            if os.environ.get("SEW_DUMP"):
                np.savez(os.environ["SEW_DUMP"] + "-prefinish.npz", X=Xr, F=np.array([list(f) + [-1] * (4 - len(f)) for f in F]), SL=np.asarray(sleeve, dtype=bool), band=np.zeros(len(Xr), bool), P=P, TRI=TRI)
            Xr, F = finish(spec, Xr, F)
            # (the hems' new points as the cloth they're folded from, sleeve or torso; then out of the body once
            # more — crushed between the arm and the side, a hem went in)
            if len(Xr) > n0:
                # (a band is its own edge's — sleeve or torso — found among the edges' points only: lowered, a
                # sleeve's hem lies against the tee's side, and its band's points taken for the torso's tore it open)
                # (each band's points from its own edge only: a hem's band by the hands took the cuff's side, and a
                # raised arm drew it up in strips)
                src = np.zeros(len(Xr) - n0, dtype=int)
                for a0, a1, lp in LOOP_OF:
                    lpa = np.array(lp)
                    src[a0 - n0 : a1 - n0] = lpa[nearest_of(Xr[a0:a1], Xr[lpa])]
                global BAND_SRC
                BAND_SRC = src
                SLEEVE = np.r_[SLEEVE, SLEEVE[src]]
                WA = np.r_[WA, WA[src]]
            band = np.arange(len(Xr)) >= n0
            CLOTH_MAIN = (n0, F_pre)
        Xr = out_of_body(Xr, F, gap=0.0025, rounds=2, still=band)
        if spec.get("despike", True) and not os.environ.get("SEW_NO_DESPIKE"):
            # (a lone point a centimetre off its neighbours — pushed alone out of the body or caught on a bone — read
            # as a pit in the cloth on a woman's shoulder: the cloth's own points, not its bands', laid back among
            # theirs)
            nb_ = [set() for _ in range(len(Xr))]
            for f in F:
                for k_ in range(len(f)):
                    nb_[f[k_]].update((f[(k_ + 1) % len(f)], f[k_ - 1]))
            mine = ~np.asarray(band, dtype=bool)
            fixed = 0
            for _ in range(3):
                avg = np.array([Xr[list(n)].mean(0) if n else Xr[i] for i, n in enumerate(nb_)])
                off_ = np.linalg.norm(Xr - avg, axis=1)
                # (alone: far more off than its neighbours are — a fold's points are all off together)
                around = np.array([off_[list(n)].mean() if n else 0.0 for n in nb_])
                bad_ = mine & (off_ > 0.004) & (off_ > 2.5 * around) & np.array([len(n) >= 3 for n in nb_])
                if not bad_.any():
                    break
                fixed += int(bad_.sum())
                Xr[bad_] = avg[bad_]
            if fixed:
                print(f"  lone points laid back: {fixed}")
        if spec.get("calm_top") and not early:
            # (and again once finished: its edges' trims and the last push out of the body raised the shoulders' points
            # in dots again — the bands held)
            for _ in range(2):
                Xr, _, top_ = calm_top(spec, Xr, F, hold=np.asarray(band, dtype=bool))
                Xr = out_of_body(Xr, F, gap=0.0025, rounds=1, still=band, whole=top_)
        if spec.get("quilt") and not early:
            Xr = quilt(spec, Xr, F, np.asarray(band, dtype=bool))
        if os.environ.get("SEW_DUMP"):
            np.savez(os.environ["SEW_DUMP"] + "-final.npz", X=Xr, F=np.array([list(f) + [-1] * (4 - len(f)) for f in F]), band=band, P=P, TRI=TRI,
                     SL=np.asarray(SLEEVE[: len(Xr)], dtype=bool) if SLEEVE is not None else np.zeros(len(Xr), dtype=bool))
        # (plan 134: weighted as the skin under it in the A pose — the rest's nearest skin, the torso's alone, left the
        # cloth at the shoulders moving less than the skin, and the skin came through it in a pose)
        W = WA if os.environ.get("SEW_WEIGHTS") != "rest" else weights_rest(Xr)
        W = seam_blend(W, F, SLEEVE, int(os.environ.get("SEW_RINGS", spec.get("seam_rings", 2))))
        W = sleeveless(W, Xr, spec, F)
        if os.environ.get("SEW_DIAG"):
            aw = np.maximum(W[:, ARM["L"]].sum(1), W[:, ARM["R"]].sum(1))
            jumps = []
            for f in F:
                for k in range(len(f)):
                    i, j = f[k], f[(k + 1) % len(f)]
                    if abs(aw[i] - aw[j]) > 0.25:
                        jumps.append((abs(aw[i] - aw[j]), Xr[i].round(3), bool(SLEEVE[i]), bool(SLEEVE[j]), i >= n0, j >= n0))
            jumps.sort(key=lambda t: -t[0])
            print("DIAG9 arm-weight jumps over 0.25:", len(jumps))
            for t in jumps[:15]:
                print("DIAG9", t)
    if os.environ.get("SEW_DIAG"):
        inside_frac(Xr, P, "at rest (before clearing)")
        sel = np.where((np.abs(X[:, 0]) < 0.03) & (X[:, 2] > 1.42) & (X[:, 2] < 1.47) & (X[:, 1] < 0))[0][:4]
        for i in sel:
            top = np.argsort(-W[i])[:3]
            print("DIAG5", X[i].round(3), "->", Xr[i].round(3), [(JN[j], round(W[i, j], 2)) for j in top])
    if not os.environ.get("SEW_APOSE"):
        Xr = clear_skin(Xr)
        if os.environ.get("SEW_DUMP"):
            np.savez(os.environ["SEW_DUMP"] + "-clear.npz", X=Xr, SL=SLEEVE)
        if spec.get("hood"):
            Xr, F, W, SLEEVE = hood(spec, Xr, F, W, SLEEVE)
        if spec.get("front"):
            Xr, F, W, SLEEVE = coat_front(spec, Xr, F, W, SLEEVE)
        if spec.get("placket"):
            Xr, F, W, SLEEVE = placket(spec, Xr, F, W, SLEEVE)
        if spec.get("turtle"):
            Xr, F, W, SLEEVE = turtle_collar(spec, Xr, F, W, SLEEVE)
        if spec.get("zip"):
            Xr, F, W, SLEEVE = zip_line(spec, Xr, F, W, SLEEVE)
        if spec.get("chest_pockets"):
            Xr, F, W, SLEEVE = chest_pockets(spec, Xr, F, W, SLEEVE)
        if spec.get("bib"):
            Xr, F, W, SLEEVE = overall_bib(spec, Xr, F, W, SLEEVE)
        if spec.get("thigh_pockets"):
            Xr, F, W, SLEEVE = chest_pockets(spec, Xr, F, W, SLEEVE, thighs=True)
        if spec.get("fold_collar"):
            Xr, F, W, SLEEVE = fold_collar(spec, Xr, F, W, SLEEVE)
        if spec.get("cords"):
            Xr, F, W, SLEEVE = cords(spec, Xr, F, W, SLEEVE)
        if os.environ.get("SEW_DUMP"):
            np.savez(os.environ["SEW_DUMP"] + "-pieces.npz", X=Xr, F=np.array([list(f) + [-1] * (4 - len(f)) for f in F]))
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(Vector(p), i)
    kd.balance()
    nn = np.array([kd.find(Vector(x))[1] for x in Xr])
    # (the mesh, its UVs, codes, weights, shapes, on the wardrobe's own object)
    o = bpy.data.objects[f"wear-{name}"]
    old = o.data
    nm = bpy.data.meshes.new(f"wear-{name}")
    nm.from_pydata([tuple(map(float, p)) for p in Xr], [], [tuple(map(int, f)) for f in F])
    nm.update()
    for mat in old.materials:
        nm.materials.append(mat)
    uv = nm.uv_layers.new(name="UVMap")
    if spec.get("uv_faces"):
        FUV = uv_faces(Xr, [list(p.vertices) for p in nm.polygons], spec)
        for poly, uvs in zip(nm.polygons, FUV, strict=True):
            for k_, li in enumerate(poly.loop_indices):
                uv.data[li].uv = tuple(map(float, uvs[k_]))
    else:
        UV = uv_round(Xr, spec)
        for poly in nm.polygons:
            for li in poly.loop_indices:
                uv.data[li].uv = tuple(map(float, UV[nm.loops[li].vertex_index]))
    for an, src in (("_wear", WEAR), ("_neck", NECK)):
        if src is not None:
            a = nm.attributes.new(an, "FLOAT_VECTOR", "POINT")
            a.data.foreach_set("vector", src[nn].ravel())
    # (plan 134: how far each point stands off the skin under it, at rest — the game skins the skin's point and
    # keeps this distance off it, turned with it: skinned alone, a blend of two bones through a big turn pulls what
    # stands off the skin in, and at a raised arm the cloth sank into the body)
    # (each point tied to the skin it lies on — the torso's cloth to the trunk's skin, not an arm lying against it —
    # and given that skin's weights and shapes, so the point it's drawn off is that skin wherever it goes)
    trunk_tri = TRI[(np.maximum(armw["L"], armw["R"]) < 0.5)[TRI].all(1)]
    # (and a sleeve's to the arm's: its underside, lying against the side at rest, tied there tore the sleeve open
    # as the arm went up)
    # (wholly the arm's: a triangle shared with the armpit, mostly the trunk's, held a sleeve's underside to the side)
    arm_tri = TRI[(np.maximum(armw["L"], armw["R"]) >= 0.5)[TRI].all(1)]
    trees = {
        False: (BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in trunk_tri]), trunk_tri),
        True: (BVHTree.FromPolygons([tuple(map(float, p)) for p in P0], [tuple(map(int, t)) for t in arm_tri]), arm_tri),
    }
    OFF = np.zeros_like(Xr)
    ANC = np.zeros((len(Xr), 3), dtype=int)
    BAR = np.zeros((len(Xr), 3))
    # (plan 134, "é só para o tecido seguir normal": each point follows the skin that was under it with the arms out
    # — the A pose, where the arm and the side are apart — the body's whole skin, one surface: across the armpit
    # that skin stretches without tearing, and the cloth over it with it. Tied by kind at rest instead — a sleeve to
    # the arm, the torso to the trunk — the cloth tore between them as the arm went up)
    XA = globals().get("XA_LAST")
    PAp = globals().get("PA_LAST")
    a_tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in PAp], [tuple(map(int, t)) for t in TRI]) if XA is not None and PAp is not None and os.environ.get("SEW_ANCHOR_A") else None
    nA = len(XA) if a_tree is not None else 0
    for i, x in enumerate(Xr):
        if i < nA:
            _, _, fi, _ = a_tree.find_nearest(Vector(tuple(map(float, XA[i]))))
            t = TRI[fi]
            A, B, C = P0[t[0]], P0[t[1]], P0[t[2]]
            nrm_ = np.cross(B - A, C - A)
            nrm_ /= max(np.linalg.norm(nrm_), 1e-12)
            loc = x - nrm_ * ((x - A) @ nrm_)
        else:
            arm_pt = bool(SLEEVE[i]) if SLEEVE is not None and i < len(SLEEVE) else True
            tr, tl = trees[arm_pt]
            loc, _, fi, _ = tr.find_nearest(Vector(tuple(map(float, x))))
            # (below the chest only: from the shoulders a level ray ran on to the neck, and tied there those points
            # stayed with it as the arm went up, in spikes)
            if spec.get("straight") and not arm_pt and x[2] < hips_j[2] + spec.get("straight_to", 0.42) - 0.1:
                # (a straight top's: the skin straight in toward the body's middle — over the waist's bridged hollow
                # the nearest was the hip's bulge or the ribs by the armpit, and tied to the thigh and the shoulder at
                # once, under a raised arm the waist's cloth folded over itself)
                dv = np.array([hips_j[0] - x[0], hips_j[1] - x[1], 0.0])
                if np.linalg.norm(dv) > 1e-6:
                    dv /= np.linalg.norm(dv)
                    hit = tr.ray_cast(Vector(tuple(map(float, x))), Vector(tuple(map(float, dv))), 0.15)
                    if hit[0] is not None:
                        loc, fi = hit[0], hit[2]
            if loc is None:
                tr, tl = trees[True]
                loc, _, fi, _ = tr.find_nearest(Vector(tuple(map(float, x))))
            t = tl[fi]
            A, B, C = P0[t[0]], P0[t[1]], P0[t[2]]
        v0, v1, v2 = B - A, C - A, np.array(loc) - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        bv = (d11 * d20 - d01 * d21) / den if abs(den) > 1e-14 else 0.0
        bw = (d00 * d21 - d01 * d20) / den if abs(den) > 1e-14 else 0.0
        ANC[i] = t
        BAR[i] = np.clip([1 - bv - bw, bv, bw], 0, 1)
        BAR[i] /= max(BAR[i].sum(), 1e-9)
        OFF[i] = x - (BAR[i][:, None] * P0[t]).sum(0)
    if not os.environ.get("SEW_W_OLD"):
        W = (BAR[:, :, None] * BW[ANC]).sum(1)
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        if SLEEVE is not None and spec.get("kind") != "bottom" and not os.environ.get("SEW_NO_SEAM"):
            # (eased across the armhole's seam: cut sharp there, a raised arm stretched the cloth between across the
            # inside of the body, and the side showed a slit of skin)
            W = seam_blend(W, F, SLEEVE, int(os.environ.get("SEW_RINGS", spec.get("seam_rings", 6))))
        if spec.get("skirt_hips", 0) and (spec.get("kind") != "bottom" or spec.get("skirt")):
            # (a skirt hangs from the hips: below them its cloth follows the hips and both thighs together, the
            # legs pushing it on the live cloth — skinned to each thigh, a thigh raised to kneel or run tore the cloth
            # between the legs into shards)
            hz = (joint("thighL")[2] + joint("thighR")[2]) / 2
            sk = smooth(hz + 0.02, hz - 0.14, Xr[:, 2]) * spec["skirt_hips"]
            if SLEEVE is not None:
                sk = sk * ~np.asarray(SLEEVE[: len(Xr)], dtype=bool)
            # (each side its own thigh, blended smoothly across the middle — the front over a raised knee goes up with
            # it — and a share the hips': the hips' and both thighs' alike, the knees came through it)
            side = smooth(-0.07, 0.07, Xr[:, 0])
            # (the hips' share at the back only, under the seat: in front, a quarter the hips' drew the cloth down under
            # the raised thigh and the knee came through it)
            yc = float(np.median(Xr[sk > 0.5, 1])) if (sk > 0.5).any() else 0.0
            hp = spec.get("skirt_hip_share", 0.25) * smooth(yc - 0.03, yc + 0.06, Xr[:, 1])
            if "skirt_hip_hem" in spec:
                # (`skirt_hip_hem`: more the hips' going down to the hem, all round — a long skirt tied wholly to each
                # thigh went out level from a raised knee as a plate, and parted at the back of its hem in a notch)
                zl_ = float(Xr[:, 2].min())
                down_ = smooth(hz - 0.1, zl_, Xr[:, 2])
                hp = hp + (spec["skirt_hip_hem"] - hp) * down_
            tgt = np.zeros((len(Xr), len(JN)))
            tgt[:, JN.index("hips")] = hp
            tgt[:, JN.index("thighL")] = (1 - hp) * side
            tgt[:, JN.index("thighR")] = (1 - hp) * (1 - side)
            if spec.get("skirt_shin"):
                # (`skirt_shin`: below the knees each side its shin's — tied to the thigh past the knee, a long skirt
                # went out level from a raised knee as a plate; to the hips, the knee came through it; the shin, near
                # upright sitting or kneeling, carries it down as it would hang)
                kz_ = (joint("kneeL")[2] + joint("kneeR")[2]) / 2
                # (eased over 24 cm round the knee: over 14 the cloth opened in a slit at a raised knee, kneeling)
                sh_ = smooth(kz_ + 0.1, kz_ - 0.14, Xr[:, 2]) * spec["skirt_shin"]
                tg2 = np.zeros((len(Xr), len(JN)))
                tg2[:, JN.index("hips")] = hp * 0.5
                tg2[:, JN.index("kneeL")] = (1 - hp * 0.5) * side
                tg2[:, JN.index("kneeR")] = (1 - hp * 0.5) * (1 - side)
                tgt = tgt * (1 - sh_[:, None]) + tg2 * sh_[:, None]
            W = W * (1 - sk[:, None]) + sk[:, None] * tgt
            W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        W = sleeveless(W, Xr, spec, F)
        if spec.get("torso_ease") and not os.environ.get("SEW_TORSO_NOEASE"):
            # (a loose top's torso cloth eased all over: its points tied to skin a few centimetres in, where the
            # skin's weights turn quickly — the waist's side the thigh's and the shoulder's at once on the woman — a
            # raised arm and a leg let hang folded it over itself between them)
            torso_ = ~np.asarray(SLEEVE[: len(W)], dtype=bool)
            nb_ = [set() for _ in range(len(W))]
            for f in F:
                f = [int(i) for i in f if 0 <= int(i) < len(W)]
                for k_ in range(len(f)):
                    nb_[f[k_]].update((f[(k_ + 1) % len(f)], f[k_ - 1]))
            idx_ = [i for i in np.where(torso_)[0] if nb_[i]]
            nbl_ = {i: [j for j in nb_[i] if torso_[j]] or list(nb_[i]) for i in idx_}
            for _ in range(int(spec["torso_ease"])):
                Wn = W.copy()
                for i in idx_:
                    Wn[i] = 0.5 * W[i] + 0.5 * W[nbl_[i]].mean(0)
                W = Wn
            W = band_as_edge(W)
        if spec.get("pit_ease") and spec.get("armhole") is None and not os.environ.get("SEW_PIT_NOEASE"):
            # (a sleeved top's weights eased round the armpits too: under a raised arm, points tied to either side of
            # the crease turned over in light flecks)
            W = band_as_edge(pit_ease(W, Xr, F, int(spec["pit_ease"])))
        if spec.get("kind") != "bottom" and os.environ.get("SEW_BINARY_ARM"):
            # (each point the arm's or the trunk's, never between: a point blended between two bones turned far apart
            # is drawn in toward the joint — at a raised arm, into the body, and the band across the armpit fell in
            # as a slit. Whole to one side or the other, that band spans the armpit straight, outside it)
            armj = [j for j, n_ in enumerate(JN) if any(j in ARM[S_] for S_ in "LR")]
            rest_j = [j for j in range(len(JN)) if j not in armj]
            aw = W[:, armj].sum(1)
            W = W.copy()
            W[np.ix_(aw >= 0.5, rest_j)] = 0
            W[np.ix_(aw < 0.5, armj)] = 0
            W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    a = nm.attributes.new("_off", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", OFF.astype(np.float32).ravel())
    for p in nm.polygons:
        p.use_smooth = True
    if o.data.shape_keys:
        o.shape_key_clear()
    o.data = nm
    o.vertex_groups.clear()
    for n in JN:
        o.vertex_groups.new(name=n)
    for vi in range(len(Xr)):
        top = np.argsort(-W[vi])[:4]
        for j in top:
            if W[vi, j] > 1e-4:
                o.vertex_groups[JN[j]].add([vi], float(W[vi, j]), "REPLACE")
    o.shape_key_add(name="Basis")
    for kn, Dk in KEYS.items():
        dn = Dk[nn] if os.environ.get("SEW_W_OLD") else (BAR[:, :, None] * Dk[ANC]).sum(1)
        if kn.startswith("cShoulder") and spec.get("kind") != "bottom" and SLEEVE is not None and os.environ.get("SEW_SLIDE"):
            # (plan 134, beside photographs of arms raised in a tee: the sleeve slides down the arm toward the
            # shoulder, its underside folding over the armpit, and that side of the tee rides up — along the arm, so
            # it holds in any raised pose, not only the one it was made in)
            S = kn[-1]
            sx = 1 if S == "L" else -1
            ax = (el[S] - sh[S]) / np.linalg.norm(el[S] - sh[S])
            t = (Xr - sh[S]) @ ax
            side = np.sign(Xr[:, 0]) == sx
            slv = np.array([bool(SLEEVE[i]) if i < len(SLEEVE) else False for i in range(len(Xr))]) & side
            slide = spec.get("raise_slide", 0.055) * smooth(-0.01, 0.1, t)
            dn = dn - np.outer(slide * slv, ax)
            # (the side: drawn up toward the armpit, the most under it, less toward the middle and the hem's far side)
            lat = smooth(0.02, 0.14, np.abs(Xr[:, 0]))
            rise = spec.get("raise_hem", 0.04) * lat * smooth(sh[S][2] + 0.02, sh[S][2] - 0.25, Xr[:, 2])
            dn = dn + np.outer(rise * (~slv) * side, [0.0, 0.0, 1.0])
        if kn.startswith("cShoulder") and spec.get("armhole") is not None and not os.environ.get("SEW_PIT_KEYS"):
            # (sleeveless: the skin's armpit corrective is for skin that follows the arm — on the torso's cloth, taken
            # from either side of the crease, it tore the armhole's edge in a notch. Kept as the arm's share is,
            # eased along the cloth, each band as its edge)
            dn = dn * pit_share(Xr, spec, kn[-1])[:, None]
            dn = band_as_edge(pit_ease(dn, Xr, F, int(os.environ.get("SEW_PIT_EASE", 30))))
        if np.linalg.norm(dn, axis=1).max() < 0.004:
            continue
        kb = o.shape_key_add(name=kn)
        kb.data.foreach_set("co", (Xr + dn).ravel())
        kb.value = 0.0
    # (the shoulders' own: wrapped to the skin in the body's pose — the simulated one, SEW_RAISE, made in one pose,
    # tore the cloth in the game's others)
    # (by default none of its own: drawn off the skin by its `_off` in the game, the body's own, carried over in
    # KEYS, is the cloth's too)
    if spec.get("kind") != "bottom" and not os.environ.get("SEW_APOSE") and (os.environ.get("SEW_RAISE") or os.environ.get("SEW_WRAP")):
        for S in "LR":
            dk = raised(spec, S, Xr, F, W, band) if os.environ.get("SEW_RAISE") else wrapped(S, Xr, F, W)
            if dk is not None:
                if o.data.shape_keys and o.data.shape_keys.key_blocks.get(f"cShoulder{S}"):
                    o.shape_key_remove(o.data.shape_keys.key_blocks[f"cShoulder{S}"])
                kb = o.shape_key_add(name=f"cShoulder{S}")
                kb.data.foreach_set("co", (Xr + dk).ravel())
                kb.value = 0.0
    global XR_LAST
    XR_LAST = Xr.copy()
    o["fabric"] = spec["fabric"]
    o["sewn"] = 1
    if not os.environ.get("SEW_APOSE"):
        # (the skin it hides, as the glTF's places in mm — x, z, -y — for the game to drop those of the body's
        # points standing there)
        H = P0[hidden_skin(Xr, F, spec=spec) | (np.linalg.norm(P - P0, axis=1) > 0.002)]
        q = np.round(np.column_stack([H[:, 0], H[:, 2], -H[:, 1]]) * 1000).astype("<i2")
        o["hides"] = base64.b64encode(q.tobytes()).decode()
        # (and how far in the skin under it is drawn: x, z, -y in mm, then the depth in hundredths of a mm)
        # (`tuck_rings`: eased in over fewer rings where a lapel covers the opening's edge — over four, a man's chest
        # under a blazer's lapel was barely in, and kneeling it came through in spots)
        amt = tucked_skin(Xr, F, depth=float(os.environ.get("SEW_TUCK", spec.get("tuck", 0.007))), rings=int(os.environ.get("SEW_TUCK_RINGS", spec.get("tuck_rings", 4))))
        k = np.where(amt > 0)[0]
        T = P0[k]
        q = np.column_stack([np.round(np.column_stack([T[:, 0], T[:, 2], -T[:, 1]]) * 1000), np.round(amt[k] * 1e5)])
        o["tucks"] = base64.b64encode(q.astype("<i2").tobytes()).decode()
        if spec.get("kind") != "bottom" and not os.environ.get("SEW_NO_LIFTS") and not spec.get("no_lifts"):
            # (the skin under it round each armpit — the side, the armpit, the inside of the upper arm — not drawn
            # in the game while that arm is raised: stretched across there, the cloth cut inside the body and the
            # skin showed through it; with it gone the cloth shows. x, z, -y in mm, the side 1 L / 2 R)
            lk = lifted_skin(Xr, F, spec)
            T = P0[lk[:, 0]]
            q = np.column_stack([np.round(np.column_stack([T[:, 0], T[:, 2], -T[:, 1]]) * 1000), lk[:, 1], np.zeros(len(lk))])
            o["lifts"] = base64.b64encode(q.astype("<i2").tobytes()).decode()
    if spec.get("live") and globals().get("CLOTH_MAIN") is not None:
        write_cloth(name, spec, Xr, W, SLEEVE, o)
    print(f"  {name}: {len(Xr)} vertices, {sum(len(f) - 2 for f in F)} triangles")
    if spec.get("tie"):
        tie_piece(spec, name, Xr, F, W)
    return o


# (a garment's pieces of their own, exported beside it: a shirt's tie, in the top's second colour)
EXTRA = {}


def tie_piece(spec, name, Xr, F, W):
    """(plan 134 phase 2) A tie: its knot under the collar's points, its blade down over the placket and its buttons
    to the belt, wider down to its point — a flat closed tube laid on the shirt as it hangs, each point weighted as the
    shirt under it; on the wardrobe's own tie object (`wear-NAME-tie`), drawn in the top's second colour."""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in Xr], [tuple(map(int, f)) for f in F])
    # (its knot set in the collar's gap: from the band's top in front down a hand's breadth)
    # (from the shirt's own front at the neck — the placket's top under the collar's points: by the cut's numbers the
    # knot stood up over the collar in front of the throat)
    fr = Xr[(np.abs(Xr[:, 0]) < 0.012) & (Xr[:, 1] < neck_j[1] - 0.02) & (Xr[:, 2] < neck_j[2])]
    z_top = (fr[:, 2].max() if len(fr) else neck_j[2] - spec["neck"] - spec["scoop"]) - 0.006
    if os.environ.get("SEW_TIE_DIAG") and len(fr):
        top3 = fr[np.argsort(-fr[:, 2])[:4]]
        print("TIE z_top %.3f neck_j %s cut %.3f top pts %s" % (z_top, np.round(neck_j, 3), neck_j[2] - spec["neck"] - spec["scoop"], np.round(top3, 3).tolist()))
    knot = spec.get("tie_knot", 0.045)
    z_tip = hips_j[2] + spec.get("tie_end", 0.05)
    zs = np.r_[np.linspace(z_top, z_top - knot, 6), np.linspace(z_top - knot - 0.006, z_tip, 34)[:]]
    rows_c, rows_n = [], []
    for z in zs:
        hit = tree.ray_cast(Vector((0.0, -0.6, float(z))), Vector((0.0, 1.0, 0.0)), 1.5)
        # (the shirt's front only: through the collar's gap a ray went on to the band behind the neck, and the knot's
        # top was drawn in there)
        if hit[0] is None or hit[0][1] > neck_j[1] - 0.03:
            rows_c.append(None)
            rows_n.append(None)
            continue
        n = np.array(hit[1])
        if n[1] > 0:
            n = -n
        rows_c.append(np.array(hit[0]))
        rows_n.append(n)
    ok_ = [k_ for k_, c_ in enumerate(rows_c) if c_ is not None]
    if not ok_:
        return
    for k_ in range(len(rows_c)):
        if rows_c[k_] is None:
            j_ = min(ok_, key=lambda q: abs(q - k_))
            rows_c[k_] = np.array([rows_c[j_][0], rows_c[j_][1] + 0.004 * (j_ - k_), zs[k_]])
            rows_n[k_] = rows_n[j_]
    if len(rows_c) < 8:
        return
    C = np.array(rows_c)
    N = np.array(rows_n)
    # (it hangs: no deeper than the front-most of the shirt a little above it — over the buttons, not into the
    # hollows between them; its line smoothed)
    for k_ in range(1, len(C)):
        C[k_, 1] = min(C[k_, 1], C[k_ - 1, 1] + 0.012 * (C[k_ - 1, 2] - C[k_, 2]) / 0.02)
    for _ in range(3):
        C[1:-1] = (C[:-2] + 2 * C[1:-1] + C[2:]) / 4
        N[1:-1] = (N[:-2] + 2 * N[1:-1] + N[2:]) / 4
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    rings = []
    L = len(C)
    nk = sum(1 for z in zs[: len(C)] if z >= z_top - knot)
    for k_ in range(L):
        z = C[k_, 2]
        if k_ < nk:
            t = k_ / max(1, nk - 1)
            # (the knot: a wedge, wide and thick at the top under the collar's points, narrower down to the blade)
            w, th, off = 0.046 - 0.018 * t, 0.018 - 0.008 * t, 0.008
        else:
            t = (z_top - knot - z) / max(1e-6, z_top - knot - z_tip)
            # (narrow out of the knot, widening down to its point)
            w = 0.026 + 0.054 * min(1.0, t / 0.85) ** 0.8
            # (its point: the last few centimetres drawn in)
            w *= float(np.clip((z - z_tip) / 0.045, 0.06, 1.0))
            th, off = 0.004, 0.0085
            if k_ == nk:
                # (pinched where it leaves the knot: the knot reads as its own wedge over the blade)
                w, th, off = 0.02, 0.003, 0.006
        n = N[k_]
        xv = np.array([1.0, 0, 0]) - n * n[0]
        xv /= np.linalg.norm(xv)
        c = C[k_] + n * (off + th / 2)
        ring = []
        for a in np.linspace(0, 2 * math.pi, 16, endpoint=False):
            cx_, cy_ = math.cos(a), math.sin(a)
            # (flat, its edges rounded: a rounded box, not an ellipse)
            fx = math.copysign(abs(cx_) ** 0.35, cx_)
            fy = math.copysign(abs(cy_) ** 0.35, cy_)
            ring.append(c + xv * fx * w / 2 + n * fy * th / 2)
        rings.append(ring)
    V_, F_ = tube_mesh(np.array(rings), cap=True)
    # (its ends closed both ways round: drawn one-sided, a cap wound the other way showed a hole in the knot's top)
    nside = (len(rings) - 1) * len(rings[0])
    F_ = list(F_) + [tuple(reversed(f)) for f in F_[nside:]]
    V_ = np.array(V_)
    src = nearest_of(V_, Xr)
    Wt = W[src]
    o = bpy.data.objects.get(f"wear-{name}-tie")
    if o is None:
        return
    old = o.data
    nm = bpy.data.meshes.new(f"wear-{name}-tie")
    nm.from_pydata([tuple(map(float, p)) for p in V_], [], [tuple(map(int, f)) for f in F_])
    nm.update()
    for p_ in nm.polygons:
        p_.use_smooth = True
    for mat in old.materials:
        nm.materials.append(mat)
    if o.data.shape_keys:
        o.shape_key_clear()
    o.data = nm
    o.vertex_groups.clear()
    for n_ in JN:
        o.vertex_groups.new(name=n_)
    for vi in range(len(V_)):
        for j in np.argsort(-Wt[vi])[:4]:
            if Wt[vi, j] > 1e-4:
                o.vertex_groups[JN[j]].add([vi], float(Wt[vi, j]), "REPLACE")
    EXTRA.setdefault(name, []).append(o)
    print(f"  tie: {len(V_)} points")


def export(name, o):
    coll = bpy.data.collections.new(f"s-{name}")
    bpy.context.scene.collection.children.link(coll)
    coll.objects.link(rig)
    coll.objects.link(o)
    for x in EXTRA.get(name, []):
        coll.objects.link(x)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, use_active_collection=True, export_format="GLB", export_yup=True, export_skins=True,
        export_animations=False, export_morph=True, export_morph_normal=False, export_vertex_color="ACTIVE",
        export_image_format="AUTO", export_meshopt_compression_enable=True, export_apply=False,
        export_extras=True, export_attributes=True,
    )  # fmt: skip
    bpy.context.scene.collection.children.unlink(coll)
    print("wrote", path, f"{os.path.getsize(path) / 1e6:.2f} MB")


def stills(name, o):
    sc = bpy.context.scene
    if os.environ.get("SEW_DIAG"):
        dg = bpy.context.evaluated_depsgraph_get()
        bm_ = body.evaluated_get(dg).to_mesh()
        PB = np.array([v.co[:] for v in bm_.vertices])
        body.evaluated_get(dg).to_mesh_clear()
        gm = o.evaluated_get(dg).to_mesh()
        G = np.array([v.co[:] for v in gm.vertices])
        o.evaluated_get(dg).to_mesh_clear()
        tr = BVHTree.FromPolygons([tuple(map(float, p)) for p in PB], [tuple(map(int, t)) for t in TRI])
        ins = []
        for x in G:
            loc, nn, _, _ = tr.find_nearest(Vector(x))
            ins.append((x - np.array(loc)) @ np.array(nn))
        ins = np.array(ins)
        up = G[:, 2] > 1.4
        print("DIAG6 garment vs its rest points: max", np.abs(G - XR_LAST).max().round(4) if len(G) == len(XR_LAST) else "count differs", "keys", [(k.name, k.value) for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else None, "pose", [(pb.name, round(pb.matrix_basis.to_euler().y, 3)) for pb in rig.pose.bones if pb.matrix_basis != Matrix.Identity(4)][:5])
        print(f"DIAG2 garment verts {len(G)} inside {np.mean(ins < 0):.2f}, upper inside {np.mean(ins[up] < 0):.2f}; body moved vs PA? max {np.abs(PB - PA_LAST).max():.3f}")
    sc.render.engine = "BLENDER_WORKBENCH"
    shd = sc.display.shading
    shd.light = "STUDIO"
    shd.color_type = "OBJECT"
    shd.show_cavity = True
    shd.cavity_type = "BOTH"
    sc.render.resolution_x = sc.render.resolution_y = 640
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.color = (0.9, 0.88, 0.85)
    shd.background_type = "WORLD"
    keep = {o.name} if os.environ.get("SEW_NOBODY") else {"body", "eyes", o.name}
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            ob.hide_render = ob.name not in keep
    body.color = (0.82, 0.66, 0.55, 1)
    o.color = (0.75, 0.32, 0.18, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    low = SEWN.get(name, {}).get("kind") == "bottom"
    look = Vector((0, 0, float(hips_j[2] - (0.35 if low else -0.28))))
    os.makedirs(STILLS, exist_ok=True)
    for nm_, th in (("front", 0.0), ("threeq", 0.7), ("side", math.pi / 2), ("back", math.pi)):
        d = Vector((math.sin(th), -math.cos(th), 0.08)).normalized()
        cam.location = look + d * (2.4 if low else 1.6)
        cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(STILLS, f"{WHO}-{name}-{nm_}.png")
        bpy.ops.render.render(write_still=True)


def to_person(name, spec):
    """The person file's wear table told what was sewn (tools/art/life/glb_life.py): sewn, its cloth, a bottom's
    waist as cut."""
    import subprocess

    kv = ["sewn=true", f"fabric={spec['fabric']}"]
    if "vee" in spec:
        # (its V as sewn, for what's under it to be hidden by: the wear table's neck, scoop, vee in decimetres)
        # (a little wider than sewn: what's under shows a margin past the V's edge, its cut under the lapels)
        kv += [f"neck={spec['neck'] * 10:.2f}", f"scoop={spec['vee'][0] * 13:.2f}", f"vee={spec['vee'][1] * 14:.2f}"]
        # (and the V in metres off the neck's joint — depth, half width, the neckline's drop — for what shows in it)
        # (`cut_pad`: wider and lower than its spec — a lapelled coat's opening, cut late and its collar short of the
        # front, is more than its V, and a shirt under it cut to the V showed the skin in patches by the shoulders)
        cp_ = spec.get("cut_pad", (0.0, 0.0, 0.0))
        side_ = f",{spec['cut_side']:.3f}" if "cut_side" in spec else ""
        kv.append(f"cutVee=[{spec['vee'][0] + cp_[0]:.3f},{spec['vee'][1] + cp_[1]:.3f},{spec['neck'] + cp_[2]:.3f}{side_}]")
    if spec.get("kind") == "bottom":
        kv.append(f"cutTop={spec['_pin_z'] + 0.03:.4f}")
    else:
        # (a top's hem as cut, for its details: a hoodie's rib band, its pouch)
        kv.append(f"cutHem={hips_j[2] + spec['hem']:.4f}")
    person = os.path.join(os.path.dirname(OUT), f"person-{WHO}-bs.glb")
    if os.path.exists(person) and os.path.basename(OUT) == f"wear-{WHO}-bs":
        tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), "glb_life.py")
        subprocess.run(["python3", "-I", tool, person, name, *kv], check=True)


def drop_slivers(o, longest=0.03, ratio=15.0, near=0.22):
    """(plan 134 phase 5) A hood's needles gone: where its tube's ends meet the neckline, faces 4-6 cm long and a
    millimetre or two wide stood out of the cloth behind the neck as sticks. Faces only — the points stay, so every
    point's attributes (its live cloth's place) keep their order. Only round the neck (`near` of its joint): all over,
    it cut 30 holes in a hoodie's sides and hem (plan 136)."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(o.data)
    bad = []
    nk_ = Vector(tuple(map(float, neck_j)))
    for f in bm.faces:
        if (f.calc_center_median() - nk_).length > near:
            continue
        e = max(ed.calc_length() for ed in f.edges)
        if e > longest and f.calc_area() * (2.0 if len(f.verts) == 3 else 1.0) / e < e / ratio:
            bad.append(f)
    if bad:
        bmesh.ops.delete(bm, geom=bad, context="FACES_ONLY")
        bm.to_mesh(o.data)
        o.data.update()
    bm.free()
    print(f"  slivers dropped: {len(bad)}")


for g in WANT:
    if "hem_thigh" in SEWN[g]:
        # (tucked: its hem off the thighs' joints, as a bottom's waistband is — as `hem` off the hips for the rest)
        SEWN[g]["hem"] = float(joint("thighL")[2] + SEWN[g]["hem_thigh"] - hips_j[2])
        print(f"  {g}: hem {SEWN[g]['hem']:.3f} off the hips (tucked)")
    if os.environ.get("SEW_SPEC"):
        # (a trial: spec keys overridden from JSON, this run only)
        import json as _json
        SEWN[g].update(_json.loads(os.environ["SEW_SPEC"]))
    ob = build(g, SEWN[g])
    if SEWN[g].get("hood"):
        drop_slivers(ob)
    export(g, ob)
    to_person(g, SEWN[g])
    if STILLS:
        stills(g, ob)
sys.stdout.flush()
