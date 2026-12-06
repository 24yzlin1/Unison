// Server-side adjudication for concurrent edits.
// The client reports the version it edited from; the server decides whether it is still
// current. A stale base version gets the latest snapshot so the client can replay.

import { createHash } from "node:crypto";
import type { ServiceContext } from "@/core/room-service.js";
import type { ConfirmedRecord, EndpointRow, RecordRow, RoomRow } from "@/types/room.js";
import type { EditRequest, EditResult } from "@/types/edit.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import { buildSnapshot } from "@/core/room-service.js";
import { notFound, nowIsoString } from "@/core/common.js";
import {
  findEndpoint,
  findRoom,
  incrementRoomVersion,
  insertRecordRow,
  insertVersionLogRow,
  listRecords,
} from "@/repos/room-repository.js";

export interface EditService {
  applyEdit(context: ServiceContext, request: EditRequest): EditResult;
}

export interface EditServiceOptions {
  streamHub: StreamHub;
}

// The record identifier is derived from the edit identifier, so a replay of the same edit
// hits the primary key and reports the first outcome instead of writing a second record.
// The room is part of the digest because records.identifier is a global primary key: the
// same edit identifier used in two rooms must not collide.
function deriveEditRecordIdentifier(roomIdentifier: string, editIdentifier: string): string {
  const digest: string = createHash("sha256")
    .update(`${roomIdentifier}|${editIdentifier}`)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();
  return `RECORD-EDIT-${digest}`;
}

export function createEditService(options: EditServiceOptions): EditService {
  function applyEdit(context: ServiceContext, request: EditRequest): EditResult {
    const issuedAt: string = nowIsoString();
    const recordIdentifier: string = deriveEditRecordIdentifier(request.roomIdentifier, request.editIdentifier);
    let recordCreated: boolean = false;

    // IMMEDIATE takes the write lock before the version is read, so the comparison and the
    // increment cannot interleave with another instance.
    const result: EditResult = context.connection
      .transaction((): EditResult => {
        const room: RoomRow | null = findRoom(context.connection, request.roomIdentifier);
        if (room === null) throw notFound("The room does not exist.");

        const recordRows: RecordRow[] = listRecords(context.connection, request.roomIdentifier);
        const replayedRow: RecordRow | undefined = recordRows.find(
          (row: RecordRow): boolean => row.identifier === recordIdentifier,
        );
        if (replayedRow !== undefined) {
          // Replay of the same edit identifier: return the first outcome, write nothing.
          const snapshot = buildSnapshot(context, request.roomIdentifier);
          const replayedRecord: ConfirmedRecord | null =
            snapshot.records.find((record: ConfirmedRecord): boolean => record.identifier === recordIdentifier) ?? null;
          return { accepted: true, version: replayedRow.version, record: replayedRecord, snapshot: null };
        }

        const targetExists: boolean = recordRows.some(
          (row: RecordRow): boolean => row.identifier === request.targetRecordIdentifier,
        );
        if (!targetExists) throw notFound("The record does not exist.");

        if (room.current_version !== request.baseVersion) {
          return {
            accepted: false,
            version: room.current_version,
            record: null,
            snapshot: buildSnapshot(context, request.roomIdentifier),
          };
        }

        const version: number | null = incrementRoomVersion(context.connection, request.roomIdentifier);
        if (version === null) throw notFound("The room does not exist.");
        const endpointRow: EndpointRow | null = findEndpoint(context.connection, request.authorEndpointIdentifier);
        const displayName: string = endpointRow === null ? "Unknown endpoint" : endpointRow.display_name;

        insertVersionLogRow(context.connection, request.roomIdentifier, version, "edit-receipt", recordIdentifier, issuedAt);
        insertRecordRow(
          context.connection,
          recordIdentifier,
          request.roomIdentifier,
          version,
          "edit",
          request.authorEndpointIdentifier,
          displayName,
          request.content,
          null,
          0,
          issuedAt,
        );
        const record: ConfirmedRecord = {
          identifier: recordIdentifier,
          version,
          kind: "edit",
          authorEndpointIdentifier: request.authorEndpointIdentifier,
          displayName,
          content: request.content,
          generationIdentifier: null,
          boundary: 0,
        };
        recordCreated = true;
        return { accepted: true, version, record, snapshot: null };
      })
      .immediate();

    // Only a call that wrote the record broadcasts. A replay returns the first outcome and
    // must not put a second edit-receipt on the wire.
    if (recordCreated && result.record !== null) {
      options.streamHub.broadcast(
        request.roomIdentifier,
        "edit-receipt",
        result.version,
        JSON.stringify({
          version: result.version,
          roomIdentifier: request.roomIdentifier,
          frameKind: "edit-receipt",
          issuedAt,
          instanceIdentifier: context.instanceIdentifier,
          record: result.record,
        }),
      );
    }
    return result;
  }

  return { applyEdit };
}
