extends Control
class_name GoalInputPanel

signal goal_submitted(payload: Dictionary)
signal train_requested()
signal demonstration_toggled(enabled: bool)

@onready var robot_option: OptionButton = $Panel/VBox/Form/Robot
@onready var provider_option: OptionButton = $Panel/VBox/Form/Provider
@onready var model_input: LineEdit = $Panel/VBox/Form/Model
@onready var goal_input: TextEdit = $Panel/VBox/GoalInput
@onready var plan_preview: RichTextLabel = $Panel/VBox/PlanPreview
@onready var status_label: Label = $Panel/VBox/Status

func _ready() -> void:
robot_option.clear()
for robot in ["Drone", "Humanoid", "Spaceship", "Quadruped"]:
robot_option.add_item(robot)
provider_option.clear()
for p in ["OpenAI", "Claude", "Grok", "Custom"]:
provider_option.add_item(p)

func apply_credentials(config: Dictionary) -> void:
var idx := ["OpenAI", "Claude", "Grok", "Custom"].find(config.get("provider", "Custom"))
provider_option.select(idx if idx >= 0 else 3)
model_input.text = config.get("model", model_input.text)

func _on_plan_pressed() -> void:
var payload := {
"robot": robot_option.get_item_text(robot_option.selected),
"provider": provider_option.get_item_text(provider_option.selected),
"model": model_input.text.strip_edges(),
"goal": goal_input.text.strip_edges()
}
emit_signal("goal_submitted", payload)
status_label.text = "Planning goal with selected LLM..."

func _on_train_pressed() -> void:
emit_signal("train_requested")
status_label.text = "Training requested."

func _on_demo_pressed() -> void:
emit_signal("demonstration_toggled", true)
status_label.text = "Demonstrate Mode ON"

func _on_demo_stop_pressed() -> void:
emit_signal("demonstration_toggled", false)
status_label.text = "Demonstrate Mode OFF"

func show_plan(plan: Dictionary) -> void:
if not plan.get("ok", false):
plan_preview.text = "[color=red]%s[/color]" % plan.get("error", "Planning failed.")
return
var lines := "[b]Robot:[/b] %s\n[b]Goal:[/b] %s\n\n[b]Plan[/b]\n" % [plan.get("robot", ""), plan.get("goal", "")]
for i in range(plan.steps.size()):
lines += "%d) %s\n" % [i + 1, plan.steps[i]]
plan_preview.text = lines
status_label.text = "Plan generated."
