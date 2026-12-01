# Plan 137 phase 15 — a Mixamo clip (FBX, "Without Skin") to BVH for the pipeline: its armature's action, every frame,
# exported as it is (the rest its T-pose, every channel 0 at rest — retarget.py's assumption). Mixamo's bones keep
# their "mixamorig:" names (retarget.py MAPS["mixamo"]).
#
#   blender -b --factory-startup -P tools/art/anim/fbx2bvh.py -- in.fbx out.bvh
import sys

import bpy

a = sys.argv[sys.argv.index("--") + 1 :]
src, out = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False, ignore_leaf_bones=True)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
act = arm.animation_data.action if arm.animation_data else None
lo, hi = (int(act.frame_range[0]), int(act.frame_range[1])) if act else (1, 1)
sc = bpy.context.scene
fps = sc.render.fps / sc.render.fps_base
for o in sc.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_anim.bvh(filepath=out, frame_start=lo, frame_end=hi, global_scale=1.0, rotate_mode="NATIVE", root_transform_only=False)
print(f"wrote {out}: frames {lo}–{hi} at {fps:g} fps, {len(arm.data.bones)} bones")
