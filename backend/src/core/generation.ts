// Generation scheduling: one task per room, one model call per task.
// Versions are allocated only inside a confirm transaction; deltas never become records.

import type { ServiceContext } from "@/core/room-service.js";
import type { ConfirmedRecord, EndpointRow, GenerationView, RecordRow } from "@/types/room.js";
import type {
  GenerationStatus,
  GenerationTaskRow,
  InterruptResult,
  StreamMode,
  TakenOverGenerationCandidate,
} from "@/types/generation.js";
import type { ModelStreamChunk, ModelStreamClient } from "@/repos/model-client.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import type { DatabaseConnection } from "@/repos/database.js";
import { createModelStreamClient } from "@/repos/model-client.js";
import {
  deleteStreamChunks,
  findActiveGenerationTask,
  findGenerationTask,
  findLatestGenerationTask,
  insertGenerationTask,
  insertStreamChunk,
  readGenerationContent,
  readGenerationStartedAt,
  readMaximumStreamChunkSequence,
  sumGenerationCharacterCount,
  updateGenerationBaseVersion,
  updateGenerationStatus,
} from "@/repos/generation-repository.js";
import { findEndpoint, findRoom, incrementRoomVersion, insertRecordRow, insertVersionLogRow, listRecords } from "@/repos/room-repository.js";
import type { BusinessError } from "@/core/common.js";
import { conflict, generateIdentifier, notFound, nowIsoString } from "@/core/common.js";

export interface GenerationRequest {
  roomIdentifier: string;
  authorEndpointIdentifier: string;
  content: string;
  generationIdentifier: string;
  baseVersion: number;
}

export interface GenerationResult {
  accepted: boolean;
  generationIdentifier: string;
  baseVersion: number;
  duplicate: boolean;
  fallback: boolean;
}

export interface GenerationScheduler {
  startGeneration(context: ServiceContext, request: GenerationRequest): Promise<GenerationResult>;
  interruptGeneration(context: ServiceContext, roomIdentifier: string, generationIdentifier: string): InterruptResult;
  readGeneration(context: ServiceContext, roomIdentifier: string): GenerationView | null;
}

export interface GenerationSchedulerOptions {
  streamHub: StreamHub;
  modelApiKey: string | null;
  // Optional until the configuration layer carries these two keys and main.ts passes them.
  // Absent means the model client falls back to the provider defaults it already used.
  modelBaseUrl?: string | undefined;
  modelName?: string | undefined;
  readStreamMode: () => StreamMode;
}

// The first chunk decides whether the answer is live or degraded, so the request waits
// for it. The wait is bounded; past this point the preset reply is used instead.
const FIRST_CHUNK_TIMEOUT_MILLISECONDS: number = 8000;

// Chunks are batched on the server before they reach stream_chunks.
const FLUSH_INTERVAL_MILLISECONDS: number = 40;
const FLUSH_CHARACTER_THRESHOLD: number = 24;

// The preset reply used when the provider times out, fails or is rate limited.
const FALLBACK_REPLY_TEXT: string =
  "The model service is unavailable. A fallback response was issued so the room keeps a single confirmed answer.";

// Appended to whatever a stopped holder had already produced. The produced text is kept as
// the prefix, so the closing record still matches what the four screens had on display, and
// the sentence explains why the round ended without a model response.
const TAKEOVER_CLOSING_TEXT: string =
  "The instance that was generating stopped reporting, so this answer was closed by the instance that took over.";

// Answers are authored by the system. The asking endpoint stays on the question record.
const ANSWER_AUTHOR_IDENTIFIER: string = "system";
const ANSWER_AUTHOR_DISPLAY_NAME: string = "Unison";

interface StreamingState {
  context: ServiceContext;
  task: GenerationTaskRow;
  sequenceNumber: number;
  pendingText: string;
  lastFlushAtMilliseconds: number;
}

function toGenerationStatus(value: string): GenerationStatus {
  if (value === "in_progress") return "in_progress";
  if (value === "completed") return "completed";
  if (value === "interrupted") return "interrupted";
  if (value === "taken_over") return "taken_over";
  // An unknown status is a data error, not a takeover. Report it and keep the task closed
  // instead of claiming another instance took it over.
  process.stderr.write(`Unknown generation status "${value}". Reported as completed.\n`);
  return "completed";
}

