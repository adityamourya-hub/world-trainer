extends Node
class_name DemonstrateRecorder

signal recording_started()
signal recording_finished(result: Dictionary)

var _target: Node3D
var _frames: Array[Dictionary] = []
var _recording := false
var _elapsed := 0.0

@export var capture_hz := 30.0
@export var max_seconds := 20.0

var _capture_accumulator := 0.0

func start_recording(target: Node3D) -> void:
_target = target
_frames.clear()
_elapsed = 0.0
_capture_accumulator = 0.0
_recording = true
emit_signal("recording_started")

func stop_recording() -> Dictionary:
_recording = false
var trace_meta := _persist_trace()
emit_signal("recording_finished", trace_meta)
return trace_meta

func is_recording() -> bool:
return _recording

func _physics_process(delta: float) -> void:
if not _recording or _target == null:
return

_elapsed += delta
_capture_accumulator += delta
if _elapsed >= max_seconds:
stop_recording()
return

	var capture_interval := 1.0 / maxf(1.0, capture_hz)
	if _capture_accumulator < capture_interval:
return
_capture_accumulator = 0.0

_frames.append({
"t": snapped(_elapsed, 0.0001),
"position": {
"x": snapped(_target.global_position.x, 0.0001),
"y": snapped(_target.global_position.y, 0.0001),
"z": snapped(_target.global_position.z, 0.0001)
},
"rotation": {
"x": snapped(_target.global_rotation.x, 0.0001),
"y": snapped(_target.global_rotation.y, 0.0001),
"z": snapped(_target.global_rotation.z, 0.0001)
},
"action": {
"x": Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left"),
"y": Input.get_action_strength("ui_up") - Input.get_action_strength("ui_down"),
"boost": Input.is_action_pressed("ui_select")
}
})

func _persist_trace() -> Dictionary:
var dir_path := "user://traces"
DirAccess.make_dir_recursive_absolute(dir_path)

var file_name := "demo_trace_%s.json" % Time.get_datetime_string_from_system().replace(":", "-")
var trace_path := "%s/%s" % [dir_path, file_name]

var payload := {
"trace_version": "v1",
"source": "godot-demonstrate-mode",
"frames": _frames
}

var file := FileAccess.open(trace_path, FileAccess.WRITE)
if file:
file.store_string(JSON.stringify(payload, "\t"))
file.close()

return {
"trace_path": trace_path,
"frames": _frames.size(),
"duration_sec": snapped(_elapsed, 0.001)
}
