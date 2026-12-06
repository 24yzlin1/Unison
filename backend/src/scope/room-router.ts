import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import { writeServerSentEvent, type StreamHub } from "@/repos/stream-hub.js";
import type { Page } from "@/types/common.js";
import type { ConfirmedFrame, HeartbeatResult, LeaveResult, MemberView, RoomCreationResult, RoomJoinResult, RoomSnapshot, StatusView } from "@/types/room.js";
import { buildSnapshot, buildStatusView, createRoom, echoRtt, fetchFrames, fetchMembers, joinRoom, leaveRoom, recordHeartbeat, requireEndpoint, type ServiceContext } from "@/core/room-service.js";
import { errorHandler, parseStringField, requireHeaderEndpoint, wrapSuccess } from "@/scope/common.js";

interface RouterDependencies {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamMode: () => "live" | "mock";
  streamHub: StreamHub;
}

function buildContext(dependencies: RouterDependencies): ServiceContext {
  return { connection: dependencies.connection, instanceIdentifier: dependencies.instanceIdentifier, streamMode: dependencies.streamMode() };
}

// Read the resume cursor from the Last-Event-ID header and the query parameter. The
// header is written by an automatic EventSource reconnect, the query parameter by the
// endpoint itself. A delta cursor such as "12.7" contributes its version prefix.
function readLastEventIdentifier(headerValue: string | undefined, queryValue: string): number {
  let cursor: number = 0;
  const candidates: string[] = [headerValue ?? "", queryValue];
  for (const candidate of candidates) {
    const parsedValue: number = Number.parseInt(candidate, 10);
    if (Number.isInteger(parsedValue) && parsedValue > cursor) cursor = parsedValue;
  }
  return cursor;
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
    wrapSuccess(response, echoRtt(context, clientNonce));
  });

  router.get("/rooms/:roomIdentifier/stream", (request: Request, response: Response): void => {
    const endpointIdentifier: string = String(request.query["endpointIdentifier"] ?? "");
    const roomIdentifier: string = String(request.params["roomIdentifier"] ?? "");
    const context: ServiceContext = buildContext(dependencies);
    requireEndpoint(context, endpointIdentifier, roomIdentifier);

    response.setHeader("Content-Type", "text/event-stream");
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders();

    // A fresh EventSource cannot set a request header, so the contract also accepts
    // the equivalent query parameter. The header is written by an automatic
    // reconnect and the query parameter by the endpoint itself; the larger value is
    // the newer one.
    const lastEventIdentifier: number = readLastEventIdentifier(
      request.header("Last-Event-ID"),
      String(request.query["lastEventIdentifier"] ?? ""),
    );

    // The snapshot is the first frame, so a reconnecting endpoint can validate it
    // before any replay or delta frame arrives.
    const snapshot: RoomSnapshot = buildSnapshot(context, roomIdentifier);
    const snapshotFrameText: string = JSON.stringify({
      version: snapshot.currentVersion,
      roomIdentifier: snapshot.roomIdentifier,
      frameKind: "snapshot",
      issuedAt: new Date().toISOString(),
      instanceIdentifier: dependencies.instanceIdentifier,
      snapshot,
    });
    writeServerSentEvent(response, "snapshot", String(snapshot.currentVersion), snapshotFrameText);

    // Replay only confirmed frames. Delta frames are temporary and never replayed;
    // StreamHub.register restores the draft with one catch-up frame instead.
    if (lastEventIdentifier > 0 && lastEventIdentifier < snapshot.currentVersion) {
      const page: Page<ConfirmedFrame> = fetchFrames(
        context,
        roomIdentifier,
        lastEventIdentifier + 1,
        snapshot.currentVersion,
      );
      for (const frame of page.items) {
        writeServerSentEvent(response, frame.frameKind, String(frame.version), JSON.stringify(frame));
      }
    }

    dependencies.streamHub.register(endpointIdentifier, roomIdentifier, response);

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