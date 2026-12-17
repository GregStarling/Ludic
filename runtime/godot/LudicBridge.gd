extends Node
## Ludic Bridge for Godot 4 (v2.0.0)
## Drop-in Autoload script for live tuning (res://ludic.tuning.json),
## A/B variant hotkeys (1/2/3), hesitation telemetry, and Playtest Bundle export.
## A program can play the game through pause, resume, step, reset, run_until, state and drive (handbook LUDIC-M08).
## A run can be recorded, replayed and compared with another variant (handbook LUDIC-M09).

## Ends every run that steps, resets or drives the game.
signal drive_done(result: Dictionary)
## An input of a drive file changed. "drive_actions" already presses the input actions of the project.
signal drive_input(action: String, value: float)
## Start the level again with this seed. Without a listener, Ludic loads the scene again.
signal reset_requested(seed_value: int)

const STEPS_PER_SECOND := 60.0
const REPORT_SECONDS := 10.0
const LONG_FRAME_MS := 100.0
const MAX_ERRORS := 20
const MAX_INPUT_WAIT_MS := 1000.0
## Upper limits in milliseconds, the same in all engines. One more count holds everything above.
const FRAME_LIMITS := [4, 6, 8, 9, 10, 12, 14, 16, 17, 18, 20, 22, 25, 28, 30, 33, 34, 36, 40, 45, 50, 60, 75, 100, 150, 200, 300, 500, 1000]
const FOLLOW_ERRORS := """extends Logger
var on_error: Callable
func _log_error(function: String, file: String, line: int, code: String, rationale: String, _editor_notify: bool, error_type: int, _backtraces: Array) -> void:
	if error_type >= 2 or function == "push_error":
		on_error.call(rationale if rationale != "" else code, "%s:%d" % [file.get_file(), line])
"""
## Runs after the nodes of the game in each step, for engine versions in which a press made by a script only counts in the next step.
const AFTER_STEP := """extends Node
var on_step: Callable
func _physics_process(_delta: float) -> void:
	on_step.call()
"""
## Event fields that Studio takes only as a text or a number.
const PLAIN_FIELDS := ["cause", "zone", "state", "chosen_variant"]

## The most events in one message to Studio. Nothing is dropped: the rest follows in the next one.
const MAX_WAITING := 500
## The same text as in the handbook (LUDIC-M12, Testers' privacy) and in the other engines. %s is the player's code.
const CONSENT := "This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, %s, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game."
## The player's code and the days on which they played. user:// belongs to this game, so every game has its own.
const PLAYER_FILE := "user://ludic-player.json"
const PLAYER_LETTERS := "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
## Sliders and repeated calls pass many values on their way. Changes within this time are one event.
const CHANGE_WAIT_MS := 400
const PICTURE_EVENTS := {"attempt_win": "win", "attempt_fail": "fail", "hesitation": "hesitation"}
const MAX_PICTURE_WIDTH := 1280
const MAX_PICTURE_CHARS := 900000
const MAX_WAITING_PICTURES := 5
const RUN_EVENTS := {"win": ["attempt_win"], "fail": ["attempt_fail"], "end": ["attempt_win", "attempt_fail"]}
const CLOCKS := ["frame", "time_ms", "seed"]

@export var tuning_path: String = "res://ludic.tuning.json"
@export var bridge_url: String = "http://" + "127.0.0.1:4173/api/telemetry"
@export var sync_to_studio: bool = false
@export var hesitation_threshold_sec: float = 3.0
## Outside the editor, asks at the start who is playing. Nothing is sent or saved before the answer, and play counts as human only after it.
## Turn this off for players who are not testers: then nothing is kept outside the editor, unless the game calls export_playtest_bundle().
@export var ask_tester_at_start: bool = true
## Which input actions a drive file presses, and a recording reads. Two names are the actions for below and above zero.
@export var drive_actions: Dictionary = {"move": ["ui_left", "ui_right"], "jump": ["ui_accept"]}

## Returns a Dictionary with what matters to the outcome, such as a position or a score. Leave clocks out, because Ludic adds them.
var state_provider: Callable = Callable()

var tuning: Dictionary = {}
var active_variant: String = "default"
var values: Dictionary = {}
var events: Array = []
## Where the playtest bundle and the last recording were saved.
var playtest_file: String = ""
var last_recording_file: String = ""

var _session_id: String = ""
var _started_at: String = ""
var _start_msec: int = 0
var _in_active_play: bool = false
var _first_action_sent: bool = false
var _idle_sec: float = 0.0
var _hesitation_logged: bool = false
var _start_after_answer: bool = false # nobody plays while the question is open, so the attempt starts with the answer
var _reason_after_answer: String = ""
var _goes_on_after_answer: bool = false
var _started_in_frame: int = -1
var _attempt_reason: String = ""
var _axes_out: Dictionary = {}
var _is_editor: bool = OS.has_feature("editor")
var _refused: bool = false
var _forget_due: bool = false
var _has_sent: bool = false
var _last_words_at: int = -1
var _warned_plain: bool = false
var _time_ms: float = 0.0
var _press_shift: int = -1 # 1 when a press by a script counts only in the next step
var _last_end_msec: int = -1
var _http: HTTPRequest = null
var _is_bot: bool = false
var _tester_name: String = "unconfirmed-player"
var _confirmed_at = null
var _prompt: CanvasLayer = null
var _prompt_rows: VBoxContainer = null
var _status_label: Label = null
var _mouse_mode_before: int = Input.MOUSE_MODE_VISIBLE
var _tuning_used: Array = []
var _events_at_last_tuning: int = 0
var _build: Dictionary = {}
var _attempts: int = 0
var _next_reason: String = ""
var _restart_in_steps: int = 0
var _changes: Dictionary = {}
var _changes_due_msec: int = -1
var _closing: bool = false
var _saved_at_end: bool = false

# Sending. Every event stays in "events"; Studio says how many it has.
var _events_sent: int = 0
var _tuning_sent: int = 0
var _build_sent: bool = false
var _sending: bool = false
var _message: Dictionary = {}
var _retry_at_msec: int = 0
var _retry_ms: int = 1000
var _connection: String = "none"
var _connection_reason: String = ""
var _pictures: Array = []
var _pictures_in_work: int = 0
var _pictures_lost: int = 0
var _encoding: Array = []

# Recording and replaying.
var _recording: Dictionary = {}
var _rehearsal = null

var _is_capture: bool = false
var _seed: int = 42
var _frame: int = 0
var _run: Dictionary = {}
var _held: Dictionary = {}
var _driver_paused: bool = false
var _errors: Array = []
var _error_lines: Array = []
var _error_lock: Mutex = Mutex.new()
var _logger = null
var _more_errors: int = 0
var _error_total: int = 0
var _last_error: Dictionary = {}
var _times: Array = []
var _delays: Array = []
var _left_out: Dictionary = {}
var _worst_ms: float = 0.0
var _worst_at_ms: int = 0
var _long_frames: int = 0
var _last_long_usec: int = -10000000
var _last_frame_usec: int = -1
var _leave_out_next: String = "loading"
var _press_usec: int = -1
var _press_seen: bool = false
var _press_state: String = ""
var _state_before: String = ""
var _stood_still: bool = false
var _all_times: Array = []
var _all_worst: Array = []
var _run_ms: float = 0.0
var _most_memory: int = 0

func _init() -> void:
	# Runs while the game is paused, and before every node of the game.
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = -1000
	process_physics_priority = -1000

func _ready() -> void:
	_start_msec = Time.get_ticks_msec()
	_started_at = Time.get_datetime_string_from_system(true, true) + "Z"
	_session_id = "SES-GODOT-%d-%s" % [Time.get_unix_time_from_system(), Crypto.new().generate_random_bytes(4).hex_encode()]
	_build = _describe_build()
	var stamp = _build["stamp"]
	_is_capture = stamp is Dictionary and stamp.get("capture", false) == true
	var studio := _argument("ludic-studio")
	if studio != "" and not is_release() and not _is_capture:
		# For one run only, such as a test: "-- --ludic-studio=<Studio's address>".
		bridge_url = studio if studio.contains("/api/") else studio.trim_suffix("/") + "/api/telemetry"
		sync_to_studio = true
	if is_release() or _is_capture:
		sync_to_studio = false
	if sync_to_studio:
		_http = HTTPRequest.new()
		_http.timeout = 10.0
		_http.request_completed.connect(_on_sent)
		add_child(_http)
		_connection = "connecting"
	# Decided before anything is recorded, so a run that a program plays is a bot's from its first event.
	_is_bot = _is_capture or DisplayServer.get_name() == "headless" or (not is_release() and _argument("ludic-result") != "" and (_argument("ludic-drive") != "" or _argument("ludic-replay") != ""))
	# Godot starts with a random seed of its own. This one is known, so a program can start the same level again.
	_seed = _random_seed()
	seed(_seed)
	_follow_errors()
	if is_release():
		# A release has its values in the stamp, so a tuning file that somebody adds does nothing.
		var promoted = stamp.get("tuning")
		if promoted is Dictionary:
			active_variant = str(promoted.get("variant", "default"))
			_use_values(promoted.get("values", {}))
			_note_tuning()
	else:
		load_tuning()
	track_event("session_start", {"engine": "godot-4"})
	# On the maker's own computer the maker usually plays, so play is recorded at once as unverified.
	if ask_tester_at_start and not _is_editor:
		ask_tester()
	_play_from_command_line()

