extends Node
class_name TrainingSession

# Integration notes:
# - Replace KernelBridge methods with GDExtension/gRPC calls into deterministic Go/Rust kernel.
# - Replace TrainingOrchestrator stub with DreamerV3 process runner and stream telemetry into signals.
# - Keep all planner/trainer outputs deterministic by logging seed, model, and manifest hash per run.

@export var robot_path: NodePath
@export var ghost_path: NodePath

@onready var api_key_setup: ApiKeySetup = $HUD/ApiKeySetup
@onready var goal_panel: GoalInputPanel = $HUD/GoalInputPanel
@onready var cert_popup: TruthCertificatePopup = $HUD/TruthCertificatePopup
@onready var demonstrate_mode: DemonstrateMode = $DemonstrateMode
@onready var llm_service: LLMPlannerService = $LLMPlannerService
@onready var kernel_bridge: KernelBridge = $KernelBridge
@onready var trainer: TrainingOrchestrator = $TrainingOrchestrator
@onready var cert_service: CertificateService = $CertificateService
@onready var ehal_graph: ColorRect = $HUD/Telemetry/VBox/EHalGraph
@onready var horizon_overlay: ColorRect = $HUD/Telemetry/VBox/HorizonOverlay
@onready var auditor_status: Label = $HUD/Telemetry/VBox/Status
@onready var energy_saved_label: Label = $HUD/Telemetry/VBox/EnergySaved
@onready var energy_comparison_label: Label = $HUD/Telemetry/VBox/EnergyComparison
@onready var energy_graph: ColorRect = $HUD/Telemetry/VBox/EnergyGraph

var _robot: Node3D
var _ghost: Node3D
var _last_plan: Dictionary = {}
var _last_demo_meta: Dictionary = {}
var _last_cert: Dictionary = {}
var _sim_time := 0.0

func _ready() -> void:
  _robot = get_node_or_null(robot_path)
  _ghost = get_node_or_null(ghost_path)

  api_key_setup.credentials_saved.connect(_on_credentials_saved)
  goal_panel.goal_submitted.connect(_on_goal_submitted)
  goal_panel.train_requested.connect(_on_train_requested)
  goal_panel.demonstration_toggled.connect(_on_demonstration_toggled)
  demonstrate_mode.recording_stopped.connect(_on_demonstration_stopped)
  trainer.progress_updated.connect(_on_training_progress)
  trainer.training_finished.connect(_on_training_finished)

func _process(delta: float) -> void:
  if _robot == null or _ghost == null:
    return
  _sim_time += delta
  var predicted := kernel_bridge.get_predicted_position(_robot.global_position, _sim_time)
  _ghost.global_position = predicted
  var telemetry := kernel_bridge.evaluate_telemetry(_robot.global_position, predicted, delta)
  _update_telemetry_ui(telemetry)

func _on_credentials_saved(config: Dictionary) -> void:
  llm_service.configure(config.get("provider", "Custom"), config.get("model", ""), config.get("api_key", ""), config.get("endpoint", ""))
  goal_panel.apply_credentials(config)

func _on_goal_submitted(payload: Dictionary) -> void:
  llm_service.configure(payload.get("provider", "Custom"), payload.get("model", ""), llm_service.api_key, llm_service.endpoint)
  var plan := llm_service.plan_goal(payload.get("goal", ""))
  if plan.get("ok", false):
    plan["robot"] = payload.get("robot", "Drone")
  _last_plan = plan
  goal_panel.show_plan(plan)

func _on_demonstration_toggled(enabled: bool) -> void:
  if _robot == null:
    return
  if enabled:
    demonstrate_mode.start(_robot)
  else:
    _last_demo_meta = demonstrate_mode.stop()

func _on_demonstration_stopped(meta: Dictionary) -> void:
  _last_demo_meta = meta

func _on_train_requested() -> void:
  kernel_bridge.reset_energy_accounting()
  var manifest := kernel_bridge.build_training_manifest(_last_demo_meta, _last_plan)
  trainer.start_training({
    "goal": _last_plan.get("goal", ""),
    "planner": _last_plan.get("planner", {}),
    "manifest": manifest,
    "demonstration": _last_demo_meta
  })

func _on_training_progress(progress: float, status: String) -> void:
  auditor_status.text = "[%s%%] %s" % [int(progress * 100.0), status]

func _on_training_finished(result: Dictionary) -> void:
  if _robot == null or _ghost == null:
    return
  var telemetry := kernel_bridge.evaluate_telemetry(_robot.global_position, _ghost.global_position)
  var manifest := kernel_bridge.build_training_manifest(_last_demo_meta, _last_plan)
  _last_cert = cert_service.create_certificate(result, telemetry, manifest)
  cert_popup.present(_last_cert)

func _update_telemetry_ui(telemetry: Dictionary) -> void:
  var e_hal := telemetry.get("e_hal", 0.0)
  var passive := telemetry.get("passive", false)
  auditor_status.text = "AuditorLens • E_hal %.3f • %s" % [e_hal, ("PASS" if passive else "WARN")]
  if ehal_graph.material:
    ehal_graph.material.set_shader_parameter("value", e_hal)
  if horizon_overlay.material:
    horizon_overlay.material.set_shader_parameter("coherence", telemetry.get("coherence", 0.0))

  var live_metrics := trainer.get_live_metrics() if trainer.is_active() else {}
  var cumulative_work := telemetry.get("cumulative_work", 0.0)
  var baseline_work := telemetry.get("baseline_work", 0.0)
  var energy_saved := telemetry.get("energy_saved_percent", 0.0)
  if not live_metrics.is_empty():
    cumulative_work = live_metrics.get("trained_work", cumulative_work)
    baseline_work = live_metrics.get("baseline_work", baseline_work)
    energy_saved = live_metrics.get("energy_saved_percent", energy_saved)

  energy_saved_label.text = "Energy Saved: %.1f%%" % energy_saved
  energy_comparison_label.text = "Trained %.2f J  |  Baseline %.2f J" % [cumulative_work, baseline_work]
  if energy_graph.material:
    energy_graph.material.set_shader_parameter("value", clampf((energy_saved + 100.0) / 200.0, 0.0, 1.0))
    energy_graph.material.set_shader_parameter("trained_ratio", clampf(cumulative_work / maxf(baseline_work, 0.0001), 0.0, 2.0))
    energy_graph.material.set_shader_parameter("baseline_ratio", 1.0)

func _on_export_certificate_pressed() -> void:
  if _last_cert.is_empty():
    return
  var path := cert_service.export_certificate(_last_cert)
  cert_popup.set_export_status("Exported: %s" % path)
