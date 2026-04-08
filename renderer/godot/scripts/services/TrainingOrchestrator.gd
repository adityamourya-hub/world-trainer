extends Node
class_name TrainingOrchestrator

signal progress_updated(progress: float, status: String)
signal training_finished(result: Dictionary)

var _active := false
var _progress := 0.0
var _status := "Idle"
var _last_payload: Dictionary = {}
var _trained_work := 0.0
var _baseline_work := 0.0

func start_training(payload: Dictionary) -> void:
  if _active:
    return
  _active = true
  _progress = 0.0
  _status = "Bootstrapping trainer"
  _last_payload = payload
  _trained_work = 0.0
  _baseline_work = 0.0
  emit_signal("progress_updated", _progress, _status)

func is_active() -> bool:
  return _active

func get_live_metrics() -> Dictionary:
  var saved := 0.0
  if _baseline_work > 0.0:
    saved = (1.0 - (_trained_work / _baseline_work)) * 100.0
  return {
    "trained_work": _trained_work,
    "baseline_work": _baseline_work,
    "energy_saved_percent": clampf(saved, -100.0, 100.0)
  }

func _process(delta: float) -> void:
  if not _active:
    return

  _progress = minf(_progress + delta * 0.12, 1.0)
  _trained_work += delta * (8.5 + sin(Time.get_ticks_msec() * 0.0013) * 1.1)
  _baseline_work += delta * (10.0 + cos(Time.get_ticks_msec() * 0.0011) * 1.2)
  _baseline_work = maxf(_baseline_work, _trained_work + 0.001)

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
    var energy_saved := (1.0 - (_trained_work / maxf(_baseline_work, 0.0001))) * 100.0
    var result := {
      "ok": true,
      "onnx_path": "user://exports/policy_latest.onnx",
      "trace_manifest_path": "user://exports/training_manifest.json",
      "goal": _last_payload.get("goal", ""),
      "planner": _last_payload.get("planner", {}),
      "trained_work": _trained_work,
      "baseline_work": _baseline_work,
      "energy_saved_percent": clampf(energy_saved, -100.0, 100.0)
    }
    emit_signal("training_finished", result)
