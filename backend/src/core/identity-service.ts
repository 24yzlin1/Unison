import { randomBytes } from "node:crypto";
import type { DatabaseConnection } from "@/repos/database.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import {
  deleteUser,
  findUserByDeviceSecretHash,
  insertUser,
  listExpiredUsers,
  updateUserActivity,
  updateUserDisplayName,
  updateUserToken,
} from "@/repos/identity-repository.js";
import {
  listRoomIdsOwnedByUser,
  listSharedRoomIdsForUser,
} from "@/repos/room-repository.js";
import {
  generateIdentifier,
  hashValue,
  invalidRequest,
  nowIsoString,
} from "@/core/common.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type {
  DestroyIdentityResult,
  IdentitySession,
  UserRow,
  UserView,
} from "@/types/identity.js";

const DEVICE_SECRET_MINIMUM_LENGTH: number = 16;
const DEVICE_SECRET_MAXIMUM_LENGTH: number = 256;
const SESSION_TOKEN_BYTE_COUNT: number = 32;
const DISPLAY_NAME_MINIMUM_LENGTH: number = 1;
const DISPLAY_NAME_MAXIMUM_LENGTH: number = 60;

const DISPLAY_NAME_ADJECTIVES: string[] = [
  "安静的",
  "活泼的",
  "勇敢的",
  "温柔的",
  "机智的",
  "快乐的",
  "认真的",
  "悠闲的",
  "好奇的",
  "从容的",
  "灵巧的",
  "坚定的",
  "清爽的",
  "友好的",
  "闪闪的",
  "可靠的",
  "轻快的",
  "专注的",
  "温暖的",
  "淡定的",
];

const DISPLAY_NAME_ANIMALS: string[] = [
  "海豚",
  "狐狸",
  "刺猬",
  "松鼠",
  "水獭",
  "企鹅",
  "熊猫",
  "考拉",
  "兔子",
  "猫咪",
  "小狗",
  "小鹿",
  "猫头鹰",
  "鲸鱼",
  "章鱼",
  "浣熊",
  "仓鼠",
  "树懒",
  "孔雀",
  "白鹭",
];

export interface IdentityServiceDependencies {
  connection: DatabaseConnection;
  configuration: ApplicationConfiguration;
  streamHub: StreamHub;
  abortRoomGeneration: (roomId: string) => void;
}

export interface IdentityService {
  resolveIdentity(deviceSecret: string): IdentitySession;
  renewIdentity(user: UserRow): UserView;
  updateIdentityName(user: UserRow, displayName: string): UserView;
  destroyIdentity(userId: string): DestroyIdentityResult;
  purgeExpiredIdentities(): number;
}

function generateDisplayName(): string {
  const adjectiveIndex: number = Math.floor(
    Math.random() * DISPLAY_NAME_ADJECTIVES.length,
  );
  const animalIndex: number = Math.floor(
    Math.random() * DISPLAY_NAME_ANIMALS.length,
  );
  const adjective: string = DISPLAY_NAME_ADJECTIVES[adjectiveIndex] ?? "神秘的";
  const animal: string = DISPLAY_NAME_ANIMALS[animalIndex] ?? "旅人";
  return `${adjective}${animal}`;
}

function createSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTE_COUNT).toString("hex");
}

