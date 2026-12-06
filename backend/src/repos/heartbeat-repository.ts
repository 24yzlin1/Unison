// Heartbeat persistence for M4 in-flight takeover.
// Liveness is stored in the database instead of process memory so any instance
// can judge another instance without asking it. Nothing here touches versions,
// records or content: a heartbeat can never change what the demo shows.

import type { DatabaseConnection } from "@/repos/database.js";

interface ChangeResult {
  changes: number;
}

interface HeartbeatRow {
  last_heartbeat_at: string;
}

// A running task that has not reported within the lease is a takeover candidate.
// The row carries everything the new holder needs, so no second query is done.
export interface ExpiredGenerationTaskRow {
  identifier: string;
  room_identifier: string;
  holder_instance_identifier: string;
  status: string;
  base_version: number;
  last_heartbeat_at: string;
}

// The first beat also registers the instance, so the launcher needs no separate
// registration step. A later beat only refreshes the timestamp.
export function upsertInstanceHeartbeat(
  connection: DatabaseConnection,
  instanceIdentifier: string,
  issuedAt: string,
): void {
  connection
    .prepare(
      "INSERT INTO instance_heartbeats (instance_identifier, last_heartbeat_at) VALUES (?, ?) " +
        "ON CONFLICT(instance_identifier) DO UPDATE SET last_heartbeat_at = excluded.last_heartbeat_at",
    )
    .run(instanceIdentifier, issuedAt);
}

// Every running task held by this instance is refreshed in one statement. Only
// rows that are still in progress and still owned by this instance are touched,
// so a task taken over by another instance is never revived by a stale holder.
export function touchHeldGenerationTasks(
  connection: DatabaseConnection,
  instanceIdentifier: string,
  issuedAt: string,
): number {
  const result: ChangeResult = connection
    .prepare(
      "UPDATE generation_tasks SET last_heartbeat_at = ? " +
        "WHERE holder_instance_identifier = ? AND status = 'in_progress'",
    )
    .run(issuedAt, instanceIdentifier) as ChangeResult;
  return result.changes;
}

export function readInstanceHeartbeat(
  connection: DatabaseConnection,
  instanceIdentifier: string,
): string | null {
  const row: HeartbeatRow | undefined = connection
    .prepare("SELECT last_heartbeat_at FROM instance_heartbeats WHERE instance_identifier = ?")
    .get(instanceIdentifier) as HeartbeatRow | undefined;
  return row === undefined ? null : row.last_heartbeat_at;
}

// ISO 8601 timestamps of one fixed format compare correctly as text, so the
// lease check stays a single indexed read and no clock unit conversion is done.
export function listExpiredGenerationTasks(
  connection: DatabaseConnection,
  expiredBefore: string,
): ExpiredGenerationTaskRow[] {
  return connection
    .prepare(
      "SELECT identifier, room_identifier, holder_instance_identifier, status, base_version, last_heartbeat_at " +
        "FROM generation_tasks WHERE status = 'in_progress' AND last_heartbeat_at < ? " +
        "ORDER BY last_heartbeat_at",
    )
    .all(expiredBefore) as ExpiredGenerationTaskRow[];
}

// The claim is one conditional update: the winner is the only caller that sees
// exactly one changed row. SQLite serialises writers, so no lock table and no
// consensus round are required. The expected holder keeps a revived old instance
// from taking back a task another instance already owns.
export function claimExpiredGenerationTask(
  connection: DatabaseConnection,
  generationIdentifier: string,
  expectedHolder: string,
  nextHolder: string,
  issuedAt: string,
): number {
  const result: ChangeResult = connection
    .prepare(
      "UPDATE generation_tasks SET status = 'taken_over', holder_instance_identifier = ?, last_heartbeat_at = ? " +
        "WHERE identifier = ? AND status = 'in_progress' AND holder_instance_identifier = ?",
    )
    .run(nextHolder, issuedAt, generationIdentifier, expectedHolder) as ChangeResult;
  return result.changes;
}
