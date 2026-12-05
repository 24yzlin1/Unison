import express, { type Express } from "express";
import { loadConfiguration, type ApplicationConfiguration } from "@/types/config.js";
import { initializeSchema, openDatabase, type DatabaseConnection } from "@/repos/database.js";
import { StreamHub } from "@/repos/stream-hub.js";
import { createRoomRouter } from "@/scope/room-router.js";
import { createHealthRouter } from "@/scope/health-router.js";

function createApplication(): void {
  const configuration: ApplicationConfiguration = loadConfiguration();
  const connection: DatabaseConnection = openDatabase(configuration.databasePath);
  initializeSchema(connection);
  const streamHub: StreamHub = new StreamHub();
  streamHub.startPolling(connection);
  const streamMode: "live" | "mock" = configuration.mockStreamEnabled ? "mock" : "live";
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
  
  application.use(
    "/api",
    createRoomRouter({
      connection,
      instanceIdentifier: configuration.instanceIdentifier,
      streamMode,
      streamHub,
    }),
  );
  
  application.listen(configuration.port, configuration.host, (): void => {
    process.stdout.write(
      `Unison backend started as ${configuration.instanceIdentifier} on ${configuration.host}:${configuration.port}.\n`,
    );
  });
}

createApplication();