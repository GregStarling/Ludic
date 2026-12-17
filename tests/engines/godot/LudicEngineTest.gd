extends Node
## Plays the starter for "npm run test:godot" and writes down what happened. Without --ludic-engine-test it does nothing.
## Headless Godot counts as a program. In the person parts this test plays the part of a person, so it says so to the bridge.
## It comes before LudicBridge among the autoloads, so it can set up the bridge before the bridge starts.

var _mode: String = ""
var _steps_seen: int = 0
var _jumps: Array = []
var _watch_jumps: bool = false

func _init() -> void:
	process_mode = Node.PROCESS_MODE_PAUSABLE # like the nodes of a game, so it counts only the steps that the game gets

func _enter_tree() -> void:
	_mode = _argument("ludic-engine-test")
	if _mode == "consent":
		get_tree().root.child_entered_tree.connect(_set_up_bridge)

## As in a build that runs outside the editor: the question opens at the start, and nothing is kept before the answer.
func _set_up_bridge(node: Node) -> void:
	if node.name == "LudicBridge":
		node.set("_is_editor", false)

func _ready() -> void:
	if _mode == "":
		return
	for i in 3:
		await get_tree().process_frame
	var report: Dictionary = {}
	match _mode:
		"studio":
			report = await _studio_part()
		"person":
			report = await _person_part(false)
		"returning":
			report = await _person_part(true)
		"consent":
			report = await _consent_part()
		"play":
			report = await _play_part()
		"models":
			report = _models()
	report["godot"] = Engine.get_version_info()["string"]
	report["user_dir"] = OS.get_user_data_dir()
	report["session_id"] = LudicBridge._session_id
	var f := FileAccess.open(_argument("ludic-report"), FileAccess.WRITE)
	f.store_string(JSON.stringify(report, "  "))
	f.close()
	get_tree().quit()

func _physics_process(_delta: float) -> void:
	_steps_seen += 1
	# The step in which the game sees the jump key as just pressed.
	if _watch_jumps and Input.is_action_just_pressed("ui_accept"):
		_jumps.append(LudicBridge._current_step())

func _argument(wanted: String) -> String:
	for one in OS.get_cmdline_user_args():
		if one.begins_with("--" + wanted + "="):
			return one.substr(wanted.length() + 3)
	return ""

## Real time, because the game runs faster than that with --fixed-fps.
func _wait_ms(ms: int) -> void:
	var until: int = Time.get_ticks_msec() + ms
	while Time.get_ticks_msec() < until:
		await get_tree().process_frame

## Game time.
func _wait(seconds: float) -> void:
	await get_tree().create_timer(seconds, true).timeout

func _steps(count: int) -> void:
	for i in count:
		await get_tree().physics_frame

func _key(keycode: int, pressed: bool) -> void:
	var key := InputEventKey.new()
	key.keycode = keycode
	key.physical_keycode = keycode
	key.pressed = pressed
	Input.parse_input_event(key)

func _tap(keycode: int) -> void:
	_key(keycode, true)
	await _steps(2)
	_key(keycode, false)
	await _steps(2)

func _x() -> float:
	return float(LudicBridge.state().get("x", 0.0))

