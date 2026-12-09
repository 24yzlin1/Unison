import express, { type Express, type Request, type Response } from "express";
import {
  loadConfiguration,
  type ApplicationConfiguration,
} from "@/types/config.js";
import {
  initializeSchema,
  openDatabase,
  type DatabaseConnection,
} from "@/repos/database.js";
import { createModelClient, type ModelClient } from "@/repos/model-client.js";
import { StreamHub } from "@/repos/stream-hub.js";
import { AiService } from "@/core/ai-service.js";
import {
  createIdentityService,
  type IdentityService,
} from "@/core/identity-service.js";
import {
  createMessageService,
  type MessageService,
} from "@/core/message-service.js";
import { createRoomService, type RoomService } from "@/core/room-service.js";
import { ErrorCode } from "@/types/common.js";
import { createHealthRouter } from "@/scope/health-router.js";
import { createIdentityRouter } from "@/scope/identity-router.js";
import { createMessageRouter } from "@/scope/message-router.js";
import { createRoomRouter } from "@/scope/room-router.js";
import { createStreamRouter } from "@/scope/stream-router.js";
import { errorHandler, wrapFailure } from "@/scope/common.js";

const EXPIRED_IDENTITY_PURGE_INTERVAL_MILLISECONDS: number = 60000;

function createApplication(): void {
  const configuration: ApplicationConfiguration = loadConfiguration();
  const connection: DatabaseConnection = openDatabase(
    configuration.databasePath,
  );
  initializeSchema(connection);

  const streamHub: StreamHub = new StreamHub();
  const modelClient: ModelClient = createModelClient({
    apiKey: configuration.modelApiKey,
    baseUrl: configuration.modelBaseUrl,
    modelName: configuration.modelName,
  });

  let aiService: AiService | null = null;

  const messageService: MessageService = createMessageService({
    connection,
    streamHub,
    onHumanMessageCreated: (roomId: string): void => {
      aiService?.considerTrigger(roomId);
    },
  });

  aiService = new AiService({
    connection,
    streamHub,
    modelClient,
    configuration,
    createAiMessage: messageService.createAiMessage,
  });

  const roomService: RoomService = createRoomService({
    connection,
    streamHub,
    abortRoomGeneration: (roomId: string): void => {
      aiService?.abortRoomGeneration(roomId);
    },
  });

  const identityService: IdentityService = createIdentityService({
    connection,
    configuration,
    streamHub,
    abortRoomGeneration: (roomId: string): void => {
      aiService?.abortRoomGeneration(roomId);
    },
  });

  const purgeTimer: NodeJS.Timeout = setInterval((): void => {
    try {
      identityService.purgeExpiredIdentities();
    } catch (error) {
      process.stderr.write(`Expired identity purge failed: ${String(error)}\n`);
    }
  }, EXPIRED_IDENTITY_PURGE_INTERVAL_MILLISECONDS);
  purgeTimer.unref();

  const application: Express = express();
  application.use(express.json({ limit: "1mb" }));

  application.use(
    "/api",
    createHealthRouter({
      instanceIdentifier: configuration.instanceIdentifier,
    }),
  );
  application.use(
    "/api",
    createIdentityRouter({ connection, configuration, identityService }),
  );
  application.use(
    "/api",
    createRoomRouter({ connection, configuration, roomService }),
  );
  application.use(
    "/api",
    createMessageRouter({ connection, configuration, messageService }),
  );
  application.use(
    "/api",
    createStreamRouter({
      connection,
      configuration,
      roomService,
      messageService,
      streamHub,
    }),
  );

  application.use((_request: Request, response: Response): void => {
    wrapFailure(response, ErrorCode.NotFound, "The endpoint does not exist.");
  });
  application.use(errorHandler);

  application.listen(configuration.port, configuration.host, (): void => {
    process.stdout.write(
      `Unison backend started as ${configuration.instanceIdentifier} on ${configuration.host}:${configuration.port}.\n`,
    );
  });
}

createApplication();
