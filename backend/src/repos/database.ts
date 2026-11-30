import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DatabaseConnection = Database.Database;

export function openDatabase(databasePath: string): DatabaseConnection {
  mkdirSync(dirname(databasePath), { recursive: true });
  const connection: DatabaseConnection = new Database(databasePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  connection.pragma("busy_timeout = 15000");
  return connection;
}

export function initializeSchema(connection: DatabaseConnection): void {
  connection.exec(`
    CREATE TABLE IF NOT EXISTS rooms (identifier TEXT PRIMARY KEY, current_version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS endpoints (identifier TEXT PRIMARY KEY, display_name TEXT NOT NULL, room_identifier TEXT NOT NULL, online INTEGER NOT NULL DEFAULT 1, attached_instance_identifier TEXT NOT NULL, last_heartbeat_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS records (identifier TEXT PRIMARY KEY, room_identifier TEXT NOT NULL, version INTEGER NOT NULL, kind TEXT NOT NULL, author_endpoint_identifier TEXT NOT NULL, display_name TEXT NOT NULL, content TEXT NOT NULL, generation_identifier TEXT, boundary INTEGER NOT NULL, issued_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS version_log (room_identifier TEXT NOT NULL, version INTEGER NOT NULL, frame_kind TEXT NOT NULL, payload_reference TEXT, issued_at TEXT NOT NULL, PRIMARY KEY (room_identifier, version));
    CREATE TABLE IF NOT EXISTS stream_chunks (generation_identifier TEXT NOT NULL, room_identifier TEXT NOT NULL, sequence_number INTEGER NOT NULL, content TEXT NOT NULL, issued_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS generation_tasks (identifier TEXT PRIMARY KEY, room_identifier TEXT NOT NULL, holder_instance_identifier TEXT NOT NULL, status TEXT NOT NULL, base_version INTEGER NOT NULL, last_heartbeat_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS instance_heartbeats (instance_identifier TEXT PRIMARY KEY, last_heartbeat_at TEXT NOT NULL);

    CREATE UNIQUE INDEX IF NOT EXISTS version_log_room_version_unique ON version_log (room_identifier, version);
    CREATE UNIQUE INDEX IF NOT EXISTS records_room_version_unique ON records (room_identifier, version);
    CREATE UNIQUE INDEX IF NOT EXISTS generation_tasks_in_progress_unique ON generation_tasks (room_identifier) WHERE status = 'in_progress';
    CREATE UNIQUE INDEX IF NOT EXISTS endpoints_identifier_unique ON endpoints (identifier);
    CREATE INDEX IF NOT EXISTS stream_chunks_generation_index ON stream_chunks (generation_identifier, sequence_number);
  `);
}