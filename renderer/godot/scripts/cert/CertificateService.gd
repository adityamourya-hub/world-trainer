extends Node
class_name CertificateService

func create_certificate(training_result: Dictionary, telemetry: Dictionary, manifest: Dictionary) -> Dictionary:
	var cumulative_work := training_result.get("trained_work", telemetry.get("cumulative_work", 0.0))
	var baseline_work := training_result.get("baseline_work", telemetry.get("baseline_work", 0.0))
	var energy_saved_percent := training_result.get("energy_saved_percent", telemetry.get("energy_saved_percent", 0.0))
	return {
		"title": "Simulation Truth Certificate",
		"issued_at": Time.get_datetime_string_from_system(true),
		"parity_score": snapped(telemetry.get("coherence", 0.0), 0.0001),
		"coherence_field": snapped(telemetry.get("coherence", 0.0), 0.0001),
		"e_hal": snapped(telemetry.get("e_hal", 0.0), 0.0001),
		"passivity": telemetry.get("passive", false),
		"cumulative_work": snapped(cumulative_work, 0.0001),
		"baseline_work": snapped(baseline_work, 0.0001),
		"energy_saved_percent": snapped(energy_saved_percent, 0.0001),
		"onnx_path": training_result.get("onnx_path", ""),
		"manifest_hash": manifest.get("manifest_hash", "")
	}

func export_certificate(certificate: Dictionary) -> String:
	DirAccess.make_dir_recursive_absolute("user://certificates")
	var path := "user://certificates/simulation_truth_%s.json" % Time.get_datetime_string_from_system().replace(":", "-")
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(certificate, "\t"))
		file.close()
	return path