func _random_seed() -> int:
	return Crypto.new().generate_random_bytes(4).decode_u32(0) & 0x7fffffff

func _process(delta: float) -> void:
	_measure()
	_finish_pictures()
	if _changes_due_msec >= 0 and Time.get_ticks_msec() >= _changes_due_msec:
		_flush_changes()
	_send_next()
	if _status_label != null:
		_status_label.text = _connection_text()
	if _prompt != null and Input.mouse_mode != Input.MOUSE_MODE_VISIBLE:
		# The game may take the mouse after the prompt opened. It gets it back afterwards.
		_mouse_mode_before = Input.mouse_mode
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if Input.is_anything_pressed():
		_idle_sec = 0.0 # holding a key is playing
	elif _in_active_play and not _hesitation_logged and _prompt == null and _rehearsal == null and not get_tree().paused:
		_idle_sec += delta
		if _idle_sec >= hesitation_threshold_sec:
			_hesitation_logged = true
			track_event("hesitation", {"idle_ms": int(_idle_sec * 1000.0)})

## Runs before the game's _unhandled_input, so a key that restarts the level is not the first action of the new attempt.
func _input(event: InputEvent) -> void:
	if not _run.is_empty() or _rehearsal != null:
		return # while a program plays, a hand on the keyboard changes nothing that is recorded
	if not _is_new_press(event):
		return
	_note_press()
	var key := event as InputEventKey
	if key != null and _variant_key(key) != "" and not is_release():
		return
	# A game that restarts in its own _input does it before this, in the same frame.
	if Engine.get_process_frames() != _started_in_frame:
		mark_input_activity()

## A press that was not there before: no echo, and a stick only when it leaves the middle.
func _is_new_press(event: InputEvent) -> bool:
	var motion := event as InputEventJoypadMotion
	if motion != null:
		var where := "%d:%d" % [motion.device, motion.axis]
		var was_out: bool = _axes_out.get(where, false)
		_axes_out[where] = absf(motion.axis_value) >= 0.5
		return _axes_out[where] and not was_out
	return event.is_pressed() and not event.is_echo()

func _variant_key(key: InputEventKey) -> String:
	return {KEY_1: "A", KEY_2: "B", KEY_3: "C"}.get(key.keycode, "")

func _unhandled_input(event: InputEvent) -> void:
	if is_release() or _prompt != null or not _run.is_empty() or _rehearsal != null:
		return
	var key := event as InputEventKey
	if key != null and key.pressed and not key.echo and _variant_key(key) != "":
		apply_variant(_variant_key(key), "overlay")

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_APPLICATION_PAUSED:
		_save_at_end()
	if what == NOTIFICATION_APPLICATION_PAUSED:
		_leave_out_next = "hidden" # the time away is no frame

## "human" only after the tester confirmed it, "bot" when a program plays, otherwise "unverified".
func play_source() -> String:
	if _is_bot:
		return "bot"
	return "human" if _confirmed_at != null else "unverified"

## Call this when a program plays the game. It cannot be undone for this session.
func mark_as_bot() -> void:
	_is_bot = true
	if _prompt != null:
		_close_prompt()

# --- Who is playing. No name is asked for or kept: the player is known by a code on their own device. ---

## Shows the question "Who is playing?". Only an answer given there makes the session human.
func ask_tester() -> void:
	if is_release() or _is_bot or _confirmed_at != null or _prompt != null or _refused:
		return
	_goes_on_after_answer = _in_active_play
	_start_after_answer = false
	_reason_after_answer = ""
	_in_active_play = false
	_mouse_mode_before = Input.mouse_mode
	_prompt = CanvasLayer.new()
	_prompt.layer = 128
	var panel := PanelContainer.new()
	panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	panel.position.y += 60
	panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_prompt_rows = VBoxContainer.new()
	_prompt_rows.custom_minimum_size = Vector2(380, 0)
	panel.add_child(_prompt_rows)
	_prompt.add_child(panel)
	add_child(_prompt)
	var known = _read_player()
	if known == null:
		_ask_new()
		return
	_show_prompt([CONSENT % known["id"], "This game was played here before, by %s." % known["id"]], [
		["That was me", _confirm_known.bind(known)],
		["I am someone else", _ask_new],
		["Do not record my play", _refuse_play_data]])

## True while the question is open, so the game can ignore those keys.
func is_asking_tester() -> bool:
	return _prompt != null

## True after the tester chose "Do not record my play": nothing of this run is kept, sent or saved.
func is_not_recorded() -> bool:
	return _refused

func _ask_new() -> void:
	var player := _new_player()
	_show_prompt([CONSENT % player["id"]], [["I am a person, and that is fine", _confirm_player.bind(player, null)], ["Do not record my play", _refuse_play_data]])

func _confirm_known(known: Dictionary) -> void:
	if known["days"].has(_today()):
		_confirm_player(known, null)
		return
	_show_prompt(["Why did you play again today?"], [
		["I wanted to", _confirm_player.bind(known, "own")],
		["Somebody asked or reminded me", _confirm_player.bind(known, "reminded")],
		["No answer", _confirm_player.bind(known, null)]])

func _show_prompt(lines: Array, answers: Array) -> void:
	if _prompt == null:
		return
	# The button that was pressed is still at work, so the old answers only go at the end of the frame.
	for child in _prompt_rows.get_children():
		child.hide()
		child.queue_free()
	var title := Label.new()
	title.text = "Who is playing?"
	# The focus rests on the title, so the game's jump key answers nothing. Tab or an arrow key reaches the answers.
	title.focus_mode = Control.FOCUS_ALL
	_prompt_rows.add_child(title)
	for line in lines:
		var text := Label.new()
		text.text = line
		text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		_prompt_rows.add_child(text)
	var buttons := HFlowContainer.new()
	for answer in answers:
		var button := Button.new()
		button.text = answer[0]
		button.pressed.connect(answer[1])
		buttons.add_child(button)
	_prompt_rows.add_child(buttons)
	_status_label = Label.new()
	_status_label.text = _connection_text()
	_status_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_prompt_rows.add_child(_status_label)
	title.grab_focus()

func _close_prompt() -> void:
	if _prompt == null:
		return
	_prompt.hide()
	_prompt.queue_free()
	_prompt = null
	_prompt_rows = null
	_status_label = null
	Input.mouse_mode = _mouse_mode_before
	_idle_sec = 0.0
	track_event("tester_prompt_closed")
	_last_end_msec = -1
	_in_active_play = _goes_on_after_answer
	_goes_on_after_answer = false
	var reason := _reason_after_answer
	_reason_after_answer = ""
	if _start_after_answer:
		_start_after_answer = false
		track_event("attempt_start", {"reason": reason} if reason != "" else {})

## "Do not record my play": what this run recorded is deleted here and in Studio, and nothing more is kept.
func _refuse_play_data() -> void:
	if _prompt == null:
		return
	_refused = true
	_close_prompt()
	events.clear()
	_pictures.clear()
	_changes = {}
	_changes_due_msec = -1
	_tuning_used.clear()
	# Nothing is waiting any more, and nothing was sent of what comes next.
	_events_sent = 0
	_tuning_sent = 0
	if not _recording.is_empty():
		Engine.physics_ticks_per_second = _recording["ticks_before"]
		_recording = {}
	if playtest_file != "":
		DirAccess.remove_absolute(ProjectSettings.globalize_path(playtest_file))
		playtest_file = ""
	_forget_due = _has_sent
	_retry_at_msec = 0
	_retry_ms = 1000

func _today() -> String:
	return Time.get_date_string_from_system(false)

func _read_player():
	if not FileAccess.file_exists(PLAYER_FILE):
		return null
	var saved = JSON.parse_string(FileAccess.get_file_as_string(PLAYER_FILE))
	if not (saved is Dictionary) or not (saved.get("id") is String) or not (saved.get("days") is Array):
		return null
	if RegEx.create_from_string("^P-[0-9A-Z]{6}$").search(saved["id"]) == null:
		return null
	return saved

func _new_player() -> Dictionary:
	var code := "P-"
	for one in Crypto.new().generate_random_bytes(6):
		code += PLAYER_LETTERS[one % PLAYER_LETTERS.length()]
	return {"id": code, "days": []}

func _confirm_player(player: Dictionary, prompted) -> void:
	if _prompt == null:
		return
	var today := _today()
	var last = null
	for day in player["days"]:
		if str(day) < today:
			last = str(day)
	if not player["days"].has(today):
		player["days"].append(today)
	var f := FileAccess.open(PLAYER_FILE, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(player))
		f.close()
	_tester_name = player["id"]
	_confirmed_at = Time.get_datetime_string_from_system(true, false) + "Z"
	track_event("tester_confirmed")
	var since = null
	if last != null:
		since = roundi((Time.get_unix_time_from_datetime_string(today) - Time.get_unix_time_from_datetime_string(last)) / 86400.0)
	track_event("visit", {"visit": player["days"].size(), "days_since_last": since, "prompted": prompted})
	_close_prompt()

## True in a build for players, made by "ludic build --release". Use it to hide your own cheats and test menus too.
func is_release() -> bool:
	var stamp = _build.get("stamp")
	return stamp is Dictionary and stamp.get("release", false) == true

