# Plan 149 phase 8 — stills of the built creatures, read back from their .glb (the round trip checked too): a sheet
# a creature, its clips' key poses in a grid (each on a disc at its origin, the ground), lit like day.
#   blender -b --factory-startup -P tools/art/creatures/contact.py -- [--only hollow] [--out DIR] [--view three|side|front]
import bpy
import math
import os
import sys

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
GLB = os.path.join(ROOT, "apps/client/public/life/creatures")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUTDIR = arg("--out", os.path.join(ROOT, "design/screens/creatures"))
NAMES = (arg("--only") or "hollow,moth,drowned").split(",")
VIEW = arg("--view", "three")
SHEET = [
    [("idle", 0.0), ("idle", 0.56), ("move", 0.0), ("move", 0.25), ("move", 0.5)],
    [("strike", 0.0), ("strike", 0.3), ("strike", 0.46), ("strike", 0.62), ("recoil", 0.2)],
    [("die", 0.1), ("die", 0.4), ("die", 0.6), ("die", 0.8), ("die", 1.0)],
]
CLIPS = ["idle", "move", "strike", "recoil", "die", "crouch", "lunge"]
# (--sheet crouch:0.5,crouch:1,lunge:0.5 — one row of the poses asked for)
if arg("--sheet"):
    SHEET = [[(q.split(":")[0], float(q.split(":")[1])) for q in arg("--sheet").split(",")]]
# (--close: one still, close on its top half, front three-quarter — the face, the hands, the paint)
CLOSE = "--close" in argv
if CLOSE:
    SHEET = [[("idle", float(arg("--at", "0")))]]


def posed_copy(arm, mesh, act, frac, name):
    arm.animation_data_create()
    arm.data.pose_position = "POSE"
    arm.animation_data.action = act
    if act.slots:
        arm.animation_data.action_slot = act.slots[0]
    f0, f1 = act.frame_range
    f = f0 + (f1 - f0) * frac
    bpy.context.scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(mesh.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o = bpy.data.objects.new(name, me)
    o.matrix_world = mesh.matrix_world.copy()
    bpy.context.scene.collection.objects.link(o)
    return o


def look_materials(me):
    """The vertex colours as the base colour (the glow kept its own)."""
    col = me.color_attributes[0].name if me.color_attributes else None
    for i, m in enumerate(me.materials):
        if m is None or m.name.startswith("glow"):
            continue
        nm = bpy.data.materials.new(m.name + "_look")
        nt = nm.node_tree
        b = nt.nodes["Principled BSDF"]
        b.inputs["Roughness"].default_value = 0.8
        if col:
            a = nt.nodes.new("ShaderNodeAttribute")
            a.attribute_name = col
            nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
        me.materials[i] = nm


def sheet(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, f"{name}.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    acts = {}
    for a in bpy.data.actions:
        for c in CLIPS:
            if a.name == c or a.name.endswith("|" + c) or a.name.startswith(c + "_") or a.name.split(".")[0] == c:
                acts.setdefault(c, a)
    print(f"[contact] {name}: actions {sorted(acts)} of {[a.name for a in bpy.data.actions]}")
    ad = arm.animation_data
    if ad:
        for t in list(ad.nla_tracks):
            ad.nla_tracks.remove(t)
    H = max(v.co.z for v in mesh.data.vertices) * 1.02
    az = {"three": 35, "side": 90, "front": 0}[VIEW]
    a = math.radians(az)
    view = Vector((math.cos(a), math.sin(a), 0))
    right = Vector((-view.y, view.x, 0))
    cw, rh = H * 1.05, H * 1.15
    disc_m = bpy.data.materials.new("ground")
    disc_m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.55, 0.57, 0.6, 1)
    made = []
    for r, row in enumerate(SHEET):
        for c, (clip, frac) in enumerate(row):
            if clip not in acts:
                continue
            o = posed_copy(arm, mesh, acts[clip], frac, f"{clip}{frac}")
            look_materials(o.data)
            off = right * (c * cw) + Vector((0, 0, -r * rh))
            o.location = off
            bpy.ops.mesh.primitive_circle_add(vertices=32, radius=H * 0.22, fill_type="NGON", location=off)
            d = bpy.context.object
            d.data.materials.append(disc_m)
            made.append(o)
    arm.hide_render = True
    mesh.hide_render = True
    # camera: orthographic, a little above, framing the grid
    cam_d = bpy.data.cameras.new("cam")
    cam_d.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    elev = math.radians(8)
    mid = right * (2 * cw) + Vector((0, 0, -rh + H * 0.5))
    d = (view * math.cos(elev) + Vector((0, 0, math.sin(elev)))).normalized()
    cam.location = mid + d * 30
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    W, Hh = 5 * cw, 3 * rh
    cam_d.ortho_scale = max(W, Hh * 1.3) * 1.04
    if CLOSE:
        top = float(arg("--top", "0.55"))
        mid = Vector((0, 0, H * (1 - top / 2)))
        cam.location = mid + d * 30
        W, Hh = H * top * 0.75, H * top
        cam_d.ortho_scale = Hh * 1.05
    sc.camera = cam
    sc.render.resolution_x = 1500
    sc.render.resolution_y = int(1500 * Hh / W * 1.0)
    if CLOSE:
        sc.render.resolution_x, sc.render.resolution_y = 900, 1200
    sc.render.engine = "BLENDER_EEVEE"
    sc.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("w")
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.46, 0.52, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    sc.world = w
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.2
    so = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), math.radians(10), math.radians(az + 40))
    os.makedirs(OUTDIR, exist_ok=True)
    sc.render.filepath = os.path.join(OUTDIR, f"{name}-{VIEW}{'-close' if CLOSE else ''}.png")
    bpy.ops.render.render(write_still=True)
    print("wrote", sc.render.filepath)


for n in NAMES:
    sheet(n)
