import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  RoomMemberAdditionPayload,
  RoomMemberKind,
  RoomMemberRemovalPayload,
} from "./types";

export async function addRoomMember(
  roomId: string,
  memberKind: RoomMemberKind,
  memberId: string,
): Promise<RoomMemberAdditionPayload> {
  return request<RoomMemberAdditionPayload>(endpoints.roomMembers(roomId), {
    method: "POST",
    body: { memberKind, memberId },
  });
}

export async function removeRoomMember(
  roomId: string,
  memberKind: RoomMemberKind,
  memberId: string,
): Promise<RoomMemberRemovalPayload> {
  return request<RoomMemberRemovalPayload>(
    endpoints.roomMember(roomId, memberKind, memberId),
    { method: "DELETE" },
  );
}
