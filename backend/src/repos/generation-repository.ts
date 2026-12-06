// SQL and row mapping for generation_tasks and stream_chunks.
// No business decisions live here; callers in core own the rules.

import type { DatabaseConnection } from "@/repos/database.js";
import type { GenerationDraft, GenerationTaskRow, StreamChunkRow } from "@/types/generation.js";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) return null;
  return value as Record<string, unknown>;
}

function readString(source: Record<string, unknown>, fieldName: string): string | null {
  const value: unknown = source[fieldName];
  return typeof value === "string" ? value : null;
}

function readNumber(source: Record<string, unknown>, fieldName: string): number | null {
  const value: unknown = source[fieldName];
  return typeof value === "number" ? value : null;
}

const GENERATION_TASK_COLUMNS: string =
  "identifier, room_identifier, holder_instance_identifier, status, base_version, last_heartbeat_at";

function toGenerationTaskRow(value: unknown): GenerationTaskRow | null {
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return null;
  const identifier: string | null = readString(source, "identifier");
  const roomIdentifier: string | null = readString(source, "room_identifier");
  const holderInstanceIdentifier: string | null = readString(source, "holder_instance_identifier");
  const status: string | null = readString(source, "status");
  const baseVersion: number | null = readNumber(source, "base_version");
  const lastHeartbeatAt: string | null = readString(source, "last_heartbeat_at");
  if (identifier === null || roomIdentifier === null || holderInstanceIdentifier === null) return null;
  if (status === null || baseVersion === null || lastHeartbeatAt === null) return null;
  return {
    identifier,
    room_identifier: roomIdentifier,
    holder_instance_identifier: holderInstanceIdentifier,
    status,
    base_version: baseVersion,
    last_heartbeat_at: lastHeartbeatAt,
  };
}

function toStreamChunkRow(value: unknown): StreamChunkRow | null {
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return null;
  const rowIdentifier: number | null = readNumber(source, "row_identifier");
  const generationIdentifier: string | null = readString(source, "generation_identifier");
  const roomIdentifier: string | null = readString(source, "room_identifier");
  const sequenceNumber: number | null = readNumber(source, "sequence_number");
  const content: string | null = readString(source, "content");
  const issuedAt: string | null = readString(source, "issued_at");
  const baseVersion: number | null = readNumber(source, "base_version");
  if (rowIdentifier === null || generationIdentifier === null || roomIdentifier === null) return null;
  if (sequenceNumber === null || content === null || issuedAt === null || baseVersion === null) return null;
  return {
    row_identifier: rowIdentifier,
    generation_identifier: generationIdentifier,
    room_identifier: roomIdentifier,
    sequence_number: sequenceNumber,
    content,
    issued_at: issuedAt,
    base_version: baseVersion,
  };
}

export function findGenerationTask(connection: DatabaseConnection, generationIdentifier: string): GenerationTaskRow | null {
  const row: unknown = connection
    .prepare(`SELECT ${GENERATION_TASK_COLUMNS} FROM generation_tasks WHERE identifier = ?`)
    .get(generationIdentifier);
  return toGenerationTaskRow(row);
}

export function findActiveGenerationTask(connection: DatabaseConnection, roomIdentifier: string): GenerationTaskRow | null {
  const row: unknown = connection
    .prepare(
      `SELECT ${GENERATION_TASK_COLUMNS} FROM generation_tasks WHERE room_identifier = ? AND status = 'in_progress' ORDER BY last_heartbeat_at DESC LIMIT 1`,
    )
    .get(roomIdentifier);
  return toGenerationTaskRow(row);
}

export function findLatestGenerationTask(connection: DatabaseConnection, roomIdentifier: string): GenerationTaskRow | null {
  const row: unknown = connection
    .prepare(
      `SELECT ${GENERATION_TASK_COLUMNS} FROM generation_tasks WHERE room_identifier = ? ORDER BY last_heartbeat_at DESC LIMIT 1`,
    )
    .get(roomIdentifier);
  return toGenerationTaskRow(row);
}

// Insert a task in the in_progress state.
// The partial unique index on (room_identifier) WHERE status = 'in_progress' is the last
// line of defence: a second concurrent task in the same room is rejected here.
export function insertGenerationTask(
  connection: DatabaseConnection,
  generationIdentifier: string,
  roomIdentifier: string,
  holderInstanceIdentifier: string,
  baseVersion: number,
  issuedAt: string,
): void {
  connection
    .prepare(
      "INSERT INTO generation_tasks (identifier, room_identifier, holder_instance_identifier, status, base_version, last_heartbeat_at) VALUES (?, ?, ?, 'in_progress', ?, ?)",
    )
    .run(generationIdentifier, roomIdentifier, holderInstanceIdentifier, baseVersion, issuedAt);
}

