// Offline operation queue. Entries carry the baseVersion observed at the time
// the operation was issued. On recovery the client first fetches the snapshot,
// then pulls missing frames, and finally replays the queue in order.
//
// Only "ask" and "interrupt" join the queue. The service treats their
// baseVersion as a contract placeholder and arbitrates the version itself, so a
// stale value replays safely. "edit" stays out: the service compares its
// baseVersion against the current room version and rejects a stale one, so its
// re-basing rule has to be settled before it can be queued.

export type OutboxEntryKind = "ask" | "edit" | "interrupt";

export interface OutboxEntry {
  kind: OutboxEntryKind;
  content: string;
  // Version observed when the operation was issued.
  baseVersion: number;
  // Idempotency key. The service reports the first outcome for a repeated key,
  // so a replay can never start a second task. The key is created before the
  // first attempt, which is what makes replaying the entry safe.
  operationIdentifier: string;
  // The room the operation belongs to. A queue never crosses rooms.
  roomIdentifier: string;
  issuedAt: string;
  // Last business rejection, filled by the replay driver. An entry that carries
  // one waits for the interface to offer a retry instead of retrying forever.
  replayError?: string;
}

interface OutboxState {
  entries: OutboxEntry[];
  // True while the replay driver is walking the queue.
  isReplaying: boolean;
}

export const outbox = $state<OutboxState>({
  entries: [],
  isReplaying: false,
});

// Queue an operation issued while offline.
export function enqueueOutboxEntry(entry: OutboxEntry): void {
  outbox.entries = [...outbox.entries, entry];
}

// Drop the leading entries after they have been replayed successfully.
export function drainOutboxEntries(entryCount: number): void {
  outbox.entries = outbox.entries.slice(entryCount);
}

// Record why an entry could not be replayed. The entry keeps its place, so the
// order of the remaining operations is unchanged.
export function markOutboxEntryRejected(index: number, message: string): void {
  outbox.entries = outbox.entries.map(
    (entry: OutboxEntry, entryIndex: number): OutboxEntry =>
      entryIndex === index ? { ...entry, replayError: message } : entry,
  );
}

// Drop the whole queue. Called when the endpoint attaches to a room: an entry
// names the room it was issued in, so it must never be replayed somewhere else.
export function resetOutbox(): void {
  outbox.entries = [];
  outbox.isReplaying = false;
}