## Studio is restarted by the test while this runs. Everything here is play by a program.
func _studio_part() -> Dictionary:
	var out: Dictionary = {}
	# Numbers that JSON does not have, and an object where Studio wants a text: neither may stop the sending.
	# String.split() gives a packed array, which is no Array in Godot, but JSON writes it as one.
	LudicBridge.track_event("test_odd", {"x": INF, "y": NAN, "cause": {"where": "pit"}, "zone": "spikes,fire".split(",")})
	out["after_nan"] = LudicBridge.set_param("moveSpeed", NAN)
	for count in range(1, 61):
		LudicBridge.track_event("test_count", {"count": count})
		await _wait_ms(50)
	# 2. Two quick changes, then the same value again, then back.
	var before: float = LudicBridge.get_param("moveSpeed")
	out["move_speed_before"] = before
	LudicBridge.set_param("moveSpeed", 300.0)
	LudicBridge.set_param("moveSpeed", 310.0)
	await _wait_ms(700)
	LudicBridge.set_param("moveSpeed", 310.0)
	await _wait_ms(700)
	LudicBridge.set_param("moveSpeed", before)
	await _wait_ms(700)
	# 1. The player's own restart. R is not the first action of the new attempt; a gamepad button later is.
	await _tap(KEY_R)
	await _wait_ms(200)
	var button := InputEventJoypadButton.new()
	button.button_index = JOY_BUTTON_X
	button.pressed = true
	Input.parse_input_event(button)
	await _steps(2)
	button = InputEventJoypadButton.new()
	button.button_index = JOY_BUTTON_X
	Input.parse_input_event(button)
	await _steps(2)
	# 1 and 5. Into the pit, then the starter's timer starts again.
	out["fail_run"] = await LudicBridge.drive(_argument("ludic-fail-plan"))
	out["after_fail"] = await LudicBridge.step(40)
	# 5. Nobody presses anything for four seconds of game time.
	LudicBridge.resume()
	await _steps(240)
	LudicBridge.pause()
	out["win_run"] = await LudicBridge.drive(_argument("ludic-win-plan"))
	# 4. Everything has to arrive before the game ends.
	var until: int = Time.get_ticks_msec() + 30000
	while Time.get_ticks_msec() < until and (LudicBridge.get_connection()["waiting"] > 0 or LudicBridge.get_connection()["pictures_waiting"] > 0):
		await get_tree().process_frame
	out["connection"] = LudicBridge.get_connection()
	out["events"] = LudicBridge.events
	return out

func _texts() -> Array:
	var found: Array = []
	if LudicBridge._prompt == null:
		return found
	for node in LudicBridge._prompt.find_children("*", "Label", true, false):
		found.append(node.text)
	return found

func _press(text: String) -> bool:
	if LudicBridge._prompt == null:
		return false
	for node in LudicBridge._prompt.find_children("*", "Button", true, false):
		if node.text == text:
			node.pressed.emit()
			return true
	return false

func _person_part(returning: bool) -> Dictionary:
	var out: Dictionary = {}
	LudicBridge._is_bot = false
	LudicBridge.ask_tester()
	out["prompt"] = _texts()
	if returning:
		out["pressed"] = _press("That was me")
		out["question"] = _texts()
		_press("I wanted to")
	else:
		out["pressed"] = _press("I am a person, and that is fine")
	out["source"] = LudicBridge.play_source()
	out["tester"] = LudicBridge._tester_name
	if returning:
		out["events"] = LudicBridge.events
		return out
	# 6. A person records with real key events: right to the pit, a jump, right to the goal, then nothing pressed for a moment.
	out["seed"] = LudicBridge.start_recording(7)
	_watch_jumps = true
	_key(KEY_RIGHT, true)
	var frames := 0
	while _x() < 400.0 and frames < 300:
		await get_tree().physics_frame
		frames += 1
	_key(KEY_SPACE, true)
	await _steps(12)
	_key(KEY_SPACE, false)
	frames = 0
	while LudicBridge.state().get("won", false) != true and frames < 600:
		await get_tree().physics_frame
		frames += 1
	_key(KEY_RIGHT, false)
	await _steps(10)
	out["recording"] = LudicBridge.stop_recording()
	out["recording_file"] = ProjectSettings.globalize_path(LudicBridge.last_recording_file)
	out["jumps_live"] = _jumps.duplicate()
	out["press_shift"] = LudicBridge._press_shift
	_jumps.clear()
	var before: int = LudicBridge.events.size()
	# A person holds Right through the replay and presses 2 in the middle of it. Neither may change it.
	var variant_before := LudicBridge.active_variant
	_key(KEY_RIGHT, true)
	get_tree().create_timer(0.3, true).timeout.connect(_press_two)
	out["replay"] = await LudicBridge.replay(out["recording"])
	_key(KEY_RIGHT, false)
	_watch_jumps = false
	out["jumps_replayed"] = _jumps.duplicate()
	out["variant_after_replay"] = [variant_before, LudicBridge.active_variant]
	out["added_by_replay"] = LudicBridge.events.slice(before)
	out["compare"] = await LudicBridge.compare_replay(out["recording"], "B")
	out["compare_missing"] = await LudicBridge.compare_replay(out["recording"], "no-such-variant")
	out["source_after_replay"] = LudicBridge.play_source()
	# A restart key in the middle of a recording: the recording begins again there.
	LudicBridge.start_recording(3)
	_key(KEY_RIGHT, true)
	await _steps(30)
	await _tap(KEY_R)
	await _steps(10)
	_key(KEY_RIGHT, false)
	out["restarted_recording"] = LudicBridge.stop_recording()
	# The keys 2 and 1 switch variants.
	await _tap(KEY_2)
	out["variant_after_key_2"] = LudicBridge.active_variant
	await _tap(KEY_1)
	out["variant_after_key_1"] = LudicBridge.active_variant
	out["events"] = LudicBridge.events
	return out