## Reads what "ludic build" wrote. In the editor it may be old, so it is not used there.
func _describe_build() -> Dictionary:
	var live := OS.has_feature("editor")
	var stamp = null
	var stamp_path := tuning_path.get_base_dir().path_join("ludic.build.json")
	if not live and FileAccess.file_exists(stamp_path):
		stamp = JSON.parse_string(FileAccess.get_file_as_string(stamp_path))
	return {
		"engine": "Godot " + str(Engine.get_version_info().get("string", "")),
		"platform": OS.get_name(),
		"app_version": str(ProjectSettings.get_setting("application/config/version", "")),
		"live": live,
		"stamp": stamp
	}

func _game_name() -> String:
	return str(tuning.get("game", "Godot Game"))

# --- Tuning ---

## Keeps the values each part of the session was played with, so old results can be told from new ones.
func _note_tuning() -> void:
	if _tuning_used.size() > 0 and _events_at_last_tuning == events.size():
		_tuning_used.pop_back()
		_tuning_sent = mini(_tuning_sent, _tuning_used.size())
	_events_at_last_tuning = events.size()
	_tuning_used.append({"t_ms": Time.get_ticks_msec() - _start_msec, "variant": active_variant, "values": values.duplicate()})
	if not _recording.is_empty():
		_recording["tuning_changed"] = true

