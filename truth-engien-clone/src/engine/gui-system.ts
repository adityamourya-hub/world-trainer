import { EventManager } from "./event-manager";
import { GUIState } from "./types";

export type GUIAction =
  | { type: "screen.set"; screen: string }
  | { type: "overlay.add"; overlay: string }
  | { type: "overlay.remove"; overlay: string }
  | { type: "message.push"; message: string };

export class GUIManager {
  private state: GUIState = {
    activeScreen: "hud",
    overlays: [],
    messages: []
  };

  constructor(private readonly events: EventManager) {}

  public dispatch(action: GUIAction, frame: number): void {
    switch (action.type) {
      case "screen.set":
        this.state = { ...this.state, activeScreen: action.screen };
        break;
      case "overlay.add":
        if (!this.state.overlays.includes(action.overlay)) {
          this.state = {
            ...this.state,
            overlays: [...this.state.overlays, action.overlay]
          };
        }
        break;
      case "overlay.remove":
        this.state = {
          ...this.state,
          overlays: this.state.overlays.filter((item) => item !== action.overlay)
        };
        break;
      case "message.push":
        this.postMessage(action.message);
        break;
    }

    this.events.emitDeferred("ui.state.changed", this.getState(), frame);
  }

  public postMessage(message: string): void {
    const messages = [...this.state.messages, message].slice(-12);
    this.state = { ...this.state, messages };
  }

  public getState(): GUIState {
    return {
      activeScreen: this.state.activeScreen,
      overlays: [...this.state.overlays],
      messages: [...this.state.messages]
    };
  }
}
