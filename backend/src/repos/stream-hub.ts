import type { Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { GenerationDraft, GenerationTaskRow, StreamChunkRow } from "@/types/generation.js";
import type { ConfirmedRecord, VersionLogFrameRow } from "@/types/room.js";
import {
  findActiveGenerationTask,
  listActiveGenerationTasks,
  listStreamChunksAfterSequence,
  readGenerationDraft,
} from "@/repos/generation-repository.js";
import {
  listVersionLogAfterRow,
  readMaximumVersionLogRow,
} from "@/repos/room-repository.js";

interface ConnectionEntry {
  roomIdentifier: string;
  response: Response;
  // Last delta sequence number sent to this connection, per generation. A
  // connection that opens in the middle of a generation starts at the catch-up
  // sequence, so it never receives text that was already on screen elsewhere.
  draftSequences: Map<string, number>;
}

const POLL_INTERVAL_MILLISECONDS: number = 50;
const POLL_BATCH_SIZE: number = 200;
const DELTA_FRAME_KIND: string = "delta";

// Write one server-sent event. The identifier is the cursor a reconnect sends
// back: the confirmed version for snapshot and confirm frames, or
// "<baseVersion>.<sequenceNumber>" for a delta frame.
export function writeServerSentEvent(
  response: Response,
  eventName: string,
  eventIdentifier: string,
  data: string,
): void {
  response.write("id: " + eventIdentifier + "\n");
  response.write("event: " + eventName + "\n");
  response.write("data: " + data + "\n\n");
}

function toRecordKind(value: string): "question" | "answer" | "edit" {
  if (value === "question" || value === "answer" || value === "edit") return value;
  return "question";
}

function buildConfirmedRecord(row: VersionLogFrameRow): ConfirmedRecord | null {
  if (
    row.record_identifier === null ||
    row.record_kind === null ||
    row.author_endpoint_identifier === null ||
    row.display_name === null ||
    row.content === null ||
    row.boundary === null
  ) {
    return null;
  }
  return {
    identifier: row.record_identifier,
    version: row.version,
    kind: toRecordKind(row.record_kind),
    authorEndpointIdentifier: row.author_endpoint_identifier,
    displayName: row.display_name,
    content: row.content,
    generationIdentifier: row.generation_identifier,
    boundary: row.boundary,
  };
}

export class StreamHub {
  private readonly connections: Map<string, ConnectionEntry>;
  private readonly instanceIdentifier: string;
  private readonly lastDeltaSequences: Map<string, number>;
  private database: DatabaseConnection | null;
  private lastVersionLogRow: number;
  private pollTimer: NodeJS.Timeout | null;

  public constructor(instanceIdentifier: string) {
    this.connections = new Map<string, ConnectionEntry>();
    this.instanceIdentifier = instanceIdentifier;
    this.lastDeltaSequences = new Map<string, number>();
    this.database = null;
    this.lastVersionLogRow = 0;
    this.pollTimer = null;
  }

  public register(endpointIdentifier: string, roomIdentifier: string, response: Response): void {
    const entry: ConnectionEntry = {
      roomIdentifier,
      response,
      draftSequences: new Map<string, number>(),
    };
    this.connections.set(endpointIdentifier, entry);
    this.writeDraftCatchUp(entry);
  }

  public unregister(endpointIdentifier: string): void {
    this.connections.delete(endpointIdentifier);
  }

  public broadcast(roomIdentifier: string, eventName: string, eventIdentifier: number, data: string): void {
    for (const entry of this.connections.values()) {
      if (entry.roomIdentifier !== roomIdentifier) continue;
      writeServerSentEvent(entry.response, eventName, String(eventIdentifier), data);
    }
  }

  public sendTo(endpointIdentifier: string, eventName: string, eventIdentifier: number, data: string): void {
    const entry: ConnectionEntry | undefined = this.connections.get(endpointIdentifier);
    if (entry === undefined) return;
    writeServerSentEvent(entry.response, eventName, String(eventIdentifier), data);
  }

  public startPolling(connection: DatabaseConnection): void {
    this.database = connection;
    // Start at the current tail. A new instance learns history from the snapshot,
    // never by replaying rows that were written before it started.
    this.lastVersionLogRow = readMaximumVersionLogRow(connection);
    this.pollTimer = setInterval((): void => {
      try {
        this.pollVersionLog();
        this.pollDraftChunks();
      } catch (error) {
        process.stderr.write("Stream poll failed: " + String(error) + "\n");
      }
    }, POLL_INTERVAL_MILLISECONDS);
  }

  public stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  // A connection that opens in the middle of a generation has missed the chunks
  // that are already buffered. Send their aggregated text once, numbered as the
  // last produced chunk, so the next live chunk continues from it without a gap.
  private writeDraftCatchUp(entry: ConnectionEntry): void {
    const database: DatabaseConnection | null = this.database;
    if (database === null) return;
    const task: GenerationTaskRow | null = findActiveGenerationTask(database, entry.roomIdentifier);
    if (task === null) return;
    const draft: GenerationDraft = readGenerationDraft(database, task.identifier);
    entry.draftSequences.set(task.identifier, draft.maximumSequenceNumber);
    if (draft.content.length === 0) return;
    const frameText: string = JSON.stringify({
      version: task.base_version,
      roomIdentifier: entry.roomIdentifier,
      frameKind: DELTA_FRAME_KIND,
      issuedAt: new Date().toISOString(),
      instanceIdentifier: this.instanceIdentifier,
      generationIdentifier: task.identifier,
      sequenceNumber: draft.maximumSequenceNumber,
      text: draft.content,
    });
    const eventIdentifier: string = String(task.base_version) + "." + String(draft.maximumSequenceNumber);
    writeServerSentEvent(entry.response, DELTA_FRAME_KIND, eventIdentifier, frameText);
  }

  // Confirm and edit-receipt rows are the only frames that advance the version.
  // Reading them from version_log is what makes another instance see a confirm
  // without waiting for a reconnect.
  private pollVersionLog(): void {
    const database: DatabaseConnection | null = this.database;
    if (database === null) return;
    const rows: VersionLogFrameRow[] = listVersionLogAfterRow(database, this.lastVersionLogRow, POLL_BATCH_SIZE);
    for (const row of rows) {
      this.lastVersionLogRow = row.row_identifier;
      if (row.frame_kind !== "confirm" && row.frame_kind !== "edit-receipt") continue;
      const record: ConfirmedRecord | null = buildConfirmedRecord(row);
      if (record === null) continue;
      const frameText: string = JSON.stringify({
        version: row.version,
        roomIdentifier: row.room_identifier,
        frameKind: row.frame_kind,
        issuedAt: row.issued_at,
        instanceIdentifier: this.instanceIdentifier,
        record,
      });
      this.broadcast(row.room_identifier, row.frame_kind, row.version, frameText);
    }
  }

  // The active task list is the discovery cursor. Chunks are read by sequence
  // number, not by row identifier: discarding a draft frees row identifiers for
  // reuse, while a sequence number belongs to exactly one generation.
  private pollDraftChunks(): void {
    const database: DatabaseConnection | null = this.database;
    if (database === null) return;
    const tasks: GenerationTaskRow[] = listActiveGenerationTasks(database);
    const activeIdentifiers: Set<string> = new Set<string>();
    for (const task of tasks) {
      activeIdentifiers.add(task.identifier);
      const lastSequenceNumber: number = this.lastDeltaSequences.get(task.identifier) ?? 0;
      const rows: StreamChunkRow[] = listStreamChunksAfterSequence(
        database,
        task.identifier,
        lastSequenceNumber,
        POLL_BATCH_SIZE,
      );
      for (const row of rows) {
        this.broadcastDelta(row);
        this.lastDeltaSequences.set(task.identifier, row.sequence_number);
      }
    }
    for (const identifier of this.lastDeltaSequences.keys()) {
      if (!activeIdentifiers.has(identifier)) this.lastDeltaSequences.delete(identifier);
    }
  }

  private broadcastDelta(row: StreamChunkRow): void {
    const frameText: string = JSON.stringify({
      version: row.base_version,
      roomIdentifier: row.room_identifier,
      frameKind: DELTA_FRAME_KIND,
      issuedAt: row.issued_at,
      instanceIdentifier: this.instanceIdentifier,
      generationIdentifier: row.generation_identifier,
      sequenceNumber: row.sequence_number,
      text: row.content,
    });
    const eventIdentifier: string = String(row.base_version) + "." + String(row.sequence_number);
    for (const entry of this.connections.values()) {
      if (entry.roomIdentifier !== row.room_identifier) continue;
      const sentSequenceNumber: number = entry.draftSequences.get(row.generation_identifier) ?? 0;
      if (row.sequence_number <= sentSequenceNumber) continue;
      writeServerSentEvent(entry.response, DELTA_FRAME_KIND, eventIdentifier, frameText);
      entry.draftSequences.set(row.generation_identifier, row.sequence_number);
    }
  }
}