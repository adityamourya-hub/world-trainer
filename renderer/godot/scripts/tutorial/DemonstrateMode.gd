# renderer/godot/scripts/tutorial/DemonstrateMode.gd
extends Node3D

# =============================================================================
# REND — DEMONSTRATE MODE (VISUAL ONBOARDING)
# =============================================================================
# Allows players to 'teach' the AI by providing manual demonstrations.

enum Mode { IDLE, RECORDING, PROCESSING, SUCCESS }

var current_mode = Mode.IDLE
var demonstration_trace = []
var max_demo_frames = 15 * 60 # 15 seconds at 60fps

@onready var hud = get_node("/root/RendHUD")

func start_recording():
    print("[TUTORIAL] RECORDING DEMONSTRATION...")
    demonstration_trace.clear()
    current_mode = Mode.RECORDING
    hud.update_status("RECORDING: COPY THE MOVEMENT", false)

func _physics_process(delta):
    if current_mode == Mode.RECORDING:
        var input = _get_input()
        _record_frame(input)
        
        if demonstration_trace.size() >= max_demo_frames:
            _finish_recording()

func _record_frame(action):
    # Capture action + kernel-aligned state
    var frame_data = {
        "frame": demonstration_trace.size(),
        "action": action,
        "pos": self.global_position,
        "rot": self.global_rotation
    }
    demonstration_trace.append(frame_data)

func _finish_recording():
    current_mode = Mode.PROCESSING
    hud.update_status("ANALYZING TRUTH MANIFEST...", true)
    
    # Export for Python DreamerV3 Distillation
    var path = "user://demo_trace_latest.json"
    var f = FileAccess.open(path, FileAccess.WRITE)
    f.store_string(JSON.stringify(demonstration_trace))
    f.close()
    
    print("[TUTORIAL] DEMO SAVED TO: ", path)
    hud.show_certificate(1.0) # Show 'Demonstrated Truth' status

func _get_input():
    return Vector3(
        Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left"),
        Input.get_action_strength("ui_up") - Input.get_action_strength("ui_down"),
        Input.is_action_pressed("ui_select")
    )
