import type { MessageView, MessageViewRow } from "@/types/message.js";
import { ArtificialIntelligenceSenderName } from "@/types/message.js";

export function toMessageView(row: MessageViewRow): MessageView {
  return {
    id: row.id,
    roomId: row.room_id,
    sequence: row.sequence,
    senderKind: row.sender_kind,
    senderUserId: row.sender_user_id,
    senderAgentId: row.sender_agent_id,
    senderDisplayName:
      row.sender_kind === "ai"
        ? (row.sender_display_name ?? ArtificialIntelligenceSenderName)
        : row.sender_display_name,
    content: row.content,
    status: row.status,
    createdAt: row.created_at,
  };
}
