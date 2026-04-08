extends Control
class_name TruthCertificatePopup

@onready var panel: PanelContainer = $Panel
@onready var body: RichTextLabel = $Panel/VBox/Body
@onready var export_status: Label = $Panel/VBox/ExportStatus

func _ready() -> void:
visible = false
modulate.a = 0.0

func present(certificate: Dictionary) -> void:
	body.text = "[b]Simulation Truth Certificate[/b]\nParity: %s\nE_hal: %s\nEnergy Saved: %s%%\nTrained Work: %s J\nBaseline Work: %s J\nPassivity: %s\nManifest: %s" % [
		certificate.get("parity_score", "n/a"),
		certificate.get("e_hal", "n/a"),
		certificate.get("energy_saved_percent", "n/a"),
		certificate.get("cumulative_work", "n/a"),
		certificate.get("baseline_work", "n/a"),
		"PASS" if certificate.get("passivity", false) else "WARN",
		certificate.get("manifest_hash", "n/a")
	]
	visible = true
	var tween := create_tween()
	tween.tween_property(self, "modulate:a", 1.0, 0.35).from(0.0)
	tween.tween_property(panel, "scale", Vector2(1.0, 1.0), 0.25).from(Vector2(0.92, 0.92))

func set_export_status(text: String) -> void:
	export_status.text = text

func _on_close_pressed() -> void:
	visible = false
