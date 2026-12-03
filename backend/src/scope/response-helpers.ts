// Response and validation helpers shared by the generation and edit routes.
// They live here instead of scope/common.ts so both modules stay self-contained; a merge
// may fold them into the shared helpers later.

import type { Response } from "express";
import { BusinessError } from "@/core/common.js";
import { ErrorCode, type ResponseEnvelope } from "@/types/common.js";

// A few conflict branches carry the smallest context a client needs to recover.
// They still use HTTP 200; only the top-level code reports the conflict.
export function wrapConflictWithPayload<TPayload>(response: Response, message: string, payload: TPayload): void {
  const envelope: ResponseEnvelope<TPayload> = { code: ErrorCode.Conflict, message, payload };
  response.status(200).json(envelope);
}

export function parseNumberField(source: unknown, fieldName: string): number {
  if (typeof source !== "object" || source === null) {
    throw new BusinessError(ErrorCode.InvalidRequest, `The ${fieldName} field is missing.`);
  }
  const record = source as Record<string, unknown>;
  const value = record[fieldName];
  if (value === undefined) throw new BusinessError(ErrorCode.InvalidRequest, `The ${fieldName} field is missing.`);
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new BusinessError(ErrorCode.InvalidRequest, `The ${fieldName} field is invalid.`);
  }
  return value;
}
