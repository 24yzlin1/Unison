import type { ResponseEnvelope } from "@/common/api/response-envelope";
import { requestEdit } from "@/common/api/room-api";
import type { EditResult, RoomSnapshot } from "@/common/api/room-contract";
import {
  applyStaleEditSnapshot,
  currentInstanceBaseUrl,
  roomConnection,
} from "@/common/connection/room-connection.svelte";
import { identity } from "@/common/stores/identity.svelte";

// The concurrent edit path. The service adjudicates every edit and assigns the
// new version; the client never merges and never orders versions. A stale base
// version is therefore a normal outcome rather than an error: the service
// answers with the current snapshot, the client rolls back to it and replays the
// same edit once.
//
// An edit is not queued while offline. Its base version is a strict
// precondition rather than a placeholder, so a queued edit would have to be
// re-based before it could be replayed; that rule is separate work.

export type EditOutcome =
  // The service accepted the edit. The confirmed layer is filled by the
  // edit-receipt frame, never from this response.
  | { status: "applied"; result: EditResult }
  // The base version was stale twice, so the interface asks the user to retry.
  | { status: "conflict"; message: string }
  // The service refused the edit for a reason that replaying cannot fix.
  | { status: "rejected"; message: string };

export interface SubmitEditRequest {
  roomIdentifier: string;
  targetRecordIdentifier: string;
  content: string;
  // The idempotency key for one user action. It is created once and reused by
  // the rebase retry, so a retry can never apply the same edit twice.
  editIdentifier: string;
}

type EditAttempt =
  | { kind: "applied"; result: EditResult }
  | { kind: "stale"; result: EditResult; message: string }
  | { kind: "failed"; message: string };

// The version an edit is based on is read from the connection, never passed in:
// the service owns version order, and the client must not name a version of its
// own choosing.
function currentBaseVersion(): number {
  return roomConnection.lastConfirmedVersion;
}

async function sendEdit(
  request: SubmitEditRequest,
  baseVersion: number,
): Promise<EditAttempt> {
  const envelope: ResponseEnvelope<EditResult> = await requestEdit({
    instanceBaseUrl: currentInstanceBaseUrl(),
    roomIdentifier: request.roomIdentifier,
    endpointIdentifier: identity.endpointIdentifier,
    baseVersion,
    targetRecordIdentifier: request.targetRecordIdentifier,
    content: request.content,
    editIdentifier: request.editIdentifier,
  });

  // The stale-version branch answers with a conflict code and a payload at the
  // same time, so the payload is read directly instead of through the success
  // helper, which would report the snapshot as absent.
  const result: EditResult | null = envelope.payload;
  if (result === null) {
    return { kind: "failed", message: envelope.message };
  }
  if (result.accepted) {
    return { kind: "applied", result };
  }
  return { kind: "stale", result, message: envelope.message };
}

// Roll the confirmed layer back to the snapshot the service returned. Returns
// false when the answer carried no snapshot, which leaves nothing to replay
// against.
function rollBackToSnapshot(result: EditResult): boolean {
  const snapshot: RoomSnapshot | null = result.snapshot;
  if (snapshot === null) {
    return false;
  }
  applyStaleEditSnapshot(snapshot);
  return true;
}

export async function submitEdit(
  request: SubmitEditRequest,
): Promise<EditOutcome> {
  const firstAttempt: EditAttempt = await sendEdit(
    request,
    currentBaseVersion(),
  );
  if (firstAttempt.kind === "applied") {
    return { status: "applied", result: firstAttempt.result };
  }
  if (firstAttempt.kind === "failed") {
    return { status: "rejected", message: firstAttempt.message };
  }

  if (!rollBackToSnapshot(firstAttempt.result)) {
    return {
      status: "conflict",
      message: "The edit conflict carried no snapshot to replay against.",
    };
  }

  // Exactly one rebase. Two editors who keep colliding would otherwise
  // ping-pong, and what happens next is the interface's decision, not this
  // module's.
  const secondAttempt: EditAttempt = await sendEdit(
    request,
    currentBaseVersion(),
  );
  if (secondAttempt.kind === "applied") {
    return { status: "applied", result: secondAttempt.result };
  }
  if (secondAttempt.kind === "stale") {
    // Keep the confirmed layer correct even though the edit is given up.
    rollBackToSnapshot(secondAttempt.result);
    return { status: "conflict", message: secondAttempt.message };
  }
  return { status: "rejected", message: secondAttempt.message };
}