## Reads the tuning file. Called again, it takes over the values that changed in the file for the variant in use.
func load_tuning() -> void:
	if is_release():
		return
	if not FileAccess.file_exists(tuning_path):
		return
	var f := FileAccess.open(tuning_path, FileAccess.READ)
	if f == null:
		return
	var parsed = JSON.parse_string(f.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var was_loaded := not tuning.is_empty()
	var was := _resolve_values(active_variant)
	var had := str(tuning.get("active_variant", "default"))
	tuning = parsed
	var wanted := str(tuning.get("active_variant", "default"))
	if not _has_variant(wanted):
		wanted = "default"
	if not was_loaded:
		# Loading the file is no switch that somebody made.
		active_variant = wanted
		_use_values(_resolve_values(wanted))
		_note_tuning()
		return
	if wanted != had or not _has_variant(active_variant):
		apply_variant(wanted, "file")
		return
	# Values that somebody tries out in the game stay, unless the file changed them too.
	var now := _resolve_values(active_variant)
	var changed := false
	for k in now.keys():
		if not _same(now[k], was.get(k)) and not _same(values.get(k), now[k]):
			_note_change(k, values.get(k), "file")
			values[k] = now[k]
			changed = true
	if changed:
		_note_tuning()

func _resolve_values(variant_name: String) -> Dictionary:
	var out := {}
	var params: Dictionary = tuning.get("params", {})
	var variants: Dictionary = tuning.get("variants", {})
	var overrides: Dictionary = variants.get(variant_name, {}) if variant_name != "default" else {}
	for k in params.keys():
		out[k] = overrides.get(k, params[k].get("default", 0.0))
	return out

## Keeps the same Dictionary, because a game may hold on to "values".
func _use_values(wanted: Dictionary) -> void:
	var copy := wanted.duplicate()
	values.clear()
	values.merge(copy)

func get_param(key: String, fallback: float = 0.0) -> float:
	if values.has(key):
		return float(values[key])
	return fallback

## Changes one value while the game runs, within the limits of the tuning file. "by" says who: "game", "overlay", "studio" or "file".
## Changes within 400 ms are recorded as one "tuning_change".
func set_param(key: String, value: float, by: String = "game") -> float:
	if is_release() or not is_finite(value):
		return get_param(key)
	var wanted := value
	var params: Dictionary = tuning.get("params", {})
	if params.has(key) and params[key] is Dictionary:
		wanted = clampf(value, float(params[key].get("min", value)), float(params[key].get("max", value)))
	if values.has(key) and float(values[key]) == wanted:
		return wanted
	_note_change(key, values.get(key), by)
	values[key] = wanted
	_note_tuning()
	return wanted

## Returns false for a variant that the tuning file does not have.
func apply_variant(variant_name: String, by: String = "game") -> bool:
	if is_release() or not _has_variant(variant_name):
		return false
	_flush_changes()
	active_variant = variant_name
	_use_values(_resolve_values(variant_name))
	_note_tuning()
	track_event("variant_switch", {"variant": variant_name, "by": by})
	return true

func _has_variant(variant_name: String) -> bool:
	var variants = tuning.get("variants", {})
	return variant_name == "default" or (variants is Dictionary and variants.has(variant_name))

func _note_change(key: String, from, by: String) -> void:
	if not _is_recording() or _rehearsal != null:
		return
	if not _changes.has(by):
		_changes[by] = {}
	if not _changes[by].has(key):
		_changes[by][key] = from
	_changes_due_msec = Time.get_ticks_msec() + CHANGE_WAIT_MS

func _flush_changes() -> void:
	var noted := _changes
	_changes = {}
	_changes_due_msec = -1
	for by in noted.keys():
		var changed := {}
		for key in noted[by].keys():
			var from = noted[by][key]
			var to = values.get(key)
			if not _same(from, to):
				changed[key] = {"from": from, "to": to}
		if not changed.is_empty():
			track_event("tuning_change", {"changed": changed, "by": by})

# --- Events ---

func mark_input_activity() -> void:
	if _rehearsal != null:
		return
	_idle_sec = 0.0
	_hesitation_logged = false
	if _in_active_play and not _first_action_sent:
		_first_action_sent = true
		track_event("first_action", {})

## Reports that a try began. "reason" is "player" when the player chose to start again, such as with a restart key.
## Leave it out otherwise: Ludic then says "first", "auto", "program" or "unknown".
func track_attempt_start(reason: String = "") -> void:
	track_event("attempt_start", {"reason": reason} if reason != "" else {})

## Starts the level again after this much game time, counted in steps, so a replay does it at the same step.
## The next "attempt_start" then says "auto". Works in every build, because it is part of the game.
func restart_after(seconds: float) -> void:
	_restart_in_steps = maxi(1, roundi(seconds * Engine.physics_ticks_per_second))

func track_event(event_type: String, data: Dictionary = {}) -> void:
	_note_for_run(event_type)
	var now_msec := Time.get_ticks_msec()
	var evt := {
		"type": event_type,
		"t_ms": now_msec - _start_msec,
		"variant": active_variant
	}
	for k in data.keys():
		evt[k] = _as_plain(k, data[k])
	if event_type == "attempt_start":
		# A start that the player chose ends a restart that the bridge was about to make.
		_restart_in_steps = 0
		_started_in_frame = Engine.get_process_frames()
		if not evt.has("reason") and _next_reason != "":
			evt["reason"] = _next_reason
		_next_reason = ""
		var by_bridge: bool = ["program", "auto"].has(str(evt.get("reason", "")))
		# A start from outside the game's steps cannot be replayed from the inputs, so a recording begins again there.
		if _rehearsal == null and not _recording.is_empty() and not _recording.has("scene") and not by_bridge and not Engine.is_in_physics_frame():
			_begin_again()
	if _rehearsal != null:
		# A replay or a comparison is no play. What happens in it is only part of its result.
		evt["frame"] = _current_step()
		_rehearsal.append(evt)
		return
	if (event_type == "attempt_win" or event_type == "attempt_fail") and not _recording.is_empty() and not _recording.has("scene"):
		_recording["outcomes"].append({"type": event_type, "frame": _current_step()})
	if _refused:
		return
	if _prompt != null and event_type.begins_with("attempt_"):
		# Play waits behind the question. A start or an end there closes the attempt that was under way.
		_goes_on_after_answer = false
		_start_after_answer = event_type == "attempt_start"
		_reason_after_answer = str(evt.get("reason", "")) if _start_after_answer else ""
		return
	if event_type == "attempt_start":
		_flush_changes()
		_attempts += 1
		if not evt.has("reason"):
			evt["reason"] = "first" if _attempts == 1 else "unknown"
		evt["values"] = values.duplicate()
		_in_active_play = true
		_first_action_sent = false
		_idle_sec = 0.0
		_hesitation_logged = false
		if _last_end_msec >= 0:
			_record({
				"type": "retry_start",
				"t_ms": evt["t_ms"],
				"variant": active_variant,
				"retry_delay_ms": now_msec - _last_end_msec,
				"attempt": _attempts
			})
			_last_end_msec = -1 # a later start is no retry of this one
	elif event_type == "attempt_fail" or event_type == "attempt_win":
		_in_active_play = false
		_last_end_msec = now_msec
	_record(evt)
	if PICTURE_EVENTS.has(event_type) and _connection == "connected" and _is_recording() and _may_keep():
		_take_picture(PICTURE_EVENTS[event_type], evt)
	_send_next()

func _record(evt: Dictionary) -> void:
	if not _is_recording():
		return
	events.append(evt)

## Studio refuses events in which one of these fields is not a text, a number or true or false, and everything after them would wait.
## Packed arrays, such as what String.split() returns, are no Array in Godot, but JSON writes them as one.
func _as_plain(field, value):
	if not PLAIN_FIELDS.has(field) or [TYPE_NIL, TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING, TYPE_STRING_NAME].has(typeof(value)):
		return value
	if not _warned_plain:
		_warned_plain = true
		push_warning("Ludic: %s of an event must be a text or a number. It was turned into a text." % field)
	return JSON.stringify(_clean(value)).left(300)

## On the maker's computer, for a program, or after the tester agreed. Never after "Do not record my play".
func _may_keep() -> bool:
	return not _refused and (_is_editor or _is_bot or _confirmed_at != null)

## JSON has no infinity and no NaN. Godot would write them as words that no reader takes, so they become null.
func _clean(value):
	if value is float and not is_finite(value):
		return null
	if value is Array:
		return value.map(_clean)
	if value is Dictionary:
		var out := {}
		for k in value:
			out[k] = _clean(value[k])
		return out
	return value

# --- Sending play data to Studio. Nothing is dropped: what did not arrive is sent again. ---

## Whether Studio gets the play data, and how much waits here.
func get_connection() -> Dictionary:
	return {
		"state": _connection, "reason": _connection_reason if _connection_reason != "" else null,
		"studio": bridge_url.get_slice("?", 0) if _http != null else null, "events": events.size(),
		"waiting": events.size() - _events_sent if _http != null else events.size(),
		"pictures_waiting": _pictures.size() + _pictures_in_work, "pictures_lost": _pictures_lost
	}

func _connection_text() -> String:
	if _refused:
		return "Your play is not recorded. To change this, start the game again."
	if not _may_keep():
		return "Nothing is sent or saved until you answer."
	var waiting: int = get_connection()["waiting"]
	var kept := "%d event%s kept here" % [waiting, "" if waiting == 1 else "s"]
	match _connection:
		"connected":
			return "Connected to Ludic Studio. Play data is saved there."
		"connecting":
			return "Looking for Ludic Studio..."
		"waiting":
			return "Not connected to Ludic Studio. %s, and sent when it runs." % kept
		"refused":
			return "Ludic Studio refused the play data: %s %s." % [_connection_reason, kept]
	return "Not connected to Ludic Studio. Play data is saved on this computer when the game closes."

func _set_connection(state_name: String, reason: String = "") -> void:
	_connection = state_name
	_connection_reason = reason

func _try_later(state_name: String, reason: String) -> void:
	_set_connection(state_name, reason)
	_retry_at_msec = Time.get_ticks_msec() + _retry_ms
	_retry_ms = mini(15000, _retry_ms * 2)

## Sends what Studio does not have yet, from the first event it lacks. HTTPRequest takes one message at a time.
func _send_next() -> void:
	if _http == null or _sending or _closing or Time.get_ticks_msec() < _retry_at_msec:
		return
	var body := {}
	if _forget_due:
		body = {"session_id": _session_id, "forget": true}
		_message = {"forget": true}
	elif not _may_keep() or (_events_sent >= events.size() and _pictures.is_empty() and _build_sent and _tuning_sent >= _tuning_used.size()):
		return
	else:
		body = _body(true)
		_message = {"from": _events_sent, "count": body["events"].size(), "tuning": _tuning_used.size() - _tuning_sent, "snapshot": body.has("snapshot")}
	_sending = _http.request(bridge_url, ["Content-Type: application/json"], HTTPClient.METHOD_POST, JSON.stringify(_clean(body))) == OK
	_has_sent = _has_sent or _sending
	if not _sending:
		_try_later("waiting", "Ludic could not send play data from this game.")

func _body(with_picture: bool) -> Dictionary:
	var body := {
		"session_id": _session_id,
		"game": _game_name(),
		"tester": _tester_name,
		"tester_confirmed_at": _confirmed_at,
		"source": play_source(),
		"from": _events_sent,
		"events": events.slice(_events_sent, _events_sent + MAX_WAITING)
	}
	if not _build_sent:
		body["build"] = _build
	if _tuning_sent < _tuning_used.size():
		body["tuning"] = _tuning_used.slice(_tuning_sent)
	if with_picture and not _pictures.is_empty():
		body["snapshot"] = _pictures[0]
	return body

func _on_sent(result: int, code: int, _headers: PackedStringArray, reply: PackedByteArray) -> void:
	_sending = false
	var answer = JSON.parse_string(reply.get_string_from_utf8()) if reply.size() > 0 else null
	if _message.has("forget"):
		if answer is Dictionary and answer.get("forgotten", false) == true:
			_forget_due = false
			_set_connection("connected")
		else:
			_try_later("waiting", "Ludic Studio has not deleted this play yet.")
		return
	if _refused:
		_send_next() # this answer is to a message from before "Do not record my play"
		return
	if result != HTTPRequest.RESULT_SUCCESS:
		_try_later("waiting", "Ludic Studio is not running, or does not know this game.")
		return
	if code == 200 and answer is Dictionary and answer.get("ok") == true:
		_retry_ms = 1000
		# Studio may answer that it could not keep the picture yet. Then it is sent again.
		if _message["snapshot"] and not _pictures.is_empty() and answer.get("snapshot_saved", true) != false:
			_pictures.pop_front()
		var have := int(answer.get("have", _message["from"] + _message["count"]))
		_events_sent = clampi(have, 0, events.size())
		_tuning_sent = mini(_tuning_sent + int(_message["tuning"]), _tuning_used.size())
		_build_sent = true
		# Studio was restarted, or never got the beginning.
		if answer.get("send_details", false) == true or have < int(_message["from"]):
			_build_sent = false
			_tuning_sent = 0 if _events_sent == 0 else maxi(0, _tuning_used.size() - 1)
		_set_connection("connected")
		_send_next()
		return
	if code == 200:
		_try_later("waiting", "The server at this address is not Ludic Studio.")
		return
	var refusal = answer.get("error") if answer is Dictionary and code in [400, 403, 413] else null
	if _message["snapshot"] and code == 413 and not _pictures.is_empty():
		_pictures.pop_front()
		_pictures_lost += 1
	if refusal != null:
		push_warning("Play data was not saved: " + str(refusal))
		_try_later("refused", str(refusal))
	else:
		_try_later("waiting", "Ludic Studio is not running.")

# --- Pictures of important moments ---

## Sends a picture and the state of this moment to Studio, when the game is connected.
func capture_snapshot(label: String = "snapshot") -> void:
	if is_release() or _http == null or not _may_keep():
		return
	_take_picture(label)

## The state is taken now. The picture is the next frame that is drawn, made smaller in a thread so the game does not wait.
func _take_picture(label: String, evt = null) -> void:
	var snap := {"t_ms": evt["t_ms"] if evt != null else Time.get_ticks_msec() - _start_msec, "label": label, "variant": active_variant, "state": state(), "screenshot_data_url": null}
	if JSON.stringify(snap["state"]).length() > 200000:
		snap["state"] = {"too_large": "state() returns too much to save with a picture."}
	_pictures_in_work += 1
	if DisplayServer.get_name() == "headless":
		snap["no_picture"] = "The game runs without graphics (headless), so there is no picture."
		_picture_done(snap)
		return
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	if image == null or image.is_empty():
		snap["no_picture"] = "Godot gave no picture of this moment."
		_picture_done(snap)
		return
	var worker := Thread.new()
	worker.start(_encode_picture.bind(image))
	_encoding.append([worker, snap])

## Runs in a thread. Makes the picture smaller until it fits, in place of losing it.
func _encode_picture(image: Image) -> String:
	if image.get_format() != Image.FORMAT_RGB8:
		image.convert(Image.FORMAT_RGB8)
	if image.get_width() > MAX_PICTURE_WIDTH:
		image.resize(MAX_PICTURE_WIDTH, maxi(1, roundi(image.get_height() * float(MAX_PICTURE_WIDTH) / image.get_width())), Image.INTERPOLATE_BILINEAR)
	var text := ""
	while true:
		text = "data:image/jpeg;base64," + Marshalls.raw_to_base64(image.save_jpg_to_buffer(0.85))
		if text.length() <= MAX_PICTURE_CHARS or image.get_width() < 64:
			break
		image.resize(maxi(1, roundi(image.get_width() / 2.0)), maxi(1, roundi(image.get_height() / 2.0)), Image.INTERPOLATE_BILINEAR)
	return text

func _finish_pictures() -> void:
	for job in _encoding.duplicate():
		var worker: Thread = job[0]
		if worker.is_alive():
			continue
		_encoding.erase(job)
		job[1]["screenshot_data_url"] = worker.wait_to_finish()
		_picture_done(job[1])

func _picture_done(snap: Dictionary) -> void:
	_pictures_in_work -= 1
	if _refused:
		return
	_pictures.append(snap)
	# Too many wait: the oldest picture goes, but the state of its moment is still sent.
	var shown := 0
	for one in _pictures:
		if one["screenshot_data_url"] != null:
			shown += 1
	for one in _pictures:
		if shown <= MAX_WAITING_PICTURES:
			break
		if one["screenshot_data_url"] != null:
			one["screenshot_data_url"] = null
			one["no_picture"] = "Too many moments at once."
			_pictures_lost += 1
			shown -= 1
	_send_next()

# --- Saving the playtest ---

## Saves the session and returns the path of the file. It counts as human only if the tester confirmed it.
## Ludic keeps no names, so the argument is not used. It stays for games that pass one.
## Outside the editor nothing is saved while the question is open, and nothing after "Do not record my play".
func export_playtest_bundle(_unused_name: String = "") -> String:
	if is_release() or _refused or (_prompt != null and not _may_keep()):
		return ""
	_take_errors()
	_flush_changes()
	_report_frames()
	return _save_bundle()

func _save_bundle() -> String:
	if not _is_recording() or is_release():
		return ""
	var ended_at := Time.get_datetime_string_from_system(true, true) + "Z"
	var bundle := {
		"schema_version": "1.2.0",
		"source": play_source(),
		"game": _game_name(),
		"started_at": _started_at,
		"ended_at": ended_at,
		"sessions": [{
			"session_id": _session_id,
			"tester": _tester_name,
			"tester_confirmed_at": _confirmed_at,
			"build": _build,
			"tuning": _tuning_used,
			"started_at": _started_at,
			"ended_at": ended_at,
			"active_variant": active_variant,
			"events": events
		}]
	}
	# One file for each session, written again when there is more.
	var out_path := "user://ludic-playtest-%s.json" % _session_id
	if _write_json(out_path, bundle):
		playtest_file = out_path
		return out_path
	return ""

## When the game closes or goes to the background, whether or not Studio was there. The file is saved first.
func _save_at_end() -> void:
	if _saved_at_end:
		return
	if _may_keep():
		# The end of a replay belongs to the session, not to the replay.
		var kept = _rehearsal
		_rehearsal = null
		_closing = true
		export_playtest_bundle()
		_closing = false
		_rehearsal = kept
	_send_last()

## The last words of a game that closes: one message without a picture, in at most half a second.
## Studio leaves out what it has already, so no answer is needed.
func _send_last() -> void:
	if _http == null:
		return
	var body := {}
	if _forget_due:
		body = {"session_id": _session_id, "forget": true}
	elif _connection == "connected" and _may_keep() and events.size() != _last_words_at:
		body = _body(false)
		_last_words_at = events.size()
	else:
		return
	var tls := bridge_url.begins_with("https://")
	var rest := bridge_url.trim_prefix("https://").trim_prefix("http://")
	var slash := rest.find("/")
	var host_port := rest if slash < 0 else rest.left(slash)
	var colon := host_port.rfind(":")
	var host := (host_port if colon < 0 else host_port.left(colon)).trim_prefix("[").trim_suffix("]")
	var port: int = (443 if tls else 80) if colon < 0 else host_port.substr(colon + 1).to_int()
	var client := HTTPClient.new()
	if client.connect_to_host(host, port, TLSOptions.client() if tls else null) != OK:
		return
	var until := Time.get_ticks_msec() + 500
	var sent := false
	while Time.get_ticks_msec() < until:
		client.poll()
		var status := client.get_status()
		if status == HTTPClient.STATUS_CONNECTED and not sent:
			sent = client.request(HTTPClient.METHOD_POST, "/" if slash < 0 else rest.substr(slash), ["Content-Type: application/json"], JSON.stringify(_clean(body))) == OK
			if not sent:
				break
		elif status != HTTPClient.STATUS_RESOLVING and status != HTTPClient.STATUS_CONNECTING and status != HTTPClient.STATUS_REQUESTING:
			break # answered, or Studio is not there
		OS.delay_msec(5)
	client.close()

## Whoever waits for this file must never read half of it.
func _write_json(file: String, data) -> bool:
	var full := ProjectSettings.globalize_path(file)
	var f := FileAccess.open(full + ".part", FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(_clean(data), "  "))
	f.close()
	if FileAccess.file_exists(full):
		DirAccess.remove_absolute(full)
	return DirAccess.rename_absolute(full + ".part", full) == OK

# --- Driving the game ---

## Stops game time. Like every call here that plays the game, this makes the session a bot's.
func pause() -> void:
	if _start_driving():
		_set_paused(true)

func resume() -> void:
	if _start_driving():
		_set_paused(false)

## What matters to the outcome, with the frame, the time and the seed.
func state() -> Dictionary:
	return _state_at(_frame)

func _state_at(frame: int) -> Dictionary:
	var now := _game_state()
	now["frame"] = frame
	now["time_ms"] = snappedf(_time_ms + (frame - _frame) * 1000.0 / STEPS_PER_SECOND, 0.001)
	now["seed"] = _seed
	return now

## Runs exactly this many steps of 1/60 s with these inputs held, then pauses. Use it with "await".
func step(frames: int = 1, inputs: Dictionary = {}) -> Dictionary:
	if not _start_driving():
		return {}
	_start_run([{"frames": maxi(1, frames), "inputs": inputs}])
	return await drive_done

## Steps until the event or the state in "condition" is there, in the same form as "until" in a drive file. Use it with "await".
func run_until(condition, max_frames: int = 3600, inputs: Dictionary = {}) -> Dictionary:
	if not _start_driving():
		return {}
	_start_run([{"until": condition, "max_frames": maxi(1, max_frames), "inputs": inputs}])
	return await drive_done

## Starts the level again and pauses. Godot's global random numbers start from this seed, or from the present one. Use it with "await".
func reset(seed_value: int = -1) -> Dictionary:
	if not _start_driving():
		return {}
	_start_run([], _seed if seed_value < 0 else seed_value)
	return await drive_done

## Plays a drive file from start to end. Use it with "await".
func drive(file: String) -> Dictionary:
	if not _start_driving():
		return {}
	var plan = JSON.parse_string(FileAccess.get_file_as_string(file)) if FileAccess.file_exists(file) else null
	var problem := _plan_problem(plan)
	if problem != "":
		push_error("The drive file cannot be played: " + problem)
		return {"passed": false, "steps": []}
	_start_run(plan["steps"], int(plan.get("seed", _seed)))
	return await drive_done

func _start_driving() -> bool:
	if is_release() and not _is_capture:
		return false
	if not _run.is_empty():
		push_warning("Ludic is still playing. Wait for drive_done before you ask for more.")
		return false
	mark_as_bot()
	return true

func _set_paused(paused: bool) -> void:
	get_tree().paused = paused
	_driver_paused = paused

func _game_state() -> Dictionary:
	if not state_provider.is_valid():
		return {}
	var now = state_provider.call()
	return now.duplicate() if now is Dictionary else {}

## The same checks as drivePlanProblems in the web bridge. JSON gives every number as a float.
func _plan_problem(plan) -> String:
	if not (plan is Dictionary) or not (plan.get("steps") is Array) or plan["steps"].is_empty():
		return 'it needs a list named "steps"'
	if not (plan.get("schema_version") is String) or plan["schema_version"] != "1.0.0":
		return 'schema_version must be "1.0.0"'
	if plan.has("seed") and not (_is_number(plan["seed"]) and float(plan["seed"]) == floorf(float(plan["seed"])) and float(plan["seed"]) >= 0.0 and float(plan["seed"]) <= 2147483647.0):
		return "seed must be a whole number from 0 to 2147483647"
	for i in plan["steps"].size():
		var step_name := "step %d" % (i + 1)
		var one = plan["steps"][i]
		if not (one is Dictionary):
			return step_name + " must be an object"
		if one.has("until") and one.has("frames"):
			return step_name + " has both frames and until"
		if not _is_count(one.get("max_frames") if one.has("until") else one.get("frames")):
			return step_name + (" needs max_frames, a whole number above 0" if one.has("until") else " needs frames, or until with max_frames, a whole number above 0")
		var until = one.get("until")
		if one.has("until") and not (until is String and until != ""):
			var tests: Array = []
			if until is Dictionary:
				for k in ["equals", "at_least", "at_most"]:
					if until.has(k) and until[k] != null:
						tests.append(k)
			if not (until is Dictionary) or not (until.get("state") is String) or tests.size() != 1:
				return step_name + ': until must be the name of an event, or { "state": NAME } with one of equals, at_least and at_most'
			if tests[0] != "equals" and not _is_number(until[tests[0]]):
				return "%s: %s must be a number" % [step_name, tests[0]]
		var given = one.get("inputs")
		if given != null and not (given is Dictionary):
			return step_name + " has inputs that are not an object"
		if given is Dictionary:
			for key in given:
				if not _is_number(given[key]):
					return '%s: the input "%s" must be a number' % [step_name, key]
	return ""

func _is_number(v) -> bool:
	return (v is int or v is float) and is_finite(float(v))

func _is_count(v) -> bool:
	return _is_number(v) and float(v) == floorf(float(v)) and float(v) > 0.0

func _start_run(steps: Array, seed_value = null, trace: bool = false) -> void:
	_run = {"steps": steps, "done": [], "frames": 0, "at_event": null, "at_name": "", "failed": false, "phase": "settling", "ticks": 0, "ticks_before": Engine.physics_ticks_per_second}
	if trace:
		_run["states"] = []
	Engine.physics_ticks_per_second = int(STEPS_PER_SECOND)
	_leave_out_next = "paused"
	_set_paused(true)
	if seed_value == null:
		return
	_seed = int(seed_value)
	_frame = 0
	_time_ms = 0.0
	seed(_seed)
	_restart_in_steps = 0
	_next_reason = "program" # kept until the game reports its next start, which may come frames later
	if not reset_requested.get_connections().is_empty():
		reset_requested.emit(_seed)
		return
	_run["phase"] = "loading"
	_run["scene"] = get_tree().current_scene
	_leave_out_next = "loading"
	get_tree().reload_current_scene()

## Runs at the start of each step, before the nodes of the game. So the step before this one is complete.
func _physics_process(_delta: float) -> void:
	if _press_shift < 0:
		_probe_press_shift()
	if _run.is_empty():
		_step_alone()
		return
	match _run["phase"]:
		"loading":
			var scene := get_tree().current_scene
			if scene == null or is_same(scene, _run["scene"]) or not scene.is_node_ready():
				return
			_run["phase"] = "settling"
		"settling":
			_run["ticks"] += 1
			if _run["ticks"] < 2:
				return
			_run["phase"] = "playing"
			if _run.has("states"):
				_run["states"].append(state())
			_begin_step()
			if _is_over():
				_finish_run()
				return
			_set_paused(false)
			_play_step()
		"playing":
			_frame += 1
			_time_ms += 1000.0 / Engine.physics_ticks_per_second
			if _run.has("states"):
				_run["states"].append(state())
			_stepped()
			if _is_over():
				_finish_run()
			else:
				_play_step()

## A step that nobody drives: the game reads its own keys.
func _step_alone() -> void:
	if get_tree().paused:
		return
	if _recording.has("scene"):
		var scene := get_tree().current_scene
		if scene == null or is_same(scene, _recording["scene"]) or not scene.is_node_ready():
			return
		_recording.erase("scene")
		_frame = 0
		_time_ms = 0.0
	_frame += 1
	_time_ms += 1000.0 / Engine.physics_ticks_per_second
	if not _recording.is_empty():
		_note_inputs(_live_inputs())
	_count_down_restart()

## The game is about to play the next step of a run with these inputs.
func _play_step() -> void:
	var given = _run["steps"][_run["done"].size()].get("inputs")
	var inputs: Dictionary = given if given is Dictionary else {}
	_apply_inputs(inputs)
	if not _recording.is_empty():
		_note_inputs(_filled(inputs))
	_count_down_restart()

func _count_down_restart() -> void:
	if _restart_in_steps <= 0:
		return
	_restart_in_steps -= 1
	if _restart_in_steps > 0:
		return
	_next_reason = "auto"
	if reset_requested.get_connections().is_empty():
		get_tree().reload_current_scene()
	else:
		reset_requested.emit(_seed)

## The number of the step that the game plays at this moment, counted from the start of the level.
func _current_step() -> int:
	if not _run.is_empty() and _run["phase"] == "playing":
		return _frame + 1
	return _frame

func _is_over() -> bool:
	return _run["failed"] or _run["done"].size() == _run["steps"].size()

func _event_names(wanted: String) -> Array:
	return RUN_EVENTS.get(wanted, [wanted])

func _note_for_run(event_type: String) -> void:
	if _run.is_empty() or _run["phase"] != "playing" or _is_over() or _run["at_event"] != null:
		return
	var until = _run["steps"][_run["done"].size()].get("until")
	if until is String and _event_names(until).has(event_type):
		# Before the game starts the next round. The step in which it happens is counted at the start of the next one.
		_run["at_event"] = _state_at(_frame + 1)
		_run["at_name"] = {"attempt_win": "win", "attempt_fail": "fail"}.get(event_type, event_type)

func _is_met(until: Dictionary, now: Dictionary) -> bool:
	if not now.has(until["state"]):
		return false
	var value = now[until["state"]]
	var is_number := value is int or value is float
	if until.has("at_least"):
		return is_number and value >= until["at_least"]
	if until.has("at_most"):
		return is_number and value <= until["at_most"]
	var wanted = until["equals"]
	if is_number and (wanted is int or wanted is float):
		return is_equal_approx(value, wanted)
	return typeof(value) == typeof(wanted) and value == wanted

func _begin_step() -> void:
	_run["at_event"] = null
	if _is_over():
		return
	var until = _run["steps"][_run["done"].size()].get("until")
	var now := state()
	if until is Dictionary and _is_met(until, now):
		_finish_step("state", true, now)

func _stepped() -> void:
	_run["frames"] += 1
	var one: Dictionary = _run["steps"][_run["done"].size()]
	var until = one.get("until")
	if _run["at_event"] != null:
		_finish_step(_run["at_name"], true, _run["at_event"])
	elif until == null:
		if _run["frames"] >= int(one["frames"]):
			_finish_step("frames", null, state())
	elif until is Dictionary and _is_met(until, state()):
		_finish_step("state", true, state())
	elif _run["frames"] >= int(one["max_frames"]):
		_finish_step("max_frames", false, state())

func _finish_step(ended_by: String, reached, now: Dictionary) -> void:
	var entry := {"step": _run["done"].size() + 1, "frames": _run["frames"], "ended_by": ended_by}
	if reached != null:
		entry["reached"] = reached
	entry["state"] = now
	_run["done"].append(entry)
	_run["frames"] = 0
	if reached == false:
		_run["failed"] = true
	_begin_step()

func _finish_run() -> void:
	_set_paused(true)
	_apply_inputs({})
	Engine.physics_ticks_per_second = _run["ticks_before"]
	_leave_out_next = "paused"
	_take_errors()
	var result := {"passed": not _run["failed"] and _errors.is_empty(), "steps": _run["done"], "final_state": _run["done"].back()["state"] if not _run["done"].is_empty() else state()}
	if _run.has("states"):
		result["states"] = _run["states"]
	_run = {}
	drive_done.emit(result)

func _apply_inputs(inputs: Dictionary) -> void:
	for action in _held.keys() + inputs.keys():
		var value := float(inputs.get(action, 0.0))
		if value != float(_held.get(action, 0.0)):
			drive_input.emit(action, value)
			_held[action] = value
	# Compared with what the game sees, so a key that a person holds does not change the run.
	for action in drive_actions:
		_press_as(drive_actions[action], float(inputs.get(action, 0.0)), false)
	_held = inputs.duplicate()

func _press_as(names: Array, value: float, only_new: bool) -> void:
	for i in names.size():
		var strength := maxf(0.0, -value if names.size() == 2 and i == 0 else value)
		if absf(_strength(names[i]) - strength) <= 0.0001 or (only_new and (strength == 0.0 or _strength(names[i]) > 0.0)):
			continue
		if strength > 0.0:
			Input.action_press(names[i], strength)
		else:
			Input.action_release(names[i])

## Finds out once whether a press made by a script counts as just pressed in the same step, as a key does.
func _probe_press_shift() -> void:
	InputMap.add_action("ludic_probe")
	Input.action_press("ludic_probe")
	_press_shift = 0 if Input.is_action_just_pressed("ludic_probe") else 1
	Input.action_release("ludic_probe")
	InputMap.erase_action("ludic_probe")
	if _press_shift == 1:
		var source := GDScript.new()
		source.source_code = AFTER_STEP
		if source.reload() != OK:
			return
		var helper = source.new()
		helper.on_step = _press_early
		helper.process_mode = Node.PROCESS_MODE_ALWAYS
		helper.process_physics_priority = 1000
		add_child(helper)

## After the game's nodes played a driven step: new presses of the next step, so the game sees them as just pressed in it.
func _press_early() -> void:
	if _run.is_empty() or _run["phase"] != "playing" or _is_over():
		return
	var at: int = _run["done"].size()
	var one: Dictionary = _run["steps"][at]
	if one.has("frames") and _run["frames"] + 1 >= int(one["frames"]):
		if at + 1 >= _run["steps"].size():
			return
		one = _run["steps"][at + 1]
	var given = one.get("inputs")
	if not (given is Dictionary):
		return
	for action in drive_actions:
		_press_as(drive_actions[action], float(given.get(action, 0.0)), true)

# --- Recording and replaying (handbook LUDIC-M09) ---

## Starts the level again with this seed and writes down the inputs of every step from there, as "drive_actions" names them.
## A person may record: the session stays theirs. Without a seed, a new one is chosen. Returns the seed.
func start_recording(seed_value: int = -1) -> int:
	# Like play data, a recording is kept only after the tester agreed, and never after "Do not record my play".
	if is_release() or not _run.is_empty() or _rehearsal != null or not _may_keep():
		return -1
	if seed_value < 0:
		seed_value = _random_seed()
	_begin_recording()
	_seed = seed_value
	_frame = 0
	_time_ms = 0.0
	seed(_seed)
	_restart_in_steps = 0
	_next_reason = "program"
	if reset_requested.get_connections().is_empty():
		_recording["scene"] = get_tree().current_scene
		get_tree().reload_current_scene()
	else:
		reset_requested.emit(_seed)
	return _seed

func _begin_recording() -> void:
	# A recording that is under way already set 60 steps a second. The game's own number is the one before it.
	_recording = {"steps": [], "outcomes": [], "tuning_changed": false, "variant": active_variant, "values": values.duplicate(), "ticks_before": _recording.get("ticks_before", Engine.physics_ticks_per_second)}
	# A step of a recording is always 1/60 s, also in a game that runs its physics more often.
	Engine.physics_ticks_per_second = int(STEPS_PER_SECOND)

## The level was started again from outside its own steps, such as with a restart key. The recording begins again from there.
func _begin_again() -> void:
	_begin_recording()
	_recording["restarted"] = true
	seed(_seed)
	_frame = 0
	_time_ms = 0.0

## Ends the recording, saves it to the file (by default in user://) and returns it. It is also a drive file.
func stop_recording(file: String = "") -> Dictionary:
	if _recording.is_empty():
		return {}
	var made := _recording
	_recording = {}
	Engine.physics_ticks_per_second = made["ticks_before"]
	if not _may_keep():
		return {}
	var result := {
		"schema_version": "1.0.0",
		"kind": "ludic-recording",
		"game": _game_name(),
		"source": play_source(),
		"seed": _seed,
		"variant": made["variant"],
		"values": made["values"],
		"steps": made["steps"],
		"outcomes": made["outcomes"],
		"end_state": state()
	}
	if made["tuning_changed"]:
		result["tuning_changed"] = true
	if made.get("restarted", false):
		result["restarted"] = true
	result["build"] = _build.duplicate()
	if file == "":
		file = "user://ludic-recording-%d-%d.json" % [_seed, made["outcomes"].size()]
	if _write_json(file, result):
		last_recording_file = file
	return result

## The inputs that the player holds in this step.
func _live_inputs() -> Dictionary:
	var out := {}
	for action in drive_actions.keys():
		var names: Array = drive_actions[action]
		var value := 0.0
		if names.size() == 2:
			value = _strength(names[1]) - _strength(names[0])
		elif names.size() == 1:
			value = _strength(names[0])
			if InputMap.has_action(names[0]) and Input.is_action_just_pressed(names[0]):
				value = maxf(value, 1.0) # a tap that ended before this step
		out[action] = snappedf(value, 0.0001)
	return out

func _strength(action_name: String) -> float:
	return Input.get_action_strength(action_name) if InputMap.has_action(action_name) else 0.0

func _filled(inputs: Dictionary) -> Dictionary:
	var out := {}
	for action in drive_actions.keys():
		out[action] = 0.0
	for action in inputs.keys():
		out[action] = float(inputs[action])
	return out

## Steps with the same inputs are kept together, as in a drive file. Steps with nothing pressed are kept too.
func _note_inputs(inputs: Dictionary) -> void:
	var steps: Array = _recording["steps"]
	if not steps.is_empty():
		var last: Dictionary = steps.back()
		if last["inputs"] == inputs:
			last["frames"] += 1
			return
	steps.append({"frames": 1, "inputs": inputs.duplicate()})

## Plays a recording (a Dictionary, or the path of its file) again and says whether it ends the same way. Use it with "await".
## Nothing of it becomes part of the session, and it does not make the session a bot's.
func replay(recording) -> Dictionary:
	var made = _as_recording(recording)
	var problem := _recording_problem(made)
	if problem != "":
		push_error(problem)
		return {"kind": "ludic-replay", "same": false, "error": {"message": problem}}
	var again: Dictionary = await _rehearse(made, made["values"], false)
	if again.is_empty():
		return {}
	var differs := _differences(made["end_state"], again["state"])
	var result := {
		"kind": "ludic-replay",
		"same": again["error"] == null and differs.is_empty() and _same(again["outcomes"], made["outcomes"]),
		"frames": again["frames"],
		"end_state": again["state"],
		"outcomes": again["outcomes"],
		"differs": differs,
		"error": again["error"]
	}
	if made.get("tuning_changed", false) == true:
		result["note"] = "The values were changed while this was recorded, so it cannot end the same way for certain."
	return result

## Plays the same inputs with the values of another variant, or with "other_values", and says from which step on the runs differ.
## Use it with "await".
func compare_replay(recording, variant: String, other_values: Dictionary = {}) -> Dictionary:
	var made = _as_recording(recording)
	var problem := _recording_problem(made)
	var has_variant: bool = variant == "default" or tuning.get("variants", {}).has(variant)
	if problem == "" and other_values.is_empty() and not has_variant:
		problem = "There is no variant %s." % variant
	if problem != "":
		push_error(problem)
		return {"kind": "ludic-replay-comparison", "same": false, "error": {"message": problem}}
	var second_values: Dictionary = other_values if not other_values.is_empty() else _resolve_values(variant)
	var first: Dictionary = await _rehearse(made, made["values"], true)
	if first.is_empty():
		return {}
	var second: Dictionary = await _rehearse(made, second_values, true)
	if second.is_empty():
		return {}
	var at := -1
	for i in first["states"].size():
		if i >= second["states"].size() or not _differences(first["states"][i], second["states"][i]).is_empty():
			at = i
			break
	var first_difference = null
	if at >= 0:
		first_difference = {"frame": at, "time_ms": snappedf(at * 1000.0 / STEPS_PER_SECOND, 0.1), "state": _differences(first["states"][at], second["states"][at] if at < second["states"].size() else {})}
	return {
		"kind": "ludic-replay-comparison",
		"recorded_with": made["variant"],
		"compared_with": "own values" if not other_values.is_empty() else variant,
		"changed_values": _differences(made["values"], second_values),
		"same": at < 0,
		"first_difference": first_difference,
		"recorded": {"outcomes": first["outcomes"], "end_state": first["state"], "error": first["error"]},
		"compared": {"outcomes": second["outcomes"], "end_state": second["state"], "error": second["error"]},
		"same_outcome": _same(first["outcomes"], second["outcomes"])
	}

func _as_recording(recording):
	if recording is String:
		return JSON.parse_string(FileAccess.get_file_as_string(recording)) if FileAccess.file_exists(recording) else null
	return recording

func _recording_problem(made) -> String:
	if not (made is Dictionary) or made.get("kind") != "ludic-recording" or not (made.get("end_state") is Dictionary) or not (made.get("values") is Dictionary):
		return "This is not a recording that Ludic made."
	var problem := _plan_problem(made)
	if problem != "":
		return "This recording cannot be played: %s." % problem
	for one in made["steps"]:
		if one.has("until"):
			return "A recording has steps with a number of frames only."
	return ""

## Plays the plan from the start of its level with these values, keeps what happens out of the session,
## and then starts the level again with the values and the seed from before.
func _rehearse(plan: Dictionary, use_values: Dictionary, trace: bool) -> Dictionary:
	if is_release() or not _run.is_empty() or _rehearsal != null:
		push_warning("Ludic is still playing. Wait until it is done before you replay.")
		return {}
	_flush_changes() # a change made just before belongs to the session, compared with the values from before
	var before := {"values": values.duplicate(), "variant": active_variant, "seed": _seed, "paused": get_tree().paused, "driver_paused": _driver_paused, "recording": _recording, "errors": _error_total}
	_recording = {}
	_rehearsal = []
	_use_values(use_values)
	_start_run(plan["steps"], int(plan.get("seed", _seed)), trace)
	var run: Dictionary = await drive_done
	var happened: Array = _rehearsal
	var error = null
	if _error_total > int(before["errors"]):
		error = {"message": _last_error.get("message", ""), "where": _last_error.get("where", ""), "frame": _frame}
	var done := {"state": state(), "frames": _frame, "events": happened, "outcomes": _outcomes_of(happened), "error": error, "states": run.get("states", [])}
	_use_values(before["values"])
	active_variant = before["variant"]
	_rehearsal = null
	_recording = before["recording"]
	_start_run([], before["seed"])
	await drive_done
	# The game's own pause menu may unpause later. That must not leave Ludic thinking that it paused the game.
	get_tree().paused = before["paused"]
	_driver_paused = before["driver_paused"]
	return done

func _outcomes_of(happened: Array) -> Array:
	var out := []
	for evt in happened:
		if evt["type"] == "attempt_win" or evt["type"] == "attempt_fail":
			out.append({"type": evt["type"], "frame": evt["frame"]})
	return out

## The parts of two states that differ, as { name: [first, second] }, without the clocks.
func _differences(a, b) -> Dictionary:
	var out := {}
	var first: Dictionary = a if a is Dictionary else {}
	var second: Dictionary = b if b is Dictionary else {}
	var names := first.keys()
	for k in second.keys():
		if not names.has(k):
			names.append(k)
	for k in names:
		if CLOCKS.has(str(k)):
			continue
		if not _same(first.get(k), second.get(k)):
			out[k] = [first.get(k), second.get(k)]
	return out

## Numbers are the same when they are equal after rounding to 4 decimals. A file holds every number as a float.
func _same(a, b) -> bool:
	return JSON.stringify(_plain(a)) == JSON.stringify(_plain(b))

func _plain(v):
	if v is int or v is float:
		return snappedf(float(v), 0.0001) + 0.0
	if v is Array:
		var items := []
		for one in v:
			items.append(_plain(one))
		return items
	if v is Dictionary:
		var fields := {}
		for k in v.keys():
			fields[str(k)] = _plain(v[k])
		return fields
	return v

# --- How well the game runs ---

func _is_recording() -> bool:
	return _is_capture or not is_release()

## Godot can tell a script about errors since 4.5. Older versions could not even read a script that mentions its Logger.
func _follow_errors() -> void:
	if not _is_recording() or not ClassDB.class_exists("Logger") or not OS.has_method("add_logger"):
		return
	var source := GDScript.new()
	source.source_code = FOLLOW_ERRORS
	if source.reload() != OK:
		return
	_logger = source.new()
	_logger.on_error = _note_error
	OS.call("add_logger", _logger)

func _exit_tree() -> void:
	_save_at_end()
	_saved_at_end = true
	for job in _encoding:
		job[0].wait_to_finish()
	_encoding = []
	if _logger != null:
		OS.call("remove_logger", _logger)
		_logger = null

## Can be called from any thread.
func _note_error(message: String, where: String) -> void:
	_error_lock.lock()
	if _error_lines.size() < 200:
		_error_lines.append([message.left(300), where])
	_error_lock.unlock()

func _take_errors() -> void:
	_error_lock.lock()
	var lines := _error_lines
	_error_lines = []
	_error_lock.unlock()
	for line in lines:
		_more_errors += 1
		_error_total += 1
		_last_error = {"message": line[0], "where": line[1]}
		var known = null
		for e in _errors:
			if e["message"] == line[0] and e["where"] == line[1]:
				known = e
		if known != null:
			known["count"] += 1
		elif _errors.size() < MAX_ERRORS:
			_errors.append({"message": line[0], "where": line[1], "count": 1})
			track_event("error", {"message": line[0], "where": line[1], "count": 1})
		if not _run.is_empty():
			_run["failed"] = true

func _measure() -> void:
	if not _is_recording():
		return
	_take_errors()
	var now := Time.get_ticks_usec()
	var before := _last_frame_usec
	_last_frame_usec = now
	if before < 0:
		return
	_note_input_delay(now)
	var ms := (now - before) / 1000.0
	var reason := _leave_out_next
	_leave_out_next = ""
	if reason == "" and (_driver_paused or _prompt != null or (not _run.is_empty() and not _is_capture)):
		reason = "paused"
	if reason == "" and not _is_capture and DisplayServer.get_name() != "headless" and not get_window().has_focus():
		reason = "hidden"
	if reason != "":
		_left_out[reason] = _left_out.get(reason, 0.0) + ms
		_press_usec = -1
		return
	_times.append(ms)
	if ms > _worst_ms:
		_worst_ms = ms
		_worst_at_ms = Time.get_ticks_msec() - _start_msec
	if ms > LONG_FRAME_MS:
		_long_frames += 1
		if now - _last_long_usec >= 1000000:
			_last_long_usec = now
			track_event("long_frame", {"ms": snappedf(ms, 0.1)})
	if _is_capture:
		_run_ms += ms
		_all_times.append(ms)
		_all_worst.append({"ms": snappedf(ms, 0.1), "at_ms": roundi(_run_ms), "step": _run["done"].size() + 1 if not _run.is_empty() else null, "frame": _frame})
		_all_worst.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["ms"] > b["ms"])
		_all_worst = _all_worst.slice(0, 5)
		_most_memory = maxi(_most_memory, OS.get_static_memory_usage())
	if _sum(_times) >= REPORT_SECONDS * 1000.0:
		_report_frames()
		# Without Studio, the file is the only copy. An editor's Stop button ends the game without a goodbye.
		if _connection != "connected" and _may_keep():
			_save_bundle()

