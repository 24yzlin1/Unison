// Types for the concurrent edit path.
// An edit is adjudicated by the server and produces a new version; the client never merges.

import type { ConfirmedRecord, RoomSnapshot } from "@/types/room.js";

export interface EditRequest {
  roomIdentifier: string;
  authorEndpointIdentifier: string;
  baseVersion: number;
  targetRecordIdentifier: string;
  content: string;
  editIdentifier: string;
}

// The payload of POST /api/rooms/:roomIdentifier/edits.
// snapshot is only filled on the stale-version branch, so the client can roll back and replay.
export interface EditResult {
  accepted: boolean;
  version: number;
  record: ConfirmedRecord | null;
  snapshot: RoomSnapshot | null;
}
