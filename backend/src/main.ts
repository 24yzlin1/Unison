import express, { type Express } from "express";
import { loadConfiguration, type ApplicationConfiguration } from "@/types/config.js";
import { initializeSchema, openDatabase, type DatabaseConnection } from "@/repos/database.js";
import { StreamHub } from "@/repos/stream_hub.js";
import { createRoomRouter } from "@/scope/room_router.js";
import { createHealthRouter } from "@/scope/health_router.js";
import type { VersionLogRow } from "@/types/room.js";

function createApplication(): void {
  const configuration: ApplicationConfiguration = loadConfiguration();
  const connection: DatabaseConnection = openDatabase(configuration.databasePath);
  initializeSchema(connection);
  const streamHub: StreamHub = new StreamHub();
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

  // 启动跨实例轮询广播定时器 (每 100 毫秒轮询一次)
  setInterval((): void => {
    const rooms = connection.prepare("SELECT identifier FROM rooms").all() as { identifier: string }[];
    
    for (const room of rooms) {
      const endpoints = streamHub.getEndpointsInRoom(room.identifier);
      if (endpoints.length === 0) continue;

      const latestLog = connection.prepare(
        "SELECT version, frame_kind, payload_reference, issued_at FROM version_log WHERE room_identifier = ? ORDER BY version DESC LIMIT 1"
      ).get(room.identifier) as VersionLogRow | undefined;

      if (latestLog === undefined) continue;

      for (const endpointId of endpoints) {
        const lastSent = streamHub.getLastSentVersion(endpointId) ?? 0;
        if (latestLog.version > lastSent) {
          const frameData = JSON.stringify({
            version: latestLog.version,
            roomIdentifier: room.identifier,
            frameKind: latestLog.frame_kind,
            issuedAt: latestLog.issued_at,
            instanceIdentifier: configuration.instanceIdentifier,
            payload: latestLog.payload_reference 
          });
          streamHub.sendTo(endpointId, latestLog.frame_kind, frameData);
          streamHub.setLastSentVersion(endpointId, latestLog.version);
        }
      }
    }
  }, 100);

  application.listen(configuration.port, configuration.host, (): void => {
    process.stdout.write(
      `Unison backend started as ${configuration.instanceIdentifier} on ${configuration.host}:${configuration.port}.\n`,
    );
  });
}

createApplication();