import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { dirname, resolve } from "node:path";
import { loadConfiguration, type ApplicationConfiguration } from "@/types/config.js";
import { initializeSchema, openDatabase, type DatabaseConnection } from "@/repos/database.js";
import { StreamHub } from "@/repos/stream-hub.js";
import { createHealthRouter } from "@/scope/health-router.js";
import { createRoomRouter } from "@/scope/room-router.js";
import { createGenerationRouter } from "@/scope/generation-router.js";
import { createEditRouter } from "@/scope/edit-router.js";
import { createFaultsRouter } from "@/scope/faults-router.js";
import { createGenerationScheduler, finalizeTakenOverGeneration, type GenerationScheduler } from "@/core/generation.js";
import { createEditService, type EditService } from "@/core/edit-service.js";
import { StreamModeController } from "@/core/stream-mode.js";
import { FaultController } from "@/core/fault-injection.js";
import { InstanceHeartbeat, resolveHeartbeatIntervalMilliseconds } from "@/core/heartbeat.js";
import {
  TakeoverScanner,
  resolveTakeoverLeaseMilliseconds,
  resolveTakeoverScanIntervalMilliseconds,
  type TakeoverCandidate,
} from "@/core/takeover.js";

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
    modelBaseUrl: configuration.modelBaseUrl,
    modelName: configuration.modelName,
    readStreamMode: (): "live" | "mock" => streamModeController.current,
  });
  const editService: EditService = createEditService({ streamHub });

  const faultController: FaultController = new FaultController({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    faultInjectionEnabled: configuration.faultInjectionEnabled,
    instanceDirectoryPath: resolve(dirname(configuration.databasePath), "instances"),
  });

  const heartbeat: InstanceHeartbeat = new InstanceHeartbeat({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    intervalMilliseconds: resolveHeartbeatIntervalMilliseconds(),
  });
  heartbeat.start();

  const takeoverScanner: TakeoverScanner = new TakeoverScanner({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    leaseMilliseconds: resolveTakeoverLeaseMilliseconds(),
    scanIntervalMilliseconds: resolveTakeoverScanIntervalMilliseconds(),
    onTakenOver: (candidate: TakeoverCandidate): void => {
      finalizeTakenOverGeneration(connection, candidate);
    },
  });
  takeoverScanner.start();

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
    async (request: Request, _response: Response, next: NextFunction): Promise<void> => {
      if (request.path.endsWith("/status")) await faultController.delayBeforeResponse();
      next();
    },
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

  application.use("/api", createFaultsRouter({ faultController }));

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
