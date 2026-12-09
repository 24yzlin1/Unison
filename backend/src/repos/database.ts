import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DatabaseConnection = Database.Database;

// Bumping this value rebuilds the local database. The group chat product has no
// migration path from the previous version-arbitration schema, so the rewrite
// starts from a clean file layout instead of carrying dead tables forward.
const CURRENT_SCHEMA_VERSION: number = 1;

export function openDatabase(databasePath: string): DatabaseConnection {
  mkdirSync(dirname(databasePath), { recursive: true });
  const connection: DatabaseConnection = new Database(databasePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  connection.pragma("busy_timeout = 15000");
  return connection;
}

export function initializeSchema(connection: DatabaseConnection): void {
  const installedVersion: number = connection.pragma("user_version", {
    simple: true,
  }) as number;
  if (installedVersion >= CURRENT_SCHEMA_VERSION) return;

  connection.exec(`
    DROP TABLE IF EXISTS messages;
    DROP TABLE IF EXISTS room_members;
    DROP TABLE IF EXISTS rooms;
    DROP TABLE IF EXISTS counters;
    DROP TABLE IF EXISTS users;

    DROP TABLE IF EXISTS generation_tasks;
    DROP TABLE IF EXISTS instance_heartbeats;
    DROP TABLE IF EXISTS stream_chunks;
    DROP TABLE IF EXISTS version_log;
    DROP TABLE IF EXISTS records;
    DROP TABLE IF EXISTS endpoints;

    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      device_secret_hash TEXT NOT NULL UNIQUE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      destroyed_at TEXT
    );

    CREATE TABLE counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    CREATE TABLE rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      destroyed_at TEXT
    );

    CREATE TABLE room_members (
      room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE messages (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      sender_kind TEXT NOT NULL CHECK (sender_kind IN ('user', 'ai')),
      sender_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('complete', 'failed')),
      client_message_identifier TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (room_id, sequence),
      UNIQUE (room_id, sender_user_id, client_message_identifier)
    );

    CREATE INDEX users_expires_at_index ON users (expires_at);
    CREATE INDEX rooms_owner_user_id_index ON rooms (owner_user_id);
    CREATE INDEX room_members_user_id_index ON room_members (user_id);
    CREATE INDEX messages_room_id_index ON messages (room_id);
  `);

  connection.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
}
