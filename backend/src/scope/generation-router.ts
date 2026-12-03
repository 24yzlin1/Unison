// Routes for the generation chain: question, interrupt, task status and the demo stream switch.
// Validation and normalization live here; business rules live in core.

import { Router, type Request, type Response } from "express";
import type { GenerationScheduler } from "@/core/generation.js";
import type { ServiceContext } from "@/core/room-service.js";
import type { StreamModeController } from "@/core/stream-mode.js";
import type { DatabaseConnection } from "@/repos/database.js";
import type { GenerationView } from "@/types/room.js";
import type { InterruptResult, QuestionResult, StreamMode, StreamModeResult } from "@/types/generation.js";
import { requireEndpoint } from "@/core/room-service.js";
import {
  errorHandler,
  parseStringField,
  requireHeaderEndpoint,
  wrapSuccess,
} from "@/scope/common.js";
import { parseNumberField, wrapConflictWithPayload } from "@/scope/response-helpers.js";
import { BusinessError } from "@/core/common.js";
import { ErrorCode } from "@/types/common.js";

const MAXIMUM_QUESTION_LENGTH: number = 4000;

interface GenerationRouterDependencies {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamModeController: StreamModeController;
  generationScheduler: GenerationScheduler;
}

function buildContext(dependencies: GenerationRouterDependencies): ServiceContext {
  return {
    connection: dependencies.connection,
    instanceIdentifier: dependencies.instanceIdentifier,
    streamMode: dependencies.streamModeController.current,
  };
}

function readRoomIdentifier(request: Request): string {
  return String(request.params["roomIdentifier"] ?? "");
}

export function createGenerationRouter(dependencies: GenerationRouterDependencies): Router {
  const router = Router();

  router.post("/rooms/:roomIdentifier/questions", async (request: Request, response: Response): Promise<void> => {
    const context: ServiceContext = buildContext(dependencies);
    const endpointIdentifier: string = requireHeaderEndpoint(request);
    const roomIdentifier: string = readRoomIdentifier(request);
    requireEndpoint(context, endpointIdentifier, roomIdentifier);

    const content: string = parseStringField(request.body, "content").trim();
    if (content.length === 0) throw new BusinessError(ErrorCode.InvalidRequest, "The question is empty.");
    if (content.length > MAXIMUM_QUESTION_LENGTH) throw new BusinessError(ErrorCode.InvalidRequest, "The question is too long.");
    const generationIdentifier: string = parseStringField(request.body, "generationIdentifier").trim();
    if (generationIdentifier.length === 0) throw new BusinessError(ErrorCode.InvalidRequest, "The generation identifier is missing.");
    const baseVersion: number = parseNumberField(request.body, "baseVersion");
    if (baseVersion < 0) throw new BusinessError(ErrorCode.InvalidRequest, "The base version is invalid.");

    const result: QuestionResult = await dependencies.generationScheduler.startGeneration(context, {
      roomIdentifier,
      authorEndpointIdentifier: endpointIdentifier,
      content,
      generationIdentifier,
      baseVersion,
    });
    if (result.duplicate) {
      wrapConflictWithPayload(response, "The question was already accepted.", result);
      return;
    }
    wrapSuccess(response, result);
  });

  router.post("/rooms/:roomIdentifier/interrupt", (request: Request, response: Response): void => {
    const context: ServiceContext = buildContext(dependencies);
    const endpointIdentifier: string = requireHeaderEndpoint(request);
    const roomIdentifier: string = readRoomIdentifier(request);
    requireEndpoint(context, endpointIdentifier, roomIdentifier);

    const generationIdentifier: string = parseStringField(request.body, "generationIdentifier").trim();
    if (generationIdentifier.length === 0) throw new BusinessError(ErrorCode.InvalidRequest, "The generation identifier is missing.");

    // The boundary comes from what the server already produced, so baseVersion is not
    // used to compute it and is accepted only for contract compatibility.
    const result: InterruptResult = dependencies.generationScheduler.interruptGeneration(
      context,
      roomIdentifier,
      generationIdentifier,
    );
    if (!result.interrupted) {
      wrapConflictWithPayload(response, "The generation was interrupted.", result);
      return;
    }
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/generation", (request: Request, response: Response): void => {
    const context: ServiceContext = buildContext(dependencies);
    const endpointIdentifier: string = requireHeaderEndpoint(request);
    const roomIdentifier: string = readRoomIdentifier(request);
    requireEndpoint(context, endpointIdentifier, roomIdentifier);

    const result: GenerationView | null = dependencies.generationScheduler.readGeneration(context, roomIdentifier);
    wrapSuccess(response, result);
  });

  router.post("/demo/stream-mode", (request: Request, response: Response): void => {
    const requestedMode: string = parseStringField(request.body, "streamMode").trim();
    if (requestedMode !== "live" && requestedMode !== "mock") {
      throw new BusinessError(ErrorCode.InvalidRequest, "The stream mode is invalid.");
    }
    const nextStreamMode: StreamMode = requestedMode;
    const previousStreamMode: StreamMode = dependencies.streamModeController.switchTo(nextStreamMode);
    const result: StreamModeResult = { streamMode: nextStreamMode, previousStreamMode };
    process.stdout.write(`Stream mode switched to ${nextStreamMode}. instance=${dependencies.instanceIdentifier}\n`);
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
