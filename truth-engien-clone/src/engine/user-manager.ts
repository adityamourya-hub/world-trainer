import { GameDomain } from "../runtime/kernel";
import { PlayerIntent, RawUserInput, UserSession } from "./types";

function clampSigned(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}

function clampUnsigned(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

export class UserManager {
  private readonly sessions = new Map<string, UserSession>();
  private readonly lastInputAt = new Map<string, number>();

  constructor(private readonly minInputIntervalMs = 16) {}

  public connect(user: Omit<UserSession, "connectedAt">): UserSession {
    const session: UserSession = {
      ...user,
      connectedAt: Date.now()
    };
    this.sessions.set(user.userId, session);
    return session;
  }

  public disconnect(userId: string): void {
    this.sessions.delete(userId);
    this.lastInputAt.delete(userId);
  }

  public getSession(userId: string): UserSession | undefined {
    return this.sessions.get(userId);
  }

  public getWalletForUser(userId: string): string | undefined {
    return this.sessions.get(userId)?.wallet;
  }

  public consumeInput(userId: string, raw: RawUserInput, nowMs = Date.now()): PlayerIntent | null {
    const session = this.sessions.get(userId);
    if (!session) {
      return null;
    }

    const lastSeen = this.lastInputAt.get(userId) ?? 0;
    if (nowMs - lastSeen < this.minInputIntervalMs) {
      return null;
    }

    this.lastInputAt.set(userId, nowMs);
    return this.normalizeInput(session, raw, nowMs);
  }

  private normalizeInput(session: UserSession, raw: RawUserInput, nowMs: number): PlayerIntent {
    const throttle = clampUnsigned(raw.throttle);
    const pitch = clampSigned(raw.pitch);
    const yaw = clampSigned(raw.yaw);
    const roll = clampSigned(raw.roll);

    const orientationLoad = Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll);
    const thermalInput = Number((orientationLoad * 120).toFixed(4));
    const inputPower = Number((throttle * 1000).toFixed(4));

    return {
      userId: session.userId,
      domain: raw.domain ?? GameDomain.STAR_HARVESTING,
      inputPower,
      thermalInput,
      deviceId: session.deviceId,
      createdAt: nowMs
    };
  }
}
