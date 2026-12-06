import express, { type Express } from "express";
import { loadConfiguration, type ApplicationConfiguration } from "@/types/config.js";
import { initializeSchema, openDatabase, type DatabaseConnection } from "@/repos/database.js";
import { StreamHub } from "@/repos/stream-hub.js";
import { createHealthRouter } from "@/scope/health-router.js";
import { createRoomRouter } from "@/scope/room-router.js";
import { createGenerationRouter } from "@/scope/generation-router.js";
import { createEditRouter } from "@/scope/edit-router.js";
import { createGenerationScheduler, type GenerationScheduler } from "@/core/generation.js";
import { createEditService, type EditService } from "@/core/edit-service.js";
import { StreamModeController } from "@/core/stream-mode.js";

function createApplication(): void {
  const configuration: ApplicationConfiguration = loadConfiguration();
  const connection: DatabaseConnection = openDatabase(configuration.databasePath);
  initializeSchema(connection);
  const streamHub: StreamHub = new StreamHub(configuration.instanceIdentifier);
  streamHub.startPolling(connection);
  const streamMode: "live" | "mock" = configuration.mockStreamEnabled ? "mock" : "live";
  const streamModeController: StreamModeController = new StreamModeController(streamMode);
  const generationScheduler: GenerationScheduler = createGenerationScheduler({
    streamHub,
    modelApiKey: configuration.modelApiKey,
    readStreamMode: (): "live" | "mock" => streamModeController.current,
  });
  const editService: EditService = createEditService({ streamHub });
  const application: Express = express();

  application.use(express.json({ limit: "1mb" }));

  application.use(
    "/api",
    createHealthRouter({
      instanceIdentifier: configuration.instanceIdentifier,
      streamMode: (): "live" | "mock" => streamModeController.current,
      faultInjectionEnabled: configuration.faultInjectionEnabled,
    }),
  );

  application.use(
    "/api",
    createRoomRouter({
      connection,
      instanceIdentifier: configuration.instanceIdentifier,
      streamMode: (): "live" | "mock" => streamModeController.current,
      streamHub,
    }),
  );

  application.use(
    "/api",
    createGenerationRouter({
      connection,
      instanceIdentifier: configuration.instanceIdentifier,
      streamModeController,
      generationScheduler,
    }),
  );

  application.use(
    "/api",
    createEditRouter({
      connection,
      instanceIdentifier: configuration.instanceIdentifier,
      streamModeController,
      editService,
    }),
  );

  application.listen(configuration.port, configuration.host, (): void => {
    process.stdout.write(
      `Unison backend started as ${configuration.instanceIdentifier} on ${configuration.host}:${configuration.port}.\n`,
    );
  });
}

createApplication();