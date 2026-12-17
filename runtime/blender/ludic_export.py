"""Run by "ludic export-model" and "ludic check-model" inside Blender. Never saves the .blend file.

Usage: blender --background FILE.blend --python ludic_export.py -- '{"out": "...", "target": "unity"}'
Leave out "out" to check the file without exporting it.
"""
import contextlib
import json
import math
import os
import shutil
import struct
import sys
import time

import bmesh
import bpy
import numpy
from mathutils import Matrix, Vector

JOB = json.loads(sys.argv[sys.argv.index("--") + 1])
SHAPES = {"MESH", "CURVE", "SURFACE", "FONT", "META"}

# Only these can move in an .fbx file. A .glb file holds the movement of everything but cameras and lights.
MOVABLE_IN_FBX = SHAPES | {"ARMATURE", "EMPTY"}

FBX = dict(
    use_visible=True,
    # OTHER turns curves and text into meshes.
    object_types={"ARMATURE", "MESH", "EMPTY", "OTHER"},
    use_mesh_modifiers=True,
    use_mesh_modifiers_render=False,
    mesh_smooth_type="FACE",
    add_leaf_bones=False,
    bake_anim=True,
    bake_anim_use_nla_strips=False,
    bake_anim_use_all_actions=True,
    bake_anim_force_startend_keying=True,
    path_mode="COPY",
    embed_textures=False,
    # Blender's option to fold the axis change into the model moves rotated child objects out of place.
    bake_space_transform=False,
)
GLB = dict(
    export_format="GLB",
    use_visible=True,
    export_apply=True,
    export_animation_mode="ACTIONS",
    # Ludic offers every clip to its own rig. Blender would also give a single rig the clips of hidden ones.
    export_anim_single_armature=False,
    use_active_scene=True,
    export_cameras=False,
    export_lights=False,
    # Objects start where the file was saved, and every clip starts at once instead of after its first frame number.
    export_current_frame=True,
    export_anim_slide_to_zero=True,
)
SETTINGS = {
    # Scale 1 and no child rotation surprises. LudicModelImport.cs gives the model a clean parent object.
    "unity": dict(FBX, apply_scale_options="FBX_SCALE_ALL", axis_forward="-Y", axis_up="Z"),
    # prepare_for_unreal sets centimetres first, so no object or bone needs a scale. EDGE keeps sharp edges:
    # Unreal works normals out again by default, and smoothing written per face loses them.
    "unreal": dict(
        FBX, apply_scale_options="FBX_SCALE_NONE", axis_forward="-Z", axis_up="Y",
        mesh_smooth_type="EDGE", bake_anim_simplify_factor=0,
    ),
    # For models without a skeleton. Unreal reads roughness and normal maps correctly only from this format.
    "unreal-static": GLB,
    "godot": GLB,
    "web": GLB,
}

findings = []


def add(rule, name, message):
    findings.append({"rule": rule, "object": name, "message": message})


def shown_instances():
    """Every mesh that Blender shows, once for each place where it shows."""
    for instance in bpy.context.evaluated_depsgraph_get().object_instances:
        # Blender also lists curves and text a second time, as the meshes they become.
        if instance.object.type == "MESH" and (instance.is_instance or instance.object.original.visible_get()):
            yield instance


def shown_shapes():
    """Every object that shows, also when only a collection instance shows it."""
    inside = [i.object.original for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance]
    return list(dict.fromkeys([o for o in bpy.context.view_layer.objects if o.type in SHAPES and o.visible_get()] + [o for o in inside if o.type in SHAPES]))


def lineage(obj):
    """The object, everything above it, and the rigs it follows. Each passes its size on."""
    found = []
    while obj and obj not in found:
        found.append(obj)
        obj = obj.parent
    rigs = [m.object for m in found[0].modifiers if m.type == "ARMATURE" and m.object] if found else []
    return found + [o for rig in rigs if rig not in found for o in lineage(rig)]


def changes_size(obj):
    """True when an animation changes the scale of the object. How large it is when the file is saved then says nothing."""
    made_for_it = {a for a in bpy.data.actions for slot, _ in bags_of(a) if slot and slot.target_id_type == "OBJECT" and name_in(slot) == obj.name}
    curves = [c for a in actions_on(obj) | made_for_it for c in curves_of(a) if c.data_path in ("scale", "delta_scale")]
    return any(max(values) - min(values) > 0.001 for values in ([key.co.y for key in c.keyframe_points] for c in curves) if values)


def report_scales():
    """Names the object that has the scale, not the hundred objects inside it."""
    holds = {}
    for instance in shown_instances():
        obj = instance.object.original
        above = lineage(instance.parent.original) if instance.is_instance and instance.parent else []
        for holder in lineage(obj) + above:
            holds.setdefault(holder, obj)
    for holder, held in holds.items():
        scale = [a * b for a, b in zip(holder.scale, holder.delta_scale)]
        too = "" if held == holder else f" It passes that on to what it holds, such as {held.name}."
        if min(scale) < 0:
            add("mirrored", holder.name, f"A negative scale mirrors this object.{too} Apply its scale in Blender.")
        elif changes_size(holder):
            continue
        elif max(scale) < 0.001:
            add("unapplied-scale", holder.name, f"Its scale is 0, so nothing of it shows.{too} Set its scale to 1 in Blender, or hide it if you do not need it.")
        elif any(abs(v - 1) > 0.001 for v in scale):
            add("unapplied-scale", holder.name, f"Its scale is {', '.join(str(round(v, 3)) for v in scale)}, not 1.{too} Apply its scale in Blender.")


def report_saved_at_scale_0():
    """Blender cannot export what follows something without any size, because it cannot work out the place of one in the other."""
    for obj in shown_shapes():
        above = lineage(obj)[0 if is_rigged(obj) else 1:]
        shrunk = next((o for o in above if max(map(abs, o.scale)) < 0.001 and changes_size(o)), None)
        bone = obj.parent.pose.bones.get(obj.parent_bone) if obj.parent and obj.parent_type == "BONE" else None
        if not shrunk and bone and max(map(abs, bone.matrix.to_scale())) < 0.001:
            shrunk = bone
        if shrunk:
            what = "It" if shrunk == obj else f"{shrunk.name}, which it follows,"
            add("saved-at-scale-0", obj.name, f"{what} has the scale 0 at the frame where the file was saved, and Blender then does not export it correctly. Go to a frame where it shows, and save the file again.")


def blocked_drivers(owner):
    """Drivers that Blender does not run, because a downloaded file must not run programs. What they move stays still."""
    data = owner.animation_data if owner else None
    return [d.driver.expression for d in data.drivers if d.driver.type == "SCRIPTED" and not d.driver.is_valid and not d.driver.is_simple_expression] if data else []


def report_blocked_scripts():
    report["scripts"] = [t.name for t in bpy.data.texts if t.use_module]
    if not bpy.app.autoexec_fail:
        return
    named = set()
    for obj in dict.fromkeys(o for shape in shown_shapes() for o in lineage(shape)):
        for expression in [e for i in (obj, obj.data, getattr(obj.data, "shape_keys", None)) for e in blocked_drivers(i)]:
            named.add(expression)
            add("script-blocked", obj.name, f"Ludic does not run Python from a model file, so this driver does nothing and the model may have another shape: {expression}. Replace it with a driver without bpy, or bake it to keyframes in Blender (Object > Animation > Bake Action).")
    # Anything else can still matter, for example through a constraint or a material.
    others = [*bpy.data.objects, *bpy.data.armatures, *bpy.data.shape_keys, *bpy.data.node_groups, *bpy.data.materials, *[m.node_tree for m in bpy.data.materials]]
    report["blocked"] = sorted({e for i in others for e in blocked_drivers(i)} - named)


def report_hidden_rigs():
    for obj in shown_shapes():
        for rig in [m.object for m in obj.modifiers if m.type == "ARMATURE" and m.object and m.show_viewport]:
            if obj.visible_get() and not rig.visible_get():
                add("hidden-rig", obj.name, f"It follows {rig.name}, which is hidden, so it arrives without skeleton, pose and animation. Show {rig.name} in Blender.")


# What shows in Blender although no model file has a place for it.
NOT_IN_FILES = {
    "CURVES": "hair", "GREASEPENCIL": "a Grease Pencil drawing", "GPENCIL": "a Grease Pencil drawing",
    "VOLUME": "a volume, such as smoke", "POINTCLOUD": "a cloud of points",
}
NO_FACES = "Model it with faces, for example as flat strips with a picture of it. Blender's Convert to Mesh is not enough, because it makes no faces."


