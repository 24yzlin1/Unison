import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  RoomCreationPayload,
  RoomDestroyPayload,
  RoomDetailPayload,
  RoomJoinPayload,
  RoomLeavePayload,
  RoomListPayload,
} from "./types";

export async function listRooms(): Promise<RoomListPayload> {
  return request<RoomListPayload>(endpoints.rooms());
}

export async function createRoom(name: string): Promise<RoomCreationPayload> {
  return request<RoomCreationPayload>(endpoints.rooms(), {
    method: "POST",
    body: { name },
  });
}

export async function getRoomDetail(
  roomId: string,
): Promise<RoomDetailPayload> {
  return request<RoomDetailPayload>(endpoints.room(roomId));
}

export async function joinRoom(roomId: string): Promise<RoomJoinPayload> {
  return request<RoomJoinPayload>(endpoints.roomJoin(roomId), {
    method: "POST",
  });
}

export async function leaveRoom(roomId: string): Promise<RoomLeavePayload> {
  return request<RoomLeavePayload>(endpoints.roomLeave(roomId), {
    method: "POST",
  });
}

export async function destroyRoom(roomId: string): Promise<RoomDestroyPayload> {
  return request<RoomDestroyPayload>(endpoints.room(roomId), {
    method: "DELETE",
  });
}
