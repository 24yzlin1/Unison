// TODO(member B, P2 3.5/3.6): the unified channel renames and extends these
// fields before room, conversation and agent streams share one replay log:
//   - `sequence` becomes `sequenceNumber` (authoritative, partition-wide);
//   - add `clientMessageId`, `inReplyTo`, `traceId` and `pendingPersist`;
//   - keep `clientMessageIdentifier` until the rename is coordinated with the
//     frontend API layer and docs/p2/01_P2接口契约.md.
export type SenderKind = "user" | "ai";
export type MessageStatus = "complete" | "failed";

export interface MessageRow {
  id: string;
  room_id: string;
  sequence: number;
  sender_kind: SenderKind;
  sender_user_id: string | null;
  sender_agent_id: string | null;
  content: string;
  status: MessageStatus;
  client_message_identifier: string | null;
  created_at: string;
}

// A message row joined with the display name of its human sender. AI messages
// have no sender row in the database, so their display name is added when the
// row is converted into a view.
export interface MessageViewRow extends MessageRow {
  sender_display_name: string | null;
}

export interface MessageView {
  id: string;
  roomId: string;
  sequence: number;
  senderKind: SenderKind;
  senderUserId: string | null;
  senderAgentId: string | null;
  senderDisplayName: string | null;
  content: string;
  status: MessageStatus;
  createdAt: string;
}

export interface MessageListResult {
  messages: MessageView[];
}

export interface MessageCreationResult {
  message: MessageView;
  duplicate: boolean;
}

export const ArtificialIntelligenceSenderName: string = "Unison AI";
export const ArtificialIntelligenceFailureMessage: string =
  "The artificial intelligence service is temporarily unavailable.";