def report_what_files_cannot_hold():
    inside = [i.object.original for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance]
    # Geometry Nodes can give faces to hair and drawings. Blender shows those faces, but does not export them.
    report["to_convert"] = sorted({i.object.original.name for i in shown_instances() if i.object.original.type in NOT_IN_FILES})
    for obj in dict.fromkeys([o for o in bpy.context.view_layer.objects if o.visible_get()] + inside):
        if obj.type in NOT_IN_FILES:
            advice = "Make this effect in the engine." if obj.type == "VOLUME" else NO_FACES
            if obj.name in report["to_convert"]:
                advice = "Its Geometry Nodes give it faces, so turn it into a mesh in Blender (Object > Convert > Mesh)."
            add("not-exportable", obj.name, f"It is {NOT_IN_FILES[obj.type]}, which a model file cannot hold, so it is left out. {advice}")
        for system in [m.particle_system for m in obj.modifiers if m.type == "PARTICLE_SYSTEM" and m.show_viewport]:
            if system.settings.type == "HAIR" and system.settings.render_type == "PATH":
                add("not-exportable", obj.name, f"Its hair {system.name} comes from a particle system, which a model file cannot hold, so it is left out. {NO_FACES}")


def uses_node(tree, kind, seen=()):
    """True when a node group has a node of this kind in it, also inside another group."""
    return tree is not None and tree not in seen and any(n.type == kind or n.type == "GROUP" and uses_node(n.node_tree, kind, (*seen, tree)) for n in tree.nodes)


def physics_of(obj):
    """What moves the object only while Blender plays, as (moves it as a whole, name, what to do). Without advice Ludic cannot tell how much is lost."""
    world, body = bpy.context.scene.rigidbody_world, obj.rigid_body
    shown = [m for m in obj.modifiers if m.show_viewport]
    kinds = {m.type for m in shown}
    if world and world.enabled and body and body.type == "ACTIVE" and body.enabled:
        # "Animated" hands the object to its keyframes. Keyframes can also switch that off, to let it fall.
        is_released = any(c.data_path == "rigid_body.kinematic" and key.co.y < 0.5 for a in actions_on(obj) for c in curves_of(a) for key in c.keyframe_points)
        if not body.kinematic or is_released:
            yield True, "rigid body", "Bake it in Blender (Object > Rigid Body > Bake to Keyframes), or remove the rigid body and let the engine move it."
    for kind, name in (("CLOTH", "cloth"), ("SOFT_BODY", "soft body")):
        if kind in kinds:
            yield False, name, "Remove the modifier and use bones, shape keys or the engine's own physics."
    for m in shown:
        if m.type == "PARTICLE_SYSTEM" and m.particle_system.settings.type == "EMITTER":
            yield False, f"particle system {m.particle_system.name}", "Remove it, and make this effect in the engine."
    others = [name for kind, name in (("FLUID", "fluid"), ("DYNAMIC_PAINT", "dynamic paint")) if kind in kinds]
    others += ["simulation nodes"] if any(m.type == "NODES" and uses_node(m.node_group, "SIMULATION_OUTPUT") for m in shown) else []
    if others:
        yield False, " and ".join(others), None


def what_moves(shape, uses):
    """Everything that can move or shape an object, such as its parent or the target of a constraint: {it: what uses it}."""
    found, waiting = {}, [shape]
    for at in waiting:
        for used in uses.get(at, ()):
            # A material only colours, and a scene knows every object.
            if used != shape and used not in found and not isinstance(used, (bpy.types.Scene, bpy.types.Material)):
                found[used] = at
                waiting.append(used)
    return found


def names_object(rule, obj):
    """True when a modifier or constraint points at the object."""
    return any(p.type == "POINTER" and getattr(rule, p.identifier) == obj for p in rule.bl_rna.properties)


def follows_shape(user, obj):
    """False for a plain child, which follows only the place of its parent and not how its points move."""
    is_child = isinstance(user, bpy.types.Object) and user.parent == obj and user.parent_type == "OBJECT"
    return not is_child or any(names_object(rule, obj) for rule in [*user.modifiers, *user.constraints])


def report_physics():
    """Ludic never plays physics: Blender works it out frame by frame, and a file holds none of it."""
    shapes = shown_shapes()
    for obj in shapes:
        for _, name, advice in physics_of(obj):
            report["physics"].append(obj.name)
            if advice:
                add("movement-lost", obj.name, f"Its {name} works only while Blender plays, and the file does not hold that movement. {advice}")
            else:
                report["not_played"].append(f"movement of {obj.name} by its {name}, because Ludic never plays physics; a model file does not hold it either")
    uses = {}
    for used, users in bpy.data.user_map().items():
        for user in users:
            uses.setdefault(user, []).append(used)
    moved_by = {}                                           # {hidden object: [(what shows, what uses the hidden object)]}
    for shape in shapes:
        for mover, user in what_moves(shape, uses).items():
            if isinstance(mover, bpy.types.Object) and mover not in shapes:
                moved_by.setdefault(mover, []).append((shape, user))
    for mover, followers in moved_by.items():
        for as_a_whole, name, advice in physics_of(mover):
            moved = [(shape, user) for shape, user in followers if as_a_whole or follows_shape(user, mover)]
            if not moved:
                continue
            shape, user = moved[0]
            too = f" The same is true for {', '.join(o.name for o, _ in moved[1:4])}{' and others' if len(moved) > 4 else ''}." if len(moved) > 1 else ""
            if not advice:
                report["not_played"].append(f"movement of {shape.name} by the {name} of {mover.name}, because Ludic never plays physics; a model file does not hold it either")
                continue
            if as_a_whole:
                baked = user if isinstance(user, bpy.types.Object) and is_shown(user) else shape
                advice = f"Bake {baked.name} to keyframes in Blender (Object > Animation > Bake Action, with Visual Keying, Clear Constraints and Clear Parents{', and Pose as Bake Data' if baked.type == 'ARMATURE' else ''}), or let the engine move it."
            add("movement-lost", shape.name, f"It follows {mover.name}, which is hidden. The {name} of {mover.name} works only while Blender plays, and the file does not hold that movement. {advice}{too}")


def actions_on(owner):
    data = owner.animation_data
    return {a for a in [data.action, *(s.action for track in data.nla_tracks for s in track.strips)] if a} if data else set()


def is_rigged(obj):
    return any(m.type == "ARMATURE" and m.object and m.show_viewport for m in obj.modifiers)


def how_to_hide(obj):
    """A model file holds only how the bones move a rigged object, not how it moves itself."""
    return f"Scale {'its bones' if is_rigged(obj) else 'it'} to 0 with keyframes instead, or hide and show it in the engine."


def report_keyed_visibility():
    """Also for objects that keyframes hide right now, because they show at another moment."""
    for obj in [o for o in bpy.context.view_layer.objects if o.type in SHAPES and not o.hide_get()]:
        hides = [key.co.y > 0.5 for a in actions_on(obj) for c in curves_of(a) if c.data_path in ("hide_viewport", "hide_render") for key in c.keyframe_points]
        if any(hides) and not all(hides):
            add("visibility-lost", obj.name, f"Keyframes hide and show it, and a model file cannot hold that. {how_to_hide(obj)}")


@contextlib.contextmanager
def out_of_rest(rigs):
    """Stretches every bone for a moment, because some modifiers do nothing until the model leaves its rest pose."""
    sizes = [(bone, bone.scale.copy()) for rig in rigs for bone in rig.pose.bones]
    for i, (bone, _) in enumerate(sizes):
        bone.scale = (1.5, 1, 0.8) if i % 2 else (0.8, 1.2, 1)
    try:
        yield
    finally:
        for bone, size in sizes:
            bone.scale = size


def reshaping(obj, modifiers):
    """Those of the modifiers that move points. Others change only shading, UVs or how faces are cut."""
    def places():
        bpy.context.view_layer.update()
        shown = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = shown.to_mesh()
        points = numpy.empty(len(mesh.vertices) * 3, dtype=numpy.float32)
        mesh.vertices.foreach_get("co", points)
        shown.to_mesh_clear()
        return numpy.unique(points.reshape(-1, 3).round(5), axis=0)

    def look():
        normal = places()
        for m in [m for m in modifiers if m not in found]:
            m.show_viewport = False
            if not numpy.array_equal(normal, places()):
                found.append(m)
            m.show_viewport = True

    found = []
    if modifiers:
        look()
        with out_of_rest([m.object for m in obj.modifiers if m.type == "ARMATURE" and m.object and m.show_viewport]):
            look()
        bpy.context.view_layer.update()
    return [m for m in modifiers if m in found]


def has_rules(obj):
    """True when a constraint or driver moves the object, or something that it follows."""
    parts = [p for o in lineage(obj) for p in (o, o.data, getattr(o.data, "shape_keys", None)) if p]
    return any(getattr(p, "constraints", None) or p.animation_data and p.animation_data.drivers for p in parts if hasattr(p, "animation_data")) or any(b.constraints for o in lineage(obj) if o.pose for b in o.pose.bones)