func _press_two() -> void:
	_key(KEY_2, true)
	_key(KEY_2, false)

## In a window and as if outside the editor: the question opens at the start, nothing is sent or saved before the answer,
## and "Do not record my play" deletes what Studio got.
func _consent_part() -> Dictionary:
	var out: Dictionary = {}
	var file := "user://ludic-playtest-%s.json" % LudicBridge._session_id
	out["asked_at_start"] = LudicBridge.is_asking_tester()
	out["source_at_start"] = LudicBridge.play_source()
	var from := _x()
	Input.action_press("ui_right")
	await _steps(20)
	Input.action_release("ui_right")
	out["way_while_asked"] = _x() - from
	# The game's jump key and Enter must not answer the question.
	await _tap(KEY_SPACE)
	await _tap(KEY_ENTER)
	out["asked_after_keys"] = LudicBridge.is_asking_tester()
	out["source_after_keys"] = LudicBridge.play_source()
	LudicBridge.track_event("test_waiting")
	await _wait_ms(1500)
	out["sent_while_asked"] = LudicBridge._has_sent
	out["waiting_while_asked"] = LudicBridge.get_connection()["waiting"]
	# A recording holds the player's inputs, so it waits for the answer too.
	out["recording_while_asked"] = LudicBridge.start_recording(5)
	LudicBridge._save_at_end()
	out["file_while_asked"] = FileAccess.file_exists(file)
	out["export_while_asked"] = LudicBridge.export_playtest_bundle()
	# On the maker's computer play is sent at once. Then the tester refuses.
	LudicBridge._is_editor = true
	var until: int = Time.get_ticks_msec() + 20000
	while Time.get_ticks_msec() < until and LudicBridge.get_connection()["waiting"] > 0:
		await get_tree().process_frame
	out["sent_before_refusal"] = LudicBridge._events_sent
	LudicBridge._save_at_end()
	out["file_before_refusal"] = FileAccess.file_exists(file)
	out["pressed"] = _press("Do not record my play")
	until = Time.get_ticks_msec() + 20000
	while Time.get_ticks_msec() < until and LudicBridge._forget_due:
		await get_tree().process_frame
	out["forget_due"] = LudicBridge._forget_due
	out["not_recorded"] = LudicBridge.is_not_recorded()
	out["status"] = LudicBridge._connection_text()
	LudicBridge.track_event("test_after_refusal")
	LudicBridge._save_at_end()
	out["events_after"] = LudicBridge.events.size()
	out["waiting_after"] = LudicBridge.get_connection()["waiting"]
	out["recording_after"] = LudicBridge.start_recording(5)
	out["file_after"] = FileAccess.file_exists(file)
	LudicBridge.ask_tester()
	out["asked_again"] = LudicBridge.is_asking_tester()
	return out

