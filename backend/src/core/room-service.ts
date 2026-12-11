import type { DatabaseConnection } from "@/repos/database.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import {
  countRoomMembers,
  deleteRoomMember,
  findRoom,
  findRoomMember,
  insertRoom,
  insertRoomMember,
  listRoomMembers,
  listRoomSummaries,
  markRoomDestroyed,
  nextRoomSequence,
} from "@/repos/room-repository.js";
import {
  listAllMessageViews,
  listRecentMessageViews,
  readLatestMessage,
} from "@/repos/message-repository.js";
import {
  forbidden,
  generateIdentifier,
  invalidRequest,
  notFound,
  nowIsoString,
} from "@/core/common.js";
import { toMessageView } from "@/core/message-mapping.js";
import type { MessageView } from "@/types/message.js";
import type { UserRow } from "@/types/identity.js";
import type {
  RoomCreationResult,
  RoomDetailResult,
  RoomDestroyResult,
  RoomExportResult,
  RoomJoinResult,
  RoomLeaveResult,
  RoomListResult,
  RoomMemberView,
  RoomRow,
  RoomSummaryRow,
  RoomView,
} from "@/types/room.js";

const ROOM_NAME_MAXIMUM_LENGTH: number = 60;
const ROOM_DETAIL_MESSAGE_LIMIT: number = 50;
const ROOM_SEQUENCE_DIGIT_COUNT: number = 5;

export interface RoomServiceDependencies {
  connection: DatabaseConnection;
  streamHub: StreamHub;
  abortRoomGeneration: (roomId: string) => void;
}

export interface RoomService {
  createRoom(owner: UserRow, nameInput: string | undefined): RoomCreationResult;
  listRooms(userId: string): RoomListResult;
  getRoomDetail(userId: string, roomId: string): RoomDetailResult;
  joinRoom(user: UserRow, roomId: string): RoomJoinResult;
  leaveRoom(userId: string, roomId: string): RoomLeaveResult;
  destroyRoom(userId: string, roomId: string): RoomDestroyResult;
  requireMembership(roomId: string, userId: string): RoomRow;
  exportRoom(
    userId: string,
    roomId: string,
    format: "markdown" | "json",
  ): RoomExportResult;
}

export function requireRoomMembership(
  connection: DatabaseConnection,
  roomId: string,
  userId: string,
): RoomRow {
  const room: RoomRow | null = findRoom(connection, roomId);
  if (room === null) {
    throw notFound("The room does not exist.");
  }
  if (findRoomMember(connection, roomId, userId) === null) {
    throw forbidden("You are not a member of this room.");
  }
  return room;
}

function buildRoomView(
  room: RoomRow,
  viewerUserId: string,
  memberCount: number,
): RoomView {
  return {
    id: room.id,
    name: room.name,
    ownerUserId: room.owner_user_id,
    createdAt: room.created_at,
    destroyedAt: room.destroyed_at,
    memberCount,
    isOwner: room.owner_user_id === viewerUserId,
  };
}

function buildRoomMemberView(
  room: RoomRow,
  user: UserRow,
  joinedAt: string,
): RoomMemberView {
  return {
    memberKind: "user",
    memberId: user.id,
    displayName: user.display_name,
    joinedAt,
    isOwner: room.owner_user_id === user.id,
  };
}