KEYED_BESIDE_RIG = "It follows a rig, and a model file holds only how bones move such an object. Put its own keyframes on a bone."
PLAYS_BY_ITSELF = {"WAVE", "OCEAN", "BUILD", "EXPLODE", "MESH_CACHE", "MESH_SEQUENCE_CACHE"}


def advice_on_movement(obj):
    """What to do when the file does not hold how this object moves."""
    data = obj.animation_data
    curves = [c for a in actions_on(obj) for c in curves_of(a)] + (list(data.drivers) if data else [])
    shown = [m for m in obj.modifiers if m.type != "ARMATURE" and m.show_viewport]
    moving = [
        m for m in shown if m.type in PLAYS_BY_ITSELF or m.type == "NODES" and uses_node(m.node_group, "INPUT_SCENE_TIME") or any(c.data_path.startswith(f'modifiers["{m.name}"]') for c in curves)
        or any(p.type == "POINTER" and isinstance(getattr(m, p.identifier), bpy.types.Object) for p in m.bl_rna.properties)
    ]
    moving += reshaping(obj, [m for m in shown if m.type == "NODES" and m not in moving])
    advice = []
    if any(m.type == "ARMATURE" and m.show_viewport and m.use_deform_preserve_volume for m in obj.modifiers):
        advice.append("Its Armature modifier uses Preserve Volume, which a model file cannot hold. Turn that off in Blender to see the real result.")
    if moving:
        advice.append(f"A model file cannot hold movement by a modifier ({', '.join(m.name for m in moving)}). Use bones or shape keys for it, or make it in the engine.")
    if is_rigged(obj) and any(c.data_path.startswith(TRANSFORM) for c in curves if hasattr(c, "keyframe_points")):
        advice.append(KEYED_BESIDE_RIG)
    if not advice or has_rules(obj):
        advice.append("A file holds only keyframes of the object and its bones, not what a constraint, a driver or a hidden object adds. Bake it to keyframes in Blender (Object > Animation > Bake Action, with Visual Keying and Clear Constraints), and delete the driver if it has one.")
    return " ".join(advice)


def uses_copies_from_nodes():
    """Objects whose Geometry Nodes show copies of something. Blender leaves those out of every model file."""
    return sorted({i.parent.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and i.parent and not i.particle_system and i.parent.original.instance_type == "NONE" and i.parent.original.name not in report["to_convert"]})


def hidden_originals():
    """Objects that show only as copies by a particle system. Blender leaves such copies out of a .glb file."""
    return sorted({i.object.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.particle_system and not i.object.original.visible_get()})


# Nodes that only Blender can use. A model file holds the picture as it is.
CHANGES_COLOUR = {"HUE_SAT": "Hue/Saturation", "BRIGHTCONTRAST": "Brightness/Contrast", "GAMMA": "Gamma", "INVERT": "Invert", "VALTORGB": "Color Ramp", "CURVE_RGB": "RGB Curves", "RGBTOBW": "RGB to BW"}
MAKES_PATTERNS = {"TEX_NOISE", "TEX_VORONOI", "TEX_CHECKER", "TEX_BRICK", "TEX_GRADIENT", "TEX_MAGIC", "TEX_WAVE", "TEX_WHITE_NOISE", "TEX_GABOR"}


AS_HEIGHT = "height"                                       # marks a picture of heights among the changes


def changes_colour(node):
    """The name of a node that shows a picture in other colours than the file will. Multiplying by a fixed colour is fine."""
    if node.type in {"MIX", "MIX_RGB"} and getattr(node, "data_type", "RGBA") == "RGBA":
        factor = node.inputs[0]
        is_plain = node.blend_type == "MULTIPLY" and not factor.is_linked and factor.default_value > 0.999
        return None if is_plain else "Mix"
    return CHANGES_COLOUR.get(node.type)


def unused_inputs(node):
    """Inputs that Blender ignores because of another setting."""
    if node.type == "BSDF_PRINCIPLED":
        strength = node.inputs.get("Emission Strength")
        if strength and not strength.is_linked and strength.default_value == 0:
            return {"Emission Color"}
    return set()


def pictures_behind(socket, groups=(), changed=(), seen=None):
    """Every node that gives an input its look, with the nodes that change the colours on the way."""
    seen = set() if seen is None else seen
    for link in socket.links:
        node, at = link.from_node, (link.from_node, link.from_socket.identifier, groups, changed)
        if at in seen:
            continue
        seen.add(at)
        if node.type == "GROUP" and node.node_tree:
            end = next((n for n in node.node_tree.nodes if n.type == "GROUP_OUTPUT" and n.is_active_output), None)
            inner = next((s for s in end.inputs if s.identifier == link.from_socket.identifier), None) if end else None
            if inner:
                yield from pictures_behind(inner, groups + (node,), changed, seen)
        elif node.type == "GROUP_INPUT" and groups:
            outer = next((s for s in groups[-1].inputs if s.identifier == link.from_socket.identifier), None)
            if outer:
                yield from pictures_behind(outer, groups[:-1], changed, seen)
        else:
            if node.type in MAKES_PATTERNS or node.type == "TEX_IMAGE" and node.image:
                yield node, changed
            change = None if node.mute else changes_colour(node)
            for s in node.inputs:
                way = AS_HEIGHT if node.type in {"BUMP", "DISPLACEMENT"} and s.name == "Height" else change
                if s.name not in unused_inputs(node):
                    yield from pictures_behind(s, groups, changed if way is None or way in changed else changed + (way,), seen)


def shown_materials():
    """Materials on faces that show."""
    found = {}
    for instance in shown_instances():
        mesh = instance.object.to_mesh()
        numbers = numpy.zeros(len(mesh.polygons), dtype=numpy.int32)
        mesh.polygons.foreach_get("material_index", numbers)
        slots = [s.material for s in instance.object.material_slots]
        if len(slots) < len(mesh.materials):                # geometry nodes can bring materials of their own
            slots = list(mesh.materials)
        for i in numpy.unique(numbers) if slots else ():
            mat = slots[min(int(i), len(slots) - 1)]
            if mat and mat.node_tree:
                found[mat.original] = None
        instance.object.to_mesh_clear()
    return list(found)


def shown_pictures():
    """What gives the visible faces their look: pictures as {image: {material: ways}}, and {material: pattern node}."""
    pictures, patterns = {}, {}
    for mat in shown_materials():
        out = mat.node_tree.get_output_node("ALL") or mat.node_tree.get_output_node("EEVEE") or mat.node_tree.get_output_node("CYCLES")
        for name in ("Surface", "Displacement") if out else ():
            for node, changed in pictures_behind(out.inputs[name]):
                if node.type != "TEX_IMAGE":
                    patterns.setdefault(mat, node.bl_label)
                    continue
                pictures.setdefault(node.image, {}).setdefault(mat, set()).add(changed)
    return pictures, patterns


def flipped_faces(mesh):
    """Faces that point into a closed shape, or that disagree with most of their neighbours in an open one."""
    copy = bmesh.new()
    copy.from_mesh(mesh)
    copy.normal_update()
    before = [f.normal.copy() for f in copy.faces]
    bmesh.ops.recalc_face_normals(copy, faces=copy.faces)
    copy.normal_update()
    copy.faces.ensure_lookup_table()
    turned = [a.dot(f.normal) < 0 for a, f in zip(before, copy.faces)]
    count, seen = 0, set()
    for start in copy.faces:
        if start.index in seen:
            continue
        seen.add(start.index)
        part, is_closed = [start], True
        for face in part:
            for edge in face.edges:
                is_closed = is_closed and len(edge.link_faces) % 2 == 0
                if len(edge.link_faces) != 2:
                    continue
                for other in edge.link_faces:
                    if other.index not in seen:
                        seen.add(other.index)
                        part.append(other)
        wrong = sum(turned[f.index] for f in part)
        # Nothing says which side of an open surface is its front, so only a minority can be wrong.
        count += wrong if is_closed else min(wrong, len(part) - wrong)
    copy.free()
    return count


def has_no_area(mesh):
    return len(mesh.polygons) > 0 and all(p.area < 1e-12 for p in mesh.polygons)


