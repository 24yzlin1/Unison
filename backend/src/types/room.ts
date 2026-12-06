export interface RoomRow {
  identifier: string;
  current_version: number;
  created_at: string;
}

export interface EndpointRow {
  identifier: string;
  display_name: string;
  room_identifier: string;
  online: number;
  attached_instance_identifier: string;
  last_heartbeat_at: string;
}

export interface RecordRow {
  identifier: string;
  room_identifier: string;
  version: number;
  kind: string;
  author_endpoint_identifier: string;
  display_name: string;
  content: string;
  generation_identifier: string | null;
  boundary: number;
  issued_at: string;
}

export interface VersionLogRow {
  room_identifier: string;
  version: number;
  frame_kind: string;
  payload_reference: string | null;
  issued_at: string;
}

export interface MemberView {
  endpointIdentifier: string;
  displayName: string;
  instanceIdentifier: string;
  online: boolean;
  lastHeartbeatAt: string;
}

export interface ConfirmedRecord {
  identifier: string;
  version: number;
  kind: "question" | "answer" | "edit";
  authorEndpointIdentifier: string;
  displayName: string;
  content: string;
  generationIdentifier: string | null;
  boundary: number;
}

export interface ConfirmedFrame {
  version: number;
  frameKind: "confirm" | "interrupt" | "edit-receipt";
  record: ConfirmedRecord | null;
  boundary: number | null;
  issuedAt: string;
}

export interface GenerationView {
  generationIdentifier: string;
  status: "in_progress" | "completed" | "interrupted" | "taken_over";
  holderInstanceIdentifier: string;
  baseVersion: number;
  startedAt: string;
}

export interface RoomSnapshot {
  roomIdentifier: string;
  currentVersion: number;
  records: ConfirmedRecord[];
  onlineMembers: MemberView[];
  activeGeneration: GenerationView | null;
  streamMode: "live" | "mock";
}

export interface RoomCreationResult {
  roomIdentifier: string;
  endpointIdentifier: string;
  displayName: string;
  instanceIdentifier: string;
  currentVersion: number;
  snapshot: RoomSnapshot;
}

export interface RoomJoinResult {
  endpointIdentifier: string;
  roomIdentifier: string;
  displayName: string;
  instanceIdentifier: string;
  currentVersion: number;
  snapshot: RoomSnapshot;
  onlineEndpointCount: number;
}

export interface HeartbeatResult {
  accepted: boolean;
  currentVersion: number;
  instanceIdentifier: string;
}

export interface LeaveResult {
  left: boolean;
}

export interface StatusView {
  instanceIdentifier: string;
  onlineEndpointCount: number;
  roundTripTimeMilliseconds: number;
  currentVersion: number;
  synchronizationLag: number;
  issuedAt: string;
}

export interface EchoResult {
  clientNonce: string;
  serverReceivedAt: string;
  serverSentAt: string;
}

// One version_log row joined with the record it references. row_identifier is the
// insertion order the cross-instance poller resumes from.
export interface VersionLogFrameRow {
  row_identifier: number;
  room_identifier: string;
  version: number;
  frame_kind: string;
  issued_at: string;
  record_identifier: string | null;
  record_kind: string | null;
  author_endpoint_identifier: string | null;
  display_name: string | null;
  content: string | null;
  generation_identifier: string | null;
  boundary: number | null;
}