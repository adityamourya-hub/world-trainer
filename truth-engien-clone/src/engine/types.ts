import { GameDomain, ShipState } from "../runtime/kernel";

export type EntityId = number;

export const COMPONENT_TRANSFORM = "transform";
export const COMPONENT_COLLIDER = "collider";
export const COMPONENT_SHIP_STATE = "shipState";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TransformComponent {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface ColliderComponent {
  halfExtents: Vec3;
  isTrigger?: boolean;
}

export interface CollisionPair {
  a: EntityId;
  b: EntityId;
  beganAtFrame: number;
}

export interface UserSession {
  userId: string;
  wallet: string;
  deviceId: string;
  role: "player" | "admin" | "observer";
  connectedAt: number;
}

export interface RawUserInput {
  throttle: number;
  pitch: number;
  yaw: number;
  roll: number;
  fire?: boolean;
  domain?: GameDomain;
}

export interface PlayerIntent {
  userId: string;
  domain: GameDomain;
  inputPower: number;
  thermalInput: number;
  deviceId: string;
  createdAt: number;
}

export interface NetworkSnapshot {
  entityId: EntityId;
  state: ShipState;
  frame: number;
}

export interface GUIState {
  activeScreen: string;
  overlays: string[];
  messages: string[];
}

export interface FrameRenderInput {
  frame: number;
  worldStates: ReadonlyMap<EntityId, ShipState>;
  collisions: readonly CollisionPair[];
  uiState: GUIState;
}

export interface EngineFrameSnapshot {
  frame: number;
  worldStates: Map<EntityId, ShipState>;
  collisions: CollisionPair[];
  uiState: GUIState;
}

export interface RendererOutput {
  graphicalCommands: string[];
  tacticalCommands: string[];
  audioCommands: string[];
}
