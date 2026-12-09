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

export interface MessageView {
  id: string;
  roomId: string;
  sequence: number;
  senderKind: MessageSenderKind;
  senderUserId: string | null;
  senderDisplayName: string | null;
  content: string;
  status: MessageStatus;
  createdAt: string;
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

export interface RoomMemberView {
  userId: string;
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
  userId: string;
}

export interface RoomDestroyedEvent {
  roomId: string;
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
