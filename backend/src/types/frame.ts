import type { RoomSnapshot } from "@/types/room.js";
export type FrameKind = "snapshot" | "delta" | "confirm" | "interrupt" | "edit-receipt" | "status" | "echo";

export interface FrameCommon {
  version: number;
  roomIdentifier: string;
  frameKind: FrameKind;
  issuedAt: string;
  instanceIdentifier: string;
}

export interface SnapshotFrame extends FrameCommon { frameKind: "snapshot"; snapshot: RoomSnapshot; }
export interface DeltaFrame extends FrameCommon { frameKind: "delta"; generationIdentifier: string; sequenceNumber: number; text: string; }
export interface ConfirmFrame extends FrameCommon { frameKind: "confirm"; record: unknown; }
export interface InterruptFrame extends FrameCommon { frameKind: "interrupt"; generationIdentifier: string; boundary: number; }
export interface EditReceiptFrame extends FrameCommon { frameKind: "edit-receipt"; record: unknown; }
export interface StatusFrame extends FrameCommon { frameKind: "status"; status: unknown; }
export interface EchoFrame extends FrameCommon { frameKind: "echo"; clientNonce: string; serverSentAt: string; }

export type UnisonFrame = SnapshotFrame | DeltaFrame | ConfirmFrame | InterruptFrame | EditReceiptFrame | StatusFrame | EchoFrame;