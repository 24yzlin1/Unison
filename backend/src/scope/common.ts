import type { NextFunction, Request, Response } from "express";
import { BusinessError } from "@/core/common.js";
import { ErrorCode, type ResponseEnvelope } from "@/types/common.js";

export function wrapSuccess<TPayload>(response: Response, payload: TPayload): void {
  const envelope: ResponseEnvelope<TPayload> = { code: ErrorCode.Success, message: "Success.", payload };
  response.status(200).json(envelope);
}

export function wrapFailure(response: Response, code: number, message: string): void {
  const envelope: ResponseEnvelope<null> = { code, message, payload: null };
  response.status(200).json(envelope);
}

export function errorHandler(error: unknown, _request: Request, response: Response, _next: NextFunction): void {
  if (error instanceof BusinessError) { wrapFailure(response, error.code, error.message); return; }
  process.stderr.write(`Unexpected error: ${String(error)}\n`);
  wrapFailure(response, ErrorCode.InvalidRequest, "The request could not be processed.");
}

export function requireHeaderEndpoint(request: Request): string {
  const raw = request.header("X-Endpoint-Identifier");
  const identifier = raw === undefined ? "" : raw.trim();
  if (identifier.length === 0) throw new BusinessError(ErrorCode.Unauthorized, "The endpoint identity is missing or has expired.");
  return identifier;
}

export function parseStringField(source: unknown, fieldName: string): string {
  if (typeof source !== "object" || source === null) throw new BusinessError(ErrorCode.InvalidRequest, `The ${fieldName} field is missing.`);
  const record = source as Record<string, unknown>;
  const value = record[fieldName];
  if (typeof value !== "string") throw new BusinessError(ErrorCode.InvalidRequest, `The ${fieldName} field is missing.`);
  return value;
}