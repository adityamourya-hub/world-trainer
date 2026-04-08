extends Node3D
class_name ArenaController

enum ArenaMode { PLAY, DEMONSTRATE, TRAIN }

@onready var robot_body: Node3D = $RobotBody
@onready var ghost_body: Node3D = $GhostBody
@onready var control_deck: ControlDeck = $ControlDeck
@onready var demonstrate_recorder: DemonstrateRecorder = $DemonstrateRecorder
@onready var planner_service: LLMPlannerService = $LLMPlannerService
@onready var training: TrainingOrchestrator = $TrainingOrchestrator
@onready var kernel_bridge: KernelBridge = $KernelBridge
@onready var certificate_service: CertificateService = $CertificateService

var _mode := ArenaMode.PLAY
var _sim_t := 0.0
var _last_plan: Dictionary = {}
var _last_trace_meta: Dictionary = {}
var _last_certificate: Dictionary = {}

func _ready() -> void:
control_deck.set_llm_defaults(planner_service.provider, planner_service.model, planner_service.endpoint, planner_service.api_key)
control_deck.configure_llm.connect(_on_configure_llm)
control_deck.goal_submitted.connect(_on_goal_submitted)
control_deck.train_requested.connect(_on_train_requested)
control_deck.demo_toggle_requested.connect(_on_demo_toggle_requested)
control_deck.certificate_export_requested.connect(_on_certificate_export_requested)

demonstrate_recorder.recording_started.connect(func(): control_deck.set_status("Mode: Demonstrate (recording)"))
demonstrate_recorder.recording_finished.connect(_on_demo_finished)
training.progress_updated.connect(func(progress, status): control_deck.set_training_state(progress, status))
training.training_finished.connect(_on_training_finished)

func _process(delta: float) -> void:
_sim_t += delta
if _mode == ArenaMode.PLAY or _mode == ArenaMode.DEMONSTRATE:
_apply_manual_motion(delta)

var predicted := kernel_bridge.get_predicted_position(robot_body.global_position, _sim_t)
ghost_body.global_position = predicted
var telemetry := kernel_bridge.evaluate_telemetry(robot_body.global_position, predicted)
control_deck.update_telemetry(telemetry)

func _apply_manual_motion(delta: float) -> void:
var v := Vector3(
Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left"),
(Input.get_action_strength("ui_select") * 0.6) - (Input.get_action_strength("ui_down") * 0.2),
Input.get_action_strength("ui_up") - Input.get_action_strength("ui_down")
)
robot_body.global_position += v * (6.0 * delta)

func _on_configure_llm(provider: String, model: String, api_key: String, endpoint: String) -> void:
planner_service.configure(provider, model, api_key, endpoint)
control_deck.set_status("LLM ready: %s" % planner_service.get_provider_summary())

func _on_goal_submitted(goal_text: String) -> void:
_last_plan = planner_service.plan_goal(goal_text)
control_deck.set_goal_plan(_last_plan)
if _last_plan.get("ok", false):
control_deck.set_status("Goal planned. Ready to train.")

func _on_demo_toggle_requested(enable: bool) -> void:
if enable and not demonstrate_recorder.is_recording():
_mode = ArenaMode.DEMONSTRATE
demonstrate_recorder.start_recording(robot_body)
elif (not enable) and demonstrate_recorder.is_recording():
_last_trace_meta = demonstrate_recorder.stop_recording()
_mode = ArenaMode.PLAY
control_deck.set_status("Demonstrate trace captured.")

func _on_demo_finished(trace_meta: Dictionary) -> void:
_last_trace_meta = trace_meta
_mode = ArenaMode.PLAY
control_deck.set_status("Demonstration saved: %s frames" % trace_meta.get("frames", 0))

func _on_train_requested() -> void:
_mode = ArenaMode.TRAIN
var manifest := kernel_bridge.build_training_manifest(_last_trace_meta, _last_plan)
training.start_training({
"goal": _last_plan.get("goal", ""),
"planner": _last_plan.get("planner", {}),
"manifest": manifest
})
control_deck.set_status("Training started.")

func _on_training_finished(result: Dictionary) -> void:
_mode = ArenaMode.PLAY
var telemetry := kernel_bridge.evaluate_telemetry(robot_body.global_position, ghost_body.global_position)
var manifest := kernel_bridge.build_training_manifest(_last_trace_meta, _last_plan)
_last_certificate = certificate_service.create_certificate(result, telemetry, manifest)
control_deck.show_certificate(_last_certificate)
control_deck.set_status("Training complete. Certificate ready.")

func _on_certificate_export_requested() -> void:
if _last_certificate.is_empty():
control_deck.set_status("No certificate available yet.")
return
var path := certificate_service.export_certificate(_last_certificate)
control_deck.set_status("Certificate exported: %s" % path)
