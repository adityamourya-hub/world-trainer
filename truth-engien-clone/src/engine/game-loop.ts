export interface GameLoopHooks {
  fixedUpdate(frame: number, dtSeconds: number): Promise<void> | void;
  render(frame: number, alpha: number): Promise<void> | void;
}

export class FixedStepGameLoop {
  private frame = 0;
  private accumulatorMs = 0;
  private lastNowMs = 0;

  constructor(
    private readonly fixedTimestepMs: number,
    private readonly maxCatchUpSteps = 5
  ) {
    if (fixedTimestepMs <= 0) {
      throw new Error("fixedTimestepMs must be > 0");
    }
  }

  public reset(nowMs = 0): void {
    this.frame = 0;
    this.accumulatorMs = 0;
    this.lastNowMs = nowMs;
  }

  public getFrame(): number {
    return this.frame;
  }

  public async tick(nowMs: number, hooks: GameLoopHooks): Promise<void> {
    if (this.lastNowMs === 0) {
      this.lastNowMs = nowMs;
    }

    const deltaMs = Math.max(0, nowMs - this.lastNowMs);
    this.lastNowMs = nowMs;
    this.accumulatorMs += deltaMs;

    let steps = 0;
    while (this.accumulatorMs >= this.fixedTimestepMs && steps < this.maxCatchUpSteps) {
      this.frame += 1;
      await hooks.fixedUpdate(this.frame, this.fixedTimestepMs / 1000);
      this.accumulatorMs -= this.fixedTimestepMs;
      steps += 1;
    }

    const alpha = this.accumulatorMs / this.fixedTimestepMs;
    await hooks.render(this.frame, alpha);
  }

  public async runDeterministicFrames(frameCount: number, hooks: GameLoopHooks): Promise<void> {
    for (let i = 0; i < frameCount; i++) {
      this.frame += 1;
      await hooks.fixedUpdate(this.frame, this.fixedTimestepMs / 1000);
      await hooks.render(this.frame, 1);
    }
  }
}
