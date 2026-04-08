extends Node
class_name CertificateService

func create_certificate(training_result: Dictionary, telemetry: Dictionary, manifest: Dictionary) -> Dictionary:
return {
"title": "Simulation Truth Certificate",
"issued_at": Time.get_datetime_string_from_system(true),
"parity_score": snapped(telemetry.get("coherence", 0.0), 0.0001),
"coherence_field": snapped(telemetry.get("coherence", 0.0), 0.0001),
"e_hal": snapped(telemetry.get("e_hal", 0.0), 0.0001),
"passivity": telemetry.get("passive", false),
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
