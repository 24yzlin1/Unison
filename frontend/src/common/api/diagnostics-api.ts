// Typed, guarded clients for the diagnostics endpoints owned by F3: the room
// status readings, the echo round-trip probe, the generation state, the fault
// injection actions and the runtime stream mode switch. Every function sends
// the endpoint identity header and returns the response envelope untouched, so
// callers decide on the top-level code only.

import { buildApiUrl, type RoomScopedRequest } from "@/common/api/room-api";
import type { ResponseEnvelope } from "@/common/api/response-envelope";
import {
  isGenerationView,
  isStatusView,
  type GenerationView,
  type StatusView,
  type StreamMode,
} from "@/common/api/room-contract";
import { requestEnvelope } from "@/common/api/rest-client";

export type FaultAction =
  "stop-instance" | "endpoint-offline" | "raise-concurrency" | "inject-latency";

export interface EchoResult {
  clientNonce: string;
  serverReceivedAt: string;
  serverSentAt: string;
}

export interface FaultResult {
  action: string;
  applied: boolean;
  affectedInstanceIdentifier: string | null;
  affectedEndpointIdentifier: string | null;
}

export interface StreamModeResult {
  streamMode: StreamMode;
  previousStreamMode: StreamMode;
}

type UnknownRecord = Record<string, unknown>;

function isUnknownRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isStreamModeValue(value: unknown): value is StreamMode {
  return value === "live" || value === "mock";
}

export function isEchoResult(value: unknown): value is EchoResult {
  if (!isUnknownRecord(value)) {
    return false;
  }
  return (
    isString(value["clientNonce"]) &&
    isString(value["serverReceivedAt"]) &&
    isString(value["serverSentAt"])
  );
}

export function isFaultResult(value: unknown): value is FaultResult {
  if (!isUnknownRecord(value)) {
    return false;
  }
  return (
    isString(value["action"]) &&
    isBoolean(value["applied"]) &&
    isNullableString(value["affectedInstanceIdentifier"]) &&
    isNullableString(value["affectedEndpointIdentifier"])
  );
}

export function isStreamModeResult(value: unknown): value is StreamModeResult {
  if (!isUnknownRecord(value)) {
    return false;
  }
  return (
    isStreamModeValue(value["streamMode"]) &&
    isStreamModeValue(value["previousStreamMode"])
  );
}

// A successful generation query may carry no task at all. The empty answer is
// part of the contract, not a missing payload.
export function isNullableGenerationView(
  value: unknown,
): value is GenerationView | null {
  return value === null || isGenerationView(value);
}

function optionalSignal(signal: AbortSignal | undefined): {
  signal?: AbortSignal;
} {
  return signal === undefined ? {} : { signal };
}

// GET /api/rooms/:roomIdentifier/status
export function requestRoomStatus(
  request: RoomScopedRequest,
): Promise<ResponseEnvelope<StatusView>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/status`,
    ),
    method: "GET",
    endpointIdentifier: request.endpointIdentifier,
    guardPayload: isStatusView,
    ...optionalSignal(request.signal),
  });
}

export interface EchoRequest extends RoomScopedRequest {
  clientNonce: string;
}

// POST /api/rooms/:roomIdentifier/echo
export function requestEcho(
  request: EchoRequest,
): Promise<ResponseEnvelope<EchoResult>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/echo`,
    ),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      clientNonce: request.clientNonce,
    },
    guardPayload: isEchoResult,
    ...optionalSignal(request.signal),
  });
}

// GET /api/rooms/:roomIdentifier/generation
export function requestGeneration(
  request: RoomScopedRequest,
): Promise<ResponseEnvelope<GenerationView | null>> {
  return requestEnvelope({
    url: buildApiUrl(
      request.instanceBaseUrl,
      `/api/rooms/${encodeURIComponent(request.roomIdentifier)}/generation`,
    ),
    method: "GET",
    endpointIdentifier: request.endpointIdentifier,
    guardPayload: isNullableGenerationView,
    ...optionalSignal(request.signal),
  });
}

// The demo and fault endpoints are instance scoped, so they take an instance
// base URL directly instead of a room scoped request.
export interface FaultRequest {
  instanceBaseUrl: string;
  endpointIdentifier: string;
  action: FaultAction;
  targetInstanceIdentifier: string | null;
  targetEndpointIdentifier: string | null;
  concurrentRoomCount: number | null;
  latencyMilliseconds: number | null;
  signal?: AbortSignal;
}

// POST /api/faults/:action
export function requestFault(
  request: FaultRequest,
): Promise<ResponseEnvelope<FaultResult>> {
  return requestEnvelope({
    url: buildApiUrl(request.instanceBaseUrl, `/api/faults/${request.action}`),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      targetInstanceIdentifier: request.targetInstanceIdentifier,
      targetEndpointIdentifier: request.targetEndpointIdentifier,
      concurrentRoomCount: request.concurrentRoomCount,
      latencyMilliseconds: request.latencyMilliseconds,
    },
    guardPayload: isFaultResult,
    ...optionalSignal(request.signal),
  });
}

export interface StreamModeRequest {
  instanceBaseUrl: string;
  endpointIdentifier: string;
  streamMode: StreamMode;
  signal?: AbortSignal;
}

// POST /api/demo/stream-mode
export function requestStreamMode(
  request: StreamModeRequest,
): Promise<ResponseEnvelope<StreamModeResult>> {
  return requestEnvelope({
    url: buildApiUrl(request.instanceBaseUrl, "/api/demo/stream-mode"),
    method: "POST",
    endpointIdentifier: request.endpointIdentifier,
    body: {
      streamMode: request.streamMode,
    },
    guardPayload: isStreamModeResult,
    ...optionalSignal(request.signal),
  });
}
