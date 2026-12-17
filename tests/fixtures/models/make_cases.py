"""Makes one .blend file per situation that once went wrong. Run inside Blender by models.test.mjs."""
import math
import os
import sys

import bmesh
import bpy

OUT = sys.argv[sys.argv.index("--") + 1]
RED, BLUE = (1, 0, 0, 1), (0, 0, 1, 1)


def new():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def save(name):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"))


def cube(name="Cube", at=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    bpy.context.object.name = name
    return bpy.context.object


def paint(obj, color, image_name, file=None, size=8):
    image = bpy.data.images.new(image_name, size, size)
    image.pixels = list(color) * (size * size)
    if file:
        os.makedirs(os.path.dirname(file), exist_ok=True)
        image.filepath_raw, image.file_format = file, "PNG"
        image.save()
    else:
        image.pack()
    mat = bpy.data.materials.new("M_" + obj.name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    mat.node_tree.links.new(node.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    obj.data.materials.append(mat)
    return image


def empty(name, at=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    obj.location = at
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_rig(name="Rig", at=(0, 0, 0)):
    """A cube whose upper half follows the bone "top"."""
    body = cube(name + "_Body")
    body.location = (0, 0, 0)
    rig = bpy.data.objects.new(name, bpy.data.armatures.new(name))
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bone_name, low, high in (("root", -0.5, 0), ("top", 0, 0.5)):
        bone = rig.data.edit_bones.new(bone_name)
        bone.head, bone.tail = (0, 0, low), (0, 0, high)
    rig.data.edit_bones["top"].parent = rig.data.edit_bones["root"]
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in rig.pose.bones:
        bone.rotation_mode = "XYZ"
    for bone_name, side in (("root", -1), ("top", 1)):
        body.vertex_groups.new(name=bone_name).add([v.index for v in body.data.vertices if v.co.z * side > 0], 1, "REPLACE")
    body.parent = rig
    body.modifiers.new("Armature", "ARMATURE").object = rig
    rig.location = at
    return rig


def add_clip(owner, name, angle, last=25, bone=None):
    """Turns an object or one of its bones, and leaves it unturned afterwards."""
    owner.animation_data_create()
    owner.animation_data.action = action = bpy.data.actions.new(name)
    action.use_fake_user = True
    part = owner.pose.bones[bone] if bone else owner
    part.rotation_mode = "XYZ"
    for frame, value in ((1, 0), (last, angle), (1, 0)):
        part.rotation_euler = (value, 0, 0)
        part.keyframe_insert("rotation_euler", frame=frame)
    return action


def add_script(owner, path, index, expression):
    driver = owner.driver_add(path, index).driver
    driver.type, driver.expression = "SCRIPTED", expression


def relink(obj, node_type, output, inputs):
    """Puts a node between the picture of an object and its material."""
    tree = obj.data.materials[0].node_tree
    picture = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
    node = tree.nodes.new(node_type)
    tree.links.new(picture.outputs["Color"], node.inputs["Color"])
    for name in inputs:
        tree.links.new(node.outputs[output], tree.nodes["Principled BSDF"].inputs[name])


for name, color in (("ship", RED), ("tank", BLUE)):
    new()
    paint(cube(), color, "Skin")
    save(name)

new()
paint(cube("A"), RED, "Skin", size=8)
paint(cube("B", (2, 0, 0)), BLUE, "Skin", size=16)
paint(cube("C", (4, 0, 0)), RED, "outside", os.path.join(OUT, "ta", "diffuse.png"), size=32)
paint(cube("D", (6, 0, 0)), BLUE, "outside", os.path.join(OUT, "tb", "diffuse.png"), size=64)
save("same_names")

new()
obj = cube()
obj.shape_key_add(name="Basis")
obj.shape_key_add(name="Smile").data[0].co.z += 1
key = obj.data.shape_keys.key_blocks["Smile"]
for frame, value in ((1, 0), (25, 1)):
    key.value = value
    key.keyframe_insert("value", frame=frame)
obj.data.shape_keys.animation_data.action.name = "Talk"
save("shape_key_clip")
# Blender would add this to "Talk", which exports well. Here the two are separate actions.
obj.animation_data_create().action = bpy.data.actions.new("Move")
obj.keyframe_insert("location", frame=1)
obj.keyframe_insert("location", frame=10)
save("lost_clip")

new()
cube()
bpy.ops.object.text_add(location=(0, 0, 2))
bpy.ops.curve.primitive_bezier_circle_add(location=(3, 0, 0))
bpy.context.object.data.bevel_depth = 0.1
save("curves")

new()
save("empty")

new()
part = cube("Part")
group = bpy.data.collections.new("Group")
group.objects.link(part)
bpy.context.scene.collection.objects.unlink(part)
for x in (0, 3):
    holder = bpy.data.objects.new("Copy", None)
    holder.instance_type, holder.instance_collection, holder.location = "COLLECTION", group, (x, 0, 0)
    bpy.context.scene.collection.objects.link(holder)
save("only_instances")

new()
paint(cube(), RED, "gone", os.path.join(OUT, "gone", "gone.png"))
save("missing_texture")
os.remove(os.path.join(OUT, "gone", "gone.png"))

new()
mesh = bmesh.new()
for x in (0, 1):
    bmesh.ops.create_cube(mesh, size=1, matrix=__import__("mathutils").Matrix.Translation((x, x, 0)))
bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=0.001)
data = bpy.data.meshes.new("Crates")
mesh.to_mesh(data)
data.uv_layers.new()
bpy.context.collection.objects.link(bpy.data.objects.new("Crates", data))
save("touching_crates")

for name, sign, turned in (("valley", 1, 0), ("valley_one_wrong", 1, 1)):
    new()
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=12, y_subdivisions=12, size=10)
    data = bpy.context.object.data
    for v in data.vertices:
        v.co.z = sign * (v.co.x**2 + v.co.y**2) / 10
    if turned:
        data.polygons[20].flip()
    save(name)

new()
obj = cube()
obj.scale = (2, 2, 2)
while obj.data.uv_layers:
    obj.data.uv_layers.remove(obj.data.uv_layers[0])
save("scaled_no_uv")

new()
obj = cube()
rig = bpy.data.objects.new("Rig", bpy.data.armatures.new("Rig"))
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for i in range(6):
    bone = rig.data.edit_bones.new(f"b{i}")
    bone.head, bone.tail = (i, 0, 0), (i, 0, 1)
bpy.ops.object.mode_set(mode="OBJECT")
for i in range(6):
    obj.vertex_groups.new(name=f"b{i}").add(list(range(8)), 1 / 6, "REPLACE")
obj.modifiers.new("Armature", "ARMATURE").object = rig
save("six_bones")
for frame, angle in ((1, 0), (9, 1)):
    rig.pose.bones["b0"].rotation_euler.x = angle
    rig.pose.bones["b0"].keyframe_insert("rotation_euler", frame=frame)
for i in range(4, 6):
    obj.vertex_groups.remove(obj.vertex_groups[f"b{i}"])
obj.modifiers.new("Smooth", "SUBSURF").levels = 1
save("smooth_after_rig")

new()
bpy.context.scene.unit_settings.scale_length = 0.01
cube().data.transform(__import__("mathutils").Matrix.Scale(90, 4))
save("centimetres")

new()
obj = cube()
obj.data.polygons[0].flip()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "draco.glb"), export_draco_mesh_compression_enable=True)

