// Fault injection controller.
// Four actions are allowed, all of them triggerable while the demo is running:
// stop one instance, push one endpoint offline, raise concurrency, inject
// latency. No action restarts the process and none of them touches the version
// adjudication path, so a fault can never corrupt a committed record.

import { BusinessError, generateIdentifier, nowIsoString } from "@/core/common.js";
import { ErrorCode } from "@/types/common.js";
import {
  DEFAULT_CONCURRENT_ROOM_COUNT,
  MAXIMUM_CONCURRENT_ROOM_COUNT,
  MAXIMUM_LATENCY_MILLISECONDS,
  type FaultAction,
  type FaultRequestFields,
  type FaultResult,
} from "@/types/fault.js";
import type { DatabaseConnection } from "@/repos/database.js";
import {
  insertConcurrencyRoom,
  insertConcurrencyVersion,
  listOnlineEndpointIdentifiers,
  markEndpointOffline,
  readInstanceProcessIdentifier,
} from "@/repos/fault-repository.js";

const PROCESS_STOP_DELAY_MILLISECONDS: number = 150;
const DEFAULT_INJECTED_LATENCY_MILLISECONDS: number = 500;

export interface FaultContext {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  faultInjectionEnabled: boolean;
  instanceDirectoryPath: string;
}

export class FaultController {
  private readonly context: FaultContext;
  // A one-shot action already applied must answer 409 on a second call, so the
  // demo cannot silently stack two copies of the same fault. Latency is a
  // tunable value rather than an event, so it is exempt from that rule.
  private readonly appliedActions: Set<FaultAction> = new Set<FaultAction>();
  private injectedLatencyMilliseconds: number = 0;

  public constructor(context: FaultContext) {
    this.context = context;
  }

  public get currentLatencyMilliseconds(): number {
    return this.injectedLatencyMilliseconds;
  }

  public apply(action: FaultAction, request: FaultRequestFields): FaultResult {
    if (!this.context.faultInjectionEnabled) {
      throw new BusinessError(
        ErrorCode.InvalidRequest,
        "Fault injection is disabled on this instance.",
      );
    }
    const repeated: boolean =
      action !== "inject-latency" && this.appliedActions.has(action);
    if (repeated) {
      throw new BusinessError(
        ErrorCode.Conflict,
        `The ${action} action is already applied.`,
      );
    }
    const result: FaultResult = this.dispatch(action, request);
    if (result.applied) this.appliedActions.add(action);
    return result;
  }

  // Applied before the status answer is written, so the injected latency shows
  // up as a real round-trip cost instead of a synthetic number.
  public async delayBeforeResponse(): Promise<void> {
    if (this.injectedLatencyMilliseconds <= 0) return;
    await new Promise<void>((resolveDelay): void => {
      setTimeout(resolveDelay, this.injectedLatencyMilliseconds);
    });
  }

  private dispatch(action: FaultAction, request: FaultRequestFields): FaultResult {
    if (action === "stop-instance") return this.stopInstance(request);
    if (action === "endpoint-offline") return this.offlineEndpoint(request);
    if (action === "raise-concurrency") return this.raiseConcurrency(request);
    return this.injectLatency(request);
  }

  private stopInstance(request: FaultRequestFields): FaultResult {
    const targetInstanceIdentifier: string =
      request.targetInstanceIdentifier ?? this.context.instanceIdentifier;
    const processIdentifier: number | null = readInstanceProcessIdentifier(
      this.context.instanceDirectoryPath,
      targetInstanceIdentifier,
    );
    if (processIdentifier === null) {
      // Without a launcher-recorded process identifier the only instance this
      // controller may stop is itself; guessing another process would be unsafe.
      if (targetInstanceIdentifier !== this.context.instanceIdentifier) {
        return {
          action: "stop-instance",
          applied: false,
          affectedInstanceIdentifier: targetInstanceIdentifier,
          affectedEndpointIdentifier: null,
        };
      }
      this.scheduleExit(0);
      return {
        action: "stop-instance",
        applied: true,
        affectedInstanceIdentifier: targetInstanceIdentifier,
        affectedEndpointIdentifier: null,
      };
    }
    this.scheduleExit(processIdentifier);
    return {
      action: "stop-instance",
      applied: true,
      affectedInstanceIdentifier: targetInstanceIdentifier,
      affectedEndpointIdentifier: null,
    };
  }

  // The answer must leave the process before the process disappears, otherwise
  // the panel shows a network error for a fault that actually worked.
  private scheduleExit(processIdentifier: number): void {
    setTimeout((): void => {
      try {
        process.kill(processIdentifier, "SIGTERM");
      } catch {
        // The target may already be gone; the fault is still considered applied.
      }
    }, PROCESS_STOP_DELAY_MILLISECONDS);
  }

  private offlineEndpoint(request: FaultRequestFields): FaultResult {
    const requestedEndpointIdentifier: string | null =
      request.targetEndpointIdentifier;
    const fallbackEndpointIdentifier: string | null =
      listOnlineEndpointIdentifiers(this.context.connection, null)[0] ?? null;
    const targetEndpointIdentifier: string | null =
      requestedEndpointIdentifier ?? fallbackEndpointIdentifier;
    if (targetEndpointIdentifier === null) {
      return {
        action: "endpoint-offline",
        applied: false,
        affectedInstanceIdentifier: null,
        affectedEndpointIdentifier: null,
      };
    }
    const changedRows: number = markEndpointOffline(
      this.context.connection,
      targetEndpointIdentifier,
    );
    return {
      action: "endpoint-offline",
      applied: changedRows > 0,
      affectedInstanceIdentifier: null,
      affectedEndpointIdentifier: targetEndpointIdentifier,
    };
  }

  private raiseConcurrency(request: FaultRequestFields): FaultResult {
    const roomCount: number =
      request.concurrentRoomCount ?? DEFAULT_CONCURRENT_ROOM_COUNT;
    if (roomCount < 1 || roomCount > MAXIMUM_CONCURRENT_ROOM_COUNT) {
      throw new BusinessError(
        ErrorCode.InvalidRequest,
        `The concurrentRoomCount field must be between 1 and ${MAXIMUM_CONCURRENT_ROOM_COUNT}.`,
      );
    }
    const issuedAt: string = nowIsoString();
    for (let index: number = 0; index < roomCount; index += 1) {
      const roomIdentifier: string = generateIdentifier("ROOM");
      insertConcurrencyRoom(this.context.connection, roomIdentifier, issuedAt);
      insertConcurrencyVersion(this.context.connection, roomIdentifier, 1, issuedAt);
    }
    return {
      action: "raise-concurrency",
      applied: true,
      affectedInstanceIdentifier: this.context.instanceIdentifier,
      affectedEndpointIdentifier: null,
    };
  }

  private injectLatency(request: FaultRequestFields): FaultResult {
    const latencyMilliseconds: number =
      request.latencyMilliseconds ?? DEFAULT_INJECTED_LATENCY_MILLISECONDS;
    if (latencyMilliseconds < 0 || latencyMilliseconds > MAXIMUM_LATENCY_MILLISECONDS) {
      throw new BusinessError(
        ErrorCode.InvalidRequest,
        `The latencyMilliseconds field must be between 0 and ${MAXIMUM_LATENCY_MILLISECONDS}.`,
      );
    }
    this.injectedLatencyMilliseconds = latencyMilliseconds;
    return {
      action: "inject-latency",
      applied: latencyMilliseconds > 0,
      affectedInstanceIdentifier: this.context.instanceIdentifier,
      affectedEndpointIdentifier: null,
    };
  }
}
