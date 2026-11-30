import { ErrorCode } from "@/types/common.js";

export class BusinessError extends Error {
  public readonly code: number;
  public constructor(code: number, message: string) {
    super(message);
    this.name = "BusinessError";
    this.code = code;
  }
}

export function invalidRequest(message: string): BusinessError { return new BusinessError(ErrorCode.InvalidRequest, message); }
export function unauthorized(message: string): BusinessError { return new BusinessError(ErrorCode.Unauthorized, message); }
export function notFound(message: string): BusinessError { return new BusinessError(ErrorCode.NotFound, message); }
export function conflict(message: string): BusinessError { return new BusinessError(ErrorCode.Conflict, message); }

export function nowIsoString(): string { return new Date().toISOString(); }

export function generateIdentifier(prefix: string): string {
  const randomPart: string = Math.random().toString(36).slice(2, 8).toUpperCase();
  const timePart: string = Date.now().toString(36).toUpperCase();
  return `${prefix}-${timePart}${randomPart}`;
}