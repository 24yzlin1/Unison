import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type { RoomSummaryContentPayload } from "./types";

// Summary generation calls the model synchronously, so it needs a much longer
// timeout than the default 10 seconds used by the rest of the API layer.
const SUMMARY_GENERATION_TIMEOUT_MILLISECONDS: number = 60000;

export async function getRoomSummary(
  roomId: string,
): Promise<RoomSummaryContentPayload> {
  return request<RoomSummaryContentPayload>(endpoints.roomSummary(roomId));
}

export async function regenerateRoomSummary(
  roomId: string,
): Promise<RoomSummaryContentPayload> {
  return request<RoomSummaryContentPayload>(endpoints.roomSummary(roomId), {
    method: "POST",
    timeoutMs: SUMMARY_GENERATION_TIMEOUT_MILLISECONDS,
  });
}
