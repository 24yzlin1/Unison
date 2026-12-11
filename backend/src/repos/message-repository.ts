import type { DatabaseConnection } from "@/repos/database.js";
import type { MessageRow, MessageViewRow } from "@/types/message.js";

const MESSAGE_SELECT: string = `
  SELECT messages.id, messages.room_id, messages.sequence, messages.sender_kind,
         messages.sender_user_id, messages.sender_agent_id, messages.content,
         messages.status, messages.client_message_identifier, messages.created_at,
         COALESCE(users.display_name, agents.name) AS sender_display_name
  FROM messages
  LEFT JOIN users ON users.id = messages.sender_user_id
  LEFT JOIN agents ON agents.agent_id = messages.sender_agent_id
`;

export function readLatestSequence(
  connection: DatabaseConnection,
  roomId: string,
): number {
  const row = connection
    .prepare(
      "SELECT COALESCE(MAX(sequence), 0) AS latest_sequence FROM messages WHERE room_id = ?",
    )
    .get(roomId) as { latest_sequence: number } | undefined;
  return row?.latest_sequence ?? 0;
}

export function insertMessage(
  connection: DatabaseConnection,
  message: MessageRow,
): void {
  connection
    .prepare(
      `INSERT INTO messages (id, room_id, sequence, sender_kind, sender_user_id, sender_agent_id, content, status, client_message_identifier, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.id,
      message.room_id,
      message.sequence,
      message.sender_kind,
      message.sender_user_id,
      message.sender_agent_id,
      message.content,
      message.status,
      message.client_message_identifier,
      message.created_at,
    );
}

export function findMessageByClientIdentifier(
  connection: DatabaseConnection,
  roomId: string,
  userId: string,
  clientMessageIdentifier: string,
): MessageViewRow | null {
  const row = connection
    .prepare(
      `${MESSAGE_SELECT}
       WHERE messages.room_id = ? AND messages.sender_user_id = ? AND messages.client_message_identifier = ?`,
    )
    .get(roomId, userId, clientMessageIdentifier) as MessageViewRow | undefined;
  return row ?? null;
}

export function listMessagesAfterSequence(
  connection: DatabaseConnection,
  roomId: string,
  afterSequence: number,
  limit: number,
): MessageViewRow[] {
  return connection
    .prepare(
      `${MESSAGE_SELECT} WHERE messages.room_id = ? AND messages.sequence > ? ORDER BY messages.sequence ASC LIMIT ?`,
    )
    .all(roomId, afterSequence, limit) as MessageViewRow[];
}

export function listRecentMessageViews(
  connection: DatabaseConnection,
  roomId: string,
  limit: number,
): MessageViewRow[] {
  const rows = connection
    .prepare(
      `${MESSAGE_SELECT} WHERE messages.room_id = ? ORDER BY messages.sequence DESC LIMIT ?`,
    )
    .all(roomId, limit) as MessageViewRow[];
  return rows.reverse();
}

export function listAllMessageViews(
  connection: DatabaseConnection,
  roomId: string,
): MessageViewRow[] {
  return connection
    .prepare(
      `${MESSAGE_SELECT} WHERE messages.room_id = ? ORDER BY messages.sequence ASC`,
    )
    .all(roomId) as MessageViewRow[];
}

export function readLatestMessage(
  connection: DatabaseConnection,
  roomId: string,
): MessageViewRow | null {
  const row = connection
    .prepare(
      `${MESSAGE_SELECT} WHERE messages.room_id = ? ORDER BY messages.sequence DESC LIMIT 1`,
    )
    .get(roomId) as MessageViewRow | undefined;
  return row ?? null;
}

export function countHumanMessages(
  connection: DatabaseConnection,
  roomId: string,
): number {
  const row = connection
    .prepare(
      "SELECT COUNT(*) AS message_count FROM messages WHERE room_id = ? AND sender_kind = 'user'",
    )
    .get(roomId) as { message_count: number } | undefined;
  return row?.message_count ?? 0;
}

export function listPromptMessages(
  connection: DatabaseConnection,
  roomId: string,
  limit: number,
): MessageViewRow[] {
  const rows = connection
    .prepare(
      `${MESSAGE_SELECT}
       WHERE messages.room_id = ? AND messages.status = 'complete'
       ORDER BY messages.sequence DESC LIMIT ?`,
    )
    .all(roomId, limit) as MessageViewRow[];
  return rows.reverse();
}