# --- Variants, errors, slow frames and driving through the calls, without a window ---

func _player() -> Node2D:
	return get_tree().current_scene.find_child("*Player*", true, false)

func _run_right(seconds: float) -> float:
	var from := _player().position.x
	Input.action_press("ui_right")
	await _wait(seconds)
	Input.action_release("ui_right")
	var way := _player().position.x - from
	await _wait(0.3)
	return way

func _saved() -> Dictionary:
	var file: String = LudicBridge.export_playtest_bundle()
	var bundle: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(file))
	DirAccess.remove_absolute(file)
	return bundle

func _play_part() -> Dictionary:
	var out: Dictionary = {}
	await _wait(0.5)
	out["variants"] = []
	for wanted in ["default", "B", "C", "A", "no-such-variant"]:
		var accepted: bool = LudicBridge.apply_variant(wanted)
		out["variants"].append({"name": wanted, "accepted": accepted, "active": LudicBridge.active_variant, "values": LudicBridge.values.duplicate()})
	LudicBridge.apply_variant("A")
	out["way"] = await _run_right(0.5)
	push_error("pushed on purpose")
	_break()
	OS.delay_msec(200)
	await _wait(0.5)
	out["saved"] = _saved()

	# A program plays, through the calls instead of a drive file. The errors above mean that "passed" stays false from here on.
	await LudicBridge.reset(5)
	out["after_reset"] = LudicBridge.state()
	var before: int = _steps_seen
	out["sixty"] = await LudicBridge.step(60, {"move": 1})
	out["sixty_seen"] = _steps_seen - before
	LudicBridge.pause()
	before = _steps_seen
	await _wait_ms(300)
	out["seen_while_paused"] = _steps_seen - before
	LudicBridge.resume()
	await _wait(0.3)
	out["seen_after_resume"] = _steps_seen - before
	out["until"] = await LudicBridge.run_until({"state": "failed", "equals": true}, 600, {"move": 1})
	# reset() without a seed keeps the present one.
	out["after_reset_again"] = (await LudicBridge.reset())["final_state"]
	# A game that does not listen for a reset gets its scene loaded again.
	for one in LudicBridge.reset_requested.get_connections():
		LudicBridge.reset_requested.disconnect(one["callable"])
	var old := get_tree().current_scene.get_instance_id()
	out["after_reload"] = await LudicBridge.reset(6)
	out["scene_is_new"] = get_tree().current_scene.get_instance_id() != old
	return out

func _break() -> void:
	var nothing = null
	nothing.fail_on_purpose()

# --- Models ---

## Unity's axes, so that unity/compare.mjs can read this: Godot's X points the other way, and its pictures start at the top.
func _place(v: Vector3) -> Dictionary:
	return {"x": -v.x, "y": v.y, "z": v.z}

func _axes(v: Vector3) -> Dictionary:
	return {"x": v.x, "y": v.y, "z": v.z}

func _models() -> Dictionary:
	var found: Array = []
	for file in DirAccess.get_files_at("res://models"):
		if file.get_extension() in ["glb", "fbx"]:
			found.append(_describe("res://models/" + file))
	return {"models": found}

