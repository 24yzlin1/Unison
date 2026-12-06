// Instance heartbeat loop for M4 in-flight takeover.
// The loop only writes timestamps: one row for this instance and one update for
// the running tasks it still holds. It never writes records or versions, so it
// cannot change a single character of what the four screens display.

import { nowIsoString } from "@/core/common.js";
import type { DatabaseConnection } from "@/repos/database.js";
import { touchHeldGenerationTasks, upsertInstanceHeartbeat } from "@/repos/heartbeat-repository.js";

export interface InstanceHeartbeatOptions {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  intervalMilliseconds: number;
}

export interface BeatResult {
  issuedAt: string;
  runningTaskCount: number;
}

export class InstanceHeartbeat {
  private readonly options: InstanceHeartbeatOptions;
  private timer: NodeJS.Timeout | null;

  public constructor(options: InstanceHeartbeatOptions) {
    this.options = options;
    this.timer = null;
  }

  // A single beat is public so a check can drive the loop without waiting for
  // the timer. The return value is what the check prints.
  public beatOnce(): BeatResult {
    const issuedAt: string = nowIsoString();
    upsertInstanceHeartbeat(this.options.connection, this.options.instanceIdentifier, issuedAt);
    const runningTaskCount: number = touchHeldGenerationTasks(
      this.options.connection,
      this.options.instanceIdentifier,
      issuedAt,
    );
    return { issuedAt, runningTaskCount };
  }

  public start(): void {
    if (this.timer !== null) return;
    this.beatOnce();
    this.timer = setInterval((): void => {
      this.beatOnce();
    }, this.options.intervalMilliseconds);
    // The heartbeat must not keep the process alive on its own; the HTTP server
    // is what holds the process open.
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