# ---- Looks that a model file cannot hold
new()
obj = cube()
paint(obj, RED, "Packed")
tree = obj.data.materials[0].node_tree
tree.links.remove(tree.nodes["Principled BSDF"].inputs["Base Color"].links[0])
split = tree.nodes.new("ShaderNodeSeparateColor")
tree.links.new(next(n for n in tree.nodes if n.type == "TEX_IMAGE").outputs["Color"], split.inputs["Color"])
tree.links.new(split.outputs["Green"], tree.nodes["Principled BSDF"].inputs["Roughness"])
tree.links.new(split.outputs["Blue"], tree.nodes["Principled BSDF"].inputs["Metallic"])
unused = tree.nodes.new("ShaderNodeTexImage")              # connected to nothing, so nothing is lost
unused.image = bpy.data.images.new("Unused", 8, 8)
save("packed_roughness")

new()
obj = cube()
paint(obj, RED, "Tinted")
relink(obj, "ShaderNodeHueSaturation", "Color", ["Base Color"])
save("tinted")

new()
obj = cube()
paint(obj, RED, "Plain")
tree = obj.data.materials[0].node_tree
tree.links.new(tree.nodes.new("ShaderNodeTexNoise").outputs[0], tree.nodes["Principled BSDF"].inputs["Roughness"])
save("pattern")

