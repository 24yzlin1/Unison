import {
  isConfirmedFramePage,
  isEditResult,
  isHealthResult,
  isHeartbeatResult,
  isInterruptResult,
  isMemberView,
  isPageOf,
  isQuestionResult,
  isRoomCreationResult,
  isRoomJoinResult,
  isRoomSnapshot,
  type ConfirmedFrame,
  type EditResult,
  type HealthResult,
  type HeartbeatResult,
  type InterruptResult,
  type MemberView,
  type Page,
  type QuestionResult,
  type RoomCreationResult,
  type RoomJoinResult,
  type RoomSnapshot,
} from "@/common/api/room-contract";
import { requestEnvelope } from "@/common/api/rest-client";
import type { ResponseEnvelope } from "@/common/api/response-envelope";

// Every room request accepts an instance base URL. An empty string means the
// origin that served this page; an absolute URL targets another instance on the
// LAN. Requests never carry a room identifier in a header, only in the path.

export function buildApiUrl(instanceBaseUrl: string, apiPath: string): string {
  return `${instanceBaseUrl}${apiPath}`;
}

function optionalSignal(signal: AbortSignal | undefined): {
  signal?: AbortSignal;
} {
  return signal === undefined ? {} : { signal };
}

export interface RoomScopedRequest {
  instanceBaseUrl: string;
  roomIdentifier: string;
  endpointIdentifier: string;
  signal?: AbortSignal;
}

// GET /api/rooms/:roomIdentifier/snapshot
export function requestRoomSnapshot(
  request: RoomScopedRequest,
): Promise<ResponseEnvelope<RoomSnapshot>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/snapshot`,
    ),
    method: "GET",
    endpointIdentifier: request.endpointIdentifier,
    guardPayload: isRoomSnapshot,
    ...optionalSignal(request.signal),
  });
}

// GET /api/health. Public, so no identity header is sent.
export function requestHealth(
  instanceBaseUrl: string,
  signal?: AbortSignal,
): Promise<ResponseEnvelope<HealthResult>> {
  return requestEnvelope({
    url: buildApiUrl(instanceBaseUrl, "/api/health"),
    method: "GET",
    guardPayload: isHealthResult,
    ...optionalSignal(signal),
  });
}

// POST /api/rooms/:roomIdentifier/heartbeat
export function requestHeartbeat(
  request: RoomScopedRequest,
): Promise<ResponseEnvelope<HeartbeatResult>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/heartbeat`,
    ),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      endpointIdentifier: request.endpointIdentifier,
    },
    guardPayload: isHeartbeatResult,
    ...optionalSignal(request.signal),
  });
}

export interface JoinRoomRequest {
  instanceBaseUrl: string;
  roomIdentifier: string;
  displayName: string;
  signal?: AbortSignal;
}

// POST /api/rooms/join. The service issues the endpoint identifier; the client
// never invents one on this path.
export function requestJoinRoom(
  request: JoinRoomRequest,
): Promise<ResponseEnvelope<RoomJoinResult>> {
  return requestEnvelope({
    url: buildApiUrl(request.instanceBaseUrl, "/api/rooms/join"),
    method: "POST",
    body: {
      roomIdentifier: request.roomIdentifier,
      displayName: request.displayName,
    },
    guardPayload: isRoomJoinResult,
    ...optionalSignal(request.signal),
  });
}

export interface CreateRoomRequest {
  instanceBaseUrl: string;
  displayName: string;
  signal?: AbortSignal;
}

// POST /api/rooms
export function requestCreateRoom(
  request: CreateRoomRequest,
): Promise<ResponseEnvelope<RoomCreationResult>> {
  return requestEnvelope({
    url: buildApiUrl(request.instanceBaseUrl, "/api/rooms"),
    method: "POST",
    body: {
      displayName: request.displayName,
    },
    guardPayload: isRoomCreationResult,
    ...optionalSignal(request.signal),
  });
}

// GET /api/rooms/:roomIdentifier/frames?fromVersion=&toVersion=&page=&pageSize=
// Only confirmed class frames are returned; delta frames are never replayed.
export interface FramesRequest extends RoomScopedRequest {
  fromVersion: number;
  toVersion: number;
  page: number;
  pageSize: number;
}

export function requestRoomFrames(
  request: FramesRequest,
): Promise<ResponseEnvelope<Page<ConfirmedFrame>>> {
  const searchParameters: URLSearchParams = new URLSearchParams({
    fromVersion: String(request.fromVersion),
    toVersion: String(request.toVersion),
    page: String(request.page),
    pageSize: String(request.pageSize),
  });
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/frames?${searchParameters.toString()}`,
    ),
    method: "GET",
    endpointIdentifier: request.endpointIdentifier,
    guardPayload: isConfirmedFramePage,
    ...optionalSignal(request.signal),
  });
}

function isMemberPage(value: unknown): value is Page<MemberView> {
  return isPageOf(value, isMemberView);
}

// GET /api/rooms/:roomIdentifier/members
export function requestRoomMembers(
  request: RoomScopedRequest,
): Promise<ResponseEnvelope<Page<MemberView>>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/members`,
    ),
    method: "GET",
    endpointIdentifier: request.endpointIdentifier,
    guardPayload: isMemberPage,
    ...optionalSignal(request.signal),
  });
}

// POST /api/rooms/:roomIdentifier/questions. The generation identifier is the
// idempotency key: a retry with the same value never starts a second task.
export interface QuestionRequest extends RoomScopedRequest {
  content: string;
  generationIdentifier: string;
  baseVersion: number;
}

export function requestQuestion(
  request: QuestionRequest,
): Promise<ResponseEnvelope<QuestionResult>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/questions`,
    ),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      content: request.content,
      generationIdentifier: request.generationIdentifier,
      baseVersion: request.baseVersion,
    },
    guardPayload: isQuestionResult,
    ...optionalSignal(request.signal),
  });
}

// POST /api/rooms/:roomIdentifier/interrupt. The service owns the shared
// boundary; the client never truncates on its own.
export interface InterruptRequest extends RoomScopedRequest {
  generationIdentifier: string;
  baseVersion: number;
}

export function requestInterrupt(
  request: InterruptRequest,
): Promise<ResponseEnvelope<InterruptResult>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/interrupt`,
    ),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      generationIdentifier: request.generationIdentifier,
      baseVersion: request.baseVersion,
    },
    guardPayload: isInterruptResult,
    ...optionalSignal(request.signal),
  });
}

// POST /api/rooms/:roomIdentifier/edits. The service adjudicates the edit and
// assigns the new version; the client never merges. The edit identifier is the
// idempotency key, so a repeated request reports the first outcome instead of
// applying the edit twice.
export interface EditRequest extends RoomScopedRequest {
  baseVersion: number;
  targetRecordIdentifier: string;
  content: string;
  editIdentifier: string;
}

export function requestEdit(
  request: EditRequest,
): Promise<ResponseEnvelope<EditResult>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/edits`,
    ),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      baseVersion: request.baseVersion,
      targetRecordIdentifier: request.targetRecordIdentifier,
      content: request.content,
      editIdentifier: request.editIdentifier,
    },
    guardPayload: isEditResult,
    ...optionalSignal(request.signal),
  });
}

// Type-only re-export keeps the page imports short without leaking internals.
export type {
  EditResult,
  HealthResult,
  HeartbeatResult,
  InterruptResult,
  MemberView,
  QuestionResult,
  RoomCreationResult,
  RoomJoinResult,
  RoomSnapshot,
};
