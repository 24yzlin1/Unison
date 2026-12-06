import {
  RESPONSE_CODE_BAD_REQUEST,
  RESPONSE_CODE_NOT_FOUND,
} from "@/common/api/error-codes";
import type { ResponseEnvelope } from "@/common/api/response-envelope";
import { requestInterrupt, requestQuestion } from "@/common/api/room-api";
import type {
  InterruptResult,
  QuestionResult,
} from "@/common/api/room-contract";
import {
  currentInstanceBaseUrl,
  roomConnection,
  type ConnectionPhase,
} from "@/common/connection/room-connection.svelte";
import { identity } from "@/common/stores/identity.svelte";
import {
  drainOutboxEntries,
  enqueueOutboxEntry,
  markOutboxEntryRejected,
  outbox,
  type OutboxEntry,
} from "@/common/stores/outbox.svelte";

// The single decision point for "send this operation now, or queue it". The
// decision lives here instead of in a page: a page that reads the connection
// phase to decide for itself is how the rule ends up written twice, and the two
// copies then drift. Pages describe what the operation is; this module decides
// where it goes.

export type DispatchOutcome<TResult> =
  | { status: "sent"; envelope: ResponseEnvelope<TResult> }
  | { status: "queued" };

export interface QueueableQuestionRequest {
  roomIdentifier: string;
  content: string;
  // The idempotency key, created before the first attempt.
  operationIdentifier: string;
  baseVersion: number;
}

export interface QueueableInterruptRequest {
  roomIdentifier: string;
  operationIdentifier: string;
  baseVersion: number;
}

// An operation is only worth queueing while the endpoint is expected to come
// back. An unauthorized or failed connection is a different problem, and
// promising a later automatic send would hide it behind a false reassurance.
function shouldQueue(): boolean {
  const phase: ConnectionPhase = roomConnection.phase;
  return phase === "offline" || phase === "reconnecting";
}

function createEntry(entry: Omit<OutboxEntry, "issuedAt">): OutboxEntry {
  return { ...entry, issuedAt: new Date().toISOString() };
}

export async function submitQuestionOrQueue(
  request: QueueableQuestionRequest,
): Promise<DispatchOutcome<QuestionResult>> {
  if (shouldQueue()) {
    enqueueOutboxEntry(
      createEntry({
        kind: "ask",
        content: request.content,
        baseVersion: request.baseVersion,
        operationIdentifier: request.operationIdentifier,
        roomIdentifier: request.roomIdentifier,
      }),
    );
    return { status: "queued" };
  }

  const envelope: ResponseEnvelope<QuestionResult> = await requestQuestion({
    instanceBaseUrl: currentInstanceBaseUrl(),
    roomIdentifier: request.roomIdentifier,
    endpointIdentifier: identity.endpointIdentifier,
    content: request.content,
    generationIdentifier: request.operationIdentifier,
    baseVersion: request.baseVersion,
  });
  return { status: "sent", envelope };
}

export async function interruptOrQueue(
  request: QueueableInterruptRequest,
): Promise<DispatchOutcome<InterruptResult>> {
  if (shouldQueue()) {
    enqueueOutboxEntry(
      createEntry({
        kind: "interrupt",
        content: "",
        baseVersion: request.baseVersion,
        operationIdentifier: request.operationIdentifier,
        roomIdentifier: request.roomIdentifier,
      }),
    );
    return { status: "queued" };
  }

  const envelope: ResponseEnvelope<InterruptResult> = await requestInterrupt({
    instanceBaseUrl: currentInstanceBaseUrl(),
    roomIdentifier: request.roomIdentifier,
    endpointIdentifier: identity.endpointIdentifier,
    generationIdentifier: request.operationIdentifier,
    baseVersion: request.baseVersion,
  });
  return { status: "sent", envelope };
}

// How one entry ended. "wait" keeps the entry in place: either the network is
// unusable or the service asked us to come back later.
type ReplayOutcome = "done" | "wait" | "rejected";

// A bad request or a missing record will not fix itself, so the entry stops the
// queue and waits for a human. A version conflict and an expired identity are
// both recoverable, and so is a lost network.
const REJECTED_RESPONSE_CODES: number[] = [
  RESPONSE_CODE_BAD_REQUEST,
  RESPONSE_CODE_NOT_FOUND,
];

// Classify one answered envelope for the head entry. A payload means the
// service accepted the operation, and a duplicate answer counts: it reports the
// first outcome again, which is the whole reason the key exists. This is why
// the result is read from the payload rather than through the success helper:
// a repeated interrupt answers with a conflict code and a payload at the same
// time.
function classifyReplayOutcome(
  code: number,
  message: string,
  hasPayload: boolean,
): ReplayOutcome {
  if (hasPayload) {
    return "done";
  }
  if (REJECTED_RESPONSE_CODES.includes(code)) {
    markOutboxEntryRejected(0, message);
    return "rejected";
  }
  return "wait";
}

async function replayEntry(entry: OutboxEntry): Promise<ReplayOutcome> {
  const instanceBaseUrl: string = currentInstanceBaseUrl();
  const endpointIdentifier: string = identity.endpointIdentifier;

  try {
    if (entry.kind === "ask") {
      const envelope: ResponseEnvelope<QuestionResult> = await requestQuestion({
        instanceBaseUrl,
        roomIdentifier: entry.roomIdentifier,
        endpointIdentifier,
        content: entry.content,
        generationIdentifier: entry.operationIdentifier,
        baseVersion: entry.baseVersion,
      });
      return classifyReplayOutcome(
        envelope.code,
        envelope.message,
        envelope.payload !== null,
      );
    }

    if (entry.kind === "interrupt") {
      const envelope: ResponseEnvelope<InterruptResult> =
        await requestInterrupt({
          instanceBaseUrl,
          roomIdentifier: entry.roomIdentifier,
          endpointIdentifier,
          generationIdentifier: entry.operationIdentifier,
          baseVersion: entry.baseVersion,
        });
      return classifyReplayOutcome(
        envelope.code,
        envelope.message,
        envelope.payload !== null,
      );
    }

    // "edit" never enters the queue, so an entry of this kind is stale. Drop it
    // rather than replay an operation whose version precondition cannot hold.
    return "done";
  } catch {
    // A lost or timed out request is not the entry's fault, so the entry keeps
    // its place. The next connection attempt triggers another replay.
    return "wait";
  }
}

// Replay the queue in order, one entry at a time. The caller decides when the
// endpoint has caught up; this function only guarantees that the order is kept
// and that an entry leaves the queue only after the service accepted it.
export async function replayOutbox(): Promise<void> {
  if (outbox.isReplaying || outbox.entries.length === 0) {
    return;
  }

  outbox.isReplaying = true;
  try {
    // A queue never crosses rooms, so an entry issued in another room is
    // dropped instead of being sent into this one.
    while (
      outbox.entries.length > 0 &&
      outbox.entries[0]?.roomIdentifier !== roomConnection.roomIdentifier
    ) {
      drainOutboxEntries(1);
    }

    while (outbox.entries.length > 0) {
      const entry: OutboxEntry | undefined = outbox.entries[0];
      if (entry === undefined) {
        return;
      }
      const outcome: ReplayOutcome = await replayEntry(entry);
      if (outcome !== "done") {
        return;
      }
      drainOutboxEntries(1);
    }
  } finally {
    outbox.isReplaying = false;
  }
}