func _sum(times: Array) -> float:
	var all := 0.0
	for ms in times:
		all += ms
	return all

## The value that this share of the times stays within.
func _percentile(times: Array, share: float):
	if times.is_empty():
		return null
	var sorted := times.duplicate()
	sorted.sort()
	return snappedf(sorted[maxi(0, ceili(sorted.size() * share) - 1)], 0.1)

func _histogram(times: Array) -> Array:
	var counts := []
	counts.resize(FRAME_LIMITS.size() + 1)
	counts.fill(0)
	for ms in times:
		var at := 0
		while at < FRAME_LIMITS.size() and ms > FRAME_LIMITS[at]:
			at += 1
		counts[at] += 1
	return counts

## Sums up what happened since the last report.
func _report_frames() -> void:
	if _times.is_empty() and _more_errors == 0:
		return
	var left_out := {}
	for reason in _left_out:
		left_out[reason] = roundi(_left_out[reason])
	var has_times := not _times.is_empty()
	track_event("frame_report", {
		"seconds": snappedf(_sum(_times) / 1000.0, 0.01), "frames": _times.size(),
		"p50_ms": _percentile(_times, 0.5), "p95_ms": _percentile(_times, 0.95), "p99_ms": _percentile(_times, 0.99),
		"worst_ms": snappedf(_worst_ms, 0.1) if has_times else null, "worst_at_ms": _worst_at_ms if has_times else null,
		"long_frames": _long_frames, "errors": _more_errors, "histogram": _histogram(_times), "left_out_ms": left_out
	})
	if not _delays.is_empty():
		track_event("input_delay", {"count": _delays.size(), "p50_ms": _percentile(_delays, 0.5), "p95_ms": _percentile(_delays, 0.95), "histogram": _histogram(_delays)})
	_times = []
	_delays = []
	_left_out = {}
	_worst_ms = 0.0
	_long_frames = 0
	_more_errors = 0