export function createIdentityService(
  dependencies: IdentityServiceDependencies,
): IdentityService {
  const { connection, configuration, streamHub } = dependencies;

  function toUserView(user: UserRow): UserView {
    return {
      userId: user.id,
      displayName: user.display_name,
      createdAt: user.created_at,
      expiresAt: user.expires_at,
    };
  }

  function computeExpiresAt(currentTimeMilliseconds: number): string {
    return new Date(
      currentTimeMilliseconds + configuration.identityTimeToLiveMilliseconds,
    ).toISOString();
  }

  // TODO(member B, P2 3.6.6): presence leases are independent of identity and
  // membership. Lease expiry only switches delivery to offline replay; it must
  // not remove members or invalidate conversations. Only leave/kick emits
  // member-left.
  // Removing a user cascades to every room the user owns and to every message in
  // those rooms. Shared rooms keep their history: the foreign key turns the
  // sender into a null reference, which the API renders as a deleted member.
  function removeUser(userId: string): void {
    const ownedRoomIds: string[] = listRoomIdsOwnedByUser(connection, userId);
    const sharedRoomIds: string[] = listSharedRoomIdsForUser(
      connection,
      userId,
    );

    for (const roomId of ownedRoomIds) {
      dependencies.abortRoomGeneration(roomId);
    }
    deleteUser(connection, userId);
    for (const roomId of ownedRoomIds) {
      streamHub.broadcastRoomDestroyed(roomId);
    }
    for (const roomId of sharedRoomIds) {
      streamHub.broadcastMemberLeft(roomId, "user", userId);
    }
  }

  function resolveIdentity(rawDeviceSecret: string): IdentitySession {
    const deviceSecret: string = rawDeviceSecret.trim();
    if (
      deviceSecret.length < DEVICE_SECRET_MINIMUM_LENGTH ||
      deviceSecret.length > DEVICE_SECRET_MAXIMUM_LENGTH
    ) {
      throw invalidRequest(
        `The device secret must be between ${DEVICE_SECRET_MINIMUM_LENGTH} and ${DEVICE_SECRET_MAXIMUM_LENGTH} characters.`,
      );
    }

    const deviceSecretHash: string = hashValue(deviceSecret);
    const existingUser: UserRow | null = findUserByDeviceSecretHash(
      connection,
      deviceSecretHash,
    );
    const currentTimeMilliseconds: number = Date.now();
    const currentTime: string = new Date(currentTimeMilliseconds).toISOString();
    const expiresAt: string = computeExpiresAt(currentTimeMilliseconds);

    if (existingUser !== null) {
      if (
        existingUser.destroyed_at === null &&
        existingUser.expires_at > currentTime
      ) {
        const token: string = createSessionToken();
        updateUserToken(
          connection,
          existingUser.id,
          hashValue(token),
          currentTime,
          expiresAt,
        );
        return {
          user: toUserView({
            ...existingUser,
            last_seen_at: currentTime,
            expires_at: expiresAt,
          }),
          token,
        };
      }
      removeUser(existingUser.id);
    }

    const token: string = createSessionToken();
    const user: UserRow = {
      id: generateIdentifier(),
      display_name: generateDisplayName(),
      device_secret_hash: deviceSecretHash,
      token_hash: hashValue(token),
      created_at: currentTime,
      last_seen_at: currentTime,
      expires_at: expiresAt,
      destroyed_at: null,
    };
    insertUser(connection, user);
    return { user: toUserView(user), token };
  }

  function renewIdentity(user: UserRow): UserView {
    const currentTimeMilliseconds: number = Date.now();
    const currentTime: string = new Date(currentTimeMilliseconds).toISOString();
    const expiresAt: string = computeExpiresAt(currentTimeMilliseconds);
    updateUserActivity(connection, user.id, currentTime, expiresAt);
    return toUserView({
      ...user,
      last_seen_at: currentTime,
      expires_at: expiresAt,
    });
  }

  function updateIdentityName(user: UserRow, rawDisplayName: string): UserView {
    const displayName: string = rawDisplayName.trim();
    if (
      displayName.length < DISPLAY_NAME_MINIMUM_LENGTH ||
      displayName.length > DISPLAY_NAME_MAXIMUM_LENGTH
    ) {
      throw invalidRequest(
        `The display name must be between ${DISPLAY_NAME_MINIMUM_LENGTH} and ${DISPLAY_NAME_MAXIMUM_LENGTH} characters.`,
      );
    }
    const currentTime: string = nowIsoString();
    updateUserDisplayName(connection, user.id, displayName, currentTime);
    return toUserView({ ...user, display_name: displayName });
  }

  function destroyIdentity(userId: string): DestroyIdentityResult {
    removeUser(userId);
    return { destroyed: true };
  }

  function purgeExpiredIdentities(): number {
    const expiredUsers: UserRow[] = listExpiredUsers(
      connection,
      nowIsoString(),
    );
    for (const user of expiredUsers) {
      removeUser(user.id);
    }
    return expiredUsers.length;
  }

  return {
    resolveIdentity,
    renewIdentity,
    updateIdentityName,
    destroyIdentity,
    purgeExpiredIdentities,
  };
}