function formatDateStamp(date: Date): string {
  const year: string = String(date.getFullYear());
  const month: string = String(date.getMonth() + 1).padStart(2, "0");
  const day: string = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function sanitizeFileName(value: string): string {
  const sanitized: string = value
    .replace(/[\\/:*?"<>|\s]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return sanitized.length === 0 ? "room" : sanitized;
}

function buildMarkdownExport(
  roomName: string,
  exportedAt: string,
  members: RoomMemberView[],
  messages: MessageView[],
): string {
  const lines: string[] = [];
  lines.push(`# ${roomName}`, "");
  lines.push(`- 导出时间：${exportedAt}`);
  lines.push(
    `- 成员：${members.map((member): string => member.displayName).join("、")}`,
  );
  lines.push(`- 消息数量：${messages.length}`, "");
  for (const message of messages) {
    const senderName: string = message.senderDisplayName ?? "已注销用户";
    const statusSuffix: string =
      message.status === "failed" ? "（生成失败）" : "";
    lines.push(`## ${senderName} · ${message.createdAt}${statusSuffix}`, "");
    lines.push(message.content, "");
  }
  return lines.join("\n");
}

export function createRoomService(
  dependencies: RoomServiceDependencies,
): RoomService {
  const { connection, streamHub } = dependencies;

  function requireMembership(roomId: string, userId: string): RoomRow {
    return requireRoomMembership(connection, roomId, userId);
  }

  function createRoom(
    owner: UserRow,
    nameInput: string | undefined,
  ): RoomCreationResult {
    const trimmedName: string = (nameInput ?? "").trim();
    if (trimmedName.length > ROOM_NAME_MAXIMUM_LENGTH) {
      throw invalidRequest(
        `The room name must be at most ${ROOM_NAME_MAXIMUM_LENGTH} characters.`,
      );
    }
    const roomSequence: number = nextRoomSequence(connection);
    const sequenceText: string = String(roomSequence).padStart(
      ROOM_SEQUENCE_DIGIT_COUNT,
      "0",
    );
    const createdAt: string = nowIsoString();
    const room: RoomRow = {
      id: generateIdentifier(),
      name:
        trimmedName.length === 0
          ? `${owner.display_name}的房间#${sequenceText}`
          : trimmedName,
      owner_user_id: owner.id,
      created_at: createdAt,
      destroyed_at: null,
    };
    const writeRoom = connection.transaction((): void => {
      insertRoom(connection, room);
      insertRoomMember(connection, room.id, owner.id, createdAt);
    });
    writeRoom();
    return { room: buildRoomView(room, owner.id, 1) };
  }

  // TODO(member B/C, P2 3.3/3.6): room summaries must derive lastSequenceNumber
  // and unreadCount from the member cursor (lastSeenSequenceNumber) and the
  // shared log instead of a second query path. Summary regeneration is a
  // derived view rebuildable by replaying the log.
  function listRooms(userId: string): RoomListResult {
    const summaryRows: RoomSummaryRow[] = listRoomSummaries(connection, userId);
    const rooms = summaryRows.map((row) => {
      const room: RoomRow = {
        id: row.id,
        name: row.name,
        owner_user_id: row.owner_user_id,
        created_at: row.created_at,
        destroyed_at: row.destroyed_at,
      };
      const latestMessageRow = readLatestMessage(connection, row.id);
      return {
        room: buildRoomView(room, userId, row.member_count),
        lastMessage:
          latestMessageRow === null ? null : toMessageView(latestMessageRow),
      };
    });
    return { rooms };
  }

  function getRoomDetail(userId: string, roomId: string): RoomDetailResult {
    const room: RoomRow = requireMembership(roomId, userId);
    const members: RoomMemberView[] = listRoomMembers(connection, roomId);
    const messageRows = listRecentMessageViews(
      connection,
      roomId,
      ROOM_DETAIL_MESSAGE_LIMIT,
    );
    return {
      room: buildRoomView(room, userId, members.length),
      members,
      messages: messageRows.map((row) => toMessageView(row)),
    };
  }

  function joinRoom(user: UserRow, roomId: string): RoomJoinResult {
    const room: RoomRow | null = findRoom(connection, roomId);
    if (room === null) {
      throw notFound("The room does not exist.");
    }
    if (findRoomMember(connection, roomId, user.id) !== null) {
      return {
        room: buildRoomView(
          room,
          user.id,
          countRoomMembers(connection, roomId),
        ),
      };
    }
    const joinedAt: string = nowIsoString();
    insertRoomMember(connection, roomId, user.id, joinedAt);
    streamHub.broadcastMemberJoined(
      roomId,
      buildRoomMemberView(room, user, joinedAt),
    );
    return {
      room: buildRoomView(room, user.id, countRoomMembers(connection, roomId)),
    };
  }

  function leaveRoom(userId: string, roomId: string): RoomLeaveResult {
    const room: RoomRow = requireMembership(roomId, userId);
    if (room.owner_user_id === userId) {
      throw forbidden(
        "The room owner cannot leave the room. Delete the room instead.",
      );
    }
    deleteRoomMember(connection, roomId, userId);
    streamHub.broadcastMemberLeft(roomId, "user", userId);
    return { left: true };
  }

  function destroyRoom(userId: string, roomId: string): RoomDestroyResult {
    const room: RoomRow | null = findRoom(connection, roomId);
    if (room === null) {
      throw notFound("The room does not exist.");
    }
    if (room.owner_user_id !== userId) {
      throw forbidden("Only the room owner can delete the room.");
    }
    dependencies.abortRoomGeneration(roomId);
    markRoomDestroyed(connection, roomId, nowIsoString());
    streamHub.broadcastRoomDestroyed(roomId);
    return { destroyed: true };
  }

  function exportRoom(
    userId: string,
    roomId: string,
    format: "markdown" | "json",
  ): RoomExportResult {
    const room: RoomRow = requireMembership(roomId, userId);
    const members: RoomMemberView[] = listRoomMembers(connection, roomId);
    const messages: MessageView[] = listAllMessageViews(connection, roomId).map(
      (row) => toMessageView(row),
    );
    const exportedAt: string = nowIsoString();
    const dateStamp: string = formatDateStamp(new Date());
    const baseFileName: string = `${sanitizeFileName(room.name)}-${dateStamp}`;

    if (format === "json") {
      const payload: unknown = {
        room: {
          id: room.id,
          name: room.name,
          ownerUserId: room.owner_user_id,
          createdAt: room.created_at,
          memberCount: members.length,
        },
        members,
        messages,
        exportedAt,
      };
      return {
        fileName: `${baseFileName}.json`,
        contentType: "application/json; charset=utf-8",
        content: JSON.stringify(payload, null, 2),
      };
    }

    return {
      fileName: `${baseFileName}.md`,
      contentType: "text/markdown; charset=utf-8",
      content: buildMarkdownExport(room.name, exportedAt, members, messages),
    };
  }

  return {
    createRoom,
    listRooms,
    getRoomDetail,
    joinRoom,
    leaveRoom,
    destroyRoom,
    requireMembership,
    exportRoom,
  };
}