// The caller resolves startedAt, because generation_tasks has no dedicated start column
// and last_heartbeat_at is refreshed by instance heartbeats while the task runs.
function toGenerationView(task: GenerationTaskRow, startedAt: string): GenerationView {
  return {
    generationIdentifier: task.identifier,
    status: toGenerationStatus(task.status),
    holderInstanceIdentifier: task.holder_instance_identifier,
    baseVersion: task.base_version,
    startedAt,
  };
}

function resolveStartedAt(context: ServiceContext, task: GenerationTaskRow): string {
  const confirmedStartedAt: string | null = readGenerationStartedAt(context.connection, task.identifier);
  return confirmedStartedAt ?? task.last_heartbeat_at;
}

function buildPrompt(recordRows: RecordRow[]): string {
  if (recordRows.length === 0) return "Answer the latest question in two short sentences.";
  const lines: string[] = [];
  for (const row of recordRows) lines.push(`${row.display_name}: ${row.content}`);
  return lines.join("\n");
}

// The first chunk decides live versus degraded, so a provider failure or a timeout
// resolves to null instead of rejecting: the caller then confirms the preset reply.
async function readFirstChunk(
  iterator: AsyncGenerator<ModelStreamChunk>,
  signal: AbortSignal,
): Promise<ModelStreamChunk | null> {
  let timeoutHandle: NodeJS.Timeout | null = null;
  const timeoutPromise: Promise<null> = new Promise<null>((resolve): void => {
    timeoutHandle = setTimeout((): void => {
      resolve(null);
    }, FIRST_CHUNK_TIMEOUT_MILLISECONDS);
  });
  const chunkPromise: Promise<ModelStreamChunk | null> = iterator
    .next()
    .then((result): ModelStreamChunk | null => {
      if (result.done === true) return null;
      return result.value;
    })
    .catch((): ModelStreamChunk | null => null);
  const raced: ModelStreamChunk | null = await Promise.race([chunkPromise, timeoutPromise]);
  if (timeoutHandle !== null) clearTimeout(timeoutHandle);
  if (signal.aborted) return null;
  return raced;
}

function closeConflict(expectedStatus: "in_progress" | "taken_over"): BusinessError {
  if (expectedStatus === "taken_over") return conflict("The task was not taken over by this instance.");
  return conflict("The generation is no longer in progress.");
}

// The statements that close one generation: status guard, version, version log and record.
// The caller owns the transaction, because only the caller knows what else belongs to the
// same atomic write; a nested transaction here would hide that boundary.
//
// The expected status is a parameter and not a list on purpose. A live generation closes
// from in_progress, a taken-over generation closes from taken_over. Accepting both would let
// a revived holder and the instance that took over write two answers for the same round.
function insertConfirmedAnswer(
  connection: DatabaseConnection,
  task: GenerationTaskRow,
  content: string,
  boundary: number,
  expectedStatus: "in_progress" | "taken_over",
  issuedAt: string,
): ConfirmedRecord {
  const freshTask: GenerationTaskRow | null = findGenerationTask(connection, task.identifier);
  if (freshTask === null || freshTask.status !== expectedStatus) throw closeConflict(expectedStatus);
  const version: number | null = incrementRoomVersion(connection, task.room_identifier);
  if (version === null) throw notFound("The room does not exist.");
  const recordIdentifier: string = generateIdentifier("RECORD");
  insertVersionLogRow(connection, task.room_identifier, version, "confirm", recordIdentifier, issuedAt);
  insertRecordRow(
    connection,
    recordIdentifier,
    task.room_identifier,
    version,
    "answer",
    ANSWER_AUTHOR_IDENTIFIER,
    ANSWER_AUTHOR_DISPLAY_NAME,
    content,
    task.identifier,
    boundary,
    issuedAt,
  );
  // The status flips inside the same transaction: it is the only arbitration point that
  // keeps two closers from both writing, and it must commit together with the record.
  const closedRows: number = updateGenerationStatus(connection, task.identifier, expectedStatus, "completed", issuedAt);
  if (closedRows !== 1) throw closeConflict(expectedStatus);
  const confirmedRecord: ConfirmedRecord = {
    identifier: recordIdentifier,
    version,
    kind: "answer",
    authorEndpointIdentifier: ANSWER_AUTHOR_IDENTIFIER,
    displayName: ANSWER_AUTHOR_DISPLAY_NAME,
    content,
    generationIdentifier: task.identifier,
    boundary,
  };
  return confirmedRecord;
}