## Only while the state stood still, because in a moving game nobody can tell what the key changed.
func _note_press() -> void:
	if _is_bot or _prompt != null or _press_usec >= 0 or not _stood_still or not _is_recording():
		return
	_press_usec = Time.get_ticks_usec()
	_press_state = _state_before
	_press_seen = false

func _note_input_delay(now: int) -> void:
	if _is_bot or not state_provider.is_valid():
		return
	if _press_usec >= 0 and _press_seen:
		_delays.append((now - _press_usec) / 1000.0)
		_press_usec = -1
	var current := JSON.stringify(_game_state())
	if _press_usec >= 0 and current != _press_state:
		_press_seen = true
	elif _press_usec >= 0 and (now - _press_usec) / 1000.0 > MAX_INPUT_WAIT_MS:
		_press_usec = -1
	_stood_still = current == _state_before
	_state_before = current

## Pictures are made after their moment, and Studio answers later still. A run that ends waits for them, if Studio is there.
func _wait_for_studio(seconds: float) -> void:
	var until := Time.get_ticks_msec() + int(seconds * 1000.0)
	while _http != null and _connection == "connected" and Time.get_ticks_msec() < until and (_sending or _pictures_in_work > 0 or not _pictures.is_empty() or _events_sent < events.size()):
		await get_tree().process_frame

