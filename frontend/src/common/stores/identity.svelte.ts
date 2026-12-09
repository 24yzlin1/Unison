// Device identity store.
//
// The browser owns one device secret in localStorage. The backend exchanges it
// for an httpOnly session cookie and returns the user profile. Every reload
// calls `ensure()`, which reuses the active session or creates a new identity
// when the previous one has expired.
import {
  ApiError,
  createIdentity,
  destroyIdentity,
  FALLBACK_MESSAGE,
  renewIdentity,
  updateIdentityName,
  type UserView,
} from "@/common/api";

export type IdentityStatus = "idle" | "loading" | "ready" | "error";

const DEVICE_SECRET_STORAGE_KEY = "unison.identity.deviceSecret";
const AVATAR_STORAGE_KEY_PREFIX = "unison.identity.avatar.";
const DEVICE_SECRET_MINIMUM_LENGTH = 16;
const DEVICE_SECRET_BYTE_COUNT = 32;

// In-memory fallback used when localStorage is unavailable. The store still
// works for the current session instead of failing the page.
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

function avatarStorageKey(userId: string): string {
  return `${AVATAR_STORAGE_KEY_PREFIX}${userId}`;
}

function generateRandomHex(byteCount: number): string {
  const bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(byteCount));
  return Array.from(bytes, (byte: number): string =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function getOrCreateDeviceSecret(): string {
  const storedSecret: string | null = readStoredValue(
    DEVICE_SECRET_STORAGE_KEY,
  );
  if (
    storedSecret !== null &&
    storedSecret.length >= DEVICE_SECRET_MINIMUM_LENGTH
  ) {
    return storedSecret;
  }
  const generatedSecret: string = generateRandomHex(DEVICE_SECRET_BYTE_COUNT);
  writeStoredValue(DEVICE_SECRET_STORAGE_KEY, generatedSecret);
  return generatedSecret;
}

class IdentityStore {
  user = $state<UserView | null>(null);
  status = $state<IdentityStatus>("idle");
  errorMessage = $state("");
  token = $state("");
  avatarUrl = $state("");
  renewing = $state(false);

  private inFlight: Promise<UserView | null> | null = null;

  async ensure(): Promise<UserView | null> {
    if (this.status === "ready" && this.user !== null) {
      return this.user;
    }
    if (this.inFlight !== null) {
      return this.inFlight;
    }

    const run: Promise<UserView | null> = this.load();
    this.inFlight = run;
    try {
      return await run;
    } finally {
      if (this.inFlight === run) {
        this.inFlight = null;
      }
    }
  }

  // Destroys the current identity and immediately establishes a new one, so
  // the interface never stays in a signed-out state.
  async destroy(): Promise<boolean> {
    try {
      await destroyIdentity();
    } catch (error) {
      this.errorMessage =
        error instanceof ApiError ? error.message : FALLBACK_MESSAGE;
      return false;
    }

    if (this.user !== null) {
      removeStoredValue(avatarStorageKey(this.user.userId));
    }
    removeStoredValue(DEVICE_SECRET_STORAGE_KEY);
    this.user = null;
    this.status = "idle";
    this.errorMessage = "";
    this.token = "";
    this.avatarUrl = "";
    await this.ensure();
    return true;
  }

  // Extends the current session and refreshes the expiry returned by the
  // service. Failure keeps the existing identity intact.
  async renew(): Promise<boolean> {
    if (this.renewing) {
      return false;
    }
    this.renewing = true;
    this.errorMessage = "";
    try {
      const payload = await renewIdentity();
      this.user = payload.user;
      this.status = "ready";
      return true;
    } catch (error) {
      this.errorMessage =
        error instanceof ApiError ? error.message : FALLBACK_MESSAGE;
      return false;
    } finally {
      this.renewing = false;
    }
  }

  // Persists the chosen avatar on this device. The key includes the user
  // identifier, so a new identity never inherits the previous picture.
  setAvatar(dataUrl: string): void {
    if (this.user === null) {
      return;
    }
    this.avatarUrl = dataUrl;
    writeStoredValue(avatarStorageKey(this.user.userId), dataUrl);
  }

  // Updates the display name on the service. Failure keeps the old name.
  async rename(displayName: string): Promise<boolean> {
    this.errorMessage = "";
    try {
      const payload = await updateIdentityName(displayName);
      this.user = payload.user;
      return true;
    } catch (error) {
      this.errorMessage =
        error instanceof ApiError ? error.message : FALLBACK_MESSAGE;
      return false;
    }
  }

  private async load(): Promise<UserView | null> {
    this.status = "loading";
    this.errorMessage = "";
    try {
      const deviceSecret: string = getOrCreateDeviceSecret();
      this.token = deviceSecret;
      const payload = await createIdentity(deviceSecret);
      this.user = payload.user;
      this.avatarUrl =
        readStoredValue(avatarStorageKey(payload.user.userId)) ?? "";
      this.status = "ready";
      return payload.user;
    } catch (error) {
      this.errorMessage =
        error instanceof ApiError ? error.message : FALLBACK_MESSAGE;
      this.status = "error";
      return null;
    }
  }
}

export const identity: IdentityStore = new IdentityStore();
