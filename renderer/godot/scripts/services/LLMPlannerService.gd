extends Node
class_name LLMPlannerService

const CONFIG_PATH := "user://llm_provider.json"

var provider := "OpenAI"
var model := "gpt-4.1-mini"
var endpoint := ""
var api_key := ""

func _ready() -> void:
_load_config()

func configure(new_provider: String, new_model: String, new_api_key: String, new_endpoint: String) -> void:
provider = new_provider.strip_edges()
model = new_model.strip_edges()
api_key = new_api_key.strip_edges()
endpoint = new_endpoint.strip_edges()
_save_config()

func get_provider_summary() -> String:
var endpoint_text := endpoint if endpoint != "" else "default"
return "%s • %s • %s" % [provider, model, endpoint_text]

func plan_goal(goal_text: String) -> Dictionary:
var goal := goal_text.strip_edges()
if goal == "":
return {"ok": false, "error": "Goal text is empty."}

var tokens := goal.split(" ")
var steps := [
"Stabilize and align starting pose",
"Execute primary maneuver from natural-language objective",
"Recover into safe terminal state"
]
if tokens.size() > 6:
steps.insert(1, "Condition maneuver timing using target motion window")

return {
"ok": true,
"goal": goal,
"planner": {
"provider": provider,
"model": model,
"custom_endpoint": endpoint
},
"steps": steps,
"constraints": [
"Deterministic kernel stepping only",
"Maintain passivity boundary (E_hal >= 0.9)",
"Track parity against imagination ghost"
]
}

func _save_config() -> void:
var file := FileAccess.open(CONFIG_PATH, FileAccess.WRITE)
if file:
file.store_string(JSON.stringify({
"provider": provider,
"model": model,
"endpoint": endpoint,
"api_key": api_key
}))
file.close()

func _load_config() -> void:
if not FileAccess.file_exists(CONFIG_PATH):
return
var file := FileAccess.open(CONFIG_PATH, FileAccess.READ)
if file == null:
return
var parsed = JSON.parse_string(file.get_as_text())
file.close()
if parsed is Dictionary:
provider = parsed.get("provider", provider)
model = parsed.get("model", model)
endpoint = parsed.get("endpoint", endpoint)
api_key = parsed.get("api_key", api_key)
