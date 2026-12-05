import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import type { FaultController } from "@/core/fault-injection.js";
import type { Page } from "@/types/common.js";
import type { ConfirmedFrame, HeartbeatResult, LeaveResult, MemberView, RoomCreationResult, RoomJoinResult, RoomSnapshot, StatusView } from "@/types/room.js";
import { buildSnapshot, buildStatusView, createRoom, echoRtt, fetchFrames, fetchMembers, joinRoom, leaveRoom, recordHeartbeat, requireEndpoint, type ServiceContext } from "@/core/room-service.js";
import { errorHandler, parseStringField, requireHeaderEndpoint, wrapSuccess } from "@/scope/common.js";
import { findRoom } from "@/repos/room-repository.js";

interface RouterDependencies {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamMode: "live" | "mock";
  streamHub: StreamHub;
  faultController: FaultController;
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

  // The injected latency is applied before the answer is written, so a fault
  // shows up as a real round-trip cost instead of a synthetic reading. The
  // synchronization lag stays on the endpoint side by contract.
  router.get("/rooms/:roomIdentifier/status", async (request: Request, response: Response): Promise<void> => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    await dependencies.faultController.delayBeforeResponse();
    const result: StatusView = buildStatusView(context, roomIdentifier, 0);
    wrapSuccess(response, result);
  });

    router.post("/rooms/:roomIdentifier/echo", (request: Request, response: Response): void => {
    const context = buildContext(dependencies);
    const endpointIdentifier = requireHeaderEndpoint(request);
    const roomIdentifier = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);
    const clientNonce = parseStringField(request.body, "clientNonce");
    wrapSuccess(response, echoRtt(context, clientNonce));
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

    // 检查 Last-Event-ID 进行断线重连的缺失帧补发
    const lastEventId: string | undefined = request.header("Last-Event-ID");
    const lastConfirmedVersion: number = lastEventId ? Number.parseInt(lastEventId, 10) : 0;

    if (lastConfirmedVersion > 0) {
      const room = findRoom(context.connection, roomIdentifier);
      if (room !== null && room.current_version > lastConfirmedVersion) {
        const page: Page<ConfirmedFrame> = fetchFrames(context, roomIdentifier, lastConfirmedVersion + 1, room.current_version);
        for (const frame of page.items) {
          response.write(`event: ${frame.frameKind}\n`);
          response.write(`data: ${JSON.stringify(frame)}\n\n`);
        }
      }
    }
    
    dependencies.streamHub.register(endpointIdentifier, roomIdentifier, response);

    const snapshot: RoomSnapshot = buildSnapshot(context, roomIdentifier);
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