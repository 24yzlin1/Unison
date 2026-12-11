// Shared API types.

export interface UserView {
  userId: string;
  displayName: string;
  createdAt: string;
  expiresAt: string;
}

export interface IdentityPayload {
  user: UserView;
}

export interface DestroyIdentityPayload {
  destroyed: boolean;
}

export type MessageSenderKind = "user" | "ai";
export type MessageStatus = "complete" | "failed";

// TODO(member B/D, P2 3.5/3.6): align these views with the unified channel:
// rename sequence -> sequenceNumber, add clientMessageId, inReplyTo, traceId
// and pendingPersist; add lastSequenceNumber / unreadCount to room and
// conversation summaries, plus the cursor payload for the PUT endpoints.
// The fields every chat surface shares. Room, conversation and agent message
// views extend it with the identifier of their own channel.
export interface ChatMessageView {
  id: string;
  sequence: number;
  senderKind: MessageSenderKind;
  senderUserId: string | null;
  senderAgentId: string | null;
  senderDisplayName: string | null;
  content: string;
  status: MessageStatus;
  createdAt: string;
}

export interface MessageView extends ChatMessageView {
  roomId: string;
}

export interface ConversationMessageView extends ChatMessageView {
  conversationId: string;
}

export interface AgentMessageView extends ChatMessageView {
  agentId: string;
}

export interface RoomView {
  id: string;
  name: string;
  ownerUserId: string;
  createdAt: string;
  destroyedAt: string | null;
  memberCount: number;
  isOwner: boolean;
}

export type RoomMemberKind = "user" | "agent";

// Members are unified across human users and agents. `memberId` is a user id
// when `memberKind` is "user" and an agent id when it is "agent".
export interface RoomMemberView {
  memberKind: RoomMemberKind;
  memberId: string;
  displayName: string;
  joinedAt: string;
  isOwner: boolean;
}

export interface RoomSummary {
  room: RoomView;
  lastMessage: MessageView | null;
}

export interface RoomListPayload {
  rooms: RoomSummary[];
}

export interface RoomDetailPayload {
  room: RoomView;
  members: RoomMemberView[];
  messages: MessageView[];
}

export interface RoomCreationPayload {
  room: RoomView;
}

export interface RoomJoinPayload {
  room: RoomView;
}

export interface RoomLeavePayload {
  left: boolean;
}

export interface RoomDestroyPayload {
  destroyed: boolean;
}

export interface RoomMemberAdditionPayload {
  member: RoomMemberView;
  duplicate: boolean;
}

export interface RoomMemberRemovalPayload {
  removed: boolean;
}

export interface RoomSummaryContentView {
  content: string;
  generatedAt: string;
}

export interface RoomSummaryContentPayload {
  summary: RoomSummaryContentView | null;
}

export interface MessageListPayload {
  messages: MessageView[];
}

export interface MessageCreationPayload {
  message: MessageView;
  duplicate: boolean;
}

export interface AiTypingEvent {
  roomId: string;
  active: boolean;
}

export interface MemberJoinedEvent {
  roomId: string;
  member: RoomMemberView;
}

export interface MemberLeftEvent {
  roomId: string;
  memberKind: RoomMemberKind;
  memberId: string;
}

export interface RoomDestroyedEvent {
  roomId: string;
}

// Agents owned by the current user. Deleted agents are soft-deleted on the
// backend and excluded from the list payload.
export interface AgentView {
  agentId: string;
  name: string;
  persona: string;
  replyFrequency: number;
  ownerUserId: string;
  createdAt: string;
}

export interface AgentListPayload {
  agents: AgentView[];
}

export interface AgentCreationPayload {
  agent: AgentView;
}

export interface AgentDetailPayload {
  agent: AgentView;
}

export interface AgentDestructionPayload {
  destroyed: boolean;
}

export interface AgentMessageListPayload {
  messages: AgentMessageView[];
}

export interface AgentMessageCreationPayload {
  message: AgentMessageView;
  duplicate: boolean;
}

export interface AgentTypingEvent {
  agentId: string;
  active: boolean;
}

// Two-party private conversations. A conversation is invalidated when either
// participant leaves; history stays readable and sending is rejected.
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

export interface ConversationSummary {
  conversation: ConversationView;
  lastMessage: ConversationMessageView | null;
}

export interface ConversationListPayload {
  conversations: ConversationSummary[];
}

export interface ConversationCreationPayload {
  conversation: ConversationView;
  duplicate: boolean;
}

export interface ConversationDetailPayload {
  conversation: ConversationView;
  members: ConversationMemberView[];
  messages: ConversationMessageView[];
}

export interface ConversationLeavePayload {
  left: boolean;
}

export interface ConversationMessageListPayload {
  messages: ConversationMessageView[];
}

export interface ConversationMessageCreationPayload {
  message: ConversationMessageView;
  duplicate: boolean;
}

export interface ConversationInvalidatedEvent {
  conversationId: string;
}

// The single error type thrown by the request client. `code` is the business
// code from the envelope, 0 for transport failures and -1 for malformed
// responses.
export class ApiError extends Error {
  public readonly code: number;

  public constructor(code: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}
