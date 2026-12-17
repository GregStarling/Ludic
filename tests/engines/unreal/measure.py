"""Runs inside Unreal. Imports models with Unreal's own default settings and writes down what arrived."""
import json
import math
import os
import traceback

import unreal

with open(os.environ["LUDIC_TEST_JOB"], encoding="utf-8") as f:
    JOB = json.load(f)
MESHES, ASSETS, WEIGHTS = unreal.GeometryScript_MeshQueries, unreal.GeometryScript_AssetUtils, unreal.GeometryScript_BoneWeights
POSES, CLIPS, MATERIALS = unreal.AnimPoseExtensions, unreal.AnimationLibrary, unreal.MaterialEditingLibrary


def three(v):
    return [round(v.x, 5), round(v.y, 5), round(v.z, 5)]


def degrees(turn):
    return round(math.degrees(2 * math.acos(min(1, abs(turn.w)))), 2)


def array_in(result):
    return next(x for x in (result if isinstance(result, tuple) else (result,)) if isinstance(x, unreal.Array))


def read_mesh(asset, kind):
    mesh = unreal.DynamicMesh()
    is_static = isinstance(asset, unreal.StaticMesh)
    if is_static and not asset.get_num_triangles(0):
        return mesh                                         # reading an empty static mesh stops the whole editor
    read = ASSETS.copy_mesh_from_static_mesh_v2 if is_static else ASSETS.copy_mesh_from_skeletal_mesh
    read(asset, mesh, unreal.GeometryScriptCopyMeshFromAssetOptions(), unreal.GeometryScriptMeshReadLOD(kind, 0))
    return mesh


def corners(mesh):
    """Every triangle corner: place, normal, UV and the number of its point."""
    found = []
    for t in unreal.GeometryScript_List.convert_index_list_to_array(MESHES.get_all_triangle_i_ds(mesh)[1]):
        places = MESHES.get_triangle_positions(mesh, t)[1:4]
        points = MESHES.get_triangle_indices(mesh, t)[0]
        normals = MESHES.get_triangle_normals(mesh, t)[1:4]
        uvs = MESHES.get_triangle_u_vs(mesh, 0, t)
        for i, point in enumerate((points.x, points.y, points.z)):
            uv = [round(uvs[i].x, 5), round(uvs[i].y, 5)] if uvs[3] else [0, 0]
            found.append([*three(places[i]), *(three(normals[i]) if normals else [0, 0, 0]), *uv, point])
    return found


def pictures(material):
    found = {}
    if isinstance(material, unreal.MaterialInstanceConstant):
        for name in MATERIALS.get_texture_parameter_names(material):
            t = MATERIALS.get_material_instance_texture_parameter_value(material, name)
            if t and t.get_path_name().startswith("/Game/"):
                found[str(name)] = {
                    "name": t.get_name(), "width": t.blueprint_get_size_x(), "is_colour": t.get_editor_property("srgb"),
                    "is_normal_map": t.get_editor_property("compression_settings") == unreal.TextureCompressionSettings.TC_NORMALMAP,
                }
    return found


def describe_mesh(asset):
    is_static = isinstance(asset, unreal.StaticMesh)
    slots = asset.static_materials if is_static else asset.materials
    return {
        "name": asset.get_name(),
        "pictures": [pictures(s.material_interface) for s in slots],
        # What a player sees, after Unreal has built the mesh. The imported data looks right even when this is wrong.
        "corners": corners(read_mesh(asset, unreal.GeometryScriptLODType.RENDER_DATA)),
        "shape_keys": [] if is_static else [str(n) for n in asset.get_all_morph_target_names()],
        "has_physics": None if is_static else bool(asset.get_editor_property("physics_asset")),
    }


def describe_clip(clip, asset, bones, moments):
    """Where bones and points are at some moments, with the compression that a finished game has."""
    mesh = read_mesh(asset, unreal.GeometryScriptLODType.SOURCE_MODEL)
    options = unreal.AnimPoseEvaluationOptions()
    options.optional_skeletal_mesh = asset
    options.evaluation_type = unreal.AnimDataEvalType.COMPRESSED
    points = corners(mesh)
    pulls = {i: [(w.bone_index, w.weight) for w in array_in(WEIGHTS.get_vertex_bone_weights(mesh, i))] for i in {c[8] for c in points}}
    result = {"name": clip.get_name(), "seconds": CLIPS.get_sequence_length(clip), "moments": {}}
    for moment in moments:
        if moment > result["seconds"] + 0.001:
            continue
        pose = POSES.get_anim_pose_at_time(clip, moment, options)
        now = [POSES.get_bone_pose(pose, b.name, unreal.AnimPoseSpaces.WORLD) for b in bones]
        moved = []
        for c in points:
            at, total = unreal.Vector(*c[:3]), unreal.Vector()
            for i, weight in pulls[c[8]]:
                total += now[i].transform_location(bones[i].world_transform.inverse_transform_location(at)) * weight
            moved.append(three(total))
        result["moments"][moment] = {"points": moved, "bones": {str(b.name): three(t.translation) for b, t in zip(bones, now)}}
    return result


def import_model(item):
    place = "/Game/LudicTest/" + item["id"]
    task = unreal.AssetImportTask()
    task.filename, task.destination_path = item["file"], place
    task.automated, task.save, task.replace_existing = True, False, True
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    assets = [d.get_asset() for d in unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_path(place, recursive=True)]
    of = lambda kind: [a for a in assets if isinstance(a, kind)]  # noqa: E731
    skins = of(unreal.SkeletalMesh)
    result = {
        "static": [describe_mesh(a) for a in of(unreal.StaticMesh)],
        "skeletal": [describe_mesh(a) for a in skins],
        "skeletons": len(of(unreal.Skeleton)), "bones": [], "clips": [],
    }
    if skins:
        bones = array_in(WEIGHTS.get_all_bones_info(read_mesh(skins[0], unreal.GeometryScriptLODType.SOURCE_MODEL)))
        result["bones"] = [{"name": str(b.name), "at": three(b.world_transform.translation), "scale": three(b.local_transform.scale3d), "turn": degrees(b.local_transform.rotation)} for b in bones]
        result["clips"] = [describe_clip(a, skins[0], bones, item["moments"]) for a in of(unreal.AnimSequence)]
    return result


report = {"engine": unreal.SystemLibrary.get_engine_version(), "models": {}}
for job_item in JOB["models"]:
    try:
        report["models"][job_item["id"]] = import_model(job_item)
    except Exception:
        report["models"][job_item["id"]] = {"error": traceback.format_exc()}
with open(JOB["report"], "w", encoding="utf-8") as f:
    json.dump(report, f)
