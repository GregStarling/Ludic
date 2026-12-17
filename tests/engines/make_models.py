"""Makes the test models and writes where every point should be. Run inside Blender by unity.mjs and unreal.mjs."""
import json
import os
import sys

import bpy

OUT = sys.argv[sys.argv.index("--") + 1]


def add_mesh(name, points, location):
    """A four-sided shape with no symmetry, so a turn or a mirror image always shows."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [(2, 1, 0), (3, 0, 1), (3, 1, 2), (3, 2, 0)])
    obj = bpy.data.objects.new(name, mesh)
    give_uvs(obj)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    return obj


def give_uvs(obj):
    """A different place for every corner, so a flipped or swapped UV shows."""
    layer = obj.data.uv_layers.active or obj.data.uv_layers.new()
    for i, spot in enumerate(layer.data):
        spot.uv = (0.05 + 0.07 * (i % 12), 0.1 + 0.05 * ((i * 5) % 12) + 0.003 * (i // 12))


def corners(graph):
    """Every triangle corner that is shown, in metres: place, normal and UV."""
    k = bpy.context.scene.unit_settings.scale_length
    found = []
    for instance in graph.object_instances:
        obj = instance.object
        if obj.type != "MESH" or not (instance.is_instance or obj.original.visible_get()):
            continue
        mesh = obj.to_mesh()
        mesh.calc_loop_triangles()
        turn = instance.matrix_world.to_3x3().inverted().transposed()
        uvs = mesh.uv_layers.active
        for tri in mesh.loop_triangles:
            for loop in tri.loops:
                place = instance.matrix_world @ mesh.vertices[mesh.loops[loop].vertex_index].co * k
                normal = (turn @ mesh.corner_normals[loop].vector).normalized()
                found.append([round(c, 6) for c in (*place, *normal, *(uvs.data[loop].uv if uvs else (0, 0)))])
        obj.to_mesh_clear()
    return found


def describe(name):
    """What Blender shows of a model: at rest, and at four moments of every animation."""
    bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, name + ".blend"))
    scene, k = bpy.context.scene, bpy.context.scene.unit_settings.scale_length
    rig = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    clips = {}
    for action in bpy.data.actions if rig else []:
        rig.animation_data.action = action
        start, end = (int(v) for v in action.frame_range)
        clips[action.name] = {"seconds": (end - start) / 24, "moments": {}}
        for frame in (start, 7, 13, end):
            scene.frame_set(frame)
            graph = bpy.context.evaluated_depsgraph_get()
            clips[action.name]["moments"][(frame - start) / 24] = {
                "points": [c[:3] for c in corners(graph)],
                "bones": {b.name: [c * k for c in (rig.matrix_world @ b.matrix).translation] for b in rig.pose.bones},
            }
    if rig:
        rig.data.pose_position = "REST"
    scene.frame_set(1)
    bpy.context.view_layer.update()
    return {
        "parts": parts(),
        "corners": corners(bpy.context.evaluated_depsgraph_get()),
        "bones": {b.name: [c * k for c in rig.matrix_world @ b.head_local] for b in rig.data.bones} if rig else {},
        "clips": clips,
    }


def parts():
    """Name, parent, material, texture width and volume of each object. The volume is negative when faces point inwards."""
    graph = bpy.context.evaluated_depsgraph_get()
    found = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.evaluated_get(graph).to_mesh()
        mesh.calc_loop_triangles()
        corners = [[obj.matrix_world @ mesh.vertices[i].co for i in t.vertices] for t in mesh.loop_triangles]
        images = [n.image for s in obj.material_slots for n in s.material.node_tree.nodes if n.type == "TEX_IMAGE"]
        found.append({
            "name": obj.name,
            # Blender puts a skinned mesh beside its rig in the file, not inside it.
            "parent": obj.parent.name if obj.parent and obj.parent.type != "ARMATURE" else "",
            "material": ", ".join(s.material.name for s in obj.material_slots),
            "texture": str(images[0].size[0]) if images else "",
            "volume": sum(a.dot(b.cross(c)) for a, b, c in corners) / 6,
        })
    return found


def material(obj, name, size, packed):
    image = bpy.data.images.new(name, size, size)
    image.pixels = [0.5, 0.2, 0.1, 1] * (size * size)
    if packed:
        image.pack()
    else:
        image.filepath_raw, image.file_format = os.path.join(OUT, name + ".png"), "PNG"
        image.save()
    mat = bpy.data.materials.new("M_" + name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    mat.node_tree.links.new(node.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    obj.data.materials.append(mat)


# The nose points along -Y, which is the front in Blender.
NOSE = [(0.3, 0.4, 0), (-0.3, 0.4, 0), (0, -0.8, 0), (0.2, 0, 1)]
FIN = [(0.5, 0, 0), (0, 0, 0), (0, -0.2, 0), (0, 0, 0.1)]


def main():
    # A model with rotated parts inside rotated parts, and a modifier that was not applied.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ship = add_mesh("SM_Ship", NOSE, (1.5, 0.5, 0.25))
    ship.rotation_euler = (0, 0, 0.4)
    fin = add_mesh("SM_Fin", FIN, (0.3, 0.1, 0.2))
    fin.parent, fin.rotation_euler = ship, (0.3, 0.5, 0.7)
    tip = add_mesh("SM_Tip", FIN, (0.5, 0, 0))
    tip.parent, tip.rotation_euler = fin, (1, 0, 0)
    fin.modifiers.new("Subdivision", "SUBSURF").levels = 2
    material(ship, "T_Ship", 64, packed=False)
    material(fin, "T_Fin", 128, packed=True)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "SM_Ship.blend"))

    # A rigged model with two animations.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    body = add_mesh("SK_Body", NOSE, (0, 0, 0))
    body.modifiers.new("Subdivision", "SUBSURF").levels = 1
    material(body, "T_Body", 32, packed=False)
    bones = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", bones)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    root = bones.edit_bones.new("root")
    root.head, root.tail = (0, 0, 0), (0, 0, 0.4)
    top = bones.edit_bones.new("top")
    top.head, top.tail, top.parent = (0, 0, 0.4), (0.2, -0.3, 1), root
    bpy.ops.object.mode_set(mode="OBJECT")
    body.vertex_groups.new(name="root").add([0, 1, 2], 1, "REPLACE")
    body.vertex_groups.new(name="top").add([3], 1, "REPLACE")
    body.parent = rig
    body.modifiers.new("Armature", "ARMATURE").object = rig
    for name, angle, end in (("Idle", (0.1, 0, 0), 25), ("Walk", (0.6, 0.3, -0.4), 37)):
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        (rig.animation_data or rig.animation_data_create()).action = action
        for bone, share in (("top", 1), ("root", 0.5)):
            pose = rig.pose.bones[bone]
            pose.rotation_mode = "XYZ"
            for frame, amount in ((1, 0), (13, 1), (end, 0)):
                pose.rotation_euler = [a * amount * share for a in angle]
                pose.keyframe_insert("rotation_euler", frame=frame)
    scene.render.fps, scene.frame_start, scene.frame_end = 24, 1, 37
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "SK_Body.blend"))

    # Two objects with different pictures of the same name, which is also the name of a picture of the ship.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, size, at in (("Twin_A", 8, (0, 0, 0)), ("Twin_B", 16, (2, 0, 0))):
        material(add_mesh(name, NOSE, at), "T_Ship", size, packed=True)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "SM_Twins.blend"))

    # The same ship with Blender's usual export settings, which the test must reject.
    bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, "SM_Ship.blend"))
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, "Usual_Ship.fbx"))


if __name__ == "__main__":
    main()
    models = {name: describe(name) for name in ("SM_Ship", "SK_Body", "SM_Twins")}
    with open(os.path.join(OUT, "truth.json"), "w", encoding="utf-8") as f:
        json.dump({"blender": bpy.app.version_string, "models": models}, f)
