// Unified REST request client.
//
// Branch order is fixed:
//   1. Transport failure / timeout  → ApiError(0, network message)
//   2. Response is not JSON         → ApiError(-1, malformed message)
//   3. Missing code / message       → same as above
//   4. code === 200                 → return the payload
//   5. Any other business code      → surface the backend message, fall back
//                                     by code when the message is empty
//
// HTTP status is never read: every endpoint answers HTTP 200 and carries the
// business result in the envelope. The session cookie is sent with
// `credentials: "include"`; no page or store sets headers itself.
import { RESPONSE_CODE_SUCCESS } from "./error-codes";
import {
  MALFORMED_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  resolveMessage,
} from "./messages";
import { ApiError } from "./types";
import type { ResponseEnvelope } from "./response-envelope";

const DEFAULT_TIMEOUT_MILLISECONDS = 10000;

const BASE_URL = normalizeBase(import.meta.env.VITE_API_BASE ?? "/api");

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  method?: HttpMethod;
  /** Serialized only when provided; ignored for GET. */
  body?: unknown;
  /** Caller-owned cancellation signal, chained with the timeout signal. */
  signal?: AbortSignal;
  /** Defaults to 10 seconds. */
  timeoutMs?: number;
}

function normalizeBase(value: string): string {
  const trimmed = value.replace(/\/+$/, "");
  return trimmed.length === 0 ? "/api" : trimmed;
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

// Absolute or proxy-relative URL for callers that cannot use the JSON client,
// such as the server-sent event connection.
export function resolveApiUrl(path: string): string {
  return `${BASE_URL}${normalizePath(path)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEnvelopeShape(value: unknown): value is ResponseEnvelope<unknown> {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value["code"] === "number" && typeof value["message"] === "string"
  );
}

function unwrap<TPayload>(text: string): TPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(-1, MALFORMED_RESPONSE_MESSAGE);
  }

  if (!isEnvelopeShape(parsed)) {
    throw new ApiError(-1, MALFORMED_RESPONSE_MESSAGE);
  }

  if (parsed.code === RESPONSE_CODE_SUCCESS) {
    return parsed.payload as TPayload;
  }

  throw new ApiError(parsed.code, resolveMessage(parsed.code, parsed.message));
}

export async function request<TPayload>(
  path: string,
  options: RequestOptions = {},
): Promise<TPayload> {
  const method = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MILLISECONDS;
  const target = normalizePath(path);

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const onAbort = (): void => {
    controller.abort();
  };

  if (options.signal !== undefined) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onAbort);
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET" && options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const requestInit: RequestInit = {
      method,
      headers,
      credentials: "include",
      signal: controller.signal,
    };
    if (method !== "GET" && options.body !== undefined) {
      requestInit.body = JSON.stringify(options.body);
    }
    const response = await fetch(`${BASE_URL}${target}`, requestInit);

    const text = await response.text();
    return unwrap<TPayload>(text);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  } finally {
    clearTimeout(timer);
    if (options.signal !== undefined) {
      options.signal.removeEventListener("abort", onAbort);
    }
  }
}
