import type { NextFunction, Request, Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import {
  findUserByTokenHash,
  updateUserActivity,
} from "@/repos/identity-repository.js";
import {
  BusinessError,
  hashValue,
  nowIsoString,
  unauthorized,
} from "@/core/common.js";
import { ErrorCode, type ResponseEnvelope } from "@/types/common.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type { UserRow } from "@/types/identity.js";

export const SESSION_COOKIE_NAME: string = "unison_session";

export function wrapSuccess<TPayload>(
  response: Response,
  payload: TPayload,
): void {
  const envelope: ResponseEnvelope<TPayload> = {
    code: ErrorCode.Success,
    message: "Success.",
    payload,
  };
  response.status(200).json(envelope);
}

export function wrapFailure(
  response: Response,
  code: number,
  message: string,
): void {
  const envelope: ResponseEnvelope<null> = { code, message, payload: null };
  response.status(200).json(envelope);
}

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (response.headersSent) {
    response.end();
    return;
  }
  if (error instanceof BusinessError) {
    wrapFailure(response, error.code, error.message);
    return;
  }
  process.stderr.write(`Unexpected error: ${String(error)}\n`);
  wrapFailure(
    response,
    ErrorCode.InternalError,
    "The request could not be processed.",
  );
}

export function parseStringField(source: unknown, fieldName: string): string {
  if (typeof source !== "object" || source === null) {
    throw new BusinessError(
      ErrorCode.InvalidRequest,
      `The ${fieldName} field is missing.`,
    );
  }
  const record = source as Record<string, unknown>;
  const value = record[fieldName];
  if (typeof value !== "string") {
    throw new BusinessError(
      ErrorCode.InvalidRequest,
      `The ${fieldName} field is missing.`,
    );
  }
  return value;
}

export function parseOptionalStringField(
  source: unknown,
  fieldName: string,
): string | undefined {
  if (typeof source !== "object" || source === null) {
    return undefined;
  }
  const record = source as Record<string, unknown>;
  const value = record[fieldName];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new BusinessError(
      ErrorCode.InvalidRequest,
      `The ${fieldName} field is invalid.`,
    );
  }
  return value;
}

export function parseNumberQuery(
  request: Request,
  fieldName: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const value: unknown = request.query[fieldName];
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "string") {
    throw new BusinessError(
      ErrorCode.InvalidRequest,
      `The ${fieldName} query parameter is invalid.`,
    );
  }
  const parsed: number = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new BusinessError(
      ErrorCode.InvalidRequest,
      `The ${fieldName} query parameter must be between ${minimum} and ${maximum}.`,
    );
  }
  return parsed;
}

export function readCookie(
  request: Request,
  cookieName: string,
): string | null {
  const header: string | undefined = request.header("cookie");
  if (header === undefined) {
    return null;
  }
  for (const part of header.split(";")) {
    const trimmedPart: string = part.trim();
    const separatorIndex: number = trimmedPart.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const key: string = trimmedPart.slice(0, separatorIndex);
    if (key !== cookieName) {
      continue;
    }
    const rawValue: string = trimmedPart.slice(separatorIndex + 1);
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

export function writeSessionCookie(
  response: Response,
  token: string,
  maximumAgeMilliseconds: number,
): void {
  response.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: maximumAgeMilliseconds,
  });
}

export function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
}

// Resolving the session also extends it: every authenticated request pushes the
// expiry forward by the configured identity lifetime.
export function requireUser(
  connection: DatabaseConnection,
  configuration: ApplicationConfiguration,
  request: Request,
): UserRow {
  const token: string | null = readCookie(request, SESSION_COOKIE_NAME);
  if (token === null || token.length === 0) {
    throw unauthorized("The session is missing or has expired.");
  }
  const user: UserRow | null = findUserByTokenHash(
    connection,
    hashValue(token),
  );
  if (user === null || user.destroyed_at !== null) {
    throw unauthorized("The session is missing or has expired.");
  }
  const currentTime: string = nowIsoString();
  if (user.expires_at <= currentTime) {
    throw unauthorized("The session has expired.");
  }
  const expiresAt: string = new Date(
    Date.now() + configuration.identityTimeToLiveMilliseconds,
  ).toISOString();
  updateUserActivity(connection, user.id, currentTime, expiresAt);
  return { ...user, last_seen_at: currentTime, expires_at: expiresAt };
}
