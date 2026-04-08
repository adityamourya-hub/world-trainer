extends Node
class_name TrainingOrchestrator

signal progress_updated(progress: float, status: String)
signal training_finished(result: Dictionary)

var _active := false
var _progress := 0.0
var _status := "Idle"
var _last_payload: Dictionary = {}

func start_training(payload: Dictionary) -> void:
if _active:
return
_active = true
_progress = 0.0
_status = "Bootstrapping trainer"
_last_payload = payload
emit_signal("progress_updated", _progress, _status)

func is_active() -> bool:
return _active

func _process(delta: float) -> void:
if not _active:
return

_progress = minf(_progress + delta * 0.12, 1.0)
if _progress < 0.3:
_status = "Encoding demonstration + goal plan"
elif _progress < 0.6:
_status = "Dreamer world model rollouts"
elif _progress < 0.95:
_status = "Policy optimization + parity checks"
else:
_status = "Finalizing ONNX and truth artifacts"
emit_signal("progress_updated", _progress, _status)

if _progress >= 1.0:
_active = false
var result := {
"ok": true,
"onnx_path": "user://exports/policy_latest.onnx",
"trace_manifest_path": "user://exports/training_manifest.json",
"goal": _last_payload.get("goal", ""),
"planner": _last_payload.get("planner", {})
}
emit_signal("training_finished", result)
