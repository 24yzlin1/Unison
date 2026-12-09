import type { MessageView } from "@/types/message.js";

export interface RoomRow {
  id: string;
  name: string;
  owner_user_id: string;
  created_at: string;
  destroyed_at: string | null;
}

export interface RoomMemberRow {
  room_id: string;
  user_id: string;
  joined_at: string;
  last_seen_at: string;
}

// A room joined with the aggregate fields the list endpoint needs.
export interface RoomSummaryRow {
  id: string;
  name: string;
  owner_user_id: string;
  created_at: string;
  destroyed_at: string | null;
  member_count: number;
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

export interface RoomListResult {
  rooms: RoomSummary[];
}

export interface RoomDetailResult {
  room: RoomView;
  members: RoomMemberView[];
  messages: MessageView[];
}

export interface RoomCreationResult {
  room: RoomView;
}

export interface RoomJoinResult {
  room: RoomView;
}

export interface RoomLeaveResult {
  left: boolean;
}

export interface RoomDestroyResult {
  destroyed: boolean;
}

export interface RoomExportResult {
  fileName: string;
  contentType: string;
  content: string;
}