func _describe(file: String) -> Dictionary:
	var model: Node3D = load(file).instantiate()
	add_child(model)
	var meshes := model.find_children("*", "MeshInstance3D", true, false)
	if model is MeshInstance3D:
		meshes.push_front(model)
	var found := {"name": file.get_file().get_basename(), "scale": _axes(model.scale), "rotation": _axes(model.rotation_degrees), "objectsNotAtScaleOne": [], "parts": [], "corners": [], "bones": [], "clips": []}
	for node in [model] + model.find_children("*", "Node3D", true, false):
		if not node.scale.is_equal_approx(Vector3.ONE):
			found["objectsNotAtScaleOne"].append(node.name)
	for mesh in meshes:
		var corners := _corners(mesh)
		found["parts"].append(_part(mesh, corners, model))
		for c in corners:
			var n: Vector3 = c[1]
			found["corners"].append_array([-c[0].x, c[0].y, c[0].z, -n.x, n.y, n.z, c[2].x, 1.0 - c[2].y])
	found["bones"] = _bones(model)
	for player in model.find_children("*", "AnimationPlayer", true, false):
		for clip in player.get_animation_list():
			var length: float = player.get_animation(clip).length
			var moments := []
			for seconds in [0.0, 0.25, 0.5, length]:
				player.play(clip)
				player.seek(seconds, true)
				var points := []
				for mesh in meshes:
					for c in _corners(mesh):
						points.append(_place(c[0]))
				moments.append({"seconds": seconds, "points": points, "bones": _bones(model)})
			found["clips"].append({"name": clip, "seconds": length, "moments": moments})
	model.queue_free()
	return found

## Every corner of every triangle as it shows now: place, normal and UV. Godot moves skinned points on the graphics card, so this repeats its sum.
func _corners(mesh: MeshInstance3D) -> Array:
	var rig: Skeleton3D = mesh.get_node_or_null(mesh.skeleton) as Skeleton3D if mesh.skin != null else null
	var moves := []
	if rig != null:
		for i in mesh.skin.get_bind_count():
			var bone := mesh.skin.get_bind_bone(i)
			if bone < 0:
				bone = rig.find_bone(mesh.skin.get_bind_name(i))
			moves.append(rig.global_transform * rig.get_bone_global_pose(bone) * mesh.skin.get_bind_pose(i))
	var found := []
	for s in mesh.mesh.get_surface_count():
		var a := mesh.mesh.surface_get_arrays(s)
		var per_point: int = a[Mesh.ARRAY_BONES].size() / a[Mesh.ARRAY_VERTEX].size() if rig != null else 0
		for i in a[Mesh.ARRAY_INDEX]:
			var place := Vector3.ZERO
			var normal := Vector3.ZERO
			if rig == null:
				place = mesh.global_transform * a[Mesh.ARRAY_VERTEX][i]
				normal = mesh.global_transform.basis.inverse().transposed() * a[Mesh.ARRAY_NORMAL][i]
			for k in per_point:
				var weight: float = a[Mesh.ARRAY_WEIGHTS][i * per_point + k]
				var move: Transform3D = moves[a[Mesh.ARRAY_BONES][i * per_point + k]]
				place += weight * (move * a[Mesh.ARRAY_VERTEX][i])
				normal += weight * (move.basis * a[Mesh.ARRAY_NORMAL][i])
			var uv: Vector2 = a[Mesh.ARRAY_TEX_UV][i] if a[Mesh.ARRAY_TEX_UV] != null else Vector2.ZERO
			found.append([place, normal.normalized(), uv])
	return found

func _part(mesh: MeshInstance3D, corners: Array, model: Node3D) -> Dictionary:
	var volume := 0.0
	# Positive when the faces point outwards. Godot's front faces turn clockwise.
	for i in range(0, corners.size(), 3):
		volume -= corners[i][0].dot(corners[i + 1][0].cross(corners[i + 2][0])) / 6.0
	var names := []
	var width := ""
	for s in mesh.mesh.get_surface_count():
		var material := mesh.get_active_material(s)
		names.append(material.resource_name if material != null else "")
		if material is BaseMaterial3D and material.albedo_texture != null:
			width = str(material.albedo_texture.get_width())
	var parent := mesh.get_parent()
	return {"name": mesh.name, "parent": "" if mesh == model or parent == model or parent is Skeleton3D else str(parent.name), "material": ", ".join(names), "texture": width, "volume": volume}

func _bones(model: Node3D) -> Array:
	var found := []
	for rig in model.find_children("*", "Skeleton3D", true, false):
		for i in rig.get_bone_count():
			found.append({"name": rig.get_bone_name(i), "position": _place(rig.global_transform * rig.get_bone_global_pose(i).origin)})
	return found
