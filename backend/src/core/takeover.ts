// In-flight takeover for M4.
// The scanner never resumes a broken generation. It only makes sure that one
// round still ends with exactly one closing record: the winner of a conditional
// update owns the closing, and every other instance learns that it lost.
// What the closing record contains belongs to the generation layer, so the
// scanner calls an injected hook instead of writing records itself.

import { nowIsoString } from "@/core/common.js";
import type { DatabaseConnection } from "@/repos/database.js";
import {
  claimExpiredGenerationTask,
  listExpiredGenerationTasks,
  type ExpiredGenerationTaskRow,
} from "@/repos/heartbeat-repository.js";

// Three heartbeat periods. The demo may lower it to two seconds, which is still
// two periods with the one-second beat the launcher uses.
export const TAKEOVER_LEASE_MILLISECONDS: number = 3000;
export const TAKEOVER_SCAN_INTERVAL_MILLISECONDS: number = 1000;

export interface TakeoverCandidate {
  generationIdentifier: string;
  roomIdentifier: string;
  previousHolderIdentifier: string;
  baseVersion: number;
  lastHeartbeatAt: string;
}

export interface TakeoverScanOptions {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  leaseMilliseconds: number;
  scanIntervalMilliseconds: number;
  onTakenOver: (candidate: TakeoverCandidate) => void;
}

// expiredCount counts every stale task in the database, including the ones this
// instance owns. The three lists say what happened to each of them, so a check
// can tell "not stale" apart from "mine" and from "lost the race".
export interface TakeoverScanResult {
  expiredCount: number;
  takenOver: TakeoverCandidate[];
  skippedSelfIdentifiers: string[];
  lostRaceIdentifiers: string[];
}

export class TakeoverScanner {
  private readonly options: TakeoverScanOptions;
  private timer: NodeJS.Timeout | null;

  public constructor(options: TakeoverScanOptions) {
    this.options = options;
    this.timer = null;
  }

  // A task held by this instance is skipped: this instance is alive by
  // definition, so its own task is not a candidate. That check also keeps the
  // scanner from taking over a task whose heartbeat it is about to write.
  public scanOnce(): TakeoverScanResult {
    const issuedAt: string = nowIsoString();
    const expiredBefore: string = new Date(
      Date.now() - this.options.leaseMilliseconds,
    ).toISOString();
    const expiredTasks: ExpiredGenerationTaskRow[] = listExpiredGenerationTasks(
      this.options.connection,
      expiredBefore,
    );
    const takenOver: TakeoverCandidate[] = [];
    const skippedSelfIdentifiers: string[] = [];
    const lostRaceIdentifiers: string[] = [];

    for (const expiredTask of expiredTasks) {
      if (expiredTask.holder_instance_identifier === this.options.instanceIdentifier) {
        skippedSelfIdentifiers.push(expiredTask.identifier);
        continue;
      }
      const changedRows: number = claimExpiredGenerationTask(
        this.options.connection,
        expiredTask.identifier,
        expiredTask.holder_instance_identifier,
        this.options.instanceIdentifier,
        issuedAt,
      );
      if (changedRows !== 1) {
        lostRaceIdentifiers.push(expiredTask.identifier);
        continue;
      }
      const candidate: TakeoverCandidate = {
        generationIdentifier: expiredTask.identifier,
        roomIdentifier: expiredTask.room_identifier,
        previousHolderIdentifier: expiredTask.holder_instance_identifier,
        baseVersion: expiredTask.base_version,
        lastHeartbeatAt: expiredTask.last_heartbeat_at,
      };
      takenOver.push(candidate);
      // A failing hook must not stop the scan: the other expired tasks still
      // need their chance, and the ownership change is already committed.
      try {
        this.options.onTakenOver(candidate);
      } catch (error) {
        const message: string = error instanceof Error ? error.message : "unknown error";
        process.stderr.write(`Takeover hook failed for ${candidate.generationIdentifier}: ${message}\n`);
      }
    }

    return {
      expiredCount: expiredTasks.length,
      takenOver,
      skippedSelfIdentifiers,
      lostRaceIdentifiers,
    };
  }

  public start(): void {
    if (this.timer !== null) return;
    this.timer = setInterval((): void => {
      this.scanOnce();
    }, this.options.scanIntervalMilliseconds);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
