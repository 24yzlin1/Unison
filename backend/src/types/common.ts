export interface ResponseEnvelope<TPayload> {
  code: number;
  message: string;
  payload: TPayload;
}

export interface Page<TItem> {
  items: TItem[];
  total: number;
  page: number;
  pageSize: number;
}

export const ErrorCode = {
  Success: 200,
  InvalidRequest: 400,
  Unauthorized: 401,
  NotFound: 404,
  Conflict: 409,
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];