// src/rendering/trench-renderer.ts
/**
 * Trench Renderer
 * Syncs entity positions from engine to Three.js meshes via getState()
 */

import { EntityId, COMPONENT_TRANSFORM, TransformComponent } from "../engine/types";
import { GameEngine } from "../engine/game-engine";

export interface RenderConfig {
  containerId: string;
  width: number;
  height: number;
}

export class TrenchRenderer {
  private engine: GameEngine;
  private renderer: any = null;
  private scene: any = null;
  private camera: any = null;
  private THREE: any = null;
  private meshes: Map<EntityId, any> = new Map();

  constructor(engine: GameEngine, config: RenderConfig) {
    this.engine = engine;

    // Check Three.js availability
    this.THREE = (globalThis as any).THREE;
    if (!this.THREE) {
      console.warn("[TrenchRenderer] Three.js not loaded");
      return;
    }

    const container = document.getElementById(config.containerId);
    if (!container) {
      console.warn(`[TrenchRenderer] Container #${config.containerId} not found`);
      return;
    }

    // Setup scene
    this.scene = new this.THREE.Scene();
    this.scene.background = new this.THREE.Color(0x000011);

    // Setup camera (first-person)
    this.camera = new this.THREE.PerspectiveCamera(75, config.width / config.height, 0.1, 10000);
    this.camera.position.set(0, 0, 0);

    // Setup renderer
    this.renderer = new this.THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(config.width, config.height);
    container.appendChild(this.renderer.domElement);

    // Add lights
    const ambient = new this.THREE.AmbientLight(0x404040);
    this.scene.add(ambient);

    const directional = new this.THREE.DirectionalLight(0xffffff, 0.6);
    directional.position.set(100, 100, 100);
    this.scene.add(directional);

    console.log("[TrenchRenderer] Initialized");
  }

  public createMesh(id: EntityId, type: string, color: number): void {
    if (!this.scene || !this.THREE) return;

    const THREE = this.THREE;
    let geometry: any;

    if (type === "xwing") {
      geometry = new THREE.BoxGeometry(1, 0.8, 4);
    } else if (type === "tie") {
      geometry = new THREE.BoxGeometry(1, 1, 1.5);
    } else if (type === "torpedo") {
      geometry = new THREE.ConeGeometry(0.1, 1, 8);
    } else {
      geometry = new THREE.BoxGeometry(1, 1, 1);
    }

    const material = new THREE.MeshPhongMaterial({ color });
    const mesh = new THREE.Mesh(geometry, material);

    this.scene.add(mesh);
    this.meshes.set(id, mesh);
  }

  public updateMesh(id: EntityId): void {
    const mesh = this.meshes.get(id);
    if (!mesh) return;

    const transform = this.engine.entities.getComponent<TransformComponent>(id, COMPONENT_TRANSFORM);
    if (!transform) return;

    mesh.position.copy(transform.position);
    mesh.rotation.order = "ZYX";
    mesh.rotation.x = transform.rotation.x;
    mesh.rotation.y = transform.rotation.y;
    mesh.rotation.z = transform.rotation.z;
  }

  public updateCamera(targetPos: any, targetRotation: any): void {
    if (!this.camera || !targetPos || !targetRotation) return;

    // Chase cam behind target
    const offsetBack = 30;
    const offsetUp = 10;

    const cameraTarget = {
      x: targetPos.x,
      y: targetPos.y + offsetUp,
      z: targetPos.z - offsetBack
    };

    // Smooth lerp
    this.camera.position.x += (cameraTarget.x - this.camera.position.x) * 0.1;
    this.camera.position.y += (cameraTarget.y - this.camera.position.y) * 0.1;
    this.camera.position.z += (cameraTarget.z - this.camera.position.z) * 0.1;

    // Look ahead
    this.camera.lookAt(targetPos.x, targetPos.y, targetPos.z + 50);
  }

  public render(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.renderer.render(this.scene, this.camera);
  }

  public removeMesh(id: EntityId): void {
    const mesh = this.meshes.get(id);
    if (mesh && this.scene) {
      this.scene.remove(mesh);
      this.meshes.delete(id);
    }
  }

  public dispose(): void {
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}

export default TrenchRenderer;
