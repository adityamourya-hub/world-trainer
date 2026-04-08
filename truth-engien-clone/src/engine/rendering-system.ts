import { FrameRenderInput, RendererOutput } from "./types";

export class GraphicalRenderer {
  public render(input: FrameRenderInput): string[] {
    const commands: string[] = [];
    const ids = Array.from(input.worldStates.keys()).sort((a, b) => a - b);
    for (const entityId of ids) {
      const state = input.worldStates.get(entityId);
      if (!state) {
        continue;
      }
      commands.push(`draw entity=${entityId} domain=${state.domain} stability=${state.stabilityIndex.toFixed(3)}`);
    }
    return commands;
  }
}

export class TacticalRenderer {
  public render(input: FrameRenderInput): string[] {
    const commands: string[] = [];
    if (input.collisions.length > 0) {
      commands.push(`overlay collisions=${input.collisions.length}`);
    }
    commands.push(`overlay screen=${input.uiState.activeScreen}`);
    return commands;
  }
}

export class AudioRenderer {
  public render(input: FrameRenderInput): string[] {
    const commands: string[] = [];
    const ids = Array.from(input.worldStates.keys()).sort((a, b) => a - b);
    for (const entityId of ids) {
      const state = input.worldStates.get(entityId);
      if (!state) {
        continue;
      }

      const stress = Math.max(0, 1 - state.stabilityIndex);
      if (stress > 0.2) {
        commands.push(`audio reactor-strain entity=${entityId} gain=${stress.toFixed(2)}`);
      }
    }

    return commands;
  }
}

export class RenderingPipeline {
  constructor(
    private readonly graphical: GraphicalRenderer,
    private readonly tactical: TacticalRenderer,
    private readonly audio: AudioRenderer
  ) {}

  public render(input: FrameRenderInput): RendererOutput {
    return {
      graphicalCommands: this.graphical.render(input),
      tacticalCommands: this.tactical.render(input),
      audioCommands: this.audio.render(input)
    };
  }
}
