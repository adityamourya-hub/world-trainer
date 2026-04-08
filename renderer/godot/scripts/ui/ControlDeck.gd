extends CanvasLayer
class_name ControlDeck

signal configure_llm(provider: String, model: String, api_key: String, endpoint: String)
signal goal_submitted(goal_text: String)
signal train_requested()
signal demo_toggle_requested(enable: bool)
signal certificate_export_requested()

@onready var status_label: Label = $MainPanel/VBox/StatusLabel
@onready var provider_option: OptionButton = $MainPanel/VBox/LLMPanel/Form/Provider
@onready var model_input: LineEdit = $MainPanel/VBox/LLMPanel/Form/Model
@onready var endpoint_input: LineEdit = $MainPanel/VBox/LLMPanel/Form/Endpoint
@onready var api_key_input: LineEdit = $MainPanel/VBox/LLMPanel/Form/ApiKey
@onready var goal_input: TextEdit = $MainPanel/VBox/GoalPanel/GoalInput
@onready var plan_view: RichTextLabel = $MainPanel/VBox/GoalPanel/PlanView
@onready var train_progress: ProgressBar = $MainPanel/VBox/TrainingPanel/Progress
@onready var training_status: Label = $MainPanel/VBox/TrainingPanel/TrainingStatus
@onready var coherence_val: Label = $MainPanel/VBox/TelemetryPanel/Grid/CoherenceVal
@onready var ehal_val: Label = $MainPanel/VBox/TelemetryPanel/Grid/EHalVal
@onready var drift_val: Label = $MainPanel/VBox/TelemetryPanel/Grid/DriftVal
@onready var passivity_val: Label = $MainPanel/VBox/TelemetryPanel/Grid/PassivityVal
@onready var cert_text: RichTextLabel = $MainPanel/VBox/CertificatePanel/CertificateText

func _ready() -> void:
provider_option.clear()
for provider_name in ["OpenAI", "Claude", "Grok", "Custom"]:
provider_option.add_item(provider_name)
provider_option.select(0)
status_label.text = "Mode: Manual play"

func set_llm_defaults(provider: String, model: String, endpoint: String, api_key: String) -> void:
var idx := ["OpenAI", "Claude", "Grok", "Custom"].find(provider)
provider_option.select(idx if idx >= 0 else 3)
model_input.text = model
endpoint_input.text = endpoint
api_key_input.text = api_key

func _on_save_llm_pressed() -> void:
emit_signal("configure_llm", provider_option.get_item_text(provider_option.get_selected_id()), model_input.text, api_key_input.text, endpoint_input.text)
set_status("LLM config saved locally.")

func _on_plan_pressed() -> void:
emit_signal("goal_submitted", goal_input.text)

func _on_train_pressed() -> void:
emit_signal("train_requested")

func _on_demo_pressed() -> void:
emit_signal("demo_toggle_requested", true)

func _on_stop_demo_pressed() -> void:
emit_signal("demo_toggle_requested", false)

func _on_export_cert_pressed() -> void:
emit_signal("certificate_export_requested")

func set_status(message: String) -> void:
status_label.text = message

func set_goal_plan(plan: Dictionary) -> void:
if not plan.get("ok", false):
plan_view.text = "[color=red]%s[/color]" % plan.get("error", "Planning failed")
return
var text := "[b]Planner:[/b] %s / %s\n" % [plan.planner.provider, plan.planner.model]
text += "[b]Goal:[/b] %s\n\n[b]Steps[/b]\n" % plan.goal
for i in range(plan.steps.size()):
text += "%d. %s\n" % [i + 1, plan.steps[i]]
plan_view.text = text

func set_training_state(progress: float, status: String) -> void:
train_progress.value = progress * 100.0
training_status.text = status

func update_telemetry(telemetry: Dictionary) -> void:
coherence_val.text = str(snapped(telemetry.get("coherence", 0.0), 0.0001))
ehal_val.text = str(snapped(telemetry.get("e_hal", 0.0), 0.0001))
drift_val.text = str(snapped(telemetry.get("drift", 0.0), 0.001))
passivity_val.text = "PASS" if telemetry.get("passive", false) else "WARN"

func show_certificate(certificate: Dictionary) -> void:
cert_text.text = "[b]%s[/b]\nParity: %s\nE_hal: %s\nManifest: %s" % [
certificate.get("title", "Certificate"),
certificate.get("parity_score", "n/a"),
certificate.get("e_hal", "n/a"),
certificate.get("manifest_hash", "n/a")
]
