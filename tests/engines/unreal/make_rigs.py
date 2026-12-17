"""Makes the harder models for the Unreal test, and writes what every model looks like in Blender. Run by unreal.mjs."""
import json
import math
import os
import sys

import bpy

sys.dont_write_bytecode = True                              # so that a test run leaves no new files here
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from make_models import FIN, NOSE, OUT, add_mesh, describe, give_uvs, main, material  # noqa: E402

CLIPS = {"Idle": ((0.1, 0, 0), 25), "Walk": ((0.6, 0.3, -0.4), 37)}


def start(unit=1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.scale_length = unit
    bpy.context.scene.render.fps = 24


def save(name):
    bpy.context.view_layer.update()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"))


def add_map(obj, name, size, to):
    """A normal map with rows of bumps, or an even grey roughness picture."""
    mat = obj.data.materials[0]
    nodes, links, shader = mat.node_tree.nodes, mat.node_tree.links, mat.node_tree.nodes["Principled BSDF"]
    image = bpy.data.images.new(name, size, size)
    image.colorspace_settings.name = "Non-Color"            # before the pixels, because changing it later empties the image
    pixels = []
    for i in range(size * size):
        x, y = 0.5 * math.sin(i % size * 0.8), 0.35 * math.sin(i // size * 0.5)
        pixels += [x / 2 + 0.5, y / 2 + 0.5, math.sqrt(1 - x * x - y * y) / 2 + 0.5, 1] if to == "Normal" else [0.3, 0.3, 0.3, 1]
    image.pixels = pixels
    image.pack()
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    out = node.outputs["Color"]
    if to == "Normal":
        turn = nodes.new("ShaderNodeNormalMap")
        links.new(out, turn.inputs["Color"])
        out = turn.outputs["Normal"]
    links.new(out, shader.inputs[to])


def add_rig(name, k, two_tops=False):
    """A rig with two bones, and a third one at the top level if asked."""
    data = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bone, head, tail, parent in (
        ("root", (0, 0, 0), (0, 0, 0.4), None),
        ("top", (0, 0, 0.4), (0.2, -0.3, 1), "root"),
        ("aim", (0.2, -0.3, 1), (0.2, -0.3, 1.2), None),
    )[: 3 if two_tops else 2]:
        made = data.edit_bones.new(bone)
        made.head, made.tail = [c * k for c in head], [c * k for c in tail]
        made.parent = data.edit_bones[parent] if parent else None
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def add_skin(name, points, rig, k, weights, levels=0):
    obj = add_mesh(name, [[c * k for c in p] for p in points], (0, 0, 0))
    give_uvs(obj)
    for bone, corners in weights.items():
        obj.vertex_groups.new(name=bone).add(corners, 1, "REPLACE")
    obj.parent = rig
    if levels:                                              # before the armature, because engines cannot do it after
        obj.modifiers.new("Subdivision", "SUBSURF").levels = levels
    obj.modifiers.new("Armature", "ARMATURE").object = rig
    return obj


def animate(rig, k, mover="root"):
    for name, (angle, end) in CLIPS.items():
        action = bpy.data.actions.new(f"{name}" if rig.name != "Rig_B" else f"{name}_B")
        action.use_fake_user = True
        (rig.animation_data or rig.animation_data_create()).action = action
        for frame, amount in ((1, 0), (13, 1), (end, 0)):
            for bone, share in (("top", 1), ("root", 0.5)):
                pose = rig.pose.bones[bone]
                pose.rotation_mode = "XYZ"
                pose.rotation_euler = [a * amount * share for a in angle]
                pose.keyframe_insert("rotation_euler", frame=frame)
            pose = rig.pose.bones[mover]                    # a bone that also moves, so a wrong scale shows
            pose.location = (0.1 * k * amount, 0.2 * k * amount, 0)
            pose.keyframe_insert("location", frame=frame)


def make_rigs():
    # A room in centimetres without a skeleton: sharp rims, a curve, instances, and every kind of picture.
    start(0.01)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=40, depth=120, location=(200, 100, 60))
    barrel = bpy.context.object
    barrel.name = "SM_Barrel"
    for face in barrel.data.polygons:
        face.use_smooth = True
    barrel.data.set_sharp_from_angle(angle=1.0)
    give_uvs(barrel)
    material(barrel, "T_Barrel", 32, packed=True)
    add_map(barrel, "T_Barrel_N", 32, "Normal")
    add_map(barrel, "T_Barrel_R", 32, "Roughness")
    group = bpy.data.collections.new("Fins")
    fin = add_mesh("SM_Fin", [[c * 100 for c in p] for p in FIN], (0, 0, 0))
    bpy.context.collection.objects.unlink(fin)
    group.objects.link(fin)
    for spot in ((-100, 0, 0), (-100, 150, 30)):
        copy = bpy.data.objects.new("Fins", None)
        copy.instance_type, copy.instance_collection, copy.location = "COLLECTION", group, spot
        bpy.context.collection.objects.link(copy)
    save("SM_Room")

    # A shape key, which Unreal calls a morph target.
    start()
    face = add_mesh("SM_Face", NOSE, (0, 0, 0))
    give_uvs(face)
    face.shape_key_add(name="Basis")
    face.shape_key_add(name="Smile").data[3].co = (0.2, 0, 1.5)
    face.data.shape_keys.key_blocks["Smile"].value = 0
    save("SM_Face")

    # Everything awkward at once: centimetres, a moved, turned and shrunk rig inside another object, two skins,
    # a shape key, a sword and a curve held by a bone.
    start(0.01)
    rig = add_rig("Rig", 100)
    body = add_skin("SK_Hard", NOSE, rig, 100, {"root": [0, 1, 2], "top": [3]}, levels=1)
    material(body, "T_Hard", 64, packed=True)
    add_map(body, "T_Hard_N", 64, "Normal")
    add_map(body, "T_Hard_R", 64, "Roughness")
    hat = add_skin("SK_Hat", [(x, y, z + 0.9) for x, y, z in FIN], rig, 100, {"top": [0, 1, 2, 3]})
    hat.shape_key_add(name="Basis")
    hat.shape_key_add(name="Tall").data[3].co = (0, 0, 150)
    hat.data.shape_keys.key_blocks["Tall"].value = 0
    sword = add_mesh("SM_Sword", [[c * 100 for c in p] for p in FIN], (0, 0, 0))
    line = bpy.data.curves.new("Rope", "CURVE")
    line.dimensions, line.bevel_depth, line.bevel_resolution, line.resolution_u = "3D", 3, 0, 1
    spline = line.splines.new("POLY")
    spline.points.add(1)
    spline.points[1].co = (0, 20, 50, 1)
    rope = bpy.data.objects.new("SM_Rope", line)
    bpy.context.collection.objects.link(rope)
    for held in (sword, rope):
        held.parent, held.parent_type, held.parent_bone = rig, "BONE", "top"
    animate(rig, 100)
    holder = bpy.data.objects.new("Holder", None)
    bpy.context.collection.objects.link(holder)
    holder.location, holder.rotation_euler = (50, 0, 0), (0, 0, 0.3)
    rig.parent, rig.location, rig.rotation_euler, rig.scale = holder, (100, 50, 20), (0, 0, 0.5), (0.5, 0.5, 0.5)
    save("SK_Hard")

    # Two top bones in a rig that has Blender's usual name, which makes Unreal drop bones. One bone has a fixed length.
    start()
    rig = add_rig("Armature", 1, two_tops=True)
    material(add_skin("SK_Tops", NOSE, rig, 1, {"root": [0, 1], "aim": [2], "top": [3]}), "T_Tops", 32, packed=True)
    animate(rig, 1, mover="aim")
    limit = rig.pose.bones["top"].constraints.new("LIMIT_DISTANCE")
    limit.target, limit.subtarget, limit.distance, limit.limit_mode = rig, "aim", 0.4, "LIMITDIST_INSIDE"
    save("SK_Tops")

    # The rig object itself moves, beside its bones.
    start()
    rig = add_rig("Armature", 1)
    material(add_skin("SK_Slide", NOSE, rig, 1, {"root": [0, 1, 2], "top": [3]}), "T_Slide", 32, packed=True)
    animate(rig, 1)
    for action in bpy.data.actions:
        rig.animation_data.action = action
        for frame, x in ((1, 0), (13, 0.7), (25, 0)):
            rig.location = (x, 0, 0)
            rig.keyframe_insert("location", frame=frame)
    save("SK_Slide")

    # A driver with a number in it. Ludic cannot resize that, so it must refuse.
    start()
    rig = add_rig("Rig", 1)
    material(add_skin("SK_Driver", NOSE, rig, 1, {"root": [0, 1, 2], "top": [3]}), "T_Driver", 32, packed=True)
    driver = rig.pose.bones["top"].driver_add("location", 0).driver
    driver.type, driver.expression = "SCRIPTED", "0.3 + 0 * frame"
    save("SK_Driver")


main()
make_rigs()
# A character with Blender's usual export settings, which the test must reject.
bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, "SK_Body.blend"))
bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, "Usual_Body.fbx"))
models = ["SM_Ship", "SM_Twins", "SM_Room", "SM_Face", "SK_Body", "SK_Hard", "SK_Tops", "SK_Slide"]
truth = {name: describe(name) for name in models}
with open(os.path.join(OUT, "truth.json"), "w", encoding="utf-8") as f:
    json.dump({"blender": bpy.app.version_string, "models": truth}, f)
