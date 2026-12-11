import type { DatabaseConnection } from "@/repos/database.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import {
  findMessageByClientIdentifier,
  insertMessage,
  listMessagesAfterSequence,
  readLatestSequence,
} from "@/repos/message-repository.js";
import { requireRoomMembership } from "@/core/room-service.js";
import {
  generateIdentifier,
  invalidRequest,
  nowIsoString,
} from "@/core/common.js";
import { toMessageView } from "@/core/message-mapping.js";
import type { UserRow } from "@/types/identity.js";
import type {
  MessageCreationResult,
  MessageListResult,
  MessageRow,
  MessageStatus,
  MessageView,
  MessageViewRow,
  SenderKind,
} from "@/types/message.js";

const MESSAGE_CONTENT_MAXIMUM_LENGTH: number = 8000;
const CLIENT_MESSAGE_IDENTIFIER_MAXIMUM_LENGTH: number = 128;
const REPLAY_MESSAGE_LIMIT: number = 500;

export interface MessageServiceDependencies {
  connection: DatabaseConnection;
  streamHub: StreamHub;
  onHumanMessageCreated: (roomId: string) => void;
}

export interface MessageService {
  listMessages(
    userId: string,
    roomId: string,
    afterSequence: number,
    limit: number,
  ): MessageListResult;
  listMessagesForReplay(roomId: string, afterSequence: number): MessageView[];
  sendMessage(
    user: UserRow,
    roomId: string,
    contentInput: string,
    clientMessageIdentifierInput: string,
  ): MessageCreationResult;
  createAiMessage(
    roomId: string,
    content: string,
    status: MessageStatus,
    senderAgentId?: string | null,
    senderDisplayName?: string | null,
  ): MessageView | null;
}

// TODO(member B, P2 3.6): make sending log-first:
//   - append the immutable log row, take the authoritative sequenceNumber,
//     broadcast immediately, then materialize read models asynchronously
//     (pendingPersist tracks the latter);
//   - AI/agent replies share the same sequence axis and carry inReplyTo;
//   - dedupe by clientMessageId; delivery dedupe by connectionId + after;
//   - when the database is unavailable, buffer locally and never broadcast
//     without a sequenceNumber.
function insertMessageWithNextSequence(
  connection: DatabaseConnection,
  roomId: string,
  senderKind: SenderKind,
  senderUserId: string | null,
  senderAgentId: string | null,
  content: string,
  status: MessageStatus,
  clientMessageIdentifier: string | null,
): MessageRow {
  const writeMessage = connection.transaction((): MessageRow => {
    const sequence: number = readLatestSequence(connection, roomId) + 1;
    const message: MessageRow = {
      id: generateIdentifier(),
      room_id: roomId,
      sequence,
      sender_kind: senderKind,
      sender_user_id: senderUserId,
      sender_agent_id: senderAgentId,
      content,
      status,
      client_message_identifier: clientMessageIdentifier,
      created_at: nowIsoString(),
    };
    insertMessage(connection, message);
    return message;
  });
  return writeMessage();
}

export function createMessageService(
  dependencies: MessageServiceDependencies,
): MessageService {
  const { connection, streamHub } = dependencies;

  function listMessages(
    userId: string,
    roomId: string,
    afterSequence: number,
    limit: number,
  ): MessageListResult {
    requireRoomMembership(connection, roomId, userId);
    const rows: MessageViewRow[] = listMessagesAfterSequence(
      connection,
      roomId,
      afterSequence,
      limit,
    );
    return { messages: rows.map((row) => toMessageView(row)) };
  }

  function listMessagesForReplay(
    roomId: string,
    afterSequence: number,
  ): MessageView[] {
    return listMessagesAfterSequence(
      connection,
      roomId,
      afterSequence,
      REPLAY_MESSAGE_LIMIT,
    ).map((row) => toMessageView(row));
  }

  function sendMessage(
    user: UserRow,
    roomId: string,
    contentInput: string,
    clientMessageIdentifierInput: string,
  ): MessageCreationResult {
    requireRoomMembership(connection, roomId, user.id);
    const content: string = contentInput.trim();
    if (
      content.length === 0 ||
      content.length > MESSAGE_CONTENT_MAXIMUM_LENGTH
    ) {
      throw invalidRequest(
        `The message content must be between 1 and ${MESSAGE_CONTENT_MAXIMUM_LENGTH} characters.`,
      );
    }
    const clientMessageIdentifier: string = clientMessageIdentifierInput.trim();
    if (
      clientMessageIdentifier.length === 0 ||
      clientMessageIdentifier.length > CLIENT_MESSAGE_IDENTIFIER_MAXIMUM_LENGTH
    ) {
      throw invalidRequest(
        `The client message identifier must be between 1 and ${CLIENT_MESSAGE_IDENTIFIER_MAXIMUM_LENGTH} characters.`,
      );
    }

    const existingMessage: MessageViewRow | null =
      findMessageByClientIdentifier(
        connection,
        roomId,
        user.id,
        clientMessageIdentifier,
      );
    if (existingMessage !== null) {
      return { message: toMessageView(existingMessage), duplicate: true };
    }

    const message: MessageRow = insertMessageWithNextSequence(
      connection,
      roomId,
      "user",
      user.id,
      null,
      content,
      "complete",
      clientMessageIdentifier,
    );
    const view: MessageView = toMessageView({
      ...message,
      sender_display_name: user.display_name,
    });
    streamHub.broadcastMessage(view);
    dependencies.onHumanMessageCreated(roomId);
    return { message: view, duplicate: false };
  }

  function createAiMessage(
    roomId: string,
    content: string,
    status: MessageStatus,
    senderAgentId: string | null = null,
    senderDisplayName: string | null = null,
  ): MessageView | null {
    const room = connection
      .prepare("SELECT id FROM rooms WHERE id = ? AND destroyed_at IS NULL")
      .get(roomId) as { id: string } | undefined;
    if (room === undefined) {
      return null;
    }

    const message: MessageRow = insertMessageWithNextSequence(
      connection,
      roomId,
      "ai",
      null,
      senderAgentId,
      content,
      status,
      null,
    );
    const view: MessageView = toMessageView({
      ...message,
      sender_display_name: senderAgentId === null ? null : senderDisplayName,
    });
    streamHub.broadcastMessage(view);
    return view;
  }

  return { listMessages, listMessagesForReplay, sendMessage, createAiMessage };
}
