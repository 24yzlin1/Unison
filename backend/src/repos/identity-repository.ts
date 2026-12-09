import type { DatabaseConnection } from "@/repos/database.js";
import type { UserRow } from "@/types/identity.js";

const USER_COLUMNS: string = `
  id, display_name, device_secret_hash, token_hash, created_at, last_seen_at, expires_at, destroyed_at
`;

export function findUserByDeviceSecretHash(
  connection: DatabaseConnection,
  deviceSecretHash: string,
): UserRow | null {
  const row = connection
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE device_secret_hash = ?`)
    .get(deviceSecretHash) as UserRow | undefined;
  return row ?? null;
}

export function findUserByTokenHash(
  connection: DatabaseConnection,
  tokenHash: string,
): UserRow | null {
  const row = connection
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE token_hash = ?`)
    .get(tokenHash) as UserRow | undefined;
  return row ?? null;
}

export function insertUser(
  connection: DatabaseConnection,
  user: UserRow,
): void {
  connection
    .prepare(
      `INSERT INTO users (id, display_name, device_secret_hash, token_hash, created_at, last_seen_at, expires_at, destroyed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      user.id,
      user.display_name,
      user.device_secret_hash,
      user.token_hash,
      user.created_at,
      user.last_seen_at,
      user.expires_at,
      user.destroyed_at,
    );
}

export function updateUserActivity(
  connection: DatabaseConnection,
  userId: string,
  lastSeenAt: string,
  expiresAt: string,
): void {
  connection
    .prepare("UPDATE users SET last_seen_at = ?, expires_at = ? WHERE id = ?")
    .run(lastSeenAt, expiresAt, userId);
}

export function updateUserToken(
  connection: DatabaseConnection,
  userId: string,
  tokenHash: string,
  lastSeenAt: string,
  expiresAt: string,
): void {
  connection
    .prepare(
      "UPDATE users SET token_hash = ?, last_seen_at = ?, expires_at = ? WHERE id = ?",
    )
    .run(tokenHash, lastSeenAt, expiresAt, userId);
}

export function updateUserDisplayName(
  connection: DatabaseConnection,
  userId: string,
  displayName: string,
  lastSeenAt: string,
): void {
  connection
    .prepare("UPDATE users SET display_name = ?, last_seen_at = ? WHERE id = ?")
    .run(displayName, lastSeenAt, userId);
}

export function deleteUser(
  connection: DatabaseConnection,
  userId: string,
): void {
  connection.prepare("DELETE FROM users WHERE id = ?").run(userId);
}

export function listExpiredUsers(
  connection: DatabaseConnection,
  currentTime: string,
): UserRow[] {
  return connection
    .prepare(
      `SELECT ${USER_COLUMNS} FROM users WHERE destroyed_at IS NULL AND expires_at <= ? ORDER BY expires_at ASC`,
    )
    .all(currentTime) as UserRow[];
}
