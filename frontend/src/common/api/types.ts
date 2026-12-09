// Shared API types.

export interface UserView {
  userId: string;
  displayName: string;
  createdAt: string;
  expiresAt: string;
}

export interface IdentityPayload {
  user: UserView;
}

export interface DestroyIdentityPayload {
  destroyed: boolean;
}

// The single error type thrown by the request client. `code` is the business
// code from the envelope, 0 for transport failures and -1 for malformed
// responses.
export class ApiError extends Error {
  public readonly code: number;

  public constructor(code: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}
