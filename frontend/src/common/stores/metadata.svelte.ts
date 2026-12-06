import type { StreamMode } from "@/common/api/room-contract";

// Badge readings refreshed once per second. Every value comes from the server;
// local estimation is not allowed. F3 consumes this store read-only.

export interface MetadataState {
  instanceIdentifier: string;
  onlineEndpointCount: number;
  roundTripTimeMilliseconds: number;
  currentVersion: number;
  syncLagVersions: number;
  // "live" streams real frames, "mock" is the rehearsal fallback. The badge and
  // the fallback banner both read it, so it belongs to the shared store rather
  // than to a page-local state.
  streamMode: StreamMode;
}

export const metadata = $state<MetadataState>({
  instanceIdentifier: "",
  onlineEndpointCount: 0,
  roundTripTimeMilliseconds: 0,
  currentVersion: 0,
  syncLagVersions: 0,
  streamMode: "live",
});

// Every write goes through the functions below. One write layer is what keeps
// two writers from fighting over the same field: the per-second polling, the
// snapshot, the status frame, the version inbox and the instance switch all
// land here instead of assigning a field on their own.

// A complete set of readings from the server status response. This is the entry
// the per-second polling uses. The stream mode is deliberately outside this set:
// the status endpoint does not report it, only the snapshot and the health probe
// do.
export function applyMetadataReadings(
  readings: Omit<MetadataState, "streamMode">,
): void {
  metadata.instanceIdentifier = readings.instanceIdentifier;
  metadata.onlineEndpointCount = readings.onlineEndpointCount;
  metadata.roundTripTimeMilliseconds = readings.roundTripTimeMilliseconds;
  metadata.currentVersion = readings.currentVersion;
  metadata.syncLagVersions = readings.syncLagVersions;
}

// A fresh snapshot is a baseline rather than a reading: the version is set
// outright, because the snapshot is what the room state now is, and the lag
// restarts at zero. The snapshot also states the stream mode, so the value is
// correct as soon as a new endpoint has its history, without waiting for a probe.
export function applySnapshotReadings(readings: {
  currentVersion: number;
  onlineEndpointCount: number;
  streamMode: StreamMode;
}): void {
  metadata.currentVersion = readings.currentVersion;
  metadata.syncLagVersions = 0;
  metadata.onlineEndpointCount = readings.onlineEndpointCount;
  metadata.streamMode = readings.streamMode;
}

// Instance identity and online endpoint count are absolute server readings,
// written by the health probe, the status frame and the instance reset. Both
// fields are optional so a caller only touches what it actually knows.
export function applyInstanceReadings(readings: {
  instanceIdentifier?: string;
  onlineEndpointCount?: number;
}): void {
  if (readings.instanceIdentifier !== undefined) {
    metadata.instanceIdentifier = readings.instanceIdentifier;
  }
  if (readings.onlineEndpointCount !== undefined) {
    metadata.onlineEndpointCount = readings.onlineEndpointCount;
  }
}

// A frame or a status response named a version. The known version only moves
// forward, and the lag is always recomputed from the two versions given rather
// than accumulated, so the highest known version and the locally applied
// version can never disagree about how far behind this endpoint is.
export function applyVersionReadings(readings: {
  knownVersion: number;
  appliedVersion: number;
}): void {
  metadata.currentVersion = Math.max(
    metadata.currentVersion,
    readings.knownVersion,
  );
  metadata.syncLagVersions = Math.max(
    metadata.currentVersion - readings.appliedVersion,
    0,
  );
}

// The health probe reports the mode the service is streaming in right now. It is
// written on connect and after a mode switch, so the badge and the fallback
// banner read one shared value instead of two page-local copies that can drift.
export function applyStreamMode(streamMode: StreamMode): void {
  metadata.streamMode = streamMode;
}
