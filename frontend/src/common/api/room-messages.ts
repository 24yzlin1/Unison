import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type { MessageCreationPayload, MessageListPayload } from "./types";

const DEFAULT_MESSAGE_LIMIT: number = 200;

export async function listRoomMessages(
  roomId: string,
  afterSequence: number = 0,
  limit: number = DEFAULT_MESSAGE_LIMIT,
): Promise<MessageListPayload> {
  return request<MessageListPayload>(
    endpoints.roomMessages(roomId, afterSequence, limit),
  );
}

export async function sendRoomMessage(
  roomId: string,
  content: string,
  clientMessageIdentifier: string,
): Promise<MessageCreationPayload> {
  return request<MessageCreationPayload>(endpoints.roomMessageCreate(roomId), {
    method: "POST",
    body: { content, clientMessageIdentifier },
  });
}