# ---- Rigs and movement
new()
rig = add_rig()
add_clip(rig, "Walk", 1, bone="top")
rig.data.pose_position = "REST"
save("rest_position")

new()
rig = add_rig()
add_clip(rig, "Walk", 1, bone="top")
add_script(rig.pose.bones["root"], "rotation_euler", 2, "bpy.context.scene.frame_current * 0.05")
save("blocked_script")

new()
obj = cube()
add_script(obj, "location", 0, "max(0, 0.5)")
save("harmless_script")

new()
orbit, moon = empty("Orbit"), cube("Moon", (2, 0, 0))
add_clip(orbit, "Spin", 3)
hold = moon.constraints.new("CHILD_OF")
hold.target = orbit
moon.location.y = 2
save("constraint")

new()
for name, x, angle in (("Hero", 0, 0.5), ("Orc", 3, -0.9)):
    rig = add_rig(name, (x, 0, 0))
    add_clip(rig, name + "_Walk", angle, bone="top")
    add_clip(rig, name + "_Idle", angle / 4, last=49, bone="root")
save("two_rigs")

new()
rig = add_rig()
rig.pose.bones["top"].rotation_euler.x = 1.2
rig.data.pose_position = "REST"
save("statue")
bpy.data.objects["Rig"].hide_set(True)
save("hidden_rig")

new()
rig = add_rig()
rig.pose.bones["top"].rotation_euler.x = 0.7
add_clip(rig, "Idle", 0.1, bone="root")
add_clip(rig, "Walk", 1, bone="root")                     # Blender clears a pose only before the second clip
save("held_pose")
add_clip(rig, "Nod", 0.4, bone="top")                     # now one clip moves the bone that the others leave alone
rig.animation_data.action = bpy.data.actions["Walk"]
rig.pose.bones["top"].rotation_euler.x = 0.7
save("shared_pose")

new()
add_clip(cube("Door"), "Open", 1, last=26)
bpy.context.scene.render.fps, bpy.context.scene.render.fps_base = 25, 2
save("slow_frames")

# ---- Clips that others must not disturb
def push_down(owner, *names):
    """Puts each animation on an NLA track of its own."""
    for name in names:
        action = bpy.data.actions[name]
        strip = owner.animation_data.nla_tracks.new().strips.new(name, 1, action)
        strip.action_slot = action.slots[0]


new()
rig = add_rig()
add_clip(rig, "Walk", 1, bone="top")
add_clip(rig, "Wave", 0.5, bone="root")
push_down(rig, "Wave")
rig.animation_data.action = bpy.data.actions["Walk"]
save("track_and_action")
push_down(rig, "Walk")
rig.animation_data.action = None
save("tracks")

new()
add_clip(add_rig(), "Walk", 1, bone="top")
door, chest = cube("Door", (3, 0, 0)), cube("Chest", (6, 0, 0))
add_clip(door, "DoorOpen", 1.5)
add_clip(chest, "ChestOpen", 1.5)
door.hide_set(True)
other = bpy.data.scenes.new("Old")
other.collection.objects.link(chest)
bpy.context.scene.collection.objects.unlink(chest)
save("others_clips")
bpy.data.objects.remove(door)
orc = add_rig("Orc", (3, 0, 0))
add_clip(orc, "OrcHit", 1, bone="top")
bpy.data.objects.remove(bpy.data.objects["Orc_Body"])
bpy.data.objects.remove(orc)
bpy.data.scenes.remove(other)
bpy.data.objects.remove(chest)
save("deleted_owners")
push_down(bpy.data.objects["Rig"], "OrcHit")
for name in ("DoorOpen", "ChestOpen"):
    bpy.data.actions.remove(bpy.data.actions[name])
