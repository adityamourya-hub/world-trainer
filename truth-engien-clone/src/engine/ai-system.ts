import { GameDomain, ShipState } from "../runtime/kernel";
import { EntityManager } from "./entity-manager";
import { EventManager } from "./event-manager";
import { COMPONENT_SHIP_STATE, EntityId } from "./types";

export interface AIDecision {
  entityId: EntityId;
  domain: GameDomain;
  inputPower: number;
  thermalInput: number;
  reason: string;
}

export interface AIController {
  decide(frame: number, state: ShipState | undefined): AIDecision | null;
}

export class BaselineAIController implements AIController {
  constructor(private readonly entityId: EntityId, private readonly domain: GameDomain) {}

  public decide(frame: number, state: ShipState | undefined): AIDecision {
    const baseline = state?.primaryValue ?? 500;
    const wave = Math.sin(frame / 10);
    return {
      entityId: this.entityId,
      domain: this.domain,
      inputPower: Math.max(50, baseline * (0.98 + wave * 0.02)),
      thermalInput: Math.max(0, (state?.thermalState ?? 0) * 0.01 + 20),
      reason: "baseline-ai-cycle"
    };
  }
}

export class AISystem {
  private readonly controllers = new Map<EntityId, AIController>();

  constructor(
    private readonly entities: EntityManager,
    private readonly events: EventManager
  ) {}

  public attach(entityId: EntityId, controller: AIController): void {
    this.controllers.set(entityId, controller);
  }

  public detach(entityId: EntityId): void {
    this.controllers.delete(entityId);
  }

  public tick(frame: number): AIDecision[] {
    const decisions: AIDecision[] = [];
    const ids = Array.from(this.controllers.keys()).sort((a, b) => a - b);

    for (const entityId of ids) {
      const controller = this.controllers.get(entityId);
      if (!controller) {
        continue;
      }
      const state = this.entities.getComponent<ShipState>(entityId, COMPONENT_SHIP_STATE);
      const decision = controller.decide(frame, state);
      if (!decision) {
        continue;
      }

      decisions.push(decision);
      this.events.emitDeferred("ai.decision", decision, frame);
    }

    return decisions;
  }
}
