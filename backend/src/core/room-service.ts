import type { DatabaseConnection } from "@/repos/database.js";
import type { ConfirmedFrame, ConfirmedRecord,EchoResult,HeartbeatResult, LeaveResult, MemberView, RecordRow, RoomCreationResult, RoomJoinResult, RoomSnapshot, StatusView, VersionLogRow } from "@/types/room.js";
import type { Page } from "@/types/common.js";
import { countOnlineMembers, deleteEndpoint, findEndpoint, findRoom, insertEndpoint, insertRoom, listOnlineMembers, listRecords, listVersionLogBetween, updateEndpointHeartbeat } from "@/repos/room-repository.js";
import { generateIdentifier, invalidRequest, notFound, nowIsoString, unauthorized } from "@/core/common.js";

export interface ServiceContext {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamMode: "live" | "mock";
}

function toConfirmedRecord(row: RecordRow): ConfirmedRecord {
  const kind: "question" | "answer" | "edit" = row.kind === "question" || row.kind === "answer" || row.kind === "edit" ? row.kind : "question";
  return {
    identifier: row.identifier, version: row.version, kind, authorEndpointIdentifier: row.author_endpoint_identifier,
    displayName: row.display_name, content: row.content, generationIdentifier: row.generation_identifier, boundary: row.boundary,
  };
}

export function buildSnapshot(context: ServiceContext, roomIdentifier: string): RoomSnapshot {
  const room = findRoom(context.connection, roomIdentifier);
  if (room === null) throw notFound("The room does not exist.");
  const recordRows = listRecords(context.connection, roomIdentifier);
  const members = listOnlineMembers(context.connection, roomIdentifier);
  return {
    roomIdentifier: room.identifier, currentVersion: room.current_version,
    records: recordRows.map(toConfirmedRecord), onlineMembers: members, activeGeneration: null, streamMode: context.streamMode,
  };
}

export function createRoom(context: ServiceContext, displayNameInput: string): RoomCreationResult {
  const displayName = displayNameInput.trim();
  if (displayName.length === 0 || displayName.length > 40) throw invalidRequest("Invalid display name.");
  const issuedAt = nowIsoString();
  const roomIdentifier = generateIdentifier("ROOM");
  const endpointIdentifier = generateIdentifier("ENDPOINT");
  insertRoom(context.connection, roomIdentifier, issuedAt);
  insertEndpoint(context.connection, endpointIdentifier, displayName, roomIdentifier, context.instanceIdentifier, issuedAt);
  const snapshot = buildSnapshot(context, roomIdentifier);
  return { roomIdentifier, endpointIdentifier, displayName, instanceIdentifier: context.instanceIdentifier, currentVersion: snapshot.currentVersion, snapshot };
}

export function joinRoom(context: ServiceContext, roomIdentifierInput: string, displayNameInput: string): RoomJoinResult {
  const roomIdentifier = roomIdentifierInput.trim();
  const displayName = displayNameInput.trim();
  if (roomIdentifier.length === 0 || displayName.length === 0 || displayName.length > 40) throw invalidRequest("Invalid join request.");
  const room = findRoom(context.connection, roomIdentifier);
  if (room === null) throw notFound("The room does not exist.");
  const issuedAt = nowIsoString();
  const endpointIdentifier = generateIdentifier("ENDPOINT");
  insertEndpoint(context.connection, endpointIdentifier, displayName, roomIdentifier, context.instanceIdentifier, issuedAt);
  const snapshot = buildSnapshot(context, roomIdentifier);
  return { endpointIdentifier, roomIdentifier, displayName, instanceIdentifier: context.instanceIdentifier, currentVersion: snapshot.currentVersion, snapshot, onlineEndpointCount: countOnlineMembers(context.connection, roomIdentifier) };
}

export function requireEndpoint(context: ServiceContext, endpointIdentifier: string, roomIdentifier: string): void {
  const endpoint = findEndpoint(context.connection, endpointIdentifier);
  if (endpoint === null) throw unauthorized("The endpoint identity is missing or has expired.");
  if (endpoint.room_identifier !== roomIdentifier) throw notFound("The room does not exist.");
}

export function recordHeartbeat(context: ServiceContext, endpointIdentifier: string, roomIdentifier: string): HeartbeatResult {
  requireEndpoint(context, endpointIdentifier, roomIdentifier);
  const room = findRoom(context.connection, roomIdentifier);
  if (room === null) throw notFound("The room does not exist.");
  const issuedAt = nowIsoString();
  updateEndpointHeartbeat(context.connection, endpointIdentifier, context.instanceIdentifier, issuedAt);
  return { accepted: true, currentVersion: room.current_version, instanceIdentifier: context.instanceIdentifier };
}

export function leaveRoom(context: ServiceContext, endpointIdentifier: string, roomIdentifier: string): LeaveResult {
  requireEndpoint(context, endpointIdentifier, roomIdentifier);
  deleteEndpoint(context.connection, endpointIdentifier);
  return { left: true };
}

export function fetchMembers(context: ServiceContext, roomIdentifier: string): Page<MemberView> {
  const members = listOnlineMembers(context.connection, roomIdentifier);
  return { items: members, total: members.length, page: 1, pageSize: members.length === 0 ? 50 : members.length };
}

export function fetchFrames(context: ServiceContext, roomIdentifier: string, fromVersion: number, toVersion: number): Page<ConfirmedFrame> {
  if (!Number.isInteger(fromVersion) || !Number.isInteger(toVersion) || fromVersion <= 0 || toVersion < fromVersion) throw invalidRequest("The version range is invalid.");
  const room = findRoom(context.connection, roomIdentifier);
  if (room === null) throw notFound("The room does not exist.");
  const logRows = listVersionLogBetween(context.connection, roomIdentifier, fromVersion, toVersion);
  const recordRows = listRecords(context.connection, roomIdentifier);
  const recordByVersion = new Map<number, RecordRow>();
  for (const row of recordRows) recordByVersion.set(row.version, row);
  
  const frames = logRows.map((logRow: VersionLogRow): ConfirmedFrame => {
    const frameKind: "confirm" | "interrupt" | "edit-receipt" = logRow.frame_kind === "interrupt" || logRow.frame_kind === "edit-receipt" ? logRow.frame_kind : "confirm";
    const recordRow = recordByVersion.get(logRow.version);
    return { version: logRow.version, frameKind, record: recordRow === undefined ? null : toConfirmedRecord(recordRow), boundary: recordRow === undefined ? null : recordRow.boundary, issuedAt: logRow.issued_at };
  });
  return { items: frames, total: frames.length, page: 1, pageSize: frames.length === 0 ? 50 : frames.length };
}

export function buildStatusView(context: ServiceContext, roomIdentifier: string, roundTripTimeMilliseconds: number): StatusView {
  const room = findRoom(context.connection, roomIdentifier);
  if (room === null) throw notFound("The room does not exist.");
  const onlineCount = countOnlineMembers(context.connection, roomIdentifier);
  return { instanceIdentifier: context.instanceIdentifier, onlineEndpointCount: onlineCount, roundTripTimeMilliseconds, currentVersion: room.current_version, synchronizationLag: 0, issuedAt: nowIsoString() };
}

export function echoRtt(context: ServiceContext, clientNonce: string): EchoResult {
  const serverReceivedAt: string = nowIsoString();
  const serverSentAt: string = nowIsoString();
  return { clientNonce, serverReceivedAt, serverSentAt };
}