# --- Started from the command line, or as the copy that "ludic build" measures ---

func _argument(wanted: String) -> String:
	for one in OS.get_cmdline_user_args():
		if one.begins_with("--" + wanted + "="):
			return one.substr(wanted.length() + 3)
	return ""

## --ludic-drive=<file> plays a drive file, and --ludic-record=<file> also saves it as a recording.
## --ludic-replay=<file> plays a recording again, and --ludic-compare=<variant> compares it with that variant.
## Each writes its result to --ludic-result=<file> and ends the game.
func _play_from_command_line() -> void:
	var result_file := _argument("ludic-result")
	var plan_file := ""
	var replay_file := ""
	var record_file := ""
	if _is_capture:
		plan_file = tuning_path.get_base_dir().path_join("ludic.drive.json")
	elif not is_release():
		plan_file = _argument("ludic-drive")
		replay_file = _argument("ludic-replay")
		record_file = _argument("ludic-record")
	if result_file == "" or (plan_file == "" and replay_file == ""):
		return
	mark_as_bot()
	if _is_capture:
		AudioServer.set_bus_mute(0, true) # Nobody expects sound from a test run.
	# The first frames belong to the loading of the game.
	for i in 3:
		await get_tree().process_frame
	if replay_file != "":
		var compare_with := _argument("ludic-compare")
		var answer := {}
		if compare_with != "":
			answer = await compare_replay(replay_file, compare_with)
		else:
			answer = await replay(replay_file)
		_write_json(result_file, answer)
		get_tree().quit()
		return
	var load_ms := Time.get_ticks_msec()
	var played := not _is_capture or FileAccess.file_exists(plan_file)
	var run := {"passed": false, "steps": [], "final_state": null}
	if played:
		if record_file != "":
			_begin_recording()
		run = await drive(plan_file)
		if record_file != "":
			stop_recording(record_file)
	else:
		await get_tree().create_timer(2.0).timeout # Nobody wrote a drive file, so this only shows that the game runs.
	await _wait_for_studio(10.0)
	_take_errors()
	var result := {
		"schema_version": "1.0.0", "kind": "ludic-drive-result", "source": "bot", "game": tuning.get("game", ProjectSettings.get_setting("application/config/name", "Godot Game")),
		"pace": "normal" if _is_capture else "fast", "seed": _seed,
		"passed": _errors.is_empty() and (run["passed"] if played else not _all_times.is_empty()),
		"steps": run["steps"], "final_state": run.get("final_state"), "errors": _errors, "build": _build,
		"tuning": {"variant": active_variant, "values": values}
	}
	if _is_capture:
		var size := DisplayServer.window_get_size()
		result["played"] = played
		result["device"] = {"graphics": RenderingServer.get_video_adapter_name(), "graphics_api": RenderingServer.get_video_adapter_api_version(), "width": size.x, "height": size.y}
		result["performance"] = {
			"seconds": snappedf(_run_ms / 1000.0, 0.01), "frames": _all_times.size(),
			"p50_ms": _percentile(_all_times, 0.5), "p95_ms": _percentile(_all_times, 0.95), "p99_ms": _percentile(_all_times, 0.99),
			"worst": _all_worst, "histogram": _histogram(_all_times), "load_ms": load_ms, "memory_mb": snappedf(_most_memory / 1048576.0, 0.1)
		}
	else:
		var saved := export_playtest_bundle()
		result["playtest_file"] = ProjectSettings.globalize_path(saved) if saved != "" else null
	_write_json(result_file, result)
	get_tree().quit()