def inspect():
    """Counts and measures what is visible, and finds faults that are easiest to see in Blender."""
    unit = bpy.context.scene.unit_settings
    metres = unit.scale_length if unit.system != "NONE" else 1
    triangles, low, high = 0, [float("inf")] * 3, [float("-inf")] * 3
    without_uvs, without_area = {}, {}
    for instance in shown_instances():
        obj = instance.object
        mesh = obj.to_mesh()
        mesh.calc_loop_triangles()
        triangles += len(mesh.loop_triangles)
        if mesh.polygons and not mesh.uv_layers:
            without_uvs[obj.name] = None
        if obj.original.type == "MESH" and has_no_area(mesh) and has_no_area(obj.original.data):
            without_area[obj.name] = None
        for corner in mesh.vertices:
            for axis, value in enumerate(instance.matrix_world @ Vector(corner.co)):
                low[axis], high[axis] = min(low[axis], value), max(high[axis], value)
        obj.to_mesh_clear()

    for name in without_uvs:
        add("missing-uvs", name, "It has no UV map, so textures cannot be placed on it.")

    for name in without_area:
        add("no-visible-faces", name, "None of its faces has any area, because its points lie in one place or on one line, so nothing of it shows. Give it its shape back in Blender, or delete it.")

    report_blocked_scripts()
    report_hidden_rigs()
    report_what_files_cannot_hold()
    report_physics()
    report_keyed_visibility()
    report_saved_at_scale_0()
    for obj in shown_shapes():
        if obj.type != "MESH":
            continue
        ngons = sum(len(p.vertices) > 4 for p in obj.data.polygons)
        if ngons:
            add("ngons", obj.name, f"{ngons} faces have more than four corners, so each engine may split them differently.")
        flipped = flipped_faces(obj.data)
        if flipped:
            add("flipped-faces", obj.name, f"{flipped} of {len(obj.data.polygons)} faces seem to point the wrong way. Recalculate normals in Blender.")
        off = [m.name for m in obj.modifiers if m.show_render and not m.show_viewport]
        if off:
            add("modifier-turned-off", obj.name, f"These modifiers are hidden in the viewport, so they are not exported: {', '.join(off)}.")
        rigs = [m.object for m in obj.modifiers if m.type == "ARMATURE" and m.object]
        bones = {g.index for g in obj.vertex_groups if any(g.name in rig.data.bones for rig in rigs)}
        if any(sum(g.weight > 0 and g.group in bones for g in v.groups) > 4 for v in obj.data.vertices):
            add("too-many-bones-per-point", obj.name, "Some points follow more than four bones. Many engines use only four.")
        shaping = [m for m in obj.modifiers if m.type != "ARMATURE" and m.show_viewport]
        shown = [m for m in obj.modifiers if m.show_viewport]
        skin = next((i for i, m in enumerate(shown) if m.type == "ARMATURE"), len(shown))
        after = [m for m in shown[skin:] if m.type != "ARMATURE"]
        after = [m.name for m in reshaping(obj, after)] if bpy.data.actions else []
        if after:
            add("modifier-after-armature", obj.name, f"{', '.join(after)} comes after the Armature modifier. Engines move the finished mesh, so animated poses will differ from Blender. Move it above the Armature modifier to see the real result.")
        if obj.data.shape_keys and shaping:
            add("shape-keys-lost", obj.name, f"It has shape keys and modifiers ({', '.join(m.name for m in shaping)}). Applying the modifiers on export removes the shape keys. Remove one or the other in Blender.")

    pictures, patterns = shown_pictures()
    for mat, label in patterns.items():
        add("pattern-lost", mat.name, f"Part of its look comes from the node {label}, which only Blender can draw, so the model arrives without it. Bake it to a picture in Blender.")
    for library in bpy.data.libraries:
        # The path can look wrong when a folder is reached through a link, so Blender has to say whether something is missing.
        if any(item.is_missing for item in library.users_id):
            add("missing-linked-file", None, f"It uses objects from {library.filepath}, which is not there, so they arrive empty.")
    for image in pictures:
        if image.source == "FILE" and not image.packed_file and not os.path.exists(image_path(image)):
            add("missing-texture", image.name, f"Its file is not at {image.filepath}, so the model arrives without it.")
        elif image.source == "FILE" and not image.size[0]:
            add("missing-texture", image.name, "Blender cannot read this picture, so the model arrives without it. Its file may be damaged.")
    report["pictures"] = list_pictures(pictures)
    report["textures"] = [{"name": i.name, "width": i.size[0], "height": i.size[1]} for i in pictures if i.size[0]]
    size = None if triangles == 0 else [round((b - a) * metres, 5) for a, b in zip(low, high)]
    return triangles, size


def list_pictures(pictures):
    """Each picture in each material, with what changes its colours if the material never shows it as it is."""
    return [{
        "name": image.name, "file": os.path.basename(image_path(image)), "material": mat.name, "is_tiled": image.source == "TILED",
        "is_height": any(AS_HEIGHT in way for way in ways), "is_colour": any(AS_HEIGHT not in way for way in ways),
        "changed_by": [] if () in ways else sorted({label for way in ways if AS_HEIGHT not in way for label in way}),
    } for image, materials in pictures.items() for mat, ways in materials.items()]


def used_images():
    return [i for i in bpy.data.images if i.users and i.source in {"FILE", "GENERATED"}]


def image_path(image):
    return bpy.path.abspath(image.filepath, library=image.library)


def give_images_own_files(folder):
    """Two images may share a file name, and images inside the .blend have no file. Each gets its own here."""
    taken = set()
    for image in used_images():
        source = image_path(image)
        is_inside = image.packed_file or image.source == "GENERATED"
        if not is_inside and not os.path.exists(source):
            continue
        if image.library:
            image.make_local()
        kinds = {"JPEG": ".jpg", "PNG": ".png", "TARGA": ".tga"}
        ext = kinds.get(image.file_format, ".png") if is_inside else os.path.splitext(source)[1]
        stem, known = os.path.splitext(image.name if is_inside else os.path.basename(source))
        if is_inside and known.lower() not in {".png", ".jpg", ".jpeg", ".tga", ".bmp", ".tif", ".tiff", ".exr", ".hdr", ".webp"}:
            stem += known
        stem, number = bpy.path.clean_name(stem), 1
        name = stem + ext
        while name.lower() in taken:
            number += 1
            name = f"{stem}_{number}{ext}"
        taken.add(name.lower())
        file = os.path.join(folder, name)
        if is_inside:
            if image.file_format not in kinds:
                image.file_format = "PNG"
            image.filepath_raw = file
            image.save()
        else:
            shutil.copyfile(source, file)
            image.filepath_raw = file
        with open(file, "rb") as f:
            data = f.read()
        clean = without_notes(data)
        if len(clean) != len(data):
            with open(file, "wb") as f:
                f.write(clean)


