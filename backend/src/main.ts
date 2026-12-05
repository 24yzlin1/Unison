import express, { type Express } from "express";
import { dirname, resolve } from "node:path";
import { loadConfiguration, type ApplicationConfiguration } from "@/types/config.js";
import { initializeSchema, openDatabase, type DatabaseConnection } from "@/repos/database.js";
import { StreamHub } from "@/repos/stream-hub.js";
import { FaultController } from "@/core/fault-injection.js";
import { createRoomRouter } from "@/scope/room-router.js";
import { createHealthRouter } from "@/scope/health-router.js";
import { createFaultsRouter } from "@/scope/faults-router.js";

function createApplication(): void {
  const configuration: ApplicationConfiguration = loadConfiguration();
  const connection: DatabaseConnection = openDatabase(configuration.databasePath);
  initializeSchema(connection);
  const streamHub: StreamHub = new StreamHub();
  streamHub.startPolling(connection);
  const streamMode: "live" | "mock" = configuration.mockStreamEnabled ? "mock" : "live";

  // The launcher records one process identifier file per instance next to the
  // database file, so a fault can stop an instance this process does not own.
  const instanceDirectoryPath: string = resolve(dirname(configuration.databasePath), "instances");
  const faultController: FaultController = new FaultController({
    connection,
    instanceIdentifier: configuration.instanceIdentifier,
    faultInjectionEnabled: configuration.faultInjectionEnabled,
    instanceDirectoryPath,
  });

  const application: Express = express();
  
  application.use(express.json({ limit: "1mb" }));
  
  application.use(
    "/api",
    createHealthRouter({
      instanceIdentifier: configuration.instanceIdentifier,
      streamMode,
      faultInjectionEnabled: configuration.faultInjectionEnabled,
    }),
  );
  
  // Injected latency runs ahead of the room routes so it costs real round-trip
  // time on status reads. The synchronization lag stays on the endpoint side.
  application.use("/api", async (request: express.Request, _response: express.Response, next: express.NextFunction): Promise<void> => {
    if (request.path.endsWith("/status")) await faultController.delayBeforeResponse();
    next();
  });

  application.use(
    "/api",
    createRoomRouter({
      connection,
      instanceIdentifier: configuration.instanceIdentifier,
      streamMode,
      streamHub,
    }),
  );

  application.use(
    "/api",
    createFaultsRouter({ faultController }),
  );
  
  application.listen(configuration.port, configuration.host, (): void => {
    process.stdout.write(
      `Unison backend started as ${configuration.instanceIdentifier} on ${configuration.host}:${configuration.port}.\n`,
    );
  });
}

createApplication();
