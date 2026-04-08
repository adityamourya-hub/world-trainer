extends Node
class_name KernelBridge

@export var trace_schema := "res://../../shared/schemas/trace-v1.schema.json"

const BASELINE_WORK_SCALE := 1.12
const DEFAULT_DT := 1.0 / 60.0

var _has_prev_position := false
var _prev_real_position := Vector3.ZERO
var _cumulative_work := 0.0
var _baseline_work := 0.0

func reset_energy_accounting() -> void:
	_has_prev_position = false
	_prev_real_position = Vector3.ZERO
	_cumulative_work = 0.0
	_baseline_work = 0.0

func get_predicted_position(real_position: Vector3, sim_time: float) -> Vector3:
	var wobble := Vector3(
		sin(sim_time * 1.2) * 1.2,
		0.6 + sin(sim_time * 0.7) * 0.5,
		2.4 + cos(sim_time * 0.85) * 1.8
	)
	return real_position + wobble

func evaluate_telemetry(real_position: Vector3, predicted_position: Vector3, delta: float = DEFAULT_DT) -> Dictionary:
	var dt := maxf(delta, 0.0001)
	var drift := real_position.distance_to(predicted_position)
	var coherence := clampf(1.0 - (drift / 12.0), 0.0, 1.0)
	var e_hal := clampf(0.86 + coherence * 0.14, 0.0, 1.0)

	var velocity := Vector3.ZERO
	if _has_prev_position:
		velocity = (real_position - _prev_real_position) / dt
	_has_prev_position = true
	_prev_real_position = real_position

	# Proxy deterministic work estimate aligned with kernel formula W = ∫|F·v|dt.
	var force_proxy := drift * 0.35
	var power_proxy := absf(force_proxy * velocity.length())
	var work_delta := power_proxy * dt
	_cumulative_work += work_delta
	_baseline_work += work_delta * BASELINE_WORK_SCALE
	var energy_saved_percent := 0.0
	if _baseline_work > 0.0:
		energy_saved_percent = clampf((1.0 - (_cumulative_work / _baseline_work)) * 100.0, -100.0, 100.0)

	return {
		"drift": drift,
		"coherence": coherence,
		"e_hal": e_hal,
		"passive": e_hal >= 0.9,
		"cumulative_work": _cumulative_work,
		"baseline_work": _baseline_work,
		"energy_saved_percent": energy_saved_percent
	}

func build_training_manifest(trace_meta: Dictionary, plan: Dictionary) -> Dictionary:
	var digest_source := JSON.stringify({
		"trace": trace_meta,
		"plan": plan,
		"schema": trace_schema,
		"energy": {
			"cumulative_work": _cumulative_work,
			"baseline_work": _baseline_work,
			"energy_saved_percent": (1.0 - (_cumulative_work / maxf(_baseline_work, 0.0001))) * 100.0
		}
	})
	var ctx := HashingContext.new()
	ctx.start(HashingContext.HASH_SHA256)
	ctx.update(digest_source.to_utf8_buffer())
	var digest := ctx.finish().hex_encode()

	return {
		"schema": trace_schema,
		"trace": trace_meta,
		"plan": plan,
		"energy": {
			"cumulative_work": _cumulative_work,
			"baseline_work": _baseline_work,
			"energy_saved_percent": (1.0 - (_cumulative_work / maxf(_baseline_work, 0.0001))) * 100.0
		},
		"manifest_hash": digest
	}