def without_notes(data):
    """Leaves out the notes in a .png or .jpg file. Blender writes the folder of the .blend file into every render."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        kept, at = [data[:8]], 8
        while at + 12 <= len(data):
            end = at + 12 + struct.unpack(">I", data[at:at + 4])[0]
            if data[at + 4:at + 8] not in (b"tEXt", b"zTXt", b"iTXt", b"eXIf"):
                kept.append(data[at:end])
            at = end
        return b"".join(kept)
    if data.startswith(b"\xff\xd8"):
        kept, at = [data[:2]], 2
        while at + 4 <= len(data) and data[at] == 0xFF and data[at + 1] != 0xDA:    # the picture itself starts at DA
            end = at + 2 + struct.unpack(">H", data[at + 2:at + 4])[0]
            if data[at + 1] != 0xFE:
                kept.append(data[at:end])
            at = end
        return b"".join(kept) + data[at:]
    return data


def drop_notes_inside():
    """The same for pictures that go into the model file itself."""
    for image in used_images():
        if image.library or image.source != "FILE" or len(image.packed_files) > 1:
            continue
        if image.packed_file:
            data = bytes(image.packed_file.data)
        elif os.path.exists(image_path(image)):
            with open(image_path(image), "rb") as f:
                data = f.read()
        else:
            continue
        clean = without_notes(data)
        if len(clean) != len(data):
            image.pack(data=clean, data_len=len(clean))


@contextlib.contextmanager
def without_private_folders(out):
    """An .fbx file names the .blend file and every picture with its full path on this computer.

    Others who get the model must not see that, so only the part beside the model is kept, which is all an engine can use.
    """
    try:
        from io_scene_fbx import encode_bin
    except ImportError:
        yield                                               # Ludic searches the finished file, and says what it finds
        return
    folder, write = os.path.join(os.path.dirname(out), ""), encode_bin.write

    def shorten(element):
        for i, kind in enumerate(element.props_type):
            if kind != ord("S"):
                continue
            text = element.props[i][4:].decode("utf-8", "replace")
            if text.startswith(folder):
                text = text[len(folder):]
            elif text.startswith(os.path.join(os.path.dirname(bpy.data.filepath), "")):
                text = os.path.basename(text)
            else:
                continue
            data = text.encode("utf-8")
            element.props[i] = struct.pack("<I", len(data)) + data
        for inner in element.elems:
            shorten(inner)

    def write_shortened(file, root, version):
        shorten(root)
        write(file, root, version)

    encode_bin.write = write_shortened
    try:
        yield
    finally:
        encode_bin.write = write


def is_for_shape_keys(action):
    slots = getattr(action, "slots", None)
    kinds = {s.target_id_type for s in slots} if slots else {action.id_root}
    return kinds == {"KEY"}


def prepare_animation(settings):
    """Blender writes every action of objects and rigs, but shape-key actions only as "the current scene"."""
    actions = list(bpy.data.actions)
    if not actions or not all(is_for_shape_keys(a) for a in actions) or "bake_anim" not in settings:
        return settings
    current = [k.animation_data.action for k in bpy.data.shape_keys if k.animation_data and k.animation_data.action]
    if not current:
        return settings
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = (int(round(v)) for v in current[0].frame_range)
    scene.name = current[0].name
    return dict(settings, bake_anim_use_all_actions=False)


def bags_of(action):
    """The curves of an action, apart for each of its slots, as (slot, curves)."""
    if not hasattr(action, "layers"):
        return [(None, action.fcurves)]                     # Blender 4.3 and older
    return [(bag.slot, bag.fcurves) for layer in action.layers for strip in layer.strips for bag in strip.channelbags]


def curves_of(action):
    for _, curves in bags_of(action):
        yield from curves


def slots_that_fit(action, owner):
    """Every part of an action that this object or these shape keys can play, because all that it moves is there."""
    kind = "KEY" if isinstance(owner, bpy.types.Key) else "OBJECT"
    for slot, curves in bags_of(action):
        if (slot.target_id_type if slot else action.id_root) not in (kind, "UNSPECIFIED") or not len(curves):
            continue
        with contextlib.suppress(ValueError):
            for curve in curves:
                owner.path_resolve(curve.data_path)
            yield slot


def name_in(slot):
    """The name of the object that an action was made for. Files from older Blenders do not say it."""
    return slot.name_display if slot and slot.name_display not in {"Slot", "Legacy Slot"} else None


def old_names(owner):
    """Names that an object had before, because Blender keeps them in its animations when someone renames it."""
    data = owner.animation_data
    slots = [getattr(user, "action_slot", None) for user in (data, *(s for track in data.nla_tracks for s in track.strips))]
    return {name_in(slot) for slot in slots} | {getattr(data, "last_slot_identifier", "")[2:]}


def set_action(owner, action, slot=None):
    owner.animation_data.action = action
    if action and slot:
        owner.animation_data.action_slot = slot


def find_owners(is_fbx):
    """Which actions belong to which shown object or shape keys: {owner: {action: slot}}. Only a .glb file holds how copies move.

    Blender does not always say. Then every object that an action fits gets it, and report["unclear"] names them.
    """
    copied = [i.object.original for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and not is_fbx]
    objects = [o for o in dict.fromkeys([o for o in bpy.context.view_layer.objects if o.visible_get()] + copied) if (o.type in MOVABLE_IN_FBX if is_fbx else o.type not in {"CAMERA", "LIGHT"})]
    keys = [o.data.shape_keys for o in objects if o.type == "MESH" and o.data.shape_keys]
    owners = {i: {} for i in dict.fromkeys(objects + keys) if i.animation_data}
    for owner, own in owners.items():
        data = owner.animation_data
        if not owner.library:
            data.use_tweak_mode = False                     # in this mode Blender locks the action, and exports nothing
        if data.action:
            own[data.action] = getattr(data, "action_slot", None)
        for strip in [s for track in data.nla_tracks for s in track.strips if s.action]:
            own.setdefault(strip.action, getattr(strip, "action_slot", None))
    for action in bpy.data.actions:
        share_out(action, owners)
    return owners


def is_shown(user):
    """True for an object that shows, and for shape keys of one."""
    carriers = [o for o in bpy.context.view_layer.objects if o == user or isinstance(user, bpy.types.Key) and o.data == user.user]
    return any(o.visible_get() for o in carriers)


def share_out(action, owners):
    """Gives an action also to the objects it was made for, or reports why nothing in the file plays it."""
    is_used, users = any(action in own for own in owners.values()), bpy.data.user_map(subset={action})[action]
    if users and not is_used:
        return report_other_user(action, min(users, key=lambda user: user.name))
    made_for = {}                                           # {name: the object or shape keys, or None if it is gone}
    for slot, _ in bags_of(action):
        if name_in(slot):
            made_for[name_in(slot)] = (bpy.data.shape_keys if slot.target_id_type == "KEY" else bpy.data.objects).get(name_in(slot))
    surely, maybe = {}, {}
    for owner in owners:
        for slot in slots_that_fit(action, owner):
            name = name_in(slot)
            if not name:
                maybe.setdefault(owner, slot)
            elif name == owner.name or not made_for[name] and name in old_names(owner):
                surely[owner] = slot
    for owner, slot in (surely if is_used else surely or maybe).items():
        owners[owner].setdefault(action, slot)
    if is_used or surely:
        return report_other_parts(action, [own[action] for own in owners.values() if action in own], users)
    if maybe:
        if len(maybe) > 1:
            report["unclear"][action.name] = [o.name for o in maybe]
        return None
    others = [o for o in made_for.values() if o and not is_shown(o)]
    if others:
        return report_other_user(action, min(others, key=lambda other: other.name))
    gone = [name for name, o in made_for.items() if not o]
    start = f"It was made for {gone[0]}, which is not in this file any more." if gone else "No visible object or rig uses it."
    return lose(action, f"{start} Choose it in Blender's Action Editor for the object that should play it and press Stash, or delete the animation.")


def slots_used_by(user, action):
    """The parts of an action that this object, material or other thing plays. A material keeps its animation in its nodes."""
    for data in [getattr(i, "animation_data", None) for i in (user, getattr(user, "node_tree", None))]:
        strips = [s for track in data.nla_tracks for s in track.strips] if data else []
        yield from [getattr(i, "action_slot", None) for i in [data, *strips] if i and i.action == action]


def report_other_parts(action, played, users):
    """One action can hold the movement of several objects, each in a slot of its own."""
    for slot in [slot for slot, _ in bags_of(action) if slot and slot not in played]:
        user = next((u for u in sorted(users, key=lambda u: u.name) if slot in slots_used_by(u, action)), None)
        made_for = bpy.data.objects.get(name_in(slot) or "") if slot.target_id_type == "OBJECT" else None
        if user or made_for and not is_shown(made_for):
            report_other_user(action, user or made_for, is_part=True)
        elif made_for:
            lose(action, f"It was made for {made_for.name}, which does not use it. Choose it in Blender's Action Editor for {made_for.name} and press Stash.", is_part=True)
        elif slot.target_id_type == "OBJECT" and name_in(slot):
            report["left_out"].append(f"part of {action.name}, because it was made for {name_in(slot)}, which is not in this file any more")


def lose(action, why, is_part=False):
    report["lost"].append({"name": action.name, "why": why, "is_part": is_part})


def report_other_user(action, user, is_part=False):
    """The action belongs to something that is not exported, so its movement must not land on what is."""
    if isinstance(user, bpy.types.Material) and user in shown_materials():
        return lose(action, f"It changes the material {user.name}, and a model file holds only movement. Make this change in the engine.", is_part)
    if isinstance(user, bpy.types.Key):
        if not isinstance(user.user, bpy.types.Mesh):
            return lose(action, f"It moves shape keys of {user.user.name}, and a model file holds those only for meshes. Make this movement with a mesh or with bones.", is_part)
        user = next((o for o in bpy.data.objects if o.data == user.user), user)
    whose = f"{user.name} ({user.bl_rna.name.lower()})"
    if isinstance(user, bpy.types.Object):
        if user in shown_shapes():
            return lose(action, f"It moves {user.name}, which shows as a copy of a collection, and a model file does not hold movement of copies. Make the copies real in Blender (Object > Apply > Make Instances Real).", is_part)
        if user.name not in bpy.context.scene.objects or bpy.context.scene.objects[user.name] != user:
            scenes = [s.name for s in user.users_scene]
            whose = f"{user.name}, which is in {'the scene ' + scenes[0] if scenes else 'no scene'}"
        else:
            whose = f"{user.name}, which is {'a ' + user.type.lower().replace('_', ' ') if is_shown(user) else 'hidden'}"
    report["left_out"].append(f"{'part of ' if is_part else ''}{action.name}, because it belongs to {whose}")


def drop_empty_actions():
    """An animation without keyframes holds nothing that a file could hold. The .blend file itself keeps it."""
    for action in [a for a in bpy.data.actions if not any(len(curves) for _, curves in bags_of(a))]:
        report["left_out"].append(f"{action.name}, because it has no keyframes")
        bpy.data.actions.remove(action)


def offer_all_clips(owners):
    """For .glb Blender takes only the action in use and those on NLA tracks, so every other action gets a track."""
    for owner, own in owners.items():
        data = owner.animation_data
        alone = [t.strips[0].action for t in data.nla_tracks if len(t.strips) == 1 and not t.strips[0].mute]
        for action, slot in own.items():
            if action == data.action or action in alone or owner.library:
                continue
            track = data.nla_tracks.new()
            track.mute = True                               # so that the scene itself looks the same
            strip = track.strips.new(action.name, int(action.frame_range[0]), action)
            if slot:
                strip.action_slot = slot


def hold_what_clips_leave(owners):
    """Gives every .glb clip a key for each value that it leaves alone, because Blender shows those as they are now.

    Its exporter clears bones before each clip instead, and keeps other values as the clip before left them.
    """
    for owner, own in owners.items():
        if owner.library or not isinstance(owner, bpy.types.Object):
            continue
        held = {c.data_path for action in own for c in curves_of(action)}
        for bone in owner.pose.bones if owner.pose else ():
            if bone.matrix_basis != Matrix.Identity(4):
                turn = {"QUATERNION": "rotation_quaternion", "AXIS_ANGLE": "rotation_axis_angle"}.get(bone.rotation_mode, "rotation_euler")
                held |= {f'pose.bones["{bone.name}"].{name}' for name in ("location", turn, "scale")}
        now = {}
        for path in held:
            with contextlib.suppress(ValueError):           # an action may name a bone that is gone
                value = owner.path_resolve(path)
                if not isinstance(value, str):
                    now.update({(path, i): v for i, v in enumerate(value if hasattr(value, "__len__") else [value])})
        for action, slot in own.items():
            if action.library:
                continue
            first = action.frame_range[0]
            for curves in [curves for s, curves in bags_of(action) if s == slot]:
                keyed = {(c.data_path, c.array_index) for c in curves}
                for (path, i), value in now.items():
                    if (path, i) not in keyed:
                        curves.new(path, index=i).keyframe_points.insert(first, value)


def has_path(owner, curve):
    try:
        owner.path_resolve(curve.data_path)
        return True
    except ValueError:
        return False


def keep_clips_apart(owners):
    """For .fbx Blender gives every action to every object that has the same bones or channels.

    An empty curve for a property that only the owner has makes the action fit nobody else. Without an owner it fits nobody.
    """
    objects = {o: own for o, own in owners.items() if isinstance(o, bpy.types.Object)}
    number = 0
    for action in [a for a in bpy.data.actions if not a.library]:
        for slot, curves in bags_of(action):
            mine = [o for o, own in objects.items() if action in own and own[action] == slot]
            if any(o.library for o in mine):
                continue
            # Blender also leaves out an action that moves something that is gone, such as a deleted bone.
            dead = [c for c in curves if mine and not any(has_path(o, c) for o in mine)]
            if dead:                                        # without them the clip must last as long as before
                first, last = action.frame_range
                action.use_frame_range, action.frame_start, action.frame_end = True, first, last
            for curve in dead:
                curves.remove(curve)
            number += 1
            for owner in mine:
                owner[f"ludic_{number}"] = 0.0
            curves.new(f'["ludic_{number}"]')


class Player:
    """Plays one action at a time, and puts everything back where it was."""

    def __init__(self, owners):
        self.scene, self.frame = bpy.context.scene, (bpy.context.scene.frame_current, bpy.context.scene.frame_subframe)
        self.was = {
            o: (o.animation_data.action, getattr(o.animation_data, "action_slot", None), o.animation_data.use_nla)
            for o in owners if not o.library                # Blender locks linked objects
        }
        self.values = {}
        for owner in self.was:
            for path in {c.data_path for a in bpy.data.actions for c in curves_of(a)}:
                try:
                    value = owner.path_resolve(path)
                except ValueError:
                    continue
                self.values[owner, path] = value.copy() if hasattr(value, "copy") else value

    def reset(self):
        for (owner, path), value in self.values.items():
            is_custom = path.endswith('"]')
            holder, _, name = path[:-2].rpartition('["') if is_custom else path.rpartition(".")
            part = owner.path_resolve(holder) if holder else owner
            with contextlib.suppress(AttributeError, TypeError):   # some values are read-only
                if is_custom:
                    part[name] = value
                else:
                    setattr(part, name, value)

    def hold(self, playing):
        """Plays {owner: (action, slot)} and keeps everything else as it was when the file was saved."""
        for owner in self.was:
            owner.animation_data.use_nla = False
            set_action(owner, None)
        self.reset()
        for owner, (action, slot) in playing.items():
            set_action(owner, action, slot)

    def restore(self):
        for owner, (action, slot, use_nla) in self.was.items():
            set_action(owner, None)
            owner.animation_data.use_nla = use_nla
        self.reset()
        for owner, (action, slot, _) in self.was.items():
            set_action(owner, action, slot)
        self.scene.frame_set(self.frame[0], subframe=self.frame[1])


POINTS = 32                                                 # per object; enough to notice any turn
SECONDS_TO_LOOK = 120


def look(k):
    """Some points of every shown object, in metres, with its number of points and of face corners: {name: (points, sizes)}."""
    bpy.context.view_layer.update()
    found = {}
    for instance in shown_instances():
        mesh = instance.object.to_mesh()
        corners = numpy.empty(len(mesh.loops), dtype=numpy.int32)
        mesh.loops.foreach_get("vertex_index", corners)
        used = numpy.unique(corners)
        if len(used):
            points = numpy.empty(len(mesh.vertices) * 3, dtype=numpy.float32)
            mesh.vertices.foreach_get("co", points)
            some = points.reshape(-1, 3)[used[numpy.linspace(0, len(used) - 1, min(POINTS, len(used))).astype(int)]]
            turn = numpy.array(instance.matrix_world)
            found.setdefault(instance.object.original.name, []).append(((some @ turn[:3, :3].T + turn[:3, 3]) * k, len(used), len(corners)))
        instance.object.to_mesh_clear()
    return {
        name: (numpy.concatenate([points for points, _, _ in sets])[:: max(1, len(sets) // 8)], sum(s[1] for s in sets), sum(s[2] for s in sets))
        for name, sets in found.items()
    }


def changes_since(still, now):
    """How a moment differs from the model at rest. Only what moved has points here."""
    both = [n for n in now if n in still]
    as_before = [n for n in both if now[n][1:] == still[n][1:]]
    return {
        "shown": {n: now[n][0].round(5).tolist() for n in both if n not in as_before or float(numpy.abs(now[n][0] - still[n][0]).max()) > 1e-5},
        # Points that were cut apart, as by Edge Split, cannot be followed one by one.
        "regrouped": [n for n in both if n not in as_before and now[n][2] == still[n][2]],
        "reshaped": [n for n in both if now[n][2] != still[n][2]],
        "flickers": sorted(set(still) ^ set(now)),
    }


def moments_of(start, end):
    """Whole frames, because files hold those. All but the last are no simple share of the clip, where full turns look like none."""
    length = max(round(end - start), 0)
    uneven = [f for f in range(1, length) if math.gcd(f, length) == 1]
    return sorted({round(start) + min(uneven, key=lambda f: abs(f - share * length)) for share in (0.2, 0.45, 0.7) if uneven} | {round(end)})


TRANSFORM = ("location", "rotation_euler", "rotation_quaternion", "rotation_axis_angle", "scale", "delta_")


def what_only(action):
    """What an action changes when a model file can hold none of it, as a list of names."""
    paths = {c.data_path for c in curves_of(action)}
    if any(p.startswith((*TRANSFORM, "key_blocks[")) or p.startswith("pose.bones[") and p.split("].")[-1].startswith(TRANSFORM) for p in paths):
        return []
    return sorted({"the modifier " + p.split('"')[1] if p.startswith('modifiers["') else "visibility" if p.startswith("hide_") else p for p in paths})


def list_clips(owners, settings):
    """Every clip that the file should hold: its action, what carries it, what plays in it, its frames, and when it starts in the file."""
    scene = bpy.context.scene
    if "bake_anim" not in settings:
        together = {}                                       # a .glb clip holds everything that uses the same action
        for owner, own in owners.items():
            for action, slot in own.items():
                together.setdefault(action, {})[owner] = (action, slot)
        return [(a.name, None, playing, a.frame_range[:], 0) for a, playing in together.items()]
    keys, has_all = shape_keys_in_use(owners), settings["bake_anim_use_all_actions"]
    for action in {a for o, own in owners.items() if isinstance(o, bpy.types.Key) for a in own if has_all or a.name != scene.name}:
        lose(action, "It moves shape keys, and Blender writes those into an .fbx file only while they play. Export it from a .blend file of its own, or use a .glb file.")
    if not has_all:                                         # see prepare_animation
        return [(scene.name, None, keys, (scene.frame_start, scene.frame_end), scene.frame_start)]
    return [                                                # shape keys play along in every clip of an .fbx file
        (action.name, o, {**keys, o: (action, slot)}, action.frame_range[:], 0)
        for o, own in owners.items() if isinstance(o, bpy.types.Object) for action, slot in own.items()
    ]


def shape_keys_in_use(owners):
    return {o: (o.animation_data.action, getattr(o.animation_data, "action_slot", None)) for o in owners if isinstance(o, bpy.types.Key) and o.animation_data.action}


def measure_clips(owners, settings, k):
    """What Blender shows at rest and in every clip, so that Ludic can compare the finished file with it."""
    scene = bpy.context.scene
    seconds_per_frame = scene.render.fps_base / scene.render.fps
    clips = list_clips(owners, settings)
    player = Player(owners)
    rigs = [o for o in owners if isinstance(o, bpy.types.Object) and o.type == "ARMATURE" and owners[o]]
    # In a .glb file an animated rig stands in its rest position until a clip plays.
    resting = rigs if settings.get("export_rest_position_armature") else []
    for rig in resting:
        rig.data.pose_position = "REST"
    still = look(k)
    seen = {"still": {n: at.round(5).tolist() for n, (at, *_) in still.items()}, "clips": [], "linked": [], "too_slow": [], "moving": [], "flickers": []}
    until = time.monotonic() + SECONDS_TO_LOOK
    for action, carrier, playing, (start, end), first in clips:
        clip = {"action": action, "carrier": carrier, "only": what_only(bpy.data.actions[action]) if action in bpy.data.actions else [], "why": KEYED_BESIDE_RIG if carrier and carrier.type == "MESH" and is_rigged(carrier) else None}
        if any(o.library for o in playing):
            seen["linked"].append(clip)
            continue
        if time.monotonic() > until:
            seen["too_slow"].append(clip)
            continue
        player.hold(playing)
        for rig in [r for r in rigs if r in playing]:
            rig.data.pose_position = "POSE"
        clip.update(seconds=(end - start) * seconds_per_frame, moments=[])
        for frame in moments_of(start, end):
            scene.frame_set(frame)
            clip["moments"].append({"at": (frame - start + first) * seconds_per_frame, **changes_since(still, look(k))})
        seen["clips"].append(clip)
        for rig in resting:
            rig.data.pose_position = "REST"
    # Objects that move without any clip: by a driver, or because something hidden moves them.
    player.hold({})
    # What carries an action itself was compared above, or its animation is reported as lost.
    follows = {shape.name for shape in shown_shapes() if actions_on(shape) or any(owners.get(o) for o in lineage(shape))}
    for frame in [scene.frame_start, *moments_of(scene.frame_start, scene.frame_end)]:
        scene.frame_set(frame)
        changes = changes_since(still, look(k))
        seen["moving"] += [n for n in changes["shown"] if n not in follows and n not in seen["moving"]]
        seen["flickers"] += [n for n in changes["flickers"] if n not in seen["flickers"]]
    for rig in resting:
        rig.data.pose_position = "POSE"
    player.restore()
    return seen


def name_clips(seen):
    """The names that the clips have in the file. Only now, because some objects get another name for Unreal."""
    for clip in seen["clips"] + seen["linked"] + seen["too_slow"]:
        carrier = clip.pop("carrier")
        clip["name"] = f"{carrier.name}|{clip['action']}" if carrier else clip["action"]


def scale_location_keys(is_wanted, k):
    for action in bpy.data.actions:
        for curve in curves_of(action):
            if is_wanted(curve.data_path):
                for key in curve.keyframe_points:
                    key.co.y *= k
                    key.handle_left.y *= k
                    key.handle_right.y *= k
                curve.update()


def shown_points(owners):
    """Where every shown point is, at rest and in the middle of every animation. It proves that a resize changed nothing."""
    sets = {}

    def record(when):
        bpy.context.view_layer.update()
        for instance in shown_instances():
            obj = instance.object
            mesh = obj.to_mesh()
            points = numpy.empty(len(mesh.vertices) * 3, dtype=numpy.float32)
            mesh.vertices.foreach_get("co", points)
            turn = numpy.array(instance.matrix_world)
            sets.setdefault((when, obj.original.name), []).append(points.reshape(-1, 3) @ turn[:3, :3].T + turn[:3, 3])
            obj.to_mesh_clear()

    record("now")
    player = Player(owners)
    for owner, own in owners.items():
        for action, slot in own.items():
            player.hold({owner: (action, slot)})
            bpy.context.scene.frame_set(int(sum(action.frame_range) / 2))
            record((owner.name, action.name))
    player.restore()
    return {key: numpy.concatenate(points) for key, points in sets.items()}


def must_match(before, after, k, when):
    for key, points in before.items():
        now = after.get(key, ())
        size = max(float(numpy.abs(points).max()), 0.01) if len(points) else 1      # all of it can lie in one place
        if len(points) != len(now) or (len(points) and float(numpy.abs(now / k - points).max()) > size * 1e-3):
            blocked = next((f for f in findings if f["rule"] == "script-blocked"), None)
            if blocked:
                raise RuntimeError(f"{blocked['object']}: {blocked['message']}")
            raise RuntimeError(
                f"{key[1]} changes shape when it is made ready for Unreal ({when}). "
                "Look for drivers or constraints with fixed lengths."
            )


def make_plain_meshes():
    """Applies modifiers, and turns curves and text into meshes. They hold lengths of their own that cannot be resized."""
    graph = bpy.context.evaluated_depsgraph_get()
    used = {i.object.original for i in graph.object_instances} | set(bpy.context.view_layer.objects)
    for obj in [o for o in used if o.type == "MESH" and any(m.type != "ARMATURE" and m.show_viewport for m in o.modifiers)]:
        skins = [m for m in obj.modifiers if m.type == "ARMATURE" and m.show_viewport]
        for m in skins:
            m.show_viewport = False
        bpy.context.view_layer.update()
        graph = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
        for m in skins:
            m.show_viewport = True
        for m in [m for m in obj.modifiers if m.type != "ARMATURE"]:
            obj.modifiers.remove(m)
        obj.data = mesh
    others = [o for o in shown_shapes() if o.type != "MESH"]
    if others:
        for obj in bpy.context.view_layer.objects:
            obj.select_set(obj in others)
        bpy.context.view_layer.objects.active = others[0]
        bpy.ops.object.convert(target="MESH")


CONSTRAINT_LENGTHS = {
    "LIMIT_DISTANCE": ("distance",),
    "STRETCH_TO": ("rest_length",),                         # 0 means "measure it yourself"
    "LIMIT_LOCATION": ("min_x", "min_y", "min_z", "max_x", "max_y", "max_z"),
    "FLOOR": ("offset",),
}


def scale_constraints(owners, k):
    for owner in owners:
        for c in owner.constraints:
            for name in CONSTRAINT_LENGTHS.get(c.type, ()):
                setattr(c, name, getattr(c, name) * k)
            if c.type == "CHILD_OF":
                hold = c.inverse_matrix.copy()
                hold.translation *= k
                c.inverse_matrix = hold


def resize(k):
    """Makes every length k times larger, so that no object or bone needs a scale."""
    grow = Matrix.Scale(k, 4)
    for mesh in {o.data for o in bpy.data.objects if o.type == "MESH"}:
        mesh.transform(grow, shape_keys=True)
    for armature in bpy.data.armatures:
        armature.transform(grow)
    for obj in bpy.data.objects:
        obj.location *= k
        obj.delta_location *= k
        hold = obj.matrix_parent_inverse.copy()
        hold.translation *= k
        obj.matrix_parent_inverse = hold
        if obj.pose:
            for bone in obj.pose.bones:
                bone.location *= k
            scale_constraints(obj.pose.bones, k)
    scale_constraints(bpy.data.objects, k)
    for group in bpy.data.collections:
        group.instance_offset *= k
    scale_location_keys(lambda p: p.split(".")[-1] in ("location", "delta_location"), k)


def moves_itself(rig, own):
    """True when the armature object has animation of its own, beside its bones. `own` holds its actions."""
    return bool(rig.animation_data and rig.animation_data.drivers) or any(c.data_path.startswith(TRANSFORM) for a in own for c in curves_of(a))


def move_into_bones(rig, own):
    """Puts the place, turn and size of an armature object into its bones, because Unreal leaves the object itself out."""
    place = rig.matrix_world.copy()
    x, y, z = place.to_scale()
    if place == Matrix.Identity(4) or rig.constraints or moves_itself(rig, own) or max(abs(x - y), abs(x - z)) > 1e-5 or place.determinant() <= 0:
        return
    rig.data.transform(place)
    rig.matrix_world = Matrix.Identity(4)
    for bone in rig.pose.bones:
        bone.location *= x
        for c in bone.constraints:                          # only this length is measured in the armature's own size
            if c.type == "STRETCH_TO":
                c.rest_length *= x
    if rig.animation_data:
        scale_location_keys(lambda p: p.startswith("pose.bones") and p.endswith(".location"), x)
    for child in rig.children:
        hold = (Matrix.Scale(x, 4) if child.parent_type == "BONE" else place) @ child.matrix_parent_inverse
        if child.type == "MESH" and child.data.users == 1 and child.matrix_basis == Matrix.Identity(4):
            child.data.transform(hold, shape_keys=True)     # so no scale is left on the model itself
            hold = Matrix.Identity(4)
        child.matrix_parent_inverse = hold


def prepare_for_unreal(is_fbx, owners):
    """Gives Unreal clean bones: scale 1, and no bone made from the armature object."""
    rigs = [o for o in bpy.context.view_layer.objects if o.type == "ARMATURE" and o.visible_get()]
    units = bpy.context.scene.unit_settings
    k = (units.scale_length if units.system != "NONE" else 1) * (100 if is_fbx else 1)
    is_resized = abs(k - 1) > 1e-6
    if rigs or is_resized:
        linked = next((i for o in bpy.context.view_layer.objects for i in (o, o.data) if i and i.library), None)
        if linked:
            raise RuntimeError(
                f"{linked.name} is linked from {os.path.basename(linked.library.filepath)}, and Ludic must change it for Unreal. "
                "Select it in Blender, choose Object > Relations > Make Local > All, and export again."
            )
        make_plain_meshes()
        before = shown_points(owners)
        for rig in rigs:
            if rig.parent:                                  # Unreal makes a bone of everything above the first bone
                at = rig.matrix_world.copy()
                rig.parent = None
                rig.matrix_world = at
        bpy.context.view_layer.update()
        for rig in rigs:
            move_into_bones(rig, owners.get(rig, {}))
        must_match(before, shown_points(owners), 1, "its rig's place put into the bones")
        if is_resized:
            resize(k)
            must_match(before, shown_points(owners), k, "resized to centimetres")
    units.system, units.scale_length = "METRIC", 0.01 if is_fbx else 1
    if not is_fbx:
        return
    # Unreal leaves an object called "Armature" out of the skeleton. That is right for a rig with one top bone
    # that stays where it is. Of several top bones it would silently keep one, so then it needs another name.
    for obj in [o for o in bpy.data.objects if o.name.lower() == "armature"]:
        obj.name = "Rig"
    if len(rigs) == 1 and sum(not b.parent for b in rigs[0].data.bones) == 1 and not moves_itself(rigs[0], owners.get(rigs[0], {})):
        bpy.context.view_layer.update()
        if rigs[0].matrix_world == Matrix.Identity(4):
            rigs[0].name = "Armature"


def picture_behind(socket):
    """The texture node that a material input reads directly."""
    node = socket.links[0].from_node if socket.links else None
    return node if node and node.type == "TEX_IMAGE" and node.image else None


def flip_normal_maps(folder):
    """In Blender's normal maps green points up, in Unreal's down. Only the exported copy is changed."""
    made = {}
    nodes = [n for m in bpy.data.materials if m.users and m.node_tree for n in m.node_tree.nodes]
    for node in nodes:
        if node.type != "NORMAL_MAP" or getattr(node, "convention", "OPENGL") != "OPENGL":
            continue
        source = picture_behind(node.inputs["Color"])
        if not source:
            continue
        image = source.image
        if image.source not in {"FILE", "GENERATED"} or not len(image.pixels):
            add("normal-map-not-flipped", image.name, "Its green channel still points up. Turn on Flip Green Channel for it in Unreal.")
            continue
        if image not in made:
            pixels = numpy.empty(len(image.pixels), dtype=numpy.float32)
            image.pixels.foreach_get(pixels)
            pixels[1::image.channels] = 1 - pixels[1::image.channels]
            copy = bpy.data.images.new(image.name, *image.size, float_buffer=image.is_float, alpha=image.channels == 4)
            copy.colorspace_settings.name = "Non-Color"     # before the pixels, because changing it later empties the image
            copy.pixels.foreach_set(pixels)
            made[image] = copy
        source.image = made[image]
    still_used = {n.image for n in nodes if n.type == "TEX_IMAGE"}
    for image, copy in made.items():
        if image not in still_used:                         # so that the picture keeps its name in the file
            image.name, copy.name = image.name + "_before", image.name
        stem = os.path.splitext(os.path.basename(image_path(image)))[0]
        copy.file_format = "PNG"
        copy.filepath_raw = os.path.join(folder, stem + ("_flipped" if image in still_used else "") + ".png")
        copy.save()


def note_unreal_limits():
    for mat in bpy.data.materials:
        shader = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.users and mat.node_tree else None
        rough = picture_behind(shader.inputs["Roughness"]) if shader else None
        if rough:
            add("roughness-read-as-colour", rough.image.name, "Unreal reads this roughness picture as a colour when it comes in an .fbx file. Turn off sRGB for it in Unreal and connect it to Roughness.")


def export():
    if not report["triangles"]:
        raise RuntimeError("This file has no visible mesh to export.")
    out, target = JOB["out"], JOB["target"]
    if target == "unreal":
        has_rig = any(o.type == "ARMATURE" and o.visible_get() for o in bpy.context.view_layer.objects)
        ext = JOB.get("ext") or (".fbx" if has_rig else ".glb")
        if has_rig and ext.lower() != ".fbx":
            raise RuntimeError("It has a skeleton, and Unreal reads skeletons correctly only from .fbx files. Use a name that ends in .fbx.")
        target = "unreal" if ext.lower() == ".fbx" else "unreal-static"
        out += ext
    is_fbx = target in ("unity", "unreal")
    report["file"] = os.path.basename(out)
    owners = find_owners(is_fbx)
    settings = prepare_animation(SETTINGS[target])
    if not is_fbx:
        settings = dict(settings, export_rest_position_armature=not any(is_posed(o) for o in bpy.context.view_layer.objects if not owners.get(o)))
        if any(o.library for o in owners):                  # Ludic cannot offer clips to a linked rig
            settings["export_anim_single_armature"] = True
    unit = bpy.context.scene.unit_settings
    scale = unit.scale_length if unit.system != "NONE" else 1
    # All of this looks at the model as the user sees it, so it comes before Ludic changes anything for the export.
    report["advice"] = {o.name: advice_on_movement(o) for o in shown_shapes()}
    report["how_to_hide"] = {o.name: how_to_hide(o) for o in bpy.data.objects}
    report["copies_from_nodes"] = uses_copies_from_nodes()
    report["hidden_originals"] = [] if is_fbx else hidden_originals()
    seen = measure_clips(owners, settings, scale if target not in ("godot", "web") else 1)
    if target.startswith("unreal"):
        prepare_for_unreal(is_fbx, owners)
    name_clips(seen)
    report["seen"] = seen
    report_scales()                                         # only now, because some scales were put right above
    if is_fbx:
        images = os.path.join(os.path.dirname(JOB["report"]), "images")
        os.mkdir(images)
        give_images_own_files(images)
        if target == "unreal":
            note_unreal_limits()
            flip_normal_maps(images)
        report["pictures"] = list_pictures(shown_pictures()[0])     # under the names they have by now
        keep_clips_apart(owners)
        # Blender plays one action at a time, but NLA tracks and the actions of other objects would mix into it.
        Player(owners).hold(shape_keys_in_use(owners))
        with without_private_folders(out):
            bpy.ops.export_scene.fbx(filepath=out, **settings)
        return
    if target != "unreal-static" and abs(scale - 1) > 0.0001:
        add("unit-scale", None, f"The scene's unit scale is {scale:g}, which .glb files ignore, so the model arrives {1 / scale:g} times too large. Set it to 1 in Scene Properties and scale the model instead.")
    drop_notes_inside()
    hold_what_clips_leave(owners)
    offer_all_clips(owners)
    render = bpy.context.scene.render
    render.fps_base = 1 / render.fps_base                   # Blender's .glb exporter multiplies by this number instead of dividing
    bpy.ops.export_scene.gltf(filepath=out, **settings)


def is_posed(rig):
    """A pose without keyframes is part of the model. In a .glb file it is lost unless Blender writes it as the rest pose."""
    if rig.type != "ARMATURE" or not rig.visible_get():
        return False
    return any(abs(a - b) > 1e-4 for bone in rig.pose.bones for x, y in zip(bone.matrix, bone.bone.matrix_local) for a, b in zip(x, y))


def hidden_objects():
    """Objects of this scene that are left out because they do not show, also those in a collection that is switched off."""
    shown = set(shown_shapes())
    in_view = set(bpy.context.view_layer.objects)
    return [o.name for o in bpy.context.scene.objects if o.type in SHAPES | {"ARMATURE"} | set(NOT_IN_FILES) and o not in shown and not (o in in_view and o.visible_get())]


report = {"blender": bpy.app.version_string, "physics": [], "not_played": [], "unclear": {}, "lost": [], "left_out": []}
try:
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for armature in bpy.data.armatures:
        armature.pose_position = "POSE"                     # in Rest Position no clip would move
    drop_empty_actions()
    report["triangles"], report["size_m"] = inspect()
    report["clips"] = [a.name for a in bpy.data.actions]
    report["hidden"] = hidden_objects()
    if JOB.get("out"):
        export()
    else:
        report_scales()
except Exception as error:
    report["error"] = str(error)
report["findings"] = findings
with open(JOB["report"], "w", encoding="utf-8") as f:
    json.dump(report, f)
