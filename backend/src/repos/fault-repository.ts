// Persistence and process lookups used by fault injection.
// Everything that touches SQLite lives here; the decisions live in core.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DatabaseConnection } from "@/repos/database.js";

interface EndpointIdentifierRow {
  identifier: string;
}

interface ChangeResult {
  changes: number;
}

// The launcher writes one file per instance so a fault can stop an instance it
// does not own. The file holds only the operating system process identifier.
export function readInstanceProcessIdentifier(
  instanceDirectoryPath: string,
  instanceIdentifier: string,
): number | null {
  const filePath: string = resolve(instanceDirectoryPath, `${instanceIdentifier}.pid`);
  if (!existsSync(filePath)) return null;
  try {
    const text: string = readFileSync(filePath, "utf8").trim();
    const processIdentifier: number = Number.parseInt(text, 10);
    if (Number.isNaN(processIdentifier) || processIdentifier <= 0) return null;
    return processIdentifier;
  } catch {
    return null;
  }
}

export function listOnlineEndpointIdentifiers(
  connection: DatabaseConnection,
  roomIdentifier: string | null,
): string[] {
  const rows: EndpointIdentifierRow[] =
    roomIdentifier === null
      ? (connection
          .prepare("SELECT identifier FROM endpoints WHERE online = 1 ORDER BY identifier")
          .all() as EndpointIdentifierRow[])
      : (connection
          .prepare(
            "SELECT identifier FROM endpoints WHERE online = 1 AND room_identifier = ? ORDER BY identifier",
          )
          .all(roomIdentifier) as EndpointIdentifierRow[]);
  return rows.map((row: EndpointIdentifierRow): string => row.identifier);
}

// Returns the number of rows that actually changed. A repeated offline request
// on the same endpoint changes nothing and must not be reported as applied.
export function markEndpointOffline(
  connection: DatabaseConnection,
  endpointIdentifier: string,
): number {
  const result: ChangeResult = connection
    .prepare("UPDATE endpoints SET online = 0 WHERE identifier = ? AND online = 1")
    .run(endpointIdentifier) as ChangeResult;
  return result.changes;
}

export function insertConcurrencyRoom(
  connection: DatabaseConnection,
  roomIdentifier: string,
  issuedAt: string,
): void {
  connection.prepare("INSERT INTO rooms (identifier, current_version, created_at) VALUES (?, 0, ?)").run(roomIdentifier, issuedAt);
}

// A concurrency room is only useful when it carries at least one committed
// version, otherwise it adds no write pressure and no visible version change.
export function insertConcurrencyVersion(
  connection: DatabaseConnection,
  roomIdentifier: string,
  version: number,
  issuedAt: string,
): void {
  connection.prepare("UPDATE rooms SET current_version = ? WHERE identifier = ?").run(version, roomIdentifier);
  connection.prepare("INSERT INTO version_log (room_identifier, version, frame_kind, payload_reference, issued_at) VALUES (?, ?, ?, ?, ?)").run(roomIdentifier, version, "confirm", null, issuedAt);
}
