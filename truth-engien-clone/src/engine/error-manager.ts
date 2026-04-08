import { EventManager } from "./event-manager";

export type ErrorSeverity = "info" | "warning" | "recoverable" | "fatal";

export interface EngineErrorRecord {
  id: string;
  subsystem: string;
  code: string;
  severity: ErrorSeverity;
  message: string;
  context?: Record<string, unknown>;
  frame: number;
  timestamp: number;
}

export interface ErrorReportInput {
  subsystem: string;
  code: string;
  severity: ErrorSeverity;
  message: string;
  context?: Record<string, unknown>;
  frame?: number;
}

export class ErrorManager {
  private readonly records: EngineErrorRecord[] = [];
  private sequence = 0;

  constructor(private readonly events: EventManager) {}

  public report(input: ErrorReportInput): EngineErrorRecord {
    const record: EngineErrorRecord = {
      id: `${input.subsystem}-${Date.now()}-${this.sequence++}`,
      subsystem: input.subsystem,
      code: input.code,
      severity: input.severity,
      message: input.message,
      context: input.context,
      frame: input.frame ?? 0,
      timestamp: Date.now()
    };

    this.records.push(record);
    this.events.emitDeferred("error.reported", record, record.frame);

    return record;
  }

  public getRecent(limit = 20): EngineErrorRecord[] {
    return this.records.slice(Math.max(0, this.records.length - limit));
  }

  public hasFatal(): boolean {
    return this.records.some((record) => record.severity === "fatal");
  }
}
