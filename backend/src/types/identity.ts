// One row in the users table. device_secret_hash and token_hash are SHA-256
// digests; the raw values never reach the database.
export interface UserRow {
  id: string;
  display_name: string;
  device_secret_hash: string;
  token_hash: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  destroyed_at: string | null;
}

export interface UserView {
  userId: string;
  displayName: string;
  createdAt: string;
  expiresAt: string;
}

// The raw session token is returned once to the router so it can be written
// into the httpOnly cookie. It is never part of a JSON response body.
export interface IdentitySession {
  user: UserView;
  token: string;
}

export interface DestroyIdentityResult {
  destroyed: boolean;
}
