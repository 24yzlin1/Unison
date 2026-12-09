import { createHash, randomUUID } from "node:crypto";
import { ErrorCode } from "@/types/common.js";

export class BusinessError extends Error {
  public readonly code: number;

  public constructor(code: number, message: string) {
    super(message);
    this.name = "BusinessError";
    this.code = code;
  }
}

export function invalidRequest(message: string): BusinessError {
  return new BusinessError(ErrorCode.InvalidRequest, message);
}

export function unauthorized(message: string): BusinessError {
  return new BusinessError(ErrorCode.Unauthorized, message);
}

export function forbidden(message: string): BusinessError {
  return new BusinessError(ErrorCode.Forbidden, message);
}

export function notFound(message: string): BusinessError {
  return new BusinessError(ErrorCode.NotFound, message);
}

export function conflict(message: string): BusinessError {
  return new BusinessError(ErrorCode.Conflict, message);
}

export function nowIsoString(): string {
  return new Date().toISOString();
}

export function generateIdentifier(): string {
  return randomUUID();
}

export function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
