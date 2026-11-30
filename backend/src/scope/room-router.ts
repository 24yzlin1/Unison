import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import type { Page } from "@/types/common.js";
import type { ConfirmedFrame, HeartbeatResult, LeaveResult, MemberView, RoomCreationResult, RoomJoinResult, RoomSnapshot, StatusView } from "@/types/room.js";
import { buildSnapshot, buildStatusView, buildEchoResult, createRoom, fetchFrames, fetchMembers, joinRoom, leaveRoom, recordHeartbeat, requireEndpoint, type ServiceContext } from "@/core/room-service.js";
import { errorHandler, parseStringField, requireHeaderEndpoint, wrapSuccess } from "@/scope/common.js";

interface RouterDependencies {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamMode: "live" | "mock";
  streamHub: StreamHub;
}

function buildContext(dependencies: RouterDependencies): ServiceContext {
  return { connection: dependencies.connection, instanceIdentifier: dependencies.instanceIdentifier, streamMode: dependencies.streamMode };
}

export function createRoomRouter(dependencies: RouterDependencies): Router {
  const router = Router();

  router.post("/rooms", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const displayName = parseStringField(request.body, "displayName");
    const result = createRoom(context, displayName);
    wrapSuccess(response, result);
  });

  router.post("/rooms/join", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const roomIdentifier = parseStringField(request.body, "roomIdentifier");
    const displayName = parseStringField(request.body, "displayName");
    const result = joinRoom(context, roomIdentifier, displayName);
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/members", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    const result: Page<MemberView> = fetchMembers(context, roomIdentifier);
    wrapSuccess(response, result);
  });

  router.post("/rooms/:roomIdentifier/heartbeat", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    const result: HeartbeatResult = recordHeartbeat(context, endpointIdentifier, roomIdentifier);
    wrapSuccess(response, result);
  });

  router.post("/rooms/:roomIdentifier/leave", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    const result: LeaveResult = leaveRoom(context, endpointIdentifier, roomIdentifier);
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/snapshot", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    const result: RoomSnapshot = buildSnapshot(context, roomIdentifier);
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/frames", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    const fromVersion = Number.parseInt(String(request.query["fromVersion"] ?? "0"), 10);
    const toVersion = Number.parseInt(String(request.query["toVersion"] ?? "0"), 10);
    const result: Page<ConfirmedFrame> = fetchFrames(context, roomIdentifier, fromVersion, toVersion);
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/status", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    const result: StatusView = buildStatusView(context, roomIdentifier, 0);
    wrapSuccess(response, result);
  });

  router.post("/rooms/:roomIdentifier/echo", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    
    const clientNonce = parseStringField(request.body, "clientNonce");
    const result = buildEchoResult(clientNonce);
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomIdentifier/stream", (request: Request, response: Response): void => {
    const endpointIdentifier = String(request.query["endpointIdentifier"] ?? "");
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    const context = buildContext(dependencies);
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    
    response.setHeader("Content-Type", "text/event-stream");
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders();
    
    const snapshot: RoomSnapshot = buildSnapshot(context, roomIdentifier);

    dependencies.streamHub.register(endpointIdentifier, roomIdentifier, response);
    dependencies.streamHub.setLastSentVersion(endpointIdentifier, snapshot.currentVersion);
    
    const snapshotData: string = JSON.stringify({
      version: snapshot.currentVersion,
      roomIdentifier: snapshot.roomIdentifier,
      frameKind: "snapshot",
      issuedAt: new Date().toISOString(),
      instanceIdentifier: dependencies.instanceIdentifier,
      payload: snapshot,
    });
    
    response.write(`event: snapshot\n`);
    response.write(`data: ${snapshotData}\n\n`);
    
    const keepAliveTimer: NodeJS.Timeout = setInterval((): void => {
      response.write(": keep-alive\n\n");
    }, 15000);
    
    request.on("close", (): void => {
      clearInterval(keepAliveTimer);
      dependencies.streamHub.unregister(endpointIdentifier);
    });
  });

  router.use(errorHandler);

  return router;
}