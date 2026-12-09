// Per-room avatar override kept on this device.
//
// Rooms have no server-side picture: the default avatar is the GitHub-style
// identicon derived from the room identifier, and a locally uploaded picture
// replaces it. Storage layout mirrors the identity avatar.
import { identiconAvatarDataUrl } from "@/common/utils/identicon";

const AVATAR_STORAGE_KEY_PREFIX = "unison.room.avatar.";
const MAXIMUM_AVATAR_BYTES: number = 2 * 1024 * 1024;

const memoryStorage: Record<string, string> = {};
let storageUsable = true;

function readStoredValue(key: string): string | null {
  if (!storageUsable) {
    return memoryStorage[key] ?? null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    storageUsable = false;
    return memoryStorage[key] ?? null;
  }
}

function writeStoredValue(key: string, value: string): void {
  memoryStorage[key] = value;
  if (!storageUsable) {
    return;
  }
  try {
    window.localStorage.setItem(key, value);
  } catch {
    storageUsable = false;
  }
}

function removeStoredValue(key: string): void {
  delete memoryStorage[key];
  if (!storageUsable) {
    return;
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    storageUsable = false;
  }
}

function avatarStorageKey(roomId: string): string {
  return `${AVATAR_STORAGE_KEY_PREFIX}${roomId}`;
}

class RoomAvatarStore {
  custom = $state<Record<string, string>>({});

  constructor() {
    // Load every persisted override once; later writes keep both layers in
    // sync instead of re-reading localStorage on each render.
    if (storageUsable) {
      try {
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (key === null || !key.startsWith(AVATAR_STORAGE_KEY_PREFIX)) {
            continue;
          }
          const value = window.localStorage.getItem(key);
          if (value !== null) {
            this.custom[key.slice(AVATAR_STORAGE_KEY_PREFIX.length)] = value;
          }
        }
      } catch {
        storageUsable = false;
      }
    }
  }

  // The displayed avatar: the local override when present, otherwise the
  // deterministic identicon for the room identifier.
  avatarUrl(roomId: string): string {
    const override: string | undefined = this.custom[roomId];
    return override ?? identiconAvatarDataUrl(roomId);
  }

  hasOverride(roomId: string): boolean {
    return this.custom[roomId] !== undefined;
  }

  set(roomId: string, dataUrl: string): void {
    this.custom = { ...this.custom, [roomId]: dataUrl };
    writeStoredValue(avatarStorageKey(roomId), dataUrl);
  }

  // Removes the override so the room falls back to its identicon.
  reset(roomId: string): void {
    const nextCustom: Record<string, string> = { ...this.custom };
    delete nextCustom[roomId];
    this.custom = nextCustom;
    removeStoredValue(avatarStorageKey(roomId));
  }
}

export const roomAvatars: RoomAvatarStore = new RoomAvatarStore();
export const ROOM_AVATAR_MAXIMUM_BYTES: number = MAXIMUM_AVATAR_BYTES;
