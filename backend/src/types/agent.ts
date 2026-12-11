import type { MessageStatus, SenderKind } from "@/types/message.js";

// Agent configuration owned by a single user. Agents are soft-deleted so that
// historical messages keep pointing at a row that still carries their name.
export interface AgentRow {
  agent_id: string;
  owner_user_id: string;
  name: string;
  persona: string;
  reply_frequency: number;
  created_at: string;
  destroyed_at: string | null;
}

export interface AgentView {
  agentId: string;
  name: string;
  persona: string;
  replyFrequency: number;
  ownerUserId: string;
  createdAt: string;
}

export interface AgentListResult {
  agents: AgentView[];
}

export interface AgentCreationResult {
  agent: AgentView;
}

export interface AgentDetailResult {
  agent: AgentView;
}

export interface AgentDestructionResult {
  destroyed: boolean;
}

// A private user-to-agent conversation. The channel key is (agentId, userId),
// so each owner keeps an independent history with each of their agents.
export interface AgentMessageRow {
  id: string;
  agent_id: string;
  user_id: string;
  sequence: number;
  sender_kind: SenderKind;
  sender_user_id: string | null;
  content: string;
  status: MessageStatus;
  client_message_identifier: string | null;
  created_at: string;
}

export interface AgentMessageView {
  id: string;
  agentId: string;
  sequence: number;
  senderKind: SenderKind;
  senderUserId: string | null;
  senderAgentId: string;
  senderDisplayName: string | null;
  content: string;
  status: MessageStatus;
  createdAt: string;
}

export interface AgentMessageListResult {
  messages: AgentMessageView[];
}

export interface AgentMessageCreationResult {
  message: AgentMessageView;
  duplicate: boolean;
}

export interface AgentTypingEvent {
  agentId: string;
  active: boolean;
}
