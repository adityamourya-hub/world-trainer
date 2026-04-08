# renderer/godot/scripts/RendArena.gd
extends Node3D

# =============================================================================
# REND ARENA — MAIN GAME CONTROLLER
# =============================================================================
# Manages the transition from Manual play to AI Training.

@export var robot_body: Node3D
@export var ghost_body: Node3D # The Imagination Ghost
@export var ui_canvas: CanvasLayer

var is_training = false
var current_parity_score = 0.9982
var e_hal_value = 1.0

func _ready():
    print("[ARENA] Sovereign Interface Initialized.")
    $TrainButton.pressed.connect(_on_train_pressed)
    $PlayButton.pressed.connect(_on_play_pressed)

func _process(delta):
    if is_training:
        _update_imagination_horizon()
    
    # Sync UI
    _update_hud()

func _on_train_pressed():
    print("[ARENA] Launching DreamerV3 Training Pass...")
    is_training = true
    ui_canvas.get_node("StatusLabel").text = "TRAINING: WORLD MODEL IMAGINING..."
    
    # Call the external Python trainer via socket or local exec
    # OS.execute("python3", ["scripts/train_isaac_humanoid.py", "--fast"])

func _on_play_pressed():
    is_training = false
    ui_canvas.get_node("StatusLabel").text = "MODE: MANUAL OVERRIDE"

func _update_imagination_horizon():
    # Fetch the 'Predicted' trajectory from the simulation manifest
    # and update the Ghost Body position
    var predicted_pos = _get_mock_prediction()
    ghost_body.global_position = predicted_pos
    
    # Calculate drift (Sim vs Prediction)
    var drift = robot_body.global_position.distance_to(ghost_body.global_position)
    current_parity_score = 1.0 - (drift / 100.0)

func _get_mock_prediction():
    # Simple orbital lead for the ghost
    return robot_body.global_position + Vector3(2.0, 1.0, 5.0)

func _update_hud():
    var hud = ui_canvas.get_node("HUD")
    hud.get_node("ParityVal").text = str(snapped(current_parity_score, 0.0001))
    hud.get_node("EHalVal").text = str(snapped(e_hal_value, 0.001))