save("stashed")

new()
rig = add_rig()
add_clip(rig, "Rig|mixamo.com|Layer0", 1, bone="top")
add_clip(rig, "Rig|Walk", 1, bone="root")
rig.name = "Knight"
save("renamed")

new()
rig = add_rig()
add_clip(rig, "Walk", 1, bone="top")
body = bpy.data.objects["Rig_Body"]
bpy.context.view_layer.objects.active = body
body.select_set(True)
bpy.ops.object.shade_auto_smooth()
body.modifiers.new("Weighted", "WEIGHTED_NORMAL")
save("shading_only")
body.modifiers["Armature"].use_deform_preserve_volume = True
for group in body.vertex_groups:
    group.add(list(range(8)), 0.5, "REPLACE")
rig.pose.bones["top"].keyframe_insert("rotation_euler", frame=1)
for curve in bpy.data.actions["Walk"].layers[0].strips[0].channelbags[0].fcurves:
    if curve.array_index == 2:
        curve.keyframe_points.insert(25, 2.5)
save("preserve_volume")

# ---- A prop from another .blend file, which is then deleted
new()
cube("Crate")
save("linked_source")
new()
with bpy.data.libraries.load(os.path.join(OUT, "linked_source.blend"), link=True) as (_, wanted):
    wanted.objects = ["Crate"]
bpy.context.scene.collection.objects.link(bpy.data.objects["Crate"])
cube("Floor", (0, 0, -1))
save("linked")
os.remove(os.path.join(OUT, "linked_source.blend"))

