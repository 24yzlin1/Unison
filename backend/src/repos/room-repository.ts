import type { DatabaseConnection } from "@/repos/database.js";
import type {
  RoomMemberRow,
  RoomMemberView,
  RoomRow,
  RoomSummaryRow,
} from "@/types/room.js";

const ROOM_COLUMNS: string =
  "id, name, owner_user_id, created_at, destroyed_at";

export function nextRoomSequence(connection: DatabaseConnection): number {
  const row = connection
    .prepare(
      "INSERT INTO counters (name, value) VALUES ('room_sequence', 1) ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value",
    )
    .get() as { value: number } | undefined;
  return row?.value ?? 1;
}

export function insertRoom(
  connection: DatabaseConnection,
  room: RoomRow,
): void {
  connection
    .prepare(
      "INSERT INTO rooms (id, name, owner_user_id, created_at, destroyed_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      room.id,
      room.name,
      room.owner_user_id,
      room.created_at,
      room.destroyed_at,
    );
}

export function findRoom(
  connection: DatabaseConnection,
  roomId: string,
): RoomRow | null {
  const row = connection
    .prepare(
      `SELECT ${ROOM_COLUMNS} FROM rooms WHERE id = ? AND destroyed_at IS NULL`,
    )
    .get(roomId) as RoomRow | undefined;
  return row ?? null;
}

export function markRoomDestroyed(
  connection: DatabaseConnection,
  roomId: string,
  destroyedAt: string,
): void {
  connection
    .prepare("UPDATE rooms SET destroyed_at = ? WHERE id = ?")
    .run(destroyedAt, roomId);
}

export function insertRoomMember(
  connection: DatabaseConnection,
  roomId: string,
  userId: string,
  joinedAt: string,
): void {
  connection
    .prepare(
      "INSERT INTO room_members (room_id, user_id, joined_at, last_seen_at) VALUES (?, ?, ?, ?)",
    )
    .run(roomId, userId, joinedAt, joinedAt);
}

export function findRoomMember(
  connection: DatabaseConnection,
  roomId: string,
  userId: string,
): RoomMemberRow | null {
  const row = connection
    .prepare(
      "SELECT room_id, user_id, joined_at, last_seen_at FROM room_members WHERE room_id = ? AND user_id = ?",
    )
    .get(roomId, userId) as RoomMemberRow | undefined;
  return row ?? null;
}

export function deleteRoomMember(
  connection: DatabaseConnection,
  roomId: string,
  userId: string,
): void {
  connection
    .prepare("DELETE FROM room_members WHERE room_id = ? AND user_id = ?")
    .run(roomId, userId);
}

export function countRoomMembers(
  connection: DatabaseConnection,
  roomId: string,
): number {
  // TODO(member C): add room_agents to the member count once agents can be
  // pulled into a room.
  const row = connection
    .prepare(
      "SELECT COUNT(*) AS member_count FROM room_members WHERE room_id = ?",
    )
    .get(roomId) as { member_count: number } | undefined;
  return row?.member_count ?? 0;
}

export function listRoomMembers(
  connection: DatabaseConnection,
  roomId: string,
): RoomMemberView[] {
  // TODO(member C): union room_agents here so the member list returns both
  // humans and agents in the unified RoomMemberView shape.
  const rows = connection
    .prepare(
      `SELECT room_members.user_id, users.display_name, room_members.joined_at, rooms.owner_user_id
       FROM room_members
       JOIN users ON users.id = room_members.user_id
       JOIN rooms ON rooms.id = room_members.room_id
       WHERE room_members.room_id = ? AND users.destroyed_at IS NULL
       ORDER BY room_members.joined_at ASC`,
    )
    .all(roomId) as Array<{
    user_id: string;
    display_name: string;
    joined_at: string;
    owner_user_id: string;
  }>;
  return rows.map((row): RoomMemberView => ({
    memberKind: "user",
    memberId: row.user_id,
    displayName: row.display_name,
    joinedAt: row.joined_at,
    isOwner: row.user_id === row.owner_user_id,
  }));
}

export function listRoomSummaries(
  connection: DatabaseConnection,
  userId: string,
): RoomSummaryRow[] {
  // TODO(member C): include room_agents in member_count once agents can join.
  return connection
    .prepare(
      `SELECT rooms.id, rooms.name, rooms.owner_user_id, rooms.created_at,
              rooms.destroyed_at,
              (SELECT COUNT(*) FROM room_members AS member_count WHERE member_count.room_id = rooms.id) AS member_count
       FROM rooms
       JOIN room_members ON room_members.room_id = rooms.id
       WHERE room_members.user_id = ?
       ORDER BY rooms.created_at DESC`,
    )
    .all(userId) as RoomSummaryRow[];
}

export function listRoomIdsOwnedByUser(
  connection: DatabaseConnection,
  userId: string,
): string[] {
  const rows = connection
    .prepare(
      "SELECT id FROM rooms WHERE owner_user_id = ? AND destroyed_at IS NULL",
    )
    .all(userId) as Array<{ id: string }>;
  return rows.map((row): string => row.id);
}

export function listSharedRoomIdsForUser(
  connection: DatabaseConnection,
  userId: string,
): string[] {
  const rows = connection
    .prepare(
      `SELECT room_members.room_id
       FROM room_members
       JOIN rooms ON rooms.id = room_members.room_id
       WHERE room_members.user_id = ? AND rooms.owner_user_id <> ?`,
    )
    .all(userId, userId) as Array<{ room_id: string }>;
  return rows.map((row): string => row.room_id);
}