// Update the task status and return the number of affected rows.
// A zero count means the task was no longer in the expected state.
export function updateGenerationStatus(
  connection: DatabaseConnection,
  generationIdentifier: string,
  expectedStatus: string,
  nextStatus: string,
  issuedAt: string,
): number {
  const result = connection
    .prepare("UPDATE generation_tasks SET status = ?, last_heartbeat_at = ? WHERE identifier = ? AND status = ?")
    .run(nextStatus, issuedAt, generationIdentifier, expectedStatus);
  return result.changes;
}

// The question is confirmed before the stream starts, so the task is rebased onto the
// version that the confirmed question received.
export function updateGenerationBaseVersion(
  connection: DatabaseConnection,
  generationIdentifier: string,
  baseVersion: number,
): void {
  connection.prepare("UPDATE generation_tasks SET base_version = ? WHERE identifier = ?").run(baseVersion, generationIdentifier);
}

export function insertStreamChunk(
  connection: DatabaseConnection,
  generationIdentifier: string,
  roomIdentifier: string,
  sequenceNumber: number,
  content: string,
  issuedAt: string,
): void {
  connection
    .prepare(
      "INSERT INTO stream_chunks (generation_identifier, room_identifier, sequence_number, content, issued_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(generationIdentifier, roomIdentifier, sequenceNumber, content, issuedAt);
}

// Discard the draft of one generation.
// Used before a fallback answer is written, so the temporary layer never mixes the
// partial output with the preset reply.
export function deleteStreamChunks(connection: DatabaseConnection, generationIdentifier: string): void {
  connection.prepare("DELETE FROM stream_chunks WHERE generation_identifier = ?").run(generationIdentifier);
}

// Read the temporary buffer with the rowid as the cursor and the task base version joined
// in, so a delta frame always reports the version it belongs to.
export function listStreamChunksAfterRow(
  connection: DatabaseConnection,
  rowIdentifier: number,
  limit: number,
): StreamChunkRow[] {
  const rows: unknown = connection
    .prepare(
      "SELECT chunk.rowid AS row_identifier, chunk.generation_identifier, chunk.room_identifier, chunk.sequence_number, chunk.content, chunk.issued_at, COALESCE(task.base_version, 0) AS base_version FROM stream_chunks AS chunk LEFT JOIN generation_tasks AS task ON task.identifier = chunk.generation_identifier WHERE chunk.rowid > ? ORDER BY chunk.rowid ASC LIMIT ?",
    )
    .all(rowIdentifier, limit);
  if (!Array.isArray(rows)) return [];
  const mapped: StreamChunkRow[] = [];
  for (const candidate of rows) {
    const row: StreamChunkRow | null = toStreamChunkRow(candidate);
    if (row !== null) mapped.push(row);
  }
  return mapped;
}

// The start time of one generation. generation_tasks has no dedicated start column, and
// last_heartbeat_at stops being the start time as soon as instance heartbeats refresh it,
// so the confirmed question record is the stable source.
export function readGenerationStartedAt(connection: DatabaseConnection, generationIdentifier: string): string | null {
  const value: unknown = connection
    .prepare("SELECT issued_at FROM records WHERE generation_identifier = ? AND kind = 'question' ORDER BY version ASC LIMIT 1")
    .get(generationIdentifier);
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return null;
  return readString(source, "issued_at");
}

// The polling cursor starts at the highest existing row so a fresh instance does not
// replay chunks that were produced before it started.
export function readMaximumStreamChunkRow(connection: DatabaseConnection): number {
  const value: unknown = connection.prepare("SELECT COALESCE(MAX(rowid), 0) AS maximum_row_identifier FROM stream_chunks").get();
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return 0;
  const maximumRowIdentifier: number | null = readNumber(source, "maximum_row_identifier");
  return maximumRowIdentifier === null ? 0 : maximumRowIdentifier;
}

// The highest sequence number written for one generation. A late writer continues the
// numbering from here, so it never reuses a number that already belongs to a chunk.
export function readMaximumStreamChunkSequence(connection: DatabaseConnection, generationIdentifier: string): number {
  const value: unknown = connection
    .prepare("SELECT COALESCE(MAX(sequence_number), 0) AS maximum_sequence_number FROM stream_chunks WHERE generation_identifier = ?")
    .get(generationIdentifier);
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return 0;
  const maximumSequenceNumber: number | null = readNumber(source, "maximum_sequence_number");
  return maximumSequenceNumber === null ? 0 : maximumSequenceNumber;
}

// Join the buffered chunks of one generation back into the text that will be confirmed.
export function readGenerationContent(connection: DatabaseConnection, generationIdentifier: string): string {
  const rows: unknown = connection
    .prepare("SELECT content FROM stream_chunks WHERE generation_identifier = ? ORDER BY sequence_number ASC")
    .all(generationIdentifier);
  if (!Array.isArray(rows)) return "";
  const parts: string[] = [];
  for (const candidate of rows) {
    const source: Record<string, unknown> | null = asRecord(candidate);
    if (source === null) continue;
    const content: string | null = readString(source, "content");
    if (content !== null) parts.push(content);
  }
  return parts.join("");
}

// The unified boundary is the number of characters the server has produced so far.
// SQLite length() counts characters rather than bytes, so multi-byte text is measured
// the same way the four screens count it.
export function sumGenerationCharacterCount(connection: DatabaseConnection, generationIdentifier: string): number {
  const value: unknown = connection
    .prepare("SELECT COALESCE(SUM(LENGTH(content)), 0) AS character_count FROM stream_chunks WHERE generation_identifier = ?")
    .get(generationIdentifier);
  const source: Record<string, unknown> | null = asRecord(value);
  if (source === null) return 0;
  const characterCount: number | null = readNumber(source, "character_count");
  return characterCount === null ? 0 : characterCount;
}

// Read every task that is still writing chunks. The poller discovers work from
// this list instead of from the chunk table, so a discarded draft cannot make it
// skip a later generation.
export function listActiveGenerationTasks(connection: DatabaseConnection): GenerationTaskRow[] {
  const rows: unknown = connection
    .prepare("SELECT " + GENERATION_TASK_COLUMNS + " FROM generation_tasks WHERE status = 'in_progress' ORDER BY last_heartbeat_at ASC")
    .all();
  if (!Array.isArray(rows)) return [];
  const mapped: GenerationTaskRow[] = [];
  for (const candidate of rows) {
    const row: GenerationTaskRow | null = toGenerationTaskRow(candidate);
    if (row !== null) mapped.push(row);
  }
  return mapped;
}

// Read the chunks of one generation after a sequence number. Sequence numbers
// belong to exactly one generation; row identifiers do not, because discarding a
// draft frees them for reuse.
export function listStreamChunksAfterSequence(connection: DatabaseConnection, generationIdentifier: string, sequenceNumber: number, limit: number): StreamChunkRow[] {
  const rows: unknown = connection
    .prepare("SELECT chunk.rowid AS row_identifier, chunk.generation_identifier, chunk.room_identifier, chunk.sequence_number, chunk.content, chunk.issued_at, COALESCE(task.base_version, 0) AS base_version FROM stream_chunks AS chunk LEFT JOIN generation_tasks AS task ON task.identifier = chunk.generation_identifier WHERE chunk.generation_identifier = ? AND chunk.sequence_number > ? ORDER BY chunk.sequence_number ASC LIMIT ?")
    .all(generationIdentifier, sequenceNumber, limit);
  if (!Array.isArray(rows)) return [];
  const mapped: StreamChunkRow[] = [];
  for (const candidate of rows) {
    const row: StreamChunkRow | null = toStreamChunkRow(candidate);
    if (row !== null) mapped.push(row);
  }
  return mapped;
}

// Aggregate the buffered text of one generation in a single query, so the text and
// the sequence number describe the same set of chunks.
export function readGenerationDraft(connection: DatabaseConnection, generationIdentifier: string): GenerationDraft {
  const rows = connection
    .prepare("SELECT sequence_number, content FROM stream_chunks WHERE generation_identifier = ? ORDER BY sequence_number ASC")
    .all(generationIdentifier) as Array<{ sequence_number: number; content: string }>;
  let content: string = "";
  let maximumSequenceNumber: number = 0;
  for (const row of rows) {
    content += row.content;
    if (row.sequence_number > maximumSequenceNumber) maximumSequenceNumber = row.sequence_number;
  }
  return { content, maximumSequenceNumber };
}