# ---- Movement that is hard to see, or that no file can hold
new()
for name, x in (("GearA", 0), ("GearB", 1.1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.5, depth=0.2, end_fill_type="TRIFAN", location=(x, 0, 0))
    bpy.context.object.name = name
gear = bpy.data.objects["GearB"]
gear.rotation_mode = "XYZ"
for frame, angle in ((1, 0), (25, 2 * math.pi)):
    bpy.data.objects["GearA"].rotation_euler.z = angle
    bpy.data.objects["GearA"].keyframe_insert("rotation_euler", frame=frame)
follow = gear.constraints.new("COPY_ROTATION")
follow.target = bpy.data.objects["GearA"]
save("gears")
bpy.context.view_layer.objects.active = gear
bpy.ops.object.select_all(action="DESELECT")
gear.select_set(True)
bpy.ops.nla.bake(frame_start=1, frame_end=25, visual_keying=True, clear_constraints=True, bake_types={"OBJECT"})
save("gears_baked")

new()
add_clip(add_rig(), "Walk", 1, bone="top")
squash = cube("Bellows", (3, 0, 0)).modifiers.new("Squash", "SIMPLE_DEFORM")
squash.deform_method = "STRETCH"
for frame, factor in ((1, 0), (25, 1)):
    squash.factor = factor
    squash.keyframe_insert("factor", frame=frame)
bpy.data.objects["Bellows"].animation_data.action.name = "Pump"
save("bellows")

new()
cube("Wall")
cube("Cape", (3, 0, 0)).modifiers.new("Cloth", "CLOTH")
cube("Tank", (6, 0, 0)).modifiers.new("Fluid", "FLUID").fluid_type = "DOMAIN"
falling = cube("Falling", (9, 0, 0))
bpy.ops.rigidbody.world_add()
bpy.ops.rigidbody.object_add(type="ACTIVE")
save("physics")
for name in ("Cape", "Falling"):
    bpy.data.objects.remove(bpy.data.objects[name])
save("fluid")

new()
flash = cube("Flash")
for frame, is_hidden in ((1, False), (6, True)):
    flash.hide_viewport = is_hidden
    flash.keyframe_insert("hide_viewport", frame=frame)
bpy.context.scene.frame_set(1)
save("keyed_visibility")

# ---- What has no faces, and heights
new()
head = cube("Head")
bpy.ops.object.curves_random_add()
bpy.context.object.name = "Hair"
bpy.ops.object.grease_pencil_add(type="MONKEY")
bpy.context.object.name = "Drawing"
cube("Beard", (3, 0, 0)).modifiers.new("Bristles", "PARTICLE_SYSTEM").particle_system.settings.type = "HAIR"
save("no_faces")

new()
wall = cube("Wall")
paint(wall, RED, "brick-color")
tree = wall.data.materials[0].node_tree
height, bump = tree.nodes.new("ShaderNodeTexImage"), tree.nodes.new("ShaderNodeBump")
height.image = bpy.data.images.new("brick", 8, 8)
height.image.pack()
tree.links.new(height.outputs["Color"], bump.inputs["Height"])
tree.links.new(bump.outputs["Normal"], tree.nodes["Principled BSDF"].inputs["Normal"])
save("height")

new()
nodes = bpy.data.node_groups.new("Scatter", "GeometryNodeTree")
nodes.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
nodes.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
start, copies, end = (nodes.nodes.new(kind) for kind in ("NodeGroupInput", "GeometryNodeInstanceOnPoints", "NodeGroupOutput"))
nodes.links.new(start.outputs[0], copies.inputs["Points"])
nodes.links.new(nodes.nodes.new("GeometryNodeMeshCube").outputs["Mesh"], copies.inputs["Instance"])
nodes.links.new(copies.outputs[0], end.inputs[0])
cube("Field").modifiers.new("Nodes", "NODES").node_group = nodes
save("node_copies")

# ---- Faults that sit on another object than the one that shows
new()
obj = cube("Disc")
bpy.ops.mesh.primitive_cylinder_add(vertices=8)
disc = bpy.context.object
disc.name, disc.scale = "Barrel", (2, 2, 2)
while disc.data.uv_layers:
    disc.data.uv_layers.remove(disc.data.uv_layers[0])
disc.modifiers.new("Bevel", "BEVEL").show_viewport = False
group = bpy.data.collections.new("Group")
group.objects.link(disc)
bpy.context.scene.collection.objects.unlink(disc)
holder = empty("Copy")
holder.instance_type, holder.instance_collection = "COLLECTION", group
save("instance_faults")

new()
holder = empty("Holder")
holder.scale = (3, 3, 3)
cube().parent = holder
save("scaled_parent")

new()
bpy.context.scene.unit_settings.system, bpy.context.scene.unit_settings.scale_length = "NONE", 0.01
cube()
group = bpy.data.collections.new("Off")
bpy.context.scene.collection.children.link(group)
group.objects.link(bpy.data.objects.new("Spare", bpy.data.meshes.new("Spare")))
bpy.context.view_layer.layer_collection.children["Off"].exclude = True
save("no_units")

new()
with bpy.data.libraries.load(os.path.join(OUT, "rest_position.blend"), link=True) as (there, here):
    here.objects = list(there.objects)
for obj in here.objects:
    bpy.context.scene.collection.objects.link(obj)
save("linked_rig")

# Blender writes the place of the .blend file into every picture it renders.
new()
scene = bpy.context.scene
scene.camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
scene.collection.objects.link(scene.camera)
scene.render.engine = "BLENDER_WORKBENCH"
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "rendered.blend"))
notes = __import__("struct").pack
for kind, extension in (("PNG", ".png"), ("JPEG", ".jpg")):
    obj = cube(kind)
    paint(obj, RED, kind, os.path.join(OUT, "renders", kind + extension))
    file = os.path.join(OUT, "renders", kind + extension)
    if kind == "JPEG":
        bpy.data.images[kind].file_format = "JPEG"
        bpy.data.images[kind].save()
    with open(file, "rb") as f:
        data = f.read()
    text = b"File\0" + bpy.data.filepath.encode()
    if kind == "PNG":
        chunk = b"tEXt" + text
        data = data[:33] + notes(">I", len(text)) + chunk + notes(">I", __import__("zlib").crc32(chunk)) + data[33:]
    else:
        data = data[:2] + b"\xff\xfe" + notes(">H", len(text) + 2) + text + data[2:]
    with open(file, "wb") as f:
        f.write(data)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "rendered.blend"))
