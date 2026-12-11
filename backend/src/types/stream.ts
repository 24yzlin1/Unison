import type { RoomMemberKind, RoomMemberView } from "@/types/room.js";

export type StreamEventName =
  | "message-created"
  | "ai-typing"
  | "member-joined"
  | "member-left"
  | "room-destroyed";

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
