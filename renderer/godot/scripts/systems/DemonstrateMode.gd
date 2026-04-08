extends Node3D
class_name DemonstrateMode

signal recording_started()
signal recording_stopped(trace_meta: Dictionary)

@export var max_duration_sec := 20.0
@export var sample_rate_hz := 30.0

var _active := false
var _target: Node3D
var _frames: Array[Dictionary] = []
var _elapsed := 0.0
var _sample_accumulator := 0.0

func start(target: Node3D) -> void:
_target = target
_frames.clear()
_elapsed = 0.0
_sample_accumulator = 0.0
_active = true
emit_signal("recording_started")

func stop() -> Dictionary:
_active = false
var meta := _save_trace()
emit_signal("recording_stopped", meta)
return meta

func is_active() -> bool:
return _active

func _physics_process(delta: float) -> void:
if not _active or _target == null:
return

_elapsed += delta
_sample_accumulator += delta
if _elapsed >= max_duration_sec:
stop()
return

var tick := 1.0 / maxf(1.0, sample_rate_hz)
if _sample_accumulator < tick:
return
_sample_accumulator = 0.0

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
"input": {
"x": Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left"),
"y": Input.get_action_strength("ui_up") - Input.get_action_strength("ui_down"),
"boost": Input.is_action_pressed("ui_select")
}
})

func to_training_payload(robot: String, goal: String) -> Dictionary:
return {
"robot": robot,
"goal": goal,
"demonstration_frames": _frames,
"frame_count": _frames.size(),
"duration_sec": snapped(_elapsed, 0.001)
}

func _save_trace() -> Dictionary:
DirAccess.make_dir_recursive_absolute("user://demonstrations")
var path := "user://demonstrations/demo_%s.json" % Time.get_datetime_string_from_system().replace(":", "-")
var payload := {
"trace_version": "v1",
"source": "demonstrate-mode",
"frames": _frames
}
var file := FileAccess.open(path, FileAccess.WRITE)
if file:
file.store_string(JSON.stringify(payload, "\t"))
file.close()
return {"path": path, "frame_count": _frames.size(), "duration_sec": snapped(_elapsed, 0.001)}
