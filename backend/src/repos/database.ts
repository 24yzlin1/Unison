import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DatabaseConnection = Database.Database;

// TODO(member B, P2 3.6): schema version 3 (additive, never destructive) must
// add the shared message-channel state:
//   - log columns per channel: sequence_number, client_message_id, in_reply_to,
//     trace_id, pending_persist;
//   - per-member delivery cursors (last_seen_sequence_number, max-merged across
//     devices);
//   - online connection leases (connection_id, user_id, gateway_id, expires_at);
//   - per-room/conversation lease locks (lock_type, holder_gateway_id,
//     expires_at) replacing the in-process generation mutex;
//   - a materialization backlog table for "broadcast but not materialized"
//     reconciliation. No external middleware: SQLite stays the replay source.
// Version 2 introduces the P2 tables (agents, conversations, summaries) and the
// `sender_agent_id` message column. Existing version-1 databases are migrated
// additively; only a database created before version 1 is rebuilt from scratch.
const CURRENT_SCHEMA_VERSION: number = 2;

export function openDatabase(databasePath: string): DatabaseConnection {
  mkdirSync(dirname(databasePath), { recursive: true });
  const connection: DatabaseConnection = new Database(databasePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  connection.pragma("busy_timeout = 15000");
  return connection;
}

function createVersionOneSchema(connection: DatabaseConnection): void {
  connection.exec(`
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
}

function createVersionTwoSchema(connection: DatabaseConnection): void {
  connection.exec(`
    CREATE TABLE agents (
      agent_id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      persona TEXT NOT NULL,
      reply_frequency INTEGER NOT NULL CHECK (reply_frequency BETWEEN 1 AND 100),
      created_at TEXT NOT NULL,
      destroyed_at TEXT
    );

    CREATE TABLE room_agents (
      room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL REFERENCES agents (agent_id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_id, agent_id)
    );

    CREATE TABLE conversations (
      conversation_id TEXT PRIMARY KEY,
      member_a_id TEXT NOT NULL,
      member_b_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      invalidated_at TEXT
    );

    CREATE TABLE conversation_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations (conversation_id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      sender_kind TEXT NOT NULL CHECK (sender_kind IN ('user', 'ai')),
      sender_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('complete', 'failed')),
      client_message_identifier TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (conversation_id, sequence),
      UNIQUE (conversation_id, sender_user_id, client_message_identifier)
    );

    CREATE TABLE agent_messages (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents (agent_id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      sender_kind TEXT NOT NULL CHECK (sender_kind IN ('user', 'ai')),
      sender_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('complete', 'failed')),
      client_message_identifier TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (agent_id, user_id, sequence),
      UNIQUE (agent_id, user_id, sender_user_id, client_message_identifier)
    );

    CREATE TABLE room_summaries (
      room_id TEXT PRIMARY KEY REFERENCES rooms (id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      generated_at TEXT NOT NULL
    );

    CREATE INDEX agents_owner_user_id_index ON agents (owner_user_id);
    CREATE INDEX room_agents_agent_id_index ON room_agents (agent_id);
    CREATE UNIQUE INDEX conversations_active_pair_index
      ON conversations (member_a_id, member_b_id)
      WHERE invalidated_at IS NULL;
    CREATE INDEX conversations_member_a_id_index ON conversations (member_a_id);
    CREATE INDEX conversations_member_b_id_index ON conversations (member_b_id);
    CREATE INDEX conversation_messages_conversation_id_index
      ON conversation_messages (conversation_id);
    CREATE INDEX agent_messages_agent_user_index
      ON agent_messages (agent_id, user_id);

    ALTER TABLE messages ADD COLUMN sender_agent_id TEXT REFERENCES agents (agent_id) ON DELETE SET NULL;
  `);
}

export function initializeSchema(connection: DatabaseConnection): void {
  const installedVersion: number = connection.pragma("user_version", {
    simple: true,
  }) as number;
  if (installedVersion >= CURRENT_SCHEMA_VERSION) {
    return;
  }

  if (installedVersion < 1) {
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
    `);
    createVersionOneSchema(connection);
  }

  if (installedVersion < 2) {
    createVersionTwoSchema(connection);
  }

  connection.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
}
