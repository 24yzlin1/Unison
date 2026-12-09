// Shared response types for every JSON endpoint.
export interface ResponseEnvelope<TPayload> {
  code: number;
  message: string;
  payload: TPayload | null;
}

export const ErrorCode = {
  Success: 200,
  InvalidRequest: 400,
  Unauthorized: 401,
  Forbidden: 403,
  NotFound: 404,
  Conflict: 409,
  TooManyRequests: 429,
  InternalError: 500,
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];
