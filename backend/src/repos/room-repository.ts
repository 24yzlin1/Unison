import type { DatabaseConnection } from "@/repos/database.js";
import type { EndpointRow, MemberView, RecordRow, RoomRow, VersionLogFrameRow, VersionLogRow } from "@/types/room.js";

export function findRoom(connection: DatabaseConnection, roomIdentifier: string): RoomRow | null {
  const row = connection.prepare("SELECT identifier, current_version, created_at FROM rooms WHERE identifier = ?").get(roomIdentifier) as RoomRow | undefined;
  return row ?? null;
}

export function insertRoom(connection: DatabaseConnection, roomIdentifier: string, issuedAt: string): void {
  connection.prepare("INSERT INTO rooms (identifier, current_version, created_at) VALUES (?, 0, ?)").run(roomIdentifier, issuedAt);
}

export function findEndpoint(connection: DatabaseConnection, endpointIdentifier: string): EndpointRow | null {
  const row = connection.prepare("SELECT identifier, display_name, room_identifier, online, attached_instance_identifier, last_heartbeat_at FROM endpoints WHERE identifier = ?").get(endpointIdentifier) as EndpointRow | undefined;
  return row ?? null;
}

export function insertEndpoint(connection: DatabaseConnection, endpointIdentifier: string, displayName: string, roomIdentifier: string, instanceIdentifier: string, issuedAt: string): void {
  connection.prepare("INSERT INTO endpoints (identifier, display_name, room_identifier, online, attached_instance_identifier, last_heartbeat_at) VALUES (?, ?, ?, 1, ?, ?)").run(endpointIdentifier, displayName, roomIdentifier, instanceIdentifier, issuedAt);
}

export function updateEndpointHeartbeat(connection: DatabaseConnection, endpointIdentifier: string, instanceIdentifier: string, issuedAt: string): void {
  connection.prepare("UPDATE endpoints SET online = 1, attached_instance_identifier = ?, last_heartbeat_at = ? WHERE identifier = ?").run(instanceIdentifier, issuedAt, endpointIdentifier);
}

export function deleteEndpoint(connection: DatabaseConnection, endpointIdentifier: string): void {
  connection.prepare("DELETE FROM endpoints WHERE identifier = ?").run(endpointIdentifier);
}

export function listOnlineMembers(connection: DatabaseConnection, roomIdentifier: string): MemberView[] {
  const rows = connection.prepare("SELECT identifier, display_name, attached_instance_identifier, online, last_heartbeat_at FROM endpoints WHERE room_identifier = ? ORDER BY identifier").all(roomIdentifier) as EndpointRow[];
  return rows.map((row: EndpointRow): MemberView => ({
    endpointIdentifier: row.identifier, displayName: row.display_name, instanceIdentifier: row.attached_instance_identifier, online: row.online === 1, lastHeartbeatAt: row.last_heartbeat_at,
  }));
}

export function countOnlineMembers(connection: DatabaseConnection, roomIdentifier: string): number {
  const row = connection.prepare("SELECT COUNT(*) AS total FROM endpoints WHERE room_identifier = ? AND online = 1").get(roomIdentifier) as { total: number } | undefined;
  return row?.total ?? 0;
}

export function insertRecordRow(connection: DatabaseConnection, recordIdentifier: string, roomIdentifier: string, version: number, kind: string, authorEndpointIdentifier: string, displayName: string, content: string, generationIdentifier: string | null, boundary: number, issuedAt: string): void {
  connection.prepare("INSERT INTO records (identifier, room_identifier, version, kind, author_endpoint_identifier, display_name, content, generation_identifier, boundary, issued_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(recordIdentifier, roomIdentifier, version, kind, authorEndpointIdentifier, displayName, content, generationIdentifier, boundary, issuedAt);
}

export function listRecords(connection: DatabaseConnection, roomIdentifier: string): RecordRow[] {
  return connection.prepare("SELECT identifier, room_identifier, version, kind, author_endpoint_identifier, display_name, content, generation_identifier, boundary, issued_at FROM records WHERE room_identifier = ? ORDER BY version").all(roomIdentifier) as RecordRow[];
}

export function insertVersionLogRow(connection: DatabaseConnection, roomIdentifier: string, version: number, frameKind: string, payloadReference: string | null, issuedAt: string): void {
  connection.prepare("INSERT INTO version_log (room_identifier, version, frame_kind, payload_reference, issued_at) VALUES (?, ?, ?, ?, ?)").run(roomIdentifier, version, frameKind, payloadReference, issuedAt);
}

export function listVersionLogBetween(connection: DatabaseConnection, roomIdentifier: string, fromVersion: number, toVersion: number): VersionLogRow[] {
  return connection.prepare("SELECT room_identifier, version, frame_kind, payload_reference, issued_at FROM version_log WHERE room_identifier = ? AND version >= ? AND version <= ? ORDER BY version").all(roomIdentifier, fromVersion, toVersion) as VersionLogRow[];
}

export function incrementRoomVersion(connection: DatabaseConnection, roomIdentifier: string): number | null {
  const row = connection.prepare("UPDATE rooms SET current_version = current_version + 1 WHERE identifier = ? RETURNING current_version").get(roomIdentifier) as { current_version: number } | undefined;
  return row?.current_version ?? null;
}

// Read version_log rows after an insertion cursor and join the record they
// reference. The poller uses this to forward confirms and edit receipts to the
// connections of the current instance.
export function listVersionLogAfterRow(connection: DatabaseConnection, rowIdentifier: number, limit: number): VersionLogFrameRow[] {
  return connection.prepare("SELECT log.rowid AS row_identifier, log.room_identifier, log.version, log.frame_kind, log.issued_at, record.identifier AS record_identifier, record.kind AS record_kind, record.author_endpoint_identifier, record.display_name, record.content, record.generation_identifier, record.boundary FROM version_log AS log LEFT JOIN records AS record ON record.identifier = log.payload_reference WHERE log.rowid > ? ORDER BY log.rowid ASC LIMIT ?").all(rowIdentifier, limit) as VersionLogFrameRow[];
}

export function readMaximumVersionLogRow(connection: DatabaseConnection): number {
  const row = connection.prepare("SELECT COALESCE(MAX(rowid), 0) AS maximum_row_identifier FROM version_log").get() as { maximum_row_identifier: number } | undefined;
  return row?.maximum_row_identifier ?? 0;
}