// Close a round whose holder stopped reporting. The takeover scanner has already moved
// ownership and flipped the status to taken_over, so this function only writes the closing
// record; it never resumes the model and never touches what the scanner decided.
//
// It is synchronous on purpose. The scanner calls it from a timer callback, so a returned
// promise would let a rejection escape the scanner's own try/catch and lose the error.
//
// It writes no frame of its own. A confirm frame reaches every instance through the
// version log poller, which is the same path every other confirm uses; broadcasting here as
// well would put the same frame on the wire twice.
export function finalizeTakenOverGeneration(
  connection: DatabaseConnection,
  candidate: TakenOverGenerationCandidate,
): boolean {
  try {
    const task: GenerationTaskRow | null = findGenerationTask(connection, candidate.generationIdentifier);
    // A round that already closed, or one this instance did not win, is left alone.
    if (task === null || task.status !== "taken_over") return false;
    const content: ConfirmedRecord = connection
      .transaction((): ConfirmedRecord => {
        const issuedAt: string = nowIsoString();
        // The produced text stays as the prefix, and the closing sentence becomes the next
        // chunk. Writing it back keeps one invariant structural instead of arithmetic:
        // the confirmed content and the character count are read from the same set of rows.
        const producedText: string = readGenerationContent(connection, task.identifier);
        const closingText: string = producedText.length === 0 ? TAKEOVER_CLOSING_TEXT : "\n\n" + TAKEOVER_CLOSING_TEXT;
        const sequenceNumber: number = readMaximumStreamChunkSequence(connection, task.identifier) + 1;
        insertStreamChunk(connection, task.identifier, task.room_identifier, sequenceNumber, closingText, issuedAt);
        const completedText: string = readGenerationContent(connection, task.identifier);
        const boundary: number = sumGenerationCharacterCount(connection, task.identifier);
        return insertConfirmedAnswer(connection, task, completedText, boundary, "taken_over", issuedAt);
      })
      .immediate();
    process.stdout.write(
      `Taken-over generation closed. room=${task.room_identifier} generation=${task.identifier} version=${content.version} boundary=${content.boundary}\n`,
    );
    return true;
  } catch (error) {
    // The scanner keeps going whatever happens here, so the failure is reported and the task
    // is left in taken_over. That status stays visible in GET /generation, which is more
    // honest than closing the round without a record.
    const message: string = error instanceof Error ? error.message : "unknown error";
    process.stderr.write(`Takeover closing failed for ${candidate.generationIdentifier}: ${message}\n`);
    return false;
  }
}

