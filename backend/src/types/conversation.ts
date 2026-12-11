import type { MessageStatus, SenderKind } from "@/types/message.js";

// Two-party private conversations. Member columns intentionally carry no foreign
// key so history survives identity expiry; the service invalidates active
// conversations before the account is purged and missing users render as
// deleted participants.
export interface ConversationRow {
  conversation_id: string;
  member_a_id: string;
  member_b_id: string;
  created_at: string;
  invalidated_at: string | null;
}

export interface ConversationMemberView {
  userId: string;
  displayName: string | null;
}

export interface ConversationView {
  conversationId: string;
  participants: ConversationMemberView[];
  createdAt: string;
  invalidatedAt: string | null;
}

export interface ConversationMessageRow {
  id: string;
  conversation_id: string;
  sequence: number;
  sender_kind: SenderKind;
  sender_user_id: string | null;
  content: string;
  status: MessageStatus;
  client_message_identifier: string | null;
  created_at: string;
}

export interface ConversationMessageView {
  id: string;
  conversationId: string;
  sequence: number;
  senderKind: SenderKind;
  senderUserId: string | null;
  senderAgentId: string | null;
  senderDisplayName: string | null;
  content: string;
  status: MessageStatus;
  createdAt: string;
}

export interface ConversationSummary {
  conversation: ConversationView;
  lastMessage: ConversationMessageView | null;
}

export interface ConversationListResult {
  conversations: ConversationSummary[];
}

export interface ConversationCreationResult {
  conversation: ConversationView;
  duplicate: boolean;
}

export interface ConversationDetailResult {
  conversation: ConversationView;
  members: ConversationMemberView[];
  messages: ConversationMessageView[];
}

export interface ConversationLeaveResult {
  left: boolean;
}

export interface ConversationMessageListResult {
  messages: ConversationMessageView[];
}

export interface ConversationMessageCreationResult {
  message: ConversationMessageView;
  duplicate: boolean;
}

export interface ConversationInvalidatedEvent {
  conversationId: string;
}
