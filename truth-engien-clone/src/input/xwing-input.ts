// src/input/xwing-input.ts
/**
 * X-Wing Input Handler
 * Maps deterministic frame-based input to RawUserInput.
 */

import { RawUserInput } from "../engine/types";
import { GameDomain } from "../runtime/kernel";

export class XWingInputHandler {
  private keysPressed = new Set<string>();
  private frame = 0;
  private readonly headless = typeof window === "undefined";

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") {
          this.keysPressed.add(e.key.toLowerCase());
        }
      });
      window.addEventListener("keyup", (e) => {
        this.keysPressed.delete(e.key.toLowerCase());
      });
    }
  }

  public sampleFrame(): RawUserInput {
    this.frame++;

    if (this.headless) {
      return this.sampleScriptedFrame();
    }

    let throttle = 0;
    if (this.keysPressed.has("w")) throttle = 1;
    if (this.keysPressed.has("s")) throttle = -1;

    const boost = this.keysPressed.has("shift");
    if (boost && throttle > 0) {
      throttle = 1.6;
    }

    let roll = 0;
    if (this.keysPressed.has("a")) roll = -1;
    if (this.keysPressed.has("d")) roll = 1;

    let yaw = 0;
    if (this.keysPressed.has("q")) yaw = -1;
    if (this.keysPressed.has("e")) yaw = 1;

    let pitch = 0;
    if (this.keysPressed.has("arrowup")) pitch = -1;
    if (this.keysPressed.has("arrowdown")) pitch = 1;

    const fire = this.keysPressed.has(" ") || this.keysPressed.has("space");

    return {
      throttle,
      pitch,
      yaw,
      roll,
      fire,
      domain: "SPACESHIP_FUSION" as GameDomain
    };
  }

  public reset(): void {
    this.frame = 0;
    this.keysPressed.clear();
  }

  private sampleScriptedFrame(): RawUserInput {
    // Deterministic autopilot path for CLI/headless runs.
    const forward = this.frame < 120 ? 0.9 : 1.35;
    const yaw = Math.sin(this.frame / 70) * 0.35;
    const roll = Math.sin(this.frame / 40) * 0.2;
    const pitch = this.frame < 300 ? -0.08 : Math.sin(this.frame / 95) * 0.12;
    const fire = this.frame > 140 && this.frame % 36 === 0;

    return {
      throttle: forward,
      pitch,
      yaw,
      roll,
      fire,
      domain: GameDomain.SPACESHIP_FUSION
    };
  }
}

export default XWingInputHandler;