export function createGenerationScheduler(options: GenerationSchedulerOptions): GenerationScheduler {
  const modelClient: ModelStreamClient = createModelStreamClient({
    apiKey: options.modelApiKey,
    baseUrl: options.modelBaseUrl,
    modelName: options.modelName,
  });
  const activeStreams: Map<string, AbortController> = new Map<string, AbortController>();

  function flushPendingText(state: StreamingState): void {
    if (state.pendingText.length === 0) return;
    state.sequenceNumber += 1;
    insertStreamChunk(
      state.context.connection,
      state.task.identifier,
      state.task.room_identifier,
      state.sequenceNumber,
      state.pendingText,
      nowIsoString(),
    );
    state.pendingText = "";
    state.lastFlushAtMilliseconds = Date.now();
  }

  function isTaskStillRunning(context: ServiceContext, generationIdentifier: string): boolean {
    const task: GenerationTaskRow | null = findGenerationTask(context.connection, generationIdentifier);
    return task !== null && task.status === "in_progress";
  }

  // A replay must report the first outcome, including whether it was degraded.
  // The fallback answer is the only record carrying the preset reply, so its presence is
  // the signal; no extra column is needed.
  function wasGenerationDegraded(context: ServiceContext, task: GenerationTaskRow): boolean {
    const recordRows: RecordRow[] = listRecords(context.connection, task.room_identifier);
    for (const row of recordRows) {
      if (row.kind !== "answer") continue;
      if (row.generation_identifier !== task.identifier) continue;
      return row.content === FALLBACK_REPLY_TEXT;
    }
    return false;
  }

  function confirmGeneration(
    context: ServiceContext,
    task: GenerationTaskRow,
    content: string,
    boundary: number,
  ): ConfirmedRecord {
    const issuedAt: string = nowIsoString();
    // An immediate transaction takes the write lock before the status is read. A deferred one
    // reads the status outside the lock, so two closers could both pass the guard and the
    // loser would surface as a busy snapshot instead of a clean conflict.
    const record: ConfirmedRecord = context.connection
      .transaction(
        (): ConfirmedRecord =>
          insertConfirmedAnswer(context.connection, task, content, boundary, "in_progress", issuedAt),
      )
      .immediate();
    options.streamHub.broadcast(
      task.room_identifier,
      "confirm",
      record.version,
      JSON.stringify({
        version: record.version,
        roomIdentifier: task.room_identifier,
        frameKind: "confirm",
        issuedAt,
        instanceIdentifier: context.instanceIdentifier,
        record,
      }),
    );
    return record;
  }

  // Degrade once: discard any partial draft, write the preset reply, then confirm it.
  // Discarding first keeps three things equal: what the screens showed at the end, the
  // confirmed content, and the boundary. The model is never called a second time here.
  async function degradeAndConfirm(context: ServiceContext, task: GenerationTaskRow): Promise<void> {
    if (!isTaskStillRunning(context, task.identifier)) return;
    deleteStreamChunks(context.connection, task.identifier);
    let sequenceNumber: number = 0;
    let offset: number = 0;
    while (offset < FALLBACK_REPLY_TEXT.length) {
      const text: string = FALLBACK_REPLY_TEXT.slice(offset, offset + FLUSH_CHARACTER_THRESHOLD);
      offset += text.length;
      sequenceNumber += 1;
      insertStreamChunk(context.connection, task.identifier, task.room_identifier, sequenceNumber, text, nowIsoString());
    }
    const boundary: number = sumGenerationCharacterCount(context.connection, task.identifier);
    try {
      confirmGeneration(context, task, FALLBACK_REPLY_TEXT, boundary);
      process.stdout.write(
        `Fallback answer confirmed. instance=${context.instanceIdentifier} room=${task.room_identifier} generation=${task.identifier}\n`,
      );
    } catch (error) {
      if (error instanceof Error) process.stderr.write(`Fallback confirm failed: ${error.message}\n`);
      updateGenerationStatus(context.connection, task.identifier, "in_progress", "completed", nowIsoString());
    }
  }

  // The endpoint that pressed interrupt may be attached to another instance, so this
  // instance has to carry the same boundary to its own screens. The pending draft is
  // discarded rather than flushed: after the status flip nobody may add characters, so
  // every instance reads the same boundary.
  function broadcastExternalInterrupt(context: ServiceContext, task: GenerationTaskRow, state: StreamingState): void {
    state.pendingText = "";
    const boundary: number = sumGenerationCharacterCount(context.connection, task.identifier);
    options.streamHub.broadcast(
      task.room_identifier,
      "interrupt",
      task.base_version,
      JSON.stringify({
        version: task.base_version,
        roomIdentifier: task.room_identifier,
        frameKind: "interrupt",
        issuedAt: nowIsoString(),
        instanceIdentifier: context.instanceIdentifier,
        generationIdentifier: task.identifier,
        boundary,
      }),
    );
  }

  async function runStreaming(
    context: ServiceContext,
    task: GenerationTaskRow,
    iterator: AsyncGenerator<ModelStreamChunk>,
    firstChunk: ModelStreamChunk,
    abortController: AbortController,
  ): Promise<void> {
    const state: StreamingState = {
      context,
      task,
      // The server re-numbers every batch it writes, so the numbering of model chunks is
      // never trusted here.
      sequenceNumber: 0,
      pendingText: firstChunk.text,
      lastFlushAtMilliseconds: Date.now(),
    };
    try {
      while (true) {
        const readResult: IteratorResult<ModelStreamChunk> = await iterator.next();
        if (readResult.done === true) break;
        if (abortController.signal.aborted) break;
        state.pendingText += readResult.value.text;
        const elapsed: number = Date.now() - state.lastFlushAtMilliseconds;
        if (elapsed < FLUSH_INTERVAL_MILLISECONDS && state.pendingText.length < FLUSH_CHARACTER_THRESHOLD) continue;
        if (!isTaskStillRunning(context, task.identifier)) {
          // Another endpoint interrupted this generation; drop the draft immediately.
          broadcastExternalInterrupt(context, task, state);
          return;
        }
        flushPendingText(state);
      }
      if (abortController.signal.aborted) return;
      if (!isTaskStillRunning(context, task.identifier)) {
        broadcastExternalInterrupt(context, task, state);
        return;
      }
      flushPendingText(state);
      const boundary: number = sumGenerationCharacterCount(context.connection, task.identifier);
      const content: string = readGenerationContent(context.connection, task.identifier);
      confirmGeneration(context, task, content, boundary);
    } catch (error) {
      if (abortController.signal.aborted) return;
      if (error instanceof Error) process.stderr.write(`Generation stream failed: ${error.message}\n`);
      await degradeAndConfirm(context, task);
    } finally {
      activeStreams.delete(task.identifier);
      await iterator.return(undefined);
    }
  }

  async function startGeneration(context: ServiceContext, request: GenerationRequest): Promise<GenerationResult> {
    const room = findRoom(context.connection, request.roomIdentifier);
    if (room === null) throw notFound("The room does not exist.");

    // Idempotency: the same generation identifier reports the first outcome again.
    const existingTask: GenerationTaskRow | null = findGenerationTask(context.connection, request.generationIdentifier);
    if (existingTask !== null) {
      return {
        accepted: false,
        generationIdentifier: existingTask.identifier,
        baseVersion: existingTask.base_version,
        duplicate: true,
        fallback: wasGenerationDegraded(context, existingTask),
      };
    }

    const activeTask: GenerationTaskRow | null = findActiveGenerationTask(context.connection, request.roomIdentifier);
    if (activeTask !== null) throw conflict("A generation is already in progress.");

    const issuedAt: string = nowIsoString();
    const endpointRow: EndpointRow | null = findEndpoint(context.connection, request.authorEndpointIdentifier);
    const displayName: string = endpointRow === null ? "Unknown endpoint" : endpointRow.display_name;
    const recordIdentifier: string = generateIdentifier("RECORD");
    let confirmedBaseVersion: number = request.baseVersion;

    // The question and the task share one transaction. The question is a confirmed
    // record, so it enters the history the model reads back, and it provides the version
    // that the deltas hang from. The partial unique index still allows one task per room.
    const createTaskWithQuestion: () => ConfirmedRecord = context.connection.transaction((): ConfirmedRecord => {
      insertGenerationTask(
        context.connection,
        request.generationIdentifier,
        request.roomIdentifier,
        context.instanceIdentifier,
        request.baseVersion,
        issuedAt,
      );
      const version: number | null = incrementRoomVersion(context.connection, request.roomIdentifier);
      if (version === null) throw notFound("The room does not exist.");
      insertVersionLogRow(context.connection, request.roomIdentifier, version, "confirm", recordIdentifier, issuedAt);
      insertRecordRow(
        context.connection,
        recordIdentifier,
        request.roomIdentifier,
        version,
        "question",
        request.authorEndpointIdentifier,
        displayName,
        request.content,
        request.generationIdentifier,
        0,
        issuedAt,
      );
      updateGenerationBaseVersion(context.connection, request.generationIdentifier, version);
      confirmedBaseVersion = version;
      return {
        identifier: recordIdentifier,
        version,
        kind: "question",
        authorEndpointIdentifier: request.authorEndpointIdentifier,
        displayName,
        content: request.content,
        generationIdentifier: request.generationIdentifier,
        boundary: 0,
      };
    });

    let questionRecord: ConfirmedRecord;
    try {
      questionRecord = createTaskWithQuestion();
    } catch (error) {
      const racedTask: GenerationTaskRow | null = findGenerationTask(context.connection, request.generationIdentifier);
      if (racedTask !== null) {
        return {
          accepted: false,
          generationIdentifier: racedTask.identifier,
          baseVersion: racedTask.base_version,
          duplicate: true,
          fallback: false,
        };
      }
      const competingTask: GenerationTaskRow | null = findActiveGenerationTask(context.connection, request.roomIdentifier);
      if (competingTask !== null) throw conflict("A generation is already in progress.");
      throw error instanceof Error ? error : new Error("The generation task could not be created.");
    }

    options.streamHub.broadcast(
      request.roomIdentifier,
      "confirm",
      questionRecord.version,
      JSON.stringify({
        version: questionRecord.version,
        roomIdentifier: request.roomIdentifier,
        frameKind: "confirm",
        issuedAt,
        instanceIdentifier: context.instanceIdentifier,
        record: questionRecord,
      }),
    );

    const task: GenerationTaskRow = {
      identifier: request.generationIdentifier,
      room_identifier: request.roomIdentifier,
      holder_instance_identifier: context.instanceIdentifier,
      status: "in_progress",
      base_version: confirmedBaseVersion,
      last_heartbeat_at: issuedAt,
    };
    const prompt: string = buildPrompt(listRecords(context.connection, request.roomIdentifier));
    const abortController: AbortController = new AbortController();
    activeStreams.set(request.generationIdentifier, abortController);

    try {
      const iterator: AsyncGenerator<ModelStreamChunk> = modelClient.streamCompletion({
        prompt,
        streamMode: options.readStreamMode(),
        signal: abortController.signal,
      });

      const firstChunk: ModelStreamChunk | null = await readFirstChunk(iterator, abortController.signal);
      if (abortController.signal.aborted) {
        // The generation was interrupted while the first chunk was pending.
        activeStreams.delete(task.identifier);
        await iterator.return(undefined);
        return {
          accepted: true,
          generationIdentifier: task.identifier,
          baseVersion: task.base_version,
          duplicate: false,
          fallback: false,
        };
      }
      if (firstChunk === null) {
        // Degrade once and confirm the preset reply; the request still succeeds.
        abortController.abort();
        activeStreams.delete(task.identifier);
        await iterator.return(undefined);
        await degradeAndConfirm(context, task);
        return {
          accepted: true,
          generationIdentifier: task.identifier,
          baseVersion: task.base_version,
          duplicate: false,
          fallback: true,
        };
      }

      runStreaming(context, task, iterator, firstChunk, abortController).catch((error: unknown): void => {
        process.stderr.write(`Generation loop failed: ${String(error)}\n`);
      });
      return {
        accepted: true,
        generationIdentifier: task.identifier,
        baseVersion: task.base_version,
        duplicate: false,
        fallback: false,
      };
    } catch (error) {
      // A task must never stay in progress, or the room could not ask again.
      activeStreams.delete(task.identifier);
      updateGenerationStatus(context.connection, task.identifier, "in_progress", "completed", nowIsoString());
      throw error instanceof Error ? error : new Error("The generation could not start.");
    }
  }

  function interruptGeneration(context: ServiceContext, roomIdentifier: string, generationIdentifier: string): InterruptResult {
    const room = findRoom(context.connection, roomIdentifier);
    if (room === null) throw notFound("The room does not exist.");
    const task: GenerationTaskRow | null = findGenerationTask(context.connection, generationIdentifier);
    if (task === null || task.room_identifier !== roomIdentifier) throw notFound("The generation task does not exist.");

    // The status flips first, then the boundary is read: the holder stops writing as soon
    // as it observes the flip, so every instance ends up with the same number.
    const issuedAt: string = nowIsoString();
    const changedRows: number = updateGenerationStatus(
      context.connection,
      generationIdentifier,
      "in_progress",
      "interrupted",
      issuedAt,
    );
    const boundary: number = sumGenerationCharacterCount(context.connection, generationIdentifier);
    if (changedRows === 0) return { interrupted: false, boundary, version: task.base_version };

    const abortController: AbortController | undefined = activeStreams.get(generationIdentifier);
    if (abortController !== undefined) {
      abortController.abort();
      activeStreams.delete(generationIdentifier);
    }
    options.streamHub.broadcast(
      roomIdentifier,
      "interrupt",
      task.base_version,
      JSON.stringify({
        version: task.base_version,
        roomIdentifier,
        frameKind: "interrupt",
        issuedAt,
        instanceIdentifier: context.instanceIdentifier,
        generationIdentifier,
        boundary,
      }),
    );
    process.stdout.write(
      `Generation interrupted. instance=${context.instanceIdentifier} room=${roomIdentifier} generation=${generationIdentifier} boundary=${boundary}\n`,
    );
    return { interrupted: true, boundary, version: task.base_version };
  }

  function readGeneration(context: ServiceContext, roomIdentifier: string): GenerationView | null {
    const room = findRoom(context.connection, roomIdentifier);
    if (room === null) throw notFound("The room does not exist.");
    const activeTask: GenerationTaskRow | null = findActiveGenerationTask(context.connection, roomIdentifier);
    if (activeTask !== null) return toGenerationView(activeTask, resolveStartedAt(context, activeTask));
    const latestTask: GenerationTaskRow | null = findLatestGenerationTask(context.connection, roomIdentifier);
    if (latestTask === null) return null;
    return toGenerationView(latestTask, resolveStartedAt(context, latestTask));
  }

  return { startGeneration, interruptGeneration, readGeneration };
}
