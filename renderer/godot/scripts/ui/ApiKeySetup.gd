extends Control
class_name ApiKeySetup

signal credentials_saved(config: Dictionary)

const CREDENTIALS_PATH := "user://llm_credentials.bin"
const CREDENTIALS_PASS_SALT := "rend_agents_local_only"

@onready var provider: OptionButton = $Panel/VBox/Form/Provider
@onready var model_input: LineEdit = $Panel/VBox/Form/Model
@onready var endpoint_input: LineEdit = $Panel/VBox/Form/Endpoint
@onready var api_key_input: LineEdit = $Panel/VBox/Form/ApiKey
@onready var status_label: Label = $Panel/VBox/Status

func _ready() -> void:
provider.clear()
for p in ["OpenAI", "Claude", "Grok", "Custom"]:
provider.add_item(p)
provider.select(0)
_load_credentials()

func _on_save_pressed() -> void:
var config := {
"provider": provider.get_item_text(provider.selected),
"model": model_input.text.strip_edges(),
"endpoint": endpoint_input.text.strip_edges(),
"api_key": api_key_input.text.strip_edges()
}
_save_encrypted(config)
status_label.text = "Stored locally (encrypted user:// only)."
emit_signal("credentials_saved", config)

func _save_encrypted(payload: Dictionary) -> void:
var passphrase := _local_passphrase()
var file := FileAccess.open_encrypted_with_pass(CREDENTIALS_PATH, FileAccess.WRITE, passphrase)
if file == null:
status_label.text = "Failed to save credentials."
return
file.store_string(JSON.stringify(payload))
file.close()

func _load_credentials() -> void:
if not FileAccess.file_exists(CREDENTIALS_PATH):
return
var file := FileAccess.open_encrypted_with_pass(CREDENTIALS_PATH, FileAccess.READ, _local_passphrase())
if file == null:
return
var parsed = JSON.parse_string(file.get_as_text())
file.close()
if parsed is Dictionary:
var idx := ["OpenAI", "Claude", "Grok", "Custom"].find(parsed.get("provider", "Custom"))
provider.select(idx if idx >= 0 else 3)
model_input.text = parsed.get("model", "")
endpoint_input.text = parsed.get("endpoint", "")
api_key_input.text = parsed.get("api_key", "")
status_label.text = "Loaded local key vault."
emit_signal("credentials_saved", parsed)

func _local_passphrase() -> String:
return "%s::%s" % [CREDENTIALS_PASS_SALT, OS.get_unique_id()]
