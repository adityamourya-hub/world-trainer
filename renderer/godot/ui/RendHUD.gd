# renderer/godot/ui/RendHUD.gd
extends CanvasLayer

# =============================================================================
# REND HUD — SOVEREIGN INTERFACE CONTROLLER
# =============================================================================
# Manages the 'World-Class' display of Simulation Truth and AI Imagination.

@onready var imagination_overlay = $MainHUD/ImaginationOverlay
@onready var e_hal_graph = $MainHUD/EHalGraph
@onready var status_label = $MainHUD/StatusLabel

var coherence_field: float = 0.9982
var e_hal_value: float = 0.9245

func _ready():
    print("[HUD] Sovereign UI Online.")
    _update_hud()

func _process(delta):
    # Dynamic HUD update for pulsing effects
    _update_hud()

func _update_hud():
    if imagination_overlay and imagination_overlay.material:
        imagination_overlay.material.set_shader_parameter("coherence", coherence_field)
    
    if e_hal_graph and e_hal_graph.material:
        e_hal_graph.material.set_shader_parameter("value", e_hal_value)

func update_status(msg: String, is_stable: bool):
    status_label.text = msg
    status_label.modulate = Color(0.0, 1.0, 0.6) if is_stable else Color(1.0, 0.4, 0.0)

func show_certificate(parity_score: float):
    print("[HUD] EXHIBITING SIMULATION TRUTH CERTIFICATE: ", parity_score)
    var cert = $TruthCertificatePanel
    cert.visible = true
    # Triggers the reveal animation (Tween or AnimationPlayer)
    var tween = create_tween()
    tween.tween_property(cert, "modulate:a", 1.0, 0.5).from(0.0)

# Hook for the Python SDK / Replay Manager
func sync_telemetry(coherence: float, e_hal: float):
    coherence_field = coherence
    e_hal_value = e_hal
    _update_hud()
