extends Node
## Ludic Bridge for Godot 4 (v2.0.0)
## Drop-in Autoload script for live tuning (res://ludic.tuning.json),
## A/B variant hotkeys (1/2/3), hesitation telemetry, and Playtest Bundle export.

@export var tuning_path: String = "res://ludic.tuning.json"
@export var bridge_url: String = "http://127.0.0.1:4173/api/telemetry"
@export var sync_to_studio: bool = false
@export var hesitation_threshold_sec: float = 3.0

var tuning: Dictionary = {}
var active_variant: String = "default"
var values: Dictionary = {}
var events: Array = []

var _session_id: String = ""
var _started_at: String = ""
var _start_msec: int = 0
var _in_active_play: bool = false
var _first_action_sent: bool = false
var _idle_sec: float = 0.0
var _hesitation_logged: bool = false
var _last_end_msec: int = -1
var _http: HTTPRequest = null

func _ready() -> void:
	_start_msec = Time.get_ticks_msec()
	_started_at = Time.get_datetime_string_from_system(true, true) + "Z"
	_session_id = "SES-GODOT-%d" % Time.get_unix_time_from_system()
	if sync_to_studio:
		_http = HTTPRequest.new()
		add_child(_http)
	load_tuning()
	track_event("session_start", {"engine": "godot-4"})

func _process(delta: float) -> void:
	if _in_active_play and not _hesitation_logged:
		_idle_sec += delta
		if _idle_sec >= hesitation_threshold_sec:
			_hesitation_logged = true
			track_event("hesitation", {"idle_ms": int(_idle_sec * 1000.0)})

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		mark_input_activity()
		if event.keycode == KEY_1:
			apply_variant("A")
		elif event.keycode == KEY_2:
			apply_variant("B")
		elif event.keycode == KEY_3:
			apply_variant("C")

func load_tuning() -> void:
	if not FileAccess.file_exists(tuning_path):
		return
	var f := FileAccess.open(tuning_path, FileAccess.READ)
	if f == null:
		return
	var parsed = JSON.parse_string(f.get_as_text())
	if typeof(parsed) == TYPE_DICTIONARY:
		tuning = parsed
		active_variant = str(tuning.get("active_variant", "default"))
		apply_variant(active_variant)

func get_param(key: String, fallback: float = 0.0) -> float:
	if values.has(key):
		return float(values[key])
	return fallback

func apply_variant(variant_name: String) -> void:
	active_variant = variant_name
	values.clear()
	var params: Dictionary = tuning.get("params", {})
	var variants: Dictionary = tuning.get("variants", {})
	var overrides: Dictionary = variants.get(variant_name, {}) if variant_name != "default" else {}
	for k in params.keys():
		values[k] = overrides.get(k, params[k].get("default", 0.0))
	track_event("variant_switch", {"variant": variant_name})

func mark_input_activity() -> void:
	_idle_sec = 0.0
	_hesitation_logged = false
	if _in_active_play and not _first_action_sent:
		_first_action_sent = true
		track_event("first_action", {})

func track_event(event_type: String, data: Dictionary = {}) -> void:
	var now_msec := Time.get_ticks_msec()
	var evt := {
		"type": event_type,
		"t_ms": now_msec - _start_msec,
		"variant": active_variant
	}
	for k in data.keys():
		evt[k] = data[k]
	if event_type == "attempt_start":
		_in_active_play = true
		_first_action_sent = false
		_idle_sec = 0.0
		_hesitation_logged = false
		if _last_end_msec >= 0:
			events.append({
				"type": "retry_start",
				"t_ms": evt["t_ms"],
				"variant": active_variant,
				"retry_delay_ms": now_msec - _last_end_msec
			})
	elif event_type == "attempt_fail" or event_type == "attempt_win":
		_in_active_play = false
		_last_end_msec = now_msec
	events.append(evt)
	if sync_to_studio and _http != null:
		var body := JSON.stringify({
			"session_id": _session_id,
			"game": tuning.get("game", "Godot Game"),
			"tester": "godot-player",
			"source": "human",
			"event": evt
		})
		_http.request(bridge_url, ["Content-Type: application/json"], HTTPClient.METHOD_POST, body)

func export_playtest_bundle(tester_name: String = "godot-player") -> String:
	var ended_at := Time.get_datetime_string_from_system(true, true) + "Z"
	var bundle := {
		"schema_version": "1.0.0",
		"source": "human",
		"game": tuning.get("game", "Godot Game"),
		"started_at": _started_at,
		"ended_at": ended_at,
		"sessions": [{
			"session_id": _session_id,
			"tester": tester_name,
			"started_at": _started_at,
			"ended_at": ended_at,
			"active_variant": active_variant,
			"events": events
		}]
	}
	var out_path := "user://ludic-playtest-%d.json" % Time.get_unix_time_from_system()
	var f := FileAccess.open(out_path, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(bundle, "\t"))
	return out_path
