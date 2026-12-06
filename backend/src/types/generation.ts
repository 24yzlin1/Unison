// Types for the generation chain: the temporary stream layer and the task registry.
// The temporary layer never becomes a record; only a confirm allocates a version.

export type StreamMode = "live" | "mock";

export type GenerationStatus = "in_progress" | "completed" | "interrupted" | "taken_over";

// A row of the generation_tasks table.
// base_version is the room version the generation started from; delta frames carry it.
export interface GenerationTaskRow {
  identifier: string;
  room_identifier: string;
  holder_instance_identifier: string;
  status: string;
  base_version: number;
  last_heartbeat_at: string;
}

// A row of the stream_chunks table joined with its task base version.
// These rows are broadcast only; they are never read back as history.
export interface StreamChunkRow {
  row_identifier: number;
  generation_identifier: string;
  room_identifier: string;
  sequence_number: number;
  content: string;
  issued_at: string;
  base_version: number;
}

// The payload of POST /api/rooms/:roomIdentifier/questions.
export interface QuestionResult {
  accepted: boolean;
  generationIdentifier: string;
  baseVersion: number;
  duplicate: boolean;
  fallback: boolean;
}

// The payload of POST /api/rooms/:roomIdentifier/interrupt.
// version carries the base version of the interrupted generation, because an
// interrupt never allocates a new room version.
export interface InterruptResult {
  interrupted: boolean;
  boundary: number;
  version: number;
}

// The payload of POST /api/demo/stream-mode.
export interface StreamModeResult {
  streamMode: StreamMode;
  previousStreamMode: StreamMode;
}

// The aggregated text of one generation, read in a single query so the text and
// the sequence number describe the same set of chunks.
export interface GenerationDraft {
  content: string;
  maximumSequenceNumber: number;
}

// What the takeover scanner hands over once it has won a task. The fields mirror the
// scanner's own candidate type instead of importing it, because the two modules must stay
// independent: the scanner may not import the generation layer, and the generation layer
// may not import the scanner. A rename on either side then shows up as a type error at the
// single construction point in main.ts, which is where the seam belongs.
export interface TakenOverGenerationCandidate {
  generationIdentifier: string;
  roomIdentifier: string;
  previousHolderIdentifier: string;
  baseVersion: number;
  lastHeartbeatAt: string;
}
