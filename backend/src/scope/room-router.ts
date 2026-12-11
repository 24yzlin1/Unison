import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { RoomService } from "@/core/room-service.js";
import { invalidRequest } from "@/core/common.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type { UserRow } from "@/types/identity.js";
import type {
  RoomCreationResult,
  RoomDestroyResult,
  RoomDetailResult,
  RoomExportResult,
  RoomJoinResult,
  RoomLeaveResult,
  RoomListResult,
} from "@/types/room.js";
import {
  errorHandler,
  parseOptionalStringField,
  requireUser,
  wrapSuccess,
} from "@/scope/common.js";

interface RoomRouterDependencies {
  connection: DatabaseConnection;
  configuration: ApplicationConfiguration;
  roomService: RoomService;
}

function readRoomId(request: Request): string {
  return String(request.params["roomId"] ?? "");
}

// TODO(member B/C, P2 3.5): add `PUT /rooms/:roomId/cursor` (max-merged
// lastSeenSequenceNumber) and expose lastSequenceNumber / unreadCount in the
// room list payload; keep room messages on the shared replay log.
export function createRoomRouter(dependencies: RoomRouterDependencies): Router {
  const router: Router = Router();

  router.get("/rooms", (request: Request, response: Response): void => {
    const user: UserRow = requireUser(
      dependencies.connection,
      dependencies.configuration,
      request,
    );
    const result: RoomListResult = dependencies.roomService.listRooms(user.id);
    wrapSuccess(response, result);
  });

  router.post("/rooms", (request: Request, response: Response): void => {
    const user: UserRow = requireUser(
      dependencies.connection,
      dependencies.configuration,
      request,
    );
    const name: string | undefined = parseOptionalStringField(
      request.body,
      "name",
    );
    const result: RoomCreationResult = dependencies.roomService.createRoom(
      user,
      name,
    );
    wrapSuccess(response, result);
  });

  router.get("/rooms/:roomId", (request: Request, response: Response): void => {
    const user: UserRow = requireUser(
      dependencies.connection,
      dependencies.configuration,
      request,
    );
    const result: RoomDetailResult = dependencies.roomService.getRoomDetail(
      user.id,
      readRoomId(request),
    );
    wrapSuccess(response, result);
  });

  router.post(
    "/rooms/:roomId/join",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const result: RoomJoinResult = dependencies.roomService.joinRoom(
        user,
        readRoomId(request),
      );
      wrapSuccess(response, result);
    },
  );

  router.post(
    "/rooms/:roomId/leave",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const result: RoomLeaveResult = dependencies.roomService.leaveRoom(
        user.id,
        readRoomId(request),
      );
      wrapSuccess(response, result);
    },
  );

  router.delete(
    "/rooms/:roomId",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const result: RoomDestroyResult = dependencies.roomService.destroyRoom(
        user.id,
        readRoomId(request),
      );
      wrapSuccess(response, result);
    },
  );

  router.get(
    "/rooms/:roomId/export",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const formatText: string = String(
        request.query["format"] ?? "markdown",
      ).toLowerCase();
      if (formatText !== "markdown" && formatText !== "json") {
        throw invalidRequest("The export format must be markdown or json.");
      }
      const result: RoomExportResult = dependencies.roomService.exportRoom(
        user.id,
        readRoomId(request),
        formatText,
      );
      response.setHeader("Content-Type", result.contentType);
      response.setHeader(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
      );
      response.setHeader("Cache-Control", "no-store");
      response.status(200).send(result.content);
    },
  );

  router.use(errorHandler);

  return router;
}
